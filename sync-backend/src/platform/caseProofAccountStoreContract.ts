import { z } from "zod";
import {
  accountKindSchema,
  accountScopeSchema,
  type AccountKind,
  type AccountScope
} from "./accountIsolation";
import {
  caseProofAccountMembershipRowSchema,
  caseProofAccountRowSchema,
  caseProofAccountStatusSchema,
  caseProofMembershipStatusSchema,
  type CaseProofAccountMembershipRow,
  type CaseProofAccountRow
} from "./accountPersistenceContract";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe account store identifier.");

const boundedDisplayText = z.string().trim().min(1).max(160);

const timestampSchema = z.preprocess((value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return value;
}, z.string().refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
  message: "Expected ISO 8601 date-time string."
}));

export const caseProofAccountEnvironmentSchema = z.enum(["production", "demo", "test"]);

export const caseProofAccountDbRowSchema = z
  .object({
    id: boundedIdentifier,
    kind: accountKindSchema,
    display_name: boundedDisplayText,
    environment: caseProofAccountEnvironmentSchema,
    synthetic: z.boolean(),
    status: caseProofAccountStatusSchema,
    created_at: timestampSchema,
    updated_at: timestampSchema,
    deleted_at: timestampSchema.nullable()
  })
  .strict();

export const caseProofAccountMembershipDbRowSchema = z
  .object({
    id: boundedIdentifier,
    account_id: boundedIdentifier,
    account_kind: accountKindSchema,
    synthetic: z.boolean(),
    user_id: boundedIdentifier,
    role: z.enum(["owner", "admin", "operator", "viewer"]),
    status: caseProofMembershipStatusSchema,
    created_at: timestampSchema,
    updated_at: timestampSchema,
    deleted_at: timestampSchema.nullable()
  })
  .strict();

export type CaseProofAccountEnvironment = z.infer<typeof caseProofAccountEnvironmentSchema>;
export type CaseProofAccountDbRow = z.infer<typeof caseProofAccountDbRowSchema>;
export type CaseProofAccountMembershipDbRow = z.infer<typeof caseProofAccountMembershipDbRowSchema>;

export interface CaseProofAccountRecord extends CaseProofAccountRow {
  environment: CaseProofAccountEnvironment;
  deletedAt: string | null;
  deleted: boolean;
  active: boolean;
}

export interface CaseProofAccountMembershipRecord extends CaseProofAccountMembershipRow {
  deletedAt: string | null;
  deleted: boolean;
  active: boolean;
}

export interface CaseProofAccountStore {
  getAccountById(accountId: string): Promise<CaseProofAccountRecord | null>;
  listMembershipsForUser(userId: string): Promise<CaseProofAccountMembershipRecord[]>;
  getMembership(accountId: string, userId: string): Promise<CaseProofAccountMembershipRecord | null>;
  getMembershipForUser(accountId: string, userId: string): Promise<CaseProofAccountMembershipRecord | null>;
}

export type CaseProofAccountStoreFailureCode =
  | "invalid_account_row"
  | "invalid_membership_row"
  | "invalid_account_kind"
  | "deleted_account"
  | "inactive_account"
  | "deleted_membership"
  | "inactive_membership"
  | "account_id_mismatch"
  | "account_kind_reclassification"
  | "synthetic_reclassification";

export type CaseProofAccountStoreResult<T> =
  | { ok: true; value: Readonly<T> }
  | { ok: false; code: CaseProofAccountStoreFailureCode; message: string };

function success<T extends object>(value: T): CaseProofAccountStoreResult<T> {
  return Object.freeze({ ok: true, value: Object.freeze({ ...value }) });
}

function failure<T>(code: CaseProofAccountStoreFailureCode, message: string): CaseProofAccountStoreResult<T> {
  return Object.freeze({ ok: false, code, message });
}

