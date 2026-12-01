import assert from "node:assert/strict";
import test from "node:test";
import { initialData } from "../src/data.js";
import { hydrateApplicationDemoData } from "../src/application-demo-data.js";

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
