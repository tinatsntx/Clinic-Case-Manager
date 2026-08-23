import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const requireFromBackend = createRequire(new URL("../sync-backend/package.json", import.meta.url));
const { parseDocument } = requireFromBackend("yaml");
const REVIEW_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

function adjacentPath(relativePath) {
  try {
    return fileURLToPath(new URL(relativePath, import.meta.url));
  } catch {
    return resolve(process.cwd(), relativePath);
  }
}

export const TESTER_BLUEPRINT_PATH = adjacentPath(
  "../deploy/render/web-sync-caseproof-synthetic-tester.yaml"
);
export const TESTER_EVIDENCE_PATH = adjacentPath(
  "../deploy/caseproof-synthetic-tester-admission-evidence.json"
);

const EXPECTED = Object.freeze({
  environmentLabel: "caseproof-synthetic-tester",
  webOrigin: "https://caseproof-synthetic-tester-web.onrender.com",
  backendOrigin: "https://caseproof-synthetic-tester-backend.onrender.com",
  privateProxyServiceName: "caseproof-synthetic-tester-vision-proxy"
});
const ACCEPTED_FIXTURE_SET_VERSION = "caseproof.syntheticDentalEvidenceFixtures.v2.4";
const ACCEPTED_ASSET_MANIFEST_SHA256 =
  "719f1d4ff262dc5c765fede44ee5bd1e1b614d89710dbc1d9baa3041c46084d0";

const REQUIRED_PAIRS = Object.freeze({
  NODE_ENV: "production",
  DEV_AUTH_ENABLED: "false",
  AUTH_MODE: "oidc",
  CORS_ORIGIN: EXPECTED.webOrigin,
  OIDC_AUDIENCE: "ccm-caseproof-synthetic-tester-api",
  OIDC_USER_ID_CLAIM: "sub",
  OIDC_EMAIL_CLAIM: "email",
  OIDC_ROLE_CLAIM: "ccm_role",
  OIDC_MFA_CLAIM: "amr",
  OIDC_REQUIRED_MFA_VALUE: "mfa",
  OIDC_AUTH_DIAGNOSTICS_ENABLED: "false",
  SYNTHETIC_OIDC_IDP_ENABLED: "false",
  RUN_MIGRATIONS_ON_START: "false",
  SEED_SYNTHETIC_DATA: "false",
  CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED: "true",
  CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TESTER_ENABLED: "false",
  IPHONE_BACKUP_IMPORT_ENABLED: "false",
  IPHONE_IMPORT_SESSION_ENABLED: "false",
  IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "false",
  LAB_WORKLOG_SYNC_ENABLED: "false",
  LAB_WORKLOG_IMPORT_ENABLED: "false",
  LAB_WORKLOG_IMPORT_SESSION_ENABLED: "false",
  EXECUTIVE_REPORT_API_ENABLED: "false",
  BACKEND_EXPORT_ENABLED: "false",
  DOCTOR_CONTACT_SYNC_ENABLED: "false",
  PENDING_REVIEW_SYNC_ENABLED: "false",
  PATIENT_SYNC_ENABLED: "false",
  TASK_ITEM_SYNC_ENABLED: "false",
  OPERATIONAL_ASSET_SYNC_ENABLED: "false",
  IMPROVEMENT_SYSTEM_ENABLED: "false",
  CASEPROOF_ACCOUNTS_ENABLED: "false",
  CASEPROOF_LAB_DIRECTORY_ENABLED: "false",
  CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false",
  CASEPROOF_PACKET_READINESS_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "false",
  CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "false",
  CASEPROOF_SYNTHETIC_STAGING_ENABLED: "false",
  CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "false",
  AI_EXTRACT_ENABLED: "false",
  VITE_API_BASE_URL: EXPECTED.backendOrigin,
  VITE_DEV_AUTH_ENABLED: "false",
  VITE_AUTH_MODE: "oidc",
  VITE_CASEPROOF_BROWSER_DEMO_ENABLED: "false",
  VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "false",
  VITE_CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED: "true",
  VITE_OIDC_REDIRECT_URI: `${EXPECTED.webOrigin}/auth/callback`,
  VITE_OIDC_SCOPE: "openid profile email",
  VITE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-tester-api"
});

const BACKEND_STATIC_PAIRS = Object.freeze({
  PORT: "8788",
  LOG_LEVEL: "warn",
  REQUEST_BODY_LIMIT_BYTES: "1048576",
  RATE_LIMIT_MAX: "60",
  RATE_LIMIT_WINDOW: "1 minute"
});

