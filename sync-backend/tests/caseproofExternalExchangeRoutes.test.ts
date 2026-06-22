import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import type { FetchFn } from "../src/routes/aiExtract";
import type {
  CaseProofExternalExchangeDraftSourceRetrievalInput,
  CaseProofExternalExchangeDraftSourceRetrievalResult,
  CaseProofExternalExchangeDraftSourceRetriever
} from "../src/routes/caseProofExternalExchange";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountRecord,
  CaseProofAccountStore
} from "../src/platform/caseProofAccountStoreContract";
import type { CaseProofLabDirectoryStore } from "../src/platform/caseProofPostgresLabDirectoryStore";
import type { CaseProofLabDirectoryPersistenceRecord } from "../src/platform/labDirectoryPersistenceContract";
import {
  mapCaseProofExternalExchangeDraftRow,
  type CaseProofExternalExchangeDraftPersistenceRecord
} from "../src/platform/caseProofExternalExchangeDraftPersistenceContract";
import {
  CaseProofExternalExchangeDraftIdempotencyAmbiguityError,
  type CaseProofExternalExchangeDraftTerminalWriteStore,
  type CaseProofExternalExchangePreparedDraftWriteCandidate,
  type CaseProofExternalExchangePreparedDraftWriteResult,
  type CaseProofExternalExchangeTerminalDraftWriteCandidate,
  type CaseProofExternalExchangeTerminalDraftWriteResult
} from "../src/platform/caseProofPostgresExternalExchangeDraftStore";
import { buildSyntheticVerifiedCaseProofLabRow } from "./helpers/caseproofLabDirectoryFixtures";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const now = "2026-06-21T00:00:00.000Z";
const later = "2026-06-21T00:05:00.000Z";
const actorUserId = "user_tina_synthetic";
const activeAccountId = "acct-synthetic-doctor-office";
const preparedDraftIdempotencyDigest = "digest:synthetic-packet-request";
const operatorHeaders = {
  "x-dev-user": actorUserId,
  "x-dev-role": "operator"
};

function expectedIdempotencyDigest(idempotencyKey: string): string {
  return `digest:${createHash("sha256").update(idempotencyKey, "utf8").digest("base64url")}`;
}

const candidateRoutes = [
  {
    bodyClass: "metadata_only_draft_request",
    method: "POST",
    operation: "create_draft",
    routeTemplate: "/v1/caseproof/external-exchange/drafts",
    url: "/v1/caseproof/external-exchange/drafts"
  },
  {
    bodyClass: "none",
    method: "GET",
    operation: "read_draft",
    routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId",
    url: "/v1/caseproof/external-exchange/drafts/draft:synthetic"
  },
  {
    bodyClass: "metadata_only_staff_confirmation",
    method: "POST",
    operation: "confirm_draft",
    routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
    url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/confirm"
  },
  {
    bodyClass: "metadata_only_cancellation",
    method: "POST",
    operation: "cancel_draft",
    routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
    url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/cancel"
  }
] as const;

const postCandidateRoutes = candidateRoutes.filter((candidate) => candidate.method === "POST");

const validRequestBodiesByOperation = {
  create_draft: {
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
    clientDisplayVersion: "display-v1"
  },
  confirm_draft: {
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
  },
  cancel_draft: {
    schemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
    draftVersion: "draft-v1",
    idempotencyKey: "idempotency:synthetic-draft:cancel",
    staffIntent: "cancel_draft_only",
    cancellationReason: "staff_cancelled"
  }
} as const;

function validRequestBodyForOperation(operation: (typeof candidateRoutes)[number]["operation"]) {
  switch (operation) {
    case "create_draft":
      return validRequestBodiesByOperation.create_draft;
    case "confirm_draft":
      return validRequestBodiesByOperation.confirm_draft;
    case "cancel_draft":
      return validRequestBodiesByOperation.cancel_draft;
    case "read_draft":
      throw new Error("Read-draft route must not receive a request-body contract payload");
  }
}

const devHeaders = [
  {},
  { "x-dev-user": "viewer-synthetic", "x-dev-role": "viewer" },
  { "x-dev-user": "operator-synthetic", "x-dev-role": "operator" },
  { "x-dev-user": "admin-synthetic", "x-dev-role": "admin" }
] as const;

class FakeCaseProofAccountStore implements CaseProofAccountStore {
  readonly userLookups: string[] = [];
  readonly accountLookups: string[] = [];
  readonly membershipLookups: Array<[string, string]> = [];
  readonly membershipForUserLookups: Array<[string, string]> = [];
  membershipsByUser = new Map<string, CaseProofAccountMembershipRecord[]>();

  async getAccountById(accountId: string): Promise<CaseProofAccountRecord | null> {
    this.accountLookups.push(accountId);
    return null;
  }

  async listMembershipsForUser(userId: string): Promise<CaseProofAccountMembershipRecord[]> {
    this.userLookups.push(userId);
    return this.membershipsByUser.get(userId) ?? [];
  }

  async getMembership(accountId: string, userId: string): Promise<CaseProofAccountMembershipRecord | null> {
    this.membershipLookups.push([accountId, userId]);
    return null;
  }

  async getMembershipForUser(
    accountId: string,
    userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
    this.membershipForUserLookups.push([accountId, userId]);
    return null;
  }
}

class FakeCaseProofLabDirectoryStore implements CaseProofLabDirectoryStore {
  readonly calls: string[] = [];

  async getLabDirectoryEntryById(
    _createdByAccountId: string,
    _entryId: string
  ): Promise<CaseProofLabDirectoryPersistenceRecord | null> {
    this.calls.push("getLabDirectoryEntryById");
    return null;
  }

  async listLabDirectoryEntriesForAccount(
    _createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    this.calls.push("listLabDirectoryEntriesForAccount");
    return [];
  }

  async listSelectableLabDirectoryEntriesForAccount(
    _createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    this.calls.push("listSelectableLabDirectoryEntriesForAccount");
    return [];
  }
}

class FakeCaseProofExternalExchangeDraftStore implements CaseProofExternalExchangeDraftTerminalWriteStore {
  readonly detailLookups: Array<[string, string]> = [];
  readonly digestLookups: Array<[string, string]> = [];
  readonly listLookups: string[] = [];
  readonly writeCandidates: CaseProofExternalExchangePreparedDraftWriteCandidate[] = [];
  readonly terminalWriteCandidates: CaseProofExternalExchangeTerminalDraftWriteCandidate[] = [];
  private readonly persistedDrafts: CaseProofExternalExchangeDraftPersistenceRecord[] = [];

  constructor(
    private readonly queuedResults: Array<CaseProofExternalExchangeDraftPersistenceRecord | null | Error> = [],
    private readonly queuedLists: Array<readonly CaseProofExternalExchangeDraftPersistenceRecord[] | Error> = [],
    private readonly queuedWrites: Array<CaseProofExternalExchangePreparedDraftWriteResult | Error> = [],
    private readonly queuedTerminalWrites: Array<CaseProofExternalExchangeTerminalDraftWriteResult | Error> = []
  ) {}

  async getPreparedDraftById(
    sourceAccountId: string,
    draftId: string
  ): Promise<CaseProofExternalExchangeDraftPersistenceRecord | null> {
    this.detailLookups.push([sourceAccountId, draftId]);
    const next = this.queuedResults.shift();
    if (next instanceof Error) {
      throw next;
    }
    if (next !== undefined) {
      if (next !== null) {
        const index = this.persistedDrafts.findIndex(
          (draft) => draft.sourceAccountId === next.sourceAccountId && draft.draftId === next.draftId
        );
        if (index === -1) {
          this.persistedDrafts.push(next);
        } else {
          this.persistedDrafts[index] = next;
        }
      }
      return next;
    }
    return (
      this.persistedDrafts.find(
        (draft) =>
          draft.sourceAccountId === sourceAccountId &&
          draft.draftId === draftId &&
          draft.draftState === "prepared" &&
          draft.active &&
          !draft.deleted &&
          draft.deletedAt === null
      ) ?? null
    );
  }

  async findPreparedDraftByIdempotencyDigest(
    sourceAccountId: string,
    idempotencyKeyDigest: string
  ): Promise<CaseProofExternalExchangeDraftPersistenceRecord | null> {
    this.digestLookups.push([sourceAccountId, idempotencyKeyDigest]);
    const next = this.queuedLists.shift() ?? this.persistedDrafts;
    if (next instanceof Error) {
      throw next;
    }

    const matches = next.filter(
      (draft) =>
        draft.sourceAccountId === sourceAccountId &&
        draft.idempotencyKeyDigest === idempotencyKeyDigest &&
        draft.draftState === "prepared" &&
        draft.active &&
        !draft.deleted &&
        draft.deletedAt === null
    );
    if (matches.length > 1) {
      throw new CaseProofExternalExchangeDraftIdempotencyAmbiguityError();
    }
    return matches[0] ?? null;
  }

  async listPreparedDraftsForSourceAccount(
    sourceAccountId: string
  ): Promise<readonly CaseProofExternalExchangeDraftPersistenceRecord[]> {
    this.listLookups.push(sourceAccountId);
    const next = this.queuedLists.shift() ?? this.persistedDrafts;
    if (next instanceof Error) {
      throw next;
    }
    return next;
  }

  async createPreparedDraftIfAbsent(
    candidate: CaseProofExternalExchangePreparedDraftWriteCandidate
  ): Promise<CaseProofExternalExchangePreparedDraftWriteResult> {
    this.writeCandidates.push(candidate);
    const next = this.queuedWrites.shift();
    if (next instanceof Error) {
      throw next;
    }
    if (next) {
      return next;
    }

    const existing = this.persistedDrafts.find(
      (draft) =>
        draft.sourceAccountId === candidate.sourceAccountId &&
        draft.idempotencyKeyDigest === candidate.idempotencyKeyDigest &&
        draft.draftState === "prepared" &&
        draft.active &&
        !draft.deleted &&
        draft.deletedAt === null
    );
    if (existing) {
      return {
        status: "idempotent_existing",
        draft: existing
      };
    }

    const draft = draftRecordFromWriteCandidate(candidate);
    this.persistedDrafts.push(draft);
    return {
      status: "created",
      draft
    };
  }

  async transitionPreparedDraftToTerminalState(
    candidate: CaseProofExternalExchangeTerminalDraftWriteCandidate
  ): Promise<CaseProofExternalExchangeTerminalDraftWriteResult> {
    this.terminalWriteCandidates.push(candidate);
    const next = this.queuedTerminalWrites.shift();
    if (next instanceof Error) {
      throw next;
    }
    if (next) {
      return next;
    }

    const index = this.persistedDrafts.findIndex(
      (draft) =>
        draft.sourceAccountId === candidate.sourceAccountId &&
        draft.draftId === candidate.draftId &&
        draft.draftState === "prepared" &&
        draft.updatedAt === candidate.draftVersion &&
        draft.active &&
        !draft.deleted &&
        draft.deletedAt === null &&
        draft.confirmedAt === null &&
        draft.cancelledAt === null &&
        draft.synthetic === true
    );
    if (index === -1) {
      return { status: "blocked", draft: null };
    }

    const terminalRow = draftRow({
      id: candidate.draftId,
      source_account_id: candidate.sourceAccountId,
      created_by_account_id: candidate.sourceAccountId,
      draft_state: candidate.toDraftState,
      updated_at: candidate.terminalAt,
      confirmed_at: candidate.toDraftState === "confirmed" ? candidate.terminalAt : null,
      cancelled_at: candidate.toDraftState === "cancelled" ? candidate.terminalAt : null
    });
    const terminalDraft = draftRecord(terminalRow);
    this.persistedDrafts[index] = terminalDraft;
    return {
      status: "transitioned",
      draft: terminalDraft
    };
  }
}

type FakeDraftSourceRetrievalResult =
  | CaseProofExternalExchangeDraftSourceRetrievalResult
  | Error
  | null;

function defaultSyntheticDraftSourceFacts(): CaseProofExternalExchangeDraftSourceRetrievalResult {
  return {
    casePacket: {
      packetId: validRequestBodiesByOperation.create_draft.reviewedPacketId,
      sourceAccountId: activeAccountId,
      targetLabId: validRequestBodiesByOperation.create_draft.targetLabDirectoryEntryId,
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
      ]
    },
    templateKey: "single_crown",
    labDirectoryRow: buildSyntheticVerifiedCaseProofLabRow({
      id: validRequestBodiesByOperation.create_draft.targetLabDirectoryEntryId,
      created_by_account_id: activeAccountId,
      linked_caseproof_account_id: "acct-synthetic-caseproof-lab"
    }),
    serverDraftContext: {
      draftId: "draft-synthetic-prepared",
      targetLabDirectoryEntryId: validRequestBodiesByOperation.create_draft.targetLabDirectoryEntryId,
      linkedCaseProofAccountId: "acct-synthetic-caseproof-lab",
      idempotencyKeyDigest: preparedDraftIdempotencyDigest,
      synthetic: true,
      createdAt: now,
      updatedAt: later
    },
    ownerApprovedVaExternalExchange: false,
    humanReviewConfirmed: true,
    staffConfirmationRecorded: true
  };
}

class FakeCaseProofExternalExchangeDraftSourceRetriever
  implements CaseProofExternalExchangeDraftSourceRetriever
{
  readonly calls: CaseProofExternalExchangeDraftSourceRetrievalInput[] = [];

  constructor(private readonly queuedResults: FakeDraftSourceRetrievalResult[] = []) {}

  async getDraftSourceFacts(
    input: CaseProofExternalExchangeDraftSourceRetrievalInput
  ): Promise<CaseProofExternalExchangeDraftSourceRetrievalResult> {
    this.calls.push(input);
    const queuedResult = this.queuedResults.shift();
    if (queuedResult instanceof Error) {
      throw queuedResult;
    }
    if (queuedResult !== undefined) {
      return queuedResult as CaseProofExternalExchangeDraftSourceRetrievalResult;
    }
    return defaultSyntheticDraftSourceFacts();
  }
}

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function membership(
  accountId = activeAccountId,
  accountKind: CaseProofAccountMembershipRecord["accountKind"] = "doctor_office",
  role: CaseProofAccountMembershipRecord["role"] = "operator",
  overrides: Partial<CaseProofAccountMembershipRecord> = {}
): CaseProofAccountMembershipRecord {
  return Object.freeze({
    membershipId: `mem-${accountKind}-${role}-${accountId}`,
    accountId,
    accountKind,
    userId: actorUserId,
    role,
    membershipStatus: "active",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    deleted: false,
    active: true,
    ...overrides
  });
}

function draftRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "draft:synthetic",
    created_by_account_id: activeAccountId,
    source_account_id: activeAccountId,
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

function draftRecord(overrides: Record<string, unknown> = {}): CaseProofExternalExchangeDraftPersistenceRecord {
  const mapped = mapCaseProofExternalExchangeDraftRow(draftRow(overrides));
  if (!mapped.ok) {
    throw new Error("Expected synthetic draft row to map.");
  }
  return mapped.value;
}

function draftRecordFromWriteCandidate(
  candidate: CaseProofExternalExchangePreparedDraftWriteCandidate
): CaseProofExternalExchangeDraftPersistenceRecord {
  return draftRecord({
    id: candidate.draftId,
    created_by_account_id: candidate.createdByAccountId,
    source_account_id: candidate.sourceAccountId,
    target_lab_id: candidate.targetLabId,
    target_lab_directory_entry_id: candidate.targetLabDirectoryEntryId,
    linked_caseproof_account_id: candidate.linkedCaseProofAccountId,
    reviewed_packet_id: candidate.reviewedPacketId,
    routing_decision_id: candidate.routingDecisionId,
    routing_decision_version: candidate.routingDecisionVersion,
    packet_review_version: candidate.packetReviewVersion,
    action_class: candidate.actionClass,
    delivery_channel: candidate.deliveryChannel,
    draft_state: candidate.draftState,
    idempotency_key_digest: candidate.idempotencyKeyDigest,
    synthetic: candidate.synthetic,
    created_at: candidate.createdAt,
    updated_at: candidate.updatedAt,
    confirmed_at: candidate.confirmedAt,
    cancelled_at: candidate.cancelledAt,
    deleted_at: candidate.deletedAt
  });
}

function expectOnlyListMembershipLookups(store: FakeCaseProofAccountStore, userIds: string[]): void {
  expect(store.userLookups).toEqual(userIds);
  expect(store.accountLookups).toEqual([]);
  expect(store.membershipLookups).toEqual([]);
  expect(store.membershipForUserLookups).toEqual([]);
}

function expectNoLabDirectoryLookups(store: FakeCaseProofLabDirectoryStore): void {
  expect(store.calls).toEqual([]);
}

function expectOnlyDraftDetailLookups(
  store: FakeCaseProofExternalExchangeDraftStore,
  lookups: Array<[string, string]>
): void {
  expect(store.detailLookups).toEqual(lookups);
}

function expectOnlyDraftDigestLookups(
  store: FakeCaseProofExternalExchangeDraftStore,
  lookups: Array<[string, string]>
): void {
  expect(store.digestLookups).toEqual(lookups);
}

function expectOnlyDraftListLookups(
  store: FakeCaseProofExternalExchangeDraftStore,
  sourceAccountIds: string[]
): void {
  expect(store.listLookups).toEqual(sourceAccountIds);
}

function expectNoDraftStoreWrites(store: FakeCaseProofExternalExchangeDraftStore): void {
  expect(store.writeCandidates).toEqual([]);
}

function expectNoTerminalDraftWrites(store: FakeCaseProofExternalExchangeDraftStore): void {
  expect(store.terminalWriteCandidates).toEqual([]);
}

function expectOnlyDraftStoreWrites(
  store: FakeCaseProofExternalExchangeDraftStore,
  sourceAccountIds: string[]
): void {
  expect(store.writeCandidates.map((candidate) => candidate.sourceAccountId)).toEqual(sourceAccountIds);
}

function expectOnlyTerminalDraftWrites(
  store: FakeCaseProofExternalExchangeDraftStore,
  transitions: Array<Pick<CaseProofExternalExchangeTerminalDraftWriteCandidate, "sourceAccountId" | "draftId" | "requestedTransition" | "toDraftState">>
): void {
  expect(
    store.terminalWriteCandidates.map((candidate) => ({
      sourceAccountId: candidate.sourceAccountId,
      draftId: candidate.draftId,
      requestedTransition: candidate.requestedTransition,
      toDraftState: candidate.toDraftState
    }))
  ).toEqual(transitions);
}

function expectOnlyDraftWritesAndNoTerminalDraftWrites(
  store: FakeCaseProofExternalExchangeDraftStore,
  sourceAccountIds: string[]
): void {
  expectOnlyDraftStoreWrites(store, sourceAccountIds);
  expectNoTerminalDraftWrites(store);
}

function expectOnlyDraftSourceRetrievals(
  retriever: FakeCaseProofExternalExchangeDraftSourceRetriever,
  operations: string[]
): void {
  expect(retriever.calls.map((call) => call.routePolicy.operation)).toEqual(operations);
}

function expectNoRequestBodyIdentifierEcho(responseBody: string): void {
  for (const forbidden of [
    "schemaVersion",
    "reviewedPacketId",
    "routingDecisionId",
    "packetReviewVersion",
    "draftVersion",
    "idempotency:",
    "targetLabDirectoryEntryId",
    "synthetic-packet",
    "synthetic-lab-directory-entry",
    "draft-v1",
    "display-v1"
  ]) {
    expect(responseBody).not.toContain(forbidden);
  }
}

function expectNoDraftReadSensitiveEcho(responseBody: string): void {
  for (const forbidden of [
    activeAccountId,
    actorUserId,
    "lab-synthetic-caseproof",
    "lab-dir-synthetic-caseproof",
    "acct-synthetic-caseproof-lab",
    "packet-synthetic-reviewed",
    "decision:packet-synthetic-reviewed:lab-synthetic-caseproof",
    "routing-v1",
    "review-v1",
    "digest:synthetic-idempotency",
    "sourceAccountId",
    "createdByAccountId",
    "targetLabId",
    "targetLabDirectoryEntryId",
    "linkedCaseProofAccountId",
    "idempotencyKeyDigest",
    "reviewedPacketId",
    "routingDecisionId",
    "routingDecisionVersion",
    "packetReviewVersion",
    "patient",
    "ocr",
    "providerPayload",
    "publicUrl",
    "signedUrl",
    "fileBytes",
    "prompt",
    "model",
    "token",
    "secret"
  ]) {
    expect(responseBody).not.toContain(forbidden);
  }
}

const exactPolicyResponseKeys = [
  "status",
  "httpStatus",
  "operation",
  "method",
  "routeTemplate",
  "bodyClass",
  "requiredRole",
  "routePolicyAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "reasonCodes"
] as const;

const exactSanitizedRequestBodySchemaResponseKeys = [
  "status",
  "bodyClass",
  "requestBodySchemaAllowed",
  "routeBodyParsingAllowed",
  "draftPersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftReadResponseKeys = [
  "status",
  "httpStatus",
  "draft",
  "requiredRole",
  "draftReadResponseAllowed",
  "metadataOnlyResponse",
  "rawPayloadIncluded",
  "draftWritePersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "reasonCodes"
] as const;

const exactDraftReadDtoKeys = [
  "draftId",
  "actionClass",
  "deliveryChannel",
  "draftState",
  "synthetic",
  "createdAt",
  "updatedAt"
] as const;

