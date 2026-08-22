import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";

import {
  providerEvaluationAudience,
  verifyProviderEvaluationOidcToken
} from "../src/github-actions-oidc.js";

const issuer = "https://token.actions.githubusercontent.com";
const repository = "tinatsntx/Clinic-Case-Manager";
const sha = "a".repeat(40);
const nowMs = Date.UTC(2026, 7, 22, 12, 0, 0);
const nowSeconds = Math.floor(nowMs / 1000);
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: "caseproof-test-key",
  use: "sig",
  alg: "RS256"
};

function encode(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function claims(overrides = {}) {
  return {
    iss: issuer,
    aud: providerEvaluationAudience(sha),
    sub: `repo:${repository}:ref:refs/heads/main`,
    repository,
    repository_id: "1082733450",
    repository_owner_id: "29621088",
    repository_visibility: "private",
    workflow: "CaseProof Provider Evaluation",
    workflow_ref: `${repository}/.github/workflows/caseproof-provider-evaluation.yml@refs/heads/main`,
    workflow_sha: sha,
    ref: "refs/heads/main",
    ref_type: "branch",
    sha,
    event_name: "workflow_dispatch",
    runner_environment: "github-hosted",
    jti: "oidc-token-id-1",
    run_id: "32561160527",
    run_attempt: "1",
    iat: nowSeconds - 5,
    nbf: nowSeconds - 5,
    exp: nowSeconds + 300,
    ...overrides
  };
}

function token(payload = claims(), header = { alg: "RS256", kid: publicJwk.kid }) {
  const signingInput = `${encode(header)}.${encode(payload)}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput, "ascii"), privateKey);
  return `${signingInput}.${signature.toString("base64url")}`;
}

async function oidcFetch(url) {
  if (String(url).endsWith("/.well-known/openid-configuration")) {
    return new Response(JSON.stringify({
      issuer,
      jwks_uri: `${issuer}/.well-known/jwks`
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (String(url).endsWith("/.well-known/jwks")) {
    return new Response(JSON.stringify({ keys: [publicJwk] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }
  throw new Error(`Unexpected URL: ${url}`);
}

test("accepts only the exact GitHub Actions provider-evaluation identity", async () => {
  assert.deepEqual(await verifyProviderEvaluationOidcToken(token(), {
    expectedSha: sha,
    fetchFn: oidcFetch,
    nowMs
  }), {
    runId: "32561160527",
    runAttempt: "1",
    expiresAtSeconds: nowSeconds + 300
  });
});

test("rejects altered workflow, repository, ref, SHA, audience, event, and lifetime claims", async () => {
  const invalidClaims = [
    { aud: "wrong-audience" },
    { repository: "tinatsntx/another-repository" },
    { repository_id: "1" },
    { repository_owner_id: "1" },
    { repository_visibility: "public" },
    { workflow: "Another workflow" },
    { workflow_ref: `${repository}/.github/workflows/other.yml@refs/heads/main` },
    { ref: "refs/heads/feature" },
    { ref_type: "tag" },
    { sha: "b".repeat(40) },
    { workflow_sha: "b".repeat(40) },
    { event_name: "push" },
    { runner_environment: "self-hosted" },
    { run_id: "not-numeric" },
    { run_attempt: "" },
    { exp: nowSeconds - 120 },
    { exp: nowSeconds + 1_000 }
  ];
  for (const override of invalidClaims) {
    assert.equal(await verifyProviderEvaluationOidcToken(token(claims(override)), {
      expectedSha: sha,
      fetchFn: oidcFetch,
      nowMs
    }), null, JSON.stringify(override));
  }
});

test("rejects unsupported algorithms, unknown keys, bad signatures, and invalid expected SHAs", async () => {
  assert.equal(await verifyProviderEvaluationOidcToken(
    token(claims(), { alg: "HS256", kid: publicJwk.kid }),
    { expectedSha: sha, fetchFn: oidcFetch, nowMs }
  ), null);
  assert.equal(await verifyProviderEvaluationOidcToken(
    token(claims(), { alg: "RS256", kid: "unknown" }),
    { expectedSha: sha, fetchFn: oidcFetch, nowMs }
  ), null);

  const parts = token().split(".");
  const damaged = `${parts[0]}.${parts[1]}.${Buffer.from("bad-signature").toString("base64url")}`;
  assert.equal(await verifyProviderEvaluationOidcToken(damaged, {
    expectedSha: sha,
    fetchFn: oidcFetch,
    nowMs
  }), null);
  assert.equal(await verifyProviderEvaluationOidcToken(token(), {
    expectedSha: "not-a-sha",
    fetchFn: oidcFetch,
    nowMs
  }), null);
});
