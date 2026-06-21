import { describe, expect, it } from "vitest";
import {
  caseProofExternalExchangeDraftPreflightControlSchema,
  caseProofExternalExchangeDraftPreflightReasonCodeSchema,
  caseProofExternalExchangeDraftPreflightResultSchema,
  caseProofExternalExchangeDraftPreflightStatusSchema,
  evaluateCaseProofExternalExchangeDraftPreflightContract,
  isSafeCaseProofExternalExchangeDraftPreflightResult,
  type CaseProofExternalExchangeDraftPreflightResult
} from "../src/platform/caseProofExternalExchangePreparedDraftPreflightContract";
import type { AccountScope } from "../src/platform/accountIsolation";
import type {
  CaseProofExternalExchangeDraftPreparationCandidate,
  CaseProofExternalExchangeDraftPreparationResult
} from "../src/platform/caseProofExternalExchangeDraftPreparationContract";
import type { CaseProofExternalExchangeDraftPersistenceRecord } from "../src/platform/caseProofExternalExchangeDraftPersistenceContract";

const now = "2026-06-21T12:00:00.000Z";
const later = "2026-06-21T12:05:00.000Z";
const rawIdempotencyKey = "idempotency:synthetic-packet:request";
const idempotencyDigest = "digest:synthetic-packet-request";

const expectedPreparedDraftKeys = [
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

function candidate(
  overrides: Partial<CaseProofExternalExchangeDraftPreparationCandidate> = {}
): CaseProofExternalExchangeDraftPreparationCandidate {
  return {
    draftId: "draft-synthetic-prepared-new",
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
    deletedAt: null,
    ...overrides
  };
}

function preparationResult(
  overrides: Partial<CaseProofExternalExchangeDraftPreparationResult> = {}
): CaseProofExternalExchangeDraftPreparationResult {
  return {
    status: "eligible_prepared_draft_candidate",
    candidate: candidate(),
    requiredRole: "operator_or_stricter",
    draftPreparationCandidateAllowed: true,
    metadataOnlyCandidate: true,
    rawIdempotencyKeyIncluded: false,
    draftWritePersistenceAllowed: false,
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
    ],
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
    ],
    ...overrides
  };
}

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct-synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "user-synthetic-operator",
    membershipRole: "operator",
    ...overrides
  };
}

