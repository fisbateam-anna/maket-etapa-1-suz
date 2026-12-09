import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const stylesSource = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function sourceBlock(startMarker, endMarker) {
  const start = appSource.indexOf(startMarker);
  const end = appSource.indexOf(endMarker, start);
  assert.notEqual(start, -1, `Missing source start: ${startMarker}`);
  assert.notEqual(end, -1, `Missing source end: ${endMarker}`);
  return appSource.slice(start, end);
}

test("application parameters expose new-credit, problem debt and verifier fields", () => {
  const renderer = sourceBlock("function renderApplicationCreate(query, options = {})", "\nfunction renderTaskCreate(query)");
  const builder = sourceBlock("function buildApplicationFromForm(status, existingApplication = null)", "\nfunction saveApplicationCard(applicationId)");
  assert.match(appSource, /"Проблемный актив"/);
  assert.match(renderer, /data-new-task-field="newCredit"/);
  assert.match(renderer, /state\.newTask\.newCredit \?/);
  assert.match(renderer, /Программа кредитования/);
  assert.match(renderer, /Сумма кредита/);
  assert.match(renderer, /Валюта кредита/);
  assert.match(renderer, /Срок кредита, мес/);
  assert.match(renderer, /state\.newTask\.applicationPurpose === "Проблемный актив"/);
  assert.match(renderer, /Размер общей задолженности/);
  assert.match(renderer, /Верификатор<input id="newTaskVerifier"[^>]*readonly aria-readonly="true"/);
  assert.doesNotMatch(renderer, /newTaskVerifier<select|data-new-task-field="verifier"/);
  for (const field of ["newCredit", "creditProgram", "creditAmount", "creditCurrency", "creditTermMonths", "totalDebt", "verifier"]) {
    assert.match(builder, new RegExp(`${field}(?:\\s|:|,)`));
  }
  assert.doesNotMatch(appSource, /getApplicationVerifierOptions/);
});

