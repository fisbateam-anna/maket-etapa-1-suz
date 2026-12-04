import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const stylesSource = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

function sourceBlock(start, end) {
  const startIndex = appSource.indexOf(start);
  const endIndex = appSource.indexOf(end, startIndex);
  assert.notEqual(startIndex, -1, `Missing source start: ${start}`);
  assert.notEqual(endIndex, -1, `Missing source end: ${end}`);
  return appSource.slice(startIndex, endIndex);
}

function json(value) {
  return JSON.parse(JSON.stringify(value));
}

const uniqueItems = (items) => [...new Set(items.filter(Boolean))];
const contracts = [
  { id: "C-1", number: "KM-001", product: "Кредит" },
  { id: "C-2", number: "KM-002", product: "Лизинг" },
  { id: "C-3", number: "KM-003", product: "Кредит" }
];
const getContract = (id) => contracts.find((contract) => contract.id === id) || null;
const getContractByNumber = (number) => contracts.find((contract) => contract.number === number) || null;

test("legacy deal rows default to included, while newly created rows default to excluded", () => {
  const normalize = sourceBlock("function normalizeApplicationDealRow(row = {}, index = 0)", "\nfunction getApplicationDealRows");
  const create = sourceBlock("function createDraftApplicationDeal(overrides = {})", "\nfunction createDraftApplicationDealFromContract");
  const context = {
    getContract,
    getContractByNumber,
    parseNumericInput: (value) => Number(value) || 0,
    getDealContractDate: (row, contract) => row.contractDate || contract?.startDate || "",
    normalizeApplicationDealProduct: (value) => value || "",
    normalizeApplicationPledgeContractLinks: (value) => value || [],
    uniqueItems,
    parseListValue: (value) => Array.isArray(value) ? value : [],
    isTruthyFlag: (value) => value === true || value === "true"
  };
  vm.runInNewContext(`${normalize}\n${create}\nglobalThis.normalize = normalizeApplicationDealRow; globalThis.create = createDraftApplicationDeal;`, context);

  assert.equal(context.normalize({ contractId: "C-1" }).includedInApplication, true);
  assert.equal(context.normalize({ contractId: "C-2", includedInApplication: false }).includedInApplication, false);
  assert.equal(context.create({ contractId: "C-3" }).includedInApplication, false);
});

test("application contract context retains unchecked deal rows and ignores stale legacy contract fields", () => {
  const helpers = sourceBlock("function hasExplicitApplicationDealRows(application)", "\nfunction getApplicationCreatedDate");
  const application = {
    deals: [
      { contractId: "C-1", contractNumber: "KM-001", includedInApplication: true },
      { contractId: "C-2", contractNumber: "KM-002", includedInApplication: false }
    ],
    contractId: "C-3",
    contractIds: ["C-2", "C-3"],
    contractNumber: "KM-003"
  };
  const context = {
    getApplicationDealRows: (app) => app.deals,
    getContract,
    getContractByNumber,
    uniqueItems,
    getApplicationTasks: () => []
  };
  vm.runInNewContext(`${helpers}\nglobalThis.getContracts = getApplicationContracts;`, context);

  assert.deepEqual(json(context.getContracts(application)), [contracts[0], contracts[1]]);
});

test("application editor adds every current client contract and preserves relation flags", () => {
  const rowsSource = sourceBlock("function ensureApplicationClientCreditDealRows", "\nfunction getApplicationDealText");
  const context = {
    hasExplicitApplicationDealRows: (application) => Array.isArray(application?.deals)
      && (application.deals.length > 0 || application.dealScopeExplicit === true),
    getApplicationClientCreditContracts: () => contracts,
    normalizeApplicationDealRow: (row, index) => ({ id: row.id || `deal-${index + 1}`, ...row }),
    getContract,
    getContractByNumber,
    parseListValue: (value) => String(value || "").split(",").filter(Boolean),
    getCollateral: () => null
  };
  vm.runInNewContext(`${rowsSource}\nglobalThis.getRows = getApplicationDealRows;`, context);
  const application = {
    clientName: "Клиент",
    participantInn: "123",
    dealScopeExplicit: true,
    deals: [{ contractId: "C-1", includedInApplication: true }]
  };

  const rows = json(context.getRows(application));
  assert.deepEqual(rows.map((row) => [row.contractId, row.includedInApplication]), [
    ["C-1", true],
    ["C-2", false],
    ["C-3", false]
  ]);
});

