import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import type { CaseProofExternalExchangeDraftPersistenceRecord } from "../src/platform/caseProofExternalExchangeDraftPersistenceContract";
import type { CaseProofExternalExchangeRequestBodyResult } from "../src/platform/caseProofExternalExchangeRequestBodyContract";
import {
  caseProofExternalExchangeTerminalDraftTransitionControlSchema,
  caseProofExternalExchangeTerminalDraftTransitionReasonCodeSchema,
  caseProofExternalExchangeTerminalDraftTransitionResultSchema,
  caseProofExternalExchangeTerminalDraftTransitionStatusSchema,
  evaluateCaseProofExternalExchangeTerminalDraftTransitionContract,
  isSafeCaseProofExternalExchangeTerminalDraftTransitionResult,
  type CaseProofExternalExchangeTerminalDraftTransitionResult
} from "../src/platform/caseProofExternalExchangeTerminalDraftTransitionContract";

const now = "2026-06-21T12:00:00.000Z";
const later = "2026-06-21T12:05:00.000Z";
const terminalAt = "2026-06-21T12:10:00.000Z";
const rawIdempotencyKey = "idempotency:raw-terminal-transition";

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct-synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "user-synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

function preparedDraft(
  overrides: Partial<CaseProofExternalExchangeDraftPersistenceRecord> = {}
): CaseProofExternalExchangeDraftPersistenceRecord {
  return {
    draftId: "draft-synthetic-terminal",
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
    idempotencyKeyDigest: "digest:prepared-draft",
    synthetic: true,
    createdAt: now,
    updatedAt: later,
    confirmedAt: null,
    cancelledAt: null,
    deletedAt: null,
    deleted: false,
    active: true,
    draftPersistenceAllowed: false,
    sendDispatchAllowed: false,
    labExchangeAllowed: false,
    statusEventWriteAllowed: false,
    labAcceptanceWriteAllowed: false,
    writesAllowed: false,
    publicLinkAllowed: false,
    attachmentStorageAllowed: false,
    aiRuntimeAllowed: false,
    productionPhiEntryAllowed: false,
    ...overrides
  };
}

function requestBodyResult(
  overrides: Partial<CaseProofExternalExchangeRequestBodyResult> = {}
): CaseProofExternalExchangeRequestBodyResult {
  return {
    status: "schema_allowed_metadata_only",
    schemaVersion: "caseproof.externalExchangeDraftConfirmation.v1",
    bodyClass: "metadata_only_staff_confirmation",
    requestBodySchemaAllowed: true,
    routeBodyParsingAllowed: false,
    draftPersistenceAllowed: false,
    sendDispatchAllowed: false,
    labExchangeAllowed: false,
    statusEventWriteAllowed: false,
    labAcceptanceWriteAllowed: false,
    writesAllowed: false,
    routeEnablementAllowed: false,
    featureFlagEnablementAllowed: false,
    publicLinkAllowed: false,
    attachmentStorageAllowed: false,
    aiRuntimeAllowed: false,
    productionPhiEntryAllowed: false,
    requiredControls: [
      "strict_schema_allowlist_required",
      "server_derived_boundaries_required",
      "human_review_required",
      "explicit_staff_confirmation_required",
      "idempotency_required",
      "metadata_only_audit_required",
      "no_autosend",
      "route_body_parser_separate",
      "send_dispatch_forbidden",
      "production_phi_entry_not_allowed"
    ],
    reasonCodes: [
      "metadata_only_schema_allowed",
      "send_dispatch_forbidden",
      "lab_exchange_forbidden",
      "status_event_write_forbidden",
      "lab_acceptance_write_forbidden",
      "writes_forbidden",
      "route_body_parsing_forbidden",
      "route_enablement_forbidden",
      "feature_flag_enablement_forbidden",
      "draft_persistence_forbidden",
      "public_link_forbidden",
      "attachment_storage_forbidden",
      "ai_runtime_forbidden",
      "production_phi_entry_not_allowed"
    ],
    ...overrides
  };
}

