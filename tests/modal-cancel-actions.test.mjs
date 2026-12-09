import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

function extractFunction(name, nextName) {
  const start = app.indexOf(`function ${name}(`);
  const end = app.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source must exist`);
  return app.slice(start, end);
}

const modalRenderers = [
  ["renderMobileInspectionReworkModal", "submitMobileInspectionRework", 1],
  ["renderCollateralRegistryPickerModal", "createNewCollateralDraft", 1],
  ["renderNewCollateralModal", "updateNewCollateralDraftField", 1],
  ["renderPledgeContractDeactivationModal", "renderApplicationCollateralExclusionModal", 1],
  ["renderApplicationCollateralExclusionModal", "renderImportCollateralsModal", 1],
  ["renderImportCollateralsModal", "renderMobileInspectionModal", 1],
  ["renderTaskExpertDocumentPreviewModal", "renderModal", 1],
  ["renderInspectionBulkUpdateModal", "openInspectionBulkUpdate", 1],
  ["renderEgrnOrderModal", "renderApplicationPledgeContractModal", 1],
  ["renderApplicationPledgeContractModal", "renderDeferTaskModal", 1],
  ["renderDeferTaskModal", "renderReopenTaskModal", 1],
  ["renderReopenTaskModal", "renderTaskRevisionModal", 1],
  ["renderTaskRevisionModal", "renderReturnToInitiatorModal", 1],
  ["renderReturnToInitiatorModal", "renderSubtaskModal", 1],
  ["renderSubtaskModal", "renderApplicationReturnModal", 1],
  ["renderApplicationReturnModal", "renderApplicationTaskCreateModal", 1],
  ["renderApplicationTaskCreateModal", "renderExcludeApplicationTaskModal", 2],
  ["renderExcludeApplicationTaskModal", "renderReassignModal", 1],
  ["renderReassignModal", "renderInspectionVisitMethodField", 1],
  ["renderTaskParticipantModal", "renderApproverModal", 1],
  ["renderApproverModal", "renderToasts", 1]
];

const cancelButton = /<button\b(?=[^>]*data-action="(?:close-modal|cancel-[^"]+)")[^>]*>\s*Отмена\s*<\/button>/gs;

test("each task/application modal variant has a bottom-right Отмена and no Закрыть button", () => {
  for (const [renderer, nextRenderer, expectedCancelCount] of modalRenderers) {
    const source = extractFunction(renderer, nextRenderer);
    assert.equal([...source.matchAll(cancelButton)].length, expectedCancelCount, `${renderer} cancel controls`);
    assert.match(source, /class="modal-actions"/, `${renderer} must place actions in the modal footer`);
    assert.doesNotMatch(source, /<button\b[^>]*>\s*Закрыть\s*<\/button>/s, `${renderer} must not render a separate Закрыть button`);
  }
});

test("conditional delete and follow-up dialogs also have Отмена and retain their primary actions", () => {
  const source = extractFunction("renderModal", "renderInspectionBulkUpdateModal");
  assert.equal([...source.matchAll(cancelButton)].length, 2);
  assert.match(source, /data-action="confirm-delete-application"/);
  assert.match(source, /data-action="submit-followup"/);
  assert.doesNotMatch(source, /<button\b[^>]*>\s*Закрыть\s*<\/button>/s);
});

test("nested confirmation modals preserve their dedicated cancel handlers", () => {
  const pledgeExclusion = extractFunction("renderPledgeContractDeactivationModal", "renderApplicationCollateralExclusionModal");
  const applicationExclusion = extractFunction("renderApplicationCollateralExclusionModal", "renderImportCollateralsModal");
  const taskExclusion = extractFunction("renderExcludeApplicationTaskModal", "renderReassignModal");
  assert.match(pledgeExclusion, /data-action="cancel-pledge-contract-deactivation"[^>]*>Отмена<\/button>/);
  assert.match(applicationExclusion, /data-action="cancel-application-collateral-exclusion"[^>]*>Отмена<\/button>/);
  assert.match(taskExclusion, /data-action="cancel-exclude-application-task"[^>]*>Отмена<\/button>/);
});

test("cancel actions close only their modal or restore its parent without confirming changes", () => {
  const cancelFunction = extractFunction("cancelPledgeContractDeactivation", "handleModalCancelAction");
  const cancelHandler = extractFunction("handleModalCancelAction", "submitPledgeContractDeactivation");
  const context = {
    state: { modal: null },
    submitPledgeContractDeactivation: () => assert.fail("cancel must not submit contract deactivation"),
    confirmExcludeApplicationTask: () => assert.fail("cancel must not exclude the task")
  };
  vm.runInNewContext(`${cancelFunction}\n${cancelHandler}\nglobalThis.cancelAction = handleModalCancelAction;`, context);

  context.state.modal = { type: "applicationTaskCreate", applicationId: "app-1" };
  assert.equal(context.cancelAction("close-modal"), true);
  assert.equal(context.state.modal, null);

  context.state.modal = { type: "applicationCollateralExclusion", applicationId: "app-1" };
  assert.equal(context.cancelAction("cancel-application-collateral-exclusion"), true);
  assert.equal(context.state.modal, null);

  context.state.modal = { type: "excludeApplicationTask", applicationId: "app-1", taskId: "s-1" };
  assert.equal(context.cancelAction("cancel-exclude-application-task"), true);
  assert.equal(context.state.modal, null);

  const parentModal = { type: "newCollateral", context: "application", collateralId: "col-1" };
  context.state.modal = { type: "pledgeContractDeactivation", editorModal: parentModal, collateralId: "col-1" };
  assert.equal(context.cancelAction("cancel-pledge-contract-deactivation"), true);
  assert.equal(JSON.stringify(context.state.modal), JSON.stringify(parentModal));

  assert.equal(context.cancelAction("confirm-exclude-application-task"), false);
  assert.equal(JSON.stringify(context.state.modal), JSON.stringify(parentModal));
  assert.match(app, /if \(handleModalCancelAction\(action\)\)\s*\{\s*render\(\);\s*return;/);
});
