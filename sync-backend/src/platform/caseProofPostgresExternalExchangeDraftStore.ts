import {
  mapCaseProofExternalExchangeDraftRow,
  type CaseProofExternalExchangeDraftPersistenceRecord
} from "./caseProofExternalExchangeDraftPersistenceContract";

type QueryRow = Record<string, unknown>;

export interface CaseProofExternalExchangeDraftStoreQueryClient {
  query(text: string, values?: unknown[]): Promise<{ rows: QueryRow[] }>;
}

export interface CaseProofExternalExchangeDraftStoreTransactionClient
  extends CaseProofExternalExchangeDraftStoreQueryClient {
  release(): void;
}

export interface CaseProofExternalExchangeDraftStoreConnectionProvider
  extends CaseProofExternalExchangeDraftStoreQueryClient {
  connect(): Promise<CaseProofExternalExchangeDraftStoreTransactionClient>;
}

type CaseProofExternalExchangeDraftStoreClient =
  | CaseProofExternalExchangeDraftStoreQueryClient
  | CaseProofExternalExchangeDraftStoreConnectionProvider;

export class CaseProofExternalExchangeDraftIdempotencyAmbiguityError extends Error {
  constructor() {
    super("Ambiguous active CaseProof external exchange prepared drafts for idempotency digest");
    this.name = "CaseProofExternalExchangeDraftIdempotencyAmbiguityError";
  }
}

export function isCaseProofExternalExchangeDraftIdempotencyAmbiguityError(
  error: unknown
): error is CaseProofExternalExchangeDraftIdempotencyAmbiguityError {
  return error instanceof CaseProofExternalExchangeDraftIdempotencyAmbiguityError;
}

export interface CaseProofExternalExchangeDraftReadStore {
  getPreparedDraftById(
    sourceAccountId: string,
    draftId: string
  ): Promise<CaseProofExternalExchangeDraftPersistenceRecord | null>;
  findPreparedDraftByIdempotencyDigest(
    sourceAccountId: string,
    idempotencyKeyDigest: string
  ): Promise<CaseProofExternalExchangeDraftPersistenceRecord | null>;
  listPreparedDraftsForSourceAccount(
    sourceAccountId: string
  ): Promise<readonly CaseProofExternalExchangeDraftPersistenceRecord[]>;
}

export type CaseProofExternalExchangePreparedDraftWriteStatus =
  | "created"
  | "idempotent_existing"
  | "blocked";

export interface CaseProofExternalExchangePreparedDraftWriteCandidate {
  draftId: string;
  createdByAccountId: string;
  sourceAccountId: string;
  targetLabId: string;
  targetLabDirectoryEntryId: string;
  linkedCaseProofAccountId: string | null;
  reviewedPacketId: string;
  routingDecisionId: string;
  routingDecisionVersion: string;
  packetReviewVersion: string;
  actionClass: CaseProofExternalExchangeDraftPersistenceRecord["actionClass"];
  deliveryChannel: CaseProofExternalExchangeDraftPersistenceRecord["deliveryChannel"];
  draftState: "prepared";
  idempotencyKeyDigest: string;
  synthetic: true;
  createdAt: string;
  updatedAt: string;
  confirmedAt: null;
  cancelledAt: null;
  deletedAt: null;
}

export type CaseProofExternalExchangePreparedDraftWriteResult = Readonly<{
  status: CaseProofExternalExchangePreparedDraftWriteStatus;
  draft: CaseProofExternalExchangeDraftPersistenceRecord | null;
}>;

export type CaseProofExternalExchangeTerminalDraftWriteStatus = "transitioned" | "blocked";

export interface CaseProofExternalExchangeTerminalDraftWriteCandidate {
  sourceAccountId: string;
  draftId: string;
  requestedTransition: "confirm" | "cancel";
  toDraftState: "confirmed" | "cancelled";
  draftVersion: string;
  idempotencyKeyDigest: string;
  terminalAt: string;
  synthetic: true;
}

export type CaseProofExternalExchangeTerminalDraftWriteResult = Readonly<{
  status: CaseProofExternalExchangeTerminalDraftWriteStatus;
  draft: CaseProofExternalExchangeDraftPersistenceRecord | null;
}>;

