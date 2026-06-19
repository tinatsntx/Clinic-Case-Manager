import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  deniedCaseProofPersistenceFieldNames,
  findDeniedCaseProofPersistenceFieldNames
} from "../src/platform/accountPersistenceContract";
import { MemoryCaseProofLabDirectoryStore } from "./helpers/memoryCaseProofLabDirectoryStore";

const now = "2026-06-19T12:00:00.000Z";
const later = "2026-06-20T12:00:00.000Z";
const migrationsDir = fileURLToPath(new URL("../src/db/migrations", import.meta.url));
const srcRoot = fileURLToPath(new URL("../src", import.meta.url));
const helperPath = fileURLToPath(new URL("./helpers/memoryCaseProofLabDirectoryStore.ts", import.meta.url));
const docPath = fileURLToPath(new URL("../../docs/caseproof-lab-directory-memory-proof.md", import.meta.url));

function labRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "lab-unmanaged",
    created_by_account_id: "acct-clinic",
    entry_kind: "unmanaged_lab",
    display_name: "Display Only Lab",
    connection_status: "not_connected",
    caseproof_verification_status: "not_applicable",
    owning_account_id: null,
    linked_caseproof_account_id: null,
    synthetic: true,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides
  };
}

function caseProofLabRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return labRow({
    id: "lab-caseproof",
    created_by_account_id: "acct-lab",
    entry_kind: "caseproof_lab",
    display_name: "CaseProof Dental Lab",
    connection_status: "active",
    caseproof_verification_status: "verified",
    linked_caseproof_account_id: "acct-lab",
    ...overrides
  });
}

function inHouseLabRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return labRow({
    id: "lab-in-house",
    created_by_account_id: "acct-clinic",
    entry_kind: "in_house_lab",
    display_name: "Clinic Internal Lab",
    connection_status: "active",
    caseproof_verification_status: "not_applicable",
    owning_account_id: "acct-clinic",
    ...overrides
  });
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

    const all = await store.listLabDirectoryEntriesForAccount("acct-clinic");
    const selectable = await store.listSelectableLabDirectoryEntriesForAccount("acct-clinic");
    const byId = await store.getLabDirectoryEntryById("acct-clinic", "lab-unmanaged");

    expect(all).toHaveLength(1);
    expect(Object.isFrozen(all)).toBe(true);
    expect(Object.isFrozen(all[0])).toBe(true);
    expect(byId).toMatchObject({
      labId: "lab-unmanaged",
      entryKind: "unmanaged_lab",
      manualSelectable: true,
      seamlessExchangeCandidate: false,
      active: true
    });
    expect(selectable).toEqual([
      expect.objectContaining({
        labId: "lab-unmanaged",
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

    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-lab")).resolves.toEqual([
      expect.objectContaining({
        labId: "lab-caseproof",
        entryKind: "caseproof_lab",
        linkedCaseProofAccountId: "acct-lab",
        manualSelectable: true,
        seamlessExchangeCandidate: true
      })
    ]);
    await expect(store.listLabDirectoryEntriesForAccount("acct-clinic")).resolves.toEqual([]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-clinic")).resolves.toEqual([]);
  });

  it("keeps in-house labs internal and selectable only when owned by the same account", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        inHouseLabRow(),
        inHouseLabRow({
          id: "lab-in-house-foreign-owned",
          created_by_account_id: "acct-clinic",
          owning_account_id: "acct-other",
          display_name: "Foreign Owned Internal Lab"
        })
      ]
    });

    const all = await store.listLabDirectoryEntriesForAccount("acct-clinic");
    const selectable = await store.listSelectableLabDirectoryEntriesForAccount("acct-clinic");

    expect(all.map((entry) => entry.labId)).toEqual(["lab-in-house", "lab-in-house-foreign-owned"]);
    expect(selectable).toEqual([
      expect.objectContaining({
        labId: "lab-in-house",
        entryKind: "in_house_lab",
        owningAccountId: "acct-clinic",
        manualSelectable: true,
        seamlessExchangeCandidate: false
      })
    ]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-other")).resolves.toEqual([]);
  });

  it("excludes deleted rows from lookup and active/selectable lists", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-deleted", connection_status: "active", deleted_at: later }),
        caseProofLabRow({ id: "lab-deleted-caseproof", deleted_at: later })
      ]
    });

    await expect(store.getLabDirectoryEntryById("acct-clinic", "lab-deleted")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById("acct-lab", "lab-deleted-caseproof")).resolves.toBeNull();
    await expect(store.listLabDirectoryEntriesForAccount("acct-clinic")).resolves.toEqual([]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-lab")).resolves.toEqual([]);
  });

  it("keeps disconnected rows non-seamless and excludes blocked inactive pending rows from selectable lists", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-blocked", display_name: "Blocked Lab", connection_status: "blocked" }),
        labRow({ id: "lab-inactive", display_name: "Inactive Lab", connection_status: "inactive" }),
        labRow({ id: "lab-not-connected", display_name: "Not Connected Lab" }),
        caseProofLabRow({
          id: "lab-pending-invite",
          display_name: "Pending Invite CaseProof Lab",
          connection_status: "pending_invite",
          caseproof_verification_status: "pending"
        })
      ]
    });

    const all = await store.listLabDirectoryEntriesForAccount("acct-clinic");
    const labAccountAll = await store.listLabDirectoryEntriesForAccount("acct-lab");

    expect(all.map((entry) => entry.labId)).toEqual(["lab-blocked", "lab-inactive", "lab-not-connected"]);
    expect(all.find((entry) => entry.labId === "lab-blocked")?.manualSelectable).toBe(false);
    expect(all.find((entry) => entry.labId === "lab-inactive")?.manualSelectable).toBe(false);
    expect(all.find((entry) => entry.labId === "lab-not-connected")).toMatchObject({
      active: false,
      manualSelectable: true,
      seamlessExchangeCandidate: false
    });
    expect(labAccountAll).toEqual([
      expect.objectContaining({
        labId: "lab-pending-invite",
        active: false,
        seamlessExchangeCandidate: false
      })
    ]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-clinic")).resolves.toEqual([
      expect.objectContaining({
        labId: "lab-not-connected",
        manualSelectable: true,
        seamlessExchangeCandidate: false
      })
    ]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-lab")).resolves.toEqual([]);
  });

  it("ignores invalid rows and fails closed for invalid CaseProof and display shapes", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        caseProofLabRow({ id: "lab-missing-link", linked_caseproof_account_id: null }),
        labRow({
          id: "lab-non-caseproof-verified",
          connection_status: "active",
          caseproof_verification_status: "verified"
        }),
        labRow({ id: "lab-blank-display", display_name: "   " }),
        labRow({ id: "lab-valid", display_name: "Valid Lab", connection_status: "active" })
      ]
    });

    await expect(store.getLabDirectoryEntryById("acct-lab", "lab-missing-link")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById("acct-clinic", "lab-non-caseproof-verified")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById("acct-clinic", "lab-blank-display")).resolves.toBeNull();
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-clinic")).resolves.toEqual([
      expect.objectContaining({ labId: "lab-valid" })
    ]);
  });

  it("does not return foreign-created rows for another account", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-clinic", display_name: "Clinic Lab", connection_status: "active" }),
        labRow({
          id: "lab-other",
          created_by_account_id: "acct-other",
          display_name: "Other Account Lab",
          connection_status: "active"
        })
      ]
    });

    await expect(store.listLabDirectoryEntriesForAccount("acct-clinic")).resolves.toEqual([
      expect.objectContaining({ labId: "lab-clinic" })
    ]);
    await expect(store.listLabDirectoryEntriesForAccount("acct-other")).resolves.toEqual([
      expect.objectContaining({ labId: "lab-other" })
    ]);
    await expect(store.getLabDirectoryEntryById("acct-clinic", "lab-other")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById("acct-other", "lab-other")).resolves.toMatchObject({
      labId: "lab-other"
    });
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-lab")).resolves.toEqual([]);
  });

  it("fails closed for duplicate IDs and display-name collisions do not merge identity", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-duplicate", display_name: "Shared Name", connection_status: "active" }),
        labRow({ id: "lab-duplicate", display_name: "Shared Name", connection_status: "active" }),
        labRow({ id: "lab-same-name-clinic", display_name: "Collision Lab", connection_status: "active" }),
        labRow({
          id: "lab-same-name-lab",
          created_by_account_id: "acct-lab",
          display_name: "Collision Lab",
          connection_status: "active"
        })
      ]
    });

    await expect(store.getLabDirectoryEntryById("acct-clinic", "lab-duplicate")).resolves.toBeNull();
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-clinic")).resolves.toEqual([
      expect.objectContaining({ labId: "lab-same-name-clinic", displayName: "Collision Lab" })
    ]);
    await expect(store.listSelectableLabDirectoryEntriesForAccount("acct-lab")).resolves.toEqual([
      expect.objectContaining({ labId: "lab-same-name-lab", displayName: "Collision Lab" })
    ]);
  });

  it("uses defensive copies for returned entries", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [labRow({ connection_status: "active" })]
    });
    const first = await store.getLabDirectoryEntryById("acct-clinic", "lab-unmanaged");
    const second = await store.getLabDirectoryEntryById("acct-clinic", "lab-unmanaged");
    if (first === null || second === null) throw new Error("Expected lab row.");

    expect(Object.isFrozen(first)).toBe(true);
    expect(first).not.toBe(second);
    expect(() => {
      (first as { entryKind: string }).entryKind = "caseproof_lab";
    }).toThrow(TypeError);
    await expect(store.getLabDirectoryEntryById("acct-clinic", "lab-unmanaged")).resolves.toMatchObject({
      entryKind: "unmanaged_lab"
    });
  });

  it("does not expose PHI or payload-denylisted fields from accepted outputs", async () => {
    const store = new MemoryCaseProofLabDirectoryStore({
      entries: [
        labRow({ id: "lab-valid", connection_status: "active" }),
        labRow({ id: "lab-rejected-patient", patientName: "Not allowed", connection_status: "active" }),
        caseProofLabRow({ id: "lab-rejected-token", accessToken: "not-allowed" })
      ]
    });

    const output = {
      byId: await store.getLabDirectoryEntryById("acct-clinic", "lab-valid"),
      all: await store.listLabDirectoryEntriesForAccount("acct-clinic"),
      selectable: await store.listSelectableLabDirectoryEntriesForAccount("acct-clinic")
    };
    const outputKeys = collectKeys(output);

    expect(findDeniedCaseProofPersistenceFieldNames(outputKeys)).toEqual([]);
    for (const denied of deniedCaseProofPersistenceFieldNames) {
      expect(JSON.stringify(output)).not.toContain(denied);
    }
    await expect(store.getLabDirectoryEntryById("acct-clinic", "lab-rejected-patient")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById("acct-lab", "lab-rejected-token")).resolves.toBeNull();
  });

  it("stays test-only and does not create lab directory SQL or runtime imports", () => {
    const sqlFiles = readdirSync(migrationsDir).filter((entry) => entry.endsWith(".sql"));
    const helperSource = readFileSync(helperPath, "utf8");
    const runtimeImports = sourceFilesUnder(srcRoot)
      .map((file) => ({
        relativePath: relative(srcRoot, file).split(sep).join("/"),
        source: readFileSync(file, "utf8")
      }))
      .filter(({ source }) => /memoryCaseProofLabDirectoryStore/.test(source));

    expect(sqlFiles).toContain("018_caseproof_accounts.sql");
    expect(sqlFiles).not.toContain("019_caseproof_lab_directory.sql");
    expect(existsSync(join(migrationsDir, "019_caseproof_lab_directory.sql"))).toBe(false);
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
    expect(doc).toContain("no SQL table exists yet");
    expect(doc).toContain("no Postgres store exists yet");
    expect(doc).toContain("display name is not identity");
    expect(doc).toContain("unmanaged, CaseProof, and in-house");
    expect(doc).toContain("not exported from the production platform barrel");
  });
});
