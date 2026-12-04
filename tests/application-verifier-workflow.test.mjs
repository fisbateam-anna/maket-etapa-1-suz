import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { buildApplicationConclusionCsv } from "../src/application-conclusion.js";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function sourceBlock(start, end) {
  const startIndex = appSource.indexOf(start);
  const endIndex = appSource.indexOf(end, startIndex);
  assert.notEqual(startIndex, -1, `Missing source start: ${start}`);
  assert.notEqual(endIndex, -1, `Missing source end: ${end}`);
  return appSource.slice(startIndex, endIndex);
}

test("application task grouping aggregates unique pledgors, collateral types and cities", () => {
  const helper = sourceBlock("function getTaskApplicationGroupingValues(task)", "function renderApplicationReferenceOptions");
  const first = { id: "COL-1", type: "Объекты недвижимости", pledgors: [{ name: "ООО Альфа" }, { name: "ООО Бета" }] };
  const second = { id: "COL-2", type: "Объекты недвижимости", pledgors: [{ name: "ООО Альфа" }] };
  const context = {
    getTaskCollaterals: () => [first, second],
    getMainPledgor: () => ({ name: "Залогодатель" }),
    getCollateralTypeLabel: (item) => item.type,
    getTaskCollateralCity: (item) => item.id === "COL-1" ? "Новосибирск" : "Омск",
    uniqueItems: (items) => [...new Set(items.filter(Boolean))]
  };
  vm.runInNewContext(`${helper}\nglobalThis.grouping = getTaskApplicationGroupingValues;`, context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.grouping({ id: "tsk-1" }))), {
    pledgors: "ООО Альфа, ООО Бета",
    collateralTypes: "Объекты недвижимости",
    cities: "Новосибирск, Омск"
  });
});

test("creating a task from an application copies chosen collateral without removing it from the application", () => {
  const create = sourceBlock("function submitApplicationTaskCreate(applicationId)", "\nfunction canExcludeApplicationTask");
  const collaterals = [{ id: "COL-1" }, { id: "COL-2" }];
  const application = { id: "APP-1", number: "app-1126-001", status: "В работе", collateralIds: ["COL-1", "COL-2"], taskIds: [] };
  const tasks = [];
  const state = { modal: { type: "applicationTaskCreate", applicationId: application.id, taskType: "Единичная переоценка", selectedCollateralIds: ["COL-1"] }, taskActiveCollateral: {} };
  const context = {
    state,
    clone: (value) => structuredClone(value),
    document: { getElementById: (id) => ({
      applicationTaskType: { value: "Единичная переоценка" },
      applicationTaskInspectionMethod: { value: "" },
      applicationTaskComment: { value: "Проверить объект" },
      applicationTaskAssignee: { value: "Мария Петрова" },
      applicationTaskDue: { value: "2026-12-04" }
    }[id] || null) },
    getApplication: () => application,
    hasExplicitApplicationDealRows: (item) => Array.isArray(item?.deals) && (item.deals.length > 0 || item.dealScopeExplicit === true),
    canCreateTaskFromApplication: () => true,
    getUnifiedTaskType: (value) => value,
    taskTypes: ["Единичная переоценка"],
    uniqueItems: (items) => [...new Set(items.filter(Boolean))],
    getApplicationCollaterals: () => collaterals,
    getApplicationActiveCollaterals: () => collaterals,
    isInspectionTaskType: () => false,
    getCollateral: (id) => collaterals.find((item) => item.id === id),
    formatTaskHistoryDate: () => "30.11.2026 10:00",
    getApplicationClientName: () => "ООО Клиент",
    getApplicationInn: () => "5400000000",
    getApplicationProductSummary: () => "Кредит",
    getApplicationInitialInspectionFormat: () => "",
    createTask: (payload) => {
      const task = { id: "c-1126-0001", ...payload };
      tasks.push(task);
      return task;
    },
    getTaskDisplayType: (task) => task.type,
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addApplicationHistoryEvent: () => {},
    getDefaultTaskAssigneeForType: () => "Исполнитель",
    getDefaultInitialTaskDueDate: () => "2026-12-04",
    addToast: () => {}
  };
  vm.runInNewContext(`${create}\nglobalThis.submit = submitApplicationTaskCreate;`, context);
  context.submit(application.id);

  assert.deepEqual(application.collateralIds, ["COL-1", "COL-2"]);
  assert.deepEqual(application.taskIds, ["c-1126-0001"]);
  assert.deepEqual(tasks[0].collateralIds, ["COL-1"]);
  assert.equal(tasks[0].applicationNumber, application.number);
  assert.equal(state.modal, null);
});

