import type { CaseProofLabDirectoryPersistenceRow } from "../../src/platform/labDirectoryPersistenceContract";

export interface SyntheticLabDirectoryAccountIds {
  doctorOfficeAccountId: string;
  dentalLabAccountId: string;
  demoAccountId: string;
  foreignDoctorOfficeAccountId: string;
}

export type SyntheticLabDirectoryRowOverrides = Partial<CaseProofLabDirectoryPersistenceRow>;

const syntheticAccountIds: SyntheticLabDirectoryAccountIds = Object.freeze({
  doctorOfficeAccountId: "acct-synthetic-doctor-office",
  dentalLabAccountId: "acct-synthetic-dental-lab",
  demoAccountId: "acct-synthetic-demo",
  foreignDoctorOfficeAccountId: "acct-synthetic-foreign-office"
});

const createdAt = "2026-06-19T12:00:00.000Z";
const deletedAt = "2026-06-20T12:00:00.000Z";

export function syntheticLabDirectoryAccountIds(): Readonly<SyntheticLabDirectoryAccountIds> {
  return Object.freeze({ ...syntheticAccountIds });
}

export function buildSyntheticUnmanagedLabRow(
  overrides: SyntheticLabDirectoryRowOverrides = {}
): Readonly<CaseProofLabDirectoryPersistenceRow> {
  return buildSyntheticLabDirectoryRow(
    {
      id: "lab-synthetic-unmanaged",
      created_by_account_id: syntheticAccountIds.doctorOfficeAccountId,
      entry_kind: "unmanaged_lab",
      display_name: "Synthetic Unmanaged Lab",
      connection_status: "not_connected",
      caseproof_verification_status: "not_applicable",
      owning_account_id: null,
      linked_caseproof_account_id: null,
      synthetic: true,
      created_at: createdAt,
      updated_at: createdAt,
      deleted_at: null
    },
    overrides
  );
}

export function buildSyntheticVerifiedCaseProofLabRow(
  overrides: SyntheticLabDirectoryRowOverrides = {}
): Readonly<CaseProofLabDirectoryPersistenceRow> {
  return buildSyntheticLabDirectoryRow(
    {
      id: "lab-synthetic-caseproof-verified",
      created_by_account_id: syntheticAccountIds.doctorOfficeAccountId,
      entry_kind: "caseproof_lab",
      display_name: "Synthetic Verified CaseProof Lab",
      connection_status: "active",
      caseproof_verification_status: "verified",
      owning_account_id: null,
      linked_caseproof_account_id: syntheticAccountIds.dentalLabAccountId,
      synthetic: true,
      created_at: createdAt,
      updated_at: createdAt,
      deleted_at: null
    },
    overrides
  );
}

export function buildSyntheticPendingCaseProofLabRow(
  overrides: SyntheticLabDirectoryRowOverrides = {}
): Readonly<CaseProofLabDirectoryPersistenceRow> {
  return buildSyntheticVerifiedCaseProofLabRow({
    id: "lab-synthetic-caseproof-pending",
    display_name: "Synthetic Pending CaseProof Lab",
    connection_status: "pending_invite",
    caseproof_verification_status: "pending",
    ...overrides
  });
}

export function buildSyntheticRevokedCaseProofLabRow(
  overrides: SyntheticLabDirectoryRowOverrides = {}
): Readonly<CaseProofLabDirectoryPersistenceRow> {
  return buildSyntheticVerifiedCaseProofLabRow({
    id: "lab-synthetic-caseproof-revoked",
    display_name: "Synthetic Revoked CaseProof Lab",
    caseproof_verification_status: "revoked",
    ...overrides
  });
}

export function buildSyntheticInHouseLabRow(
  overrides: SyntheticLabDirectoryRowOverrides = {}
): Readonly<CaseProofLabDirectoryPersistenceRow> {
  return buildSyntheticLabDirectoryRow(
    {
      id: "lab-synthetic-in-house",
      created_by_account_id: syntheticAccountIds.doctorOfficeAccountId,
      entry_kind: "in_house_lab",
      display_name: "Synthetic In-House Lab",
      connection_status: "active",
      caseproof_verification_status: "not_applicable",
      owning_account_id: syntheticAccountIds.doctorOfficeAccountId,
      linked_caseproof_account_id: null,
      synthetic: true,
      created_at: createdAt,
      updated_at: createdAt,
      deleted_at: null
    },
    overrides
  );
}

export function buildSyntheticDeletedLabDirectoryRow(
  overrides: SyntheticLabDirectoryRowOverrides = {}
): Readonly<CaseProofLabDirectoryPersistenceRow> {
  return buildSyntheticUnmanagedLabRow({
    id: "lab-synthetic-deleted",
    display_name: "Synthetic Deleted Lab",
    connection_status: "active",
    deleted_at: deletedAt,
    ...overrides
  });
}

export function buildSyntheticInvalidLabDirectoryRows(): readonly Readonly<CaseProofLabDirectoryPersistenceRow>[] {
  return Object.freeze([
    buildSyntheticUnmanagedLabRow({
      id: "lab-synthetic-invalid-blank-display",
      display_name: " "
    }),
    buildSyntheticVerifiedCaseProofLabRow({
      id: "lab-synthetic-invalid-missing-linked-account",
      linked_caseproof_account_id: null
    }),
    buildSyntheticUnmanagedLabRow({
      id: "lab-synthetic-invalid-unmanaged-verified",
      connection_status: "active",
      caseproof_verification_status: "verified"
    })
  ]);
}

function buildSyntheticLabDirectoryRow(
  defaults: CaseProofLabDirectoryPersistenceRow,
  overrides: SyntheticLabDirectoryRowOverrides
): Readonly<CaseProofLabDirectoryPersistenceRow> {
  const row: CaseProofLabDirectoryPersistenceRow = {
    ...defaults,
    ...overrides,
    synthetic: true
  };

  if (row.display_name.trim().length > 0 && !row.display_name.includes("Synthetic")) {
    row.display_name = `Synthetic ${row.display_name}`;
  }

  for (const field of [
    "id",
    "created_by_account_id",
    "owning_account_id",
    "linked_caseproof_account_id"
  ] as const) {
    const value = row[field];
    if (typeof value === "string" && value.trim().length > 0 && !value.includes("synthetic")) {
      row[field] = `synthetic-${value}` as never;
    }
  }

  return Object.freeze({ ...row });
}
