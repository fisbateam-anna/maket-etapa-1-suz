import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function extract(name, nextName) {
  const start = app.indexOf(`function ${name}(`);
  const end = app.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source must exist`);
  return app.slice(start, end);
}

function createContext(task, comment = "Нужно уточнить расчет.") {
  const state = { modal: null };
  const history = [];
  const toasts = [];
  const fields = { taskRevisionComment: { value: comment } };
  const role = { user: "Павел Смирнов", permissions: { returnTask: true } };
  const context = {
    state,
    getTask: (id) => id === task.id ? task : null,
    getRole: () => role,
    canUseRouteAction: (item) => item?.status === "В работе",
    canSendTaskToRevision: (currentRole) => Boolean(currentRole?.permissions?.returnTask),
    isTaskApprover: () => false,
    getPreviousTaskAssignee: () => "Анна Иванова",
    escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;"),
    document: { getElementById: (id) => fields[id] || null },
    addTaskHistoryEvent: (item, event) => history.unshift({ ...event, user: role.user }),
    addToast: (...args) => toasts.push(args)
  };
  vm.runInNewContext(
    `${extract("canReturnTaskToPreviousAssignee", "getPreviousTaskAssignee")}\nglobalThis.open = openTaskRevision; globalThis.submit = submitTaskRevision;`,
    context
  );
  return { context, fields, history, role, state, task, toasts };
}

test("кнопка отправки на доработку открывает разрешенное модальное окно", () => {
  const routeButtons = extract("getTaskRouteActionButtons", "getTaskEgrnEligibleCollaterals");
  const task = { id: "s-1226-0003", status: "В работе", type: "Первичный осмотр", assignee: "Анна Иванова" };
  const context = {
    canReopenTask: () => false,
    getRole: () => ({ permissions: { returnTask: true } }),
    canUseRouteAction: (item) => item.status === "В работе",
    canSendTaskToRevision: (role) => Boolean(role.permissions.returnTask),
    isInspectionTaskType: () => false,
    isMonitoringTaskType: () => false,
    isValuationTaskType: () => false,
    escapeHtml: (value) => String(value ?? "")
  };
  vm.runInNewContext(`${routeButtons}\nglobalThis.render = getTaskRouteActionButtons;`, context);
  const markup = context.render(task).join("");

  assert.match(markup, /data-action="open-task-revision"[^>]*>Отправить на доработку<\/button>/);
  assert.match(app, /if \(action === "open-task-revision"\) openTaskRevision\(actionEl\.dataset\.task\);/);
  assert.match(app, /state\.modal\.type === "taskRevision"\) return renderTaskRevisionModal\(\);/);

  const instance = createContext(task);
  instance.context.open(task.id);
  assert.deepEqual(JSON.parse(JSON.stringify(instance.state.modal)), { type: "taskRevision", taskId: task.id });
});

test("форма показывает read-only задачу и исполнителя, комментарий до 255 символов и отмену", () => {
  const task = { id: "s-1226-0003", status: "В работе", assignee: "Анна Иванова" };
  const instance = createContext(task);
  instance.context.state.modal = { type: "taskRevision", taskId: task.id };
  const renderer = extract("renderTaskRevisionModal", "renderReturnToInitiatorModal");
  const rendererContext = {
    state: instance.state,
    getTask: instance.context.getTask,
    getRole: instance.context.getRole,
    canReturnTaskToPreviousAssignee: (item, role) => instance.context.canUseRouteAction(item) && instance.context.canSendTaskToRevision(role),
    getPreviousTaskAssignee: () => "Анна Иванова",
    escapeHtml: instance.context.escapeHtml
  };
  vm.runInNewContext(`${renderer}\nglobalThis.render = renderTaskRevisionModal;`, rendererContext);
  const markup = rendererContext.render();

  assert.match(markup, /<h2 id="taskRevisionTitle">Отправить на доработку<\/h2>/);
  assert.match(markup, /<label>Задача<input value="s-1226-0003" readonly><\/label>/);
  assert.match(markup, /<label>Исполнитель<input value="Анна Иванова" readonly><\/label>/);
  assert.match(markup, /<label>Комментарий \*<textarea id="taskRevisionComment" required maxlength="255"/);
  assert.match(markup, /data-action="close-modal">Отмена<\/button>/);
  assert.match(markup, /data-action="submit-task-revision"[^>]*>Отправить на доработку<\/button>/);
});

test("отмена или пустой/слишком длинный комментарий не меняют задачу", () => {
  const task = { id: "s-1226-0003", status: "В работе", assignee: "Павел Смирнов", history: [] };
  const empty = createContext(task, "   ");
  empty.state.modal = { type: "taskRevision", taskId: task.id };
  empty.context.submit(task.id);
  assert.equal(task.status, "В работе");
  assert.equal(task.assignee, "Павел Смирнов");
  assert.equal(empty.history.length, 0);
  assert.equal(empty.state.modal.type, "taskRevision");
  assert.deepEqual(JSON.parse(JSON.stringify(empty.toasts[0])), ["Укажите комментарий", "Комментарий к отправке на доработку обязателен.", "warn"]);

  const tooLong = createContext(task, "x".repeat(256));
  tooLong.state.modal = { type: "taskRevision", taskId: task.id };
  tooLong.context.submit(task.id);
  assert.equal(task.status, "В работе");
  assert.equal(tooLong.history.length, 0);
  assert.equal(tooLong.state.modal.type, "taskRevision");
  assert.deepEqual(JSON.parse(JSON.stringify(tooLong.toasts[0])), ["Комментарий слишком длинный", "Максимальная длина комментария — 255 символов.", "warn"]);

  const trimmedOverflow = createContext(task, `${"x".repeat(255)} `);
  trimmedOverflow.state.modal = { type: "taskRevision", taskId: task.id };
  trimmedOverflow.context.submit(task.id);
  assert.equal(task.status, "В работе");
  assert.equal(task.assignee, "Павел Смирнов");
  assert.equal(trimmedOverflow.history.length, 0);
  assert.equal(trimmedOverflow.state.modal.type, "taskRevision");
  assert.deepEqual(JSON.parse(JSON.stringify(trimmedOverflow.toasts[0])), ["Комментарий слишком длинный", "Максимальная длина комментария — 255 символов.", "warn"]);

  const maxLengthTask = { id: "s-1226-0004", status: "В работе", assignee: "Павел Смирнов", history: [] };
  const maxLength = createContext(maxLengthTask, "x".repeat(255));
  maxLength.state.modal = { type: "taskRevision", taskId: maxLengthTask.id };
  maxLength.context.submit(maxLengthTask.id);
  assert.equal(maxLengthTask.status, "Назначена");
  assert.equal(maxLength.history.length, 1);

  const cancelled = createContext(task);
  cancelled.state.modal = { type: "taskRevision", taskId: task.id };
  const cancelHandler = extract("handleModalCancelAction", "submitPledgeContractDeactivation");
  const cancelContext = { state: cancelled.state };
  vm.runInNewContext(`${cancelHandler}\nglobalThis.cancel = handleModalCancelAction;`, cancelContext);
  assert.equal(cancelContext.cancel("close-modal"), true);
  assert.equal(cancelled.state.modal, null);
  assert.equal(task.status, "В работе");
  assert.equal(task.assignee, "Павел Смирнов");
});

test("подтверждение назначает задачу прежнему исполнителю и пишет комментарий в историю", () => {
  const task = { id: "s-1226-0003", status: "В работе", assignee: "Павел Смирнов", history: [] };
  const application = { id: "app-1", status: "В работе" };
  const instance = createContext(task, "Уточнить расчет рыночной стоимости.");
  instance.state.modal = { type: "taskRevision", taskId: task.id };
  instance.context.submit(task.id);

  assert.equal(task.status, "Назначена");
  assert.equal(task.assignee, "Анна Иванова");
  assert.equal(application.status, "В работе");
  assert.deepEqual(JSON.parse(JSON.stringify(instance.history[0])), {
    action: "Отправка на доработку",
    status: "Назначена",
    oldValue: "В работе",
    newValue: "Назначена",
    comment: "Уточнить расчет рыночной стоимости. Исполнитель: Павел Смирнов → Анна Иванова.",
    user: "Павел Смирнов"
  });
  assert.equal(instance.state.modal, null);
  assert.deepEqual(JSON.parse(JSON.stringify(instance.toasts[0])), [
    "Задача отправлена на доработку",
    "s-1226-0003: Анна Иванова. В реальной системе исполнителю будет направлено уведомление.",
    "ok"
  ]);
});

test("закрытая задача и пользователь без права не могут открыть форму или отправить задачу", () => {
  const task = { id: "s-1226-0003", status: "Завершена", assignee: "Анна Иванова", history: [] };
  const instance = createContext(task);
  instance.context.open(task.id);
  assert.equal(instance.state.modal, null);

  task.status = "В работе";
  instance.role.permissions.returnTask = false;
  instance.context.open(task.id);
  assert.equal(instance.state.modal, null);
  instance.state.modal = { type: "taskRevision", taskId: task.id };
  instance.context.submit(task.id);
  assert.equal(task.status, "В работе");
  assert.equal(task.history.length, 0);
});
