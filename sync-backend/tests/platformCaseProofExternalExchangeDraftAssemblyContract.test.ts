import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofExternalExchangeDraftAssemblyControlSchema,
  caseProofExternalExchangeDraftAssemblyReasonCodeSchema,
  caseProofExternalExchangeDraftAssemblyResultSchema,
  caseProofExternalExchangeDraftAssemblyStatusSchema,
  evaluateCaseProofExternalExchangeDraftAssemblyContract,
  isSafeCaseProofExternalExchangeDraftAssemblyResult,
  type CaseProofExternalExchangeDraftAssemblyResult
} from "../src/platform/caseProofExternalExchangeDraftAssemblyContract";
import { evaluateCaseProofExternalExchangeRequestBodySchema } from "../src/platform/caseProofExternalExchangeRequestBodyContract";
import { evaluateCaseProofExternalExchangeRoutePolicy } from "../src/platform/caseProofExternalExchangeRoutePolicy";
import {
  evaluateCaseProofExternalExchangeSendContract,
  type CaseProofExternalExchangeSendActionClass,
  type CaseProofExternalExchangeSendDeliveryChannel
} from "../src/platform/caseProofExternalExchangeSendContract";
import type { CaseProofRoutingDecision } from "../src/platform/caseProofRoutingDecision";

const rawIdempotencyKey = "idempotency:synthetic-packet:request";

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct-synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "user-synthetic-operator",
    membershipRole: "operator",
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

function eligibleSend(overrides: Record<string, unknown> = {}) {
  const result = evaluateCaseProofExternalExchangeSendContract({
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
  });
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
    idempotencyKeyDigest: "digest:synthetic-packet-request",
    synthetic: true,
    createdAt: "2026-06-21T12:00:00.000Z",
    updatedAt: "2026-06-21T12:05:00.000Z",
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const body = draftRequest();
  return {
    routePolicy: routePolicy(),
    activeAccountScope: account(),
    requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body),
    draftRequestBody: body,
    exchangeSendContractResult: eligibleSend(),
    serverDraftContext: serverDraftContext(),
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeDraftAssemblyResult): void {
  expect(result.purePreparationContractCallAllowed).toBe(false);
  expect(result.preparedDraftPreflightAvailable).toBe(false);
  expect(result.preparedDraftStoreCallAllowed).toBe(false);
  expect(result.metadataOnlyAssembly).toBe(true);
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
  expect(JSON.stringify(result)).not.toContain("acct-synthetic-doctor-office");
  expect(JSON.stringify(result)).not.toContain("packet-synthetic-reviewed");
  expect(JSON.stringify(result)).not.toContain("lab-dir-synthetic-caseproof");
  expect(JSON.stringify(result)).not.toContain("draft-synthetic-prepared");
  expect(JSON.stringify(result)).not.toContain("digest:synthetic-packet-request");
}

