import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import type { CasePacket } from "../src/platform/casePacket";
import { evaluateCaseProofExternalExchangeDraftAssemblyContract } from "../src/platform/caseProofExternalExchangeDraftAssemblyContract";
import { evaluateCaseProofExternalExchangeDraftServerFactsContract } from "../src/platform/caseProofExternalExchangeDraftServerFactsContract";
import {
  caseProofExternalExchangeDraftServerFactDerivationControlSchema,
  caseProofExternalExchangeDraftServerFactDerivationReasonCodeSchema,
  caseProofExternalExchangeDraftServerFactDerivationResultSchema,
  caseProofExternalExchangeDraftServerFactDerivationStatusSchema,
  evaluateCaseProofExternalExchangeDraftServerFactDerivationContract,
  isSafeCaseProofExternalExchangeDraftServerFactDerivationResult,
  type CaseProofExternalExchangeDraftServerFactDerivationResult
} from "../src/platform/caseProofExternalExchangeDraftServerFactDerivationContract";
import { evaluateCaseProofExternalExchangeRequestBodySchema } from "../src/platform/caseProofExternalExchangeRequestBodyContract";
import { evaluateCaseProofExternalExchangeRoutePolicy } from "../src/platform/caseProofExternalExchangeRoutePolicy";
import {
  buildSyntheticInHouseLabRow,
  buildSyntheticUnmanagedLabRow,
  buildSyntheticVerifiedCaseProofLabRow
} from "./helpers/caseproofLabDirectoryFixtures";

const rawIdempotencyKey = "idempotency:synthetic-packet:request";
const idempotencyDigest = "digest:synthetic-packet-request";
const now = "2026-06-21T12:00:00.000Z";
const later = "2026-06-21T12:05:00.000Z";
const sourceAccountId = "acct-synthetic-demo";
const linkedCaseProofAccountId = "acct-synthetic-caseproof-lab";

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: sourceAccountId,
    accountKind: "demo",
    userId: "user-synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

function casePacket(overrides: Partial<CasePacket> = {}): CasePacket {
  return {
    packetId: "packet-synthetic-reviewed",
    sourceAccountId,
    targetLabId: "lab-dir-synthetic-caseproof",
    routingMode: "caseproof_lab",
    patientDisplayKey: "SYNTHETIC, S0000",
    providerName: "Synthetic Provider",
    caseType: "Crown",
    product: "Synthetic Zirconia",
    tooth: "19",
    shade: "A2",
    requestedReturnDate: "2026-06-30T13:00:00.000Z",
    doctorCaseId: "SYN-CASE-001",
    requirementSummary: [
      { requirementKey: "scan_or_impression", status: "received", waiverReason: null },
      { requirementKey: "bite", status: "received", waiverReason: null },
      { requirementKey: "opposing", status: "received", waiverReason: null }
    ],
    ...overrides
  };
}

function draftRequest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "caseproof.externalExchangeDraftRequest.v1",
    actionClass: "caseproof_packet_submission",
    deliveryChannel: "caseproof_internal",
    reviewedPacketId: "packet-synthetic-reviewed",
    routingDecisionId: "decision:packet-synthetic-reviewed:lab-dir-synthetic-caseproof",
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

function serverDraftContext(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    draftId: "draft-synthetic-prepared",
    targetLabDirectoryEntryId: "lab-dir-synthetic-caseproof",
    linkedCaseProofAccountId,
    idempotencyKeyDigest: idempotencyDigest,
    synthetic: true,
    createdAt: now,
    updatedAt: later,
    ...overrides
  };
}

