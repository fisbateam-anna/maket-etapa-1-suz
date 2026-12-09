import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function extractFunction(source, startMarker, endMarker, sandbox) {
  const start = appSource.indexOf(startMarker);
  const end = appSource.indexOf(endMarker, start);
  assert.notEqual(start, -1, `Missing function marker: ${startMarker}`);
  assert.notEqual(end, -1, `Missing end marker: ${endMarker}`);
  vm.runInNewContext(`${appSource.slice(start, end)}\nglobalThis.result = ${sandbox.exportName};`, sandbox.context);
  return sandbox.context.result;
}

function loadProductionPickerHelpers() {
  const configStart = appSource.indexOf("const APPLICATION_COLLATERAL_PICKER_FILTERS = [");
  const configEnd = appSource.indexOf("\nconst MARKET_ANALYSIS_VIEW_MODE", configStart);
  const uniqueStart = appSource.indexOf("function uniqueItems(items)");
  const uniqueEnd = appSource.indexOf("\nfunction parseListValue", uniqueStart);
  const addressStart = appSource.indexOf("function getCollateralRegistryAddress(collateral)");
  const addressEnd = appSource.indexOf("\nfunction getCollateralRegistryColumns", addressStart);
  const matchesStart = appSource.indexOf("function matches(value, filter)");
  const matchesEnd = appSource.indexOf("\nfunction matchesExact", matchesStart);
  for (const [label, start, end] of [
    ["picker filter config", configStart, configEnd],
    ["uniqueItems", uniqueStart, uniqueEnd],
    ["address normalizer", addressStart, addressEnd],
    ["matches", matchesStart, matchesEnd]
  ]) {
    assert.ok(start >= 0 && end > start, `Missing production ${label}`);
  }
  const context = {};
  vm.runInNewContext([
    appSource.slice(configStart, configEnd),
    appSource.slice(uniqueStart, uniqueEnd),
    appSource.slice(addressStart, addressEnd),
    appSource.slice(matchesStart, matchesEnd),
    "globalThis.result = { filters: APPLICATION_COLLATERAL_PICKER_FILTERS, getCollateralRegistryAddress, matches };"
  ].join("\n"), context);
  return context.result;
}

const productionPickerHelpers = loadProductionPickerHelpers();
const filterLabels = productionPickerHelpers.filters;

function createPickerContext(overrides = {}) {
  const { state: stateOverrides = {}, ...helperOverrides } = overrides;
  return {
    COLLATERAL_GROUP_ATTRIBUTE: "Признак группы залога",
    LEGACY_COLLATERAL_GROUP_ATTRIBUTE: "Идентификационный код группы",
    state: {
      modal: { type: "collateralPicker", context: "application", search: "" },
      filters: { collateralPicker: Object.fromEntries(filterLabels.map(([key]) => [key, ""])) },
      newTask: { selectedCollateralIds: [] },
      data: { collaterals: [] },
      ...stateOverrides
    },
    APPLICATION_COLLATERAL_PICKER_FILTERS: filterLabels,
    getCollateralTypeLabel: (item) => item.type,
    getCollateralObjectIdentifier: (item) => item.profileIdentifier || "",
    getCollateralName: (item) => item.name || item.description || item.id,
    getCollateralRegistryAddress: productionPickerHelpers.getCollateralRegistryAddress,
    getCollateralRiskState: () => "Низкий риск",
    riskTone: () => "neutral",
    badge: (value) => String(value),
    formatMoney: (value) => String(value),
    matches: productionPickerHelpers.matches,
    escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;"),
    ...helperOverrides
  };
}

