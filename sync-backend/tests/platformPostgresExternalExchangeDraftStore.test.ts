import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CaseProofExternalExchangeDraftIdempotencyAmbiguityError,
  PostgresCaseProofExternalExchangeDraftStore,
  type CaseProofExternalExchangePreparedDraftWriteCandidate,
  type CaseProofExternalExchangeTerminalDraftWriteCandidate,
  type CaseProofExternalExchangeDraftStoreConnectionProvider,
  type CaseProofExternalExchangeDraftStoreQueryClient
} from "../src/platform/caseProofPostgresExternalExchangeDraftStore";
import {
  deniedCaseProofPersistenceFieldNames,
  findDeniedCaseProofPersistenceFieldNames
} from "../src/platform/accountPersistenceContract";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const now = "2026-06-21T12:00:00.000Z";
const later = "2026-06-21T12:05:00.000Z";
const sourceAccountId = "acct-synthetic-doctor-office";
const foreignAccountId = "acct-synthetic-other-office";

class QueueingPool implements CaseProofExternalExchangeDraftStoreQueryClient {
  readonly queries: { text: string; values?: unknown[] }[] = [];
  shouldThrowOnInsert = false;

  constructor(private readonly queuedRows: Record<string, unknown>[][] = []) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    if (this.shouldThrowOnInsert && /\bINSERT\s+INTO\s+caseproof_external_exchange_drafts\b/iu.test(text)) {
      throw new Error("synthetic insert failure");
    }
    return { rows: this.queuedRows.shift() ?? [] };
  }
}

class QueueingTransactionClient implements CaseProofExternalExchangeDraftStoreQueryClient {
  readonly queries: { text: string; values?: unknown[] }[] = [];
  shouldThrowOnInsert = false;
  releaseCount = 0;

  constructor(private readonly queuedRows: Record<string, unknown>[][] = []) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    if (this.shouldThrowOnInsert && /\bINSERT\s+INTO\s+caseproof_external_exchange_drafts\b/iu.test(text)) {
      throw new Error("synthetic insert failure");
    }
    return { rows: this.queuedRows.shift() ?? [] };
  }

  release(): void {
    this.releaseCount += 1;
  }
}

class ConnectedQueueingPool implements CaseProofExternalExchangeDraftStoreConnectionProvider {
  readonly queries: { text: string; values?: unknown[] }[] = [];
  readonly transactionClient: QueueingTransactionClient;
  connectCount = 0;

  constructor(queuedRows: Record<string, unknown>[][] = []) {
    this.transactionClient = new QueueingTransactionClient(queuedRows);
  }

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    throw new Error("pool.query must not be used for prepared-draft transactions");
  }

  async connect(): Promise<QueueingTransactionClient> {
    this.connectCount += 1;
    return this.transactionClient;
  }
}

function draftRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "draft-synthetic-caseproof",
    created_by_account_id: sourceAccountId,
    source_account_id: sourceAccountId,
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

function writeCandidate(
  overrides: Partial<CaseProofExternalExchangePreparedDraftWriteCandidate> = {}
): CaseProofExternalExchangePreparedDraftWriteCandidate {
  return Object.freeze({
    draftId: "draft-synthetic-caseproof",
    createdByAccountId: sourceAccountId,
    sourceAccountId,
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
    ...overrides
  });
}

function terminalCandidate(
  overrides: Partial<CaseProofExternalExchangeTerminalDraftWriteCandidate> = {}
): CaseProofExternalExchangeTerminalDraftWriteCandidate {
  return Object.freeze({
    sourceAccountId,
    draftId: "draft-synthetic-caseproof",
    requestedTransition: "confirm",
    toDraftState: "confirmed",
    draftVersion: now,
    idempotencyKeyDigest: "digest:synthetic-idempotency",
    terminalAt: later,
    synthetic: true,
    ...overrides
  });
}

function normalizedSql(sql: string): string {
  return sql.replace(/\s+/gu, " ").trim();
}

function lastQuery(pool: QueueingPool): string {
  return pool.queries[pool.queries.length - 1]?.text ?? "";
}

