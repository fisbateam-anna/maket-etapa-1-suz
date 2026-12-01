import assert from "node:assert/strict";
import test from "node:test";
import { initialData } from "../src/data.js";
import { hydrateApplicationDemoData } from "../src/application-demo-data.js";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("all seeded applications have demo bank, financial group, and pledge-contract links", () => {
  const data = hydrateApplicationDemoData(clone(initialData));

  assert.ok(data.applications.length > 0);
  for (const application of data.applications) {
    assert.ok(["Банк 1", "Банк 2"].includes(application.bank), `${application.number} must have a bank`);
    assert.ok(["Лизинг", "Факторинг"].includes(application.financialGroupParticipant), `${application.number} must have a financial group participant`);
    assert.ok(application.deals?.length, `${application.number} must contain a deals row`);

    for (const deal of application.deals) {
      assert.ok(deal.pledgeContractLinks?.length, `${application.number}/${deal.contractNumber || deal.id} must have pledge contracts`);
      const relatedCollateralIds = new Set(deal.collateralIds?.length ? deal.collateralIds : application.collateralIds);
      for (const link of deal.pledgeContractLinks) {
        assert.ok(link.number, `${application.number} pledge contract number must be present`);
        assert.ok(link.date, `${application.number} pledge contract date must be present`);
        assert.ok(link.collateralIds.length, `${application.number} pledge contract must reference collateral`);
        for (const collateralId of link.collateralIds) {
          assert.ok(relatedCollateralIds.has(collateralId), `${application.number} pledge contract must stay within its deal's collateral`);
          const collateral = data.collaterals.find((item) => item.id === collateralId);
          assert.ok(collateral, `${application.number} must reference an existing collateral`);
          assert.ok([...(collateral.pledgeContracts || []), ...(collateral.encumbrances || [])].some((record) =>
            (record.number || record.pledgeContractNumber) === link.number
            && (record.date || record.pledgeContractDate) === link.date
          ), `${application.number} pledge contract must be available from its collateral`);
        }
      }
    }
  }

  const showcase = data.applications.find((application) => application.id === "app-1026-002");
  assert.equal(showcase.deals[0].pledgeContractLinks.length, 9);
  assert.equal(new Set(showcase.deals[0].pledgeContractLinks.map((link) => link.number)).size, 9);
});

test("existing application values and pledge links are preserved", () => {
  const input = {
    applications: [{
      id: "app-existing",
      number: "app-existing",
      bank: "Банк 2",
      financialGroupParticipant: "Факторинг",
      collateralIds: ["COL-1"],
      deals: [{ pledgeContractLinks: [{ number: "ZL-1", date: "2026-10-01", collateralIds: ["COL-1"] }] }]
    }],
    collaterals: [{ id: "COL-1", pledgeContracts: [{ number: "ZL-1", date: "2026-10-01" }] }]
  };

  const output = hydrateApplicationDemoData(clone(input));
  assert.equal(output.applications[0].bank, "Банк 2");
  assert.equal(output.applications[0].financialGroupParticipant, "Факторинг");
  assert.deepEqual(output.applications[0].deals[0].pledgeContractLinks, input.applications[0].deals[0].pledgeContractLinks);
});

test("the no-city demo application contains three separate collaterals without a city", () => {
  const data = hydrateApplicationDemoData(clone(initialData));
  const application = data.applications.find((item) => item.number === "app-1126-019");

  assert.ok(application);
  assert.equal(application.status, "Новая");
  assert.deepEqual(application.taskIds, []);
  assert.equal(application.collateralIds.length, 3);
  const collaterals = application.collateralIds.map((id) => data.collaterals.find((item) => item.id === id));
  assert.ok(collaterals.every(Boolean));
  assert.ok(collaterals.every((item) => item.type === "Объекты недвижимости"));
  assert.ok(collaterals.every((item) => item.suzNumber && /^col-1126-\d{3}$/.test(item.suzNumber)));
  assert.ok(collaterals.every((item) => item.fields["Кадастровый номер"] && item.pledgors.length === 1));
  assert.ok(collaterals.every((item) => !item.city && !item.addressFields["Город"] && !item.address));
  assert.equal(application.deals[0].pledgeContractLinks.length, 1);
  assert.deepEqual(application.deals[0].pledgeContractLinks[0].collateralIds, application.collateralIds);
});