test("application collateral actions require opening the picker and enable editing only for a selected row", () => {
  const context = {
    state: { newTask: { applicationSelectedCollateralId: "" } },
    escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;")
  };
  const renderActions = extractFunction(
    appSource,
    "function renderApplicationCollateralActions(collaterals = [], allowEdit = true, activeCollateral = null, application = null)",
    "\nfunction renderApplicationCollateralObjectsInfo",
    { context, exportName: "renderApplicationCollateralActions" }
  );
  const html = renderActions();
  assert.equal((html.match(/data-action="open-collateral-registry-picker"/g) || []).length, 1);
  assert.match(html, /data-context="application"/);
  assert.match(html, /data-action="edit-application-collateral" data-application-create="true" disabled/);
  assert.doesNotMatch(html, /data-action="open-new-collateral-form"/);
  assert.match(html, /Загрузить объекты из таблицы/);
  context.state.newTask.applicationSelectedCollateralId = "COL-1";
  const selectedHtml = renderActions([{ id: "COL-1", profileIdentifier: "EQ-TEST-1" }]);
  assert.match(selectedHtml, /data-action="edit-application-collateral" data-application-create="true" data-collateral="COL-1"/);
  assert.match(selectedHtml, /Редактировать объект залога/);
  assert.doesNotMatch(selectedHtml, /Активен:|task-active-collateral-badge|EQ-TEST-1/);
  const applicationHtml = renderActions([{ id: "COL-1", profileIdentifier: "EQ-TEST-1" }], true, null, { id: "APP-1" });
  assert.match(applicationHtml, /data-action="edit-application-collateral" data-application="APP-1" data-collateral="COL-1"/);
  const readonlyApplicationHtml = renderActions([{ id: "COL-1", profileIdentifier: "EQ-TEST-1" }], false, null, { id: "APP-1" });
  assert.match(readonlyApplicationHtml, /data-action="edit-application-collateral" data-application="APP-1" data-collateral="COL-1" disabled/);
  assert.match(readonlyApplicationHtml, /Редактировать объект залога/);
});

test("application picker exposes its filters and matching table columns", () => {
  const sample = {
    id: "COL-TEST-1",
    type: "Оборудование",
    profileIdentifier: "EQ-TEST-1",
    name: "Прессовая линия",
    address: "г. Новосибирск, ул. Станционная, д. 1",
    encumbrances: [{ number: "ZL-26/501-1" }],
    clientName: "ООО Завод",
    clientId: "7701234567"
  };
  const context = createPickerContext({ state: { data: { collaterals: [sample] } } });
  const renderPicker = extractFunction(
    appSource,
    "function getCollateralPickerValues(collateral)",
    "\nfunction renderNewCollateralModal",
    { context, exportName: "renderCollateralRegistryPickerModal" }
  );
  const html = renderPicker();
  assert.match(html, /Задайте параметры поиска/);
  assert.doesNotMatch(html, /data-modal-collateral-choice="COL-TEST-1"/);
  assert.doesNotMatch(html, /data-action="open-new-collateral-from-picker"/);
  context.state.filters.collateralPicker.pledgeContractNumber = "ZL-26/501";
  const searchedHtml = renderPicker();
  filterLabels.forEach(([key, label]) => {
    assert.match(searchedHtml, new RegExp(`data-filter-name="${key}"`));
    assert.match(searchedHtml, new RegExp(`>${label}<input`));
  });
  filterLabels.forEach(([, label]) => assert.match(searchedHtml, new RegExp(`<th>${label}</th>`)));
  assert.match(searchedHtml, /EQ-TEST-1/);
  assert.match(searchedHtml, /г\. Новосибирск, ул\. Станционная, д\. 1/);
  assert.match(searchedHtml, /ZL-26\/501-1/);
  assert.match(searchedHtml, /ООО Завод/);
  assert.match(searchedHtml, /7701234567/);
  assert.doesNotMatch(searchedHtml, /Признак группы залога|Залоговая стоимость|<th>ID<\/th>|<th>Риск<\/th>/);
  assert.ok(searchedHtml.indexOf("<th>Наименование</th>") < searchedHtml.indexOf("<th>Адрес объекта</th>"));
  assert.ok(searchedHtml.indexOf("<th>Адрес объекта</th>") < searchedHtml.indexOf("<th>Номер договора залога</th>"));
});

