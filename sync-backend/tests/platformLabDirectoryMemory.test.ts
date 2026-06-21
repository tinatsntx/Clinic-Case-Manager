import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  deniedCaseProofPersistenceFieldNames,
  findDeniedCaseProofPersistenceFieldNames
} from "../src/platform/accountPersistenceContract";
import {
  buildSyntheticInHouseLabRow,
  buildSyntheticInvalidLabDirectoryRows,
  buildSyntheticUnmanagedLabRow,
  buildSyntheticVerifiedCaseProofLabRow,
  syntheticLabDirectoryAccountIds
} from "./helpers/caseproofLabDirectoryFixtures";
import { MemoryCaseProofLabDirectoryStore } from "./helpers/memoryCaseProofLabDirectoryStore";

const later = "2026-06-20T12:00:00.000Z";
const accountIds = syntheticLabDirectoryAccountIds();
const clinicAccountId = accountIds.doctorOfficeAccountId;
const labAccountId = accountIds.dentalLabAccountId;
const otherAccountId = accountIds.foreignDoctorOfficeAccountId;
const migrationsDir = fileURLToPath(new URL("../src/db/migrations", import.meta.url));
const srcRoot = fileURLToPath(new URL("../src", import.meta.url));
const helperPath = fileURLToPath(new URL("./helpers/memoryCaseProofLabDirectoryStore.ts", import.meta.url));
const docPath = fileURLToPath(new URL("../../docs/caseproof-lab-directory-memory-proof.md", import.meta.url));

function labRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...buildSyntheticUnmanagedLabRow({
      created_by_account_id: clinicAccountId
    }),
    ...overrides
  };
}

function caseProofLabRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...buildSyntheticVerifiedCaseProofLabRow({
      created_by_account_id: labAccountId,
      linked_caseproof_account_id: labAccountId
    }),
    ...overrides
  };
}

function inHouseLabRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...buildSyntheticInHouseLabRow({
      created_by_account_id: clinicAccountId,
      owning_account_id: clinicAccountId
    }),
    ...overrides
  };
}

function sourceFilesUnder(pathname: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(pathname)) {
    const fullPath = join(pathname, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      files.push(...sourceFilesUnder(fullPath));
    } else if (entry.endsWith(".ts")) {
      files.push(fullPath);
    }
  }

  return files;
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

