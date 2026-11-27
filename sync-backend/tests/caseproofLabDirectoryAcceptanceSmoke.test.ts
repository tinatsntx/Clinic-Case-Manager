import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountRecord,
  CaseProofAccountStore
} from "../src/platform/caseProofAccountStoreContract";
import type { CaseProofLabDirectoryStore } from "../src/platform/caseProofPostgresLabDirectoryStore";
import {
  mapCaseProofLabDirectoryRow,
  type CaseProofLabDirectoryPersistenceRecord,
  type CaseProofLabDirectoryPersistenceRow
} from "../src/platform/labDirectoryPersistenceContract";
import {
  buildSyntheticInHouseLabRow,
  buildSyntheticUnmanagedLabRow,
  buildSyntheticVerifiedCaseProofLabRow,
  syntheticLabDirectoryAccountIds
} from "./helpers/caseproofLabDirectoryFixtures";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const now = "2026-06-20T00:00:00.000Z";
const actorUserId = "user_synthetic_acceptance_smoke";
const accountIds = syntheticLabDirectoryAccountIds();
const viewerHeaders = {
  "x-dev-user": actorUserId,
  "x-dev-role": "viewer"
};

class SmokeAccountStore implements CaseProofAccountStore {
  readonly userLookups: string[] = [];
  readonly accountLookups: string[] = [];
  readonly membershipLookups: Array<[string, string]> = [];
  readonly membershipForUserLookups: Array<[string, string]> = [];
  membershipsByUser = new Map<string, CaseProofAccountMembershipRecord[]>();

  async getAccountById(accountId: string): Promise<CaseProofAccountRecord | null> {
    this.accountLookups.push(accountId);
    return null;
  }

  async listMembershipsForUser(userId: string): Promise<CaseProofAccountMembershipRecord[]> {
    this.userLookups.push(userId);
    return this.membershipsByUser.get(userId) ?? [];
  }

  async getMembership(accountId: string, userId: string): Promise<CaseProofAccountMembershipRecord | null> {
    this.membershipLookups.push([accountId, userId]);
    return null;
  }

  async getMembershipForUser(accountId: string, userId: string): Promise<CaseProofAccountMembershipRecord | null> {
    this.membershipForUserLookups.push([accountId, userId]);
    return null;
  }
}

class SmokeLabDirectoryStore implements CaseProofLabDirectoryStore {
  readonly listLookups: string[] = [];
  readonly detailLookups: Array<[string, string]> = [];
  readonly selectableLookups: string[] = [];
  recordsByAccount = new Map<string, readonly CaseProofLabDirectoryPersistenceRecord[]>();

  async getLabDirectoryEntryById(
    createdByAccountId: string,
    entryId: string
  ): Promise<CaseProofLabDirectoryPersistenceRecord | null> {
    this.detailLookups.push([createdByAccountId, entryId]);
    return this.recordsByAccount.get(createdByAccountId)?.find((record) => record.labId === entryId) ?? null;
  }

  async listLabDirectoryEntriesForAccount(
    createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    this.listLookups.push(createdByAccountId);
    return this.recordsByAccount.get(createdByAccountId) ?? [];
  }

  async listSelectableLabDirectoryEntriesForAccount(
    createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    this.selectableLookups.push(createdByAccountId);
    return [];
  }
}

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function membership(
  accountId = accountIds.doctorOfficeAccountId,
  accountKind: CaseProofAccountMembershipRecord["accountKind"] = "doctor_office",
  role: CaseProofAccountMembershipRecord["role"] = "viewer",
  overrides: Partial<CaseProofAccountMembershipRecord> = {}
): CaseProofAccountMembershipRecord {
  return Object.freeze({
    membershipId: `mem-smoke-${accountKind}-${role}-${accountId}`,
    accountId,
    accountKind,
    userId: actorUserId,
    role,
    membershipStatus: "active",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    deleted: false,
    active: true,
    ...overrides
  });
}

function recordFromRow(row: Readonly<CaseProofLabDirectoryPersistenceRow>): CaseProofLabDirectoryPersistenceRecord {
  const mapped = mapCaseProofLabDirectoryRow(row);
  if (!mapped.ok) {
    throw new Error(mapped.message);
  }
  return mapped.value as CaseProofLabDirectoryPersistenceRecord;
}

