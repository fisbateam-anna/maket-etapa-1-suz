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

test("inspection contacts move off main tab and start the work tab", () => {
  const mainTabSource = extract("renderTaskCardTabContent", "getInspectionWorkspaceState");
  assert.match(mainTabSource, /isInspectionWorkTaskType\(task\.type\)\s*\?\s*\"\"\s*:\s*renderTaskMainInspectionContactsGroup/);
  const workAreaStart = app.indexOf("function renderInspectionWorkArea(");
  const workAreaEnd = app.indexOf("\nfunction renderInspectionWorkbenchObjectRows", workAreaStart);
  const workArea = app.slice(workAreaStart, workAreaEnd);
  assert.match(workArea, /renderInspectionTaskContactsPanel\(task, active\)/);
  assert.ok(workArea.indexOf("renderInspectionTaskContactsPanel") < workArea.indexOf("Объекты задачи"));
  assert.doesNotMatch(app, /INSPECTION_CONTACT_ROLE_OPTIONS/);
  assert.match(app, /function renderContactPersonEditableCells\([\s\S]*?const roleField = `<input/);
  assert.match(app, /function getInspectionExecutorContact\(task, collateral\)[\s\S]*?saved\?\.mode === "manual"/);
  assert.match(app, /function getInspectionExecutorContactOptions\(task, collateral\)[\s\S]*?getInspectionTaskContactRows\(task, \[collateral\]\)/);
  assert.match(app, /function getInspectionExecutorOptions\(task, collateral\)[\s\S]*?isMobileAssessorInspectionTask\(task\)[\s\S]*?getInspectionExecutorEmployeeOptions\(\)/);
});

test("executor display always uses the contact-on-object name and phone", () => {
  const context = run(extract("getInspectionActualParametersForCollateral", "getInspectionActualParameters"), {
    getFieldInspectionResult: () => null,
    getInspectionExecutorContact: () => ({ name: "Василий Иванов", phone: "+7 900 000-00-01" })
  }, ["getInspectionActualParametersForCollateral"]);
  const task = { inspectionActualByCollateral: { "COL-1": { executor: "Старый исполнитель", executorPhone: "+7 495 000-00-00" } } };
  const collateral = { id: "COL-1" };
  const planned = context.getInspectionActualParametersForCollateral(task, collateral, {
    executor: "Исполнитель из плана",
    executorPhone: "+7 495 111-11-11"
  });
  assert.equal(planned.executor, "Василий Иванов");
  assert.equal(planned.executorPhone, "+7 900 000-00-01");

  context.getFieldInspectionResult = () => ({ executor: "Фактический исполнитель", executorPhone: "+7 900 000-00-02" });
  const received = context.getInspectionActualParametersForCollateral(task, collateral, {});
  assert.equal(received.executor, "Василий Иванов");
  assert.equal(received.executorPhone, "+7 900 000-00-01");
});

test("partial executor contact never leaks stale planned name or phone", () => {
  const context = run(extract("getInspectionActualParametersForCollateral", "getInspectionActualParameters"), {
    getFieldInspectionResult: () => null,
    getInspectionExecutorContact: () => ({ name: "Василий Иванов", phone: "" })
  }, ["getInspectionActualParametersForCollateral"]);
  const task = { inspectionActualByCollateral: { "COL-1": { executor: "Старый исполнитель", executorPhone: "+7 495 000-00-00" } } };
  const collateral = { id: "COL-1" };
  const nameOnly = context.getInspectionActualParametersForCollateral(task, collateral, {
    executor: "Исполнитель из плана",
    executorPhone: "+7 495 111-11-11"
  });
  assert.equal(nameOnly.executor, "Василий Иванов");
  assert.equal(nameOnly.executorPhone, "");

  context.getInspectionExecutorContact = () => ({ name: "", phone: "+7 900 000-00-03" });
  const phoneOnly = context.getInspectionActualParametersForCollateral(task, collateral, {});
  assert.equal(phoneOnly.executor, "");
  assert.equal(phoneOnly.executorPhone, "+7 900 000-00-03");

  context.getInspectionExecutorContact = () => ({ name: "", phone: "" });
  const emptyContact = context.getInspectionActualParametersForCollateral(task, collateral, {});
  assert.equal(emptyContact.executor, "");
  assert.equal(emptyContact.executorPhone, "");
});

test("blank Контакт на объекте is not selected as an executor", () => {
  const source = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("getInspectionExecutorContact", "getInspectionApplicableApplicationContacts")}`;
  const context = run(source, {
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorContactOptions: () => [{ role: "Контакт на объекте", name: "", phone: "", selectionKey: "contact:c1" }]
  }, ["getInspectionExecutorContact"]);
  assert.equal(context.getInspectionExecutorContact({ id: "s-1" }, { id: "COL-1" }), null);
});

test("inspection checklist is closed by default and stores open state per object", () => {
  const source = extract("renderInspectionChecklistBlock", "isInspectionChecklistNegative");
  const context = run(source, {
    escapeHtml: (value) => String(value ?? ""),
    badge: () => "",
    isInspectionChecklistNegative: () => false,
    getInspectionChecklistCommentValue: () => ""
  }, ["renderInspectionChecklistBlock"]);
  const html = context.renderInspectionChecklistBlock({ id: "s-1" }, { id: "COL-1", type: "Недвижимость" }, { groups: [] });
  assert.match(html, /<details[^>]*data-inspection-checklist-details/);
  assert.doesNotMatch(html, /data-inspection-checklist-details[^>]*open/);
  assert.match(app, /state\.inspectionChecklistExpanded\[inspectionChecklist\.dataset\.checklistKey\] = inspectionChecklist\.open/);
});

test("workbench shows inspection status before result and includes Mobile Assessor bulk action", () => {
  const rowStart = app.indexOf("function renderInspectionWorkbenchObjectRows(");
  const rowEnd = app.indexOf("\nfunction renderTaskMainInspectionContactsGroup", rowStart);
  const rowSource = app.slice(rowStart, rowEnd);
  assert.ok(rowSource.indexOf("getInspectionRequestStatusLabel(task, collateral)") < rowSource.indexOf("outcome.stateLabel"));
  const workStart = app.indexOf("function renderInspectionWorkArea(");
  const workEnd = app.indexOf("\nfunction renderInspectionWorkbenchObjectRows", workStart);
  const workSource = app.slice(workStart, workEnd);
  assert.match(workSource, /<th>Исполнитель выезда<\/th><th>Статус осмотра<\/th><th>Результат<\/th>/);
  assert.match(workSource, /data-action="send-inspection-selected"/);
  assert.match(styles, /\.inspection-workbench-table th:nth-child\(11\)/);
});

test("bulk requests send only unsent or confirmed-error objects and never duplicate sent work", () => {
  const task = { id: "s-1", inspectionVisitMethod: "Мобильный оценщик (МО)", mobileInspectionRequests: { "COL-2": { status: "sent" }, "COL-3": { status: "send-error" } } };
  const collaterals = [{ id: "COL-1" }, { id: "COL-2" }, { id: "COL-3" }];
  const timers = [];
  const context = run(extract("sendInspectionRequests", "receiveMockMobileInspectionResult"), {
    getTask: () => task,
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (value) => value.inspectionVisitMethod,
    getInspectionActiveCollaterals: (_task, items) => items,
    getTaskCollaterals: () => collaterals,
    uniqueItems: (items) => [...new Set(items)],
    getInspectionExecutorContact: () => ({ name: "Василий Иванов", phone: "+7 900 000-00-01", id: "contact-1" }),
    formatTaskHistoryDate: () => "2026-12-03 10:00",
    getCollateralObjectIdentifier: (item) => item.id,
    getFieldInspectionRequestId: (_task, collateral) => `REQ-${collateral.id}`,
    getRole: () => ({ user: "Исполнитель" }),
    addTaskHistoryEvent: () => {},
    setTimeout: (callback) => timers.push(callback),
    persistTaskState: () => true,
    render: () => {},
    addToast: () => {}
  }, ["sendInspectionRequests"]);

  const result = context.sendInspectionRequests(task.id, ["COL-1", "COL-2", "COL-3"]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { sent: 2, failed: 0, skipped: 1 });
  assert.equal(task.mobileInspectionRequests["COL-1"].status, "sent");
  assert.equal(task.mobileInspectionRequests["COL-2"].requestId, undefined);
  assert.equal(task.mobileInspectionRequests["COL-3"].status, "sent");
  assert.equal(timers.length, 2);

  const duplicate = context.sendInspectionRequests(task.id, ["COL-1", "COL-2", "COL-3"]);
  assert.deepEqual(JSON.parse(JSON.stringify(duplicate)), { sent: 0, failed: 0, skipped: 3 });
  assert.equal(timers.length, 2);
});

test("missing executor data blocks sending without changing request state or task history", () => {
  const task = {
    id: "s-1",
    inspectionVisitMethod: "Мобильный оценщик (МО)",
    mobileInspectionRequests: { "COL-1": { status: "send-error", error: "Предыдущая ошибка", failedAt: "2026-12-02" } }
  };
  const initialRequests = JSON.parse(JSON.stringify(task.mobileInspectionRequests));
  const timers = [];
  let historyWrites = 0;
  let persistenceWrites = 0;
  let toast = "";
  const context = run(extract("sendInspectionRequests", "receiveMockMobileInspectionResult"), {
    getTask: () => task,
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (value) => value.inspectionVisitMethod,
    getInspectionActiveCollaterals: () => [{ id: "COL-1" }],
    getTaskCollaterals: () => [{ id: "COL-1" }],
    uniqueItems: (items) => [...new Set(items)],
    getInspectionExecutorContact: () => null,
    getCollateralObjectIdentifier: (item) => item.id,
    addTaskHistoryEvent: () => { historyWrites += 1; },
    setTimeout: (callback) => timers.push(callback),
    persistTaskState: () => { persistenceWrites += 1; return true; },
    render: () => {},
    addToast: (_title, message) => { toast = message; }
  }, ["sendInspectionRequests"]);
  const result = context.sendInspectionRequests(task.id, ["COL-1"]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { sent: 0, failed: 1, skipped: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(task.mobileInspectionRequests)), initialRequests);
  assert.equal(historyWrites, 0);
  assert.equal(persistenceWrites, 0);
  assert.match(toast, /контакт клиента либо введите ФИО и телефон вручную/i);
  assert.equal(timers.length, 0);
});

test("missing executor data does not create a request map", () => {
  const task = { id: "s-2", inspectionVisitMethod: "Мобильный оценщик (МО)" };
  const context = run(extract("sendInspectionRequests", "receiveMockMobileInspectionResult"), {
    getTask: () => task,
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (value) => value.inspectionVisitMethod,
    getInspectionActiveCollaterals: () => [{ id: "COL-2" }],
    getTaskCollaterals: () => [{ id: "COL-2" }],
    uniqueItems: (items) => [...new Set(items)],
    getInspectionExecutorContact: () => null,
    getCollateralObjectIdentifier: (item) => item.id,
    addTaskHistoryEvent: () => assert.fail("validation must not add history"),
    setTimeout: () => assert.fail("validation must not schedule an external result"),
    persistTaskState: () => assert.fail("validation must not persist task state"),
    render: () => assert.fail("validation must not rerender persisted task state"),
    addToast: () => {}
  }, ["sendInspectionRequests"]);

  context.sendInspectionRequests(task.id, ["COL-2"]);
  assert.equal(task.mobileInspectionRequests, undefined);
});

test("bank employee assignment cannot be used as a Mobile Assessor recipient", () => {
  const task = { id: "s-employee", inspectionVisitMethod: "Мобильный оценщик (МО)" };
  let historyWrites = 0;
  let persistenceWrites = 0;
  const context = run(extract("sendInspectionRequests", "receiveMockMobileInspectionResult"), {
    getTask: () => task,
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (value) => value.inspectionVisitMethod,
    getInspectionActiveCollaterals: () => [{ id: "COL-1" }],
    getTaskCollaterals: () => [{ id: "COL-1" }],
    uniqueItems: (items) => [...new Set(items)],
    getInspectionExecutorContact: () => ({ source: "employee", name: "Анна Кузнецова", phone: "+7 913 000-00-01" }),
    addTaskHistoryEvent: () => { historyWrites += 1; },
    setTimeout: () => assert.fail("an invalid source must not schedule a response"),
    persistTaskState: () => { persistenceWrites += 1; return true; },
    render: () => assert.fail("an invalid source must not update task state"),
    addToast: () => {}
  }, ["sendInspectionRequests"]);

  assert.deepEqual(JSON.parse(JSON.stringify(context.sendInspectionRequests(task.id, ["COL-1"]))), { sent: 0, failed: 1, skipped: 0 });
  assert.equal(task.mobileInspectionRequests, undefined);
  assert.equal(historyWrites, 0);
  assert.equal(persistenceWrites, 0);
});

test("saved manual executor details allow sending a Mobile Assessor request", () => {
  const task = {
    id: "s-manual",
    inspectionVisitMethod: "Мобильный оценщик (МО)",
    inspectionExecutorAssignments: {
      "COL-1": { mode: "manual", name: "Василий Орлов", phone: "+7 900 000-00-03" }
    }
  };
  const savedAssignment = JSON.parse(JSON.stringify(task.inspectionExecutorAssignments));
  const executorSource = `const INSPECTION_EXECUTOR_MANUAL_VALUE = "__manual__";\n${extract("getInspectionExecutorContact", "getInspectionExecutorSelectionValue")}`;
  const executorContext = run(executorSource, {
    isMobileAssessorInspectionTask: () => true,
    getInspectionExecutorOptions: () => [],
    getInspectionExecutorEmployeeOptions: () => [],
    getInspectionExecutorContactOptions: () => []
  }, ["getInspectionExecutorContact"]);
  const scheduled = [];
  const history = [];
  const context = run(extract("sendInspectionRequests", "receiveMockMobileInspectionResult"), {
    getTask: () => task,
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (value) => value.inspectionVisitMethod,
    getInspectionActiveCollaterals: () => [{ id: "COL-1" }],
    getTaskCollaterals: () => [{ id: "COL-1" }],
    uniqueItems: (items) => [...new Set(items)],
    getInspectionExecutorContact: executorContext.getInspectionExecutorContact,
    formatTaskHistoryDate: () => "2026-12-04 10:00:00",
    getCollateralObjectIdentifier: (collateral) => collateral.id,
    getFieldInspectionRequestId: () => "REQ-COL-1",
    getRole: () => ({ user: "Исполнитель" }),
    addTaskHistoryEvent: (_task, event) => history.push(event),
    setTimeout: (callback) => scheduled.push(callback),
    persistTaskState: () => true,
    render: () => {},
    addToast: () => {}
  }, ["sendInspectionRequests"]);

  assert.deepEqual(JSON.parse(JSON.stringify(context.sendInspectionRequests(task.id, ["COL-1"]))), { sent: 1, failed: 0, skipped: 0 });
  assert.equal(task.mobileInspectionRequests["COL-1"].status, "sent");
  assert.equal(task.mobileInspectionRequests["COL-1"].executorContactId, "__manual__");
  assert.equal(history.length, 1);
  assert.match(history[0].comment, /Василий Орлов/);
  assert.equal(scheduled.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(task.inspectionExecutorAssignments)), savedAssignment);
});

test("mixed bulk send reports which unsent objects still need an executor", () => {
  const task = { id: "s-3", inspectionVisitMethod: "Мобильный оценщик (МО)" };
  const collaterals = [{ id: "COL-1" }, { id: "COL-2" }];
  let toast = "";
  let historyWrites = 0;
  let persistenceWrites = 0;
  const context = run(extract("sendInspectionRequests", "receiveMockMobileInspectionResult"), {
    getTask: () => task,
    normalizeInspectionVisitMethod: (value) => value,
    getInspectionVisitMethod: (value) => value.inspectionVisitMethod,
    getInspectionActiveCollaterals: (_task, items) => items,
    getTaskCollaterals: () => collaterals,
    uniqueItems: (items) => [...new Set(items)],
    getInspectionExecutorContact: (_task, collateral) => collateral.id === "COL-1"
      ? { name: "Мария Петрова", phone: "+7 900 000-00-01", selectionKey: "contact:c1" }
      : null,
    formatTaskHistoryDate: () => "2026-12-03 10:00",
    getCollateralObjectIdentifier: (item) => item.id,
    getFieldInspectionRequestId: (_task, collateral) => `REQ-${collateral.id}`,
    getRole: () => ({ user: "Исполнитель" }),
    addTaskHistoryEvent: () => { historyWrites += 1; },
    setTimeout: () => {},
    persistTaskState: () => { persistenceWrites += 1; return true; },
    render: () => {},
    addToast: (_title, message) => { toast = message; }
  }, ["sendInspectionRequests"]);

  const result = context.sendInspectionRequests(task.id, ["COL-1", "COL-2"]);

  assert.deepEqual(JSON.parse(JSON.stringify(result)), { sent: 1, failed: 1, skipped: 0 });
  assert.equal(task.mobileInspectionRequests["COL-1"].status, "sent");
  assert.equal(task.mobileInspectionRequests["COL-2"], undefined);
  assert.equal(historyWrites, 1);
  assert.equal(persistenceWrites, 1);
  assert.match(toast, /Назначьте исполнителя для этих объектов/);
  assert.match(toast, /контакт клиента либо введите ФИО и телефон вручную/);
});

test("response stores object-scoped facts, photographs and act; accepting changes only that object's request", () => {
  const task = {
    id: "s-1",
    mobileInspectionRequests: { "COL-1": { status: "sent" } },
    inspectionActualByCollateral: {},
    documents: [],
    photoShots: {},
    history: []
  };
  const collateral = { id: "COL-1", address: "Новосибирск, ул. Ленина, 1", type: "Недвижимость" };
  const result = {
    completedAt: "2026-12-03 10:15",
    address: "Новосибирск, ул. Ленина, 1",
    executor: "Василий Иванов",
    executorPhone: "+7 900 000-00-01",
    actFile: "act-COL-1.pdf",
    technicalPlanFile: "plan-COL-1.pdf"
  };
  const context = run(extract("receiveMockMobileInspectionResult", "acceptMobileInspectionResult"), {
    getTask: () => task,
    getCollateral: () => collateral,
    buildFieldInspectionResult: () => result,
    getInspectionPlan: () => ({}),
    formatInspectionDateTimeInput: (value) => value.replace(" ", "T"),
    formatTaskHistoryDate: () => "2026-12-03 10:20",
    fillFieldInspectionPhotos: (currentTask, currentCollateral) => { currentTask.photoShots[currentCollateral.id] = { front: { name: "front.jpg" } }; },
    upsertFieldInspectionActDocument: (currentTask, currentCollateral, currentResult) => { currentTask.documents.push({ target: currentCollateral.id, name: currentResult.actFile }); },
    getCollateralObjectIdentifier: (item) => item.id,
    addTaskHistoryEvent: (_task, event) => task.history.push(event),
    persistTaskState: () => true,
    render: () => {}
  }, ["receiveMockMobileInspectionResult"]);
  assert.equal(context.receiveMockMobileInspectionResult(task.id, collateral.id), true);
  assert.equal(task.mobileInspectionRequests["COL-1"].status, "result-received");
  assert.equal(task.inspectionActualByCollateral["COL-1"].executorPhone, result.executorPhone);
  assert.equal(task.inspectionActualByCollateral["COL-1"].address, result.address);
  assert.equal(task.documents[0].target, "COL-1");
  assert.equal(task.photoShots["COL-1"].front.name, "front.jpg");

  const accept = run(extract("acceptMobileInspectionResult", "openMobileInspectionRework"), {
    getTask: () => task,
    getCollateral: () => collateral,
    formatTaskHistoryDate: () => "2026-12-03 10:30",
    getRole: () => ({ user: "Исполнитель" }),
    getCollateralObjectIdentifier: (item) => item.id,
    addTaskHistoryEvent: (_task, event) => task.history.push(event),
    persistTaskState: () => true,
    addToast: () => {},
    render: () => {}
  }, ["acceptMobileInspectionResult"]);
  assert.equal(accept.acceptMobileInspectionResult(task.id, collateral.id), true);
  assert.equal(task.mobileInspectionRequests["COL-1"].status, "accepted");
});

test("rework requires a comment and records the returned object and comment", () => {
  const task = { id: "s-1", mobileInspectionRequests: { "COL-1": { status: "result-received" } }, history: [] };
  const collateral = { id: "COL-1" };
  let comment = "";
  const context = run(extract("submitMobileInspectionRework", "buildFieldInspectionResult"), {
    getTask: () => task,
    getCollateral: () => collateral,
    document: { getElementById: () => ({ value: comment, focus() {} }) },
    addToast: () => {},
    formatTaskHistoryDate: () => "2026-12-03 11:00",
    getRole: () => ({ user: "Исполнитель" }),
    getCollateralObjectIdentifier: (item) => item.id,
    addTaskHistoryEvent: (_task, event) => task.history.push(event),
    persistTaskState: () => true,
    render: () => {},
    state: { modal: { type: "mobileInspectionRework" } }
  }, ["submitMobileInspectionRework"]);
  assert.equal(context.submitMobileInspectionRework(task.id, collateral.id), false);
  assert.equal(task.mobileInspectionRequests["COL-1"].status, "result-received");
  comment = "Не читается номер объекта на фото";
  assert.equal(context.submitMobileInspectionRework(task.id, collateral.id), true);
  assert.equal(task.mobileInspectionRequests["COL-1"].status, "rework-requested");
  assert.equal(task.mobileInspectionRequests["COL-1"].reworkComment, comment);
  assert.match(task.history[0].comment, /Не читается номер объекта/);
});

test("photo verification is stored per photo, while factual date and address render readonly", () => {
  const photoTask = { id: "s-1", photoShots: { "COL-1": { front: { name: "front.jpg" }, side: { name: "side.jpg" } } } };
  const context = run(extract("updateInspectionPhotoVerification", "getMobilePhotoValue"), {
    state: { mobile: { employeePhotos: {} } },
    getTask: () => photoTask,
    getTaskPhotoValue: (task, collateral, angle) => task.photoShots?.[collateral]?.[angle],
    formatTaskHistoryDate: () => "2026-12-03 11:20",
    getRole: () => ({ user: "Исполнитель" }),
    persistTaskState: () => true
  }, ["updateInspectionPhotoVerification"]);
  context.updateInspectionPhotoVerification({ dataset: { task: "s-1", collateral: "COL-1", angle: "front" }, checked: true });
  assert.equal(photoTask.photoShots["COL-1"].front.verified, true);
  assert.equal(photoTask.photoShots["COL-1"].side.verified, undefined);

  const actualSource = extract("renderInspectionActualParametersPanel", "ensureInspectionActualIndividualModel");
  assert.match(actualSource, /label: "Дата и время посещения"[^\n]*readonly: true/);
  assert.match(actualSource, /label: "Адрес проведения осмотра"[^\n]*readonly: true/);
  assert.match(actualSource, /label: "Телефон исполнителя"/);
});
