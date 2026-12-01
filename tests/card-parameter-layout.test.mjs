import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const stylesSource = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

test("application parameters use five explicit rows and exact field labels", () => {
  const start = appSource.indexOf("const newCreditFields = state.newTask.newCredit ?");
  const end = appSource.indexOf("const totalDebtRequired", start);
  assert.ok(start >= 0 && end > start);
  const creditMarkup = appSource.slice(start, end);
  assert.match(creditMarkup, /class="application-parameter-row application-parameter-row-credit"/);
  assert.match(creditMarkup, /application-preinspection-check application-new-credit-toggle/);
  for (const label of ["Программа кредитования", "Сумма кредита", "Валюта кредита", "Срок кредита, мес"]) {
    assert.ok(creditMarkup.includes(label), `Missing credit field: ${label}`);
  }

  const rendererStart = appSource.indexOf("function renderApplicationCreate(query, options = {})");
  const rendererEnd = appSource.indexOf("\nfunction renderTaskCreate(query)", rendererStart);
  const renderer = appSource.slice(rendererStart, rendererEnd);
  assert.match(renderer, /const newCreditRow = `\s*<div class="application-parameter-row application-parameter-row-credit">[\s\S]*?\$\{newCreditFields\}[\s\S]*?<\/div>`;/);
  assert.equal((renderer.match(/id="newTaskNewCredit"/g) || []).length, 1, "credit toggle renders exactly once");

  assert.match(stylesSource, /\.application-parameter-row-credit \.application-reference-fallback-note\s*\{\s*display:\s*none;/);
  assert.match(stylesSource, /\.application-new-credit-toggle > span\s*\{[^}]*white-space:\s*normal;/s);
  assert.match(stylesSource, /@media \(max-width:\s*760px\)\s*\{\s*\.application-parameter-row-client,[\s\S]*?\.application-parameter-row-credit\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\);/s);
});

test("task and application fields share a compact grid with a full-height highlighted client", () => {
  const layoutStart = stylesSource.lastIndexOf("/* Unified, dense task and application metadata strip. */");
  assert.ok(layoutStart >= 0);
  const layout = stylesSource.slice(layoutStart);
  assert.match(layout, /\.task-card-compact \.task-parameters-composition\s*\{[^}]*grid-template-columns:\s*minmax\(170px,[^}]*minmax\(0,\s*6fr\);[^}]*align-items:\s*stretch;/s);
  assert.match(layout, /\.task-card-compact \.task-parameters-tiles\s*\{[^}]*grid-template-columns:\s*repeat\(8,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*5px;/s);
  assert.match(layout, /\.task-card-compact \.task-parameters-client > \.task-info-field-primary\s*\{[^}]*flex:\s*1;[^}]*min-height:\s*100%;[^}]*background:\s*#f3f2ff;[^}]*border-left:\s*3px solid var\(--accent-dark\);/s);
  assert.match(layout, /\.task-card-compact \.task-parameters-client \.task-info-field-primary strong\s*\{[^}]*color:\s*var\(--accent-dark\);[^}]*font-size:\s*18px;[^}]*font-weight:\s*800;/s);
  assert.match(layout, /\.task-card-compact \.task-info-field-status \.badge\s*\{[^}]*max-width:\s*100%;/);
  assert.match(layout, /@media \(max-width:\s*760px\)[\s\S]*?\.task-card-compact \.task-parameters-composition\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  assert.match(layout, /\.task-card-compact \.task-parameters-layout \.task-info-field span\s*\{[^}]*font-size:\s*10px;[^}]*font-weight:\s*700;/);
  assert.match(layout, /\.task-card-compact \.task-parameters-layout \.task-info-field strong\s*\{[^}]*font-size:\s*12px;[^}]*font-weight:\s*400;/);
  assert.match(layout, /\.task-card-compact \.task-parameters-comments\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(layout, /\.task-card-compact \.task-parameters-line-1,[\s\S]*?\.task-card-compact \.task-parameters-line-3\s*\{\s*grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(layout, /\.task-card-compact \.task-parameters-comments > \.task-info-field-comment-setter\s*\{\s*grid-column:\s*1 \/ span 3;/);
  assert.match(layout, /\.task-card-compact \.task-parameters-comments > \.task-info-field-comment-application\s*\{\s*grid-column:\s*4 \/ span 4;/);
  assert.match(layout, /\.task-card-compact \.task-parameters-comments > \.task-info-field-comment\s*\{\s*min-height:\s*66px;/);
  assert.match(stylesSource, /\.collateral-header-details span,\s*\.collateral-header-values span\s*\{[^}]*padding:\s*5px 7px;[^}]*border-radius:\s*6px;[^}]*font-size:\s*12px;/s);
  assert.match(stylesSource, /\.registry-tabs button,[\s\S]*?\.collateral-header-details span,[\s\S]*?\{[^}]*background:\s*#fffdfb;[^}]*border-color:\s*#d6cdc3;/s);
});

test("task collateral groups default to open pledgor and type levels and closed city rows", () => {
  const start = appSource.indexOf("function isTaskCollateralGroupExpanded(taskId, groupKey)");
  const end = appSource.indexOf("\nfunction toggleTaskCollateralGroup", start);
  assert.ok(start >= 0 && end > start);
  const helper = appSource.slice(start, end);
  assert.match(helper, /return typeof saved === "boolean" \? saved : groupKey\.startsWith\("pledgor:"\) \|\| groupKey\.startsWith\("type:"\);/);
  assert.match(appSource, /task-collateral-pledgor-row[\s\S]*?task-collateral-type-row[\s\S]*?task-collateral-city-row[\s\S]*?cityExpanded \? cityGroup\.items/);
});
