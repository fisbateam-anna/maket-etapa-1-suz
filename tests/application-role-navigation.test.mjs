import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function sourceBlock(startMarker, endMarker) {
  const start = appSource.indexOf(startMarker);
  const end = appSource.indexOf(endMarker, start);
  assert.notEqual(start, -1, `Missing source marker: ${startMarker}`);
  assert.notEqual(end, -1, `Missing source marker: ${endMarker}`);
  return appSource.slice(start, end);
}

test("registry links carry the selected role into the new tab", () => {
  const block = sourceBlock("function renderRegistryRecordLink(", "function renderApplicationRegistryNumberLink(");
  const context = {
    getRole: () => ({ id: "verifier" }),
    escapeHtml: (value) => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  };
  vm.runInNewContext(`${block}\nglobalThis.renderLink = renderRegistryRecordLink;`, context);

  const markup = context.renderLink("/app/applications/app-1226-002", "app-1226-002");
  assert.match(markup, /href="\?role=verifier#\/app\/applications\/app-1226-002"/);
  assert.match(markup, /target="_blank" rel="noopener noreferrer"/);
});

test("changing to a role with application access keeps the current application card route", () => {
  const block = sourceBlock("function getRouteAfterRoleChange(", "\nfunction replaceEntityCardUrl(");
  const application = { id: "app-1226-002", number: "app-1226-002", initiator: "Анна Кузнецова" };
  const context = {
    hasPermission: (role, permission) => permission === "appRegView" && ["verifier", "evaluationManager"].includes(role.id),
    getApplication: (id) => id === application.id ? application : null,
    isApplicationVisibleInRegistry: (item, role) => role.id !== "initiator" || item.initiator === role.user,
    getDefaultRouteForRole: () => "/app/applications"
  };
  vm.runInNewContext(`${block}\nglobalThis.routeAfterRoleChange = getRouteAfterRoleChange;`, context);

  const route = "/app/applications/app-1226-002?tab=history";
  assert.equal(context.routeAfterRoleChange({ id: "verifier" }, route), route);
  assert.equal(context.routeAfterRoleChange({ id: "initiator", user: "Другое лицо" }, route), "/app/applications");
  assert.equal(context.routeAfterRoleChange({ id: "inspectionSpecialist" }, route), "/app/applications");
});

test("role switcher uses the accessible-route decision instead of always redirecting to a default route", () => {
  const branch = sourceBlock(
    'if (event.target.matches("[data-action=\'change-role\']")) {',
    '\n  if (event.target.matches("[data-filter-scope]"))'
  );
  assert.match(branch, /getRouteAfterRoleChange\(role, currentRoute\)/);
  assert.match(branch, /if \(nextRoute !== currentRoute\)/);
});
