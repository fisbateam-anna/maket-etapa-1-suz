import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");

test("task contracts tab uses application column order and stays readonly", () => {
  const groupingStart = app.indexOf("function getTaskCollateralContractDisplayRows(rows = [])");
  const renderStart = app.indexOf("function renderTaskCollateralContractsTab(collaterals = [])");
  const end = app.indexOf("\nfunction renderCollateralPledgors", renderStart);
  assert.ok(groupingStart >= 0 && renderStart > groupingStart && end > renderStart);
  const context = {
    APPLICATION_DEAL_COLUMNS: ["Продукт", "Номер кредитного договора", "Дата кредитного договора", "Сумма/лимит", "Валюта"],
    getTaskCollateralContractRows: () => [
      { product: "Кредит", creditContractNumber: "CR-26/140", creditContractDate: "2026-10-12", amount: 12500000, currency: "RUB", includedInApplication: true, pledgeContractNumber: "ZL-26/44", pledgeContractDate: "2026-10-08" },
      { product: "Кредит", creditContractNumber: "CR-26/140", creditContractDate: "2026-10-12", amount: 12500000, currency: "RUB", includedInApplication: true, pledgeContractNumber: "ZL-26/45", pledgeContractDate: "2026-10-09" },
      { product: "Кредит", creditContractNumber: "CR-26/141", creditContractDate: "", amount: 1850000000, currency: "RUB", includedInApplication: false, pledgeContractNumber: "", pledgeContractDate: "" },
      { product: "", creditContractNumber: "CR-26/142", creditContractDate: "", amount: "", currency: "", includedInApplication: false, pledgeContractNumber: "", pledgeContractDate: "" },
      { product: "Кредит", creditContractNumber: "", creditContractDate: "2026-10-14", amount: 100, currency: "RUB", pledgeContractNumber: "ZL-UNKNOWN-1", pledgeContractDate: "2026-10-15" },
      { product: "Кредит", creditContractNumber: "", creditContractDate: "2026-10-14", amount: 90, currency: "RUB", pledgeContractNumber: "ZL-UNKNOWN-2", pledgeContractDate: "2026-10-16" },
      { product: "Кредит", creditContractNumber: "", creditContractId: "contract-id-a", creditContractDate: "2026-10-14", amount: 100, currency: "RUB", pledgeContractNumber: "ZL-ID-A", pledgeContractDate: "2026-10-17" },
      { product: "Кредит", creditContractNumber: "", creditContractId: "contract-id-b", creditContractDate: "2026-10-14", amount: 90, currency: "RUB", pledgeContractNumber: "ZL-ID-B", pledgeContractDate: "2026-10-18" }
    ],
    formatDocumentDateCell: (value) => value ? value.split("-").reverse().join(".") : "-",
    escapeHtml: (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"),
    renderApplicationDealLinkIndicator: (row) => `<input class="application-deal-include-checkbox is-readonly" type="checkbox" ${row.includedInApplication ? "checked" : ""} disabled>`
  };
  const grouping = app.slice(groupingStart, renderStart);
  const renderer = app.slice(renderStart, end);
  vm.runInNewContext(`${grouping}\n${renderer}\nglobalThis.render = renderTaskCollateralContractsTab;`, context);
  const html = context.render([], { id: "TSK-1" });

  const headers = Array.from(html.matchAll(/<th>(.*?)<\/th>/g), (match) => match[1]);
  assert.deepEqual(headers, ["Продукт", "Номер кредитного договора", "Дата кредитного договора", "Сумма/лимит", "Валюта", "Договоры залога", "Связан с заявкой"]);
  const normalizedHtml = html.replace(/[\u00a0\u202f]/g, " ");
  assert.match(normalizedHtml, /<td>CR-26\/140<\/td>\s*<td>12\.10\.2026<\/td>\s*<td>12 500 000<\/td>\s*<td>RUB<\/td>/);
  assert.match(html, /<td>CR-26\/142<\/td>\s*<td><\/td>\s*<td><\/td>\s*<td><\/td>\s*<td>-<\/td>/, "empty credit fields match the application table");
  assert.match(html, /ZL-26\/44 от 08\.10\.2026, ZL-26\/45 от 09\.10\.2026/);
  assert.match(html, /ZL-UNKNOWN-1 от 15\.10\.2026, ZL-UNKNOWN-2 от 16\.10\.2026/, "unnumbered rows without IDs group by non-financial attributes");
  assert.match(html, /ZL-ID-A от 17\.10\.2026/);
  assert.match(html, /ZL-ID-B от 18\.10\.2026/);
  assert.equal((html.match(/<td>ZL-ID-[AB] от/g) || []).length, 2, "distinct internal contract IDs remain separate even without display numbers");
  assert.equal((html.match(/<td>CR-26\/140<\/td>/g) || []).length, 1, "one row per credit contract");
  assert.match(html, /<input class="application-deal-include-checkbox is-readonly" type="checkbox" checked disabled/);
  assert.doesNotMatch(html, /<select|<button|Дата договора залога|Статус договора залога/);
  assert.match(html, /class="application-deals-table task-application-deals-table"/);
});

test("application collateral table headers use regular weight and parameter labels use dark text", () => {
  assert.match(styles, /\.task-collateral-panel \.task-collateral-table-wrap thead th\s*\{\s*font-weight:\s*400;/);
  assert.match(styles, /\.application-form-group-parameters label\s*\{\s*color:\s*#334155;/);
  assert.match(styles, /\.application-deals-table\s*\{\s*min-width:\s*1080px;\s*table-layout:\s*fixed;/);
});
