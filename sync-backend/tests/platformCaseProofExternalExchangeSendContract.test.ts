import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofExternalExchangeSendActionClassSchema,
  caseProofExternalExchangeSendContractStatusSchema,
  caseProofExternalExchangeSendControlSchema,
  caseProofExternalExchangeSendDeliveryChannelSchema,
  caseProofExternalExchangeSendReasonCodeSchema,
  evaluateCaseProofExternalExchangeSendContract,
  isSafeCaseProofExternalExchangeSendContractResult,
  type CaseProofExternalExchangeSendActionClass,
  type CaseProofExternalExchangeSendContractResult,
  type CaseProofExternalExchangeSendDeliveryChannel
} from "../src/platform/caseProofExternalExchangeSendContract";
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
    decisionId: "decision:synthetic-packet:synthetic-caseproof-lab:single_crown",
    packetId: "synthetic-packet",
    sourceAccountId: "synthetic-dental-office",
    targetLabId: "synthetic-caseproof-lab",
    decisionStatus: "seamless_exchange_candidate",
    routingMode: "caseproof_lab",
    manualPacketAllowed: false,
    seamlessExchangeEligible: true,
    missingInfoDraftAvailable: false,
    humanReviewRequired: true,
    autonomousSendAllowed: false,
    productionApprovalAllowed: false,
    reasonCodes: [
      "seamless_exchange_candidate",
      "packet_ready_for_human_review",
      "human_review_required",
      "autonomous_send_forbidden",
      "production_approval_forbidden"
    ],
    ...overrides
  };
}

function packetReview(overrides: Record<string, unknown> = {}) {
  return {
    packetId: "synthetic-packet",
    sourceAccountId: "synthetic-dental-office",
    targetLabId: "synthetic-caseproof-lab",
    reviewStatus: "ready_for_human_review",
    missingInfoDraftAvailable: false,
    missingInfoDraftSendState: null,
    humanReviewRequired: true,
    exchangeEligible: true,
    manualPacketAllowed: false,
    ...overrides
  };
}

function verifiedLabLookup(overrides: Record<string, unknown> = {}) {
  return {
    status: "verified_active",
    selectedLabDirectoryEntryId: "synthetic-lab-entry",
    sourceAccountId: "synthetic-dental-office",
    targetLabId: "synthetic-caseproof-lab",
    linkedCaseProofAccountId: "synthetic-caseproof-lab-account",
    connectionStatus: "active",
    verificationStatus: "verified",
    reasonCodes: ["verified_active_caseproof_lab"],
    lookupAllowed: false,
    labExchangeAllowed: false,
    sendAllowed: false,
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    exchangeSendGateEnabled: true,
    standingPermissionConfirmed: true,
    ownerApprovedVaExternalExchange: false,
    accountScope: account(),
    routingDecision: routingDecision(),
    packetReview: packetReview(),
    verifiedLabLookup: verifiedLabLookup(),
    actionClass: "caseproof_packet_submission" satisfies CaseProofExternalExchangeSendActionClass,
    deliveryChannel: "caseproof_internal" satisfies CaseProofExternalExchangeSendDeliveryChannel,
    humanReviewConfirmed: true,
    staffConfirmationRecorded: true,
    idempotencyKey: "idempotency:synthetic-packet:caseproof-submit",
    ...overrides
  };
}

function expectNoDispatch(result: CaseProofExternalExchangeSendContractResult): void {
  expect(result.sendDispatchAllowed).toBe(false);
  expect(result.labExchangeAllowed).toBe(false);
  expect(result.statusEventWriteAllowed).toBe(false);
  expect(result.labAcceptanceWriteAllowed).toBe(false);
  expect(result.writesAllowed).toBe(false);
  expect(result.routeEnablementAllowed).toBe(false);
  expect(result.featureFlagEnablementAllowed).toBe(false);
  expect(result.publicLinkAllowed).toBe(false);
  expect(result.attachmentStorageAllowed).toBe(false);
  expect(result.aiRuntimeAllowed).toBe(false);
  expect(result.productionPhiEntryAllowed).toBe(false);
  expect(JSON.stringify(result)).not.toMatch(
    /https?:|\/v1\/|endpoint|controller|database|migration|email|sms|webhook|portal|image|ocr|secret|credential|patient|notes/iu
  );
}