test("new task snapshots all deals and trims pledge links to its collateral set", () => {
  const helpers = sourceBlock("function createTaskApplicationDealsSnapshot(application, collaterals = [])", "\nfunction getApplicationContracts");
  const context = {
    hasExplicitApplicationDealRows: (application) => Array.isArray(application?.deals) && application.deals.length > 0,
    getApplicationDealRows: (application) => application.deals,
    normalizeApplicationPledgeContractLinks: (links) => links || []
  };
  vm.runInNewContext(`${helpers}\nglobalThis.snapshot = createTaskApplicationDealsSnapshot;`, context);
  const application = {
    deals: [
      { contractId: "C-1", includedInApplication: true, pledgeContractLinks: [
        { number: "PL-1", date: "2026-11-01", collateralIds: ["COL-1", "COL-2"] }
      ] },
      { contractId: "C-2", includedInApplication: false }
    ]
  };

  assert.deepEqual(json(context.snapshot(application, [{ id: "COL-1" }])), [
    {
      contractId: "C-1",
      includedInApplication: true,
      pledgeContractLinks: [{ number: "PL-1", date: "2026-11-01", collateralIds: ["COL-1"] }],
      collateralIds: []
    },
    { contractId: "C-2", includedInApplication: false, pledgeContractLinks: [], collateralIds: [] }
  ]);
  assert.deepEqual(json(context.snapshot({ deals: [{ contractId: "C-1", includedInApplication: false }] }, [{ id: "COL-1" }])).map((row) => row.includedInApplication), [false]);
});

test("a task snapshot with no collateral scope includes no pledge agreements", () => {
  const helpers = sourceBlock("function createTaskApplicationDealsSnapshot(application, collaterals = [])", "\nfunction getApplicationContracts");
  const context = {
    hasExplicitApplicationDealRows: (application) => Array.isArray(application?.deals) && application.deals.length > 0,
    getApplicationDealRows: (application) => application.deals,
    normalizeApplicationPledgeContractLinks: (links) => links || []
  };
  vm.runInNewContext(`${helpers}\nglobalThis.snapshot = createTaskApplicationDealsSnapshot;`, context);
  const snapshot = json(context.snapshot({ deals: [{
    contractId: "C-1",
    includedInApplication: false,
    collateralIds: ["COL-1"],
    pledgeContractLinks: [{ number: "PL-1", date: "2026-11-01", collateralIds: ["COL-1"] }]
  }] }, []));

  assert.deepEqual(snapshot, [{
    contractId: "C-1",
    includedInApplication: false,
    collateralIds: [],
    pledgeContractLinks: []
  }]);
});