test("runtime restoration does not auto-create tasks for valuation applications without linked tasks", () => {
  const restore = sourceBlock("function ensureApplicationsHaveInitialTasks(data)", "\nfunction getDataApplicationTasks");
  const valuation = { id: "APP-VAL", applicationType: "Оценка залога", status: "Новая", collateralIds: ["COL-1"], taskIds: [] };
  const inspection = { id: "APP-INS", applicationType: "Осмотр имущества", status: "Новая", collateralIds: ["COL-2"], taskIds: [] };
  const generated = [];
  const data = { applications: [valuation, inspection], tasks: [] };
  const context = {
    normalizeApplicationType: (value) => value,
    uniqueItems: (items) => [...new Set(items.filter(Boolean))],
    getDataApplicationTasks: () => [],
    buildDataInitialTaskForApplication: (_data, application) => {
      generated.push(application.id);
      return { id: `task-${application.id}`, applicationId: application.id };
    }
  };
  vm.runInNewContext(`${restore}\nglobalThis.restore = ensureApplicationsHaveInitialTasks;`, context);
  context.restore(data);

  assert.deepEqual(generated, ["APP-INS"]);
  assert.deepEqual(JSON.parse(JSON.stringify(data.applications.map((application) => application.id))), ["APP-VAL", "APP-INS"]);
  assert.deepEqual(JSON.parse(JSON.stringify(data.applications[0].taskIds)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(data.tasks.map((task) => task.id))), ["task-APP-INS"]);
});

test("runtime passes the persisted snapshot to demo hydration", () => {
  assert.match(appSource, /hydrateApplicationDemoData\(runtimeData,\s*\{\s*savedState\s*\}\)/);
});

test("application collateral edit permission is restricted to its initiator in editable statuses", () => {
  const access = sourceBlock("function canEditApplicationCollateral(application)", "\nfunction canVerifierWorkOnApplication");
  let role = { id: "initiator", user: "Анна Кузнецова" };
  const context = {
    getApplicationRegistryStatus: (status) => status,
    getRole: () => role,
    getApplicationInitiator: (application) => application.initiator
  };
  vm.runInNewContext(`${access}\nglobalThis.canEdit = canEditApplicationCollateral;`, context);
  const returned = { status: "Требуется доработка", initiator: "Анна Кузнецова" };

  assert.equal(context.canEdit(returned), true);
  role = { id: "verifier", user: "Мария Петрова" };
  assert.equal(context.canEdit(returned), false);
  role = { id: "initiator", user: "Другой пользователь" };
  assert.equal(context.canEdit(returned), false);
  role = { id: "initiator", user: "Анна Кузнецова" };
  assert.equal(context.canEdit({ ...returned, status: "Новая" }), false);
  assert.equal(context.canEdit(null), true, "a not-yet-created application form remains editable");
});

test("application collateral edit modal and save handler both recheck initiator access", () => {
  const modalBlock = sourceBlock("function openEditCollateralModal(", "\nfunction getNewCollateralSubtypeField");
  const contextGuard = sourceBlock("function isApplicationCreateDraftActive()", "\nfunction getApplicationPageTitle");
  const state = { newTask: { key: "application-card:APP-1", applicationNumber: "APP-1" } };
  const notices = [];
  let draftCreated = false;
  const modalContext = {
    state,
    getApplication: (id) => id === "APP-1" ? { id, status: "Требуется доработка" } : null,
    canEditApplicationCollateral: () => false,
    addToast: (...args) => notices.push(args),
    getCollateral: () => ({ id: "COL-1" }),
    createNewCollateralDraft: () => { draftCreated = true; return {}; }
  };
  vm.runInNewContext(`${contextGuard}\n${modalBlock}\nglobalThis.openEdit = openEditCollateralModal;`, modalContext);
  modalContext.openEdit("COL-1");
  assert.equal(state.modal, undefined);
  assert.equal(draftCreated, false);
  assert.equal(notices.length, 1);

  state.newTask = { key: "application-create" };
  modalContext.openEdit("COL-1");
  assert.equal(state.modal?.context, "applicationCreate", "an explicit unsaved application draft remains editable");
  state.modal = undefined;
  state.newTask = { key: "application-card:APP-1", applicationNumber: "APP-1" };
  modalContext.openEdit("COL-1", { context: "application", applicationId: "APP-1" });
  assert.equal(state.modal, undefined, "an existing application is rechecked against role and status");

  modalContext.canEditApplicationCollateral = () => true;
  modalContext.openEdit("COL-1", { context: "application", applicationId: "APP-1" });
  assert.equal(state.modal?.applicationId, "APP-1");

  const submitBlock = sourceBlock("function submitNewCollateral()", "\nfunction submitImportCollaterals");
  const submitContext = {
    state: { newTask: { key: "application-card:APP-1" }, modal: { mode: "edit", context: "application", applicationId: "" }, newCollateralDraft: { id: "COL-1" } },
    canEditCollateralInContext: () => false,
    getApplication: () => ({ id: "APP-1", status: "Требуется доработка" }),
    canEditApplicationCollateral: () => false,
    createDraftCollateralFromForm: () => { throw new Error("must not read or save the edit form"); },
    addToast: (...args) => notices.push(args)
  };
  vm.runInNewContext(`${submitBlock}\nglobalThis.submit = submitNewCollateral;`, submitContext);
  submitContext.submit();
  assert.equal(submitContext.state.modal, null);
  assert.equal(submitContext.state.newCollateralDraft, null);
});

