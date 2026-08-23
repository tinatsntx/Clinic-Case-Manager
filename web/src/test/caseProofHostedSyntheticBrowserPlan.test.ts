import { describe, expect, it, vi } from "vitest";

type BrowserSmokeModule = {
  UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT: Record<string, unknown>;
  buildUnfamiliarEvaluatorEvidence: (
    observed: Record<string, unknown>
  ) => Record<string, unknown>;
  buildCaseProofBrowserSmokePlan: (
    env: Record<string, string>,
    approvedTargets?: { contractVersion: number; targets: Array<Record<string, string>> }
  ) => any;
  buildSafeBrowserClientFailure: (status: number, invalidBody?: boolean) => string;
  isExpectedBrowserClientResponseStatus: (status: number, url: string) => boolean;
  isExpectedDisabledImprovementResponseBody: (url: string, contentType: string, body: unknown) => boolean;
  runCaseProofBrowserSmoke: (
    env: Record<string, string>,
    browserType: unknown,
    options: Record<string, unknown>
  ) => Promise<any>;
  validateUnfamiliarEvaluatorEvidence: (
    evidence: Record<string, unknown>
  ) => { ok: boolean; failures: readonly string[] };
};

async function loadBrowserSmoke(): Promise<BrowserSmokeModule> {
  // The production browser runner is plain Node ESM and intentionally has no web bundle types.
  // @ts-expect-error importing the Node-only rehearsal module for contract tests
  return import("../../scripts/caseproof-synthetic-staging-browser-smoke.mjs") as Promise<BrowserSmokeModule>;
}

const environmentLabel = "caseproof-synthetic-staging";
const webOrigin = "https://caseproof-synthetic-staging-web.example.invalid";
const backendOrigin = "https://caseproof-synthetic-staging-api.example.invalid";
const tokenBundlePath = "/home/runner/.caseproof-hosted-credentials/oidc-token-bundle-test.json";
const hostedTokenBundle = {
  ok: true,
  failures: [],
  expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  expiresAtMs: Date.now() + 60 * 60 * 1000,
  tokens: {
    viewer: "external-viewer-access-token-value",
    ownerOperator: "external-owner-operator-access-token-value",
    participantOperator: "external-participant-operator-access-token-value",
    admin: "external-admin-access-token-value"
  }
};

function hostedEnv() {
  return {
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
    CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
    SMOKE_WEB_URL: webOrigin,
    SMOKE_BACKEND_URL: backendOrigin,
    CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: tokenBundlePath
  };
}

function approvedTargets() {
  return {
    contractVersion: 1,
    targets: [{ environmentLabel, webOrigin, backendOrigin }]
  };
}

