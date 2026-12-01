import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  buildTaskConclusionSummary,
  formatConclusionDate,
  toConclusionDateInputValue
} from "../src/task-conclusion-summary.js";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const stylesSource = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
const indexSource = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("conclusion dates are formatted strictly and invalid dates stay blank", () => {
  assert.equal(formatConclusionDate("2026-11-25"), "25.11.2026");
  assert.equal(formatConclusionDate("2026-11-25 09:07"), "25.11.2026 09:07:00");
  assert.equal(formatConclusionDate("2026-02-31"), "-");
  assert.equal(toConclusionDateInputValue("not-a-date"), "");
});

test("summary uses conclusion metadata and does not substitute a due date", () => {
  const summary = buildTaskConclusionSummary({
    dueDate: "2026-11-30",
    assignee: "Анна Кузнецова",
    expertOutcome: "Положительное",
    expertComment: "Комментарий",
    expertConclusion: "Вывод"
  });
  assert.equal(summary.date, "-");
  assert.equal(summary.responsible, "Анна Кузнецова");
  assert.equal(summary.outcome, "Положительное");
  assert.equal(summary.comments, "Комментарий");
  assert.equal(summary.conclusions, "Вывод");
  assert.equal(summary.attachment, null);
});

test("task cards and linked-application rows expose the same conclusion fields", () => {
  assert.match(appSource, /label: "Дата заключения"/);
  assert.doesNotMatch(appSource, /label: "Шаблон печатной формы"/);
  assert.doesNotMatch(appSource, /Причина отрицательного заключения<textarea/);
  for (const label of ["Дата заключения", "Ответственный", "Итог заключения", "Комментарии", "Выводы", "Файл заключения"]) {
    assert.ok(appSource.includes(label), `missing conclusion field: ${label}`);
  }
  assert.match(appSource, /renderTaskConclusionSummary\(prefill\.sourceTask, prefill\.conclusionSummary\)/);
  assert.match(appSource, /data-action="toggle-application-task-conclusion"/);
});

test("linked task conclusion fields render in one horizontal row with the collateral-group chevron", () => {
  const summaryTemplate = appSource.match(/function renderTaskConclusionSummary\([\s\S]*?(?=\nfunction )/)?.[0];
  assert.ok(summaryTemplate, "conclusion summary renderer should exist");
  assert.equal((summaryTemplate.match(/<div(?: class="[^"]+")?>/g) || []).length - 1, 6);
  assert.doesNotMatch(summaryTemplate, /class="wide"/);
  assert.match(stylesSource, /\.task-conclusion-data-grid\s*\{[^}]*grid-template-columns:\s*0\.75fr\s+1fr\s+1fr\s+1\.3fr\s+1\.3fr\s+0\.55fr/s);
  assert.doesNotMatch(stylesSource, /\.task-conclusion-data-grid\s*>\s*\.wide/);

  const toggleTemplate = appSource.match(/function renderApplicationTaskConclusionToggle\([\s\S]*?(?=\nfunction getTaskConclusionSummary)/)?.[0];
  assert.ok(toggleTemplate, "conclusion toggle renderer should exist");
  assert.match(toggleTemplate, /class="task-collateral-group-chevron"/);
  assert.doesNotMatch(toggleTemplate, /<svg/);
  assert.match(stylesSource, /\.application-task-conclusion-toggle\[aria-expanded="true"\]\s+\.task-collateral-group-chevron\s*\{[^}]*transform:\s*rotate\(225deg\)/s);
  assert.match(stylesSource, /\.application-task-conclusion-toggle\s*\{[^}]*color:\s*inherit;[^}]*background:\s*transparent;[^}]*border:\s*0/s);
  assert.match(indexSource, /styles\.css\?v=inspection-unified-workspace-20261201-r1/);
  assert.match(indexSource, /app\.js\?v=inspection-unified-workspace-20261201-r1/);
});

test("pledge contracts are optional in the add/edit form", () => {
  assert.doesNotMatch(appSource, /draft\.pledgeContracts\.length < 1/);
  assert.match(appSource, /pledgeContracts,\s*addressFields/);
});
