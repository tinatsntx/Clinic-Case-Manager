import { describe, expect, it, vi } from "vitest";

type EvidenceModule =
  typeof import("../../scripts/caseproof-hosted-observed-trial-evidence.mjs");

const sha = "a".repeat(40);
const environmentLabel = "caseproof-synthetic-staging-beta";
const webOrigin = "https://caseproof-synthetic-staging-web.example.com";
const backendOrigin = "https://caseproof-synthetic-staging-backend.example.com";
const workspaceId = "123e4567-e89b-42d3-a456-426614174000";
const windowExpiresAt = "2026-07-23T20:00:00.000Z";
const recordedAt = "2026-07-23T19:15:00.000Z";

function loadEvidence(): Promise<EvidenceModule> {
  return import("../../scripts/caseproof-hosted-observed-trial-evidence.mjs");
}

function admittedEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED: "true",
    CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA: sha,
    CASEPROOF_HOSTED_MISSION: "observer_assisted_human_trial",
    CASEPROOF_HOSTED_OBSERVER_ATTESTATION_CONFIRMED: "true",
    CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: windowExpiresAt,
    CASEPROOF_HOSTED_OPERATIONS_WINDOW_EXPIRES_AT: windowExpiresAt,
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
    CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
    SMOKE_WEB_URL: webOrigin,
    SMOKE_BACKEND_URL: backendOrigin,
    CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH:
      "/home/runner/.caseproof-hosted-credentials/oidc-token-bundle-test.json",
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_JOB: "hosted-acceptance",
    GITHUB_REF: "refs/heads/main",
    GITHUB_REPOSITORY: "tinatsntx/Clinic-Case-Manager",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_RUN_ID: "30040000000",
    GITHUB_SHA: sha,
    ...overrides
  };
}

function approvedTargets() {
  return {
    contractVersion: 1,
    targets: [{ environmentLabel, webOrigin, backendOrigin }]
  };
}

function participantReportBack(overrides: Record<string, unknown> = {}) {
  return {
    workspaceId,
    participantStatus: "joined",
    stage: "readout",
    reportBack: {
      workspaceId,
      workflowClarity: "clear",
      packetEvidenceClarity: "needs_follow_up",
      missingInformationClarity: "clear",
      routeOwnerClarity: "clear",
      trialReadoutClarity: "clear",
      revision: 5
    },
    evaluationReceipt: {
      workspaceId,
      contractVersion: 1,
      receiptType: "synthetic_trial_evaluation",
      status: "recorded",
      evaluationVersion: 1,
      synthetic: true,
      sourceReportBackRevision: 5,
      recordedAt,
      approval: "not_granted",
      humanVerification: "not_proven",
      staging: "not_started",
      production: "closed",
      phi: "excluded"
    },
    observation: null,
    ...overrides
  };
}

function admissionEvidence(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: 1,
    status: "reviewed",
    environmentLabel,
    reviewedAt: "2026-07-23",
    operations: {
      monitorOwnerRole: "synthetic-monitor-owner",
      supportOwnerRole: "synthetic-support-owner",
      rollbackOwnerRole: "synthetic-rollback-owner",
      resumeAuthorityRole: "synthetic-resume-authority",
      evidenceOwnerRole: "synthetic-evidence-owner",
      ownerHeldEvidenceLabel: "caseproof-synthetic-ops-evidence-v1",
      supportEvidenceSha256: "b".repeat(64)
    },
    ...overrides
  };
}