function confirmRequest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "caseproof.externalExchangeDraftConfirmation.v1",
    draftVersion: later,
    idempotencyKeyDigest: "digest:terminal-confirm",
    staffIntent: "confirm_draft_only",
    acknowledgedControls: [
      "human_review_required",
      "explicit_staff_confirmation_required",
      "no_autosend",
      "metadata_only_audit_required",
      "send_dispatch_forbidden",
      "production_phi_entry_not_allowed"
    ],
    ...overrides
  };
}

function cancelRequest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
    draftVersion: later,
    idempotencyKeyDigest: "digest:terminal-cancel",
    staffIntent: "cancel_draft_only",
    cancellationReason: "staff_cancelled",
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    terminalTransitionGateEnabled: true,
    activeAccountScope: account(),
    requestedDraftId: "draft-synthetic-terminal",
    requestedTransition: "confirm",
    requestBodySchemaResult: requestBodyResult(),
    terminalRequest: confirmRequest(),
    draftRecord: preparedDraft(),
    serverTransitionedAt: terminalAt,
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeTerminalDraftTransitionResult): void {
  expect(result.metadataOnlyTransition).toBe(true);
  expect(result.rawIdempotencyKeyIncluded).toBe(false);
  expect(result.terminalTransitionWriteAllowed).toBe(false);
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
  expect(JSON.stringify(result.transition)).not.toMatch(
    /sourceAccountId|createdByAccountId|targetLabId|targetLabDirectoryEntryId|linkedCaseProofAccountId|routingDecisionId|reviewedPacketId|packetReviewVersion|idempotencyKeyDigest|patient|caseNote|ocr|image|photo|attachment|fileBytes|rawPayload|publicUrl|signedUrl|credential|token|secret|prompt|model|providerPayload|email|sms|phone/iu
  );
}

