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
const actorUserId = "user_tina_synthetic";
const accountIds = syntheticLabDirectoryAccountIds();
const viewerHeaders = {
  "x-dev-user": actorUserId,
  "x-dev-role": "viewer"
};

class FakeCaseProofAccountStore implements CaseProofAccountStore {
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

  async getMembershipForUser(
    accountId: string,
    userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
    this.membershipForUserLookups.push([accountId, userId]);
    return null;
  }
}

class FakeCaseProofLabDirectoryStore implements CaseProofLabDirectoryStore {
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

function membership(
  accountId = accountIds.doctorOfficeAccountId,
  accountKind: CaseProofAccountMembershipRecord["accountKind"] = "doctor_office",
  role: CaseProofAccountMembershipRecord["role"] = "viewer",
  overrides: Partial<CaseProofAccountMembershipRecord> = {}
): CaseProofAccountMembershipRecord {
  return Object.freeze({
    membershipId: `mem-${accountKind}-${role}-${accountId}`,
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

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function expectOnlyListMembershipLookups(store: FakeCaseProofAccountStore, userIds: string[]): void {
  expect(store.userLookups).toEqual(userIds);
  expect(store.accountLookups).toEqual([]);
  expect(store.membershipLookups).toEqual([]);
  expect(store.membershipForUserLookups).toEqual([]);
}

function expectNoLabDirectoryLookups(store: FakeCaseProofLabDirectoryStore): void {
  expect(store.listLookups).toEqual([]);
  expect(store.detailLookups).toEqual([]);
  expect(store.selectableLookups).toEqual([]);
}

describe("CaseProof lab-directory routes", () => {
  it("returns 404 before auth or store access when the runtime flag is disabled", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const app = buildApp({
      config: testConfig(),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory"
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expectOnlyListMembershipLookups(accountStore, []);
      expectNoLabDirectoryLookups(labDirectoryStore);
    } finally {
      await app.close();
    }
  });

  it("returns 404 before auth, account scope, or store access on disabled detail routes", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const app = buildApp({
      config: testConfig({ devAuthEnabled: false, syncApiToken: "synthetic-token-with-enough-length" }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory/lab-synthetic-caseproof-verified",
        headers: {
          "x-dev-user": "ignored-attacker",
          "x-dev-role": "admin"
        }
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expectOnlyListMembershipLookups(accountStore, []);
      expectNoLabDirectoryLookups(labDirectoryStore);
    } finally {
      await app.close();
    }
  });

  it("requires an authenticated actor when enabled", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    const app = buildApp({
      config: testConfig({
        caseProofLabDirectoryEnabled: true,
        devAuthEnabled: false,
        syncApiToken: "synthetic-token-with-enough-length"
      }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory"
      });

      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: "authentication_required" });
      expectOnlyListMembershipLookups(accountStore, []);
      expectNoLabDirectoryLookups(labDirectoryStore);
    } finally {
      await app.close();
    }
  });

  it("lists minimized lab-directory entries for exactly one active account scope", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    accountStore.membershipsByUser.set(actorUserId, [membership("acct-attacker", "platform_admin", "owner")]);
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    labDirectoryStore.recordsByAccount.set(accountIds.doctorOfficeAccountId, [
      recordFromRow(buildSyntheticInHouseLabRow()),
      recordFromRow(buildSyntheticUnmanagedLabRow()),
      recordFromRow(buildSyntheticVerifiedCaseProofLabRow())
    ]);
    labDirectoryStore.recordsByAccount.set(accountIds.foreignDoctorOfficeAccountId, [
      recordFromRow(
        buildSyntheticUnmanagedLabRow({
          id: "lab-synthetic-foreign",
          created_by_account_id: accountIds.foreignDoctorOfficeAccountId,
          display_name: "Synthetic Foreign Lab"
        })
      )
    ]);
    const app = buildApp({
      config: testConfig({ caseProofLabDirectoryEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory?accountId=acct-attacker&userId=attacker&activeAccountId=acct-attacker&createdByAccountId=acct-attacker",
        headers: {
          ...viewerHeaders,
          "x-account-id": "acct-attacker",
          "x-caseproof-account-id": "acct-attacker",
          "content-type": "application/json"
        },
        payload: JSON.stringify({
          accountId: "acct-attacker",
          activeAccountId: "acct-attacker",
          createdByAccountId: "acct-attacker",
          userId: "attacker"
        })
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(response.headers.vary).toContain("Authorization");
      expect(response.headers.vary).toContain("X-Dev-User");
      expect(response.headers.vary).toContain("X-Dev-Role");
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expect(labDirectoryStore.listLookups).toEqual([accountIds.doctorOfficeAccountId]);
      expect(labDirectoryStore.detailLookups).toEqual([]);
      expect(labDirectoryStore.selectableLookups).toEqual([]);
      const body = response.json() as { entries: Array<Record<string, unknown>> };
      expect(body).toEqual({
        entries: [
          {
            id: "lab-synthetic-in-house",
            entryKind: "in_house_lab",
            displayName: "Synthetic In-House Lab",
            connectionStatus: "active",
            caseProofVerificationStatus: "not_applicable",
            manualPacketAllowed: true,
            seamlessExchangeEligible: false,
            synthetic: true
          },
          {
            id: "lab-synthetic-unmanaged",
            entryKind: "unmanaged_lab",
            displayName: "Synthetic Unmanaged Lab",
            connectionStatus: "not_connected",
            caseProofVerificationStatus: "not_applicable",
            manualPacketAllowed: true,
            seamlessExchangeEligible: false,
            synthetic: true
          },
          {
            id: "lab-synthetic-caseproof-verified",
            entryKind: "caseproof_lab",
            displayName: "Synthetic Verified CaseProof Lab",
            connectionStatus: "active",
            caseProofVerificationStatus: "verified",
            manualPacketAllowed: true,
            seamlessExchangeEligible: true,
            synthetic: true
          }
        ]
      });

      for (const entry of body.entries) {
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
        "createdByAccountId",
        "created_by_account_id",
        "owningAccountId",
        "linkedCaseProofAccountId",
        accountIds.doctorOfficeAccountId,
        accountIds.dentalLabAccountId,
        accountIds.foreignDoctorOfficeAccountId,
        "activeAccountId",
        "acct-attacker",
        "attacker",
        "patient",
        "casePacket",
        "PHI"
      ]) {
        expect(response.body).not.toContain(deniedToken);
      }
    } finally {
      await app.close();
    }
  });

  it("returns a minimized detail entry within the derived account scope", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    labDirectoryStore.recordsByAccount.set(accountIds.doctorOfficeAccountId, [
      recordFromRow(buildSyntheticVerifiedCaseProofLabRow())
    ]);
    const app = buildApp({
      config: testConfig({ caseProofLabDirectoryEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory/lab-synthetic-caseproof-verified",
        headers: viewerHeaders
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(response.headers.vary).toContain("Authorization");
      expect(response.headers.vary).toContain("X-Dev-User");
      expect(response.headers.vary).toContain("X-Dev-Role");
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expect(labDirectoryStore.detailLookups).toEqual([
        [accountIds.doctorOfficeAccountId, "lab-synthetic-caseproof-verified"]
      ]);
      expect(labDirectoryStore.listLookups).toEqual([]);
      expect(labDirectoryStore.selectableLookups).toEqual([]);
      expect(response.json()).toEqual({
        entry: {
          id: "lab-synthetic-caseproof-verified",
          entryKind: "caseproof_lab",
          displayName: "Synthetic Verified CaseProof Lab",
          connectionStatus: "active",
          caseProofVerificationStatus: "verified",
          manualPacketAllowed: true,
          seamlessExchangeEligible: true,
          synthetic: true
        }
      });
    } finally {
      await app.close();
    }
  });

  it("ignores spoofed account and user values on detail lookups", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    labDirectoryStore.recordsByAccount.set(accountIds.doctorOfficeAccountId, [
      recordFromRow(buildSyntheticVerifiedCaseProofLabRow())
    ]);
    labDirectoryStore.recordsByAccount.set(accountIds.foreignDoctorOfficeAccountId, [
      recordFromRow(
        buildSyntheticVerifiedCaseProofLabRow({
          id: "lab-synthetic-caseproof-verified",
          created_by_account_id: accountIds.foreignDoctorOfficeAccountId,
          display_name: "Synthetic Foreign Spoofed Lab"
        })
      )
    ]);
    const app = buildApp({
      config: testConfig({ caseProofLabDirectoryEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url:
          "/v1/caseproof/lab-directory/lab-synthetic-caseproof-verified?accountId=acct-attacker&userId=attacker&activeAccountId=acct-attacker&createdByAccountId=acct-attacker",
        headers: {
          ...viewerHeaders,
          "x-account-id": "acct-attacker",
          "x-caseproof-account-id": "acct-attacker",
          "content-type": "application/json"
        },
        payload: JSON.stringify({
          accountId: "acct-attacker",
          activeAccountId: "acct-attacker",
          createdByAccountId: "acct-attacker",
          userId: "attacker"
        })
      });

      expect(response.statusCode).toBe(200);
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expect(labDirectoryStore.detailLookups).toEqual([
        [accountIds.doctorOfficeAccountId, "lab-synthetic-caseproof-verified"]
      ]);
      expect(labDirectoryStore.listLookups).toEqual([]);
      expect(labDirectoryStore.selectableLookups).toEqual([]);
      expect(response.body).toContain("Synthetic Verified CaseProof Lab");
      expect(response.body).not.toContain("Synthetic Foreign Spoofed Lab");
      for (const deniedToken of [
        "createdByAccountId",
        "created_by_account_id",
        "owningAccountId",
        "linkedCaseProofAccountId",
        accountIds.doctorOfficeAccountId,
        accountIds.foreignDoctorOfficeAccountId,
        "activeAccountId",
        "acct-attacker",
        "attacker"
      ]) {
        expect(response.body).not.toContain(deniedToken);
      }
    } finally {
      await app.close();
    }
  });

  it("fails closed when active membership resolution is absent, invalid, or ambiguous", async () => {
    for (const memberships of [
      [],
      [
        membership(accountIds.doctorOfficeAccountId, "doctor_office", "viewer", {
          membershipStatus: "revoked",
          active: false
        })
      ],
      [
        membership(),
        membership(accountIds.demoAccountId, "demo", "viewer")
      ],
      [
        membership(accountIds.doctorOfficeAccountId, "doctor_office", "viewer", {
          userId: " "
        })
      ]
    ]) {
      const accountStore = new FakeCaseProofAccountStore();
      const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
      accountStore.membershipsByUser.set(actorUserId, memberships);
      const app = buildApp({
        config: testConfig({ caseProofLabDirectoryEnabled: true }),
        caseProofAccountStore: accountStore,
        caseProofLabDirectoryStore: labDirectoryStore
      });

      try {
        const response = await app.inject({
          method: "GET",
          url: "/v1/caseproof/lab-directory",
          headers: viewerHeaders
        });

        expect(response.statusCode).toBe(403);
        expect(response.json()).toEqual({ error: "active_account_required" });
        expectOnlyListMembershipLookups(accountStore, [actorUserId]);
        expectNoLabDirectoryLookups(labDirectoryStore);
      } finally {
        await app.close();
      }
    }
  });

  it("rejects invalid detail entry identifiers before lab-directory store access", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofLabDirectoryEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory/%20",
        headers: viewerHeaders
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_request" });
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
      expectNoLabDirectoryLookups(labDirectoryStore);
    } finally {
      await app.close();
    }
  });

  it("does not expose mutating methods on the lab-directory path", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofLabDirectoryEnabled: true }),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore
    });

    try {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
        for (const url of [
          "/v1/caseproof/lab-directory",
          "/v1/caseproof/lab-directory/lab-synthetic-caseproof-verified"
        ]) {
          const response = await app.inject({
            method,
            url,
            headers: viewerHeaders,
            payload: JSON.stringify({ accountId: "acct-attacker" })
          });

          expect(response.statusCode).toBe(404);
        }
      }
      expectOnlyListMembershipLookups(accountStore, []);
      expectNoLabDirectoryLookups(labDirectoryStore);
    } finally {
      await app.close();
    }
  });

  it("does not provide seed or memory fallback data when enabled without store wiring", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    accountStore.membershipsByUser.set(actorUserId, [membership()]);
    const app = buildApp({
      config: testConfig({ caseProofLabDirectoryEnabled: true }),
      caseProofAccountStore: accountStore
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/lab-directory",
        headers: viewerHeaders
      });

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: "lab_directory_store_unavailable" });
      expectOnlyListMembershipLookups(accountStore, [actorUserId]);
    } finally {
      await app.close();
    }
  });

  it("keeps the route implementation read-only, internal, and response-minimized", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofLabDirectory.ts");

    expect(routeSource).toContain('"/v1/caseproof/lab-directory"');
    expect(routeSource).toContain('"/v1/caseproof/lab-directory/:entryId"');
    expect(routeSource).toContain("requireRole(config, \"viewer\")");
    expect(routeSource).toContain("listMembershipsForUser(userId)");
    expect(routeSource).toContain("activeMemberships.length !== 1");
    expect(routeSource).toContain("listLabDirectoryEntriesForAccount(activeAccountScope!.accountId)");
    expect(routeSource).toContain("getLabDirectoryEntryById(activeAccountScope!.accountId, entryId!)");
    expect(routeSource).toContain("buildLabDirectoryListResponse");
    expect(routeSource).toContain("buildLabDirectoryEntryResponse");
    expect(routeSource).not.toMatch(/\brequest\.(?:query|body)\b/u);
    expect(routeSource).not.toMatch(/\b(?:app\.post|app\.put|app\.patch|app\.delete)\b/u);
    expect(routeSource).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\b/iu);
    expect(routeSource).not.toMatch(/\b(?:casePacket|attachment|ocr|aiExtract|phi)\b/iu);
  });
});
