import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const dataSource = await readFile(new URL("../src/data.js", import.meta.url), "utf8");
const stylesSource = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function sourceBlock(source, start, end) {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex);
  assert.notEqual(startIndex, -1, `Missing source start: ${start}`);
  assert.notEqual(endIndex, -1, `Missing source end: ${end}`);
  return source.slice(startIndex, endIndex);
}

test("application card renders change history using the task history columns", () => {
  const historyBlock = sourceBlock(appSource, "function getApplicationHistoryEvents(", "function getTaskHistoryValueText(");
  const context = {
    normalizeTaskHistoryEvent: (event) => ({ ...event, action: event.action || "-" }),
    formatRegistryDateTime: (value) => value,
    escapeHtml: (value) => String(value),
    formatHistoryDisplayValue: (value) => value || ""
  };
  vm.runInNewContext(`${historyBlock}\nglobalThis.render = renderApplicationHistory;`, context);

  const markup = context.render({ history: [{ date: "2026-06-01 08:30", user: "Анна", action: "Принятие заявки в работу", status: "В работе", oldValue: "Новая", newValue: "В работе", comment: "Принята" }] });
  assert.match(markup, /История изменений/);
  for (const heading of ["Дата", "Действие", "Пользователь", "Статус", "Было", "Стало", "Комментарий"]) assert.ok(markup.includes(`<th>${heading}</th>`));
  const body = markup.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] || "";
  const cells = Array.from(body.matchAll(/<td>(.*?)<\/td>/g), (match) => match[1]);
  assert.deepEqual(cells, ["2026-06-01 08:30", "Принятие заявки в работу", "Анна", "В работе", "Новая", "В работе", "Принята"]);
  assert.match(context.render({ history: [] }), /Записей пока нет\./);
});

test("application history is shown only in a saved card and final conclusion has only its three controls", () => {
  const cardRenderer = sourceBlock(appSource, "function renderApplicationCreate(", "function renderTaskCreate(");
  assert.match(cardRenderer, /\$\{isCard \? renderApplicationHistory\(application\) : ""\}/);

  const conclusionBlock = sourceBlock(appSource, "function renderApplicationFinalConclusionBlock(", "function generateApplicationConclusion(");
  for (const label of ["Дата заключения", "Файл заключения", "Сформировать заключение"]) assert.ok(conclusionBlock.includes(label));
  assert.doesNotMatch(conclusionBlock, /application-final-conclusion-table/);
  assert.match(conclusionBlock, /canVerifierWorkOnApplication\(application\)/);
});

test("client and INN align with two and one fields in the five-column row below", () => {
  const fieldMarkup = sourceBlock(appSource, "<div class=\"application-parameter-row application-parameter-row-client\">", "<div class=\"application-parameter-row application-parameter-row-application\">");
  assert.match(fieldMarkup, /application-client-name-field/);
  assert.match(fieldMarkup, /application-client-inn-field/);

  assert.match(stylesSource, /\.application-parameter-row-client\s*\{[^}]*grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(stylesSource, /\.application-client-name-field\s*\{[^}]*grid-column:\s*span 2/s);
  assert.match(stylesSource, /\.application-client-inn-field\s*\{[^}]*grid-column:\s*span 1/s);
  assert.match(stylesSource, /@media \(max-width:\s*760px\)[\s\S]*?\.application-parameter-row-client[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});

test("app-01062026-001 is a verifier-work example with two linked tasks and visible conclusion controls", () => {
  const start = dataSource.indexOf('id: "app-01062026-001"');
  const end = dataSource.indexOf('id: "app-15062026-001"', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const example = dataSource.slice(start, end);
  assert.match(example, /applicationType:\s*"Оценка залога"/);
  assert.match(example, /status:\s*"В работе"/);
  assert.match(example, /taskIds:\s*\["tsk-18062026-004",\s*"tsk-18062026-001"\]/);
  assert.match(example, /history:\s*\[/);
  assert.match(example, /action:\s*"Принятие заявки в работу"/);
  assert.match(appSource, /const canGenerate = canVerifierWorkOnApplication\(application\)[\s\S]*?getApplicationTasks\(application\)\.length > 0/);
});
