import { describe, expect, it, vi } from "vitest";

type BrowserSmokeModule = {
  buildCaseProofBrowserSmokePlan: (
    env: Record<string, string>,
    approvedTargets?: { contractVersion: number; targets: Array<Record<string, string>> }
  ) => any;
  runCaseProofBrowserSmoke: (
    env: Record<string, string>,
    browserType: unknown,
    options: Record<string, unknown>
  ) => Promise<any>;
};

async function loadBrowserSmoke(): Promise<BrowserSmokeModule> {
  // The production browser runner is plain Node ESM and intentionally has no web bundle types.
  // @ts-expect-error importing the Node-only rehearsal module for contract tests
  return import("../../scripts/caseproof-synthetic-staging-browser-smoke.mjs") as Promise<BrowserSmokeModule>;
}

const environmentLabel = "caseproof-synthetic-staging";
const webOrigin = "https://caseproof-synthetic-staging-web.example.invalid";
const backendOrigin = "https://caseproof-synthetic-staging-api.example.invalid";

function hostedEnv() {
  return {
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
    CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
    SMOKE_WEB_URL: webOrigin,
    SMOKE_BACKEND_URL: backendOrigin,
    SMOKE_OIDC_ISSUER: `${backendOrigin}/synthetic-oidc`,
    SMOKE_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
    SMOKE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api"
  };
}

function approvedTargets() {
  return {
    contractVersion: 1,
    targets: [{ environmentLabel, webOrigin, backendOrigin }]
  };
}

describe("CaseProof hosted synthetic browser plan", () => {
  it("uses the full existing browser journey only for the exact approved pair", async () => {
    const { buildCaseProofBrowserSmokePlan } = await loadBrowserSmoke();
    const accepted = buildCaseProofBrowserSmokePlan(hostedEnv(), approvedTargets());
    const unapproved = buildCaseProofBrowserSmokePlan(hostedEnv());

    expect(accepted.ok).toBe(true);
    expect(accepted.mode).toBe("hosted_synthetic");
    expect(accepted.allowedOrigins).toEqual([webOrigin, backendOrigin]);
    expect(accepted.checks).toContain("distinct synthetic operator participant join and full persisted trial at 320px");
    expect(accepted.checks).toContain("exact synthetic lifecycle mutation allowlist and one-time claim privacy");
    expect(unapproved.ok).toBe(false);
    expect(unapproved.failures).toContainEqual({
      name: "CASEPROOF_SYNTHETIC_STAGING_APPROVED_TARGETS"
    });
  });

  it("does not launch Chromium for an unapproved target", async () => {
    const { runCaseProofBrowserSmoke } = await loadBrowserSmoke();
    const launch = vi.fn();
    const result = await runCaseProofBrowserSmoke(hostedEnv(), { launch } as never, {
      approvedTargets: { contractVersion: 1, targets: [] }
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("CASEPROOF_SYNTHETIC_STAGING_APPROVED_TARGETS");
    expect(launch).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(webOrigin);
    expect(JSON.stringify(result)).not.toContain(backendOrigin);
  });

  it("refuses a private DNS answer before Chromium launch", async () => {
    const { runCaseProofBrowserSmoke } = await loadBrowserSmoke();
    const launch = vi.fn();
    const result = await runCaseProofBrowserSmoke(hostedEnv(), { launch } as never, {
      approvedTargets: approvedTargets(),
      resolver: {
        lookupImpl: async () => [{ address: "127.0.0.1", family: 4 }]
      }
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual([
      "browser rehearsal did not complete at hosted target DNS pinning",
      "browser checkpoint failed"
    ]);
    expect(launch).not.toHaveBeenCalled();
  });
});
