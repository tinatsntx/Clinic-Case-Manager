import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";

type TargetModule = typeof import("../../scripts/caseproof-hosted-synthetic-target.mjs");
type SmokeModule = typeof import("../../scripts/web-sync-caseproof-synthetic-staging-smoke.mjs");

async function loadTarget(): Promise<TargetModule> {
  return import("../../scripts/caseproof-hosted-synthetic-target.mjs") as Promise<TargetModule>;
}

async function loadSmoke(): Promise<SmokeModule> {
  return import("../../scripts/web-sync-caseproof-synthetic-staging-smoke.mjs") as Promise<SmokeModule>;
}

const environmentLabel = "caseproof-synthetic-staging";
const webOrigin = "https://caseproof-synthetic-staging-web.example.invalid";
const backendOrigin = "https://caseproof-synthetic-staging-api.example.invalid";

function approvedTargets(targets = [{ environmentLabel, webOrigin, backendOrigin }]) {
  return { contractVersion: 1, targets };
}

function hostedEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
    CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
    SMOKE_WEB_URL: webOrigin,
    SMOKE_BACKEND_URL: backendOrigin,
    CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH:
      "/home/runner/.caseproof-hosted-credentials/oidc-token-bundle-test.json",
    ...overrides
  };
}

describe("CaseProof hosted synthetic target contract", () => {
  it("fails closed on hosted actor-role or owner-participant ambiguity", async () => {
    const { assertHostedOidcActorSet } = await loadSmoke();
    const actor = (id: string, role: string) => ({
      response: { status: 200 },
      json: { id, role, authMode: "oidc" }
    });
    const valid = {
      viewer: actor("owner-1", "viewer"),
      owner: actor("owner-1", "operator"),
      participant: actor("participant-1", "operator"),
      admin: actor("admin-1", "admin")
    };

    expect(() => assertHostedOidcActorSet(valid)).not.toThrow();
    expect(() => assertHostedOidcActorSet({
      ...valid,
      participant: actor("owner-1", "operator")
    })).toThrow("Participant and owner tokens resolved to the same backend-verified actor.");
    expect(() => assertHostedOidcActorSet({
      ...valid,
      viewer: actor("other-owner", "viewer")
    })).toThrow("Viewer and owner-operator tokens did not resolve to the same backend-verified actor.");
    expect(() => assertHostedOidcActorSet({
      ...valid,
      admin: actor("", "admin")
    })).toThrow("Backend-verified OIDC actor identity was unavailable.");
  });

  it("builds the full API rehearsal plan only for one explicitly approved HTTPS pair", async () => {
    const { buildSyntheticStagingSmokePlan } = await loadSmoke();
    const accepted = buildSyntheticStagingSmokePlan(hostedEnv(), approvedTargets());
    const unapproved = buildSyntheticStagingSmokePlan(hostedEnv(), approvedTargets([]));
    const duplicate = buildSyntheticStagingSmokePlan(
      hostedEnv(),
      approvedTargets([
        { environmentLabel, webOrigin, backendOrigin },
        { environmentLabel, webOrigin, backendOrigin }
      ])
    );

    expect(accepted).toMatchObject({
      ok: true,
      mode: "hosted_synthetic",
      label: environmentLabel,
      clientId: "",
      audience: ""
    });
    expect(accepted.webUrl?.origin).toBe(webOrigin);
    expect(accepted.backendUrl?.origin).toBe(backendOrigin);
    expect(accepted.issuer).toBeUndefined();
    expect(unapproved.ok).toBe(false);
    expect(unapproved.failures).toContainEqual({
      name: "CASEPROOF_SYNTHETIC_STAGING_APPROVED_TARGETS"
    });
    expect(duplicate.ok).toBe(false);
  });

  it.each([
    ["missing approval", { CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "false" }],
    ["HTTP web", { SMOKE_WEB_URL: webOrigin.replace("https:", "http:") }],
    ["same host", { SMOKE_WEB_URL: backendOrigin }],
    ["web path", { SMOKE_WEB_URL: `${webOrigin}/trial` }],
    ["backend query", { SMOKE_BACKEND_URL: `${backendOrigin}?target=1` }],
    ["URL credentials", { SMOKE_BACKEND_URL: backendOrigin.replace("https://", "https://user@") }],
    ["private host", { SMOKE_BACKEND_URL: "https://synthetic-staging-api.local" }],
    ["production label", { SMOKE_BACKEND_URL: "https://caseproof-synthetic-staging-prod.example.invalid" }],
    ["known production domain", { SMOKE_WEB_URL: "https://synthetic-staging.cliniccasemanager.app" }],
    ["missing staging label", { SMOKE_WEB_URL: "https://caseproof-synthetic-web.example.invalid" }],
    ["retired hosted issuer", { SMOKE_OIDC_ISSUER: `${webOrigin}/synthetic-oidc` }]
  ])("fails closed for %s without rendering target values", async (_label, overrides) => {
    const { buildSyntheticStagingSmokePlan } = await loadSmoke();
    const plan = buildSyntheticStagingSmokePlan(hostedEnv(overrides), approvedTargets());
    const evidence = JSON.stringify(plan.failures);

    expect(plan.ok).toBe(false);
    expect(evidence).not.toContain(webOrigin);
    expect(evidence).not.toContain(backendOrigin);
  });

  it("keeps the committed hosted allowlist empty until a protected deployment action", () => {
    const manifest = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "..", "deploy", "caseproof-runtime-monitor-approved-targets.json"),
        "utf8"
      )
    );

    expect(manifest).toEqual({ contractVersion: 1, targets: [] });
  });

  it("pins full synthetic API mutations to reviewed public DNS answers", async () => {
    const { buildSyntheticStagingSmokePlan, SYNTHETIC_STAGING_HOSTED_MUTATIONS } = await loadSmoke();
    const { createPinnedCaseProofFetch } = await loadTarget();
    const plan = buildSyntheticStagingSmokePlan(hostedEnv(), approvedTargets());
    const lookup = vi.fn(async (hostname: string) => [
      { address: hostname.includes("-web.") ? "8.8.8.8" : "1.1.1.1", family: 4 }
    ]);
    const requests: Array<Record<string, unknown>> = [];
    const written: Buffer[] = [];
    const requestImpl = vi.fn(
      (options: Record<string, unknown>, callback: (response: PassThrough) => void) => {
        requests.push(options);
        const request = new EventEmitter() as EventEmitter & {
          destroy: (error: Error) => void;
          end: () => void;
          setTimeout: (timeout: number, callback: () => void) => void;
          write: (chunk: Buffer) => void;
        };
        request.destroy = (error) => request.emit("error", error);
        request.setTimeout = () => undefined;
        request.write = (chunk) => written.push(Buffer.from(chunk));
        request.end = () => {
          const statusCode = options.method === "DELETE" ? 204 : options.method === "PATCH" ? 404 : 200;
          const response = Object.assign(new PassThrough(), {
            statusCode,
            statusMessage: statusCode === 204 ? "No Content" : "OK",
            headers: statusCode === 204 ? {} : { "content-type": "application/json" }
          });
          callback(response);
          response.end(statusCode === 204 ? undefined : '{"ok":true}');
        };
        return request;
      }
    );
    const fetchImpl = await createPinnedCaseProofFetch(plan, {
      allowedMutations: SYNTHETIC_STAGING_HOSTED_MUTATIONS,
      lookupImpl: lookup,
      httpsRequestImpl: requestImpl as never
    });
    const response = await fetchImpl(`${backendOrigin}/v1/caseproof/synthetic-trial-workspace`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"synthetic":true}'
    });

    expect(await response.json()).toEqual({ ok: true });
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(requests[0]).toMatchObject({
      hostname: "caseproof-synthetic-staging-api.example.invalid",
      servername: "caseproof-synthetic-staging-api.example.invalid",
      method: "POST",
      rejectUnauthorized: true
    });
    expect(Buffer.concat(written).toString("utf8")).toBe('{"synthetic":true}');
    expect(requests[0].headers).toMatchObject({
      "content-length": "18",
      "content-type": "application/json"
    });
    let pinnedAddress = "";
    (requests[0].lookup as Function)("ignored", {}, (_error: unknown, address: string) => {
      pinnedAddress = address;
    });
    expect(pinnedAddress).toBe("1.1.1.1");
    const noContent = await fetchImpl(
      `${backendOrigin}/v1/caseproof/synthetic-trial-workspace`,
      { method: "DELETE" }
    );
    expect(noContent.status).toBe(204);
    expect(await noContent.text()).toBe("");
    const deniedPatch = await fetchImpl(
      `${backendOrigin}/v1/caseproof/synthetic-trial-workspace/invite-preview`,
      { method: "PATCH" }
    );
    expect(deniedPatch.status).toBe(404);
    const boundedFetch = await createPinnedCaseProofFetch(plan, {
      lookupImpl: lookup,
      httpsRequestImpl: requestImpl as never,
      maxResponseBytes: 4
    });
    const oversized = await boundedFetch(`${backendOrigin}/health`);
    await expect(oversized.text()).rejects.toThrow("hosted_response_too_large");
    await expect(
      fetchImpl(webOrigin, { method: "POST", body: "blocked" })
    ).rejects.toThrow("unsafe_hosted_request");
    await expect(
      fetchImpl(`${backendOrigin}/v1/internal/unreviewed`, { method: "POST" })
    ).rejects.toThrow("unsafe_hosted_request");
    await expect(
      fetchImpl(`${backendOrigin}/v1/cdl-cases/not-a-uuid/../unreviewed`, { method: "PUT" })
    ).rejects.toThrow("unsafe_hosted_request");
    await expect(
      fetchImpl(`${backendOrigin}/v1/cdl-cases`, { headers: { Host: "other.example.invalid" } })
    ).rejects.toThrow("unsafe_hosted_request_header");
    await expect(fetchImpl("https://other.example.invalid/")).rejects.toThrow(
      "unsafe_hosted_request"
    );
  });

  it("enforces an absolute deadline while a hosted response body is still streaming", async () => {
    const { buildSyntheticStagingSmokePlan } = await loadSmoke();
    const { createPinnedCaseProofFetch } = await loadTarget();
    const plan = buildSyntheticStagingSmokePlan(hostedEnv(), approvedTargets());
    const requestImpl = vi.fn(
      (_options: Record<string, unknown>, callback: (response: PassThrough) => void) => {
        const request = new EventEmitter() as EventEmitter & {
          destroy: (error: Error) => void;
          end: () => void;
          setTimeout: (timeout: number, callback: () => void) => void;
        };
        request.destroy = (error) => request.emit("error", error);
        request.setTimeout = () => undefined;
        request.end = () => {
          const response = Object.assign(new PassThrough(), {
            statusCode: 200,
            statusMessage: "OK",
            headers: { "content-type": "application/json" }
          });
          callback(response);
          const interval = setInterval(() => response.write(" "), 5);
          response.once("close", () => clearInterval(interval));
        };
        return request;
      }
    );
    const fetchImpl = await createPinnedCaseProofFetch(plan, {
      lookupImpl: async () => [{ address: "1.1.1.1", family: 4 }],
      httpsRequestImpl: requestImpl as never,
      requestTimeoutMs: 25
    });
    const response = await fetchImpl(`${backendOrigin}/health`);

    await expect(response.text()).rejects.toThrow("hosted_request_timeout");
  });

  it("refuses private or unapproved targets before opening a transport", async () => {
    const { buildSyntheticStagingSmokePlan } = await loadSmoke();
    const { createPinnedCaseProofFetch } = await loadTarget();
    const approved = buildSyntheticStagingSmokePlan(hostedEnv(), approvedTargets());
    const unapproved = buildSyntheticStagingSmokePlan(hostedEnv(), approvedTargets([]));
    const privateLookup = vi.fn(async () => [{ address: "127.0.0.1", family: 4 }]);
    const unusedLookup = vi.fn(async () => [{ address: "8.8.8.8", family: 4 }]);

    await expect(
      createPinnedCaseProofFetch(approved, { lookupImpl: privateLookup })
    ).rejects.toThrow("unsafe_hosted_address");
    await expect(
      createPinnedCaseProofFetch(unapproved, { lookupImpl: unusedLookup })
    ).rejects.toThrow("unsafe_hosted_plan");
    expect(unusedLookup).not.toHaveBeenCalled();
  });

  it("builds Chromium DNS rules from the same public pinned target plan", async () => {
    const { buildSyntheticStagingSmokePlan } = await loadSmoke();
    const { buildPinnedChromiumHostResolverRules } = await loadTarget();
    const plan = buildSyntheticStagingSmokePlan(hostedEnv(), approvedTargets());
    const rules = await buildPinnedChromiumHostResolverRules(plan, {
      lookupImpl: async (hostname: string) => [
        { address: hostname.includes("-web.") ? "8.8.8.8" : "1.1.1.1", family: 4 }
      ]
    });

    expect(rules).toBe(
      "MAP caseproof-synthetic-staging-web.example.invalid 8.8.8.8, " +
        "MAP caseproof-synthetic-staging-api.example.invalid 1.1.1.1"
    );
  });
});
