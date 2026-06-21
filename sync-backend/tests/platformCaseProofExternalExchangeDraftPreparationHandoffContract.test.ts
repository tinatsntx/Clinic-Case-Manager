import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofExternalExchangeDraftPreparationHandoffControlSchema,
  caseProofExternalExchangeDraftPreparationHandoffReasonCodeSchema,
  caseProofExternalExchangeDraftPreparationHandoffResultSchema,
  caseProofExternalExchangeDraftPreparationHandoffStatusSchema,
  evaluateCaseProofExternalExchangeDraftPreparationHandoffContract,
  isSafeCaseProofExternalExchangeDraftPreparationHandoffResult,
  type CaseProofExternalExchangeDraftPreparationHandoffResult
} from "../src/platform/caseProofExternalExchangeDraftPreparationHandoffContract";
import { evaluateCaseProofExternalExchangeRequestBodySchema } from "../src/platform/caseProofExternalExchangeRequestBodyContract";
import { evaluateCaseProofExternalExchangeRoutePolicy } from "../src/platform/caseProofExternalExchangeRoutePolicy";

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

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const body = draftRequest();
  return {
    routePolicy: routePolicy(),
    activeAccountScope: account(),
    requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body),
    draftRequestBody: body,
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

function expectNoOperationalBehavior(
  result: CaseProofExternalExchangeDraftPreparationHandoffResult
): void {
  expect(result.exchangeSendContractResultAvailable).toBe(false);
  expect(result.serverDraftContextAvailable).toBe(false);
  expect(result.preparationCandidateAvailable).toBe(false);
  expect(result.preparedDraftPreflightAvailable).toBe(false);
  expect(result.preparedDraftStoreCallAllowed).toBe(false);
  expect(result.metadataOnlyHandoff).toBe(true);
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
  expect(JSON.stringify(result)).not.toContain("user-synthetic-operator");
  expect(JSON.stringify(result)).not.toContain("packet-synthetic-reviewed");
  expect(JSON.stringify(result)).not.toContain("decision:packet-synthetic-reviewed:lab-synthetic-caseproof");
  expect(JSON.stringify(result)).not.toContain("lab-dir-synthetic-caseproof");
}

describe("CaseProof external exchange draft preparation handoff contract", () => {
  it("returns metadata-only server handoff proof after create-draft route and body proof", () => {
    const result = evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(input());

    expect(result).toMatchObject({
      status: "server_handoff_ready",
      requiredRole: "operator_or_stricter",
      draftPreparationHandoffAllowed: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      reasonCodes: expect.arrayContaining([
        "external_exchange_send_contract_required",
        "server_draft_context_required",
        "preparation_candidate_not_available",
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
      "server_draft_context_required",
      "pure_preparation_contract_not_called_by_route",
      "prepared_draft_preflight_not_called_by_route",
      "store_write_not_called_by_route",
      "metadata_only_handoff",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.requiredControls)).toBe(true);
    expect(Object.isFrozen(result.reasonCodes)).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftPreparationHandoffResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("blocks non-create routes, invalid scope, and non-source account kinds", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(
        input({
          routePolicy: routePolicy({
            operation: "confirm_draft",
            bodyClass: "metadata_only_staff_confirmation",
            requestedDraftId: "draft-synthetic"
          })
        })
      )
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["create_draft_route_required", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(input({
        activeAccountScope: { accountId: "" }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_active_account_scope", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(input({
        activeAccountScope: account({ membershipRole: "viewer" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["operator_role_required", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(input({
        activeAccountScope: account({ accountKind: "dental_lab" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["source_account_scope_required", "draft_write_forbidden"]
    });
  });

  it("requires draft request schema and strict draft request body", () => {
    const confirmation = confirmationBody();

    expect(
      evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(input({
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(confirmation),
        draftRequestBody: confirmation
      }))
    ).toMatchObject({
      status: "blocked",
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: false,
      reasonCodes: ["request_body_schema_not_allowed", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(input({
        draftRequestBody: confirmation
      }))
    ).toMatchObject({
      status: "blocked",
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: false,
      reasonCodes: ["draft_request_body_required", "draft_write_forbidden"]
    });
  });

  it("rejects unexpected route-write, preflight, store, raw payload, and PHI-shaped top-level fields", () => {
    for (const unsafe of [
      { serverDraftContext: { draftId: "draft-synthetic" } },
      { exchangeSendContractResult: {} },
      { preparationResult: {} },
      { idempotencyDigestLookup: {} },
      { rawIdempotencyKey: rawIdempotencyKey },
      { idempotencyKeyDigest: "digest:synthetic" },
      { createPreparedDraftIfAbsent: true },
      { patientName: "Synthetic Patient" },
      { rawPayload: {} },
      { publicUrl: "https://example.invalid/private" },
      { prompt: "read image" },
      { dispatch: true }
    ]) {
      const result = evaluateCaseProofExternalExchangeDraftPreparationHandoffContract({
        ...input(),
        ...unsafe
      });

      expect(result).toMatchObject({
        status: "blocked",
        draftPreparationHandoffAllowed: false,
        reasonCodes: ["invalid_request", "draft_write_forbidden"]
      });
      expectNoOperationalBehavior(result);
    }
  });

  it("exports strict status, control, reason, and result schemas", () => {
    expect(caseProofExternalExchangeDraftPreparationHandoffStatusSchema.options).toEqual([
      "blocked",
      "server_handoff_ready"
    ]);
    expect(caseProofExternalExchangeDraftPreparationHandoffControlSchema.options).toContain(
      "store_write_not_called_by_route"
    );
    expect(caseProofExternalExchangeDraftPreparationHandoffReasonCodeSchema.options).toContain(
      "prepared_draft_preflight_not_available"
    );
    const result = evaluateCaseProofExternalExchangeDraftPreparationHandoffContract(input());
    expect(caseProofExternalExchangeDraftPreparationHandoffResultSchema.safeParse(result).success).toBe(true);
    expect(caseProofExternalExchangeDraftPreparationHandoffResultSchema.safeParse({
      ...result,
      draftId: "draft-synthetic"
    }).success).toBe(false);
  });
});
