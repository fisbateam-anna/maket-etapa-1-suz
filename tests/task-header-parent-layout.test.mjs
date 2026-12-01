import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { initialData, seedTaskNumberAliases } from "../src/data.js";
import { hydrateApplicationDemoData } from "../src/application-demo-data.js";

const appSource = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function sourceFunction(name, nextName) {
  const start = appSource.indexOf(`function ${name}(`);
  const end = appSource.indexOf(`\nfunction ${nextName}`, start);
  assert.ok(start >= 0 && end > start, `Expected function ${name}`);
  return appSource.slice(start, end);
}

test("parent object is a new-window link to the parent task or application", () => {
  const rendererSource = sourceFunction("renderTaskObjectLink", "getTaskCreationContext");
  const contextSource = sourceFunction("getTaskCreationContext", "getTaskAttentionItems");
  const parent = { id: "c-1126-0001", type: "Единичная переоценка" };
  const application = { id: "app-1126-001", number: "app-1126-001" };
  const scope = {
    escapeHtml: (value) => String(value ?? ""),
    getTask: (id) => id === parent.id ? parent : null,
    getTaskDisplayType: (task) => task.type,
    getTaskCardRoute: (task) => `/app/tasks/${typeof task === "string" ? task : task.id}`,
    getTaskApplication: (task) => task.applicationId ? application : null,
    getTaskApplicationNumber: (task) => task.applicationNumber || "",
    getApplicationCardRoute: (record) => `/app/applications/${record.number || record.id}`
  };
  runInNewContext(`${rendererSource}; ${contextSource}; globalThis.api = { renderTaskObjectLink, getTaskCreationContext };`, scope);

  const childContext = scope.api.getTaskCreationContext({ parentTaskId: parent.id, applicationId: application.id });
  const childLink = scope.api.renderTaskObjectLink(childContext.parentRoute, childContext.parentLabel);
  assert.equal(childContext.parentLabel, parent.id);
  assert.match(childLink, /href="#\/app\/tasks\/c-1126-0001"/);
  assert.match(childLink, /target="_blank"/);

  const applicationContext = scope.api.getTaskCreationContext({ applicationId: application.id, applicationNumber: application.number });
  const applicationLink = scope.api.renderTaskObjectLink(applicationContext.parentRoute, applicationContext.parentLabel);
  assert.equal(applicationContext.parentLabel, application.number);
  assert.match(applicationLink, /href="#\/app\/applications\/app-1126-001"/);
  assert.match(applicationLink, /target="_blank"/);
});

test("total debt always occupies its tile and is a dash outside problem-asset applications", () => {
  const start = appSource.indexOf("function renderTaskMainInfo(task, collaterals = getTaskCollaterals(task))");
  const end = appSource.indexOf("\nfunction getTaskApplicationDealRows", start);
  assert.ok(start >= 0 && end > start);
  const renderSource = appSource.slice(start, end);
  const scope = {
    escapeHtml: (value) => String(value ?? ""),
    getTaskApplication: (task) => task.application,
    getTaskApplicationNumber: (task) => task.application.number,
    getTaskApplicationTypeValue: (task) => task.application.type,
    getTaskApplicationSubtypeValue: (task) => task.application.subtype,
    getTaskApplicationPurposeValue: (task) => task.application.purpose,
    getTaskInitiator: () => "Инициатор",
    getApplicationInitiatorSegment: () => "Корпоративный бизнес",
    getTaskHeaderClientInn: () => "5400000000",
    getTaskHeaderClient: () => "ООО Тест",
    getTaskSetterComment: () => "Комментарий постановщика",
    getTaskAuthorName: () => "Автор",
    getTaskApplicationRequestComment: () => "Суть заявки",
    isTruthyFlag: (value) => value === true,
    getTaskCreationContext: () => ({ parentLabel: "app-1126-001", parentRoute: "#/app/applications/app-1126-001" }),
    getEmployeeDepartmentByName: () => "Оценка залогов",
    renderTaskObjectLink: (_route, label) => label,
    renderTaskInfoField: (label, value) => `<div><span>${label}</span><strong>${value ?? "-"}</strong></div>`,
    badge: (value) => value,
    formatMoney: (value) => `formatted-${value}`,
    formatFullMoney: (value) => Number(value).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, " ")
  };
  runInNewContext(`${renderSource}; globalThis.render = renderTaskMainInfo;`, scope);
  const task = {
    id: "s-1126-0001", status: "Назначена", createdAt: "2026-11-09", dueDate: "2026-11-24",
    author: "Автор", assignee: "Исполнитель", application: {
      number: "app-1126-001", type: "Осмотр имущества", subtype: "Первоначальный осмотр",
      purpose: "Проверка предмета залога", totalDebt: 100, newCredit: false
    }
  };
  const regularHtml = scope.render(task, []);
  assert.match(regularHtml, /<span>Размер общей задолженности<\/span><strong>-<\/strong>/);
  assert.doesNotMatch(regularHtml, /task-parameters-line-3/);

  task.application.purpose = "Проблемный актив";
  const problemHtml = scope.render(task, []);
  assert.match(problemHtml, /<span>Размер общей задолженности<\/span><strong>formatted-100<\/strong>/);
});

