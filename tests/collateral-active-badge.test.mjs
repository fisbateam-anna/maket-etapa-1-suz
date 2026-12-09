import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function extract(startMarker, endMarker) {
  const start = app.indexOf(startMarker);
  const end = app.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `Cannot extract ${startMarker}`);
  return app.slice(start, end);
}

test("collateral info actions do not display the active-object badge", () => {
  const source = extract("function renderTaskCollateralActions", "\nconst TASK_COLLATERAL_COLUMNS");
  const context = {
    isTaskCollateralExcluded: () => false,
    escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  };
  vm.runInNewContext(`${source}\nglobalThis.render = renderTaskCollateralActions;`, context);

  const html = context.render({ id: "TSK-1" }, [{ id: "COL-1126-001", profileIdentifier: "X962ALC49RN260001" }], { id: "COL-1126-001", profileIdentifier: "X962ALC49RN260001" });
  assert.match(html, /Редактировать объект залога/);
  assert.doesNotMatch(html, /Активен:|X962ALC49RN260001|task-active-collateral-badge/);
});

test("application collateral editing is enabled only for its initiator in an editable state", () => {
  const source = extract("function canEditApplicationCollateral", "\nfunction canVerifierWorkOnApplication");
  let role = { id: "initiator", user: "Анна" };
  const context = {
    getApplicationRegistryStatus: (status) => status,
    getApplicationInitiator: (application) => application.initiator,
    getRole: () => role
  };
  vm.runInNewContext(`${source}\nglobalThis.canEdit = canEditApplicationCollateral;`, context);

  assert.equal(context.canEdit(null), true);
  assert.equal(context.canEdit({ status: "Требуется доработка", initiator: "Анна" }), true);
  assert.equal(context.canEdit({ status: "Новая", initiator: "Анна" }), false);
  assert.equal(context.canEdit({ status: "В работе", initiator: "Анна" }), false);
  assert.equal(context.canEdit({ status: "Завершена", initiator: "Анна" }), false);
  role = { id: "verifier", user: "Мария" };
  assert.equal(context.canEdit({ status: "Требуется доработка", initiator: "Анна" }), false);
});

test("returned application permits selecting a collateral row and ties its edit action to that row", () => {
  const source = extract("function renderApplicationCollateralObjectsInfo", "\nfunction canRemoveApplicationCollateralLink");
  const collateral = { id: "COL-1", profileIdentifier: "VIN-001" };
  const context = {
    state: { newTask: { applicationSelectedCollateralId: "" } },
    canEditApplicationCollateral: (application) => application?.status === "Требуется доработка",
    isDraftApplication: (application) => application?.status === "Черновик",
    renderTaskCollateralObjectsInfo: (_task, _items, active, options) => ({ active, options }),
    renderApplicationCollateralActions: (_items, allowEdit, active) => `${allowEdit}:${active?.id || ""}`
  };
  vm.runInNewContext(`${source}\nglobalThis.render = renderApplicationCollateralObjectsInfo;`, context);

  const application = { status: "Требуется доработка", id: "APP-1" };
  let result = context.render({}, [collateral], collateral, application);
  assert.equal(result.options.rowSelectable, true);
  assert.equal(result.options.selectedCollateralId, "COL-1");
  assert.equal(result.options.headerActions, "true:COL-1");
  assert.equal(result.options.allowApplicationRemove, false);

  context.state.newTask.applicationSelectedCollateralId = "COL-2";
  result = context.render({}, [collateral, { id: "COL-2" }], collateral, application);
  assert.equal(result.options.selectedCollateralId, "COL-2");
  assert.equal(result.options.headerActions, "true:COL-2");

  result = context.render({}, [collateral], collateral, { status: "Новая" });
  assert.equal(result.options.rowSelectable, false);
  assert.equal(result.options.headerActions, "false:COL-1");
  assert.equal(result.options.showActiveCollateralBadgeInActions, undefined);
});