describe("CaseProof external exchange terminal draft transition contract", () => {
  it("keeps controlled statuses, controls, and reason codes stable", () => {
    expect(caseProofExternalExchangeTerminalDraftTransitionStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "not_found_or_ambiguous",
      "eligible_metadata_only_terminal_transition"
    ]);
    expect(caseProofExternalExchangeTerminalDraftTransitionControlSchema.options).toEqual([
      "existing_prepared_draft_required",
      "server_derived_account_scope_required",
      "operator_or_stricter_required",
      "request_body_schema_required",
      "safe_idempotency_digest_required",
      "metadata_equivalence_required",
      "fail_closed_on_missing_foreign_deleted_or_terminal_draft",
      "metadata_only_transition",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(caseProofExternalExchangeTerminalDraftTransitionReasonCodeSchema.options).toContain(
      "terminal_write_forbidden"
    );
  });

  it("allows a metadata-only confirmation candidate for an existing prepared draft without permitting writes", () => {
    const result = evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(input());

    expect(result).toMatchObject({
      status: "eligible_metadata_only_terminal_transition",
      httpStatus: 200,
      requiredRole: "operator_or_stricter",
      terminalTransitionCandidateAllowed: true,
      transition: {
        draftId: "draft-synthetic-terminal",
        requestedTransition: "confirm",
        fromDraftState: "prepared",
        toDraftState: "confirmed",
        terminalAt,
        requestBodySchemaVersion: "caseproof.externalExchangeDraftConfirmation.v1",
        bodyClass: "metadata_only_staff_confirmation",
        staffIntent: "confirm_draft_only",
        draftVersion: later,
        cancellationReason: null,
        synthetic: true
      },
      reasonCodes: [
        "eligible_metadata_only_terminal_transition",
        "metadata_only_transition",
        "no_phi_in_transition",
        "raw_idempotency_key_forbidden",
        "terminal_write_forbidden",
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
    expect(result.transition?.acknowledgedControls).toEqual([
      "human_review_required",
      "explicit_staff_confirmation_required",
      "no_autosend",
      "metadata_only_audit_required",
      "send_dispatch_forbidden",
      "production_phi_entry_not_allowed"
    ]);
    expect(isSafeCaseProofExternalExchangeTerminalDraftTransitionResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("allows a metadata-only cancellation candidate with a bounded reason without permitting writes", () => {
    const result = evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
      input({
        requestedTransition: "cancel",
        requestBodySchemaResult: requestBodyResult({
          schemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
          bodyClass: "metadata_only_cancellation"
        }),
        terminalRequest: cancelRequest()
      })
    );

    expect(result).toMatchObject({
      status: "eligible_metadata_only_terminal_transition",
      httpStatus: 200,
      terminalTransitionCandidateAllowed: true,
      transition: {
        requestedTransition: "cancel",
        toDraftState: "cancelled",
        requestBodySchemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
        bodyClass: "metadata_only_cancellation",
        staffIntent: "cancel_draft_only",
        cancellationReason: "staff_cancelled",
        acknowledgedControls: []
      }
    });
    expect(caseProofExternalExchangeTerminalDraftTransitionResultSchema.safeParse(result).success).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("fails closed before scope when disabled", () => {
    const result = evaluateCaseProofExternalExchangeTerminalDraftTransitionContract({
      terminalTransitionGateEnabled: false,
      activeAccountScope: { accountId: "" },
      requestedDraftId: "../bad",
      requestedTransition: "confirm",
      requestBodySchemaResult: requestBodyResult(),
      terminalRequest: confirmRequest(),
      draftRecord: preparedDraft(),
      serverTransitionedAt: terminalAt
    });

    expect(result).toMatchObject({
      status: "disabled_not_available",
      httpStatus: 404,
      transition: null,
      terminalTransitionCandidateAllowed: false,
      reasonCodes: [
        "terminal_transition_disabled",
        "disabled_before_scope",
        "terminal_write_forbidden"
      ]
    });
    expectNoOperationalBehavior(result);
  });

  it("requires source account scope, operator-or-stricter role, and matching request body class", () => {
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({ activeAccountScope: account({ membershipRole: "viewer" }) })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 403,
      reasonCodes: ["operator_role_required", "terminal_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({ activeAccountScope: account({ accountKind: "dental_lab" }) })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 403,
      reasonCodes: ["source_account_scope_required", "terminal_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({
          requestedTransition: "cancel",
          requestBodySchemaResult: requestBodyResult(),
          terminalRequest: confirmRequest()
        })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 400,
      reasonCodes: ["request_body_class_mismatch", "terminal_write_forbidden"]
    });
  });

  it("fails closed for raw idempotency keys, missing controls, and draft-version mismatches", () => {
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({ terminalRequest: confirmRequest({ idempotencyKey: rawIdempotencyKey }) })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 400,
      reasonCodes: [
        "metadata_boundary_field_forbidden",
        "raw_idempotency_key_forbidden",
        "terminal_write_forbidden"
      ]
    });
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({ terminalRequest: confirmRequest({ acknowledgedControls: ["no_autosend"] }) })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 400,
      reasonCodes: ["invalid_terminal_request", "terminal_write_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({ terminalRequest: confirmRequest({ draftVersion: "stale-version" }) })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 409,
      reasonCodes: ["draft_version_mismatch", "terminal_write_forbidden"]
    });
  });

  it("collapses missing, foreign, deleted, and terminal drafts to not-found or blocked responses", () => {
    expect(evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(input({ draftRecord: null }))).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({ draftRecord: preparedDraft({ sourceAccountId: "acct-synthetic-other" }) })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["account_scope_blocked", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({ draftRecord: preparedDraft({ deleted: true, deletedAt: terminalAt, active: false }) })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["draft_deleted", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(
        input({
          draftRecord: preparedDraft({
            draftState: "confirmed",
            confirmedAt: terminalAt,
            active: false
          })
        })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["draft_not_prepared", "terminal_draft_forbidden", "draft_not_found_or_ambiguous"]
    });
  });
});
