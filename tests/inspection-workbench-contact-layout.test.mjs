import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function extract(name, nextName) {
  const start = app.indexOf(`function ${name}(`);
  const end = app.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source must exist`);
  return app.slice(start, end);
}

function run(source, context, names) {
  vm.runInNewContext(`${source}\n${names.map((name) => `globalThis.${name} = ${name};`).join("\n")}`, context);
  return context;
}

function cssRule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return styles.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] || "";
}

test("contact role remains free text in both application and task contact editors", () => {
  const source = extract("renderContactPersonEditableCells", "createApplicationContactRow");
  const context = run(source, {
    escapeHtml: (value) => String(value ?? ""),
    formatContactCallDateValue: (value) => value
  }, ["renderContactPersonEditableCells"]);
  const html = context.renderContactPersonEditableCells({
    role: "Технический специалист клиента",
    name: "Иван Иванов",
    phone: "+7 900 000-00-01"
  }, "application-contact-field", 'data-index="0"');

  assert.match(html, /<input value="Технический специалист клиента" placeholder="Роль" required data-application-contact-field="role"/);
  assert.doesNotMatch(html, /<select[^>]*aria-label="Роль контактного лица"/);
});

test("checklist answer options form a compact vertical column beside the comment", () => {
  const checklist = extract("renderInspectionChecklistBlock", "isInspectionChecklistNegative");
  const context = run(checklist, {
    escapeHtml: (value) => String(value ?? ""),
    badge: () => "",
    isInspectionChecklistNegative: () => false,
    getInspectionChecklistCommentValue: () => ""
  }, ["renderInspectionChecklistBlock"]);
  const html = context.renderInspectionChecklistBlock({ id: "s-1" }, { id: "COL-1", type: "Недвижимость" }, {
    groups: [{ title: "Права", items: [{ code: "P-1", name: "Право собственности", selected: {}, values: [
      { code: "ok", label: "Подтверждено" }, { code: "bad", label: "Не подтверждено" }
    ] }] }]
  });

  assert.match(html, /class="inspection-factor-options"/);
  assert.match(html, /class="inspection-check-comment"/);
  assert.match(cssRule(".inspection-check-row"), /grid-template-areas:\s*"factor factor"\s*"answer comment"/);
  assert.match(cssRule(".inspection-factor-options"), /grid-template-columns:\s*minmax\(0,\s*1fr\);[\s\S]*gap:\s*2px/);
  assert.match(cssRule(".inspection-check-comment"), /align-self:\s*stretch/);
  assert.match(cssRule(".inspection-check-comment textarea"), /flex:\s*1/);
  assert.match(styles, /\.inspection-check-row\s*\{\s*grid-template-columns:\s*1fr;\s*grid-template-areas:\s*"factor"\s*"answer"\s*"comment"/);
});

test("object and bulk factual parameter forms share compact dates and executor assignment layout", () => {
  const panelSource = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("renderInspectionActualParametersPanel", "renderInspectionExecutorAssignmentFields")}\n${extract("renderInspectionExecutorAssignmentFields", "ensureInspectionActualIndividualModel")}`;
  const captured = {};
  const panelContext = run(panelSource, {
    escapeHtml: (value) => String(value ?? ""),
    getTaskCollaterals: () => [{ id: "COL-1" }],
    ensureInspectionObjectDataModel: () => {},
    ensureInspectionActualIndividualModel: () => {},
    getInspectionActualParameters: () => ({ dateTime: "2026-12-01T10:00", address: "Адрес", executor: "Иванов Иван" }),
    hasIndividualInspectionParameters: () => false,
    getInspectionActualParametersForCollateral: () => ({ dateTime: "2026-12-01T10:00", address: "Адрес", executor: "Иванов Иван", executorPhone: "+7 900 000-00-01" }),
    getInspectionExecutorContactOptions: () => [{ selectionKey: "contact:c1", name: "Иванов Иван", role: "Контакт на объекте", phone: "+7 900 000-00-01" }],
    getInspectionExecutorOptions: () => [{ selectionKey: "contact:c1", name: "Иванов Иван", role: "Контакт на объекте", phone: "+7 900 000-00-01", assignmentMode: "contact" }],
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorContact: () => ({ selectionKey: "contact:c1", name: "Иванов Иван", role: "Контакт на объекте", phone: "+7 900 000-00-01", source: "contact", assignmentMode: "contact" }),
    getInspectionExecutorSelectionValue: () => "contact:c1",
    renderTaskFormGrid: (fields, className) => { captured[className] = fields; return `<div class="${className}"></div>`; }
  }, ["renderInspectionActualParametersPanel"]);
  const panel = panelContext.renderInspectionActualParametersPanel({ id: "s-1" }, [{ id: "COL-1" }], {
    scope: "object", collateral: { id: "COL-1" }
  });
  const panelGrid = captured["task-form-grid compact inspection-actual-parameters-grid"];
  assert.deepEqual(JSON.parse(JSON.stringify(panelGrid.map((field) => field.label))), [
    "Дата и время посещения", "Адрес проведения осмотра", "Исполнитель выезда"
  ]);
  assert.match(panelGrid[2].html, /ФИО исполнителя/);
  assert.match(panelGrid[2].html, /Телефон исполнителя/);
  assert.match(panelGrid[2].html, /inspection-executor-assignment-row mode-contact/);
  assert.match(panel, /inspection-actual-parameters-grid/);
  assert.match(styles, /\.task-form-grid\.compact\.inspection-actual-parameters-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(styles, /\.task-form-grid\.compact\.inspection-actual-parameters-grid \.task-field\s*\{[^}]*color:\s*var\(--muted\);/s);

  const modalSource = `${panelSource}\n${extract("renderInspectionBulkUpdateModal", "openInspectionBulkUpdate")}`;
  const modalContext = run(modalSource, {
    state: { modal: { taskId: "s-1" } },
    getTask: () => ({ id: "s-1" }),
    getInspectionWorkspaceState: () => ({ selectedIds: ["COL-1"] }),
    getInspectionActiveCollaterals: () => [{ id: "COL-1" }],
    getCollateral: () => ({ id: "COL-1", type: "Недвижимость" }),
    getInspectionCommonExecutorOptions: () => [{ selectionKey: "contact:c1", name: "Иванов Иван", role: "Контакт на объекте", phone: "+7 900 000-00-01", assignmentMode: "contact" }],
    isMobileAssessorInspectionTask: () => true,
    getInspectionVisitMethod: () => "Мобильный оценщик (МО)",
    normalizeInspectionVisitMethod: (value) => value,
    isRealEstateCollateralType: () => true,
    escapeHtml: (value) => String(value ?? ""),
    getInspectionResolutionResultOptions: () => [],
    INSPECTION_PROBLEM_MARKER_OPTIONS: [],
    renderTaskMultiSelectField: () => "",
    renderTaskFormGrid: (fields, className) => "<div class=\"" + className + "\">" + fields.map((field) => field.type === "custom" ? field.html : "<label>" + field.label + "</label>").join("") + "</div>"
  }, ["renderInspectionBulkUpdateModal"]);
  const modal = modalContext.renderInspectionBulkUpdateModal();
  assert.ok(modal.indexOf("Дата и время посещения") < modal.indexOf("Адрес проведения осмотра"));
  assert.ok(modal.indexOf("Адрес проведения осмотра") < modal.indexOf("Исполнитель выезда"));
  assert.ok(modal.indexOf("Исполнитель выезда") < modal.indexOf("Телефон исполнителя"));
  assert.match(modal, /inspection-actual-parameters-grid inspection-bulk-actual-parameters-grid/);
  assert.match(modal, /inspection-executor-assignment-row mode-none/);
  assert.match(cssRule(".inspection-bulk-actual-parameters-grid"), /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
});

test("inspection executor display always follows the contact name, not stale or generic values", () => {
  const source = extract("getInspectionActualParametersForCollateral", "getInspectionActualParameters");
  const context = run(source, {
    getFieldInspectionResult: (task, collateral) => task.fieldInspectionResults?.[collateral.id] || null,
    getInspectionExecutorContact: (task, collateral) => task.contacts?.[collateral.id] || null
  }, ["getInspectionActualParametersForCollateral"]);
  const task = {
    contacts: { "COL-1": { name: "Иванов Иван Иванович", phone: "+7 900 000-00-01" } },
    inspectionActualByCollateral: { "COL-1": { executor: "Ответственный на объекте", executorPhone: "+7 999 999-99-99" } },
    fieldInspectionResults: { "COL-1": { executor: "Сотрудник залоговой службы" } }
  };
  const values = context.getInspectionActualParametersForCollateral(task, { id: "COL-1" }, {});
  assert.equal(values.executor, "Иванов Иван Иванович");
  assert.equal(values.executorPhone, "+7 900 000-00-01");
  task.contacts["COL-1"] = null;
  assert.equal(context.getInspectionActualParametersForCollateral(task, { id: "COL-1" }, {}).executor, "");

  const contactNameSource = extract("getSupplierContactName", "getAlternateContactPhone");
  const nameContext = run(contactNameSource, {}, ["getSupplierContactName"]);
  assert.equal(nameContext.getSupplierContactName({ type: "Воздушные суда" }), "Александр Иванов");
  assert.doesNotMatch(contactNameSource, /Ответственный на объекте/);
});

test("bulk contact assignment is stored separately on every object without editing contact rows", () => {
  const source = `${extract("applyInspectionBulkUpdate", "updateInspectionWorkbenchFilters")}`;
  const collateralById = new Map([
    ["COL-1", { id: "COL-1", type: "Недвижимость" }],
    ["COL-2", { id: "COL-2", type: "Недвижимость" }]
  ]);
  const baseContacts = {
    "COL-1": { selectionKey: "contact:app-contact", role: "Представитель залогодателя", name: "Мария Петрова", phone: "+7 900 000-00-01" },
    "COL-2": { selectionKey: "contact:app-contact", role: "Представитель залогодателя", name: "Мария Петрова", phone: "+7 900 000-00-01" }
  };
  const task = {
    id: "s-1",
    history: [],
    inspectionActualByCollateral: {},
    inspectionPlanByCollateral: {},
    inspectionResolutions: {},
    applicationContacts: [{ id: "app-contact", name: "Мария Петрова", phone: "+7 900 000-00-01" }]
  };
  const context = run(source, {
    isMobileAssessorInspectionTask: () => true,
    ensureInspectionObjectDataModel: () => {},
    getTaskCollaterals: () => [...collateralById.values()],
    getInspectionActiveCollaterals: () => [...collateralById.values()],
    uniqueItems: (items) => [...new Set(items)],
    getInspectionExecutorContact: (currentTask, collateral) => currentTask.inspectionExecutorAssignments?.[collateral.id] || null,
    getInspectionExecutorContactOptions: (_currentTask, collateral) => [baseContacts[collateral.id]],
    getInspectionCommonExecutorOptions: (_currentTask, collaterals) => collaterals.map((collateral) => baseContacts[collateral.id]).slice(0, 1),
    clone: (value) => JSON.parse(JSON.stringify(value)),
    addTaskHistoryEvent: (currentTask, event) => currentTask.history.push(event),
    persistTaskState: () => true,
    getCollateralObjectIdentifier: (collateral) => collateral.id,
    isRealEstateCollateralType: () => false
  }, ["applyInspectionBulkUpdate"]);

  const result = context.applyInspectionBulkUpdate(task, ["COL-1", "COL-2"], {
    executorAssignment: { mode: "contact", contactKey: "contact:app-contact" }
  }, "replace");
  assert.equal(result.updated, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionExecutorAssignments)), {
    "COL-1": { mode: "contact", contactKey: "contact:app-contact", name: "Мария Петрова", phone: "+7 900 000-00-01" },
    "COL-2": { mode: "contact", contactKey: "contact:app-contact", name: "Мария Петрова", phone: "+7 900 000-00-01" }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(task.applicationContacts)), [{ id: "app-contact", name: "Мария Петрова", phone: "+7 900 000-00-01" }]);
  assert.equal(task.inspectionContacts, undefined);
  assert.equal(context.getInspectionExecutorContact(task, collateralById.get("COL-1")).name, "Мария Петрова");
  assert.equal(context.getInspectionExecutorContact(task, collateralById.get("COL-2")).name, "Мария Петрова");
});

