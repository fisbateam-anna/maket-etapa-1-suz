import assert from "node:assert/strict";
import test from "node:test";
import { buildApplicationConclusionCsv } from "../src/application-conclusion.js";

test("application conclusion CSV contains all task rows and quotes delimiters safely", () => {
  const content = buildApplicationConclusionCsv([{
    taskNumber: "c-1126-0007",
    taskType: "Единичная переоценка",
    date: "30.11.2026",
    responsible: "Мария Петрова",
    outcome: "Положительное",
    comments: "Проверено; согласовано",
    conclusions: "Стоимость \"подтверждена\"",
    attachmentName: "Заключение № 7.pdf"
  }]);

  assert.ok(content.startsWith("\uFEFF"));
  assert.match(content, /"Номер задачи";"Тип задачи";"Дата заключения"/);
  assert.match(content, /"Проверено; согласовано"/);
  assert.match(content, /"Стоимость ""подтверждена"""/);
  assert.match(content, /"Заключение № 7.pdf"/);
  assert.match(content, /c-1126-0007/);
});

test("application conclusion CSV handles an empty task list", () => {
  const content = buildApplicationConclusionCsv();
  assert.equal(content.split("\r\n").length, 1);
  assert.match(content, /Номер задачи/);
});
