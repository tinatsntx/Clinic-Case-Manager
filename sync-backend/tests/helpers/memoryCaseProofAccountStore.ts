import {
  mapAccountRowsToAccountScope,
  mapCaseProofAccountRow,
  mapCaseProofMembershipRow,
  type CaseProofAccountDbRow,
  type CaseProofAccountMembershipDbRow,
  type CaseProofAccountMembershipRecord,
  type CaseProofAccountRecord,
  type CaseProofAccountStore
} from "../../src/platform/caseProofAccountStoreContract";
import type { AccountScope } from "../../src/platform/accountIsolation";

export interface MemoryCaseProofAccountStoreInput {
  accounts?: unknown[];
  memberships?: unknown[];
}

interface AccountEntry {
  row: CaseProofAccountDbRow;
  record: CaseProofAccountRecord;
}

interface MembershipEntry {
  row: CaseProofAccountMembershipDbRow;
  record: CaseProofAccountMembershipRecord;
}

export class MemoryCaseProofAccountStore implements CaseProofAccountStore {
  private readonly accounts: readonly AccountEntry[];
  private readonly memberships: readonly MembershipEntry[];

  constructor(input: MemoryCaseProofAccountStoreInput = {}) {
    this.accounts = Object.freeze((input.accounts ?? []).flatMap((row) => {
      const mapped = mapCaseProofAccountRow(row);
      return mapped.ok ? [{ row: { ...(row as CaseProofAccountDbRow) }, record: cloneRecord(mapped.value) }] : [];
    }));
    this.memberships = Object.freeze((input.memberships ?? []).flatMap((row) => {
      const mapped = mapCaseProofMembershipRow(row);
      return mapped.ok ? [{ row: { ...(row as CaseProofAccountMembershipDbRow) }, record: cloneRecord(mapped.value) }] : [];
    }));
  }

  async getAccountById(accountId: string): Promise<CaseProofAccountRecord | null> {
    const account = this.findActiveAccount(accountId);
    return account === null ? null : cloneRecord(account.record);
  }

  async listMembershipsForUser(userId: string): Promise<CaseProofAccountMembershipRecord[]> {
    const candidates = this.validMembershipEntriesForUser(userId);
    const byAccount = groupMembershipsByAccount(candidates);

    return Array.from(byAccount.values())
      .filter((entries) => entries.length === 1)
      .map(([entry]) => entry)
      .sort((left, right) => left.record.accountId.localeCompare(right.record.accountId))
      .map((entry) => cloneRecord(entry.record));
  }

  async getMembership(
    accountId: string,
    userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
    const membership = this.findDeterministicMembership(accountId, userId);
    return membership === null ? null : cloneRecord(membership.record);
  }

  async getMembershipForUser(
    accountId: string,
    userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
    return this.getMembership(accountId, userId);
  }

  async getAccountScope(accountId: string, userId: string): Promise<AccountScope | null> {
    const membership = this.findDeterministicMembership(accountId, userId);
    const account = this.findActiveAccount(accountId);
    if (membership === null || account === null) return null;

    const scope = mapAccountRowsToAccountScope(account.row, membership.row);
    return scope.ok ? cloneRecord(scope.value) : null;
  }

  private findActiveAccount(accountId: string): AccountEntry | null {
    return this.accounts.find((entry) => entry.record.accountId === accountId && entry.record.active) ?? null;
  }

  private validMembershipEntriesForUser(userId: string): MembershipEntry[] {
    return this.memberships.filter((membership) => {
      if (membership.record.userId !== userId || !membership.record.active) return false;

      const account = this.findActiveAccount(membership.record.accountId);
      if (account === null) return false;

      return mapAccountRowsToAccountScope(account.row, membership.row).ok;
    });
  }

  private findDeterministicMembership(accountId: string, userId: string): MembershipEntry | null {
    const matches = this.validMembershipEntriesForUser(userId)
      .filter((membership) => membership.record.accountId === accountId)
      .sort(compareMembershipRecency);
    return matches.length === 1 ? matches[0] : null;
  }
}

function groupMembershipsByAccount(entries: MembershipEntry[]): Map<string, MembershipEntry[]> {
  const byAccount = new Map<string, MembershipEntry[]>();

  for (const entry of entries) {
    const existing = byAccount.get(entry.record.accountId) ?? [];
    existing.push(entry);
    byAccount.set(entry.record.accountId, existing);
  }

  return byAccount;
}

function compareMembershipRecency(left: MembershipEntry, right: MembershipEntry): number {
  const updatedAtDifference = Date.parse(right.record.updatedAt) - Date.parse(left.record.updatedAt);
  if (updatedAtDifference !== 0) return updatedAtDifference;

  return left.record.membershipId.localeCompare(right.record.membershipId);
}

function cloneRecord<T extends object>(record: Readonly<T>): T {
  return Object.freeze({ ...record }) as T;
}