describe("CaseProof external exchange/send non-dispatch contract", () => {
  it("keeps controlled action classes, channels, statuses, reason codes, and controls stable", () => {
    expect(caseProofExternalExchangeSendActionClassSchema.options).toEqual([
      "caseproof_packet_submission",
      "caseproof_missing_info_request",
      "caseproof_status_event",
      "caseproof_lab_accept_hold_response",
      "unmanaged_manual_packet_handoff",
      "unmanaged_missing_info_request",
      "in_house_status_handoff"
    ]);
    expect(caseProofExternalExchangeSendDeliveryChannelSchema.options).toEqual([
      "caseproof_internal",
      "manual_staff_handoff",
      "in_house_internal"
    ]);
    expect(caseProofExternalExchangeSendContractStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "eligible_draft"
    ]);
    expect(caseProofExternalExchangeSendControlSchema.options).toEqual([
      "server_derived_account_scope",
      "account_authorization_required",
      "verified_lab_lookup_required",
      "routing_decision_required",
      "human_review_required",
      "explicit_staff_confirmation_required",
      "delivery_channel_allowlist_required",
      "idempotency_required",
      "metadata_only_audit_required",
      "no_autosend",
      "public_link_gate_separate",
      "attachment_gate_separate",
      "ai_gate_separate",
      "disabled_by_default"
    ]);
    expect(caseProofExternalExchangeSendReasonCodeSchema.options).toContain("send_dispatch_forbidden");
    expect(caseProofExternalExchangeSendReasonCodeSchema.options).toContain("lab_exchange_forbidden");
    expect(caseProofExternalExchangeSendReasonCodeSchema.options).toContain("lab_acceptance_not_office_send_approval");
  });

  it("returns an eligible draft for a human-confirmed CaseProof packet submission without dispatching", () => {
    const result = evaluateCaseProofExternalExchangeSendContract(input());

    expect(result).toMatchObject({
      status: "eligible_draft",
      actionClass: "caseproof_packet_submission",
      sourceAccountId: "synthetic-dental-office",
      targetLabId: "synthetic-caseproof-lab",
      deliveryChannel: "caseproof_internal",
      exchangeSendContractEligible: true
    });
    expect(result.requiredControls).toEqual([
      "server_derived_account_scope",
      "account_authorization_required",
      "verified_lab_lookup_required",
      "routing_decision_required",
      "human_review_required",
      "explicit_staff_confirmation_required",
      "delivery_channel_allowlist_required",
      "idempotency_required",
      "metadata_only_audit_required",
      "no_autosend",
      "public_link_gate_separate",
      "attachment_gate_separate",
      "ai_gate_separate",
      "disabled_by_default"
    ]);
    expect(result.reasonCodes).toEqual([
      "send_dispatch_forbidden",
      "lab_exchange_forbidden",
      "status_event_write_forbidden",
      "lab_acceptance_write_forbidden",
      "writes_forbidden",
      "route_enablement_forbidden",
      "feature_flag_enablement_forbidden",
      "public_link_forbidden",
      "attachment_storage_forbidden",
      "ai_runtime_forbidden",
      "production_phi_entry_not_allowed"
    ]);
    expect(isSafeCaseProofExternalExchangeSendContractResult(result)).toBe(true);
    expectNoDispatch(result);
  });

  it("keeps disabled, unexpected, and missing-permission inputs fail-closed", () => {
    const disabled = evaluateCaseProofExternalExchangeSendContract(
      input({ exchangeSendGateEnabled: false, accountScope: { accountId: "bad" } })
    );
    expect(disabled.status).toBe("disabled_not_available");
    expect(disabled.reasonCodes).toEqual([
      "external_exchange_send_disabled",
      "disabled_before_scope",
      "send_dispatch_forbidden"
    ]);
    expect(disabled.requiredControls).toEqual([]);
    expectNoDispatch(disabled);

    expect(evaluateCaseProofExternalExchangeSendContract(input({ route: "/v1/caseproof/send" })).reasonCodes)
      .toEqual(["invalid_request", "send_dispatch_forbidden"]);
    expect(evaluateCaseProofExternalExchangeSendContract(input({ standingPermissionConfirmed: false })).reasonCodes)
      .toEqual(["standing_permission_required", "send_dispatch_forbidden"]);
  });

  it("requires valid source account scope and matching routing scope", () => {
    expect(evaluateCaseProofExternalExchangeSendContract(input({ accountScope: { accountId: "" } })).reasonCodes)
      .toEqual(["invalid_account_scope", "send_dispatch_forbidden"]);
    expect(
      evaluateCaseProofExternalExchangeSendContract(input({ accountScope: account({ accountKind: "dental_lab" }) }))
        .reasonCodes
    ).toEqual(["source_account_scope_required", "send_dispatch_forbidden"]);
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({ routingDecision: routingDecision({ sourceAccountId: "synthetic-other-office" }) })
      ).reasonCodes
    ).toEqual(["account_scope_blocked", "send_dispatch_forbidden"]);
  });

  it("requires human review, explicit staff confirmation, and idempotency", () => {
    expect(evaluateCaseProofExternalExchangeSendContract(input({ humanReviewConfirmed: false })).reasonCodes)
      .toEqual(["human_review_confirmation_required", "send_dispatch_forbidden"]);
    expect(evaluateCaseProofExternalExchangeSendContract(input({ staffConfirmationRecorded: false })).reasonCodes)
      .toEqual(["staff_confirmation_required", "send_dispatch_forbidden"]);
    expect(evaluateCaseProofExternalExchangeSendContract(input({ idempotencyKey: "" })).reasonCodes)
      .toEqual(["idempotency_required", "send_dispatch_forbidden"]);
  });

  it("requires minimized packet review and verified lab lookup posture for CaseProof exchange", () => {
    expect(evaluateCaseProofExternalExchangeSendContract(input({ packetReview: { packetId: "" } })).reasonCodes)
      .toEqual(["invalid_packet_review", "send_dispatch_forbidden"]);
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({ packetReview: packetReview({ sourceAccountId: "synthetic-other-office" }) })
      ).reasonCodes
    ).toEqual(["packet_review_scope_mismatch", "send_dispatch_forbidden"]);
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({ packetReview: packetReview({ reviewStatus: "missing_required_info" }) })
      ).reasonCodes
    ).toEqual(["packet_review_not_human_ready", "send_dispatch_forbidden"]);
    expect(evaluateCaseProofExternalExchangeSendContract(input({ verifiedLabLookup: null })).reasonCodes)
      .toEqual(["invalid_verified_lab_lookup", "send_dispatch_forbidden"]);
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({ verifiedLabLookup: verifiedLabLookup({ status: "not_found" }) })
      ).reasonCodes
    ).toEqual(["lab_lookup_not_found", "lab_lookup_not_active", "send_dispatch_forbidden"]);
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({
          verifiedLabLookup: verifiedLabLookup({
            connectionStatus: "blocked",
            verificationStatus: "pending",
            linkedCaseProofAccountId: null
          })
        })
      ).reasonCodes
    ).toEqual([
      "lab_lookup_not_active",
      "lab_lookup_not_verified",
      "linked_caseproof_account_required",
      "send_dispatch_forbidden"
    ]);
  });

  it("requires CaseProof route posture for structured CaseProof actions", () => {
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({
          routingDecision: routingDecision({
            decisionStatus: "manual_packet_only",
            routingMode: "unmanaged_lab",
            seamlessExchangeEligible: false,
            manualPacketAllowed: true
          })
        })
      ).reasonCodes
    ).toEqual(["caseproof_route_required", "seamless_candidate_required", "send_dispatch_forbidden"]);
    expect(
      evaluateCaseProofExternalExchangeSendContract(input({ deliveryChannel: "manual_staff_handoff" }))
        .reasonCodes
    ).toEqual(["invalid_delivery_channel", "send_dispatch_forbidden"]);
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({ packetReview: packetReview({ exchangeEligible: false }) })
      ).reasonCodes
    ).toEqual(["seamless_candidate_required", "send_dispatch_forbidden"]);
  });

  it("requires missing-info drafts for missing-info requests", () => {
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({
          actionClass: "caseproof_missing_info_request"
        })
      ).reasonCodes
    ).toEqual(["missing_info_draft_required", "send_dispatch_forbidden"]);

    const eligible = evaluateCaseProofExternalExchangeSendContract(
      input({
        actionClass: "caseproof_missing_info_request",
        routingDecision: routingDecision({ missingInfoDraftAvailable: true }),
        packetReview: packetReview({
          reviewStatus: "missing_required_info",
          missingInfoDraftAvailable: true,
          missingInfoDraftSendState: "draft_only"
        })
      })
    );
    expect(eligible.status).toBe("eligible_draft");
    expectNoDispatch(eligible);
  });

  it("keeps lab acceptance separate from office send approval", () => {
    const result = evaluateCaseProofExternalExchangeSendContract(
      input({ actionClass: "caseproof_lab_accept_hold_response" })
    );

    expect(result.status).toBe("blocked");
    expect(result.reasonCodes).toEqual([
      "lab_acceptance_not_office_send_approval",
      "send_dispatch_forbidden"
    ]);
    expectNoDispatch(result);
  });

  it("supports unmanaged and in-house planning labels without sending", () => {
    expect(
      evaluateCaseProofExternalExchangeSendContract(
        input({
          actionClass: "unmanaged_manual_packet_handoff",
          deliveryChannel: "manual_staff_handoff",
          routingDecision: routingDecision({
            decisionStatus: "manual_packet_only",
            targetLabId: "synthetic-unmanaged-lab",
            routingMode: "unmanaged_lab",
            manualPacketAllowed: true,
            seamlessExchangeEligible: false
          }),
          packetReview: packetReview({
            targetLabId: "synthetic-unmanaged-lab",
            exchangeEligible: false,
            manualPacketAllowed: false
          }),
          verifiedLabLookup: null
        })
      ).reasonCodes
    ).toEqual(["manual_packet_route_required", "send_dispatch_forbidden"]);

    const unmanaged = evaluateCaseProofExternalExchangeSendContract(
      input({
        actionClass: "unmanaged_manual_packet_handoff",
        deliveryChannel: "manual_staff_handoff",
        routingDecision: routingDecision({
          decisionStatus: "manual_packet_only",
          targetLabId: "synthetic-unmanaged-lab",
          routingMode: "unmanaged_lab",
          manualPacketAllowed: true,
          seamlessExchangeEligible: false
        }),
        packetReview: packetReview({
          targetLabId: "synthetic-unmanaged-lab",
          exchangeEligible: false,
          manualPacketAllowed: true
        }),
        verifiedLabLookup: null
      })
    );
    expect(unmanaged.status).toBe("eligible_draft");
    expectNoDispatch(unmanaged);

    const inHouse = evaluateCaseProofExternalExchangeSendContract(
      input({
        actionClass: "in_house_status_handoff",
        deliveryChannel: "in_house_internal",
        routingDecision: routingDecision({
          decisionStatus: "in_house_internal",
          targetLabId: "synthetic-in-house-lab",
          routingMode: "in_house_lab",
          manualPacketAllowed: true,
          seamlessExchangeEligible: false
        }),
        packetReview: packetReview({
          targetLabId: "synthetic-in-house-lab",
          exchangeEligible: false,
          manualPacketAllowed: true
        }),
        verifiedLabLookup: null
      })
    );
    expect(inHouse.status).toBe("eligible_draft");
    expectNoDispatch(inHouse);
  });

  it("blocks VA external exchange unless the owner policy gate is recorded", () => {
    const blocked = evaluateCaseProofExternalExchangeSendContract(
      input({
        accountScope: account({ accountKind: "va_clinic" }),
        packetReview: packetReview({ sourceAccountId: "synthetic-dental-office" }),
        verifiedLabLookup: verifiedLabLookup({ sourceAccountId: "synthetic-dental-office" })
      })
    );
    expect(blocked.reasonCodes).toEqual([
      "va_external_exchange_owner_gate_required",
      "send_dispatch_forbidden"
    ]);

    const eligible = evaluateCaseProofExternalExchangeSendContract(
      input({
        accountScope: account({ accountKind: "va_clinic" }),
        ownerApprovedVaExternalExchange: true
      })
    );
    expect(eligible.status).toBe("eligible_draft");
    expectNoDispatch(eligible);
  });

  it("returns frozen deterministic results with copied arrays", () => {
    const first = evaluateCaseProofExternalExchangeSendContract(input());
    const second = evaluateCaseProofExternalExchangeSendContract(input());

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(Object.isFrozen(first.requiredControls)).toBe(true);
    expect(() =>
      (first.reasonCodes as CaseProofExternalExchangeSendContractResult["reasonCodes"] & string[])
        .push("invalid_request")
    ).toThrow();
    expect(evaluateCaseProofExternalExchangeSendContract(input())).toEqual(second);
  });
});
