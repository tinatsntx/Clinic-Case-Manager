import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import type { FetchFn } from "../src/routes/aiExtract";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountRecord,
  CaseProofAccountStore
} from "../src/platform/caseProofAccountStoreContract";
import type { CaseProofLabDirectoryStore } from "../src/platform/caseProofPostgresLabDirectoryStore";
import type { CaseProofLabDirectoryPersistenceRecord } from "../src/platform/labDirectoryPersistenceContract";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const candidateRoutes = [
  {
    method: "POST",
    url: "/v1/caseproof/external-exchange/drafts"
  },
  {
    method: "GET",
    url: "/v1/caseproof/external-exchange/drafts/draft:synthetic"
  },
  {
    method: "POST",
    url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/confirm"
  },
  {
    method: "POST",
    url: "/v1/caseproof/external-exchange/drafts/draft:synthetic/cancel"
  }
] as const;

const postCandidateRoutes = candidateRoutes.filter((candidate) => candidate.method === "POST");

const devHeaders = [
  {},
  { "x-dev-user": "viewer-synthetic", "x-dev-role": "viewer" },
  { "x-dev-user": "operator-synthetic", "x-dev-role": "operator" },
  { "x-dev-user": "admin-synthetic", "x-dev-role": "admin" }
] as const;

class FakeCaseProofAccountStore implements CaseProofAccountStore {
  readonly calls: string[] = [];

  async getAccountById(_accountId: string): Promise<CaseProofAccountRecord | null> {
    this.calls.push("getAccountById");
    return null;
  }

  async listMembershipsForUser(_userId: string): Promise<CaseProofAccountMembershipRecord[]> {
    this.calls.push("listMembershipsForUser");
    return [];
  }

  async getMembership(_accountId: string, _userId: string): Promise<CaseProofAccountMembershipRecord | null> {
    this.calls.push("getMembership");
    return null;
  }

  async getMembershipForUser(
    _accountId: string,
    _userId: string
  ): Promise<CaseProofAccountMembershipRecord | null> {
    this.calls.push("getMembershipForUser");
    return null;
  }
}

class FakeCaseProofLabDirectoryStore implements CaseProofLabDirectoryStore {
  readonly calls: string[] = [];

  async getLabDirectoryEntryById(
    _createdByAccountId: string,
    _entryId: string
  ): Promise<CaseProofLabDirectoryPersistenceRecord | null> {
    this.calls.push("getLabDirectoryEntryById");
    return null;
  }

  async listLabDirectoryEntriesForAccount(
    _createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    this.calls.push("listLabDirectoryEntriesForAccount");
    return [];
  }

  async listSelectableLabDirectoryEntriesForAccount(
    _createdByAccountId: string
  ): Promise<readonly CaseProofLabDirectoryPersistenceRecord[]> {
    this.calls.push("listSelectableLabDirectoryEntriesForAccount");
    return [];
  }
}

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