const WEB_STATIC_PAIRS = Object.freeze({ NODE_VERSION: "20" });
const PROXY_STATIC_PAIRS = Object.freeze({
  NODE_ENV: "production",
  NODE_VERSION: "20",
  PORT: "8787",
  AI_IMPORT_FALLBACK_ENABLED: "false",
  OPENAI_MODEL: "gpt-5.6-sol",
  OPENAI_MODEL_FALLBACKS: "gpt-5.6-terra,gpt-5.5",
  OPENAI_REASONING_EFFORT: "low",
  REQUEST_TIMEOUT_MS: "90000",
  MAX_RETRIES: "2",
  MAX_IMAGE_BYTES: "8388608",
  MAX_BODY_BYTES: "16777216",
  CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "false",
  CASEPROOF_PROVIDER_EVALUATION_ENABLED: "false",
  CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS: "90000",
  LOG_LEVEL: "warn"
});
const BACKEND_FROM_SERVICE = Object.freeze({
  AI_PROXY_URL: Object.freeze({
    type: "pserv",
    name: EXPECTED.privateProxyServiceName,
    property: "hostport"
  })
});
const EXPECTED_WEB_BUILD_COMMAND = "npm ci && VITE_BUILD_COMMIT=$(git rev-parse HEAD 2>/dev/null || echo local) npm run build:caseproof-tester";
const EXPECTED_PROXY_BUILD_COMMAND = "npm ci --omit=dev";
const EXPECTED_PROXY_START_COMMAND = "npm start";
const EXPECTED_WEB_HEADERS = Object.freeze({
  "/*|Content-Security-Policy": null,
  "/*|X-Content-Type-Options": "nosniff",
  "/*|Referrer-Policy": "no-referrer",
  "/*|Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()",
  "/*|X-Frame-Options": "DENY",
  "/*|Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "/|Cache-Control": "no-store",
  "/index.html|Cache-Control": "no-store",
  "/version.json|Cache-Control": "no-store",
  "/auth/*|Cache-Control": "no-store",
  "/assets/*|Cache-Control": "public, max-age=31536000, immutable"
});
const BACKEND_PROTECTED_KEYS = Object.freeze([
  "OIDC_ISSUER",
  "OIDC_JWKS_URL",
  "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID",
  "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256",
  "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256",
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY",
  "CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN",
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256",
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256",
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON"
]);
const WEB_PROTECTED_KEYS = Object.freeze(["VITE_OIDC_AUTHORITY", "VITE_OIDC_CLIENT_ID"]);
const PROXY_PROTECTED_KEYS = Object.freeze([
  "CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN",
  "OPENAI_API_KEY"
]);

function normalized(source) {
  return typeof source === "string" ? source.replace(/\r\n/gu, "\n") : "";
}

function sha256(source) {
  return createHash("sha256").update(normalized(source), "utf8").digest("hex");
}

function canonicalHash(value) {
  return sha256(JSON.stringify(value));
}

function validSha256(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
}

function validRecentTimestamp(value, now) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)
  ) return false;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed) && parsed <= now + CLOCK_SKEW_MS && now - parsed <= REVIEW_MAX_AGE_MS;
}

function validHttpsUrl(value) {
  if (typeof value !== "string" || value.includes("*") || value.length > 2048) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.username === "" && parsed.password === "" && parsed.hash === "";
  } catch {
    return false;
  }
}

function canonicalProviderConfiguration(configuration) {
  if (!exactObjectKeys(configuration, [
    "issuer", "jwksUrl", "authority", "clientId", "redirectUri", "audience",
    "emailClaim", "roleClaim", "roleValue", "mfaClaim", "mfaValue"
  ])) return null;
  return {
    issuer: configuration.issuer,
    jwksUrl: configuration.jwksUrl,
    authority: configuration.authority,
    clientId: configuration.clientId,
    redirectUri: configuration.redirectUri,
    audience: configuration.audience,
    emailClaim: configuration.emailClaim,
    roleClaim: configuration.roleClaim,
    roleValue: configuration.roleValue,
    mfaClaim: configuration.mfaClaim,
    mfaValue: configuration.mfaValue
  };
}

function validProviderConfiguration(configuration, providerOrigin) {
  const canonical = canonicalProviderConfiguration(configuration);
  if (!canonical || !validHttpsUrl(canonical.issuer) || !validHttpsUrl(canonical.jwksUrl) ||
    !validHttpsUrl(canonical.authority) || !validHttpsUrl(canonical.redirectUri)) return false;
  return new URL(canonical.issuer).origin === providerOrigin &&
    new URL(canonical.jwksUrl).origin === providerOrigin &&
    new URL(canonical.authority).origin === providerOrigin &&
    canonical.redirectUri === `${EXPECTED.webOrigin}/auth/callback` &&
    typeof canonical.clientId === "string" && /^[A-Za-z0-9._:-]{3,200}$/u.test(canonical.clientId) &&
    canonical.audience === "ccm-caseproof-synthetic-tester-api" &&
    canonical.emailClaim === "email" && canonical.roleClaim === "ccm_role" &&
    canonical.roleValue === "caseproof_tester" && canonical.mfaClaim === "amr" && canonical.mfaValue === "mfa";
}

