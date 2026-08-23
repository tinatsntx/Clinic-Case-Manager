import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildHealthOnlyRuntimePlan,
  formatHealthOnlyRuntimeResult,
  main,
  runHealthOnlyRuntimeSmoke
} from "../../scripts/caseproof-synthetic-tester-health-only-runtime-smoke.mjs";

const repoRoot = resolve(process.cwd(), "..");
const expectedCommit = "1".repeat(40);
const webOrigin = "https://caseproof-synthetic-tester-web.onrender.com";
const backendOrigin = "https://caseproof-synthetic-tester-backend.onrender.com";
const providerOrigin = "https://login.identity.example";

function runtimePlan(commit = expectedCommit) {
  return {
    ok: true,
    mode: "hosted_synthetic",
    failures: [],
    expectedCommit: commit,
    webUrl: new URL(webOrigin),
    backendUrl: new URL(backendOrigin),
    providerOrigin,
    closedRoutes: [
      "/v1/me",
      "/v1/internal/caseproof/synthetic-vision/fixtures",
      "/v1/cdl-cases"
    ]
  };
}

function webHeaders(contentType: string) {
  return {
    "content-type": contentType,
    "content-security-policy": `default-src 'self'; connect-src 'self' ${backendOrigin}; frame-src 'none'`,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()",
    "x-frame-options": "DENY",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "cache-control": "no-store"
  };
}

function healthyFetch(overrides: Record<string, Response> = {}, buildCommit = expectedCommit) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (overrides[url]) return overrides[url];
    if (url === `${webOrigin}/`) {
      return new Response("<!doctype html><div id=\"root\"></div>", {
        status: 200,
        headers: webHeaders("text/html; charset=utf-8")
      });
    }
    if (url === `${webOrigin}/auth/callback`) {
      return new Response("<!doctype html><div id=\"root\"></div>", {
        status: 200,
        headers: webHeaders("text/html; charset=utf-8")
      });
    }
    if (url === `${webOrigin}/version.json`) {
      return Response.json({
        buildId: "synthetic-build",
        buildCommit,
        buildTimestamp: "2026-08-22T12:00:00.000Z",
        caseProofTesterHostEnabled: true,
        caseProofSyntheticVisionDemoEnabled: false
      }, { headers: webHeaders("application/json") });
    }
    if (url === `${backendOrigin}/health`) {
      return Response.json({
        ok: true,
        service: "caseproof-synthetic-tester-backend",
        buildCommit,
        time: new Date().toISOString()
      }, { headers: { "cache-control": "no-store" } });
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  });
  return { calls, fetchImpl };
}