test("application collateral edit action is bound to an explicit current form context", () => {
  const guardBlock = sourceBlock("function isApplicationCreateDraftActive()", "\nfunction getApplicationPageTitle");
  const context = {
    state: { newTask: { key: "application-card:APP-1" } },
    getApplication: () => null,
    canEditApplicationCollateral: () => true
  };
  vm.runInNewContext(`${guardBlock}\nglobalThis.isCreate = isApplicationCreateDraftActive;\nglobalThis.getContext = getApplicationCollateralEditContext;\nglobalThis.canEditCollateral = canEditCollateralInContext;`, context);
  assert.equal(context.isCreate(), false, "an application card must not be mistaken for a new-application form");
  assert.equal(context.getContext({ dataset: {} }), null, "missing application context cannot fall back to creation mode");
  assert.equal(context.getContext({ dataset: { applicationCreate: "true" } }), null, "a create marker is insufficient outside the active create form");
  assert.equal(context.canEditCollateral("application", "MISSING"), false, "a missing application cannot pass through the create-form allowance");
  assert.deepEqual(JSON.parse(JSON.stringify(context.getContext({ dataset: { application: "APP-1" } }))), {
    context: "application",
    applicationId: "APP-1"
  });
  context.state.newTask.key = "application-create:COL-1";
  assert.equal(context.isCreate(), true, "the legitimate unsaved application form is recognized");
  assert.deepEqual(JSON.parse(JSON.stringify(context.getContext({ dataset: { applicationCreate: "true" } }))), {
    context: "applicationCreate",
    applicationId: ""
  });
});

test("linked-task exclusion control is the last column and completed tasks are disabled", () => {
  const table = sourceBlock("function renderApplicationLinkedTasksTable(application)", "\nfunction renderApplicationTaskConclusionToggle");
  const tasks = [
    { id: "c-1126-0001", status: "В работе" },
    { id: "c-1126-0002", status: "Завершена" }
  ];
  const state = { applicationTaskConclusionsExpanded: {} };
  const context = {
    state,
    getApplicationTasks: () => tasks,
    canVerifierWorkOnApplication: () => true,
    getApplicationRegistryStatus: (status) => status,
    getTaskApplicationGroupingValues: () => ({ pledgors: "ООО Альфа", collateralTypes: "Недвижимость", cities: "Омск" }),
    isTaskClosed: (task) => task.status === "Завершена",
    renderApplicationTaskConclusionToggle: () => "toggle",
    renderApplicationLinkedTaskNumberCell: (task) => task.id,
    getTaskDisplayType: () => "Оценка",
    escapeHtml: (value) => String(value),
    badge: (value) => value,
    formatRegistryDateTime: (value) => value || "-",
    getTaskCreatedDateTime: () => "01.12.2026",
    renderTaskConclusionSummary: () => ""
  };
  vm.runInNewContext(`${table}\nglobalThis.renderTable = renderApplicationLinkedTasksTable;`, context);
  const html = context.renderTable({ id: "APP-1", status: "В работе" });
  const exclusionHeader = html.indexOf("Исключить из дальнейшей обработки");
  assert.ok(exclusionHeader > html.indexOf("<th class=\"application-linked-due-cell\">Срок</th>"));
  assert.ok(!html.includes("Исключить выбранные задачи"));
  assert.match(html, /data-application-task-exclusion[^>]*aria-label="Исключить из дальнейшей обработки"/);
  assert.match(html, /disabled><\/td>/);
  assert.match(html, /Завершенную задачу нельзя исключить/);
});

