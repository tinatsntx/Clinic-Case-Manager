import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, describe, expect, it, vi } from "vitest";

type MonitorModule = typeof import("../../scripts/web-sync-caseproof-runtime-monitor.mjs");

async function loadMonitor(): Promise<MonitorModule> {
  return import("../../scripts/web-sync-caseproof-runtime-monitor.mjs") as Promise<MonitorModule>;
}

const invalidMonitorAuthorization = `Bearer ${["invalid", "caseproof", "monitor", "token"].join("-")}`;
const hostedTokenExpirySeconds = Math.floor((Date.now() + 60 * 60 * 1000) / 1000);
const hostedToken = (subject: string) => [
  Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url"),
  Buffer.from(JSON.stringify({ sub: subject, exp: hostedTokenExpirySeconds })).toString("base64url"),
  Buffer.from(`signature-${subject}`).toString("base64url")
].join(".");
const freshMonitorToken = hostedToken("viewer");
const tokenBundleDirectory = mkdtempSync(resolve(tmpdir(), "caseproof-monitor-test-"));
const tokenBundlePath = resolve(tokenBundleDirectory, "oidc-token-bundle.json");
writeFileSync(tokenBundlePath, JSON.stringify({
  contractVersion: 1,
  expiresAt: new Date(hostedTokenExpirySeconds * 1000).toISOString(),
  tokens: {
    viewer: freshMonitorToken,
    ownerOperator: hostedToken("owner-operator"),
    participantOperator: hostedToken("participant-operator"),
    admin: hostedToken("admin")
  }
}), { mode: 0o600 });
afterAll(() => rmSync(tokenBundleDirectory, { recursive: true, force: true }));

function hostedEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    CASEPROOF_MONITOR_MODE: "hosted_synthetic",
    CASEPROOF_MONITOR_HOSTED_APPROVED: "true",
    CASEPROOF_MONITOR_ENVIRONMENT_LABEL: "caseproof-synthetic-staging",
    CASEPROOF_MONITOR_WEB_URL: "https://caseproof-synthetic-staging-web.example.invalid",
    CASEPROOF_MONITOR_BACKEND_URL: "https://caseproof-synthetic-staging-api.example.invalid",
    CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: tokenBundlePath,
    ...overrides
  };
}

function approvedTargets() {
  return {
    contractVersion: 1,
    targets: [
      {
        environmentLabel: "caseproof-synthetic-staging",
        webOrigin: "https://caseproof-synthetic-staging-web.example.invalid",
        backendOrigin: "https://caseproof-synthetic-staging-api.example.invalid"
      }
    ]
  };
}

function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function safeRuntimePosture() {
  return {
    contractVersion: 1,
    environment: "synthetic_staging",
    dataBoundary: "synthetic_only",
    auth: { mode: "oidc", mfa: "verified" },
    gates: {
      accountsEnabled: true,
      labDirectoryEnabled: true,
      externalExchangeEnabled: false,
      syntheticTrialWorkspaceEnabled: true,
      syntheticCaseSummariesEnabled: true,
      syntheticTrialReviewProgressEnabled: true,
      productionEnabled: false
    },
    actions: {
      workspaceResetAvailable: true,
      sendingAvailable: false,
      uploadsAvailable: false,
      aiAvailable: false
    }
  };
}

function healthyFetch(posture = safeRuntimePosture()) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = vi.fn(async (input: URL | RequestInfo, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), init });
    if (url.hostname.includes("-web.")) {
      return new Response("<!doctype html><title>CaseProof</title>", {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }
    if (url.pathname === "/health") return jsonResponse({ ok: true, timestamp: "discarded" });
    const authorization = new Headers(init.headers).get("Authorization");
    if (url.pathname === "/v1/me" && authorization === invalidMonitorAuthorization) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
    if (url.pathname === "/v1/me") {
      return jsonResponse({ id: "must-not-render", email: "must-not-render", authMode: "oidc", role: "viewer" });
    }
    if (url.pathname === "/v1/internal/caseproof/runtime-posture") return jsonResponse(posture);
    return jsonResponse({ error: "not_found" }, 404);
  });
  return { calls, fetchImpl };
}

