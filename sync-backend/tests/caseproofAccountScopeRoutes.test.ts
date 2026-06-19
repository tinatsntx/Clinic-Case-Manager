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
  membershipsByUser = new Map<string, CaseProofAccountMembershipRecord[]>();

  async getAccountById(_accountId: string): Promise<CaseProofAccountRecord | null> {
    return null;
  }

  async listMembershipsForUser(userId: string): Promise<CaseProofAccountMembershipRecord[]> {
    this.userLookups.push(userId);
    return this.membershipsByUser.get(userId) ?? [];
  }

  async getMembership(_accountId: string, _userId: string): Promise<CaseProofAccountMembershipRecord | null> {
    return null;
  }

  async getMembershipForUser(
    _accountId: string,
    _userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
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
      expect(store.userLookups).toEqual([]);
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
      expect(store.userLookups).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("returns only minimized scopes for the authenticated actor user ID", async () => {
    const store = new FakeCaseProofAccountStore();
    store.membershipsByUser.set(actorUserId, [
      membership("acct-synthetic-va", "va_clinic", "operator"),
      membership("acct-synthetic-doctor", "doctor_office", "admin"),
      membership("acct-synthetic-lab", "dental_lab", "viewer")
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
        headers: viewerHeaders
      });

      expect(response.statusCode).toBe(200);
      expect(store.userLookups).toEqual([actorUserId]);
      expect(response.json()).toEqual({
        scopes: [
          {
            accountId: "acct-synthetic-va",
            accountKind: "va_clinic",
            userId: actorUserId,
            membershipRole: "operator"
          },
          {
            accountId: "acct-synthetic-doctor",
            accountKind: "doctor_office",
            userId: actorUserId,
            membershipRole: "admin"
          },
          {
            accountId: "acct-synthetic-lab",
            accountKind: "dental_lab",
            userId: actorUserId,
            membershipRole: "viewer"
          }
        ]
      });

      expect(response.body).not.toContain("display");
      expect(response.body).not.toContain("membershipId");
      expect(response.body).not.toContain("membershipStatus");
      expect(response.body).not.toContain("createdAt");
      expect(response.body).not.toContain("updatedAt");
      expect(response.body).not.toContain("deletedAt");
      expect(response.body).not.toContain("patient");
      expect(response.body).not.toContain("casePacket");
      expect(response.body).not.toContain("raw");
      expect(response.body).not.toContain("acct-attacker");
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