test("single-task exclusion opens only for a linked unfinished task", () => {
  const block = sourceBlock("function canExcludeApplicationTask(application, task)", "\nfunction excludeApplicationTask(applicationId, taskId)");
  const open = sourceBlock("function openExcludeApplicationTask(applicationId, taskId)", "\nfunction excludeApplicationTask(applicationId, taskId)");
  const active = { id: "c-1126-0001", status: "В работе" };
  const closed = { id: "c-1126-0002", status: "Завершена" };
  const application = { id: "APP-1", status: "В работе", taskIds: [active.id, closed.id] };
  const tasks = [active, closed];
  const state = { modal: null };
  const context = {
    state,
    getApplication: () => application,
    getTask: (id) => tasks.find((task) => task.id === id),
    canVerifierWorkOnApplication: () => true,
    getApplicationRegistryStatus: (status) => status,
    getApplicationTasks: () => tasks,
    isTaskClosed: (task) => task.status === "Завершена"
  };
  vm.runInNewContext(`${block}\n${open}\nglobalThis.open = openExcludeApplicationTask;`, context);
  context.open(application.id, active.id);
  assert.deepEqual(JSON.parse(JSON.stringify(state.modal)), { type: "excludeApplicationTask", applicationId: "APP-1", taskId: active.id });
  state.modal = null;
  context.open(application.id, closed.id);
  assert.equal(state.modal, null);
  context.open(application.id, "unlinked-task");
  assert.equal(state.modal, null);
});

test("exclusion modal identifies one task and requires a comment", () => {
  const modal = sourceBlock("function renderExcludeApplicationTaskModal()", "\nfunction renderReassignModal");
  const task = { id: "c-1126-0001", status: "В работе", type: "Оценка" };
  const application = { id: "APP-1", status: "В работе", taskIds: [task.id] };
  const context = {
    state: { modal: { applicationId: application.id, taskId: task.id } },
    getApplication: () => application,
    getTask: () => task,
    canExcludeApplicationTask: () => true,
    escapeHtml: (value) => String(value),
    getTaskDisplayType: (record) => record.type
  };
  vm.runInNewContext(`${modal}\nglobalThis.renderModal = renderExcludeApplicationTaskModal;`, context);
  const html = context.renderModal();
  assert.match(html, /Исключить задачу из дальнейшей обработки\?/);
  assert.match(html, /c-1126-0001 · Оценка/);
  assert.match(html, /id="applicationTaskExclusionComment" required/);
  assert.match(html, /data-action="cancel-exclude-application-task"/);
  assert.match(html, /data-action="confirm-exclude-application-task"/);
});

