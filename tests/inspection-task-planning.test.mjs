import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const css = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function extract(name, nextName) {
  const start = app.indexOf(`function ${name}(`);
  const end = app.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source must exist`);
  return app.slice(start, end);
}

function run(source, context, exportNames) {
  vm.runInNewContext(`${source}\n${exportNames.map((name) => `globalThis.${name} = ${name};`).join("\n")}`, context);
  return context;
}

const inspectionPredicateSource = [
  extract("normalizeTaskType", "isInspectionTaskType"),
  extract("isInspectionTaskType", "isPhysicalInspectionVisitTask"),
  extract("isPhysicalInspectionVisitTask", "isInspectionCardTaskType"),
  extract("isMobileInspectionTaskType", "getInspectionFormat"),
  extract("getInspectionFormat", "isDocumentaryInspectionTask"),
  extract("isDocumentaryInspectionTask", "isMonitoringTaskType"),
  extract("isMonitoringTaskType", "isRevaluationTaskType")
].join("\n");

test("physical task header shows one method for the whole task", () => {
  const titleStart = app.indexOf("function getTaskHeaderTitle(");
  const titleEnd = app.indexOf("\nconst TASK_CARD_OPTIONAL_BLOCKS", titleStart);
  const context = run(
    `${inspectionPredicateSource}\n${app.slice(titleStart, titleEnd)}\n${extract("getInspectionVisitMethodHeadingValue", "getInspectionPlan")}`,
    {
      getTaskApplicationSubtypeValue: () => "",
      getTaskDisplayType: () => "Физический осмотр",
      getInspectionVisitMethod: (task) => task.inspectionVisitMethod
    },
    ["getTaskHeaderTitle"]
  );
  assert.equal(context.getTaskHeaderTitle({ id: "s-1126-0007", type: "Первичный осмотр", inspectionVisitMethod: "Мобильный оценщик (МО)" }), "s-1126-0007 - Физический осмотр: Мобильный оценщик");
  assert.equal(context.getTaskHeaderTitle({ id: "s-1126-0008", type: "Первичный осмотр", inspectionVisitMethod: "" }), "s-1126-0008 - Физический осмотр: [уточнить способ]");
});

test("main task information no longer renders inspection planning and monitoring has no method suffix", () => {
  const titleStart = app.indexOf("function getTaskHeaderTitle(");
  const titleEnd = app.indexOf("\nconst TASK_CARD_OPTIONAL_BLOCKS", titleStart);
  const context = run(`${inspectionPredicateSource}\n${app.slice(titleStart, titleEnd)}`, {
    getTaskApplicationSubtypeValue: () => "",
    getTaskDisplayType: (task) => task.type,
    getInspectionVisitMethod: () => "Мобильный оценщик (МО)",
  }, ["getTaskHeaderTitle"]);
  const monitoringTask = { id: "tsk-monitor", type: "Плановый мониторинг" };
  const unplannedMonitoringTask = { id: "tsk-monitor-2", type: "Внеплановый мониторинг" };
  assert.equal(context.isInspectionTaskType(monitoringTask.type), false);
  assert.equal(context.isInspectionTaskType(unplannedMonitoringTask.type), false);
  assert.equal(context.getTaskHeaderTitle(monitoringTask), "tsk-monitor - Плановый мониторинг");
  const mainTabStart = app.indexOf('class="task-detail-main task-tab-main"');
  const mainTabEnd = app.indexOf("function renderTaskMainInspectionContactsGroup", mainTabStart);
  assert.ok(mainTabStart >= 0 && mainTabEnd > mainTabStart);
  assert.doesNotMatch(app.slice(mainTabStart, mainTabEnd), /renderTaskMainInspectionPlanning|renderInspectionPlanningPanel/);
});

test("inspection plan reads individual date/address only when enabled and keeps one task method", () => {
  const context = run(
    extract("getInspectionPlan", "getInspectionReportFields"),
    {
      getTaskCollaterals: () => [{ id: "COL-1", address: "Новосибирск, ул. Ленина, 1" }],
      getInspectionVisitMethod: (task) => task.inspectionVisitMethod
    },
    ["getInspectionPlan"]
  );
  const task = {
    inspectionVisitDate: "2026-11-24",
    inspectionVisitTime: "10:00",
    inspectionVisitMethod: "Мобильный оценщик (МО)",
    inspectionPlanByCollateral: { "COL-1": { enabled: true, dateTime: "2026-11-25T12:30", address: "Индивидуальный адрес" } }
  };
  const collateral = { id: "COL-1", address: "Новосибирск, ул. Ленина, 1" };
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionPlan(task, collateral, false))), {
    dateTime: "2026-11-24T10:00",
    address: "Новосибирск, ул. Ленина, 1",
    method: "Мобильный оценщик (МО)",
    executor: ""
  });
  assert.deepEqual(JSON.parse(JSON.stringify(context.getInspectionPlan(task, collateral, true))), {
    dateTime: "2026-11-25T12:30",
    address: "Индивидуальный адрес",
    method: "Мобильный оценщик (МО)",
    executor: ""
  });
  task.inspectionPlanByCollateral["COL-1"].enabled = false;
  assert.equal(context.getInspectionPlan(task, collateral, true).method, "Мобильный оценщик (МО)");
  assert.equal(context.getInspectionPlan(task, collateral, true).address, "Новосибирск, ул. Ленина, 1");
});

test("one factual-parameters renderer is shared by task and object scopes", () => {
  const source = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("renderInspectionActualParametersPanel", "renderInspectionExecutorAssignmentFields")}\n${extract("renderInspectionExecutorAssignmentFields", "ensureInspectionActualIndividualModel")}`;
  const captured = {};
  const context = run(source, {
    escapeHtml: (value) => String(value ?? ""),
    getTaskCollaterals: () => [{ id: "COL-1" }],
    ensureInspectionObjectDataModel: () => {},
    ensureInspectionActualIndividualModel: () => {},
    getInspectionActualParameters: () => ({ dateTime: "2026-11-24T10:00", address: "Общий адрес", executor: "Мария Петрова" }),
    isRealEstateCollateralType: () => false,
    getInspectionExecutorContactOptions: () => [{ selectionKey: "contact:c1", name: "Мария Петрова", role: "Залогодатель", phone: "+7 900 000-00-01" }],
    getInspectionExecutorOptions: () => [{ selectionKey: "contact:c1", name: "Мария Петрова", role: "Залогодатель", phone: "+7 900 000-00-01", assignmentMode: "contact" }],
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorContact: () => ({ selectionKey: "contact:c1", name: "Мария Петрова", role: "Залогодатель", phone: "+7 900 000-00-01" }),
    getInspectionExecutorSelectionValue: () => "contact:c1",
    hasIndividualInspectionParameters: (task, collateral) => Boolean(task.inspectionActualByCollateral?.[collateral.id]?.enabled),
    getInspectionActualParametersForCollateral: (task, collateral, common) => task.inspectionActualByCollateral?.[collateral.id] || common,
    renderTaskFormGrid: (fields, className) => { captured[className] = fields; return "<" + className + "></" + className + ">"; }
  }, ["renderInspectionActualParametersPanel"]);
  const task = { id: "tsk-1", inspectionActualByCollateral: {} };
  const collateral = { id: "COL-1" };
  const grid = "task-form-grid compact inspection-actual-parameters-grid";

  const taskHtml = context.renderInspectionActualParametersPanel(task, [{ id: "COL-1" }]);
  assert.match(taskHtml, /Фактические параметры осмотра/);
  assert.doesNotMatch(taskHtml, /data-inspection-actual-individual-toggle/);
  assert.deepEqual(JSON.parse(JSON.stringify(captured[grid].map(({ label, readonly }) => [label, Boolean(readonly)]))), [
    ["Дата и время посещения", true],
    ["Адрес проведения осмотра", true],
    ["Исполнитель выезда", true],
    ["Телефон исполнителя", true]
  ]);

  const inheritedHtml = context.renderInspectionActualParametersPanel(task, [{ id: "COL-1" }], { scope: "collateral", collateral });
  assert.match(inheritedHtml, /data-inspection-actual-individual-toggle/);
  assert.match(inheritedHtml, /Задать индивидуальные параметры/);
  assert.doesNotMatch(inheritedHtml, /Способ проведения осмотра|Запустить выездной осмотр/);
  assert.deepEqual(JSON.parse(JSON.stringify(captured[grid].map(({ label, type, readonly }) => [label, type || "input", Boolean(readonly)]))), [
    ["Дата и время посещения", "datetime-local", true],
    ["Адрес проведения осмотра", "input", true],
    ["Исполнитель выезда", "custom", false]
  ]);
  assert.match(captured[grid][2].html, /Телефон исполнителя/);
  assert.match(captured[grid][2].html, /data-inspection-executor-assignment-field="source"/);

  task.inspectionActualByCollateral["COL-1"] = { enabled: true, address: "Индивидуальный адрес" };
  context.renderInspectionActualParametersPanel(task, [{ id: "COL-1" }], { scope: "collateral", collateral });
  assert.deepEqual(JSON.parse(JSON.stringify(captured[grid].map(({ label, type, readonly }) => [label, type || "input", Boolean(readonly)]))), [
    ["Дата и время посещения", "datetime-local", true],
    ["Адрес проведения осмотра", "input", true],
    ["Исполнитель выезда", "custom", false]
  ]);
  assert.match(captured[grid][2].html, /Телефон исполнителя/);
  assert.doesNotMatch(app, /Информационный блок осмотра/);
});

