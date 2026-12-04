import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { employeeDirectory } from "../src/data.js";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function extract(name, nextName) {
  const start = app.indexOf(name.startsWith("const ") ? name : `function ${name}(`);
  const end = app.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source must exist`);
  return app.slice(start, end);
}

function run(source, context, names) {
  vm.runInNewContext(`${source}\n${names.map((name) => `globalThis.${name} = ${name};`).join("\n")}`, context);
  return context;
}

const assignmentFunctions = extract("const INSPECTION_EXECUTOR_MANUAL_VALUE", "getInspectionApplicableApplicationContacts");

test("demo employee directory contains identity, role and contact details for every user", () => {
  assert.ok(employeeDirectory.length > 0);
  assert.ok(employeeDirectory.every(({ name, login, role, phone }) => name && login && role && phone));
  assert.equal(new Set(employeeDirectory.map((employee) => employee.login)).size, employeeDirectory.length);
});

function contactRowsFor(task, collateral) {
  const target = Array.isArray(collateral) ? collateral[0] : collateral;
  return task.visibleContacts?.[target?.id] || [];
}

test("executor choices include all applicable named contacts, keyed by their source", () => {
  const task = { visibleContacts: { "COL-1": [
    { source: "application", contactKey: "contact-1", role: "Залогодатель", name: "Мария Петрова", phone: "+7 900 000-00-01" },
    { source: "task", taskContactId: "task-contact-2", role: "Представитель залогодателя", name: "Иван Иванов", phone: "+7 900 000-00-02" },
    { contactKey: "empty", role: "Контакт на объекте", name: "", phone: "+7 900 000-00-03" }
  ] } };
  const context = run(assignmentFunctions, {
    uniqueItems: (items) => [...new Set(items)],
    employeeDirectory: [
      { name: "Анна Кузнецова", login: "anna.kuznetsova", role: "Специалист осмотра", phone: "+7 913 000-00-01" },
      { name: "Дмитрий Орлов", login: "dmitry.orlov", role: "Оценщик", phone: "+7 913 000-00-02" }
    ],
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (task) => task.inspectionVisitMethod,
    getInspectionTaskContactRows: contactRowsFor,
    getInspectionContactKey: (contact) => contact.contactKey || contact.name
  }, ["getInspectionExecutorContactOptions", "getInspectionExecutorOptions", "getInspectionExecutorEmployeeOptions", "getInspectionCommonExecutorOptions"]);

  task.inspectionVisitMethod = "Мобильный оценщик (МО)";
  const options = context.getInspectionExecutorOptions(task, { id: "COL-1" });
  assert.deepEqual(JSON.parse(JSON.stringify(options.map(({ selectionKey, name, role }) => ({ selectionKey, name, role })))), [
    { selectionKey: "contact:contact-1", name: "Мария Петрова", role: "Залогодатель" },
    { selectionKey: "task:task-contact-2", name: "Иван Иванов", role: "Представитель залогодателя" }
  ]);
});

test("mobile executor choices include blank-role applicable contacts and exclude contacts for other objects", () => {
  const task = { id: "TSK-1", applicationId: "APP-1" };
  const application = {
    collaterals: [{ id: "COL-1" }, { id: "COL-2" }],
    contacts: [
      { id: "blank-role", role: "", name: "Контакт без роли", phone: "+7 900 000-00-01", applyScope: "collateral", applyValue: "COL-1" },
      { id: "custom-role", role: "Представитель по доверенности", name: "Контакт со свободной ролью", phone: "+7 900 000-00-02", applyScope: "application", applyValue: "" },
      { id: "other-object", role: "Залогодатель", name: "Контакт другого объекта", phone: "+7 900 000-00-03", applyScope: "collateral", applyValue: "COL-2" }
    ]
  };
  let context;
  const source = [
    extract("normalizeApplicationContactRow", "getDraftApplicationContacts"),
    extract("doesApplicationContactApplyToTarget", "addApplicationContactRow"),
    extract("getInspectionApplicableApplicationContacts", "getInspectionContactKey"),
    `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("getInspectionExecutorContactSelectionKey", "getInspectionExecutorContactOptions")}\n${extract("getInspectionExecutorContactOptions", "isMobileAssessorInspectionTask")}`
  ].join("\n");
  context = run(source, {
    uniqueItems: (items) => [...new Set(items)],
    parseListValue: () => [],
    getNormalizedApplicationContactBinding: (contact) => ({ scope: contact.applyScope, value: contact.applyValue }),
    getTaskApplication: () => application,
    getApplicationCollaterals: (value) => value.collaterals,
    getApplicationContactRows: (value) => value.contacts,
    getInspectionContactKey: (contact) => contact.id,
    getInspectionTaskContactRows: (currentTask, [collateral]) => context.getInspectionApplicableApplicationContacts(currentTask, collateral)
  }, [
    "normalizeApplicationContactRow",
    "doesApplicationContactApplyToTarget",
    "getInspectionApplicableApplicationContacts",
    "getInspectionExecutorContactSelectionKey",
    "getInspectionExecutorContactOptions"
  ]);

  const options = context.getInspectionExecutorContactOptions(task, { id: "COL-1" });
  assert.deepEqual(JSON.parse(JSON.stringify(options.map(({ selectionKey, name, role }) => ({ selectionKey, name, role })))), [
    { selectionKey: "contact:blank-role", name: "Контакт без роли", role: "" },
    { selectionKey: "contact:custom-role", name: "Контакт со свободной ролью", role: "Представитель по доверенности" }
  ]);
});

test("executor source follows method: any applicable contact for mobile, bank employees otherwise", () => {
  const task = { visibleContacts: { "COL-1": [
    { source: "application", contactKey: "owner", role: "Залогодатель", name: "Мария Петрова", phone: "+7 900 000-00-01" }
  ] } };
  const context = run(assignmentFunctions, {
    uniqueItems: (items) => [...new Set(items)],
    employeeDirectory: [
      { name: "Анна Кузнецова", login: "anna.kuznetsova", role: "Специалист осмотра", phone: "+7 913 000-00-01" },
      { name: "Дмитрий Орлов", login: "dmitry.orlov", role: "Оценщик", phone: "+7 913 000-00-02" }
    ],
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (currentTask) => currentTask.inspectionVisitMethod,
    getInspectionTaskContactRows: contactRowsFor,
    getInspectionContactKey: (contact) => contact.contactKey
  }, ["getInspectionExecutorOptions", "getInspectionCommonExecutorOptions"]);
  const collateral = { id: "COL-1" };

  task.inspectionVisitMethod = "Мобильный оценщик (МО)";
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionExecutorOptions(task, collateral).map((item) => item.selectionKey))), ["contact:owner"]);
  task.inspectionVisitMethod = "Сюрвейер (СК)";
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionExecutorOptions(task, collateral).map((item) => item.selectionKey))), ["employee:Анна Кузнецова", "employee:Дмитрий Орлов"]);
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionExecutorOptions(task, collateral).map(({ name, login, role, phone }) => ({ name, login, role, phone })))), [
    { name: "Анна Кузнецова", login: "anna.kuznetsova", role: "Специалист осмотра", phone: "+7 913 000-00-01" },
    { name: "Дмитрий Орлов", login: "dmitry.orlov", role: "Оценщик", phone: "+7 913 000-00-02" }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionCommonExecutorOptions(task, [collateral]).map((item) => item.source))), ["employee", "employee"]);
});

test("an assigned contact, manual executor and explicit unassignment are independent of contact role", () => {
  const task = { visibleContacts: { "COL-1": [
    { contactKey: "owner", role: "Залогодатель", name: "Мария Петрова", phone: "+7 900 000-00-01" },
    { contactKey: "site", role: "Контакт на объекте", name: "Иван Иванов", phone: "+7 900 000-00-02" }
  ] } };
  const context = run(assignmentFunctions, {
    employeeDirectory: [],
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (currentTask) => currentTask.inspectionVisitMethod,
    getInspectionTaskContactRows: contactRowsFor,
    getInspectionContactKey: (contact) => contact.contactKey
  }, ["getInspectionExecutorContact"]);
  const collateral = { id: "COL-1" };

  task.inspectionVisitMethod = "Мобильный оценщик (МО)";
  task.inspectionExecutorAssignments = { "COL-1": { mode: "contact", contactKey: "contact:owner", name: "Снимок", phone: "старый" } };
  assert.equal(context.getInspectionExecutorContact(task, collateral).name, "Мария Петрова");
  task.inspectionExecutorAssignments["COL-1"] = { mode: "manual", name: "Василий Орлов", phone: "+7 900 000-00-03" };
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionExecutorContact(task, collateral))), {
    mode: "manual", name: "Василий Орлов", phone: "+7 900 000-00-03", role: "Исполнитель выезда",
    source: "manual", selectionKey: "__manual__"
  });
  task.inspectionExecutorAssignments["COL-1"] = { mode: "none" };
  assert.equal(context.getInspectionExecutorContact(task, collateral), null);
});

test("executor selector shows only itself while assignment is empty", () => {
  const render = extract("renderInspectionExecutorAssignmentFields", "ensureInspectionActualIndividualModel");
  const context = run(`const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${render}`, {
    escapeHtml: (value) => String(value ?? ""),
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorContact: () => null,
    getInspectionExecutorSelectionValue: () => ""
  }, ["renderInspectionExecutorAssignmentFields"]);
  const html = context.renderInspectionExecutorAssignmentFields({ id: "s-1" }, { id: "COL-1" }, { options: [] })[0].html;

  assert.match(html, /inspection-executor-assignment-row mode-none/);
  assert.match(html, /Исполнитель выезда/);
  assert.match(html, /Выберите контакт клиента/);
  assert.match(html, /inspection-executor-name-field" hidden/);
  assert.match(html, /inspection-executor-phone-field" hidden/);
});

test("manual assignment shows selector, name and phone in one three-column row", () => {
  const render = extract("renderInspectionExecutorAssignmentFields", "ensureInspectionActualIndividualModel");
  const task = { id: "s-1", inspectionExecutorAssignments: { "COL-1": { mode: "manual", name: "Василий Орлов", phone: "+7 900 000-00-03" } } };
  const context = run(`const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${render}`, {
    escapeHtml: (value) => String(value ?? ""),
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorContact: () => ({ mode: "manual", name: "Василий Орлов", phone: "+7 900 000-00-03" }),
    getInspectionExecutorSelectionValue: () => "__manual__"
  }, ["renderInspectionExecutorAssignmentFields"]);
  const fields = context.renderInspectionExecutorAssignmentFields(task, { id: "COL-1" }, {
    options: [{ selectionKey: "contact:owner", name: "Мария Петрова", role: "Залогодатель", phone: "+7 900 000-00-01", assignmentMode: "contact" }]
  });
  const html = fields.map((field) => field.html).join("");
  assert.match(html, /inspection-executor-assignment-row mode-manual/);
  assert.match(html, /Мария Петрова · Залогодатель/);
  assert.doesNotMatch(html, /Мария Петрова · Залогодатель · \+7 900 000-00-01/);
  assert.match(html, /Выберите контакт клиента/);
  assert.match(html, /value="__manual__"[^>]*selected>Ввести вручную/);
  assert.match(html, /task-field-label">ФИО исполнителя/);
  assert.match(html, /value="Василий Орлов"[^>]*data-inspection-executor-assignment-field="name"/);
  assert.match(html, /value="\+7 900 000-00-03"[^>]*data-inspection-executor-assignment-field="phone"/);
  assert.doesNotMatch(html, /data-inspection-executor-assignment-field="phone"[^>]*readonly/);
});

test("selected contact shows name and role in selector, with only its phone beside it", () => {
  const render = extract("renderInspectionExecutorAssignmentFields", "ensureInspectionActualIndividualModel");
  const context = run(`const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${render}`, {
    escapeHtml: (value) => String(value ?? ""),
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorContact: () => ({ source: "contact", name: "Мария Петрова", role: "Залогодатель", phone: "+7 900 000-00-01" }),
    getInspectionExecutorSelectionValue: () => "contact:owner"
  }, ["renderInspectionExecutorAssignmentFields"]);
  const html = context.renderInspectionExecutorAssignmentFields({ id: "s-1" }, { id: "COL-1" }, {
    options: [{ selectionKey: "contact:owner", name: "Мария Петрова", role: "Залогодатель", phone: "+7 900 000-00-01", assignmentMode: "contact" }]
  })[0].html;

  assert.match(html, /inspection-executor-assignment-row mode-contact/);
  assert.match(html, /Мария Петрова · Залогодатель/);
  assert.match(html, /value="\+7 900 000-00-01"[^>]*readonly/);
  assert.match(html, /inspection-executor-name-field" hidden/);
  assert.doesNotMatch(html, /Мария Петрова · Залогодатель · \+7 900 000-00-01/);
});

test("bank employee selection displays directory role and keeps its phone read-only", () => {
  const render = extract("renderInspectionExecutorAssignmentFields", "ensureInspectionActualIndividualModel");
  const context = run(`const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${render}`, {
    escapeHtml: (value) => String(value ?? ""),
    isMobileAssessorInspectionTask: () => false,
    getInspectionExecutorContact: () => ({ mode: "employee", source: "employee", selectionKey: "employee:Анна Кузнецова", name: "Анна Кузнецова", role: "Специалист осмотра", phone: "+7 913 000-00-01" }),
    getInspectionExecutorSelectionValue: () => "employee:Анна Кузнецова"
  }, ["renderInspectionExecutorAssignmentFields"]);
  const fields = context.renderInspectionExecutorAssignmentFields({
    id: "s-1",
    inspectionVisitMethod: "Сюрвейер (СК)",
    inspectionExecutorAssignments: { "COL-1": { mode: "employee", employeeKey: "employee:Анна Кузнецова", employeeName: "Анна Кузнецова", name: "Анна Кузнецова", phone: "+7 913 000-00-01" } }
  }, { id: "COL-1" }, {
    options: [{ selectionKey: "employee:Анна Кузнецова", name: "Анна Кузнецова", login: "anna.kuznetsova", role: "Специалист осмотра", phone: "+7 913 000-00-01", source: "employee", assignmentMode: "employee" }]
  });
  const html = fields.map((field) => field.html).join("");

  assert.match(html, /Выберите сотрудника банка/);
  assert.match(html, /Анна Кузнецова · Специалист осмотра/);
  assert.match(html, /value="employee:Анна Кузнецова"[^>]*data-assignment-mode="employee"[^>]*selected/);
  assert.match(html, /value="\+7 913 000-00-01"[^>]*data-inspection-executor-assignment-field="phone"/);
  assert.match(html, /<input type="tel"[^>]*readonly[^>]*data-inspection-executor-assignment-field="phone"/);
});

test("an assignment from the previous inspection method stays saved but unavailable after the method changes", () => {
  const executor = extract("getInspectionExecutorContact", "getInspectionExecutorSelectionValue");
  const selection = extract("getInspectionExecutorSelectionValue", "getInspectionApplicableApplicationContacts");
  const render = extract("renderInspectionExecutorAssignmentFields", "ensureInspectionActualIndividualModel");
  const task = {
    id: "s-1",
    inspectionVisitMethod: "Мобильный оценщик (МО)",
    inspectionExecutorAssignments: {
      "COL-1": { mode: "employee", employeeKey: "employee:Анна Кузнецова", employeeName: "Анна Кузнецова", role: "Специалист осмотра", name: "Анна Кузнецова", phone: "+7 913 000-00-01" }
    }
  };
  const savedBeforeRender = JSON.parse(JSON.stringify(task.inspectionExecutorAssignments));
  const context = run(`const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${executor}\n${selection}\n${render}`, {
    escapeHtml: (value) => String(value ?? ""),
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorOptions: () => [],
    getInspectionExecutorEmployeeOptions: () => [],
    getInspectionExecutorContactOptions: () => []
  }, ["getInspectionExecutorContact", "getInspectionExecutorSelectionValue", "renderInspectionExecutorAssignmentFields"]);

  const current = context.getInspectionExecutorContact(task, { id: "COL-1" });
  const fields = context.renderInspectionExecutorAssignmentFields(task, { id: "COL-1" }, { options: [] });
  const html = fields.map((field) => field.html).join("");

  assert.equal(current.unavailable, true);
  assert.equal(current.source, "employee");
  assert.equal(current.name, "Анна Кузнецова");
  assert.equal(context.getInspectionExecutorSelectionValue(task, { id: "COL-1" }), "employee:Анна Кузнецова");
  assert.match(html, /Анна Кузнецова · Специалист осмотра · назначение недоступно для выбранного способа/);
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionExecutorAssignments)), savedBeforeRender);
});

test("switching bulk assignment from contact to manual clears contact phone and stale manual values", () => {
  const source = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("syncInspectionExecutorAssignmentControls", "updateInspectionExecutorAssignmentField")}`;
  const nameField = { value: "Старое ФИО", hidden: true };
  const phoneField = { value: "+7 900 000-00-01", readOnly: true };
  const form = {
    querySelector: (selector) => selector.includes('"name"') ? nameField : phoneField
  };
  const sourceField = {
    value: "__manual__",
    dataset: { inspectionExecutorMode: "contact" },
    selectedOptions: [{ dataset: { assignmentMode: "manual", phone: "+7 900 000-00-01" } }],
    closest: () => form
  };
  const context = run(source, {}, ["syncInspectionExecutorAssignmentControls"]);

  context.syncInspectionExecutorAssignmentControls(sourceField);

  assert.equal(nameField.value, "");
  assert.equal(nameField.hidden, false);
  assert.equal(phoneField.value, "");
  assert.equal(phoneField.readOnly, false);
  assert.equal(sourceField.dataset.inspectionExecutorMode, "manual");
});

