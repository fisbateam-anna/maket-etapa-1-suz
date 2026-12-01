import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { initialData } from "../src/data.js";
import { hydrateApplicationDemoData } from "../src/application-demo-data.js";

const appSource = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("inspection showcase examples have requested methods, compositions and valuation source", () => {
  const data = hydrateApplicationDemoData(clone(initialData));
  const largeTask = data.tasks.find((task) => task.id === "s-1126-0007");
  const application = data.applications.find((item) => item.id === "app-1226-001");

  assert.ok(largeTask);
  assert.equal(largeTask.collateralIds.length, 150);
  assert.equal(largeTask.inspectionVisitMethod, "Сюрвейер (СК)");
  assert.ok(application);
  assert.equal(application.applicationType, "Оценка залога");
  assert.equal(application.status, "В работе");
  assert.equal(application.verifier, "Мария Петрова");
  assert.equal(application.newCredit, true);
  assert.equal(application.creditProgram, "Корпоративный оборотный кредит");
  assert.equal(application.creditAmount, 45000000);
  assert.equal(application.creditCurrency, "RUB");
  assert.equal(application.creditTermMonths, 36);
  assert.equal(application.collateralIds.length, 15);
  assert.deepEqual(application.taskIds, ["s-1226-0001", "s-1226-0002"]);

  const expectedTasks = [
    { id: "s-1226-0001", type: "Оборудование", count: 5, method: "Выездной сотрудник" },
    { id: "s-1226-0002", type: "Автотранспорт", count: 10, method: "Мобильный оценщик (МО)" }
  ];
  for (const expected of expectedTasks) {
    const task = data.tasks.find((item) => item.id === expected.id);
    assert.ok(task, `missing ${expected.id}`);
    assert.equal(task.type, "Первичный осмотр");
    assert.equal(task.inspectionFormat, "Физический осмотр");
    assert.equal(task.inspectionVisitMethod, expected.method);
    assert.equal(task.applicationId, application.id);
    assert.equal(task.applicationNumber, application.number);
    assert.equal(task.parentTaskId, "");
    assert.equal(task.source, "Заявка");
    assert.equal(task.createdFromApplicationAutomatically, false);
    assert.equal(task.author, application.verifier);
    assert.match(task.history[0].comment, /создана верификатором Марией Петровой из заявки на оценку app-1226-001/);
    assert.equal(task.collateralIds.length, expected.count);

    const collateral = task.collateralIds.map((id) => data.collaterals.find((item) => item.id === id));
    assert.ok(collateral.every(Boolean));
    assert.ok(collateral.every((item) => item.type === expected.type));
    assert.equal(new Set(collateral.map((item) => item.addressFields["Город"])).size, 1);
    assert.equal(new Set(collateral.map((item) => item.pledgors[0].name)).size, 1);
    assert.ok(collateral.every((item) => item.profileIdentifier && item.suzNumber && item.pledgeContracts.length));
    assertFreshInspectionWorkDefaults(task);
  }
  assertFreshInspectionWorkDefaults(largeTask);

  const inspectionFromValuation = data.tasks.find((task) => task.id === "s-1126-0018");
  assert.ok(inspectionFromValuation);
  assert.equal(inspectionFromValuation.collateralIds.length, 1);
  assert.equal(inspectionFromValuation.inspectionVisitMethod, "Мобильный оценщик (МО)");
  assert.equal(inspectionFromValuation.parentTaskId, "c-1126-0001");
  assert.equal(data.collaterals.find((item) => item.id === inspectionFromValuation.collateralIds[0]).type, "Недвижимость");
  assertFreshInspectionWorkDefaults(inspectionFromValuation);
});