describe("memory CaseProof lab directory store proof", () => {
  it("behaves safely when empty or asked for unknown IDs", async () => {
    const store = new MemoryCaseProofLabDirectoryStore();

    await expect(store.getLabDirectoryEntryById("acct-missing", "lab-missing")).resolves.toBeNull();
    await expect(store.listLabDirectoryEntriesForAccount("acct-missing")).resolves.toEqual([]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-missing")).resolves.toEqual([]);
  });

  it("returns active unmanaged labs as manual-only selectable entries", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [labRow({ connection_status: "active" })]
    });

    const all = await store.listLabDirectoryEntriesForAccount(clinicAccountId);
    const selectable = await store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId);
    const byId = await store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-unmanaged");

    expect(all).toHaveLength(1);
    expect(Object.isFrozen(all)).toBe(true);
    expect(Object.isFrozen(all[0])).toBe(true);
    expect(byId).toMatchObject({
      labId: "lab-synthetic-unmanaged",
      entryKind: "unmanaged_lab",
      manualSelectable: true,
      seamlessExchangeCandidate: false,
      active: true
    });
    expect(selectable).toEqual([
      expect.objectContaining({
        labId: "lab-synthetic-unmanaged",
        entryKind: "unmanaged_lab",
        manualSelectable: true,
        seamlessExchangeCandidate: false
      })
    ]);
    expect(Object.keys(selectable[0]).sort()).not.toContain("display_name");
  });

  it("returns active verified linked CaseProof labs as seamless candidates only for their created account", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [caseProofLabRow()]
    });

    await expect(store.listSelectableLabDirectoryEntriesForAccount(labAccountId)).resolves.toEqual([
      expect.objectContaining({
        labId: "lab-synthetic-caseproof-verified",
        entryKind: "caseproof_lab",
        linkedCaseProofAccountId: labAccountId,
        manualSelectable: true,
        seamlessExchangeCandidate: true
      })
    ]);
    await expect(store.listLabDirectoryEntriesForAccount(clinicAccountId)).resolves.toEqual([]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId)).resolves.toEqual([]);
  });

  it("keeps in-house labs internal and selectable only when owned by the same account", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        inHouseLabRow(),
        inHouseLabRow({
          id: "lab-synthetic-in-house-foreign-owned",
          created_by_account_id: clinicAccountId,
          owning_account_id: otherAccountId,
          display_name: "Synthetic Foreign Owned Internal Lab"
        })
      ]
    });

    const all = await store.listLabDirectoryEntriesForAccount(clinicAccountId);
    const selectable = await store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId);

    expect(all.map((entry) => entry.labId)).toEqual(["lab-synthetic-in-house-foreign-owned", "lab-synthetic-in-house"]);
    expect(selectable).toEqual([
      expect.objectContaining({
        labId: "lab-synthetic-in-house",
        entryKind: "in_house_lab",
        owningAccountId: clinicAccountId,
        manualSelectable: true,
        seamlessExchangeCandidate: false
      })
    ]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount(otherAccountId)).resolves.toEqual([]);
  });

  it("excludes deleted rows from lookup and active/selectable lists", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-synthetic-deleted", connection_status: "active", deleted_at: later }),
        caseProofLabRow({ id: "lab-synthetic-deleted-caseproof", deleted_at: later })
      ]
    });

    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-deleted")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById(labAccountId, "lab-synthetic-deleted-caseproof")).resolves.toBeNull();
    await expect(store.listLabDirectoryEntriesForAccount(clinicAccountId)).resolves.toEqual([]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount(labAccountId)).resolves.toEqual([]);
  });

  it("keeps disconnected rows non-seamless and excludes blocked inactive pending rows from selectable lists", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-synthetic-blocked", display_name: "Synthetic Blocked Lab", connection_status: "blocked" }),
        labRow({ id: "lab-synthetic-inactive", display_name: "Synthetic Inactive Lab", connection_status: "inactive" }),
        labRow({ id: "lab-synthetic-not-connected", display_name: "Synthetic Not Connected Lab" }),
        caseProofLabRow({
          id: "lab-synthetic-pending-invite",
          display_name: "Synthetic Pending Invite CaseProof Lab",
          connection_status: "pending_invite",
          caseproof_verification_status: "pending"
        })
      ]
    });

    const all = await store.listLabDirectoryEntriesForAccount(clinicAccountId);
    const labAccountAll = await store.listLabDirectoryEntriesForAccount(labAccountId);

    expect(all.map((entry) => entry.labId)).toEqual([
      "lab-synthetic-blocked",
      "lab-synthetic-inactive",
      "lab-synthetic-not-connected"
    ]);
    expect(all.find((entry) => entry.labId === "lab-synthetic-blocked")?.manualSelectable).toBe(false);
    expect(all.find((entry) => entry.labId === "lab-synthetic-inactive")?.manualSelectable).toBe(false);
    expect(all.find((entry) => entry.labId === "lab-synthetic-not-connected")).toMatchObject({
      active: false,
      manualSelectable: true,
      seamlessExchangeCandidate: false
    });
    expect(labAccountAll).toEqual([
      expect.objectContaining({
        labId: "lab-synthetic-pending-invite",
        active: false,
        seamlessExchangeCandidate: false
      })
    ]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId)).resolves.toEqual([
      expect.objectContaining({
        labId: "lab-synthetic-not-connected",
        manualSelectable: true,
        seamlessExchangeCandidate: false
      })
    ]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount(labAccountId)).resolves.toEqual([]);
  });

  it("ignores invalid rows and fails closed for invalid CaseProof and display shapes", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        ...buildSyntheticInvalidLabDirectoryRows(),
        labRow({ id: "lab-synthetic-valid", display_name: "Synthetic Valid Lab", connection_status: "active" })
      ]
    });

    await expect(
      store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-invalid-missing-linked-account")
    ).resolves.toBeNull();
    await expect(
      store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-invalid-unmanaged-verified")
    ).resolves.toBeNull();
    await expect(
      store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-invalid-blank-display")
    ).resolves.toBeNull();
    await expect(store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId)).resolves.toEqual([
      expect.objectContaining({ labId: "lab-synthetic-valid" })
    ]);
  });

  it("does not return foreign-created rows for another account", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-synthetic-clinic", display_name: "Synthetic Clinic Lab", connection_status: "active" }),
        labRow({
          id: "lab-synthetic-other",
          created_by_account_id: otherAccountId,
          display_name: "Synthetic Other Account Lab",
          connection_status: "active"
        })
      ]
    });

    await expect(store.listLabDirectoryEntriesForAccount(clinicAccountId)).resolves.toEqual([
      expect.objectContaining({ labId: "lab-synthetic-clinic" })
    ]);
    await expect(store.listLabDirectoryEntriesForAccount(otherAccountId)).resolves.toEqual([
      expect.objectContaining({ labId: "lab-synthetic-other" })
    ]);
    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-other")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById(otherAccountId, "lab-synthetic-other")).resolves.toMatchObject({
      labId: "lab-synthetic-other"
    });
    await expect(store.listSelectableLabDirectoryEntriesForAccount(labAccountId)).resolves.toEqual([]);
  });

  it("fails closed for duplicate IDs and display-name collisions do not merge identity", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-synthetic-duplicate", display_name: "Synthetic Shared Name", connection_status: "active" }),
        labRow({ id: "lab-synthetic-duplicate", display_name: "Synthetic Shared Name", connection_status: "active" }),
        labRow({ id: "lab-synthetic-same-name-clinic", display_name: "Synthetic Collision Lab", connection_status: "active" }),
        labRow({
          id: "lab-synthetic-same-name-lab",
          created_by_account_id: labAccountId,
          display_name: "Synthetic Collision Lab",
          connection_status: "active"
        })
      ]
    });

    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-duplicate")).resolves.toBeNull();
    await expect(store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId)).resolves.toEqual([
      expect.objectContaining({ labId: "lab-synthetic-same-name-clinic", displayName: "Synthetic Collision Lab" })
    ]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount(labAccountId)).resolves.toEqual([
      expect.objectContaining({ labId: "lab-synthetic-same-name-lab", displayName: "Synthetic Collision Lab" })
    ]);
  });

  it("uses defensive copies for returned entries", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [labRow({ connection_status: "active" })]
    });
    const first = await store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-unmanaged");
    const second = await store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-unmanaged");
    if (first === null || second === null) throw new Error("Expected lab row.");

    expect(Object.isFrozen(first)).toBe(true);
    expect(first).not.toBe(second);
    expect(() => {
      (first as { entryKind: string }).entryKind = "caseproof_lab";
    }).toThrow(TypeError);
    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-unmanaged")).resolves.toMatchObject({
      entryKind: "unmanaged_lab"
    });
  });

  it("does not expose PHI or payload-denylisted fields from accepted outputs", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-synthetic-valid", connection_status: "active" }),
        labRow({ id: "lab-synthetic-rejected-patient", patientName: "Not allowed", connection_status: "active" }),
        caseProofLabRow({ id: "lab-synthetic-rejected-token", accessToken: "not-allowed" })
      ]
    });

    const output = {
      byId: await store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-valid"),
      all: await store.listLabDirectoryEntriesForAccount(clinicAccountId),
      selectable: await store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId)
    };
    const outputKeys = collectKeys(output);

    expect(findDeniedCaseProofPersistenceFieldNames(outputKeys)).toEqual([]);
    for (const denied of deniedCaseProofPersistenceFieldNames) {
      expect(JSON.stringify(output)).not.toContain(denied);
    }
    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-rejected-patient")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById(labAccountId, "lab-synthetic-rejected-token")).resolves.toBeNull();
  });

  it("stays test-only and does not create runtime imports", () => {
    const sqlFiles = readdirSync(migrationsDir).filter((entry) => entry.endsWith(".sql"));
    const helperSource = readFileSync(helperPath, "utf8");
    const runtimeImports = sourceFilesUnder(srcRoot)
      .map((file) => ({
        relativePath: relative(srcRoot, file).split(sep).join("/"),
        source: readFileSync(file, "utf8")
      }))
      .filter(({ source }) => /memoryCaseProofLabDirectoryStore/.test(source));

    expect(sqlFiles).toContain("018_caseproof_accounts.sql");
    expect(sqlFiles).toContain("019_caseproof_lab_directory.sql");
    expect(existsSync(join(migrationsDir, "019_caseproof_lab_directory.sql"))).toBe(true);
    expect(helperSource).not.toMatch(/\b(?:SELECT|INSERT|UPDATE|DELETE)\s+/u);
    expect(helperSource).not.toMatch(/(?:from|require|import)\s*\(?["'][^"']*(?:routes|app|db|database|postgres|auth|config|storage|upload)/i);
    expect(runtimeImports.map(({ relativePath }) => relativePath)).toEqual([]);
  });

  it("documents the memory proof as test-only and unwired", () => {
    const doc = readFileSync(docPath, "utf8");

    expect(doc).toContain("test-only");
    expect(doc).toContain("sync-backend/tests/helpers/memoryCaseProofLabDirectoryStore.ts");
    expect(doc).toContain("caseproof_lab_directory_entries");
    expect(doc).toContain("019_caseproof_lab_directory.sql");
    expect(doc).toContain("Postgres store now exists separately as a platform-local read-only adapter");
    expect(doc).toContain("approved read-only Settings web display/client now exists in a later slice");
    expect(doc).toContain("no writes, production flag enablement, lab exchange, additional UI, or PHI behavior");
    expect(doc).not.toContain("No web API client methods or web display exist yet.");
    expect(doc).toContain("display name is not identity");
    expect(doc).toContain("unmanaged, CaseProof, and in-house");
    expect(doc).toContain("not exported from the production platform barrel");
  });
});
