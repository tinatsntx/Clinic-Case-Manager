import { describe, expect, it } from "vitest";
import {
  caseProofLimitedPilotGateControlSchema,
  caseProofLimitedPilotGateReasonCodeSchema,
  caseProofLimitedPilotGateStatusSchema,
  caseProofLimitedPilotKillCriterionSchema,
  caseProofLimitedPilotRouteTypeSchema,
  evaluateCaseProofLimitedPilotGate,
  isSafeCaseProofLimitedPilotGateResult,
  type CaseProofLimitedPilotGateResult
} from "../src/platform/caseProofLimitedPilotGate";

const requiredKillCriteria = [
  "owner_pause",
  "auth_or_role_failure",
  "cross_account_access",
  "phi_log_or_payload_leak",
  "backup_or_restore_gap",
  "unexpected_write_send_or_exchange",
  "lab_scope_mismatch",
  "ai_or_attachment_runtime_enabled"
] as const;

function approvals(overrides: Record<string, unknown> = {}) {
  return {
    baaVendorPostureConfirmed: true,
    backupOwnerAssigned: true,
    logReviewOwnerAssigned: true,
    rollbackOwnerAssigned: true,
    supportOwnerAssigned: true,
    roleRosterApproved: true,
    mfaPolicyApproved: true,
    phiProductionResourceGatePassed: true,
    finalSmokePassed: true,
    finalLogReviewPassed: true,
    freshBackupConfirmed: true,
    ...overrides
  };
}

function scope(overrides: Record<string, unknown> = {}) {
  return {
    pilotLabel: "pilot-scope-001",
    accountIds: ["doctor-office-account"],
    accountKinds: ["doctor_office"],
    labEntryIds: ["caseproof-lab-entry"],
    labEntryKinds: ["caseproof_lab"],
    labConnectionStatuses: ["active"],
    labVerificationStatuses: ["verified"],
    routeTypes: ["manual_case_entry"],
    maxPilotCases: 1,
    synthetic: false,
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    limitedPilotGateEnabled: true,
    ownerGoRecorded: true,
    scope: scope(),
    approvals: approvals(),
    killCriteria: [...requiredKillCriteria],
    ...overrides
  };
}

function expectNoPilotRuntime(result: CaseProofLimitedPilotGateResult): void {
  expect(result.pilotStartAllowed).toBe(false);
  expect(result.productionPhiEntryAllowed).toBe(false);
  expect(result.writesAllowed).toBe(false);
  expect(result.routeEnablementAllowed).toBe(false);
  expect(result.featureFlagEnablementAllowed).toBe(false);
  expect(result.labExchangeAllowed).toBe(false);
  expect(result.publicLinkAllowed).toBe(false);
  expect(result.attachmentStorageAllowed).toBe(false);
  expect(result.aiRuntimeAllowed).toBe(false);
  expect(result.sendAllowed).toBe(false);
  expect(JSON.stringify(result)).not.toMatch(
    /https?:|\/v1\/|endpoint|controller|server|database|migration|secret|credential|token|imageBase64|ocrText|rawPrompt|rawResponse|patient|case note/iu
  );
}