test("task parameters use fixed field rows and task cards have a separate contracts tab", () => {
  const mainInfo = sourceBlock("function renderTaskMainInfo(task, collaterals = getTaskCollaterals(task))", "\nfunction getTaskApplicationDealRows");
  const tabs = sourceBlock("function getTaskCardTabs(task)", "\nfunction getActiveTaskCardTab");
  const routeActions = sourceBlock("function getTaskRouteActionButtons(task)", "\nfunction getTaskEgrnEligibleCollaterals");
  assert.doesNotMatch(mainInfo, /<details|<summary/);
  assert.doesNotMatch(mainInfo, /renderTaskApplicationDeals/);
  assert.match(mainInfo, /task-parameters-composition/);
  assert.match(mainInfo, /task-parameters-tiles/);
  assert.doesNotMatch(mainInfo, /<h[1-6][^>]*>\s*Параметры (?:задачи|заявки)|Источник создания|task-main-info-panel|task-application-compact-context/);
  assert.match(mainInfo, /Статус задачи/);
  assert.match(mainInfo, /badge\(task\.status \|\| "-"\)/);
  assert.match(mainInfo, /renderTaskInfoField\("Номер заявки", applicationNumber\)/);
  assert.doesNotMatch(mainInfo, /Статус заявки/);
  assert.match(mainInfo, /task-parameters-line-1[\s\S]*task-parameters-line-2[\s\S]*task-parameters-line-3/);
  assert.match(mainInfo, /Программа кредитования/);
  assert.doesNotMatch(mainInfo, /Верификатор заявки/);
  assert.match(tabs, /id: "contracts", label: "Договоры и обеспечения"/);
  assert.doesNotMatch(routeActions, /Заказать выписку ЕГРН/);
  const objectTab = sourceBlock("function renderTaskCardTabContent(activeTab, task, collateral, collaterals, activeContracts)", "\nfunction renderTaskMainInspectionContactsGroup");
  assert.match(objectTab, /if \(activeTab === "object"\)[\s\S]*renderTaskEgrnOrderAction\(task\)/);
  assert.doesNotMatch(routeActions, /Разделить задачу|Передать на распределение/);
  assert.match(stylesSource, /\.task-card-compact \.task-parameters-composition\s*\{[^}]*align-items:\s*stretch/);
  assert.match(stylesSource, /\.task-card-compact \.task-parameters-tiles\s*\{[^}]*grid-template-columns:\s*repeat\(8,/);
});

test("credit contracts are filtered to the current client", () => {
  const helper = sourceBlock("function getApplicationClientCreditContracts(", "\nfunction renderApplicationCreditContractOptions");
  const contracts = [
    { id: "C-1", inn: "7700000000", clientName: "ООО Альфа" },
    { id: "C-2", inn: "7800000000", clientName: "ООО Альфа" },
    { id: "C-3", clientName: "ООО Альфа" },
    { id: "C-4", clientName: "ООО Бета" }
  ];
  const context = { state: { data: { contracts } } };
  vm.runInNewContext(`${helper}\nglobalThis.findContracts = getApplicationClientCreditContracts;`, context);
  assert.deepEqual(Array.from(context.findContracts("ООО Альфа", "7700000000"), (item) => item.id), ["C-1", "C-3"]);
  assert.deepEqual(Array.from(context.findContracts("ООО Альфа", ""), (item) => item.id), ["C-1", "C-2", "C-3"]);
});

test("new and edited pledge contracts synchronize back to collateral cards", () => {
  const pledgeHelpers = sourceBlock("function normalizeApplicationPledgeContractLinks(value = [])", "\nfunction normalizeApplicationDealRow");
  const linkKey = sourceBlock("function getApplicationPledgeContractLinkKey(link = {})", "\nfunction normalizeApplicationDealRow");
  const sync = sourceBlock("function syncApplicationPledgeContractsToCollaterals(deals = [])", "\nfunction syncApplicationDealLegacyFields");
  const collateral = {
    id: "COL-1",
    pledgeContracts: [{ number: "ZL-OLD", date: "2026-10-01", linkedContract: "CR-1" }]
  };
  const context = {
    uniqueItems: (values) => [...new Set(values.filter(Boolean))],
    getCollateral: (id) => id === collateral.id ? collateral : null,
    getCollateralPledgeContractEntries: (item) => item.pledgeContracts || []
  };
  vm.runInNewContext(`${linkKey}\n${pledgeHelpers}\n${sync}\nglobalThis.sync = syncApplicationPledgeContractsToCollaterals;`, context);
  context.sync([{ contractId: "CR-1", pledgeContractLinks: [{ number: "ZL-UPDATED", date: "2026-11-02", originNumber: "ZL-OLD", originDate: "2026-10-01", collateralIds: ["COL-1"] }] }]);
  assert.deepEqual(JSON.parse(JSON.stringify(collateral.pledgeContracts)), [
    { number: "ZL-UPDATED", date: "2026-11-02", linkedContract: "CR-1" }
  ]);

  context.sync([{ contractId: "CR-2", pledgeContractLinks: [{ number: "ZL-NEW", date: "2026-11-05", collateralIds: ["COL-1"] }] }]);
  assert.deepEqual(JSON.parse(JSON.stringify(collateral.pledgeContracts[1])), {
    number: "ZL-NEW",
    date: "2026-11-05",
    linkedContract: "CR-2"
  });
});

test("a new pledge agreement can be added to an object without an existing agreement row", () => {
  const linkKey = sourceBlock("function getApplicationPledgeContractLinkKey(link = {})", "\nfunction normalizeApplicationDealRow");
  const links = sourceBlock("function normalizeApplicationPledgeContractLinks(value = [])", "\nfunction normalizeApplicationDealRow");
  const linkSave = sourceBlock("function getApplicationPledgeContractLinksForSave(value, options = [], selectedCollateralIds = [])", "\nfunction getApplicationPledgeContractSelectedKeys");
  const context = {
    uniqueItems: (values) => [...new Set(values.filter(Boolean))]
  };
  vm.runInNewContext(`${linkKey}\n${links}\n${linkSave}\nglobalThis.saveLinks = getApplicationPledgeContractLinksForSave;`, context);
  const savedLinks = context.saveLinks([{ number: "ZL-NEW", date: "2026-11-26", collateralIds: ["COL-1"] }], [], ["COL-1"]);
  assert.deepEqual(JSON.parse(JSON.stringify(savedLinks)), [
    { number: "ZL-NEW", date: "2026-11-26", collateralIds: ["COL-1"] }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(context.saveLinks([{ number: "ZL-NEW", date: "2026-11-26", collateralIds: ["COL-1"] }], [], []))), []);

  const table = sourceBlock("function renderApplicationDealsTable(rows, selectedCollaterals, contractOptions, productOptions, canChangeInclusion = true)", "\nfunction getApplicationPreInspection");
  const tableContext = {
    APPLICATION_DEAL_COLUMNS: ["Продукт", "Номер кредитного договора", "Дата кредитного договора", "Сумма/лимит", "Валюта"],
    getApplicationClientCreditContracts: () => [],
    ensureApplicationClientCreditDealRows: () => {},
    state: { newTask: { dealClientName: "", dealClientInn: "" } },
    createDraftApplicationDeal: () => ({ pledgeContractLinks: [] }),
    getContract: () => null,
    getContractByNumber: () => null,
    getDocumentDateInputValue: (value) => value || "",
    renderApplicationCreditContractOptions: () => "<option></option>",
    renderApplicationDealPledgeContractPicker: (_row, _index, collaterals) => collaterals.length
      ? '<button data-action="open-application-pledge-contract-create">Добавить договор залога</button>'
      : "",
    escapeHtml: (value) => String(value ?? "")
  };
  vm.runInNewContext(`${table}\nglobalThis.renderTable = renderApplicationDealsTable;`, tableContext);
  const html = tableContext.renderTable([], [{ id: "COL-1" }], [], []);
  assert.match(html, /open-application-pledge-contract-create/);
});

test("task collateral contract tab aggregates and de-duplicates rows from all task collaterals", () => {
  const aggregator = sourceBlock("function getTaskCollateralContractRows(collaterals = [])", "\nfunction renderTaskCollateralContractsTab");
  const displayRows = sourceBlock("function getTaskCollateralContractDisplayRows(rows = [])", "\nfunction renderTaskCollateralContractsTab");
  const renderer = sourceBlock("function renderTaskCollateralContractsTab(collaterals = [])", "\nfunction renderCollateralPledgors");
  const rowsByCollateral = {
    "COL-1": [{ product: "Кредит", creditContractNumber: "CR-1", creditContractDate: "2026-01-01", pledgeContractNumber: "ZL-1", pledgeContractDate: "2026-01-02", amount: 100, currency: "RUB" }],
    "COL-2": [
      { product: "Кредит", creditContractNumber: "CR-1", creditContractDate: "2026-01-01", pledgeContractNumber: "ZL-1", pledgeContractDate: "2026-01-02", amount: 100, currency: "RUB" },
      { product: "Кредит", creditContractNumber: "CR-1", creditContractDate: "2026-01-01", pledgeContractNumber: "ZL-1B", pledgeContractDate: "2026-02-02", amount: 90, currency: "RUB" },
      { product: "Кредит", creditContractNumber: "CR-2", creditContractDate: "2026-03-01", pledgeContractNumber: "ZL-2", pledgeContractDate: "2026-03-02", amount: 200, currency: "USD" },
      { product: "Кредит", creditContractNumber: "CR-1", creditContractDate: "2026-01-01", pledgeContractNumber: "ZL-INACTIVE", pledgeContractDate: "2026-04-02", pledgeContractStatus: "Неактивен", amount: 100, currency: "RUB" }
    ]
  };
  const context = {
    APPLICATION_DEAL_COLUMNS: ["Продукт", "Номер кредитного договора", "Дата кредитного договора", "Сумма/лимит", "Валюта"],
    hasExplicitApplicationDealRows: () => false,
    getCollateralContractTableRows: (collateral) => rowsByCollateral[collateral.id] || [],
    escapeHtml: (value) => String(value ?? ""),
    formatDocumentDateCell: (value) => value || "-",
    formatDealLimit: (value) => String(value ?? "-"),
    renderApplicationDealLinkIndicator: (row) => `<input type="checkbox" ${row.includedInApplication ? "checked" : ""} disabled>`
  };
  vm.runInNewContext(`${aggregator}\n${displayRows}\n${renderer}\nglobalThis.getRows = getTaskCollateralContractRows; globalThis.renderTab = renderTaskCollateralContractsTab;`, context);
  const rows = context.getRows([{ id: "COL-1" }, { id: "COL-2" }]);
  assert.equal(rows.length, 3);
  const html = context.renderTab([{ id: "COL-1" }, { id: "COL-2" }]);
  assert.match(html, /CR-1/);
  assert.match(html, /ZL-2/);
  assert.match(html, /ZL-1 от 2026-01-02, ZL-1B от 2026-02-02/);
  assert.doesNotMatch(html, /ZL-INACTIVE/);
  assert.equal((html.match(/<td>CR-1<\/td>/g) || []).length, 1);
  assert.equal((html.match(/<tr>/g) || []).length, 3, "contracts sharing a credit number are grouped despite inconsistent amounts; inactive pledge agreements are omitted");
});

test("task contracts tab shows the application relation as a readonly checkbox", () => {
  const aggregator = sourceBlock("function getTaskCollateralContractRows(collaterals = [])", "\nfunction renderTaskCollateralContractsTab");
  const displayRows = sourceBlock("function getTaskCollateralContractDisplayRows(rows = [])", "\nfunction renderTaskCollateralContractsTab");
  const renderer = sourceBlock("function renderTaskCollateralContractsTab(collaterals = [])", "\nfunction renderCollateralPledgors");
  const rowsByContract = {
    "CR-1": [{ product: "Кредит", creditContractNumber: "CR-1", pledgeContractNumber: "ZL-1", pledgeContractStatus: "Активен", amount: 100, currency: "RUB" }],
    "CR-2": [{ product: "Кредит", creditContractNumber: "CR-2", pledgeContractNumber: "ZL-2", pledgeContractStatus: "Активен", amount: 200, currency: "RUB" }],
    "CR-ID": [{ product: "Кредит", creditContractNumber: "CR-ID", pledgeContractNumber: "", pledgeContractDate: "", pledgeContractStatus: "", amount: 300, currency: "RUB" }]
  };
  const taskDeals = [
    { contractNumber: "CR-1", includedInApplication: true, pledgeContractLinks: [] },
    { contractNumber: "CR-2", includedInApplication: false, pledgeContractLinks: [] },
    { contractId: "CR-ID", includedInApplication: true, pledgeContractLinks: [] }
  ];
  const context = {
    APPLICATION_DEAL_COLUMNS: ["Продукт", "Номер кредитного договора", "Дата кредитного договора", "Сумма/лимит", "Валюта"],
    getTaskApplication: () => ({ deals: taskDeals }),
    getTaskContracts: () => [],
    getTaskApplicationDealRows: (task) => task.applicationDealsSnapshot || taskDeals,
    hasExplicitApplicationDealRows: () => true,
    getCollateralContractTableRows: (collateral) => rowsByContract[collateral.contractNumber] || [],
    normalizeApplicationPledgeContractLinks: (links) => links || [],
    getApplicationDealContract: () => null,
    normalizeCollateralContractProduct: (value) => value,
    getCollateral: () => null,
    escapeHtml: (value) => String(value ?? ""),
    formatDocumentDateCell: (value) => value || "-",
    formatDealLimit: (value) => String(value ?? "-"),
    renderApplicationDealLinkIndicator: (row, mode) => `<input class="application-deal-include-checkbox ${mode === "task" ? "is-readonly" : ""}" type="checkbox" ${row.includedInApplication ? "checked" : ""} disabled>`
  };
  vm.runInNewContext(`${aggregator}\n${displayRows}\n${renderer}\nglobalThis.render = renderTaskCollateralContractsTab;`, context);

  const html = context.render([
    { id: "COL-1", contractNumber: "CR-1" },
    { id: "COL-2", contractNumber: "CR-2" },
    { id: "COL-3", contractNumber: "CR-ID" }
  ], { id: "TSK-1", applicationDealsSnapshot: taskDeals });

  const headers = Array.from(html.matchAll(/<th>(.*?)<\/th>/g), (match) => match[1]);
  assert.deepEqual(headers, ["Продукт", "Номер кредитного договора", "Дата кредитного договора", "Сумма/лимит", "Валюта", "Договоры залога", "Связан с заявкой"]);
  assert.match(html, /CR-1[\s\S]*?class="application-deal-include-checkbox is-readonly" type="checkbox" checked disabled/);
  assert.match(html, /CR-2[\s\S]*?class="application-deal-include-checkbox is-readonly" type="checkbox"\s+disabled/);
  assert.match(html, /CR-ID[\s\S]*?class="application-deal-include-checkbox is-readonly" type="checkbox" checked disabled/);
  assert.match(context.render([], { id: "TSK-1", applicationDealsSnapshot: [] }), /<td colspan="7">/);
});