test("an explicitly empty deal scope stays empty in the application and task contract context", () => {
  const dealHelpers = sourceBlock("function hasExplicitApplicationDealRows(application)", "\nfunction getApplicationCreatedDate");
  const dealRows = sourceBlock("function ensureApplicationClientCreditDealRows", "\nfunction getApplicationDealText");
  const taskContracts = sourceBlock("function getTaskContracts(task, collaterals = getTaskCollaterals(task))", "\nfunction getTaskActiveContracts");
  const application = {
    deals: [],
    dealScopeExplicit: true,
    contractId: "C-1",
    contractIds: ["C-1"],
    contractNumber: "KM-001"
  };
  const context = {
    getContract,
    getContractByNumber,
    getTaskApplication: () => application,
    getApplicationTasks: () => [],
    getTaskApplicationDealScopeRows: (task) => Array.isArray(task.applicationDealsSnapshot) ? task.applicationDealsSnapshot : [],
    normalizeApplicationDealRow: (row) => ({ ...row }),
    parseListValue: (value) => String(value || "").split(",").filter(Boolean),
    getApplicationClientCreditContracts: () => [],
    getCollateral: () => null,
    uniqueItems
  };
  vm.runInNewContext(`${dealHelpers}\n${dealRows}\n${taskContracts}\nglobalThis.hasExplicit = hasExplicitApplicationDealRows; globalThis.getRows = getApplicationDealRows; globalThis.getContracts = getApplicationContracts; globalThis.snapshot = createTaskApplicationDealsSnapshot; globalThis.getTaskContracts = getTaskContracts;`, context);

  assert.equal(context.hasExplicit(application), true);
  assert.deepEqual(json(context.getRows(application)), []);
  assert.deepEqual(json(context.getContracts(application)), []);
  assert.deepEqual(json(context.snapshot(application, [{ id: "COL-1" }])), []);
  assert.deepEqual(json(context.getTaskContracts({
    applicationDealsSnapshot: [],
    contractId: "C-1",
    contractNumber: "KM-001"
  }, [{ id: "COL-1", contractIds: ["C-1"] }])), []);
  assert.deepEqual(json(context.getTaskContracts({
    contractId: "C-1",
    contractNumber: "KM-001"
  }, [{ id: "COL-1", contractIds: ["C-1"] }])), []);

  const legacyApplication = { deals: [], contractIds: ["C-1"] };
  assert.equal(context.hasExplicit(legacyApplication), false);
  assert.equal(context.getRows(legacyApplication)[0].contractId, "C-1");
});

test("startup enrichment does not restore a legacy task or collateral contract into an explicit empty scope", () => {
  const enrich = sourceBlock("function enrichTaskApplications(data)", "\nfunction ensureApplicationsHaveInitialTasks");
  const updateLinks = sourceBlock("function updateDataApplicationLinks(application, task, contract, collaterals)", "\nfunction sanitizeMvp1Integration");
  const application = {
    id: "APP-1",
    number: "app-1126-001",
    createdAt: "2026-11-01T10:00:00",
    collateralIds: ["COL-1"],
    deals: [],
    dealScopeExplicit: true,
    contractId: "C-1",
    contractIds: ["C-1"],
    contractNumber: "KM-001",
    clientName: "Клиент",
    participantName: "Клиент",
    participantInn: "123"
  };
  const task = {
    id: "tsk-1",
    applicationId: "APP-1",
    collateralIds: ["COL-1"],
    contractId: "C-1",
    contractNumber: "KM-001",
    dealClientName: "Клиент",
    dealClientInn: "123",
    dealProduct: "Кредит",
    dealLimit: 100,
    dealCurrency: "RUB"
  };
  const collateral = { id: "COL-1", contractIds: ["C-1"], clientId: "123", clientName: "Клиент" };
  const context = {
    getDataTaskCollaterals: (_data, item) => item.collateralIds.includes(collateral.id) ? [collateral] : [],
    findDataContract: (_data, idOrNumber) => contracts.find((item) => item.id === idOrNumber || item.number === idOrNumber) || null,
    findDataApplication: (data, idOrNumber) => data.applications.find((item) => item.id === idOrNumber || item.number === idOrNumber) || null,
    findDataApplicationByCollaterals: () => null,
    findDataApplicationByContract: () => null,
    ensureDataApplicationForTask: () => { throw new Error("Should not create a replacement application"); },
    hasExplicitApplicationDealRows: (app) => Array.isArray(app?.deals) && (app.deals.length > 0 || app.dealScopeExplicit === true),
    getIncludedApplicationDealRows: (app) => app.deals.filter((row) => row.includedInApplication !== false),
    uniqueItems,
    getTaskCreatedDateTime: () => "2026-11-01T10:00:00",
    normalizeApplicationDealProduct: (value) => value || "",
    normalizeApplicationDealProducts: (values) => uniqueItems(values),
    getDataApplicationInitiatorSegment: () => "МСБ"
  };
  vm.runInNewContext(`${updateLinks}\n${enrich}\nglobalThis.enrich = enrichTaskApplications;`, context);

  const result = context.enrich({ applications: [application], tasks: [task], collaterals: [collateral], contracts });

  assert.equal(result.tasks[0].contractId, "");
  assert.equal(result.tasks[0].contractNumber, "");
  assert.equal(result.tasks[0].dealClientName, "");
  assert.equal(result.tasks[0].dealProduct, "");
  assert.equal(result.tasks[0].dealLimit, "");
  assert.equal(result.tasks[0].dealCurrency, "");
  assert.deepEqual(json(application.contractIds), []);
  assert.equal(application.contractId, "");
  assert.equal(application.contractNumber, "");
});

