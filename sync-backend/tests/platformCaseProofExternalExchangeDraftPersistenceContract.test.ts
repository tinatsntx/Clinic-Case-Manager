import { readdirSync, readFileSync } from "node:fs";
import { sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  caseProofExternalExchangeDraftActionClassSchema,
  caseProofExternalExchangeDraftPersistenceRowSchema,
  caseProofExternalExchangeDraftStateSchema,
  isActiveCaseProofExternalExchangeDraftRow,
  isDeletedCaseProofExternalExchangeDraftRow,
  mapCaseProofExternalExchangeDraftRow
} from "../src/platform/caseProofExternalExchangeDraftPersistenceContract";
import { findDeniedCaseProofPersistenceFieldNames } from "../src/platform/accountPersistenceContract";

const now = "2026-06-21T12:00:00.000Z";
const migrationsDir = fileURLToPath(new URL("../src/db/migrations", import.meta.url));
const platformSourceDir = fileURLToPath(new URL("../src/platform", import.meta.url));

const expectedRowKeys = [
  "action_class",
  "cancelled_at",
  "confirmed_at",
  "created_at",
  "created_by_account_id",
  "deleted_at",
  "delivery_channel",
  "draft_state",
  "id",
  "idempotency_key_digest",
  "linked_caseproof_account_id",
  "packet_review_version",
  "reviewed_packet_id",
  "routing_decision_id",
  "routing_decision_version",
  "source_account_id",
  "synthetic",
  "target_lab_directory_entry_id",
  "target_lab_id",
  "updated_at"
];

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
    updated_at: now,
    confirmed_at: null,
    cancelled_at: null,
    deleted_at: null,
    ...overrides
  };
}

function omitKey(input: Record<string, unknown>, key: string): Record<string, unknown> {
  const clone = { ...input };
  delete clone[key];
  return clone;
}

describe("CaseProof external exchange draft persistence contract", () => {
  it("defines the exact future metadata-only row shape without runtime hooks", () => {
    expect(caseProofExternalExchangeDraftActionClassSchema.options).toEqual([
      "caseproof_packet_submission",
      "caseproof_missing_info_request",
      "unmanaged_manual_packet_handoff",
      "unmanaged_missing_info_request",
      "in_house_status_handoff"
    ]);
    expect(caseProofExternalExchangeDraftStateSchema.options).toEqual([
      "prepared",
      "confirmed",
      "cancelled"
    ]);
    expect(Object.keys(row()).sort()).toEqual(expectedRowKeys);
    expect(findDeniedCaseProofPersistenceFieldNames(Object.keys(row()))).toEqual([]);
    expect(caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(row()).success).toBe(true);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse({
        ...row(),
        patientName: "Synthetic Patient"
      }).success
    ).toBe(false);

    const sqlFiles = readdirSync(migrationsDir).filter((entry) => entry.endsWith(".sql"));
    expect(sqlFiles.filter((entry) => /caseproof_external_exchange|caseproof_exchange|caseproof_send/i.test(entry)))
      .toEqual(["020_caseproof_external_exchange_drafts.sql"]);

    const source = readFileSync(
      `${platformSourceDir}${sep}caseProofExternalExchangeDraftPersistenceContract.ts`,
      "utf8"
    );
    expect(source).not.toMatch(/(?:from|require|import)\s*\(?["'][^"']*(?:routes|app|db|database|postgres|auth|config|storage|upload)/i);
    expect(source).not.toMatch(/\b(?:SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\b\s+/iu);
  });

  it("maps valid draft rows into frozen records with every operational switch false", () => {
    const mapped = mapCaseProofExternalExchangeDraftRow(row());

    expect(mapped.ok).toBe(true);
    if (!mapped.ok) throw new Error("Expected valid draft row mapping.");

    expect(mapped.value).toMatchObject({
      draftId: "draft-synthetic-caseproof",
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
      idempotencyKeyDigest: "digest:synthetic-idempotency",
      synthetic: true,
      createdAt: now,
      updatedAt: now,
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
      productionPhiEntryAllowed: false
    });
    expect(Object.isFrozen(mapped.value)).toBe(true);
    const mappedKeysAndValues = JSON.stringify(
      Object.fromEntries(
        Object.entries(mapped.value).filter(([key]) => !key.endsWith("Allowed"))
      )
    );
    expect(mappedKeysAndValues).not.toMatch(
      /patient|ocr|image|photo|notes|payload|raw|publicLink|signedUrl|credential|token|secret|prompt|model|providerPayload/iu
    );
  });

  it("keeps account scope and delivery channel invariants fail-closed", () => {
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({ created_by_account_id: "acct-synthetic-other-office" })
      ).success
    ).toBe(false);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({ delivery_channel: "manual_staff_handoff" })
      ).success
    ).toBe(false);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({ linked_caseproof_account_id: null })
      ).success
    ).toBe(false);

    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({
          action_class: "unmanaged_manual_packet_handoff",
          delivery_channel: "manual_staff_handoff",
          linked_caseproof_account_id: null
        })
      ).success
    ).toBe(true);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({
          action_class: "unmanaged_manual_packet_handoff",
          delivery_channel: "caseproof_internal",
          linked_caseproof_account_id: null
        })
      ).success
    ).toBe(false);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({
          action_class: "in_house_status_handoff",
          delivery_channel: "in_house_internal",
          linked_caseproof_account_id: null
        })
      ).success
    ).toBe(true);
  });

  it("requires terminal timestamps to match draft state", () => {
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({ draft_state: "prepared", confirmed_at: now })
      ).success
    ).toBe(false);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({ draft_state: "confirmed", confirmed_at: now })
      ).success
    ).toBe(true);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({ draft_state: "confirmed", confirmed_at: null })
      ).success
    ).toBe(false);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({ draft_state: "cancelled", cancelled_at: now })
      ).success
    ).toBe(true);
    expect(
      caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(
        row({ draft_state: "cancelled", confirmed_at: now, cancelled_at: now })
      ).success
    ).toBe(false);
  });

  it("distinguishes active prepared rows from deleted or terminal rows", () => {
    const confirmed = mapCaseProofExternalExchangeDraftRow(row({ draft_state: "confirmed", confirmed_at: now }));
    const cancelled = mapCaseProofExternalExchangeDraftRow(row({ draft_state: "cancelled", cancelled_at: now }));
    const deleted = mapCaseProofExternalExchangeDraftRow(row({ deleted_at: now }));

    expect(confirmed.ok).toBe(true);
    expect(cancelled.ok).toBe(true);
    expect(deleted.ok).toBe(true);
    if (!confirmed.ok || !cancelled.ok || !deleted.ok) throw new Error("Expected mapped terminal rows.");

    expect(isActiveCaseProofExternalExchangeDraftRow(row())).toBe(true);
    expect(confirmed.value.active).toBe(false);
    expect(cancelled.value.active).toBe(false);
    expect(deleted.value.active).toBe(false);
    expect(deleted.value.deleted).toBe(true);
    expect(isDeletedCaseProofExternalExchangeDraftRow(row({ deleted_at: now }))).toBe(true);
    expect(isActiveCaseProofExternalExchangeDraftRow(row({ deleted_at: now }))).toBe(false);
  });

  it("fails closed for missing required metadata", () => {
    for (const key of expectedRowKeys) {
      expect(caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(omitKey(row(), key)).success, key)
        .toBe(false);
    }
    expect(mapCaseProofExternalExchangeDraftRow(row({ id: "" }))).toMatchObject({
      ok: false,
      code: "invalid_external_exchange_draft_row"
    });
  });
});