describe("CaseProof runtime monitor", () => {
  it("accepts only the exact isolated local profile", async () => {
    const { buildCaseProofMonitorPlan } = await loadMonitor();
    const plan = buildCaseProofMonitorPlan(
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging" },
      "exact_local"
    );

    expect(plan.ok).toBe(true);
    expect(plan.mode).toBe("exact_local");
    expect(plan.webUrl?.origin).toBe("http://localhost:5174");
    expect(plan.backendUrl?.origin).toBe("http://localhost:8789");
  });

  it("fails closed for unapproved, private, shared-host, or production-looking hosted targets", async () => {
    const { validateCaseProofMonitorEnv } = await loadMonitor();
    const cases = [
      hostedEnv({ CASEPROOF_MONITOR_HOSTED_APPROVED: "false" }),
      hostedEnv({ CASEPROOF_MONITOR_BACKEND_URL: "https://caseproof-synthetic-staging-api.local" }),
      hostedEnv({
        CASEPROOF_MONITOR_BACKEND_URL: "https://caseproof-synthetic-staging-web.example.invalid"
      }),
      hostedEnv({ CASEPROOF_MONITOR_WEB_URL: "https://www.cliniccasemanager.app" }),
      hostedEnv({ CASEPROOF_MONITOR_BACKEND_URL: "http://caseproof-synthetic-staging-api.example.invalid" })
    ];

    for (const env of cases) {
      expect(validateCaseProofMonitorEnv(env, undefined, approvedTargets()).ok).toBe(false);
    }
    expect(validateCaseProofMonitorEnv(hostedEnv()).ok).toBe(false);
    expect(
      validateCaseProofMonitorEnv(
        hostedEnv({ CASEPROOF_MONITOR_BACKEND_URL: "https://other-synthetic-staging-api.example.invalid" }),
        undefined,
        approvedTargets()
      ).ok
    ).toBe(false);
  });

  it("uses the protected external OIDC viewer handoff without an IdP mutation", async () => {
    const { buildCaseProofMonitorPlan, runCaseProofMonitorPlan } = await loadMonitor();
    const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
    const calls: Array<{ url: URL; init: RequestInit }> = [];
    const fetchImpl = vi.fn(async (input: URL | RequestInfo, init: RequestInit = {}) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      if (url.hostname.includes("-web.")) {
        return new Response("<!doctype html><title>CaseProof</title>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" }
        });
      }
      if (url.pathname === "/health") return jsonResponse({ ok: true });
      const authorization = new Headers(init.headers).get("Authorization");
      if (url.pathname === "/v1/me" && authorization === invalidMonitorAuthorization) {
        return jsonResponse({ error: "unauthorized" }, 401);
      }
      if (url.pathname === "/v1/me") {
        return jsonResponse({ id: "hosted-viewer-actor", authMode: "oidc", role: "viewer" });
      }
      if (url.pathname === "/v1/internal/caseproof/runtime-posture") {
        return jsonResponse(safeRuntimePosture());
      }
      return jsonResponse({ error: "not_found" }, 404);
    });

    expect(plan.ok).toBe(true);
    await expect(runCaseProofMonitorPlan(plan, fetchImpl)).resolves.toMatchObject({
      ok: true,
      decision: "CONTINUE"
    });
    expect(calls.some((call) => call.url.pathname.includes("synthetic-oidc"))).toBe(false);
    expect(
      calls.some(
        (call) =>
          call.url.pathname === "/v1/me" &&
          new Headers(call.init.headers).get("Authorization") ===
            `Bearer ${freshMonitorToken}`
      )
    ).toBe(true);
  });

  it("kills the monitor when backend OIDC verification omits the viewer actor ID", async () => {
    const { buildCaseProofMonitorPlan, runCaseProofMonitorPlan } = await loadMonitor();
    const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
    const { fetchImpl } = healthyFetch();
    const missingActorFetch = vi.fn(async (input: URL | RequestInfo, init: RequestInit = {}) => {
      const url = new URL(String(input));
      if (url.pathname === "/v1/me" && new Headers(init.headers).get("Authorization") !== invalidMonitorAuthorization) {
        return jsonResponse({ authMode: "oidc", role: "viewer" });
      }
      return fetchImpl(input, init);
    });

    const result = await runCaseProofMonitorPlan(plan, missingActorFetch);
    expect(result.ok).toBe(false);
    expect(result.killReasons).toContain("authentication_failed");
  });

  it("rejects every retired hosted synthetic or direct-token authentication source", async () => {
    const { validateCaseProofMonitorEnv } = await loadMonitor();
    const result = validateCaseProofMonitorEnv(
      hostedEnv({
        CASEPROOF_MONITOR_OIDC_ACCESS_TOKEN: "retired-direct-token-source",
        CASEPROOF_MONITOR_SYNTHETIC_OIDC_BOOTSTRAP: "true"
      }),
      undefined,
      approvedTargets()
    );

    expect(result.ok).toBe(false);
    expect(result.failures).toContainEqual({ name: "CASEPROOF_MONITOR_OIDC_ACCESS_TOKEN" });
    expect(result.failures).toContainEqual({
      name: "CASEPROOF_MONITOR_SYNTHETIC_OIDC_BOOTSTRAP"
    });
  });

  it("requires the protected external OIDC bundle path", async () => {
    const { validateCaseProofMonitorEnv } = await loadMonitor();
    const result = validateCaseProofMonitorEnv(
      hostedEnv({ CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: undefined }),
      undefined,
      approvedTargets()
    );
    expect(result.ok).toBe(false);
    expect(result.failures).toContainEqual({
      name: "CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH"
    });
  });

  it("rejects private DNS answers and pins public answers into the HTTPS lookup", async () => {
    const { buildCaseProofMonitorPlan, createPinnedHostedFetch, isPublicMonitorAddress } =
      await loadMonitor();
    const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
    expect(isPublicMonitorAddress("8.8.8.8")).toBe(true);
    expect(isPublicMonitorAddress("2606:4700:4700::1111")).toBe(true);
    expect(isPublicMonitorAddress("127.0.0.1")).toBe(false);
    expect(isPublicMonitorAddress("10.0.0.1")).toBe(false);
    expect(isPublicMonitorAddress("::1")).toBe(false);

    await expect(
      createPinnedHostedFetch(plan, async () => [{ address: "127.0.0.1", family: 4 }])
    ).rejects.toThrow("unsafe_hosted_address");

    const lookup = vi.fn(async (hostname: string) => [
      { address: hostname.includes("-web.") ? "8.8.8.8" : "1.1.1.1", family: 4 }
    ]);
    const requestOptions: Array<Record<string, unknown>> = [];
    const requestImpl = vi.fn((options: Record<string, unknown>, callback: (response: PassThrough) => void) => {
      requestOptions.push(options);
      const request = new EventEmitter() as EventEmitter & { end: () => void };
      request.end = () => {
        const response = Object.assign(new PassThrough(), {
          statusCode: 200,
          statusMessage: "OK",
          headers: { "content-type": "text/html" }
        });
        callback(response);
        response.end("ok");
      };
      return request;
    });
    const pinnedFetch = await createPinnedHostedFetch(plan, lookup, requestImpl as never);
    const response = await pinnedFetch(new URL(hostedEnv().CASEPROOF_MONITOR_WEB_URL), { method: "GET" });
    await response.text();

    expect(requestOptions[0]).toMatchObject({
      hostname: "caseproof-synthetic-staging-web.example.invalid",
      servername: "caseproof-synthetic-staging-web.example.invalid",
      rejectUnauthorized: true
    });
    let pinnedAddress = "";
    (requestOptions[0].lookup as Function)("ignored", {}, (_error: unknown, address: string) => {
      pinnedAddress = address;
    });
    expect(pinnedAddress).toBe("8.8.8.8");
  });

  it("cancels a hosted DNS lookup when the bounded setup window expires", async () => {
    const { buildCaseProofMonitorPlan, createPinnedHostedFetch } = await loadMonitor();
    const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
    let cancelled = false;
    const lookup = () => ({
      promise: new Promise(() => undefined),
      cancel: () => {
        cancelled = true;
      }
    });

    await expect(createPinnedHostedFetch(plan, lookup, undefined, 5)).rejects.toThrow(
      "monitor_setup_timeout"
    );
    expect(cancelled).toBe(true);
  });

  it("returns CONTINUE for the exact read-only hosted synthetic posture", async () => {
    const { buildCaseProofMonitorPlan, formatCaseProofMonitorResult, runCaseProofMonitorPlan } =
      await loadMonitor();
    const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
    const { calls, fetchImpl } = healthyFetch();

    const result = await runCaseProofMonitorPlan(plan, fetchImpl);
    const output = formatCaseProofMonitorResult(result);

    expect(result).toEqual({
      ok: true,
      decision: "CONTINUE",
      checks: [
        { name: "web_root", status: "PASS" },
        { name: "backend_health", status: "PASS" },
        { name: "authenticated_viewer", status: "PASS" },
        { name: "runtime_posture", status: "PASS" },
        { name: "invalid_token_rejection", status: "PASS" }
      ],
      killReasons: []
    });
    expect(calls.every((call) => call.init.method === "GET" && call.init.redirect === "manual")).toBe(true);
    expect(output).not.toMatch(/https?:\/\/|short-lived-viewer-token|must-not-render|timestamp/iu);
  });

  it("executes exact-local runtime checks through pinned, bounded synthetic OIDC bootstrap", async () => {
    const { buildCaseProofMonitorPlan, runCaseProofMonitorPlan } = await loadMonitor();
    const plan = buildCaseProofMonitorPlan(
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging" },
      "exact_local"
    );
    const calls: Array<{ url: URL; init: RequestInit }> = [];
    const fetchImpl = vi.fn(async (input: URL | RequestInfo, init: RequestInit = {}) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      if (url.pathname.endsWith("/.well-known/openid-configuration")) {
        return jsonResponse({
          issuer: "http://localhost:8789/synthetic-oidc",
          authorization_endpoint: "http://localhost:8789/synthetic-oidc/authorize",
          token_endpoint: "http://localhost:8789/synthetic-oidc/token"
        });
      }
      if (url.pathname === "/synthetic-oidc/authorize/complete") {
        return new Response(null, {
          status: 302,
          headers: {
            Location: "http://localhost:5174/auth/callback?state=smoke-viewer&code=synthetic-code"
          }
        });
      }
      if (url.pathname === "/synthetic-oidc/token") {
        return jsonResponse({ access_token: "synthetic-viewer-access-token-long-enough" });
      }
      if (url.origin === "http://localhost:5174") {
        return new Response("<!doctype html>", {
          status: 200,
          headers: { "Content-Type": "text/html" }
        });
      }
      if (url.pathname === "/health") return jsonResponse({ ok: true });
      const authorization = new Headers(init.headers).get("Authorization");
      if (url.pathname === "/v1/me" && authorization === invalidMonitorAuthorization) {
        return jsonResponse({ error: "unauthorized" }, 401);
      }
      if (url.pathname === "/v1/me") {
        return jsonResponse({ id: "local-viewer-actor", authMode: "oidc", role: "viewer" });
      }
      if (url.pathname === "/v1/internal/caseproof/runtime-posture") {
        return jsonResponse(safeRuntimePosture());
      }
      return jsonResponse({ error: "not_found" }, 404);
    });

    const result = await runCaseProofMonitorPlan(plan, fetchImpl);
    expect(result.ok).toBe(true);
    const bootstrapCalls = calls.filter((call) => call.url.pathname.startsWith("/synthetic-oidc/"));
    expect(bootstrapCalls.map((call) => [call.url.pathname, call.init.method])).toEqual([
      ["/synthetic-oidc/.well-known/openid-configuration", "GET"],
      ["/synthetic-oidc/authorize/complete", "GET"],
      ["/synthetic-oidc/token", "POST"]
    ]);
    expect(bootstrapCalls.every((call) => call.init.redirect === "manual" && call.init.signal)).toBe(true);
    const applicationCalls = calls.filter((call) => !call.url.pathname.startsWith("/synthetic-oidc/"));
    expect(applicationCalls.every((call) => call.init.method === "GET" && call.init.redirect === "manual")).toBe(true);
  });

  it("rejects discovery-controlled exact-local OIDC endpoints before any off-target request", async () => {
    const { buildCaseProofMonitorPlan, runCaseProofMonitorPlan } = await loadMonitor();
    const plan = buildCaseProofMonitorPlan(
      { CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging" },
      "exact_local"
    );
    const requested: string[] = [];
    const fetchImpl = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      requested.push(url.toString());
      if (url.origin === "http://localhost:5174") {
        return new Response("<!doctype html>", { status: 200, headers: { "Content-Type": "text/html" } });
      }
      if (url.pathname.endsWith("/.well-known/openid-configuration")) {
        return jsonResponse({
          issuer: "http://localhost:8789/synthetic-oidc",
          authorization_endpoint: "http://127.0.0.1:9999/synthetic-oidc/authorize",
          token_endpoint: "http://127.0.0.1:9999/synthetic-oidc/token"
        });
      }
      if (url.pathname === "/health") return jsonResponse({ ok: true });
      if (url.pathname === "/v1/me") return jsonResponse({ error: "unauthorized" }, 401);
      return jsonResponse({ error: "not_found" }, 404);
    });

    const result = await runCaseProofMonitorPlan(plan, fetchImpl);
    expect(result.killReasons).toContain("authentication_failed");
    expect(requested.every((url) => !url.includes("127.0.0.1:9999"))).toBe(true);
  });

  it("returns KILL with a fixed reason when runtime posture drifts", async () => {
    const { buildCaseProofMonitorPlan, formatCaseProofMonitorResult, runCaseProofMonitorPlan } =
      await loadMonitor();
    const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
    const unsafePosture = safeRuntimePosture();
    unsafePosture.actions.sendingAvailable = true;
    const { fetchImpl } = healthyFetch(unsafePosture);

    const result = await runCaseProofMonitorPlan(plan, fetchImpl);
    const output = formatCaseProofMonitorResult(result);

    expect(result.ok).toBe(false);
    expect(result.decision).toBe("KILL");
    expect(result.killReasons).toEqual(["runtime_posture_drift"]);
    expect(output).toContain("KILL: CaseProof runtime monitor failed.");
    expect(output).not.toContain("sendingAvailable");
  });

  it("returns KILL when the synthetic case-summary gate is absent or disabled", async () => {
    const { buildCaseProofMonitorPlan, runCaseProofMonitorPlan } = await loadMonitor();
    for (const syntheticCaseSummariesEnabled of [undefined, false]) {
      const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
      const unsafePosture = safeRuntimePosture();
      if (syntheticCaseSummariesEnabled === undefined) {
        delete unsafePosture.gates.syntheticCaseSummariesEnabled;
      } else {
        unsafePosture.gates.syntheticCaseSummariesEnabled = syntheticCaseSummariesEnabled;
      }
      const { fetchImpl } = healthyFetch(unsafePosture);

      const result = await runCaseProofMonitorPlan(plan, fetchImpl);
      expect(result.decision).toBe("KILL");
      expect(result.killReasons).toContain("runtime_posture_drift");
    }
  });

  it("returns KILL when the synthetic trial review-progress gate is absent or disabled", async () => {
    const { buildCaseProofMonitorPlan, runCaseProofMonitorPlan } = await loadMonitor();
    for (const syntheticTrialReviewProgressEnabled of [undefined, false]) {
      const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
      const unsafePosture = safeRuntimePosture();
      if (syntheticTrialReviewProgressEnabled === undefined) {
        delete unsafePosture.gates.syntheticTrialReviewProgressEnabled;
      } else {
        unsafePosture.gates.syntheticTrialReviewProgressEnabled =
          syntheticTrialReviewProgressEnabled;
      }
      const { fetchImpl } = healthyFetch(unsafePosture);

      const result = await runCaseProofMonitorPlan(plan, fetchImpl);
      expect(result.decision).toBe("KILL");
      expect(result.killReasons).toContain("runtime_posture_drift");
    }
  });

  it("cancels response bodies on unexpected status and oversized JSON", async () => {
    const { buildCaseProofMonitorPlan, runCaseProofMonitorPlan } = await loadMonitor();
    const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
    let cancelledStatusBody = false;
    let cancelledOversizedBody = false;
    const fetchImpl = vi.fn(async (input: URL | RequestInfo, init: RequestInit = {}) => {
      const url = new URL(String(input));
      if (url.hostname.includes("-web.")) {
        return new Response(
          new ReadableStream({
            cancel: () => {
              cancelledStatusBody = true;
            }
          }),
          { status: 503, headers: { "Content-Type": "text/html" } }
        );
      }
      if (url.pathname === "/health") {
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new Uint8Array(64 * 1024 + 1));
            },
            cancel: () => {
              cancelledOversizedBody = true;
            }
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      const authorization = new Headers(init.headers).get("Authorization");
      if (url.pathname === "/v1/me" && authorization === invalidMonitorAuthorization) {
        return jsonResponse({ error: "unauthorized" }, 401);
      }
      if (url.pathname === "/v1/me") {
        return jsonResponse({ id: "hosted-viewer-actor", authMode: "oidc", role: "viewer" });
      }
      if (url.pathname === "/v1/internal/caseproof/runtime-posture") {
        return jsonResponse(safeRuntimePosture());
      }
      return jsonResponse({ error: "not_found" }, 404);
    });

    const result = await runCaseProofMonitorPlan(plan, fetchImpl);
    expect(result.killReasons).toEqual(["web_unavailable", "backend_unhealthy"]);
    expect(cancelledStatusBody).toBe(true);
    expect(cancelledOversizedBody).toBe(true);
  });

  it("fails redirects and never renders target values or tokens in plan output", async () => {
    const { buildCaseProofMonitorPlan, formatCaseProofMonitorPlan, runCaseProofMonitorPlan } =
      await loadMonitor();
    const plan = buildCaseProofMonitorPlan(hostedEnv(), undefined, approvedTargets());
    const { fetchImpl } = healthyFetch();
    fetchImpl.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: "https://example.invalid" } }));

    const result = await runCaseProofMonitorPlan(plan, fetchImpl);
    const output = formatCaseProofMonitorPlan(plan);

    expect(result.killReasons).toContain("web_unavailable");
    expect(output).not.toMatch(/example\.invalid|short-lived-viewer-token|caseproof-synthetic-staging/iu);
  });

  it("uses exit code 2 for unsafe configuration and 1 for runtime kill decisions", async () => {
    const { main } = await loadMonitor();
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      await expect(main(["--plan-only"], {}, vi.fn())).resolves.toBe(2);
      const { fetchImpl } = healthyFetch({ ...safeRuntimePosture(), environment: "production_closed" });
      await expect(main([], hostedEnv(), fetchImpl, approvedTargets())).resolves.toBe(1);
    } finally {
      write.mockRestore();
    }
  });
});