test("task registry cell and search do not expose stale contract fields for explicit empty scope", () => {
  const scope = sourceBlock("function hasExplicitTaskDealScope(task", "\nfunction getTaskActiveContracts");
  const cell = sourceBlock("function renderTaskRegistryContractCell(task, contracts)", "\nfunction renderContractNumberList");
  const search = sourceBlock("function getTaskRegistryContractSearch(task, contracts)", "\nfunction getTaskRegistryClientSearch");
  const context = {
    getTaskApplication: () => ({ deals: [], dealScopeExplicit: true }),
    hasExplicitApplicationDealRows: (app) => Array.isArray(app?.deals) && (app.deals.length > 0 || app.dealScopeExplicit === true),
    getContract: (id) => getContract(id),
    renderContractNumberList: (rows, fallback) => JSON.stringify({ rows, fallback }),
    uniqueItems
  };
  vm.runInNewContext(`${scope}\n${cell}\n${search}\nglobalThis.renderCell = renderTaskRegistryContractCell; globalThis.search = getTaskRegistryContractSearch;`, context);
  const task = { applicationDealsSnapshot: [], contractId: "C-1", contractNumber: "KM-001" };

  assert.equal(context.renderCell(task, []), JSON.stringify({ rows: [], fallback: "" }));
  assert.equal(context.search(task, []), "");
});

test("task contract context includes linked and unlinked application deals without legacy fallbacks", () => {
  const block = sourceBlock("function getTaskContracts(task, collaterals = getTaskCollaterals(task))", "\nfunction getTaskActiveContracts");
  const scope = sourceBlock("function getTaskApplicationDealScopeRows(task, application = getTaskApplication(task))", "\nfunction createTaskApplicationDealsSnapshot");
  const application = { deals: [{ contractId: "C-1", includedInApplication: true }], contractIds: ["C-2"], contractId: "C-3" };
  const task = {
    applicationId: "APP-1",
    contractId: "C-2",
    contractNumber: "KM-002",
    applicationDealsSnapshot: [
      { contractId: "C-1", includedInApplication: true },
      { contractId: "C-2", includedInApplication: false }
    ]
  };
  const context = {
    getTaskApplication: () => application,
    hasExplicitApplicationDealRows: (app) => Array.isArray(app?.deals) && app.deals.length > 0,
    normalizeApplicationDealRow: (row) => ({ ...row }),
    getContractByNumber,
    getContract,
    uniqueItems,
    getApplicationDealRows: (app) => app.deals,
    parseListValue: (value) => String(value || "").split(",").filter(Boolean),
    getTaskCollaterals: () => [{ id: "COL-1", contractIds: ["C-2", "C-3"] }]
  };
  vm.runInNewContext(`${scope}\n${block}\nglobalThis.getContracts = getTaskContracts;`, context);

  assert.deepEqual(json(context.getContracts(task, [{ id: "COL-1", contractIds: ["C-2", "C-3"] }])), [contracts[0], contracts[1]]);
});

test("task snapshot retains historical rows and reflects the current application-link marker", () => {
  const block = sourceBlock("function getTaskApplicationDealScopeRows(task, application = getTaskApplication(task))", "\nfunction createTaskApplicationDealsSnapshot");
  const context = {
    normalizeApplicationDealRow: (row) => ({ ...row }),
    getApplicationDealRows: (application) => application.deals,
    getContract,
    getContractByNumber
  };
  vm.runInNewContext(`${block}\nglobalThis.scope = getTaskApplicationDealScopeRows;`, context);
  const task = { applicationDealsSnapshot: [
    { contractId: "C-1", includedInApplication: true },
    { contractId: "C-2", includedInApplication: false }
  ] };
  const application = { deals: [{ contractId: "C-2", includedInApplication: true }] };

  assert.deepEqual(json(context.scope(task, application)), [
    { contractId: "C-1", includedInApplication: true },
    { contractId: "C-2", includedInApplication: true }
  ]);
});

