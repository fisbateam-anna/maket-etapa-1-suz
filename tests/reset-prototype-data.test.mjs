import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function makeResetHarness({ confirmed, removeError } = {}) {
  const calls = { removed: [], reload: 0, alerts: [], warnings: [] };
  const scope = {
    TASK_STATE_STORAGE_KEY: "pledgeModuleR.mvp1.taskState.v4",
    localStorage: {
      removeItem(key) {
        calls.removed.push(key);
        if (removeError) throw removeError;
      }
    },
    window: {
      confirm: () => confirmed,
      location: { reload: () => calls.reload++ },
      alert: (message) => calls.alerts.push(message)
    },
    console: { warn: (...args) => calls.warnings.push(args) }
  };
  const start = app.indexOf("function resetPrototypeData() {");
  const end = app.indexOf("\nfunction persistApplicationMutation", start);
  assert.ok(start >= 0 && end > start, "reset handler should exist");
  runInNewContext(`${app.slice(start, end)}; globalThis.reset = resetPrototypeData;`, scope);
  return { reset: scope.reset, calls };
}

test("reset asks for confirmation and cancel leaves storage untouched", () => {
  const { reset, calls } = makeResetHarness({ confirmed: false });
  assert.equal(reset(), false);
  assert.deepEqual(calls.removed, []);
  assert.equal(calls.reload, 0);
  assert.deepEqual(calls.alerts, []);
});

test("confirmed reset removes only the application business-state key and reloads", () => {
  const { reset, calls } = makeResetHarness({ confirmed: true });
  assert.equal(reset(), true);
  assert.deepEqual(calls.removed, ["pledgeModuleR.mvp1.taskState.v4"]);
  assert.equal(calls.reload, 1);
  assert.deepEqual(calls.alerts, []);
});

test("storage failure is reported without reloading", () => {
  const { reset, calls } = makeResetHarness({ confirmed: true, removeError: new Error("storage unavailable") });
  assert.equal(reset(), false);
  assert.equal(calls.removed.length, 1);
  assert.equal(calls.reload, 0);
  assert.equal(calls.alerts.length, 1);
  assert.equal(calls.warnings.length, 1);
});

test("reset button appears immediately before the user name and is pink", () => {
  const start = app.indexOf("function renderRoleSwitcher(role)");
  const end = app.indexOf("\n}", start) + 2;
  const source = app.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(source.indexOf("class=\"reset-data-button\"") < source.indexOf("class=\"role-user\""));
  assert.match(source, /data-action="reset-prototype-data"/);
  const buttonStyle = styles.match(/\.reset-data-button\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(buttonStyle, /background:\s*#be185d;/);
  assert.match(buttonStyle, /color:\s*#ffffff;/);
  assert.match(styles, /\.reset-data-button:focus-visible\s*\{[^}]*outline:/s);
  assert.match(app, /if \(action === "reset-prototype-data"\)\s*\{\s*resetPrototypeData\(\);/);
});
