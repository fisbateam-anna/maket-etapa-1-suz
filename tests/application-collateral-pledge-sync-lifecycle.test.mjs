import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function sourceBlock(startMarker, endMarker) {
  const start = appSource.indexOf(startMarker);
  const end = appSource.indexOf(endMarker, start);
  assert.notEqual(start, -1, `Missing source start: ${startMarker}`);
  assert.notEqual(end, -1, `Missing source end: ${endMarker}`);
  return appSource.slice(start, end);
}

const pledgeLinkHelpers = sourceBlock("function normalizeApplicationPledgeContractLinks(value = [])", "\nfunction normalizeApplicationDealRow");
const mergeFunction = sourceBlock("function mergeCollateralPledgeContractsIntoDraft(collateralIds = [])", "\nfunction addApplicationDealRow");
const syncFunction = sourceBlock("function syncApplicationPledgeContractsToCollaterals(deals = [])", "\nfunction syncApplicationDealLegacyFields");
const saveLinksFunction = sourceBlock("function getApplicationPledgeContractLinksForSave(value, options = [], selectedCollateralIds = [])", "\nfunction getApplicationPledgeContractSelectedKeys");
const persistenceFunction = sourceBlock("function persistApplicationMutation(mutate)", "\nconst documentRules");

function mergeContext(collaterals, contracts, deals = []) {
  const context = { state: { newTask: { applicationDeals: structuredClone(deals) } } };
  Object.assign(context, {
    uniqueItems: (values) => [...new Set(values.filter(Boolean))],
    getCollateral: (id) => collaterals.find((item) => item.id === id) || null,
    getCollateralPledgeContractEntries: (collateral) => collateral.pledgeContracts || [],
    getDraftApplicationDeals: () => context.state.newTask.applicationDeals,
    getContract: (id) => contracts.find((item) => item.id === id) || null,
    getContractByNumber: (number) => contracts.find((item) => item.number === number) || null,
    getApplicationDealContract: (row) => contracts.find((item) => item.id === row.contractId || item.number === row.contractNumber) || null,
    createDraftApplicationDealFromContract: (contract) => ({
      id: `deal-${contract.id}`,
      contractId: contract.id,
      contractNumber: contract.number,
      currency: contract.currency,
      includedInApplication: false,
      pledgeContractLinks: []
    }),
    createDraftApplicationDeal: (value) => ({
      id: `draft-${collaterals[0]?.id}`,
      contractId: "",
      contractNumber: "",
      currency: value.currency,
      includedInApplication: false,
      pledgeContractLinks: []
    }),
    syncApplicationDealLegacyFields() {}
  });
  return context;
}

test("adding collateral imports its pledge agreements into the matching deal rows without duplicates", () => {
  const collateral = {
    id: "COL-1",
    contractIds: ["C-1", "C-2"],
    pledgeContracts: [
      { number: "ZL-1", date: "2026-10-01", linkedContract: "C-1" },
      { number: "ZL-2", date: "2026-10-02", linkedContract: "CR-2" }
    ]
  };
  const contracts = [
    { id: "C-1", number: "CR-1", currency: "RUB" },
    { id: "C-2", number: "CR-2", currency: "USD" }
  ];
  const context = mergeContext([collateral], contracts, [{ id: "deal-1", contractId: "C-1", contractNumber: "CR-1", pledgeContractLinks: [] }]);
  vm.runInNewContext(`${pledgeLinkHelpers}\n${mergeFunction}\nglobalThis.merge = mergeCollateralPledgeContractsIntoDraft;`, context);

  context.merge(["COL-1"]);
  context.merge(["COL-1"]);

  const rows = context.state.newTask.applicationDeals;
  assert.equal(rows.length, 2);
  const first = rows.find((row) => row.contractId === "C-1");
  const second = rows.find((row) => row.contractId === "C-2");
  assert.deepEqual(JSON.parse(JSON.stringify(first.pledgeContractLinks.map(({ number, date, collateralIds }) => ({ number, date, collateralIds })))), [
    { number: "ZL-1", date: "2026-10-01", collateralIds: ["COL-1"] }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(second.pledgeContractLinks.map(({ number, date, collateralIds }) => ({ number, date, collateralIds })))), [
    { number: "ZL-2", date: "2026-10-02", collateralIds: ["COL-1"] }
  ]);
  assert.equal(second.includedInApplication, false, "importing a pledge agreement must not silently include the credit contract");
});

test("an unresolved explicit credit-contract link is not assigned to a different sole deal row", () => {
  const collateral = {
    id: "COL-1",
    contractIds: ["C-1"],
    pledgeContracts: [{ number: "ZL-2", date: "2026-10-02", linkedContract: "UNKNOWN-CREDIT" }]
  };
  const context = mergeContext([collateral], [{ id: "C-1", number: "CR-1" }], [
    { id: "deal-1", contractId: "C-1", contractNumber: "CR-1", pledgeContractLinks: [] }
  ]);
  vm.runInNewContext(`${pledgeLinkHelpers}\n${mergeFunction}\nglobalThis.merge = mergeCollateralPledgeContractsIntoDraft;`, context);

  context.merge(["COL-1"]);
  context.merge(["COL-1"]);

  assert.equal(context.state.newTask.applicationDeals.length, 2);
  assert.equal(context.state.newTask.applicationDeals[0].pledgeContractLinks.length, 0);
  const unlinkedRows = context.state.newTask.applicationDeals.filter((row) => !row.contractId);
  assert.equal(unlinkedRows.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(unlinkedRows[0].pledgeContractLinks.map((link) => link.number))), ["ZL-2"]);
});

