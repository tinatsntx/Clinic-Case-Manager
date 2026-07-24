import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

type ReceiptModule = typeof import("../../scripts/caseproof-hosted-admission-receipt.mjs");

const repository = "tinatsntx/Clinic-Case-Manager";
const sha = "a".repeat(40);
const runId = "123456789";
const runAttempt = "1";
const nowMs = 1_800_000_000_000;
const nowSeconds = Math.floor(nowMs / 1000);
const audience = `caseproof-hosted-acceptance:${repository}:${runId}:${sha}`;
const acceptanceProfile = {
  audience,
  environment: "caseproof-synthetic-staging-acceptance",
  job: "hosted-acceptance",
  runnerEnvironment: "self-hosted"
};

function loadReceipt(): Promise<ReceiptModule> {
  return import("../../scripts/caseproof-hosted-admission-receipt.mjs") as Promise<ReceiptModule>;
}

function workflowEnv(overrides: Record<string, string> = {}) {
  return {
    ACTIONS_ID_TOKEN_REQUEST_URL:
      "https://pipelines.actions.githubusercontent.com/example/_apis/distributedtask/hubs/build/plans/plan/jobs/job/idtoken?api-version=2.0",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "short-lived-github-oidc-request-token",
    CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA: sha,
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_JOB: "hosted-acceptance",
    GITHUB_REF: "refs/heads/main",
    GITHUB_REPOSITORY: repository,
    GITHUB_RUN_ATTEMPT: runAttempt,
    GITHUB_RUN_ID: runId,
    GITHUB_SHA: sha,
    ...overrides
  };
}

