import { describe, expect, it } from "vitest";
import type { AiCaseReviewInputManifest } from "../src/platform/aiCasePacketReview";
import {
  caseProofAiRuntimeGateControlSchema,
  caseProofAiRuntimeGateReasonCodeSchema,
  caseProofAiRuntimeGateStatusSchema,
  caseProofAiRuntimeRedactionModeSchema,
  evaluateCaseProofAiRuntimeGate,
  isSafeCaseProofAiRuntimeGateResult,
  type CaseProofAiRuntimeGateResult
} from "../src/platform/caseProofAiRuntimeGate";

function manifest(overrides: Partial<AiCaseReviewInputManifest> = {}): AiCaseReviewInputManifest {
  return {
    manifestId: "ai-runtime-manifest-001",
    packetId: "synthetic-packet",
    reviewContext: "pre_ship_review",
    templateKey: "single_crown",
    payloadIncluded: false,
    expectedEvidence: [
      {
        requirementKey: "case_packet_fields",
        evidenceCategory: "case_packet_scalar_fields",
        required: true,
        labelCode: "case_fields"
      },
      {
        requirementKey: "scan_or_impression",
        evidenceCategory: "scan_or_impression",
        required: true,
        labelCode: "scan_or_impression"
      }
    ],
    availableEvidence: [
      {
        evidenceId: "metadata-only-fields",
        evidenceCategory: "case_packet_scalar_fields",
        labelCode: "case_fields",
        payloadIncluded: false
      }
    ],
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    aiRuntimeEnabled: true,
    standingPermissionConfirmed: true,
    manifest: manifest(),
    requestedRetentionDays: 3,
    redactionMode: "metadata_only",
    ...overrides
  };
}

function expectNoRuntime(result: CaseProofAiRuntimeGateResult): void {
  expect(result.modelInvocationAllowed).toBe(false);
  expect(result.routeAllowed).toBe(false);
  expect(result.promptStorageAllowed).toBe(false);
  expect(result.responseStorageAllowed).toBe(false);
  expect(result.resultPersistenceAllowed).toBe(false);
  expect(result.externalAiAllowed).toBe(false);
  expect(result.autonomousApprovalAllowed).toBe(false);
  expect(result.caseDecisionAllowed).toBe(false);
  expect(result.sensitivePayloadAccepted).toBe(false);
  expect(result.reasonCodes).toContain("ai_result_not_stored");
  expect(JSON.stringify(result)).not.toMatch(
    /https?:|\/v1\/|endpoint|controller|server|database|migration|OPENAI|AI_PROXY|promptText|rawPrompt|rawResponse|ocrText|imageBase64|base64|fileBytes|secret|credential|token/iu
  );
}

