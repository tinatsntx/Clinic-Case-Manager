import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import { evaluateCaseProofExternalExchangeRequestBodySchema } from "../src/platform/caseProofExternalExchangeRequestBodyContract";
import {
  caseProofExternalExchangeTerminalDraftTransitionReadinessControlSchema,
  caseProofExternalExchangeTerminalDraftTransitionReadinessReasonCodeSchema,
  caseProofExternalExchangeTerminalDraftTransitionReadinessResultSchema,
  caseProofExternalExchangeTerminalDraftTransitionReadinessStatusSchema,
  evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract,
  isSafeCaseProofExternalExchangeTerminalDraftTransitionReadinessResult,
  type CaseProofExternalExchangeTerminalDraftTransitionReadinessResult
} from "../src/platform/caseProofExternalExchangeTerminalDraftTransitionReadinessContract";
import { evaluateCaseProofExternalExchangeRoutePolicy } from "../src/platform/caseProofExternalExchangeRoutePolicy";

const rawConfirmIdempotencyKey = "idempotency:synthetic-draft:confirm";
const rawCancelIdempotencyKey = "idempotency:synthetic-draft:cancel";

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct-synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "user-synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

function confirmationBody(): Record<string, unknown> {
  return {
    schemaVersion: "caseproof.externalExchangeDraftConfirmation.v1",
    draftVersion: "draft-v1",
    idempotencyKey: rawConfirmIdempotencyKey,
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

function cancellationBody(): Record<string, unknown> {
  return {
    schemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
    draftVersion: "draft-v1",
    idempotencyKey: rawCancelIdempotencyKey,
    staffIntent: "cancel_draft_only",
    cancellationReason: "staff_cancelled"
  };
}

function draftRequestBody(): Record<string, unknown> {
  return {
    schemaVersion: "caseproof.externalExchangeDraftRequest.v1",
    actionClass: "caseproof_packet_submission",
    deliveryChannel: "caseproof_internal",
    reviewedPacketId: "packet-synthetic-reviewed",
    routingDecisionId: "decision:packet-synthetic-reviewed:lab-synthetic-caseproof",
    routingDecisionVersion: "routing-v1",
    packetReviewVersion: "review-v1",
    targetLabDirectoryEntryId: "lab-dir-synthetic-caseproof",
    idempotencyKey: "idempotency:synthetic-packet:request",
    staffIntent: "prepare_draft_only",
    clientDisplayVersion: "display-v1"
  };
}

function routePolicy(operation: "confirm_draft" | "cancel_draft" | "create_draft" = "confirm_draft") {
  const routeInputs = {
    confirm_draft: {
      operation,
      bodyClass: "metadata_only_staff_confirmation",
      requestedDraftId: "draft-synthetic"
    },
    cancel_draft: {
      operation,
      bodyClass: "metadata_only_cancellation",
      requestedDraftId: "draft-synthetic"
    },
    create_draft: {
      operation,
      bodyClass: "metadata_only_draft_request",
      requestedDraftId: null
    }
  } as const;

  return evaluateCaseProofExternalExchangeRoutePolicy({
    externalExchangeRoutesEnabled: true,
    authenticated: true,
    activeAccountScope: account(),
    method: "POST",
    ...routeInputs[operation]
  });
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    routePolicy: routePolicy(),
    requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(confirmationBody()),
    ...overrides
  };
}

function expectNoOperationalBehavior(
  result: CaseProofExternalExchangeTerminalDraftTransitionReadinessResult,
  options: { preparedDraftReadAvailable?: boolean } = {}
): void {
  expect(result.preparedDraftReadAvailable).toBe(options.preparedDraftReadAvailable === true);
  expect(result.terminalTransitionContractCallAllowed).toBe(false);
  expect(result.terminalTransitionStoreCallAllowed).toBe(false);
  expect(result.terminalTransitionWriteAllowed).toBe(false);
  expect(result.metadataOnlyReadiness).toBe(true);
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
  expect(JSON.stringify(result)).not.toContain(rawConfirmIdempotencyKey);
  expect(JSON.stringify(result)).not.toContain(rawCancelIdempotencyKey);
  expect(JSON.stringify(result)).not.toContain("draft-synthetic");
  expect(JSON.stringify(result)).not.toContain("acct-synthetic-doctor-office");
}

describe("CaseProof external exchange terminal draft transition readiness contract", () => {
  it("returns metadata-only prepared-draft-read readiness for an allowed confirm parser result", () => {
    const result = evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract(input());

    expect(result).toMatchObject({
      status: "prepared_draft_read_required",
      requiredRole: "operator_or_stricter",
      requestedTransition: "confirm",
      terminalTransitionReadinessAllowed: true,
      reasonCodes: expect.arrayContaining([
        "prepared_draft_read_required",
        "terminal_transition_contract_not_called",
        "terminal_transition_store_write_not_called",
        "terminal_transition_write_forbidden",
        "production_phi_entry_not_allowed"
      ])
    });
    expect(result.requiredControls).toEqual([
      "route_policy_required",
      "request_body_schema_required",
      "existing_prepared_draft_read_required",
      "pure_terminal_transition_contract_required",
      "terminal_transition_store_write_not_called_by_route",
      "metadata_only_readiness",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(isSafeCaseProofExternalExchangeTerminalDraftTransitionReadinessResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("returns metadata-only prepared-draft-read readiness for an allowed cancel parser result", () => {
    const result = evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract(
      input({
        routePolicy: routePolicy("cancel_draft"),
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(cancellationBody())
      })
    );

    expect(result).toMatchObject({
      status: "prepared_draft_read_required",
      requestedTransition: "cancel",
      terminalTransitionReadinessAllowed: true
    });
    expectNoOperationalBehavior(result);
  });

  it("reports terminal contract readiness after a route-level prepared-draft read is available", () => {
    const result = evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract(
      input({ preparedDraftReadAvailable: true })
    );

    expect(result).toMatchObject({
      status: "terminal_transition_contract_required",
      requestedTransition: "confirm",
      terminalTransitionReadinessAllowed: true,
      preparedDraftReadAvailable: true,
      terminalTransitionContractCallAllowed: false,
      terminalTransitionStoreCallAllowed: false,
      terminalTransitionWriteAllowed: false,
      reasonCodes: expect.arrayContaining([
        "prepared_draft_read_available",
        "terminal_transition_contract_not_called",
        "terminal_transition_store_write_not_called",
        "terminal_transition_write_forbidden",
        "production_phi_entry_not_allowed"
      ])
    });
    expect(result.reasonCodes).not.toContain("prepared_draft_read_required");
    expectNoOperationalBehavior(result, { preparedDraftReadAvailable: true });
  });

  it("blocks non-terminal routes and mismatched request-body schemas", () => {
    const createRoute = evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract(
      input({
        routePolicy: routePolicy("create_draft"),
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(draftRequestBody())
      })
    );
    expect(createRoute).toMatchObject({
      status: "blocked",
      requestedTransition: null,
      terminalTransitionReadinessAllowed: false,
      reasonCodes: ["terminal_transition_route_required", "terminal_transition_write_forbidden"]
    });
    expectNoOperationalBehavior(createRoute);

    const mismatchedBody = evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract(
      input({
        requestBodySchemaResult: evaluateCaseProofExternalExchangeRequestBodySchema(cancellationBody())
      })
    );
    expect(mismatchedBody).toMatchObject({
      status: "blocked",
      requestedTransition: "confirm",
      terminalTransitionReadinessAllowed: false,
      reasonCodes: ["request_body_schema_not_allowed", "terminal_transition_write_forbidden"]
    });
    expectNoOperationalBehavior(mismatchedBody);
  });

  it("blocks disallowed route policy, raw idempotency, unsafe metadata, and PHI-shaped fields", () => {
    const deniedRoute = evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract(
      input({
        routePolicy: evaluateCaseProofExternalExchangeRoutePolicy({
          externalExchangeRoutesEnabled: true,
          authenticated: true,
          activeAccountScope: null,
          operation: "confirm_draft",
          method: "POST",
          bodyClass: "metadata_only_staff_confirmation",
          requestedDraftId: "draft-synthetic"
        })
      })
    );
    expect(deniedRoute).toMatchObject({
      status: "blocked",
      reasonCodes: ["route_policy_not_allowed", "terminal_transition_write_forbidden"]
    });

    for (const unsafe of [
      { idempotencyKey: rawConfirmIdempotencyKey },
      { preparedDraftId: "draft-synthetic" },
      { patientIdentifier: "DOE, I1234" },
      { publicLink: "https://example.invalid/synthetic" },
      { modelOutput: "synthetic output" }
    ]) {
      const result = evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract({
        ...input(),
        ...unsafe
      });
      expect(result).toMatchObject({
        status: "blocked",
        terminalTransitionReadinessAllowed: false,
        reasonCodes: [
          "invalid_request",
          "raw_idempotency_key_forbidden",
          "terminal_transition_write_forbidden"
        ]
      });
      expectNoOperationalBehavior(result);
    }
  });

  it("exports strict status, control, reason, and result schemas", () => {
    expect(caseProofExternalExchangeTerminalDraftTransitionReadinessStatusSchema.options).toEqual([
      "blocked",
      "prepared_draft_read_required",
      "terminal_transition_contract_required"
    ]);
    expect(caseProofExternalExchangeTerminalDraftTransitionReadinessControlSchema.options).toContain(
      "existing_prepared_draft_read_required"
    );
    expect(caseProofExternalExchangeTerminalDraftTransitionReadinessReasonCodeSchema.options).toContain(
      "terminal_transition_store_write_not_called"
    );
    expect(caseProofExternalExchangeTerminalDraftTransitionReadinessReasonCodeSchema.options).toContain(
      "prepared_draft_read_available"
    );
    expect(
      caseProofExternalExchangeTerminalDraftTransitionReadinessResultSchema.safeParse(
        evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract(input())
      ).success
    ).toBe(true);
  });
});