test("bulk manual assignment does not create a contact row", () => {
  const source = extract("applyInspectionBulkExecutorAssignment", "updateInspectionWorkbenchFilters");
  const task = {};
  const context = run(source, {
    getInspectionExecutorContact: () => null,
    getInspectionExecutorContactOptions: () => []
  }, ["applyInspectionBulkExecutorAssignment"]);
  assert.equal(context.applyInspectionBulkExecutorAssignment(task, { id: "COL-3" }, {
    mode: "manual", name: "Иван Иванов", phone: "+7 900 000-00-03"
  }, "replace"), true);
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionExecutorAssignments)), {
    "COL-3": { mode: "manual", name: "Иван Иванов", phone: "+7 900 000-00-03" }
  });
  assert.equal(task.inspectionContacts, undefined);
});

test("standard and mobile inspection task cards keep contacts on the work tab after reset", () => {
  const predicates = extract("normalizeTaskType", "getInspectionFormat");
  const tabs = extract("renderTaskCardTabContent", "getInspectionWorkspaceState");
  const context = run(`${predicates}\n${tabs}`, {
    renderTaskCollateralContext: () => "context",
    renderTaskDocumentsPanel: () => "documents",
    renderTaskMainAdditionalBlocks: () => "other",
    renderTaskMainInspectionContactsGroup: () => "contacts on main",
    renderInspectionWorkArea: () => "contacts on work"
  }, ["isInspectionWorkTaskType", "renderTaskCardTabContent"]);
  for (const type of ["Первичный осмотр", "Выездной осмотр"]) {
    const task = { id: "s-1", type };
    const main = context.renderTaskCardTabContent("main", task, null, [], []);
    const work = context.renderTaskCardTabContent("object", task, null, [], []);
    assert.doesNotMatch(main, /contacts on main/);
    assert.match(work, /contacts on work/);
  }
  assert.match(app, /localStorage\.removeItem\(TASK_STATE_STORAGE_KEY\);\s*window\.location\.reload\(\);/);
});

