import { createPublicKey, verify as verifySignature } from "node:crypto";

export const CASEPROOF_HOSTED_ADMISSION_RECEIPT_ENV =
  "CASEPROOF_HOSTED_ADMISSION_VERIFIED_SHA";
export const CASEPROOF_HOSTED_WORKFLOW_PREATTESTED_ENV =
  "CASEPROOF_HOSTED_WORKFLOW_PREATTESTED";

const SHA_PATTERN = /^[0-9a-f]{40}$/u;
const EXPECTED_REPOSITORY = "tinatsntx/Clinic-Case-Manager";
const EXPECTED_WORKFLOW = "CaseProof Hosted Synthetic Acceptance";
const EXPECTED_ISSUER = "https://token.actions.githubusercontent.com";
const OPENID_CONFIGURATION_URL = `${EXPECTED_ISSUER}/.well-known/openid-configuration`;
const EXPECTED_JWKS_URL = `${EXPECTED_ISSUER}/.well-known/jwks`;
const MAX_RESPONSE_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const ATTESTATION_PROFILES = Object.freeze({
  hosted_acceptance: Object.freeze({
    audience: "caseproof-hosted-acceptance",
    environment: "caseproof-synthetic-staging-acceptance",
    job: "hosted-acceptance",
    runnerEnvironment: "self-hosted"
  }),
  observation_review: Object.freeze({
    audience: "caseproof-hosted-observation",
    environment: "caseproof-synthetic-staging-observation",
    job: "observation-review",
    runnerEnvironment: "github-hosted"
  })
});

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function caseProofHostedPreattestedMissionFailures(inputEnv = process.env) {
  const failures = [];
  if (trim(inputEnv[CASEPROOF_HOSTED_WORKFLOW_PREATTESTED_ENV]).toLowerCase() !== "true") {
    failures.push("CASEPROOF_HOSTED_WORKFLOW_ATTESTATION");
  }
  if (trim(inputEnv.ACTIONS_ID_TOKEN_REQUEST_TOKEN) ||
      trim(inputEnv.ACTIONS_ID_TOKEN_REQUEST_URL)) {
    failures.push("CASEPROOF_HOSTED_WORKFLOW_SECRET_ISOLATION");
  }
  return failures;
}

export function caseProofHostedAdmissionReceiptFailures(inputEnv = process.env, options = {}) {
  const env = { ...inputEnv };
  const expectedJob = options.expectedJob ?? "hosted-acceptance";
  const receipt = trim(env[CASEPROOF_HOSTED_ADMISSION_RECEIPT_ENV]).toLowerCase();
  const sha = trim(env.GITHUB_SHA).toLowerCase();
  const failures = [];
  if (trim(env.GITHUB_ACTIONS).toLowerCase() !== "true" ||
      trim(env.GITHUB_EVENT_NAME) !== "workflow_dispatch" ||
      trim(env.GITHUB_REF) !== "refs/heads/main" ||
      trim(env.GITHUB_JOB) !== expectedJob) {
    failures.push("CASEPROOF_HOSTED_ADMISSION_RECEIPT_CONTEXT");
  }
  if (!SHA_PATTERN.test(receipt) || !SHA_PATTERN.test(sha) || receipt !== sha) {
    failures.push("CASEPROOF_HOSTED_ADMISSION_RECEIPT_SHA");
  }
  if ((options.rawSecretKeys ?? []).some((key) => trim(env[key]))) {
    failures.push("CASEPROOF_HOSTED_ADMISSION_SECRET_ISOLATION");
  }
  return [...new Set(failures)].sort();
}

async function readBoundedJson(response) {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > MAX_RESPONSE_BYTES) throw new Error("response_too_large");
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
    throw new Error("response_too_large");
  }
  return JSON.parse(text);
}

function parseJwt(token) {
  if (typeof token !== "string" || token.length > 32_768) throw new Error("invalid_token");
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !part || part.length > 16_384)) {
    throw new Error("invalid_token");
  }
  return {
    header: JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")),
    claims: JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")),
    signingInput: Buffer.from(`${parts[0]}.${parts[1]}`, "ascii"),
    signature: Buffer.from(parts[2], "base64url")
  };
}

