import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofAttachmentPhotoControlSchema,
  caseProofAttachmentPhotoEvidenceKindSchema,
  caseProofAttachmentPhotoReasonCodeSchema,
  caseProofAttachmentPhotoStatusSchema,
  evaluateCaseProofAttachmentPhotoContract,
  isSafeCaseProofAttachmentPhotoContractResult,
  type CaseProofAttachmentPhotoContractResult,
  type CaseProofAttachmentPhotoEvidenceKind,
  type CaseProofAttachmentPhotoPacketScope
} from "../src/platform/caseProofAttachmentPhotoContract";

const twoMegabytes = 2 * 1024 * 1024;

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "synthetic-dental-office",
    accountKind: "doctor_office",
    userId: "synthetic-user",
    membershipRole: "operator",
    ...overrides
  };
}

function packetScope(overrides: Partial<CaseProofAttachmentPhotoPacketScope> = {}): CaseProofAttachmentPhotoPacketScope {
  return {
    packetId: "synthetic-packet",
    sourceAccountId: "synthetic-dental-office",
    targetLabId: "synthetic-unmanaged-lab",
    routingMode: "unmanaged_lab",
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    attachmentsEnabled: true,
    standingPermissionConfirmed: true,
    accountScope: account(),
    packetScope: packetScope(),
    evidenceKind: "photo_expected" satisfies CaseProofAttachmentPhotoEvidenceKind,
    requirementKey: "prep_photo",
    requestedMaxSizeBytes: twoMegabytes,
    requestedRetentionDays: 14,
    ...overrides
  };
}

function expectNoRuntime(decision: CaseProofAttachmentPhotoContractResult): void {
  expect(decision.uploadAllowed).toBe(false);
  expect(decision.downloadAllowed).toBe(false);
  expect(decision.storageAllowed).toBe(false);
  expect(decision.previewAllowed).toBe(false);
  expect(decision.persistenceAllowed).toBe(false);
  expect(decision.publicAccessEnabled).toBe(false);
  expect(decision.aiProcessingAllowed).toBe(false);
  expect(decision.reasonCodes).toContain("attachment_not_stored");
  expect(JSON.stringify(decision)).not.toMatch(
    /https?:|\/v1\/|endpoint|controller|server|database|migration|email|sms|base64|payload|rawBytes|fileBytes|photoBytes|attachmentBytes|secret|credential|token/iu
  );
}

