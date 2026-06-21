import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofExternalExchangeDraftPreparationCandidateSchema,
  caseProofExternalExchangeDraftPreparationControlSchema,
  caseProofExternalExchangeDraftPreparationReasonCodeSchema,
  caseProofExternalExchangeDraftPreparationResultSchema,
  caseProofExternalExchangeDraftPreparationStatusSchema,
  evaluateCaseProofExternalExchangeDraftPreparationContract,
  isSafeCaseProofExternalExchangeDraftPreparationResult,
  type CaseProofExternalExchangeDraftPreparationResult
} from "../src/platform/caseProofExternalExchangeDraftPreparationContract";
import {
  evaluateCaseProofExternalExchangeRequestBodySchema
} from "../src/platform/caseProofExternalExchangeRequestBodyContract";
import {
  evaluateCaseProofExternalExchangeSendContract,
  type CaseProofExternalExchangeSendActionClass,
  type CaseProofExternalExchangeSendContractResult,
  type CaseProofExternalExchangeSendDeliveryChannel
} from "../src/platform/caseProofExternalExchangeSendContract";
import type { CaseProofRoutingDecision } from "../src/platform/caseProofRoutingDecision";

const now = "2026-06-21T12:00:00.000Z";
const later = "2026-06-21T12:05:00.000Z";
const rawIdempotencyKey = "idempotency:synthetic-packet:request";
const idempotencyDigest = "digest:synthetic-packet-request";

const expectedCandidateKeys = [
  "actionClass",
  "cancelledAt",
  "confirmedAt",
  "createdAt",
  "createdByAccountId",
  "deletedAt",
  "deliveryChannel",
  "draftId",
  "draftState",
  "idempotencyKeyDigest",
  "linkedCaseProofAccountId",
  "packetReviewVersion",
  "reviewedPacketId",
  "routingDecisionId",
  "routingDecisionVersion",
  "sourceAccountId",
  "synthetic",
  "targetLabDirectoryEntryId",
  "targetLabId",
  "updatedAt"
];

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct-synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "user-synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

function routingDecision(overrides: Partial<CaseProofRoutingDecision> = {}): CaseProofRoutingDecision {
  return {
    decisionId: "decision:packet-synthetic-reviewed:lab-synthetic-caseproof",
    packetId: "packet-synthetic-reviewed",
    sourceAccountId: "acct-synthetic-doctor-office",
    targetLabId: "lab-synthetic-caseproof",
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

function packetReview(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    packetId: "packet-synthetic-reviewed",
    sourceAccountId: "acct-synthetic-doctor-office",
    targetLabId: "lab-synthetic-caseproof",
    reviewStatus: "ready_for_human_review",
    missingInfoDraftAvailable: false,
    missingInfoDraftSendState: null,
    humanReviewRequired: true,
    exchangeEligible: true,
    manualPacketAllowed: false,
    ...overrides
  };
}

function verifiedLabLookup(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: "verified_active",
    selectedLabDirectoryEntryId: "lab-dir-synthetic-caseproof",
    sourceAccountId: "acct-synthetic-doctor-office",
    targetLabId: "lab-synthetic-caseproof",
    linkedCaseProofAccountId: "acct-synthetic-caseproof-lab",
    connectionStatus: "active",
    verificationStatus: "verified",
    reasonCodes: ["verified_active_caseproof_lab"],
    lookupAllowed: false,
    labExchangeAllowed: false,
    sendAllowed: false,
    ...overrides
  };
}

function draftRequest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "caseproof.externalExchangeDraftRequest.v1",
    actionClass: "caseproof_packet_submission",
    deliveryChannel: "caseproof_internal",
    reviewedPacketId: "packet-synthetic-reviewed",
    routingDecisionId: "decision:packet-synthetic-reviewed:lab-synthetic-caseproof",
    routingDecisionVersion: "routing-v1",
    packetReviewVersion: "review-v1",
    targetLabDirectoryEntryId: "lab-dir-synthetic-caseproof",
    idempotencyKey: rawIdempotencyKey,
    staffIntent: "prepare_draft_only",
    clientDisplayVersion: "display-v1",
    ...overrides
  };
}

