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

function jsonClone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("legacy task-level visit values and results migrate to per-object records once", () => {
  const source = extract("ensureInspectionObjectDataModel", "hasIndividualInspectionParameters");
  const task = {
    id: "s-1126-0001",
    inspectionObjectDataModelVersion: 0,
    inspectionResultModelVersion: 3,
    inspectionGeneralResult: { result: "Положительный", comment: "Общий комментарий" },
    inspectionResolutions: { "COL-2": { individualResult: true, resolutionResult: "Отрицательный", resultComment: "Особый случай" } },
    fieldInspectionResults: { "COL-1": { completedAt: "2026-11-25 10:30", address: "Фактический адрес", executor: "Иванов" } }
  };
  let persisted = 0;
  const context = run(source, {
    ensureInspectionResultModel: () => {},
    getInspectionActualParameters: () => ({ dateTime: "2026-11-24T10:00", address: "Плановый адрес", executor: "Петров" }),
    getInspectionPlan: () => ({ dateTime: "", address: "", executor: "" }),
    formatInspectionDateTimeInput: (value) => String(value || "").replace(" ", "T").slice(0, 16),
    persistTaskState: () => { persisted += 1; }
  }, ["ensureInspectionObjectDataModel"]);
  const collaterals = [{ id: "COL-1", address: "Адрес из карточки" }, { id: "COL-2" }];

  assert.equal(context.ensureInspectionObjectDataModel(task, collaterals), true);
  assert.deepEqual(jsonClone(task.inspectionActualByCollateral["COL-1"]), {
    enabled: true,
    dateTime: "2026-11-25T10:30",
    address: "Фактический адрес",
    executor: "Иванов",
    executorPhone: ""
  });
  assert.deepEqual(jsonClone(task.inspectionResolutions["COL-1"]), {
    individualResult: true,
    resolutionResult: "Положительный",
    resultComment: "Общий комментарий"
  });
  assert.deepEqual(jsonClone(task.inspectionResolutions["COL-2"]), {
    individualResult: true,
    resolutionResult: "Отрицательный",
    resultComment: "Особый случай"
  });
  assert.equal(task.inspectionObjectDataModelVersion, 1);
  assert.equal(context.ensureInspectionObjectDataModel(task, collaterals), false);
  assert.equal(persisted, 1);
});

test("workbench search and result-state filters combine without dropping other objects", () => {
  const source = [
    extract("getInspectionWorkspaceState", "getInspectionWorkbenchObjectState"),
    extract("getInspectionWorkbenchObjectState", "filterInspectionWorkbenchCollaterals"),
    extract("filterInspectionWorkbenchCollaterals", "getInspectionChecklistProgress")
  ].join("\n");
  const results = { "COL-1": "", "COL-2": "Положительный", "COL-3": "Отрицательный" };
  const context = run(source, {
    state: { inspectionWorkspace: {} },
    getInspectionResolutionResultValue: (_result, _task, collateral) => results[collateral.id],
    getInspectionResolutionOverrides: (_task, collateral) => ({ markers: collateral.id === "COL-3" ? ["обременение"] : [] }),
    getInspectionActiveCollaterals: (_task, collaterals) => collaterals,
    getInspectionActualParametersForCollateral: (_task, collateral) => ({ address: collateral.address }),
    getCollateralObjectIdentifier: (collateral) => collateral.id,
    getCollateralName: (collateral) => collateral.name,
    getTaskCollateralPledgeContractText: () => "",
    escapeHtml: (value) => String(value ?? "")
  }, ["getInspectionWorkspaceState", "getInspectionWorkbenchObjectState", "filterInspectionWorkbenchCollaterals"]);
  const task = { id: "s-3" };
  const collaterals = [
    { id: "COL-1", name: "Склад", address: "Бердск, Северная, 1" },
    { id: "COL-2", name: "Цех", address: "Новосибирск, Центральная, 5" },
    { id: "COL-3", name: "Корпус", address: "Новосибирск, Северная, 4" }
  ];
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.filterInspectionWorkbenchCollaterals(task, collaterals, { search: "северная", filter: "all" }).map((item) => item.id))),
    ["COL-1", "COL-3"]
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.filterInspectionWorkbenchCollaterals(task, collaterals, { search: "", filter: "missing" }).map((item) => item.id))),
    ["COL-1"]
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.filterInspectionWorkbenchCollaterals(task, collaterals, { search: "северная", filter: "negative" }).map((item) => item.id))),
    ["COL-3"]
  );
});

