import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function sourceBlock(startMarker, endMarker) {
  const start = appSource.indexOf(startMarker);
  const end = appSource.indexOf(endMarker, start);
  assert.notEqual(start, -1, `Missing source marker: ${startMarker}`);
  assert.notEqual(end, -1, `Missing end marker: ${endMarker}`);
  return appSource.slice(start, end);
}

function tableContext(overrides = {}) {
  return {
    APPLICATION_DEAL_COLUMNS: ["Продукт", "Номер кредитного договора", "Дата кредитного договора", "Сумма/лимит", "Валюта"],
    getApplicationClientCreditContracts: () => [],
    ensureApplicationClientCreditDealRows: () => {},
    state: { newTask: { dealClientName: "", dealClientInn: "" } },
    createDraftApplicationDeal: () => ({ pledgeContractLinks: [] }),
    getContract: () => null,
    getContractByNumber: () => null,
    getDocumentDateInputValue: (value) => value || "",
    renderApplicationDealPledgeContractPicker: (_row, index) => `picker-${index}`,
    escapeHtml: (value) => String(value ?? ""),
    ...overrides
  };
}

test("editable application deal table exposes add-row action, read-only table does not", () => {
  const table = sourceBlock("function renderApplicationDealsTable(rows, selectedCollaterals, contractOptions, productOptions, canChangeInclusion = true)", "\nfunction getApplicationPreInspection");
  const context = tableContext();
  vm.runInNewContext(`${table}\nglobalThis.renderTable = renderApplicationDealsTable;`, context);

  const editable = context.renderTable([], [{ id: "COL-1" }], [], [], true);
  const readonly = context.renderTable([], [{ id: "COL-1" }], [], [], false);

  assert.match(editable, /data-action="add-application-deal">Добавить строку/);
  assert.doesNotMatch(readonly, /data-action="add-application-deal"/);
});

test("manually added empty row remains visible beside existing deals and is not consumed by client deal hydration", () => {
  const create = sourceBlock("function createDraftApplicationDeal(overrides = {})", "\nfunction createDraftApplicationDealFromContract");
  const ensure = sourceBlock("function ensureApplicationClientCreditDealRows(rows, clientName, clientInn)", "\nfunction getApplicationDealRows");
  const add = sourceBlock("function addApplicationDealRow()", "\nfunction removeApplicationDealRow");
  const table = sourceBlock("function renderApplicationDealsTable(rows, selectedCollaterals, contractOptions, productOptions, canChangeInclusion = true)", "\nfunction getApplicationPreInspection");
  const contract = { id: "CR-1", number: "CR-001", clientName: "Клиент", inn: "7700000001" };
  const context = tableContext({
    Date,
    Math,
    Object,
    state: { newTask: { applicationDeals: [], dealClientName: "Клиент", dealClientInn: "7700000001" } },
    getApplicationClientCreditContracts: () => [contract],
    normalizeApplicationDealRow: (row) => row,
    normalizeApplicationDealProduct: (value) => value || "",
    uniqueItems: (items) => [...new Set(items)],
    normalizeApplicationPledgeContractLinks: (items = []) => items,
    getContract: (id) => id === contract.id ? contract : null,
    getContractByNumber: (number) => number === contract.number ? contract : null,
    syncApplicationDealLegacyFields: () => {}
  });
  context.getDraftApplicationDeals = () => context.state.newTask.applicationDeals;
  vm.runInNewContext(`${create}\n${ensure}\n${add}\n${table}\nglobalThis.ensure = ensureApplicationClientCreditDealRows; globalThis.add = addApplicationDealRow; globalThis.renderTable = renderApplicationDealsTable;`, context);

  context.add();
  assert.equal(context.state.newTask.applicationDeals[0].isManualDraftRow, true);
  context.ensure(context.state.newTask.applicationDeals, "Клиент", "7700000001");
  assert.equal(context.state.newTask.applicationDeals.length, 2);
  assert.equal(context.state.newTask.applicationDeals[0].isManualDraftRow, true);

  const html = context.renderTable(context.state.newTask.applicationDeals, [{ id: "COL-1" }], [], [], true);
  assert.match(html, /picker-0/);
  assert.match(html, /picker-1/);
});

test("saving filters an untouched manual draft row and preserves a row containing a pledge agreement", () => {
  const normalizeRow = sourceBlock("function normalizeApplicationDealRow(row = {}, index = 0)", "\nfunction getApplicationDealRows");
  const save = sourceBlock("function normalizeApplicationDealsForSave(rows, clientName, clientInn, pledgeContractOptions, selectedCollateralIds = [])", "\nfunction stripApplicationPledgeContractOrigins");
  const context = {
    getContract: () => null,
    getContractByNumber: () => null,
    parseNumericInput: (value) => Number(value) || 0,
    normalizeApplicationPledgeContractLinks: (links = []) => links,
    getDealContractDate: (row) => row.contractDate || "",
    normalizeApplicationDealProduct: (value) => value || "",
    uniqueItems: (values) => [...new Set(values.filter(Boolean))],
    parseListValue: () => [],
    getApplicationClientCreditContracts: () => [],
    getApplicationPledgeContractLinksForSave: (links = []) => links
  };
  vm.runInNewContext(`${normalizeRow}\n${save}\nglobalThis.saveDeals = normalizeApplicationDealsForSave;`, context);

  const saved = context.saveDeals([
    { isManualDraftRow: true, pledgeContractLinks: [] },
    { isManualDraftRow: true, pledgeContractLinks: [{ number: "ZL-1", date: "2026-11-01", collateralIds: ["COL-1"] }] }
  ], "Клиент", "7700000001", [], ["COL-1"]);

  assert.equal(saved.length, 1);
  assert.equal(saved[0].isManualDraftRow, undefined);
  assert.equal(saved[0].pledgeContractLinks[0].number, "ZL-1");
});
