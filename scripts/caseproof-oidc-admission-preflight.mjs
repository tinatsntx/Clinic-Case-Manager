import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const EXPECTED_AUDIENCE = "ccm-caseproof-synthetic-staging-api";
const EXPECTED_ROLES = Object.freeze(["viewer", "operator", "admin"]);
const AUTH_KEYS = Object.freeze([
  "mode",
  "devAuthEnabled",
  "syntheticIdpEnabled",
  "issuerSha256",
  "audienceSha256",
  "jwksUrlSha256",
  "webAuthoritySha256",
  "clientIdSha256",
  "redirectUriSha256",
  "subjectClaim",
  "emailClaim",
  "roleClaim",
  "roleShape",
  "allowedRoles",
  "mfaClaim",
  "mfaRequiredValueSha256",
  "configurationEvidenceSha256"
]);

export const CASEPROOF_OIDC_ADMISSION_ENV_KEYS = Object.freeze({
  issuer: "CASEPROOF_HOSTED_OIDC_ISSUER",
  audience: "CASEPROOF_HOSTED_OIDC_AUDIENCE",
  jwksUrl: "CASEPROOF_HOSTED_OIDC_JWKS_URL",
  webAuthority: "CASEPROOF_HOSTED_OIDC_WEB_AUTHORITY",
  clientId: "CASEPROOF_HOSTED_OIDC_CLIENT_ID",
  redirectUri: "CASEPROOF_HOSTED_OIDC_REDIRECT_URI",
  mfaRequiredValue: "CASEPROOF_HOSTED_OIDC_MFA_REQUIRED_VALUE",
  configurationEvidenceSha256: "CASEPROOF_HOSTED_OIDC_CONFIGURATION_EVIDENCE_SHA256"
});

function defaultEvidencePath() {
  try {
    return fileURLToPath(
      new URL("../deploy/caseproof-oidc-admission-evidence.json", import.meta.url)
    );
  } catch {
    return resolve(process.cwd(), "..", "deploy", "caseproof-oidc-admission-evidence.json");
  }
}

export const CASEPROOF_OIDC_ADMISSION_EVIDENCE_PATH = defaultEvidencePath();

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function exactKeys(value, expectedKeys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function sha256(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function validSha256(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/u.test(value) && !/^0{64}$/u.test(value);
}

function isLocalOrPrivateHostname(hostname) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local") ||
    /^127\./u.test(normalized) ||
    /^10\./u.test(normalized) ||
    /^192\.168\./u.test(normalized) ||
    /^169\.254\./u.test(normalized) ||
    /^(?:fc|fd|fe80):/u.test(normalized)
  ) {
    return true;
  }
  const private172 = normalized.match(/^172\.(\d{1,3})\./u);
  return Boolean(private172 && Number(private172[1]) >= 16 && Number(private172[1]) <= 31);
}