test("inspection example is linked to the valuation task and shares its application and collateral", () => {
  const data = JSON.parse(JSON.stringify(initialData));
  hydrateApplicationDemoData(data);
  const parentId = seedTaskNumberAliases["tsk-09112026-007"];
  const parent = data.tasks.find((task) => task.id === parentId);
  assert.ok(parent);
  assert.equal(parent.type, "Единичная переоценка");

  const child = data.tasks.find((task) => task.parentTaskId === parent.id && task.title === "Осмотреть складской комплекс после переоценки");
  assert.ok(child);
  assert.equal(child.type, "Первичный осмотр");
  assert.equal(child.applicationId, parent.applicationId);
  assert.deepEqual(child.collateralIds, parent.collateralIds);
  assert.equal(child.applicationId, "app-1126-004");
  assert.ok(data.applications.find((application) => application.id === child.applicationId)?.taskIds.includes(child.id));
});

test("application app-1126-013 has a populated new-credit example after demo hydration", () => {
  const data = JSON.parse(JSON.stringify(initialData));
  hydrateApplicationDemoData(data);
  const application = data.applications.find((item) => item.id === "app-1126-013");

  assert.ok(application);
  assert.equal(application.newCredit, true);
  assert.equal(application.creditProgram, "Корпоративный оборотный кредит");
  assert.equal(application.creditAmount, 1850000000);
  assert.equal(application.creditCurrency, "RUB");
  assert.equal(application.creditTermMonths, 36);
});

test("valuation task c-1126-0007 is linked to a new-credit application", () => {
  const data = JSON.parse(JSON.stringify(initialData));
  data.applications.push({ id: "app-1126-016", number: "app-1126-016", newCredit: false, taskIds: [] });
  data.tasks.push({ id: "c-1126-0007", type: "Единичная переоценка", applicationId: "app-1126-016", collateralIds: [] });
  hydrateApplicationDemoData(data);
  hydrateApplicationDemoData(data);

  const application = data.applications.find((item) => item.id === "app-1126-016");
  const task = data.tasks.find((item) => item.id === "c-1126-0007");
  assert.ok(application);
  assert.ok(task);
  assert.equal(data.applications.filter((item) => item.id === application.id).length, 1);
  assert.equal(data.tasks.filter((item) => item.id === task.id).length, 1);
  assert.equal(application.applicationPurpose, "Новый кредит / новая сделка");
  assert.equal(application.newCredit, true);
  assert.equal(application.creditProgram, "Корпоративный оборотный кредит");
  assert.equal(application.creditAmount, 1850000000);
  assert.equal(application.creditCurrency, "RUB");
  assert.equal(application.creditTermMonths, 36);
  assert.equal(task.type, "Единичная переоценка");
  assert.equal(task.applicationId, application.id);
  assert.equal(task.applicationNumber, application.number);
  assert.ok(application.taskIds.includes(task.id));
  assert.deepEqual(task.collateralIds, application.collateralIds);
  assert.equal(task.collateralIds.length, 1);
  assert.equal(data.collaterals.find((item) => item.id === task.collateralIds[0])?.id, "COL-001");

  task.application = application;
  const renderSource = sourceFunction("renderTaskMainInfo", "getTaskApplicationDealRows");
  const scope = {
    escapeHtml: (value) => String(value ?? ""),
    getTaskApplication: (record) => record.application,
    getTaskApplicationNumber: (record) => record.application.number,
    getTaskApplicationTypeValue: () => application.applicationType,
    getTaskApplicationSubtypeValue: () => application.applicationSubtype,
    getTaskApplicationPurposeValue: () => application.applicationPurpose,
    getTaskInitiator: () => application.initiator,
    getApplicationInitiatorSegment: () => application.initiatorSegment,
    getTaskHeaderClientInn: () => application.participantInn,
    getTaskHeaderClient: () => application.clientName,
    getTaskSetterComment: () => task.assignmentComment,
    getTaskAuthorName: () => task.author,
    getTaskApplicationRequestComment: () => application.comment || "",
    isTruthyFlag: (value) => value === true,
    getTaskCreationContext: () => ({ parentLabel: application.id, parentRoute: `#/app/applications/${application.id}` }),
    getEmployeeDepartmentByName: () => "Оценка залогов",
    renderTaskObjectLink: (_route, label) => label,
    renderTaskInfoField: (label, value, options = {}) => {
      const classes = [options.comment ? "task-info-field-comment" : "", options.commentAnchor ? `task-info-field-comment-${options.commentAnchor}` : ""].filter(Boolean).join(" ");
      return `<div class="${classes}"><span>${label}</span><strong>${value ?? "-"}</strong></div>`;
    },
    badge: (value) => value,
    formatMoney: (value) => `formatted-${value}`,
    formatFullMoney: (value) => Number(value).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, " ")
  };
  runInNewContext(`${renderSource}; globalThis.render = renderTaskMainInfo;`, scope);
  const headerHtml = scope.render(task, []);
  assert.match(headerHtml, /task-parameters-line-3/);
  assert.doesNotMatch(headerHtml, /<span>Новый кредит<\/span>/);
  assert.match(headerHtml, /<span>Программа кредитования<\/span><strong>Корпоративный оборотный кредит<\/strong>/);
  assert.match(headerHtml, /<span>Сумма кредита<\/span><strong>1 850 000 000,00<\/strong>/);
  assert.doesNotMatch(headerHtml, /Сумма кредита<\/span><strong>[^<]*[₽]|Сумма кредита<\/span><strong>[^<]*RUB/);
  assert.match(headerHtml, /<span>Валюта кредита<\/span><strong>RUB<\/strong>/);
  assert.match(headerHtml, /<span>Срок кредита, мес\.<\/span><strong>36<\/strong>/);
  const applicationTypeIndex = headerHtml.indexOf(`<span class="task-info-field-subvalue">${application.applicationType}</span>`);
  const applicationSubtypeIndex = headerHtml.indexOf(`<span class="task-info-field-subvalue">${application.applicationSubtype}</span>`);
  assert.ok(applicationTypeIndex >= 0 && applicationTypeIndex < applicationSubtypeIndex);
});