test("switching bank employees loads the selected employee phone from the directory", () => {
  const source = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("syncInspectionExecutorAssignmentControls", "updateInspectionExecutorAssignmentField")}`;
  const nameField = { value: "Скрытое ручное ФИО", hidden: true };
  const phoneField = { value: "+7 913 000-00-01", readOnly: false };
  const form = { querySelector: (selector) => selector.includes('"name"') ? nameField : phoneField };
  const sourceField = {
    value: "employee:Дмитрий Орлов",
    dataset: { inspectionExecutorMode: "employee", inspectionExecutorSelection: "employee:Анна Кузнецова" },
    selectedOptions: [{ dataset: { assignmentMode: "employee", phone: "+7 913 000-00-02" } }],
    closest: () => form
  };
  const context = run(source, {}, ["syncInspectionExecutorAssignmentControls"]);

  context.syncInspectionExecutorAssignmentControls(sourceField);

  assert.equal(phoneField.value, "+7 913 000-00-02");
  assert.equal(phoneField.readOnly, true);
  assert.equal(sourceField.dataset.inspectionExecutorSelection, "employee:Дмитрий Орлов");
});

test("object assignment edits persist separately and do not mutate a contact row", () => {
  const source = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("updateInspectionExecutorAssignmentField", "updateInspectionActualField")}`;
  const task = { id: "s-1", visibleContacts: {}, contactRows: [{ id: "contact-1", name: "Мария Петрова" }] };
  const contact = { selectionKey: "contact:contact-1", name: "Мария Петрова", phone: "+7 900 000-00-01", role: "Залогодатель" };
  const context = run(source, {
    isMobileAssessorInspectionTask: () => true,
    getTask: () => task,
    getCollateral: () => ({ id: "COL-1" }),
    isTaskCollateralExcluded: () => false,
    getInspectionExecutorOptions: () => [contact],
    clone: (value) => JSON.parse(JSON.stringify(value)),
    persistTaskState: () => true,
    addToast: () => {},
    render: () => {}
  }, ["updateInspectionExecutorAssignmentField"]);
  context.updateInspectionExecutorAssignmentField({
    dataset: { task: "s-1", collateral: "COL-1", inspectionExecutorAssignmentField: "source" },
    value: "contact:contact-1"
  });
  context.updateInspectionExecutorAssignmentField({
    dataset: { task: "s-1", collateral: "COL-1", inspectionExecutorAssignmentField: "source" },
    value: "__manual__"
  });
  context.updateInspectionExecutorAssignmentField({
    dataset: { task: "s-1", collateral: "COL-1", inspectionExecutorAssignmentField: "name" },
    value: "Василий Орлов"
  });
  context.updateInspectionExecutorAssignmentField({
    dataset: { task: "s-1", collateral: "COL-1", inspectionExecutorAssignmentField: "phone" },
    value: "+7 900 000-00-03"
  });

  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionExecutorAssignments)), {
    "COL-1": { mode: "manual", name: "Василий Орлов", phone: "+7 900 000-00-03" }
  });
  assert.deepEqual(task.contactRows, [{ id: "contact-1", name: "Мария Петрова" }]);
});

