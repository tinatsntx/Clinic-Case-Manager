import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

type BrowserModule = {
  HOSTED_HUMAN_TRIAL_CONTRACT: Record<string, unknown>;
  buildHostedHumanTrialBrowserPlan: (
    env?: Record<string, string | undefined>,
    argv?: string[],
    approvedTargets?: Record<string, unknown>,
    verifyParent?: () => boolean
  ) => any;
  hasValidHostedHumanTrialParent: (
    env?: Record<string, string | undefined>,
    actualParentPid?: number,
    readLock?: (path: string, encoding: string) => string
  ) => boolean;
  runHostedHumanTrialBrowser: (
    env?: Record<string, string | undefined>,
    argv?: string[],
    browserType?: { launch: (...args: any[]) => Promise<any> },
    options?: Record<string, unknown>
  ) => Promise<any>;
  formatHostedHumanTrialBrowserResult: (result: any) => string;
  buildObservedTrialAttestationHtml: () => string;
  collectObservedTrialAttestation: (
    context: { newPage: () => Promise<any> },
    options?: Record<string, unknown>
  ) => Promise<boolean>;
  assertHostedTrialActorSeparation: (
    ownerActorId: unknown,
    refreshedOwnerActorId: unknown,
    participantActorId: unknown
  ) => void;
  prepareParticipantHandoffWithActorGuard: (input: Record<string, unknown>) => Promise<unknown>;
};

const environmentLabel = "caseproof-synthetic-staging-beta";
const webOrigin = "https://caseproof-synthetic-staging-web.example.com";
const backendOrigin = "https://caseproof-synthetic-staging-backend.example.com";
const windowExpiresAt = "2026-07-15T15:00:00.000Z";
const hostedTokenBundle = {
  ok: true,
  failures: [],
  expiresAtMs: Date.now() + 60 * 60 * 1000,
  tokens: {
    viewer: "external-viewer-access-token-value",
    ownerOperator: "external-owner-operator-access-token-value",
    participantOperator: "external-participant-operator-access-token-value",
    admin: "external-admin-access-token-value"
  }
};

async function loadBrowser(): Promise<BrowserModule> {
  // @ts-expect-error importing the Node-only hosted browser runner for contract tests
  return import("../../scripts/caseproof-hosted-human-trial.mjs") as Promise<BrowserModule>;
}

it("refreshes the hosted owner in a fresh guarded tab without navigating the old tab to the provider", async () => {
  // @ts-expect-error importing the Node-only browser runner for the refresh regression test
  const { refreshOwnerSession } = await import("../../scripts/caseproof-local-human-trial.mjs");
  const waitFor = vi.fn().mockResolvedValue(undefined);
  const freshPage = {
    getByRole: vi.fn().mockReturnValue({ waitFor }),
    setDefaultTimeout: vi.fn(),
    setDefaultNavigationTimeout: vi.fn(),
    close: vi.fn().mockResolvedValue(undefined)
  };
  const guardedContext = { newPage: vi.fn().mockResolvedValue(freshPage) };
  const oldPage = {
    context: () => guardedContext,
    close: vi.fn().mockResolvedValue(undefined),
    getByRole: vi.fn(() => { throw new Error("Old page should not initiate sign-out"); }),
    waitForResponse: vi.fn()
  };
  const authenticatePage = vi.fn().mockResolvedValue("fictional-owner");
  await expect(refreshOwnerSession(oldPage, webOrigin, backendOrigin, windowExpiresAt, authenticatePage))
    .resolves.toEqual({ page: freshPage, actorId: "fictional-owner" });

  expect(guardedContext.newPage).toHaveBeenCalledOnce();
  expect(authenticatePage).toHaveBeenCalledExactlyOnceWith(freshPage, "operator", undefined);
  expect(freshPage.getByRole).toHaveBeenCalledWith("button", { name: "CaseProof", exact: true });
  expect(waitFor).toHaveBeenCalledWith(expect.objectContaining({ state: "visible" }));
  expect(oldPage.close).toHaveBeenCalledAfter(waitFor);
  expect(oldPage.waitForResponse).not.toHaveBeenCalled();
});

function safeEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    NODE_ENV: "staging",
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
    CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
    CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: windowExpiresAt,
    SMOKE_WEB_URL: webOrigin,
    SMOKE_BACKEND_URL: backendOrigin,
    CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH:
      "/home/runner/.caseproof-hosted-credentials/oidc-token-bundle-test.json",
    ...overrides
  };
}

function approvedTargets() {
  return {
    contractVersion: 1,
    targets: [{ environmentLabel, webOrigin, backendOrigin }]
  };
}

describe("CaseProof hosted observer-assisted human-trial browser", () => {
  it("publishes a synthetic-only human-controlled handoff contract", async () => {
    const { HOSTED_HUMAN_TRIAL_CONTRACT } = await loadBrowser();

    expect(HOSTED_HUMAN_TRIAL_CONTRACT).toEqual({
      contractVersion: 2,
      sessionMode: "observer_assisted_hosted_synthetic_trial",
      dataBoundary: "synthetic_only",
      participantStart: "manual_code_prefilled_not_submitted",
      guidanceSource: "visible_in_app_only",
      runnerPosture: "approved_fixed_egress_interactive_workstation",
      externalDelivery: "none",
      observerAttestation: "fixed_choice_required_after_evaluation_receipt",
      independentHumanCompletion: false
    });
  });

  it("renders and requires a fixed, free-text-free observer confirmation", async () => {
    const {
      buildObservedTrialAttestationHtml,
      collectObservedTrialAttestation
    } = await loadBrowser();
    const html = buildObservedTrialAttestationHtml();
    expect(html.match(/<input type="checkbox"/gu)).toHaveLength(4);
    expect(html).toContain("Confirm observed trial");
    expect(html).toContain("no PHI or real patient identifier");
    expect(html).not.toMatch(/<textarea|type="text"|https?:\/\//iu);

    const confirmedPage = {
      setDefaultTimeout: vi.fn(),
      setContent: vi.fn(async () => undefined),
      bringToFront: vi.fn(async () => undefined),
      waitForFunction: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined)
    };
    await expect(
      collectObservedTrialAttestation(
        { newPage: vi.fn(async () => confirmedPage) },
        { timeoutMs: 100 }
      )
    ).resolves.toBe(true);
    expect(confirmedPage.setContent).toHaveBeenCalledWith(
      expect.stringContaining("caseproofObserverAttestation"),
      { waitUntil: "domcontentloaded" }
    );

    const rejectedPage = {
      ...confirmedPage,
      waitForFunction: vi.fn(async () => {
        throw new Error("closed");
      }),
      close: vi.fn(async () => undefined)
    };
    await expect(
      collectObservedTrialAttestation(
        { newPage: vi.fn(async () => rejectedPage) },
        { timeoutMs: 100 }
      )
    ).resolves.toBe(false);
    expect(rejectedPage.close).toHaveBeenCalled();
  });

  it("accepts only the exact hosted target, modes, parent, and quiet browser posture", async () => {
    const { buildHostedHumanTrialBrowserPlan } = await loadBrowser();
    const verifiedParent = () => true;
    const run = buildHostedHumanTrialBrowserPlan(
      safeEnv(),
      ["--run"],
      approvedTargets(),
      verifiedParent
    );

    expect(run).toMatchObject({
      ok: true,
      mode: "--run",
      headless: false,
      webOrigin,
      backendOrigin,
      hostedTrialWindowExpiresAt: windowExpiresAt
    });
    expect(run.checks).toContain("approved hosted synthetic target and pinned public DNS");
    expect(
      buildHostedHumanTrialBrowserPlan(
        safeEnv({ CASEPROOF_SYNTHETIC_STAGING_PROFILE: "exact_local" }),
        ["--run"],
        approvedTargets(),
        verifiedParent
      ).failures
    ).toContainEqual({ name: "HOSTED_HUMAN_TRIAL_APPROVED_TARGET_ONLY" });
    expect(
      buildHostedHumanTrialBrowserPlan(
        safeEnv({ PWDEBUG: "1" }),
        ["--run"],
        approvedTargets(),
        verifiedParent
      ).failures
    ).toContainEqual({ name: "HOSTED_HUMAN_TRIAL_DEBUG_OUTPUT" });
    expect(
      buildHostedHumanTrialBrowserPlan(
        safeEnv(),
        ["--run"],
        approvedTargets(),
        () => false
      ).failures
    ).toContainEqual({ name: "HOSTED_HUMAN_TRIAL_PARENT_ATTESTATION" });
    expect(
      buildHostedHumanTrialBrowserPlan(
        safeEnv({ CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: "not-a-date" }),
        ["--run"],
        approvedTargets(),
        verifiedParent
      ).failures
    ).toContainEqual({ name: "HOSTED_HUMAN_TRIAL_WINDOW_BINDING" });
  });

  it("requires a live nonce and parent PID bound to the hosted session lock", async () => {
    const { hasValidHostedHumanTrialParent } = await loadBrowser();
    const nonce = "d".repeat(64);
    const env = safeEnv({
      CASEPROOF_HOSTED_TRIAL_SESSION_NONCE: nonce,
      CASEPROOF_HOSTED_TRIAL_PARENT_PID: "2468"
    });
    const record = JSON.stringify({ version: 1, pid: 2468, nonce });

    expect(hasValidHostedHumanTrialParent(env, 2468, () => record)).toBe(true);
    expect(hasValidHostedHumanTrialParent(env, 8642, () => record)).toBe(false);
    expect(
      hasValidHostedHumanTrialParent(env, 2468, () =>
        JSON.stringify({ version: 1, pid: 2468, nonce: "e".repeat(64) })
      )
    ).toBe(false);
  });

  it("does not launch a browser for rejected admission or DNS pinning", async () => {
    const { runHostedHumanTrialBrowser } = await loadBrowser();
    const launch = vi.fn();

    const rejected = await runHostedHumanTrialBrowser(
      safeEnv({ DEBUG: "pw:api" }),
      ["--run"],
      { launch } as any,
      { approvedTargets: approvedTargets(), verifyParent: () => true }
    );
    expect(rejected).toMatchObject({ ok: false, status: "blocked" });
    expect(launch).not.toHaveBeenCalled();

    const unpinned = await runHostedHumanTrialBrowser(
      safeEnv(),
      ["--run"],
      { launch } as any,
      {
        approvedTargets: approvedTargets(),
        verifyParent: () => true,
        hostedTokenBundle,
        resolver: {
          lookupImpl: async () => [{ address: "127.0.0.1", family: 4 }]
        }
      }
    );
    expect(unpinned).toMatchObject({
      ok: false,
      status: "blocked",
      failures: ["HOSTED_HUMAN_TRIAL_DNS_PINNING"]
    });
    expect(launch).not.toHaveBeenCalled();
  });

  it("wires the admitted hosted journey to the required observer attestation", async () => {
    const { runHostedHumanTrialBrowser } = await loadBrowser();
    const runObserver = vi.fn(
      async (_plan: unknown, _browserType: unknown, _options: unknown) => ({
        ok: true,
        status: "observed_completed",
        checks: [],
        failures: []
      })
    );

    await expect(
      runHostedHumanTrialBrowser(
        safeEnv(),
        ["--run"],
        { launch: vi.fn() } as any,
        {
          approvedTargets: approvedTargets(),
          verifyParent: () => true,
          hostedTokenBundle,
          resolver: {
            lookupImpl: async () => [{ address: "1.1.1.1", family: 4 }]
          },
          runObserverAssistedHumanTrialBrowser: runObserver
        }
      )
    ).resolves.toMatchObject({
      ok: true,
      status: "observed_completed"
    });
    expect(runObserver).toHaveBeenCalledOnce();
    expect(runObserver.mock.calls[0]?.[2]).toMatchObject({
      preserveCompletedWorkspace: true,
      deferOwnerCleanup: true,
      requireObservedTrialAttestation: true,
      requireDistinctAuthenticatedActors: true
    });
  });

  it("fails closed unless refresh preserves the owner and the participant is distinct", async () => {
    const { assertHostedTrialActorSeparation, prepareParticipantHandoffWithActorGuard } =
      await loadBrowser();

    expect(() => assertHostedTrialActorSeparation("owner-1", "owner-1", "participant-1")).not.toThrow();
    expect(() => assertHostedTrialActorSeparation("owner-1", "owner-2", "participant-1")).toThrow(
      "hosted_owner_actor_changed_after_refresh"
    );
    expect(() => assertHostedTrialActorSeparation("owner-1", "owner-1", "owner-1")).toThrow(
      "hosted_participant_must_be_distinct"
    );

    const prepare = vi.fn(async () => "prepared");
    await expect(prepareParticipantHandoffWithActorGuard({
      requireDistinctAuthenticatedActors: true,
      ownerActorId: "owner-1",
      refreshedOwnerActorId: "owner-1",
      participantActorId: "owner-1",
      prepare
    })).rejects.toThrow("hosted_participant_must_be_distinct");
    expect(prepare).not.toHaveBeenCalled();

    await expect(prepareParticipantHandoffWithActorGuard({
      requireDistinctAuthenticatedActors: true,
      ownerActorId: "owner-1",
      refreshedOwnerActorId: "owner-1",
      participantActorId: "participant-1",
      prepare
    })).resolves.toBe("prepared");
    expect(prepare).toHaveBeenCalledOnce();
  });

  it("keeps the headed handoff UI-driven, target-pinned, and artifact-free", () => {
    const hostedSource = readFileSync(
      resolve(process.cwd(), "scripts/caseproof-hosted-human-trial.mjs"),
      "utf8"
    );
    const sharedSource = readFileSync(
      resolve(process.cwd(), "scripts/caseproof-local-human-trial.mjs"),
      "utf8"
    );

    expect(hostedSource).toContain("buildPinnedChromiumHostResolverRules");
    expect(hostedSource).toContain('"--no-proxy-server"');
    expect(hostedSource).toContain("deferOwnerCleanup: true");
    expect(hostedSource).toContain("requireObservedTrialAttestation: true");
    expect(hostedSource).not.toContain("--cleanup-owner-workspace");
    expect(hostedSource).not.toContain("finalizeLocalTrialOwnerWorkspace");
    expect(hostedSource).not.toContain("cleanupOwnerWorkspace");
    expect(sharedSource).toContain("hosted_trial_window_binding_mismatch");
    expect(sharedSource).toContain("participant_browser_close_unverified");
    expect(sharedSource).toContain("PARTICIPANT_HANDOFF_MUTATIONS");
    expect(hostedSource).toContain("runObserverAssistedHumanTrialBrowser");
    expect(hostedSource).toContain("headless: plan.headless");
    expect(sharedSource).toContain("manual claim code prefilled without submission");
    expect(sharedSource).toContain("participant_request_guard_blocked");
    expect(sharedSource).toContain("observer_attestation_not_confirmed");
    expect(sharedSource).toContain(
      "observerBrowser = await browserType.launch(observerLaunchOptions)"
    );
    expect(sharedSource).not.toContain(
      "collectObserverAttestation(participantContext)"
    );
    expect(`${hostedSource}\n${sharedSource}`).not.toMatch(
      /\.screenshot\s*\(|\.tracing\b|recordVideo|page\.request|context\.request/iu
    );
  });

  it("formats fixed output without targets, codes, tokens, or completion overclaim", async () => {
    const { formatHostedHumanTrialBrowserResult } = await loadBrowser();
    const output = formatHostedHumanTrialBrowserResult({
      ok: true,
      status: "completed",
      checks: ["independent human completion remains not proven by automation"],
      failures: []
    });

    expect(output).toContain("not proven by automation");
    expect(output).not.toMatch(/https?:\/\/|CPTRIAL-|access[_ -]?token|identity[_ -]?token/iu);
  });
});
