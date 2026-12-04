import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function renderGroup() {
  const start = app.indexOf("function renderTaskMainInspectionContactsGroup(task, collateral)");
  const end = app.indexOf("\nfunction renderTaskMainContactPersonsBlock", start);
  assert.notEqual(start, -1, "Inspection and contacts group renderer must exist");
  assert.notEqual(end, -1, "Inspection and contacts group renderer boundary must exist");
  const predicatesStart = app.indexOf("function normalizeTaskType(type)");
  const predicatesEnd = app.indexOf("\nfunction getInspectionFormat", predicatesStart);
  const predicates = app.slice(predicatesStart, predicatesEnd);

  const context = {
    renderTaskApplicationPreInspectionBlock: () => "<div>Проведенный выездной осмотр</div>",
    renderTaskMainContactPersonsBlock: () => "<div>Контактные лица</div>"
  };
  runInNewContext(`${predicates}\n${app.slice(start, end)}; globalThis.render = renderTaskMainInspectionContactsGroup;`, context);
  return context.render;
}

test("inspection task cards omit the application pre-inspection block and retain contacts", () => {
  for (const type of ["Первичный осмотр", "Выездной осмотр"]) {
    const html = renderGroup()({ type }, null);

    assert.doesNotMatch(html, /Проведенный выездной осмотр/);
    assert.match(html, /Контактные лица/);
  }
});

test("other task cards retain the application pre-inspection block and contacts", () => {
  const html = renderGroup()({ type: "Оценка" }, null);

  assert.match(html, /Проведенный выездной осмотр/);
  assert.match(html, /Контактные лица/);
});

test("monitoring task cards retain the application pre-inspection block", () => {
  const html = renderGroup()({ type: "Плановый мониторинг" }, null);

  assert.match(html, /Проведенный выездной осмотр/);
  assert.match(html, /Контактные лица/);
});

test("application form keeps rendering the shared pre-inspection block", () => {
  assert.match(app, /renderApplicationPreInspectionBlock\(getDraftApplicationPreInspections\(\), \{ application, collaterals, relatedTasks:/);
});
