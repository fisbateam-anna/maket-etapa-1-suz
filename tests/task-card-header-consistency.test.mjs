import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function assertInOrder(source, values) {
  let previous = -1;
  for (const value of values) {
    const index = source.indexOf(value);
    assert.ok(index > previous, `Expected '${value}' after the preceding field`);
    previous = index;
  }
}

function taskMainInfoRenderer() {
  const start = app.indexOf("function renderTaskMainInfo(task, collaterals = getTaskCollaterals(task))");
  const end = app.indexOf("\nfunction getTaskApplicationDealRows", start);
  assert.ok(start >= 0 && end > start);
  return app.slice(start, end);
}

test("task signals and participant panel are disabled without deleting their renderers", () => {
  assert.match(app, /const TASK_CARD_OPTIONAL_BLOCKS = Object\.freeze\(\{\s*signals: false,\s*participants: false/s);
  assert.match(app, /TASK_CARD_OPTIONAL_BLOCKS\.signals \? renderTaskActionGuidance\(/);
  assert.match(app, /TASK_CARD_OPTIONAL_BLOCKS\.participants \? renderTaskParticipantsPanel\(/);
  assert.match(app, /function renderTaskActionGuidance\(/);
  assert.match(app, /function renderTaskParticipantsPanel\(/);
  assert.match(app, /task-page-header\$\{TASK_CARD_OPTIONAL_BLOCKS\.signals \? "" : " is-without-signals"\}/);
  assert.match(app, /task-summary-layout\$\{TASK_CARD_OPTIONAL_BLOCKS\.participants \? "" : " is-single-column"\}/);
  assert.match(styles, /\.task-summary-layout\.is-single-column\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  assert.match(styles, /\.task-page \.page-header\.is-without-signals\s*\{\s*grid-template-rows:\s*auto;\s*grid-template-areas:\s*"heading actions";/);
  assert.match(styles, /\.task-page \.page-header\.is-without-signals\s*\{\s*grid-template-rows:\s*auto auto;\s*grid-template-areas:\s*"heading"\s*"actions";/);
});

test("remaining shared task-card sections keep common heading and hint hooks", () => {
  for (const title of [
    "Проведенный выездной осмотр",
    "Контактные лица",
    "Информация по объектам залога",
    "Договоры и обеспечения"
  ]) {
    assert.match(app, new RegExp(`<h[234] class="shared-component-title">${title}`), title);
  }
  assert.match(app, /<h2 class="shared-component-title">\$\{escapeHtml\(title\)\}<\/h2>/);
  assert.match(app, /<h2 class="shared-component-title">Договоры и обеспечения<\/h2>/);
  assert.match(app, /class="hint shared-component-hint"/);
  assert.match(app, /class="panel-note shared-component-hint"/);
  assert.doesNotMatch(app, /Тип, подтип, цель, статус, инициатор и суть обращения/);
  assert.doesNotMatch(taskMainInfoRenderer(), /<h[1-6][^>]*>\s*Параметры (?:задачи|заявки)/);
});

test("task information fields are normal weight except the highlighted client", () => {
  assert.match(styles, /\.task-main-info-column \.task-info-field:not\(\.task-info-field-primary\) span,[\s\S]*?font-weight:\s*400;/);
  assert.match(styles, /\.task-main-info-column \.task-info-field:not\(\.task-info-field-primary\) strong,[\s\S]*?font-weight:\s*400;/);
  assert.match(styles, /\.task-info-field-primary strong\s*\{[^}]*font-weight:\s*850;/);
});

test("task application reference tiles use labels that identify the application", () => {
  const renderStart = app.indexOf("function renderTaskInfoField(");
  const renderEnd = app.indexOf("\nfunction renderTaskObjectLink", renderStart);
  const renderers = app.slice(renderStart, renderEnd);
  const context = {
    escapeHtml: (value) => String(value ?? ""),
    isDateTimeDisplayLabel: () => false,
    formatRegistryDateTime: (value) => value
  };
  runInNewContext(`${renderers}; globalThis.renderApplicationReferences = renderTaskApplicationReferenceFields;`, context);

  const html = context.renderApplicationReferences({ bank: "Банк 1", financialGroupParticipant: "Лизинг" }, {});
  assert.match(html, /<span>Банк<\/span>\s*<strong>Банк 1<\/strong>/);
  assert.match(html, /<span>Участник финансовой группы<\/span>\s*<strong>Лизинг<\/strong>/);

  const emptyHtml = context.renderApplicationReferences({}, {});
  assert.match(emptyHtml, /<span>Банк<\/span>\s*<strong>-<\/strong>/);
  assert.match(emptyHtml, /<span>Участник финансовой группы<\/span>\s*<strong>-<\/strong>/);
});

test("task header uses four fixed field rows and contracts follow main information", () => {
  const renderer = taskMainInfoRenderer();
  assert.match(renderer, /<section class="panel task-parameters-layout" aria-label="Параметры задачи и заявки">[\s\S]*<div class="task-parameters-composition">[\s\S]*<div class="task-parameters-client">[\s\S]*<div class="task-parameters-tiles[^"]*">/);
  assert.doesNotMatch(renderer, /<h[1-6][^>]*>\s*Параметры (?:задачи|заявки)|renderTaskInfoField\("Источник создания"|task-main-info-panel|task-application-compact-context/);
  assert.match(renderer, /renderTaskInfoField\("Клиент"[\s\S]*?renderTaskInfoField\("Статус задачи", badge\(task\.status \|\| "-"\), \{ html: true, status: true \}\)/);
  assert.doesNotMatch(renderer, /renderTaskApplicationContractsReadOnlyTable/);
  assert.match(renderer, /Размер общей задолженности/);
  assert.doesNotMatch(renderer, /(?:Размер общей задолженности|Новый кредит|Программа кредитования|Сумма кредита|Валюта кредита|Срок кредита)[^"\n]* заявки/);
  assert.match(renderer, /Размер общей задолженности/);
  assert.match(app, /\{ id: "main", label: "Основная информация" \},\s*\{ id: "contracts", label: "Договоры и обеспечения" \}/);
  assert.match(app, /renderTaskCollateralContractsTab\(collaterals, task\)/);

  const rows = [...renderer.matchAll(/<div class="task-parameters-tiles task-parameters-line task-parameters-line-(\d)">([\s\S]*?)<\/div>/g)];
  assert.deepEqual(rows.map((match) => match[1]), ["1", "2", "3"]);
  const firstRow = rows[0][2];
  const secondRow = rows[1][2];
  const creditRow = rows[2][2];
  assertInOrder(firstRow, [
    'renderTaskInfoField("Статус задачи"',
    'renderTaskInfoField("Текущий исполнитель"',
    'renderTaskInfoField("Дата создания задачи"',
    'renderTaskInfoField("Автор задачи"',
    'renderTaskInfoField("Банк"',
    'renderTaskInfoField("Срок исполнения задачи"',
    'renderTaskInfoField("Родительский объект", parentObjectHtml'
  ]);
  assertInOrder(secondRow, [
    'renderTaskInfoField("Тип/Подтип заявки", applicationTypeSubtypeHtml',
    'renderTaskInfoField("Цель заявки"',
    'renderTaskInfoField("Размер общей задолженности", totalDebt)',
    'renderTaskInfoField("Инициатор заявки"',
    'renderTaskInfoField("Сегмент инициатора заявки"',
    'renderTaskInfoField("Участник финансовой группы"',
    'renderTaskInfoField("Номер заявки"'
  ]);
  assertInOrder(creditRow, [
    'renderTaskInfoField("Программа кредитования"',
    'renderTaskInfoField("Сумма кредита"',
    'renderTaskInfoField("Валюта кредита"',
    'renderTaskInfoField("Срок кредита, мес."'
  ]);
  assertInOrder(renderer, [
    'renderTaskInfoField("Комментарий при постановке задачи"',
    'renderTaskInfoField("Суть обращения / комментарий заявки"'
  ]);

  assert.match(app, /function renderTaskApplicationReferenceFields\(application, task\)\s*\{[^}]*application\?\.bank[^}]*application\?\.financialGroupParticipant/s);
  assert.doesNotMatch(renderer, /renderTaskInfoField\("Дата поступления заявки"/);
  assert.doesNotMatch(renderer, /Верификатор заявки/);
  assert.doesNotMatch(renderer, /Статус заявки/);
  assert.match(renderer, /applicationPurposeIsProblemAsset && application\?\.totalDebt[\s\S]*\? formatMoney\(application\.totalDebt\)[\s\S]*: "-"/);
  assert.match(renderer, /applicationNewCredit \? `[\s\S]*task-parameters-line-3[\s\S]*` : ""/);
  assert.match(renderer, /class="task-parameters-content"[\s\S]*class="[^"]*task-parameters-line-1[\s\S]*class="[^"]*task-parameters-line-2[\s\S]*task-parameters-comments\$\{/);
  assert.match(renderer, /taskSetterComment && taskSetterComment !== "-"[\s\S]*renderTaskInfoField\("Комментарий при постановке задачи", taskSetterComment/);
  assert.match(renderer, /applicationComment\s*\?\s*renderTaskInfoField\("Суть обращения \/ комментарий заявки", applicationComment/);
  assert.match(renderer, /renderTaskInfoField\("Тип\/Подтип заявки", applicationTypeSubtypeHtml, \{ html: true \}\)/);
  assert.match(renderer, /getTaskApplicationRequestComment\(task, application\)/);
  assert.doesNotMatch(renderer, /Подразделение исполнителя|renderTaskInfoField\("Новый кредит"/);
  assert.match(renderer, /renderTaskInfoField\("Статус задачи", badge\(task\.status \|\| "-"\), \{ html: true, status: true \}\)/);
  assert.match(styles, /\.task-card-compact \.task-info-field-status \.badge\s*\{[^}]*max-width:\s*100%;/);

  const modernLayout = styles.slice(styles.lastIndexOf("/* Unified, dense task and application metadata strip. */"));
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-layout\s*\{[^}]*display:\s*block;[^}]*padding:\s*9px;[^}]*border-top:\s*3px solid var\(--accent\);/s);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-composition\s*\{[^}]*grid-template-columns:\s*minmax\(170px,[^}]*minmax\(0,\s*6fr\);[^}]*gap:\s*5px;/s);
  assert.match(modernLayout, /@media \(max-width:\s*1100px\)[\s\S]*?\.task-card-compact \.task-parameters-composition\s*\{\s*grid-template-columns:\s*minmax\(150px,\s*0\.75fr\)/);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-tiles\s*\{[^}]*grid-template-columns:\s*repeat\(8,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*5px;/s);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-line-1,[\s\S]*?\.task-card-compact \.task-parameters-line-3\s*\{\s*grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-line-1,[\s\S]*?\.task-card-compact \.task-parameters-line-3\s*\{\s*grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-comments\s*\{[^}]*grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*5px;/s);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-comments > \.task-info-field-comment-setter\s*\{\s*grid-column:\s*1 \/ span 3;/);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-comments > \.task-info-field-comment-application\s*\{\s*grid-column:\s*4 \/ span 4;/);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-client \.task-info-field-primary small\s*\{[^}]*font-size:\s*13px;/s);
  assert.match(modernLayout, /\.task-card-compact \.task-parameters-layout \.task-info-field strong \.task-info-field-subvalue\s*\{[^}]*display:\s*block;/s);
  assert.match(modernLayout, /@media \(max-width:\s*1100px\)[\s\S]*?\.task-card-compact \.task-parameters-tiles\s*\{\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(styles, /\.task-deals-inline-table-wrap\s*\{[^}]*max-width:\s*100%;[^}]*min-width:\s*0;[^}]*overflow-x:\s*auto;/s);
  assert.match(styles, /\.task-deals-inline\s*\{[^}]*padding-top:\s*8px;[^}]*border-top:\s*1px solid var\(--line\);/s);
});

test("valuation cards omit the information block for valuation parameters", () => {
  const start = app.indexOf("function renderRevaluationTaskGeneralBlock(task, collaterals = getTaskCollaterals(task))");
  const end = app.indexOf("\nfunction renderRevaluationTaskSelectedObjectBlock", start);
  assert.ok(start >= 0 && end > start);
  const source = app.slice(start, end);
  const scope = { isListRevaluationTaskType: () => false };
  runInNewContext(`${source}; globalThis.render = renderRevaluationTaskGeneralBlock;`, scope);
  assert.equal(scope.render({ type: "Единичная переоценка" }, []), "");
  assert.doesNotMatch(source, /renderValuationInfoBlock/);
});

test("shared headings and help text use the same typography", () => {
  const titleRule = styles.match(/\n\.shared-component-title\s*\{([^}]*)\}/)?.[1] || "";
  const hintRule = styles.match(/\.shared-component-hint\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(titleRule, /font-size:\s*18px;/);
  assert.match(titleRule, /font-weight:\s*700;/);
  assert.match(titleRule, /color:\s*var\(--text\);/);
  assert.match(styles, /\.task-card-compact \.panel \.shared-component-title\s*\{[^}]*font-size:\s*18px;/);
  assert.match(hintRule, /font-size:\s*12px;/);
  assert.match(hintRule, /font-weight:\s*400;/);
  assert.match(hintRule, /color:\s*var\(--muted\);/);
  assert.doesNotMatch(styles, /\.application-preinspection-block \.panel-title h2\s*\{\s*font-size:\s*15px;/);
});
