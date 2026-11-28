import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

type BrowserModule = {
  LOCAL_HUMAN_TRIAL_BACKEND_READ_CONTRACT: readonly string[];
  LOCAL_HUMAN_TRIAL_CONTRACT: Record<string, unknown>;
  LOCAL_HUMAN_TRIAL_PARTICIPANT_MUTATION_CONTRACT: {
    preparation: readonly string[];
    journey: readonly string[];
    dynamicJourney: readonly string[];
  };
  buildLocalHumanTrialBrowserPlan: (
    env?: Record<string, string | undefined>,
    argv?: string[],
    verifyParent?: (env?: Record<string, string | undefined>) => boolean
  ) => any;
  hasValidLocalHumanTrialParent: (
    env?: Record<string, string | undefined>,
    actualParentPid?: number,
    readLock?: (path: string, encoding: string) => string
  ) => boolean;
  requestGuardsClean: (
    ...guards: Array<{ blockedRequests: number; blockedMutations: number } | undefined>
  ) => boolean;
  finalizeLocalTrialOwnerWorkspace: (
    state: {
      ownerPage: unknown;
      workspacePrepared: boolean;
      workspacePreserved: boolean;
      cleanupVerified: boolean;
    },
    cleanup?: (page: unknown) => Promise<void>
  ) => Promise<boolean>;
  formatLocalHumanTrialBrowserResult: (result: any) => string;
  runLocalHumanTrialBrowser: (
    env?: Record<string, string | undefined>,
    argv?: string[],
    browserType?: { launch: (...args: any[]) => Promise<any> }
  ) => Promise<any>;
};

async function loadBrowserModule(): Promise<BrowserModule> {
  // The browser runner is plain Node ESM and intentionally has no web bundle types.
  // @ts-expect-error importing the Node-only local trial runner for contract tests
  return import("../../scripts/caseproof-local-human-trial.mjs") as Promise<BrowserModule>;
}

function safeEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging",
    SMOKE_WEB_URL: "http://localhost:5174",
    SMOKE_BACKEND_URL: "http://localhost:8789",
    SMOKE_OIDC_ISSUER: "http://localhost:8789/synthetic-oidc",
    SMOKE_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
    SMOKE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
    ...overrides
  };
}