test("application picker filters independently, searches pledge contract numbers and offers new collateral only after a no-match search", () => {
  const fixtures = [
    { id: "COL-1", type: "Оборудование", profileIdentifier: "EQ-1", name: "Пресс", address: "г. Новосибирск, ул. Заводская, д. 2", pledgeContractNumber: "ZL-26/101-1", clientName: "ООО Альфа", clientId: "7700000001" },
    { id: "COL-2", type: "Недвижимость", profileIdentifier: "77:01:0001", name: "Склад", addressFields: { "Город": "Москва", "Улица": "Лесная", "Дом": "8" }, pledgeContractNumber: "ZL-26/102-1", clientName: "ООО Бета", clientId: "7700000002" }
  ];
  const context = createPickerContext({ state: { data: { collaterals: fixtures } } });
  const renderPicker = extractFunction(
    appSource,
    "function getCollateralPickerValues(collateral)",
    "\nfunction renderNewCollateralModal",
    { context, exportName: "renderCollateralRegistryPickerModal" }
  );

  let html = renderPicker();
  assert.match(html, /data-action="submit-collateral-picker"/);
  assert.doesNotMatch(html, /data-action="open-new-collateral-from-picker"/);

  const filterValues = {
    type: "Оборудование",
    profileIdentifier: "EQ-1",
    name: "Пресс",
    address: "Заводская",
    pledgeContractNumber: "ZL-26/101",
    pledgorName: "ООО Альфа",
    pledgorInn: "7700000001"
  };
  for (const [key, value] of Object.entries(filterValues)) {
    context.state.filters.collateralPicker = Object.fromEntries(filterLabels.map(([filterKey]) => [filterKey, ""]));
    context.state.filters.collateralPicker[key] = value;
    html = renderPicker();
    assert.match(html, /COL-1/, `Filter ${key} must find the matching row`);
    assert.doesNotMatch(html, /COL-2/, `Filter ${key} must exclude the other row`);
  }

  context.state.filters.collateralPicker = Object.fromEntries(filterLabels.map(([key]) => [key, ""]));
  context.state.filters.collateralPicker.pledgorInn = "9999999999";
  html = renderPicker();
  assert.match(html, /объекты залога не найдены/i);
  assert.match(html, /data-action="open-new-collateral-from-picker"/);
  assert.match(html, /data-action="submit-collateral-picker"/);
  const applicationObjectsSource = appSource.slice(
    appSource.indexOf("function renderApplicationCollateralObjectsInfo"),
    appSource.indexOf("\nfunction renderApplicationDealsTable")
  );
  assert.match(applicationObjectsSource, /Выберите объект залога или загрузите объекты из таблицы/);
  assert.doesNotMatch(applicationObjectsSource, /добавьте новый объект/i);

  context.state.filters.collateralPicker = Object.fromEntries(filterLabels.map(([key]) => [key, ""]));
  context.state.filters.collateralPicker.address = "мОСква";
  html = renderPicker();
  assert.match(html, /COL-2/);
  assert.doesNotMatch(html, /COL-1/);
});

test("opening application picker resets every production-configured filter", () => {
  const context = createPickerContext({
    state: { filters: { collateralPicker: { address: "старый адрес", name: "старое имя" } } }
  });
  context.action = "open-collateral-registry-picker";
  context.actionEl = { dataset: { context: "application" } };
  context.parseApplicationDealIndex = () => -1;
  context.getTask = () => null;
  const start = appSource.indexOf('  if (action === "open-collateral-registry-picker") {');
  const end = appSource.indexOf('\n  if (action === "open-new-collateral-from-picker")', start);
  assert.ok(start >= 0 && end > start, "picker-open action should exist");
  vm.runInNewContext(appSource.slice(start, end), context);
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.state.filters.collateralPicker)),
    Object.fromEntries(filterLabels.map(([key]) => [key, ""]))
  );
});

