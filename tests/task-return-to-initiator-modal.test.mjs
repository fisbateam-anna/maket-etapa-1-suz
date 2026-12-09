import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const start = app.indexOf("function renderReturnToInitiatorModal(");
const end = app.indexOf("\nfunction renderSubtaskModal(", start);
assert.ok(start >= 0 && end > start, "return-to-initiator modal renderer must exist");

const renderer = app.slice(start, end);
const context = {
  state: { modal: { taskId: "s-1226-0003" } },
  getTask: () => ({ id: "s-1226-0003", returnToInitiator: { comment: "Уточнить адрес" } }),
  getTaskApplicationNumber: () => "app-1226-004",
  getTaskApplicationInitiator: () => "Анна Иванова",
  RETURN_TO_INITIATOR_REASONS: ["Недостаточно данных", "Требуется уточнение"],
  escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;")
};
vm.runInNewContext(`${renderer}\nglobalThis.render = renderReturnToInitiatorModal;`, context);

const applicationModalStart = app.indexOf("function renderApplicationReturnModal()");
const applicationModalEnd = app.indexOf("\nfunction renderApplicationTaskCreateModal(", applicationModalStart);
assert.ok(applicationModalStart >= 0 && applicationModalEnd > applicationModalStart, "application return modal renderer must exist");
const applicationModalContext = {
  state: { modal: { applicationId: "app-1226-004" } },
  getApplication: () => ({ id: "app-1226-004", number: "app-1226-004" }),
  canVerifierWorkOnApplication: () => true,
  getApplicationInitiator: () => "Анна Иванова",
  RETURN_TO_INITIATOR_REASONS: ["Недостаточно данных", "Требуется уточнение"],
  escapeHtml: (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;")
};
vm.runInNewContext(`${app.slice(applicationModalStart, applicationModalEnd)}\nglobalThis.render = renderApplicationReturnModal;`, applicationModalContext);

test("модальное окно возврата показывает краткое поле комментария без поясняющего текста", () => {
  const html = context.render();

  assert.doesNotMatch(html, /Задача будет переведена в ожидание ответа инициатора\. Укажите конкретное действие: например, какой документ приложить или какие сведения уточнить\. Текст появится в карточке заявки\./);
  assert.doesNotMatch(html, /Что нужно сделать инициатору/);
  assert.match(html, /<label>Комментарий \*<textarea id="returnInitiatorComment" required maxlength="1000"/);
  assert.match(html, /placeholder="Например: приложите актуальную выписку ЕГРН и уточните площадь объекта\."/);
  assert.match(html, /<label>Заявка<input value="app-1226-004" readonly><\/label>/);
  assert.doesNotMatch(html, /<label>Задача<input/);
  assert.doesNotMatch(html, /value="s-1226-0003" readonly/);
  assert.match(html, /Инициатор заявки/);
  assert.match(html, /Причина возврата/);
  assert.match(html, /data-action="close-modal"/);
  assert.match(html, /data-action="submit-return-initiator" data-task="s-1226-0003"/);
  assert.match(html, /Уточнить адрес/);
});

test("задача без номера заявки показывает прочерк, сохраняя ID задачи для отправки", () => {
  context.getTaskApplicationNumber = () => "";
  const html = context.render();

  assert.match(html, /<label>Заявка<input value="-" readonly><\/label>/);
  assert.match(html, /data-action="submit-return-initiator" data-task="s-1226-0003"/);
});

test("окно возврата из заявки также показывает поле заявки", () => {
  const html = applicationModalContext.render();

  assert.match(html, /<label>Заявка<input value="app-1226-004" readonly><\/label>/);
  assert.doesNotMatch(html, /<label>Задача<input/);
});
