import {
  mapCaseProofLabDirectoryRow,
  type CaseProofLabDirectoryPersistenceRecord
} from "./labDirectoryPersistenceContract";

type QueryRow = Record<string, unknown>;

export interface CaseProofLabDirectoryStoreQueryClient {
  query(text: string, values?: unknown[]): Promise<{ rows: QueryRow[] }>;
}

export interface CaseProofLabDirectoryStore {
  getLabDirectoryEntryById(
    createdByAccountId: string,
    entryId: string
  ): Promise<CaseProofLabDirectoryPersistenceRecord | null>;
  listLabDirectoryEntriesForAccount(
    createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]>;
  listSelectableLabDirectoryEntriesForAccount(
    createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]>;
}

const LAB_DIRECTORY_COLUMNS = [
  "id",
  "created_by_account_id",
  "entry_kind",
  "display_name",
  "connection_status",
  "caseproof_verification_status",
  "owning_account_id",
  "linked_caseproof_account_id",
  "synthetic",
  "created_at",
  "updated_at",
  "deleted_at"
].join(", ");

export class PostgresCaseProofLabDirectoryStore implements CaseProofLabDirectoryStore {
  constructor(private readonly client: CaseProofLabDirectoryStoreQueryClient) {}

  async getLabDirectoryEntryById(
    createdByAccountId: string,
    entryId: string
  ): Promise<CaseProofLabDirectoryPersistenceRecord | null> {
    const result = await this.client.query(
      `SELECT ${LAB_DIRECTORY_COLUMNS}
       FROM caseproof_lab_directory_entries
       WHERE created_by_account_id = $1
         AND id = $2
         AND deleted_at IS NULL`,
      [createdByAccountId, entryId]
    );

    if (result.rows.length !== 1) {
      return null;
    }

    const mapped = mapCaseProofLabDirectoryRow(result.rows[0]);
    return mapped.ok &&
      !mapped.value.deleted &&
      mapped.value.createdByAccountId === createdByAccountId &&
      mapped.value.labId === entryId
      ? cloneRecord(mapped.value)
      : null;
  }

  async listLabDirectoryEntriesForAccount(
    createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    const result = await this.client.query(
      `SELECT ${LAB_DIRECTORY_COLUMNS}
       FROM caseproof_lab_directory_entries
       WHERE created_by_account_id = $1
         AND deleted_at IS NULL
       ORDER BY display_name ASC, id ASC`,
      [createdByAccountId]
    );

    const records = result.rows.flatMap((row) => {
      const mapped = mapCaseProofLabDirectoryRow(row);
      return mapped.ok && !mapped.value.deleted && mapped.value.createdByAccountId === createdByAccountId
        ? [cloneRecord(mapped.value)]
        : [];
    });
    const duplicateLabIds = findDuplicateLabIds(records);

    return freezeList(
      records
        .filter((record) => !duplicateLabIds.has(record.labId))
        .sort(compareLabDirectoryEntries)
    );
  }

  async listSelectableLabDirectoryEntriesForAccount(
    createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    const entries = await this.listLabDirectoryEntriesForAccount(createdByAccountId);
    return freezeList(entries.filter((entry) => isSelectableForAccount(entry, createdByAccountId)));
  }
}

function isSelectableForAccount(
  entry: CaseProofLabDirectoryPersistenceRecord,
  accountId: string
): boolean {
  if (!entry.manualSelectable || entry.createdByAccountId !== accountId) {
    return false;
  }

  if (entry.entryKind === "in_house_lab" && entry.owningAccountId !== accountId) {
    return false;
  }

  return true;
}

function findDuplicateLabIds(
  records: readonly CaseProofLabDirectoryPersistenceRecord[]
): ReadonlySet<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const record of records) {
    if (seen.has(record.labId)) {
      duplicates.add(record.labId);
    }
    seen.add(record.labId);
  }

  return Object.freeze(duplicates);
}

function compareLabDirectoryEntries(
  left: CaseProofLabDirectoryPersistenceRecord,
  right: CaseProofLabDirectoryPersistenceRecord
): number {
  const nameComparison = left.displayName.localeCompare(right.displayName);
  if (nameComparison !== 0) return nameComparison;

  return left.labId.localeCompare(right.labId);
}

function cloneRecord<T extends object>(record: Readonly<T>): T {
  return Object.freeze({ ...record }) as T;
}

function freezeList<T extends object>(records: readonly T[]): readonly T[] {
  const copies = records.map((record) => cloneRecord(record));
  return Object.freeze(copies) as readonly T[];
}
