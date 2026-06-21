import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  caseProofLabDirectoryPersistenceRowSchema,
  mapCaseProofLabDirectoryRow,
  type CaseProofLabDirectoryPersistenceRow
} from "../src/platform/labDirectoryPersistenceContract";
import {
  buildSyntheticDeletedLabDirectoryRow,
  buildSyntheticInHouseLabRow,
  buildSyntheticInvalidLabDirectoryRows,
  buildSyntheticPendingCaseProofLabRow,
  buildSyntheticRevokedCaseProofLabRow,
  buildSyntheticUnmanagedLabRow,
  buildSyntheticVerifiedCaseProofLabRow,
  syntheticLabDirectoryAccountIds
} from "./helpers/caseproofLabDirectoryFixtures";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const srcRoot = fileURLToPath(new URL("../src", import.meta.url));
const webSrcRoot = fileURLToPath(new URL("../../web/src", import.meta.url));
const scriptsRoot = fileURLToPath(new URL("../../scripts", import.meta.url));
const migrationsDir = fileURLToPath(new URL("../src/db/migrations", import.meta.url));
const helperPath = fileURLToPath(new URL("./helpers/caseproofLabDirectoryFixtures.ts", import.meta.url));
const docPath = fileURLToPath(new URL("../../docs/caseproof-lab-directory-synthetic-fixtures.md", import.meta.url));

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

const deniedFieldPattern =
  /patient|dob|ssn|note|ocr|image|file|bytes|ai_prompt|ai_response|credential|payload|token|secret|url/i;
const phiShapedValuePattern =
  /\b\d{3}-\d{2}-\d{4}\b|\b(?:DOB|SSN|MRN)\b|@(?:gmail|yahoo|hotmail|outlook)\.com|\b[A-Z][a-z]+,\s*[A-Z]\d{4}\b/u;

function validFixtureRows(): readonly Readonly<CaseProofLabDirectoryPersistenceRow>[] {
  return Object.freeze([
    buildSyntheticUnmanagedLabRow(),
    buildSyntheticVerifiedCaseProofLabRow(),
    buildSyntheticPendingCaseProofLabRow(),
    buildSyntheticRevokedCaseProofLabRow(),
    buildSyntheticInHouseLabRow(),
    buildSyntheticDeletedLabDirectoryRow()
  ]);
}