function verifiedLabRow(overrides: Record<string, unknown> = {}) {
  return buildSyntheticVerifiedCaseProofLabRow({
    id: "lab-dir-synthetic-caseproof",
    created_by_account_id: sourceAccountId,
    linked_caseproof_account_id: linkedCaseProofAccountId,
    ...overrides
  });
}

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const body = draftRequest();
  return {
    serverFactDerivationGateEnabled: true,
    draftServerFactsGateEnabled: true,
    externalExchangeSendGateEnabled: true,
    standingPermissionConfirmed: true,
    ownerApprovedVaExternalExchange: false,
    routePolicy: routePolicy(),
    activeAccountScope: account(),
    requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body),
    draftRequestBody: body,
    casePacket: casePacket(),
    templateKey: "single_crown",
    labDirectoryRow: verifiedLabRow(),
    serverDraftContext: serverDraftContext(),
    humanReviewConfirmed: true,
    staffConfirmationRecorded: true,
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeDraftServerFactDerivationResult): void {
  expect(result.routeConsumerAllowed).toBe(false);
  expect(result.purePreparationContractCallAllowed).toBe(false);
  expect(result.preparedDraftPreflightAvailable).toBe(false);
  expect(result.preparedDraftStoreCallAllowed).toBe(false);
  expect(result.metadataOnlySourceDerivation).toBe(true);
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
  expect(JSON.stringify(result)).not.toContain("SYNTHETIC, S0000");
  expect(JSON.stringify(result)).not.toContain("Synthetic Provider");
  expect(JSON.stringify(result)).not.toContain("SYN-CASE-001");
  expect(JSON.stringify(result)).not.toContain("Synthetic Zirconia");
  expect(JSON.stringify(result)).not.toContain("Crown");
  expect(JSON.stringify(result)).not.toContain("A2");
  expect(JSON.stringify(result)).not.toContain("2026-06-30T13:00:00.000Z");
  expect(JSON.stringify(result)).not.toMatch(
    /patientName|patientIdentifier|caseNote|notes|ocr|image|photo|fileBytes|rawPayload|publicUrl|signedUrl|credential|token|secret|prompt|model|providerPayload|email|sms|phone/iu
  );
  expect(JSON.stringify(result)).not.toMatch(
    /"providerName"|"doctorCaseId"|"product"|"tooth"|"shade"|"caseType"|"requestedReturnDate"/u
  );
}