test("editing and adding a pledge agreement updates only the selected collateral and remains idempotent", () => {
  const collaterals = [
    { id: "COL-1", pledgeContracts: [{ number: "ZL-OLD", date: "2026-10-01", linkedContract: "C-1" }] },
    { id: "COL-2", pledgeContracts: [{ number: "ZL-OLD", date: "2026-10-01", linkedContract: "C-1" }] }
  ];
  const context = {
    uniqueItems: (values) => [...new Set(values.filter(Boolean))],
    getCollateral: (id) => collaterals.find((item) => item.id === id) || null,
    getCollateralPledgeContractEntries: (item) => item.pledgeContracts || []
  };
  vm.runInNewContext(`${pledgeLinkHelpers}\n${syncFunction}\nglobalThis.sync = syncApplicationPledgeContractsToCollaterals;`, context);

  const edited = {
    contractId: "C-1",
    pledgeContractLinks: [{
      number: "ZL-UPDATED", date: "2026-11-01", originNumber: "ZL-OLD", originDate: "2026-10-01", collateralIds: ["COL-1"]
    }]
  };
  context.sync([edited]);
  context.sync([edited]);
  assert.deepEqual(JSON.parse(JSON.stringify(collaterals[0].pledgeContracts)), [
    { number: "ZL-UPDATED", date: "2026-11-01", linkedContract: "C-1" }
  ]);
  assert.equal(collaterals[1].pledgeContracts[0].number, "ZL-OLD");

  const added = { contractId: "C-1", pledgeContractLinks: [{ number: "ZL-NEW", date: "2026-11-02", collateralIds: ["COL-1"] }] };
  context.sync([added]);
  context.sync([{ contractId: "C-1", pledgeContractLinks: [{
    number: "ZL-NEW", date: "2026-11-02", originNumber: "ZL-NEW", originDate: "2026-11-02", collateralIds: ["COL-1"]
  }] }]);
  assert.deepEqual(JSON.parse(JSON.stringify(collaterals[0].pledgeContracts)), [
    { number: "ZL-UPDATED", date: "2026-11-01", linkedContract: "C-1" },
    { number: "ZL-NEW", date: "2026-11-02", linkedContract: "C-1" }
  ]);
  assert.equal(collaterals[1].pledgeContracts.length, 1);
});

test("editing a missing date or number retains the source identity and updates the same collateral record", () => {
  const collaterals = [
    { id: "COL-NO-DATE", pledgeContracts: [{ number: "ZL-NO-DATE", date: "", linkedContract: "C-1" }] },
    { id: "COL-NO-NUMBER", pledgeContracts: [{ number: "", date: "2026-10-03", linkedContract: "C-1" }] }
  ];
  const context = {
    uniqueItems: (values) => [...new Set(values.filter(Boolean))],
    getCollateral: (id) => collaterals.find((item) => item.id === id) || null,
    getCollateralPledgeContractEntries: (item) => item.pledgeContracts || []
  };
  vm.runInNewContext(`${pledgeLinkHelpers}\n${saveLinksFunction}\n${syncFunction}\nglobalThis.saveLinks = getApplicationPledgeContractLinksForSave; globalThis.sync = syncApplicationPledgeContractsToCollaterals;`, context);

  const dateEdit = context.saveLinks([{
    number: "ZL-NO-DATE", date: "2026-11-01", originNumber: "ZL-NO-DATE", originDate: "", collateralIds: ["COL-NO-DATE"]
  }], [{ number: "ZL-NO-DATE", date: "", originNumber: "ZL-NO-DATE", originDate: "", collateralIds: ["COL-NO-DATE"] }]);
  const numberEdit = context.saveLinks([{
    number: "ZL-NEW-NUMBER", date: "2026-10-03", originNumber: "", originDate: "2026-10-03", collateralIds: ["COL-NO-NUMBER"]
  }], [{ number: "", date: "2026-10-03", originNumber: "", originDate: "2026-10-03", collateralIds: ["COL-NO-NUMBER"] }]);

  assert.equal(dateEdit.length, 1);
  assert.equal(dateEdit[0].originDate, "");
  assert.equal(numberEdit.length, 1);
  assert.equal(numberEdit[0].originNumber, "");
  context.sync([{ contractId: "C-1", pledgeContractLinks: dateEdit }, { contractId: "C-1", pledgeContractLinks: numberEdit }]);

  assert.deepEqual(JSON.parse(JSON.stringify(collaterals[0].pledgeContracts)), [
    { number: "ZL-NO-DATE", date: "2026-11-01", linkedContract: "C-1" }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(collaterals[1].pledgeContracts)), [
    { number: "ZL-NEW-NUMBER", date: "2026-10-03", linkedContract: "C-1" }
  ]);
});

test("application and collateral mutations roll back together when local persistence fails", () => {
  const state = { data: {
    applications: [{ id: "APP-1", deals: [{ pledgeContractLinks: [] }] }],
    collaterals: [{ id: "COL-1", pledgeContracts: [] }],
    tasks: []
  } };
  const context = {
    state,
    clone: (value) => structuredClone(value),
    persistTaskState: () => false
  };
  vm.runInNewContext(`${persistenceFunction}\nglobalThis.persist = persistApplicationMutation;`, context);

  const result = context.persist(() => {
    state.data.applications[0].deals[0].pledgeContractLinks.push({ number: "ZL-1" });
    state.data.collaterals[0].pledgeContracts.push({ number: "ZL-1" });
  });

  assert.equal(result, false);
  assert.deepEqual(JSON.parse(JSON.stringify(state.data.applications[0].deals[0].pledgeContractLinks)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(state.data.collaterals[0].pledgeContracts)), []);
});