function assertFreshInspectionWorkDefaults(task) {
  assert.equal(task.inspectionObjectDataModelVersion, 1);
  assert.equal(task.inspectionResultModelVersion, 3);
  assert.deepEqual(Object.keys(task.inspectionActualByCollateral).sort(), [...task.collateralIds].sort());
  for (const id of task.collateralIds) {
    assert.deepEqual(task.inspectionActualByCollateral[id], { dateTime: "", address: "", executor: "" });
    assert.equal(task.inspectionAnswers[id], undefined);
    assert.equal(task.inspectionChecklistComments[id], undefined);
    assert.equal(task.photoShots[id], undefined);
    assert.equal(task.fieldInspectionResults[id], undefined);
    assert.equal(task.inspectionResolutions[id], undefined);
  }
  assert.deepEqual(task.inspectionGeneralResult, { result: "", comment: "" });
  assert.equal(task.inspectionVisitDate, "");
  assert.equal(task.inspectionVisitTime, "");
  assert.equal(task.inspectionChecklistDefaultsSuppressed, true);
}

test("inspection showcase hydration is idempotent and preserves saved task edits", () => {
  const data = clone(initialData);
  hydrateApplicationDemoData(data);
  const task = data.tasks.find((item) => item.id === "s-1226-0001");
  const application = data.applications.find((item) => item.id === "app-1226-001");
  task.assignee = "Сохраненный исполнитель";
  Object.assign(application, { newCredit: false, creditProgram: "", creditAmount: "", creditCurrency: "", creditTermMonths: "" });
  const firstCounts = {
    applications: data.applications.filter((item) => item.id === "app-1226-001").length,
    tasks: data.tasks.filter((item) => /^s-1226-000[12]$/.test(item.id)).length,
    collaterals: data.collaterals.filter((item) => item.id.startsWith("COL-DEMO-INSPECTION-")).length
  };

  hydrateApplicationDemoData(data);

  assert.deepEqual(firstCounts, { applications: 1, tasks: 2, collaterals: 15 });
  assert.equal(data.applications.filter((item) => item.id === "app-1226-001").length, 1);
  assert.equal(data.tasks.filter((item) => /^s-1226-000[12]$/.test(item.id)).length, 2);
  assert.equal(data.collaterals.filter((item) => item.id.startsWith("COL-DEMO-INSPECTION-")).length, 15);
  assert.equal(data.tasks.find((item) => item.id === "s-1226-0001").assignee, "Сохраненный исполнитель");
  assert.equal(application.newCredit, true);
  assert.equal(application.creditProgram, "Корпоративный оборотный кредит");
  assert.equal(application.creditAmount, 45000000);
  assert.equal(application.creditCurrency, "RUB");
  assert.equal(application.creditTermMonths, 36);
});

test("linked task headers display new-credit data from the application", () => {
  assert.match(appSource, /const applicationNewCredit = isTruthyFlag\(application\?\.newCredit\)/);
  assert.match(appSource, /renderTaskInfoField\("Программа кредитования", application\?\.creditProgram/);
  assert.match(appSource, /renderTaskInfoField\("Сумма кредита", application\?\.creditAmount/);
  assert.match(appSource, /renderTaskInfoField\("Валюта кредита", application\?\.creditCurrency/);
  assert.match(appSource, /renderTaskInfoField\("Срок кредита, мес\.", application\?\.creditTermMonths/);
});

test("saved legacy method on the 150-object inspection is synchronized to surveyor", () => {
  const data = clone(initialData);
  const task = data.tasks.find((item) => item.id === "s-1126-0007");
  task.inspectionVisitMethod = "Сотрудник банка (регионы)";

  hydrateApplicationDemoData(data, {
    savedState: { tasks: [{ id: task.id, inspectionVisitMethod: "Сотрудник банка (регионы)" }] }
  });

  assert.equal(task.collateralIds.length, 150);
  assert.equal(task.inspectionVisitMethod, "Сюрвейер (СК)");
});

test("field employee inspection method is available in the task form", () => {
  const methodOptions = appSource.match(/const INSPECTION_VISIT_METHOD_OPTIONS = \[([\s\S]*?)\];/)?.[1] || "";
  assert.match(methodOptions, /"Выездной сотрудник"/);
  assert.match(appSource, /if \(method === "Выездной сотрудник"\) return "Сотрудник залоговой службы"/);
});