function lastTransactionQuery(pool: ConnectedQueueingPool): string {
  const queries = pool.transactionClient.queries;
  return queries[queries.length - 1]?.text ?? "";
}

function collectKeys(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(collectKeys);
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, nested]) => [key, ...collectKeys(nested)]);
  }
  return [];
}

function withoutOperationalSwitches(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withoutOperationalSwitches);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !key.endsWith("Allowed"))
        .map(([key, nested]) => [key, withoutOperationalSwitches(nested)])
    );
  }
  return value;
}

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(pathname: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(resolve(repoRoot, pathname)).sort()) {
    const fullPath = resolve(repoRoot, pathname, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      files.push(...sourceFilesUnder(relativeRepoPath(fullPath)));
    } else if (entry.endsWith(".ts")) {
      files.push(relativeRepoPath(fullPath));
    }
  }

  return files;
}

describe("Postgres CaseProof external exchange draft store", () => {
  it("implements only the approved prepared-draft read and create surface", () => {
    expect(Object.getOwnPropertyNames(PostgresCaseProofExternalExchangeDraftStore.prototype).sort()).toEqual([
      "constructor",
      "createPreparedDraftIfAbsent",
      "findPreparedDraftByIdempotencyDigest",
      "getPreparedDraftById",
      "listPreparedDraftsForSourceAccount",
      "transitionPreparedDraftToTerminalState"
    ]);
  });

  it("creates one synthetic prepared draft with an advisory transaction lock and explicit columns", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [],
      [draftRow()]
    ]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    const result = await store.createPreparedDraftIfAbsent(writeCandidate());

    expect(result).toMatchObject({
      status: "created",
      draft: {
        draftId: "draft-synthetic-caseproof",
        sourceAccountId,
        draftState: "prepared",
        synthetic: true,
        active: true,
        deleted: false,
        draftPersistenceAllowed: false,
        writesAllowed: false,
        sendDispatchAllowed: false,
        labExchangeAllowed: false,
        productionPhiEntryAllowed: false
      }
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.draft)).toBe(true);
    expect(normalizedSql(pool.queries[0].text)).toBe("BEGIN");
    expect(normalizedSql(pool.queries[1].text)).toBe(
      "SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))"
    );
    expect(pool.queries[1].values).toEqual([sourceAccountId, "digest:synthetic-idempotency"]);
    expect(normalizedSql(pool.queries[2].text)).toContain(
      "FROM caseproof_external_exchange_drafts WHERE source_account_id = $1 AND idempotency_key_digest = $2 AND draft_state = 'prepared' AND deleted_at IS NULL"
    );
    const insert = normalizedSql(pool.queries[3].text);
    expect(insert).toContain("INSERT INTO caseproof_external_exchange_drafts");
    expect(insert).toContain("id, created_by_account_id, source_account_id, target_lab_id");
    expect(insert).toContain("confirmed_at, cancelled_at, deleted_at");
    expect(insert).toContain("RETURNING id, created_by_account_id, source_account_id");
    expect(insert).not.toMatch(/SELECT\s+\*/iu);
    expect(insert).not.toMatch(/\bON\s+CONFLICT\b/iu);
    expect(pool.queries[3].values).toEqual([
      "draft-synthetic-caseproof",
      sourceAccountId,
      sourceAccountId,
      "lab-synthetic-caseproof",
      "lab-dir-synthetic-caseproof",
      "acct-synthetic-caseproof-lab",
      "packet-synthetic-reviewed",
      "decision:packet-synthetic-reviewed:lab-synthetic-caseproof",
      "routing-v1",
      "review-v1",
      "caseproof_packet_submission",
      "caseproof_internal",
      "prepared",
      "digest:synthetic-idempotency",
      true,
      now,
      now,
      null,
      null,
      null
    ]);
    expect(normalizedSql(pool.queries[4].text)).toBe("COMMIT");
  });

  it("uses one leased Postgres client for the prepared-draft write transaction", async () => {
    const pool = new ConnectedQueueingPool([
      [],
      [],
      [],
      [draftRow()]
    ]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    const result = await store.createPreparedDraftIfAbsent(writeCandidate());

    expect(result.status).toBe("created");
    expect(pool.connectCount).toBe(1);
    expect(pool.queries).toEqual([]);
    expect(pool.transactionClient.releaseCount).toBe(1);
    expect(pool.transactionClient.queries.map((query) => normalizedSql(query.text))).toEqual([
      "BEGIN",
      "SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))",
      expect.stringContaining("FROM caseproof_external_exchange_drafts WHERE source_account_id = $1"),
      expect.stringContaining("INSERT INTO caseproof_external_exchange_drafts"),
      "COMMIT"
    ]);
  });

  it("rolls back and releases the leased client when a connected transaction fails", async () => {
    const pool = new ConnectedQueueingPool([
      [],
      [],
      []
    ]);
    pool.transactionClient.shouldThrowOnInsert = true;
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    await expect(store.createPreparedDraftIfAbsent(writeCandidate())).resolves.toMatchObject({
      status: "blocked",
      draft: null
    });
    expect(pool.connectCount).toBe(1);
    expect(pool.queries).toEqual([]);
    expect(pool.transactionClient.releaseCount).toBe(1);
    expect(normalizedSql(lastTransactionQuery(pool))).toBe("ROLLBACK");
  });

  it("transitions one synthetic prepared draft to confirmed or cancelled with an account-scoped terminal update", async () => {
    const confirmPool = new QueueingPool([
      [],
      [draftRow({ draft_state: "confirmed", updated_at: later, confirmed_at: later })]
    ]);
    const confirmStore = new PostgresCaseProofExternalExchangeDraftStore(confirmPool);

    const confirmed = await confirmStore.transitionPreparedDraftToTerminalState(terminalCandidate());

    expect(confirmed).toMatchObject({
      status: "transitioned",
      draft: {
        draftId: "draft-synthetic-caseproof",
        sourceAccountId,
        draftState: "confirmed",
        synthetic: true,
        active: false,
        deleted: false,
        confirmedAt: later,
        cancelledAt: null,
        draftPersistenceAllowed: false,
        writesAllowed: false,
        sendDispatchAllowed: false,
        labExchangeAllowed: false,
        productionPhiEntryAllowed: false
      }
    });
    expect(Object.isFrozen(confirmed)).toBe(true);
    expect(Object.isFrozen(confirmed.draft)).toBe(true);
    expect(normalizedSql(confirmPool.queries[0].text)).toBe("BEGIN");
    const update = normalizedSql(confirmPool.queries[1].text);
    expect(update).toContain("UPDATE caseproof_external_exchange_drafts");
    expect(update).toContain("SET draft_state = $3");
    expect(update).toContain("confirmed_at = CASE WHEN $3 = 'confirmed' THEN $4 ELSE confirmed_at END");
    expect(update).toContain("cancelled_at = CASE WHEN $3 = 'cancelled' THEN $4 ELSE cancelled_at END");
    expect(update).toContain("updated_at = $4");
    expect(update).toContain("WHERE source_account_id = $1");
    expect(update).toContain("AND id = $2");
    expect(update).toContain("AND draft_state = 'prepared'");
    expect(update).toContain("AND updated_at = $5");
    expect(update).toContain("AND confirmed_at IS NULL");
    expect(update).toContain("AND cancelled_at IS NULL");
    expect(update).toContain("AND deleted_at IS NULL");
    expect(update).toContain("AND synthetic = TRUE");
    expect(update).toContain("RETURNING id, created_by_account_id, source_account_id");
    expect(update).not.toMatch(/SELECT\s+\*/iu);
    expect(update).not.toMatch(/\bON\s+CONFLICT\b/iu);
    expect(confirmPool.queries[1].values).toEqual([
      sourceAccountId,
      "draft-synthetic-caseproof",
      "confirmed",
      later,
      now
    ]);
    expect(normalizedSql(confirmPool.queries[2].text)).toBe("COMMIT");

    const cancelPool = new QueueingPool([
      [],
      [draftRow({ draft_state: "cancelled", updated_at: later, cancelled_at: later })]
    ]);
    const cancelStore = new PostgresCaseProofExternalExchangeDraftStore(cancelPool);

    const cancelled = await cancelStore.transitionPreparedDraftToTerminalState(
      terminalCandidate({
        requestedTransition: "cancel",
        toDraftState: "cancelled"
      })
    );

    expect(cancelled).toMatchObject({
      status: "transitioned",
      draft: {
        draftState: "cancelled",
        active: false,
        confirmedAt: null,
        cancelledAt: later
      }
    });
    expect(cancelPool.queries[1].values).toEqual([
      sourceAccountId,
      "draft-synthetic-caseproof",
      "cancelled",
      later,
      now
    ]);
    expect(normalizedSql(cancelPool.queries[2].text)).toBe("COMMIT");
  });

  it("fails closed when terminal transition candidates are invalid or the prepared row is stale, missing, or ambiguous", async () => {
    const invalidPool = new QueueingPool();
    const invalidStore = new PostgresCaseProofExternalExchangeDraftStore(invalidPool);

    await expect(
      invalidStore.transitionPreparedDraftToTerminalState(terminalCandidate({ toDraftState: "cancelled" }))
    ).resolves.toMatchObject({ status: "blocked", draft: null });
    expect(invalidPool.queries).toEqual([]);

    const stalePool = new QueueingPool([[], []]);
    const staleStore = new PostgresCaseProofExternalExchangeDraftStore(stalePool);

    await expect(
      staleStore.transitionPreparedDraftToTerminalState(terminalCandidate({ draftVersion: "2026-06-21T11:59:00.000Z" }))
    ).resolves.toMatchObject({ status: "blocked", draft: null });
    expect(normalizedSql(lastQuery(stalePool))).toBe("ROLLBACK");

    const foreignAccountPool = new QueueingPool([[], []]);
    const foreignAccountStore = new PostgresCaseProofExternalExchangeDraftStore(foreignAccountPool);

    await expect(
      foreignAccountStore.transitionPreparedDraftToTerminalState(terminalCandidate({ sourceAccountId: foreignAccountId }))
    ).resolves.toMatchObject({ status: "blocked", draft: null });
    expect(foreignAccountPool.queries[1].values).toEqual([
      foreignAccountId,
      "draft-synthetic-caseproof",
      "confirmed",
      later,
      now
    ]);
    expect(normalizedSql(lastQuery(foreignAccountPool))).toBe("ROLLBACK");

    const ambiguousPool = new QueueingPool([
      [],
      [
        draftRow({ draft_state: "confirmed", updated_at: later, confirmed_at: later }),
        draftRow({ id: "draft-synthetic-duplicate", draft_state: "confirmed", updated_at: later, confirmed_at: later })
      ]
    ]);
    const ambiguousStore = new PostgresCaseProofExternalExchangeDraftStore(ambiguousPool);

    await expect(
      ambiguousStore.transitionPreparedDraftToTerminalState(terminalCandidate())
    ).resolves.toMatchObject({ status: "blocked", draft: null });
    expect(normalizedSql(lastQuery(ambiguousPool))).toBe("ROLLBACK");
  });

  it("returns an idempotent existing prepared draft for identical stable metadata", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [
        draftRow({
          id: "draft-synthetic-existing",
          created_at: "2026-06-21T11:00:00.000Z",
          updated_at: later
        })
      ]
    ]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    const result = await store.createPreparedDraftIfAbsent(writeCandidate());

    expect(result.status).toBe("idempotent_existing");
    expect(result.draft).toMatchObject({
      draftId: "draft-synthetic-existing",
      sourceAccountId,
      idempotencyKeyDigest: "digest:synthetic-idempotency"
    });
    expect(pool.queries.some((query) => /\bINSERT\s+INTO\b/iu.test(query.text))).toBe(false);
    expect(normalizedSql(lastQuery(pool))).toBe("COMMIT");
  });

  it("fails closed for duplicate active matches, metadata conflicts, invalid candidates, and insert failures", async () => {
    const duplicatePool = new QueueingPool([
      [],
      [],
      [draftRow(), draftRow({ id: "draft-synthetic-duplicate" })]
    ]);
    const duplicateStore = new PostgresCaseProofExternalExchangeDraftStore(duplicatePool);

    await expect(duplicateStore.createPreparedDraftIfAbsent(writeCandidate())).resolves.toMatchObject({
      status: "blocked",
      draft: null
    });
    expect(duplicatePool.queries.some((query) => /\bINSERT\s+INTO\b/iu.test(query.text))).toBe(false);
    expect(normalizedSql(lastQuery(duplicatePool))).toBe("ROLLBACK");

    const conflictPool = new QueueingPool([
      [],
      [],
      [draftRow({ routing_decision_version: "routing-v2" })]
    ]);
    const conflictStore = new PostgresCaseProofExternalExchangeDraftStore(conflictPool);

    await expect(conflictStore.createPreparedDraftIfAbsent(writeCandidate())).resolves.toMatchObject({
      status: "blocked",
      draft: null
    });
    expect(conflictPool.queries.some((query) => /\bINSERT\s+INTO\b/iu.test(query.text))).toBe(false);
    expect(normalizedSql(lastQuery(conflictPool))).toBe("ROLLBACK");

    const invalidPool = new QueueingPool();
    const invalidStore = new PostgresCaseProofExternalExchangeDraftStore(invalidPool);

    await expect(
      invalidStore.createPreparedDraftIfAbsent(
        writeCandidate({ createdByAccountId: "acct-synthetic-different" })
      )
    ).resolves.toMatchObject({ status: "blocked", draft: null });
    expect(invalidPool.queries).toEqual([]);

    const failingPool = new QueueingPool([
      [],
      [],
      []
    ]);
    failingPool.shouldThrowOnInsert = true;
    const failingStore = new PostgresCaseProofExternalExchangeDraftStore(failingPool);

    await expect(failingStore.createPreparedDraftIfAbsent(writeCandidate())).resolves.toMatchObject({
      status: "blocked",
      draft: null
    });
    expect(normalizedSql(lastQuery(failingPool))).toBe("ROLLBACK");
  });

  it("gets one prepared draft by source account and draft id with an explicit column list", async () => {
    const pool = new QueueingPool([[draftRow()]]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    const draft = await store.getPreparedDraftById(sourceAccountId, "draft-synthetic-caseproof");

    expect(draft).toMatchObject({
      draftId: "draft-synthetic-caseproof",
      sourceAccountId,
      draftState: "prepared",
      active: true,
      deleted: false,
      draftPersistenceAllowed: false,
      writesAllowed: false,
      sendDispatchAllowed: false,
      labExchangeAllowed: false
    });
    expect(Object.isFrozen(draft)).toBe(true);

    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain(
      "SELECT id, created_by_account_id, source_account_id, target_lab_id, target_lab_directory_entry_id, linked_caseproof_account_id, reviewed_packet_id, routing_decision_id, routing_decision_version, packet_review_version, action_class, delivery_channel, draft_state, idempotency_key_digest, synthetic, created_at, updated_at, confirmed_at, cancelled_at, deleted_at"
    );
    expect(query).toContain("FROM caseproof_external_exchange_drafts");
    expect(query).toContain("source_account_id = $1");
    expect(query).toContain("id = $2");
    expect(query).toContain("draft_state = 'prepared'");
    expect(query).toContain("deleted_at IS NULL");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([sourceAccountId, "draft-synthetic-caseproof"]);
  });

  it("fails closed for missing, deleted, terminal, invalid, foreign, or ambiguous detail lookups", async () => {
    const pool = new QueueingPool([
      [],
      [draftRow({ deleted_at: later })],
      [draftRow({ draft_state: "confirmed", confirmed_at: later })],
      [draftRow({ source_account_id: foreignAccountId, created_by_account_id: foreignAccountId })],
      [draftRow({ id: "draft-synthetic-other" })],
      [draftRow({ id: "" })],
      [draftRow(), draftRow()]
    ]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    await expect(store.getPreparedDraftById(sourceAccountId, "missing")).resolves.toBeNull();
    await expect(store.getPreparedDraftById(sourceAccountId, "draft-deleted")).resolves.toBeNull();
    await expect(store.getPreparedDraftById(sourceAccountId, "draft-confirmed")).resolves.toBeNull();
    await expect(store.getPreparedDraftById(sourceAccountId, "draft-foreign")).resolves.toBeNull();
    await expect(store.getPreparedDraftById(sourceAccountId, "draft-synthetic-caseproof")).resolves.toBeNull();
    await expect(store.getPreparedDraftById(sourceAccountId, "draft-invalid")).resolves.toBeNull();
    await expect(store.getPreparedDraftById(sourceAccountId, "draft-ambiguous")).resolves.toBeNull();
  });

  it("finds prepared drafts by metadata-only idempotency digest and signals ambiguity", async () => {
    const pool = new QueueingPool([
      [draftRow()],
      [],
      [draftRow(), draftRow({ id: "draft-synthetic-duplicate" })]
    ]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    await expect(
      store.findPreparedDraftByIdempotencyDigest(sourceAccountId, "digest:synthetic-idempotency")
    ).resolves.toMatchObject({
      draftId: "draft-synthetic-caseproof",
      idempotencyKeyDigest: "digest:synthetic-idempotency"
    });
    await expect(
      store.findPreparedDraftByIdempotencyDigest(sourceAccountId, "digest:missing")
    ).resolves.toBeNull();
    await expect(
      store.findPreparedDraftByIdempotencyDigest(sourceAccountId, "digest:duplicate")
    ).rejects.toBeInstanceOf(CaseProofExternalExchangeDraftIdempotencyAmbiguityError);

    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("source_account_id = $1");
    expect(query).toContain("idempotency_key_digest = $2");
    expect(query).toContain("draft_state = 'prepared'");
    expect(query).toContain("deleted_at IS NULL");
    expect(query).toContain("ORDER BY updated_at DESC, id ASC");
    expect(pool.queries[0].values).toEqual([sourceAccountId, "digest:synthetic-idempotency"]);
  });

  it("lists account-scoped prepared drafts and excludes invalid or duplicate ids", async () => {
    const pool = new QueueingPool([
      [
        draftRow({ id: "draft-synthetic-zeta", updated_at: now }),
        draftRow({ id: "draft-synthetic-alpha", updated_at: later }),
        draftRow({ id: "draft-synthetic-foreign", source_account_id: foreignAccountId, created_by_account_id: foreignAccountId }),
        draftRow({ id: "draft-synthetic-terminal", draft_state: "cancelled", cancelled_at: later }),
        draftRow({ id: "draft-synthetic-deleted", deleted_at: later }),
        draftRow({ id: "" }),
        draftRow({ id: "draft-synthetic-duplicate" }),
        draftRow({ id: "draft-synthetic-duplicate" })
      ]
    ]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    const drafts = await store.listPreparedDraftsForSourceAccount(sourceAccountId);

    expect(drafts.map((draft) => draft.draftId)).toEqual([
      "draft-synthetic-alpha",
      "draft-synthetic-zeta"
    ]);
    expect(drafts.every((draft) => draft.sourceAccountId === sourceAccountId)).toBe(true);
    expect(Object.isFrozen(drafts)).toBe(true);
    expect(drafts.every((draft) => Object.isFrozen(draft))).toBe(true);

    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("FROM caseproof_external_exchange_drafts");
    expect(query).toContain("source_account_id = $1");
    expect(query).toContain("draft_state = 'prepared'");
    expect(query).toContain("deleted_at IS NULL");
    expect(query).toContain("ORDER BY updated_at DESC, id ASC");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([sourceAccountId]);
  });

  it("returns frozen defensive copies for detail and list reads", async () => {
    const pool = new QueueingPool([
      [draftRow()],
      [draftRow()],
      [draftRow()],
      [draftRow()]
    ]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    const firstDetail = await store.getPreparedDraftById(sourceAccountId, "draft-synthetic-caseproof");
    const secondDetail = await store.getPreparedDraftById(sourceAccountId, "draft-synthetic-caseproof");
    const firstList = await store.listPreparedDraftsForSourceAccount(sourceAccountId);
    const secondList = await store.listPreparedDraftsForSourceAccount(sourceAccountId);

    expect(firstDetail).not.toBe(secondDetail);
    expect(Object.isFrozen(firstDetail)).toBe(true);
    expect(Object.isFrozen(secondDetail)).toBe(true);
    expect(firstList).not.toBe(secondList);
    expect(firstList[0]).not.toBe(secondList[0]);
    expect(Object.isFrozen(firstList)).toBe(true);
    expect(Object.isFrozen(firstList[0])).toBe(true);
    expect(Object.isFrozen(secondList)).toBe(true);
    expect(Object.isFrozen(secondList[0])).toBe(true);
  });

  it("does not expose PHI, payload, or raw database field names from accepted outputs", async () => {
    const pool = new QueueingPool([
      [
        draftRow({
          patientName: "Not allowed",
          raw_ocr: "Not allowed",
          provider_payload: "Not allowed",
          accessToken: "not allowed"
        })
      ],
      [draftRow()]
    ]);
    const store = new PostgresCaseProofExternalExchangeDraftStore(pool);

    const output = {
      byId: await store.getPreparedDraftById(sourceAccountId, "draft-synthetic-caseproof"),
      list: await store.listPreparedDraftsForSourceAccount(sourceAccountId)
    };
    const outputKeys = collectKeys(output);

    expect(findDeniedCaseProofPersistenceFieldNames(outputKeys)).toEqual([]);
    const outputWithoutOperationalSwitches = JSON.stringify(withoutOperationalSwitches(output));
    for (const denied of deniedCaseProofPersistenceFieldNames) {
      expect(outputWithoutOperationalSwitches).not.toContain(denied);
    }
    expect(outputWithoutOperationalSwitches).not.toContain("raw_ocr");
    expect(outputWithoutOperationalSwitches).not.toContain("provider_payload");
    expect(outputWithoutOperationalSwitches).not.toContain("accessToken");
  });

  it("keeps the store narrowly wired and limited to the external exchange draft table", () => {
    const storeSource = readRepoFile("sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts");
    const runtimeFiles = [
      "sync-backend/src/app.ts",
      "sync-backend/src/config.ts",
      "sync-backend/src/db/seed.ts",
      "sync-backend/src/db/seedData.ts",
      ...sourceFilesUnder("sync-backend/src/routes")
    ];
    const runtimeSources = runtimeFiles.map(readRepoFile).join("\n");
    const storeRuntimeMatches = runtimeFiles
      .filter((file) => /caseProofPostgresExternalExchangeDraftStore|PostgresCaseProofExternalExchangeDraftStore/u.test(readRepoFile(file)))
      .sort();
    const caseProofTables = Array.from(
      new Set(
        Array.from(storeSource.matchAll(/\b(?:FROM|JOIN|INSERT\s+INTO|UPDATE)\s+(caseproof_[a-z0-9_]+)\b/giu))
          .map((match) => match[1])
      )
    ).sort();

    expect(caseProofTables).toEqual(["caseproof_external_exchange_drafts"]);
    expect(storeSource.match(/\bINSERT\s+INTO\s+caseproof_external_exchange_drafts\b/giu)?.length).toBe(1);
    expect(storeSource.match(/\bUPDATE\s+caseproof_external_exchange_drafts\b/giu)?.length).toBe(1);
    expect(storeSource).not.toMatch(/\b(DELETE|UPSERT|MERGE|ON CONFLICT)\b/iu);
    expect(storeSource).not.toMatch(/\b(CREATE|ALTER|DROP|TRUNCATE)\s+(TABLE|INDEX|SCHEMA)\b/iu);
    expect(storeSource).not.toMatch(/SELECT\s+\*/iu);
    expect(storeSource).toContain("connect()");
    expect(storeSource).toContain("transactionClient?.release()");
    expect(storeRuntimeMatches).toEqual([
      "sync-backend/src/app.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts"
    ]);
    expect(runtimeSources).not.toMatch(/CASEPROOF_EXTERNAL_EXCHANGE_ENABLED\s*=\s*true/iu);
    expect(runtimeSources).not.toMatch(/caseproof_external_exchange_drafts/iu);
  });
});