function claimsAreExact(claims, env, audience, nowSeconds, profile) {
  const sha = trim(env.GITHUB_SHA).toLowerCase();
  const workflowRef = `${EXPECTED_REPOSITORY}/.github/workflows/caseproof-hosted-acceptance.yml@refs/heads/main`;
  const subject = `repo:${EXPECTED_REPOSITORY}:environment:${profile.environment}`;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  return claims.iss === EXPECTED_ISSUER &&
    audiences.length === 1 && audiences[0] === audience &&
    claims.sub === subject &&
    claims.repository === EXPECTED_REPOSITORY &&
    claims.workflow === EXPECTED_WORKFLOW &&
    claims.workflow_ref === workflowRef &&
    claims.workflow_sha === sha &&
    claims.ref === "refs/heads/main" &&
    claims.sha === sha &&
    claims.event_name === "workflow_dispatch" &&
    claims.environment === profile.environment &&
    claims.runner_environment === profile.runnerEnvironment &&
    String(claims.run_id) === trim(env.GITHUB_RUN_ID) &&
    String(claims.run_attempt) === trim(env.GITHUB_RUN_ATTEMPT) &&
    Number.isInteger(claims.iat) &&
    Number.isInteger(claims.nbf) &&
    Number.isInteger(claims.exp) &&
    claims.nbf <= nowSeconds + 60 &&
    claims.iat <= nowSeconds + 60 &&
    claims.exp >= nowSeconds - 60 &&
    claims.exp - claims.iat > 0 &&
    claims.exp - claims.iat <= 900;
}

export async function verifyCaseProofHostedWorkflowAttestation(
  inputEnv = process.env,
  options = {}
) {
  const env = { ...inputEnv };
  const profile = ATTESTATION_PROFILES[options.profile ?? "hosted_acceptance"];
  if (
    !profile ||
    (options.expectedJob && options.expectedJob !== profile.job)
  ) {
    return { ok: false, failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"] };
  }
  const failures = caseProofHostedAdmissionReceiptFailures(env, {
    ...options,
    expectedJob: profile.job
  });
  if (failures.length) return { ok: false, failures };
  try {
    if (trim(env.GITHUB_REPOSITORY) !== EXPECTED_REPOSITORY ||
        !/^\d+$/u.test(trim(env.GITHUB_RUN_ID)) ||
        !/^\d+$/u.test(trim(env.GITHUB_RUN_ATTEMPT))) {
      throw new Error("invalid_context");
    }
    const requestUrl = new URL(trim(env.ACTIONS_ID_TOKEN_REQUEST_URL));
    if (requestUrl.protocol !== "https:" ||
        !requestUrl.hostname.endsWith(".actions.githubusercontent.com") ||
        requestUrl.username || requestUrl.password || requestUrl.hash) {
      throw new Error("invalid_request_url");
    }
    const requestToken = trim(env.ACTIONS_ID_TOKEN_REQUEST_TOKEN);
    if (!requestToken || requestToken.length > 4096) throw new Error("missing_request_token");
    const audience = [
      profile.audience,
      EXPECTED_REPOSITORY,
      trim(env.GITHUB_RUN_ID),
      trim(env.GITHUB_SHA).toLowerCase()
    ].join(":");
    requestUrl.searchParams.set("audience", audience);
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    const requestInit = {
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS)
    };
    const tokenResponse = await fetchImpl(requestUrl, {
      ...requestInit,
      headers: { Accept: "application/json", Authorization: `Bearer ${requestToken}` }
    });
    if (tokenResponse.status !== 200) throw new Error("token_request_failed");
    const tokenPayload = await readBoundedJson(tokenResponse);
    const jwt = parseJwt(tokenPayload?.value);
    if (jwt.header?.alg !== "RS256" || typeof jwt.header?.kid !== "string") {
      throw new Error("invalid_header");
    }
    const configurationResponse = await fetchImpl(OPENID_CONFIGURATION_URL, requestInit);
    if (configurationResponse.status !== 200) throw new Error("configuration_failed");
    const configuration = await readBoundedJson(configurationResponse);
    if (configuration?.issuer !== EXPECTED_ISSUER || configuration?.jwks_uri !== EXPECTED_JWKS_URL) {
      throw new Error("configuration_mismatch");
    }
    const jwksResponse = await fetchImpl(EXPECTED_JWKS_URL, requestInit);
    if (jwksResponse.status !== 200) throw new Error("jwks_failed");
    const jwks = await readBoundedJson(jwksResponse);
    const key = Array.isArray(jwks?.keys)
      ? jwks.keys.find((candidate) =>
        candidate?.kid === jwt.header.kid &&
        candidate?.kty === "RSA" &&
        candidate?.use === "sig" &&
        candidate?.alg === "RS256")
      : undefined;
    if (!key) throw new Error("signing_key_missing");
    const verified = verifySignature(
      "RSA-SHA256",
      jwt.signingInput,
      createPublicKey({ key, format: "jwk" }),
      jwt.signature
    );
    const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
    if (!verified || !claimsAreExact(jwt.claims, env, audience, nowSeconds, profile)) {
      throw new Error("attestation_mismatch");
    }
    return { ok: true, failures: [] };
  } catch {
    return { ok: false, failures: ["CASEPROOF_HOSTED_WORKFLOW_ATTESTATION"] };
  }
}