test("employee assignment stores directory identity and phone per object without creating a contact", () => {
  const source = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("updateInspectionExecutorAssignmentField", "updateInspectionActualField")}`;
  const task = { id: "s-1", inspectionVisitMethod: "Выездной сотрудник", contactRows: [{ id: "contact-1", name: "Клиент" }] };
  const employee = { selectionKey: "employee:Анна Кузнецова", name: "Анна Кузнецова", login: "anna.kuznetsova", role: "Специалист осмотра", phone: "+7 913 000-00-01", source: "employee", assignmentMode: "employee" };
  const context = run(source, {
    getTask: () => task,
    getCollateral: () => ({ id: "COL-1" }),
    isTaskCollateralExcluded: () => false,
    getInspectionExecutorOptions: () => [employee],
    clone: (value) => JSON.parse(JSON.stringify(value)),
    persistTaskState: () => true,
    addToast: () => {},
    render: () => {}
  }, ["updateInspectionExecutorAssignmentField"]);

  context.updateInspectionExecutorAssignmentField({
    dataset: { task: "s-1", collateral: "COL-1", inspectionExecutorAssignmentField: "source" },
    value: "employee:Анна Кузнецова"
  });
  assert.equal(context.updateInspectionExecutorAssignmentField({
    dataset: { task: "s-1", collateral: "COL-1", inspectionExecutorAssignmentField: "phone" },
    value: "+7 999 999-99-99"
  }), false);
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionExecutorAssignments)), {
    "COL-1": { mode: "employee", employeeKey: "employee:Анна Кузнецова", employeeName: "Анна Кузнецова", employeeLogin: "anna.kuznetsova", role: "Специалист осмотра", name: "Анна Кузнецова", phone: "+7 913 000-00-01" }
  });
  assert.deepEqual(task.contactRows, [{ id: "contact-1", name: "Клиент" }]);
});

test("bulk contact options include only contacts shared identically by every selected object", () => {
  const source = extract("getInspectionCommonExecutorOptions", "getInspectionExecutorContact");
  const context = run(source, {
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorEmployeeOptions: () => [],
    getInspectionExecutorContactOptions: (_task, collateral) => collateral.id === "COL-1"
      ? [
        { selectionKey: "contact:common", name: "Мария Петрова", phone: "+7 900 000-00-01" },
        { selectionKey: "contact:one", name: "Иван Иванов", phone: "+7 900 000-00-02" }
      ]
      : [
        { selectionKey: "contact:common", name: "Мария Петрова", phone: "+7 900 000-00-01" },
        { selectionKey: "contact:one", name: "Другое имя", phone: "+7 900 000-00-02" }
      ]
  }, ["getInspectionCommonExecutorOptions"]);

  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionCommonExecutorOptions({}, [{ id: "COL-1" }, { id: "COL-2" }]))), [
    { selectionKey: "contact:common", name: "Мария Петрова", phone: "+7 900 000-00-01" }
  ]);
});

test("bulk bank employee assignment is copied independently to each selected object", () => {
  const source = extract("applyInspectionBulkExecutorAssignment", "updateInspectionWorkbenchFilters");
  const task = {};
  const context = run(source, {
    isMobileAssessorInspectionTask: () => false,
    getInspectionExecutorEmployeeOptions: () => [{ selectionKey: "employee:Дмитрий Орлов", name: "Дмитрий Орлов", login: "dmitry.orlov", role: "Оценщик", phone: "+7 913 000-00-02" }],
    getInspectionExecutorContact: () => null
  }, ["applyInspectionBulkExecutorAssignment"]);
  const incoming = { mode: "employee", employeeKey: "employee:Дмитрий Орлов", employeeName: "Дмитрий Орлов", employeeLogin: "dmitry.orlov", role: "Оценщик", name: "Дмитрий Орлов", phone: "+7 913 000-00-02" };

  assert.equal(context.applyInspectionBulkExecutorAssignment(task, { id: "COL-1" }, incoming, "replace"), true);
  assert.equal(context.applyInspectionBulkExecutorAssignment(task, { id: "COL-2" }, incoming, "replace"), true);
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionExecutorAssignments)), {
    "COL-1": { mode: "employee", employeeKey: "employee:Дмитрий Орлов", employeeName: "Дмитрий Орлов", employeeLogin: "dmitry.orlov", role: "Оценщик", name: "Дмитрий Орлов", phone: "+7 913 000-00-02" },
    "COL-2": { mode: "employee", employeeKey: "employee:Дмитрий Орлов", employeeName: "Дмитрий Орлов", employeeLogin: "dmitry.orlov", role: "Оценщик", name: "Дмитрий Орлов", phone: "+7 913 000-00-02" }
  });
});
