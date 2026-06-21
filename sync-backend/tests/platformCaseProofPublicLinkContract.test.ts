import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofPublicLinkControlSchema,
  caseProofPublicLinkPurposeSchema,
  caseProofPublicLinkReasonCodeSchema,
  caseProofPublicLinkStatusSchema,
  evaluateCaseProofPublicLinkContract,
  isSafeCaseProofPublicLinkContractResult,
  type CaseProofPublicLinkContractResult,
  type CaseProofPublicLinkPurpose
} from "../src/platform/caseProofPublicLinkContract";
import type { CaseProofRoutingDecision } from "../src/platform/caseProofRoutingDecision";

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "synthetic-dental-office",
    accountKind: "doctor_office",
    userId: "synthetic-user",
    membershipRole: "operator",
    ...overrides
  };
}

function routingDecision(
  overrides: Partial<CaseProofRoutingDecision> = {}
): CaseProofRoutingDecision {
  return {
    decisionId: "decision:synthetic-packet:synthetic-unmanaged-lab:single_crown",
    packetId: "synthetic-packet",
    sourceAccountId: "synthetic-dental-office",
    targetLabId: "synthetic-unmanaged-lab",
    decisionStatus: "manual_packet_only",
    routingMode: "unmanaged_lab",
    manualPacketAllowed: true,
    seamlessExchangeEligible: false,
    missingInfoDraftAvailable: false,
    humanReviewRequired: true,
    autonomousSendAllowed: false,
    productionApprovalAllowed: false,
    reasonCodes: [
      "unmanaged_lab_manual_only",
      "packet_ready_for_human_review",
      "human_review_required",
      "autonomous_send_forbidden",
      "production_approval_forbidden"
    ],
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    publicLinksEnabled: true,
    standingPermissionConfirmed: true,
    accountScope: account(),
    routingDecision: routingDecision(),
    purpose: "unmanaged_lab_acknowledgement" satisfies CaseProofPublicLinkPurpose,
    requestedTtlMinutes: 30,
    ...overrides
  };
}

function expectNoIssuance(decision: CaseProofPublicLinkContractResult): void {
  expect(decision.linkIssuanceAllowed).toBe(false);
  expect(decision.publicAccessEnabled).toBe(false);
  expect(decision.urlGenerated).toBe(false);
  expect(decision.persistenceAllowed).toBe(false);
  expect(decision.sendAllowed).toBe(false);
  expect(decision.reasonCodes).toContain("link_not_issued");
  expect(JSON.stringify(decision)).not.toMatch(
    /https?:|\/v1\/|endpoint|controller|server|database|migration|auth|email|sms|upload|storage|image|ocr|model|secret|credential|token/iu
  );
}