describe("CaseProof external exchange disabled routes", () => {
  it("returns disabled 404 before auth for every route manifest candidate", async () => {
    for (const candidate of candidateRoutes) {
      for (const headers of devHeaders) {
        const app = buildApp({ config: testConfig() });

        try {
          const response = await app.inject({
            method: candidate.method,
            url: `${candidate.url}?accountId=acct-attacker&userId=attacker&role=admin&sendApproved=true`,
            headers
          });

          expect(response.statusCode, `${candidate.method} ${candidate.url}`).toBe(404);
          expect(response.json()).toEqual({ error: "not_found" });
          expect(response.body).not.toContain("authentication_required");
          expect(response.body).not.toContain("insufficient_role");
        } finally {
          await app.close();
        }
      }
    }
  });

  it("returns disabled 404 before token auth for every route manifest candidate", async () => {
    for (const candidate of candidateRoutes) {
      const app = buildApp({
        config: testConfig({
          devAuthEnabled: false,
          syncApiToken: "synthetic-token-with-enough-length"
        })
      });

      try {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: {
            authorization: "Bearer synthetic-token-with-enough-length"
          }
        });

        expect(response.statusCode, `${candidate.method} ${candidate.url}`).toBe(404);
        expect(response.json()).toEqual({ error: "not_found" });
        expect(response.body).not.toContain("authentication_required");
      } finally {
        await app.close();
      }
    }
  });

  it("returns disabled 404 before parsing malformed, oversized, multipart, binary, or risky POST bodies", async () => {
    const bodyCases = [
      {
        label: "malformed-json",
        headers: { "content-type": "application/json" },
        payload: "{"
      },
      {
        label: "oversized-json",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ rawDeliveryPayload: "x".repeat(2048) })
      },
      {
        label: "urlencoded",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        payload: "accountId=acct-attacker&sendApproved=true"
      },
      {
        label: "multipart",
        headers: { "content-type": "multipart/form-data; boundary=caseproof" },
        payload: "--caseproof\r\nContent-Disposition: form-data; name=\"file\"; filename=\"case.jpg\"\r\n\r\nbytes\r\n--caseproof--"
      },
      {
        label: "binary",
        headers: { "content-type": "application/octet-stream" },
        payload: Buffer.from([0, 1, 2, 3, 4])
      },
      {
        label: "attachment-shaped",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ attachmentName: "synthetic-case.jpg", imageBase64: "abcd" })
      },
      {
        label: "public-link-shaped",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ publicUrl: "https://example.invalid/case", publicLinkToken: "token" })
      },
      {
        label: "ai-shaped",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ prompt: "summarize", model: "synthetic-model", rawResponse: "text" })
      },
      {
        label: "delivery-shaped",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ providerPayload: { channel: "sms" }, webhookUrl: "https://example.invalid/hook" })
      }
    ];

    for (const candidate of postCandidateRoutes) {
      for (const bodyCase of bodyCases) {
        const app = buildApp({ config: testConfig({ requestBodyLimitBytes: 32 }) });

        try {
          const response = await app.inject({
            method: candidate.method,
            url: candidate.url,
            headers: {
              ...bodyCase.headers,
              "x-dev-user": "operator-synthetic",
              "x-dev-role": "operator"
            },
            payload: bodyCase.payload
          });

          expect(response.statusCode, `${candidate.url} ${bodyCase.label}`).toBe(404);
          expect(response.json()).toEqual({ error: "not_found" });
          expect(response.body).not.toContain("request_failed");
          expect(response.body).not.toContain("FST_ERR");
          expect(response.body).not.toContain("Payload");
          expect(response.body).not.toContain("Unexpected");
        } finally {
          await app.close();
        }
      }
    }
  });

  it("has no account, lab-directory, fetch, write, send, dispatch, or PHI side effects while disabled", async () => {
    const accountStore = new FakeCaseProofAccountStore();
    const labDirectoryStore = new FakeCaseProofLabDirectoryStore();
    let fetchCalls = 0;
    const fetchFn: FetchFn = async () => {
      fetchCalls += 1;
      throw new Error("fetch must not be called by disabled CaseProof external exchange routes");
    };
    const app = buildApp({
      config: testConfig(),
      caseProofAccountStore: accountStore,
      caseProofLabDirectoryStore: labDirectoryStore,
      fetchFn
    });

    try {
      for (const candidate of candidateRoutes) {
        const response = await app.inject({
          method: candidate.method,
          url: candidate.url,
          headers: {
            "x-dev-user": "operator-synthetic",
            "x-dev-role": "operator",
            "content-type": "application/json"
          },
          payload: candidate.method === "POST" ? JSON.stringify({ accountId: "acct-attacker" }) : undefined
        });

        expect(response.statusCode, `${candidate.method} ${candidate.url}`).toBe(404);
        expect(response.json()).toEqual({ error: "not_found" });
      }

      expect(accountStore.calls).toEqual([]);
      expect(labDirectoryStore.calls).toEqual([]);
      expect(fetchCalls).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("returns not implemented when explicitly enabled without adding auth, parser, write, or dispatch behavior", async () => {
    const app = buildApp({ config: testConfig({ caseProofExternalExchangeEnabled: true }) });

    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/caseproof/external-exchange/drafts",
        headers: { "content-type": "application/json" },
        payload: "{"
      });

      expect(response.statusCode).toBe(501);
      expect(response.json()).toEqual({ error: "external_exchange_route_not_implemented" });
      expect(response.body).not.toContain("authentication_required");
      expect(response.body).not.toContain("Unexpected");
    } finally {
      await app.close();
    }
  });

  it("keeps the disabled route implementation static shape narrow", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");
    const appSource = readRepoFile("sync-backend/src/app.ts");

    expect(routeSource.match(/\bapp\.(?:get|post)\s*\(/gu)?.length).toBe(4);
    expect(routeSource).toContain('"/v1/caseproof/external-exchange/drafts"');
    expect(routeSource).toContain('"/v1/caseproof/external-exchange/drafts/:draftId"');
    expect(routeSource).toContain('"/v1/caseproof/external-exchange/drafts/:draftId/confirm"');
    expect(routeSource).toContain('"/v1/caseproof/external-exchange/drafts/:draftId/cancel"');
    expect(routeSource).toContain("onRequest: disabledGate");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeRoutePolicy");
    expect(routeSource).toContain("config.caseProofExternalExchangeEnabled");
    expect(routeSource).not.toMatch(/\brequireRole\b|\brequest\.(?:body|query)\b|\brequest\.actor\b/u);
    expect(routeSource).not.toMatch(/\b(?:SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\b/iu);
    expect(routeSource).not.toMatch(/\b(?:fetch|mailto|twilio|sendgrid|smtp|webhook|EDI|portal|publicUrl|signedUrl|upload|download|fileBytes|base64|OpenAI|AI_PROXY|AIProxy|model|prompt|ocr|patient|caseNote|credentialedUrl|rawPrompt|rawResponse|providerPayload)\b/u);
    expect(appSource.match(/registerCaseProofExternalExchangeRoutes\(app, config\)/gu)?.length).toBe(1);
  });
});
