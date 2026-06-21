import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofExternalExchangeDraftServerFactSourceDerivationSchema,
  caseProofExternalExchangeDraftServerFactSourceInputBoundarySchema,
  caseProofExternalExchangeDraftServerFactSourceLabels,
  caseProofExternalExchangeDraftServerFactSourcePlanSchema,
  caseProofExternalExchangeDraftServerFactSourcesControlSchema,
  caseProofExternalExchangeDraftServerFactSourcesReasonCodeSchema,
  caseProofExternalExchangeDraftServerFactSourcesResultSchema,
  caseProofExternalExchangeDraftServerFactSourcesStatusSchema,
  evaluateCaseProofExternalExchangeDraftServerFactSourcesContract,
  isSafeCaseProofExternalExchangeDraftServerFactSourcesResult,
  type CaseProofExternalExchangeDraftServerFactSourcesResult
} from "../src/platform/caseProofExternalExchangeDraftServerFactSourcesContract";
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
  result: CaseProofExternalExchangeDraftServerFactSourcesResult
): void {
  expect(result.clientProvidedSourceFactsAccepted).toBe(false);
  expect(result.serverRoutingDecisionAvailable).toBe(false);
  expect(result.packetReviewAvailable).toBe(false);
  expect(result.verifiedLabLookupAvailable).toBe(false);
  expect(result.serverDraftContextAvailable).toBe(false);
  expect(result.exchangeSendContractResultAvailable).toBe(false);
  expect(result.serverFactsContractCallAllowed).toBe(false);
  expect(result.routeConsumerAllowed).toBe(false);
  expect(result.preparationInputReady).toBe(false);
  expect(result.purePreparationContractCallAllowed).toBe(false);
  expect(result.preparedDraftPreflightAvailable).toBe(false);
  expect(result.preparedDraftStoreCallAllowed).toBe(false);
  expect(result.metadataOnlySourcePlan).toBe(true);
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

describe("CaseProof external exchange draft server fact-source contract", () => {
  it("returns a metadata-only backend-owned derivation plan", () => {
    const result = evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(input());

    expect(result).toMatchObject({
      status: "server_fact_sources_planned",
      requiredRole: "operator_or_stricter",
      serverFactSourceDerivationAllowed: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      backendOwnedSourceDerivationsPlanned: true,
      sourceDerivations: [
        {
          source: "server_routing_decision",
          backendOwned: true,
          clientProvided: false,
          derivation: "decide_caseproof_routing",
          inputBoundary: "active_account_scope_lab_directory_entry_case_packet_template"
        },
        {
          source: "packet_review",
          backendOwned: true,
          clientProvided: false,
          derivation: "review_case_packet_with_template",
          inputBoundary: "case_packet_requirement_template_account_scope"
        },
        {
          source: "verified_lab_lookup",
          backendOwned: true,
          clientProvided: false,
          derivation: "read_only_verified_lab_directory_lookup",
          inputBoundary: "active_account_scope_target_lab_directory_entry"
        },
        {
          source: "server_draft_context",
          backendOwned: true,
          clientProvided: false,
          derivation: "server_generated_draft_context",
          inputBoundary: "server_draft_id_digest_and_timestamps"
        }
      ],
      reasonCodes: expect.arrayContaining([
        "server_routing_decision_derivation_planned",
        "packet_review_derivation_planned",
        "verified_lab_lookup_derivation_planned",
        "server_draft_context_derivation_planned",
        "route_consumer_not_enabled",
        "draft_server_facts_contract_not_called",
        "store_write_not_called",
        "draft_write_forbidden",
        "production_phi_entry_not_allowed"
      ])
    });
    expect(result.sourceDerivations.every((source) => source.currentRouteAvailable === false)).toBe(true);
    expect(result.sourceDerivations.every((source) => source.routeConsumerAllowed === false)).toBe(true);
    expect(result.sourceDerivations.every((source) => source.runtimeLookupAllowed === false)).toBe(true);
    expect(result.sourceDerivations.every((source) => source.writeAllowed === false)).toBe(true);
    expect(result.sourceDerivations.every((source) => source.phiIncluded === false)).toBe(true);
    expect(result.requiredControls).toEqual([
      "route_policy_required",
      "server_derived_active_account_scope_required",
      "request_body_schema_required",
      "strict_draft_request_body_required",
      "backend_owned_fact_sources_required",
      "client_fact_submission_forbidden",
      "server_routing_decision_derivation_required",
      "packet_review_derivation_required",
      "read_only_verified_lab_lookup_required",
      "server_generated_draft_context_required",
      "route_consumer_not_enabled",
      "draft_server_facts_contract_not_called",
      "pure_preparation_contract_not_called",
      "prepared_draft_preflight_not_called",
      "store_write_not_called",
      "metadata_only_source_plan",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.sourceDerivations)).toBe(true);
    expect(result.sourceDerivations.every((source) => Object.isFrozen(source))).toBe(true);
    expect(Object.isFrozen(result.requiredControls)).toBe(true);
    expect(Object.isFrozen(result.reasonCodes)).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftServerFactSourcesResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("blocks non-create routes, invalid scope, and non-source account kinds", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(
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
      sourceDerivations: [],
      reasonCodes: ["create_draft_route_required", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(input({
        activeAccountScope: { accountId: "" }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_active_account_scope", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(input({
        activeAccountScope: account({ membershipRole: "viewer" })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["operator_role_required", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(input({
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
      evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(input({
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
      evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(input({
        draftRequestBody: confirmation
      }))
    ).toMatchObject({
      status: "blocked",
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: false,
      reasonCodes: ["draft_request_body_required", "draft_write_forbidden"]
    });
  });

  it("rejects client-supplied facts, route-write, raw payload, and PHI-shaped fields", () => {
    for (const unsafe of [
      { serverRoutingDecision: {} },
      { routingDecision: {} },
      { packetReview: {} },
      { verifiedLabLookup: {} },
      { serverDraftContext: { draftId: "draft-synthetic" } },
      { clientProvidedSourceFacts: [] },
      { sourceFacts: [] },
      { exchangeSendContractResult: {} },
      { serverFactsResult: {} },
      { preparationResult: {} },
      { rawIdempotencyKey },
      { idempotencyKeyDigest: "digest:synthetic" },
      { createPreparedDraftIfAbsent: true },
      { patientName: "Synthetic Patient" },
      { rawPayload: {} },
      { publicUrl: "https://example.invalid/private" },
      { prompt: "read image" },
      { dispatch: true }
    ]) {
      const result = evaluateCaseProofExternalExchangeDraftServerFactSourcesContract({
        ...input(),
        ...unsafe
      });

      expect(result).toMatchObject({
        status: "blocked",
        serverFactSourceDerivationAllowed: false,
        reasonCodes: ["invalid_request", "client_fact_submission_forbidden", "draft_write_forbidden"]
      });
      expectNoOperationalBehavior(result);
    }
  });

  it("exports strict status, derivation, boundary, control, reason, and result schemas", () => {
    expect(caseProofExternalExchangeDraftServerFactSourcesStatusSchema.options).toEqual([
      "blocked",
      "server_fact_sources_planned"
    ]);
    expect(caseProofExternalExchangeDraftServerFactSourceDerivationSchema.options).toEqual([
      "decide_caseproof_routing",
      "review_case_packet_with_template",
      "read_only_verified_lab_directory_lookup",
      "server_generated_draft_context"
    ]);
    expect(caseProofExternalExchangeDraftServerFactSourceInputBoundarySchema.options).toEqual([
      "active_account_scope_lab_directory_entry_case_packet_template",
      "case_packet_requirement_template_account_scope",
      "active_account_scope_target_lab_directory_entry",
      "server_draft_id_digest_and_timestamps"
    ]);
    expect(caseProofExternalExchangeDraftServerFactSourceLabels).toEqual([
      "server_routing_decision",
      "packet_review",
      "verified_lab_lookup",
      "server_draft_context"
    ]);
    expect(caseProofExternalExchangeDraftServerFactSourcesControlSchema.options).toContain(
      "client_fact_submission_forbidden"
    );
    expect(caseProofExternalExchangeDraftServerFactSourcesReasonCodeSchema.options).toContain(
      "route_consumer_not_enabled"
    );
    const result = evaluateCaseProofExternalExchangeDraftServerFactSourcesContract(input());
    expect(caseProofExternalExchangeDraftServerFactSourcePlanSchema.safeParse(result.sourceDerivations[0]).success)
      .toBe(true);
    expect(caseProofExternalExchangeDraftServerFactSourcesResultSchema.safeParse(result).success).toBe(true);
    expect(caseProofExternalExchangeDraftServerFactSourcesResultSchema.safeParse({
      ...result,
      draftId: "draft-synthetic"
    }).success).toBe(false);
  });
});