describe("isolated CaseProof health-only runtime smoke", () => {
  it("refuses the committed dormant evidence before any network request", () => {
    const blueprintSource = readFileSync(
      resolve(repoRoot, "deploy/render/web-sync-caseproof-synthetic-tester.yaml"),
      "utf8"
    );
    const evidence = JSON.parse(readFileSync(
      resolve(repoRoot, "deploy/caseproof-synthetic-tester-admission-evidence.json"),
      "utf8"
    ));
    const plan = buildHealthOnlyRuntimePlan({ blueprintSource, evidence, expectedCommit });
    expect(plan.ok).toBe(false);
    expect(plan.failures).toContain("ADMISSION_EVIDENCE");
  });

  it("proves exact web posture, backend health, and closed route surface with GET only", async () => {
    const { calls, fetchImpl } = healthyFetch();
    const result = await runHealthOnlyRuntimeSmoke(runtimePlan(), fetchImpl);
    expect(result).toEqual({
      ok: true,
      decision: "PASS",
      checks: [
        { name: "web_root_closed", status: "PASS" },
        { name: "web_activation_closed", status: "PASS" },
        { name: "web_auth_closed", status: "PASS" },
        { name: "backend_health_only", status: "PASS" },
        { name: "closed_route_01", status: "PASS" },
        { name: "closed_route_02", status: "PASS" },
        { name: "closed_route_03", status: "PASS" }
      ],
      failures: []
    });
    expect(calls.every(({ init }) => init?.method === "GET" && init.redirect === "manual")).toBe(true);
    expect(calls.every(({ init }) => !init?.body && !new Headers(init?.headers).has("authorization"))).toBe(true);
    expect(formatHealthOnlyRuntimeResult(result, expectedCommit)).not.toMatch(
      /https?:\/\/|login\.identity|not_found|synthetic-build/iu
    );
  });

  it("re-attests an ancestor deployment after main advances and rejects the later workflow SHA", async () => {
    const laterWorkflowCommit = "2".repeat(40);
    const { fetchImpl } = healthyFetch({}, expectedCommit);

    expect(await runHealthOnlyRuntimeSmoke(runtimePlan(expectedCommit), fetchImpl)).toMatchObject({
      ok: true,
      decision: "PASS"
    });
    expect(await runHealthOnlyRuntimeSmoke(runtimePlan(laterWorkflowCommit), fetchImpl)).toMatchObject({
      ok: false,
      decision: "BLOCKED"
    });
  });

  it.each([
    ["redirect", `${webOrigin}/`, new Response(null, { status: 302, headers: { location: "https://other.invalid" } })],
    ["open route", `${backendOrigin}/v1/me`, Response.json({ role: "viewer" }, { status: 200 })],
    ["wrong health", `${backendOrigin}/health`, Response.json({ ok: true, service: "clinic-case-manager-sync-backend", time: "2026-08-22T12:00:00.000Z" })],
    ["active web", `${webOrigin}/version.json`, Response.json({
      buildId: "synthetic-build",
      buildCommit: expectedCommit,
      buildTimestamp: "2026-08-22T12:00:00.000Z",
      caseProofTesterHostEnabled: true,
      caseProofSyntheticVisionDemoEnabled: true
    })],
    ["provider CSP", `${webOrigin}/`, new Response("<!doctype html>", {
      status: 200,
      headers: {
        "content-type": "text/html",
        "content-security-policy": `connect-src 'self' ${backendOrigin} ${providerOrigin};`
      }
    })],
    ["short commit collision", `${webOrigin}/version.json`, Response.json({
      buildId: "synthetic-build",
      buildCommit: `${expectedCommit.slice(0, 8)}${"2".repeat(32)}`,
      buildTimestamp: "2026-08-22T12:00:00.000Z",
      caseProofTesterHostEnabled: true,
      caseProofSyntheticVisionDemoEnabled: false
    }, { headers: webHeaders("application/json") })],
    ["stale health", `${backendOrigin}/health`, Response.json({
      ok: true,
      service: "caseproof-synthetic-tester-backend",
      buildCommit: expectedCommit,
      time: "2026-08-21T12:00:00.000Z"
    }, { headers: { "cache-control": "no-store" } })],
    ["cacheable health", `${backendOrigin}/health`, Response.json({
      ok: true,
      service: "caseproof-synthetic-tester-backend",
      buildCommit: expectedCommit,
      time: new Date().toISOString()
    })],
    ["missing frame protection", `${webOrigin}/auth/callback`, new Response("<!doctype html>", {
      status: 200,
      headers: {
        ...webHeaders("text/html"),
        "x-frame-options": "SAMEORIGIN"
      }
    })]
  ])("blocks %s drift", async (_label, url, response) => {
    const { fetchImpl } = healthyFetch({ [url]: response });
    const result = await runHealthOnlyRuntimeSmoke(runtimePlan(), fetchImpl);
    expect(result.ok).toBe(false);
    expect(result.decision).toBe("BLOCKED");
  });

  it("emits metadata-only blocked output when the committed contract is still dormant", async () => {
    const output: string[] = [];
    const fetchImpl = vi.fn();
    const code = await main(["--expected-commit", expectedCommit], {
      blueprintPath: resolve(repoRoot, "deploy/render/web-sync-caseproof-synthetic-tester.yaml"),
      evidencePath: resolve(repoRoot, "deploy/caseproof-synthetic-tester-admission-evidence.json"),
      fetchImpl,
      write: (line: string) => output.push(line)
    });
    expect(code).toBe(1);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(output.join("\n")).toContain("DECISION=BLOCKED");
    expect(output.join("\n")).not.toMatch(/onrender|identity|blueprint|origin/iu);
  });

  it("accepts explicit historical Blueprint and evidence paths", async () => {
    const output: string[] = [];
    const fetchImpl = vi.fn();
    const code = await main([
      "--expected-commit", expectedCommit,
      "--blueprint-path", "reviewed-blueprint.yaml",
      "--evidence-path", "reviewed-evidence.json"
    ], {
      readFile: async (path: string) => String(path).endsWith("blueprint.yaml")
        ? readFileSync(resolve(repoRoot, "deploy/render/web-sync-caseproof-synthetic-tester.yaml"), "utf8")
        : readFileSync(resolve(repoRoot, "deploy/caseproof-synthetic-tester-admission-evidence.json"), "utf8"),
      fetchImpl,
      write: (line: string) => output.push(line)
    });
    expect(code).toBe(1);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(output.join("\n")).toContain("DECISION=BLOCKED");
  });
});