describe("CaseProof external exchange draft assembly contract", () => {
  it("keeps controlled statuses, reason codes, and controls stable", () => {
    expect(caseProofExternalExchangeDraftAssemblyStatusSchema.options).toEqual([
      "blocked",
      "server_assembly_required",
      "preparation_input_ready"
    ]);
    expect(caseProofExternalExchangeDraftAssemblyControlSchema.options).toContain(
      "external_exchange_send_contract_result_required"
    );
    expect(caseProofExternalExchangeDraftAssemblyControlSchema.options).toContain(
      "pure_preparation_contract_not_called_by_route"
    );
    expect(caseProofExternalExchangeDraftAssemblyReasonCodeSchema.options).toContain(
      "preparation_input_ready"
    );
    expect(caseProofExternalExchangeDraftAssemblyReasonCodeSchema.options).toContain(
      "store_write_not_called"
    );
  });

  it("returns server-assembly-required proof when the route has no send result or server context yet", () => {
    const result = evaluateCaseProofExternalExchangeDraftAssemblyContract(input({
      exchangeSendContractResult: null,
      serverDraftContext: null
    }));

    expect(result).toMatchObject({
      status: "server_assembly_required",
      requiredRole: "operator_or_stricter",
      draftAssemblyAllowed: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      exchangeSendContractResultAvailable: false,
      serverDraftContextAvailable: false,
      preparationInputReady: false,
      reasonCodes: expect.arrayContaining([
        "exchange_send_contract_result_required",
        "server_draft_context_required",
        "preparation_input_not_ready",
        "pure_preparation_contract_not_called",
        "draft_write_forbidden",
        "production_phi_entry_not_allowed"
      ])
    });
    expect(result.requiredControls).toEqual([
      "route_policy_required",
      "server_derived_active_account_scope_required",
      "request_body_schema_required",
      "strict_draft_request_body_required",
      "external_exchange_send_contract_result_required",
      "server_draft_context_required",
      "idempotency_digest_required",
      "pure_preparation_contract_not_called_by_route",
      "prepared_draft_preflight_not_called_by_route",
      "store_write_not_called_by_route",
      "metadata_only_assembly",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.requiredControls)).toBe(true);
    expect(Object.isFrozen(result.reasonCodes)).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftAssemblyResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("recognizes complete synthetic server facts as preparation input ready without calling preparation", () => {
    const result = evaluateCaseProofExternalExchangeDraftAssemblyContract(input());

    expect(result).toMatchObject({
      status: "preparation_input_ready",
      draftAssemblyAllowed: true,
      exchangeSendContractResultAvailable: true,
      serverDraftContextAvailable: true,
      preparationInputReady: true,
      purePreparationContractCallAllowed: false,
      preparedDraftPreflightAvailable: false,
      preparedDraftStoreCallAllowed: false,
      reasonCodes: expect.arrayContaining([
        "preparation_input_ready",
        "pure_preparation_contract_not_called",
        "store_write_not_called",
        "draft_write_forbidden"
      ])
    });
    expect(caseProofExternalExchangeDraftAssemblyResultSchema.safeParse(result).success).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("blocks invalid route, scope, schema, and draft body inputs", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftAssemblyContract(input({
        routePolicy: routePolicy({ operation: "confirm_draft", bodyClass: "metadata_only_staff_confirmation" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["route_policy_not_allowed", "preparation_input_not_ready", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftAssemblyContract(input({
        activeAccountScope: account({ accountKind: "dental_lab" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["source_account_scope_required", "preparation_input_not_ready", "draft_write_forbidden"]
    });

    const wrongBody = {
      schemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
      draftVersion: "draft-v1",
      idempotencyKey: "idempotency:cancel",
      staffIntent: "cancel_draft_only",
      cancellationReason: "staff_cancelled"
    };
    expect(
      evaluateCaseProofExternalExchangeDraftAssemblyContract(input({
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(wrongBody),
        draftRequestBody: wrongBody
      }))
    ).toMatchObject({
      status: "blocked",
      draftRequestBodyAccepted: false,
      reasonCodes: ["request_body_schema_not_allowed", "preparation_input_not_ready", "draft_write_forbidden"]
    });
  });

  it("fails closed on mismatched send result and server draft context facts", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftAssemblyContract(input({
        exchangeSendContractResult: evaluateCaseProofExternalExchangeSendContract({
          exchangeSendGateEnabled: true,
          standingPermissionConfirmed: true,
          ownerApprovedVaExternalExchange: false,
          accountScope: account(),
          routingDecision: routingDecision(),
          packetReview: packetReview(),
          verifiedLabLookup: verifiedLabLookup(),
          actionClass: "caseproof_packet_submission",
          deliveryChannel: "caseproof_internal",
          humanReviewConfirmed: true,
          staffConfirmationRecorded: false,
          idempotencyKey: rawIdempotencyKey
        })
      }))
    ).toMatchObject({
      status: "server_assembly_required",
      exchangeSendContractResultAvailable: true,
      reasonCodes: expect.arrayContaining(["exchange_send_contract_not_eligible"])
    });

    expect(
      evaluateCaseProofExternalExchangeDraftAssemblyContract(input({
        serverDraftContext: serverDraftContext({ targetLabDirectoryEntryId: "lab-dir-other" })
      }))
    ).toMatchObject({
      preparationInputReady: false,
      reasonCodes: expect.arrayContaining(["target_lab_directory_entry_mismatch"])
    });

    expect(
      evaluateCaseProofExternalExchangeDraftAssemblyContract(input({
        serverDraftContext: serverDraftContext({ idempotencyKeyDigest: rawIdempotencyKey })
      }))
    ).toMatchObject({
      preparationInputReady: false,
      reasonCodes: expect.arrayContaining(["idempotency_digest_required"])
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
      const result = evaluateCaseProofExternalExchangeDraftAssemblyContract({
        ...input(),
        ...unsafe
      });

      expect(result).toMatchObject({
        status: "blocked",
        draftAssemblyAllowed: false,
        reasonCodes: ["invalid_request", "preparation_input_not_ready", "draft_write_forbidden"]
      });
      expectNoOperationalBehavior(result);
    }
  });
});