test("mobile field visit launch action is absent from the task header", () => {
  const context = run(extract("renderTaskHeaderActions", "getTaskHeaderTitle"), {
    isTaskClosed: () => false,
    isManagerRole: () => false,
    getTaskDirection: () => "inspection",
    getTaskDirectionConfig: () => ({ path: "#tasks" }),
    canTakeTaskToWork: () => false,
    canDeferTask: () => false,
    canCompleteTask: () => false,
    getTaskRouteActionButtons: () => [],
    isPhysicalInspectionVisitTask: () => true,
    getInspectionVisitMethod: (task) => task.inspectionVisitMethod,
    getTaskCollaterals: () => [{ id: "COL-1" }],
    isTaskCollateralExcluded: () => false,
    escapeHtml: (value) => String(value ?? ""),
    getTaskApplication: () => null
  }, ["renderTaskHeaderActions"]);
  const mobile = context.renderTaskHeaderActions({ id: "tsk-1", type: "Первичный осмотр", inspectionVisitMethod: "Мобильный оценщик (МО)" });
  const surveyor = context.renderTaskHeaderActions({ id: "tsk-2", type: "Первичный осмотр", inspectionVisitMethod: "Сюрвейер (СК)" });
  assert.doesNotMatch(mobile, /data-action="launch-task-field-inspection"|Запустить выездной осмотр/);
  assert.doesNotMatch(surveyor, /data-action="launch-task-field-inspection"|Запустить выездной осмотр/);
});