function confirmationBody(): Record<string, unknown> {
  return {
    schemaVersion: "caseproof.externalExchangeDraftConfirmation.v1",
    draftVersion: "draft-v1",
    idempotencyKey: "idempotency:synthetic-draft:confirm",
    staffIntent: "confirm_draft_only",
    acknowledgedControls: [
      "human_review_required",
      "explicit_staff_confirmation_required",
      "no_autosend",
      "metadata_only_audit_required",
      "send_dispatch_forbidden",
      "production_phi_entry_not_allowed"
    ]
  };
}

function sendInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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
    idempotencyKey: rawIdempotencyKey,
    ...overrides
  };
}

function eligibleSend(overrides: Record<string, unknown> = {}): CaseProofExternalExchangeSendContractResult {
  const result = evaluateCaseProofExternalExchangeSendContract(sendInput(overrides));
  if (!result.exchangeSendContractEligible) {
    throw new Error(`Expected eligible send result: ${JSON.stringify(result.reasonCodes)}`);
  }
  return result;
}

function serverDraftContext(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    draftId: "draft-synthetic-prepared",
    targetLabDirectoryEntryId: "lab-dir-synthetic-caseproof",
    linkedCaseProofAccountId: "acct-synthetic-caseproof-lab",
    idempotencyKeyDigest: idempotencyDigest,
    synthetic: true,
    createdAt: now,
    updatedAt: later,
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const body = draftRequest();
  return {
    draftPreparationGateEnabled: true,
    activeAccountScope: account(),
    requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body),
    draftRequestBody: body,
    exchangeSendContractResult: eligibleSend(),
    serverDraftContext: serverDraftContext(),
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeDraftPreparationResult): void {
  expect(result.metadataOnlyCandidate).toBe(true);
  expect(result.rawIdempotencyKeyIncluded).toBe(false);
  expect(result.draftWritePersistenceAllowed).toBe(false);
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
  expect(JSON.stringify(result)).not.toContain(rawIdempotencyKey);
  expect(JSON.stringify(result.candidate)).not.toMatch(
    /patient|caseNote|notes|ocr|image|photo|attachment|fileBytes|rawPayload|publicUrl|signedUrl|credential|token|secret|prompt|model|providerPayload|email|sms|phone/iu
  );
}

