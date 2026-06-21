import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofExternalExchangeDraftWriteReadinessControlSchema,
  caseProofExternalExchangeDraftWriteReadinessReasonCodeSchema,
  caseProofExternalExchangeDraftWriteReadinessResultSchema,
  caseProofExternalExchangeDraftWriteReadinessStatusSchema,
  evaluateCaseProofExternalExchangeDraftWriteReadinessContract,
  isSafeCaseProofExternalExchangeDraftWriteReadinessResult,
  type CaseProofExternalExchangeDraftWriteReadinessResult
} from "../src/platform/caseProofExternalExchangeDraftWriteReadinessContract";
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
  return {
    routePolicy: routePolicy(),
    requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(draftRequest()),
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeDraftWriteReadinessResult): void {
  expect(result.serverDerivedDraftContextComplete).toBe(false);
  expect(result.preparedDraftCandidateAvailable).toBe(false);
  expect(result.preparedDraftPreflightAvailable).toBe(false);
  expect(result.preparedDraftStoreCallAllowed).toBe(false);
  expect(result.metadataOnlyReadiness).toBe(true);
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
  expect(JSON.stringify(result)).not.toContain("packet-synthetic-reviewed");
  expect(JSON.stringify(result)).not.toContain("lab-dir-synthetic-caseproof");
  expect(JSON.stringify(result)).not.toContain("acct-synthetic-doctor-office");
}

describe("CaseProof external exchange draft-write readiness contract", () => {
  it("returns metadata-only server-context readiness for an allowed create-draft parser result", () => {
    const result = evaluateCaseProofExternalExchangeDraftWriteReadinessContract(input());

    expect(result).toMatchObject({
      status: "server_context_required",
      requiredRole: "operator_or_stricter",
      draftWriteReadinessAllowed: true,
      reasonCodes: expect.arrayContaining([
        "server_context_required",
        "draft_preparation_required",
        "prepared_draft_preflight_required",
        "store_write_not_called",
        "draft_write_forbidden",
        "production_phi_entry_not_allowed"
      ])
    });
    expect(result.requiredControls).toEqual([
      "route_policy_required",
      "request_body_schema_required",
      "server_derived_draft_context_required",
      "pure_preparation_contract_required",
      "prepared_draft_preflight_required",
      "store_write_not_called_by_route",
      "metadata_only_readiness",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftWriteReadinessResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("blocks non-create routes and non-draft request bodies", () => {
    const confirmRoute = evaluateCaseProofExternalExchangeDraftWriteReadinessContract(
      input({
        routePolicy: routePolicy({
          operation: "confirm_draft",
          bodyClass: "metadata_only_staff_confirmation",
          requestedDraftId: "draft-synthetic"
        })
      })
    );
    expect(confirmRoute).toMatchObject({
      status: "blocked",
      draftWriteReadinessAllowed: false,
      reasonCodes: ["create_draft_route_required", "draft_write_forbidden"]
    });
    expectNoOperationalBehavior(confirmRoute);

    const confirmBody = evaluateCaseProofExternalExchangeDraftWriteReadinessContract(
      input({
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(confirmationBody())
      })
    );
    expect(confirmBody).toMatchObject({
      status: "blocked",
      draftWriteReadinessAllowed: false,
      reasonCodes: ["request_body_schema_not_allowed", "draft_write_forbidden"]
    });
    expectNoOperationalBehavior(confirmBody);
  });

  it("blocks disallowed route policy, raw idempotency, and unexpected metadata", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftWriteReadinessContract(
        input({
          routePolicy: routePolicy({
            activeAccountScope: null
          })
        })
      )
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["route_policy_not_allowed", "draft_write_forbidden"]
    });

    const rawKey = evaluateCaseProofExternalExchangeDraftWriteReadinessContract({
      ...input(),
      idempotencyKey: rawIdempotencyKey
    });
    expect(rawKey).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_request", "raw_idempotency_key_forbidden", "draft_write_forbidden"]
    });
    expectNoOperationalBehavior(rawKey);

    const unexpected = evaluateCaseProofExternalExchangeDraftWriteReadinessContract({
      ...input(),
      serverDraftContext: { draftId: "draft-synthetic" }
    });
    expect(unexpected).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_request", "draft_write_forbidden"]
    });
    expectNoOperationalBehavior(unexpected);
  });

  it("exports strict status, control, reason, and result schemas", () => {
    expect(caseProofExternalExchangeDraftWriteReadinessStatusSchema.options).toEqual([
      "blocked",
      "server_context_required"
    ]);
    expect(caseProofExternalExchangeDraftWriteReadinessControlSchema.options).toContain(
      "store_write_not_called_by_route"
    );
    expect(caseProofExternalExchangeDraftWriteReadinessReasonCodeSchema.options).toContain(
      "draft_persistence_forbidden"
    );
    expect(
      caseProofExternalExchangeDraftWriteReadinessResultSchema.safeParse(
        evaluateCaseProofExternalExchangeDraftWriteReadinessContract(input())
      ).success
    ).toBe(true);
  });
});
