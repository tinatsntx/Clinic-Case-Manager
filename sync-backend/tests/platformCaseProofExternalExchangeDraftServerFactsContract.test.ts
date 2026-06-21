import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import { evaluateCaseProofExternalExchangeDraftAssemblyContract } from "../src/platform/caseProofExternalExchangeDraftAssemblyContract";
import {
  caseProofExternalExchangeDraftServerFactsControlSchema,
  caseProofExternalExchangeDraftServerFactsReasonCodeSchema,
  caseProofExternalExchangeDraftServerFactsResultSchema,
  caseProofExternalExchangeDraftServerFactsStatusSchema,
  evaluateCaseProofExternalExchangeDraftServerFactsContract,
  isSafeCaseProofExternalExchangeDraftServerFactsResult,
  type CaseProofExternalExchangeDraftServerFactsResult
} from "../src/platform/caseProofExternalExchangeDraftServerFactsContract";
import { evaluateCaseProofExternalExchangeRequestBodySchema } from "../src/platform/caseProofExternalExchangeRequestBodyContract";
import { evaluateCaseProofExternalExchangeRoutePolicy } from "../src/platform/caseProofExternalExchangeRoutePolicy";
import type { CaseProofRoutingDecision } from "../src/platform/caseProofRoutingDecision";

const now = "2026-06-21T12:00:00.000Z";
const later = "2026-06-21T12:05:00.000Z";
const rawIdempotencyKey = "idempotency:synthetic-packet:request";
const idempotencyDigest = "digest:synthetic-packet-request";

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct-synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "user-synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

function routePolicy(overrides: Record<string, unknown> = {}) {
  return evaluateCaseProofExternalExchangeRoutePolicy({
    externalExchangeRoutesEnabled: true,
    authenticated: true,
    activeAccountScope: account(),
    operation: "create_draft",
    method: "POST",
    bodyClass: "metadata_only_draft_request",
    requestedDraftId: null,
    ...overrides
  });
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
    draftServerFactsGateEnabled: true,
    externalExchangeSendGateEnabled: true,
    standingPermissionConfirmed: true,
    ownerApprovedVaExternalExchange: false,
    routePolicy: routePolicy(),
    activeAccountScope: account(),
    requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body),
    draftRequestBody: body,
    routingDecision: routingDecision(),
    packetReview: packetReview(),
    verifiedLabLookup: verifiedLabLookup(),
    serverDraftContext: serverDraftContext(),
    humanReviewConfirmed: true,
    staffConfirmationRecorded: true,
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeDraftServerFactsResult): void {
  expect(result.purePreparationContractCallAllowed).toBe(false);
  expect(result.preparedDraftPreflightAvailable).toBe(false);
  expect(result.preparedDraftStoreCallAllowed).toBe(false);
  expect(result.metadataOnlyServerFacts).toBe(true);
  expect(result.rawIdempotencyKeyIncluded).toBe(false);
  expect(result.draftWritePersistenceAllowed).toBe(false);
  expect(result.draftPersistenceAllowed).toBe(false);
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
  expect(JSON.stringify(result)).not.toMatch(
    /patient|caseNote|notes|ocr|image|photo|fileBytes|rawPayload|publicUrl|signedUrl|credential|token|secret|prompt|model|providerPayload|email|sms|phone/iu
  );
}