function canonicalProviderCapability(capability) {
  if (!exactObjectKeys(capability, [
    "provider", "workspaceTier", "inboundIpRulesSupported", "backendRulesApplied",
    "webRulesApplied", "verifiedAt"
  ])) return null;
  return {
    provider: capability.provider,
    workspaceTier: capability.workspaceTier,
    inboundIpRulesSupported: capability.inboundIpRulesSupported,
    backendRulesApplied: capability.backendRulesApplied,
    webRulesApplied: capability.webRulesApplied,
    verifiedAt: capability.verifiedAt
  };
}

function validProviderCapability(capability, now) {
  const canonical = canonicalProviderCapability(capability);
  return Boolean(canonical && canonical.provider === "render" &&
    canonical.workspaceTier === "scale_or_enterprise" &&
    canonical.inboundIpRulesSupported === true && canonical.backendRulesApplied === true &&
    canonical.webRulesApplied === true && validRecentTimestamp(canonical.verifiedAt, now));
}

function parsedBlueprint(blueprintSource) {
  try {
    const document = parseDocument(normalized(blueprintSource), {
      prettyErrors: false,
      strict: true,
      uniqueKeys: true
    });
    if (document.errors.length > 0 || document.warnings.length > 0) return null;
    const blueprint = document.toJS({ maxAliasCount: 0 });
    return blueprint && typeof blueprint === "object" && !Array.isArray(blueprint)
      ? blueprint
      : null;
  } catch {
    return null;
  }
}

function exactObjectKeys(value, expected) {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...expected].sort())
  );
}

function serviceByName(blueprint, name) {
  if (!blueprint || !Array.isArray(blueprint.services)) return null;
  const matches = blueprint.services.filter((service) => service?.name === name);
  return matches.length === 1 ? matches[0] : null;
}

function envMap(service, expectedPairs, protectedKeys, expectedFromServices = {}) {
  if (!Array.isArray(service?.envVars)) return null;
  const expectedKeys = [
    ...Object.keys(expectedPairs),
    ...protectedKeys,
    ...Object.keys(expectedFromServices)
  ].sort();
  const actualKeys = service.envVars.map((entry) => entry?.key);
  if (
    actualKeys.some((key) => typeof key !== "string") ||
    new Set(actualKeys).size !== actualKeys.length ||
    JSON.stringify([...actualKeys].sort()) !== JSON.stringify(expectedKeys)
  ) return null;

  const values = {};
  for (const entry of service.envVars) {
    if (Object.hasOwn(expectedFromServices, entry.key)) {
      const expected = expectedFromServices[entry.key];
      if (
        !exactObjectKeys(entry, ["key", "fromService"]) ||
        !exactObjectKeys(entry.fromService, ["type", "name", "property"]) ||
        JSON.stringify(entry.fromService) !== JSON.stringify(expected)
      ) return null;
      values[entry.key] = { ...entry.fromService };
      continue;
    }
    if (protectedKeys.includes(entry.key)) {
      if (!exactObjectKeys(entry, ["key", "sync"]) || entry.sync !== false) return null;
      values[entry.key] = null;
      continue;
    }
    if (!exactObjectKeys(entry, ["key", "value"]) || typeof entry.value !== "string" || entry.value !== expectedPairs[entry.key]) {
      return null;
    }
    values[entry.key] = entry.value;
  }
  return values;
}

function exactWebHeaders(headers) {
  if (!Array.isArray(headers) || headers.length !== Object.keys(EXPECTED_WEB_HEADERS).length) return false;
  const seen = new Set();
  for (const header of headers) {
    if (!exactObjectKeys(header, ["path", "name", "value"]) || typeof header.value !== "string") return false;
    const key = `${header.path}|${header.name}`;
    if (seen.has(key) || !Object.hasOwn(EXPECTED_WEB_HEADERS, key)) return false;
    seen.add(key);
    const expected = EXPECTED_WEB_HEADERS[key];
    if (expected !== null && header.value !== expected) return false;
  }
  return seen.size === Object.keys(EXPECTED_WEB_HEADERS).length;
}

