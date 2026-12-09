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

function run(source, context, exportNames) {
  vm.runInNewContext(`${source}\n${exportNames.map((name) => `globalThis.${name} = ${name};`).join("\n")}`, context);
  return context;
}

test("defer modal has no reason field and keeps date and comment", () => {
  const context = run(extract("renderDeferTaskModal", "renderReturnToInitiatorModal"), {
    state: { modal: { taskId: "tsk-1" } },
    getTask: () => ({ id: "tsk-1", status: "В работе", deferredUntil: "2026-12-10", deferComment: "Предыдущий комментарий", deferReason: "Устаревшая причина" }),
    escapeHtml: (value) => String(value ?? "")
  }, ["renderDeferTaskModal"]);

  const html = context.renderDeferTaskModal();
  assert.match(html, /Дата возврата в работу/);
  assert.match(html, /id="deferResumeDate"/);
  assert.match(html, /Комментарий/);
  assert.match(html, /id="deferComment"/);
  assert.match(html, /Предыдущий комментарий/);
  assert.match(html, /data-action="submit-defer"/);
  assert.match(html, /data-action="close-modal"/);
  assert.doesNotMatch(html, /Причина|deferReason/);
  assert.doesNotMatch(html, /Причина отложения фиксируется/);
});

test("deferring saves date and comment without a structured reason", () => {
  const task = { id: "tsk-1", status: "В работе", deferReason: "Устаревшая причина" };
  const history = [];
  const toasts = [];
  const fields = {
    deferResumeDate: { value: "2026-12-10" },
    deferComment: { value: "  Ждем документы  " }
  };
  const context = run(extract("deferTask", "saveTask"), {
    getTask: () => task,
    isTaskClosed: () => false,
    canDeferTask: () => true,
    document: { getElementById: (id) => fields[id] || null },
    formatRegistryDateTime: (value) => value,
    addTaskHistoryEvent: (_task, event) => history.push(event),
    state: { modal: { taskId: "tsk-1" } },
    addToast: (...args) => toasts.push(args)
  }, ["deferTask"]);

  context.deferTask("tsk-1");

  assert.equal(task.status, "Отложена");
  assert.equal(task.deferredUntil, "2026-12-10");
  assert.equal(task.deferComment, "Ждем документы");
  assert.equal(Object.hasOwn(task, "deferReason"), false);
  assert.equal(history.length, 1);
  assert.match(history[0].comment, /Дата возврата в работу: 2026-12-10/);
  assert.match(history[0].comment, /Комментарий: Ждем документы/);
  assert.doesNotMatch(history[0].comment, /Причина/);
  assert.equal(context.state.modal, null);
  assert.deepEqual(JSON.parse(JSON.stringify(toasts[0])), ["Задача отложена", "tsk-1: 2026-12-10", "warn"]);
});
