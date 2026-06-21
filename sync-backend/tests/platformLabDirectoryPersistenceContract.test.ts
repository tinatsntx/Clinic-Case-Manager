import { existsSync, readFileSync, readdirSync } from "node:fs";
import { relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  assertLabDirectoryRowTrustedIdentityRules,
  caseProofLabDirectoryPersistenceRowSchema,
  isActiveLabDirectoryRow,
  isDeletedLabDirectoryRow,
  mapCaseProofLabDirectoryRow,
  mapLabDirectoryRowToEntry
} from "../src/platform/labDirectoryPersistenceContract";
import {
  buildSyntheticInHouseLabRow,
  buildSyntheticUnmanagedLabRow,
  buildSyntheticVerifiedCaseProofLabRow,
  syntheticLabDirectoryAccountIds
} from "./helpers/caseproofLabDirectoryFixtures";

const now = "2026-06-19T12:00:00.000Z";
const accountIds = syntheticLabDirectoryAccountIds();
const migrationsDir = fileURLToPath(new URL("../src/db/migrations", import.meta.url));
const platformSourceDir = fileURLToPath(new URL("../src/platform", import.meta.url));
const srcRoot = fileURLToPath(new URL("../src", import.meta.url));
const contractDoc = fileURLToPath(
  new URL("../../docs/caseproof-lab-directory-persistence-contract.md", import.meta.url)
);

const expectedRowKeys = [
  "caseproof_verification_status",
  "connection_status",
  "created_at",
  "created_by_account_id",
  "deleted_at",
  "display_name",
  "entry_kind",
  "id",
  "linked_caseproof_account_id",
  "owning_account_id",
  "synthetic",
  "updated_at"
];

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...buildSyntheticVerifiedCaseProofLabRow(),
    ...overrides
  };
}

function omitKey(input: Record<string, unknown>, key: string): Record<string, unknown> {
  const clone = { ...input };
  delete clone[key];
  return clone;
}