function exactBlueprintShape(blueprintSource, mode) {
  const blueprint = parsedBlueprint(blueprintSource);
  if (!exactObjectKeys(blueprint, ["services"]) || !Array.isArray(blueprint.services) || blueprint.services.length !== 3) {
    return null;
  }
  const backend = serviceByName(blueprint, "caseproof-synthetic-tester-backend");
  const proxy = serviceByName(blueprint, EXPECTED.privateProxyServiceName);
  const web = serviceByName(blueprint, "caseproof-synthetic-tester-web");
  if (
    !exactObjectKeys(backend, ["type", "name", "runtime", "rootDir", "plan", "region", "autoDeploy", "healthCheckPath", "ipAllowList", "envVars"]) ||
    !exactObjectKeys(proxy, ["type", "name", "runtime", "rootDir", "plan", "region", "autoDeploy", "buildCommand", "startCommand", "envVars"]) ||
    !exactObjectKeys(web, ["type", "name", "runtime", "rootDir", "plan", "region", "autoDeploy", "ipAllowList", "buildCommand", "staticPublishPath", "headers", "routes", "envVars"]) ||
    backend.type !== "web" || backend.runtime !== "docker" || backend.rootDir !== "sync-backend" ||
    backend.plan !== "starter" || backend.region !== "oregon" || backend.autoDeploy !== false || backend.healthCheckPath !== "/health" ||
    proxy.type !== "pserv" || proxy.runtime !== "node" || proxy.rootDir !== "ai-proxy" ||
    proxy.plan !== "starter" || proxy.region !== "oregon" || proxy.autoDeploy !== false ||
    proxy.buildCommand !== EXPECTED_PROXY_BUILD_COMMAND || proxy.startCommand !== EXPECTED_PROXY_START_COMMAND ||
    web.type !== "web" || web.runtime !== "static" || web.rootDir !== "web" || web.plan !== "starter" ||
    web.region !== "oregon" || web.autoDeploy !== false || web.staticPublishPath !== "dist" ||
    web.buildCommand !== EXPECTED_WEB_BUILD_COMMAND || !exactWebHeaders(web.headers) ||
    !Array.isArray(web.routes) || web.routes.length !== 1 ||
    !exactObjectKeys(web.routes[0], ["type", "source", "destination"]) ||
    web.routes[0].type !== "rewrite" || web.routes[0].source !== "/*" || web.routes[0].destination !== "/index.html"
  ) return null;

  const modePairs = mode === "admitted" ? {
    ...REQUIRED_PAIRS,
    CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true",
    CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
    VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true"
  } : REQUIRED_PAIRS;
  const backendPairs = {
    ...Object.fromEntries(Object.entries(modePairs).filter(([key]) => !key.startsWith("VITE_"))),
    ...BACKEND_STATIC_PAIRS
  };
  const webPairs = {
    ...Object.fromEntries(Object.entries(modePairs).filter(([key]) => key.startsWith("VITE_"))),
    ...WEB_STATIC_PAIRS
  };
  const proxyPairs = {
    ...PROXY_STATIC_PAIRS,
    CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: mode === "admitted" ? "true" : "false"
  };
  if (
    !envMap(backend, backendPairs, BACKEND_PROTECTED_KEYS, BACKEND_FROM_SERVICE) ||
    !envMap(proxy, proxyPairs, PROXY_PROTECTED_KEYS) ||
    !envMap(web, webPairs, WEB_PROTECTED_KEYS)
  ) return null;
  return { blueprint, backend, proxy, web };
}

function exactEvidence(evidence, blueprintSource) {
  return Boolean(
    evidence &&
      Object.keys(evidence).sort().join(",") ===
        [
          "auth",
          "assetAcceptance",
          "backendOrigin",
          "blueprintSha256",
          "contractVersion",
          "dataBoundary",
          "environmentLabel",
          "ingress",
          "provider",
          "providerReady",
          "reviewedAt",
          "status",
          "webOrigin"
        ].sort().join(",") &&
      evidence.contractVersion === 3 &&
      evidence.status === "dormant" &&
      evidence.dataBoundary === "synthetic_fixture_only" &&
      evidence.environmentLabel === EXPECTED.environmentLabel &&
      evidence.webOrigin === EXPECTED.webOrigin &&
      evidence.backendOrigin === EXPECTED.backendOrigin &&
      evidence.blueprintSha256 === sha256(blueprintSource) &&
      evidence.provider === "render" &&
      evidence.providerReady === false &&
      evidence.reviewedAt === null &&
      JSON.stringify(evidence.ingress) ===
        JSON.stringify({
          control: "cidr_allowlist",
          defaultDeny: true,
          scope: "backend_web",
          rulesReviewed: false,
          operatorCidrs: [],
          providerCapability: null,
          providerCapabilitySha256: null
        }) &&
      JSON.stringify(evidence.auth) ===
        JSON.stringify({
          mode: "oidc",
          devAuthEnabled: false,
          syntheticIdpEnabled: false,
          roleClaim: "ccm_role",
          roleShape: "exactly_one_scalar",
          allowedRoles: ["caseproof_tester"],
          mfaClaim: "amr",
          mfaRequiredValue: "mfa",
          providerOrigin: null,
          providerConfiguration: null,
          providerConfigurationSha256: null
        }) &&
      exactAssetAcceptanceEvidence(evidence.assetAcceptance, "dormant")
  );
}