function sourceFilesUnder(pathname: string, extensions = [".ts", ".tsx", ".mjs", ".js"]): string[] {
  if (!existsSync(pathname)) return [];

  const files: string[] = [];
  for (const entry of readdirSync(pathname)) {
    const fullPath = join(pathname, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      files.push(...sourceFilesUnder(fullPath, extensions));
    } else if (extensions.some((extension) => entry.endsWith(extension))) {
      files.push(fullPath);
    }
  }
  return files;
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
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

describe("CaseProof lab directory synthetic fixture builders", () => {
  it("exposes frozen synthetic account IDs for future smoke tests", () => {
    const accountIds = syntheticLabDirectoryAccountIds();

    expect(accountIds).toEqual({
      doctorOfficeAccountId: "acct-synthetic-doctor-office",
      dentalLabAccountId: "acct-synthetic-dental-lab",
      demoAccountId: "acct-synthetic-demo",
      foreignDoctorOfficeAccountId: "acct-synthetic-foreign-office"
    });
    expect(Object.isFrozen(accountIds)).toBe(true);
    for (const accountId of Object.values(accountIds)) {
      expect(accountId).toContain("synthetic");
      expect(accountId).not.toMatch(phiShapedValuePattern);
    }
  });

  it("builds only the pure persistence row shape with explicit synthetic markers", () => {
    for (const row of validFixtureRows()) {
      expect(Object.keys(row).sort()).toEqual(expectedRowKeys);
      expect(row.synthetic).toBe(true);
      expect(row.id).toContain("synthetic");
      expect(row.created_by_account_id).toContain("synthetic");
      expect(row.display_name).toContain("Synthetic");
      expect(Object.isFrozen(row)).toBe(true);
      expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(row).success).toBe(true);
    }
  });

  it("maps intended fixture rows through the pure persistence mapper", () => {
    const unmanaged = mapCaseProofLabDirectoryRow(buildSyntheticUnmanagedLabRow());
    const verified = mapCaseProofLabDirectoryRow(buildSyntheticVerifiedCaseProofLabRow());
    const pending = mapCaseProofLabDirectoryRow(buildSyntheticPendingCaseProofLabRow());
    const revoked = mapCaseProofLabDirectoryRow(buildSyntheticRevokedCaseProofLabRow());
    const inHouse = mapCaseProofLabDirectoryRow(buildSyntheticInHouseLabRow());
    const deleted = mapCaseProofLabDirectoryRow(buildSyntheticDeletedLabDirectoryRow());

    expect(unmanaged).toMatchObject({
      ok: true,
      value: {
        entryKind: "unmanaged_lab",
        manualSelectable: true,
        seamlessExchangeCandidate: false
      }
    });
    expect(verified).toMatchObject({
      ok: true,
      value: {
        entryKind: "caseproof_lab",
        connectionStatus: "active",
        caseProofVerificationStatus: "verified",
        linkedCaseProofAccountId: "acct-synthetic-dental-lab",
        manualSelectable: true,
        seamlessExchangeCandidate: true
      }
    });
    expect(pending).toMatchObject({
      ok: true,
      value: {
        entryKind: "caseproof_lab",
        connectionStatus: "pending_invite",
        caseProofVerificationStatus: "pending",
        seamlessExchangeCandidate: false
      }
    });
    expect(revoked).toMatchObject({
      ok: true,
      value: {
        entryKind: "caseproof_lab",
        caseProofVerificationStatus: "revoked",
        seamlessExchangeCandidate: false
      }
    });
    expect(inHouse).toMatchObject({
      ok: true,
      value: {
        entryKind: "in_house_lab",
        owningAccountId: "acct-synthetic-doctor-office",
        seamlessExchangeCandidate: false
      }
    });
    expect(deleted).toMatchObject({
      ok: true,
      value: {
        deleted: true,
        active: false,
        manualSelectable: false,
        seamlessExchangeCandidate: false
      }
    });
  });

  it("builds invalid synthetic rows that fail closed through the pure mapper", () => {
    const invalidRows = buildSyntheticInvalidLabDirectoryRows();

    expect(Object.isFrozen(invalidRows)).toBe(true);
    expect(invalidRows.map((row) => row.id)).toEqual([
      "lab-synthetic-invalid-blank-display",
      "lab-synthetic-invalid-missing-linked-account",
      "lab-synthetic-invalid-unmanaged-verified"
    ]);
    for (const row of invalidRows) {
      expect(row.synthetic).toBe(true);
      expect(caseProofLabDirectoryPersistenceRowSchema.safeParse(row).success).toBe(false);
      expect(mapCaseProofLabDirectoryRow(row).ok).toBe(false);
    }
  });

  it("keeps fixture rows free of PHI-shaped values and forbidden payload fields", () => {
    const rows = [...validFixtureRows(), ...buildSyntheticInvalidLabDirectoryRows()];
    const keys = collectKeys(rows);
    const serialized = JSON.stringify(rows);

    expect(keys.filter((key) => deniedFieldPattern.test(key))).toEqual([]);
    expect(serialized).not.toMatch(phiShapedValuePattern);
    expect(serialized).not.toMatch(/real patient|real doctor|real lab|credentialed URL|OCR|raw notes|payload fields/iu);
  });

  it("normalizes override display names to remain synthetic and returns defensive copies", () => {
    const first = buildSyntheticUnmanagedLabRow({
      display_name: "Local Lab",
      id: "lab-local",
      created_by_account_id: "acct-local"
    });
    const second = buildSyntheticUnmanagedLabRow({
      display_name: "Local Lab",
      id: "lab-local",
      created_by_account_id: "acct-local"
    });

    expect(first.display_name).toBe("Synthetic Local Lab");
    expect(first.id).toBe("synthetic-lab-local");
    expect(first.created_by_account_id).toBe("synthetic-acct-local");
    expect(second.display_name).toBe("Synthetic Local Lab");
    expect(first).not.toBe(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(() => {
      (first as CaseProofLabDirectoryPersistenceRow).display_name = "Mutated";
    }).toThrow(TypeError);
    expect(second.display_name).toBe("Synthetic Local Lab");
  });

  it("keeps the fixture helper test-only and out of runtime, web, and seed paths", () => {
    const helperSource = readFileSync(helperPath, "utf8");
    const runtimeImports = sourceFilesUnder(srcRoot)
      .map((file) => ({ relativePath: relativeRepoPath(file), source: readFileSync(file, "utf8") }))
      .filter(({ source }) => /caseproofLabDirectoryFixtures/.test(source));
    const webRuntimeImports = sourceFilesUnder(webSrcRoot)
      .filter((file) => !relativeRepoPath(file).startsWith("web/src/test/"))
      .map((file) => ({ relativePath: relativeRepoPath(file), source: readFileSync(file, "utf8") }))
      .filter(({ source }) => /caseproofLabDirectoryFixtures|Synthetic Verified CaseProof Lab/iu.test(source));
    const productionSeedUses = sourceFilesUnder(scriptsRoot)
      .map((file) => ({ relativePath: relativeRepoPath(file), source: readFileSync(file, "utf8") }))
      .filter(({ source }) => /caseproofLabDirectoryFixtures|Synthetic Verified CaseProof Lab/iu.test(source));

    expect(relativeRepoPath(helperPath)).toBe("sync-backend/tests/helpers/caseproofLabDirectoryFixtures.ts");
    expect(helperSource).not.toMatch(/\b(?:SELECT|INSERT|UPDATE|DELETE)\s+/u);
    expect(helperSource).not.toMatch(/(?:from|require|import)\s*\(?["'][^"']*(?:routes|app|db|database|postgres|auth|config|storage|upload)/i);
    expect(runtimeImports.map(({ relativePath }) => relativePath)).toEqual([]);
    expect(webRuntimeImports.map(({ relativePath }) => relativePath)).toEqual([]);
    expect(productionSeedUses.map(({ relativePath }) => relativePath)).toEqual([]);
    expect(readdirSync(migrationsDir).filter((entry) => /019_caseproof_lab_directory/iu.test(entry))).toEqual([
      "019_caseproof_lab_directory.sql"
    ]);
  });

  it("documents the fixture builders as test-only and not production seed data", () => {
    const doc = readFileSync(docPath, "utf8");
    const normalizedDoc = doc.toLowerCase();

    expect(normalizedDoc).toContain("why the fixtures exist");
    expect(normalizedDoc).toContain("test-only");
    expect(normalizedDoc).toContain("not database seed data");
    expect(normalizedDoc).toContain("not production data");
    expect(normalizedDoc).toContain("all names and ids are synthetic");
    expect(normalizedDoc).toContain("future acceptance-smoke tests");
    expect(normalizedDoc).toContain("lab-directory migration/store/api plus approved web-display tests");
    expect(normalizedDoc).not.toContain("future web-display tests");
    expect(normalizedDoc).toContain("fixture categories");
    expect(normalizedDoc).toContain("intentionally forbidden");
    expect(normalizedDoc).toContain("new lab-directory test slice should reuse these fixtures");
  });
});