function sourceFilesUnder(pathname: string): string[] {
  const entries = readdirSync(pathname, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = `${pathname}${sep}${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...sourceFilesUnder(fullPath));
    } else if (entry.name.endsWith(".ts")) {
      files.push(fullPath);
    }
  }

  return files;
}

describe("CaseProof lab directory persistence row contract", () => {
  it("defines the exact future row shape without SQL or runtime hooks", () => {
    expect(Object.keys(row()).sort()).toEqual(expectedRowKeys);
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(row()).success).toBe(true);
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse({ ...row(), case_packet_id: "packet" }).success).toBe(false);

    const sqlFiles = readdirSync(migrationsDir).filter((entry) => entry.endsWith(".sql"));
    expect(sqlFiles).toContain("018_caseproof_accounts.sql");
    expect(sqlFiles).toContain("019_caseproof_lab_directory.sql");
    expect(
      sqlFiles.filter((entry) => /caseproof_case_packet|caseproof_missing_info/i.test(entry))
    ).toEqual([]);

    const source = readFileSync(`${platformSourceDir}${sep}labDirectoryPersistenceContract.ts`, "utf8");
    expect(source).not.toMatch(/(?:from|require|import)\s*\(?["'][^"']*(?:routes|app|db|database|postgres|auth|config|storage|upload)/i);
    expect(source).not.toMatch(/\b(?:SELECT|INSERT|UPDATE|DELETE)\s+/u);
  });

  it("maps rows into the existing pure lab directory entry contract", () => {
    const mapped = mapCaseProofLabDirectoryRow(row());
    const entry = mapLabDirectoryRowToEntry(row());

    expect(mapped.ok).toBe(true);
    expect(entry.ok).toBe(true);
    if (!mapped.ok || !entry.ok) throw new Error("Expected valid lab directory mapping.");

    expect(mapped.value).toMatchObject({
      rowId: "lab-synthetic-caseproof-verified",
      labId: "lab-synthetic-caseproof-verified",
      displayName: "Synthetic Verified CaseProof Lab",
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      createdByAccountId: accountIds.doctorOfficeAccountId,
      linkedCaseProofAccountId: accountIds.dentalLabAccountId,
      owningAccountId: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deleted: false,
      active: true,
      manualSelectable: true,
      seamlessExchangeCandidate: true
    });
    expect(entry.value).toMatchObject({
      labId: "lab-synthetic-caseproof-verified",
      displayName: "Synthetic Verified CaseProof Lab",
      synthetic: true
    });
    expect(Object.isFrozen(mapped.value)).toBe(true);
    expect(Object.isFrozen(entry.value)).toBe(true);
  });

  it("keeps display names required but never trusted as identity", () => {
    const displayOnlyVerifiedName = row({
      id: "lab-synthetic-display-only",
      entry_kind: "unmanaged_lab",
      display_name: "Synthetic Verified CaseProof Lab",
      connection_status: "not_connected",
      caseproof_verification_status: "not_applicable",
      linked_caseproof_account_id: null
    });
    const mapped = mapCaseProofLabDirectoryRow(displayOnlyVerifiedName);
    const trusted = assertLabDirectoryRowTrustedIdentityRules(displayOnlyVerifiedName);

    expect(mapped.ok).toBe(true);
    expect(trusted.ok).toBe(true);
    if (!mapped.ok || !trusted.ok) throw new Error("Expected unmanaged display row to map.");

    expect(mapped.value.seamlessExchangeCandidate).toBe(false);
    expect(mapped.value.manualSelectable).toBe(true);
    expect(trusted.value).toEqual({
      labId: "lab-synthetic-display-only",
      displayNameTrustedIdentity: false,
      manualOnly: true,
      internalOnly: false,
      seamlessExchangeCandidate: false,
      verifiedCaseProofAccountId: null
    });
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(row({ display_name: "   " })).success).toBe(false);
  });

  it("requires created-by account identity and explicit synthetic state", () => {
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(omitKey(row(), "created_by_account_id")).success).toBe(false);
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(row({ created_by_account_id: "" })).success).toBe(false);
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(omitKey(row(), "synthetic")).success).toBe(false);
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(row({ synthetic: undefined })).success).toBe(false);
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(row({ synthetic: false })).success).toBe(true);
  });

  it("fails closed for CaseProof rows without linked account identity or usable verification status", () => {
    expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(row({ linked_caseproof_account_id: null })).success).toBe(false);
    expect(
      caseProofLabDirectoryPersistenceRowSchema.safeParse(
        row({ caseproof_verification_status: "not_applicable" })
      ).success
    ).toBe(false);

    for (const caseproofVerificationStatus of ["verified", "pending", "revoked"]) {
      expect(
        caseProofLabDirectoryPersistenceRowSchema.safeParse(
          row({
            entry_kind: "unmanaged_lab",
            connection_status: "not_connected",
            caseproof_verification_status: caseproofVerificationStatus,
            linked_caseproof_account_id: null
          })
        ).success
      ).toBe(false);
    }

    expect(
      caseProofLabDirectoryPersistenceRowSchema.safeParse(
        row({
          entry_kind: "unmanaged_lab",
          connection_status: "not_connected",
          caseproof_verification_status: "not_applicable",
          linked_caseproof_account_id: accountIds.dentalLabAccountId
        })
      ).success
    ).toBe(false);
  });

  it("maps unmanaged and in-house labs to non-seamless identities", () => {
    const unmanaged = mapCaseProofLabDirectoryRow(
      buildSyntheticUnmanagedLabRow({
        id: "lab-synthetic-unmanaged-display",
        display_name: "Synthetic Display Only Lab",
        connection_status: "not_connected",
      })
    );
    const inHouse = assertLabDirectoryRowTrustedIdentityRules(
      buildSyntheticInHouseLabRow({
        id: "lab-synthetic-in-house-internal",
        display_name: "Synthetic Internal Lab"
      })
    );

    expect(unmanaged.ok).toBe(true);
    expect(inHouse.ok).toBe(true);
    if (!unmanaged.ok || !inHouse.ok) throw new Error("Expected unmanaged and in-house mappings.");

    expect(unmanaged.value.manualSelectable).toBe(true);
    expect(unmanaged.value.seamlessExchangeCandidate).toBe(false);
    expect(inHouse.value).toMatchObject({
      manualOnly: false,
      internalOnly: true,
      seamlessExchangeCandidate: false,
      verifiedCaseProofAccountId: null
    });
    expect(
      caseProofLabDirectoryPersistenceRowSchema.safeParse(
        row({
          entry_kind: "in_house_lab",
          caseproof_verification_status: "not_applicable",
          owning_account_id: null,
          linked_caseproof_account_id: null
        })
      ).success
    ).toBe(false);
    expect(
      caseProofLabDirectoryPersistenceRowSchema.safeParse(row({ owning_account_id: accountIds.doctorOfficeAccountId }))
        .success
    ).toBe(false);
  });

  it("treats only active verified linked CaseProof rows as seamless exchange candidates", () => {
    const trusted = assertLabDirectoryRowTrustedIdentityRules(row());
    expect(trusted.ok).toBe(true);
    if (!trusted.ok) throw new Error("Expected trusted CaseProof lab identity.");

    expect(trusted.value).toEqual({
      labId: "lab-synthetic-caseproof-verified",
      displayNameTrustedIdentity: false,
      manualOnly: false,
      internalOnly: false,
      seamlessExchangeCandidate: true,
      verifiedCaseProofAccountId: accountIds.dentalLabAccountId
    });

    for (const connection_status of ["inactive", "pending_invite", "blocked", "not_connected"]) {
      const mapped = mapCaseProofLabDirectoryRow(row({ connection_status }));
      expect(mapped.ok, connection_status).toBe(true);
      if (!mapped.ok) throw new Error(`Expected ${connection_status} row to map.`);

      expect(mapped.value.active, connection_status).toBe(false);
      expect(mapped.value.seamlessExchangeCandidate, connection_status).toBe(false);
      expect(isActiveLabDirectoryRow(row({ connection_status })), connection_status).toBe(false);
      expect(assertLabDirectoryRowTrustedIdentityRules(row({ connection_status })).ok, connection_status).toBe(false);
    }

    const pendingVerification = mapCaseProofLabDirectoryRow(row({ caseproof_verification_status: "pending" }));
    expect(pendingVerification.ok).toBe(true);
    if (!pendingVerification.ok) throw new Error("Expected pending CaseProof row to map.");
    expect(pendingVerification.value.active).toBe(true);
    expect(pendingVerification.value.seamlessExchangeCandidate).toBe(false);
  });

  it("marks soft-deleted rows as deleted and never active", () => {
    const deleted = mapCaseProofLabDirectoryRow(row({ deleted_at: "2026-06-20T12:00:00.000Z" }));
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) throw new Error("Expected deleted row to map.");

    expect(deleted.value.deleted).toBe(true);
    expect(deleted.value.active).toBe(false);
    expect(deleted.value.manualSelectable).toBe(false);
    expect(deleted.value.seamlessExchangeCandidate).toBe(false);
    expect(isDeletedLabDirectoryRow(row({ deleted_at: "2026-06-20T12:00:00.000Z" }))).toBe(true);
    expect(isActiveLabDirectoryRow(row({ deleted_at: "2026-06-20T12:00:00.000Z" }))).toBe(false);
  });

  it("stays pure and is only consumed by the approved read-only route", () => {
    const runtimeFiles = sourceFilesUnder(srcRoot).filter((file) => {
      const relativePath = relative(srcRoot, file).split(sep).join("/");
      return !relativePath.startsWith("platform/");
    });
    const runtimeImports = runtimeFiles
      .map((file) => {
        const source = readFileSync(file, "utf8");
        const relativePath = relative(srcRoot, file).split(sep).join("/");
        return { relativePath, source };
      })
      .filter(({ source }) => /labDirectoryPersistenceContract/.test(source));

    expect(runtimeImports.map(({ relativePath }) => relativePath)).toEqual([
      "routes/caseProofLabDirectory.ts"
    ]);
    expect(existsSync(`${migrationsDir}${sep}019_caseproof_lab_directory.sql`)).toBe(true);
  });

  it("documents the mapper as pure preparation without approving smoke checks or writes", () => {
    const doc = readFileSync(contractDoc, "utf8");

    expect(doc).toContain("caseproof_lab_directory_entries");
    expect(doc).toContain("mapCaseProofLabDirectoryRow");
    expect(doc).toContain("mapLabDirectoryRowToEntry");
    expect(doc).toContain("display_name` is required but never trusted identity");
    expect(doc).toContain("Soft-deleted rows can still be mapped for review, but they are never active");
    expect(doc).toContain("approved read-only lab-directory store");
    expect(doc).toContain("read-only Settings web display were approved separately");
    expect(doc).toContain("Tina's standing approval now moves synthetic smoke checks forward");
    expect(doc).toContain("production enablement, writes, lab exchange, public/no-login links, uploads/storage, AI/model calls, and PHI behavior still require separate tracked slices");
    expect(doc).not.toContain("synthetic smoke, production enablement, and exchange still require separate approval phrases");
    expect(doc).toContain("runtime writes");
    expect(doc).toContain("PHI behavior");
  });
});