function exactAssetAcceptanceEvidence(assetAcceptance, mode, now) {
  if (!exactObjectKeys(assetAcceptance, [
    "status", "fixtureSetVersion", "assetManifestSha256", "receipt", "receiptSha256",
    "signatureHmacSha256"
  ])) return false;
  if (mode === "admitted") {
    const receipt = assetAcceptance.receipt;
    return assetAcceptance.status === "accepted" &&
      assetAcceptance.fixtureSetVersion === ACCEPTED_FIXTURE_SET_VERSION &&
      assetAcceptance.assetManifestSha256 === ACCEPTED_ASSET_MANIFEST_SHA256 &&
      exactObjectKeys(receipt, [
        "receiptId", "recordedAt", "fixtureSetVersion", "assetManifestSha256",
        "assetCount", "acceptableCount", "outcome", "ownerAttested", "scope"
      ]) &&
      typeof receipt.receiptId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(receipt.receiptId) &&
      validRecentTimestamp(receipt.recordedAt, now) &&
      receipt.fixtureSetVersion === ACCEPTED_FIXTURE_SET_VERSION &&
      receipt.assetManifestSha256 === ACCEPTED_ASSET_MANIFEST_SHA256 &&
      receipt.assetCount === 20 &&
      receipt.acceptableCount === 20 &&
      receipt.outcome === "accepted" &&
      receipt.ownerAttested === true &&
      receipt.scope === "synthetic_assets_only" &&
      typeof assetAcceptance.receiptSha256 === "string" &&
      assetAcceptance.receiptSha256 === canonicalHash({
        receiptId: receipt.receiptId,
        recordedAt: receipt.recordedAt,
        fixtureSetVersion: receipt.fixtureSetVersion,
        assetManifestSha256: receipt.assetManifestSha256,
        assetCount: receipt.assetCount,
        acceptableCount: receipt.acceptableCount,
        outcome: receipt.outcome,
        ownerAttested: receipt.ownerAttested,
        scope: receipt.scope
      }) &&
      validSha256(assetAcceptance.signatureHmacSha256) &&
      assetAcceptance.signatureHmacSha256 !== assetAcceptance.receiptSha256;
  }
  return assetAcceptance.status === "not_recorded" &&
    assetAcceptance.fixtureSetVersion === ACCEPTED_FIXTURE_SET_VERSION &&
    assetAcceptance.assetManifestSha256 === null &&
    assetAcceptance.receipt === null &&
    assetAcceptance.receiptSha256 === null &&
    assetAcceptance.signatureHmacSha256 === null;
}

function validRestrictedCidr(value) {
  if (typeof value !== "string" || value === "0.0.0.0/0" || value === "::/0") return false;
  const [address, prefixText, extra] = value.split("/");
  const family = isIP(address);
  const prefix = Number(prefixText);
  return !extra && family === 4 && Number.isInteger(prefix) && prefix > 0 && prefix <= 32;
}

function validRestrictedCidrs(values) {
  if (!Array.isArray(values) || values.length === 0 || values.length > 8) return false;
  let addressBudget = 0;
  for (const value of values) {
    if (!validRestrictedCidr(value)) return false;
    const prefix = Number(value.split("/")[1]);
    addressBudget += 2 ** (32 - prefix);
    if (addressBudget > 32) return false;
  }
  return true;
}

function validHttpsOrigin(value) {
  if (typeof value !== "string" || value.includes("*")) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" &&
      parsed.origin === value &&
      parsed.username === "" &&
      parsed.password === "" &&
      parsed.search === "" &&
      parsed.hash === "";
  } catch {
    return false;
  }
}

function contentSecurityPolicyValue(blueprintSource) {
  const blueprint = parsedBlueprint(blueprintSource);
  const web = serviceByName(blueprint, "caseproof-synthetic-tester-web");
  if (!Array.isArray(web?.headers)) return null;
  const matches = web.headers.filter((header) => header?.name === "Content-Security-Policy");
  return matches.length === 1 && exactObjectKeys(matches[0], ["path", "name", "value"]) &&
    matches[0].path === "/*" && typeof matches[0].value === "string"
    ? matches[0].value
    : null;
}