test("single-task exclusion saves comment to both histories and preserves the existing close behavior", () => {
  const exclude = sourceBlock("function excludeApplicationTask(applicationId, taskId)", "\nfunction completeApplication(applicationId)");
  const task = { id: "c-1126-0001", status: "В работе", collateralIds: ["COL-1", "COL-2"], history: [] };
  const otherTask = { id: "c-1126-0002", status: "Завершена", collateralId: "COL-3", history: [] };
  const application = { id: "APP-1", number: "app-1126-001", status: "В работе", taskIds: [task.id, otherTask.id], excludedCollateralIds: [], history: [] };
  const state = { modal: { type: "excludeApplicationTask", applicationId: application.id, taskId: task.id } };
  const entries = [];
  const context = {
    state,
    document: { getElementById: () => ({ value: "Объекты не подлежат дальнейшей обработке", focus() {} }) },
    getApplication: () => application,
    getTask: (id) => id === task.id ? task : otherTask,
    canExcludeApplicationTask: (record, selected) => record === application && selected === task && selected.status !== "Завершена",
    getApplicationTasks: () => [task, otherTask],
    getTaskCollateralIds: (record) => [...new Set([...(record.collateralIds || []), record.collateralId].filter(Boolean))],
    uniqueItems: (values) => [...new Set(values.filter(Boolean))],
    isTaskClosed: (record) => record.status === "Завершена",
    formatTaskHistoryDate: () => "03.12.2026 10:00",
    getRole: () => ({ user: "Мария Петрова" }),
    getTaskDisplayType: (record) => record.type || "Оценка",
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addTaskHistoryEvent: (record, entry) => record.history.unshift(entry),
    addApplicationHistoryEvent: (record, entry) => record.history.unshift(entry),
    getApplicationRegistryStatus: (status) => status,
    addToast: (...args) => entries.push(args)
  };
  vm.runInNewContext(`${exclude}\nglobalThis.exclude = excludeApplicationTask;`, context);
  context.exclude(application.id, task.id);

  assert.equal(task.status, "Завершена");
  assert.equal(task.excludedFromFurtherProcessing, true);
  assert.equal(task.exclusionComment, "Объекты не подлежат дальнейшей обработке");
  assert.deepEqual(task.excludedCollateralIds, ["COL-1", "COL-2"]);
  assert.equal(task.history[0].action, "Исключение задачи из дальнейшей обработки");
  assert.match(task.history[0].comment, /Объекты не подлежат дальнейшей обработке/);
  assert.deepEqual(application.excludedCollateralIds, ["COL-1", "COL-2"]);
  assert.equal(application.history[0].action, "Исключение задачи из дальнейшей обработки");
  assert.match(application.history[0].comment, /Объекты не подлежат дальнейшей обработке/);
  assert.equal(application.status, "Завершена");
  assert.equal(otherTask.excludedFromFurtherProcessing, undefined);
  assert.equal(state.modal, null);
});

test("blank comment and a task completed while modal was open are rejected", () => {
  const exclude = sourceBlock("function excludeApplicationTask(applicationId, taskId)", "\nfunction completeApplication(applicationId)");
  const task = { id: "c-1126-0001", status: "В работе", history: [] };
  const application = { id: "APP-1", status: "В работе", taskIds: [task.id], history: [] };
  const state = { modal: { type: "excludeApplicationTask", applicationId: application.id, taskId: task.id } };
  let persisted = 0;
  const warnings = [];
  const context = {
    state,
    document: { getElementById: () => ({ value: "", focus() {} }) },
    getApplication: () => application,
    getTask: () => task,
    canExcludeApplicationTask: (_record, selected) => selected.status !== "Завершена",
    addToast: (title) => warnings.push(title),
    persistApplicationMutation: (mutate) => { persisted += 1; mutate(); return true; }
  };
  vm.runInNewContext(`${exclude}\nglobalThis.exclude = excludeApplicationTask;`, context);
  context.exclude(application.id, task.id);
  assert.equal(persisted, 0);
  assert.equal(task.excludedFromFurtherProcessing, undefined);
  assert.equal(state.modal.type, "excludeApplicationTask");
  assert.equal(warnings[0], "Укажите комментарий");

  task.status = "Завершена";
  context.exclude(application.id, task.id);
  assert.equal(persisted, 0);
  assert.equal(task.excludedFromFurtherProcessing, undefined);
  assert.equal(state.modal, null);
  assert.equal(warnings[1], "Задача не исключена");
});

test("excluding one task leaves the application open while another task remains active", () => {
  const exclude = sourceBlock("function excludeApplicationTask(applicationId, taskId)", "\nfunction completeApplication(applicationId)");
  const selected = { id: "c-1126-0001", status: "Назначена", collateralId: "COL-1", history: [] };
  const remaining = { id: "c-1126-0002", status: "В работе", collateralId: "COL-2", history: [] };
  const tasks = [selected, remaining];
  const application = { id: "APP-1", number: "app-1126-001", status: "В работе", taskIds: tasks.map((task) => task.id), history: [] };
  const state = { modal: { type: "excludeApplicationTask", applicationId: application.id, taskId: selected.id } };
  const context = {
    state,
    document: { getElementById: () => ({ value: "Задача больше не требуется", focus() {} }) },
    getApplication: () => application,
    getTask: (id) => tasks.find((task) => task.id === id),
    canExcludeApplicationTask: (_record, task) => task === selected && !["Завершена"].includes(task.status),
    getApplicationTasks: () => tasks,
    getTaskCollateralIds: (task) => [task.collateralId],
    uniqueItems: (values) => [...new Set(values.filter(Boolean))],
    isTaskClosed: (task) => task.status === "Завершена",
    formatTaskHistoryDate: () => "03.12.2026 10:00",
    getRole: () => ({ user: "Мария Петрова" }),
    getTaskDisplayType: () => "Оценка",
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addTaskHistoryEvent: (task, event) => task.history.unshift(event),
    addApplicationHistoryEvent: (record, event) => record.history.unshift(event),
    getApplicationRegistryStatus: (status) => status,
    addToast: () => {}
  };
  vm.runInNewContext(`${exclude}\nglobalThis.exclude = excludeApplicationTask;`, context);
  context.exclude(application.id, selected.id);
  assert.equal(selected.status, "Завершена");
  assert.equal(application.status, "В работе");
  assert.equal(remaining.status, "В работе");
});

