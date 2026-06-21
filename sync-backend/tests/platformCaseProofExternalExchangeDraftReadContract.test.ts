import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofExternalExchangeDraftReadDtoSchema,
  caseProofExternalExchangeDraftReadReasonCodeSchema,
  caseProofExternalExchangeDraftReadResultSchema,
  caseProofExternalExchangeDraftReadStatusSchema,
  evaluateCaseProofExternalExchangeDraftReadContract,
  isSafeCaseProofExternalExchangeDraftReadResult,
  type CaseProofExternalExchangeDraftReadResult
} from "../src/platform/caseProofExternalExchangeDraftReadContract";
import {
  mapCaseProofExternalExchangeDraftRow,
  type CaseProofExternalExchangeDraftPersistenceRecord
} from "../src/platform/caseProofExternalExchangeDraftPersistenceContract";

const now = "2026-06-21T12:00:00.000Z";
const later = "2026-06-21T12:05:00.000Z";

const expectedDraftDtoKeys = [
  "actionClass",
  "createdAt",
  "deliveryChannel",
  "draftId",
  "draftState",
  "synthetic",
  "updatedAt"
];

const deniedDraftDtoPattern =
  /createdByAccountId|sourceAccountId|targetLabId|targetLabDirectoryEntryId|linkedCaseProofAccountId|accountId|userId|membership|reviewedPacketId|routingDecisionId|routingDecisionVersion|packetReviewVersion|idempotency|patient|caseNote|ocr|image|photo|attachment|fileBytes|raw|payload|publicUrl|signedUrl|prompt|model|providerPayload|credential|token|secret/iu;

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct-synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "user-synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "draft-synthetic-caseproof",
    created_by_account_id: "acct-synthetic-doctor-office",
    source_account_id: "acct-synthetic-doctor-office",
    target_lab_id: "lab-synthetic-caseproof",
    target_lab_directory_entry_id: "lab-dir-synthetic-caseproof",
    linked_caseproof_account_id: "acct-synthetic-caseproof-lab",
    reviewed_packet_id: "packet-synthetic-reviewed",
    routing_decision_id: "decision:packet-synthetic-reviewed:lab-synthetic-caseproof",
    routing_decision_version: "routing-v1",
    packet_review_version: "review-v1",
    action_class: "caseproof_packet_submission",
    delivery_channel: "caseproof_internal",
    draft_state: "prepared",
    idempotency_key_digest: "digest:synthetic-idempotency",
    synthetic: true,
    created_at: now,
    updated_at: later,
    confirmed_at: null,
    cancelled_at: null,
    deleted_at: null,
    ...overrides
  };
}

function record(overrides: Record<string, unknown> = {}): CaseProofExternalExchangeDraftPersistenceRecord {
  const mapped = mapCaseProofExternalExchangeDraftRow(row(overrides));
  if (!mapped.ok) {
    throw new Error("Expected synthetic draft row to map.");
  }
  return mapped.value;
}

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    draftReadEnabled: true,
    activeAccountScope: account(),
    requestedDraftId: "draft-synthetic-caseproof",
    draftRecord: record(),
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeDraftReadResult): void {
  expect(result.metadataOnlyResponse).toBe(true);
  expect(result.rawPayloadIncluded).toBe(false);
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
  expect(JSON.stringify(result.draft)).not.toMatch(deniedDraftDtoPattern);
}

