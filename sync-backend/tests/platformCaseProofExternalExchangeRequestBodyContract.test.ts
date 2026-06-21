import { describe, expect, it } from "vitest";
import {
  caseProofExternalExchangeDraftCancellationBodySchema,
  caseProofExternalExchangeDraftConfirmationBodySchema,
  caseProofExternalExchangeDraftRequestBodySchema,
  caseProofExternalExchangeRequestBodyAcknowledgedControlSchema,
  caseProofExternalExchangeRequestBodyBodyClassSchema,
  caseProofExternalExchangeRequestBodyCancellationReasonSchema,
  caseProofExternalExchangeRequestBodyReasonCodeSchema,
  caseProofExternalExchangeRequestBodySchema,
  caseProofExternalExchangeRequestBodySchemaVersionSchema,
  caseProofExternalExchangeRequestBodyStatusSchema,
  evaluateCaseProofExternalExchangeRequestBodySchema,
  isSafeCaseProofExternalExchangeRequestBodyResult,
  type CaseProofExternalExchangeRequestBodyResult
} from "../src/platform/caseProofExternalExchangeRequestBodyContract";

function draftRequest(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: "caseproof.externalExchangeDraftRequest.v1",
    actionClass: "caseproof_packet_submission",
    deliveryChannel: "caseproof_internal",
    reviewedPacketId: "synthetic-packet",
    routingDecisionId: "decision:synthetic-packet:synthetic-caseproof-lab",
    routingDecisionVersion: "routing-v1",
    packetReviewVersion: "review-v1",
    targetLabDirectoryEntryId: "synthetic-lab-directory-entry",
    idempotencyKey: "idempotency:synthetic-packet:request",
    staffIntent: "prepare_draft_only",
    clientDisplayVersion: "display-v1",
    ...overrides
  };
}

function confirmation(overrides: Record<string, unknown> = {}) {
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
    ],
    ...overrides
  };
}

function cancellation(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
    draftVersion: "draft-v1",
    idempotencyKey: "idempotency:synthetic-draft:cancel",
    staffIntent: "cancel_draft_only",
    cancellationReason: "staff_cancelled",
    ...overrides
  };
}

function expectNoRuntime(result: CaseProofExternalExchangeRequestBodyResult): void {
  expect(result.routeBodyParsingAllowed).toBe(false);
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
  expect(result.reasonCodes).toEqual(expect.arrayContaining([
    "send_dispatch_forbidden",
    "lab_exchange_forbidden",
    "status_event_write_forbidden",
    "lab_acceptance_write_forbidden",
    "writes_forbidden",
    "route_body_parsing_forbidden",
    "draft_persistence_forbidden",
    "public_link_forbidden",
    "attachment_storage_forbidden",
    "ai_runtime_forbidden",
    "production_phi_entry_not_allowed"
  ]));
  expect(JSON.stringify(result)).not.toMatch(
    /https?:|\/v1\/|endpoint|controller|database|migration|email|sms|webhook|portal|image|ocr|secret|credential|patient|notes|publicUrl|token/iu
  );
}