describe("CaseProof external exchange draft server fact-derivation contract", () => {
  it("keeps controlled statuses, reason codes, and controls stable", () => {
    expect(caseProofExternalExchangeDraftServerFactDerivationStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "server_fact_sources_derived"
    ]);
    expect(caseProofExternalExchangeDraftServerFactDerivationControlSchema.options).toContain(
      "routing_decision_derived_server_side"
    );
    expect(caseProofExternalExchangeDraftServerFactDerivationControlSchema.options).toContain(
      "server_facts_contract_not_called"
    );
    expect(caseProofExternalExchangeDraftServerFactDerivationReasonCodeSchema.options).toContain(
      "server_facts_input_ready"
    );
    expect(caseProofExternalExchangeDraftServerFactDerivationReasonCodeSchema.options).toContain(
      "route_consumer_not_enabled"
    );
  });

  it("derives server-owned facts from existing pure helpers without calling server facts", () => {
    const result = evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input());

    expect(result).toMatchObject({
      status: "server_fact_sources_derived",
      requiredRole: "operator_or_stricter",
      serverFactDerivationAllowed: true,
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      casePacketAccepted: true,
      trustedLabDirectoryRowAccepted: true,
      routingDecisionDerived: true,
      packetReviewDerived: true,
      verifiedLabLookupDerived: true,
      serverDraftContextDerived: true,
      serverFactsInputReady: true,
      serverFactsContractCallAllowed: false,
      preparationInputReady: false,
      routingDecision: {
        decisionId: "decision:packet-synthetic-reviewed:lab-dir-synthetic-caseproof",
        decisionStatus: "seamless_exchange_candidate",
        routingMode: "caseproof_lab",
        seamlessExchangeEligible: true,
        humanReviewRequired: true,
        autonomousSendAllowed: false
      },
      packetReview: {
        packetId: "packet-synthetic-reviewed",
        sourceAccountId,
        targetLabId: "lab-dir-synthetic-caseproof",
        reviewStatus: "ready_for_human_review",
        missingInfoDraftAvailable: false,
        missingInfoDraftSendState: null,
        humanReviewRequired: true,
        exchangeEligible: true
      },
      verifiedLabLookup: {
        status: "verified_active",
        selectedLabDirectoryEntryId: "lab-dir-synthetic-caseproof",
        linkedCaseProofAccountId,
        lookupAllowed: false,
        labExchangeAllowed: false,
        sendAllowed: false
      },
      reasonCodes: expect.arrayContaining([
        "routing_decision_derived",
        "packet_review_derived",
        "verified_lab_lookup_derived",
        "server_draft_context_derived",
        "server_facts_input_ready",
        "server_facts_contract_not_called",
        "route_consumer_not_enabled",
        "store_write_not_called",
        "draft_write_forbidden"
      ])
    });
    expect(result.requiredControls).toEqual([
      "route_policy_required",
      "server_derived_active_account_scope_required",
      "request_body_schema_required",
      "strict_draft_request_body_required",
      "case_packet_required",
      "requirement_template_required",
      "trusted_lab_directory_row_required",
      "routing_decision_derived_server_side",
      "packet_review_derived_server_side",
      "verified_lab_lookup_derived_server_side",
      "server_draft_context_derived_server_side",
      "server_facts_contract_not_called",
      "route_consumer_not_enabled",
      "pure_preparation_contract_not_called",
      "prepared_draft_preflight_not_called",
      "store_write_not_called",
      "metadata_only_source_derivation",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(caseProofExternalExchangeDraftServerFactDerivationResultSchema.safeParse(result).success).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftServerFactDerivationResult(result)).toBe(true);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.requiredControls)).toBe(true);
    expect(Object.isFrozen(result.reasonCodes)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("feeds draft assembly through the derived server-facts result without preparation, preflight, or writes", () => {
    const body = draftRequest();
    const derivation = evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      draftRequestBody: body,
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body)
    }));
    const serverFacts = evaluateCaseProofExternalExchangeDraftServerFactsContract({
      draftServerFactsGateEnabled: true,
      externalExchangeSendGateEnabled: true,
      standingPermissionConfirmed: true,
      ownerApprovedVaExternalExchange: false,
      routePolicy: routePolicy(),
      activeAccountScope: account(),
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body),
      draftRequestBody: body,
      routingDecision: derivation.routingDecision,
      packetReview: derivation.packetReview,
      verifiedLabLookup: derivation.verifiedLabLookup,
      serverDraftContext: derivation.serverDraftContext,
      humanReviewConfirmed: true,
      staffConfirmationRecorded: true
    });
    const assembly = evaluateCaseProofExternalExchangeDraftAssemblyContract({
      routePolicy: routePolicy(),
      activeAccountScope: account(),
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(body),
      draftRequestBody: body,
      exchangeSendContractResult: serverFacts.exchangeSendContractResult,
      serverDraftContext: serverFacts.serverDraftContext
    });

    expect(derivation.status).toBe("server_fact_sources_derived");
    expect(derivation.serverFactsContractCallAllowed).toBe(false);
    expect(serverFacts.status).toBe("server_facts_ready");
    expect(assembly).toMatchObject({
      status: "preparation_input_ready",
      preparationInputReady: true,
      purePreparationContractCallAllowed: false,
      preparedDraftPreflightAvailable: false,
      preparedDraftStoreCallAllowed: false
    });
    expect(assembly.reasonCodes).toContain("store_write_not_called");
    expect(assembly.reasonCodes).toContain("draft_write_forbidden");
  });

  it("supports unmanaged and in-house source derivation without verified lab lookup", () => {
    const unmanagedBody = draftRequest({
      actionClass: "unmanaged_manual_packet_handoff",
      deliveryChannel: "manual_staff_handoff",
      targetLabDirectoryEntryId: "lab-dir-synthetic-unmanaged",
      routingDecisionId: "decision:packet-synthetic-reviewed:lab-dir-synthetic-unmanaged"
    });
    const unmanaged = evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      draftRequestBody: unmanagedBody,
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(unmanagedBody),
      casePacket: casePacket({
        targetLabId: "lab-dir-synthetic-unmanaged",
        routingMode: "unmanaged_lab"
      }),
      labDirectoryRow: buildSyntheticUnmanagedLabRow({
        id: "lab-dir-synthetic-unmanaged",
        created_by_account_id: sourceAccountId,
        connection_status: "active"
      }),
      serverDraftContext: serverDraftContext({
        targetLabDirectoryEntryId: "lab-dir-synthetic-unmanaged",
        linkedCaseProofAccountId: null
      })
    }));
    expect(unmanaged).toMatchObject({
      status: "server_fact_sources_derived",
      verifiedLabLookup: null,
      verifiedLabLookupDerived: false,
      reasonCodes: expect.arrayContaining(["verified_lab_lookup_not_required"])
    });
    expectNoOperationalBehavior(unmanaged);

    const inHouseBody = draftRequest({
      actionClass: "in_house_status_handoff",
      deliveryChannel: "in_house_internal",
      targetLabDirectoryEntryId: "lab-dir-synthetic-in-house",
      routingDecisionId: "decision:packet-synthetic-reviewed:lab-dir-synthetic-in-house"
    });
    const inHouse = evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      draftRequestBody: inHouseBody,
      requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(inHouseBody),
      casePacket: casePacket({
        targetLabId: "lab-dir-synthetic-in-house",
        routingMode: "in_house_lab"
      }),
      labDirectoryRow: buildSyntheticInHouseLabRow({
        id: "lab-dir-synthetic-in-house",
        created_by_account_id: sourceAccountId,
        owning_account_id: sourceAccountId
      }),
      serverDraftContext: serverDraftContext({
        targetLabDirectoryEntryId: "lab-dir-synthetic-in-house",
        linkedCaseProofAccountId: null
      })
    }));
    expect(inHouse).toMatchObject({
      status: "server_fact_sources_derived",
      routingDecision: { decisionStatus: "in_house_internal" },
      verifiedLabLookup: null,
      verifiedLabLookupDerived: false
    });
    expectNoOperationalBehavior(inHouse);
  });

  it("fails closed on disabled gates, invalid route/scope/body, stale lab rows, and invalid packets", () => {
    expect(evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      serverFactDerivationGateEnabled: false
    }))).toMatchObject({
      status: "disabled_not_available",
      routingDecision: null,
      serverFactsInputReady: false,
      reasonCodes: ["server_fact_derivation_disabled", "disabled_before_scope", "draft_write_forbidden"]
    });

    expect(evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      routePolicy: routePolicy({ operation: "confirm_draft", bodyClass: "metadata_only_staff_confirmation" })
    }))).toMatchObject({
      status: "blocked",
      routingDecisionDerived: false,
      serverFactsContractCallAllowed: false,
      reasonCodes: ["route_policy_not_allowed", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });

    expect(evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      activeAccountScope: account({ membershipRole: "viewer" })
    }))).toMatchObject({
      status: "blocked",
      reasonCodes: ["operator_role_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });

    expect(evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      labDirectoryRow: verifiedLabRow({ deleted_at: "2026-06-21T13:00:00.000Z" })
    }))).toMatchObject({
      status: "blocked",
      reasonCodes: ["inactive_lab_directory_row", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });

    expect(evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      casePacket: { packetId: "bad" }
    }))).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_case_packet", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  });

  it("keeps derived facts blocked when source cross-checks fail", () => {
    const result = evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(input({
      serverDraftContext: serverDraftContext({ idempotencyKeyDigest: rawIdempotencyKey })
    }));

    expect(result).toMatchObject({
      status: "blocked",
      routingDecisionDerived: false,
      packetReviewDerived: false,
      serverFactsContractCallAllowed: false,
      serverFactsInputReady: false,
      preparationInputReady: false,
      serverDraftContext: null,
      reasonCodes: ["idempotency_digest_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
    expectNoOperationalBehavior(result);
  });

  it("rejects client-supplied source facts, operational fields, and PHI-shaped top-level fields", () => {
    for (const unsafe of [
      { routingDecision: {} },
      { packetReview: {} },
      { verifiedLabLookup: {} },
      { createPreparedDraftIfAbsent: true },
      { patientName: "Synthetic Patient" },
      { rawPayload: {} },
      { publicUrl: "https://example.invalid/private" },
      { prompt: "read image" },
      { dispatch: true }
    ]) {
      const result = evaluateCaseProofExternalExchangeDraftServerFactDerivationContract({
        ...input(),
        ...unsafe
      });

      expect(result).toMatchObject({
        status: "blocked",
        routingDecision: null,
        packetReview: null,
        verifiedLabLookup: null,
        serverFactsInputReady: false,
        reasonCodes: ["invalid_request", "preparation_input_facts_not_available", "draft_write_forbidden"]
      });
      expectNoOperationalBehavior(result);
    }
  });
});
