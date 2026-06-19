import { z } from "zod";
import {
  isManualLabSelectable,
  isSeamlessExchangeLabCandidate,
  validateLabDirectoryEntry,
  type LabDirectoryEntry
} from "./labDirectory";
import {
  caseProofLabVerificationStatusSchema,
  labConnectionStatusSchema,
  labDirectoryEntryKindSchema
} from "./labDirectory";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe lab directory row identifier.");

const boundedDisplayName = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 .,&'()/-]{0,159}$/u, "Expected a safe lab display name.");

const timestampSchema = z.preprocess((value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return value;
}, z.string().refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
  message: "Expected ISO 8601 date-time string."
}));

export const caseProofLabDirectoryPersistenceRowSchema = z
  .object({
    id: boundedIdentifier,
    created_by_account_id: boundedIdentifier,
    entry_kind: labDirectoryEntryKindSchema,
    display_name: boundedDisplayName,
    connection_status: labConnectionStatusSchema,
    caseproof_verification_status: caseProofLabVerificationStatusSchema,
    owning_account_id: boundedIdentifier.nullable(),
    linked_caseproof_account_id: boundedIdentifier.nullable(),
    synthetic: z.boolean(),
    created_at: timestampSchema,
    updated_at: timestampSchema,
    deleted_at: timestampSchema.nullable()
  })
  .strict()
  .superRefine((row, context) => {
    if (row.entry_kind === "caseproof_lab" && row.linked_caseproof_account_id === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linked_caseproof_account_id"],
        message: "CaseProof lab rows require linked CaseProof account identity."
      });
    }

    if (row.entry_kind === "caseproof_lab" && row.caseproof_verification_status === "not_applicable") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["caseproof_verification_status"],
        message: "CaseProof lab rows require a CaseProof verification status."
      });
    }

    if (row.entry_kind !== "caseproof_lab" && row.linked_caseproof_account_id !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linked_caseproof_account_id"],
        message: "Only CaseProof lab rows may link a CaseProof account."
      });
    }

    if (row.entry_kind !== "caseproof_lab" && row.caseproof_verification_status !== "not_applicable") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["caseproof_verification_status"],
        message: "Only CaseProof lab rows may carry CaseProof verification status."
      });
    }

    if (row.entry_kind === "in_house_lab" && row.owning_account_id === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["owning_account_id"],
        message: "In-house lab rows require owning account identity."
      });
    }

    if (row.entry_kind !== "in_house_lab" && row.owning_account_id !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["owning_account_id"],
        message: "External lab rows must not claim in-house ownership."
      });
    }
  });

export type CaseProofLabDirectoryPersistenceRow = z.infer<typeof caseProofLabDirectoryPersistenceRowSchema>;

export interface CaseProofLabDirectoryPersistenceRecord extends LabDirectoryEntry {
  rowId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deleted: boolean;
  active: boolean;
  manualSelectable: boolean;
  seamlessExchangeCandidate: boolean;
}

export interface LabDirectoryTrustedIdentityRules {
  labId: string;
  displayNameTrustedIdentity: false;
  manualOnly: boolean;
  internalOnly: boolean;
  seamlessExchangeCandidate: boolean;
  verifiedCaseProofAccountId: string | null;
}

export type LabDirectoryPersistenceFailureCode =
  | "invalid_lab_directory_row"
  | "invalid_lab_directory_entry"
  | "caseproof_lab_not_trusted";

export type LabDirectoryPersistenceResult<T> =
  | { ok: true; value: Readonly<T> }
  | { ok: false; code: LabDirectoryPersistenceFailureCode; message: string };

function success<T extends object>(value: T): LabDirectoryPersistenceResult<T> {
  return Object.freeze({ ok: true, value: Object.freeze({ ...value }) });
}

function failure<T>(
  code: LabDirectoryPersistenceFailureCode,
  message: string
): LabDirectoryPersistenceResult<T> {
  return Object.freeze({ ok: false, code, message });
}

export function mapLabDirectoryRowToEntry(input: unknown): LabDirectoryPersistenceResult<LabDirectoryEntry> {
  const parsed = caseProofLabDirectoryPersistenceRowSchema.safeParse(input);
  if (!parsed.success) {
    return failure("invalid_lab_directory_row", "Lab directory row failed the persistence row contract.");
  }

  const validation = validateLabDirectoryEntry({
    labId: parsed.data.id,
    displayName: parsed.data.display_name,
    entryKind: parsed.data.entry_kind,
    connectionStatus: parsed.data.connection_status,
    caseProofVerificationStatus: parsed.data.caseproof_verification_status,
    owningAccountId: parsed.data.owning_account_id,
    linkedCaseProofAccountId: parsed.data.linked_caseproof_account_id,
    createdByAccountId: parsed.data.created_by_account_id,
    synthetic: parsed.data.synthetic
  });

  if (!validation.valid || validation.entry === null) {
    return failure("invalid_lab_directory_entry", "Lab directory row could not map to a valid directory entry.");
  }

  return success(validation.entry);
}

export function mapCaseProofLabDirectoryRow(
  input: unknown
): LabDirectoryPersistenceResult<CaseProofLabDirectoryPersistenceRecord> {
  const parsed = caseProofLabDirectoryPersistenceRowSchema.safeParse(input);
  if (!parsed.success) {
    return failure("invalid_lab_directory_row", "Lab directory row failed the persistence row contract.");
  }

  const entry = mapLabDirectoryRowToEntry(parsed.data);
  if (!entry.ok) {
    return failure(entry.code, entry.message);
  }

  const deleted = parsed.data.deleted_at !== null;
  const active = !deleted && entry.value.connectionStatus === "active";

  return success({
    ...entry.value,
    rowId: parsed.data.id,
    createdAt: parsed.data.created_at,
    updatedAt: parsed.data.updated_at,
    deletedAt: parsed.data.deleted_at,
    deleted,
    active,
    manualSelectable: !deleted && isManualLabSelectable(entry.value),
    seamlessExchangeCandidate: !deleted && isSeamlessExchangeLabCandidate(entry.value)
  });
}

export function isDeletedLabDirectoryRow(input: unknown): boolean {
  const mapped = mapCaseProofLabDirectoryRow(input);
  return mapped.ok && mapped.value.deleted;
}

export function isActiveLabDirectoryRow(input: unknown): boolean {
  const mapped = mapCaseProofLabDirectoryRow(input);
  return mapped.ok && mapped.value.active;
}

export function assertLabDirectoryRowTrustedIdentityRules(
  input: unknown
): LabDirectoryPersistenceResult<LabDirectoryTrustedIdentityRules> {
  const mapped = mapCaseProofLabDirectoryRow(input);
  if (!mapped.ok) {
    return failure(mapped.code, mapped.message);
  }

  const entry = mapped.value;
  if (
    entry.entryKind === "caseproof_lab" &&
    entry.caseProofVerificationStatus === "verified" &&
    entry.connectionStatus !== "active"
  ) {
    return failure(
      "caseproof_lab_not_trusted",
      "Verified CaseProof lab identity requires an active connection."
    );
  }

  return success({
    labId: entry.labId,
    displayNameTrustedIdentity: false,
    manualOnly: entry.entryKind === "unmanaged_lab",
    internalOnly: entry.entryKind === "in_house_lab",
    seamlessExchangeCandidate: entry.seamlessExchangeCandidate,
    verifiedCaseProofAccountId: entry.seamlessExchangeCandidate ? entry.linkedCaseProofAccountId : null
  });
}