describe("CaseProof attachment/photo contract", () => {
  it("keeps controlled evidence kinds, statuses, reason codes, and controls stable", () => {
    expect(caseProofAttachmentPhotoEvidenceKindSchema.options).toEqual([
      "photo_expected",
      "scan_or_impression_expected",
      "document_expected"
    ]);
    expect(caseProofAttachmentPhotoStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "eligible_draft"
    ]);
    expect(caseProofAttachmentPhotoControlSchema.options).toEqual([
      "max_size_cap",
      "allowlisted_evidence_kind",
      "exif_strip_before_intake",
      "malware_scan_before_acceptance",
      "encrypted_storage_required",
      "retention_window_required",
      "authenticated_download_only",
      "no_public_urls",
      "metadata_only_audit",
      "no_phi_in_metadata",
      "staff_review_before_use",
      "baa_storage_posture_required"
    ]);
    expect(caseProofAttachmentPhotoReasonCodeSchema.options).toEqual([
      "attachments_disabled",
      "disabled_before_scope",
      "standing_permission_required",
      "invalid_request",
      "invalid_account_scope",
      "source_account_scope_required",
      "invalid_packet_scope",
      "account_scope_blocked",
      "invalid_evidence_kind",
      "invalid_requirement_key",
      "requirement_not_attachment_evidence",
      "max_size_required",
      "max_size_out_of_range",
      "retention_required",
      "retention_out_of_range",
      "upload_not_enabled",
      "download_not_enabled",
      "storage_not_enabled",
      "public_access_forbidden",
      "metadata_only_audit_required",
      "no_phi_in_metadata",
      "exif_strip_required",
      "malware_scan_required",
      "encryption_required",
      "retention_window_required",
      "baa_posture_required",
      "staff_review_required",
      "attachment_not_stored"
    ]);
  });

  it("returns a future eligible draft for allowlisted packet evidence without enabling attachment behavior", () => {
    const decision = evaluateCaseProofAttachmentPhotoContract(input());

    expect(decision).toMatchObject({
      status: "eligible_draft",
      evidenceKind: "photo_expected",
      requirementKey: "prep_photo",
      maxSizeBytes: twoMegabytes,
      retentionDays: 14,
      attachmentPhotoContractEligible: true
    });
    expect(decision.requiredControls).toEqual([
      "max_size_cap",
      "allowlisted_evidence_kind",
      "exif_strip_before_intake",
      "malware_scan_before_acceptance",
      "encrypted_storage_required",
      "retention_window_required",
      "authenticated_download_only",
      "no_public_urls",
      "metadata_only_audit",
      "no_phi_in_metadata",
      "staff_review_before_use",
      "baa_storage_posture_required"
    ]);
    expect(decision.reasonCodes).toEqual([
      "upload_not_enabled",
      "download_not_enabled",
      "storage_not_enabled",
      "public_access_forbidden",
      "metadata_only_audit_required",
      "no_phi_in_metadata",
      "exif_strip_required",
      "malware_scan_required",
      "encryption_required",
      "retention_window_required",
      "baa_posture_required",
      "staff_review_required",
      "attachment_not_stored"
    ]);
    expect(isSafeCaseProofAttachmentPhotoContractResult(decision)).toBe(true);
    expectNoRuntime(decision);
  });

  it("keeps disabled and missing-standing-permission attachment behavior fail-closed", () => {
    const disabled = evaluateCaseProofAttachmentPhotoContract(
      input({ attachmentsEnabled: false, accountScope: { accountId: "bad" } })
    );
    expect(disabled.status).toBe("disabled_not_available");
    expect(disabled.reasonCodes).toEqual([
      "attachments_disabled",
      "disabled_before_scope",
      "attachment_not_stored"
    ]);
    expect(disabled.requiredControls).toEqual([]);
    expectNoRuntime(disabled);

    const noStandingPermission = evaluateCaseProofAttachmentPhotoContract(
      input({ standingPermissionConfirmed: false })
    );
    expect(noStandingPermission.status).toBe("blocked");
    expect(noStandingPermission.reasonCodes).toEqual(["standing_permission_required", "attachment_not_stored"]);
    expectNoRuntime(noStandingPermission);
  });

  it("requires valid source account and packet scope", () => {
    expect(evaluateCaseProofAttachmentPhotoContract(input({ accountScope: { accountId: "" } })).reasonCodes).toEqual([
      "invalid_account_scope",
      "attachment_not_stored"
    ]);
    expect(
      evaluateCaseProofAttachmentPhotoContract(input({ accountScope: account({ accountKind: "dental_lab" }) })).reasonCodes
    ).toEqual(["source_account_scope_required", "attachment_not_stored"]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ packetScope: { packetId: "" } })).reasonCodes).toEqual([
      "invalid_packet_scope",
      "attachment_not_stored"
    ]);
    expect(
      evaluateCaseProofAttachmentPhotoContract(
        input({ packetScope: packetScope({ sourceAccountId: "synthetic-other-office" }) })
      ).reasonCodes
    ).toEqual(["account_scope_blocked", "attachment_not_stored"]);
  });

  it("requires allowlisted attachment requirement evidence from existing templates", () => {
    expect(evaluateCaseProofAttachmentPhotoContract(input({ evidenceKind: "raw_photo" })).reasonCodes).toEqual([
      "invalid_evidence_kind",
      "attachment_not_stored"
    ]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ requirementKey: "" })).reasonCodes).toEqual([
      "invalid_requirement_key",
      "attachment_not_stored"
    ]);
    expect(
      evaluateCaseProofAttachmentPhotoContract(input({ evidenceKind: "photo_expected", requirementKey: "patient_display_key" }))
        .reasonCodes
    ).toEqual(["requirement_not_attachment_evidence", "attachment_not_stored"]);
    expect(
      evaluateCaseProofAttachmentPhotoContract(input({ evidenceKind: "scan_or_impression_expected", requirementKey: "scan_or_impression" }))
        .status
    ).toBe("eligible_draft");
  });

  it("blocks raw file-shaped input and unsafe size or retention windows", () => {
    expect(evaluateCaseProofAttachmentPhotoContract(input({ fileName: "case.jpg" })).reasonCodes).toEqual([
      "invalid_request",
      "attachment_not_stored"
    ]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ rawBytes: "do-not-accept" })).reasonCodes).toEqual([
      "invalid_request",
      "attachment_not_stored"
    ]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ requestedMaxSizeBytes: "2097152" })).reasonCodes).toEqual([
      "max_size_required",
      "attachment_not_stored"
    ]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ requestedMaxSizeBytes: 0 })).reasonCodes).toEqual([
      "max_size_out_of_range",
      "attachment_not_stored"
    ]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ requestedMaxSizeBytes: twoMegabytes + 1 })).reasonCodes).toEqual([
      "max_size_out_of_range",
      "attachment_not_stored"
    ]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ requestedRetentionDays: "14" })).reasonCodes).toEqual([
      "retention_required",
      "attachment_not_stored"
    ]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ requestedRetentionDays: 0 })).reasonCodes).toEqual([
      "retention_out_of_range",
      "attachment_not_stored"
    ]);
    expect(evaluateCaseProofAttachmentPhotoContract(input({ requestedRetentionDays: 31 })).reasonCodes).toEqual([
      "retention_out_of_range",
      "attachment_not_stored"
    ]);
  });

  it("returns frozen deterministic decisions with copied arrays", () => {
    const first = evaluateCaseProofAttachmentPhotoContract(input());
    const second = evaluateCaseProofAttachmentPhotoContract(input());

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(Object.isFrozen(first.requiredControls)).toBe(true);
    expect(() =>
      (first.reasonCodes as CaseProofAttachmentPhotoContractResult["reasonCodes"] & string[]).push("invalid_request")
    ).toThrow();
    expect(evaluateCaseProofAttachmentPhotoContract(input())).toEqual(second);
  });
});