function connectSources(blueprintSource) {
  const policy = contentSecurityPolicyValue(blueprintSource);
  if (policy === null) return null;
  const directives = policy.split(";").map((directive) => directive.trim()).filter(Boolean);
  const connect = directives.filter((directive) => directive.startsWith("connect-src "));
  return connect.length === 1 ? connect[0].split(/\s+/u).slice(1) : null;
}

function exactConnectSources(blueprintSource, expected) {
  const actual = connectSources(blueprintSource);
  return actual !== null && JSON.stringify(actual) === JSON.stringify(expected);
}

function exactReviewedEvidence(evidence, blueprintSource, status, now) {
  const providerHash = evidence?.auth?.providerConfigurationSha256;
  const providerOrigin = evidence?.auth?.providerOrigin;
  const providerConfiguration = evidence?.auth?.providerConfiguration;
  const cidrs = evidence?.ingress?.operatorCidrs;
  const providerCapability = evidence?.ingress?.providerCapability;
  const providerCapabilityHash = evidence?.ingress?.providerCapabilitySha256;
  return Boolean(
    evidence &&
      Object.keys(evidence).sort().join(",") ===
        [
          "auth",
          "assetAcceptance",
          "backendOrigin",
          "blueprintSha256",
          "contractVersion",
          "dataBoundary",
          "environmentLabel",
          "ingress",
          "provider",
          "providerReady",
          "reviewedAt",
          "status",
          "webOrigin"
        ].sort().join(",") &&
      evidence.contractVersion === 3 &&
      evidence.status === status &&
      evidence.dataBoundary === "synthetic_fixture_only" &&
      evidence.environmentLabel === EXPECTED.environmentLabel &&
      evidence.webOrigin === EXPECTED.webOrigin &&
      evidence.backendOrigin === EXPECTED.backendOrigin &&
      evidence.blueprintSha256 === sha256(blueprintSource) &&
      evidence.provider === "render" &&
      evidence.providerReady === true &&
      validRecentTimestamp(evidence.reviewedAt, now) &&
      Array.isArray(cidrs) &&
      cidrs.length > 0 &&
      new Set(cidrs).size === cidrs.length &&
      validRestrictedCidrs(cidrs) &&
      validProviderCapability(providerCapability, now) &&
      Date.parse(providerCapability.verifiedAt) <= Date.parse(evidence.reviewedAt) &&
      typeof providerCapabilityHash === "string" &&
      providerCapabilityHash === canonicalHash(canonicalProviderCapability(providerCapability)) &&
      JSON.stringify(evidence.ingress) ===
        JSON.stringify({
          control: "cidr_allowlist",
          defaultDeny: true,
          scope: "backend_web",
          rulesReviewed: true,
          operatorCidrs: cidrs,
          providerCapability,
          providerCapabilitySha256: providerCapabilityHash
        }) &&
      validHttpsOrigin(providerOrigin) &&
      validProviderConfiguration(providerConfiguration, providerOrigin) &&
      typeof providerHash === "string" &&
      providerHash === canonicalHash(canonicalProviderConfiguration(providerConfiguration)) &&
      JSON.stringify(evidence.auth) ===
        JSON.stringify({
          mode: "oidc",
          devAuthEnabled: false,
          syntheticIdpEnabled: false,
          roleClaim: "ccm_role",
          roleShape: "exactly_one_scalar",
          allowedRoles: ["caseproof_tester"],
          mfaClaim: "amr",
          mfaRequiredValue: "mfa",
          providerOrigin,
          providerConfiguration,
          providerConfigurationSha256: providerHash
        }) &&
      exactAssetAcceptanceEvidence(
        evidence.assetAcceptance,
        status === "admitted" ? "admitted" : "health_only",
        now
      ) &&
      (status !== "admitted" ||
        Date.parse(evidence.assetAcceptance.receipt.recordedAt) <= Date.parse(evidence.reviewedAt))
  );
}

