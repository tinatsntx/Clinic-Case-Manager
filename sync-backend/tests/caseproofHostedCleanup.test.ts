import { describe, expect, it, vi } from "vitest";

type CleanupModule = typeof import("../../scripts/web-sync-caseproof-hosted-cleanup.mjs");

const webOrigin = "https://caseproof-synthetic-staging-web.example.com";
const backendOrigin = "https://caseproof-synthetic-staging-backend.example.com";
const workspaceId = "123e4567-e89b-42d3-a456-426614174000";
const adminWorkspaceId = "123e4567-e89b-42d3-a456-426614174001";

function loadCleanup(): Promise<CleanupModule> {
  return import("../../scripts/web-sync-caseproof-hosted-cleanup.mjs") as Promise<CleanupModule>;
}

function cleanupPlan() {
  return {
    ok: true,
    mode: "hosted_synthetic",
    webUrl: new URL(webOrigin),
    backendUrl: new URL(backendOrigin),
    issuer: new URL(`${backendOrigin}/synthetic-oidc`),
    clientId: "ccm-caseproof-synthetic-staging-web",
    audience: "ccm-caseproof-synthetic-staging-api"
  };
}

function smokeCaseItem(id = workspaceId) {
  return {
    record: {
      patientIdentifier: "SYNTHETIC, S9000",
      providerName: "Synthetic Smoke Provider",
      caseType: "Smoke Test"
    },
    sync: { stableId: id, sourceDeviceId: "synthetic-smoke-runner" }
  };
}

function cleanupFetch(workspaces: { operator: unknown[]; admin: unknown[]; cases?: unknown[] }) {
  const workspaceResponses = {
    operator: [...workspaces.operator],
    admin: [...workspaces.admin]
  };
  let cases = [...(workspaces.cases ?? [])];
  return vi.fn(async (input: URL | RequestInfo, init: RequestInit = {}) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/.well-known/openid-configuration")) {
      return Response.json({
        issuer: `${backendOrigin}/synthetic-oidc`,
        authorization_endpoint: `${backendOrigin}/synthetic-oidc/authorize`,
        token_endpoint: `${backendOrigin}/synthetic-oidc/token`
      });
    }
    if (url.pathname === "/synthetic-oidc/authorize/complete") {
      const state = url.searchParams.get("state") ?? "";
      const role = state.replace("smoke-", "");
      return new Response(null, {
        status: 302,
        headers: {
          Location: `${webOrigin}/auth/callback?code=cleanup-${role}-code&state=${state}`
        }
      });
    }
    if (url.pathname === "/synthetic-oidc/token") {
      const code = new URLSearchParams(String(init.body)).get("code") ?? "";
      return Response.json({ access_token: `${code}-synthetic-access-token` });
    }
    if (url.pathname === "/v1/caseproof/synthetic-trial-workspace" && init.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/v1/caseproof/synthetic-trial-workspace") {
      const authorization = new Headers(init.headers).get("Authorization") ?? "";
      const role = authorization.includes("cleanup-admin-code") ? "admin" : "operator";
      return Response.json(workspaceResponses[role].shift());
    }
    if (url.pathname.startsWith("/v1/cdl-cases/") && init.method === "DELETE") {
      const id = url.pathname.split("/").at(-1);
      cases = cases.filter((item: any) => item?.sync?.stableId !== id);
      return Response.json({ ok: true });
    }
    if (url.pathname === "/v1/cdl-cases") return Response.json({ data: cases });
    return Response.json({ error: "not_found" }, { status: 404 });
  });
}

