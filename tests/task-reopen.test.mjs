import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function between(start, end) {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex);
  assert.notEqual(startIndex, -1, `Missing source marker: ${start}`);
  assert.notEqual(endIndex, -1, `Missing source marker: ${end}`);
  return source.slice(startIndex, endIndex);
}

function createRenderContext(role, task) {
  const roleHelpers = between("const closedTaskStatuses", "function canSendTaskToRevision");
  const taskPredicates = between("function canTakeTaskToWork", "function hasTaskEnteredWork");
  const taskHeader = between("function renderTaskHeaderActions", "function getTaskHeaderTitle");
  const routeButtons = between("function getTaskRouteActionButtons", "function getTaskEgrnEligibleCollaterals");
  const context = {
    getRole: () => role,
    getTask: () => task,
    getTaskDirection: () => "inspection",
    getTaskDirectionConfig: () => ({ path: "/app/tasks/inspection" }),
    getTaskApplication: () => null,
    escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;"),
    isInspectionTaskType: () => false,
    isMonitoringTaskType: () => false,
    isValuationTaskType: () => false,
    getTaskRouteValuationTaskType: () => "",
    canSendTaskToRevision: () => false
  };
  vm.runInNewContext(`${roleHelpers}\n${taskPredicates}\n${taskHeader}\n${routeButtons}\nglobalThis.render = renderTaskHeaderActions;`, context);
  return context;
}

test("Переоткрыть отображается только руководителю в завершенной задаче", () => {
  const task = { id: "s-1226-0003", status: "Завершена", type: "Первичный осмотр" };
  const managerMarkup = createRenderContext({ permissions: { reassign: true } }, task).render(task);
  const executorMarkup = createRenderContext({ permissions: { reassign: false } }, task).render(task);
  const activeTaskMarkup = createRenderContext({ permissions: { reassign: true } }, { ...task, status: "В работе" }).render({ ...task, status: "В работе" });

  assert.match(managerMarkup, /task-header-actions-route[\s\S]*data-action="open-reopen-task"[^>]*>Переоткрыть<\/button>/);
  assert.doesNotMatch(executorMarkup, /data-action="open-reopen-task"/);
  assert.doesNotMatch(activeTaskMarkup, /data-action="open-reopen-task"/);
});

test("диалог переоткрытия показывает задачу и статус и требует комментарий до 255 символов", () => {
  const renderer = between("function renderReopenTaskModal", "function renderReturnToInitiatorModal");
  const context = {
    state: { modal: { taskId: "s-1226-0003" } },
    getTask: () => ({ id: "s-1226-0003", status: "Завершена" }),
    getRole: () => ({ permissions: { reassign: true } }),
    isTaskClosed: (task) => task.status === "Завершена",
    isManagerRole: (role) => Boolean(role.permissions.reassign),
    canReopenTask: (task, role) => Boolean(task && task.status === "Завершена" && role.permissions.reassign),
    escapeHtml: (value) => String(value ?? "")
  };
  vm.runInNewContext(`${renderer}\nglobalThis.render = renderReopenTaskModal;`, context);
  const markup = context.render();

  assert.match(markup, /Переоткрыть задачу/);
  assert.match(markup, /value="s-1226-0003" readonly/);
  assert.match(markup, /value="Завершена" readonly/);
  assert.match(markup, /id="reopenTaskComment" required maxlength="255"/);
  assert.match(markup, />Отмена<\/button>/);
  assert.match(markup, />Переоткрыть<\/button>/);
  assert.doesNotMatch(markup, />Закрыть<\/button>/);
});

test("подтверждение возвращает только разрешенную завершенную задачу в работу и пишет комментарий в историю", () => {
  const closedTask = { id: "s-1226-0003", status: "Завершена", assignee: "Павел Смирнов", history: [] };
  const roleHelpers = between("const closedTaskStatuses", "function canSendTaskToRevision");
  const reopenPredicate = between("function canReopenTask", "function canUseRouteAction");
  const openHandler = between("function openReopenTask", "function submitReopenTask");
  const submitHandler = between("function submitReopenTask", "function saveTask");
  let role = { user: "Сергей Иванов", permissions: { reassign: true } };
  let comment = "Нужно уточнить вывод по объекту.";
  const state = { modal: { type: "reopenTask", taskId: closedTask.id } };
  const toasts = [];
  const context = {
    state,
    getRole: () => role,
    getTask: (id) => id === closedTask.id ? closedTask : null,
    document: { getElementById: () => ({ value: comment }) },
    addTaskHistoryEvent: (task, event) => task.history.unshift({ ...event, user: role.user }),
    addToast: (...args) => toasts.push(args)
  };
  vm.runInNewContext(`${roleHelpers}\n${reopenPredicate}\n${openHandler}\n${submitHandler}\nglobalThis.submit = submitReopenTask;`, context);

  context.submit(closedTask.id);
  assert.equal(closedTask.status, "В работе");
  assert.equal(closedTask.assignee, "Павел Смирнов");
  assert.deepEqual({ ...closedTask.history[0] }, {
    action: "Переоткрытие задачи",
    status: "В работе",
    oldValue: "Завершена",
    newValue: "В работе",
    comment: "Нужно уточнить вывод по объекту.",
    user: "Сергей Иванов"
  });
  assert.equal(state.modal, null);
  assert.match(toasts.at(-1)[1], /инициатор и исполнитель получат уведомление/);

  const rejectedTask = { id: "s-1226-0003", status: "Завершена", history: [] };
  context.getTask = () => rejectedTask;
  comment = "Причина";
  role = { user: "Павел Смирнов", permissions: { reassign: false } };
  context.submit(rejectedTask.id);
  assert.equal(rejectedTask.status, "Завершена");
  assert.equal(rejectedTask.history.length, 0);

  role = { user: "Сергей Иванов", permissions: { reassign: true } };
  comment = "   ";
  context.submit(rejectedTask.id);
  assert.equal(rejectedTask.status, "Завершена");
  assert.equal(rejectedTask.history.length, 0);
});