describe("CaseProof external exchange draft server-facts contract", () => {
  it("keeps controlled statuses, reason codes, and controls stable", () => {
    expect(caseProofExternalExchangeDraftServerFactsStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "server_facts_ready"
    ]);
    expect(caseProofExternalExchangeDraftServerFactsControlSchema.options).toContain(
      "external_exchange_send_contract_required"
    );
    expect(caseProofExternalExchangeDraftServerFactsControlSchema.options).toContain(
      "store_write_not_called"
    );
    expect(caseProofExternalExchangeDraftServerFactsReasonCodeSchema.options).toContain(
      "server_facts_ready"
    );
    expect(caseProofExternalExchangeDraftServerFactsReasonCodeSchema.options).toContain(
      "preparation_input_facts_not_available"
    );
  });

  it("assembles CaseProof send result facts and metadata-only server draft context", () => {
    const result = evaluateCaseProofExternalExchangeDraftServerFactsContract(input());

    expect(result).toMatchObject({
      status: "server_facts_ready",
      requiredRole: "operator_or_stricter",
      draftServerFactsAllowed: true,
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      exchangeSendContractResultAvailable: true,
      serverDraftContextAvailable: true,
      preparationInputFactsAvailable: true,
      exchangeSendContractResult: {
        status: "eligible_draft",
        actionClass: "caseproof_packet_submission",
        sourceAccountId: "acct-synthetic-doctor-office",
        targetLabId: "lab-synthetic-caseproof",
        deliveryChannel: "caseproof_internal",
        exchangeSendContractEligible: true,
        sendDispatchAllowed: false,
        labExchangeAllowed: false
      },
      serverDraftContext: {
        draftId: "draft-synthetic-prepared",
        targetLabDirectoryEntryId: "lab-dir-synthetic-caseproof",
        linkedCaseProofAccountId: "acct-synthetic-caseproof-lab",
        idempotencyKeyDigest: idempotencyDigest,
        synthetic: true,
        createdAt: now,
        updatedAt: later
      },
      reasonCodes: expect.arrayContaining([
        "server_facts_ready",
        "pure_preparation_contract_not_called",
        "prepared_draft_preflight_not_available",
        "store_write_not_called",
        "draft_write_forbidden",
        "production_phi_entry_not_allowed"
      ])
    });
    expect(result.requiredControls).toEqual([
      "route_policy_required",
      "server_derived_active_account_scope_required",
      "request_body_schema_required",
      "strict_draft_request_body_required",
      "external_exchange_send_contract_required",
      "server_derived_draft_context_required",
      "verified_lab_lookup_required_for_caseproof_actions",
      "idempotency_digest_required",
      "human_review_required",
      "explicit_staff_confirmation_required",
      "pure_preparation_contract_not_called",
      "prepared_draft_preflight_not_called",
      "store_write_not_called",
      "metadata_only_server_facts",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(caseProofExternalExchangeDraftServerFactsResultSchema.safeParse(result).success).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftServerFactsResult(result)).toBe(true);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.requiredControls)).toBe(true);
    expect(Object.isFrozen(result.reasonCodes)).toBe(true);
    expect(Object.isFrozen(result.serverDraftContext)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("feeds Slice 125 draft assembly without calling preparation, preflight, or store writes", () => {
    const body = draftRequest();
    const serverFacts = evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
      draftRequestBody: body,
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body)
    }));
    const assembly = evaluateCaseProofExternalExchangeDraftAssemblyContract({
      routePolicy: routePolicy(),
      activeAccountScope: account(),
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body),
      draftRequestBody: body,
      exchangeSendContractResult: serverFacts.exchangeSendContractResult,
      serverDraftContext: serverFacts.serverDraftContext
    });

    expect(serverFacts.status).toBe("server_facts_ready");
    expect(assembly).toMatchObject({
      status: "preparation_input_ready",
      exchangeSendContractResultAvailable: true,
      serverDraftContextAvailable: true,
      preparationInputReady: true,
      purePreparationContractCallAllowed: false,
      preparedDraftPreflightAvailable: false,
      preparedDraftStoreCallAllowed: false
    });
    expect(assembly.reasonCodes).toContain("store_write_not_called");
    expect(assembly.reasonCodes).toContain("draft_write_forbidden");
  });

  it("supports unmanaged and in-house draft server facts without linked CaseProof account context", () => {
    const unmanagedBody = draftRequest({
      actionClass: "unmanaged_manual_packet_handoff",
      deliveryChannel: "manual_staff_handoff",
      targetLabDirectoryEntryId: "lab-dir-synthetic-unmanaged"
    });
    const unmanaged = evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
      draftRequestBody: unmanagedBody,
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(unmanagedBody),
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
      verifiedLabLookup: null,
      serverDraftContext: serverDraftContext({
        targetLabDirectoryEntryId: "lab-dir-synthetic-unmanaged",
        linkedCaseProofAccountId: null
      })
    }));
    expect(unmanaged).toMatchObject({
      status: "server_facts_ready",
      exchangeSendContractResult: {
        actionClass: "unmanaged_manual_packet_handoff",
        deliveryChannel: "manual_staff_handoff"
      },
      serverDraftContext: {
        targetLabDirectoryEntryId: "lab-dir-synthetic-unmanaged",
        linkedCaseProofAccountId: null
      }
    });
    expectNoOperationalBehavior(unmanaged);

    const inHouseBody = draftRequest({
      actionClass: "in_house_status_handoff",
      deliveryChannel: "in_house_internal",
      targetLabDirectoryEntryId: "lab-dir-synthetic-in-house"
    });
    const inHouse = evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
      draftRequestBody: inHouseBody,
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(inHouseBody),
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
      verifiedLabLookup: null,
      serverDraftContext: serverDraftContext({
        targetLabDirectoryEntryId: "lab-dir-synthetic-in-house",
        linkedCaseProofAccountId: null
      })
    }));
    expect(inHouse).toMatchObject({
      status: "server_facts_ready",
      exchangeSendContractResult: {
        actionClass: "in_house_status_handoff",
        deliveryChannel: "in_house_internal"
      },
      serverDraftContext: {
        targetLabDirectoryEntryId: "lab-dir-synthetic-in-house",
        linkedCaseProofAccountId: null
      }
    });
    expectNoOperationalBehavior(inHouse);
  });

  it("fails closed on disabled gates, invalid route/scope/schema, and unsupported draft actions", () => {
    expect(evaluateCaseProofExternalExchangeDraftServerFactsContract(input({ draftServerFactsGateEnabled: false })))
      .toMatchObject({
        status: "disabled_not_available",
        exchangeSendContractResult: null,
        serverDraftContext: null,
        reasonCodes: ["draft_server_facts_disabled", "disabled_before_scope", "draft_write_forbidden"]
      });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
        routePolicy: routePolicy({ operation: "confirm_draft", bodyClass: "metadata_only_staff_confirmation" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["route_policy_not_allowed", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
        activeAccountScope: account({ membershipRole: "viewer" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["operator_role_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });

    const statusBody = draftRequest({ actionClass: "caseproof_status_event" });
    expect(
      evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
        draftRequestBody: statusBody,
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(statusBody)
      }))
    ).toMatchObject({
      status: "blocked",
      exchangeSendContractResult: null,
      serverDraftContext: null,
      reasonCodes: expect.arrayContaining(["action_not_draft_preparable"])
    });
  });

  it("fails closed on ineligible send facts and mismatched server draft context facts", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
        staffConfirmationRecorded: false
      }))
    ).toMatchObject({
      status: "blocked",
      exchangeSendContractResultAvailable: true,
      serverDraftContextAvailable: false,
      preparationInputFactsAvailable: false,
      reasonCodes: expect.arrayContaining(["exchange_send_contract_not_eligible"])
    });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
        serverDraftContext: null
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: expect.arrayContaining(["server_draft_context_required"])
    });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
        serverDraftContext: serverDraftContext({ idempotencyKeyDigest: rawIdempotencyKey })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: expect.arrayContaining(["idempotency_digest_required"])
    });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
        serverDraftContext: serverDraftContext({ targetLabDirectoryEntryId: "lab-dir-other" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: expect.arrayContaining(["target_lab_directory_entry_mismatch"])
    });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactsContract(input({
        verifiedLabLookup: verifiedLabLookup({
          selectedLabDirectoryEntryId: "lab-dir-other"
        })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: expect.arrayContaining(["verified_lab_lookup_mismatch"])
    });
  });

  it("rejects unexpected operational, raw payload, and PHI-shaped fields", () => {
    for (const unsafe of [
      { createPreparedDraftIfAbsent: true },
      { patientName: "Synthetic Patient" },
      { serverDraftContext: serverDraftContext({ notes: "free form" }) },
      { rawPayload: {} },
      { publicUrl: "https://example.invalid/private" },
      { prompt: "read image" },
      { dispatch: true }
    ]) {
      const result = evaluateCaseProofExternalExchangeDraftServerFactsContract({
        ...input(),
        ...unsafe
      });

      expect(result).toMatchObject({
        status: "blocked",
        exchangeSendContractResult: null,
        serverDraftContext: null,
        draftServerFactsAllowed: false,
        reasonCodes: ["invalid_request", "preparation_input_facts_not_available", "draft_write_forbidden"]
      });
      expectNoOperationalBehavior(result);
    }
  });
});
