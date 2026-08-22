import { createPublicKey, verify as verifySignature } from "node:crypto";

const EXPECTED_ISSUER = "https://token.actions.githubusercontent.com";
const EXPECTED_REPOSITORY = "tinatsntx/Clinic-Case-Manager";
const EXPECTED_REPOSITORY_ID = "1082733450";
const EXPECTED_REPOSITORY_OWNER_ID = "29621088";
const EXPECTED_WORKFLOW = "CaseProof Provider Evaluation";
const EXPECTED_WORKFLOW_REF =
  `${EXPECTED_REPOSITORY}/.github/workflows/caseproof-provider-evaluation.yml@refs/heads/main`;
const OPENID_CONFIGURATION_URL = `${EXPECTED_ISSUER}/.well-known/openid-configuration`;
const EXPECTED_JWKS_URL = `${EXPECTED_ISSUER}/.well-known/jwks`;
const MAX_RESPONSE_BYTES = 64 * 1024;
const METADATA_CACHE_MS = 5 * 60 * 1000;
const SHA_PATTERN = /^[0-9a-f]{40}$/u;
let metadataCache = { expiresAtMs: 0, configuration: null, jwks: null };

export function providerEvaluationAudience(sha) {
  return `caseproof-provider-evaluation:${EXPECTED_REPOSITORY}:${sha}`;
}

async function readBoundedJson(response) {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > MAX_RESPONSE_BYTES) throw new Error("response_too_large");
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) throw new Error("response_too_large");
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

function claimsAreExact(claims, expectedSha, nowSeconds) {
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  return claims.iss === EXPECTED_ISSUER &&
    audiences.length === 1 && audiences[0] === providerEvaluationAudience(expectedSha) &&
    claims.sub === `repo:${EXPECTED_REPOSITORY}:ref:refs/heads/main` &&
    claims.repository === EXPECTED_REPOSITORY &&
    claims.repository_id === EXPECTED_REPOSITORY_ID &&
    claims.repository_owner_id === EXPECTED_REPOSITORY_OWNER_ID &&
    claims.repository_visibility === "private" &&
    claims.workflow === EXPECTED_WORKFLOW &&
    claims.workflow_ref === EXPECTED_WORKFLOW_REF &&
    claims.workflow_sha === expectedSha &&
    claims.ref === "refs/heads/main" &&
    claims.ref_type === "branch" &&
    claims.sha === expectedSha &&
    claims.event_name === "workflow_dispatch" &&
    claims.runner_environment === "github-hosted" &&
    typeof claims.jti === "string" && claims.jti.length > 0 && claims.jti.length <= 256 &&
    typeof claims.run_id === "string" && /^\d+$/u.test(claims.run_id) &&
    typeof claims.run_attempt === "string" && /^\d+$/u.test(claims.run_attempt) &&
    Number.isInteger(claims.iat) && Number.isInteger(claims.nbf) && Number.isInteger(claims.exp) &&
    claims.nbf <= nowSeconds + 60 && claims.iat <= nowSeconds + 60 &&
    claims.exp >= nowSeconds - 60 && claims.exp - claims.iat > 0 && claims.exp - claims.iat <= 900;
}

async function loadMetadata(fetchFn, requestInit, nowMs, forceRefresh = false) {
  const cacheable = fetchFn === globalThis.fetch;
  if (cacheable && !forceRefresh && metadataCache.expiresAtMs > nowMs) return metadataCache;
  const configurationResponse = await fetchFn(OPENID_CONFIGURATION_URL, requestInit);
  if (configurationResponse.status !== 200) throw new Error("configuration_failed");
  const configuration = await readBoundedJson(configurationResponse);
  if (configuration?.issuer !== EXPECTED_ISSUER || configuration?.jwks_uri !== EXPECTED_JWKS_URL) {
    throw new Error("configuration_mismatch");
  }
  const jwksResponse = await fetchFn(EXPECTED_JWKS_URL, requestInit);
  if (jwksResponse.status !== 200) throw new Error("jwks_failed");
  const jwks = await readBoundedJson(jwksResponse);
  const metadata = { expiresAtMs: nowMs + METADATA_CACHE_MS, configuration, jwks };
  if (cacheable) metadataCache = metadata;
  return metadata;
}

function signingKey(jwks, header) {
  return Array.isArray(jwks?.keys)
    ? jwks.keys.find((candidate) =>
        candidate?.kid === header.kid && candidate?.kty === "RSA" &&
        candidate?.use === "sig" && candidate?.alg === "RS256")
    : undefined;
}

export async function verifyProviderEvaluationOidcToken(
  token,
  { expectedSha, fetchFn = fetch, nowMs = Date.now(), timeoutMs = 10_000 } = {}
) {
  try {
    if (!SHA_PATTERN.test(String(expectedSha ?? ""))) throw new Error("invalid_sha");
    const jwt = parseJwt(token);
    if (jwt.header?.alg !== "RS256" || typeof jwt.header?.kid !== "string" || !jwt.header.kid) {
      throw new Error("invalid_header");
    }
    const requestInit = { redirect: "error", signal: AbortSignal.timeout(timeoutMs) };
    let metadata = await loadMetadata(fetchFn, requestInit, nowMs);
    let key = signingKey(metadata.jwks, jwt.header);
    if (!key && fetchFn === globalThis.fetch) {
      metadata = await loadMetadata(fetchFn, requestInit, nowMs, true);
      key = signingKey(metadata.jwks, jwt.header);
    }
    if (!key) throw new Error("signing_key_missing");
    const verified = verifySignature(
      "RSA-SHA256",
      jwt.signingInput,
      createPublicKey({ key, format: "jwk" }),
      jwt.signature
    );
    const nowSeconds = Math.floor(nowMs / 1000);
    if (!verified || !claimsAreExact(jwt.claims, expectedSha, nowSeconds)) return null;
    return Object.freeze({
      runId: jwt.claims.run_id,
      runAttempt: jwt.claims.run_attempt,
      expiresAtSeconds: jwt.claims.exp
    });
  } catch {
    return null;
  }
}