test("checklist progress always uses the N of M format, including empty checklists", () => {
  const context = run(extract("getInspectionChecklistProgress", "getInspectionPhotoProgress"), {
    getInspectionFactorGroups: (_collateral, task) => task.groups
  }, ["getInspectionChecklistProgress"]);
  const task = { groups: [{ items: [{ code: "a" }, { code: "b" }, { code: "c" }] }], inspectionAnswers: { "COL-1": { a: "yes", b: "" } } };
  assert.equal(context.getInspectionChecklistProgress(task, { id: "COL-1" }), "1 из 3");
  assert.equal(context.getInspectionChecklistProgress({ groups: [{ items: [{ code: "a" }] }] }, { id: "COL-2" }), "0 из 1");
  assert.equal(context.getInspectionChecklistProgress({ groups: [] }, { id: "COL-3" }), "0 из 0");
});

test("workbench context displays unique pledgors and cities without adding hierarchy", () => {
  const context = run(extract("getInspectionWorkbenchContext", "renderInspectionWorkArea"), {
    uniqueItems: (values) => [...new Set(values)],
    getTaskCollateralGroupPledgors: (item) => item.pledgors,
    getTaskCollateralCity: (item, fallback) => item.city || fallback
  }, ["getInspectionWorkbenchContext"]);
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionWorkbenchContext([
    { pledgors: ["ООО Альфа"], city: "Новосибирск" },
    { pledgors: ["ООО Альфа"], city: "Новосибирск" }
  ]))), { pledgor: "ООО Альфа", city: "Новосибирск" });
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionWorkbenchContext([]))), { pledgor: "—", city: "—" });
});

test("workbench header separates context and helper text and omits the inline selection counter", () => {
  const renderStart = app.indexOf("function renderInspectionWorkArea(");
  const renderEnd = app.indexOf("\nfunction renderInspectionWorkbenchObjectRows", renderStart);
  const source = app.slice(renderStart, renderEnd);
  assert.match(source, /<h2>Объекты задачи<\/h2>[\s\S]*class="inspection-workbench-context"/);
  assert.match(source, /<p class="hint">Параметры и результаты ведутся отдельно/);
  assert.doesNotMatch(source, /data-inspection-work-selection-count|Выбрано:/);
  assert.match(styles, /\.inspection-workbench-heading\s*\{[^}]*margin-bottom:\s*12px;[^}]*padding-bottom:\s*0;[^}]*border-bottom:\s*0;/s);
  assert.match(styles, /\.panel-title\.inspection-workbench-heading\s*\{[^}]*padding-bottom:\s*0;[^}]*border-bottom:\s*0;/s);
  assert.match(styles, /\.inspection-workbench-context small\s*\{[^}]*font-size:\s*14px;/s);
  assert.match(styles, /\.inspection-workbench-context strong\s*\{[^}]*font-size:\s*14px;/s);
  assert.match(styles, /\.inspection-workbench-heading \.hint\s*\{[^}]*margin:\s*10px 0 0;/s);
  assert.match(styles, /\.panel-title\.inspection-workbench-heading\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0, 1fr\);/s);
});