describe("CaseProof external exchange request-body contract", () => {
  it("keeps schema labels, body classes, statuses, controls, and reasons stable", () => {
    expect(caseProofExternalExchangeRequestBodySchemaVersionSchema.options).toEqual([
      "caseproof.externalExchangeDraftRequest.v1",
      "caseproof.externalExchangeDraftConfirmation.v1",
      "caseproof.externalExchangeDraftCancellation.v1"
    ]);
    expect(caseProofExternalExchangeRequestBodyBodyClassSchema.options).toEqual([
      "none",
      "metadata_only_draft_request",
      "metadata_only_staff_confirmation",
      "metadata_only_cancellation"
    ]);
    expect(caseProofExternalExchangeRequestBodyStatusSchema.options).toEqual([
      "schema_unknown",
      "schema_rejected",
      "schema_allowed_metadata_only"
    ]);
    expect(caseProofExternalExchangeRequestBodyAcknowledgedControlSchema.options).toEqual([
      "human_review_required",
      "explicit_staff_confirmation_required",
      "no_autosend",
      "metadata_only_audit_required",
      "send_dispatch_forbidden",
      "production_phi_entry_not_allowed"
    ]);
    expect(caseProofExternalExchangeRequestBodyCancellationReasonSchema.options).toEqual([
      "stale_review",
      "wrong_lab",
      "missing_required_info",
      "staff_cancelled",
      "superseded_by_new_review"
    ]);
    expect(caseProofExternalExchangeRequestBodyReasonCodeSchema.options).toContain("route_body_parsing_forbidden");
    expect(caseProofExternalExchangeRequestBodyReasonCodeSchema.options).toContain("draft_persistence_forbidden");
  });

  it("accepts only strict minimized draft request metadata", () => {
    expect(caseProofExternalExchangeDraftRequestBodySchema.safeParse(draftRequest()).success).toBe(true);
    expect(caseProofExternalExchangeRequestBodySchema.safeParse(draftRequest()).success).toBe(true);

    const result = evaluateCaseProofExternalExchangeRequestBodySchema(draftRequest());

    expect(result).toMatchObject({
      status: "schema_allowed_metadata_only",
      schemaVersion: "caseproof.externalExchangeDraftRequest.v1",
      bodyClass: "metadata_only_draft_request",
      requestBodySchemaAllowed: true
    });
    expect(result.requiredControls).toEqual([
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
    ]);
    expect(result.reasonCodes).toContain("metadata_only_schema_allowed");
    expect(isSafeCaseProofExternalExchangeRequestBodyResult(result)).toBe(true);
    expectNoRuntime(result);
  });

  it("accepts only strict minimized confirmation metadata without dispatching", () => {
    expect(caseProofExternalExchangeDraftConfirmationBodySchema.safeParse(confirmation()).success).toBe(true);

    const result = evaluateCaseProofExternalExchangeRequestBodySchema(confirmation());

    expect(result).toMatchObject({
      status: "schema_allowed_metadata_only",
      schemaVersion: "caseproof.externalExchangeDraftConfirmation.v1",
      bodyClass: "metadata_only_staff_confirmation",
      requestBodySchemaAllowed: true
    });
    expect(result.reasonCodes).toContain("metadata_only_schema_allowed");
    expectNoRuntime(result);
  });

  it("accepts only strict minimized cancellation metadata without lab acceptance writes", () => {
    expect(caseProofExternalExchangeDraftCancellationBodySchema.safeParse(cancellation()).success).toBe(true);

    const result = evaluateCaseProofExternalExchangeRequestBodySchema(cancellation());

    expect(result).toMatchObject({
      status: "schema_allowed_metadata_only",
      schemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
      bodyClass: "metadata_only_cancellation",
      requestBodySchemaAllowed: true
    });
    expect(result.reasonCodes).toContain("metadata_only_schema_allowed");
    expectNoRuntime(result);
  });

  it("treats absent request bodies as metadata-only no-body posture", () => {
    for (const emptyBody of [undefined, null]) {
      const result = evaluateCaseProofExternalExchangeRequestBodySchema(emptyBody);

      expect(result).toMatchObject({
        status: "schema_allowed_metadata_only",
        schemaVersion: null,
        bodyClass: "none",
        requestBodySchemaAllowed: true
      });
      expect(result.reasonCodes).toContain("no_request_body_required");
      expectNoRuntime(result);
    }
  });

  it("fails closed on unknown schemas, unknown keys, and invalid identifiers", () => {
    expect(evaluateCaseProofExternalExchangeRequestBodySchema({}).reasonCodes).toEqual([
      "schema_unknown",
      "metadata_only_schema_required",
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
    ]);

    expect(evaluateCaseProofExternalExchangeRequestBodySchema(draftRequest({ extra: "blocked" })))
      .toMatchObject({
        status: "schema_rejected",
        schemaVersion: "caseproof.externalExchangeDraftRequest.v1",
        bodyClass: "metadata_only_draft_request",
        requestBodySchemaAllowed: false
      });
    expect(evaluateCaseProofExternalExchangeRequestBodySchema(draftRequest({ reviewedPacketId: "bad id" })).reasonCodes)
      .toContain("invalid_request");
  });

  it("fails closed on recursive client boundary, PHI, delivery, public-link, attachment, and AI fields", () => {
    for (const forbidden of [
      { accountId: "synthetic-account" },
      { nested: { sourceAccountId: "synthetic-account" } },
      { patientIdentifier: "LAST, I1234" },
      { notes: "free form body" },
      { credentialedUrl: "https://example.invalid/private" },
      { dispatch: true },
      { attachmentBytes: "AAAA" },
      { rawAiResponse: "{}" }
    ]) {
      const result = evaluateCaseProofExternalExchangeRequestBodySchema(draftRequest(forbidden));

      expect(result.status).toBe("schema_rejected");
      expect(result.requestBodySchemaAllowed).toBe(false);
      expect(result.reasonCodes).toContain("client_boundary_field_forbidden");
      expectNoRuntime(result);
    }
  });

  it("rejects invalid action classes, delivery channels, intents, cancellation reasons, and duplicate acknowledgements", () => {
    for (const invalid of [
      draftRequest({ actionClass: "caseproof_direct_send" }),
      draftRequest({ deliveryChannel: "email" }),
      draftRequest({ staffIntent: "send_now" }),
      cancellation({ cancellationReason: "lab_hold" }),
      confirmation({
        acknowledgedControls: [
          "human_review_required",
          "human_review_required"
        ]
      })
    ]) {
      const result = evaluateCaseProofExternalExchangeRequestBodySchema(invalid);

      expect(result.status).toBe("schema_rejected");
      expect(result.requestBodySchemaAllowed).toBe(false);
      expect(result.reasonCodes).toContain("invalid_request");
      expectNoRuntime(result);
    }
  });

  it("returns frozen deterministic result objects with copied arrays", () => {
    const first = evaluateCaseProofExternalExchangeRequestBodySchema(draftRequest());
    const second = evaluateCaseProofExternalExchangeRequestBodySchema(draftRequest());

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.requiredControls)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(() =>
      (first.reasonCodes as CaseProofExternalExchangeRequestBodyResult["reasonCodes"] & string[])
        .push("invalid_request")
    ).toThrow();
    expect(evaluateCaseProofExternalExchangeRequestBodySchema(draftRequest())).toEqual(second);
  });
});
