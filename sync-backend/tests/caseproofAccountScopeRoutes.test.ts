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

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const now = "2026-06-19T00:00:00.000Z";
const actorUserId = "user_tina_synthetic";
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

function membership(
  accountId: string,
  accountKind: CaseProofAccountMembershipRecord["accountKind"],
  role: CaseProofAccountMembershipRecord["role"]
): CaseProofAccountMembershipRecord {
  return Object.freeze({
    membershipId: `mem-${accountKind}-${role}`,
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
    active: true
  });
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

describe("CaseProof account-scope routes", () => {
  it("returns 404 before auth or store access when CaseProof accounts are disabled", async () => {
    const store = new FakeCaseProofAccountStore();
    const app = buildApp({ config: testConfig(), caseProofAccountStore: store });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/account-scopes"
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expectOnlyListMembershipLookups(store, []);
    } finally {
      await app.close();
    }
  });

  it("requires an authenticated actor when the route is enabled", async () => {
    const store = new FakeCaseProofAccountStore();
    const app = buildApp({
      config: testConfig({
        caseProofAccountsEnabled: true,
        devAuthEnabled: false,
        syncApiToken: "synthetic-token-with-enough-length"
      }),
      caseProofAccountStore: store
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/account-scopes"
      });

      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: "authentication_required" });
      expectOnlyListMembershipLookups(store, []);
    } finally {
      await app.close();
    }
  });

  it("returns only exact minimized scopes for the authenticated actor and ignores query/body account IDs", async () => {
    const store = new FakeCaseProofAccountStore();
    store.membershipsByUser.set(actorUserId, [
      {
        ...membership("acct-va", "va_clinic", "operator"),
        displayName: "Synthetic Display Name",
        environment: "production",
        status: "active",
        deletedAt: now,
        labDirectory: "do-not-return-lab-directory",
        caseData: "do-not-return-case-data",
        patientData: "do-not-return-patient-data",
        phi: "DO_NOT_RETURN_PHI",
        rawDbRow: "do-not-return-raw-db-row"
      } as CaseProofAccountMembershipRecord,
      membership("acct-doctor", "doctor_office", "admin"),
      membership("acct-lab", "dental_lab", "viewer")
    ]);
    store.membershipsByUser.set("attacker_user", [membership("acct-attacker", "platform_admin", "owner")]);
    const app = buildApp({
      config: testConfig({ caseProofAccountsEnabled: true }),
      caseProofAccountStore: store
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/account-scopes?userId=attacker_user&accountId=acct-attacker",
        headers: {
          ...viewerHeaders,
          "content-type": "application/json"
        },
        payload: JSON.stringify({
          userId: "attacker_user",
          accountId: "acct-attacker"
        })
      });

      expect(response.statusCode).toBe(200);
      expectOnlyListMembershipLookups(store, [actorUserId]);
      const body = response.json() as { scopes: Array<Record<string, unknown>> };
      expect(body).toEqual({
        scopes: [
          {
            accountId: "acct-va",
            accountKind: "va_clinic",
            userId: actorUserId,
            membershipRole: "operator"
          },
          {
            accountId: "acct-doctor",
            accountKind: "doctor_office",
            userId: actorUserId,
            membershipRole: "admin"
          },
          {
            accountId: "acct-lab",
            accountKind: "dental_lab",
            userId: actorUserId,
            membershipRole: "viewer"
          }
        ]
      });
      for (const scope of body.scopes) {
        expect(Object.keys(scope).sort()).toEqual(["accountId", "accountKind", "membershipRole", "userId"]);
      }

      const deniedResponseKeys = [
        "display",
        "displayName",
        "display_name",
        "membershipId",
        "membershipStatus",
        "synthetic",
        "environment",
        "status",
        "createdAt",
        "updatedAt",
        "deletedAt",
        "deleted",
        "active",
        "labDirectory",
        "caseData",
        "patientData",
        "phi",
        "rawDbRow"
      ];
      for (const key of deniedResponseKeys) {
        expect(response.body).not.toContain(`"${key}"`);
      }
      const deniedResponseValues = [
        "Synthetic Display Name",
        "do-not-return-lab-directory",
        "do-not-return-case-data",
        "do-not-return-patient-data",
        "DO_NOT_RETURN_PHI",
        "do-not-return-raw-db-row",
        "do-not-return",
        "acct-attacker"
      ];
      for (const token of deniedResponseValues) {
        expect(response.body).not.toContain(token);
      }
    } finally {
      await app.close();
    }
  });

  it("does not expose mutating methods on the account-scopes path", async () => {
    const store = new FakeCaseProofAccountStore();
    const app = buildApp({
      config: testConfig({ caseProofAccountsEnabled: true }),
      caseProofAccountStore: store
    });

    try {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
        const response = await app.inject({
          method,
          url: "/v1/caseproof/account-scopes",
          headers: viewerHeaders,
          payload: JSON.stringify({ accountId: "acct-attacker" })
        });

        expect(response.statusCode).toBe(404);
      }
      expectOnlyListMembershipLookups(store, []);
    } finally {
      await app.close();
    }
  });

  it("does not expose account ID path segments for cross-account lookup", async () => {
    const store = new FakeCaseProofAccountStore();
    const app = buildApp({
      config: testConfig({ caseProofAccountsEnabled: true }),
      caseProofAccountStore: store
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/account-scopes/acct-attacker",
        headers: viewerHeaders
      });

      expect(response.statusCode).toBe(404);
      expectOnlyListMembershipLookups(store, []);
    } finally {
      await app.close();
    }
  });

  it("returns an empty scope list when the read-only store fails closed", async () => {
    const store = new FakeCaseProofAccountStore();
    store.membershipsByUser.set(actorUserId, []);
    const app = buildApp({
      config: testConfig({ caseProofAccountsEnabled: true }),
      caseProofAccountStore: store
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/account-scopes",
        headers: viewerHeaders
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ scopes: [] });
      expectOnlyListMembershipLookups(store, [actorUserId]);
    } finally {
      await app.close();
    }
  });

  it("does not provide a seed or memory fallback store when enabled without database wiring", async () => {
    const app = buildApp({
      config: testConfig({ caseProofAccountsEnabled: true })
    });

    try {
      const response = await app.inject({
        method: "GET",
        url: "/v1/caseproof/account-scopes",
        headers: viewerHeaders
      });

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: "account_store_unavailable" });
    } finally {
      await app.close();
    }
  });

  it("keeps the route implementation read-only and response-minimized", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofAccountScopes.ts");

    expect(routeSource).toContain("listMembershipsForUser(request.actor!.id)");
    expect(routeSource).toContain("accountScopeSchema.safeParse");
    expect(routeSource).not.toMatch(/\b(?:app\.post|app\.put|app\.patch|app\.delete)\b/u);
    expect(routeSource).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\b/iu);
    expect(routeSource).not.toMatch(/\b(?:displayName|display_name|patient|casePacket|attachment|ocr|ai)\b/iu);
  });
});