test("application save normalization preserves checked and unchecked contract choices", () => {
  const normalize = sourceBlock("function normalizeApplicationDealsForSave(rows, clientName, clientInn, pledgeContractOptions, selectedCollateralIds = [])", "\nfunction stripApplicationPledgeContractOrigins");
  const context = {
    getApplicationClientCreditContracts: () => contracts,
    normalizeApplicationDealRow: (row) => ({ ...row }),
    parseNumericInput: (value) => Number(value) || 0,
    getApplicationPledgeContractLinksForSave: (links) => links || []
  };
  vm.runInNewContext(`${normalize}\nglobalThis.normalizeForSave = normalizeApplicationDealsForSave;`, context);

  const rows = context.normalizeForSave([
    { id: "deal-1", contractId: "C-1", includedInApplication: true },
    { id: "deal-2", contractId: "C-2", includedInApplication: false }
  ], "Клиент", "123", [], []);

  assert.deepEqual(json(rows.map((row) => [row.contractId, row.includedInApplication])), [
    ["C-1", true],
    ["C-2", false]
  ]);
});

test("verifier contract selection persists immediately and refreshes application aggregates", () => {
  const block = sourceBlock("function persistVerifierApplicationDealSelection(application, row, previousValue)", "\nfunction updateApplicationDealField");
  const application = { deals: [
    { id: "deal-1", contractId: "C-1", contractNumber: "KM-001", product: "Кредит", limit: 100, currency: "RUB", includedInApplication: true },
    { id: "deal-2", contractId: "C-2", contractNumber: "KM-002", product: "Лизинг", limit: 250, currency: "RUB", includedInApplication: true }
  ] };
  const state = { newTask: {
    selectedCollateralIds: ["COL-1"],
    dealClientName: "Клиент",
    dealClientInn: "123",
    applicationDeals: application.deals.map((row) => ({ ...row, includedInApplication: row.contractId !== "C-2" }))
  } };
  const collateral = { id: "COL-1", pledgeContracts: [{ number: "PL-1", date: "2026-11-01" }] };
  const history = [];
  const context = {
    state,
    uniqueItems,
    getCollateral: () => collateral,
    getApplicationPledgeContractOptions: () => [],
    normalizeApplicationDealsForSave: (rows) => rows.map((row) => ({ ...row })),
    getDraftApplicationDeals: () => state.newTask.applicationDeals,
    getApplicationClientName: () => "Клиент",
    getApplicationInn: () => "123",
    getContract,
    stripApplicationPledgeContractOrigins: (rows) => rows.map((row) => ({ ...row })),
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    parseNumericInput: (value) => Number(value) || 0,
    addApplicationHistoryEvent: (_application, event) => history.push(event)
  };
  vm.runInNewContext(`${block}\nglobalThis.persistSelection = persistVerifierApplicationDealSelection;`, context);

  const persisted = context.persistSelection(application, state.newTask.applicationDeals[1], true);

  assert.equal(persisted, true);
  assert.deepEqual(json(application.contractIds), ["C-1", "C-2"]);
  assert.equal(application.contractNumber, "KM-001, KM-002");
  assert.equal(application.product, "Кредит");
  assert.equal(application.limit, 350);
  assert.equal(application.deals[1].includedInApplication, false);
  assert.equal(application.dealScopeExplicit, true);
  assert.deepEqual(json(collateral.pledgeContracts), [{ number: "PL-1", date: "2026-11-01" }]);
  assert.equal(history[0].action, "Изменение договорного состава заявки");
});

test("application create and save paths persist an explicit deal-scope marker", () => {
  const builder = sourceBlock("function buildApplicationFromForm(status, existingApplication = null)", "\nfunction saveApplicationCard(applicationId)");
  const save = sourceBlock("function saveApplicationCard(applicationId)", "\nfunction submitNewTask()");

  assert.match(builder, /dealScopeExplicit:\s*true/);
  assert.match(save, /dealScopeExplicit:\s*true/);
});