test("application contact executor fields are editable and persist as task overrides", () => {
  const renderStart = app.indexOf("function renderInspectionTaskContactsPanel(");
  const renderEnd = app.indexOf("\nfunction renderInspectionContactRow", renderStart);
  assert.ok(renderStart >= 0 && renderEnd > renderStart);
  const renderSource = app.slice(renderStart, renderEnd);
  const renderContext = run(renderSource, {
    getTaskCollaterals: () => [{ id: "COL-1" }],
    getInspectionTaskContactRows: () => [{ source: "application", contactKey: "contact-1", role: "Контакт на объекте", name: "Иванов Иван", phone: "+7 900 000-00-01", initiatorComment: "Назначено инициатором", executorComment: "Позвонить завтра", callDate: "2026-12-03" }],
    escapeHtml: (value) => String(value ?? ""),
    getTaskContactApplicabilityLabel: () => "Вся заявка",
    formatContactCallDateValue: (value) => value,
    renderContactPersonsBlock: ({ contacts, renderRow }) => contacts.map(renderRow).join("")
  }, ["renderInspectionTaskContactsPanel"]);
  const row = renderContext.renderInspectionTaskContactsPanel({ id: "s-1" }, [{ id: "COL-1" }]);
  assert.match(row, /data-inspection-contact-field="executorComment"[^>]*data-task="s-1"[^>]*data-contact-key="contact-1"[^>]*data-contact-scope="task-application"/);
  assert.match(row, /data-inspection-contact-field="callDate"[^>]*data-task="s-1"[^>]*data-contact-key="contact-1"[^>]*data-contact-scope="task-application"/);
  assert.match(row, /Назначено инициатором/);
  assert.doesNotMatch(row, /data-inspection-contact-field="initiatorComment"/);

  const updateSource = extract("updateInspectionContactField", "updateInspectionResolutionField");
  const task = { id: "s-1" };
  const updateContext = run(updateSource, {
    getTask: () => task,
    clone: (value) => JSON.parse(JSON.stringify(value)),
    persistTaskState: () => true
  }, ["updateInspectionContactField"]);
  updateContext.updateInspectionContactField({
    dataset: { task: "s-1", contactKey: "contact-1", contactScope: "task-application", inspectionContactField: "executorComment" },
    value: "Согласовал доступ"
  });
  updateContext.updateInspectionContactField({
    dataset: { task: "s-1", contactKey: "contact-1", contactScope: "task-application", inspectionContactField: "callDate" },
    value: "2026-12-04 10:30"
  });
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionApplicationContactOverrides)), {
    "contact-1": { executorComment: "Согласовал доступ", callDate: "2026-12-04 10:30" }
  });

  const rowsContext = run(extract("getInspectionTaskContactRows", "renderInspectionTaskContactsPanel"), {
    getTaskApplication: () => ({}),
    getInspectionApplicableApplicationContacts: () => [{ contactKey: "contact-1", role: "Контакт на объекте", name: "Иванов Иван", phone: "+7 900 000-00-01", callDate: "2026-12-03" }],
    getAdditionalInspectionContactRows: () => [],
    getApplicationContactExecutorCommentSummary: () => "Старое значение"
  }, ["getInspectionTaskContactRows"]);
  const renderedContact = rowsContext.getInspectionTaskContactRows(task, [{ id: "COL-1" }])[0];
  assert.equal(renderedContact.executorComment, "Согласовал доступ");
  assert.equal(renderedContact.callDate, "2026-12-04 10:30");
});

test("failed saving an application contact override restores the prior value and notifies the user", () => {
  const task = {
    id: "s-1",
    inspectionApplicationContactOverrides: {
      "contact-1": { executorComment: "Предыдущее значение", callDate: "2026-12-03" },
      "contact-2": { executorComment: "Другой контакт" }
    }
  };
  const messages = [];
  const context = run(extract("updateInspectionContactField", "updateInspectionResolutionField"), {
    getTask: () => task,
    clone: (value) => JSON.parse(JSON.stringify(value)),
    persistTaskState: () => false,
    addToast: (...args) => messages.push(args)
  }, ["updateInspectionContactField"]);
  const input = {
    dataset: { task: "s-1", contactKey: "contact-1", contactScope: "task-application", inspectionContactField: "executorComment" },
    value: "Новое, но не сохраненное значение"
  };

  context.updateInspectionContactField(input);

  assert.equal(input.value, "Предыдущее значение");
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionApplicationContactOverrides)), {
    "contact-1": { executorComment: "Предыдущее значение", callDate: "2026-12-03" },
    "contact-2": { executorComment: "Другой контакт" }
  });
  assert.equal(messages.length, 1);
  assert.equal(messages[0][0], "Изменение не сохранено");
});