test("individual factual parameters migrate legacy plans and reset to task values", () => {
  const helperSource = [
    extract("ensureInspectionActualIndividualModel", "hasIndividualInspectionParameters"),
    extract("toggleInspectionActualIndividual", "updateInspectionGeneralResultField")
  ].join("\n");
  const task = {
    id: "s-1126-0001",
    collateralIds: ["COL-1", "COL-2"],
    inspectionActual: { dateTime: "2026-11-24T10:00", address: "Общий адрес", executor: "Общий исполнитель" },
    inspectionPlanByCollateral: {
      "COL-1": { enabled: true, dateTime: "2026-11-25T11:00", address: "Старый индивидуальный адрес", executor: "Исполнитель 1" }
    }
  };
  const context = run(helperSource, {
    getTask: () => task,
    getCollateral: () => ({ id: "COL-1" }),
    getTaskCollaterals: () => [{ id: "COL-1" }, { id: "COL-2" }],
    isTaskCollateralExcluded: () => false,
    getInspectionActualParameters: () => task.inspectionActual,
    getInspectionPlan: () => ({ dateTime: "2026-11-24T10:00", address: "Общий адрес", executor: "Общий исполнитель" }),
    persistTaskState: () => {}
  }, ["ensureInspectionActualIndividualModel", "toggleInspectionActualIndividual"]);
  context.ensureInspectionActualIndividualModel(task, [{ id: "COL-1" }, { id: "COL-2" }]);
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionActualByCollateral["COL-1"])), {
    enabled: true,
    dateTime: "2026-11-25T11:00",
    address: "Старый индивидуальный адрес",
    executor: "Исполнитель 1"
  });
  context.toggleInspectionActualIndividual(task.id, "COL-1", false);
  assert.equal(task.inspectionActualByCollateral["COL-1"], undefined);
  assert.equal(task.inspectionPlanByCollateral["COL-1"].enabled, false);
  assert.equal(task.inspectionActual.address, "Общий адрес");
});

test("enabling individual factual parameters preserves attached object files", () => {
  const task = {
    id: "s-1126-0001",
    inspectionActualByCollateral: { "COL-1": { enabled: false, actFile: "act.pdf", technicalPlanFile: "plan.pdf" } },
    inspectionPlanByCollateral: { "COL-1": { enabled: false } }
  };
  const context = run(extract("toggleInspectionActualIndividual", "updateInspectionGeneralResultField"), {
    getTask: () => task,
    getCollateral: () => ({ id: "COL-1" }),
    getTaskCollaterals: () => [{ id: "COL-1" }],
    isTaskCollateralExcluded: () => false,
    getInspectionActualParameters: () => ({ dateTime: "2026-11-24T10:00", address: "Общий адрес", executor: "Общий исполнитель" }),
    getInspectionPlan: () => ({ dateTime: "", address: "", executor: "" }),
    persistTaskState: () => {}
  }, ["toggleInspectionActualIndividual"]);

  context.toggleInspectionActualIndividual(task.id, "COL-1", true);

  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionActualByCollateral["COL-1"])), {
    enabled: true,
    actFile: "act.pdf",
    technicalPlanFile: "plan.pdf",
    dateTime: "2026-11-24T10:00",
    address: "Общий адрес",
    executor: "Общий исполнитель"
  });
});

test("common and individual factual edits update only their matching scope", () => {
  const context = run(extract("updateInspectionActualField", "toggleInspectionActualIndividual"), {
    getTask: () => task,
    getTaskCollaterals: () => [{ id: "COL-1" }],
    isTaskCollateralExcluded: () => false,
    ensureInspectionActualOverrideModel: (value) => { value.inspectionActualOverrides = value.inspectionActualOverrides || {}; },
    persistTaskState: () => {}
  }, ["updateInspectionActualField"]);
  const task = {
    id: "s-1126-0001",
    inspectionActualByCollateral: { "COL-1": { enabled: true, dateTime: "2026-11-24T10:00", address: "Общий адрес", executor: "Общий исполнитель" } },
    inspectionPlanByCollateral: { "COL-1": { enabled: true } },
    inspectionActual: { address: "Общий адрес" },
    fieldInspectionResults: { "COL-1": { completedAt: "2026-11-24T10:00:00", address: "Общий адрес", executor: "Общий исполнитель" } }
  };

  context.updateInspectionActualField({
    dataset: { task: task.id, collateral: "COL-1", inspectionActualScope: "collateral", inspectionActualField: "address" },
    value: "Индивидуальный адрес"
  });
  assert.equal(task.inspectionActualByCollateral["COL-1"].address, "Индивидуальный адрес");
  assert.equal(task.inspectionPlanByCollateral["COL-1"].address, "Индивидуальный адрес");
  assert.equal(task.fieldInspectionResults["COL-1"].address, "Индивидуальный адрес");
  assert.equal(task.inspectionActual.address, "Общий адрес");

  context.updateInspectionActualField({
    dataset: { task: task.id, inspectionActualScope: "task", inspectionActualField: "executor" },
    value: "Новый общий исполнитель"
  });
  assert.equal(task.inspectionActual.executor, "Новый общий исполнитель");
  assert.equal(task.inspectionPlan.executor, "Новый общий исполнитель");
  assert.equal(task.inspectionActualByCollateral["COL-1"].executor, "Общий исполнитель");
});