function signedAttestation(
  claimOverrides: Record<string, unknown> = {},
  profile = acceptanceProfile
) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = "caseproof-test-key";
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })).toString(
    "base64url"
  );
  const claims = Buffer.from(JSON.stringify({
    iss: "https://token.actions.githubusercontent.com",
    aud: profile.audience,
    sub: `repo:${repository}:environment:${profile.environment}`,
    repository,
    workflow: "CaseProof Hosted Synthetic Acceptance",
    workflow_ref:
      `${repository}/.github/workflows/caseproof-hosted-acceptance.yml@refs/heads/main`,
    workflow_sha: sha,
    ref: "refs/heads/main",
    sha,
    event_name: "workflow_dispatch",
    environment: profile.environment,
    runner_environment: profile.runnerEnvironment,
    run_id: runId,
    run_attempt: runAttempt,
    iat: nowSeconds - 10,
    nbf: nowSeconds - 10,
    exp: nowSeconds + 300,
    ...claimOverrides
  })).toString("base64url");
  const signingInput = `${header}.${claims}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput, "ascii"), privateKey).toString(
    "base64url"
  );
  const publicJwk = publicKey.export({ format: "jwk" });
  return {
    token: `${signingInput}.${signature}`,
    jwk: { ...publicJwk, alg: "RS256", use: "sig", kid }
  };
}

describe("CaseProof hosted workflow attestation", () => {
  it("verifies a GitHub-signed exact workflow identity", async () => {
    const { verifyCaseProofHostedWorkflowAttestation } = await loadReceipt();
    const { token, jwk } = signedAttestation();
    const fetchImpl = vi.fn(async (input: URL | RequestInfo, init: RequestInit = {}) => {
      const url = new URL(String(input));
      if (url.hostname === "pipelines.actions.githubusercontent.com") {
        expect(url.searchParams.get("audience")).toBe(audience);
        expect(new Headers(init.headers).get("Authorization")).toBe(
          ["Bearer", "short-lived-github-oidc-request-token"].join(" ")
        );
        return Response.json({ value: token });
      }
      if (url.pathname.endsWith("openid-configuration")) {
        return Response.json({
          issuer: "https://token.actions.githubusercontent.com",
          jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks"
        });
      }
      return Response.json({ keys: [jwk] });
    });

    await expect(
      verifyCaseProofHostedWorkflowAttestation(workflowEnv(), { fetchImpl, nowMs })
    ).resolves.toEqual({ ok: true, failures: [] });
  });

  it("rejects caller-forged context without GitHub's OIDC request capability", async () => {
    const { verifyCaseProofHostedWorkflowAttestation } = await loadReceipt();
    const env = workflowEnv();
    delete (env as Partial<typeof env>).ACTIONS_ID_TOKEN_REQUEST_TOKEN;
    const fetchImpl = vi.fn();

    await expect(
      verifyCaseProofHostedWorkflowAttestation(env, { fetchImpl, nowMs })
    ).resolves.toEqual({
      ok: false,
      failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"]
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("separately attests the post-run protected observation review", async () => {
    const { verifyCaseProofHostedWorkflowAttestation } = await loadReceipt();
    const observationProfile = {
      audience: `caseproof-hosted-observation:${repository}:${runId}:${sha}`,
      environment: "caseproof-synthetic-staging-observation",
      job: "observation-review",
      runnerEnvironment: "github-hosted"
    };
    const { token, jwk } = signedAttestation({}, observationProfile);
    const fetchImpl = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.hostname === "pipelines.actions.githubusercontent.com") {
        expect(url.searchParams.get("audience")).toBe(observationProfile.audience);
        return Response.json({ value: token });
      }
      if (url.pathname.endsWith("openid-configuration")) {
        return Response.json({
          issuer: "https://token.actions.githubusercontent.com",
          jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks"
        });
      }
      return Response.json({ keys: [jwk] });
    });
    const env = workflowEnv({ GITHUB_JOB: "observation-review" });

    await expect(
      verifyCaseProofHostedWorkflowAttestation(env, {
        fetchImpl,
        nowMs,
        profile: "observation_review"
      })
    ).resolves.toEqual({ ok: true, failures: [] });
    await expect(
      verifyCaseProofHostedWorkflowAttestation(env, { fetchImpl, nowMs })
    ).resolves.toEqual({
      ok: false,
      failures: ["CASEPROOF_HOSTED_ADMISSION_RECEIPT_CONTEXT"]
    });
  });

  it("accepts only a secret-free preattested mission marker inside the cage", async () => {
    const { caseProofHostedPreattestedMissionFailures } = await loadReceipt();

    expect(caseProofHostedPreattestedMissionFailures({
      CASEPROOF_HOSTED_WORKFLOW_PREATTESTED: "true"
    })).toEqual([]);
    expect(caseProofHostedPreattestedMissionFailures({})).toEqual([
      "CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"
    ]);
    expect(caseProofHostedPreattestedMissionFailures({
      CASEPROOF_HOSTED_WORKFLOW_PREATTESTED: "true",
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "must-not-reach-mission"
    })).toEqual(["CASEPROOF_HOSTED_WORKFLOW_SECRET_ISOLATION"]);
  });

  it("rejects invalid signatures, keys, exact claims, expiry, and issuer metadata", async () => {
    const { verifyCaseProofHostedWorkflowAttestation } = await loadReceipt();
    const valid = signedAttestation();
    const alteredClaim = signedAttestation({ workflow_sha: "b".repeat(40) });
    const expired = signedAttestation({
      iat: nowSeconds - 1_000,
      nbf: nowSeconds - 1_000,
      exp: nowSeconds - 100
    });
    const invalidParts = valid.token.split(".");
    const invalidSignatureBytes = Buffer.from(invalidParts[2], "base64url");
    invalidSignatureBytes[0] ^= 1;
    const invalidSignature = `${invalidParts[0]}.${invalidParts[1]}.${invalidSignatureBytes.toString("base64url")}`;
    const cases = [
      { token: invalidSignature, jwk: valid.jwk },
      { token: valid.token, jwk: undefined },
      { token: alteredClaim.token, jwk: alteredClaim.jwk },
      { token: expired.token, jwk: expired.jwk },
      { token: valid.token, jwk: valid.jwk, issuer: "https://invalid.example" }
    ];

    for (const testCase of cases) {
      const fetchImpl = vi.fn(async (input: URL | RequestInfo) => {
        const url = new URL(String(input));
        if (url.hostname === "pipelines.actions.githubusercontent.com") {
          return Response.json({ value: testCase.token });
        }
        if (url.pathname.endsWith("openid-configuration")) {
          return Response.json({
            issuer: testCase.issuer ?? "https://token.actions.githubusercontent.com",
            jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks"
          });
        }
        return Response.json({ keys: testCase.jwk ? [testCase.jwk] : [] });
      });

      await expect(
        verifyCaseProofHostedWorkflowAttestation(workflowEnv(), { fetchImpl, nowMs })
      ).resolves.toEqual({
        ok: false,
        failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"]
      });
    }
  });
});