describe("CaseProof limited pilot gate", () => {
  it("keeps controlled statuses, routes, kill criteria, controls, and reason codes stable", () => {
    expect(caseProofLimitedPilotGateStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "eligible_draft"
    ]);
    expect(caseProofLimitedPilotRouteTypeSchema.options).toEqual([
      "read_only_web",
      "manual_case_entry",
      "iphone_backup_import"
    ]);
    expect(caseProofLimitedPilotKillCriterionSchema.options).toEqual([...requiredKillCriteria]);
    expect(caseProofLimitedPilotGateControlSchema.options).toEqual([
      "owner_go_required",
      "single_account_scope",
      "single_lab_scope",
      "single_route_type",
      "one_case_cap",
      "rollback_owner_required",
      "support_owner_required",
      "backup_owner_required",
      "log_review_owner_required",
      "baa_vendor_posture_required",
      "role_roster_required",
      "mfa_policy_required",
      "resource_gate_required",
      "final_smoke_required",
      "final_log_review_required",
      "fresh_backup_required",
      "kill_criteria_required",
      "disabled_by_default"
    ]);
    expect(caseProofLimitedPilotGateReasonCodeSchema.options).toEqual([
      "limited_pilot_disabled",
      "invalid_request",
      "owner_go_required",
      "pilot_scope_required",
      "single_account_required",
      "single_lab_required",
      "single_route_required",
      "one_case_cap_required",
      "doctor_office_account_required",
      "verified_caseproof_lab_required",
      "active_lab_connection_required",
      "production_scope_required",
      "client_scope_fields_forbidden",
      "seamless_candidate_not_send_permission",
      "baa_vendor_posture_required",
      "backup_owner_required",
      "log_review_owner_required",
      "rollback_owner_required",
      "support_owner_required",
      "role_roster_required",
      "mfa_policy_required",
      "resource_gate_required",
      "final_smoke_required",
      "final_log_review_required",
      "fresh_backup_required",
      "kill_criteria_required",
      "kill_criteria_incomplete",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed",
      "writes_forbidden",
      "route_enablement_forbidden",
      "feature_flag_enablement_forbidden",
      "lab_exchange_forbidden",
      "public_link_forbidden",
      "attachment_storage_forbidden",
      "ai_runtime_forbidden",
      "send_forbidden"
    ]);
  });

  it("returns a future eligible draft without allowing pilot start or PHI entry", () => {
    const result = evaluateCaseProofLimitedPilotGate(input());

    expect(result).toMatchObject({
      status: "eligible_draft",
      pilotLabel: "pilot-scope-001",
      accountId: "doctor-office-account",
      labEntryId: "caseproof-lab-entry",
      routeType: "manual_case_entry",
      maxPilotCases: 1,
      limitedPilotGateEligible: true
    });
    expect(result.requiredControls).toEqual(caseProofLimitedPilotGateControlSchema.options);
    expect(result.killCriteria).toEqual([...requiredKillCriteria]);
    expect(result.reasonCodes).toEqual([
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed",
      "writes_forbidden",
      "route_enablement_forbidden",
      "feature_flag_enablement_forbidden",
      "lab_exchange_forbidden",
      "public_link_forbidden",
      "attachment_storage_forbidden",
      "ai_runtime_forbidden",
      "send_forbidden"
    ]);
    expect(isSafeCaseProofLimitedPilotGateResult(result)).toBe(true);
    expectNoPilotRuntime(result);
  });

  it("keeps disabled and invalid requests fail-closed", () => {
    const disabled = evaluateCaseProofLimitedPilotGate(input({ limitedPilotGateEnabled: false }));
    expect(disabled.status).toBe("disabled_not_available");
    expect(disabled.reasonCodes).toEqual([
      "limited_pilot_disabled",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed"
    ]);
    expect(disabled.requiredControls).toEqual([]);
    expectNoPilotRuntime(disabled);

    const invalid = evaluateCaseProofLimitedPilotGate(input({ unexpectedRoute: "/v1/caseproof/pilot" }));
    expect(invalid.status).toBe("blocked");
    expect(invalid.reasonCodes).toEqual([
      "invalid_request",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed"
    ]);
    expectNoPilotRuntime(invalid);
  });

  it("blocks missing owner GO and incomplete operational approvals", () => {
    const result = evaluateCaseProofLimitedPilotGate(
      input({
        ownerGoRecorded: false,
        approvals: approvals({
          rollbackOwnerAssigned: false,
          supportOwnerAssigned: false,
          finalLogReviewPassed: false
        })
      })
    );

    expect(result.status).toBe("blocked");
    expect(result.reasonCodes).toEqual([
      "owner_go_required",
      "rollback_owner_required",
      "support_owner_required",
      "final_log_review_required",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed"
    ]);
    expectNoPilotRuntime(result);
  });

  it("blocks overbroad account, lab, route, and case scope", () => {
    const result = evaluateCaseProofLimitedPilotGate(
      input({
        scope: scope({
          accountIds: ["account-a", "account-b"],
          accountKinds: ["va_clinic"],
          labEntryIds: [],
          labEntryKinds: ["unmanaged_lab"],
          labConnectionStatuses: ["pending_invite"],
          labVerificationStatuses: ["revoked"],
          routeTypes: ["manual_case_entry", "read_only_web"],
          maxPilotCases: 2,
          synthetic: true,
          accountId: "client-supplied-account",
          labId: "client-supplied-lab",
          seamlessExchangeCandidate: true
        })
      })
    );

    expect(result.status).toBe("blocked");
    expect(result.reasonCodes).toEqual([
      "single_account_required",
      "single_lab_required",
      "single_route_required",
      "one_case_cap_required",
      "doctor_office_account_required",
      "verified_caseproof_lab_required",
      "active_lab_connection_required",
      "production_scope_required",
      "client_scope_fields_forbidden",
      "seamless_candidate_not_send_permission",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed"
    ]);
    expect(result.accountId).toBeNull();
    expect(result.labEntryId).toBeNull();
    expect(result.routeType).toBeNull();
    expectNoPilotRuntime(result);
  });

  it("requires complete kill criteria", () => {
    const missingCriteria = evaluateCaseProofLimitedPilotGate(
      input({ killCriteria: ["owner_pause", "auth_or_role_failure"] })
    );
    expect(missingCriteria.status).toBe("blocked");
    expect(missingCriteria.killCriteria).toEqual(["owner_pause", "auth_or_role_failure"]);
    expect(missingCriteria.reasonCodes).toEqual([
      "kill_criteria_incomplete",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed"
    ]);
    expectNoPilotRuntime(missingCriteria);

    const noCriteria = evaluateCaseProofLimitedPilotGate(input({ killCriteria: [] }));
    expect(noCriteria.reasonCodes).toEqual([
      "kill_criteria_required",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed"
    ]);
  });

  it("returns frozen deterministic decisions with copied arrays", () => {
    const first = evaluateCaseProofLimitedPilotGate(input());
    const second = evaluateCaseProofLimitedPilotGate(input());

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(Object.isFrozen(first.requiredControls)).toBe(true);
    expect(() =>
      (first.reasonCodes as CaseProofLimitedPilotGateResult["reasonCodes"] & string[]).push("invalid_request")
    ).toThrow();
    expect(evaluateCaseProofLimitedPilotGate(input())).toEqual(second);
  });
});