describe("CaseProof AI runtime gate", () => {
  it("keeps controlled statuses, redaction mode, reason codes, and controls stable", () => {
    expect(caseProofAiRuntimeGateStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "eligible_draft"
    ]);
    expect(caseProofAiRuntimeRedactionModeSchema.value).toBe("metadata_only");
    expect(caseProofAiRuntimeGateControlSchema.options).toEqual([
      "metadata_only_manifest",
      "payload_minimization",
      "no_raw_prompt_storage",
      "no_raw_response_storage",
      "no_result_persistence",
      "no_model_invocation",
      "upstream_error_redaction",
      "metadata_only_audit",
      "human_review_required",
      "retention_window_required",
      "sensitive_payload_forbidden",
      "disabled_by_default"
    ]);
    expect(caseProofAiRuntimeGateReasonCodeSchema.options).toEqual([
      "ai_runtime_disabled",
      "disabled_before_manifest",
      "standing_permission_required",
      "invalid_request",
      "invalid_manifest",
      "payload_not_allowed",
      "retention_required",
      "retention_out_of_range",
      "redaction_mode_required",
      "redaction_mode_invalid",
      "model_invocation_not_enabled",
      "route_not_enabled",
      "prompt_storage_forbidden",
      "response_storage_forbidden",
      "result_storage_forbidden",
      "external_ai_disabled",
      "metadata_only_audit_required",
      "upstream_error_redaction_required",
      "human_review_required",
      "autonomous_approval_forbidden",
      "case_decision_forbidden",
      "sensitive_payload_forbidden",
      "ai_result_not_stored"
    ]);
  });

  it("returns a future eligible draft for metadata-only manifests without enabling AI runtime", () => {
    const result = evaluateCaseProofAiRuntimeGate(input());

    expect(result).toMatchObject({
      status: "eligible_draft",
      manifestId: "ai-runtime-manifest-001",
      reviewContext: "pre_ship_review",
      templateKey: "single_crown",
      redactionMode: "metadata_only",
      retentionDays: 3,
      aiRuntimeGateEligible: true
    });
    expect(result.requiredControls).toEqual([
      "metadata_only_manifest",
      "payload_minimization",
      "no_raw_prompt_storage",
      "no_raw_response_storage",
      "no_result_persistence",
      "no_model_invocation",
      "upstream_error_redaction",
      "metadata_only_audit",
      "human_review_required",
      "retention_window_required",
      "sensitive_payload_forbidden",
      "disabled_by_default"
    ]);
    expect(result.reasonCodes).toEqual([
      "model_invocation_not_enabled",
      "route_not_enabled",
      "prompt_storage_forbidden",
      "response_storage_forbidden",
      "result_storage_forbidden",
      "external_ai_disabled",
      "metadata_only_audit_required",
      "upstream_error_redaction_required",
      "human_review_required",
      "autonomous_approval_forbidden",
      "case_decision_forbidden",
      "sensitive_payload_forbidden",
      "ai_result_not_stored"
    ]);
    expect(isSafeCaseProofAiRuntimeGateResult(result)).toBe(true);
    expectNoRuntime(result);
  });

  it("keeps disabled and missing-standing-permission AI runtime fail-closed", () => {
    const disabled = evaluateCaseProofAiRuntimeGate(input({ aiRuntimeEnabled: false, manifest: { imageBase64: "bad" } }));
    expect(disabled.status).toBe("disabled_not_available");
    expect(disabled.reasonCodes).toEqual([
      "ai_runtime_disabled",
      "disabled_before_manifest",
      "ai_result_not_stored"
    ]);
    expect(disabled.requiredControls).toEqual([]);
    expectNoRuntime(disabled);

    const noStandingPermission = evaluateCaseProofAiRuntimeGate(input({ standingPermissionConfirmed: false }));
    expect(noStandingPermission.status).toBe("blocked");
    expect(noStandingPermission.reasonCodes).toEqual(["standing_permission_required", "ai_result_not_stored"]);
    expectNoRuntime(noStandingPermission);
  });

  it("blocks invalid requests, invalid manifests, and raw payload markers", () => {
    expect(evaluateCaseProofAiRuntimeGate(input({ rawPrompt: "do not accept" })).reasonCodes).toEqual([
      "invalid_request",
      "ai_result_not_stored"
    ]);
    expect(evaluateCaseProofAiRuntimeGate(input({ manifest: { manifestId: "" } })).reasonCodes).toEqual([
      "invalid_manifest",
      "ai_result_not_stored"
    ]);
    expect(
      evaluateCaseProofAiRuntimeGate(input({ manifest: { ...manifest(), availableEvidence: [{ imageBase64: "abc" }] } }))
        .reasonCodes
    ).toEqual(["payload_not_allowed", "ai_result_not_stored"]);
    expect(evaluateCaseProofAiRuntimeGate(input({ manifest: { ...manifest(), payloadIncluded: true } })).reasonCodes)
      .toEqual(["payload_not_allowed", "ai_result_not_stored"]);
  });

  it("requires metadata-only redaction and a short retention window", () => {
    expect(evaluateCaseProofAiRuntimeGate(input({ redactionMode: undefined })).reasonCodes).toEqual([
      "redaction_mode_required",
      "ai_result_not_stored"
    ]);
    expect(evaluateCaseProofAiRuntimeGate(input({ redactionMode: "raw_output_allowed" })).reasonCodes).toEqual([
      "redaction_mode_invalid",
      "ai_result_not_stored"
    ]);
    expect(evaluateCaseProofAiRuntimeGate(input({ requestedRetentionDays: "3" })).reasonCodes).toEqual([
      "retention_required",
      "ai_result_not_stored"
    ]);
    expect(evaluateCaseProofAiRuntimeGate(input({ requestedRetentionDays: 0 })).reasonCodes).toEqual([
      "retention_out_of_range",
      "ai_result_not_stored"
    ]);
    expect(evaluateCaseProofAiRuntimeGate(input({ requestedRetentionDays: 8 })).reasonCodes).toEqual([
      "retention_out_of_range",
      "ai_result_not_stored"
    ]);
  });

  it("returns frozen deterministic decisions with copied arrays", () => {
    const first = evaluateCaseProofAiRuntimeGate(input());
    const second = evaluateCaseProofAiRuntimeGate(input());

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(Object.isFrozen(first.requiredControls)).toBe(true);
    expect(() =>
      (first.reasonCodes as CaseProofAiRuntimeGateResult["reasonCodes"] & string[]).push("invalid_request")
    ).toThrow();
    expect(evaluateCaseProofAiRuntimeGate(input())).toEqual(second);
  });
});