export interface CaseProofExternalExchangeDraftWriteStore
  extends CaseProofExternalExchangeDraftReadStore {
  createPreparedDraftIfAbsent(
    candidate: CaseProofExternalExchangePreparedDraftWriteCandidate
  ): Promise<CaseProofExternalExchangePreparedDraftWriteResult>;
}

export interface CaseProofExternalExchangeDraftTerminalWriteStore
  extends CaseProofExternalExchangeDraftWriteStore {
  transitionPreparedDraftToTerminalState(
    candidate: CaseProofExternalExchangeTerminalDraftWriteCandidate
  ): Promise<CaseProofExternalExchangeTerminalDraftWriteResult>;
}

const EXTERNAL_EXCHANGE_DRAFT_COLUMNS = [
  "id",
  "created_by_account_id",
  "source_account_id",
  "target_lab_id",
  "target_lab_directory_entry_id",
  "linked_caseproof_account_id",
  "reviewed_packet_id",
  "routing_decision_id",
  "routing_decision_version",
  "packet_review_version",
  "action_class",
  "delivery_channel",
  "draft_state",
  "idempotency_key_digest",
  "synthetic",
  "created_at",
  "updated_at",
  "confirmed_at",
  "cancelled_at",
  "deleted_at"
].join(", ");

export class PostgresCaseProofExternalExchangeDraftStore
  implements CaseProofExternalExchangeDraftTerminalWriteStore
{
  constructor(private readonly client: CaseProofExternalExchangeDraftStoreClient) {}

  async createPreparedDraftIfAbsent(
    candidate: CaseProofExternalExchangePreparedDraftWriteCandidate
  ): Promise<CaseProofExternalExchangePreparedDraftWriteResult> {
    const row = rowFromWriteCandidate(candidate);
    const mappedCandidate = mapPreparedDraftRow(row, candidate.sourceAccountId, candidate.draftId);
    if (!mappedCandidate || !stableMetadataMatches(mappedCandidate, candidate)) {
      return writeResult("blocked", null);
    }

    return withTransaction(this.client, async (transactionClient) => {
      await transactionClient.query(
        "SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))",
        [candidate.sourceAccountId, candidate.idempotencyKeyDigest]
      );

      const existingRows = await transactionClient.query(
        `SELECT ${EXTERNAL_EXCHANGE_DRAFT_COLUMNS}
         FROM caseproof_external_exchange_drafts
         WHERE source_account_id = $1
           AND idempotency_key_digest = $2
           AND draft_state = 'prepared'
           AND deleted_at IS NULL
         ORDER BY updated_at DESC, id ASC`,
        [candidate.sourceAccountId, candidate.idempotencyKeyDigest]
      );
      const existing = mapActivePreparedDraftRows(existingRows.rows, candidate.sourceAccountId);
      if (existing === null) {
        return rollbackTransaction(writeResult("blocked", null));
      }

      if (existing.length === 1) {
        const existingDraft = existing[0];
        if (!stableMetadataMatches(existingDraft, candidate)) {
          return rollbackTransaction(writeResult("blocked", null));
        }

        return commitTransaction(writeResult("idempotent_existing", existingDraft));
      }

      if (existing.length > 1) {
        return rollbackTransaction(writeResult("blocked", null));
      }

      const inserted = await transactionClient.query(
        `INSERT INTO caseproof_external_exchange_drafts (
           id,
           created_by_account_id,
           source_account_id,
           target_lab_id,
           target_lab_directory_entry_id,
           linked_caseproof_account_id,
           reviewed_packet_id,
           routing_decision_id,
           routing_decision_version,
           packet_review_version,
           action_class,
           delivery_channel,
           draft_state,
           idempotency_key_digest,
           synthetic,
           created_at,
           updated_at,
           confirmed_at,
           cancelled_at,
           deleted_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15, $16, $17, $18, $19, $20
         )
         RETURNING ${EXTERNAL_EXCHANGE_DRAFT_COLUMNS}`,
        [
          candidate.draftId,
          candidate.createdByAccountId,
          candidate.sourceAccountId,
          candidate.targetLabId,
          candidate.targetLabDirectoryEntryId,
          candidate.linkedCaseProofAccountId,
          candidate.reviewedPacketId,
          candidate.routingDecisionId,
          candidate.routingDecisionVersion,
          candidate.packetReviewVersion,
          candidate.actionClass,
          candidate.deliveryChannel,
          candidate.draftState,
          candidate.idempotencyKeyDigest,
          candidate.synthetic,
          candidate.createdAt,
          candidate.updatedAt,
          candidate.confirmedAt,
          candidate.cancelledAt,
          candidate.deletedAt
        ]
      );
      if (inserted.rows.length !== 1) {
        return rollbackTransaction(writeResult("blocked", null));
      }

      const insertedDraft = mapPreparedDraftRow(inserted.rows[0], candidate.sourceAccountId, candidate.draftId);
      if (!insertedDraft || !stableMetadataMatches(insertedDraft, candidate)) {
        return rollbackTransaction(writeResult("blocked", null));
      }

      return commitTransaction(writeResult("created", insertedDraft));
    }, writeResult("blocked", null));
  }

  async transitionPreparedDraftToTerminalState(
    candidate: CaseProofExternalExchangeTerminalDraftWriteCandidate
  ): Promise<CaseProofExternalExchangeTerminalDraftWriteResult> {
    if (!isTerminalWriteCandidate(candidate)) {
      return terminalWriteResult("blocked", null);
    }

    return withTransaction(this.client, async (transactionClient) => {
      const transitioned = await transactionClient.query(
        `UPDATE caseproof_external_exchange_drafts
         SET draft_state = $3,
             confirmed_at = CASE WHEN $3 = 'confirmed' THEN $4 ELSE confirmed_at END,
             cancelled_at = CASE WHEN $3 = 'cancelled' THEN $4 ELSE cancelled_at END,
             updated_at = $4
         WHERE source_account_id = $1
           AND id = $2
           AND draft_state = 'prepared'
           AND updated_at = $5
           AND confirmed_at IS NULL
           AND cancelled_at IS NULL
           AND deleted_at IS NULL
           AND synthetic = TRUE
         RETURNING ${EXTERNAL_EXCHANGE_DRAFT_COLUMNS}`,
        [
          candidate.sourceAccountId,
          candidate.draftId,
          candidate.toDraftState,
          candidate.terminalAt,
          candidate.draftVersion
        ]
      );
      if (transitioned.rows.length !== 1) {
        return rollbackTransaction(terminalWriteResult("blocked", null));
      }

      const terminalDraft = mapTerminalDraftRow(
        transitioned.rows[0],
        candidate.sourceAccountId,
        candidate.draftId,
        candidate.toDraftState
      );
      if (!terminalDraft) {
        return rollbackTransaction(terminalWriteResult("blocked", null));
      }

      return commitTransaction(terminalWriteResult("transitioned", terminalDraft));
    }, terminalWriteResult("blocked", null));
  }

  async getPreparedDraftById(
    sourceAccountId: string,
    draftId: string
  ): Promise<CaseProofExternalExchangeDraftPersistenceRecord | null> {
    const result = await this.client.query(
      `SELECT ${EXTERNAL_EXCHANGE_DRAFT_COLUMNS}
       FROM caseproof_external_exchange_drafts
       WHERE source_account_id = $1
         AND id = $2
         AND draft_state = 'prepared'
         AND deleted_at IS NULL`,
      [sourceAccountId, draftId]
    );

    if (result.rows.length !== 1) {
      return null;
    }

    return mapPreparedDraftRow(result.rows[0], sourceAccountId, draftId);
  }

  async findPreparedDraftByIdempotencyDigest(
    sourceAccountId: string,
    idempotencyKeyDigest: string
  ): Promise<CaseProofExternalExchangeDraftPersistenceRecord | null> {
    const result = await this.client.query(
      `SELECT ${EXTERNAL_EXCHANGE_DRAFT_COLUMNS}
       FROM caseproof_external_exchange_drafts
       WHERE source_account_id = $1
         AND idempotency_key_digest = $2
         AND draft_state = 'prepared'
         AND deleted_at IS NULL
       ORDER BY updated_at DESC, id ASC`,
      [sourceAccountId, idempotencyKeyDigest]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const records = mapActivePreparedDraftRows(result.rows, sourceAccountId);
    if (records === null) {
      return null;
    }
    if (records.length > 1) {
      throw new CaseProofExternalExchangeDraftIdempotencyAmbiguityError();
    }

    return records[0];
  }

  async listPreparedDraftsForSourceAccount(
    sourceAccountId: string
  ): Promise<readonly CaseProofExternalExchangeDraftPersistenceRecord[]> {
    const result = await this.client.query(
      `SELECT ${EXTERNAL_EXCHANGE_DRAFT_COLUMNS}
       FROM caseproof_external_exchange_drafts
       WHERE source_account_id = $1
         AND draft_state = 'prepared'
         AND deleted_at IS NULL
       ORDER BY updated_at DESC, id ASC`,
      [sourceAccountId]
    );

    const records = result.rows.flatMap((row) => {
      const mapped = mapPreparedDraftRow(row, sourceAccountId);
      return mapped === null ? [] : [mapped];
    });
    const duplicateDraftIds = findDuplicateDraftIds(records);

    return freezeList(
      records
        .filter((record) => !duplicateDraftIds.has(record.draftId))
        .sort(comparePreparedDrafts)
    );
  }
}

type TransactionDecision<T> = Readonly<{
  action: "commit" | "rollback";
  result: T;
}>;

function commitTransaction<T>(result: T): TransactionDecision<T> {
  return Object.freeze({ action: "commit", result });
}

function rollbackTransaction<T>(result: T): TransactionDecision<T> {
  return Object.freeze({ action: "rollback", result });
}

function hasConnectionProvider(
  client: CaseProofExternalExchangeDraftStoreClient
): client is CaseProofExternalExchangeDraftStoreConnectionProvider {
  return typeof (client as { connect?: unknown }).connect === "function";
}

async function withTransaction<T>(
  client: CaseProofExternalExchangeDraftStoreClient,
  work: (
    transactionClient: CaseProofExternalExchangeDraftStoreQueryClient
  ) => Promise<TransactionDecision<T>>,
  failClosedResult: T
): Promise<T> {
  let transactionClient: CaseProofExternalExchangeDraftStoreTransactionClient | null = null;
  let transactionStarted = false;

  try {
    transactionClient = hasConnectionProvider(client) ? await client.connect() : null;
    const queryClient = transactionClient ?? client;

    await queryClient.query("BEGIN");
    transactionStarted = true;

    const decision = await work(queryClient);
    await queryClient.query(decision.action === "commit" ? "COMMIT" : "ROLLBACK");
    transactionStarted = false;

    return decision.result;
  } catch {
    if (transactionStarted) {
      try {
        await (transactionClient ?? client).query("ROLLBACK");
      } catch {
        // Preserve the fail-closed result even if the transaction is already closed.
      }
    }
    return failClosedResult;
  } finally {
    transactionClient?.release();
  }
}

function mapPreparedDraftRow(
  row: QueryRow,
  sourceAccountId: string,
  expectedDraftId?: string
): CaseProofExternalExchangeDraftPersistenceRecord | null {
  const mapped = mapDraftRow(row, sourceAccountId, expectedDraftId);
  if (!mapped || !mapped.active || mapped.draftState !== "prepared") {
    return null;
  }

  return mapped;
}

function mapTerminalDraftRow(
  row: QueryRow,
  sourceAccountId: string,
  expectedDraftId: string,
  expectedState: "confirmed" | "cancelled"
): CaseProofExternalExchangeDraftPersistenceRecord | null {
  const mapped = mapDraftRow(row, sourceAccountId, expectedDraftId);
  if (!mapped || mapped.deleted || mapped.active || mapped.draftState !== expectedState) {
    return null;
  }

  if (expectedState === "confirmed" && (mapped.confirmedAt === null || mapped.cancelledAt !== null)) {
    return null;
  }
  if (expectedState === "cancelled" && (mapped.cancelledAt === null || mapped.confirmedAt !== null)) {
    return null;
  }

  return mapped;
}

function mapDraftRow(
  row: QueryRow,
  sourceAccountId: string,
  expectedDraftId?: string
): CaseProofExternalExchangeDraftPersistenceRecord | null {
  const mapped = mapCaseProofExternalExchangeDraftRow(row);
  if (!mapped.ok || mapped.value.sourceAccountId !== sourceAccountId) {
    return null;
  }

  if (expectedDraftId !== undefined && mapped.value.draftId !== expectedDraftId) {
    return null;
  }

  return cloneRecord(mapped.value);
}

function mapActivePreparedDraftRows(
  rows: readonly QueryRow[],
  sourceAccountId: string
): CaseProofExternalExchangeDraftPersistenceRecord[] | null {
  const records = rows.map((row) => mapPreparedDraftRow(row, sourceAccountId));
  if (records.some((record) => record === null)) {
    return null;
  }

  return records as CaseProofExternalExchangeDraftPersistenceRecord[];
}

function rowFromWriteCandidate(
  candidate: CaseProofExternalExchangePreparedDraftWriteCandidate
): QueryRow {
  return {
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
  };
}

function stableMetadataMatches(
  record: CaseProofExternalExchangeDraftPersistenceRecord,
  candidate: CaseProofExternalExchangePreparedDraftWriteCandidate
): boolean {
  return (
    record.createdByAccountId === candidate.createdByAccountId &&
    record.sourceAccountId === candidate.sourceAccountId &&
    record.targetLabId === candidate.targetLabId &&
    record.targetLabDirectoryEntryId === candidate.targetLabDirectoryEntryId &&
    record.linkedCaseProofAccountId === candidate.linkedCaseProofAccountId &&
    record.reviewedPacketId === candidate.reviewedPacketId &&
    record.routingDecisionId === candidate.routingDecisionId &&
    record.routingDecisionVersion === candidate.routingDecisionVersion &&
    record.packetReviewVersion === candidate.packetReviewVersion &&
    record.actionClass === candidate.actionClass &&
    record.deliveryChannel === candidate.deliveryChannel &&
    record.draftState === "prepared" &&
    record.idempotencyKeyDigest === candidate.idempotencyKeyDigest &&
    record.synthetic === true &&
    record.confirmedAt === null &&
    record.cancelledAt === null &&
    record.deletedAt === null &&
    record.active &&
    !record.deleted
  );
}

function isTerminalWriteCandidate(
  candidate: CaseProofExternalExchangeTerminalDraftWriteCandidate
): boolean {
  return (
    candidate.sourceAccountId.trim().length > 0 &&
    candidate.draftId.trim().length > 0 &&
    ((candidate.requestedTransition === "confirm" && candidate.toDraftState === "confirmed") ||
      (candidate.requestedTransition === "cancel" && candidate.toDraftState === "cancelled")) &&
    candidate.draftVersion.trim().length > 0 &&
    candidate.idempotencyKeyDigest.trim().length > 0 &&
    candidate.idempotencyKeyDigest.startsWith("digest:") &&
    !Number.isNaN(Date.parse(candidate.terminalAt)) &&
    candidate.synthetic === true
  );
}

function writeResult(
  status: CaseProofExternalExchangePreparedDraftWriteStatus,
  draft: CaseProofExternalExchangeDraftPersistenceRecord | null
): CaseProofExternalExchangePreparedDraftWriteResult {
  return Object.freeze({
    status,
    draft: draft === null ? null : cloneRecord(draft)
  });
}

function terminalWriteResult(
  status: CaseProofExternalExchangeTerminalDraftWriteStatus,
  draft: CaseProofExternalExchangeDraftPersistenceRecord | null
): CaseProofExternalExchangeTerminalDraftWriteResult {
  return Object.freeze({
    status,
    draft: draft === null ? null : cloneRecord(draft)
  });
}

function findDuplicateDraftIds(
  records: readonly CaseProofExternalExchangeDraftPersistenceRecord[]
): ReadonlySet<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const record of records) {
    if (seen.has(record.draftId)) {
      duplicates.add(record.draftId);
    }
    seen.add(record.draftId);
  }

  return Object.freeze(duplicates);
}

function comparePreparedDrafts(
  left: CaseProofExternalExchangeDraftPersistenceRecord,
  right: CaseProofExternalExchangeDraftPersistenceRecord
): number {
  const updatedComparison = right.updatedAt.localeCompare(left.updatedAt);
  if (updatedComparison !== 0) return updatedComparison;

  return left.draftId.localeCompare(right.draftId);
}

function cloneRecord<T extends object>(record: Readonly<T>): T {
  return Object.freeze({ ...record }) as T;
}

function freezeList<T extends object>(records: readonly T[]): readonly T[] {
  const copies = records.map((record) => cloneRecord(record));
  return Object.freeze(copies) as readonly T[];
}