test("failed exclusion persistence rolls back task, application and histories", () => {
  const persistence = sourceBlock("function persistApplicationMutation(mutate)", "\nconst documentRules");
  const exclude = sourceBlock("function excludeApplicationTask(applicationId, taskId)", "\nfunction completeApplication(applicationId)");
  const task = { id: "c-1126-0001", status: "В работе", collateralIds: ["COL-1", "COL-2"], history: [] };
  const application = { id: "APP-1", number: "app-1126-001", status: "В работе", taskIds: [task.id], excludedCollateralIds: [], history: [] };
  const state = {
    data: { applications: [application], tasks: [task], collaterals: [] },
    modal: { type: "excludeApplicationTask", applicationId: application.id, taskId: task.id }
  };
  let comment = "Операция отменена";
  const context = {
    state,
    clone: (value) => structuredClone(value),
    persistTaskState: () => false,
    getApplication: () => state.data.applications.find((item) => item.id === application.id),
    getTask: (id) => state.data.tasks.find((item) => item.id === id),
    canExcludeApplicationTask: (_application, selected) => Boolean(selected && selected.status !== "Завершена"),
    getApplicationRegistryStatus: (value) => value,
    getApplicationTasks: (record) => record.taskIds.map((id) => state.data.tasks.find((item) => item.id === id)).filter(Boolean),
    getTaskCollateralIds: (record) => [...new Set([...(record.collateralIds || []), record.collateralId].filter(Boolean))],
    isTaskClosed: (record) => record.status === "Завершена",
    formatTaskHistoryDate: () => "30.11.2026 10:00:00",
    document: { getElementById: () => ({ get value() { return comment; }, focus() {} }) },
    uniqueItems: (items) => [...new Set(items.filter(Boolean))],
    getTaskDisplayType: () => "Оценка",
    addTaskHistoryEvent: (record, entry) => record.history.unshift(entry),
    getRole: () => ({ user: "Ольга Верификатор" }),
    addApplicationHistoryEvent: (record, entry) => { record.history = [entry, ...(record.history || [])]; },
    addToast: () => {}
  };
  vm.runInNewContext(`${persistence}\n${exclude}\nglobalThis.exclude = excludeApplicationTask;`, context);
  context.exclude(application.id, task.id);

  assert.equal(state.data.applications[0].status, "В работе");
  assert.deepEqual(state.data.applications[0].excludedCollateralIds, []);
  assert.equal(state.data.tasks[0].status, "В работе");
  assert.equal(state.data.tasks[0].excludedCollateralIds, undefined);
  assert.deepEqual(state.data.tasks[0].history, []);
  assert.deepEqual(state.data.applications[0].history, []);
  assert.equal(state.modal.type, "excludeApplicationTask");
});

test("application completion is rejected until all linked tasks are closed", () => {
  const complete = sourceBlock("function completeApplication(applicationId)", "\nfunction resubmitApplicationCard");
  const task = { id: "c-1126-0001", status: "В работе" };
  const application = { id: "APP-1", number: "app-1126-001", status: "В работе", taskIds: [task.id] };
  const events = [];
  let persistCount = 0;
  let warning = "";
  const context = {
    getApplication: () => application,
    canCompleteApplication: () => task.status === "Завершена",
    getApplicationTasks: () => [task],
    isTaskClosed: (item) => item.status === "Завершена",
    persistApplicationMutation: (mutate) => { persistCount += 1; mutate(); return true; },
    addApplicationHistoryEvent: (_record, entry) => events.push(entry),
    addToast: (title) => { warning = title; }
  };
  vm.runInNewContext(`${complete}\nglobalThis.complete = completeApplication;`, context);
  context.complete(application.id);
  assert.equal(application.status, "В работе");
  assert.equal(persistCount, 0);
  assert.equal(warning, "Заявка не завершена");

  task.status = "Завершена";
  context.complete(application.id);
  assert.equal(application.status, "Завершена");
  assert.equal(persistCount, 1);
  assert.equal(events[0].action, "Завершение заявки");
});