describe("CaseProof hosted observed-trial evidence", () => {
  it("requires the exact observer mission, attestation, run, and secret isolation", async () => {
    const { hostedObservedTrialAuthorizationFailures } = await loadEvidence();

    expect(hostedObservedTrialAuthorizationFailures(admittedEnv())).toEqual([]);
    expect(
      hostedObservedTrialAuthorizationFailures(
        admittedEnv({
          CASEPROOF_HOSTED_MISSION: "automated_acceptance",
          CASEPROOF_HOSTED_OBSERVER_ATTESTATION_CONFIRMED: "false",
          CASEPROOF_HOSTED_OPERATIONS_WINDOW_EXPIRES_AT:
            "2026-07-23T19:45:00.000Z",
          GITHUB_RUN_ID: "not-a-run",
          GITHUB_RUN_ATTEMPT: "2",
          CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID: "must-not-reach-finalizer"
        })
      )
    ).toEqual(expect.arrayContaining([
      "CASEPROOF_HOSTED_OBSERVED_TRIAL_MISSION",
      "CASEPROOF_HOSTED_OBSERVER_ATTESTATION_CONFIRMED",
      "CASEPROOF_HOSTED_OPERATIONS_WINDOW_EXPIRES_AT",
      "CASEPROOF_HOSTED_OBSERVED_TRIAL_RUN_ID",
      "CASEPROOF_HOSTED_OBSERVED_TRIAL_FRESH_RUN",
      "CASEPROOF_HOSTED_ADMISSION_SECRET_ISOLATION"
    ]));
  });

  it("binds the exact participant receipt, fixed observer facts, operations evidence, and run", async () => {
    const {
      buildHostedObservedTrialEvidence,
      formatHostedObservedTrialEvidence
    } = await loadEvidence();
    const result = buildHostedObservedTrialEvidence({
      inputEnv: admittedEnv(),
      participantReportBack: participantReportBack(),
      admissionEvidence: admissionEvidence(),
      nowMs: Date.parse("2026-07-23T19:20:00.000Z")
    });
    const repeated = buildHostedObservedTrialEvidence({
      inputEnv: admittedEnv(),
      participantReportBack: participantReportBack(),
      admissionEvidence: admissionEvidence(),
      nowMs: Date.parse("2026-07-23T19:20:00.000Z")
    });

    expect(result).toEqual(repeated);
    expect(result).toMatchObject({
      ok: true,
      receiptSha256: expect.stringMatching(/^[a-f0-9]{64}$/u),
      operationsSha256: expect.stringMatching(/^[a-f0-9]{64}$/u),
      runSha256: expect.stringMatching(/^[a-f0-9]{64}$/u)
    });
    const output = formatHostedObservedTrialEvidence(result);
    expect(output.split("\n").filter(Boolean)).toHaveLength(5);
    expect(output).toContain("DECISION=READY");
    expect(output).not.toMatch(
      /123e4567|example\.com|participant|needs_follow_up|caseproof-synthetic-ops-evidence/iu
    );
  });

  it("fails closed on stale, ambiguous, expanded, or unassigned evidence", async () => {
    const { buildHostedObservedTrialEvidence } = await loadEvidence();
    const staleReceipt = participantReportBack();
    staleReceipt.evaluationReceipt.recordedAt = "2026-07-23T17:00:00.000Z";
    const stale = buildHostedObservedTrialEvidence({
      inputEnv: admittedEnv(),
      participantReportBack: staleReceipt,
      admissionEvidence: admissionEvidence(),
      nowMs: Date.parse("2026-07-23T19:20:00.000Z")
    });
    expect(stale).toMatchObject({
      ok: false,
      failures: ["OBSERVED_TRIAL_EVALUATION_RECEIPT"]
    });

    const expanded = participantReportBack({ identity: "must-not-be-accepted" });
    const internalObservation = participantReportBack({
      observation: { status: "recorded", observationScope: "facilitated_internal_synthetic" }
    });
    const unassigned = admissionEvidence();
    unassigned.operations.supportOwnerRole = "unassigned";
    const rejected = buildHostedObservedTrialEvidence({
      inputEnv: admittedEnv(),
      participantReportBack: expanded,
      admissionEvidence: unassigned,
      nowMs: Date.parse("2026-07-23T19:20:00.000Z")
    });
    expect(rejected).toMatchObject({
      ok: false,
      failures: [
        "OBSERVED_TRIAL_OPERATIONS_EVIDENCE",
        "OBSERVED_TRIAL_PARTICIPANT_STATE"
      ]
    });
    expect(
      buildHostedObservedTrialEvidence({
        inputEnv: admittedEnv(),
        participantReportBack: internalObservation,
        admissionEvidence: admissionEvidence(),
        nowMs: Date.parse("2026-07-23T19:20:00.000Z")
      })
    ).toMatchObject({ ok: false, failures: ["OBSERVED_TRIAL_PARTICIPANT_STATE"] });
  });

  it("reads only the owner-visible minimized receipt and emits fixed metadata", async () => {
    const { main } = await loadEvidence();
    const fetchImpl = vi.fn(async (input: URL | RequestInfo, _init: RequestInit = {}) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe(
        "/v1/caseproof/synthetic-trial-workspace/participant-report-back"
      );
      return Response.json(participantReportBack());
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      await expect(
        main(admittedEnv(), fetchImpl, approvedTargets(), {
          verifyWorkflowAttestation: vi.fn(async () => ({ ok: true })),
          acquireToken: vi.fn(async () => "test-token"),
          admissionEvidence: admissionEvidence(),
          nowMs: Date.parse("2026-07-23T19:20:00.000Z")
        })
      ).resolves.toBe(0);
      expect(fetchImpl).toHaveBeenCalledOnce();
      const headers = new Headers(fetchImpl.mock.calls[0]?.[1]?.headers);
      expect(headers.get("Authorization")).toBe("Bearer test-token");
      expect(String(output.mock.calls.at(-1)?.[0])).toMatch(
        /^CASEPROOF_HOSTED_OBSERVED_TRIAL_EVIDENCE\nDECISION=READY\nRUN_SHA256=[a-f0-9]{64}\nRECEIPT_SHA256=[a-f0-9]{64}\nOPERATIONS_SHA256=[a-f0-9]{64}\n$/u
      );
    } finally {
      output.mockRestore();
    }
  });

  it("never reads the target when workflow attestation fails", async () => {
    const { main } = await loadEvidence();
    const fetchImpl = vi.fn();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      await expect(
        main(admittedEnv(), fetchImpl, approvedTargets(), {
          verifyWorkflowAttestation: vi.fn(async () => ({ ok: false }))
        })
      ).resolves.toBe(2);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(String(output.mock.calls.at(-1)?.[0])).toContain(
        "REASONS=CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"
      );
    } finally {
      output.mockRestore();
    }
  });
});
