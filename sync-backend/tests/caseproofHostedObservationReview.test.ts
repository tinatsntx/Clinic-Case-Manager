import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

type ReviewModule =
  typeof import("../../scripts/caseproof-hosted-observation-review.mjs");

const sha = "a".repeat(40);
const githubToken = "github-test-token-do-not-log";
const observerComment =
  "CASEPROOF OBSERVER V1: external-unfamiliar; participant-controlled; visible-guidance-only; synthetic-no-phi";

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [
        key,
        canonicalValue((value as Record<string, unknown>)[key])
      ])
  );
}

function runDigest(env: Record<string, string | undefined>) {
  return createHash("sha256")
    .update(
      JSON.stringify(
        canonicalValue({
          contractVersion: 1,
          evidenceType: "hosted_observed_synthetic_trial",
          repository: env.GITHUB_REPOSITORY,
          workflow: ".github/workflows/caseproof-hosted-acceptance.yml",
          ref: env.GITHUB_REF,
          commitSha: env.GITHUB_SHA,
          runId: env.GITHUB_RUN_ID,
          runAttempt: env.GITHUB_RUN_ATTEMPT,
          mission: "observer_assisted_human_trial",
          observerAttestation: {
            externalUnfamiliarParticipant: "observer_attested",
            participantControlledBrowser: "observer_attested",
            visibleGuidanceOnly: "observer_attested",
            syntheticNoPhi: "observer_attested",
            independentHumanIdentity: "not_proven"
          },
          receiptSha256: env.CASEPROOF_HOSTED_OBSERVED_RECEIPT_SHA256,
          operationsSha256: env.CASEPROOF_HOSTED_OBSERVED_OPERATIONS_SHA256
        })
      ),
      "utf8"
    )
    .digest("hex");
}

function loadReview(): Promise<ReviewModule> {
  return import("../../scripts/caseproof-hosted-observation-review.mjs");
}

function reviewEnv(overrides: Record<string, string | undefined> = {}) {
  const env = {
    CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA: sha,
    CASEPROOF_HOSTED_MISSION: "observer_assisted_human_trial",
    CASEPROOF_HOSTED_OBSERVER_SESSION_ATTESTATION:
      "fixed_choice_confirmed",
    CASEPROOF_HOSTED_OBSERVED_RECEIPT_SHA256: "c".repeat(64),
    CASEPROOF_HOSTED_OBSERVED_OPERATIONS_SHA256: "d".repeat(64),
    CASEPROOF_HOSTED_GITHUB_TOKEN: githubToken,
    GITHUB_ACTIONS: "true",
    GITHUB_ACTOR_ID: "101",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_JOB: "observation-review",
    GITHUB_REF: "refs/heads/main",
    GITHUB_REPOSITORY: "tinatsntx/Clinic-Case-Manager",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_RUN_ID: "30040000000",
    GITHUB_SHA: sha,
    ...overrides
  };
  return {
    ...env,
    CASEPROOF_HOSTED_OBSERVED_RUN_SHA256:
      overrides.CASEPROOF_HOSTED_OBSERVED_RUN_SHA256 ?? runDigest(env)
  };
}

function reviewHistory(overrides: Record<string, unknown> = {}) {
  return [
    {
      state: "approved",
      comment: observerComment,
      environments: [
        { name: "caseproof-synthetic-staging-observation" }
      ],
      user: { id: 202, type: "User" },
      ...overrides
    }
  ];
}

function githubResponse(value: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json", ...headers }
  });
}