describe("CaseProof hosted synthetic cleanup", () => {
  it("requires the protected acceptance approval and exact-SHA workflow receipt", async () => {
    const { validateHostedSyntheticCleanupAuthorization } = await loadCleanup();
    const sha = "a".repeat(40);
    const authorized = validateHostedSyntheticCleanupAuthorization({
      CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED: "true",
      CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA: sha,
      GITHUB_ACTIONS: "true",
      GITHUB_EVENT_NAME: "workflow_dispatch",
      GITHUB_REF: "refs/heads/main",
      GITHUB_JOB: "hosted-acceptance",
      GITHUB_SHA: sha
    });

    expect(authorized).toEqual({ ok: true, failures: [] });
    expect(validateHostedSyntheticCleanupAuthorization({}).ok).toBe(false);
  });

  it("blocks cleanup before target access when signed workflow attestation fails", async () => {
    const { main } = await loadCleanup();
    const sha = "a".repeat(40);
    const fetchImpl = vi.fn();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      await expect(main(
        {
          CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED: "true",
          CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA: sha,
          GITHUB_ACTIONS: "true",
          GITHUB_EVENT_NAME: "workflow_dispatch",
          GITHUB_REF: "refs/heads/main",
          GITHUB_JOB: "hosted-acceptance",
          GITHUB_SHA: sha
        },
        fetchImpl,
        { contractVersion: 1, targets: [] },
        {
          verifyWorkflowAttestation: vi.fn(async () => ({
            ok: false,
            failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"]
          }))
        }
      )).resolves.toBe(2);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(output).toHaveBeenCalledWith(
        "CASEPROOF_HOSTED_SYNTHETIC_CLEANUP\nDECISION=BLOCKED\nSTATUS=BLOCKED\nREASON=WORKFLOW_ATTESTATION\n"
      );
    } finally {
      output.mockRestore();
    }
  });

  it("does nothing when the fixed operator has no active workspace", async () => {
    const { runHostedSyntheticCleanup } = await loadCleanup();
    const fetchImpl = cleanupFetch({
      operator: [{ workspace: null }],
      admin: [{ workspace: null }]
    });

    const result = await runHostedSyntheticCleanup(cleanupPlan(), fetchImpl);

    expect(result).toEqual({ ok: true, status: "ALREADY_CLEAN" });
    expect(fetchImpl.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
  });

  it("resets the exact active workspace and verifies removal", async () => {
    const { runHostedSyntheticCleanup } = await loadCleanup();
    const fetchImpl = cleanupFetch({
      operator: [{ workspace: { workspaceId } }, { workspace: null }],
      admin: [{ workspace: null }]
    });

    const result = await runHostedSyntheticCleanup(cleanupPlan(), fetchImpl);
    const resetCall = fetchImpl.mock.calls.find(([, init]) => init?.method === "DELETE");

    expect(result).toEqual({ ok: true, status: "RESET" });
    expect(new Headers(resetCall?.[1]?.headers).get("If-Match")).toBe(`"${workspaceId}"`);
  });

  it("cleans both fixed writer identities after an interrupted API journey", async () => {
    const { runHostedSyntheticCleanup } = await loadCleanup();
    const fetchImpl = cleanupFetch({
      operator: [{ workspace: { workspaceId } }, { workspace: null }],
      admin: [{ workspace: { workspaceId: adminWorkspaceId } }, { workspace: null }]
    });

    const result = await runHostedSyntheticCleanup(cleanupPlan(), fetchImpl);
    const resetEtags = fetchImpl.mock.calls
      .filter(([, init]) => init?.method === "DELETE")
      .map(([, init]) => new Headers(init?.headers).get("If-Match"));

    expect(result).toEqual({ ok: true, status: "RESET" });
    expect(resetEtags).toEqual([`"${workspaceId}"`, `"${adminWorkspaceId}"`]);
  });

  it("removes only the exact interrupted synthetic smoke case marker", async () => {
    const { runHostedSyntheticCleanup } = await loadCleanup();
    const unrelated = {
      ...smokeCaseItem(adminWorkspaceId),
      record: { ...smokeCaseItem(adminWorkspaceId).record, caseType: "Not Smoke" }
    };
    const fetchImpl = cleanupFetch({
      operator: [{ workspace: null }],
      admin: [{ workspace: null }],
      cases: [smokeCaseItem(workspaceId), unrelated]
    });

    const result = await runHostedSyntheticCleanup(cleanupPlan(), fetchImpl);
    const deletedCasePaths = fetchImpl.mock.calls
      .filter(([, init]) => init?.method === "DELETE")
      .map(([input]) => new URL(String(input)).pathname);

    expect(result).toEqual({ ok: true, status: "RESET" });
    expect(deletedCasePaths).toEqual([`/v1/cdl-cases/${workspaceId}`]);
  });

  it("fails closed without sending a delete for malformed workspace scope", async () => {
    const { runHostedSyntheticCleanup } = await loadCleanup();
    const fetchImpl = cleanupFetch({
      operator: [{ workspace: { workspaceId: "not-a-workspace-id" } }],
      admin: [{ workspace: { workspaceId: adminWorkspaceId } }],
      cases: [smokeCaseItem(workspaceId)]
    });

    const result = await runHostedSyntheticCleanup(cleanupPlan(), fetchImpl);

    expect(result).toEqual({ ok: false, status: "FAIL", reason: "CLEANUP_FAILED" });
    expect(fetchImpl.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
  });

  it("blocks an unsafe plan and emits only fixed metadata", async () => {
    const { formatHostedSyntheticCleanupResult, runHostedSyntheticCleanup } = await loadCleanup();
    const fetchImpl = vi.fn();
    const result = await runHostedSyntheticCleanup(
      { ...cleanupPlan(), ok: false },
      fetchImpl
    );
    const output = formatHostedSyntheticCleanupResult(result);

    expect(result).toEqual({ ok: false, status: "BLOCKED", reason: "TARGET_VALIDATION" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(output).toBe(
      "CASEPROOF_HOSTED_SYNTHETIC_CLEANUP\nDECISION=BLOCKED\nSTATUS=BLOCKED\nREASON=TARGET_VALIDATION\n"
    );
    expect(output).not.toContain(webOrigin);
    expect(output).not.toContain(backendOrigin);
    expect(output).not.toContain(workspaceId);
  });
});