test("generating application conclusion persists date, CSV, task rows and history", () => {
  const rows = sourceBlock("function getApplicationConclusionRows(application)", "\nfunction renderApplicationFinalConclusionBlock");
  const generate = sourceBlock("function generateApplicationConclusion(applicationId)", "\nfunction renderApplicationReturnNotice");
  const tasks = [{ id: "c-1126-0007", type: "Единичная переоценка", assignee: "Мария Петрова" }];
  const application = { id: "APP-1", number: "app-1126-001", status: "В работе" };
  const events = [];
  const context = {
    document: { querySelector: () => ({ value: "2026-11-30" }) },
    getApplication: () => application,
    canVerifierWorkOnApplication: () => true,
    getApplicationRegistryStatus: (value) => value,
    getApplicationTasks: () => tasks,
    getTaskConclusionSummary: () => ({ date: "29.11.2026", responsible: "Мария Петрова", outcome: "Положительное", comments: "Проверено; согласовано", conclusions: "Стоимость подтверждена", attachment: { name: "Conclusion.pdf" } }),
    getTaskDisplayType: (task) => task.type,
    buildApplicationConclusionCsv,
    formatTaskHistoryDate: () => "30.11.2026 10:45:00",
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addApplicationHistoryEvent: (_record, entry) => events.push(entry),
    addToast: () => {}
  };
  vm.runInNewContext(`${rows}\n${generate}\nglobalThis.generate = generateApplicationConclusion;`, context);
  context.generate(application.id);

  assert.equal(application.finalConclusion.date, "2026-11-30");
  assert.equal(application.finalConclusion.fileName, "Итоговое_заключение_app-1126-001.csv");
  assert.match(application.finalConclusion.csvContent, /"Conclusion\.pdf"/);
  assert.equal(application.finalConclusion.rows[0].taskNumber, "c-1126-0007");
  assert.equal(application.finalConclusion.rows[0].attachmentName, "Conclusion.pdf");
  assert.equal(application.finalConclusion.generatedAt, "30.11.2026 10:45:00");
  assert.equal(events[0].action, "Сформировано итоговое заключение");
});