function seedStores(): {
  accountStore: SmokeAccountStore;
  labDirectoryStore: SmokeLabDirectoryStore;
} {
  const accountStore = new SmokeAccountStore();
  const labDirectoryStore = new SmokeLabDirectoryStore();
  accountStore.membershipsByUser.set(actorUserId, [membership()]);
  labDirectoryStore.recordsByAccount.set(accountIds.doctorOfficeAccountId, [
    recordFromRow(buildSyntheticInHouseLabRow()),
    recordFromRow(buildSyntheticUnmanagedLabRow()),
    recordFromRow(buildSyntheticVerifiedCaseProofLabRow())
  ]);
  labDirectoryStore.recordsByAccount.set(accountIds.foreignDoctorOfficeAccountId, [
    recordFromRow(
      buildSyntheticVerifiedCaseProofLabRow({
        id: "lab-synthetic-foreign-caseproof",
        created_by_account_id: accountIds.foreignDoctorOfficeAccountId,
        display_name: "Synthetic Foreign CaseProof Lab"
      })
    )
  ]);
  return { accountStore, labDirectoryStore };
}

function expectAccountScopeOnly(accountStore: SmokeAccountStore, labDirectoryStore: SmokeLabDirectoryStore): void {
  expect(accountStore.userLookups).toEqual([actorUserId, actorUserId]);
  expect(accountStore.accountLookups).toEqual([]);
  expect(accountStore.membershipLookups).toEqual([]);
  expect(accountStore.membershipForUserLookups).toEqual([]);
  expect(labDirectoryStore.listLookups.every((accountId) => accountId === accountIds.doctorOfficeAccountId)).toBe(true);
  expect(labDirectoryStore.detailLookups.every(([accountId]) => accountId === accountIds.doctorOfficeAccountId)).toBe(true);
  expect(labDirectoryStore.selectableLookups).toEqual([]);
}