test("checked application collateral survives filtering to zero and opening the new-object form", () => {
  const context = createPickerContext({
    state: {
      data: { collaterals: [{ id: "COL-1", type: "Оборудование", profileIdentifier: "EQ-1", name: "Пресс", address: "г. Новосибирск", pledgeContractNumber: "ZL-26/101-1", clientName: "ООО Альфа", clientId: "7700000001" }] },
      taskActiveCollateral: {}
    }
  });
  context.document = { querySelectorAll: () => [] };
  context.hydrateNewTaskContextFromSelectedCollaterals = () => {};

  const updateSelection = extractFunction(
    appSource,
    "function updateCollateralPickerSelection(modal, collateralId, checked)",
    "\nfunction getCollateralPickerValues",
    { context, exportName: "updateCollateralPickerSelection" }
  );
  updateSelection(context.state.modal, "COL-1", true);

  context.state.filters.collateralPicker.pledgeContractNumber = "NO-MATCH";
  const renderPicker = extractFunction(
    appSource,
    "function getCollateralPickerValues(collateral)",
    "\nfunction renderNewCollateralModal",
    { context, exportName: "renderCollateralRegistryPickerModal" }
  );
  const html = renderPicker();
  assert.match(html, /data-action="open-new-collateral-from-picker"/);
  assert.doesNotMatch(html, /data-modal-collateral-choice="COL-1"/);

  const mergeSelection = extractFunction(
    appSource,
    "function mergeCollateralPickerSelection()",
    "\nfunction submitCollateralPicker",
    { context, exportName: "mergeCollateralPickerSelection" }
  );
  assert.deepEqual(Array.from(mergeSelection()), ["COL-1"]);
  assert.deepEqual(Array.from(context.state.newTask.selectedCollateralIds), ["COL-1"]);
});

test("task collateral picker keeps its existing search and columns", () => {
  const context = createPickerContext({
    state: {
      modal: { type: "collateralPicker", context: "taskCreate", search: "Омск, Садовая" },
      data: { collaterals: [
        { id: "COL-TASK-ADDRESS", type: "Оборудование", profileIdentifier: "EQ-TASK-ADDRESS", name: "Насос", addressFields: { "Регион": "Омская область", "Город": "Омск", "Улица": "Садовая", "Дом": "4" } },
        { id: "COL-TASK-OTHER", type: "Оборудование", profileIdentifier: "EQ-TASK-OTHER", name: "Компрессор", addressFields: { "Регион": "Томская область", "Город": "Томск" } }
      ] }
    }
  });
  const renderPicker = extractFunction(
    appSource,
    "function getCollateralPickerValues(collateral)",
    "\nfunction renderNewCollateralModal",
    { context, exportName: "renderCollateralRegistryPickerModal" }
  );
  const html = renderPicker();
  assert.match(html, /data-modal-collateral-search/);
  assert.match(html, /договору залога/i);
  assert.match(html, /<th>ID<\/th>/);
  assert.match(html, /<th>Залоговая стоимость<\/th>/);
  assert.match(html, /COL-TASK-ADDRESS/);
  assert.doesNotMatch(html, /COL-TASK-OTHER/);
  assert.doesNotMatch(html, /data-action="open-new-collateral-from-picker"/);
});

test("application picker shows a dash when an object address is unavailable", () => {
  const context = createPickerContext({
    state: {
      data: { collaterals: [{ id: "COL-NO-ADDRESS", type: "Оборудование", profileIdentifier: "EQ-NO-ADDRESS", name: "Компрессор" }] }
    }
  });
  const renderPicker = extractFunction(
    appSource,
    "function getCollateralPickerValues(collateral)",
    "\nfunction renderNewCollateralModal",
    { context, exportName: "renderCollateralRegistryPickerModal" }
  );
  context.state.filters.collateralPicker.name = "Компрессор";
  const html = renderPicker();
  assert.match(html, /<th>Адрес объекта<\/th>/);
  const row = html.match(/<tbody>\s*<tr>([\s\S]*?)<\/tr>/)?.[1];
  assert.ok(row, "missing collateral row");
  const cellValues = Array.from(row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g), ([, value]) => value.trim());
  assert.equal(cellValues[4], "-", "the address cell after the name should contain a dash");
});