describe("CaseProof hosted observation review", () => {
  it("accepts only exact post-run digests from the observer mission", async () => {
    const { hostedObservationReviewFailures } = await loadReview();

    expect(hostedObservationReviewFailures(reviewEnv())).toEqual([]);
    expect(
      hostedObservationReviewFailures(
        reviewEnv({
          CASEPROOF_HOSTED_MISSION: "automated_acceptance",
          CASEPROOF_HOSTED_OBSERVER_SESSION_ATTESTATION: "missing",
          CASEPROOF_HOSTED_OBSERVED_RUN_SHA256: "invalid",
          CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID: "must-not-reach-review"
        })
      )
    ).toEqual(expect.arrayContaining([
      "CASEPROOF_HOSTED_OBSERVATION_REVIEW_MISSION",
      "CASEPROOF_HOSTED_OBSERVER_SESSION_ATTESTATION",
      "CASEPROOF_HOSTED_OBSERVED_RUN_SHA256",
      "CASEPROOF_HOSTED_ADMISSION_SECRET_ISOLATION"
    ]));
  });

  it("emits final proof only after the protected environment is attested", async () => {
    const { main } = await loadReview();
    const output: string[] = [];
    const verifyWorkflowAttestation = vi.fn(async () => ({
      ok: true,
      failures: []
    }));
    const fetchImpl = vi.fn(async () => githubResponse(reviewHistory()));

    await expect(
      main(
        reviewEnv(),
        { verifyWorkflowAttestation, fetchImpl },
        (value) => output.push(value)
      )
    ).resolves.toBe(0);
    expect(verifyWorkflowAttestation).toHaveBeenCalledWith(
      expect.any(Object),
      { profile: "observation_review" }
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/tinatsntx/Clinic-Case-Manager/actions/runs/30040000000/approvals",
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${githubToken}`,
          "X-GitHub-Api-Version": "2026-03-10"
        }),
        redirect: "error"
      })
    );
    expect(output.join("")).toBe(
      [
        "CASEPROOF_HOSTED_OBSERVED_TRIAL",
        "DECISION=PASS",
        `RUN_SHA256=${reviewEnv().CASEPROOF_HOSTED_OBSERVED_RUN_SHA256}`,
        `RECEIPT_SHA256=${"c".repeat(64)}`,
        `OPERATIONS_SHA256=${"d".repeat(64)}`,
        "SESSION_ATTESTATION=FIXED_CHOICES_CONFIRMED",
        "CLEANUP=PASS",
        "POST_MONITOR=PASS",
        "OBSERVER_REVIEW=DISTINCT_PROTECTED_REVIEW_VERIFIED",
        "INDEPENDENT_HUMAN_IDENTITY=NOT_PROVEN",
        ""
      ].join("\n")
    );
    expect(output.join("")).not.toContain(githubToken);
    expect(output.join("")).not.toContain(observerComment);
  });

  it("binds receipt and operations digests to the exact workflow context", async () => {
    const { main } = await loadReview();
    const output: string[] = [];
    const mismatched = {
      ...reviewEnv(),
      CASEPROOF_HOSTED_OBSERVED_RECEIPT_SHA256: "e".repeat(64)
    };

    await expect(
      main(
        mismatched,
        {
          verifyWorkflowAttestation: vi.fn(async () => ({
            ok: true,
            failures: []
          })),
          fetchImpl: vi.fn(async () => githubResponse(reviewHistory()))
        },
        (value) => output.push(value)
      )
    ).resolves.toBe(2);
    expect(output.join("")).toContain(
      "REASONS=CASEPROOF_HOSTED_OBSERVER_REVIEW_RUN_BINDING"
    );
  });

  it("prints no trial proof when protected workflow attestation fails", async () => {
    const { main } = await loadReview();
    const output: string[] = [];

    await expect(
      main(
        reviewEnv(),
        {
          verifyWorkflowAttestation: vi.fn(async () => ({
            ok: false,
            failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"]
          }))
        },
        (value) => output.push(value)
      )
    ).resolves.toBe(2);
    expect(output.join("")).toContain("DECISION=BLOCKED");
    expect(output.join("")).not.toContain("CASEPROOF_HOSTED_OBSERVED_TRIAL\n");
  });

  it.each([
    ["self approval", reviewEnv({ GITHUB_ACTOR_ID: "202" }), reviewHistory()],
    [
      "wrong fixed statement",
      reviewEnv(),
      reviewHistory({ comment: "looks good" })
    ],
    [
      "wrong environment",
      reviewEnv(),
      reviewHistory({ environments: [{ name: "production" }] })
    ],
    [
      "rejected review",
      reviewEnv(),
      reviewHistory({ state: "rejected" })
    ],
    [
      "a replayed workflow attempt",
      reviewEnv({ GITHUB_RUN_ATTEMPT: "2" }),
      reviewHistory()
    ],
    [
      "multiple environment reviews",
      reviewEnv(),
      [...reviewHistory(), ...reviewHistory({ user: { id: 303, type: "User" } })]
    ]
  ])("fails closed for %s", async (_label, env, history) => {
    const { main } = await loadReview();
    const output: string[] = [];

    await expect(
      main(
        env,
        {
          verifyWorkflowAttestation: vi.fn(async () => ({
            ok: true,
            failures: []
          })),
          fetchImpl: vi.fn(async () => githubResponse(history))
        },
        (value) => output.push(value)
      )
    ).resolves.toBe(2);
    expect(output.join("")).toContain("DECISION=BLOCKED");
    expect(output.join("")).not.toContain(githubToken);
    expect(output.join("")).not.toContain(observerComment);
  });

  it("rejects oversized and malformed review history without exposing it", async () => {
    const { main } = await loadReview();
    for (const response of [
      githubResponse([], { "content-length": String(65 * 1024) }),
      new Response("{not-json", { status: 200 })
    ]) {
      const output: string[] = [];
      await expect(
        main(
          reviewEnv(),
          {
            verifyWorkflowAttestation: vi.fn(async () => ({
              ok: true,
              failures: []
            })),
            fetchImpl: vi.fn(async () => response)
          },
          (value) => output.push(value)
        )
      ).resolves.toBe(2);
      expect(output.join("")).toContain(
        "REASONS=CASEPROOF_HOSTED_OBSERVER_REVIEW_HISTORY"
      );
    }
  });
});