describe("CaseProof lab-directory synthetic acceptance smoke", () => {
  it("ties the schema, flag, store, route, web client, display, and hardening proof together", () => {
    const migration = readRepoFile("sync-backend/src/db/migrations/019_caseproof_lab_directory.sql");
    const restoreDrill = readRepoFile("scripts/web-sync-db-restore-drill.mjs");
    const config = readRepoFile("sync-backend/src/config.ts");
    const preflight = readRepoFile("scripts/web-sync-production-preflight.mjs");
    const phiGate = readRepoFile("scripts/web-sync-phi-production-gate.mjs");
    const store = readRepoFile("sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts");
    const route = readRepoFile("sync-backend/src/routes/caseProofLabDirectory.ts");
    const webClient = readRepoFile("web/src/api/client.ts");
    const settings = readRepoFile("web/src/pages/SettingsPage.tsx");
    const boundary = readRepoFile("docs/caseproof-postgres-lab-directory-store-boundary.md");

    expect(migration).toContain("CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries");
    expect(restoreDrill).toContain("SELECT count(*) FROM caseproof_lab_directory_entries;");
    expect(config).toContain("caseProofLabDirectoryEnabled");
    expect(config).toContain("CASEPROOF_LAB_DIRECTORY_ENABLED");
    expect(preflight).toContain("CASEPROOF_LAB_DIRECTORY_ENABLED");
    expect(phiGate).toContain("CASEPROOF_LAB_DIRECTORY_ENABLED");
    expect(store).toContain("FROM caseproof_lab_directory_entries");
    expect(store).not.toMatch(/SELECT\s+\*/iu);
    expect(store).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\b/iu);
    expect(route).toContain('"/v1/caseproof/lab-directory"');
    expect(route).toContain('"/v1/caseproof/lab-directory/:entryId"');
    expect(route).not.toMatch(/\b(?:app\.post|app\.put|app\.patch|app\.delete)\b/u);
    expect(webClient).toContain('requestOptional<{ entries: unknown[] }>("/v1/caseproof/lab-directory")');
    expect(webClient).not.toMatch(/caseproof\/lab-directory\?\w+/iu);
    const labDirectorySection = settings.slice(
      settings.indexOf('aria-label="CaseProof lab directory"'),
      settings.indexOf('aria-label="CaseProof human review proof"')
    );
    expect(labDirectorySection).toContain("CaseProof lab directory");
    expect(labDirectorySection).toContain("does not send cases or approve lab exchange");
    expect(labDirectorySection).not.toMatch(/<button|<input|onClick|Create lab|Invite lab|Verify lab/iu);
    expect(boundary).toContain("The synthetic lab-directory acceptance smoke checks are implemented as test-only proof");
    expect(boundary).toContain("The Settings-only synthetic human-review UI proof is implemented separately");
    expect(boundary).toContain("The no-login/public-link contract is implemented separately as a pure non-issuance contract");
    expect(boundary).toContain("The attachment/photo contract is implemented separately as a pure non-storage contract");
    expect(boundary).toContain("The AI runtime gate is implemented separately as a pure non-invocation contract");
    expect(boundary).toContain("The next ladder item is the Limited pilot gate");
  });

  it("returns disabled 404 before auth, account scope, or lab store access", async () => {
    const { accountStore, labDirectoryStore } = seedStores();
    const app = buildApp({
      config: testConfig({ devAuthEnabled: false, syncApiToken: "synthetic-token-with-enough-length" }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory",
        headers: {
          "x-dev-user": actorUserId,
          "x-dev-role": "admin"
        }
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expect(accountStore.userLookups).toEqual([]);
      expect(labDirectoryStore.listLookups).toEqual([]);
      expect(labDirectoryStore.detailLookups).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("proves enabled list and detail routes use synthetic server-derived scope and minimized DTOs only", async () => {
    const { accountStore, labDirectoryStore } = seedStores();
    const app = buildApp({
      config: testConfig({ caseProofLabDirectoryEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const list = await app.inject({
        method: "GET",
        url:
          "/v1/caseproof/lab-directory?accountId=acct-attacker&userId=attacker&activeAccountId=acct-attacker",
        headers: {
          ...viewerHeaders,
          "x-account-id": "acct-attacker",
          "x-caseproof-account-id": "acct-attacker",
          "content-type": "application/json"
        },
        payload: JSON.stringify({
          accountId: "acct-attacker",
          userId: "attacker",
          createdByAccountId: "acct-attacker"
        })
      });
      const detail = await app.inject({
        method: "GET",
        url:
          "/v1/caseproof/lab-directory/lab-synthetic-caseproof-verified?accountId=acct-attacker&createdByAccountId=acct-attacker",
        headers: viewerHeaders
      });

      expect(list.statusCode).toBe(200);
      expect(detail.statusCode).toBe(200);
      expectAccountScopeOnly(accountStore, labDirectoryStore);
      expect(labDirectoryStore.listLookups).toEqual([accountIds.doctorOfficeAccountId]);
      expect(labDirectoryStore.detailLookups).toEqual([
        [accountIds.doctorOfficeAccountId, "lab-synthetic-caseproof-verified"]
      ]);

      const listBody = list.json() as { entries: Array<Record<string, unknown>> };
      const detailBody = detail.json() as { entry: Record<string, unknown> };
      expect(listBody.entries.map((entry) => entry.id)).toEqual([
        "lab-synthetic-in-house",
        "lab-synthetic-unmanaged",
        "lab-synthetic-caseproof-verified"
      ]);
      expect(detailBody.entry).toEqual({
        id: "lab-synthetic-caseproof-verified",
        entryKind: "caseproof_lab",
        displayName: "Synthetic Verified CaseProof Lab",
        connectionStatus: "active",
        caseProofVerificationStatus: "verified",
        manualPacketAllowed: true,
        seamlessExchangeEligible: true,
        synthetic: true
      });

      for (const entry of [...listBody.entries, detailBody.entry]) {
        expect(Object.keys(entry).sort()).toEqual([
          "caseProofVerificationStatus",
          "connectionStatus",
          "displayName",
          "entryKind",
          "id",
          "manualPacketAllowed",
          "seamlessExchangeEligible",
          "synthetic"
        ]);
      }
      for (const deniedToken of [
        "acct-attacker",
        "attacker",
        accountIds.doctorOfficeAccountId,
        accountIds.dentalLabAccountId,
        accountIds.foreignDoctorOfficeAccountId,
        "createdByAccountId",
        "created_by_account_id",
        "owningAccountId",
        "linkedCaseProofAccountId",
        "Synthetic Foreign CaseProof Lab",
        "patient",
        "casePacket",
        "OCR",
        "PHI"
      ]) {
        expect(list.body).not.toContain(deniedToken);
        expect(detail.body).not.toContain(deniedToken);
      }
    } finally {
      await app.close();
    }
  });

  it("fails closed for ambiguous scope and keeps mutating methods unavailable", async () => {
    const accountStore = new SmokeAccountStore();
    const labDirectoryStore = new SmokeLabDirectoryStore();
    accountStore.membershipsByUser.set(actorUserId, [
      membership(),
      membership(accountIds.demoAccountId, "demo", "viewer")
    ]);
    const app = buildApp({
      config: testConfig({ caseProofLabDirectoryEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const ambiguous = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory",
        headers: viewerHeaders
      });

      expect(ambiguous.statusCode).toBe(403);
      expect(ambiguous.json()).toEqual({ error: "active_account_required" });
      expect(labDirectoryStore.listLookups).toEqual([]);
      expect(labDirectoryStore.detailLookups).toEqual([]);

      for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
        const response = await app.inject({
          method,
          url: "/v1/caseproof/lab-directory",
          headers: viewerHeaders,
          payload: JSON.stringify({ displayName: "Synthetic Should Not Write" })
        });
        expect(response.statusCode).toBe(404);
      }
      expect(labDirectoryStore.listLookups).toEqual([]);
      expect(labDirectoryStore.detailLookups).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