function externalHttpsUrl(value) {
  try {
    const url = new URL(trim(value));
    return url.protocol === "https:" &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === "" &&
      !isLocalOrPrivateHostname(url.hostname) &&
      !url.pathname.toLowerCase().includes("/synthetic-oidc")
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

function evidenceShapeIsExact(evidence) {
  return (
    exactKeys(evidence, ["contractVersion", "status", "dataBoundary", "auth"]) &&
    exactKeys(evidence?.auth, AUTH_KEYS) &&
    evidence.contractVersion === 1 &&
    evidence.dataBoundary === "synthetic_only" &&
    evidence.auth.mode === "oidc" &&
    evidence.auth.devAuthEnabled === false &&
    evidence.auth.syntheticIdpEnabled === false &&
    evidence.auth.subjectClaim === "sub" &&
    evidence.auth.emailClaim === "email" &&
    evidence.auth.roleClaim === "ccm_role" &&
    evidence.auth.roleShape === "exactly_one_scalar" &&
    Array.isArray(evidence.auth.allowedRoles) &&
    evidence.auth.allowedRoles.length === EXPECTED_ROLES.length &&
    evidence.auth.allowedRoles.every((role, index) => role === EXPECTED_ROLES[index]) &&
    evidence.auth.mfaClaim === "amr"
  );
}

function dormantEvidenceIsExact(evidence) {
  return (
    evidenceShapeIsExact(evidence) &&
    evidence.status === "dormant" &&
    [
      "issuerSha256",
      "audienceSha256",
      "jwksUrlSha256",
      "webAuthoritySha256",
      "clientIdSha256",
      "redirectUriSha256",
      "mfaRequiredValueSha256",
      "configurationEvidenceSha256"
    ].every((key) => evidence.auth[key] === null)
  );
}

function reviewedEvidenceIsExact(evidence) {
  return (
    evidenceShapeIsExact(evidence) &&
    evidence.status === "reviewed" &&
    [
      "issuerSha256",
      "audienceSha256",
      "jwksUrlSha256",
      "webAuthoritySha256",
      "clientIdSha256",
      "redirectUriSha256",
      "mfaRequiredValueSha256",
      "configurationEvidenceSha256"
    ].every((key) => validSha256(evidence.auth[key]))
  );
}

function uniqueFailures(failures) {
  return [...new Set(failures)].sort();
}

export function validateProviderNeutralOidcAdmission({
  mode,
  evidence,
  input = {},
  expectedWebOrigin
}) {
  if (mode !== "dormant" && mode !== "admitted") {
    return { ok: false, mode: "invalid", failures: ["OIDC_PREFLIGHT_MODE"] };
  }
  if (mode === "dormant") {
    const failures = dormantEvidenceIsExact(evidence) ? [] : ["OIDC_ADMISSION_EVIDENCE"];
    return { ok: failures.length === 0, mode, failures };
  }

  const failures = [];
  if (!reviewedEvidenceIsExact(evidence)) failures.push("OIDC_ADMISSION_EVIDENCE");
  const issuer = trim(input.issuer);
  const audience = trim(input.audience);
  const jwksUrl = trim(input.jwksUrl);
  const webAuthority = trim(input.webAuthority);
  const clientId = trim(input.clientId);
  const redirectUri = trim(input.redirectUri);
  const mfaRequiredValue = trim(input.mfaRequiredValue);
  const configurationEvidenceSha256 = trim(input.configurationEvidenceSha256);
  const issuerUrl = externalHttpsUrl(issuer);
  const jwks = externalHttpsUrl(jwksUrl);
  const authorityUrl = externalHttpsUrl(webAuthority);
  const redirect = externalHttpsUrl(redirectUri);
  const expectedWeb = externalHttpsUrl(expectedWebOrigin);

  if (
    !issuerUrl ||
    !jwks ||
    !authorityUrl ||
    issuerUrl.href !== authorityUrl.href ||
    issuerUrl.origin !== jwks.origin ||
    (expectedWeb && issuerUrl.origin === expectedWeb.origin)
  ) {
    failures.push("OIDC_AUTHORITY");
  }
  if (
    !redirect ||
    !expectedWeb ||
    redirect.origin !== expectedWeb.origin ||
    redirect.pathname !== "/auth/callback"
  ) {
    failures.push("OIDC_REDIRECT");
  }
  if (audience !== EXPECTED_AUDIENCE || clientId.length < 8 || clientId.length > 200 || /\s/u.test(clientId)) {
    failures.push("OIDC_CLIENT");
  }
  if (mfaRequiredValue !== "mfa") failures.push("OIDC_MFA");

  if (reviewedEvidenceIsExact(evidence)) {
    const bindings = {
      issuerSha256: issuer,
      audienceSha256: audience,
      jwksUrlSha256: jwksUrl,
      webAuthoritySha256: webAuthority,
      clientIdSha256: clientId,
      redirectUriSha256: redirectUri,
      mfaRequiredValueSha256: mfaRequiredValue
    };
    if (
      Object.entries(bindings).some(([key, value]) => value === "" || sha256(value) !== evidence.auth[key]) ||
      configurationEvidenceSha256 !== evidence.auth.configurationEvidenceSha256
    ) {
      failures.push("OIDC_EVIDENCE_BINDING");
    }
  }
  return { ok: failures.length === 0, mode, failures: uniqueFailures(failures) };
}

function fixedOutput(result) {
  const lines = [
    "CASEPROOF_OIDC_ADMISSION_PREFLIGHT",
    `MODE=${result.mode.toUpperCase()}`,
    `DECISION=${result.ok ? "PASS" : "BLOCKED"}`
  ];
  if (!result.ok) lines.push(`REASONS=${uniqueFailures(result.failures).join(",")}`);
  return lines;
}

export async function main(argv = process.argv.slice(2), env = process.env, options = {}) {
  const write = options.write ?? ((line) => console.log(line));
  if (argv.length !== 1 || !["--expect-dormant", "--require-admitted"].includes(argv[0])) {
    fixedOutput({ ok: false, mode: "invalid", failures: ["OIDC_PREFLIGHT_MODE"] }).forEach(write);
    return 2;
  }
  let evidence;
  try {
    const read = options.readFile ?? readFile;
    evidence = JSON.parse(await read(options.evidencePath ?? CASEPROOF_OIDC_ADMISSION_EVIDENCE_PATH, "utf8"));
  } catch {
    fixedOutput({ ok: false, mode: "invalid", failures: ["OIDC_PREFLIGHT_INPUT"] }).forEach(write);
    return 2;
  }
  const mode = argv[0] === "--expect-dormant" ? "dormant" : "admitted";
  const input = Object.fromEntries(
    Object.entries(CASEPROOF_OIDC_ADMISSION_ENV_KEYS).map(([key, envKey]) => [key, trim(env[envKey])])
  );
  const result = validateProviderNeutralOidcAdmission({
    mode,
    evidence,
    input,
    expectedWebOrigin: trim(env.CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN)
  });
  fixedOutput(result).forEach(write);
  return result.ok ? 0 : 2;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      console.error("CASEPROOF_OIDC_ADMISSION_PREFLIGHT\nMODE=INVALID\nDECISION=BLOCKED\nREASONS=OIDC_PREFLIGHT_INPUT");
      process.exitCode = 2;
    });
}