test("bulk modal has separate factual and resolution sections and explicit button types", () => {
  const source = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("renderInspectionExecutorAssignmentFields", "ensureInspectionActualIndividualModel")}\n${extract("renderInspectionBulkUpdateModal", "openInspectionBulkUpdate")}`;
  const context = run(source, {
    state: { modal: { taskId: "s-1" } },
    getTask: () => ({ id: "s-1" }),
    getInspectionWorkspaceState: () => ({ selectedIds: ["COL-1"] }),
    getInspectionActiveCollaterals: () => [{ id: "COL-1" }],
    getCollateral: () => ({ id: "COL-1", type: "Недвижимость" }),
    getInspectionCommonExecutorOptions: () => [],
    isMobileAssessorInspectionTask: () => true,
    isRealEstateCollateralType: (type) => type === "Недвижимость",
    escapeHtml: (value) => String(value ?? ""),
    getInspectionResolutionResultOptions: () => ["Положительный", "Отрицательный"],
    INSPECTION_PROBLEM_MARKER_OPTIONS: ["обременение"],
    renderTaskMultiSelectField: ({ label, attrs }) => `<div ${attrs || ""}>${label}</div>`,
    renderTaskFormGrid: (fields, className) => '<div class="' + className + '">' + fields.map((field) => '<label ' + (field.attrs || '') + '>' + field.label + '</label>').join('') + '</div>'
  }, ["renderInspectionBulkUpdateModal"]);
  const html = context.renderInspectionBulkUpdateModal();
  assert.match(html, /Фактические параметры осмотра/);
  assert.match(html, /Резолюция по объектам/);
  assert.match(html, /Акт выездного исполнителя/);
  assert.match(html, /Технический план объекта/);
  const factualSection = html.slice(html.indexOf("Фактические параметры осмотра"), html.indexOf("Резолюция по объектам"));
  assert.doesNotMatch(factualSection, /data-inspection-bulk-file=/);
  const resultIndex = html.indexOf('data-inspection-bulk-field="resolutionResult"');
  const markerIndex = html.indexOf('data-inspection-bulk-field="markers"');
  const commentIndex = html.indexOf('data-inspection-bulk-field="resultComment"');
  assert.ok(resultIndex >= 0 && markerIndex > resultIndex && commentIndex > markerIndex);
  assert.match(html, /inspection-bulk-resolution-fields/);
  assert.match(html, /type="button" class="btn btn-primary" data-action="submit-inspection-bulk-update"/);
  assert.match(html, /Применить к объектам/);
  assert.match(styles, /\.modal\.inspection-bulk-modal\s*\{[^}]*width:\s*min\(1180px,/s);
  assert.match(styles, /\.task-form-grid\.compact\.inspection-object-resolution-grid\s*\{\s*grid-template-columns:\s*repeat\(4,/);
  assert.match(styles, /\.task-form-grid\.compact\.inspection-object-resolution-grid textarea\s*\{\s*min-height:\s*58px;/);
  assert.match(styles, /\.inspection-bulk-resolution-fields\s*\{\s*grid-template-columns:\s*repeat\(2,/);
});

test("bulk submission forwards the existing factual and resolution fields without changing the form contract", () => {
  const values = {
    '[data-inspection-bulk-mode]': "replace",
    '[data-inspection-bulk-field="dateTime"]': "2026-12-03T10:30",
    '[data-inspection-bulk-field="address"]': "Новосибирск, ул. Станционная, 30а",
    '[data-inspection-bulk-field="executorSource"]': "__manual__",
    '[data-inspection-bulk-field="executorName"]': "Дмитрий Орлов",
    '[data-inspection-bulk-field="executorPhone"]': "+7 913 123-45-67",
    '[data-inspection-bulk-field="resolutionResult"]': "Положительный",
    '[data-inspection-bulk-field="resultComment"]': "Объект осмотрен",
    '[data-inspection-bulk-file="actFile"]': { files: [{ name: "act.pdf" }] },
    '[data-inspection-bulk-file="technicalPlanFile"]': { files: [{ name: "plan.pdf" }] }
  };
  const fields = {};
  const task = { id: "s-1" };
  const context = run(`const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("submitInspectionBulkUpdate", "updateInspectionBulkFileInput")}`, {
    document: {
      querySelector: (selector) => values[selector]?.files ? values[selector] : { value: values[selector] ?? "" },
      querySelectorAll: () => [{ value: "обременение" }]
    },
    state: { modal: { taskId: "s-1" } },
    getTask: () => task,
    getCollateral: (id) => ({ id }),
    getInspectionCommonExecutorContacts: () => [],
    getInspectionWorkspaceState: () => ({ selectedIds: ["COL-1", "COL-2"] }),
    applyInspectionBulkUpdate: (_task, ids, next, mode) => {
      fields.ids = ids;
      fields.values = next;
      fields.mode = mode;
      return { updated: 2 };
    },
    addToast: () => {}
  }, ["submitInspectionBulkUpdate"]);

  context.submitInspectionBulkUpdate("s-1");

  assert.deepEqual(fields.ids, ["COL-1", "COL-2"]);
  assert.deepEqual(JSON.parse(JSON.stringify(fields.values)), {
    dateTime: "2026-12-03T10:30",
    address: "Новосибирск, ул. Станционная, 30а",
    executorAssignment: { mode: "manual", name: "Дмитрий Орлов", phone: "+7 913 123-45-67" },
    actFile: "act.pdf",
    technicalPlanFile: "plan.pdf",
    resolutionResult: "Положительный",
    resultComment: "Объект осмотрен",
    markers: ["обременение"]
  });
  assert.equal(fields.mode, "replace");
  assert.equal(context.state.modal, null);
});

test("checklist answer options are checkboxes arranged after the question and before comments", () => {
  const context = run(extract("renderInspectionChecklistBlock", "isInspectionChecklistNegative"), {
    escapeHtml: (value) => String(value ?? ""),
    badge: (value) => value,
    isInspectionChecklistNegative: (item) => item.selected.code === "bad",
    getInspectionChecklistCommentValue: () => "Комментарий к пункту"
  }, ["renderInspectionChecklistBlock"]);
  const html = context.renderInspectionChecklistBlock(
    { id: "s-1" },
    { id: "COL-1", type: "Недвижимость" },
    { groups: [{ title: "Проверка", items: [{
      code: "ACCESS",
      name: "Наличие подъездных путей",
      selected: { code: "yes", status: "ok" },
      values: [{ code: "yes", label: "Есть" }, { code: "no", label: "Нет" }]
    }] }] }
  );
  assert.match(html, /type="checkbox" value="yes"[^>]*checked/);
  assert.match(html, /type="checkbox" value="no"/);
  assert.doesNotMatch(html, /<select data-inspection-factor/);
  assert.ok(html.indexOf("Наличие подъездных путей") < html.indexOf('type="checkbox" value="yes"'));
  assert.ok(html.indexOf('type="checkbox" value="no"') < html.indexOf("Комментарий к пункту"));
  assert.match(html, /data-inspection-checklist-comment/);
});

test("checklist checkbox controls preserve one stored answer and ignore unchecking the current answer", () => {
  const task = { id: "s-1", inspectionAnswers: { "COL-1": { ACCESS: "yes" } } };
  let persistCalls = 0;
  const context = run(extract("updateTaskInspectionFactor", "renderInspectionChecklistBlock"), {
    getTask: () => task,
    persistTaskState: () => { persistCalls += 1; }
  }, ["updateTaskInspectionFactor"]);
  context.updateTaskInspectionFactor({ type: "checkbox", checked: false, value: "yes", dataset: { task: "s-1", collateral: "COL-1", factor: "ACCESS" } });
  assert.equal(task.inspectionAnswers["COL-1"].ACCESS, "yes");
  assert.equal(persistCalls, 0);
  context.updateTaskInspectionFactor({ type: "checkbox", checked: true, value: "no", dataset: { task: "s-1", collateral: "COL-1", factor: "ACCESS" } });
  assert.equal(task.inspectionAnswers["COL-1"].ACCESS, "no");
  assert.equal(persistCalls, 1);
});

test("object resolution includes visit files while factual parameters no longer render them", () => {
  const source = extract("renderInspectionResultPanel", "getInspectionResolutionResultOptions");
  const context = run(source, {
    ensureInspectionObjectDataModel: () => {},
    getTaskCollaterals: () => [{ id: "COL-1", type: "Недвижимость" }],
    getInspectionResolutionResultValue: () => "Положительный",
    getInspectionConditionAssessmentValue: () => "Хорошее",
    getInspectionPhysicalWearPercentValue: () => 10,
    getInspectionResolutionCommentValue: () => "",
    getInspectionResolutionOverrides: () => ({}),
    getInspectionProblemChecklistRows: () => [],
    INSPECTION_PROBLEM_MARKER_OPTIONS: [],
    getInspectionActualParameters: () => ({}),
    getInspectionActualParametersForCollateral: () => ({ actFile: "act.pdf", technicalPlanFile: "plan.pdf" }),
    getInspectionResolutionResultOptions: () => [],
    getInspectionConditionAssessmentOptions: () => [],
    getInspectionResolutionFieldAttrs: () => "data-field",
    getInspectionResolutionFileAttrs: (_task, _collateral, field) => `data-inspection-actual-field="${field}"`,
    isRealEstateCollateralType: () => true,
    renderTaskFormGrid: (fields, className) => `<div class="${className}">${fields.map((field) => `${field.label}:${field.value}:${field.attrs || ""}`).join("|")}</div>`,
    renderInspectionMismatchTable: () => "",
    escapeHtml: (value) => String(value ?? "")
  }, ["renderInspectionResultPanel"]);
  const html = context.renderInspectionResultPanel({ id: "s-1" }, { id: "COL-1", type: "Недвижимость" }, {});
  assert.match(html, /inspection-resolution-files-grid/);
  assert.match(html, /Акт выездного исполнителя:act\.pdf/);
  assert.match(html, /Технический план объекта:plan\.pdf/);
  assert.match(html, /data-inspection-actual-field="actFile"/);
});

test("inspection workbench separates collateral and visit addresses and omits EGRN action", () => {
  const context = run(extract("renderInspectionWorkbenchObjectRows", "renderTaskMainInspectionContactsGroup"), {
    getInspectionActualParametersForCollateral: () => ({ address: "Адрес места осмотра", dateTime: "2026-12-01T10:00", executor: "Иванов" }),
    getInspectionWorkbenchObjectState: () => ({ state: "missing", stateLabel: "Результат не задан" }),
    getInspectionRequestStatusTone: () => "",
    getInspectionRequestStatusLabel: () => "Не отправлен",
    getInspectionExecutorContact: () => ({ name: "Иванов" }),
    getCollateralObjectIdentifier: () => "ID-1",
    getCollateralName: () => "Склад",
    getTaskCollateralPledgeContractText: () => "ZL-1",
    escapeHtml: (value) => String(value ?? ""),
    formatRegistryDateTime: (value) => value,
    getInspectionChecklistProgress: () => "0 из 3",
    getInspectionPhotoProgress: () => "0 из 4",
    renderInspectionTaskSelectedObjectBlock: () => "Детали"
  }, ["renderInspectionWorkbenchObjectRows"]);
  const html = context.renderInspectionWorkbenchObjectRows(
    { id: "s-1" },
    { id: "COL-1", address: "Адрес объекта", description: "Склад" },
    { selectedIds: new Set(), expandedIds: new Set(["COL-1"]) }
  );
  assert.ok(html.indexOf("Адрес объекта") < html.indexOf("Адрес места осмотра"));
  assert.match(html, /colspan="11"/);
  assert.doesNotMatch(html, /Заказать выписку ЕГРН/);
  assert.match(app, /<th>Адрес объекта<\/th><th>Адрес проведения осмотра<\/th><th>Дата и время посещения<\/th>/);
  assert.match(styles, /\.collateral-photo-attach\s*\{\s*display:\s*inline-flex;\s*width:\s*max-content;/);
});

test("multi-select checkbox options retain field attributes for updates and bulk submission", () => {
  const source = extract("renderTaskMultiSelectField", "normalizeMultiValue");
  const context = run(source, {
    normalizeMultiValue: (value) => Array.isArray(value) ? value : value ? [value] : [],
    getTaskFieldSelectOptions: (options) => options.map((value) => ({ value, label: value })),
    escapeHtml: (value) => String(value ?? "")
  }, ["renderTaskMultiSelectField"]);
  const html = context.renderTaskMultiSelectField({
    label: "Маркер проблемности",
    options: ["обременение", "перепланировка"],
    attrs: 'data-inspection-bulk-field="markers" data-task="s-1"'
  }, "task-field-multiselect");

  assert.equal((html.match(/data-inspection-bulk-field="markers"/g) || []).length, 2);
  assert.match(html, /data-task="s-1"/);
});

test("newly received showcase tasks do not display unsaved default checklist answers", () => {
  const context = run(extract("getInspectionSelectedOption", "updateTaskInspectionFactor"), {}, ["getInspectionSelectedOption"]);
  const factor = { code: "CHECK-1", defaultValue: "ok", values: [{ code: "ok", label: "Все в порядке" }] };
  const task = { inspectionChecklistDefaultsSuppressed: true, inspectionAnswers: {} };

  assert.equal(context.getInspectionSelectedOption(task, { id: "COL-1" }, factor).code, "");
  task.inspectionAnswers["COL-1"] = { "CHECK-1": "ok" };
  assert.equal(context.getInspectionSelectedOption(task, { id: "COL-1" }, factor).code, "ok");
  assert.equal(context.getInspectionSelectedOption({}, { id: "COL-1" }, factor).code, "ok");
});

test("bulk update changes only selected objects and honors fill-empty mode", () => {
  const collaterals = [{ id: "COL-1" }, { id: "COL-2" }, { id: "COL-3" }];
  const task = {
    id: "s-150",
    inspectionActualByCollateral: {
      "COL-1": { enabled: true, address: "Сохраненный адрес", executor: "" },
      "COL-2": { enabled: true, address: "", executor: "" }
    },
    inspectionPlanByCollateral: {},
    inspectionResolutions: {
      "COL-1": { individualResult: true, resolutionResult: "Положительный", resultComment: "Существующий комментарий" }
    },
    history: []
  };
  const history = [];
  let persistCalls = 0;
  const context = run(extract("applyInspectionBulkUpdate", "updateInspectionWorkbenchFilters"), {
    ensureInspectionObjectDataModel: () => {},
    getTaskCollaterals: () => collaterals,
    getInspectionActiveCollaterals: (_task, values = collaterals) => values.filter((item) => item.id !== "COL-X"),
    uniqueItems: (values) => [...new Set(values)],
    getInspectionExecutorContact: () => null,
    getInspectionExecutorContactOptions: () => [],
    clone: jsonClone,
    addTaskHistoryEvent: (owner, event, options = {}) => {
      history.push(event);
      owner.history.unshift(event);
      if (options.persist !== false) persistCalls += 1;
    },
    persistTaskState: () => { persistCalls += 1; return true; }
  }, ["applyInspectionBulkUpdate"]);

  const result = context.applyInspectionBulkUpdate(task, ["COL-1", "COL-2"], {
    dateTime: "2026-11-30T09:00",
    address: "Новосибирск, ул. Ленина, 10",
    executorAssignment: { mode: "manual", name: "Мария Петрова", phone: "+7 900 000-00-01" },
    resolutionResult: "Отрицательный",
    resultComment: "Есть замечания",
    markers: ["обременение"]
  }, "emptyOnly");

  assert.deepEqual(jsonClone(result), {
    updated: 2,
    fields: ["dateTime", "address", "executorAssignment", "resolutionResult", "resultComment", "markers"]
  });
  assert.equal(task.inspectionActualByCollateral["COL-1"].address, "Сохраненный адрес");
  assert.equal(task.inspectionResolutions["COL-1"].resolutionResult, "Положительный");
  assert.equal(task.inspectionActualByCollateral["COL-2"].address, "Новосибирск, ул. Ленина, 10");
  assert.equal(task.inspectionResolutions["COL-2"].resolutionResult, "Отрицательный");
  assert.equal(task.inspectionActualByCollateral["COL-2"].executor, "");
  assert.equal(task.inspectionExecutorAssignments["COL-1"].name, "Мария Петрова");
  assert.equal(task.inspectionExecutorAssignments["COL-2"].name, "Мария Петрова");
  assert.deepEqual(jsonClone(task.inspectionResolutions["COL-2"].markers), ["обременение"]);
  assert.equal(task.inspectionActualByCollateral["COL-3"], undefined);
  assert.equal(history.length, 1);
  assert.match(history[0].comment, /для 2 объектов/);
  assert.equal(persistCalls, 1);
});

test("bulk replacement updates existing selected values but blank inputs never clear fields", () => {
  const collaterals = [{ id: "COL-1" }, { id: "COL-2" }];
  const task = {
    id: "s-2",
    inspectionActualByCollateral: { "COL-1": { address: "Старый адрес" } },
    inspectionPlanByCollateral: {},
    inspectionResolutions: {},
    history: []
  };
  const context = run(extract("applyInspectionBulkUpdate", "updateInspectionWorkbenchFilters"), {
    ensureInspectionObjectDataModel: () => {},
    getTaskCollaterals: () => collaterals,
    getInspectionActiveCollaterals: () => collaterals,
    uniqueItems: (values) => [...new Set(values)],
    clone: jsonClone,
    addTaskHistoryEvent: () => {},
    persistTaskState: () => true
  }, ["applyInspectionBulkUpdate"]);

  const result = context.applyInspectionBulkUpdate(task, ["COL-1"], { address: "Новый адрес", executor: "" }, "replace");
  assert.equal(result.updated, 1);
  assert.equal(task.inspectionActualByCollateral["COL-1"].address, "Новый адрес");
  assert.equal(task.inspectionActualByCollateral["COL-1"].executor, undefined);
});

test("bulk file fields are stored per selected object and skip technical plans for non-real-estate", () => {
  const collaterals = [
    { id: "COL-1", type: "Недвижимость" },
    { id: "COL-2", type: "Оборудование" },
    { id: "COL-3", type: "Недвижимость" }
  ];
  const task = { id: "s-files", inspectionActualByCollateral: {}, inspectionPlanByCollateral: {}, inspectionResolutions: {}, fieldInspectionResults: {}, history: [] };
  const context = run(extract("applyInspectionBulkUpdate", "updateInspectionWorkbenchFilters"), {
    ensureInspectionObjectDataModel: () => {},
    getTaskCollaterals: () => collaterals,
    getInspectionActiveCollaterals: () => collaterals,
    uniqueItems: (values) => [...new Set(values)],
    isRealEstateCollateralType: (type) => type === "Недвижимость",
    clone: jsonClone,
    addTaskHistoryEvent: (owner, event) => owner.history.unshift(event),
    persistTaskState: () => true
  }, ["applyInspectionBulkUpdate"]);
  const result = context.applyInspectionBulkUpdate(task, ["COL-1", "COL-2"], {
    actFile: "act.pdf",
    technicalPlanFile: "plan.pdf"
  });
  assert.equal(result.updated, 2);
  assert.equal(task.inspectionActualByCollateral["COL-1"].actFile, "act.pdf");
  assert.equal(task.inspectionActualByCollateral["COL-1"].technicalPlanFile, "plan.pdf");
  assert.equal(task.inspectionActualByCollateral["COL-2"].actFile, "act.pdf");
  assert.equal(task.inspectionActualByCollateral["COL-2"].technicalPlanFile, undefined);
  assert.equal(task.inspectionActualByCollateral["COL-3"], undefined);
});

test("bulk actual-only update preserves inherited result and does not create result overrides", () => {
  const collaterals = [{ id: "COL-1" }];
  const task = {
    id: "s-legacy",
    inspectionGeneralResult: { result: "Положительный", comment: "Общий комментарий" },
    inspectionActualByCollateral: {},
    inspectionPlanByCollateral: {},
    inspectionResolutions: {},
    history: []
  };
  const context = run(extract("applyInspectionBulkUpdate", "updateInspectionWorkbenchFilters"), {
    ensureInspectionObjectDataModel: () => {},
    getTaskCollaterals: () => collaterals,
    getInspectionActiveCollaterals: () => collaterals,
    uniqueItems: (values) => [...new Set(values)],
    clone: jsonClone,
    addTaskHistoryEvent: () => {},
    persistTaskState: () => true
  }, ["applyInspectionBulkUpdate"]);

  const result = context.applyInspectionBulkUpdate(task, ["COL-1"], { address: "Новый адрес" }, "replace");
  assert.equal(result.updated, 1);
  assert.equal(task.inspectionResolutions["COL-1"], undefined);
  assert.equal(task.inspectionActualByCollateral["COL-1"].enabled, true);
  assert.equal(task.inspectionPlanByCollateral["COL-1"].enabled, true);
});

test("bulk result-only update preserves the inherited result without enabling actual parameters", () => {
  const collaterals = [{ id: "COL-1" }];
  const task = {
    id: "s-legacy-result",
    inspectionGeneralResult: { result: "Положительный", comment: "Общий комментарий" },
    inspectionActualByCollateral: {},
    inspectionPlanByCollateral: {},
    inspectionResolutions: {},
    history: []
  };
  const context = run(extract("applyInspectionBulkUpdate", "updateInspectionWorkbenchFilters"), {
    ensureInspectionObjectDataModel: () => {},
    getTaskCollaterals: () => collaterals,
    getInspectionActiveCollaterals: () => collaterals,
    uniqueItems: (values) => [...new Set(values)],
    clone: jsonClone,
    addTaskHistoryEvent: () => {},
    persistTaskState: () => true
  }, ["applyInspectionBulkUpdate"]);

  const result = context.applyInspectionBulkUpdate(task, ["COL-1"], { resultComment: "Комментарий объекта" }, "replace");
  assert.equal(result.updated, 1);
  assert.deepEqual(jsonClone(task.inspectionResolutions["COL-1"]), {
    resolutionResult: "Положительный",
    resultComment: "Комментарий объекта",
    individualResult: true
  });
  assert.equal(task.inspectionActualByCollateral["COL-1"], undefined);
  assert.equal(task.inspectionPlanByCollateral["COL-1"], undefined);
});

test("failed persistence restores object records and task history after bulk update", () => {
  const collaterals = [{ id: "COL-1" }];
  const originalHistory = [{ action: "Создание задачи" }];
  const task = {
    id: "s-3",
    inspectionActualByCollateral: { "COL-1": { address: "Исходный адрес" } },
    inspectionPlanByCollateral: {},
    inspectionResolutions: {},
    fieldInspectionResults: { "COL-1": { address: "Исходный адрес", completedAt: "2026-11-29T10:00" } },
    history: jsonClone(originalHistory)
  };
  let persistCalls = 0;
  const context = run(extract("applyInspectionBulkUpdate", "updateInspectionWorkbenchFilters"), {
    ensureInspectionObjectDataModel: () => {},
    getTaskCollaterals: () => collaterals,
    getInspectionActiveCollaterals: () => collaterals,
    uniqueItems: (values) => [...new Set(values)],
    clone: jsonClone,
    addTaskHistoryEvent: (owner, event, options = {}) => {
      owner.history.unshift(event);
      if (options.persist !== false) persistCalls += 1;
    },
    persistTaskState: () => { persistCalls += 1; return false; }
  }, ["applyInspectionBulkUpdate"]);

  const result = context.applyInspectionBulkUpdate(task, ["COL-1"], { address: "Новый адрес" }, "replace");
  assert.equal(result.updated, 0);
  assert.match(result.error, /не удалось сохранить/i);
  assert.deepEqual(jsonClone(task.inspectionActualByCollateral), { "COL-1": { address: "Исходный адрес" } });
  assert.deepEqual(jsonClone(task.fieldInspectionResults), { "COL-1": { address: "Исходный адрес", completedAt: "2026-11-29T10:00" } });
  assert.deepEqual(jsonClone(task.history), originalHistory);
  assert.equal(persistCalls, 1);
});

test("failed individual file persistence restores the prior object file and reports failure", () => {
  const task = {
    id: "s-file-failure",
    inspectionActualByCollateral: { "COL-1": { enabled: true, actFile: "old-act.pdf" } },
    fieldInspectionResults: { "COL-1": { actFile: "old-act.pdf" } },
    inspectionPlanByCollateral: { "COL-1": { enabled: true } }
  };
  const notices = [];
  const context = run(extract("updateInspectionActualFile", "toggleInspectionActualIndividual"), {
    getTask: () => task,
    getCollateral: () => ({ id: "COL-1", type: "Недвижимость" }),
    getTaskCollaterals: () => [{ id: "COL-1", type: "Недвижимость" }],
    isTaskCollateralExcluded: () => false,
    isRealEstateCollateralType: () => true,
    ensureInspectionObjectDataModel: () => {},
    clone: jsonClone,
    persistTaskState: () => false,
    addToast: (...args) => notices.push(args)
  }, ["updateInspectionActualFile"]);

  const saved = context.updateInspectionActualFile({
    dataset: { task: task.id, inspectionActualField: "actFile", inspectionActualScope: "object", collateral: "COL-1" },
    files: [{ name: "new-act.pdf" }]
  });

  assert.equal(saved, false);
  assert.equal(task.inspectionActualByCollateral["COL-1"].actFile, "old-act.pdf");
  assert.equal(task.fieldInspectionResults["COL-1"].actFile, "old-act.pdf");
  assert.match(notices[0][0], /не сохранен/i);
});

test("failed individual marker persistence restores prior resolution and reports failure", () => {
  const task = {
    id: "s-marker-failure",
    inspectionResultModelVersion: 3,
    inspectionResolutions: { "COL-1": { individualResult: true, markers: ["обременение"] } }
  };
  const notices = [];
  const selected = [{ value: "перепланировка" }];
  const multiselect = { querySelectorAll: () => selected };
  const summary = {};
  const context = run(extract("updateInspectionResolutionField", "updateTaskExpertField"), {
    getTask: () => task,
    ensureInspectionResultModel: () => {},
    clone: jsonClone,
    updateTaskMultiSelectSummary: () => {},
    persistTaskState: () => false,
    addToast: (...args) => notices.push(args)
  }, ["updateInspectionResolutionField"]);

  const saved = context.updateInspectionResolutionField({
    dataset: { task: task.id, collateral: "COL-1", inspectionResolutionField: "markers" },
    closest: (selector) => selector === ".task-field-multiselect" ? multiselect : summary
  });

  assert.equal(saved, false);
  assert.deepEqual(jsonClone(task.inspectionResolutions["COL-1"]), { individualResult: true, markers: ["обременение"] });
  assert.match(notices[0][0], /не сохранено/i);
});
