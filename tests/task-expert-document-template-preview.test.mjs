import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function extract(name, nextName) {
  const start = app.indexOf(`function ${name}(`);
  const end = app.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source must exist`);
  return app.slice(start, end);
}

function run(source, context, names) {
  vm.runInNewContext(`${source}\n${names.map((name) => `globalThis.${name} = ${name};`).join("\n")}`, context);
  return context;
}

function templateContext() {
  const source = [
    extract("getDefaultTaskExpertTemplate", "getPhysicalInspectionPrintTemplate"),
    extract("getPhysicalInspectionPrintTemplate", "getTaskExpertTemplateOptions")
  ].join("\n");
  return run(source, {
    uniqueItems: (values) => [...new Set(values)],
    isPledgeOperationTaskType: (type) => /регистрац|снятие обременения|замена залога/i.test(type || ""),
    isInspectionWorkTaskType: (type) => /осмотр/i.test(type || ""),
    isDocumentaryInspectionTask: (task) => /документар/i.test(task.type || ""),
    isValuationTaskType: (type) => /оцен/i.test(type || ""),
    isRealEstateCollateralType: (type) => /недвиж/i.test(type || "")
  }, ["getDefaultTaskExpertTemplate", "getPhysicalInspectionPrintTemplate"]);
}

test("inspection print form is selected by the single collateral type", () => {
  const context = templateContext();
  const cases = [
    ["Транспортные средства, прицепы, полуприцепы", "Акт осмотра ТС/СМ"],
    ["Транспортное средство (самоходная техника)", "Акт осмотра ТС/СМ"],
    ["Оборудование", "Акт осмотра оборудования"],
    ["Объекты недвижимости", "Акт осмотра недвижимости"],
    ["Товары в обороте", "Акт осмотра товара в обороте по справке"],
    ["Плавучие сооружения", "Акт осмотра"],
    ["Железнодорожный подвижной состав", "Акт осмотра ж/д транспорта"],
    ["Прочие движимые вещи (однородные группы)", "Акт осмотра ТС/СМ"],
    ["Прочие движимые вещи (объекты)", "Акт осмотра ТС/СМ"]
  ];
  for (const [type, expected] of cases) {
    const form = context.getDefaultTaskExpertTemplate({ type: "Физический осмотр" }, [{ type }]);
    assert.equal(form.name, expected, type);
  }
  for (const type of ["Воздушные суда", "Животные", "Имущественные права (требования)"]) {
    assert.match(context.getDefaultTaskExpertTemplate({ type: "Физический осмотр" }, [{ type }]).name, /не формирует/);
  }
  assert.match(context.getDefaultTaskExpertTemplate({ type: "Физический осмотр" }, [{ type: "Оборудование" }, { type: "Объекты недвижимости" }]).name, /не формирует/);
});

test("valuation, registration, and documentary control follow the template matrix", () => {
  const context = templateContext();
  assert.equal(
    context.getDefaultTaskExpertTemplate({ type: "Единичная оценка" }, [{ type: "Объекты недвижимости" }]).name,
    "ЗАКЛЮЧЕНИЕ о рыночной, залоговой и справедливой стоимости имущества"
  );
  assert.match(context.getDefaultTaskExpertTemplate({ type: "Единичная оценка" }, [{ type: "Оборудование" }]).name, /не формирует/);
  assert.match(context.getDefaultTaskExpertTemplate({ type: "Регистрация залога" }, [{ type: "Объекты недвижимости" }]).name, /не формирует/);
  assert.match(context.getDefaultTaskExpertTemplate({ type: "Документарный контроль" }, [{ type: "Объекты недвижимости" }]).name, /не формирует/);
});

test("preview modal displays generated content and identifies file-only limitation", () => {
  const source = [
    extract("getTaskExpertDocumentPreviewText", "getTaskPrintResultOptions"),
    extract("renderTaskExpertDocumentPreviewModal", "renderModal")
  ].join("\n");
  const task = { id: "s-1", assignee: "Иван Иванов", expertOutcome: "Положительное", expertComment: "Проверено", expertConclusion: "Идентифицировано" };
  const attachment = { title: "Акт осмотра недвижимости", name: "act.docx", content: ["Акт осмотра", "Состояние: исправное"] };
  const context = run(source, {
    state: { modal: { taskId: task.id } },
    getTask: () => task,
    getTaskCollaterals: () => [{ type: "Объекты недвижимости" }],
    getSelectedTaskExpertTemplate: () => ({ name: "Акт осмотра недвижимости" }),
    getTaskExpertAttachment: () => attachment,
    formatRegistryDateTime: (value) => value || "-",
    escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  }, ["getTaskExpertDocumentPreviewText", "renderTaskExpertDocumentPreviewModal"]);
  const html = context.renderTaskExpertDocumentPreviewModal();
  assert.match(html, /role="dialog"/);
  assert.match(html, /Акт осмотра недвижимости/);
  assert.match(html, /Акт осмотра\nСостояние: исправное/);
  assert.doesNotMatch(html, /Содержимое загруженного файла/);
  attachment.content = undefined;
  assert.match(context.getTaskExpertDocumentPreviewText(task, attachment, { name: "Акт осмотра недвижимости" }), /Содержимое загруженного файла в прототипе не сохраняется/);
  assert.match(app, /state\.modal\.type === "taskExpertDocumentPreview"/);
  context.getSelectedTaskExpertTemplate = () => ({ name: "Залоговый модуль не формирует печатную форму." });
  attachment.title = "Экспертное заключение по задаче";
  attachment.content = undefined;
  const manualUploadPreview = context.renderTaskExpertDocumentPreviewModal();
  assert.match(manualUploadPreview, /Экспертное заключение по задаче · act\.docx/);
  assert.doesNotMatch(manualUploadPreview, /Залоговый модуль не формирует печатную форму/);
});
