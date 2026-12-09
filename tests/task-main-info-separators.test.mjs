import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function latestRuleWith(selector, property) {
  const token = `${selector} {`;
  let start = -1;
  let result = "";
  while ((start = styles.indexOf(token, start + 1)) !== -1) {
    const end = styles.indexOf("}", start);
    const rule = styles.slice(start, end);
    if (rule.includes(`${property}:`)) result = rule;
  }
  assert.notEqual(result, "", `Missing CSS rule for ${selector} with ${property}`);
  return result;
}

test("task and application parameters render as fixed compact rows without source field or subpanels", () => {
  const rendererStart = app.indexOf("function renderTaskMainInfo(task, collaterals = getTaskCollaterals(task))");
  const rendererEnd = app.indexOf("\nfunction getTaskApplicationDealRows", rendererStart);
  const renderer = app.slice(rendererStart, rendererEnd);
  assert.match(renderer, /class="task-parameters-composition"/);
  assert.match(renderer, /class="task-parameters-client"/);
  assert.match(renderer, /class="task-parameters-tiles[^"]*"/);
  assert.match(renderer, /renderTaskInfoField\("Статус задачи", badge\(task\.status \|\| "-"\), \{ html: true, status: true \}\)/);
  assert.doesNotMatch(renderer, /renderTaskInfoField\("Источник создания"/);
  assert.doesNotMatch(renderer, /<h[1-6][^>]*>\s*Параметры (?:задачи|заявки)/);
  assert.match(renderer, /renderTaskInfoField\("Родительский объект", parentObjectHtml/);
  assert.match(renderer, /renderTaskInfoField\("Комментарий при постановке задачи"/);
  assert.match(renderer, /renderTaskInfoField\("Номер заявки", applicationNumber\)/);
  assert.doesNotMatch(renderer, /Статус заявки/);
  assert.match(renderer, /renderTaskInfoField\("Инициатор заявки"/);
  assert.match(renderer, /renderTaskInfoField\("Сегмент инициатора заявки"/);
  assert.match(renderer, /renderTaskInfoField\("Суть обращения \/ комментарий заявки"/);
  assert.doesNotMatch(renderer, /task-main-info-panel|task-application-compact-context|task-main-origin-row/);
  assert.equal((renderer.match(/renderTaskInfoField\("Комментарий при постановке задачи"/g) || []).length, 1);
  const tiles = latestRuleWith(".task-card-compact .task-parameters-tiles", "gap");
  assert.match(tiles, /grid-template-columns:\s*repeat\(8,\s*minmax\(0,\s*1fr\)\)/);
});

test("blue accent stripes appear only over task collateral and inspection sections", () => {
  const inspectionStart = app.indexOf("function renderTaskMainInspectionContactsGroup(task, collateral)");
  const inspectionEnd = app.indexOf("\nfunction renderTaskMainContactPersonsBlock", inspectionStart);
  const inspectionRenderer = app.slice(inspectionStart, inspectionEnd);
  assert.match(inspectionRenderer, /task-main-inspection-contacts-group/);

  const emptyCollateral = app.slice(app.indexOf("function renderTaskCollateralContext(task, collaterals, activeCollateral)"), app.indexOf("function renderTaskCollateralObjectsInfo", app.indexOf("function renderTaskCollateralContext(task, collaterals, activeCollateral)")));
  assert.match(emptyCollateral, /sourceTask:\s*task/);
  assert.match(emptyCollateral, /headerActions:\s*renderTaskCollateralActions/);
  const collateralRenderer = app.slice(app.indexOf("function renderTaskCollateralObjectsInfo(task, collaterals, activeCollateral, options = {})"), app.indexOf("\nfunction getLatestCollateralEvaluation", app.indexOf("function renderTaskCollateralObjectsInfo(task, collaterals, activeCollateral, options = {})")));
  assert.match(collateralRenderer, /options\.sourceTask \? "task-main-section-stripe" : ""/);

  assert.match(styles, /\.task-main-section-stripe,\s*\.task-tab-main \.task-main-inspection-contacts-group\s*\{[^}]*position:\s*relative;/s);
  const stripe = styles.match(/\.task-main-section-stripe::before,\s*\.task-tab-main \.task-main-inspection-contacts-group::before\s*\{([^}]*)\}/s)?.[1] || "";
  assert.notEqual(stripe, "", "Missing accent stripe styles");
  assert.match(stripe, /height:\s*3px;/);
  assert.match(stripe, /background:\s*var\(--accent\);/);
  assert.match(stripe, /pointer-events:\s*none;/);
  assert.doesNotMatch(stripe, /overflow/);
  const collateralOverflowRule = styles.match(/\.task-collateral-info\.table-panel,[\s\S]*?\n\}/)?.[0] || "";
  assert.match(collateralOverflowRule, /overflow-x:\s*hidden;/);
  assert.doesNotMatch(collateralOverflowRule, /overflow-x:\s*auto;/);
});

test("collateral stripe is rendered for task cards with zero or many objects, but not application context", () => {
  const contextStart = app.indexOf("function renderTaskCollateralContext(task, collaterals, activeCollateral)");
  const contextEnd = app.indexOf("\nfunction getLatestCollateralEvaluation", contextStart);
  const rendererSource = app.slice(contextStart, contextEnd);
  const context = {
    escapeHtml: (value) => String(value ?? ""),
    getVisibleRegistryColumns: (columns) => columns,
    renderRegistryColumnSettings: () => "",
    isTaskCollateralExcluded: () => false,
    isTaskCollateralExcludedFromActiveWork: () => false,
    canMarkTaskCollateralExcluded: () => false,
    canSetApplicationCollateralExclusion: () => false,
    getCollateralObjectIdentifier: (item) => item?.profileIdentifier || item?.id || "",
    buildTaskCollateralGroups: () => [],
    isTaskCollateralGroupExpanded: () => false,
    renderTaskCollateralGroupedRows: () => "<tr></tr>",
    uniqueItems: (items) => [...new Set(items)],
    getCollateral: (id) => ({ id, pledgeValue: 0 }),
    getLatestCollateralEvaluation: () => ({}),
    formatMoney: String,
    pluralize: () => "объект"
  };
  runInNewContext(
    `${rendererSource}
     globalThis.renderTaskContext = renderTaskCollateralContext;
     globalThis.renderCollateralPanel = renderTaskCollateralObjectsInfo;`,
    context
  );

  const emptyTaskPanel = context.renderTaskContext({ id: "task-1" }, [], null);
  const populatedTaskPanel = context.renderTaskContext({ id: "task-1" }, [{ id: "COL-1" }], { id: "COL-1" });
  const applicationPanel = context.renderCollateralPanel(
    { id: "draft-1" },
    [{ id: "COL-1" }],
    { id: "COL-1" },
    { selectable: false }
  );

  assert.match(emptyTaskPanel, /task-collateral-panel[^\"]*task-main-section-stripe/);
  assert.match(emptyTaskPanel, /В задаче пока нет связанных объектов залога/);
  assert.doesNotMatch(emptyTaskPanel, /Выберите существующий объект залога/);
  assert.match(populatedTaskPanel, /task-collateral-info task-main-section-stripe/);
  assert.match(populatedTaskPanel, /<div class="task-collateral-total-summary"><span>Всего: 1 объект<\/span><span>Общая залоговая стоимость:/);
  const columnWidths = [...populatedTaskPanel.matchAll(/<col data-task-collateral-column="[^"]+" style="width:([\d.]+)%">/g)]
    .map((match) => Number(match[1]));
  assert.ok(columnWidths.length >= 12, "all visible collateral columns receive a width");
  assert.ok(Math.abs(columnWidths.reduce((sum, width) => sum + width, 0) - 100) < 0.01, "column widths fit the available table width");
  assert.doesNotMatch(populatedTaskPanel, /<table style="min-width:/);
  assert.equal((populatedTaskPanel.match(/1 объект/g) || []).length, 1, "collateral count should only appear once");
  const titleIndex = populatedTaskPanel.indexOf('<div class="panel-title">');
  const summaryIndex = populatedTaskPanel.indexOf('class="task-collateral-total-summary"');
  const tableIndex = populatedTaskPanel.indexOf('class="table-wrap compact-table task-collateral-table-wrap');
  assert.ok(summaryIndex > titleIndex && summaryIndex < tableIndex, "summary should be in the title row before the table");
  assert.match(styles, /\.task-collateral-total-summary\s*\{[^}]*font-size:\s*12px;[^}]*font-weight:\s*400;/s);
  assert.match(styles, /\.task-collateral-total-summary\s*\{[^}]*color:\s*var\(--text\);/s);
  assert.doesNotMatch(populatedTaskPanel, /task-collateral-total-summary[^<]*<strong>/);
  assert.doesNotMatch(applicationPanel, /task-main-section-stripe/);
  assert.equal((applicationPanel.match(/1 объект/g) || []).length, 1, "read-only count should not duplicate the summary");
});