test("assessment resubmission routes through application save and does not create a duplicate task", () => {
  const submit = sourceBlock("function submitNewApplication(applicationId = \"\")", "\nfunction takeApplicationToWork");
  assert.match(submit, /getApplicationRegistryStatus\(existingApplication\.status\) === "Требуется доработка"/);
  assert.match(submit, /resubmitApplicationCard\(applicationId \|\| existingApplication\.id\)/);
  assert.match(submit, /const verifierCreatesTasks = isEvaluationApplication\(application\)/);
  assert.match(submit, /if \(!verifierCreatesTasks\)\s*\{\s*initialTask = createInitialTaskForApplication/);
  assert.match(submit, /передана верификатору, задачи еще не созданы/);
});

test("resubmitting a returned application resolves the return and does not add a task", () => {
  const functions = sourceBlock("function resubmitApplicationCard(applicationId)", "\nfunction submitNewTask");
  const application = {
    id: "APP-1", number: "app-1126-001", status: "Требуется доработка", initiator: "Ирина Соколова",
    returnToInitiator: { status: "Ожидает доработки", comment: "Уточните данные." },
    taskIds: ["c-1126-0007"], collateralIds: ["COL-1"]
  };
  const linkedTasks = [{ id: "c-1126-0007" }];
  const events = [];
  const context = {
    state: { applicationCardResubmitId: "", newTask: { selectedCollateralIds: ["COL-1"], documents: [] }, data: { applications: [application], collaterals: [], tasks: linkedTasks } },
    clone: (value) => structuredClone(value),
    document: { getElementById: () => null },
    window: { location: { hash: "" } },
    uniqueItems: (items) => [...new Set(items.filter(Boolean))],
    getApplication: () => application,
    getApplicationInitiatorSegment: () => "Корпоративный",
    getApplicationClientName: () => "ООО Тест",
    getApplicationInn: () => "5400000000",
    getApplicationType: () => "Оценка залога",
    getApplicationSubtype: () => "Первичная",
    getApplicationPurpose: () => "Принятие залога",
    normalizeApplicationType: (value) => value,
    normalizeApplicationSubtype: (_type, value) => value,
    normalizeApplicationPurpose: (_type, _subtype, value) => value,
    canEditApplicationAsInitiator: () => true,
    getRole: () => ({ user: "Ирина Соколова" }),
    getApplicationParameterValidation: () => ({}),
    showApplicationValidationToast: () => false,
    getCollateral: (id) => ({ id }),
    getApplicationPledgeContractOptions: () => [],
    normalizeApplicationDealsForSave: () => [],
    syncApplicationPledgeContractsToCollaterals: () => {},
    stripApplicationPledgeContractOrigins: (rows) => rows,
    isTruthyFlag: (value) => value === true,
    getDraftApplicationDeals: () => [],
    getContract: () => null,
    parseNumericInput: () => 0,
    getSerializableApplicationContacts: () => [],
    getDraftApplicationPreInspectionPayloads: () => [],
    createApplicationPreInspectionRow: () => ({}),
    getApplicationTasks: () => linkedTasks,
    getApplicabilityOptions: () => [],
    normalizeLegacyAggregateDocumentBindings: (documents) => documents,
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addApplicationHistoryEvent: (_record, entry) => events.push(entry),
    formatTaskHistoryDate: () => "30.11.2026 10:30:00",
    getApplicationCardRoute: () => "/app/applications/APP-1",
    addToast: () => {}
  };
  vm.runInNewContext(`${functions}\nglobalThis.resubmit = resubmitApplicationCard;`, context);
  context.resubmit(application.id);

  assert.equal(application.status, "Новая");
  assert.equal(application.returnToInitiator.status, "Повторно отправлена инициатором");
  assert.equal(events[0].action, "Повторная отправка заявки после доработки");
  assert.deepEqual(application.taskIds, ["c-1126-0007"]);
  assert.equal(context.state.data.tasks.length, 1);
  assert.equal(context.state.applicationCardResubmitId, "");
});

test("assessment application actions are scoped to initiator and verifier workflow roles", () => {
  const card = sourceBlock("function renderApplicationCreate(query, options = {})", "\nfunction renderTaskCreate(query)");
  const access = sourceBlock("function shouldShowApplicationLinkedTasks(application, isCard)", "\nfunction getTaskApplicationGroupingValues");
  assert.match(card, /canEditApplicationAsInitiator\(application\)/);
  assert.match(card, /verifierCanWork\s*\?\s*verifierActions\s*:\s*isEvaluationApplication\(application\)\s*\?\s*""/);
  assert.match(access, /role\.id === "initiator"/);
  assert.match(access, /role\?\.id === "verifier"/);
  assert.match(access, /\["Новая", "В работе"\]/);
});

test("returning an assessment application stores the verifier comment and moves it to rework", () => {
  const submit = sourceBlock("function submitApplicationReturn(applicationId)", "\nfunction openApplicationTaskCreate");
  const application = { id: "APP-1", number: "app-1126-001", status: "В работе", initiator: "Ирина Соколова" };
  const events = [];
  const context = {
    state: { modal: { type: "applicationReturnToInitiator", applicationId: application.id } },
    document: { getElementById: (id) => ({
      applicationReturnReason: { value: "Недостаточно данных" },
      applicationReturnComment: { value: "Уточните сведения об объекте." }
    }[id] || null) },
    getApplication: () => application,
    canVerifierWorkOnApplication: () => true,
    getApplicationRegistryStatus: (value) => value,
    getApplicationInitiator: (value) => value.initiator,
    getRole: () => ({ user: "Ольга Верификатор" }),
    formatTaskHistoryDate: () => "30.11.2026 10:00:00",
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addApplicationHistoryEvent: (record, entry) => events.push({ ...entry, recordId: record.id }),
    addToast: () => {}
  };
  vm.runInNewContext(`${submit}\nglobalThis.submit = submitApplicationReturn;`, context);
  context.submit(application.id);

  assert.equal(application.status, "Требуется доработка");
  assert.equal(application.returnToInitiator.comment, "Уточните сведения об объекте.");
  assert.equal(application.returnToInitiator.initiator, "Ирина Соколова");
  assert.equal(events[0].action, "Возврат заявки на инициатора");
  assert.equal(events[0].status, "Требуется доработка");
  assert.equal(context.state.modal, null);
});