function protectedAdmissionConfigurationMatches(evidence, env, now) {
  const assetAcceptance = evidence?.assetAcceptance;
  const providerConfiguration = evidence?.auth?.providerConfiguration;
  if (
    !exactAssetAcceptanceEvidence(assetAcceptance, "admitted", now) ||
    !providerConfiguration ||
    typeof env !== "object" ||
    env === null
  ) return false;
  const signingKey = env.CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY;
  const subjectSha256 = env.CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256;
  const emailSha256 = env.CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256;
  if (
    typeof signingKey !== "string" || signingKey.length < 32 ||
    env.OIDC_ISSUER !== providerConfiguration.issuer ||
    env.OIDC_JWKS_URL !== providerConfiguration.jwksUrl ||
    env.VITE_OIDC_AUTHORITY !== providerConfiguration.authority ||
    env.CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID !== providerConfiguration.clientId ||
    env.VITE_OIDC_CLIENT_ID !== providerConfiguration.clientId ||
    !validSha256(subjectSha256) || !validSha256(emailSha256) || subjectSha256 === emailSha256 ||
    env.CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256 !== assetAcceptance.assetManifestSha256 ||
    env.CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256 !== assetAcceptance.receiptSha256 ||
    env.CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON !== JSON.stringify(assetAcceptance)
  ) return false;
  const unsignedEvidence = {
    status: assetAcceptance.status,
    fixtureSetVersion: assetAcceptance.fixtureSetVersion,
    assetManifestSha256: assetAcceptance.assetManifestSha256,
    receipt: assetAcceptance.receipt,
    receiptSha256: assetAcceptance.receiptSha256
  };
  const expected = createHmac("sha256", signingKey)
    .update(JSON.stringify(unsignedEvidence), "utf8")
    .digest("hex");
  return timingSafeEqual(
    Buffer.from(assetAcceptance.signatureHmacSha256, "hex"),
    Buffer.from(expected, "hex")
  );
}

function exactAdmittedEvidence(evidence, blueprintSource, now) {
  return exactReviewedEvidence(evidence, blueprintSource, "admitted", now);
}

function exactHealthOnlyEvidence(evidence, blueprintSource, now) {
  return exactReviewedEvidence(evidence, blueprintSource, "health_only", now);
}

function serviceAllowlistSources(blueprintSource, serviceName) {
  const blueprint = parsedBlueprint(blueprintSource);
  const service = serviceByName(blueprint, serviceName);
  if (!Array.isArray(service?.ipAllowList)) return null;
  const sources = [];
  for (const rule of service.ipAllowList) {
    if (
      !exactObjectKeys(rule, ["source", "description"]) ||
      typeof rule.source !== "string" ||
      typeof rule.description !== "string" ||
      rule.description.trim() === ""
    ) return null;
    sources.push(rule.source);
  }
  return sources;
}

export function validateDormantSyntheticTesterAdmission({ blueprintSource, evidence }) {
  const failures = [];
  if (!exactEvidence(evidence, blueprintSource)) failures.push("ADMISSION_EVIDENCE");
  const shape = exactBlueprintShape(blueprintSource, "dormant");
  if (!shape || !Array.isArray(shape.backend.ipAllowList) || shape.backend.ipAllowList.length !== 0 ||
    !Array.isArray(shape.web.ipAllowList) || shape.web.ipAllowList.length !== 0) failures.push("BLUEPRINT_RESOURCES");
  if (normalized(blueprintSource).includes("      - key: DATABASE_URL\n") || normalized(blueprintSource).includes("fromDatabase:")) {
    failures.push("BLUEPRINT_BOUNDARY");
  }
  if (!exactConnectSources(blueprintSource, ["'self'", EXPECTED.backendOrigin])) {
    failures.push("BLUEPRINT_CSP");
  }
  const unique = [...new Set(failures)].sort();
  return { ok: unique.length === 0, mode: "dormant", failures: unique };
}

export function validateHealthOnlySyntheticTesterAdmission({ blueprintSource, evidence, now = Date.now() }) {
  const failures = [];
  if (!exactHealthOnlyEvidence(evidence, blueprintSource, now)) failures.push("ADMISSION_EVIDENCE");
  const shape = exactBlueprintShape(blueprintSource, "health_only");
  const cidrs = Array.isArray(evidence?.ingress?.operatorCidrs) ? evidence.ingress.operatorCidrs : [];
  const backendAllowlist = serviceAllowlistSources(
    blueprintSource,
    "caseproof-synthetic-tester-backend"
  );
  const webAllowlist = serviceAllowlistSources(
    blueprintSource,
    "caseproof-synthetic-tester-web"
  );
  if (
    !shape ||
    backendAllowlist === null ||
    webAllowlist === null ||
    backendAllowlist.length === 0 ||
    webAllowlist.length === 0 ||
    JSON.stringify(backendAllowlist) !== JSON.stringify(cidrs) ||
    JSON.stringify(webAllowlist) !== JSON.stringify(cidrs)
  ) {
    failures.push("BLUEPRINT_RESOURCES");
  }
  if (normalized(blueprintSource).includes("      - key: DATABASE_URL\n") || normalized(blueprintSource).includes("fromDatabase:")) {
    failures.push("BLUEPRINT_BOUNDARY");
  }
  if (!exactConnectSources(blueprintSource, ["'self'", EXPECTED.backendOrigin])) {
    failures.push("BLUEPRINT_CSP");
  }
  const unique = [...new Set(failures)].sort();
  return { ok: unique.length === 0, mode: "health_only", failures: unique };
}

