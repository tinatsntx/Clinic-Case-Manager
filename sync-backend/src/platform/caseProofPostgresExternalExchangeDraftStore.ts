import {
  mapCaseProofExternalExchangeDraftRow,
  type CaseProofExternalExchangeDraftPersistenceRecord
} from "./caseProofExternalExchangeDraftPersistenceContract";

type QueryRow = Record<string, unknown>;

export interface CaseProofExternalExchangeDraftStoreQueryClient {
  query(text: string, values?: unknown[]): Promise<{ rows: QueryRow[] }>;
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
  implements CaseProofExternalExchangeDraftReadStore
{
  constructor(private readonly client: CaseProofExternalExchangeDraftStoreQueryClient) {}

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

    if (result.rows.length !== 1) {
      return null;
    }

    return mapPreparedDraftRow(result.rows[0], sourceAccountId);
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

function mapPreparedDraftRow(
  row: QueryRow,
  sourceAccountId: string,
  expectedDraftId?: string
): CaseProofExternalExchangeDraftPersistenceRecord | null {
  const mapped = mapCaseProofExternalExchangeDraftRow(row);
  if (!mapped.ok || !mapped.value.active || mapped.value.sourceAccountId !== sourceAccountId) {
    return null;
  }

  if (expectedDraftId !== undefined && mapped.value.draftId !== expectedDraftId) {
    return null;
  }

  return cloneRecord(mapped.value);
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