const exactDraftWriteReadinessResponseKeys = [
  "status",
  "requiredRole",
  "draftWriteReadinessAllowed",
  "serverDerivedDraftContextComplete",
  "preparedDraftCandidateAvailable",
  "preparedDraftPreflightAvailable",
  "preparedDraftStoreCallAllowed",
  "metadataOnlyReadiness",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "draftPersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftPreparationHandoffResponseKeys = [
  "status",
  "requiredRole",
  "draftPreparationHandoffAllowed",
  "serverDerivedActiveAccountScopeAvailable",
  "draftRequestBodyAccepted",
  "exchangeSendContractResultAvailable",
  "serverDraftContextAvailable",
  "preparationCandidateAvailable",
  "preparedDraftPreflightAvailable",
  "preparedDraftStoreCallAllowed",
  "metadataOnlyHandoff",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "draftPersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftAssemblyResponseKeys = [
  "status",
  "requiredRole",
  "draftAssemblyAllowed",
  "serverDerivedActiveAccountScopeAvailable",
  "draftRequestBodyAccepted",
  "exchangeSendContractResultAvailable",
  "serverDraftContextAvailable",
  "preparationInputReady",
  "purePreparationContractCallAllowed",
  "preparedDraftPreflightAvailable",
  "preparedDraftStoreCallAllowed",
  "metadataOnlyAssembly",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "draftPersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftServerFactsReadinessResponseKeys = [
  "status",
  "requiredRole",
  "draftServerFactsReadinessAllowed",
  "serverDerivedActiveAccountScopeAvailable",
  "draftRequestBodyAccepted",
  "requiredServerFactSources",
  "serverRoutingDecisionAvailable",
  "packetReviewAvailable",
  "verifiedLabLookupAvailable",
  "serverDraftContextAvailable",
  "exchangeSendContractResultAvailable",
  "serverFactsContractCallAllowed",
  "preparationInputReady",
  "purePreparationContractCallAllowed",
  "preparedDraftPreflightAvailable",
  "preparedDraftStoreCallAllowed",
  "metadataOnlyReadiness",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "draftPersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftServerFactSourcesResponseKeys = [
  "status",
  "requiredRole",
  "serverFactSourceDerivationAllowed",
  "serverDerivedActiveAccountScopeAvailable",
  "draftRequestBodyAccepted",
  "sourceDerivations",
  "backendOwnedSourceDerivationsPlanned",
  "clientProvidedSourceFactsAccepted",
  "serverRoutingDecisionAvailable",
  "packetReviewAvailable",
  "verifiedLabLookupAvailable",
  "serverDraftContextAvailable",
  "exchangeSendContractResultAvailable",
  "serverFactsContractCallAllowed",
  "routeConsumerAllowed",
  "preparationInputReady",
  "purePreparationContractCallAllowed",
  "preparedDraftPreflightAvailable",
  "preparedDraftStoreCallAllowed",
  "metadataOnlySourcePlan",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "draftPersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftServerFactDerivationResponseKeys = [
  "status",
  "requiredRole",
  "sourceRetrievalAllowed",
  "routePolicyAccepted",
  "serverDerivedActiveAccountScopeAvailable",
  "draftRequestBodyAccepted",
  "casePacketSourceAvailable",
  "requirementTemplateSourceAvailable",
  "labDirectoryRowSourceAvailable",
  "serverDraftContextSourceAvailable",
  "casePacketAccepted",
  "trustedLabDirectoryRowAccepted",
  "routingDecisionDerived",
  "packetReviewDerived",
  "verifiedLabLookupDerived",
  "serverDraftContextDerived",
  "serverFactsInputReady",
  "serverFactsContractCallAllowed",
  "routeConsumerAllowed",
  "preparationInputReady",
  "purePreparationContractCallAllowed",
  "preparedDraftPreflightAvailable",
  "preparedDraftStoreCallAllowed",
  "metadataOnlySourceDerivation",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "draftPersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftServerFactsResponseKeys = [
  "status",
  "requiredRole",
  "draftServerFactsAllowed",
  "routePolicyAccepted",
  "serverDerivedActiveAccountScopeAvailable",
  "draftRequestBodyAccepted",
  "exchangeSendContractResultAvailable",
  "serverDraftContextAvailable",
  "preparationInputFactsAvailable",
  "purePreparationContractCallAllowed",
  "preparedDraftPreflightAvailable",
  "preparedDraftStoreCallAllowed",
  "metadataOnlyServerFacts",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "draftPersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftPreparationResponseKeys = [
  "status",
  "requiredRole",
  "draftPreparationCandidateAllowed",
  "metadataOnlyCandidate",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftPreflightResponseKeys = [
  "status",
  "requiredRole",
  "preparedDraftPreflightAllowed",
  "newPreparedDraftCandidateAllowed",
  "idempotentExistingDraftAllowed",
  "metadataOnlyPreflight",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftWriteResponseKeys = [
  "status",
  "requiredRole",
  "preparedDraftStoreCallAllowed",
  "preparedDraftStoreCallAttempted",
  "preparedDraftWriteCreated",
  "idempotentExistingDraft",
  "metadataOnlyPreparedDraftWrite",
  "draftPayloadReturned",
  "rawIdempotencyKeyIncluded",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactTerminalTransitionReadinessResponseKeys = [
  "status",
  "requiredRole",
  "requestedTransition",
  "terminalTransitionReadinessAllowed",
  "preparedDraftReadAvailable",
  "terminalTransitionContractCallAllowed",
  "terminalTransitionStoreCallAllowed",
  "terminalTransitionWriteAllowed",
  "metadataOnlyReadiness",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactTerminalTransitionResponseKeys = [
  "status",
  "requiredRole",
  "requestedTransition",
  "terminalTransitionContractCallAllowed",
  "terminalTransitionCandidateAllowed",
  "terminalTransitionStoreCallAllowed",
  "terminalTransitionWriteAllowed",
  "metadataOnlyTransition",
  "transitionPayloadReturned",
  "rawIdempotencyKeyIncluded",
  "draftWritePersistenceAllowed",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "writesAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactTerminalTransitionWriteResponseKeys = [
  "status",
  "requiredRole",
  "requestedTransition",
  "terminalTransitionStoreCallAllowed",
  "terminalTransitionStoreCallAttempted",
  "terminalTransitionWriteApplied",
  "metadataOnlyTerminalTransitionWrite",
  "transitionPayloadReturned",
  "draftPayloadReturned",
  "rawIdempotencyKeyIncluded",
  "sendDispatchAllowed",
  "labExchangeAllowed",
  "statusEventWriteAllowed",
  "labAcceptanceWriteAllowed",
  "publicLinkAllowed",
  "attachmentStorageAllowed",
  "aiRuntimeAllowed",
  "productionPhiEntryAllowed",
  "routeEnablementAllowed",
  "featureFlagEnablementAllowed",
  "requiredControls",
  "reasonCodes"
] as const;

const exactDraftServerFactSourcePlanKeys = [
  "source",
  "backendOwned",
  "clientProvided",
  "derivation",
  "inputBoundary",
  "currentRouteAvailable",
  "routeConsumerAllowed",
  "runtimeLookupAllowed",
  "writeAllowed",
  "phiIncluded"
] as const;

function expectExactObjectKeys(value: Record<string, unknown>, expectedKeys: readonly string[]): void {
  expect(Object.keys(value).sort()).toEqual([...expectedKeys].sort());
}

describe("CaseProof external exchange disabled routes", () => {
  it("returns disabled 404 before auth for every route manifest candidate", async () => {
    for (const candidate of candidateRoutes) {
      for (const headers of devHeaders) {
        const app = buildApp({ config: testConfig() });

        try {
          const response = await app.inject({
            method: candidate.method,
            url: `${candidate.url}?accountId=acct-attacker&userId=attacker&role=admin&sendApproved=true`,
            headers
          });

          expect(response.statusCode, `${candidate.method} ${candidate.url}`).toBe(404);
          expect(response.json()).toEqual({ error: "not_found" });
          expect(response.body).not.toContain("authentication_required");
          expect(response.body).not.toContain("insufficient_role");
        } finally {
          await app.close();
        }
      }
    }
  });

  it("returns disabled 404 before token auth for every route manifest candidate", async () => {
    for (const candidate of candidateRoutes) {
      const app = buildApp({
        config: testConfig({
          devAuthEnabled: false,
          syncApiToken: "synthetic-token-value-000000"
        })
      });

      try {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: {
            authorization: "Bearer synthetic-token-value-000000"
          }
        });

        expect(response.statusCode, `${candidate.method} ${candidate.url}`).toBe(404);
        expect(response.json()).toEqual({ error: "not_found" });
        expect(response.body).not.toContain("authentication_required");
      } finally {
        await app.close();
      }
    }
  });

  it("returns disabled 404 before parsing malformed, oversized, multipart, binary, or risky POST bodies", async () => {
    const bodyCases = [
      {
        label: "malformed-json",
        headers: { "content-type": "application/json" },
        payload: "{"
      },
      {
        label: "oversized-json",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ rawDeliveryPayload: "x".repeat(2048) })
      },
      {
        label: "urlencoded",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        payload: "accountId=acct-attacker&sendApproved=true"
      },
      {
        label: "multipart",
        headers: { "content-type": "multipart/form-data; boundary=caseproof" },
        payload: "--caseproof\r\nContent-Disposition: form-data; name=\"file\"; filename=\"case.jpg\"\r\n\r\nbytes\r\n--caseproof--"
      },
      {
        label: "binary",
        headers: { "content-type": "application/octet-stream" },
        payload: Buffer.from([0, 1, 2, 3, 4])
      },
      {
        label: "attachment-shaped",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ attachmentName: "synthetic-case.jpg", imageBase64: "abcd" })
      },
      {
        label: "public-link-shaped",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ publicUrl: "https://example.invalid/case", publicLinkToken: "token" })
      },
      {
        label: "ai-shaped",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ prompt: "summarize", model: "synthetic-model", rawResponse: "text" })
      },
      {
        label: "delivery-shaped",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ providerPayload: { channel: "sms" }, webhookUrl: "https://example.invalid/hook" })
      }
    ];

    for (const candidate of postCandidateRoutes) {
      for (const bodyCase of bodyCases) {
        const app = buildApp({ config: testConfig({ requestBodyLimitBytes: 32 }) });

        try {
          const response = await app.inject({
            method: candidate.method,
            url: candidate.url,
            headers: {
              ...bodyCase.headers,
              "x-dev-user": "operator-synthetic",
              "x-dev-role": "operator"
            },
            payload: bodyCase.payload
          });

          expect(response.statusCode, `${candidate.url} ${bodyCase.label}`).toBe(404);
          expect(response.json()).toEqual({ error: "not_found" });
          expect(response.body).not.toContain("request_failed");
          expect(response.body).not.toContain("FST_ERR");
          expect(response.body).not.toContain("Payload");
          expect(response.body).not.toContain("Unexpected");
        } finally {
          await app.close();
        }
      }
    }
  });

  it("has no account, lab-directory, fetch, write, send, dispatch, or PHI side effects while disabled", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by disabled CaseProof external exchange routes");
    };
    const app = buildApp({
      config: testConfig(),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      fetchFn
    });

    try {
      for (const candidate of candidateRoutes) {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: {
            "x-dev-user": "operator-synthetic",
            "x-dev-role": "operator",
            "content-type": "application/json"
          },
          payload: candidate.method === "POST" ? JSON.stringify({ accountId: "acct-attacker" }) : undefined
        });

        expect(response.statusCode, `${candidate.method} ${candidate.url}`).toBe(404);
        expect(response.json()).toEqual({ error: "not_found" });
      }

      expectOnlyListMembershipLookups(accountStore, []);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("returns disabled 404 before adopting valid request-body contract-shaped POST bodies", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by disabled CaseProof external exchange request-body non-adoption");
    };
    const app = buildApp({
      config: testConfig(),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      fetchFn
    });

    try {
      for (const candidate of postCandidateRoutes) {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: {
            ...operatorHeaders,
            "content-type": "application/json"
          },
          payload: JSON.stringify(validRequestBodyForOperation(candidate.operation))
        });

        expect(response.statusCode, candidate.url).toBe(404);
        expect(response.json()).toEqual({ error: "not_found" });
        expect(response.body).not.toContain("policy");
        expect(response.body).not.toContain("schema_allowed_metadata_only");
        expect(response.body).not.toContain("metadata_only_schema_allowed");
        expect(response.body).not.toContain("schemaVersion");
        expect(response.body).not.toContain("reviewedPacketId");
        expect(response.body).not.toContain("idempotency");
        expect(response.body).not.toContain("synthetic-lab-directory-entry");
        expect(response.body).not.toContain("request_failed");
        expect(response.body).not.toContain("Unexpected");
        expect(response.body).not.toContain("FST_ERR");
      }

      expectOnlyListMembershipLookups(accountStore, []);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("keeps unsupported external-exchange paths and methods absent while disabled or synthetically enabled", async () => {
    const unsupportedRequests = [
      {
        label: "collection candidates path",
        method: "POST",
        url: "/v1/caseproof/external-exchange/candidates?sendApproved=true",
        payload: validRequestBodiesByOperation.create_draft
      },
      {
        label: "draft candidates path",
        method: "POST",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/candidates",
        payload: validRequestBodiesByOperation.confirm_draft
      },
      {
        label: "unsupported draft PUT",
        method: "PUT",
        url: "/v1/caseproof/external-exchange/drafts",
        payload: validRequestBodiesByOperation.create_draft
      },
      {
        label: "unsupported draft PATCH",
        method: "PATCH",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
        payload: validRequestBodiesByOperation.cancel_draft
      },
      {
        label: "unsupported confirm GET",
        method: "GET",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/confirm",
        payload: undefined
      },
      {
        label: "unsupported cancel DELETE",
        method: "DELETE",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/cancel",
        payload: validRequestBodiesByOperation.cancel_draft
      }
    ] as const;

    for (const caseProofExternalExchangeEnabled of [false, true]) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by absent CaseProof external exchange routes");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership()]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        fetchFn
      });

      try {
        for (const unsupportedRequest of unsupportedRequests) {
          const response = await app.inject({
            method: unsupportedRequest.method,
            url: unsupportedRequest.url,
            headers: {
              ...operatorHeaders,
              "content-type": "application/json"
            },
            payload:
              unsupportedRequest.payload === undefined
                ? undefined
                : JSON.stringify(unsupportedRequest.payload)
          });

          expect(response.statusCode, `${unsupportedRequest.label} enabled=${caseProofExternalExchangeEnabled}`).toBe(
            404
          );
          expect(response.body).not.toContain("policy");
          expect(response.body).not.toContain("requestBodySchema");
          expect(response.body).not.toContain("schema_allowed_metadata_only");
          expect(response.body).not.toContain("external_exchange_route_not_implemented");
          expect(response.body).not.toContain("sendApproved");
          expectNoRequestBodyIdentifierEcho(response.body);
        }

        expectOnlyListMembershipLookups(accountStore, []);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("returns enabled synthetic metadata-only policy results for no-body POST route manifest candidates", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof external exchange route policy adoption");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      fetchFn
    });

    try {
      for (const candidate of postCandidateRoutes) {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: operatorHeaders
        });

        expect(response.statusCode, `${candidate.method} ${candidate.url}`).toBe(200);
        const body = response.json() as { policy: Record<string, unknown> };
        expect(body.policy).toMatchObject({
          status: "allowed_metadata_only",
          httpStatus: 200,
          operation: candidate.operation,
          method: candidate.method,
          routeTemplate: candidate.routeTemplate,
          bodyClass: candidate.bodyClass,
          requiredRole: "operator_or_stricter",
          routePolicyAllowed: true,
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
          productionPhiEntryAllowed: false
        });
        expect(body.policy.reasonCodes).toEqual([
          "route_manifest_candidate_only",
          "active_account_id_is_boundary",
          "confirm_is_not_dispatch",
          "non_dispatch_route_policy_only",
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
        expect(response.body).not.toContain("acct-synthetic-doctor-office");
        expect(response.body).not.toContain(actorUserId);
      }

      expectOnlyListMembershipLookups(accountStore, postCandidateRoutes.map(() => actorUserId));
      expectNoLabDirectoryLookups(labDirectoryStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("returns an enabled metadata-only draft read result from the read-only GET store", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore([draftRecord()]);
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof external exchange draft read");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore,
      fetchFn
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
        headers: operatorHeaders
      });

      expect(response.statusCode).toBe(200);
      const body = response.json() as {
        policy: Record<string, unknown>;
        draftRead: Record<string, unknown> & { draft?: Record<string, unknown> | null };
      };
      expectExactObjectKeys(body, ["policy", "draftRead"]);
      expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
      expectExactObjectKeys(body.draftRead, exactDraftReadResponseKeys);
      expect(body.draftRead.draft).not.toBeNull();
      if (body.draftRead.draft === null || body.draftRead.draft === undefined) {
        throw new Error("Expected draft read DTO.");
      }
      expectExactObjectKeys(body.draftRead.draft, exactDraftReadDtoKeys);
      expect(body).toMatchObject({
        policy: {
          status: "allowed_metadata_only",
          httpStatus: 200,
          operation: "read_draft",
          method: "GET",
          routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId",
          bodyClass: "none",
          routePolicyAllowed: true,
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
          productionPhiEntryAllowed: false
        },
        draftRead: {
          status: "metadata_only_draft",
          httpStatus: 200,
          draftReadResponseAllowed: true,
          metadataOnlyResponse: true,
          rawPayloadIncluded: false,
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
          draft: {
            draftId: "draft:synthetic",
            actionClass: "caseproof_packet_submission",
            deliveryChannel: "caseproof_internal",
            draftState: "prepared",
            synthetic: true,
            createdAt: now,
            updatedAt: later
          }
        }
      });
      expect(body.draftRead.reasonCodes).toEqual([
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
      expectNoDraftReadSensitiveEcho(response.body);
      expectNoRequestBodyIdentifierEcho(response.body);
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftDetailLookups(draftStore, [[activeAccountId, "draft:synthetic"]]);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("keeps read-draft GET response surface isolated from POST and terminal slots", async () => {
    const forbiddenTopLevelSlots = [
      "requestBodySchema",
      "draftWriteReadiness",
      "draftPreparationHandoff",
      "draftAssembly",
      "draftServerFactsReadiness",
      "draftServerFactSources",
      "draftServerFactDerivation",
      "draftServerFacts",
      "draftPreparation",
      "draftPreflight",
      "draftWrite",
      "terminalTransitionReadiness",
      "terminalTransition",
      "terminalTransitionWrite"
    ] as const;
    const readCases = [
      {
        label: "successful draft read",
        draftStore: new FakeCaseProofExternalExchangeDraftStore([draftRecord()]),
        expectedStatusCode: 200,
        expectedDraftReadStatus: "metadata_only_draft"
      },
      {
        label: "missing draft read",
        draftStore: new FakeCaseProofExternalExchangeDraftStore([null]),
        expectedStatusCode: 404,
        expectedDraftReadStatus: "not_found_or_ambiguous"
      }
    ] as const;

    for (const readCase of readCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by CaseProof read-draft response-surface proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership()]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: readCase.draftStore,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: "GET",
          url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
          headers: operatorHeaders
        });

        expect(response.statusCode, readCase.label).toBe(readCase.expectedStatusCode);
        const body = response.json() as {
          policy: Record<string, unknown>;
          draftRead: Record<string, unknown>;
        } & Record<string, unknown>;
        expectExactObjectKeys(body, ["policy", "draftRead"]);
        expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
        expectExactObjectKeys(body.draftRead, exactDraftReadResponseKeys);
        expect(body.policy).toMatchObject({
          operation: "read_draft",
          method: "GET",
          bodyClass: "none",
          routePolicyAllowed: true
        });
        expect(body.draftRead).toMatchObject({
          status: readCase.expectedDraftReadStatus,
          metadataOnlyResponse: true,
          rawPayloadIncluded: false,
          draftWritePersistenceAllowed: false,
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
        for (const slot of forbiddenTopLevelSlots) {
          expect(body, readCase.label).not.toHaveProperty(slot);
          expect(response.body, readCase.label).not.toContain(`"${slot}"`);
        }
        expectNoDraftReadSensitiveEcho(response.body);
        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftDetailLookups(readCase.draftStore, [[activeAccountId, "draft:synthetic"]]);
        expectOnlyDraftDigestLookups(readCase.draftStore, []);
        expectOnlyDraftListLookups(readCase.draftStore, []);
        expectNoDraftStoreWrites(readCase.draftStore);
        expectNoTerminalDraftWrites(readCase.draftStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("keeps read-draft GET DTO minimized away from raw persistence fields", async () => {
    const forbiddenDraftFields = [
      "createdByAccountId",
      "sourceAccountId",
      "targetLabId",
      "targetLabDirectoryEntryId",
      "linkedCaseProofAccountId",
      "reviewedPacketId",
      "routingDecisionId",
      "routingDecisionVersion",
      "packetReviewVersion",
      "idempotencyKeyDigest",
      "confirmedAt",
      "cancelledAt",
      "deletedAt",
      "deleted",
      "active",
      "created_by_account_id",
      "source_account_id",
      "target_lab_id",
      "target_lab_directory_entry_id",
      "linked_caseproof_account_id",
      "reviewed_packet_id",
      "routing_decision_id",
      "routing_decision_version",
      "packet_review_version",
      "idempotency_key_digest",
      "confirmed_at",
      "cancelled_at",
      "deleted_at"
    ] as const;
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore([draftRecord()]);
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
        headers: operatorHeaders
      });

      expect(response.statusCode).toBe(200);
      const body = response.json() as {
        policy: Record<string, unknown>;
        draftRead: Record<string, unknown> & { draft?: Record<string, unknown> | null };
      };
      expectExactObjectKeys(body, ["policy", "draftRead"]);
      expectExactObjectKeys(body.draftRead, exactDraftReadResponseKeys);
      expect(body.draftRead.draft).not.toBeNull();
      if (body.draftRead.draft === null || body.draftRead.draft === undefined) {
        throw new Error("Expected draft read DTO.");
      }
      expectExactObjectKeys(body.draftRead.draft, exactDraftReadDtoKeys);
      expect(body.draftRead.draft).toEqual({
        draftId: "draft:synthetic",
        actionClass: "caseproof_packet_submission",
        deliveryChannel: "caseproof_internal",
        draftState: "prepared",
        synthetic: true,
        createdAt: now,
        updatedAt: later
      });
      for (const field of forbiddenDraftFields) {
        expect(body.draftRead.draft, field).not.toHaveProperty(field);
        expect(response.body, field).not.toContain(`"${field}"`);
      }
      expectNoDraftReadSensitiveEcho(response.body);
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftDetailLookups(draftStore, [[activeAccountId, "draft:synthetic"]]);
      expectOnlyDraftDigestLookups(draftStore, []);
      expectOnlyDraftListLookups(draftStore, []);
      expectNoDraftStoreWrites(draftStore);
      expectNoTerminalDraftWrites(draftStore);
    } finally {
      await app.close();
    }
  });

  it("keeps read-draft GET isolated from injected source retrievers", async () => {
    const readCases = [
      {
        label: "successful draft read",
        draftStore: new FakeCaseProofExternalExchangeDraftStore([draftRecord()]),
        expectedStatusCode: 200,
        expectedDraftReadStatus: "metadata_only_draft"
      },
      {
        label: "missing draft read",
        draftStore: new FakeCaseProofExternalExchangeDraftStore([null]),
        expectedStatusCode: 404,
        expectedDraftReadStatus: "not_found_or_ambiguous"
      }
    ] as const;

    for (const readCase of readCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("read-draft GET must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by CaseProof read-draft source-retriever isolation proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership()]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: readCase.draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: "GET",
          url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
          headers: operatorHeaders
        });

        expect(response.statusCode, readCase.label).toBe(readCase.expectedStatusCode);
        const body = response.json() as {
          policy: Record<string, unknown>;
          draftRead: Record<string, unknown>;
        };
        expectExactObjectKeys(body, ["policy", "draftRead"]);
        expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
        expectExactObjectKeys(body.draftRead, exactDraftReadResponseKeys);
        expect(body.policy).toMatchObject({
          operation: "read_draft",
          method: "GET",
          bodyClass: "none",
          routePolicyAllowed: true
        });
        expect(body.draftRead).toMatchObject({
          status: readCase.expectedDraftReadStatus,
          metadataOnlyResponse: true,
          rawPayloadIncluded: false,
          draftWritePersistenceAllowed: false,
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
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectNoDraftReadSensitiveEcho(response.body);
        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftDetailLookups(readCase.draftStore, [[activeAccountId, "draft:synthetic"]]);
        expectOnlyDraftDigestLookups(readCase.draftStore, []);
        expectOnlyDraftListLookups(readCase.draftStore, []);
        expectNoDraftStoreWrites(readCase.draftStore);
        expectNoTerminalDraftWrites(readCase.draftStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("keeps denied read-draft GET requests isolated from draft store lookups", async () => {
    const deniedReadCases = [
      {
        label: "unauthenticated request",
        configOverrides: {
          devAuthEnabled: false,
          syncApiToken: "synthetic-token-with-enough-length"
        },
        headers: {},
        memberships: null,
        expectedStatusCode: 401,
        expectedPolicyStatuses: ["unauthenticated"],
        expectedMembershipLookups: []
      },
      {
        label: "viewer actor",
        configOverrides: {},
        headers: {
          "x-dev-user": actorUserId,
          "x-dev-role": "viewer"
        },
        memberships: null,
        expectedStatusCode: 403,
        expectedPolicyStatuses: [],
        expectedMembershipLookups: []
      },
      {
        label: "no active membership",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["active_account_required"],
        expectedMembershipLookups: [actorUserId]
      },
      {
        label: "inactive membership",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [
          membership("acct-synthetic-doctor-office", "doctor_office", "operator", {
            membershipStatus: "revoked",
            active: false
          })
        ],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["active_account_required"],
        expectedMembershipLookups: [actorUserId]
      },
      {
        label: "ambiguous active memberships",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [membership(), membership("acct-synthetic-demo", "demo", "operator")],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["active_account_required"],
        expectedMembershipLookups: [actorUserId]
      },
      {
        label: "below-operator membership",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [membership("acct-synthetic-doctor-office", "doctor_office", "viewer")],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["forbidden_role"],
        expectedMembershipLookups: [actorUserId]
      },
      {
        label: "invalid active membership scope",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [
          membership("acct-synthetic-doctor-office", "doctor_office", "operator", {
            userId: " "
          })
        ],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["active_account_required"],
        expectedMembershipLookups: [actorUserId]
      }
    ] as const;

    for (const deniedReadCase of deniedReadCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        new Error("denied read-draft GET must not call draft store")
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("denied read-draft GET must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by denied CaseProof read-draft GET");
      };
      if (deniedReadCase.memberships !== null) {
        accountStore.membershipsByUser.set(actorUserId, [...deniedReadCase.memberships]);
      }
      const app = buildApp({
        config: testConfig({
          caseProofExternalExchangeEnabled: true,
          ...deniedReadCase.configOverrides
        }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: "GET",
          url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
          headers: deniedReadCase.headers
        });

        expect(response.statusCode, deniedReadCase.label).toBe(deniedReadCase.expectedStatusCode);
        const body = response.json() as Record<string, unknown>;
        if (deniedReadCase.expectedPolicyStatuses.length === 0) {
          expect(body, deniedReadCase.label).toEqual({ error: "insufficient_role" });
        } else {
          expect(body, deniedReadCase.label).toHaveProperty("policy");
          const policy = body.policy as { status?: string; routePolicyAllowed?: boolean };
          expect(deniedReadCase.expectedPolicyStatuses, deniedReadCase.label).toContain(policy.status);
          expect(policy.routePolicyAllowed, deniedReadCase.label).toBe(false);
        }
        expect(body, deniedReadCase.label).not.toHaveProperty("draftRead");
        for (const slot of [
          "requestBodySchema",
          "draftWriteReadiness",
          "draftPreparationHandoff",
          "draftAssembly",
          "draftServerFactsReadiness",
          "draftServerFactSources",
          "draftServerFactDerivation",
          "draftServerFacts",
          "draftPreparation",
          "draftPreflight",
          "draftWrite",
          "terminalTransitionReadiness",
          "terminalTransition",
          "terminalTransitionWrite"
        ]) {
          expect(body, deniedReadCase.label).not.toHaveProperty(slot);
          expect(response.body, deniedReadCase.label).not.toContain(`"${slot}"`);
        }
        expect(response.body, deniedReadCase.label).not.toContain(activeAccountId);
        expect(response.body, deniedReadCase.label).not.toContain(actorUserId);
        expect(response.body, deniedReadCase.label).not.toContain("draft:synthetic");
        expectNoRequestBodyIdentifierEcho(response.body);
        expectOnlyListMembershipLookups(accountStore, [...deniedReadCase.expectedMembershipLookups]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, []);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectNoTerminalDraftWrites(draftStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("keeps malformed read-draft GET requests isolated from draft store lookups", async () => {
    const malformedReadCases = [
      {
        label: "spoofed query metadata",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic?accountId=acct-attacker&userId=attacker&role=admin&sendApproved=true",
        headers: operatorHeaders,
        payload: undefined,
        expectedMembershipLookups: [] as string[],
        forbiddenEchoes: ["acct-attacker", "attacker", "admin", "sendApproved"]
      },
      {
        label: "unexpected GET body",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
        headers: { ...operatorHeaders, "content-type": "application/json" },
        payload: JSON.stringify(validRequestBodiesByOperation.create_draft),
        expectedMembershipLookups: [actorUserId],
        forbiddenEchoes: [
          activeAccountId,
          actorUserId,
          "draft:synthetic",
          "synthetic-packet",
          "synthetic-lab-directory-entry"
        ]
      }
    ] as const;

    for (const malformedReadCase of malformedReadCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        new Error("malformed read-draft GET must not call draft store")
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("malformed read-draft GET must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by malformed CaseProof read-draft GET");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership()]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: "GET",
          url: malformedReadCase.url,
          headers: malformedReadCase.headers,
          payload: malformedReadCase.payload
        });

        expect(response.statusCode, malformedReadCase.label).toBe(400);
        const body = response.json() as {
          policy: Record<string, unknown>;
        } & Record<string, unknown>;
        expectExactObjectKeys(body, ["policy"]);
        expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
        expect(body.policy, malformedReadCase.label).toMatchObject({
          status: "invalid_request",
          httpStatus: 400,
          routePolicyAllowed: false,
          reasonCodes: ["invalid_request", "send_dispatch_forbidden"]
        });
        for (const slot of [
          "requestBodySchema",
          "draftRead",
          "draftWriteReadiness",
          "draftPreparationHandoff",
          "draftAssembly",
          "draftServerFactsReadiness",
          "draftServerFactSources",
          "draftServerFactDerivation",
          "draftServerFacts",
          "draftPreparation",
          "draftPreflight",
          "draftWrite",
          "terminalTransitionReadiness",
          "terminalTransition",
          "terminalTransitionWrite"
        ]) {
          expect(body, malformedReadCase.label).not.toHaveProperty(slot);
          expect(response.body, malformedReadCase.label).not.toContain(`"${slot}"`);
        }
        for (const forbidden of malformedReadCase.forbiddenEchoes) {
          expect(response.body, malformedReadCase.label).not.toContain(forbidden);
        }
        expectNoRequestBodyIdentifierEcho(response.body);
        expectOnlyListMembershipLookups(accountStore, [...malformedReadCase.expectedMembershipLookups]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, []);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectNoTerminalDraftWrites(draftStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("keeps invalid read-draft GET draft IDs isolated from draft store lookups", async () => {
    const invalidDraftIdCases = [
      {
        label: "encoded space",
        url: "/v1/caseproof/external-exchange/drafts/draft%20synthetic",
        forbiddenEchoes: ["draft synthetic", "draft%20synthetic"]
      },
      {
        label: "encoded percent",
        url: "/v1/caseproof/external-exchange/drafts/draft%25synthetic",
        forbiddenEchoes: ["draft%synthetic", "draft%25synthetic"]
      },
      {
        label: "encoded slash",
        url: "/v1/caseproof/external-exchange/drafts/..%2Fbad",
        forbiddenEchoes: ["../bad", "..%2Fbad"]
      }
    ] as const;

    for (const invalidDraftIdCase of invalidDraftIdCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        new Error("invalid read-draft GET draft ID must not call draft store")
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("invalid read-draft GET draft ID must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by invalid CaseProof read-draft GET draft ID");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership()]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: "GET",
          url: invalidDraftIdCase.url,
          headers: operatorHeaders
        });

        expect(response.statusCode, invalidDraftIdCase.label).toBe(400);
        const body = response.json() as {
          policy: Record<string, unknown>;
        } & Record<string, unknown>;
        expectExactObjectKeys(body, ["policy"]);
        expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
        expect(body.policy, invalidDraftIdCase.label).toMatchObject({
          status: "invalid_request",
          httpStatus: 400,
          operation: "read_draft",
          method: "GET",
          routePolicyAllowed: false,
          reasonCodes: ["draft_id_invalid", "send_dispatch_forbidden"]
        });
        for (const slot of [
          "requestBodySchema",
          "draftRead",
          "draftWriteReadiness",
          "draftPreparationHandoff",
          "draftAssembly",
          "draftServerFactsReadiness",
          "draftServerFactSources",
          "draftServerFactDerivation",
          "draftServerFacts",
          "draftPreparation",
          "draftPreflight",
          "draftWrite",
          "terminalTransitionReadiness",
          "terminalTransition",
          "terminalTransitionWrite"
        ]) {
          expect(body, invalidDraftIdCase.label).not.toHaveProperty(slot);
          expect(response.body, invalidDraftIdCase.label).not.toContain(`"${slot}"`);
        }
        for (const forbidden of invalidDraftIdCase.forbiddenEchoes) {
          expect(response.body, invalidDraftIdCase.label).not.toContain(forbidden);
        }
        expect(response.body, invalidDraftIdCase.label).not.toContain(activeAccountId);
        expect(response.body, invalidDraftIdCase.label).not.toContain(actorUserId);
        expectNoRequestBodyIdentifierEcho(response.body);
        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, []);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectNoTerminalDraftWrites(draftStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("keeps invalid terminal draft IDs isolated before request parsing or draft store lookups", async () => {
    const invalidTerminalDraftIdCases = [
      {
        label: "confirm encoded space",
        operation: "confirm_draft",
        method: "POST",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
        url: "/v1/caseproof/external-exchange/drafts/draft%20synthetic/confirm",
        payload: validRequestBodiesByOperation.confirm_draft,
        forbiddenEchoes: ["draft synthetic", "draft%20synthetic"]
      },
      {
        label: "confirm encoded percent",
        operation: "confirm_draft",
        method: "POST",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
        url: "/v1/caseproof/external-exchange/drafts/draft%25synthetic/confirm",
        payload: validRequestBodiesByOperation.confirm_draft,
        forbiddenEchoes: ["draft%synthetic", "draft%25synthetic"]
      },
      {
        label: "confirm encoded slash",
        operation: "confirm_draft",
        method: "POST",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
        url: "/v1/caseproof/external-exchange/drafts/..%2Fbad/confirm",
        payload: validRequestBodiesByOperation.confirm_draft,
        forbiddenEchoes: ["../bad", "..%2Fbad"]
      },
      {
        label: "cancel encoded space",
        operation: "cancel_draft",
        method: "POST",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
        url: "/v1/caseproof/external-exchange/drafts/draft%20synthetic/cancel",
        payload: validRequestBodiesByOperation.cancel_draft,
        forbiddenEchoes: ["draft synthetic", "draft%20synthetic"]
      },
      {
        label: "cancel encoded percent",
        operation: "cancel_draft",
        method: "POST",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
        url: "/v1/caseproof/external-exchange/drafts/draft%25synthetic/cancel",
        payload: validRequestBodiesByOperation.cancel_draft,
        forbiddenEchoes: ["draft%synthetic", "draft%25synthetic"]
      },
      {
        label: "cancel encoded slash",
        operation: "cancel_draft",
        method: "POST",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
        url: "/v1/caseproof/external-exchange/drafts/..%2Fbad/cancel",
        payload: validRequestBodiesByOperation.cancel_draft,
        forbiddenEchoes: ["../bad", "..%2Fbad"]
      }
    ] as const;

    for (const invalidTerminalDraftIdCase of invalidTerminalDraftIdCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        new Error("invalid terminal POST draft ID must not call draft store")
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("invalid terminal POST draft ID must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by invalid CaseProof terminal POST draft ID");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership()]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: invalidTerminalDraftIdCase.method,
          url: invalidTerminalDraftIdCase.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify(invalidTerminalDraftIdCase.payload)
        });

        expect(response.statusCode, invalidTerminalDraftIdCase.label).toBe(400);
        const body = response.json() as {
          policy: Record<string, unknown>;
        } & Record<string, unknown>;
        expectExactObjectKeys(body, ["policy"]);
        expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
        expect(body.policy, invalidTerminalDraftIdCase.label).toMatchObject({
          status: "invalid_request",
          httpStatus: 400,
          operation: invalidTerminalDraftIdCase.operation,
          method: invalidTerminalDraftIdCase.method,
          routeTemplate: invalidTerminalDraftIdCase.routeTemplate,
          routePolicyAllowed: false,
          reasonCodes: ["draft_id_invalid", "send_dispatch_forbidden"]
        });
        for (const slot of [
          "requestBodySchema",
          "draftRead",
          "draftWriteReadiness",
          "draftPreparationHandoff",
          "draftAssembly",
          "draftServerFactsReadiness",
          "draftServerFactSources",
          "draftServerFactDerivation",
          "draftServerFacts",
          "draftPreparation",
          "draftPreflight",
          "draftWrite",
          "terminalTransitionReadiness",
          "terminalTransition",
          "terminalTransitionWrite"
        ]) {
          expect(body, invalidTerminalDraftIdCase.label).not.toHaveProperty(slot);
          expect(response.body, invalidTerminalDraftIdCase.label).not.toContain(`"${slot}"`);
        }
        for (const forbidden of invalidTerminalDraftIdCase.forbiddenEchoes) {
          expect(response.body, invalidTerminalDraftIdCase.label).not.toContain(forbidden);
        }
        expect(response.body, invalidTerminalDraftIdCase.label).not.toContain(activeAccountId);
        expect(response.body, invalidTerminalDraftIdCase.label).not.toContain(actorUserId);
        expectNoRequestBodyIdentifierEcho(response.body);
        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, []);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectNoTerminalDraftWrites(draftStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("keeps denied terminal POST requests isolated before request parsing or draft store lookups", async () => {
    const terminalRoutes = candidateRoutes.filter(
      (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
    );
    const deniedTerminalCases = [
      {
        label: "unauthenticated",
        configOverrides: {
          devAuthEnabled: false,
          syncApiToken: "synthetic-token-with-enough-length"
        },
        headers: {},
        memberships: null,
        expectedStatusCode: 401,
        expectedPolicyStatuses: ["unauthenticated"],
        expectedMembershipLookups: [] as string[]
      },
      {
        label: "viewer actor",
        configOverrides: {},
        headers: {
          "x-dev-user": actorUserId,
          "x-dev-role": "viewer"
        },
        memberships: null,
        expectedStatusCode: 403,
        expectedPolicyStatuses: [] as string[],
        expectedMembershipLookups: [] as string[]
      },
      {
        label: "no active membership",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["active_account_required"],
        expectedMembershipLookups: [actorUserId]
      },
      {
        label: "inactive membership",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [
          membership("acct-synthetic-doctor-office", "doctor_office", "operator", {
            membershipStatus: "revoked",
            active: false
          })
        ],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["active_account_required"],
        expectedMembershipLookups: [actorUserId]
      },
      {
        label: "ambiguous active memberships",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [membership(), membership("acct-synthetic-demo", "demo", "operator")],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["active_account_required"],
        expectedMembershipLookups: [actorUserId]
      },
      {
        label: "below-operator membership",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [membership("acct-synthetic-doctor-office", "doctor_office", "viewer")],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["forbidden_role"],
        expectedMembershipLookups: [actorUserId]
      },
      {
        label: "invalid active membership scope",
        configOverrides: {},
        headers: operatorHeaders,
        memberships: [
          membership("acct-synthetic-doctor-office", "doctor_office", "operator", {
            userId: " "
          })
        ],
        expectedStatusCode: 403,
        expectedPolicyStatuses: ["active_account_required"],
        expectedMembershipLookups: [actorUserId]
      }
    ] as const;

    for (const deniedTerminalCase of deniedTerminalCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        new Error("denied terminal POST must not call draft store")
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("denied terminal POST must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by denied CaseProof terminal POST");
      };
      if (deniedTerminalCase.memberships !== null) {
        accountStore.membershipsByUser.set(actorUserId, [...deniedTerminalCase.memberships]);
      }
      const app = buildApp({
        config: testConfig({
          caseProofExternalExchangeEnabled: true,
          ...deniedTerminalCase.configOverrides
        }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        for (const candidate of terminalRoutes) {
          const response = await app.inject({
            method: candidate.method,
            url: candidate.url,
            headers: { ...deniedTerminalCase.headers, "content-type": "application/json" },
            payload: JSON.stringify(validRequestBodyForOperation(candidate.operation))
          });

          expect(response.statusCode, `${deniedTerminalCase.label} ${candidate.url}`).toBe(
            deniedTerminalCase.expectedStatusCode
          );
          const body = response.json() as Record<string, unknown>;
          if (deniedTerminalCase.expectedPolicyStatuses.length === 0) {
            expect(body, `${deniedTerminalCase.label} ${candidate.url}`).toEqual({
              error: "insufficient_role"
            });
          } else {
            expectExactObjectKeys(body, ["policy"]);
            expectExactObjectKeys(body.policy as Record<string, unknown>, exactPolicyResponseKeys);
            const policy = body.policy as { status?: string };
            expect(deniedTerminalCase.expectedPolicyStatuses, `${deniedTerminalCase.label} ${candidate.url}`).toContain(
              policy.status
            );
            expect(body.policy, `${deniedTerminalCase.label} ${candidate.url}`).toMatchObject({
              routePolicyAllowed: false
            });
          }
          for (const slot of [
            "requestBodySchema",
            "draftRead",
            "draftWriteReadiness",
            "draftPreparationHandoff",
            "draftAssembly",
            "draftServerFactsReadiness",
            "draftServerFactSources",
            "draftServerFactDerivation",
            "draftServerFacts",
            "draftPreparation",
            "draftPreflight",
            "draftWrite",
            "terminalTransitionReadiness",
            "terminalTransition",
            "terminalTransitionWrite"
          ]) {
            expect(body, `${deniedTerminalCase.label} ${candidate.url}`).not.toHaveProperty(slot);
            expect(response.body, `${deniedTerminalCase.label} ${candidate.url}`).not.toContain(`"${slot}"`);
          }
          expect(response.body, `${deniedTerminalCase.label} ${candidate.url}`).not.toContain(activeAccountId);
          expect(response.body, `${deniedTerminalCase.label} ${candidate.url}`).not.toContain(actorUserId);
          expect(response.body, `${deniedTerminalCase.label} ${candidate.url}`).not.toContain("draft:synthetic");
          expectNoRequestBodyIdentifierEcho(response.body);
        }

        expectOnlyListMembershipLookups(
          accountStore,
          terminalRoutes.flatMap(() => [...deniedTerminalCase.expectedMembershipLookups])
        );
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, []);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectNoTerminalDraftWrites(draftStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("reads back a prepared row created by create-draft through the existing read-only GET seam", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore();
    const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof external exchange create/readback proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore,
      caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
      fetchFn
    });

    try {
      const createResponse = await app.inject({
        method: "POST",
        url: "/v1/caseproof/external-exchange/drafts",
        headers: { ...operatorHeaders, "content-type": "application/json" },
        payload: JSON.stringify(validRequestBodiesByOperation.create_draft)
      });

      expect(createResponse.statusCode).toBe(200);
      const createBody = createResponse.json() as {
        draftWrite: Record<string, unknown>;
      };
      expectExactObjectKeys(createBody.draftWrite, exactDraftWriteResponseKeys);
      expect(createBody.draftWrite).toMatchObject({
        status: "created",
        preparedDraftStoreCallAllowed: true,
        preparedDraftStoreCallAttempted: true,
        preparedDraftWriteCreated: true,
        idempotentExistingDraft: false,
        metadataOnlyPreparedDraftWrite: true,
        draftPayloadReturned: false,
        rawIdempotencyKeyIncluded: false,
        sendDispatchAllowed: false,
        labExchangeAllowed: false,
        statusEventWriteAllowed: false,
        labAcceptanceWriteAllowed: false,
        publicLinkAllowed: false,
        attachmentStorageAllowed: false,
        aiRuntimeAllowed: false,
        productionPhiEntryAllowed: false
      });
      expect(createBody.draftWrite).not.toHaveProperty("draft");
      expect(createBody.draftWrite).not.toHaveProperty("draftId");
      expect(createResponse.body).not.toContain("draft-synthetic-prepared");
      expectNoDraftReadSensitiveEcho(createResponse.body);
      expectNoRequestBodyIdentifierEcho(createResponse.body);

      const readResponse = await app.inject({
        method: "GET",
        url: "/v1/caseproof/external-exchange/drafts/draft-synthetic-prepared",
        headers: operatorHeaders
      });

      expect(readResponse.statusCode).toBe(200);
      const readBody = readResponse.json() as {
        policy: Record<string, unknown>;
        draftRead: Record<string, unknown> & { draft?: Record<string, unknown> | null };
      };
      expectExactObjectKeys(readBody, ["policy", "draftRead"]);
      expectExactObjectKeys(readBody.policy, exactPolicyResponseKeys);
      expectExactObjectKeys(readBody.draftRead, exactDraftReadResponseKeys);
      expect(readBody.draftRead.draft).not.toBeNull();
      if (readBody.draftRead.draft === null || readBody.draftRead.draft === undefined) {
        throw new Error("Expected readback draft DTO.");
      }
      expectExactObjectKeys(readBody.draftRead.draft, exactDraftReadDtoKeys);
      expect(readBody).toMatchObject({
        policy: {
          status: "allowed_metadata_only",
          operation: "read_draft",
          method: "GET",
          routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId",
          bodyClass: "none",
          routePolicyAllowed: true,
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
          productionPhiEntryAllowed: false
        },
        draftRead: {
          status: "metadata_only_draft",
          httpStatus: 200,
          draftReadResponseAllowed: true,
          metadataOnlyResponse: true,
          rawPayloadIncluded: false,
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
          draft: {
            draftId: "draft-synthetic-prepared",
            actionClass: "caseproof_packet_submission",
            deliveryChannel: "caseproof_internal",
            draftState: "prepared",
            synthetic: true,
            createdAt: now,
            updatedAt: later
          }
        }
      });
      expectNoDraftReadSensitiveEcho(readResponse.body);
      expectNoRequestBodyIdentifierEcho(readResponse.body);
      expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftSourceRetrievals(draftSourceRetriever, ["create_draft"]);
      expectOnlyDraftDigestLookups(draftStore, [[activeAccountId, preparedDraftIdempotencyDigest]]);
      expectOnlyDraftListLookups(draftStore, []);
      expectOnlyDraftDetailLookups(draftStore, [[activeAccountId, "draft-synthetic-prepared"]]);
      expectOnlyDraftWritesAndNoTerminalDraftWrites(draftStore, [activeAccountId]);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("fails closed when enabled read-draft GET has no read store, no draft, or a read-store failure", async () => {
    const readCases = [
      {
        label: "missing read store",
        draftStore: undefined,
        expectedStatus: "disabled_not_available",
        expectedReasons: ["draft_read_disabled", "disabled_before_scope", "draft_not_found_or_ambiguous"],
        expectedLookups: []
      },
      {
        label: "missing draft",
        draftStore: new FakeCaseProofExternalExchangeDraftStore([null]),
        expectedStatus: "not_found_or_ambiguous",
        expectedReasons: ["draft_not_found_or_ambiguous"],
        expectedLookups: [[activeAccountId, "draft:synthetic"]]
      },
      {
        label: "store failure",
        draftStore: new FakeCaseProofExternalExchangeDraftStore([new Error("synthetic store failure")]),
        expectedStatus: "not_found_or_ambiguous",
        expectedReasons: ["draft_not_found_or_ambiguous"],
        expectedLookups: [[activeAccountId, "draft:synthetic"]]
      }
    ] as const;

    for (const readCase of readCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      accountStore.membershipsByUser.set(actorUserId, [membership()]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        ...(readCase.draftStore === undefined
          ? {}
          : { caseProofExternalExchangeDraftStore: readCase.draftStore })
      });

      try {
        const response = await app.inject({
          method: "GET",
          url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
          headers: operatorHeaders
        });

        expect(response.statusCode, readCase.label).toBe(404);
        const body = response.json() as {
          policy: Record<string, unknown>;
          draftRead: Record<string, unknown>;
        };
        expectExactObjectKeys(body, ["policy", "draftRead"]);
        expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
        expectExactObjectKeys(body.draftRead, exactDraftReadResponseKeys);
        expect(body).toMatchObject({
          policy: {
            status: "allowed_metadata_only",
            httpStatus: 200,
            operation: "read_draft",
            method: "GET",
            routePolicyAllowed: true
          },
          draftRead: {
            status: readCase.expectedStatus,
            httpStatus: 404,
            draft: null,
            draftReadResponseAllowed: false,
            metadataOnlyResponse: true,
            rawPayloadIncluded: false,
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
            reasonCodes: readCase.expectedReasons
          }
        });
        expectNoDraftReadSensitiveEcho(response.body);
        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        if (readCase.draftStore !== undefined) {
          expectOnlyDraftDetailLookups(
            readCase.draftStore,
            readCase.expectedLookups as Array<[string, string]>
          );
        }
      } finally {
        await app.close();
      }
    }
  });

  it("keeps read-draft GET hidden-row misses opaque for foreign, deleted, or terminal prepared rows", async () => {
    const hiddenRowCases = [
      { label: "foreign source account row", draftId: "draft-synthetic-foreign" },
      { label: "deleted prepared row", draftId: "draft-synthetic-deleted" },
      { label: "terminal prepared row", draftId: "draft-synthetic-terminal" }
    ] as const;
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore(hiddenRowCases.map(() => null));
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof read-draft hidden-row route proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore,
      fetchFn
    });

    try {
      for (const readCase of hiddenRowCases) {
        const response = await app.inject({
          method: "GET",
          url: `/v1/caseproof/external-exchange/drafts/${readCase.draftId}`,
          headers: operatorHeaders
        });

        expect(response.statusCode, readCase.label).toBe(404);
        const body = response.json() as {
          policy: Record<string, unknown>;
          draftRead: Record<string, unknown>;
        };
        expectExactObjectKeys(body, ["policy", "draftRead"]);
        expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
        expectExactObjectKeys(body.draftRead, exactDraftReadResponseKeys);
        expect(body).toMatchObject({
          policy: {
            status: "allowed_metadata_only",
            httpStatus: 200,
            operation: "read_draft",
            method: "GET",
            routePolicyAllowed: true
          },
          draftRead: {
            status: "not_found_or_ambiguous",
            httpStatus: 404,
            draft: null,
            draftReadResponseAllowed: false,
            metadataOnlyResponse: true,
            rawPayloadIncluded: false,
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
            reasonCodes: ["draft_not_found_or_ambiguous"]
          }
        });
        expect(response.body).not.toContain(readCase.draftId);
        expect(response.body).not.toContain(readCase.label);
        expectNoDraftReadSensitiveEcho(response.body);
      }

      expectOnlyListMembershipLookups(
        accountStore,
        hiddenRowCases.map(() => actorUserId)
      );
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftDetailLookups(
        draftStore,
        hiddenRowCases.map((readCase) => [activeAccountId, readCase.draftId])
      );
      expectOnlyDraftDigestLookups(draftStore, []);
      expectOnlyDraftListLookups(draftStore, []);
      expectNoDraftStoreWrites(draftStore);
      expectNoTerminalDraftWrites(draftStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("fails closed before routing derivation when enabled create-draft lacks a source retriever", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof source-retriever opt-in proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore,
      fetchFn
    });

    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/caseproof/external-exchange/drafts",
        headers: { ...operatorHeaders, "content-type": "application/json" },
        payload: JSON.stringify(validRequestBodyForOperation("create_draft"))
      });

      expect(response.statusCode).toBe(200);
      const body = response.json() as {
        policy: Record<string, unknown>;
        requestBodySchema: Record<string, unknown>;
        draftServerFactDerivation?: Record<string, unknown>;
      };
      expectExactObjectKeys(body, [
        "draftAssembly",
        "draftPreparation",
        "draftPreparationHandoff",
        "draftPreflight",
        "draftServerFactDerivation",
        "draftServerFactSources",
        "draftServerFacts",
        "draftServerFactsReadiness",
        "draftWriteReadiness",
        "policy",
        "requestBodySchema"
      ]);
      expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
      expectExactObjectKeys(body.requestBodySchema, exactSanitizedRequestBodySchemaResponseKeys);
      expectExactObjectKeys(
        body.draftServerFactDerivation ?? {},
        exactDraftServerFactDerivationResponseKeys
      );
      expect(body.draftServerFactDerivation).toMatchObject({
        status: "disabled_not_available",
        sourceRetrievalAllowed: false,
        routePolicyAccepted: false,
        serverDerivedActiveAccountScopeAvailable: false,
        draftRequestBodyAccepted: false,
        casePacketSourceAvailable: false,
        requirementTemplateSourceAvailable: false,
        labDirectoryRowSourceAvailable: false,
        serverDraftContextSourceAvailable: false,
        casePacketAccepted: false,
        trustedLabDirectoryRowAccepted: false,
        routingDecisionDerived: false,
        packetReviewDerived: false,
        verifiedLabLookupDerived: false,
        serverDraftContextDerived: false,
        serverFactsInputReady: false,
        serverFactsContractCallAllowed: false,
        routeConsumerAllowed: false,
        preparationInputReady: false,
        purePreparationContractCallAllowed: false,
        preparedDraftPreflightAvailable: false,
        preparedDraftStoreCallAllowed: false,
        metadataOnlySourceDerivation: true,
        rawIdempotencyKeyIncluded: false,
        draftWritePersistenceAllowed: false,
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
        requiredControls: [],
        reasonCodes: ["server_fact_derivation_disabled", "disabled_before_scope", "draft_write_forbidden"]
      });
      expect(body).not.toHaveProperty("draftWrite");
      expect(response.body).not.toContain("routing_decision_derived");
      expect(response.body).not.toContain("server_facts_input_ready");
      expectNoRequestBodyIdentifierEcho(response.body);
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftDigestLookups(draftStore, []);
      expectOnlyDraftListLookups(draftStore, []);
      expectOnlyDraftDetailLookups(draftStore, []);
      expectNoDraftStoreWrites(draftStore);
      expectNoTerminalDraftWrites(draftStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("contains source retriever failures and partial facts before preflight writes", async () => {
    const sourceFailures: Array<{
      name: string;
      result: FakeDraftSourceRetrievalResult;
      expectedSourceAvailability: Record<string, boolean>;
      expectedDerivation: Record<string, boolean | string>;
      expectedReasons: string[];
    }> = [
      {
        name: "retriever throws",
        result: new Error("synthetic source retrieval failure"),
        expectedSourceAvailability: {
          casePacketSourceAvailable: false,
          requirementTemplateSourceAvailable: false,
          labDirectoryRowSourceAvailable: false,
          serverDraftContextSourceAvailable: false
        },
        expectedDerivation: {
          routePolicyAccepted: true,
          serverDerivedActiveAccountScopeAvailable: true,
          draftRequestBodyAccepted: true,
          casePacketAccepted: false,
          trustedLabDirectoryRowAccepted: false,
          routingDecisionDerived: false,
          packetReviewDerived: false,
          verifiedLabLookupDerived: false,
          serverDraftContextDerived: false
        },
        expectedReasons: [
          "invalid_requirement_template",
          "preparation_input_facts_not_available",
          "draft_write_forbidden"
        ]
      },
      {
        name: "retriever returns null",
        result: null,
        expectedSourceAvailability: {
          casePacketSourceAvailable: false,
          requirementTemplateSourceAvailable: false,
          labDirectoryRowSourceAvailable: false,
          serverDraftContextSourceAvailable: false
        },
        expectedDerivation: {
          routePolicyAccepted: true,
          serverDerivedActiveAccountScopeAvailable: true,
          draftRequestBodyAccepted: true,
          casePacketAccepted: false,
          trustedLabDirectoryRowAccepted: false,
          routingDecisionDerived: false,
          packetReviewDerived: false,
          verifiedLabLookupDerived: false,
          serverDraftContextDerived: false
        },
        expectedReasons: [
          "invalid_requirement_template",
          "preparation_input_facts_not_available",
          "draft_write_forbidden"
        ]
      },
      {
        name: "missing lab directory row",
        result: { ...defaultSyntheticDraftSourceFacts(), labDirectoryRow: null },
        expectedSourceAvailability: {
          casePacketSourceAvailable: true,
          requirementTemplateSourceAvailable: true,
          labDirectoryRowSourceAvailable: false,
          serverDraftContextSourceAvailable: true
        },
        expectedDerivation: {
          routePolicyAccepted: true,
          serverDerivedActiveAccountScopeAvailable: true,
          draftRequestBodyAccepted: true,
          casePacketAccepted: true,
          trustedLabDirectoryRowAccepted: false,
          routingDecisionDerived: false,
          packetReviewDerived: false,
          verifiedLabLookupDerived: false,
          serverDraftContextDerived: false
        },
        expectedReasons: [
          "invalid_lab_directory_row",
          "preparation_input_facts_not_available",
          "draft_write_forbidden"
        ]
      },
      {
        name: "missing server draft context",
        result: { ...defaultSyntheticDraftSourceFacts(), serverDraftContext: null },
        expectedSourceAvailability: {
          casePacketSourceAvailable: true,
          requirementTemplateSourceAvailable: true,
          labDirectoryRowSourceAvailable: true,
          serverDraftContextSourceAvailable: false
        },
        expectedDerivation: {
          routePolicyAccepted: true,
          serverDerivedActiveAccountScopeAvailable: true,
          draftRequestBodyAccepted: true,
          casePacketAccepted: true,
          trustedLabDirectoryRowAccepted: true,
          routingDecisionDerived: false,
          packetReviewDerived: false,
          verifiedLabLookupDerived: false,
          serverDraftContextDerived: false
        },
        expectedReasons: [
          "server_draft_context_required",
          "preparation_input_facts_not_available",
          "draft_write_forbidden"
        ]
      },
      {
        name: "lab row belongs to another source account",
        result: {
          ...defaultSyntheticDraftSourceFacts(),
          labDirectoryRow: buildSyntheticVerifiedCaseProofLabRow({
            id: validRequestBodiesByOperation.create_draft.targetLabDirectoryEntryId,
            created_by_account_id: "acct-synthetic-foreign-office",
            linked_caseproof_account_id: "acct-synthetic-caseproof-lab"
          })
        },
        expectedSourceAvailability: {
          casePacketSourceAvailable: true,
          requirementTemplateSourceAvailable: true,
          labDirectoryRowSourceAvailable: true,
          serverDraftContextSourceAvailable: true
        },
        expectedDerivation: {
          routePolicyAccepted: true,
          serverDerivedActiveAccountScopeAvailable: true,
          draftRequestBodyAccepted: true,
          casePacketAccepted: true,
          trustedLabDirectoryRowAccepted: false,
          routingDecisionDerived: false,
          packetReviewDerived: false,
          verifiedLabLookupDerived: false,
          serverDraftContextDerived: false
        },
        expectedReasons: [
          "lab_directory_scope_mismatch",
          "preparation_input_facts_not_available",
          "draft_write_forbidden"
        ]
      },
      {
        name: "server context echoes raw idempotency key instead of digest",
        result: {
          ...defaultSyntheticDraftSourceFacts(),
          serverDraftContext: {
            ...defaultSyntheticDraftSourceFacts().serverDraftContext,
            idempotencyKeyDigest: validRequestBodiesByOperation.create_draft.idempotencyKey
          }
        },
        expectedSourceAvailability: {
          casePacketSourceAvailable: true,
          requirementTemplateSourceAvailable: true,
          labDirectoryRowSourceAvailable: true,
          serverDraftContextSourceAvailable: true
        },
        expectedDerivation: {
          routePolicyAccepted: true,
          serverDerivedActiveAccountScopeAvailable: true,
          draftRequestBodyAccepted: true,
          casePacketAccepted: true,
          trustedLabDirectoryRowAccepted: true,
          routingDecisionDerived: false,
          packetReviewDerived: false,
          verifiedLabLookupDerived: false,
          serverDraftContextDerived: false
        },
        expectedReasons: [
          "idempotency_digest_required",
          "preparation_input_facts_not_available",
          "draft_write_forbidden"
        ]
      }
    ];

    for (const sourceFailure of sourceFailures) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore();
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        sourceFailure.result
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by CaseProof source containment proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: "POST",
          url: "/v1/caseproof/external-exchange/drafts",
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify(validRequestBodyForOperation("create_draft"))
        });

        expect(response.statusCode, sourceFailure.name).toBe(200);
        const body = response.json() as {
          policy: Record<string, unknown>;
          requestBodySchema: Record<string, unknown>;
          draftServerFactDerivation?: Record<string, unknown>;
          draftServerFacts?: Record<string, unknown>;
          draftPreparation?: Record<string, unknown>;
          draftPreflight?: Record<string, unknown>;
        };
        expectExactObjectKeys(body, [
          "draftAssembly",
          "draftPreparation",
          "draftPreparationHandoff",
          "draftPreflight",
          "draftServerFactDerivation",
          "draftServerFactSources",
          "draftServerFacts",
          "draftServerFactsReadiness",
          "draftWriteReadiness",
          "policy",
          "requestBodySchema"
        ]);
        expectExactObjectKeys(
          body.draftServerFactDerivation ?? {},
          exactDraftServerFactDerivationResponseKeys
        );
        expect(body.draftServerFactDerivation, sourceFailure.name).toMatchObject({
          status: "blocked",
          sourceRetrievalAllowed: true,
          ...sourceFailure.expectedSourceAvailability,
          ...sourceFailure.expectedDerivation,
          serverFactsInputReady: false,
          serverFactsContractCallAllowed: false,
          routeConsumerAllowed: false,
          preparationInputReady: false,
          purePreparationContractCallAllowed: false,
          preparedDraftPreflightAvailable: false,
          preparedDraftStoreCallAllowed: false,
          metadataOnlySourceDerivation: true,
          rawIdempotencyKeyIncluded: false,
          draftWritePersistenceAllowed: false,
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
          requiredControls: [],
          reasonCodes: sourceFailure.expectedReasons
        });
        expect(body.draftServerFacts).toMatchObject({
          status: "blocked",
          draftServerFactsAllowed: false,
          preparationInputFactsAvailable: false,
          purePreparationContractCallAllowed: false,
          preparedDraftPreflightAvailable: false,
          preparedDraftStoreCallAllowed: false,
          rawIdempotencyKeyIncluded: false,
          draftWritePersistenceAllowed: false,
          writesAllowed: false
        });
        expectExactObjectKeys(body.draftPreparation ?? {}, exactDraftPreparationResponseKeys);
        expect(body.draftPreparation).toMatchObject({
          status: "blocked",
          draftPreparationCandidateAllowed: false,
          metadataOnlyCandidate: true,
          rawIdempotencyKeyIncluded: false,
          draftWritePersistenceAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          writesAllowed: false
        });
        expectExactObjectKeys(body.draftPreflight ?? {}, exactDraftPreflightResponseKeys);
        expect(body.draftPreflight).toMatchObject({
          status: "blocked",
          preparedDraftPreflightAllowed: false,
          newPreparedDraftCandidateAllowed: false,
          idempotentExistingDraftAllowed: false,
          metadataOnlyPreflight: true,
          rawIdempotencyKeyIncluded: false,
          draftWritePersistenceAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          writesAllowed: false
        });
        expect(body).not.toHaveProperty("draftWrite");
        expectNoRequestBodyIdentifierEcho(response.body);
        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectOnlyDraftDetailLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectNoTerminalDraftWrites(draftStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, ["create_draft"]);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("passes only sanitized metadata inputs to the source retriever", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore();
    const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
      new Error("synthetic source retriever input boundary stop")
    ]);
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof source input boundary proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore,
      caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
      fetchFn
    });

    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/caseproof/external-exchange/drafts",
        headers: {
          ...operatorHeaders,
          "content-type": "application/json",
          "x-synthetic-boundary-header": "must-not-reach-source-retriever"
        },
        payload: JSON.stringify(validRequestBodyForOperation("create_draft"))
      });

      expect(response.statusCode).toBe(200);
      const body = response.json() as {
        draftServerFactDerivation?: Record<string, unknown>;
      };
      expect(body.draftServerFactDerivation).toMatchObject({
        status: "blocked",
        sourceRetrievalAllowed: true,
        casePacketSourceAvailable: false,
        requirementTemplateSourceAvailable: false,
        labDirectoryRowSourceAvailable: false,
        serverDraftContextSourceAvailable: false,
        routingDecisionDerived: false,
        serverFactsInputReady: false,
        preparedDraftStoreCallAllowed: false,
        draftWritePersistenceAllowed: false,
        writesAllowed: false,
        reasonCodes: [
          "invalid_requirement_template",
          "preparation_input_facts_not_available",
          "draft_write_forbidden"
        ]
      });
      expect(body).not.toHaveProperty("draftWrite");

      expectOnlyDraftSourceRetrievals(draftSourceRetriever, ["create_draft"]);
      const [sourceInput] = draftSourceRetriever.calls;
      expectExactObjectKeys(sourceInput as unknown as Record<string, unknown>, [
        "activeAccountScope",
        "draftRequestBody",
        "requestBodySchemaResult",
        "routePolicy"
      ]);
      for (const forbiddenKey of [
        "request",
        "reply",
        "headers",
        "raw",
        "params",
        "query",
        "accountStore",
        "labDirectoryStore",
        "draftStore",
        "terminalDraftStore",
        "fetchFn",
        "sourceRetriever",
        "createPreparedDraftIfAbsent",
        "transitionPreparedDraftToTerminalState"
      ]) {
        expect(sourceInput).not.toHaveProperty(forbiddenKey);
      }
      expect(JSON.stringify(sourceInput)).not.toContain("must-not-reach-source-retriever");
      expect(JSON.stringify(sourceInput)).not.toContain("x-synthetic-boundary-header");
      expectExactObjectKeys(sourceInput.routePolicy as unknown as Record<string, unknown>, exactPolicyResponseKeys);
      expect(sourceInput.routePolicy).toMatchObject({
        status: "allowed_metadata_only",
        httpStatus: 200,
        operation: "create_draft",
        method: "POST",
        routeTemplate: "/v1/caseproof/external-exchange/drafts",
        bodyClass: "metadata_only_draft_request",
        routePolicyAllowed: true,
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
        productionPhiEntryAllowed: false
      });
      expectExactObjectKeys(sourceInput.activeAccountScope as unknown as Record<string, unknown>, [
        "accountId",
        "accountKind",
        "membershipRole",
        "userId"
      ]);
      expect(sourceInput.activeAccountScope).toEqual({
        accountId: activeAccountId,
        accountKind: "demo",
        userId: actorUserId,
        membershipRole: "operator"
      });
      expectExactObjectKeys(sourceInput.requestBodySchemaResult as unknown as Record<string, unknown>, [
        "attachmentStorageAllowed",
        "bodyClass",
        "draftPersistenceAllowed",
        "featureFlagEnablementAllowed",
        "labAcceptanceWriteAllowed",
        "labExchangeAllowed",
        "productionPhiEntryAllowed",
        "publicLinkAllowed",
        "reasonCodes",
        "requestBodySchemaAllowed",
        "requiredControls",
        "routeBodyParsingAllowed",
        "routeEnablementAllowed",
        "schemaVersion",
        "sendDispatchAllowed",
        "status",
        "statusEventWriteAllowed",
        "writesAllowed",
        "aiRuntimeAllowed"
      ]);
      expect(sourceInput.requestBodySchemaResult).toMatchObject({
        status: "schema_allowed_metadata_only",
        schemaVersion: "caseproof.externalExchangeDraftRequest.v1",
        bodyClass: "metadata_only_draft_request",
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
        productionPhiEntryAllowed: false
      });
      expect(sourceInput.draftRequestBody).toEqual(validRequestBodyForOperation("create_draft"));
      expectExactObjectKeys(sourceInput.draftRequestBody as Record<string, unknown>, [
        "actionClass",
        "clientDisplayVersion",
        "deliveryChannel",
        "idempotencyKey",
        "packetReviewVersion",
        "reviewedPacketId",
        "routingDecisionId",
        "routingDecisionVersion",
        "schemaVersion",
        "staffIntent",
        "targetLabDirectoryEntryId"
      ]);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftDigestLookups(draftStore, []);
      expectOnlyDraftListLookups(draftStore, []);
      expectOnlyDraftDetailLookups(draftStore, []);
      expectNoDraftStoreWrites(draftStore);
      expectNoTerminalDraftWrites(draftStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("returns sanitized enabled parser-proof results for valid POST bodies after auth and account scope", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore();
    const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof external exchange parser proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore,
      caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
      fetchFn
    });

    try {
      for (const candidate of postCandidateRoutes) {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify(validRequestBodyForOperation(candidate.operation))
        });

        expect(response.statusCode, candidate.url).toBe(200);
        const body = response.json() as {
          policy: Record<string, unknown>;
          requestBodySchema: Record<string, unknown>;
          draftWriteReadiness?: Record<string, unknown>;
          draftPreparationHandoff?: Record<string, unknown>;
          draftAssembly?: Record<string, unknown>;
          draftServerFactsReadiness?: Record<string, unknown>;
          draftServerFactSources?: Record<string, unknown>;
          draftServerFactDerivation?: Record<string, unknown>;
          draftServerFacts?: Record<string, unknown>;
          draftPreparation?: Record<string, unknown>;
          draftPreflight?: Record<string, unknown>;
          draftWrite?: Record<string, unknown>;
          terminalTransitionReadiness?: Record<string, unknown>;
          terminalTransition?: Record<string, unknown>;
        };
        expectExactObjectKeys(
          body,
          candidate.operation === "create_draft"
            ? [
                "draftAssembly",
                "draftPreparation",
                "draftPreparationHandoff",
                "draftPreflight",
                "draftServerFactDerivation",
                "draftServerFactSources",
                "draftServerFacts",
                "draftServerFactsReadiness",
                "draftWrite",
                "draftWriteReadiness",
                "policy",
                "requestBodySchema"
              ]
            : ["policy", "requestBodySchema", "terminalTransitionReadiness", "terminalTransition"]
        );
        expectExactObjectKeys(body.policy, exactPolicyResponseKeys);
        expectExactObjectKeys(body.requestBodySchema, exactSanitizedRequestBodySchemaResponseKeys);
        expect(body).toMatchObject({
          policy: {
            status: "allowed_metadata_only",
            httpStatus: 200,
            operation: candidate.operation,
            method: candidate.method,
            routeTemplate: candidate.routeTemplate,
            bodyClass: candidate.bodyClass,
            requiredRole: "operator_or_stricter",
            routePolicyAllowed: true,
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
            productionPhiEntryAllowed: false
          },
          requestBodySchema: {
            status: "schema_allowed_metadata_only",
            bodyClass: candidate.bodyClass,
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
            productionPhiEntryAllowed: false
          }
        });
        if (candidate.operation === "create_draft") {
          expect(body.draftWriteReadiness).toBeDefined();
          expectExactObjectKeys(body.draftWriteReadiness ?? {}, exactDraftWriteReadinessResponseKeys);
          expect(body.draftWriteReadiness).toMatchObject({
            status: "server_context_required",
            requiredRole: "operator_or_stricter",
            draftWriteReadinessAllowed: true,
            serverDerivedDraftContextComplete: false,
            preparedDraftCandidateAvailable: false,
            preparedDraftPreflightAvailable: false,
            preparedDraftStoreCallAllowed: false,
            metadataOnlyReadiness: true,
            rawIdempotencyKeyIncluded: false,
            draftWritePersistenceAllowed: false,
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftWriteReadiness?.requiredControls).toContain("server_derived_draft_context_required");
          expect(body.draftWriteReadiness?.requiredControls).toContain("store_write_not_called_by_route");
          expect(body.draftWriteReadiness?.reasonCodes).toContain("store_write_not_called");
          expect(body.draftWriteReadiness?.reasonCodes).toContain("draft_write_forbidden");
          expect(body.draftPreparationHandoff).toBeDefined();
          expectExactObjectKeys(body.draftPreparationHandoff ?? {}, exactDraftPreparationHandoffResponseKeys);
          expect(body.draftPreparationHandoff).toMatchObject({
            status: "server_handoff_ready",
            requiredRole: "operator_or_stricter",
            draftPreparationHandoffAllowed: true,
            serverDerivedActiveAccountScopeAvailable: true,
            draftRequestBodyAccepted: true,
            exchangeSendContractResultAvailable: false,
            serverDraftContextAvailable: false,
            preparationCandidateAvailable: false,
            preparedDraftPreflightAvailable: false,
            preparedDraftStoreCallAllowed: false,
            metadataOnlyHandoff: true,
            rawIdempotencyKeyIncluded: false,
            draftWritePersistenceAllowed: false,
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftPreparationHandoff?.requiredControls).toContain(
            "server_derived_active_account_scope_required"
          );
          expect(body.draftPreparationHandoff?.requiredControls).toContain(
            "pure_preparation_contract_not_called_by_route"
          );
          expect(body.draftPreparationHandoff?.requiredControls).toContain(
            "prepared_draft_preflight_not_called_by_route"
          );
          expect(body.draftPreparationHandoff?.requiredControls).toContain("store_write_not_called_by_route");
          expect(body.draftPreparationHandoff?.reasonCodes).toContain("server_draft_context_required");
          expect(body.draftPreparationHandoff?.reasonCodes).toContain("preparation_candidate_not_available");
          expect(body.draftPreparationHandoff?.reasonCodes).toContain(
            "prepared_draft_preflight_not_available"
          );
          expect(body.draftPreparationHandoff?.reasonCodes).toContain("draft_write_forbidden");
          expect(body.draftAssembly).toBeDefined();
          expectExactObjectKeys(body.draftAssembly ?? {}, exactDraftAssemblyResponseKeys);
          expect(body.draftAssembly).toMatchObject({
            status: "preparation_input_ready",
            requiredRole: "operator_or_stricter",
            draftAssemblyAllowed: true,
            serverDerivedActiveAccountScopeAvailable: true,
            draftRequestBodyAccepted: true,
            exchangeSendContractResultAvailable: true,
            serverDraftContextAvailable: true,
            preparationInputReady: true,
            purePreparationContractCallAllowed: false,
            preparedDraftPreflightAvailable: false,
            preparedDraftStoreCallAllowed: false,
            metadataOnlyAssembly: true,
            rawIdempotencyKeyIncluded: false,
            draftWritePersistenceAllowed: false,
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftAssembly?.requiredControls).toContain(
            "external_exchange_send_contract_result_required"
          );
          expect(body.draftAssembly?.requiredControls).toContain("server_draft_context_required");
          expect(body.draftAssembly?.requiredControls).toContain("pure_preparation_contract_not_called_by_route");
          expect(body.draftAssembly?.requiredControls).toContain("store_write_not_called_by_route");
          expect(body.draftAssembly?.reasonCodes).toContain("preparation_input_ready");
          expect(body.draftAssembly?.reasonCodes).toContain("pure_preparation_contract_not_called");
          expect(body.draftAssembly?.reasonCodes).toContain("draft_write_forbidden");
          expect(body.draftServerFactsReadiness).toBeDefined();
          expectExactObjectKeys(body.draftServerFactsReadiness ?? {}, exactDraftServerFactsReadinessResponseKeys);
          expect(body.draftServerFactsReadiness).toMatchObject({
            status: "server_facts_sources_required",
            requiredRole: "operator_or_stricter",
            draftServerFactsReadinessAllowed: true,
            serverDerivedActiveAccountScopeAvailable: true,
            draftRequestBodyAccepted: true,
            requiredServerFactSources: [
              "server_routing_decision",
              "packet_review",
              "verified_lab_lookup",
              "server_draft_context"
            ],
            serverRoutingDecisionAvailable: false,
            packetReviewAvailable: false,
            verifiedLabLookupAvailable: false,
            serverDraftContextAvailable: false,
            exchangeSendContractResultAvailable: false,
            serverFactsContractCallAllowed: false,
            preparationInputReady: false,
            purePreparationContractCallAllowed: false,
            preparedDraftPreflightAvailable: false,
            preparedDraftStoreCallAllowed: false,
            metadataOnlyReadiness: true,
            rawIdempotencyKeyIncluded: false,
            draftWritePersistenceAllowed: false,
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftServerFactsReadiness?.requiredControls).toContain(
            "server_routing_decision_required"
          );
          expect(body.draftServerFactsReadiness?.requiredControls).toContain("packet_review_required");
          expect(body.draftServerFactsReadiness?.requiredControls).toContain("verified_lab_lookup_required");
          expect(body.draftServerFactsReadiness?.requiredControls).toContain("server_draft_context_required");
          expect(body.draftServerFactsReadiness?.requiredControls).toContain(
            "draft_server_facts_contract_not_called_by_route"
          );
          expect(body.draftServerFactsReadiness?.requiredControls).toContain("store_write_not_called_by_route");
          expect(body.draftServerFactsReadiness?.reasonCodes).toContain(
            "server_routing_decision_source_required"
          );
          expect(body.draftServerFactsReadiness?.reasonCodes).toContain("packet_review_source_required");
          expect(body.draftServerFactsReadiness?.reasonCodes).toContain("verified_lab_lookup_source_required");
          expect(body.draftServerFactsReadiness?.reasonCodes).toContain("server_draft_context_source_required");
          expect(body.draftServerFactsReadiness?.reasonCodes).toContain(
            "draft_server_facts_contract_not_called"
          );
          expect(body.draftServerFactsReadiness?.reasonCodes).toContain("preparation_input_not_ready");
          expect(body.draftServerFactsReadiness?.reasonCodes).toContain("draft_write_forbidden");
          expect(body.draftServerFactSources).toBeDefined();
          expectExactObjectKeys(body.draftServerFactSources ?? {}, exactDraftServerFactSourcesResponseKeys);
          expect(body.draftServerFactSources).toMatchObject({
            status: "server_fact_sources_planned",
            requiredRole: "operator_or_stricter",
            serverFactSourceDerivationAllowed: true,
            serverDerivedActiveAccountScopeAvailable: true,
            draftRequestBodyAccepted: true,
            backendOwnedSourceDerivationsPlanned: true,
            clientProvidedSourceFactsAccepted: false,
            serverRoutingDecisionAvailable: false,
            packetReviewAvailable: false,
            verifiedLabLookupAvailable: false,
            serverDraftContextAvailable: false,
            exchangeSendContractResultAvailable: false,
            serverFactsContractCallAllowed: false,
            routeConsumerAllowed: false,
            preparationInputReady: false,
            purePreparationContractCallAllowed: false,
            preparedDraftPreflightAvailable: false,
            preparedDraftStoreCallAllowed: false,
            metadataOnlySourcePlan: true,
            rawIdempotencyKeyIncluded: false,
            draftWritePersistenceAllowed: false,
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftServerFactSources?.sourceDerivations).toHaveLength(4);
          for (const sourceDerivation of body.draftServerFactSources?.sourceDerivations as Record<string, unknown>[]) {
            expectExactObjectKeys(sourceDerivation, exactDraftServerFactSourcePlanKeys);
            expect(sourceDerivation).toMatchObject({
              backendOwned: true,
              clientProvided: false,
              currentRouteAvailable: false,
              routeConsumerAllowed: false,
              runtimeLookupAllowed: false,
              writeAllowed: false,
              phiIncluded: false
            });
          }
          expect(body.draftServerFactSources?.sourceDerivations).toEqual([
            expect.objectContaining({
              source: "server_routing_decision",
              derivation: "decide_caseproof_routing"
            }),
            expect.objectContaining({
              source: "packet_review",
              derivation: "review_case_packet_with_template"
            }),
            expect.objectContaining({
              source: "verified_lab_lookup",
              derivation: "read_only_verified_lab_directory_lookup"
            }),
            expect.objectContaining({
              source: "server_draft_context",
              derivation: "server_generated_draft_context"
            })
          ]);
          expect(body.draftServerFactSources?.requiredControls).toContain(
            "backend_owned_fact_sources_required"
          );
          expect(body.draftServerFactSources?.requiredControls).toContain("route_consumer_not_enabled");
          expect(body.draftServerFactSources?.requiredControls).toContain(
            "draft_server_facts_contract_not_called"
          );
          expect(body.draftServerFactSources?.requiredControls).toContain("store_write_not_called");
          expect(body.draftServerFactSources?.reasonCodes).toContain(
            "server_routing_decision_derivation_planned"
          );
          expect(body.draftServerFactSources?.reasonCodes).toContain("packet_review_derivation_planned");
          expect(body.draftServerFactSources?.reasonCodes).toContain("verified_lab_lookup_derivation_planned");
          expect(body.draftServerFactSources?.reasonCodes).toContain("server_draft_context_derivation_planned");
          expect(body.draftServerFactSources?.reasonCodes).toContain("source_facts_not_available");
          expect(body.draftServerFactSources?.reasonCodes).toContain(
            "draft_server_facts_contract_not_called"
          );
          expect(body.draftServerFactSources?.reasonCodes).toContain("preparation_input_not_ready");
          expect(body.draftServerFactSources?.reasonCodes).toContain("draft_write_forbidden");
          expect(body.draftServerFactDerivation).toBeDefined();
          expectExactObjectKeys(
            body.draftServerFactDerivation ?? {},
            exactDraftServerFactDerivationResponseKeys
          );
          expect(body.draftServerFactDerivation).toMatchObject({
            status: "server_fact_sources_derived",
            requiredRole: "operator_or_stricter",
            sourceRetrievalAllowed: true,
            routePolicyAccepted: true,
            serverDerivedActiveAccountScopeAvailable: true,
            draftRequestBodyAccepted: true,
            casePacketSourceAvailable: true,
            requirementTemplateSourceAvailable: true,
            labDirectoryRowSourceAvailable: true,
            serverDraftContextSourceAvailable: true,
            casePacketAccepted: true,
            trustedLabDirectoryRowAccepted: true,
            routingDecisionDerived: true,
            packetReviewDerived: true,
            verifiedLabLookupDerived: true,
            serverDraftContextDerived: true,
            serverFactsInputReady: true,
            serverFactsContractCallAllowed: false,
            routeConsumerAllowed: false,
            preparationInputReady: false,
            purePreparationContractCallAllowed: false,
            preparedDraftPreflightAvailable: false,
            preparedDraftStoreCallAllowed: false,
            metadataOnlySourceDerivation: true,
            rawIdempotencyKeyIncluded: false,
            draftWritePersistenceAllowed: false,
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftServerFactDerivation?.requiredControls).toEqual([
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
          expect(body.draftServerFactDerivation?.reasonCodes).toEqual(
            expect.arrayContaining([
              "routing_decision_derived",
              "packet_review_derived",
              "verified_lab_lookup_derived",
              "server_draft_context_derived",
              "server_facts_input_ready",
              "server_facts_contract_not_called",
              "route_consumer_not_enabled",
              "pure_preparation_contract_not_called",
              "prepared_draft_preflight_not_available",
              "store_write_not_called",
              "metadata_only_source_derivation",
              "raw_idempotency_key_forbidden",
              "draft_write_forbidden",
              "writes_forbidden",
              "production_phi_entry_not_allowed"
            ])
          );
          expect(body.draftServerFacts).toBeDefined();
          expectExactObjectKeys(body.draftServerFacts ?? {}, exactDraftServerFactsResponseKeys);
          expect(body.draftServerFacts).toMatchObject({
            status: "server_facts_ready",
            requiredRole: "operator_or_stricter",
            draftServerFactsAllowed: true,
            routePolicyAccepted: true,
            serverDerivedActiveAccountScopeAvailable: true,
            draftRequestBodyAccepted: true,
            exchangeSendContractResultAvailable: true,
            serverDraftContextAvailable: true,
            preparationInputFactsAvailable: true,
            purePreparationContractCallAllowed: false,
            preparedDraftPreflightAvailable: false,
            preparedDraftStoreCallAllowed: false,
            metadataOnlyServerFacts: true,
            rawIdempotencyKeyIncluded: false,
            draftWritePersistenceAllowed: false,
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftServerFacts?.requiredControls).toContain("external_exchange_send_contract_required");
          expect(body.draftServerFacts?.requiredControls).toContain("server_derived_draft_context_required");
          expect(body.draftServerFacts?.requiredControls).toContain("store_write_not_called");
          expect(body.draftServerFacts?.reasonCodes).toEqual(
            expect.arrayContaining([
              "server_facts_ready",
              "pure_preparation_contract_not_called",
              "prepared_draft_preflight_not_available",
              "store_write_not_called",
              "metadata_only_server_facts",
              "raw_idempotency_key_forbidden",
              "draft_write_forbidden",
              "writes_forbidden",
              "production_phi_entry_not_allowed"
            ])
          );
          expect(body.draftServerFacts).not.toHaveProperty("exchangeSendContractResult");
          expect(body.draftServerFacts).not.toHaveProperty("serverDraftContext");
          expect(body.draftPreparation).toBeDefined();
          expectExactObjectKeys(body.draftPreparation ?? {}, exactDraftPreparationResponseKeys);
          expect(body.draftPreparation).toMatchObject({
            status: "eligible_prepared_draft_candidate",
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftPreparation?.requiredControls).toEqual([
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
          ]);
          expect(body.draftPreparation?.reasonCodes).toEqual(
            expect.arrayContaining([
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
            ])
          );
          expect(body.draftPreparation).not.toHaveProperty("candidate");
          expect(body.draftPreflight).toBeDefined();
          expectExactObjectKeys(body.draftPreflight ?? {}, exactDraftPreflightResponseKeys);
          expect(body.draftPreflight).toMatchObject({
            status: "eligible_new_prepared_draft_candidate",
            requiredRole: "operator_or_stricter",
            preparedDraftPreflightAllowed: true,
            newPreparedDraftCandidateAllowed: true,
            idempotentExistingDraftAllowed: false,
            metadataOnlyPreflight: true,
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
            productionPhiEntryAllowed: false
          });
          expect(body.draftPreflight?.requiredControls).toEqual([
            "pure_preparation_candidate_required",
            "existing_idempotency_digest_lookup_required",
            "metadata_equivalence_required",
            "fail_closed_on_duplicate_or_ambiguous_prepared_drafts",
            "transaction_or_unique_partial_index_required_before_runtime_write",
            "metadata_only_preflight",
            "no_autosend",
            "disabled_by_default"
          ]);
          expect(body.draftPreflight?.reasonCodes).toEqual(
            expect.arrayContaining([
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
            ])
          );
          expect(body.draftPreflight).not.toHaveProperty("newDraftCandidate");
          expect(body.draftPreflight).not.toHaveProperty("existingPreparedDraft");
          expect(body.draftWrite).toBeDefined();
          expectExactObjectKeys(body.draftWrite ?? {}, exactDraftWriteResponseKeys);
          expect(body.draftWrite).toMatchObject({
            status: "created",
            requiredRole: "operator_or_stricter",
            preparedDraftStoreCallAllowed: true,
            preparedDraftStoreCallAttempted: true,
            preparedDraftWriteCreated: true,
            idempotentExistingDraft: false,
            metadataOnlyPreparedDraftWrite: true,
            draftPayloadReturned: false,
            rawIdempotencyKeyIncluded: false,
            sendDispatchAllowed: false,
            labExchangeAllowed: false,
            statusEventWriteAllowed: false,
            labAcceptanceWriteAllowed: false,
            publicLinkAllowed: false,
            attachmentStorageAllowed: false,
            aiRuntimeAllowed: false,
            productionPhiEntryAllowed: false,
            routeEnablementAllowed: false,
            featureFlagEnablementAllowed: false
          });
          expect(body.draftWrite?.requiredControls).toEqual([
            "prepared_draft_preflight_required",
            "create_prepared_draft_if_absent_store_call",
            "metadata_only_prepared_row",
            "draft_payload_omitted",
            "no_autosend",
            "disabled_by_default"
          ]);
          expect(body.draftWrite?.reasonCodes).toEqual(
            expect.arrayContaining([
              "prepared_draft_store_write_created",
              "metadata_only_prepared_draft_write",
              "draft_payload_omitted",
              "raw_idempotency_key_forbidden",
              "send_dispatch_forbidden",
              "lab_exchange_forbidden",
              "status_event_write_forbidden",
              "lab_acceptance_write_forbidden",
              "public_link_forbidden",
              "attachment_storage_forbidden",
              "ai_runtime_forbidden",
              "production_phi_entry_not_allowed"
            ])
          );
          expect(body.draftWrite).not.toHaveProperty("draft");
          expect(body.draftWrite).not.toHaveProperty("draftId");
          expect(response.body).not.toContain(preparedDraftIdempotencyDigest);
        } else {
          expect(body.terminalTransitionReadiness).toBeDefined();
          expectExactObjectKeys(
            body.terminalTransitionReadiness ?? {},
            exactTerminalTransitionReadinessResponseKeys
          );
          expect(body.terminalTransitionReadiness).toMatchObject({
            status: "prepared_draft_read_required",
            requiredRole: "operator_or_stricter",
            requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
            terminalTransitionReadinessAllowed: true,
            preparedDraftReadAvailable: false,
            terminalTransitionContractCallAllowed: false,
            terminalTransitionStoreCallAllowed: false,
            terminalTransitionWriteAllowed: false,
            metadataOnlyReadiness: true,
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
            productionPhiEntryAllowed: false
          });
          expect(body.terminalTransitionReadiness?.requiredControls).toEqual([
            "route_policy_required",
            "request_body_schema_required",
            "existing_prepared_draft_read_required",
            "pure_terminal_transition_contract_required",
            "terminal_transition_store_write_not_called_by_route",
            "metadata_only_readiness",
            "no_autosend",
            "disabled_by_default"
          ]);
          expect(body.terminalTransitionReadiness?.reasonCodes).toEqual(
            expect.arrayContaining([
              "prepared_draft_read_required",
              "terminal_transition_contract_not_called",
              "terminal_transition_store_write_not_called",
              "metadata_only_terminal_transition_readiness",
              "terminal_transition_write_forbidden",
              "draft_write_forbidden",
              "send_dispatch_forbidden",
              "lab_exchange_forbidden",
              "status_event_write_forbidden",
              "lab_acceptance_write_forbidden",
              "writes_forbidden",
              "public_link_forbidden",
              "attachment_storage_forbidden",
              "ai_runtime_forbidden",
              "production_phi_entry_not_allowed"
            ])
          );
          expect(body.terminalTransition).toBeDefined();
          expectExactObjectKeys(body.terminalTransition ?? {}, exactTerminalTransitionResponseKeys);
          expect(body.terminalTransition).toMatchObject({
            status: "not_found_or_ambiguous",
            requiredRole: "operator_or_stricter",
            requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
            terminalTransitionContractCallAllowed: true,
            terminalTransitionCandidateAllowed: false,
            terminalTransitionStoreCallAllowed: false,
            terminalTransitionWriteAllowed: false,
            metadataOnlyTransition: true,
            transitionPayloadReturned: false,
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
            productionPhiEntryAllowed: false
          });
          expect(body.terminalTransition?.reasonCodes).toEqual(["draft_not_found_or_ambiguous"]);
          expect(body.terminalTransition).not.toHaveProperty("transition");
          expect(body.terminalTransition).not.toHaveProperty("draftId");
          expect(body.terminalTransition).not.toHaveProperty("idempotencyKeyDigest");
          expect(body).not.toHaveProperty("draftWriteReadiness");
          expect(body).not.toHaveProperty("draftPreparationHandoff");
          expect(body).not.toHaveProperty("draftAssembly");
          expect(body).not.toHaveProperty("draftServerFactsReadiness");
          expect(body).not.toHaveProperty("draftServerFactSources");
          expect(body).not.toHaveProperty("draftServerFactDerivation");
          expect(body).not.toHaveProperty("draftServerFacts");
          expect(body).not.toHaveProperty("draftPreparation");
          expect(body).not.toHaveProperty("draftPreflight");
          expect(body).not.toHaveProperty("draftWrite");
        }
        expect(body.requestBodySchema.requiredControls).toContain("route_body_parser_separate");
        expect(body.requestBodySchema.reasonCodes).toContain("metadata_only_schema_allowed");
        expect(response.body).not.toContain("acct-synthetic-doctor-office");
        expect(response.body).not.toContain(actorUserId);
        expectNoRequestBodyIdentifierEcho(response.body);
      }

      expectOnlyListMembershipLookups(accountStore, postCandidateRoutes.map(() => actorUserId));
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftDetailLookups(draftStore, [
        [activeAccountId, "draft:synthetic"],
        [activeAccountId, "draft:synthetic"]
      ]);
      expectOnlyDraftDigestLookups(draftStore, [[activeAccountId, preparedDraftIdempotencyDigest]]);
      expectOnlyDraftListLookups(draftStore, []);
      expectOnlyDraftWritesAndNoTerminalDraftWrites(draftStore, [activeAccountId]);
      expectOnlyDraftSourceRetrievals(draftSourceRetriever, ["create_draft"]);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("writes terminal confirm and cancel transitions as sanitized metadata without returning draft data", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore([
      draftRecord({ id: "draft:synthetic" }),
      draftRecord({ id: "draft:synthetic" })
    ]);
    const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
      new Error("successful terminal write proof must not call source retriever")
    ]);
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by successful terminal write proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore,
      caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
      fetchFn
    });
    const terminalRoutes = postCandidateRoutes.filter(
      (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
    );

    try {
      for (const candidate of terminalRoutes) {
        const payload = {
          ...validRequestBodyForOperation(candidate.operation),
          draftVersion: later
        };
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify(payload)
        });

        expect(response.statusCode, candidate.url).toBe(200);
        const body = response.json() as {
          policy: Record<string, unknown>;
          requestBodySchema: Record<string, unknown>;
          terminalTransitionReadiness?: Record<string, unknown>;
          terminalTransition?: Record<string, unknown>;
          terminalTransitionWrite?: Record<string, unknown>;
        };

        expectExactObjectKeys(body, [
          "policy",
          "requestBodySchema",
          "terminalTransitionReadiness",
          "terminalTransition",
          "terminalTransitionWrite"
        ]);
        expectExactObjectKeys(
          body.terminalTransitionReadiness ?? {},
          exactTerminalTransitionReadinessResponseKeys
        );
        expect(body.terminalTransitionReadiness).toMatchObject({
          status: "terminal_transition_contract_required",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionReadinessAllowed: true,
          preparedDraftReadAvailable: true,
          terminalTransitionContractCallAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          metadataOnlyReadiness: true,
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
          productionPhiEntryAllowed: false
        });
        expect(body.terminalTransitionReadiness?.reasonCodes).toEqual(
          expect.arrayContaining([
            "prepared_draft_read_available",
            "terminal_transition_contract_not_called",
            "terminal_transition_store_write_not_called",
            "terminal_transition_write_forbidden",
            "draft_write_forbidden",
            "send_dispatch_forbidden",
            "production_phi_entry_not_allowed"
          ])
        );
        expect(body.terminalTransitionReadiness?.reasonCodes).not.toContain(
          "prepared_draft_read_required"
        );
        expectExactObjectKeys(body.terminalTransition ?? {}, exactTerminalTransitionResponseKeys);
        expect(body.terminalTransition).toMatchObject({
          status: "eligible_metadata_only_terminal_transition",
          requiredRole: "operator_or_stricter",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionContractCallAllowed: true,
          terminalTransitionCandidateAllowed: true,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          metadataOnlyTransition: true,
          transitionPayloadReturned: false,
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
          productionPhiEntryAllowed: false
        });
        expect(body.terminalTransition?.reasonCodes).toEqual(
          expect.arrayContaining([
            "eligible_metadata_only_terminal_transition",
            "metadata_only_transition",
            "raw_idempotency_key_forbidden",
            "terminal_write_forbidden",
            "draft_write_forbidden",
            "send_dispatch_forbidden",
            "lab_exchange_forbidden",
            "status_event_write_forbidden",
            "lab_acceptance_write_forbidden",
            "writes_forbidden",
            "public_link_forbidden",
            "attachment_storage_forbidden",
            "ai_runtime_forbidden",
            "production_phi_entry_not_allowed"
          ])
        );
        expect(body.terminalTransition).not.toHaveProperty("transition");
        expect(body.terminalTransition).not.toHaveProperty("draftId");
        expect(body.terminalTransition).not.toHaveProperty("idempotencyKeyDigest");
        expectExactObjectKeys(
          body.terminalTransitionWrite ?? {},
          exactTerminalTransitionWriteResponseKeys
        );
        expect(body.terminalTransitionWrite).toMatchObject({
          status: "transitioned",
          requiredRole: "operator_or_stricter",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionStoreCallAllowed: true,
          terminalTransitionStoreCallAttempted: true,
          terminalTransitionWriteApplied: true,
          metadataOnlyTerminalTransitionWrite: true,
          transitionPayloadReturned: false,
          draftPayloadReturned: false,
          rawIdempotencyKeyIncluded: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false,
          routeEnablementAllowed: false,
          featureFlagEnablementAllowed: false
        });
        expect(body.terminalTransitionWrite?.reasonCodes).toEqual(
          expect.arrayContaining([
            "terminal_draft_store_write_transitioned",
            "metadata_only_terminal_draft_write",
            "transition_payload_omitted",
            "draft_payload_omitted",
            "raw_idempotency_key_forbidden",
            "send_dispatch_forbidden",
            "lab_exchange_forbidden",
            "status_event_write_forbidden",
            "lab_acceptance_write_forbidden",
            "public_link_forbidden",
            "attachment_storage_forbidden",
            "ai_runtime_forbidden",
            "production_phi_entry_not_allowed"
          ])
        );
        expect(body.terminalTransitionWrite).not.toHaveProperty("transition");
        expect(body.terminalTransitionWrite).not.toHaveProperty("draft");
        expect(body.terminalTransitionWrite).not.toHaveProperty("draftId");
        expect(body.terminalTransitionWrite).not.toHaveProperty("idempotencyKeyDigest");
        expect(body.terminalTransitionWrite).not.toHaveProperty("confirmedAt");
        expect(body.terminalTransitionWrite).not.toHaveProperty("cancelledAt");
        expect(body).not.toHaveProperty("draftRead");
        expect(body).not.toHaveProperty("draftWrite");
        expect(response.body).not.toContain("acct-synthetic-doctor-office");
        expect(response.body).not.toContain("draft:synthetic");
        expect(response.body).not.toContain("digest:synthetic-idempotency");
        expectNoRequestBodyIdentifierEcho(response.body);
      }

      expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
      expectOnlyDraftDetailLookups(draftStore, [
        [activeAccountId, "draft:synthetic"],
        [activeAccountId, "draft:synthetic"]
      ]);
      expectOnlyDraftDigestLookups(draftStore, []);
      expectOnlyDraftListLookups(draftStore, []);
      expectNoDraftStoreWrites(draftStore);
      expectOnlyTerminalDraftWrites(draftStore, [
        {
          sourceAccountId: activeAccountId,
          draftId: "draft:synthetic",
          requestedTransition: "confirm",
          toDraftState: "confirmed"
        },
        {
          sourceAccountId: activeAccountId,
          draftId: "draft:synthetic",
          requestedTransition: "cancel",
          toDraftState: "cancelled"
        }
      ]);
      const terminalWriteCandidates = draftStore.terminalWriteCandidates;
      const terminalCandidateExpectations = [
        {
          operation: "confirm_draft" as const,
          requestedTransition: "confirm",
          toDraftState: "confirmed"
        },
        {
          operation: "cancel_draft" as const,
          requestedTransition: "cancel",
          toDraftState: "cancelled"
        }
      ];
      expect(terminalWriteCandidates).toHaveLength(terminalCandidateExpectations.length);
      for (const [index, expectation] of terminalCandidateExpectations.entries()) {
        const writeCandidate = terminalWriteCandidates[index];
        expect(writeCandidate).toBeDefined();
        if (writeCandidate === undefined) {
          throw new Error("Expected terminal write candidate to be captured");
        }
        const requestBody = validRequestBodyForOperation(expectation.operation);
        expectExactObjectKeys(writeCandidate as unknown as Record<string, unknown>, [
          "sourceAccountId",
          "draftId",
          "requestedTransition",
          "toDraftState",
          "draftVersion",
          "idempotencyKeyDigest",
          "terminalAt",
          "synthetic"
        ]);
        expect(writeCandidate).toMatchObject({
          sourceAccountId: activeAccountId,
          draftId: "draft:synthetic",
          requestedTransition: expectation.requestedTransition,
          toDraftState: expectation.toDraftState,
          draftVersion: later,
          idempotencyKeyDigest: expectedIdempotencyDigest(requestBody.idempotencyKey),
          synthetic: true
        });
        expect(writeCandidate.idempotencyKeyDigest).toMatch(/^digest:/u);
        expect(writeCandidate.idempotencyKeyDigest).not.toContain("idempotency:");
        expect(writeCandidate.idempotencyKeyDigest).not.toBe(requestBody.idempotencyKey);
        expect(Number.isNaN(Date.parse(writeCandidate.terminalAt))).toBe(false);
        expect(writeCandidate.terminalAt).not.toBe(requestBody.draftVersion);
      }
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("returns sanitized blocked terminal-write metadata without returning draft data", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore(
      [draftRecord({ id: "draft:synthetic" }), draftRecord({ id: "draft:synthetic" })],
      [],
      [],
      [
        { status: "blocked", draft: null },
        { status: "blocked", draft: null }
      ]
    );
    const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
      new Error("blocked terminal write proof must not call source retriever")
    ]);
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by blocked terminal write proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      caseProofExternalExchangeDraftStore: draftStore,
      caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
      fetchFn
    });

    try {
      for (const candidate of postCandidateRoutes.filter(
        (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
      )) {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify({
            ...validRequestBodyForOperation(candidate.operation),
            draftVersion: later
          })
        });

        expect(response.statusCode, candidate.url).toBe(200);
        const body = response.json() as {
          terminalTransitionWrite?: Record<string, unknown>;
        };

        expectExactObjectKeys(
          body.terminalTransitionWrite ?? {},
          exactTerminalTransitionWriteResponseKeys
        );
        expect(body.terminalTransitionWrite).toMatchObject({
          status: "blocked",
          requiredRole: "operator_or_stricter",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionStoreCallAllowed: true,
          terminalTransitionStoreCallAttempted: true,
          terminalTransitionWriteApplied: false,
          metadataOnlyTerminalTransitionWrite: true,
          transitionPayloadReturned: false,
          draftPayloadReturned: false,
          rawIdempotencyKeyIncluded: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false,
          routeEnablementAllowed: false,
          featureFlagEnablementAllowed: false
        });
        expect(body.terminalTransitionWrite?.reasonCodes).toEqual(
          expect.arrayContaining([
            "terminal_draft_store_write_blocked",
            "transition_payload_omitted",
            "draft_payload_omitted",
            "raw_idempotency_key_forbidden",
            "send_dispatch_forbidden",
            "lab_exchange_forbidden",
            "status_event_write_forbidden",
            "lab_acceptance_write_forbidden",
            "public_link_forbidden",
            "attachment_storage_forbidden",
            "ai_runtime_forbidden",
            "production_phi_entry_not_allowed"
          ])
        );
        expect(body.terminalTransitionWrite?.reasonCodes).not.toContain(
          "terminal_draft_store_write_transitioned"
        );
        expect(body.terminalTransitionWrite).not.toHaveProperty("transition");
        expect(body.terminalTransitionWrite).not.toHaveProperty("draft");
        expect(body.terminalTransitionWrite).not.toHaveProperty("draftId");
        expect(body.terminalTransitionWrite).not.toHaveProperty("idempotencyKeyDigest");
        expect(body.terminalTransitionWrite).not.toHaveProperty("confirmedAt");
        expect(body.terminalTransitionWrite).not.toHaveProperty("cancelledAt");
        expect(body).not.toHaveProperty("draftRead");
        expect(body).not.toHaveProperty("draftWrite");
        expect(response.body).not.toContain("acct-synthetic-doctor-office");
        expect(response.body).not.toContain(actorUserId);
        expect(response.body).not.toContain("draft:synthetic");
        expect(response.body).not.toContain("digest:synthetic-idempotency");
        expectNoRequestBodyIdentifierEcho(response.body);
      }

      expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expectOnlyDraftDetailLookups(draftStore, [
        [activeAccountId, "draft:synthetic"],
        [activeAccountId, "draft:synthetic"]
      ]);
      expectOnlyDraftDigestLookups(draftStore, []);
      expectOnlyDraftListLookups(draftStore, []);
      expectNoDraftStoreWrites(draftStore);
      expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
      expectOnlyTerminalDraftWrites(draftStore, [
        {
          sourceAccountId: activeAccountId,
          draftId: "draft:synthetic",
          requestedTransition: "confirm",
          toDraftState: "confirmed"
        },
        {
          sourceAccountId: activeAccountId,
          draftId: "draft:synthetic",
          requestedTransition: "cancel",
          toDraftState: "cancelled"
        }
      ]);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("sanitizes thrown terminal-write failures without leaking draft data", async () => {
    for (const candidate of postCandidateRoutes.filter(
      (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
    )) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore(
        [draftRecord({ id: "draft:synthetic" })],
        [],
        [],
        [new Error("terminal write proof store failure")]
      );
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("terminal write exception proof must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by terminal write exception proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify({
            ...validRequestBodyForOperation(candidate.operation),
            draftVersion: later
          })
        });

        expect(response.statusCode, candidate.url).toBe(200);
        const body = response.json() as {
          terminalTransitionWrite?: Record<string, unknown>;
        };

        expectExactObjectKeys(body, [
          "policy",
          "requestBodySchema",
          "terminalTransitionReadiness",
          "terminalTransition",
          "terminalTransitionWrite"
        ]);
        expectExactObjectKeys(
          body.terminalTransitionWrite ?? {},
          exactTerminalTransitionWriteResponseKeys
        );
        expect(body.terminalTransitionWrite).toMatchObject({
          status: "blocked",
          requiredRole: "operator_or_stricter",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionStoreCallAllowed: true,
          terminalTransitionStoreCallAttempted: true,
          terminalTransitionWriteApplied: false,
          metadataOnlyTerminalTransitionWrite: true,
          transitionPayloadReturned: false,
          draftPayloadReturned: false,
          rawIdempotencyKeyIncluded: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false,
          routeEnablementAllowed: false,
          featureFlagEnablementAllowed: false
        });
        expect(body.terminalTransitionWrite?.reasonCodes).toEqual(
          expect.arrayContaining([
            "terminal_draft_store_write_blocked",
            "transition_payload_omitted",
            "draft_payload_omitted",
            "raw_idempotency_key_forbidden",
            "send_dispatch_forbidden",
            "lab_exchange_forbidden",
            "status_event_write_forbidden",
            "lab_acceptance_write_forbidden",
            "public_link_forbidden",
            "attachment_storage_forbidden",
            "ai_runtime_forbidden",
            "production_phi_entry_not_allowed"
          ])
        );
        expect(body.terminalTransitionWrite?.reasonCodes).not.toContain(
          "terminal_draft_store_write_transitioned"
        );
        expect(body.terminalTransitionWrite).not.toHaveProperty("transition");
        expect(body.terminalTransitionWrite).not.toHaveProperty("draft");
        expect(body.terminalTransitionWrite).not.toHaveProperty("draftId");
        expect(body.terminalTransitionWrite).not.toHaveProperty("idempotencyKeyDigest");
        expect(body.terminalTransitionWrite).not.toHaveProperty("confirmedAt");
        expect(body.terminalTransitionWrite).not.toHaveProperty("cancelledAt");
        expect(body).not.toHaveProperty("draftRead");
        expect(body).not.toHaveProperty("draftWrite");
        expect(response.body).not.toContain(activeAccountId);
        expect(response.body).not.toContain(actorUserId);
        expect(response.body).not.toContain("draft:synthetic");
        expect(response.body).not.toContain("digest:synthetic-idempotency");
        expect(response.body).not.toContain("terminal write proof store failure");
        expectNoRequestBodyIdentifierEcho(response.body);

        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, [[activeAccountId, "draft:synthetic"]]);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectOnlyTerminalDraftWrites(draftStore, [
          {
            sourceAccountId: activeAccountId,
            draftId: "draft:synthetic",
            requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
            toDraftState: candidate.operation === "confirm_draft" ? "confirmed" : "cancelled"
          }
        ]);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("fails closed without terminal writes when terminal read-store lookup fails", async () => {
    for (const candidate of postCandidateRoutes.filter(
      (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
    )) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        new Error("synthetic terminal read-store failure")
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("terminal read failure proof must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by terminal read failure proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify(validRequestBodyForOperation(candidate.operation))
        });

        expect(response.statusCode, candidate.url).toBe(200);
        const body = response.json() as {
          terminalTransitionReadiness?: Record<string, unknown>;
          terminalTransition?: Record<string, unknown>;
        };

        expectExactObjectKeys(body, [
          "policy",
          "requestBodySchema",
          "terminalTransitionReadiness",
          "terminalTransition"
        ]);
        expectExactObjectKeys(
          body.terminalTransitionReadiness ?? {},
          exactTerminalTransitionReadinessResponseKeys
        );
        expect(body.terminalTransitionReadiness).toMatchObject({
          status: "prepared_draft_read_required",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionReadinessAllowed: true,
          preparedDraftReadAvailable: false,
          terminalTransitionContractCallAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          metadataOnlyReadiness: true,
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
          productionPhiEntryAllowed: false
        });
        expect(body.terminalTransitionReadiness?.reasonCodes).toEqual(
          expect.arrayContaining([
            "prepared_draft_read_required",
            "terminal_transition_contract_not_called",
            "terminal_transition_store_write_not_called",
            "terminal_transition_write_forbidden",
            "draft_write_forbidden",
            "send_dispatch_forbidden",
            "production_phi_entry_not_allowed"
          ])
        );
        expectExactObjectKeys(body.terminalTransition ?? {}, exactTerminalTransitionResponseKeys);
        expect(body.terminalTransition).toMatchObject({
          status: "not_found_or_ambiguous",
          requiredRole: "operator_or_stricter",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionContractCallAllowed: true,
          terminalTransitionCandidateAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          metadataOnlyTransition: true,
          transitionPayloadReturned: false,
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
          productionPhiEntryAllowed: false
        });
        expect(body.terminalTransition?.reasonCodes).toEqual(["draft_not_found_or_ambiguous"]);
        expect(body.terminalTransition).not.toHaveProperty("transition");
        expect(body.terminalTransition).not.toHaveProperty("draftId");
        expect(body.terminalTransition).not.toHaveProperty("idempotencyKeyDigest");
        expect(body).not.toHaveProperty("terminalTransitionWrite");
        expect(body).not.toHaveProperty("draftRead");
        expect(body).not.toHaveProperty("draftWrite");
        expect(response.body).not.toContain(activeAccountId);
        expect(response.body).not.toContain(actorUserId);
        expect(response.body).not.toContain("draft:synthetic");
        expect(response.body).not.toContain("digest:synthetic-idempotency");
        expect(response.body).not.toContain("synthetic terminal read-store failure");
        expectNoRequestBodyIdentifierEcho(response.body);

        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, [[activeAccountId, "draft:synthetic"]]);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectNoTerminalDraftWrites(draftStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("keeps same-key terminal retries blocked after an initial blocked terminal write", async () => {
    for (const candidate of postCandidateRoutes.filter(
      (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
    )) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore(
        [draftRecord({ id: "draft:synthetic" })],
        [],
        [],
        [
          { status: "blocked", draft: null },
          { status: "blocked", draft: null }
        ]
      );
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("blocked terminal retry proof must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by blocked terminal retry proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const payload = JSON.stringify({
          ...validRequestBodyForOperation(candidate.operation),
          draftVersion: later
        });
        const responses = [
          await app.inject({
            method: candidate.method,
            url: candidate.url,
            headers: { ...operatorHeaders, "content-type": "application/json" },
            payload
          }),
          await app.inject({
            method: candidate.method,
            url: candidate.url,
            headers: { ...operatorHeaders, "content-type": "application/json" },
            payload
          })
        ];

        for (const [attemptIndex, response] of responses.entries()) {
          expect(response.statusCode, `${candidate.url} blocked retry ${attemptIndex + 1}`).toBe(200);
          const body = response.json() as {
            terminalTransitionWrite?: Record<string, unknown>;
          };

          expectExactObjectKeys(body, [
            "policy",
            "requestBodySchema",
            "terminalTransitionReadiness",
            "terminalTransition",
            "terminalTransitionWrite"
          ]);
          expectExactObjectKeys(
            body.terminalTransitionWrite ?? {},
            exactTerminalTransitionWriteResponseKeys
          );
          expect(body.terminalTransitionWrite).toMatchObject({
            status: "blocked",
            requiredRole: "operator_or_stricter",
            requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
            terminalTransitionStoreCallAllowed: true,
            terminalTransitionStoreCallAttempted: true,
            terminalTransitionWriteApplied: false,
            metadataOnlyTerminalTransitionWrite: true,
            transitionPayloadReturned: false,
            draftPayloadReturned: false,
            rawIdempotencyKeyIncluded: false,
            sendDispatchAllowed: false,
            labExchangeAllowed: false,
            statusEventWriteAllowed: false,
            labAcceptanceWriteAllowed: false,
            publicLinkAllowed: false,
            attachmentStorageAllowed: false,
            aiRuntimeAllowed: false,
            productionPhiEntryAllowed: false,
            routeEnablementAllowed: false,
            featureFlagEnablementAllowed: false
          });
          expect(body.terminalTransitionWrite?.reasonCodes).toEqual(
            expect.arrayContaining([
              "terminal_draft_store_write_blocked",
              "transition_payload_omitted",
              "draft_payload_omitted",
              "raw_idempotency_key_forbidden",
              "send_dispatch_forbidden",
              "lab_exchange_forbidden",
              "status_event_write_forbidden",
              "lab_acceptance_write_forbidden",
              "public_link_forbidden",
              "attachment_storage_forbidden",
              "ai_runtime_forbidden",
              "production_phi_entry_not_allowed"
            ])
          );
          expect(body.terminalTransitionWrite?.reasonCodes).not.toContain(
            "terminal_draft_store_write_transitioned"
          );
          expect(body.terminalTransitionWrite).not.toHaveProperty("transition");
          expect(body.terminalTransitionWrite).not.toHaveProperty("draft");
          expect(body.terminalTransitionWrite).not.toHaveProperty("draftId");
          expect(body.terminalTransitionWrite).not.toHaveProperty("idempotencyKeyDigest");
          expect(body.terminalTransitionWrite).not.toHaveProperty("confirmedAt");
          expect(body.terminalTransitionWrite).not.toHaveProperty("cancelledAt");
          expect(body).not.toHaveProperty("draftRead");
          expect(body).not.toHaveProperty("draftWrite");
          expect(response.body).not.toContain(activeAccountId);
          expect(response.body).not.toContain(actorUserId);
          expect(response.body).not.toContain("draft:synthetic");
          expect(response.body).not.toContain("digest:synthetic-idempotency");
          expectNoRequestBodyIdentifierEcho(response.body);
        }

        expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, [
          [activeAccountId, "draft:synthetic"],
          [activeAccountId, "draft:synthetic"]
        ]);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectOnlyTerminalDraftWrites(draftStore, [
          {
            sourceAccountId: activeAccountId,
            draftId: "draft:synthetic",
            requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
            toDraftState: candidate.operation === "confirm_draft" ? "confirmed" : "cancelled"
          },
          {
            sourceAccountId: activeAccountId,
            draftId: "draft:synthetic",
            requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
            toDraftState: candidate.operation === "confirm_draft" ? "confirmed" : "cancelled"
          }
        ]);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("fails closed without a second terminal write on same-key terminal retries", async () => {
    for (const candidate of postCandidateRoutes.filter(
      (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
    )) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        draftRecord({ id: "draft:synthetic" })
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("terminal retry proof must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by terminal retry proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const payload = JSON.stringify({
          ...validRequestBodyForOperation(candidate.operation),
          draftVersion: later
        });
        const firstResponse = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload
        });

        expect(firstResponse.statusCode, `${candidate.url} first attempt`).toBe(200);
        const firstBody = firstResponse.json() as {
          terminalTransitionWrite?: Record<string, unknown>;
        };
        expectExactObjectKeys(firstBody.terminalTransitionWrite ?? {}, exactTerminalTransitionWriteResponseKeys);
        expect(firstBody.terminalTransitionWrite).toMatchObject({
          status: "transitioned",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionStoreCallAllowed: true,
          terminalTransitionStoreCallAttempted: true,
          terminalTransitionWriteApplied: true,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(firstResponse.body).not.toContain(activeAccountId);
        expect(firstResponse.body).not.toContain(actorUserId);
        expect(firstResponse.body).not.toContain("draft:synthetic");
        expect(firstResponse.body).not.toContain("digest:synthetic-idempotency");
        expectNoRequestBodyIdentifierEcho(firstResponse.body);

        const retryResponse = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload
        });

        expect(retryResponse.statusCode, `${candidate.url} retry`).toBe(200);
        const retryBody = retryResponse.json() as {
          terminalTransitionReadiness?: Record<string, unknown>;
          terminalTransition?: Record<string, unknown>;
        };
        expectExactObjectKeys(retryBody, [
          "policy",
          "requestBodySchema",
          "terminalTransition",
          "terminalTransitionReadiness"
        ]);
        expectExactObjectKeys(
          retryBody.terminalTransitionReadiness ?? {},
          exactTerminalTransitionReadinessResponseKeys
        );
        expect(retryBody.terminalTransitionReadiness).toMatchObject({
          status: "prepared_draft_read_required",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionReadinessAllowed: true,
          preparedDraftReadAvailable: false,
          terminalTransitionContractCallAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expectExactObjectKeys(retryBody.terminalTransition ?? {}, exactTerminalTransitionResponseKeys);
        expect(retryBody.terminalTransition).toMatchObject({
          status: "not_found_or_ambiguous",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionCandidateAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(retryBody.terminalTransition?.reasonCodes).toEqual(["draft_not_found_or_ambiguous"]);
        expect(retryBody).not.toHaveProperty("terminalTransitionWrite");
        expect(retryBody).not.toHaveProperty("draftRead");
        expect(retryBody).not.toHaveProperty("draftWrite");
        expect(retryResponse.body).not.toContain(activeAccountId);
        expect(retryResponse.body).not.toContain(actorUserId);
        expect(retryResponse.body).not.toContain("draft:synthetic");
        expect(retryResponse.body).not.toContain("digest:synthetic-idempotency");
        expectNoRequestBodyIdentifierEcho(retryResponse.body);

        expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, [
          [activeAccountId, "draft:synthetic"],
          [activeAccountId, "draft:synthetic"]
        ]);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectOnlyTerminalDraftWrites(draftStore, [
          {
            sourceAccountId: activeAccountId,
            draftId: "draft:synthetic",
            requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
            toDraftState: candidate.operation === "confirm_draft" ? "confirmed" : "cancelled"
          }
        ]);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("fails closed without a second terminal write when terminal retries change idempotency key", async () => {
    for (const candidate of postCandidateRoutes.filter(
      (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
    )) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        draftRecord({ id: "draft:synthetic" })
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("changed-idempotency terminal retry proof must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by changed-idempotency terminal retry proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const firstPayload = JSON.stringify({
          ...validRequestBodyForOperation(candidate.operation),
          draftVersion: later,
          idempotencyKey: "idempotency:synthetic-draft:first-terminal-key"
        });
        const retryPayload = JSON.stringify({
          ...validRequestBodyForOperation(candidate.operation),
          draftVersion: later,
          idempotencyKey: "idempotency:synthetic-draft:changed-terminal-key"
        });
        const firstResponse = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: firstPayload
        });

        expect(firstResponse.statusCode, `${candidate.url} first attempt`).toBe(200);
        const firstBody = firstResponse.json() as {
          terminalTransitionWrite?: Record<string, unknown>;
        };
        expectExactObjectKeys(firstBody.terminalTransitionWrite ?? {}, exactTerminalTransitionWriteResponseKeys);
        expect(firstBody.terminalTransitionWrite).toMatchObject({
          status: "transitioned",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionStoreCallAllowed: true,
          terminalTransitionStoreCallAttempted: true,
          terminalTransitionWriteApplied: true,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(firstResponse.body).not.toContain(activeAccountId);
        expect(firstResponse.body).not.toContain(actorUserId);
        expect(firstResponse.body).not.toContain("draft:synthetic");
        expect(firstResponse.body).not.toContain("digest:");
        expectNoRequestBodyIdentifierEcho(firstResponse.body);

        const retryResponse = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: retryPayload
        });

        expect(retryResponse.statusCode, `${candidate.url} changed-key retry`).toBe(200);
        const retryBody = retryResponse.json() as {
          terminalTransitionReadiness?: Record<string, unknown>;
          terminalTransition?: Record<string, unknown>;
        };
        expectExactObjectKeys(retryBody, [
          "policy",
          "requestBodySchema",
          "terminalTransition",
          "terminalTransitionReadiness"
        ]);
        expectExactObjectKeys(
          retryBody.terminalTransitionReadiness ?? {},
          exactTerminalTransitionReadinessResponseKeys
        );
        expect(retryBody.terminalTransitionReadiness).toMatchObject({
          status: "prepared_draft_read_required",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionReadinessAllowed: true,
          preparedDraftReadAvailable: false,
          terminalTransitionContractCallAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expectExactObjectKeys(retryBody.terminalTransition ?? {}, exactTerminalTransitionResponseKeys);
        expect(retryBody.terminalTransition).toMatchObject({
          status: "not_found_or_ambiguous",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionCandidateAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(retryBody.terminalTransition?.reasonCodes).toEqual(["draft_not_found_or_ambiguous"]);
        expect(retryBody).not.toHaveProperty("terminalTransitionWrite");
        expect(retryBody).not.toHaveProperty("draftRead");
        expect(retryBody).not.toHaveProperty("draftWrite");
        expect(retryResponse.body).not.toContain(activeAccountId);
        expect(retryResponse.body).not.toContain(actorUserId);
        expect(retryResponse.body).not.toContain("draft:synthetic");
        expect(retryResponse.body).not.toContain("digest:");
        expectNoRequestBodyIdentifierEcho(retryResponse.body);

        expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, [
          [activeAccountId, "draft:synthetic"],
          [activeAccountId, "draft:synthetic"]
        ]);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectOnlyTerminalDraftWrites(draftStore, [
          {
            sourceAccountId: activeAccountId,
            draftId: "draft:synthetic",
            requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
            toDraftState: candidate.operation === "confirm_draft" ? "confirmed" : "cancelled"
          }
        ]);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("fails closed without a second terminal write when same-key terminal retries change intent", async () => {
    const terminalIntentCases = [
      {
        label: "confirm then cancel",
        firstOperation: "confirm_draft",
        secondOperation: "cancel_draft",
        firstTransition: "confirm",
        secondTransition: "cancel",
        firstState: "confirmed"
      },
      {
        label: "cancel then confirm",
        firstOperation: "cancel_draft",
        secondOperation: "confirm_draft",
        firstTransition: "cancel",
        secondTransition: "confirm",
        firstState: "cancelled"
      }
    ] as const;

    for (const terminalIntentCase of terminalIntentCases) {
      const firstRoute = postCandidateRoutes.find(
        (route) => route.operation === terminalIntentCase.firstOperation
      );
      const secondRoute = postCandidateRoutes.find(
        (route) => route.operation === terminalIntentCase.secondOperation
      );
      if (!firstRoute || !secondRoute) {
        throw new Error(`Expected terminal routes for ${terminalIntentCase.label}`);
      }

      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        draftRecord({ id: "draft:synthetic" })
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("divergent terminal retry proof must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by divergent terminal retry proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const sharedIdempotencyKey = "idempotency:synthetic-draft:terminal-conflict";
        const firstPayload = JSON.stringify({
          ...validRequestBodyForOperation(firstRoute.operation),
          draftVersion: later,
          idempotencyKey: sharedIdempotencyKey
        });
        const secondPayload = JSON.stringify({
          ...validRequestBodyForOperation(secondRoute.operation),
          draftVersion: later,
          idempotencyKey: sharedIdempotencyKey
        });

        const firstResponse = await app.inject({
          method: firstRoute.method,
          url: firstRoute.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: firstPayload
        });

        expect(firstResponse.statusCode, `${terminalIntentCase.label} first attempt`).toBe(200);
        const firstBody = firstResponse.json() as {
          terminalTransitionWrite?: Record<string, unknown>;
        };
        expectExactObjectKeys(firstBody.terminalTransitionWrite ?? {}, exactTerminalTransitionWriteResponseKeys);
        expect(firstBody.terminalTransitionWrite).toMatchObject({
          status: "transitioned",
          requestedTransition: terminalIntentCase.firstTransition,
          terminalTransitionStoreCallAllowed: true,
          terminalTransitionStoreCallAttempted: true,
          terminalTransitionWriteApplied: true,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(firstResponse.body).not.toContain(activeAccountId);
        expect(firstResponse.body).not.toContain(actorUserId);
        expect(firstResponse.body).not.toContain("draft:synthetic");
        expect(firstResponse.body).not.toContain(sharedIdempotencyKey);
        expectNoRequestBodyIdentifierEcho(firstResponse.body);

        const divergentRetryResponse = await app.inject({
          method: secondRoute.method,
          url: secondRoute.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: secondPayload
        });

        expect(divergentRetryResponse.statusCode, `${terminalIntentCase.label} retry`).toBe(200);
        const retryBody = divergentRetryResponse.json() as {
          terminalTransitionReadiness?: Record<string, unknown>;
          terminalTransition?: Record<string, unknown>;
        };
        expectExactObjectKeys(retryBody, [
          "policy",
          "requestBodySchema",
          "terminalTransition",
          "terminalTransitionReadiness"
        ]);
        expectExactObjectKeys(
          retryBody.terminalTransitionReadiness ?? {},
          exactTerminalTransitionReadinessResponseKeys
        );
        expect(retryBody.terminalTransitionReadiness).toMatchObject({
          status: "prepared_draft_read_required",
          requestedTransition: terminalIntentCase.secondTransition,
          terminalTransitionReadinessAllowed: true,
          preparedDraftReadAvailable: false,
          terminalTransitionContractCallAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(retryBody.terminalTransitionReadiness?.reasonCodes).toEqual(
          expect.arrayContaining([
            "prepared_draft_read_required",
            "terminal_transition_contract_not_called",
            "terminal_transition_store_write_not_called",
            "terminal_transition_write_forbidden",
            "draft_write_forbidden",
            "send_dispatch_forbidden",
            "production_phi_entry_not_allowed"
          ])
        );
        expect(retryBody.terminalTransitionReadiness?.reasonCodes).not.toContain(
          "prepared_draft_read_available"
        );
        expectExactObjectKeys(retryBody.terminalTransition ?? {}, exactTerminalTransitionResponseKeys);
        expect(retryBody.terminalTransition).toMatchObject({
          status: "not_found_or_ambiguous",
          requestedTransition: terminalIntentCase.secondTransition,
          terminalTransitionCandidateAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(retryBody.terminalTransition?.reasonCodes).toEqual(["draft_not_found_or_ambiguous"]);
        expect(retryBody).not.toHaveProperty("terminalTransitionWrite");
        expect(retryBody).not.toHaveProperty("draftRead");
        expect(retryBody).not.toHaveProperty("draftWrite");
        expect(divergentRetryResponse.body).not.toContain(activeAccountId);
        expect(divergentRetryResponse.body).not.toContain(actorUserId);
        expect(divergentRetryResponse.body).not.toContain("draft:synthetic");
        expect(divergentRetryResponse.body).not.toContain(sharedIdempotencyKey);
        expectNoRequestBodyIdentifierEcho(divergentRetryResponse.body);

        expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, [
          [activeAccountId, "draft:synthetic"],
          [activeAccountId, "draft:synthetic"]
        ]);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectOnlyTerminalDraftWrites(draftStore, [
          {
            sourceAccountId: activeAccountId,
            draftId: "draft:synthetic",
            requestedTransition: terminalIntentCase.firstTransition,
            toDraftState: terminalIntentCase.firstState
          }
        ]);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("fails closed without a second terminal write when terminal retries change intent and idempotency key", async () => {
    const terminalIntentCases = [
      {
        label: "confirm then cancel",
        firstOperation: "confirm_draft",
        secondOperation: "cancel_draft",
        firstTransition: "confirm",
        secondTransition: "cancel",
        firstState: "confirmed"
      },
      {
        label: "cancel then confirm",
        firstOperation: "cancel_draft",
        secondOperation: "confirm_draft",
        firstTransition: "cancel",
        secondTransition: "confirm",
        firstState: "cancelled"
      }
    ] as const;

    for (const terminalIntentCase of terminalIntentCases) {
      const firstRoute = postCandidateRoutes.find(
        (route) => route.operation === terminalIntentCase.firstOperation
      );
      const secondRoute = postCandidateRoutes.find(
        (route) => route.operation === terminalIntentCase.secondOperation
      );
      if (!firstRoute || !secondRoute) {
        throw new Error(`Expected terminal routes for ${terminalIntentCase.label}`);
      }

      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      const draftStore = new FakeCaseProofExternalExchangeDraftStore([
        draftRecord({ id: "draft:synthetic" })
      ]);
      const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever([
        new Error("changed-key divergent terminal retry proof must not call source retriever")
      ]);
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by changed-key divergent terminal retry proof");
      };
      accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        caseProofExternalExchangeDraftStore: draftStore,
        caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever,
        fetchFn
      });

      try {
        const firstIdempotencyKey = "idempotency:synthetic-draft:first-terminal-intent";
        const changedIdempotencyKey = "idempotency:synthetic-draft:changed-terminal-intent";
        expect(changedIdempotencyKey).not.toBe(firstIdempotencyKey);
        const firstPayload = JSON.stringify({
          ...validRequestBodyForOperation(firstRoute.operation),
          draftVersion: later,
          idempotencyKey: firstIdempotencyKey
        });
        const secondPayload = JSON.stringify({
          ...validRequestBodyForOperation(secondRoute.operation),
          draftVersion: later,
          idempotencyKey: changedIdempotencyKey
        });

        const firstResponse = await app.inject({
          method: firstRoute.method,
          url: firstRoute.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: firstPayload
        });

        expect(firstResponse.statusCode, `${terminalIntentCase.label} first attempt`).toBe(200);
        const firstBody = firstResponse.json() as {
          terminalTransitionWrite?: Record<string, unknown>;
        };
        expectExactObjectKeys(firstBody.terminalTransitionWrite ?? {}, exactTerminalTransitionWriteResponseKeys);
        expect(firstBody.terminalTransitionWrite).toMatchObject({
          status: "transitioned",
          requestedTransition: terminalIntentCase.firstTransition,
          terminalTransitionStoreCallAllowed: true,
          terminalTransitionStoreCallAttempted: true,
          terminalTransitionWriteApplied: true,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(firstResponse.body).not.toContain(activeAccountId);
        expect(firstResponse.body).not.toContain(actorUserId);
        expect(firstResponse.body).not.toContain("draft:synthetic");
        expect(firstResponse.body).not.toContain(firstIdempotencyKey);
        expect(firstResponse.body).not.toContain("digest:");
        expectNoRequestBodyIdentifierEcho(firstResponse.body);

        const changedRetryResponse = await app.inject({
          method: secondRoute.method,
          url: secondRoute.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: secondPayload
        });

        expect(changedRetryResponse.statusCode, `${terminalIntentCase.label} changed-key retry`).toBe(200);
        const retryBody = changedRetryResponse.json() as {
          terminalTransitionReadiness?: Record<string, unknown>;
          terminalTransition?: Record<string, unknown>;
        };
        expectExactObjectKeys(retryBody, [
          "policy",
          "requestBodySchema",
          "terminalTransition",
          "terminalTransitionReadiness"
        ]);
        expectExactObjectKeys(
          retryBody.terminalTransitionReadiness ?? {},
          exactTerminalTransitionReadinessResponseKeys
        );
        expect(retryBody.terminalTransitionReadiness).toMatchObject({
          status: "prepared_draft_read_required",
          requestedTransition: terminalIntentCase.secondTransition,
          terminalTransitionReadinessAllowed: true,
          preparedDraftReadAvailable: false,
          terminalTransitionContractCallAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(retryBody.terminalTransitionReadiness?.reasonCodes).toEqual(
          expect.arrayContaining([
            "prepared_draft_read_required",
            "terminal_transition_contract_not_called",
            "terminal_transition_store_write_not_called",
            "terminal_transition_write_forbidden",
            "draft_write_forbidden",
            "send_dispatch_forbidden",
            "production_phi_entry_not_allowed"
          ])
        );
        expect(retryBody.terminalTransitionReadiness?.reasonCodes).not.toContain(
          "prepared_draft_read_available"
        );
        expectExactObjectKeys(retryBody.terminalTransition ?? {}, exactTerminalTransitionResponseKeys);
        expect(retryBody.terminalTransition).toMatchObject({
          status: "not_found_or_ambiguous",
          requestedTransition: terminalIntentCase.secondTransition,
          terminalTransitionCandidateAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          sendDispatchAllowed: false,
          labExchangeAllowed: false,
          statusEventWriteAllowed: false,
          labAcceptanceWriteAllowed: false,
          publicLinkAllowed: false,
          attachmentStorageAllowed: false,
          aiRuntimeAllowed: false,
          productionPhiEntryAllowed: false
        });
        expect(retryBody.terminalTransition?.reasonCodes).toEqual(["draft_not_found_or_ambiguous"]);
        expect(retryBody).not.toHaveProperty("terminalTransitionWrite");
        expect(retryBody).not.toHaveProperty("draftRead");
        expect(retryBody).not.toHaveProperty("draftWrite");
        expect(changedRetryResponse.body).not.toContain(activeAccountId);
        expect(changedRetryResponse.body).not.toContain(actorUserId);
        expect(changedRetryResponse.body).not.toContain("draft:synthetic");
        expect(changedRetryResponse.body).not.toContain(firstIdempotencyKey);
        expect(changedRetryResponse.body).not.toContain(changedIdempotencyKey);
        expect(changedRetryResponse.body).not.toContain("digest:");
        expectNoRequestBodyIdentifierEcho(changedRetryResponse.body);

        expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
        expectOnlyDraftSourceRetrievals(draftSourceRetriever, []);
        expectOnlyDraftDetailLookups(draftStore, [
          [activeAccountId, "draft:synthetic"],
          [activeAccountId, "draft:synthetic"]
        ]);
        expectOnlyDraftDigestLookups(draftStore, []);
        expectOnlyDraftListLookups(draftStore, []);
        expectNoDraftStoreWrites(draftStore);
        expectOnlyTerminalDraftWrites(draftStore, [
          {
            sourceAccountId: activeAccountId,
            draftId: "draft:synthetic",
            requestedTransition: terminalIntentCase.firstTransition,
            toDraftState: terminalIntentCase.firstState
          }
        ]);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("does not attempt terminal writes when terminal transition metadata is stale", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore([
      draftRecord({ id: "draft:synthetic" }),
      draftRecord({ id: "draft:synthetic" })
    ]);
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofExternalExchangeDraftStore: draftStore
    });

    try {
      for (const candidate of postCandidateRoutes.filter(
        (route) => route.operation === "confirm_draft" || route.operation === "cancel_draft"
      )) {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify(validRequestBodyForOperation(candidate.operation))
        });

        expect(response.statusCode, candidate.url).toBe(200);
        const body = response.json() as {
          terminalTransitionReadiness?: Record<string, unknown>;
          terminalTransition?: Record<string, unknown>;
        };

        expectExactObjectKeys(body, [
          "policy",
          "requestBodySchema",
          "terminalTransitionReadiness",
          "terminalTransition"
        ]);
        expectExactObjectKeys(
          body.terminalTransitionReadiness ?? {},
          exactTerminalTransitionReadinessResponseKeys
        );
        expect(body.terminalTransitionReadiness).toMatchObject({
          status: "terminal_transition_contract_required",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionReadinessAllowed: true,
          preparedDraftReadAvailable: true,
          terminalTransitionContractCallAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          metadataOnlyReadiness: true,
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
          productionPhiEntryAllowed: false
        });
        expectExactObjectKeys(body.terminalTransition ?? {}, exactTerminalTransitionResponseKeys);
        expect(body.terminalTransition).toMatchObject({
          status: "blocked",
          requiredRole: "operator_or_stricter",
          requestedTransition: candidate.operation === "confirm_draft" ? "confirm" : "cancel",
          terminalTransitionContractCallAllowed: true,
          terminalTransitionCandidateAllowed: false,
          terminalTransitionStoreCallAllowed: false,
          terminalTransitionWriteAllowed: false,
          metadataOnlyTransition: true,
          transitionPayloadReturned: false,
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
          productionPhiEntryAllowed: false
        });
        expect(body.terminalTransition?.reasonCodes).toEqual([
          "draft_version_mismatch",
          "terminal_write_forbidden"
        ]);
        expect(body.terminalTransition).not.toHaveProperty("transition");
        expect(body.terminalTransition).not.toHaveProperty("draftId");
        expect(body.terminalTransition).not.toHaveProperty("idempotencyKeyDigest");
        expect(body).not.toHaveProperty("terminalTransitionWrite");
        expect(body).not.toHaveProperty("draftRead");
        expect(body).not.toHaveProperty("draftWrite");
        expect(response.body).not.toContain("acct-synthetic-doctor-office");
        expect(response.body).not.toContain("draft:synthetic");
        expect(response.body).not.toContain("digest:synthetic-idempotency");
        expectNoRequestBodyIdentifierEcho(response.body);
      }

      expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
      expectOnlyDraftDetailLookups(draftStore, [
        [activeAccountId, "draft:synthetic"],
        [activeAccountId, "draft:synthetic"]
      ]);
      expectOnlyDraftDigestLookups(draftStore, []);
      expectOnlyDraftListLookups(draftStore, []);
      expectNoDraftStoreWrites(draftStore);
      expectNoTerminalDraftWrites(draftStore);
    } finally {
      await app.close();
    }
  });

  it("fails closed in draft preflight when the read-only idempotency lookup is ambiguous", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore([], [
      [
        draftRecord({
          id: "draft:synthetic-ambiguous-one",
          idempotency_key_digest: preparedDraftIdempotencyDigest
        }),
        draftRecord({
          id: "draft:synthetic-ambiguous-two",
          idempotency_key_digest: preparedDraftIdempotencyDigest
        })
      ]
    ]);
    const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever();
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofExternalExchangeDraftStore: draftStore,
      caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever
    });

    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/caseproof/external-exchange/drafts",
        headers: { ...operatorHeaders, "content-type": "application/json" },
        payload: JSON.stringify(validRequestBodiesByOperation.create_draft)
      });

      expect(response.statusCode).toBe(200);
      const body = response.json() as {
        draftPreparation: Record<string, unknown>;
        draftPreflight: Record<string, unknown>;
      };
      expect(body.draftPreparation).toMatchObject({
        status: "eligible_prepared_draft_candidate",
        draftPreparationCandidateAllowed: true
      });
      expectExactObjectKeys(body.draftPreflight, exactDraftPreflightResponseKeys);
      expect(body.draftPreflight).toMatchObject({
        status: "blocked",
        preparedDraftPreflightAllowed: false,
        newPreparedDraftCandidateAllowed: false,
        idempotentExistingDraftAllowed: false,
        metadataOnlyPreflight: true,
        draftWritePersistenceAllowed: false,
        writesAllowed: false,
        sendDispatchAllowed: false,
        labExchangeAllowed: false,
        productionPhiEntryAllowed: false,
        reasonCodes: [
          "ambiguous_active_prepared_drafts",
          "duplicate_active_prepared_drafts",
          "draft_write_forbidden"
        ]
      });
      expect(body.draftPreflight).not.toHaveProperty("newDraftCandidate");
      expect(body.draftPreflight).not.toHaveProperty("existingPreparedDraft");
      expect(response.body).not.toContain(preparedDraftIdempotencyDigest);
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expectOnlyDraftDetailLookups(draftStore, []);
      expectOnlyDraftDigestLookups(draftStore, [[activeAccountId, preparedDraftIdempotencyDigest]]);
      expectOnlyDraftListLookups(draftStore, []);
      expectNoDraftStoreWrites(draftStore);
      expectNoTerminalDraftWrites(draftStore);
      expectOnlyDraftSourceRetrievals(draftSourceRetriever, ["create_draft"]);
    } finally {
      await app.close();
    }
  });

  it("returns sanitized idempotent draft-write metadata for identical create-draft retries", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const draftStore = new FakeCaseProofExternalExchangeDraftStore();
    const draftSourceRetriever = new FakeCaseProofExternalExchangeDraftSourceRetriever();
    accountStore.membershipsByUser.set(actorUserId, [membership(activeAccountId, "demo")]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofExternalExchangeDraftStore: draftStore,
      caseProofExternalExchangeDraftSourceRetriever: draftSourceRetriever
    });

    try {
      const first = await app.inject({
        method: "POST",
        url: "/v1/caseproof/external-exchange/drafts",
        headers: { ...operatorHeaders, "content-type": "application/json" },
        payload: JSON.stringify(validRequestBodiesByOperation.create_draft)
      });
      const second = await app.inject({
        method: "POST",
        url: "/v1/caseproof/external-exchange/drafts",
        headers: { ...operatorHeaders, "content-type": "application/json" },
        payload: JSON.stringify(validRequestBodiesByOperation.create_draft)
      });

      expect(first.statusCode).toBe(200);
      expect(second.statusCode).toBe(200);
      const firstBody = first.json() as { draftPreflight: Record<string, unknown>; draftWrite: Record<string, unknown> };
      const secondBody = second.json() as { draftPreflight: Record<string, unknown>; draftWrite: Record<string, unknown> };
      expect(firstBody.draftPreflight).toMatchObject({
        status: "eligible_new_prepared_draft_candidate",
        newPreparedDraftCandidateAllowed: true,
        idempotentExistingDraftAllowed: false
      });
      expect(firstBody.draftWrite).toMatchObject({
        status: "created",
        preparedDraftWriteCreated: true,
        idempotentExistingDraft: false
      });
      expect(secondBody.draftPreflight).toMatchObject({
        status: "idempotent_existing_prepared_draft",
        newPreparedDraftCandidateAllowed: false,
        idempotentExistingDraftAllowed: true
      });
      expectExactObjectKeys(secondBody.draftWrite, exactDraftWriteResponseKeys);
      expect(secondBody.draftWrite).toMatchObject({
        status: "idempotent_existing",
        preparedDraftStoreCallAllowed: true,
        preparedDraftStoreCallAttempted: true,
        preparedDraftWriteCreated: false,
        idempotentExistingDraft: true,
        metadataOnlyPreparedDraftWrite: true,
        draftPayloadReturned: false,
        rawIdempotencyKeyIncluded: false,
        sendDispatchAllowed: false,
        labExchangeAllowed: false,
        statusEventWriteAllowed: false,
        labAcceptanceWriteAllowed: false,
        publicLinkAllowed: false,
        attachmentStorageAllowed: false,
        aiRuntimeAllowed: false,
        productionPhiEntryAllowed: false
      });
      expect(secondBody.draftWrite?.reasonCodes).toEqual(
        expect.arrayContaining([
          "idempotent_existing_prepared_draft",
          "metadata_only_prepared_draft_write",
          "draft_payload_omitted",
          "send_dispatch_forbidden",
          "lab_exchange_forbidden",
          "production_phi_entry_not_allowed"
        ])
      );
      expect(secondBody.draftWrite).not.toHaveProperty("draft");
      expect(second.body).not.toContain(preparedDraftIdempotencyDigest);
      expectOnlyListMembershipLookups(accountStore, [actorUserId, actorUserId]);
      expectOnlyDraftDetailLookups(draftStore, []);
      expectOnlyDraftDigestLookups(draftStore, [
        [activeAccountId, preparedDraftIdempotencyDigest],
        [activeAccountId, preparedDraftIdempotencyDigest]
      ]);
      expectOnlyDraftListLookups(draftStore, []);
      expectOnlyDraftWritesAndNoTerminalDraftWrites(draftStore, [activeAccountId, activeAccountId]);
      expectOnlyDraftSourceRetrievals(draftSourceRetriever, ["create_draft", "create_draft"]);
    } finally {
      await app.close();
    }
  });

  it("fails closed when enabled POST body schema class does not match the route body class", async () => {
    const mismatchCases = [
      {
        label: "confirmation body posted to create route",
        url: "/v1/caseproof/external-exchange/drafts",
        operation: "create_draft",
        routeTemplate: "/v1/caseproof/external-exchange/drafts",
        routeBodyClass: "metadata_only_draft_request",
        actualBodyClass: "metadata_only_staff_confirmation",
        payload: validRequestBodiesByOperation.confirm_draft
      },
      {
        label: "cancellation body posted to confirm route",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/confirm",
        operation: "confirm_draft",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
        routeBodyClass: "metadata_only_staff_confirmation",
        actualBodyClass: "metadata_only_cancellation",
        payload: validRequestBodiesByOperation.cancel_draft
      },
      {
        label: "draft request body posted to cancel route",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/cancel",
        operation: "cancel_draft",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
        routeBodyClass: "metadata_only_cancellation",
        actualBodyClass: "metadata_only_draft_request",
        payload: validRequestBodiesByOperation.create_draft
      }
    ] as const;
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof external exchange body-class mismatch proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      fetchFn
    });

    try {
      for (const mismatchCase of mismatchCases) {
        const response = await app.inject({
          method: "POST",
          url: mismatchCase.url,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify(mismatchCase.payload)
        });

        expect(response.statusCode, mismatchCase.label).toBe(400);
        const body = response.json() as {
          policy: Record<string, unknown>;
          requestBodySchema: Record<string, unknown>;
        };
        expect(body).toMatchObject({
          policy: {
            status: "allowed_metadata_only",
            httpStatus: 200,
            operation: mismatchCase.operation,
            method: "POST",
            routeTemplate: mismatchCase.routeTemplate,
            bodyClass: mismatchCase.routeBodyClass,
            routePolicyAllowed: true,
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
            productionPhiEntryAllowed: false
          },
          requestBodySchema: {
            status: "schema_rejected",
            bodyClass: mismatchCase.actualBodyClass,
            requestBodySchemaAllowed: false,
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
            productionPhiEntryAllowed: false
          }
        });
        expect(body.requestBodySchema.reasonCodes).toEqual(expect.arrayContaining([
          "invalid_request",
          "metadata_only_schema_allowed",
          "send_dispatch_forbidden"
        ]));
        expect(response.body).not.toContain("acct-synthetic-doctor-office");
        expect(response.body).not.toContain(actorUserId);
        expectNoRequestBodyIdentifierEcho(response.body);
      }

      expectOnlyListMembershipLookups(accountStore, mismatchCases.map(() => actorUserId));
      expectNoLabDirectoryLookups(labDirectoryStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("fails closed when enabled read-draft GET receives a request body without parser proof", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof external exchange GET body proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      fetchFn
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
        headers: { ...operatorHeaders, "content-type": "application/json" },
        payload: JSON.stringify(validRequestBodiesByOperation.create_draft)
      });

      expect(response.statusCode).toBe(400);
      const body = response.json() as {
        policy: Record<string, unknown>;
        requestBodySchema?: unknown;
      };
      expect(body).toMatchObject({
        policy: {
          status: "invalid_request",
          httpStatus: 400,
          routePolicyAllowed: false,
          reasonCodes: ["invalid_request", "send_dispatch_forbidden"]
        }
      });
      expect(body).not.toHaveProperty("requestBodySchema");
      expect(response.body).not.toContain("acct-synthetic-doctor-office");
      expect(response.body).not.toContain(actorUserId);
      expectNoRequestBodyIdentifierEcho(response.body);
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("rejects enabled POST bodies before parser proof when active account scope is missing or invalid", async () => {
    const accountScopeCases = [
      {
        label: "no active membership",
        memberships: [],
        expectedStatus: "active_account_required",
        expectedReasons: ["active_account_scope_required", "send_dispatch_forbidden"]
      },
      {
        label: "inactive membership",
        memberships: [
          membership("acct-synthetic-doctor-office", "doctor_office", "operator", {
            membershipStatus: "revoked",
            active: false
          })
        ],
        expectedStatus: "active_account_required",
        expectedReasons: ["active_account_scope_required", "send_dispatch_forbidden"]
      },
      {
        label: "ambiguous active memberships",
        memberships: [membership(), membership("acct-synthetic-demo", "demo", "operator")],
        expectedStatus: "active_account_required",
        expectedReasons: ["active_account_scope_required", "send_dispatch_forbidden"]
      },
      {
        label: "below-operator active membership",
        memberships: [membership("acct-synthetic-doctor-office", "doctor_office", "viewer")],
        expectedStatus: "forbidden_role",
        expectedReasons: ["operator_role_required", "send_dispatch_forbidden"]
      },
      {
        label: "invalid active membership scope",
        memberships: [
          membership("acct-synthetic-doctor-office", "doctor_office", "operator", {
            userId: " "
          })
        ],
        expectedStatus: "active_account_required",
        expectedReasons: ["active_account_scope_required", "send_dispatch_forbidden"]
      }
    ] as const;

    for (const accountScopeCase of accountScopeCases) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      let fetchCalls = 0;
      const fetchFn: FetchFn = async () => {
        fetchCalls += 1;
        throw new Error("fetch must not be called by CaseProof external exchange account-scope POST proof");
      };
      accountStore.membershipsByUser.set(actorUserId, accountScopeCase.memberships);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore,
        fetchFn
      });

      try {
        for (const candidate of postCandidateRoutes) {
          const response = await app.inject({
            method: candidate.method,
            url: candidate.url,
            headers: { ...operatorHeaders, "content-type": "application/json" },
            payload: JSON.stringify(validRequestBodyForOperation(candidate.operation))
          });

          expect(response.statusCode, `${accountScopeCase.label} ${candidate.url}`).toBe(403);
          const body = response.json() as {
            policy: Record<string, unknown>;
            requestBodySchema?: unknown;
          };
          expect(body).toMatchObject({
            policy: {
              status: accountScopeCase.expectedStatus,
              httpStatus: 403,
              routePolicyAllowed: false,
              reasonCodes: accountScopeCase.expectedReasons
            }
          });
          expect(body).not.toHaveProperty("requestBodySchema");
          expect(response.body).not.toContain("acct-synthetic-doctor-office");
          expect(response.body).not.toContain(actorUserId);
          expectNoRequestBodyIdentifierEcho(response.body);
        }

        expectOnlyListMembershipLookups(accountStore, postCandidateRoutes.map(() => actorUserId));
        expectNoLabDirectoryLookups(labDirectoryStore);
        expect(fetchCalls).toBe(0);
      } finally {
        await app.close();
      }
    }
  });

  it("rejects enabled POST query metadata before account lookup or parser proof", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by CaseProof external exchange POST query proof");
    };
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      fetchFn
    });

    try {
      for (const candidate of postCandidateRoutes) {
        const response = await app.inject({
          method: candidate.method,
          url: `${candidate.url}?accountId=acct-attacker&userId=attacker&role=admin&sendApproved=true`,
          headers: { ...operatorHeaders, "content-type": "application/json" },
          payload: JSON.stringify(validRequestBodyForOperation(candidate.operation))
        });

        expect(response.statusCode, candidate.url).toBe(400);
        const body = response.json() as {
          policy: Record<string, unknown>;
          requestBodySchema?: unknown;
        };
        expect(body).toMatchObject({
          policy: {
            status: "invalid_request",
            httpStatus: 400,
            routePolicyAllowed: false,
            reasonCodes: ["invalid_request", "send_dispatch_forbidden"]
          }
        });
        expect(body).not.toHaveProperty("requestBodySchema");
        expect(response.body).not.toContain("acct-attacker");
        expect(response.body).not.toContain("sendApproved");
        expect(response.body).not.toContain(actorUserId);
        expectNoRequestBodyIdentifierEcho(response.body);
      }

      expectOnlyListMembershipLookups(accountStore, []);
      expectNoLabDirectoryLookups(labDirectoryStore);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("fails closed on enabled malformed, oversized, unsupported, and risky bodies across POST candidates", async () => {
    const bodyCases = [
      {
        label: "malformed-json",
        config: { requestBodyLimitBytes: 512 },
        headers: { "content-type": "application/json" },
        payload: "{"
      },
      {
        label: "oversized-json",
        config: { requestBodyLimitBytes: 32 },
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ rawDeliveryPayload: "x".repeat(2048) })
      },
      {
        label: "multipart",
        config: { requestBodyLimitBytes: 512 },
        headers: { "content-type": "multipart/form-data; boundary=caseproof" },
        payload: "--caseproof\r\nContent-Disposition: form-data; name=\"file\"; filename=\"case.jpg\"\r\n\r\nbytes\r\n--caseproof--"
      },
      {
        label: "binary",
        config: { requestBodyLimitBytes: 512 },
        headers: { "content-type": "application/octet-stream" },
        payload: Buffer.from([0, 1, 2, 3, 4])
      },
      {
        label: "phi-shaped",
        config: { requestBodyLimitBytes: 512 },
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({
          schemaVersion: "caseproof.externalExchangeDraftRequest.v1",
          patientName: "SYNTHETIC ONLY",
          publicUrl: "https://example.invalid/case",
          prompt: "synthetic",
          providerPayload: { channel: "sms" }
        })
      }
    ] as const;

    for (const candidate of postCandidateRoutes) {
      for (const bodyCase of bodyCases) {
        const accountStore = new FakeCaseProofAccountStore();
        const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
        accountStore.membershipsByUser.set(actorUserId, [membership()]);
        const app = buildApp({
          config: testConfig({ caseProofExternalExchangeEnabled: true, ...bodyCase.config }),
          caseProofAccountStore: accountStore,
          caseProofLabDirectoryStore: labDirectoryStore
        });

        try {
          const response = await app.inject({
            method: candidate.method,
            url: candidate.url,
            headers: { ...operatorHeaders, ...bodyCase.headers },
            payload: bodyCase.payload
          });

          expect([400, 413, 415], `${candidate.operation} ${bodyCase.label}`).toContain(response.statusCode);
          expect(response.body).not.toContain("Unexpected");
          expect(response.body).not.toContain("FST_ERR");
          expect(response.body).not.toContain("SYNTHETIC ONLY");
          expect(response.body).not.toContain("https://example.invalid/case");
          expect(response.body).not.toContain("providerPayload");
          expectNoRequestBodyIdentifierEcho(response.body);
          expectOnlyListMembershipLookups(accountStore, [actorUserId]);
          expectNoLabDirectoryLookups(labDirectoryStore);
        } finally {
          await app.close();
        }
      }
    }
  });

  it("rejects enabled spoofed query metadata before account lookup", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: accountStore
    });

    try {
      const queryResponse = await app.inject({
        method: "GET",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic?accountId=acct-attacker&userId=attacker&role=admin&sendApproved=true",
        headers: operatorHeaders
      });
      expect(queryResponse.statusCode).toBe(400);
      expect(queryResponse.json()).toMatchObject({
        policy: {
          status: "invalid_request",
          httpStatus: 400,
          routePolicyAllowed: false,
          reasonCodes: ["invalid_request", "send_dispatch_forbidden"]
        }
      });
      expect(queryResponse.body).not.toContain("acct-attacker");
      expectOnlyListMembershipLookups(accountStore, []);
    } finally {
      await app.close();
    }
  });

  it("fails closed on enabled unauthenticated requests, viewer actors, and inactive or ambiguous account scopes", async () => {
    const unauthenticatedStore = new FakeCaseProofAccountStore();
    const unauthenticatedApp = buildApp({
      config: testConfig({
        caseProofExternalExchangeEnabled: true,
        devAuthEnabled: false,
        syncApiToken: "synthetic-token-with-enough-length"
      }),
      caseProofAccountStore: unauthenticatedStore
    });

    try {
      const response = await unauthenticatedApp.inject({
        method: "GET",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic"
      });

      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({
        policy: {
          status: "unauthenticated",
          httpStatus: 401,
          routePolicyAllowed: false,
          reasonCodes: ["authentication_required", "send_dispatch_forbidden"]
        }
      });
      expectOnlyListMembershipLookups(unauthenticatedStore, []);
    } finally {
      await unauthenticatedApp.close();
    }

    const viewerStore = new FakeCaseProofAccountStore();
    const viewerApp = buildApp({
      config: testConfig({ caseProofExternalExchangeEnabled: true }),
      caseProofAccountStore: viewerStore
    });

    try {
      const response = await viewerApp.inject({
        method: "GET",
        url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
        headers: {
          "x-dev-user": actorUserId,
          "x-dev-role": "viewer"
        }
      });

      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: "insufficient_role" });
      expectOnlyListMembershipLookups(viewerStore, []);
    } finally {
      await viewerApp.close();
    }

    for (const memberships of [
      [],
      [
        membership("acct-synthetic-doctor-office", "doctor_office", "operator", {
          membershipStatus: "revoked",
          active: false
        })
      ],
      [membership(), membership("acct-synthetic-demo", "demo", "operator")],
      [membership("acct-synthetic-doctor-office", "doctor_office", "viewer")],
      [
        membership("acct-synthetic-doctor-office", "doctor_office", "operator", {
          userId: " "
        })
      ]
    ]) {
      const accountStore = new FakeCaseProofAccountStore();
      accountStore.membershipsByUser.set(actorUserId, memberships);
      const app = buildApp({
        config: testConfig({ caseProofExternalExchangeEnabled: true }),
        caseProofAccountStore: accountStore
      });

      try {
        const response = await app.inject({
          method: "GET",
          url: "/v1/caseproof/external-exchange/drafts/draft:synthetic",
          headers: operatorHeaders
        });

        expect(response.statusCode).toBe(403);
        const policy = (response.json() as { policy: { status: string; routePolicyAllowed: boolean } }).policy;
        expect(["active_account_required", "forbidden_role"]).toContain(policy.status);
        expect(policy.routePolicyAllowed).toBe(false);
        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      } finally {
        await app.close();
      }
    }
  });

  it("keeps the read-draft GET store slot limited to account-scoped detail reads", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");
    const readHandlerMatch = routeSource.match(
      /function readDraftHandler\([\s\S]*?\n\}\r?\n\r?\nexport function registerCaseProofExternalExchangeRoutes/u
    );
    expect(readHandlerMatch).not.toBeNull();
    const readHandlerSource = readHandlerMatch?.[0] ?? "";

    expect(routeSource.match(/readDraftHandler\(config,\s*draftStore\)/gu)?.length).toBe(1);
    expect(readHandlerSource).toContain(
      "draftReadStore.getPreparedDraftById(\n          context.activeAccountScope.accountId,\n          context.requestedDraftId\n        )"
    );
    expect(readHandlerSource).toContain("draftReadContextByRequest.delete(request)");
    expect(readHandlerSource).toContain("evaluateCaseProofExternalExchangeDraftReadContract");
    expect(readHandlerSource).toContain("sendDraftRead(reply, context.policy, draftRead)");
    expect(readHandlerSource).not.toMatch(
      /\b(?:findPreparedDraftByIdempotencyDigest|listPreparedDraftsForSourceAccount|createPreparedDraftIfAbsent|transitionPreparedDraftToTerminalState|getDraftSourceFacts|draftSourceRetriever|requestBodyParserProofHandler)\b/u
    );
    expect(readHandlerSource).not.toMatch(
      /\b(?:getLabDirectoryEntryById|listLabDirectoryEntriesForAccount|listSelectableLabDirectoryEntriesForAccount)\b/u
    );
    expect(readHandlerSource).not.toMatch(
      /\b(?:fetch|sendDispatch|labExchange|statusEventWrite|labAcceptance|publicUrl|signedUrl|upload|download|fileBytes|OpenAI|AI_PROXY|model|prompt|ocr|patient|providerPayload)\b/u
    );
    expect(readHandlerSource).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|SELECT)\s+/u);
  });

  it("keeps external-exchange route registration tuples pinned to their narrow handlers", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");
    const registrationMatch = routeSource.match(/export function registerCaseProofExternalExchangeRoutes[\s\S]*?\n\}/u);
    expect(registrationMatch).not.toBeNull();
    const registrationSource = registrationMatch?.[0] ?? "";
    const routeBlocks = Array.from(
      registrationSource.matchAll(/\bapp\.(?<method>get|post)\(\s*"(?<path>[^"]+)"(?<body>[\s\S]*?)\n  \);/gu)
    ).map((match) => ({
      method: match.groups?.method ?? "",
      path: match.groups?.path ?? "",
      body: match.groups?.body ?? ""
    }));

    expect(routeBlocks.map(({ method, path }) => ({ method, path }))).toEqual([
      { method: "post", path: "/v1/caseproof/external-exchange/drafts" },
      { method: "get", path: "/v1/caseproof/external-exchange/drafts/:draftId" },
      { method: "post", path: "/v1/caseproof/external-exchange/drafts/:draftId/confirm" },
      { method: "post", path: "/v1/caseproof/external-exchange/drafts/:draftId/cancel" }
    ]);

    const expectations = [
      {
        label: "create draft",
        policy: 'routePolicyGate(config, accountStore, "create_draft", "POST", "metadata_only_draft_request")',
        handler: "requestBodyParserProofHandler(draftSourceRetriever, draftStore)"
      },
      {
        label: "read draft",
        policy: 'routePolicyGate(config, accountStore, "read_draft", "GET", "none",',
        handler: "readDraftHandler(config, draftStore)",
        extra: "handoffAllowedNoBody: true"
      },
      {
        label: "confirm draft",
        policy:
          'routePolicyGate(config, accountStore, "confirm_draft", "POST", "metadata_only_staff_confirmation")',
        handler: "requestBodyParserProofHandler(draftSourceRetriever, undefined, draftStore)"
      },
      {
        label: "cancel draft",
        policy: 'routePolicyGate(config, accountStore, "cancel_draft", "POST", "metadata_only_cancellation")',
        handler: "requestBodyParserProofHandler(draftSourceRetriever, undefined, draftStore)"
      }
    ] as const;

    for (const [index, expectation] of expectations.entries()) {
      const routeBlock = routeBlocks[index];
      expect(routeBlock?.body, expectation.label).toContain("onRequest:");
      expect(routeBlock?.body, expectation.label).toContain(expectation.policy);
      expect(routeBlock?.body, expectation.label).toContain(expectation.handler);
      if ("extra" in expectation) {
        expect(routeBlock?.body, expectation.label).toContain(expectation.extra);
      }
    }

    expect(routeBlocks[0]?.body).not.toContain("undefined, draftStore");
    expect(routeBlocks[1]?.body).not.toContain("requestBodyParserProofHandler");
    expect(routeBlocks[2]?.body).not.toContain("metadata_only_cancellation");
    expect(routeBlocks[3]?.body).not.toContain("metadata_only_staff_confirmation");
  });

  it("keeps the route-local parser proof static shape narrow", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");
    const appSource = readRepoFile("sync-backend/src/app.ts");

    expect(routeSource.match(/\bapp\.(?:get|post)\s*\(/gu)?.length).toBe(4);
    expect(routeSource).toContain('"/v1/caseproof/external-exchange/drafts"');
    expect(routeSource).toContain('"/v1/caseproof/external-exchange/drafts/:draftId"');
    expect(routeSource).toContain('"/v1/caseproof/external-exchange/drafts/:draftId/confirm"');
    expect(routeSource).toContain('"/v1/caseproof/external-exchange/drafts/:draftId/cancel"');
    expect(routeSource).toContain("onRequest: routePolicyGate");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeRoutePolicy");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeRequestBodySchema");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftReadContract");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftPreparationHandoffContract");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftAssemblyContract");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftWriteReadinessContract");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftServerFactSourcesContract");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftServerFactDerivationContract");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftServerFactsContract");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftPreparationContract");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftPreflightContract");
    expect(routeSource).toContain("sanitizeDraftPreflightResult");
    expect(routeSource).toContain("findPreparedDraftByIdempotencyDigest");
    expect(routeSource).toContain("isCaseProofExternalExchangeDraftIdempotencyAmbiguityError");
    expect(routeSource).not.toContain("listPreparedDraftsForSourceAccount(sourceAccountId)");
    expect(routeSource).toContain("requestBodyParserProofHandler");
    expect(routeSource).toContain("requestBodyPolicyByRequest");
    expect(routeSource).toContain("requestBodyContextByRequest");
    expect(routeSource).toContain("readDraftHandler");
    expect(routeSource).toContain("draftReadContextByRequest");
    expect(routeSource).toContain("draftStore?: CaseProofExternalExchangeDraftWriteStore");
    expect(routeSource).toContain("terminalDraftStore?: CaseProofExternalExchangeDraftTerminalWriteStore");
    expect(routeSource).toContain("readPreparedDraftForTerminalTransition");
    expect(routeSource).toContain("getPreparedDraftById(sourceAccountId, requestedDraftId)");
    expect(routeSource).toContain("createPreparedDraftIfAbsent(candidate)");
    expect(routeSource).toContain("sanitizePreparedDraftWriteResult");
    expect(routeSource.match(/requestBodyParserProofHandler\(draftSourceRetriever,\s*draftStore\)/gu)?.length).toBe(1);
    expect(routeSource.match(/requestBodyParserProofHandler\(draftSourceRetriever,\s*undefined,\s*draftStore\)/gu)?.length).toBe(2);
    expect(routeSource.match(/\brequest\.body\b/gu)?.length).toBe(1);
    expect(routeSource).toContain("config.caseProofExternalExchangeEnabled");
    expect(routeSource).toContain("listMembershipsForUser(userId)");
    expect(routeSource).not.toMatch(
      /\b(?:decideCaseProofRouting|reviewCasePacketWithTemplate|mapCaseProofLabDirectoryRow|assertLabDirectoryRowTrustedIdentityRules|getLabDirectoryEntryById|listLabDirectoryEntriesForAccount|listSelectableLabDirectoryEntriesForAccount)\s*\(/u
    );
    expect(routeSource).not.toMatch(/\brequireRole\b|\brequest\.query\b|\brequest\.actor\b/u);
    expect(routeSource).not.toMatch(/\bpreValidation\b|\bpreHandler\b|\baddContentTypeParser\b|\bJSON\.parse\b|bodySchema|schema:\s*\{/u);
    expect(routeSource).not.toMatch(/\b(?:SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\s+/iu);
    expect(routeSource).not.toMatch(/\b(?:fetch|mailto|twilio|sendgrid|smtp|webhook|EDI|portal|publicUrl|signedUrl|upload|download|fileBytes|base64|OpenAI|AI_PROXY|AIProxy|model|prompt|ocr|patient|caseNote|credentialedUrl|rawPrompt|rawResponse|providerPayload)\b/u);
    expect(
      appSource.match(
        /registerCaseProofExternalExchangeRoutes\(\s*app,\s*config,\s*resolvedCaseProofAccountStore,\s*resolvedCaseProofExternalExchangeDraftStore,\s*caseProofExternalExchangeDraftSourceRetriever\s*\)/gu
      )?.length
    ).toBe(1);
  });
});
