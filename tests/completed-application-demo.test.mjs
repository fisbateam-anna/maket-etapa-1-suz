import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { initialData } from "../src/data.js";
import { hydrateApplicationDemoData } from "../src/application-demo-data.js";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function makeDemoData() {
  return JSON.parse(JSON.stringify(initialData));
}

test("completed application demo includes three completed inspection tasks and conclusion files", () => {
  const data = makeDemoData();
  hydrateApplicationDemoData(data);

  const application = data.applications.find((item) => item.number === "app-1126-015");
  assert.ok(application);
  assert.equal(application.status, "Завершена");
  assert.equal(application.applicationType, "Осмотр имущества");
  assert.deepEqual(application.taskIds, ["s-1126-0015", "s-1126-0016", "s-1126-0017"]);
  assert.equal(application.collateralIds.length, 6);

  const tasks = application.taskIds.map((id) => data.tasks.find((task) => task.id === id));
  assert.equal(tasks.length, 3);
  assert.ok(tasks.every((task) => task.status === "Завершена"));
  assert.ok(tasks.every((task) => task.applicationId === application.id));
  assert.ok(tasks.every((task) => task.expertDocumentDate && task.expertComment && task.expertConclusion));
  assert.ok(tasks.every((task) => task.documents.some((doc) => doc.category === "expertConclusion" && doc.name)));

  assert.equal(tasks[0].inspectionGeneralResult.result, "Положительный");
  assert.equal(tasks[1].inspectionResolutions["COL-046"].resolutionResult, "Условно-положительный");
  assert.equal(tasks[2].inspectionResolutions["COL-049"].resolutionResult, "Осмотр не проведен");
  assert.ok(application.deals[0].pledgeContractLinks.length >= 3);
});

test("completed application demo is idempotent", () => {
  const data = makeDemoData();
  hydrateApplicationDemoData(data);
  const tasksAfterFirstHydration = data.tasks.length;
  const applicationsAfterFirstHydration = data.applications.length;

  hydrateApplicationDemoData(data);

  assert.equal(data.tasks.length, tasksAfterFirstHydration);
  assert.equal(data.applications.length, applicationsAfterFirstHydration);
});

test("valuation application workflow demo has completed inspections and valuations in sequence", () => {
  const data = makeDemoData();
  hydrateApplicationDemoData(data);

  const application = data.applications.find((item) => item.number === "app-1226-002");
  assert.ok(application);
  assert.equal(application.applicationType, "Оценка залога");
  assert.equal(application.initiator, "Анна Кузнецова");
  assert.equal(application.verifier, "Мария Петрова");
  assert.equal(application.status, "В работе");
  assert.equal(application.collateralIds.length, 4);
  assert.deepEqual(application.taskIds, ["s-1226-0003", "s-1226-0004", "c-1226-0001", "c-1226-0002"]);

  const linkedTasks = application.taskIds.map((id) => data.tasks.find((task) => task.id === id));
  assert.ok(linkedTasks.every((task) => task && task.status === "Завершена"));
  assert.ok(linkedTasks.every((task) => task.author === application.verifier));
  assert.deepEqual(linkedTasks.map((task) => task.type), [
    "Первичный осмотр",
    "Первичный осмотр",
    "Списочная переоценка",
    "Списочная переоценка"
  ]);
  assert.ok(linkedTasks.every((task) => task.applicationId === application.id && task.history.length >= 4));
  assert.ok(linkedTasks.every((task) => task.history.some((event) => event.action === "Создание задачи" && event.user === application.verifier)));
  assert.ok(linkedTasks.every((task) => task.expertDocumentDate && task.expertComment && task.expertConclusion));
  assert.ok(linkedTasks.every((task) => task.documents.some((doc) => doc.category === "expertConclusion" && doc.name)));

  const historyChronological = [...application.history].reverse();
  const actionIndex = (action) => historyChronological.findIndex((event) => event.action === action);
  assert.ok(actionIndex("Создание заявки") < actionIndex("Отправка заявки"));
  assert.ok(actionIndex("Отправка заявки") < actionIndex("Принятие заявки в работу"));
  assert.ok(actionIndex("Завершение задачи осмотра") < actionIndex("Создание задачи на оценку"));
  assert.ok(actionIndex("Создание задачи на оценку") < actionIndex("Завершение задачи оценки"));
  assert.ok(actionIndex("Задачи завершены") < actionIndex("Повторное принятие заявки в работу"));
});

test("valuation workflow demo preserves edits and does not restore an explicitly deleted application", () => {
  const data = makeDemoData();
  hydrateApplicationDemoData(data);
  const application = data.applications.find((item) => item.id === "app-1226-002");
  application.comment = "Изменение пользователя";
  const counts = { applications: data.applications.length, tasks: data.tasks.length, collaterals: data.collaterals.length };

  hydrateApplicationDemoData(data);
  assert.equal(application.comment, "Изменение пользователя");
  assert.deepEqual({ applications: data.applications.length, tasks: data.tasks.length, collaterals: data.collaterals.length }, counts);

  const deletedData = makeDemoData();
  hydrateApplicationDemoData(deletedData, { savedState: { deletedApplicationIds: ["app-1226-002"] } });
  assert.equal(deletedData.applications.some((item) => item.id === "app-1226-002"), false);
  assert.equal(deletedData.tasks.some((task) => task.applicationId === "app-1226-002"), false);
});

test("valuation workflow application exposes the final-conclusion action to its verifier", () => {
  const applicationAccessStart = appSource.indexOf("function isEvaluationApplication(application)");
  const applicationAccessEnd = appSource.indexOf("\nfunction canCreateTaskFromApplication", applicationAccessStart);
  const blockStart = appSource.indexOf("function renderApplicationFinalConclusionBlock(application)");
  const blockEnd = appSource.indexOf("\nfunction generateApplicationConclusion", blockStart);
  assert.notEqual(applicationAccessStart, -1);
  assert.notEqual(applicationAccessEnd, -1);
  assert.notEqual(blockStart, -1);
  assert.notEqual(blockEnd, -1);

  let role = { id: "verifier", user: "Мария Петрова" };
  const tasks = [{ id: "s-1226-0003" }, { id: "s-1226-0004" }, { id: "c-1226-0001" }, { id: "c-1226-0002" }];
  const context = {
    getApplicationType: (application) => application.applicationType,
    getApplicationRegistryStatus: (status) => status,
    getRole: () => role,
    getApplicationTasks: () => tasks,
    escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;")
  };
  vm.runInNewContext(`${appSource.slice(applicationAccessStart, applicationAccessEnd)}\n${appSource.slice(blockStart, blockEnd)}\nglobalThis.render = renderApplicationFinalConclusionBlock;`, context);

  const application = { id: "app-1226-002", number: "app-1226-002", applicationType: "Оценка залога", status: "В работе", taskIds: tasks.map((task) => task.id) };
  const verifierMarkup = context.render(application);
  assert.match(verifierMarkup, /data-action="generate-application-conclusion"/);
  assert.match(verifierMarkup, />Сформировать заключение<\/button>/);
  assert.doesNotMatch(verifierMarkup, /data-application-final-date="app-1226-002"[^>]*disabled/);

  role = { id: "initiator", user: "Анна Кузнецова" };
  const initiatorMarkup = context.render(application);
  assert.doesNotMatch(initiatorMarkup, /data-action="generate-application-conclusion"/);
});