describe("CaseProof local human-trial browser handoff", () => {
  it("publishes the exact observer-assisted synthetic contract", async () => {
    const { LOCAL_HUMAN_TRIAL_CONTRACT } = await loadBrowserModule();

    expect(LOCAL_HUMAN_TRIAL_CONTRACT).toEqual({
      contractVersion: 1,
      sessionMode: "observer_assisted_local_trial",
      dataBoundary: "synthetic_only",
      participantStart: "manual_code_prefilled_not_submitted",
      guidanceSource: "visible_in_app_only",
      externalDelivery: "none",
      independentHumanCompletion: false
    });
  });

  it("permits only the exact synthetic participant journey mutations", async () => {
    const { LOCAL_HUMAN_TRIAL_PARTICIPANT_MUTATION_CONTRACT: contract } = await loadBrowserModule();

    expect(contract).toEqual({
      preparation: [
        "POST /synthetic-oidc/token",
        "DELETE /v1/caseproof/synthetic-trial-workspace"
      ],
      journey: [
        "POST /v1/caseproof/synthetic-trial-invitations/accept",
        "PUT /v1/caseproof/synthetic-trial-workspace/onboarding-progress",
        "PUT /v1/caseproof/synthetic-trial-workspace/report-back",
        "PUT /v1/caseproof/synthetic-trial-workspace/evaluation-receipt"
      ],
      dynamicJourney: [
        "PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId",
        "PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId"
      ]
    });
    expect(contract.journey).not.toContain("DELETE /v1/caseproof/synthetic-trial-workspace");
    expect(JSON.stringify(contract)).not.toMatch(/send|upload|storage|public|external|exchange|email|patient|ai/iu);
  });

  it("uses an explicit backend read allowlist with no patient, export, import, exchange, or AI route", async () => {
    const { LOCAL_HUMAN_TRIAL_BACKEND_READ_CONTRACT: reads } = await loadBrowserModule();

    expect(reads).toEqual([
      "/health",
      "/synthetic-oidc/.well-known/openid-configuration",
      "/synthetic-oidc/jwks",
      "/synthetic-oidc/authorize",
      "/synthetic-oidc/authorize/complete",
      "/synthetic-oidc/end-session",
      "/v1/me",
      "/v1/cdl-cases",
      "/v1/sync/iphone-dashboard",
      "/v1/sync/doctor-contacts",
      "/v1/settings/clinic",
      "/v1/caseproof/account-scopes",
      "/v1/caseproof/lab-directory",
      "/v1/internal/caseproof/runtime-posture",
      "/v1/caseproof/synthetic-trial-workspace",
      "/v1/caseproof/synthetic-trial-workspace/snapshot",
      "/v1/caseproof/synthetic-trial-workspace/invite-preview",
      "/v1/caseproof/synthetic-trial-workspace/invitation",
      "/v1/caseproof/synthetic-trial-workspace/case-summaries",
      "/v1/caseproof/synthetic-trial-workspace/lab-route",
      "/v1/caseproof/synthetic-trial-workspace/onboarding-progress",
      "/v1/caseproof/synthetic-trial-workspace/participant-report-back",
      "/v1/caseproof/synthetic-trial-workspace/report-back",
      "/v1/caseproof/synthetic-trial-workspace/evaluation-receipt",
      "/v1/caseproof/synthetic-trial-workspace/review-progress",
      "/v1/caseproof/synthetic-trial-workspace/handoff-rehearsals"
    ]);
    expect(reads.join("\n")).not.toMatch(/patients|exports|imports|external-exchange|\/v1\/ai\//iu);
  });

  it("accepts only the exact localhost modes and rejects browser-debug output", async () => {
    const { buildLocalHumanTrialBrowserPlan } = await loadBrowserModule();
    const parentVerified = () => true;
    const run = buildLocalHumanTrialBrowserPlan(safeEnv(), ["--run"], parentVerified);
    const verify = buildLocalHumanTrialBrowserPlan(
      safeEnv(),
      ["--verify-preparation"],
      parentVerified
    );
    const verifyAbort = buildLocalHumanTrialBrowserPlan(
      safeEnv(),
      ["--verify-abort-cleanup"],
      parentVerified
    );

    expect(run).toMatchObject({
      ok: true,
      mode: "--run",
      headless: false,
      webOrigin: "http://localhost:5174",
      backendOrigin: "http://localhost:8789"
    });
    expect(run.checks).toContain("synthetic session lifetime exceeds the complete evaluator window");
    expect(run.checks).toContain("owner-bound parent session attestation");
    expect(verify).toMatchObject({ ok: true, mode: "--verify-preparation", headless: true });
    expect(verifyAbort).toMatchObject({ ok: true, mode: "--verify-abort-cleanup", headless: true });
    expect(
      buildLocalHumanTrialBrowserPlan(
        safeEnv(),
        ["--cleanup-owner-workspace"],
        parentVerified
      )
    ).toMatchObject({ ok: true, mode: "--cleanup-owner-workspace", headless: true });
    expect(buildLocalHumanTrialBrowserPlan(safeEnv(), ["--publish"], parentVerified).ok).toBe(false);
    expect(buildLocalHumanTrialBrowserPlan(safeEnv({ DEBUG: "pw:api" }), ["--run"], parentVerified).failures).toContainEqual({
      name: "LOCAL_HUMAN_TRIAL_DEBUG_OUTPUT"
    });
    expect(buildLocalHumanTrialBrowserPlan(safeEnv({ PWDEBUG: "1" }), ["--run"], parentVerified).failures).toContainEqual({
      name: "LOCAL_HUMAN_TRIAL_DEBUG_OUTPUT"
    });
    expect(
      buildLocalHumanTrialBrowserPlan(
        safeEnv({
          SMOKE_WEB_URL: "http://127.0.0.1:5174",
          SMOKE_BACKEND_URL: "http://127.0.0.1:8789",
          SMOKE_OIDC_ISSUER: "http://127.0.0.1:8789/synthetic-oidc"
        }),
        ["--run"],
        parentVerified
      ).failures
    ).toContainEqual({ name: "LOCAL_HUMAN_TRIAL_EXACT_ORIGINS" });
    expect(
      buildLocalHumanTrialBrowserPlan(
        safeEnv({ CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic" }),
        ["--run"],
        parentVerified
      ).failures
    ).toContainEqual({ name: "LOCAL_HUMAN_TRIAL_LOOPBACK_ONLY" });
  });

  it("requires the live owner-bound parent lock before any browser can run", async () => {
    const { buildLocalHumanTrialBrowserPlan, hasValidLocalHumanTrialParent } =
      await loadBrowserModule();
    const nonce = "a".repeat(64);
    const env = safeEnv({
      CASEPROOF_LOCAL_TRIAL_SESSION_NONCE: nonce,
      CASEPROOF_LOCAL_TRIAL_PARENT_PID: "1234"
    });
    const record = JSON.stringify({ version: 1, pid: 1234, nonce });

    expect(hasValidLocalHumanTrialParent(env, 1234, () => record)).toBe(true);
    expect(hasValidLocalHumanTrialParent(env, 4321, () => record)).toBe(false);
    expect(
      hasValidLocalHumanTrialParent(env, 1234, () =>
        JSON.stringify({ version: 1, pid: 1234, nonce: "b".repeat(64) })
      )
    ).toBe(false);
    expect(buildLocalHumanTrialBrowserPlan(safeEnv(), ["--run"]).failures).toContainEqual({
      name: "LOCAL_HUMAN_TRIAL_PARENT_ATTESTATION"
    });
  });

  it("does not launch a browser for a rejected plan", async () => {
    const { runLocalHumanTrialBrowser } = await loadBrowserModule();
    const launch = vi.fn();

    const result = await runLocalHumanTrialBrowser(safeEnv({ DEBUG: "pw:api" }), ["--run"], { launch });

    expect(result).toMatchObject({ ok: false, status: "blocked" });
    expect(launch).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toMatch(/https?:\/\/|CPTRIAL-/u);
  });

  it("best-effort cleans prepared owner state on every non-preserved exit", async () => {
    const { finalizeLocalTrialOwnerWorkspace } = await loadBrowserModule();
    const ownerPage = { synthetic: true };
    const cleanup = vi.fn(async () => undefined);
    const state = {
      ownerPage,
      workspacePrepared: true,
      workspacePreserved: false,
      cleanupVerified: false
    };

    expect(await finalizeLocalTrialOwnerWorkspace(state, cleanup)).toBe(true);
    expect(cleanup).toHaveBeenCalledWith(ownerPage);
    expect(
      await finalizeLocalTrialOwnerWorkspace(state, vi.fn(async () => {
        throw new Error("cleanup failed");
      }))
    ).toBe(false);
    const preservedCleanup = vi.fn(async () => undefined);
    expect(
      await finalizeLocalTrialOwnerWorkspace(
        { ...state, workspacePreserved: true },
        preservedCleanup
      )
    ).toBe(true);
    expect(preservedCleanup).not.toHaveBeenCalled();
  });

  it("never attests cleanup after an owner or participant request-guard violation", async () => {
    const { requestGuardsClean } = await loadBrowserModule();

    expect(
      requestGuardsClean(
        { blockedRequests: 0, blockedMutations: 0 },
        { blockedRequests: 0, blockedMutations: 0 }
      )
    ).toBe(true);
    expect(requestGuardsClean({ blockedRequests: 1, blockedMutations: 0 })).toBe(false);
    expect(requestGuardsClean({ blockedRequests: 0, blockedMutations: 1 })).toBe(false);
  });

  it("keeps preparation UI-driven, lifetime-checked, minimized, and Join unsubmitted", async () => {
    const source = readFileSync(
      resolve(process.cwd(), "scripts/caseproof-local-human-trial.mjs"),
      "utf8"
    );
    const preparation = source.slice(
      source.indexOf("async function prepareParticipantHandoff"),
      source.indexOf("async function cleanupOwnerWorkspace")
    );

    expect(preparation).toContain(
      'await waitForEnabled(joinGroup.getByRole("button", { name: "Join workspace", exact: true }));'
    );
    expect(preparation).not.toContain(
      'joinGroup.getByRole("button", { name: "Join workspace", exact: true })).click'
    );
    expect(source).toContain("MINIMUM_SESSION_REMAINING_MS");
    expect(source).toContain("hasValidLocalHumanTrialParent");
    expect(source).toContain("CaseProof Reference must expose exactly six clinic-facing cards.");
    expect(source).toContain('"What makes a packet complete"');
    expect(source).toContain("refreshOwnerSession");
    expect(source.indexOf('stage.value = "owner_session_refresh"')).toBeLessThan(
      source.indexOf('stage.value = "participant_browser_launch"')
    );
    expect(source.indexOf("participantGuard.replaceMutationPolicy(")).toBeLessThan(
      source.indexOf("await prepareParticipantHandoffWithActorGuard({")
    );
    expect(source).toContain('"--cleanup-owner-workspace"');
    expect(source).toContain("owner_cleanup_request_guard_blocked");
    expect(source).toContain("request_guard_cleanup_unverified");
    expect(source).toContain(
      'caseProofView.getByRole("button", { name: "Reference", exact: true }).click()'
    );
    expect(source).not.toContain("localStorage: Object.values");
    expect(source).not.toContain("sessionStorage: Object.values");
    expect(source).not.toMatch(/\bfetch\s*\(|page\.request|context\.request|node:https?|\.screenshot\s*\(|\.tracing\b|recordVideo/iu);
  });

  it("formats only fixed output and never claims independent human proof", async () => {
    const { formatLocalHumanTrialBrowserResult } = await loadBrowserModule();
    const output = formatLocalHumanTrialBrowserResult({
      ok: true,
      status: "completed",
      checks: ["independent human completion remains not proven by automation"],
      failures: []
    });

    expect(output).toContain("not proven by automation");
    expect(output).not.toMatch(/https?:\/\/|CPTRIAL-|access[_ -]?token|identity[_ -]?token/iu);
  });
});