test("common mobile launch delegates the active object set to per-object request sending", () => {
  const start = app.indexOf("function launchTaskFieldInspection(");
  const end = app.indexOf("\nfunction launchFieldInspection", start);
  const task = { id: "tsk-1", inspectionVisitMethod: "Мобильный оценщик (МО)", status: "В работе" };
  const calls = [];
  const context = run(app.slice(start, end), {
    getTask: () => task,
    getInspectionVisitMethod: () => "Мобильный оценщик (МО)",
    getTaskCollaterals: () => [{ id: "COL-1" }, { id: "COL-2" }, { id: "COL-3" }],
    sendInspectionRequests: (...args) => calls.push(args)
  }, ["launchTaskFieldInspection"]);
  context.launchTaskFieldInspection("tsk-1");
  assert.deepEqual(calls, [["tsk-1", ["COL-1", "COL-2", "COL-3"]]]);
});

test("unknown physical inspection method stays blank instead of being inferred from collateral type", () => {
  const context = run(extract("getInspectionVisitMethod", "getInspectionVisitMethodHeadingValue"), {
    INSPECTION_VISIT_METHOD_OPTIONS: ["Сюрвейер (СК)", "Мобильный оценщик (МО)"],
    INSPECTION_VISIT_METHOD_WHITE_LIST: "«Белый список»",
    isDocumentaryInspectionTask: () => false,
    getTaskCollaterals: () => [{ type: "Автотранспорт" }]
  }, ["getInspectionVisitMethod"]);
  assert.equal(context.getInspectionVisitMethod({ type: "Первичный осмотр" }), "");
});

test("factual task parameters do not substitute the first object's values when visits differ", () => {
  const functions = [
    extract("getInspectionPlan", "getInspectionReportFields"),
    extract("getInspectionActualParameters", "ensureInspectionActualOverrideModel"),
    extract("ensureInspectionActualOverrideModel", "formatInspectionDateTimeInput"),
    extract("formatInspectionDateTimeInput", "updateInspectionActualField")
  ].join("\n");
  const context = run(functions, {
    getTaskCollaterals: (task) => task.collateralIds.map((id) => ({ id })),
    getInspectionVisitMethod: (task) => task.inspectionVisitMethod || "",
    isTaskCollateralExcluded: () => false,
    getCollateralObjectIdentifier: (collateral) => collateral.id,
    persistTaskState: () => {}
  }, ["getInspectionActualParameters"]);
  const task = {
    collateralIds: ["COL-1", "COL-2"],
    inspectionActual: { dateTime: "2026-11-24T10:00", address: "Первый адрес", method: "Мобильный оценщик (МО)", executor: "Исполнитель 1" },
    inspectionActualSource: "automatic",
    fieldInspectionResults: {
      "COL-1": { completedAt: "2026-11-24T10:00:00", address: "Первый адрес", method: "Мобильный оценщик (МО)", executor: "Исполнитель 1" },
      "COL-2": { completedAt: "2026-11-24T10:00:00", address: "Второй адрес", method: "Мобильный оценщик (МО)", executor: "Исполнитель 2" }
    }
  };
  const actual = context.getInspectionActualParameters(task, [{ id: "COL-1" }, { id: "COL-2" }]);
  assert.equal(actual.dateTime, "2026-11-24T10:00");
  assert.equal(actual.method, "Мобильный оценщик (МО)");
  assert.equal(actual.address, "");
  assert.equal(actual.executor, "");
  assert.deepEqual(JSON.parse(JSON.stringify(actual.differences.map(({ label, groups }) => [label, groups.map(({ value, collaterals }) => [value, collaterals])]))), [
    ["Адрес проведения осмотра", [["Первый адрес", ["COL-1"]], ["Второй адрес", ["COL-2"]]]],
    ["Фактический исполнитель выезда", [["Исполнитель 1", ["COL-1"]], ["Исполнитель 2", ["COL-2"]]]]
  ]);
});

test("shared factual parameters fall back to the saved visit plan before any visit result exists", () => {
  const functions = [
    extract("getInspectionPlan", "getInspectionReportFields"),
    extract("getInspectionActualParameters", "ensureInspectionActualOverrideModel"),
    extract("ensureInspectionActualOverrideModel", "formatInspectionDateTimeInput"),
    extract("formatInspectionDateTimeInput", "updateInspectionActualField")
  ].join("\n");
  const context = run(functions, {
    getTaskCollaterals: () => [{ id: "COL-1", address: "Новосибирск, ул. Ленина, 1" }],
    getInspectionVisitMethod: (task) => task.inspectionVisitMethod || "",
    isTaskCollateralExcluded: () => false,
    getCollateralObjectIdentifier: (collateral) => collateral.id,
    persistTaskState: () => {}
  }, ["getInspectionActualParameters"]);
  const task = {
    inspectionVisitDate: "2026-11-24",
    inspectionVisitTime: "10:00",
    inspectionVisitAddress: "Новосибирск, ул. Ленина, 1",
    inspectionVisitExecutor: "Мария Петрова"
  };
  const actual = context.getInspectionActualParameters(task, [{ id: "COL-1", address: task.inspectionVisitAddress }]);
  assert.equal(actual.dateTime, "2026-11-24T10:00");
  assert.equal(actual.address, "Новосибирск, ул. Ленина, 1");
  assert.equal(actual.executor, "Мария Петрова");
});

test("single-object send action creates a request and does not synthesize the response", () => {
  const task = { id: "s-1126-0001", inspectionVisitMethod: "Мобильный оценщик (МО)" };
  const calls = [];
  const context = run(extract("launchFieldInspection", "sendInspectionRequests"), {
    getTask: () => task,
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (value) => value.inspectionVisitMethod,
    sendInspectionRequests: (...args) => { calls.push(args); return { sent: 1 }; },
    addToast: () => {}
  }, ["launchFieldInspection"]);
  context.launchFieldInspection(task.id, "COL-2", { silent: true, recordHistory: false });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [["s-1126-0001", ["COL-2"], { recordHistory: false }]]);
  assert.equal(task.fieldInspectionResults, undefined);
});

