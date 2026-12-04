import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const stylesSource = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function extractBlock(startMarker, endMarker) {
  const start = appSource.indexOf(startMarker);
  const end = appSource.indexOf(endMarker, start);
  assert.notEqual(start, -1, `Missing source start: ${startMarker}`);
  assert.notEqual(end, -1, `Missing source end: ${endMarker}`);
  return appSource.slice(start, end);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

test("application collateral exclusion updates active tasks and history, but leaves completed work intact", () => {
  const application = {
    id: "APP-1",
    number: "app-1226-001",
    status: "В работе",
    collateralIds: ["COL-1", "COL-2"],
    excludedCollateralIds: [],
    collateralExclusionRecords: [],
    history: []
  };
  const activeTask = {
    id: "TASK-1",
    status: "Назначена",
    applicationId: application.id,
    collateralId: "COL-1",
    collateralIds: ["COL-1", "COL-2"],
    resolutions: { "COL-1": { result: "Положительный" } },
    history: []
  };
  const completedTask = {
    id: "TASK-2",
    status: "Завершена",
    applicationId: application.id,
    collateralId: "COL-1",
    collateralIds: ["COL-1"],
    resolutions: { "COL-1": { result: "Положительный" } },
    excludedCollateralIds: [],
    history: [{ action: "Задача завершена" }]
  };
  const completedSnapshot = JSON.stringify(completedTask);
  const collaterals = [{ id: "COL-1" }, { id: "COL-2" }];
  const state = {
    modal: { type: "applicationCollateralExclusion", applicationId: application.id, taskId: activeTask.id, collateralId: "COL-1" },
    taskActiveCollateral: { [activeTask.id]: "COL-1" }
  };
  const context = {
    state,
    getApplication: (id) => id === application.id ? application : null,
    getTask: (id) => [activeTask, completedTask].find((item) => item.id === id) || null,
    getTaskApplication: () => application,
    getCollateral: (id) => collaterals.find((item) => item.id === id) || null,
    getApplicationCollaterals: () => collaterals,
    getApplicationTasks: () => [activeTask, completedTask],
    getTaskCollateralIds: (task) => task.collateralIds || [task.collateralId],
    getTaskCollaterals: (task) => (task.collateralIds || [task.collateralId]).map((id) => collaterals.find((item) => item.id === id)).filter(Boolean),
    getCollateralObjectIdentifier: (item) => `ID-${item.id}`,
    getApplicationRegistryStatus: (status) => status,
    isDraftApplication: (item) => item?.status === "Черновик",
    getRole: () => ({ id: "verifier", user: "Проверяющий" }),
    isTaskClosed: (task) => task?.status === "Завершена",
    uniqueItems: (items) => [...new Set(items)],
    formatTaskHistoryDate: () => "02.12.2026 10:30:00",
    document: { getElementById: () => ({ value: "Объект не удалось осмотреть" }) },
    addApplicationHistoryEvent: (item, event) => { item.history.unshift(event); },
    addTaskHistoryEvent: (item, event) => { item.history.unshift(event); },
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addToast() {}
  };
  vm.runInNewContext(`${extractBlock("function canMarkTaskCollateralExcluded", "\nfunction getTaskCollateralPledgeContractText")}\nglobalThis.submit = submitApplicationCollateralExclusion; globalThis.isExcluded = isApplicationCollateralExcluded;`, context);

  context.submit();

  assert.equal(context.isExcluded(application, "COL-1"), true);
  assert.deepEqual(Array.from(application.excludedCollateralIds), ["COL-1"]);
  assert.equal(application.collateralExclusionRecords[0].comment, "Объект не удалось осмотреть");
  assert.match(application.history[0].comment, /Объект не удалось осмотреть/);
  assert.deepEqual(Array.from(activeTask.excludedCollateralIds), ["COL-1"]);
  assert.equal(activeTask.resolutions["COL-1"].result, "Положительный", "existing work data is preserved");
  assert.match(activeTask.history[0].comment, /Объект не удалось осмотреть/);
  assert.equal(JSON.stringify(completedTask), completedSnapshot, "completed task remains untouched");
  assert.equal(state.taskActiveCollateral[activeTask.id], "COL-2");
  assert.equal(application.notifications, undefined, "prototype does not create an in-app notification feed");
});

test("new task creation rejects a collateral excluded on its application link", () => {
  let toast;
  const application = { id: "APP-1", number: "app-1226-001" };
  const context = {
    state: { data: { tasks: [] } },
    getUnifiedTaskType: (type) => type,
    formatTaskHistoryDate: () => "02.12.2026 10:30:00",
    getCollateral: (id) => ({ id }),
    getApplication: (id) => id === application.id ? application : null,
    getApplicationByNumber: (number) => number === application.number ? application : null,
    isApplicationCollateralExcluded: (_app, id) => id === "COL-1",
    getCollateralObjectIdentifier: (item) => item.id,
    addToast: (...args) => { toast = args; }
  };
  vm.runInNewContext(`${extractBlock("function createTask(payload)", "\ndocument.addEventListener(\"click\", (event) => {")}\nglobalThis.create = createTask;`, context);

  const result = context.create({
    type: "Осмотр",
    applicationId: application.id,
    collateralId: "COL-1",
    collateralIds: ["COL-1"]
  });

  assert.equal(result, null);
  assert.equal(context.state.data.tasks.length, 0);
  assert.equal(toast[0], "Задача не создана");
});

test("contract deactivation modal uses the clarified title, wide fields and black labels", () => {
  const collateral = { id: "COL-1", name: "Складской корпус, 2 850 кв. м" };
  const contract = { number: "ZL-26/150-001", date: "2026-10-16" };
  const context = {
    state: {
      modal: { collateralId: collateral.id, index: 0 },
      newCollateralDraft: { pledgeContracts: [contract] }
    },
    getCollateral: () => collateral,
    getCollateralObjectIdentifier: () => "54:35:074010:6201",
    getCollateralName: (item) => item.name,
    formatDocumentDateCell: () => "16.10.2026",
    escapeHtml
  };
  vm.runInNewContext(`${extractBlock("function renderPledgeContractDeactivationModal()", "\nfunction cancelPledgeContractDeactivation")}\nglobalThis.render = renderPledgeContractDeactivationModal;`, context);
  const html = context.render();

  assert.match(html, /Исключить залог из договора\?/);
  assert.match(html, /54:35:074010:6201 · Складской корпус, 2 850 кв\. м/);
  assert.match(html, /ZL-26\/150-001 от 16\.10\.2026/);
  assert.equal((html.match(/<textarea class="compact-confirm-value" rows="2" readonly>/g) || []).length, 2);
  assert.match(stylesSource, /\.compact-confirm-modal\s*\{[^}]*width:\s*min\(900px, calc\(100vw - 48px\)\)/s);
  assert.match(stylesSource, /\.compact-confirm-modal\s*>\s*\.form-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s);
  assert.match(stylesSource, /@media \(max-width: 520px\)\s*\{\s*\.compact-confirm-modal \.compact-confirm-value\s*\{[^}]*height:\s*54px;[^}]*overflow-wrap:\s*anywhere;/s);
  assert.match(stylesSource, /\.modal label\s*\{[^}]*color:\s*var\(--text\)/s);
});

test("application collateral exclusion comment does not imply a notification channel", () => {
  const context = {
    state: { modal: { applicationId: "APP-1", collateralId: "COL-1" } },
    getApplication: () => ({ id: "APP-1" }),
    getCollateral: () => ({ id: "COL-1", name: "Склад" }),
    getCollateralObjectIdentifier: () => "54:35:000000:1",
    getCollateralName: (item) => item.name,
    escapeHtml
  };
  vm.runInNewContext(`${extractBlock("function renderApplicationCollateralExclusionModal()", "\nfunction renderImportCollateralsModal") }\nglobalThis.render = renderApplicationCollateralExclusionModal;`, context);
  const html = context.render();

  assert.match(html, /placeholder="Укажите причину исключения"/);
  assert.doesNotMatch(html, /передан инициатору|email|уведомлен/i);
});

test("confirming pledge-contract deactivation keeps the record and attaches audit fields", () => {
  const contract = { number: "ZL-26/150-001", date: "2026-10-16", status: "Активен" };
  const editorModal = { type: "newCollateral", mode: "edit", collateralId: "COL-1" };
  const state = {
    modal: { type: "pledgeContractDeactivation", editorModal, collateralId: "COL-1", index: 0 },
    newCollateralDraft: { pledgeContracts: [contract] }
  };
  const context = {
    state,
    getCollateral: () => ({ id: "COL-1" }),
    getRole: () => ({ user: "Проверяющий" }),
    formatTaskHistoryDate: () => "02.12.2026 10:30:00",
    document: { getElementById: () => ({ value: "Договор расторгнут" }) },
    addToast() {}
  };
  vm.runInNewContext(`${extractBlock("function cancelPledgeContractDeactivation()", "\nfunction renderApplicationCollateralExclusionModal")}\nglobalThis.submit = submitPledgeContractDeactivation;`, context);

  context.submit();

  assert.equal(state.newCollateralDraft.pledgeContracts.length, 1);
  assert.equal(contract.status, "Неактивен");
  assert.equal(contract.deactivatedAt, "02.12.2026 10:30:00");
  assert.equal(contract.deactivatedBy, "Проверяющий");
  assert.equal(contract.deactivationComment, "Договор расторгнут");
  assert.deepEqual(JSON.parse(JSON.stringify(state.modal)), editorModal);
});

test("collateral deal table exposes the contract link status", () => {
  const row = {
    product: "Кредит",
    creditContractNumber: "CR-1",
    creditContractDate: "2026-01-01",
    pledgeContractNumber: "ZL-1",
    pledgeContractDate: "2026-02-01",
    pledgeContractStatus: "Неактивен",
    pledgeContractDeactivatedBy: "Проверяющий",
    pledgeContractDeactivatedAt: "02.12.2026 10:30:00",
    pledgeContractDeactivationComment: "Расторгнут",
    amount: 100,
    currency: "RUB"
  };
  const context = {
    getCollateralContractTableRows: () => [row],
    escapeHtml,
    formatRegistryDateTime: (value) => value || "-",
    formatCollateralContractAmount: String
  };
  vm.runInNewContext(`${extractBlock("function renderCollateralContracts(collateral)", "\nfunction getTaskCollateralContractRows")}\nglobalThis.render = renderCollateralContracts;`, context);
  const html = context.render({ id: "COL-1" });

  assert.match(html, /<th>Статус договора залога<\/th>/);
  assert.match(html, /title="Проверяющий · 02\.12\.2026 10:30:00 · Расторгнут">Неактивен<\/td>/);
  assert.match(appSource, /status: record\.status === "Неактивен" \? "Неактивен" : "Активен"/);
});

test("the role header has no bell or in-app notification feed", () => {
  assert.doesNotMatch(appSource, /renderApplicationNotifications|application-notification|toggle-notifications|notificationsOpen/);
  assert.doesNotMatch(stylesSource, /\.application-notifications(?:-toggle|-panel|-count)?\s*\{/);
});