describe("CaseProof hosted synthetic browser plan", () => {
  it("keeps browser client-failure diagnostics free of route and identifier data", async () => {
    const { buildSafeBrowserClientFailure } = await loadBrowserSmoke();

    expect(buildSafeBrowserClientFailure(404)).toBe("404 unexpected-response");
    expect(buildSafeBrowserClientFailure(409, true)).toBe("409 invalid-body");
    expect(buildSafeBrowserClientFailure(Number.NaN)).toBe("unknown-status unexpected-response");
    expect(buildSafeBrowserClientFailure(399)).toBe("unknown-status unexpected-response");
  });

  it("accepts only the known fail-closed improvement responses", async () => {
    const { isExpectedBrowserClientResponseStatus, isExpectedDisabledImprovementResponseBody } = await loadBrowserSmoke();

    expect(isExpectedBrowserClientResponseStatus(404, `${backendOrigin}/v1/improvement/summary`)).toBe(true);
    expect(isExpectedBrowserClientResponseStatus(404, `${backendOrigin}/v1/improvement/config`)).toBe(true);
    expect(isExpectedBrowserClientResponseStatus(500, `${backendOrigin}/v1/improvement/summary`)).toBe(false);
    expect(isExpectedBrowserClientResponseStatus(404, `${backendOrigin}/v1/improvement/unknown`)).toBe(false);
    expect(isExpectedBrowserClientResponseStatus(404, `${backendOrigin}/v1/improvement/summary?unexpected=1`)).toBe(false);
    expect(isExpectedDisabledImprovementResponseBody(
      `${backendOrigin}/v1/improvement/summary`,
      "application/json; charset=utf-8",
      { error: "not_found" }
    )).toBe(true);
    expect(isExpectedDisabledImprovementResponseBody(
      `${backendOrigin}/v1/improvement/summary`,
      "text/html",
      { error: "not_found" }
    )).toBe(false);
    expect(isExpectedDisabledImprovementResponseBody(
      `${backendOrigin}/v1/improvement/config`,
      "application/json",
      { error: "not_found", detail: "unexpected" }
    )).toBe(false);
  });

  it("uses the full existing browser journey only for the exact approved pair", async () => {
    const { buildCaseProofBrowserSmokePlan } = await loadBrowserSmoke();
    const accepted = buildCaseProofBrowserSmokePlan(hostedEnv(), approvedTargets());
    const unapproved = buildCaseProofBrowserSmokePlan(hostedEnv());

    expect(accepted.ok).toBe(true);
    expect(accepted.mode).toBe("hosted_synthetic");
    expect(accepted.allowedOrigins).toEqual([webOrigin, backendOrigin]);
    expect(accepted.checks).toContain(
      "scripted unfamiliar-evaluator proxy completes the visible invite-to-readout journey at 320px"
    );
    expect(accepted.checks).toContain("exact synthetic lifecycle mutation allowlist and one-time claim privacy");
    expect(unapproved.ok).toBe(false);
    expect(unapproved.failures).toContainEqual({
      name: "CASEPROOF_SYNTHETIC_STAGING_APPROVED_TARGETS"
    });
  });

  it("fails closed unless unfamiliar-evaluator evidence proves the exact visible journey", async () => {
    const {
      UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT: contract,
      buildUnfamiliarEvaluatorEvidence,
      validateUnfamiliarEvaluatorEvidence
    } = await loadBrowserSmoke();
    const valid = JSON.parse(JSON.stringify(contract)) as Record<string, unknown>;

    expect(contract).toEqual({
      contractVersion: 1,
      evidenceMode: "scripted_browser_proxy",
      independentHumanCompletion: false,
      evaluatorProfile: "fresh_synthetic_participant",
      entryPrerequisite: "owner_provided_one_time_code",
      guidanceSource: "visible_in_app_only",
      viewport: "320x740",
      completedStages: ["Invite / Join", "Setup", "Review", "Report-Back", "Readout"],
      guidanceCheckpoints: [
        "join_path_selected",
        "workspace_joined",
        "setup_guidance_completed",
        "packet_review_completed",
        "handoff_rehearsal_completed",
        "report_back_completed",
        "self_guided_evaluation_completed",
        "terminal_readout_opened"
      ],
      mutationCounts: {
        "POST /synthetic-oidc/token": 1,
        "POST /v1/caseproof/synthetic-trial-invitations/accept": 1,
        "PUT /v1/caseproof/synthetic-trial-workspace/onboarding-progress": 4,
        "PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId": 15,
        "PUT /v1/caseproof/synthetic-trial-workspace/missing-information-resolution/:summaryId": 1,
        "PUT /v1/caseproof/synthetic-trial-workspace/production-hold-choice/:summaryId": 1,
        "PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId": 6,
        "PUT /v1/caseproof/synthetic-trial-workspace/report-back": 1,
        "PUT /v1/caseproof/synthetic-trial-workspace/evaluation-receipt": 1
      },
      mutationSequence: [
        "POST /synthetic-oidc/token",
        "POST /v1/caseproof/synthetic-trial-invitations/accept",
        ...Array(4).fill("PUT /v1/caseproof/synthetic-trial-workspace/onboarding-progress"),
        ...Array(3).fill("PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId"),
        "PUT /v1/caseproof/synthetic-trial-workspace/missing-information-resolution/:summaryId",
        "PUT /v1/caseproof/synthetic-trial-workspace/production-hold-choice/:summaryId",
        ...Array(12).fill("PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId"),
        ...Array(6).fill("PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId"),
        "PUT /v1/caseproof/synthetic-trial-workspace/report-back",
        "PUT /v1/caseproof/synthetic-trial-workspace/evaluation-receipt"
      ]
    });
    expect(buildUnfamiliarEvaluatorEvidence({
      evaluatorProfile: valid.evaluatorProfile,
      entryPrerequisite: valid.entryPrerequisite,
      viewport: valid.viewport,
      completedStages: valid.completedStages,
      guidanceCheckpoints: valid.guidanceCheckpoints,
      mutationSequence: valid.mutationSequence
    })).toEqual(valid);
    expect(validateUnfamiliarEvaluatorEvidence(valid)).toEqual({ ok: true, failures: [] });
    expect(validateUnfamiliarEvaluatorEvidence({
      ...valid,
      guidanceSource: "external_narration"
    })).toEqual({ ok: false, failures: ["guidance_source"] });
    expect(validateUnfamiliarEvaluatorEvidence({
      ...valid,
      completedStages: ["Invite / Join", "Setup", "Readout"]
    })).toEqual({ ok: false, failures: ["completed_stages"] });
    expect(validateUnfamiliarEvaluatorEvidence({
      ...valid,
      mutationCounts: {
        ...(valid.mutationCounts as Record<string, number>),
        "POST /v1/caseproof/hidden-shortcut": 1
      }
    })).toEqual({ ok: false, failures: ["mutation_counts"] });
    expect(validateUnfamiliarEvaluatorEvidence({
      ...valid,
      mutationSequence: [...(valid.mutationSequence as string[])].reverse()
    })).toEqual({ ok: false, failures: ["mutation_sequence"] });
    expect(validateUnfamiliarEvaluatorEvidence({
      ...valid,
      entryPrerequisite: "CPTRIAL-ABCDEFGHJKLMNPQRSTUVWXYZ"
    })).toEqual({
      ok: false,
      failures: ["entry_prerequisite", "privacy_boundary"]
    });
    for (const [label, unsafeEvidence, expectedFailures] of [
      [
        "URL",
        { ...valid, unexpected: "https://synthetic.invalid/private" },
        ["evidence_shape", "privacy_boundary"]
      ],
      [
        "UUID",
        { ...valid, unexpected: "123e4567-e89b-42d3-a456-426614174000" },
        ["evidence_shape", "privacy_boundary"]
      ],
      [
        "scope key",
        { ...valid, workspaceId: "redacted" },
        ["evidence_shape", "privacy_boundary"]
      ],
      [
        "token marker",
        { ...valid, unexpected: "access_token" },
        ["evidence_shape", "privacy_boundary"]
      ],
      [
        "timestamp",
        { ...valid, recordedAt: "2026-07-14T00:00:00Z" },
        ["evidence_shape"]
      ],
      [
        "response body",
        { ...valid, responseBody: { ok: true } },
        ["evidence_shape"]
      ]
    ] as const) {
      expect(validateUnfamiliarEvaluatorEvidence(unsafeEvidence), label).toEqual({
        ok: false,
        failures: expectedFailures
      });
    }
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
      hostedTokenBundle,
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