test("the no-city demo data hydration is idempotent", () => {
  const data = clone(initialData);
  hydrateApplicationDemoData(data);
  const firstCollateralIds = data.collaterals.map((item) => item.id).filter((id) => String(id).startsWith("COL-DEMO-NOCITY-"));
  hydrateApplicationDemoData(data);
  assert.equal(data.applications.filter((item) => item.number === "app-1126-019").length, 1);
  assert.equal(data.collaterals.filter((item) => String(item.id).startsWith("COL-DEMO-NOCITY-")).length, 3);
  assert.equal(firstCollateralIds.length, 3);
});

test("the no-city demo application is not restored after deletion", () => {
  const data = hydrateApplicationDemoData(clone(initialData));
  const application = data.applications.find((item) => item.number === "app-1126-019");
  assert.ok(application);
  const collateralIds = [...application.collateralIds];
  data.applications = data.applications.filter((item) => item.number !== "app-1126-019");

  hydrateApplicationDemoData(data, { savedState: { deletedApplicationIds: ["app-1126-019"] } });

  assert.equal(data.applications.some((item) => item.number === "app-1126-019"), false);
  assert.deepEqual(data.collaterals.filter((item) => collateralIds.includes(item.id)).map((item) => item.id), collateralIds);
});

test("saved valuation application without the seeded task stays without it after demo hydration", () => {
  const base = hydrateApplicationDemoData(clone(initialData));
  const application = base.applications.find((item) => item.id === "app-1126-016");
  assert.ok(base.tasks.some((task) => task.id === "c-1126-0007"), "fresh demo data keeps the seeded task");

  const savedApplication = { ...clone(application), taskIds: [] };
  const savedState = {
    applications: [savedApplication],
    tasks: base.tasks.filter((task) => task.id !== "c-1126-0007")
  };
  const restored = clone(base);
  const restoredApplicationIndex = restored.applications.findIndex((item) => item.id === savedApplication.id);
  restored.applications[restoredApplicationIndex] = clone(savedApplication);

  hydrateApplicationDemoData(restored, { savedState });

  assert.equal(restored.tasks.some((task) => task.id === "c-1126-0007"), false);
  assert.equal(restored.applications[restoredApplicationIndex].taskIds.includes("c-1126-0007"), false);
});

test("an unrelated saved task for the same application does not preserve the seeded valuation fixture", () => {
  const base = hydrateApplicationDemoData(clone(initialData));
  const application = base.applications.find((item) => item.id === "app-1126-016");
  const unrelatedTask = {
    id: "other-task",
    applicationId: application.id,
    applicationNumber: application.number
  };
  const savedApplication = { ...clone(application), taskIds: [unrelatedTask.id] };
  const savedState = { applications: [savedApplication], tasks: [unrelatedTask] };
  const restored = clone(base);
  restored.tasks = [...restored.tasks.filter((task) => task.id !== "c-1126-0007"), clone(unrelatedTask)];
  const restoredApplicationIndex = restored.applications.findIndex((item) => item.id === savedApplication.id);
  restored.applications[restoredApplicationIndex] = clone(savedApplication);

  hydrateApplicationDemoData(restored, { savedState });

  assert.equal(restored.tasks.some((task) => task.id === unrelatedTask.id), true);
  assert.equal(restored.tasks.some((task) => task.id === "c-1126-0007"), false);
  assert.deepEqual(restored.applications[restoredApplicationIndex].taskIds, [unrelatedTask.id]);
});

test("saved pledge links outside the deal collateral are discarded and replaced with related agreements", () => {
  const input = {
    applications: [{
      id: "app-stale-link",
      number: "app-stale-link",
      createdAt: "2026-10-10 09:00",
      collateralIds: ["COL-1", "COL-2"],
      deals: [{
        contractNumber: "CR-1",
        collateralIds: ["COL-1"],
        pledgeContractLinks: [
          { number: "ZL-WRONG", date: "2026-10-02", collateralIds: ["COL-2"] },
          { number: "ZL-STALE", date: "2026-10-03", collateralIds: ["COL-1"] },
          { number: "ZL-RELATED", date: "", collateralIds: ["COL-1"] }
        ]
      }]
    }],
    collaterals: [
      { id: "COL-1", pledgeContracts: [{ number: "ZL-RELATED", date: "2026-10-01" }] },
      { id: "COL-2", pledgeContracts: [{ number: "ZL-WRONG", date: "2026-10-02" }] }
    ]
  };

  const output = hydrateApplicationDemoData(clone(input));
  assert.deepEqual(output.applications[0].deals[0].pledgeContractLinks, [
    { number: "ZL-RELATED", date: "2026-10-01", collateralIds: ["COL-1"] }
  ]);
});