test("task table shows every deal, its relation marker, and only pledge contracts for task objects", () => {
  const block = sourceBlock("function getTaskApplicationDealRows(task, application, taskContracts = [], taskCollaterals = [])", "\nfunction renderTaskApplicationDealsTable");
  const normalizeLinks = (links = []) => links.map((link) => ({
    ...link,
    number: String(link.number || ""),
    date: String(link.date || ""),
    collateralIds: link.collateralIds || []
  }));
  const context = {
    hasExplicitApplicationDealRows: (application) => Array.isArray(application?.deals)
      && (application.deals.length > 0 || application.dealScopeExplicit === true),
    normalizeApplicationDealRow: (row) => ({ ...row }),
    normalizeApplicationPledgeContractLinks: normalizeLinks,
    uniqueItems,
    getApplicationDealRows: (application) => application.deals,
    getTaskApplicationDealScopeRows: (task, application) => Array.isArray(task?.applicationDealsSnapshot)
      ? task.applicationDealsSnapshot
      : application.deals
  };
  vm.runInNewContext(`${block}\nglobalThis.taskRows = getTaskApplicationDealRows;`, context);
  const task = { applicationDealsSnapshot: [
    { contractId: "C-1", includedInApplication: true, pledgeContractLinks: [
      { number: "PL-1", date: "2026-11-01", collateralIds: ["COL-1", "COL-2"] }
    ] },
    { contractId: "C-2", includedInApplication: false, pledgeContractLinks: [
      { number: "PL-2", date: "2026-11-02", collateralIds: ["COL-1"] }
    ] }
  ], collateralIds: ["COL-1"] };

  const rows = context.taskRows(task, { deals: [] }, [], [{ id: "COL-1" }]);
  assert.deepEqual(json(rows.map((row) => [row.contractId, row.includedInApplication, row.pledgeContractLinks.map((link) => link.number)])), [
    ["C-1", true, ["PL-1"]],
    ["C-2", false, ["PL-2"]]
  ]);
  assert.deepEqual(json(rows[0].pledgeContractLinks[0].collateralIds), ["COL-1"]);

  const unassignedSnapshotRows = context.taskRows({
    applicationDealsSnapshot: task.applicationDealsSnapshot
  }, { deals: [] }, [], []);
  assert.deepEqual(json(unassignedSnapshotRows.map((row) => [row.contractId, row.pledgeContractLinks])), [
    ["C-1", []],
    ["C-2", []]
  ]);

  const legacyRows = context.taskRows({
    applicationId: "APP-1"
  }, { deals: task.applicationDealsSnapshot }, [], []);
  assert.deepEqual(json(legacyRows.map((row) => [row.contractId, row.pledgeContractLinks])), [
    ["C-1", []],
    ["C-2", []]
  ]);
});

test("application and task deal tables render the application-link marker", () => {
  assert.match(appSource, /<th>Связан с заявкой<\/th>/);
  assert.match(appSource, /Связать кредитный договор/);
  assert.match(appSource, /renderApplicationDealLinkIndicator\(row, "task"\)/);
  assert.match(appSource, /class="application-deal-include-checkbox" type="checkbox"/);
  assert.match(appSource, /data-application-deal-field="includedInApplication"/);
  assert.match(stylesSource, /\.application-deals-table \.application-deal-include-checkbox\s*\{[^}]*width:\s*16px;[^}]*height:\s*16px/s);
});

test("task relation indicators are read-only and show both linked and unlinked states", () => {
  const indicator = sourceBlock("function renderApplicationDealLinkIndicator(row, context = \"task\")", "\nfunction renderTaskApplicationContractsReadOnlyTable");
  const context = {};
  vm.runInNewContext(`${indicator}\nglobalThis.render = renderApplicationDealLinkIndicator;`, context);

  const linked = context.render({ includedInApplication: true });
  const unlinked = context.render({ includedInApplication: false });
  assert.match(linked, /checked disabled/);
  assert.match(linked, /Связан с заявкой/);
  assert.match(unlinked, /type="checkbox"[^>]*disabled/);
  assert.match(unlinked, /Не связан с заявкой/);
});