test("exception repeaters use the same individual result stored for each collateral", () => {
  const methods = [
    extract("getInspectionActiveCollaterals", "renderInspectionGeneralResultPanel"),
    extract("ensureInspectionResultModel", "addInspectionExceptionRow"),
    extract("addInspectionExceptionRow", "removeInspectionExceptionRow"),
    extract("setIndividualInspectionResult", "updateInspectionExceptionField"),
    extract("updateInspectionExceptionField", "getTaskExpertAttachment"),
    extract("getInspectionResolutionOverrides", "getInspectionConditionAssessmentOptions")
  ].join("\n");
  const task = { id: "tsk-1", collateralIds: ["COL-1"] };
  const context = run(methods, {
    state: { taskActiveCollateral: { "tsk-1": "COL-1" } },
    getTask: () => task,
    getTaskCollaterals: () => [{ id: "COL-1" }, { id: "COL-2" }],
    getInspectionActiveCollaterals: () => [{ id: "COL-1" }, { id: "COL-2" }],
    isTaskCollateralExcluded: () => false,
    getCollateralChoiceLabel: (collateral) => collateral.id,
    getCollateralObjectIdentifier: (collateral) => collateral.id,
    getInspectionVisitMethod: () => "",
    INSPECTION_VISIT_METHOD_OPTIONS: [],
    getInspectionResolutionResultOptions: () => ["Положительный", "Отрицательный", "Осмотр не проведен"],
    persistTaskState: () => {}
  }, ["addInspectionExceptionRow", "removeInspectionExceptionRow", "updateInspectionExceptionField", "useGeneralInspectionResult", "hasIndividualInspectionResult"]);
  context.addInspectionExceptionRow("tsk-1");
  assert.equal(task.inspectionResolutions["COL-1"].individualResult, true);
  context.updateInspectionExceptionField({
    dataset: { task: "tsk-1", collateral: "COL-1", inspectionExceptionField: "resolutionResult" },
    value: "Отрицательный"
  });
  assert.equal(task.inspectionResolutions["COL-1"].resolutionResult, "Отрицательный");
  context.removeInspectionExceptionRow("tsk-1", "COL-1");
  assert.equal(task.inspectionResolutions["COL-1"], undefined);
  assert.equal(context.hasIndividualInspectionResult(task, { id: "COL-1" }), false);
});