describe("CaseProof external exchange draft read contract", () => {
  it("keeps controlled statuses and reason codes stable", () => {
    expect(caseProofExternalExchangeDraftReadStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "not_found_or_ambiguous",
      "metadata_only_draft"
    ]);
    expect(caseProofExternalExchangeDraftReadReasonCodeSchema.options).toEqual([
      "draft_read_disabled",
      "disabled_before_scope",
      "invalid_request",
      "invalid_account_scope",
      "operator_role_required",
      "source_account_scope_required",
      "invalid_requested_draft_id",
      "draft_not_found_or_ambiguous",
      "invalid_draft_record",
      "draft_id_mismatch",
      "account_scope_blocked",
      "draft_not_prepared",
      "draft_deleted",
      "terminal_draft_forbidden",
      "metadata_only_response",
      "no_phi_in_response",
      "raw_payload_forbidden",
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

  it("returns a minimized metadata-only prepared draft response", () => {
    const result = evaluateCaseProofExternalExchangeDraftReadContract(input());

    expect(result).toMatchObject({
      status: "metadata_only_draft",
      httpStatus: 200,
      requiredRole: "operator_or_stricter",
      draftReadResponseAllowed: true,
      draft: {
        draftId: "draft-synthetic-caseproof",
        actionClass: "caseproof_packet_submission",
        deliveryChannel: "caseproof_internal",
        draftState: "prepared",
        synthetic: true,
        createdAt: now,
        updatedAt: later
      },
      reasonCodes: [
        "metadata_only_response",
        "no_phi_in_response",
        "raw_payload_forbidden",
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
    expect(result.draft).not.toBeNull();
    if (result.draft === null) throw new Error("Expected draft DTO.");
    expect(Object.keys(result.draft).sort()).toEqual(expectedDraftDtoKeys);
    expect(caseProofExternalExchangeDraftReadDtoSchema.safeParse(result.draft).success).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftReadResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("fails closed before scope when draft read responses are disabled", () => {
    const result = evaluateCaseProofExternalExchangeDraftReadContract({
      draftReadEnabled: false,
      activeAccountScope: { accountId: "" },
      requestedDraftId: "../bad",
      draftRecord: record({ source_account_id: "acct-other", created_by_account_id: "acct-other" })
    });

    expect(result).toMatchObject({
      status: "disabled_not_available",
      httpStatus: 404,
      draft: null,
      draftReadResponseAllowed: false,
      reasonCodes: ["draft_read_disabled", "disabled_before_scope", "draft_not_found_or_ambiguous"]
    });
    expectNoOperationalBehavior(result);
  });

  it("requires a valid source account scope and operator-or-stricter role", () => {
    expect(evaluateCaseProofExternalExchangeDraftReadContract(input({ activeAccountScope: { accountId: "" } }))).toMatchObject({
      status: "blocked",
      httpStatus: 403,
      reasonCodes: ["invalid_account_scope", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({ activeAccountScope: account({ membershipRole: "viewer" }) })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 403,
      reasonCodes: ["operator_role_required", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({ activeAccountScope: account({ accountKind: "dental_lab" }) })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 403,
      reasonCodes: ["source_account_scope_required", "draft_not_found_or_ambiguous"]
    });
  });

  it("collapses missing, ambiguous, cross-account, and mismatched records to a not-found response", () => {
    expect(evaluateCaseProofExternalExchangeDraftReadContract(input({ draftRecord: null }))).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["draft_not_found_or_ambiguous"]
    });
    expect(evaluateCaseProofExternalExchangeDraftReadContract(input({ requestedDraftId: "../bad" }))).toMatchObject({
      status: "blocked",
      httpStatus: 400,
      reasonCodes: ["invalid_requested_draft_id", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({ requestedDraftId: "draft-other", draftRecord: record({ id: "draft-synthetic-caseproof" }) })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["draft_id_mismatch", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({
          activeAccountScope: account({ accountId: "acct-synthetic-other-office" })
        })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["account_scope_blocked", "draft_not_found_or_ambiguous"]
    });
  });

  it("rejects invalid, deleted, confirmed, and cancelled draft records", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({ draftRecord: { ...record(), sourceAccountId: "" } })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["invalid_draft_record", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({ draftRecord: record({ deleted_at: later }) })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["draft_deleted", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({ draftRecord: record({ draft_state: "confirmed", confirmed_at: later }) })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["draft_not_prepared", "terminal_draft_forbidden", "draft_not_found_or_ambiguous"]
    });
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({ draftRecord: record({ draft_state: "cancelled", cancelled_at: later }) })
      )
    ).toMatchObject({
      status: "not_found_or_ambiguous",
      httpStatus: 404,
      reasonCodes: ["draft_not_prepared", "terminal_draft_forbidden", "draft_not_found_or_ambiguous"]
    });
  });

  it("keeps results deterministic, schema-safe, minimized, and frozen", () => {
    const first = evaluateCaseProofExternalExchangeDraftReadContract(input());
    const second = evaluateCaseProofExternalExchangeDraftReadContract(input());

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(Object.isFrozen(first.draft)).toBe(true);
    expect(caseProofExternalExchangeDraftReadResultSchema.safeParse(first).success).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftReadResult({ ...first, draft: { ...first.draft, sourceAccountId: "leak" } }))
      .toBe(false);
    expect(isSafeCaseProofExternalExchangeDraftReadResult({ ...first, reasonCodes: ["unknown"] })).toBe(false);
    expect(
      evaluateCaseProofExternalExchangeDraftReadContract(
        input({
          patientName: "Synthetic Patient"
        })
      )
    ).toMatchObject({
      status: "blocked",
      httpStatus: 400,
      reasonCodes: ["invalid_request", "draft_not_found_or_ambiguous"]
    });
  });
});