test("empty task and application comments are omitted from the task header", () => {
  const renderSource = sourceFunction("renderTaskMainInfo", "getTaskApplicationDealRows");
  const scope = {
    escapeHtml: (value) => String(value ?? ""),
    getTaskApplication: (task) => task.application,
    getTaskApplicationNumber: (task) => task.application.number,
    getTaskApplicationTypeValue: () => "Оценка залога",
    getTaskApplicationSubtypeValue: () => "Первоначальная оценка",
    getTaskApplicationPurposeValue: () => "Новый кредит / новая сделка",
    getTaskInitiator: () => "Анна Кузнецова",
    getApplicationInitiatorSegment: () => "Корпоративный бизнес",
    getTaskHeaderClientInn: () => "5400000000",
    getTaskHeaderClient: () => "ООО Тест",
    getTaskSetterComment: (task) => task.assignmentComment || "-",
    getTaskAuthorName: () => "Анна Кузнецова",
    getTaskApplicationRequestComment: (_task, application) => application.comment || "",
    isTruthyFlag: (value) => value === true,
    getTaskCreationContext: () => ({ parentLabel: "app-1126-016", parentRoute: "#/app/applications/app-1126-016" }),
    renderTaskObjectLink: (_route, label) => label,
    renderTaskInfoField: (label, value, options = {}) => {
      const classes = [options.comment ? "task-info-field-comment" : "", options.commentAnchor ? `task-info-field-comment-${options.commentAnchor}` : ""].filter(Boolean).join(" ");
      return `<div class="${classes}"><span>${label}</span><strong>${value ?? "-"}</strong></div>`;
    },
    badge: (value) => value,
    formatMoney: String
  };
  runInNewContext(`${renderSource}; globalThis.render = renderTaskMainInfo;`, scope);
  const task = {
    id: "c-1126-0007", status: "Назначена", createdAt: "2026-11-27", dueDate: "2026-12-05",
    application: { id: "app-1126-016", number: "app-1126-016", newCredit: false }
  };

  const emptyHtml = scope.render(task, []);
  assert.doesNotMatch(emptyHtml, /task-parameters-comments|Комментарий при постановке задачи|Суть обращения \/ комментарий заявки/);

  task.application.comment = "Уточнить параметры заявки";
  const applicationCommentOnlyHtml = scope.render(task, []);
  assert.match(applicationCommentOnlyHtml, /task-info-field-comment-application/);
  assert.doesNotMatch(applicationCommentOnlyHtml, /task-info-field-comment-setter/);

  task.application.comment = "";
  task.assignmentComment = "Уточнить данные объекта";
  const oneCommentHtml = scope.render(task, []);
  assert.match(oneCommentHtml, /task-parameters-comments is-single/);
  assert.match(oneCommentHtml, /task-info-field-comment-setter/);
  assert.match(oneCommentHtml, /Комментарий при постановке задачи/);
  assert.doesNotMatch(oneCommentHtml, /Суть обращения \/ комментарий заявки/);

  task.application.comment = "Оценить объект для новой сделки";
  const bothCommentsHtml = scope.render(task, []);
  assert.match(bothCommentsHtml, /Комментарий при постановке задачи/);
  assert.match(bothCommentsHtml, /Суть обращения \/ комментарий заявки/);
  assert.doesNotMatch(bothCommentsHtml, /task-parameters-comments is-single/);
});

test("contracts tab is immediately after main information", () => {
  const tabsSource = sourceFunction("getTaskCardTabs", "getActiveTaskCardTab");
  const scope = {};
  runInNewContext(`${tabsSource}; globalThis.tabs = getTaskCardTabs({});`, scope);
  assert.deepEqual(Array.from(scope.tabs, ({ id, label }) => [id, label]).slice(0, 2), [
    ["main", "Основная информация"],
    ["contracts", "Договоры и обеспечения"]
  ]);
});
