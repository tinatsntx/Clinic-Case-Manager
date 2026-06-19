import {
  mapCaseProofLabDirectoryRow,
  type CaseProofLabDirectoryPersistenceRecord,
  type CaseProofLabDirectoryPersistenceRow
} from "../../src/platform/labDirectoryPersistenceContract";

export interface MemoryCaseProofLabDirectoryStoreInput {
  entries?: unknown[];
}

interface LabDirectoryEntryRecord {
  row: CaseProofLabDirectoryPersistenceRow;
  record: CaseProofLabDirectoryPersistenceRecord;
}

export class MemoryCaseProofLabDirectoryStore {
  private readonly entries: readonly LabDirectoryEntryRecord[];
  private readonly duplicateLabIds: ReadonlySet<string>;

  constructor(input: MemoryCaseProofLabDirectoryStoreInput = {}) {
    this.entries = Object.freeze((input.entries ?? []).flatMap((row) => {
      const mapped = mapCaseProofLabDirectoryRow(row);
      return mapped.ok ? [{ row: { ...(row as CaseProofLabDirectoryPersistenceRow) }, record: cloneRecord(mapped.value) }] : [];
    }));
    this.duplicateLabIds = findDuplicateLabIds(this.entries);
  }

  async getLabDirectoryEntryById(
    createdByAccountId: string,
    entryId: string
  ): Promise<CaseProofLabDirectoryPersistenceRecord | null> {
    const matches = this.entries.filter((entry) =>
      entry.record.createdByAccountId === createdByAccountId &&
      entry.record.labId === entryId &&
      !entry.record.deleted &&
      !this.duplicateLabIds.has(entry.record.labId)
    );

    return matches.length === 1 ? cloneRecord(matches[0].record) : null;
  }

  async listLabDirectoryEntriesForAccount(
    createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    return freezeList(
      this.entries
        .filter((entry) =>
          entry.record.createdByAccountId === createdByAccountId &&
          !entry.record.deleted &&
          !this.duplicateLabIds.has(entry.record.labId)
        )
        .sort(compareLabDirectoryEntries)
        .map((entry) => cloneRecord(entry.record))
    );
  }

  async listSelectableLabDirectoryEntriesForAccount(
    createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    const entries = await this.listLabDirectoryEntriesForAccount(createdByAccountId);
    return freezeList(entries.filter((entry) => isSelectableForAccount(entry, createdByAccountId)).map(cloneRecord));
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

function findDuplicateLabIds(entries: readonly LabDirectoryEntryRecord[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const entry of entries) {
    if (seen.has(entry.record.labId)) {
      duplicates.add(entry.record.labId);
    }
    seen.add(entry.record.labId);
  }

  return Object.freeze(duplicates);
}

function compareLabDirectoryEntries(left: LabDirectoryEntryRecord, right: LabDirectoryEntryRecord): number {
  const nameComparison = left.record.displayName.localeCompare(right.record.displayName);
  if (nameComparison !== 0) return nameComparison;

  return left.record.labId.localeCompare(right.record.labId);
}

function cloneRecord<T extends object>(record: Readonly<T>): T {
  return Object.freeze({ ...record }) as T;
}

function freezeList<T extends object>(records: T[]): readonly T[] {
  return Object.freeze(records.map((record) => cloneRecord(record)));
}