function existingRecord(
  overrides: Partial<CaseProofExternalExchangeDraftPersistenceRecord> = {}
): CaseProofExternalExchangeDraftPersistenceRecord {
  return {
    draftId: "draft-synthetic-prepared-existing",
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
    createdAt: "2026-06-21T11:55:00.000Z",
    updatedAt: "2026-06-21T11:56:00.000Z",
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

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    draftPreflightGateEnabled: true,
    activeAccountScope: account(),
    preparationResult: preparationResult(),
    idempotencyDigestLookup: {
      status: "no_active_match",
      existingPreparedDraft: null
    },
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeDraftPreflightResult): void {
  expect(result.metadataOnlyPreflight).toBe(true);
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
  expect(JSON.stringify({
    existingPreparedDraft: result.existingPreparedDraft,
    newDraftCandidate: result.newDraftCandidate
  })).not.toMatch(
    /patient|caseNote|notes|ocr|image|photo|attachment|fileBytes|rawPayload|publicUrl|signedUrl|credential|token|secret|prompt|model|providerPayload|email|sms|phone/iu
  );
}

describe("CaseProof external exchange draft preflight contract", () => {
  it("keeps controlled statuses, reason codes, and controls stable", () => {
    expect(caseProofExternalExchangeDraftPreflightStatusSchema.options).toEqual([
      "disabled_not_available",
      "blocked",
      "eligible_new_prepared_draft_candidate",
      "idempotent_existing_prepared_draft"
    ]);
    expect(caseProofExternalExchangeDraftPreflightControlSchema.options).toEqual([
      "pure_preparation_candidate_required",
      "existing_idempotency_digest_lookup_required",
      "metadata_equivalence_required",
      "fail_closed_on_duplicate_or_ambiguous_prepared_drafts",
      "transaction_or_unique_partial_index_required_before_runtime_write",
      "metadata_only_preflight",
      "no_autosend",
      "disabled_by_default"
    ]);
    expect(caseProofExternalExchangeDraftPreflightReasonCodeSchema.options).toEqual([
      "draft_preflight_disabled",
      "disabled_before_scope",
      "invalid_request",
      "metadata_boundary_field_forbidden",
      "invalid_account_scope",
      "operator_role_required",
      "source_account_scope_required",
      "account_scope_mismatch",
      "preparation_result_not_eligible",
      "invalid_idempotency_digest_lookup",
      "ambiguous_active_prepared_drafts",
      "active_digest_match_required",
      "foreign_existing_draft_forbidden",
      "idempotency_digest_mismatch",
      "deleted_existing_draft_forbidden",
      "terminal_existing_draft_forbidden",
      "duplicate_active_prepared_drafts",
      "existing_prepared_draft_mismatch",
      "eligible_new_prepared_draft_preflight",
      "idempotent_existing_prepared_draft",
      "metadata_only_preflight",
      "no_phi_in_preflight",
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

  it("returns an eligible new prepared-draft candidate when no existing digest row is present", () => {
    const result = evaluateCaseProofExternalExchangeDraftPreflightContract(input());

    expect(result).toMatchObject({
      status: "eligible_new_prepared_draft_candidate",
      newPreparedDraftCandidateAllowed: true,
      idempotentExistingDraftAllowed: false,
      preparedDraftPreflightAllowed: true,
      existingPreparedDraft: null,
      reasonCodes: [
        "eligible_new_prepared_draft_preflight",
        "metadata_only_preflight",
        "no_phi_in_preflight",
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
    expect(result.newDraftCandidate).not.toBeNull();
    if (result.newDraftCandidate === null) throw new Error("Expected new candidate.");
    expect(Object.keys(result.newDraftCandidate).sort()).toEqual(expectedPreparedDraftKeys);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.newDraftCandidate)).toBe(true);
    expect(Object.isFrozen(result.requiredControls)).toBe(true);
    expect(Object.isFrozen(result.reasonCodes)).toBe(true);
    expect(caseProofExternalExchangeDraftPreflightResultSchema.safeParse(result).success).toBe(true);
    expect(isSafeCaseProofExternalExchangeDraftPreflightResult(result)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("returns an idempotent existing prepared draft for the same digest and stable metadata", () => {
    const result = evaluateCaseProofExternalExchangeDraftPreflightContract(input({
      idempotencyDigestLookup: {
        status: "one_active_match",
        existingPreparedDraft: existingRecord()
      }
    }));

    expect(result).toMatchObject({
      status: "idempotent_existing_prepared_draft",
      newDraftCandidate: null,
      newPreparedDraftCandidateAllowed: false,
      idempotentExistingDraftAllowed: true,
      preparedDraftPreflightAllowed: true,
      existingPreparedDraft: {
        draftId: "draft-synthetic-prepared-existing",
        createdAt: "2026-06-21T11:55:00.000Z",
        updatedAt: "2026-06-21T11:56:00.000Z",
        idempotencyKeyDigest: idempotencyDigest,
        draftState: "prepared"
      },
      reasonCodes: [
        "idempotent_existing_prepared_draft",
        "metadata_only_preflight",
        "no_phi_in_preflight",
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
    expect(result.existingPreparedDraft).not.toBeNull();
    expect(Object.isFrozen(result.existingPreparedDraft)).toBe(true);
    expectNoOperationalBehavior(result);
  });

  it("fails closed for same-digest metadata conflicts and duplicate active prepared drafts", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({
        idempotencyDigestLookup: {
          status: "one_active_match",
          existingPreparedDraft: existingRecord({ reviewedPacketId: "packet-synthetic-other-review" })
        }
      }))
    ).toMatchObject({
      status: "blocked",
      newDraftCandidate: null,
      existingPreparedDraft: null,
      reasonCodes: ["existing_prepared_draft_mismatch", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({
        idempotencyDigestLookup: {
          status: "ambiguous_active_match",
          existingPreparedDraft: null
        }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: [
        "ambiguous_active_prepared_drafts",
        "duplicate_active_prepared_drafts",
        "draft_write_forbidden"
      ]
    });
  });

  it("fails closed for foreign, wrong-digest, deleted, terminal, or invalid existing rows", () => {
    for (const [record, reasonCode] of [
      [existingRecord({ sourceAccountId: "acct-synthetic-other-office" }), "foreign_existing_draft_forbidden"],
      [existingRecord({ idempotencyKeyDigest: "digest:other" }), "idempotency_digest_mismatch"],
      [
        existingRecord({
          deleted: true,
          active: false,
          deletedAt: "2026-06-21T12:10:00.000Z"
        }),
        "deleted_existing_draft_forbidden"
      ],
      [
        existingRecord({
          draftState: "confirmed",
          active: false,
          confirmedAt: "2026-06-21T12:10:00.000Z"
        }),
        "terminal_existing_draft_forbidden"
      ]
    ] as const) {
      expect(
        evaluateCaseProofExternalExchangeDraftPreflightContract(input({
          idempotencyDigestLookup: {
            status: "one_active_match",
            existingPreparedDraft: record
          }
        }))
      ).toMatchObject({
        status: "blocked",
        reasonCodes: [reasonCode, "draft_write_forbidden"]
      });
    }

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({
        idempotencyDigestLookup: {
          status: "one_active_match",
          existingPreparedDraft: { ...existingRecord(), draftPersistenceAllowed: true }
        }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_idempotency_digest_lookup", "draft_write_forbidden"]
    });
  });

  it("requires the preflight gate, active source account scope, and an eligible pure preparation result", () => {
    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({ draftPreflightGateEnabled: false }))
    ).toMatchObject({
      status: "disabled_not_available",
      reasonCodes: ["draft_preflight_disabled", "disabled_before_scope", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({ route: "/drafts" }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_request", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({ activeAccountScope: { accountId: "" } }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_account_scope", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(
        input({ activeAccountScope: account({ membershipRole: "viewer" }) })
      )
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["operator_role_required", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(
        input({ activeAccountScope: account({ accountKind: "dental_lab" }) })
      )
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["source_account_scope_required", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({
        preparationResult: preparationResult({
          candidate: candidate({ sourceAccountId: "acct-synthetic-other-office" })
        })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["account_scope_mismatch", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({
        idempotencyDigestLookup: {
          status: "one_active_match",
          existingPreparedDraft: null
        }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["active_digest_match_required", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({
        idempotencyDigestLookup: {
          status: "no_active_match",
          existingPreparedDraft: existingRecord()
        }
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["invalid_idempotency_digest_lookup", "draft_write_forbidden"]
    });

    expect(
      evaluateCaseProofExternalExchangeDraftPreflightContract(input({
        preparationResult: preparationResult({
          status: "blocked",
          candidate: null,
          draftPreparationCandidateAllowed: false,
          reasonCodes: ["draft_write_forbidden"]
        })
      }))
    ).toMatchObject({
      status: "blocked",
      reasonCodes: ["preparation_result_not_eligible", "draft_write_forbidden"]
    });
  });

  it("rejects raw idempotency, PHI, payload, public-link, attachment, AI, and dispatch-shaped fields", () => {
    for (const unsafe of [
      { idempotencyKey: rawIdempotencyKey },
      { rawIdempotencyKey },
      { patientName: "Synthetic Patient" },
      { nested: { ocrText: "raw text" } },
      { rawPayload: { providerPayload: "{}" } },
      { publicUrl: "https://example.invalid/private" },
      { attachmentBytes: "AAAA" },
      { prompt: "read image" },
      { dispatch: true }
    ]) {
      const result = evaluateCaseProofExternalExchangeDraftPreflightContract(input(unsafe));

      expect(result.status).toBe("blocked");
      expect(result.newDraftCandidate).toBeNull();
      expect(result.existingPreparedDraft).toBeNull();
      expect(result.reasonCodes).toEqual(["metadata_boundary_field_forbidden", "draft_write_forbidden"]);
      expectNoOperationalBehavior(result);
    }

    const result = evaluateCaseProofExternalExchangeDraftPreflightContract(input());
    expect(caseProofExternalExchangeDraftPreflightResultSchema.safeParse({
      ...result,
      patientName: "Synthetic Patient"
    }).success).toBe(false);
    expect(caseProofExternalExchangeDraftPreflightResultSchema.safeParse({
      ...result,
      rawPayload: {}
    }).success).toBe(false);
  });

  it("returns deterministic frozen results", () => {
    const first = evaluateCaseProofExternalExchangeDraftPreflightContract(input());
    const second = evaluateCaseProofExternalExchangeDraftPreflightContract(input());

    expect(first).toEqual(second);
    expect(() =>
      (first.reasonCodes as CaseProofExternalExchangeDraftPreflightResult["reasonCodes"] & string[])
        .push("invalid_request")
    ).toThrow();
    expect(isSafeCaseProofExternalExchangeDraftPreflightResult({
      ...first,
      reasonCodes: ["unknown"]
    })).toBe(false);
  });
});