describe("CaseProof external exchange draft preparation contract", () => {
  it("keeps controlled statuses, reason codes, and controls stable", () => {
    expect(caseProofExternalExchangeDraftPreparationStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "eligible_prepared_draft_candidate"
    ]);
    expect(caseProofExternalExchangeDraftPreparationControlSchema.options).toEqual([
      "server_derived_account_scope",
      "request_body_schema_required",
      "draft_request_body_required",
      "exchange_send_contract_required",
      "server_derived_draft_context_required",
      "draft_persistence_mapper_reused",
      "idempotency_digest_required",
      "human_review_required",
      "explicit_staff_confirmation_required",
      "metadata_only_candidate",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(caseProofExternalExchangeDraftPreparationReasonCodeSchema.options).toEqual([
      "draft_preparation_disabled",
      "disabled_before_scope",
      "invalid_request",
      "metadata_boundary_field_forbidden",
      "invalid_account_scope",
      "operator_role_required",
      "source_account_scope_required",
      "request_body_schema_not_allowed",
      "draft_request_body_required",
      "send_contract_not_eligible",
      "action_not_draft_preparable",
      "action_class_mismatch",
      "delivery_channel_mismatch",
      "account_scope_blocked",
      "target_lab_mismatch",
      "target_lab_directory_entry_mismatch",
      "linked_caseproof_account_required",
      "linked_caseproof_account_forbidden",
      "idempotency_digest_required",
      "invalid_draft_id",
      "invalid_timestamp",
      "synthetic_required",
      "invalid_prepared_draft_candidate",
      "metadata_only_candidate",
      "no_phi_in_candidate",
      "raw_idempotency_key_forbidden",
      "draft_write_forbidden",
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
  });

  it("returns an eligible frozen metadata-only prepared draft candidate for a CaseProof packet submission", () => {
    const result = evaluateCaseProofExternalExchangeDraftPreparationContract(input());

    expect(result).toMatchObject({
      status: "eligible_prepared_draft_candidate",
      requiredRole: "operator_or_stricter",
      draftPreparationCandidateAllowed: true,
      candidate: {
        draftId: "draft-synthetic-prepared",
        createdByAccountId: "acct-synthetic-doctor-office",
        sourceAccountId: "acct-synthetic-doctor-office",
        targetLabId: "lab-synthetic-caseproof",
        targetLabDirectoryEntryId: "lab-dir-synthetic-caseproof",
        linkedCaseProofAccountId: "acct-synthetic-caseproof-lab",
        reviewedPacketId: "packet-synthetic-reviewed",
        routingDecisionId: "decision:packet-synthetic-reviewed:lab-synthetic-caseproof",
        routingDecisionVersion: "routing-v1",
        packetReviewVersion: "review-v1",
        actionClass: "caseproof_packet_submission",
        deliveryChannel: "caseproof_internal",
        draftState: "prepared",
        idempotencyKeyDigest: idempotencyDigest,
        synthetic: true,
        createdAt: now,
        updatedAt: later,
        confirmedAt: null,
        cancelledAt: null,
        deletedAt: null
      },
      reasonCodes: [
        "metadata_only_candidate",
        "no_phi_in_candidate",
        "raw_idempotency_key_forbidden",
        "draft_write_forbidden",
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
      ]
    });
    expect(result.candidate).not.toBeNull();
    if (result.candidate === null) throw new Error("Expected candidate.");
    expect(Object.keys(result.candidate).sort()).toEqual(expectedCandidateKeys);
    expect(caseProofExternalExchangeDraftPreparationCandidateSchema.safeParse(result.candidate).success)
      .toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftPreparationResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("returns eligible candidates for unmanaged manual and in-house draft handoffs without sending", () => {
    const unmanagedBody = draftRequest({
      actionClass: "unmanaged_manual_packet_handoff",
      deliveryChannel: "manual_staff_handoff",
      targetLabDirectoryEntryId: "lab-dir-synthetic-unmanaged"
    });
    const unmanaged = evaluateCaseProofExternalExchangeDraftPreparationContract(input({
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(unmanagedBody),
      draftRequestBody: unmanagedBody,
      exchangeSendContractResult: eligibleSend({
        actionClass: "unmanaged_manual_packet_handoff",
        deliveryChannel: "manual_staff_handoff",
        routingDecision: routingDecision({
          decisionStatus: "manual_packet_only",
          targetLabId: "lab-synthetic-unmanaged",
          routingMode: "unmanaged_lab",
          manualPacketAllowed: true,
          seamlessExchangeEligible: false
        }),
        packetReview: packetReview({
          targetLabId: "lab-synthetic-unmanaged",
          exchangeEligible: false,
          manualPacketAllowed: true
        }),
        verifiedLabLookup: null
      }),
      serverDraftContext: serverDraftContext({
        targetLabDirectoryEntryId: "lab-dir-synthetic-unmanaged",
        linkedCaseProofAccountId: null
      })
    }));
    expect(unmanaged).toMatchObject({
      status: "eligible_prepared_draft_candidate",
      candidate: {
        actionClass: "unmanaged_manual_packet_handoff",
        deliveryChannel: "manual_staff_handoff",
        linkedCaseProofAccountId: null
      }
    });
    expectNoOperationalBehavior(unmanaged);

    const inHouseBody = draftRequest({
      actionClass: "in_house_status_handoff",
      deliveryChannel: "in_house_internal",
      targetLabDirectoryEntryId: "lab-dir-synthetic-in-house"
    });
    const inHouse = evaluateCaseProofExternalExchangeDraftPreparationContract(input({
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(inHouseBody),
      draftRequestBody: inHouseBody,
      exchangeSendContractResult: eligibleSend({
        actionClass: "in_house_status_handoff",
        deliveryChannel: "in_house_internal",
        routingDecision: routingDecision({
          decisionStatus: "in_house_internal",
          targetLabId: "lab-synthetic-in-house",
          routingMode: "in_house_lab",
          manualPacketAllowed: true,
          seamlessExchangeEligible: false
        }),
        packetReview: packetReview({
          targetLabId: "lab-synthetic-in-house",
          exchangeEligible: false,
          manualPacketAllowed: true
        }),
        verifiedLabLookup: null
      }),
      serverDraftContext: serverDraftContext({
        targetLabDirectoryEntryId: "lab-dir-synthetic-in-house",
        linkedCaseProofAccountId: null
      })
    }));

    expect(inHouse).toMatchObject({
      status: "eligible_prepared_draft_candidate",
      candidate: {
        actionClass: "in_house_status_handoff",
        deliveryChannel: "in_house_internal",
        linkedCaseProofAccountId: null
      }
    });
    expectNoOperationalBehavior(inHouse);
  });

  it("requires a draft-request schema result, draft request body, and eligible send contract", () => {
    const confirmation = confirmationBody();
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(confirmation),
        draftRequestBody: confirmation
      }))
    ).toMatchObject({
      status: "blocked",
      candidate: null,
      reasonCodes: ["request_body_schema_not_allowed", "draft_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        draftRequestBody: confirmation
      }))
    ).toMatchObject({
      status: "blocked",
      candidate: null,
      reasonCodes: ["draft_request_body_required", "draft_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        exchangeSendContractResult: evaluateCaseProofExternalExchangeSendContract(
          sendInput({ staffConfirmationRecorded: false })
        )
      }))
    ).toMatchObject({
      status: "blocked",
      candidate: null,
      reasonCodes: ["send_contract_not_eligible", "draft_write_forbidden"]
    });
  });

  it("rejects disabled gate, unexpected keys, invalid scope, non-source account kinds, and below-operator roles", () => {
    expect(evaluateCaseProofExternalExchangeDraftPreparationContract(input({ draftPreparationGateEnabled: false })))
      .toMatchObject({
        status: "disabled_not_available",
        candidate: null,
        reasonCodes: ["draft_preparation_disabled", "disabled_before_scope", "draft_write_forbidden"]
      });
    expect(evaluateCaseProofExternalExchangeDraftPreparationContract(input({ route: "/drafts" })))
      .toMatchObject({
        status: "blocked",
        reasonCodes: ["invalid_request", "draft_write_forbidden"]
      });
    expect(evaluateCaseProofExternalExchangeDraftPreparationContract(input({ activeAccountScope: { accountId: "" } })))
      .toMatchObject({
        status: "blocked",
        reasonCodes: ["invalid_account_scope", "draft_write_forbidden"]
      });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(
        input({ activeAccountScope: account({ membershipRole: "viewer" }) })
      )
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["operator_role_required", "draft_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(
        input({ activeAccountScope: account({ accountKind: "dental_lab" }) })
      )
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["source_account_scope_required", "draft_write_forbidden"]
    });
  });

  it("rejects mismatched action, channel, source account, target lab entry, and unsupported draft actions", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        exchangeSendContractResult: {
          ...eligibleSend(),
          actionClass: "caseproof_missing_info_request"
        }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["action_class_mismatch", "draft_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        exchangeSendContractResult: {
          ...eligibleSend(),
          deliveryChannel: "manual_staff_handoff"
        }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["delivery_channel_mismatch", "draft_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        exchangeSendContractResult: {
          ...eligibleSend(),
          sourceAccountId: "acct-synthetic-other-office"
        }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["account_scope_blocked", "draft_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        serverDraftContext: serverDraftContext({ targetLabDirectoryEntryId: "lab-dir-other" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["target_lab_directory_entry_mismatch", "draft_write_forbidden"]
    });

    const statusBody = draftRequest({ actionClass: "caseproof_status_event" });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(statusBody),
        draftRequestBody: statusBody,
        exchangeSendContractResult: eligibleSend({ actionClass: "caseproof_status_event" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["action_not_draft_preparable", "draft_write_forbidden"]
    });
  });

  it("enforces linked CaseProof account, synthetic, identifier, digest, and timestamp rules", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        serverDraftContext: serverDraftContext({ linkedCaseProofAccountId: null })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["linked_caseproof_account_required", "draft_write_forbidden"]
    });

    const unmanagedBody = draftRequest({
      actionClass: "unmanaged_manual_packet_handoff",
      deliveryChannel: "manual_staff_handoff"
    });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(input({
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(unmanagedBody),
        draftRequestBody: unmanagedBody,
        exchangeSendContractResult: eligibleSend({
          actionClass: "unmanaged_manual_packet_handoff",
          deliveryChannel: "manual_staff_handoff",
          routingDecision: routingDecision({
            decisionStatus: "manual_packet_only",
            targetLabId: "lab-synthetic-caseproof",
            routingMode: "unmanaged_lab",
            manualPacketAllowed: true,
            seamlessExchangeEligible: false
          }),
          packetReview: packetReview({ exchangeEligible: false, manualPacketAllowed: true }),
          verifiedLabLookup: null
        })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["linked_caseproof_account_forbidden", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(
        input({ serverDraftContext: serverDraftContext({ draftId: "" }) })
      )
    ).toMatchObject({ reasonCodes: ["invalid_draft_id", "draft_write_forbidden"] });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(
        input({ serverDraftContext: serverDraftContext({ idempotencyKeyDigest: rawIdempotencyKey }) })
      )
    ).toMatchObject({ reasonCodes: ["idempotency_digest_required", "draft_write_forbidden"] });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(
        input({ serverDraftContext: serverDraftContext({ synthetic: false }) })
      )
    ).toMatchObject({ reasonCodes: ["synthetic_required", "draft_write_forbidden"] });
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationContract(
        input({ serverDraftContext: serverDraftContext({ createdAt: "not-a-date" }) })
      )
    ).toMatchObject({ reasonCodes: ["invalid_timestamp", "draft_write_forbidden"] });
  });

  it("rejects PHI/raw payload/public-link/attachment/AI fields and schema-unsafe results", () => {
    for (const unsafe of [
      { patientName: "Synthetic Patient" },
      { serverDraftContext: serverDraftContext({ notes: "free form" }) },
      { draftRequestBody: draftRequest({ nested: { ocrText: "raw text" } }) },
      { rawPayload: { providerPayload: "{}" } },
      { prompt: "read the image" },
      { attachmentBytes: "AAAA" },
      { publicUrl: "https://example.invalid/private" },
      { dispatch: true }
    ]) {
      const result = evaluateCaseProofExternalExchangeDraftPreparationContract(input(unsafe));

      expect(result.status).toBe("blocked");
      expect(result.candidate).toBeNull();
      expect(result.reasonCodes).toContain("metadata_boundary_field_forbidden");
      expectNoOperationalBehavior(result);
    }

    const result = evaluateCaseProofExternalExchangeDraftPreparationContract(input());
    expect(caseProofExternalExchangeDraftPreparationResultSchema.safeParse({
      ...result,
      candidate: {
        ...result.candidate,
        patientName: "Synthetic Patient"
      }
    }).success).toBe(false);
    expect(caseProofExternalExchangeDraftPreparationResultSchema.safeParse({
      ...result,
      rawPayload: {}
    }).success).toBe(false);
  });

  it("returns deterministic frozen result objects with frozen candidates and arrays", () => {
    const first = evaluateCaseProofExternalExchangeDraftPreparationContract(input());
    const second = evaluateCaseProofExternalExchangeDraftPreparationContract(input());

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(Object.isFrozen(first.requiredControls)).toBe(true);
    expect(Object.isFrozen(first.candidate)).toBe(true);
    expect(caseProofExternalExchangeDraftPreparationResultSchema.safeParse(first).success).toBe(true);
    expect(() =>
      (first.reasonCodes as CaseProofExternalExchangeDraftPreparationResult["reasonCodes"] & string[])
        .push("invalid_request")
    ).toThrow();
    expect(isSafeCaseProofExternalExchangeDraftPreparationResult({
      ...first,
      reasonCodes: ["unknown"]
    })).toBe(false);
  });
});
