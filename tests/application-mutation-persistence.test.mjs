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

function createMutationContext(persistResult) {
  const state = {
    data: {
      applications: [{ id: "APP-1", deals: [{ pledgeContractLinks: [{ number: "ZL-OLD" }] }] }],
      collaterals: [{ id: "COL-1", pledgeContracts: [{ number: "ZL-OLD" }] }],
      tasks: [{ id: "tsk-1", history: [] }]
    }
  };
  const context = {
    state,
    clone: (value) => JSON.parse(JSON.stringify(value)),
    persistTaskState: () => persistResult
  };
  vm.runInNewContext(`${sourceBlock("function persistApplicationMutation(", "\nconst documentRules")}\nglobalThis.persistMutation = persistApplicationMutation;`, context);
  return { state, context };
}

test("application mutation commits application, collateral and task state after successful persistence", () => {
  const { state, context } = createMutationContext(true);
  const result = context.persistMutation(() => {
    state.data.applications[0].status = "Новая";
    state.data.collaterals[0].pledgeContracts[0].number = "ZL-NEW";
    state.data.tasks[0].history.push({ action: "Изменение" });
  });

  assert.equal(result, true);
  assert.equal(state.data.applications[0].status, "Новая");
  assert.equal(state.data.collaterals[0].pledgeContracts[0].number, "ZL-NEW");
  assert.equal(state.data.tasks[0].history.length, 1);
});

test("failed application persistence rolls back linked collateral contracts and task changes", () => {
  const { state, context } = createMutationContext(false);
  const result = context.persistMutation(() => {
    state.data.applications[0].deals[0].pledgeContractLinks[0].number = "ZL-NEW";
    state.data.collaterals[0].pledgeContracts[0].number = "ZL-NEW";
    state.data.tasks[0].history.push({ action: "Изменение" });
  });

  assert.equal(result, false);
  assert.equal(state.data.applications[0].deals[0].pledgeContractLinks[0].number, "ZL-OLD");
  assert.equal(state.data.collaterals[0].pledgeContracts[0].number, "ZL-OLD");
  assert.deepEqual(JSON.parse(JSON.stringify(state.data.tasks[0].history)), []);
});

test("an aborted application mutation restores its snapshot without writing", () => {
  let persistCalls = 0;
  const { state, context } = createMutationContext(false);
  context.persistTaskState = () => { persistCalls += 1; return true; };
  const result = context.persistMutation(() => {
    state.data.applications[0].status = "Черновик";
    return false;
  });

  assert.equal(result, "aborted");
  assert.equal(state.data.applications[0].status, undefined);
  assert.equal(persistCalls, 0);
});

test("failed EGRN persistence restores history and keeps the order dialog open", () => {
  const task = { id: "tsk-1", history: [{ action: "Создание задачи" }] };
  const collateral = { id: "COL-1", type: "Объекты недвижимости", subtype: "Здание" };
  const modal = { type: "egrnOrder", taskId: task.id };
  const toasts = [];
  const context = {
    state: { modal },
    document: { getElementById: () => ({ value: collateral.id }) },
    getTask: () => task,
    getCollateral: () => collateral,
    getTaskEgrnEligibleCollaterals: () => [collateral],
    getCollateralObjectIdentifier: () => "77:01:0001001:10",
    addTaskHistoryEvent: (record, event) => record.history.unshift(event),
    persistTaskState: () => false,
    addToast: (...args) => toasts.push(args),
    clone: (value) => JSON.parse(JSON.stringify(value)),
    escapeHtml: (value) => String(value ?? "")
  };
  vm.runInNewContext(`${sourceBlock("function submitEgrnOrder(", "\nfunction renderTaskHistory")}\nglobalThis.submit = submitEgrnOrder;`, context);

  context.submit();

  assert.deepEqual(JSON.parse(JSON.stringify(task.history)), [{ action: "Создание задачи" }]);
  assert.equal(context.state.modal, modal);
  assert.match(toasts[0][0], /Не удалось сохранить запрос/);
  assert.doesNotMatch(JSON.stringify(toasts), /Запрос ЕГРН зарегистрирован/);
});

test("empty credit-program dictionary falls back to manual entry without invented values", () => {
  const renderer = sourceBlock("function getApplicationCreditProgramOptions(", "\nfunction renderApplicationRegistryNumberCell");
  const context = {
    state: { data: { creditPrograms: [] } },
    uniqueItems: (items) => [...new Set(items.filter(Boolean))],
    renderApplicationReferenceOptions: (options, selected) => options.map((item) => `<option value="${item}"${item === selected ? " selected" : ""}>${item}</option>`).join(""),
    escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;")
  };
  vm.runInNewContext(`${renderer}\nglobalThis.render = renderApplicationCreditProgramField;`, context);

  const fallback = context.render("Капитализация", " disabled");
  assert.match(fallback, /<input id="newTaskCreditProgram"/);
  assert.match(fallback, /value="Капитализация"/);
  assert.match(fallback, /Справочник пока не заполнен/);
  assert.doesNotMatch(fallback, /<option/);

  context.state.data.creditPrograms = ["Инвестиционная программа"];
  const populated = context.render("Инвестиционная программа");
  assert.match(populated, /<select id="newTaskCreditProgram"/);
  assert.match(populated, /Инвестиционная программа/);
  assert.doesNotMatch(populated, /можно указать вручную/);
});

test("application form uses the shared fallback widget and persistence transaction", () => {
  const renderer = sourceBlock("function renderApplicationCreate(query, options = {})", "\nfunction renderTaskCreate(query)");
  const save = sourceBlock("function saveApplicationCard(applicationId)", "\nfunction submitNewTask");
  const draft = sourceBlock("function saveNewApplicationDraft(applicationId = \"\")", "\nfunction submitNewApplication");
  const submit = sourceBlock("function submitNewApplication(applicationId = \"\")", "\nfunction saveApplicationCard");

  assert.match(renderer, /renderApplicationCreditProgramField\(state\.newTask\.creditProgram/);
  assert.match(save, /persistApplicationMutation\(\(\) =>/);
  assert.match(save, /Заявка не сохранена/);
  assert.match(draft, /persistApplicationMutation\(\(\) =>/);
  assert.match(submit, /persistApplicationMutation\(\(\) =>/);
  assert.match(submit, /Заявка не отправлена/);
});
