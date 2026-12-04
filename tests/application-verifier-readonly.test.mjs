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

test("application verifier is rendered as a non-editable value", () => {
  const renderer = sourceBlock("function renderApplicationCreate(query, options = {})", "\nfunction renderTaskCreate(query)");
  assert.match(renderer, /Верификатор<input id="newTaskVerifier" value="\$\{escapeHtml\(verifierValue\)\}" readonly aria-readonly="true">/);
  assert.doesNotMatch(renderer, /newTaskVerifier<select|data-new-task-field="verifier"/);
  assert.match(renderer, /const verifierValue = isCard \? application\?\.verifier \|\| "" : state\.newTask\.verifier \|\| ""/);
});

test("taking an evaluation application into work assigns the current verifier", () => {
  const take = sourceBlock("function takeApplicationToWork(applicationId)", "\nfunction openApplicationReturn");
  const application = { id: "APP-1", status: "Новая" };
  const events = [];
  const context = {
    getApplication: () => application,
    getRole: () => ({ id: "verifier", user: "Мария Петрова" }),
    isEvaluationApplication: () => true,
    getApplicationRegistryStatus: (status) => status,
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addApplicationHistoryEvent: (_record, event) => events.push(event),
    addToast: () => {}
  };
  vm.runInNewContext(`${take}\nglobalThis.take = takeApplicationToWork;`, context);
  context.take(application.id);

  assert.equal(application.status, "В работе");
  assert.equal(application.verifier, "Мария Петрова");
  assert.equal(events[0].action, "Принятие заявки в работу");
});

test("taking an already assigned application into work preserves its verifier", () => {
  const take = sourceBlock("function takeApplicationToWork(applicationId)", "\nfunction openApplicationReturn");
  const application = { id: "APP-1", status: "Новая", verifier: "Мария Петрова" };
  const context = {
    getApplication: () => application,
    getRole: () => ({ id: "verifier", user: "Ольга Смирнова" }),
    isEvaluationApplication: () => true,
    getApplicationRegistryStatus: (status) => status,
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    addApplicationHistoryEvent: () => {},
    addToast: () => {}
  };
  vm.runInNewContext(`${take}\nglobalThis.take = takeApplicationToWork;`, context);
  context.take(application.id);

  assert.equal(application.status, "В работе");
  assert.equal(application.verifier, "Мария Петрова");
});

test("saving an application ignores a different value supplied by the verifier field", () => {
  const builder = sourceBlock("function buildApplicationFromForm(status, existingApplication = null)", "\nfunction saveApplicationCard(applicationId)");
  const save = sourceBlock("function saveApplicationCard(applicationId)", "\nfunction submitNewTask");
  assert.match(builder, /const verifier = existingApplication\?\.verifier \|\| ""/);
  assert.doesNotMatch(builder, /getElementById\("newTaskVerifier"\)/);
  assert.doesNotMatch(save, /getElementById\("newTaskVerifier"\)/);

  const application = {
    id: "APP-1", number: "app-1226-001", status: "В работе", verifier: "Мария Петрова",
    initiator: "Анна Кузнецова", applicationType: "Оценка залога", applicationSubtype: "Первичная оценка",
    applicationPurpose: "Новый кредит / новая сделка", collateralIds: ["COL-1"], deals: [], documents: []
  };
  const state = {
    applicationCardResubmitId: "",
    newTask: {
      key: "application-card:APP-1", applicationType: "Оценка залога", applicationSubtype: "Первичная оценка",
      applicationPurpose: "Новый кредит / новая сделка", initiatorSegment: "МСБ", dealClientName: "ООО Клиент",
      dealClientInn: "5400000000", applicationComment: "Проверить", bank: "Банк 1",
      financialGroupParticipant: "Лизинг", newCredit: false, totalDebt: "", selectedCollateralIds: ["COL-1"],
      documents: [], applicationSource: "Ручное создание", dealCurrency: "RUB"
    }
  };
  const context = {
    state,
    getApplication: () => application,
    canEditApplicationAsInitiator: () => false,
    getRole: () => ({ user: "Анна Кузнецова" }),
    document: { getElementById: (id) => id === "newTaskVerifier" ? { value: "Ольга Смирнова" } : null },
    getApplicationInitiatorSegment: () => "МСБ",
    getApplicationClientName: () => "ООО Клиент",
    getApplicationInn: () => "5400000000",
    getApplicationType: () => application.applicationType,
    getApplicationSubtype: () => application.applicationSubtype,
    getApplicationPurpose: () => application.applicationPurpose,
    normalizeApplicationType: (value) => value,
    normalizeApplicationSubtype: (_type, value) => value,
    normalizeApplicationPurpose: (_type, _subtype, value) => value,
    isTruthyFlag: Boolean,
    uniqueItems: (items) => [...new Set(items.filter(Boolean))],
    getCollateral: (id) => ({ id }),
    getApplicationPledgeContractOptions: () => [],
    getDraftApplicationDeals: () => [],
    normalizeApplicationDealsForSave: () => [],
    showApplicationValidationToast: () => false,
    getApplicationParameterValidation: () => [],
    getContract: () => null,
    parseNumericInput: (value) => Number(value) || 0,
    getSerializableApplicationContacts: () => [],
    getDraftApplicationPreInspectionPayloads: () => [],
    createApplicationPreInspectionRow: () => ({}),
    getApplicationTasks: () => [],
    getApplicabilityOptions: () => [],
    normalizeLegacyAggregateDocumentBindings: (documents) => documents,
    persistApplicationMutation: (mutate) => { mutate(); return true; },
    stripApplicationPledgeContractOrigins: (rows) => rows,
    syncApplicationPledgeContractsToCollaterals: () => {},
    getApplicationCardRoute: () => "/app/applications/APP-1",
    addToast: () => {},
    window: { location: { hash: "" } }
  };
  vm.runInNewContext(`${save}\nglobalThis.save = saveApplicationCard;`, context);
  context.save(application.id);

  assert.equal(application.verifier, "Мария Петрова");
  assert.equal(application.status, "В работе");
});

test("rerendering the current application card displays the assigned verifier", () => {
  const helper = sourceBlock("function ensureApplicationCardDraft(application)", "\nfunction renderApplicationCard");
  const state = { newTask: { key: "application-card:APP-1", verifier: "" } };
  const application = { id: "APP-1", status: "В работе", verifier: "Мария Петрова" };
  vm.runInNewContext(`${helper}\nensureApplicationCardDraft(application);`, { state, application });

  assert.equal(state.newTask.verifier, "Мария Петрова");
  assert.match(appSource, /const verifierValue = isCard \? application\?\.verifier \|\| ""/);
});