test("inspection conclusion tab contains only the manually completed task conclusion", () => {
  const conclusionStart = app.indexOf("function renderTaskExpertConclusion(");
  const conclusionEnd = app.indexOf("\nfunction renderInspectionActualParametersPanel", conclusionStart);
  const context = run(`${inspectionPredicateSource}\n${app.slice(conclusionStart, conclusionEnd)}`, {
    getTaskCollaterals: () => [{ id: "COL-1", type: "Объекты недвижимости" }],
    getTaskApplicationSubtypeValue: () => "",
    getTaskExpertDefaults: () => ({ result: "Положительное", comment: "", conclusion: "" }),
    getSelectedTaskExpertTemplate: (task) => task.type.toLowerCase().includes("мониторинг")
      ? { name: "Залоговый модуль не формирует печатную форму." }
      : { name: "Акт осмотра недвижимости" },
    getTaskExpertConclusionOutcome: () => "Положительное",
    canGenerateTaskExpertConclusion: () => false,
    getTaskExpertAttachment: () => null,
    toConclusionDateInputValue: (value) => value || "",
    isPledgeOperationTaskType: () => false,
    getTaskPrintResultOptions: () => [],
    getInspectionTaskExpertConclusionOutcome: () => "Положительное",
    renderTaskFormGrid: () => "",
    renderTaskExpertAttachmentRow: (task, attachment, options = {}) => `<div>${options.title || attachment?.title || ""}<input data-task-expert-file="${task.id}"></div>`,
    getRole: () => ({ user: "Исполнитель" }),
    escapeHtml: (value) => String(value ?? "")
  }, ["renderTaskExpertConclusion"]);
  const noFormHtml = context.renderTaskExpertConclusion({ id: "tsk-monitor", type: "Физический мониторинг", status: "В работе" });
  assert.doesNotMatch(noFormHtml, /Негатив по объектам/);
  assert.match(noFormHtml, /Залоговый модуль не формирует печатную форму/);
  assert.doesNotMatch(noFormHtml, /Сформировать документ/);
  assert.match(noFormHtml, /Экспертное заключение по задаче/);
  assert.match(noFormHtml, /data-task-expert-file="tsk-monitor"/);
  const physicalHtml = context.renderTaskExpertConclusion({ id: "s-1126-0001", type: "Первичный осмотр", status: "В работе" });
  assert.match(physicalHtml, /Экспертное заключение по задаче/);
  assert.match(physicalHtml, /Акт осмотра недвижимости/);
  assert.doesNotMatch(physicalHtml, /Фактические параметры осмотра|Общий результат осмотра|Негатив по объектам/);
  assert.doesNotMatch(physicalHtml, /Акт выездного осмотра/);
  assert.match(physicalHtml, /Сформировать документ/);
  assert.doesNotMatch(context.renderTaskExpertConclusion({ id: "s-1126-0001", type: "Первичный осмотр", status: "Завершена" }), /Сформировать документ/);
  assert.match(app, /Фактический исполнитель выезда/);
  assert.doesNotMatch(app, /Информационный блок осмотра/);
  const selectedObjectStart = app.indexOf("function renderInspectionTaskSelectedObjectBlock");
  const selectedObjectEnd = app.indexOf("\nfunction renderMobileInspectionTaskBlock", selectedObjectStart);
  assert.match(app.slice(selectedObjectStart, selectedObjectEnd), /renderInspectionActualParametersPanel\(task, getTaskCollaterals\(task\), \{ scope: "object"/);
  const tabsStart = app.indexOf("function getTaskCardTabs(");
  const tabsEnd = app.indexOf("\nfunction getActiveTaskCardTab", tabsStart);
  assert.match(app.slice(tabsStart, tabsEnd), /Работа по задаче/);
  assert.match(app.slice(tabsStart, tabsEnd), /Заключение по задаче/);
});

test("inspection workbench keeps collapsed rows lightweight for a 150-object task", () => {
  const renderStart = app.indexOf("function renderInspectionWorkArea(");
  const renderEnd = app.indexOf("\nfunction renderTaskMainInspectionContactsGroup", renderStart);
  const rows = Array.from({ length: 151 }, (_, index) => ({ id: `COL-${index + 1}`, type: "Недвижимость", description: `Объект ${index + 1}` }));
  const activeRows = rows.slice(0, 150);
  const workspace = { search: "", filter: "all", selectedIds: ["COL-1", "COL-151"], expandedIds: ["COL-151"] };
  const context = run(app.slice(renderStart, renderEnd), {
    ensureInspectionObjectDataModel: () => {},
    getInspectionWorkspaceState: () => workspace,
    getInspectionActiveCollaterals: () => activeRows,
    getInspectionWorkbenchContext: () => ({ pledgor: "ООО Альфа", city: "Новосибирск" }),
    filterInspectionWorkbenchCollaterals: () => activeRows,
    uniqueItems: (values) => [...new Set(values)],
    getInspectionWorkbenchObjectState: () => ({ state: "missing", stateLabel: "Результат не задан" }),
    getInspectionActualParametersForCollateral: () => ({}),
    getCollateralObjectIdentifier: (item) => item.id,
    getCollateralName: (item) => item.description,
    getTaskCollateralPledgeContractText: () => "",
    escapeHtml: (value) => String(value ?? ""),
    formatRegistryDateTime: (value) => value,
    getInspectionChecklistProgress: () => "0 из 7",
    getInspectionPhotoProgress: () => "0 из 4",
    renderInspectionTaskContactsPanel: () => "<contacts></contacts>",
    normalizeInspectionVisitMethod: () => "",
    getInspectionVisitMethod: () => "",
    getInspectionRequestStatusTone: () => "",
    getInspectionRequestStatusLabel: () => "Не отправлен",
    getInspectionExecutorContact: () => null,
    renderTaskEgrnOrderAction: () => "",
    renderInspectionTaskSelectedObjectBlock: () => "<form>детали</form>"
  }, ["renderInspectionWorkArea", "renderInspectionWorkbenchObjectRows"]);
  const html = context.renderInspectionWorkArea({ id: "s-150", type: "Первичный осмотр" }, rows);
  assert.equal((html.match(/data-inspection-workbench-row/g) || []).length, 150);
  assert.equal((html.match(/data-inspection-workbench-details/g) || []).length, 0);
  assert.deepEqual(workspace.selectedIds, ["COL-1"]);
  assert.deepEqual(workspace.expandedIds, []);
  assert.doesNotMatch(html, /data-inspection-work-selection-count|Выбрано:\s*1/);
  assert.match(html, /Показано 150 из 150 объектов · Выбрано 1/);
  assert.match(html, /Выбрать все отображаемые объекты/);
  assert.match(html, /Залогодатель/);
  assert.match(html, /ООО Альфа/);
  assert.match(html, /Новосибирск/);
  assert.match(html, /Исполнитель выезда/);
  assert.match(html, /0 из 7/);
  assert.match(html, /data-inspection-work-search/);
  assert.match(html, /data-inspection-work-filter/);
});

test("field inspection result panel is removed and its file fields are in object resolution", () => {
  assert.doesNotMatch(app, /function renderFieldInspectionResultBlock\(/);
  const selectedObjectStart = app.indexOf("function renderInspectionTaskSelectedObjectBlock");
  const selectedObjectEnd = app.indexOf("\nfunction renderMobileInspectionTaskBlock", selectedObjectStart);
  assert.doesNotMatch(app.slice(selectedObjectStart, selectedObjectEnd), /renderFieldInspectionResultBlock|Результат выездного осмотра/);
  const actualStart = app.indexOf("function renderInspectionActualParametersPanel(");
  const actualEnd = app.indexOf("\nfunction ensureInspectionActualIndividualModel", actualStart);
  const actualSource = app.slice(actualStart, actualEnd);
  assert.doesNotMatch(actualSource, /Акт выездного исполнителя|Технический план объекта|type: "file"/);
  const resolutionStart = app.indexOf("function renderInspectionResultPanel(");
  const resolutionEnd = app.indexOf("\nfunction getInspectionResolutionResultOptions", resolutionStart);
  const resolutionSource = app.slice(resolutionStart, resolutionEnd);
  assert.match(resolutionSource, /Акт выездного исполнителя/);
  assert.match(resolutionSource, /Технический план объекта/);
  assert.match(resolutionSource, /type: "file"/);
});

test("expert conclusion file row has a conditional preview icon and no status pills", () => {
  const source = [
    extract("getTaskExpertAttachment", "renderTaskExpertAttachmentRow"),
    extract("renderTaskExpertAttachmentRow", "getTaskExpertDefaults")
  ].join("\n");
  const context = run(source, {
    escapeHtml: (value) => String(value ?? ""),
    createDocumentDownloadHref: () => "#"
  }, ["getTaskExpertAttachment", "renderTaskExpertAttachmentRow"]);
  const task = { id: "s-1", documents: [{ title: "Акт осмотра недвижимости", category: "expertConclusion", name: "conclusion.docx" }] };
  assert.equal(context.getTaskExpertAttachment(task)?.name, "conclusion.docx");
  const withFile = context.renderTaskExpertAttachmentRow(task, task.documents[0], { title: task.documents[0].title });
  assert.match(withFile, /data-action="preview-task-expert-document"/);
  assert.match(withFile, /Просмотреть документ/);
  assert.match(withFile, /class="doc-download-button"/);
  assert.match(withFile, /class="doc-delete-button"/);
  assert.doesNotMatch(withFile, /doc-add-button|data-task-expert-file/);
  assert.doesNotMatch(withFile, /Дополнительный|>Файл</);
  const withoutFile = context.renderTaskExpertAttachmentRow({ id: task.id }, null, { title: "Акт осмотра недвижимости" });
  assert.doesNotMatch(withoutFile, /preview-task-expert-document/);
  assert.match(withoutFile, /doc-add-button/);
  assert.match(withoutFile, /data-task-expert-file="s-1"/);
  assert.match(withoutFile, /Акт осмотра недвижимости/);
});

test("attaching a task conclusion uses the mapped print-form name", () => {
  const task = { id: "s-1", type: "Первичный осмотр", documents: [{ title: "Экспертное заключение по задаче", category: "expertConclusion", name: "old.docx" }] };
  const history = [];
  let persisted = 0;
  const context = run(extract("attachTaskExpertFile", "getDocumentOwner"), {
    getTask: () => task,
    getTaskCollaterals: () => [{ id: "COL-1", type: "Объекты недвижимости" }],
    getSelectedTaskExpertTemplate: () => ({ id: "inspection-realty-act", name: "Акт осмотра недвижимости" }),
    formatTaskHistoryDate: () => "2026-12-01 10:30:00",
    getRole: () => ({ user: "Исполнитель" }),
    addTaskHistoryEvent: (_task, event) => history.push(event),
    persistTaskState: () => { persisted += 1; },
    addToast: () => {}
  }, ["attachTaskExpertFile"]);
  context.attachTaskExpertFile("s-1", { name: "conclusion.docx", size: 2048 });
  assert.equal(task.documents.length, 1);
  assert.equal(task.documents[0].category, "expertConclusion");
  assert.equal(task.documents[0].title, "Акт осмотра недвижимости");
  assert.equal(task.documents[0].name, "conclusion.docx");
  assert.match(history[0].comment, /Акт осмотра недвижимости/);
  assert.equal(persisted, 1);

  const noTemplateTask = { id: "doc-1", type: "Документарный контроль", documents: [] };
  const manualHistory = [];
  const manualContext = run(extract("attachTaskExpertFile", "getDocumentOwner"), {
    getTask: () => noTemplateTask,
    getTaskCollaterals: () => [{ id: "COL-2", type: "Воздушные суда" }],
    getSelectedTaskExpertTemplate: () => ({ id: "no-print-form", name: "Залоговый модуль не формирует печатную форму." }),
    formatTaskHistoryDate: () => "2026-12-01 10:30:00",
    getRole: () => ({ user: "Исполнитель" }),
    addTaskHistoryEvent: (_task, event) => manualHistory.push(event),
    persistTaskState: () => {},
    addToast: () => {}
  }, ["attachTaskExpertFile"]);
  manualContext.attachTaskExpertFile("doc-1", { name: "signed-conclusion.pdf", size: 1024 });
  assert.equal(noTemplateTask.documents.length, 1);
  assert.equal(noTemplateTask.documents[0].title, "Экспертное заключение по задаче");
  assert.equal(noTemplateTask.documents[0].name, "signed-conclusion.pdf");
  assert.equal(noTemplateTask.documents[0].templateId, "");
  assert.match(manualHistory[0].comment, /Экспертное заключение по задаче/);
});

test("inspection task outcome in expert conclusion is manual and editable", () => {
  const outcomeSource = extract("getInspectionTaskExpertConclusionOutcome", "getTaskExpertConclusionOutcome");
  const outcomeContext = run(outcomeSource, {
    getInspectionActiveCollaterals: (_task, collaterals) => collaterals,
    getInspectionResolutionResultValue: (_result, _task, collateral) => collateral.result
  }, ["getInspectionTaskExpertConclusionOutcome"]);
  const task = { id: "s-1126-0001", type: "Первичный осмотр" };
  assert.equal(outcomeContext.getInspectionTaskExpertConclusionOutcome(task, [
    { id: "COL-1", result: "Положительный" },
    { id: "COL-2", result: "Условно-положительный" }
  ]), "Положительное с замечаниями");
  assert.equal(outcomeContext.getInspectionTaskExpertConclusionOutcome(task, [
    { id: "COL-1", result: "Положительный" },
    { id: "COL-2", result: "Осмотр не проведен" }
  ]), "Отрицательное");
  assert.equal(outcomeContext.getInspectionTaskExpertConclusionOutcome(task, [
    { id: "COL-1", result: "Положительный" },
    { id: "COL-2", result: "" }
  ]), "");

  const renderStart = app.indexOf("function renderTaskExpertConclusion(");
  const renderEnd = app.indexOf("\nfunction renderInspectionActualParametersPanel", renderStart);
  const renderedFields = {};
  const renderContext = run(`${inspectionPredicateSource}\n${app.slice(renderStart, renderEnd)}`, {
    getTaskCollaterals: () => [],
    getTaskApplicationSubtypeValue: () => "",
    getTaskExpertDefaults: () => ({ result: "Положительное", comment: "", conclusion: "" }),
    getSelectedTaskExpertTemplate: () => ({ name: "Осмотр" }),
    getTaskExpertConclusionOutcome: () => "Положительное",
    getInspectionTaskExpertConclusionOutcome: () => "Положительное",
    canGenerateTaskExpertConclusion: () => false,
    getTaskExpertAttachment: () => null,
    toConclusionDateInputValue: (value) => value || "",
    isPledgeOperationTaskType: () => false,
    getTaskPrintResultOptions: () => [],
    renderTaskFormGrid: (fields) => {
      renderedFields.labels = fields.map(({ label }) => label);
      renderedFields.fields = fields;
      return "";
    },
    renderTaskExpertAttachmentRow: () => "",
    getRole: () => ({ user: "Исполнитель" }),
    escapeHtml: (value) => String(value ?? "")
  }, ["renderTaskExpertConclusion"]);
  const conclusionContext = renderContext;
  const positiveHtml = conclusionContext.renderTaskExpertConclusion(task);
  const outcomeField = renderedFields.fields.find(({ label }) => label === "Итог заключения");
  assert.ok(outcomeField);
  assert.equal(outcomeField.value, "");
  assert.equal(Boolean(outcomeField.readonly), false);
  assert.doesNotMatch(positiveHtml, /Причина отрицательного заключения/);

  const negativeTask = { ...task, expertOutcome: "Отрицательное", negativeConclusionReason: "Объект не осмотрен" };
  const negativeHtml = conclusionContext.renderTaskExpertConclusion(negativeTask);
  const negativeOutcomeField = renderedFields.fields.find(({ label }) => label === "Итог заключения");
  assert.equal(negativeOutcomeField.value, "Отрицательное");
  assert.equal(Boolean(negativeOutcomeField.readonly), false);
  assert.doesNotMatch(negativeHtml, /Причина отрицательного заключения|data-task-expert="negativeConclusionReason"/);

  const nonInspectionTask = { id: "c-1126-0001", type: "Единичная переоценка", expertOutcome: "Отрицательное" };
  conclusionContext.getTaskExpertConclusionOutcome = () => "Положительное";
  conclusionContext.getTaskExpertDefaults = () => ({ result: "Положительный", comment: "", conclusion: "" });
  conclusionContext.renderTaskExpertConclusion(nonInspectionTask);
  const editableOutcomeField = renderedFields.fields.find(({ label }) => label === "Итог заключения");
  assert.equal(Boolean(editableOutcomeField.readonly), false);
  assert.equal(editableOutcomeField.value, "Отрицательное");
});

test("printed inspection conclusion uses only the manually entered task outcome", () => {
  const source = extract("buildTaskExpertConclusionContent", "buildListRevaluationPrintContent");
  let aggregateCalls = 0;
  const context = run(source, {
    getTaskContracts: () => [],
    hasExplicitTaskDealScope: () => false,
    getContract: () => null,
    getTaskApplication: () => null,
    normalizeApplicationDealProduct: () => "",
    parseNumericInput: () => 0,
    getTaskExpertDefaults: () => ({ result: "Положительное", comment: "", conclusion: "" }),
    isInspectionTaskType: (type) => type === "Первичный осмотр",
    isInspectionWorkTaskType: (type) => type === "Первичный осмотр",
    getInspectionTaskExpertConclusionOutcome: () => { aggregateCalls += 1; return "Отрицательное"; },
    getTaskExpertConclusionOutcome: () => "Положительное",
    getMainPledgor: () => ({ name: "", idn: "" }),
    uniqueItems: (items) => [...new Set(items)],
    summarizeNames: () => "-",
    getContractPartyRole: () => "",
    getTaskInitiator: () => "-",
    isListRevaluationTaskType: () => false,
    isMonitoringTaskType: () => false,
    isMobileInspectionTaskType: () => false,
    buildInspectionPrintContent: () => []
  }, ["buildTaskExpertConclusionContent"]);
  const task = { id: "s-1126-0001", type: "Первичный осмотр", title: "Осмотр", status: "В работе" };
  const template = { name: "Акт осмотра" };

  const manualOutcome = context.buildTaskExpertConclusionContent(
    { ...task, expertOutcome: "Положительное с замечаниями" }, null, [], template, "01.12.2026"
  );
  assert.ok(manualOutcome.includes("Итог заключения: Положительное с замечаниями"));
  assert.equal(aggregateCalls, 0);

  const blankOutcome = context.buildTaskExpertConclusionContent(task, null, [], template, "01.12.2026");
  assert.ok(blankOutcome.includes("Итог заключения: "));
  assert.equal(aggregateCalls, 0);
});

test("expert conclusion tab is the only task-level result area", () => {
  const conclusionStart = app.indexOf("function renderTaskCardTabContent(");
  const conclusionEnd = app.indexOf("\nfunction getInspectionWorkspaceState", conclusionStart);
  const taskTabs = app.slice(conclusionStart, conclusionEnd);
  assert.match(taskTabs, /activeTab === "conclusion"[\s\S]*renderTaskExpertConclusion/);
  assert.doesNotMatch(taskTabs, /renderInspectionGeneralResultPanel|renderInspectionExceptionsPanel/);
  assert.match(css, /\.inspection-workbench-table\s*\{/);
});