export function mapCaseProofAccountRow(input: unknown): CaseProofAccountStoreResult<CaseProofAccountRecord> {
  const parsed = caseProofAccountDbRowSchema.safeParse(input);
  if (!parsed.success) {
    return failure("invalid_account_row", "Account row failed the CaseProof account store contract.");
  }

  const contractRow = {
    accountId: parsed.data.id,
    accountKind: parsed.data.kind,
    accountStatus: parsed.data.status,
    displayName: parsed.data.display_name,
    synthetic: parsed.data.synthetic,
    createdAt: parsed.data.created_at,
    updatedAt: parsed.data.updated_at
  };

  const contract = caseProofAccountRowSchema.safeParse(contractRow);
  if (!contract.success) {
    return failure("invalid_account_row", "Account row failed the CaseProof persistence contract.");
  }

  const deleted = parsed.data.deleted_at !== null;
  return success({
    ...contract.data,
    environment: parsed.data.environment,
    deletedAt: parsed.data.deleted_at,
    deleted,
    active: contract.data.accountStatus === "active" && !deleted
  });
}

export function mapCaseProofMembershipRow(
  input: unknown
): CaseProofAccountStoreResult<CaseProofAccountMembershipRecord> {
  const parsed = caseProofAccountMembershipDbRowSchema.safeParse(input);
  if (!parsed.success) {
    return failure("invalid_membership_row", "Membership row failed the CaseProof account store contract.");
  }

  const contractRow = {
    membershipId: parsed.data.id,
    accountId: parsed.data.account_id,
    accountKind: parsed.data.account_kind,
    userId: parsed.data.user_id,
    role: parsed.data.role,
    membershipStatus: parsed.data.status,
    synthetic: parsed.data.synthetic,
    createdAt: parsed.data.created_at,
    updatedAt: parsed.data.updated_at
  };

  const contract = caseProofAccountMembershipRowSchema.safeParse(contractRow);
  if (!contract.success) {
    return failure("invalid_membership_row", "Membership row failed the CaseProof persistence contract.");
  }

  const deleted = parsed.data.deleted_at !== null;
  return success({
    ...contract.data,
    deletedAt: parsed.data.deleted_at,
    deleted,
    active: contract.data.membershipStatus === "active" && !deleted
  });
}

export function isDeletedAccountRow(input: unknown): boolean {
  const mapped = mapCaseProofAccountRow(input);
  return mapped.ok && mapped.value.deleted;
}

export function isActiveMembershipRow(input: unknown): boolean {
  const mapped = mapCaseProofMembershipRow(input);
  return mapped.ok && mapped.value.active;
}

export function mapAccountRowsToAccountScope(
  accountInput: unknown,
  membershipInput: unknown
): CaseProofAccountStoreResult<AccountScope> {
  const account = mapCaseProofAccountRow(accountInput);
  if (!account.ok) return account;

  const membership = mapCaseProofMembershipRow(membershipInput);
  if (!membership.ok) return membership;

  if (account.value.deleted) {
    return failure("deleted_account", "Deleted account rows cannot produce an active account scope.");
  }
  if (!account.value.active) {
    return failure("inactive_account", "Inactive or disabled account rows cannot produce an active account scope.");
  }
  if (membership.value.deleted) {
    return failure("deleted_membership", "Deleted membership rows cannot produce an active account scope.");
  }
  if (!membership.value.active) {
    return failure("inactive_membership", "Inactive or revoked membership rows cannot produce an active account scope.");
  }
  if (account.value.accountId !== membership.value.accountId) {
    return failure("account_id_mismatch", "Membership account ID must match the account row.");
  }
  if (account.value.accountKind !== membership.value.accountKind) {
    return failure("account_kind_reclassification", "Membership account kind must match the account row.");
  }
  if (account.value.synthetic !== membership.value.synthetic) {
    return failure("synthetic_reclassification", "Membership synthetic boundary must match the account row.");
  }

  const scope = accountScopeSchema.safeParse({
    accountId: account.value.accountId,
    accountKind: account.value.accountKind,
    userId: membership.value.userId,
    membershipRole: membership.value.role
  });

  if (!scope.success) {
    return failure("invalid_membership_row", "Membership row could not produce a valid account scope.");
  }

  return success(scope.data);
}

export function assertAccountKindStable(
  previousKind: unknown,
  nextKind: unknown
): CaseProofAccountStoreResult<{ accountKind: AccountKind }> {
  const previous = accountKindSchema.safeParse(previousKind);
  const next = accountKindSchema.safeParse(nextKind);
  if (!previous.success || !next.success) {
    return failure("invalid_account_kind", "Account kind values must be known CaseProof account kinds.");
  }
  if (previous.data !== next.data) {
    return failure("account_kind_reclassification", "Account kind must not be changed by repair or display labels.");
  }

  return success({ accountKind: next.data });
}
