import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PostgresCaseProofLabDirectoryStore,
  type CaseProofLabDirectoryStoreQueryClient
} from "../src/platform/caseProofPostgresLabDirectoryStore";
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

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const accountIds = syntheticLabDirectoryAccountIds();
const clinicAccountId = accountIds.doctorOfficeAccountId;
const labAccountId = accountIds.dentalLabAccountId;
const foreignAccountId = accountIds.foreignDoctorOfficeAccountId;
const later = "2026-06-20T12:00:00.000Z";

class QueueingPool implements CaseProofLabDirectoryStoreQueryClient {
  readonly queries: { text: string; values?: unknown[] }[] = [];

  constructor(private readonly queuedRows: Record<string, unknown>[][] = []) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    return { rows: this.queuedRows.shift() ?? [] };
  }
}

function unmanagedRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

function normalizedSql(sql: string): string {
  return sql.replace(/\s+/gu, " ").trim();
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

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(pathname: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(resolve(repoRoot, pathname)).sort()) {
    const fullPath = resolve(repoRoot, pathname, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      files.push(...sourceFilesUnder(relativeRepoPath(fullPath)));
    } else if (entry.endsWith(".ts")) {
      files.push(relativeRepoPath(fullPath));
    }
  }

  return files;
}

describe("Postgres CaseProof lab directory store", () => {
  it("implements only the approved read-only lookup surface", () => {
    expect(Object.getOwnPropertyNames(PostgresCaseProofLabDirectoryStore.prototype).sort()).toEqual([
      "constructor",
      "getLabDirectoryEntryById",
      "listLabDirectoryEntriesForAccount",
      "listSelectableLabDirectoryEntriesForAccount"
    ]);
  });

  it("gets one lab-directory entry by created account and entry id with an explicit column list", async () => {
    const pool = new QueueingPool([[unmanagedRow({ connection_status: "active" })]]);
    const store = new PostgresCaseProofLabDirectoryStore(pool);

    const entry = await store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-unmanaged");

    expect(entry).toMatchObject({
      labId: "lab-synthetic-unmanaged",
      createdByAccountId: clinicAccountId,
      entryKind: "unmanaged_lab",
      active: true,
      deleted: false,
      manualSelectable: true,
      seamlessExchangeCandidate: false
    });
    expect(Object.isFrozen(entry)).toBe(true);

    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain(
      "SELECT id, created_by_account_id, entry_kind, display_name, connection_status, caseproof_verification_status, owning_account_id, linked_caseproof_account_id, synthetic, created_at, updated_at, deleted_at"
    );
    expect(query).toContain("FROM caseproof_lab_directory_entries");
    expect(query).toContain("created_by_account_id = $1");
    expect(query).toContain("id = $2");
    expect(query).toContain("deleted_at IS NULL");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([clinicAccountId, "lab-synthetic-unmanaged"]);
  });

  it("fails closed for missing, deleted, invalid, foreign, or ambiguous entry-id lookups", async () => {
    const pool = new QueueingPool([
      [],
      [unmanagedRow({ deleted_at: later })],
      [buildSyntheticInvalidLabDirectoryRows()[0] as Record<string, unknown>],
      [unmanagedRow({ created_by_account_id: foreignAccountId })],
      [
        unmanagedRow({ id: "lab-synthetic-duplicate", display_name: "Synthetic Duplicate Lab" }),
        unmanagedRow({ id: "lab-synthetic-duplicate", display_name: "Synthetic Duplicate Lab" })
      ]
    ]);
    const store = new PostgresCaseProofLabDirectoryStore(pool);

    await expect(store.getLabDirectoryEntryById(clinicAccountId, "missing")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-deleted")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-invalid")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-foreign")).resolves.toBeNull();
    await expect(store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-duplicate")).resolves.toBeNull();
  });

  it("lists account-scoped entries, excludes invalid rows, and fails closed for duplicate lab ids", async () => {
    const pool = new QueueingPool([
      [
        unmanagedRow({
          id: "lab-synthetic-zeta",
          display_name: "Synthetic Zeta Lab",
          connection_status: "active"
        }),
        inHouseLabRow({
          id: "lab-synthetic-alpha",
          display_name: "Synthetic Alpha Lab"
        }),
        ...buildSyntheticInvalidLabDirectoryRows(),
        unmanagedRow({
          id: "lab-synthetic-duplicate",
          display_name: "Synthetic Duplicate Lab",
          connection_status: "active"
        }),
        unmanagedRow({
          id: "lab-synthetic-duplicate",
          display_name: "Synthetic Duplicate Lab",
          connection_status: "active"
        })
      ]
    ]);
    const store = new PostgresCaseProofLabDirectoryStore(pool);

    const entries = await store.listLabDirectoryEntriesForAccount(clinicAccountId);

    expect(entries.map((entry) => entry.labId)).toEqual(["lab-synthetic-alpha", "lab-synthetic-zeta"]);
    expect(entries.every((entry) => entry.createdByAccountId === clinicAccountId)).toBe(true);
    expect(Object.isFrozen(entries)).toBe(true);
    expect(entries.every((entry) => Object.isFrozen(entry))).toBe(true);

    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("FROM caseproof_lab_directory_entries");
    expect(query).toContain("created_by_account_id = $1");
    expect(query).toContain("deleted_at IS NULL");
    expect(query).toContain("ORDER BY display_name ASC, id ASC");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([clinicAccountId]);
  });

  it("excludes deleted and foreign rows without merging display names across account boundaries", async () => {
    const pool = new QueueingPool([
      [
        unmanagedRow({
          id: "lab-synthetic-shared-name",
          display_name: "Synthetic Shared Display Lab",
          connection_status: "active"
        }),
        unmanagedRow({
          id: "lab-synthetic-shared-name",
          created_by_account_id: foreignAccountId,
          display_name: "Synthetic Shared Display Lab",
          connection_status: "active"
        }),
        unmanagedRow({
          id: "lab-synthetic-deleted-list",
          display_name: "Synthetic Deleted List Lab",
          deleted_at: later
        }),
        unmanagedRow({
          id: "lab-synthetic-foreign-list",
          created_by_account_id: foreignAccountId,
          display_name: "Synthetic Shared Display Lab",
          connection_status: "active"
        })
      ]
    ]);
    const store = new PostgresCaseProofLabDirectoryStore(pool);

    const entries = await store.listLabDirectoryEntriesForAccount(clinicAccountId);

    expect(entries).toEqual([
      expect.objectContaining({
        labId: "lab-synthetic-shared-name",
        createdByAccountId: clinicAccountId,
        displayName: "Synthetic Shared Display Lab"
      })
    ]);
  });

  it("does not treat linked or owning account ids as the directory boundary", async () => {
    const pool = new QueueingPool([
      [
        caseProofLabRow({
          id: "lab-synthetic-linked-to-requested",
          created_by_account_id: foreignAccountId,
          linked_caseproof_account_id: clinicAccountId
        }),
        inHouseLabRow({
          id: "lab-synthetic-owned-by-requested",
          created_by_account_id: foreignAccountId,
          owning_account_id: clinicAccountId
        }),
        unmanagedRow({
          id: "lab-synthetic-valid-boundary",
          display_name: "Synthetic Valid Boundary Lab",
          connection_status: "active"
        })
      ]
    ]);
    const store = new PostgresCaseProofLabDirectoryStore(pool);

    const entries = await store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId);

    expect(entries.map((entry) => entry.labId)).toEqual(["lab-synthetic-valid-boundary"]);
    expect(entries.every((entry) => entry.createdByAccountId === clinicAccountId)).toBe(true);
  });

  it("builds selectable entries from existing pure manual and seamless semantics", async () => {
    const pool = new QueueingPool([
      [
        unmanagedRow({ connection_status: "not_connected" }),
        unmanagedRow({
          id: "lab-synthetic-blocked",
          display_name: "Synthetic Blocked Lab",
          connection_status: "blocked"
        }),
        inHouseLabRow(),
        inHouseLabRow({
          id: "lab-synthetic-in-house-foreign-owned",
          display_name: "Synthetic Foreign Owned Internal Lab",
          owning_account_id: foreignAccountId
        }),
        caseProofLabRow(),
        caseProofLabRow({
          id: "lab-synthetic-caseproof-pending",
          display_name: "Synthetic Pending CaseProof Lab",
          connection_status: "pending_invite",
          caseproof_verification_status: "pending"
        })
      ],
      [
        caseProofLabRow()
      ]
    ]);
    const store = new PostgresCaseProofLabDirectoryStore(pool);

    const clinicSelectable = await store.listSelectableLabDirectoryEntriesForAccount(clinicAccountId);
    const labSelectable = await store.listSelectableLabDirectoryEntriesForAccount(labAccountId);

    expect(clinicSelectable.map((entry) => entry.labId)).toEqual([
      "lab-synthetic-in-house",
      "lab-synthetic-unmanaged"
    ]);
    expect(labSelectable).toEqual([
      expect.objectContaining({
        labId: "lab-synthetic-caseproof-verified",
        entryKind: "caseproof_lab",
        linkedCaseProofAccountId: labAccountId,
        manualSelectable: true,
        seamlessExchangeCandidate: true
      })
    ]);
  });

  it("returns frozen defensive copies for detail and list reads", async () => {
    const pool = new QueueingPool([
      [unmanagedRow({ connection_status: "active" })],
      [unmanagedRow({ connection_status: "active" })],
      [unmanagedRow({ connection_status: "active" })],
      [unmanagedRow({ connection_status: "active" })]
    ]);
    const store = new PostgresCaseProofLabDirectoryStore(pool);

    const firstDetail = await store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-unmanaged");
    const secondDetail = await store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-unmanaged");
    const firstList = await store.listLabDirectoryEntriesForAccount(clinicAccountId);
    const secondList = await store.listLabDirectoryEntriesForAccount(clinicAccountId);

    expect(firstDetail).not.toBe(secondDetail);
    expect(Object.isFrozen(firstDetail)).toBe(true);
    expect(Object.isFrozen(secondDetail)).toBe(true);
    expect(firstList).not.toBe(secondList);
    expect(firstList[0]).not.toBe(secondList[0]);
    expect(Object.isFrozen(firstList)).toBe(true);
    expect(Object.isFrozen(firstList[0])).toBe(true);
    expect(Object.isFrozen(secondList)).toBe(true);
    expect(Object.isFrozen(secondList[0])).toBe(true);
  });

  it("does not expose PHI, payload, or raw database field names from accepted outputs", async () => {
    const pool = new QueueingPool([
      [
        unmanagedRow({
          connection_status: "active",
          patientName: "Not allowed",
          raw_ocr: "Not allowed",
          accessToken: "not allowed"
        })
      ],
      [unmanagedRow({ connection_status: "active" })]
    ]);
    const store = new PostgresCaseProofLabDirectoryStore(pool);

    const output = {
      byId: await store.getLabDirectoryEntryById(clinicAccountId, "lab-synthetic-unmanaged"),
      list: await store.listLabDirectoryEntriesForAccount(clinicAccountId)
    };
    const outputKeys = collectKeys(output);

    expect(findDeniedCaseProofPersistenceFieldNames(outputKeys)).toEqual([]);
    for (const denied of deniedCaseProofPersistenceFieldNames) {
      expect(JSON.stringify(output)).not.toContain(denied);
    }
    expect(JSON.stringify(output)).not.toContain("raw_ocr");
    expect(JSON.stringify(output)).not.toContain("accessToken");
  });

  it("keeps the store read-only, app-and-route-wired only, and limited to the lab-directory table", () => {
    const storeSource = readRepoFile("sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts");
    const runtimeFiles = [
      "sync-backend/src/app.ts",
      "sync-backend/src/config.ts",
      "sync-backend/src/db/seed.ts",
      "sync-backend/src/db/seedData.ts",
      ...sourceFilesUnder("sync-backend/src/routes")
    ];
    const storeRuntimeMatches = runtimeFiles
      .filter((file) => /caseProofPostgresLabDirectoryStore|PostgresCaseProofLabDirectoryStore/u.test(readRepoFile(file)))
      .sort();
    const routeRuntimeMatches = runtimeFiles
      .filter((file) => /\/v1\/caseproof\/lab-directory/iu.test(readRepoFile(file)))
      .sort();
    const runtimeSources = runtimeFiles.map(readRepoFile).join("\n");
    const caseProofTables = Array.from(
      new Set(
        Array.from(storeSource.matchAll(/\b(?:FROM|JOIN)\s+(caseproof_[a-z0-9_]+)\b/giu))
          .map((match) => match[1])
      )
    ).sort();

    expect(caseProofTables).toEqual(["caseproof_lab_directory_entries"]);
    expect(storeSource).not.toMatch(/\b(INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\b/iu);
    expect(storeSource).not.toMatch(/\b(CREATE|ALTER|DROP|TRUNCATE)\s+(TABLE|INDEX|SCHEMA)\b/iu);
    expect(storeSource).not.toMatch(/SELECT\s+\*/iu);
    expect(storeRuntimeMatches).toEqual([
      "sync-backend/src/app.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts"
    ]);
    expect(routeRuntimeMatches).toEqual(["sync-backend/src/routes/caseProofLabDirectory.ts"]);
    const syntheticStagingRequirement =
      "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_LAB_DIRECTORY_ENABLED=true.";
    expect(readRepoFile("sync-backend/src/config.ts")).toContain(syntheticStagingRequirement);
    expect(runtimeSources.replace(syntheticStagingRequirement, "")).not.toMatch(
      /CASEPROOF_LAB_DIRECTORY_ENABLED\s*=\s*true/iu
    );
  });
});