export function validateAdmittedSyntheticTesterAdmission({
  blueprintSource,
  evidence,
  protectedConfiguration,
  now = Date.now()
}) {
  const failures = [];
  if (!exactAdmittedEvidence(evidence, blueprintSource, now)) failures.push("ADMISSION_EVIDENCE");
  if (!protectedAdmissionConfigurationMatches(evidence, protectedConfiguration, now)) {
    failures.push("PROTECTED_CONFIGURATION");
  }
  const shape = exactBlueprintShape(blueprintSource, "admitted");
  const cidrs = Array.isArray(evidence?.ingress?.operatorCidrs) ? evidence.ingress.operatorCidrs : [];
  const backendAllowlist = serviceAllowlistSources(
    blueprintSource,
    "caseproof-synthetic-tester-backend"
  );
  const webAllowlist = serviceAllowlistSources(
    blueprintSource,
    "caseproof-synthetic-tester-web"
  );
  if (
    !shape ||
    backendAllowlist === null ||
    webAllowlist === null ||
    backendAllowlist.length === 0 ||
    webAllowlist.length === 0 ||
    JSON.stringify(backendAllowlist) !== JSON.stringify(cidrs) ||
    JSON.stringify(webAllowlist) !== JSON.stringify(cidrs)
  ) {
    failures.push("BLUEPRINT_RESOURCES");
  }
  if (normalized(blueprintSource).includes("      - key: DATABASE_URL\n") || normalized(blueprintSource).includes("fromDatabase:")) {
    failures.push("BLUEPRINT_BOUNDARY");
  }
  const providerOrigin = evidence?.auth?.providerOrigin;
  if (
    !validHttpsOrigin(providerOrigin) ||
    !exactConnectSources(blueprintSource, ["'self'", EXPECTED.backendOrigin, providerOrigin])
  ) {
    failures.push("BLUEPRINT_CSP");
  }
  const unique = [...new Set(failures)].sort();
  return { ok: unique.length === 0, mode: "admitted", failures: unique };
}

export async function main(argv = process.argv.slice(2), options = {}) {
  const write = options.write ?? ((line) => console.log(line));
  const mode = argv[0];
  const validMode = ["--expect-dormant", "--expect-health-only", "--expect-admitted"].includes(mode);
  const usesDefaultPaths = argv.length === 1;
  const usesExplicitPaths = argv.length === 5 &&
    argv[1] === "--blueprint-path" && typeof argv[2] === "string" && argv[2].length > 0 &&
    argv[3] === "--evidence-path" && typeof argv[4] === "string" && argv[4].length > 0;
  if (!validMode || (!usesDefaultPaths && !usesExplicitPaths)) {
    write("CASEPROOF_SYNTHETIC_TESTER_ADMISSION");
    write("MODE=INVALID");
    write("DECISION=BLOCKED");
    write("REASONS=PREFLIGHT_MODE");
    return 2;
  }
  try {
    const read = options.readFile ?? readFile;
    const blueprintPath = options.blueprintPath ?? (usesExplicitPaths ? argv[2] : TESTER_BLUEPRINT_PATH);
    const evidencePath = options.evidencePath ?? (usesExplicitPaths ? argv[4] : TESTER_EVIDENCE_PATH);
    const blueprintSource = await read(blueprintPath, "utf8");
    const evidence = JSON.parse(await read(evidencePath, "utf8"));
    const result = mode === "--expect-admitted"
      ? validateAdmittedSyntheticTesterAdmission({
          blueprintSource,
          evidence,
          protectedConfiguration: options.env ?? process.env,
          now: options.now ?? Date.now()
        })
      : mode === "--expect-health-only"
        ? validateHealthOnlySyntheticTesterAdmission({
            blueprintSource,
            evidence,
            now: options.now ?? Date.now()
          })
        : validateDormantSyntheticTesterAdmission({ blueprintSource, evidence });
    write("CASEPROOF_SYNTHETIC_TESTER_ADMISSION");
    write(`MODE=${result.mode.toUpperCase()}`);
    write(`DECISION=${result.ok ? "PASS" : "BLOCKED"}`);
    if (!result.ok) write(`REASONS=${result.failures.join(",")}`);
    return result.ok ? 0 : 1;
  } catch {
    write("CASEPROOF_SYNTHETIC_TESTER_ADMISSION");
    write("MODE=INVALID");
    write("DECISION=BLOCKED");
    write("REASONS=PREFLIGHT_INPUT");
    return 2;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = await main();
}