describe("CaseProof public-link contract", () => {
  it("keeps controlled purposes, statuses, reason codes, and controls stable", () => {
    expect(caseProofPublicLinkPurposeSchema.options).toEqual([
      "unmanaged_lab_acknowledgement",
      "unmanaged_lab_missing_info_response",
      "unmanaged_lab_return_date_response"
    ]);
    expect(caseProofPublicLinkStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "eligible_draft"
    ]);
    expect(caseProofPublicLinkControlSchema.options).toEqual([
      "single_purpose",
      "short_lived",
      "revocable",
      "rate_limited",
      "metadata_only_audit",
      "no_index_no_cache",
      "no_phi_in_public_surface",
      "staff_review_before_issue"
    ]);
    expect(caseProofPublicLinkReasonCodeSchema.options).toEqual([
      "public_links_disabled",
      "disabled_before_scope",
      "standing_permission_required",
      "invalid_request",
      "invalid_account_scope",
      "doctor_office_scope_required",
      "account_scope_blocked",
      "invalid_routing_decision",
      "invalid_purpose",
      "ttl_required",
      "ttl_out_of_range",
      "manual_packet_route_required",
      "caseproof_exchange_forbidden",
      "in_house_link_forbidden",
      "missing_info_draft_required",
      "human_review_required",
      "autonomous_send_forbidden",
      "production_approval_forbidden",
      "single_purpose_required",
      "short_lived_required",
      "revocation_required",
      "audit_required",
      "rate_limit_required",
      "no_index_no_cache_required",
      "no_phi_in_public_surface",
      "link_not_issued"
    ]);
  });

  it("returns a future eligible draft for an owner-approved unmanaged manual route without issuing a link", () => {
    const decision = evaluateCaseProofPublicLinkContract(input());

    expect(decision).toMatchObject({
      status: "eligible_draft",
      purpose: "unmanaged_lab_acknowledgement",
      ttlMinutes: 30,
      publicLinkContractEligible: true
    });
    expect(decision.requiredControls).toEqual([
      "single_purpose",
      "short_lived",
      "revocable",
      "rate_limited",
      "metadata_only_audit",
      "no_index_no_cache",
      "no_phi_in_public_surface",
      "staff_review_before_issue"
    ]);
    expect(decision.reasonCodes).toEqual([
      "human_review_required",
      "autonomous_send_forbidden",
      "production_approval_forbidden",
      "single_purpose_required",
      "short_lived_required",
      "revocation_required",
      "audit_required",
      "rate_limit_required",
      "no_index_no_cache_required",
      "no_phi_in_public_surface",
      "link_not_issued"
    ]);
    expect(isSafeCaseProofPublicLinkContractResult(decision)).toBe(true);
    expectNoIssuance(decision);
  });

  it("keeps disabled and missing-standing-permission public links fail-closed before eligibility", () => {
    const disabled = evaluateCaseProofPublicLinkContract(
      input({ publicLinksEnabled: false, accountScope: { accountId: "bad" } })
    );
    expect(disabled.status).toBe("disabled_not_available");
    expect(disabled.reasonCodes).toEqual([
      "public_links_disabled",
      "disabled_before_scope",
      "link_not_issued"
    ]);
    expect(disabled.requiredControls).toEqual([]);
    expectNoIssuance(disabled);

    const noStandingPermission = evaluateCaseProofPublicLinkContract(
      input({ standingPermissionConfirmed: false })
    );
    expect(noStandingPermission.status).toBe("blocked");
    expect(noStandingPermission.reasonCodes).toEqual(["standing_permission_required", "link_not_issued"]);
    expectNoIssuance(noStandingPermission);
  });

  it("requires valid doctor-office account scope and matching routing scope", () => {
    expect(evaluateCaseProofPublicLinkContract(input({ accountScope: { accountId: "" } })).reasonCodes).toEqual([
      "invalid_account_scope",
      "link_not_issued"
    ]);
    expect(
      evaluateCaseProofPublicLinkContract(input({ accountScope: account({ accountKind: "dental_lab" }) })).reasonCodes
    ).toEqual(["doctor_office_scope_required", "link_not_issued"]);
    expect(
      evaluateCaseProofPublicLinkContract(
        input({
          routingDecision: routingDecision({ sourceAccountId: "synthetic-other-office" })
        })
      ).reasonCodes
    ).toEqual(["account_scope_blocked", "link_not_issued"]);
  });

  it("blocks invalid request shape, purpose, routing decision, and ttl", () => {
    expect(evaluateCaseProofPublicLinkContract(input({ token: "do-not-accept" })).reasonCodes).toEqual([
      "invalid_request",
      "link_not_issued"
    ]);
    expect(evaluateCaseProofPublicLinkContract(input({ purpose: "case_packet_review" })).reasonCodes).toEqual([
      "invalid_purpose",
      "link_not_issued"
    ]);
    expect(evaluateCaseProofPublicLinkContract(input({ routingDecision: { decisionId: "" } })).reasonCodes).toEqual([
      "invalid_routing_decision",
      "link_not_issued"
    ]);
    expect(evaluateCaseProofPublicLinkContract(input({ requestedTtlMinutes: "30" })).reasonCodes).toEqual([
      "ttl_required",
      "link_not_issued"
    ]);
    expect(evaluateCaseProofPublicLinkContract(input({ requestedTtlMinutes: 4 })).reasonCodes).toEqual([
      "ttl_out_of_range",
      "link_not_issued"
    ]);
    expect(evaluateCaseProofPublicLinkContract(input({ requestedTtlMinutes: 4321 })).reasonCodes).toEqual([
      "ttl_out_of_range",
      "link_not_issued"
    ]);
  });

  it("limits eligibility to unmanaged manual routes and blocks CaseProof exchange or in-house paths", () => {
    expect(
      evaluateCaseProofPublicLinkContract(
        input({
          routingDecision: routingDecision({
            decisionStatus: "seamless_exchange_candidate",
            routingMode: "caseproof_lab",
            seamlessExchangeEligible: true
          })
        })
      ).reasonCodes
    ).toEqual(["caseproof_exchange_forbidden", "link_not_issued"]);
    expect(
      evaluateCaseProofPublicLinkContract(
        input({
          routingDecision: routingDecision({
            decisionStatus: "in_house_internal",
            routingMode: "in_house_lab"
          })
        })
      ).reasonCodes
    ).toEqual(["in_house_link_forbidden", "link_not_issued"]);
    expect(
      evaluateCaseProofPublicLinkContract(
        input({
          routingDecision: routingDecision({
            decisionStatus: "human_review_required",
            manualPacketAllowed: false
          })
        })
      ).reasonCodes
    ).toEqual(["manual_packet_route_required", "link_not_issued"]);
  });

  it("requires a missing-info draft for missing-info response purposes", () => {
    const blocked = evaluateCaseProofPublicLinkContract(
      input({ purpose: "unmanaged_lab_missing_info_response" })
    );
    expect(blocked.reasonCodes).toEqual(["missing_info_draft_required", "link_not_issued"]);

    const eligible = evaluateCaseProofPublicLinkContract(
      input({
        purpose: "unmanaged_lab_missing_info_response",
        routingDecision: routingDecision({
          decisionStatus: "draft_missing_info",
          missingInfoDraftAvailable: true
        })
      })
    );
    expect(eligible.status).toBe("eligible_draft");
    expect(eligible.publicLinkContractEligible).toBe(true);
    expectNoIssuance(eligible);
  });

  it("returns frozen deterministic decisions with copied arrays", () => {
    const first = evaluateCaseProofPublicLinkContract(input());
    const second = evaluateCaseProofPublicLinkContract(input());

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(Object.isFrozen(first.requiredControls)).toBe(true);
    expect(() => (first.reasonCodes as CaseProofPublicLinkContractResult["reasonCodes"] & string[]).push("invalid_request"))
      .toThrow();
    expect(evaluateCaseProofPublicLinkContract(input())).toEqual(second);
  });
});
