import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  createPinnedCaseProofFetch,
  loadApprovedCaseProofTargets,
  validateApprovedHostedSyntheticTarget
} from "./caseproof-hosted-synthetic-target.mjs";
import {
  CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV,
  loadHostedOidcTokenBundle
} from "./caseproof-hosted-oidc-token-bundle.mjs";
import { syntheticSmokeCase } from "./web-sync-production-smoke.mjs";

export const SYNTHETIC_STAGING_LABEL = "ccm-caseproof-synthetic-staging";
export const SYNTHETIC_STAGING_WEB_URL = "http://localhost:5174";
export const SYNTHETIC_STAGING_BACKEND_URL = "http://localhost:8789";
export const SYNTHETIC_STAGING_ISSUER = "http://localhost:8789/synthetic-oidc";
export const SYNTHETIC_STAGING_CLIENT_ID = "ccm-caseproof-synthetic-staging-web";
export const SYNTHETIC_STAGING_AUDIENCE = "ccm-caseproof-synthetic-staging-api";
export const ONBOARDING_STEPS = [
  "review-demo-workflow",
  "inspect-packet-readiness",
  "review-closed-actions",
  "identify-next-safe-action"
];
export const REVIEW_CHECKPOINTS = ["intake", "evidence", "missing", "route", "review"];
export const SYNTHETIC_STAGING_API_HANDOFF_TRANSITION_EVENT_COUNT = 18;
export const SYNTHETIC_VISION_SCHEMA_VERSION = "caseproof.syntheticDentalEvidenceReview.v2";
export const SYNTHETIC_VISION_FIXTURE_IDS = Object.freeze([
  "synthetic-evidence-case-01-v2",
  "synthetic-evidence-case-02-v2",
  "synthetic-evidence-case-03-v2",
  "synthetic-evidence-case-04-v2"
]);
export const SYNTHETIC_VISION_SOURCE_IDS = Object.freeze(
  Array.from({ length: 5 }, (_, index) => `source-${String(index + 1).padStart(2, "0")}`)
);

const PNG_SIGNATURE = Object.freeze([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MINIMUM_SYNTHETIC_SOURCE_BYTES = 1024;

const PRODUCTION_LIKE = /(?:\bprod(?:uction)?\b|render\.com|onrender\.com|cliniccasemanager\.app)/iu;
const WORKSPACE_PATH = "/v1/caseproof/synthetic-trial-workspace";
const INVITE_PREVIEW_PATH = `${WORKSPACE_PATH}/invite-preview`;
const INVITATION_PATH = `${WORKSPACE_PATH}/invitation`;
const INVITATION_ACCEPT_PATH = "/v1/caseproof/synthetic-trial-invitations/accept";
const ONBOARDING_PATH = `${WORKSPACE_PATH}/onboarding-progress`;
const CASE_SUMMARIES_PATH = `${WORKSPACE_PATH}/case-summaries`;
const LAB_ROUTE_PATH = `${WORKSPACE_PATH}/lab-route`;
const REVIEW_PROGRESS_PATH = `${WORKSPACE_PATH}/review-progress`;
const MISSING_INFORMATION_RESOLUTION_PATH = `${WORKSPACE_PATH}/missing-information-resolution`;
const PRODUCTION_HOLD_CHOICE_PATH = `${WORKSPACE_PATH}/production-hold-choice`;
const HANDOFF_REHEARSALS_PATH = `${WORKSPACE_PATH}/handoff-rehearsals`;
const REPORT_BACK_PATH = `${WORKSPACE_PATH}/report-back`;
const PARTICIPANT_REPORT_BACK_PATH = `${WORKSPACE_PATH}/participant-report-back`;
const EVALUATION_RECEIPT_PATH = `${WORKSPACE_PATH}/evaluation-receipt`;
const OBSERVATION_PATH = `${WORKSPACE_PATH}/internal-observation`;
const FOLLOW_UP_RETEST_PATH = `${WORKSPACE_PATH}/follow-up-retest`;
const SNAPSHOT_PATH = `${WORKSPACE_PATH}/snapshot`;
const LAB_DIRECTORY_PATH = "/v1/caseproof/lab-directory";
export const SYNTHETIC_STAGING_HOSTED_MUTATIONS = Object.freeze([
  "POST /v1/cdl-cases",
  "PUT /v1/cdl-cases/:uuid",
  "DELETE /v1/cdl-cases/:uuid",
  `POST ${WORKSPACE_PATH}`,
  `DELETE ${WORKSPACE_PATH}`,
  `PUT ${ONBOARDING_PATH}`,
  `PUT ${REVIEW_PROGRESS_PATH}/:uuid`,
  `PUT ${MISSING_INFORMATION_RESOLUTION_PATH}/:uuid`,
  `PUT ${PRODUCTION_HOLD_CHOICE_PATH}/:uuid`,
  `PUT ${HANDOFF_REHEARSALS_PATH}/:uuid`,
  `PUT ${REPORT_BACK_PATH}`,
  `PUT ${EVALUATION_RECEIPT_PATH}`,
  `PUT ${OBSERVATION_PATH}`,
  `PUT ${FOLLOW_UP_RETEST_PATH}`,
  `POST ${INVITE_PREVIEW_PATH}`,
  `PUT ${INVITE_PREVIEW_PATH}`,
  `PATCH ${INVITE_PREVIEW_PATH}`,
  `DELETE ${INVITE_PREVIEW_PATH}`,
  `POST ${INVITATION_PATH}`,
  `PUT ${INVITATION_PATH}`,
  `POST ${INVITATION_ACCEPT_PATH}`,
  `POST ${LAB_DIRECTORY_PATH}`,
  `PUT ${LAB_DIRECTORY_PATH}`,
  `PATCH ${LAB_DIRECTORY_PATH}`,
  `DELETE ${LAB_DIRECTORY_PATH}`,
  `POST ${LAB_DIRECTORY_PATH}/:uuid`,
  `PUT ${LAB_DIRECTORY_PATH}/:uuid`,
  `PATCH ${LAB_DIRECTORY_PATH}/:uuid`,
  `DELETE ${LAB_DIRECTORY_PATH}/:uuid`,
  `POST ${LAB_ROUTE_PATH}`,
  `PUT ${LAB_ROUTE_PATH}`,
  `PATCH ${LAB_ROUTE_PATH}`,
  `DELETE ${LAB_ROUTE_PATH}`
]);
const REPORT_BACK_CHOICES = {
  workflowClarity: "clear",
  packetEvidenceClarity: "needs_follow_up",
  missingInformationClarity: "clear",
  routeOwnerClarity: "needs_follow_up",
  trialReadoutClarity: "clear"
};
const PARTICIPANT_REPORT_BACK_CHOICES = {
  workflowClarity: "clear",
  packetEvidenceClarity: "clear",
  missingInformationClarity: "clear",
  routeOwnerClarity: "clear",
  trialReadoutClarity: "clear"
};
const EVALUATION_RECEIPT_KEYS = [
  "approval",
  "contractVersion",
  "evaluationVersion",
  "humanVerification",
  "phi",
  "production",
  "receiptType",
  "recordedAt",
  "sourceReportBackRevision",
  "staging",
  "status",
  "synthetic",
  "workspaceId"
];
const OBSERVATION_KEYS = [
  "approval",
  "contractVersion",
  "facilitatedSessionContext",
  "frictionCategories",
  "independentHumanIdentity",
  "observationScope",
  "observationVersion",
  "outsideLabValidation",
  "phi",
  "production",
  "recordedAt",
  "sessionConditions",
  "sourceReportBackRevision",
  "status",
  "workspaceId"
];
const FOLLOW_UP_RETEST_KEYS = [
  "approval",
  "attempt",
  "attemptLimit",
  "contractVersion",
  "facilitatedSessionContext",
  "focusCategories",
  "independentHumanIdentity",
  "observationScope",
  "outsideLabValidation",
  "phi",
  "preparedAt",
  "production",
  "retestVersion",
  "sourceReportBackRevision",
  "status",
  "workspaceId"
];
const INVITATION_CLAIM_CODE_PATTERN = /^CPTRIAL-[A-Z2-9]{24}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const SYNTHETIC_STAGING_PROFILES = new Set(["exact_local", "hosted_synthetic"]);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function safeError(message) {
  return new Error(message);
}

function parseExactUrl(name, raw, expected, failures) {
  const value = trim(raw) || expected;
  try {
    const url = new URL(value);
    if (url.toString().replace(/\/$/u, "") !== expected || PRODUCTION_LIKE.test(value)) {
      failures.push({ name, action: `${name} must be the isolated localhost synthetic staging target.` });
    }
    return url;
  } catch {
    failures.push({ name, action: `${name} must be a valid isolated localhost URL.` });
    return undefined;
  }
}

export function validateSyntheticStagingEnv(
  inputEnv = process.env,
  approvedTargets = { contractVersion: 1, targets: [] }
) {
  const env = { ...inputEnv };
  const failures = [];
  const label = trim(env.CASEPROOF_SYNTHETIC_STAGING_LABEL);
  const profile = trim(env.CASEPROOF_SYNTHETIC_STAGING_PROFILE).toLowerCase() || "exact_local";
  if (!SYNTHETIC_STAGING_PROFILES.has(profile)) {
    failures.push({
      name: "CASEPROOF_SYNTHETIC_STAGING_PROFILE",
      action: "Use exact_local or the separately approved hosted_synthetic profile."
    });
  }
  if (profile === "exact_local" && (label !== SYNTHETIC_STAGING_LABEL || PRODUCTION_LIKE.test(label))) {
    failures.push({
      name: "CASEPROOF_SYNTHETIC_STAGING_LABEL",
      action: `Set CASEPROOF_SYNTHETIC_STAGING_LABEL exactly to ${SYNTHETIC_STAGING_LABEL}.`
    });
  }
  if (trim(env.NODE_ENV).toLowerCase() === "production") {
    failures.push({ name: "NODE_ENV", action: "This runner refuses NODE_ENV=production." });
  }

  let webUrl;
  let backendUrl;
  let issuer;
  if (profile === "hosted_synthetic") {
    const hosted = validateApprovedHostedSyntheticTarget(
      {
        hostedApproved: trim(env.CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED).toLowerCase() === "true",
        environmentLabel: label,
        webOrigin: env.SMOKE_WEB_URL,
        backendOrigin: env.SMOKE_BACKEND_URL
      },
      approvedTargets,
      {
        hostedApproved: "CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED",
        environmentLabel: "CASEPROOF_SYNTHETIC_STAGING_LABEL",
        webOrigin: "SMOKE_WEB_URL",
        backendOrigin: "SMOKE_BACKEND_URL",
        targetSeparation: "CASEPROOF_SYNTHETIC_STAGING_TARGET_SEPARATION",
        approvedTargets: "CASEPROOF_SYNTHETIC_STAGING_APPROVED_TARGETS"
      }
    );
    failures.push(...hosted.failures);
    webUrl = hosted.webUrl;
    backendUrl = hosted.backendUrl;
    for (const key of ["SMOKE_OIDC_ISSUER", "SMOKE_OIDC_CLIENT_ID", "SMOKE_OIDC_AUDIENCE"]) {
      if (trim(env[key])) {
        failures.push({
          name: key,
          action: "Hosted rehearsal authentication must come only from the protected external OIDC token bundle."
        });
      }
    }
    if (!trim(env[CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV])) {
      failures.push({
        name: CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV,
        action: "Provide the owner-only short-lived external OIDC token bundle path."
      });
    }
  } else {
    webUrl = parseExactUrl("SMOKE_WEB_URL", env.SMOKE_WEB_URL, SYNTHETIC_STAGING_WEB_URL, failures);
    backendUrl = parseExactUrl("SMOKE_BACKEND_URL", env.SMOKE_BACKEND_URL, SYNTHETIC_STAGING_BACKEND_URL, failures);
    issuer = parseExactUrl("SMOKE_OIDC_ISSUER", env.SMOKE_OIDC_ISSUER, SYNTHETIC_STAGING_ISSUER, failures);
  }
  const clientId = profile === "exact_local"
    ? trim(env.SMOKE_OIDC_CLIENT_ID) || SYNTHETIC_STAGING_CLIENT_ID
    : "";
  const audience = profile === "exact_local"
    ? trim(env.SMOKE_OIDC_AUDIENCE) || SYNTHETIC_STAGING_AUDIENCE
    : "";
  if (profile === "exact_local") {
    if (clientId !== SYNTHETIC_STAGING_CLIENT_ID || PRODUCTION_LIKE.test(clientId)) {
      failures.push({ name: "SMOKE_OIDC_CLIENT_ID", action: "Use the isolated synthetic staging OIDC client." });
    }
    if (audience !== SYNTHETIC_STAGING_AUDIENCE || PRODUCTION_LIKE.test(audience)) {
      failures.push({ name: "SMOKE_OIDC_AUDIENCE", action: "Use the isolated synthetic staging OIDC audience." });
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    env,
    mode: profile,
    label,
    webUrl,
    backendUrl,
    issuer,
    clientId,
    audience
  };
}

export function buildSyntheticStagingSmokePlan(
  inputEnv = process.env,
  approvedTargets = { contractVersion: 1, targets: [] }
) {
  const validation = validateSyntheticStagingEnv(inputEnv, approvedTargets);
  return {
    ...validation,
    checks: [
      "health",
      "web production load",
      "OIDC PKCE viewer/operator/admin",
      "OIDC PKCE same-actor viewer identity override",
      "OIDC PKCE synthetic lab participant identity override",
      "fixture-only dental vision sources",
      "synthetic-only OIDC MFA runtime posture",
      "synthetic-only seeded cases",
      "viewer/operator/admin role matrix and metadata-only audit",
      "operator workspace and onboarding",
      "actor-scoped synthetic case summaries",
      "report-back prerequisite gate",
      "handoff rehearsal default and review prerequisite",
      "operator packet review exact 3x5 checkpoints",
      "report-back handoff prerequisite gate",
      "operator handoff rehearsal exact 3x2 transitions",
      "same-actor viewer handoff read and PUT denial",
      "operator report-back default/PUT/stale-ETag",
      "same-actor viewer report-back exact GET and PUT denial",
      "owner evaluation receipt exact PUT/readback",
      "same-actor viewer evaluation receipt readback and PUT denial",
      "closed invite-preview write methods",
      "internal synthetic invitation claim",
      "participant persisted trial lifecycle",
      "participant evaluation receipt exact PUT/readback",
      "owner-visible participant report-back and evaluation receipt",
      "exact API handoff transition event budget",
      "cross-actor packet/report-back/evaluation isolation and reset"
    ]
  };
}

export function createPkcePair(random = randomBytes) {
  const verifier = random(32).toString("base64url");
  return {
    verifier,
    challenge: createHash("sha256").update(verifier).digest("base64url")
  };
}

export function buildAuthorizationUrl(plan, metadata, role, pkce, identityRole) {
  const url = new URL(metadata.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: plan.clientId,
    redirect_uri: `${plan.webUrl.origin}/auth/callback`,
    scope: "openid profile email",
    audience: plan.audience,
    state: `smoke-${role}`,
    nonce: `smoke-${role}`,
    code_challenge: pkce.challenge,
    code_challenge_method: "S256",
    role
  }).toString();
  if (identityRole !== undefined) {
    url.searchParams.set("identity_role", identityRole);
  }
  return url;
}

function headers(token, extra = {}) {
  return { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra };
}

async function readResponse(response) {
  const text = await response.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { response, json };
}

async function request(fetchImpl, url, init = {}) {
  return readResponse(await fetchImpl(url, init));
}

async function binaryRequest(fetchImpl, url, init = {}) {
  const response = await fetchImpl(url, init);
  return { response, bytes: new Uint8Array(await response.arrayBuffer()) };
}

function expectStatus(result, expected, label) {
  if (result.response.status !== expected) {
    throw safeError(`${label} returned an unexpected HTTP status.`);
  }
}

function expectOneOfStatuses(result, expected, label) {
  if (!expected.includes(result.response.status)) {
    throw safeError(`${label} returned an unexpected HTTP status.`);
  }
}

function requireCondition(condition, message) {
  if (!condition) throw safeError(message);
}

function requireUuid(value, message) {
  requireCondition(typeof value === "string" && UUID_PATTERN.test(value), message);
  return value;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function hasForbiddenAuditKey(value, forbiddenKeys) {
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenAuditKey(item, forbiddenKeys));
  }
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return Object.entries(value).some(
    ([key, nested]) => forbiddenKeys.has(key.toLowerCase()) || hasForbiddenAuditKey(nested, forbiddenKeys)
  );
}

export async function acquireSyntheticOidcToken(
  plan,
  role,
  fetchImpl = globalThis.fetch,
  createPkce = createPkcePair,
  identityRole
) {
  const discovery = await request(fetchImpl, `${plan.issuer.toString().replace(/\/$/u, "")}/.well-known/openid-configuration`);
  expectStatus(discovery, 200, "OIDC discovery");
  const metadata = discovery.json;
  requireCondition(metadata?.issuer === plan.issuer.toString().replace(/\/$/u, ""), "OIDC discovery issuer did not match the isolated issuer.");
  requireCondition(typeof metadata?.authorization_endpoint === "string" && typeof metadata?.token_endpoint === "string", "OIDC discovery was incomplete.");

  const pkce = createPkce();
  const authorize = buildAuthorizationUrl(plan, metadata, role, pkce, identityRole);
  const completeAuthorize = new URL(authorize);
  completeAuthorize.pathname = `${completeAuthorize.pathname.replace(/\/$/u, "")}/complete`;
  const completed = await request(fetchImpl, completeAuthorize, { redirect: "manual", headers: { Accept: "text/html" } });
  expectStatus(completed, 302, "OIDC synthetic authorization");
  const location = completed.response.headers.get("location");
  requireCondition(Boolean(location), "OIDC synthetic authorization did not return a callback.");
  const callback = new URL(location, plan.webUrl);
  requireCondition(callback.origin === plan.webUrl.origin && callback.pathname === "/auth/callback", "OIDC callback escaped the isolated web target.");
  requireCondition(callback.searchParams.get("state") === `smoke-${role}`, "OIDC callback state did not match.");
  const code = callback.searchParams.get("code");
  requireCondition(Boolean(code), "OIDC callback did not include an authorization code.");

  const token = await request(fetchImpl, metadata.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: plan.clientId,
      redirect_uri: `${plan.webUrl.origin}/auth/callback`,
      code,
      code_verifier: pkce.verifier
    }).toString()
  });
  expectStatus(token, 200, "OIDC token exchange");
  requireCondition(typeof token.json?.access_token === "string" && token.json.access_token.length > 20, "OIDC token exchange did not return an access token.");
  return token.json.access_token;
}

async function authenticatedRequest(fetchImpl, plan, token, path, init = {}) {
  return request(fetchImpl, new URL(path, plan.backendUrl), {
    ...init,
    headers: headers(token, {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {})
    })
  });
}

async function authenticatedBinaryRequest(fetchImpl, plan, token, path, init = {}) {
  return binaryRequest(fetchImpl, new URL(path, plan.backendUrl), {
    ...init,
    headers: headers(token, init.headers ?? {})
  });
}

export function requireExactSyntheticVisionFixtureRegistry(payload) {
  requireCondition(
    payload?.schemaVersion === SYNTHETIC_VISION_SCHEMA_VERSION && Array.isArray(payload.fixtures),
    "CaseProof dental vision fixture registry schema was not exact."
  );
  requireCondition(
    JSON.stringify(payload.fixtures.map((fixture) => fixture?.fixtureId)) ===
      JSON.stringify(SYNTHETIC_VISION_FIXTURE_IDS),
    "CaseProof dental vision fixture IDs were not the exact allowlisted set."
  );
  for (const fixture of payload.fixtures) {
    requireCondition(
      Array.isArray(fixture.evidenceAssets) &&
        JSON.stringify(fixture.evidenceAssets.map((asset) => asset?.sourceId)) ===
          JSON.stringify(SYNTHETIC_VISION_SOURCE_IDS),
      "CaseProof dental vision source IDs were not the exact allowlisted set."
    );
  }
  return payload.fixtures;
}

export function requireSyntheticVisionPngSource(result) {
  expectStatus(result, 200, "CaseProof dental vision source image");
  requireCondition(
    String(result.response.headers.get("content-type") ?? "").startsWith("image/png"),
    "CaseProof dental vision source did not return PNG content."
  );
  requireCondition(
    result.bytes.length >= MINIMUM_SYNTHETIC_SOURCE_BYTES &&
      PNG_SIGNATURE.every((byte, index) => result.bytes[index] === byte),
    "CaseProof dental vision source did not return a complete PNG payload."
  );
}

async function saveParticipantPacketReview(
  fetchImpl,
  plan,
  token,
  workspaceId,
  entry,
  missingInformationPacket,
  label
) {
  if (!missingInformationPacket) {
    return authenticatedRequest(
      fetchImpl,
      plan,
      token,
      `${REVIEW_PROGRESS_PATH}/${entry.summaryId}`,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:${entry.summaryId}:0"` },
        body: JSON.stringify({ completedCheckpointIds: REVIEW_CHECKPOINTS })
      }
    );
  }

  const reviewedMissingInformation = await authenticatedRequest(
    fetchImpl,
    plan,
    token,
    `${REVIEW_PROGRESS_PATH}/${entry.summaryId}`,
    {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:${entry.summaryId}:0"` },
      body: JSON.stringify({ completedCheckpointIds: REVIEW_CHECKPOINTS.slice(0, 3) })
    }
  );
  expectStatus(reviewedMissingInformation, 200, `${label} missing-information checkpoint save`);
  requireCondition(
    reviewedMissingInformation.json?.progress?.revision === 1,
    `${label} missing-information checkpoint revision was not recorded.`
  );

  const resolution = await authenticatedRequest(
    fetchImpl,
    plan,
    token,
    `${MISSING_INFORMATION_RESOLUTION_PATH}/${entry.summaryId}`,
    {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:${entry.summaryId}:1"` }
    }
  );
  expectStatus(resolution, 201, `${label} synthetic missing-information resolution`);
  requireCondition(
    resolution.json?.resolution?.workspaceId === workspaceId &&
      resolution.json?.resolution?.summaryId === entry.summaryId &&
      resolution.json?.resolution?.resolutionState === "recorded" &&
      resolution.json?.resolution?.sourceReviewRevision === 1,
    `${label} synthetic missing-information resolution was not exact.`
  );

  const productionHold = await authenticatedRequest(
    fetchImpl,
    plan,
    token,
    `${PRODUCTION_HOLD_CHOICE_PATH}/${entry.summaryId}`,
    {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:${entry.summaryId}:0"` },
      body: JSON.stringify({ choice: "continue_human_review" })
    }
  );
  expectStatus(productionHold, 201, `${label} synthetic production-hold continue`);
  requireCondition(
    productionHold.json?.productionHoldChoice?.workspaceId === workspaceId &&
      productionHold.json?.productionHoldChoice?.summaryId === entry.summaryId &&
      productionHold.json?.productionHoldChoice?.choice === "continue_human_review" &&
      productionHold.json?.productionHoldChoice?.revision === 1,
    `${label} synthetic production-hold continue was not exact.`
  );

  return authenticatedRequest(
    fetchImpl,
    plan,
    token,
    `${REVIEW_PROGRESS_PATH}/${entry.summaryId}`,
    {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:${entry.summaryId}:1"` },
      body: JSON.stringify({ completedCheckpointIds: REVIEW_CHECKPOINTS })
    }
  );
}

function assertActor(result, role) {
  expectStatus(result, 200, `OIDC ${role} actor`);
  requireCondition(result.json?.authMode === "oidc" && result.json?.role === role, "OIDC actor posture did not match the requested role.");
}

function assertClosedInvitePreview(result) {
  expectStatus(result, 200, "Synthetic invite preview");
  const preview = result.json?.preview;
  requireCondition(
    preview?.delivery === "disabled" &&
      preview?.recipientAccess === "none" &&
      preview?.externalSharing === "disabled" &&
      preview?.production === "closed" &&
      preview?.phi === "excluded" &&
      preview?.uploads === "excluded" &&
      preview?.exchange === "excluded" &&
      preview?.aiRuntime === "excluded",
    "Synthetic invite preview did not preserve the closed posture."
  );
}

function assertSyntheticManualLabDirectory(result, label) {
  expectStatus(result, 200, label);
  const entries = result.json?.entries;
  requireCondition(Array.isArray(entries) && entries.length === 1, `${label} did not return exactly one lab.`);
  const entry = entries[0];
  requireUuid(entry?.id, `${label} did not return a UUID lab identifier.`);
  requireCondition(
    Object.keys(entry).sort().join(",") ===
      [
        "caseProofVerificationStatus",
        "connectionStatus",
        "displayName",
        "entryKind",
        "id",
        "manualPacketAllowed",
        "seamlessExchangeEligible",
        "synthetic"
      ].sort().join(",") &&
      entry.entryKind === "unmanaged_lab" &&
      entry.displayName === "Synthetic Review Lab" &&
      entry.connectionStatus === "active" &&
      entry.caseProofVerificationStatus === "not_applicable" &&
      entry.manualPacketAllowed === true &&
      entry.seamlessExchangeEligible === false &&
      entry.synthetic === true,
    `${label} did not preserve the minimized synthetic manual-review route.`
  );
  return entry;
}

function assertSyntheticPacketLabRoute(
  result,
  label,
  { expectedWorkspaceId, expectedLabDirectoryEntryId, expectedSummaryIds }
) {
  expectStatus(result, 200, label);
  requireCondition(
    Object.keys(result.json ?? {}).sort().join(",") === "labRoute,summaryBindings,workspaceId",
    `${label} returned an expanded top-level response.`
  );
  requireCondition(result.json.workspaceId === expectedWorkspaceId, `${label} was not workspace scoped.`);

  const route = result.json.labRoute;
  requireCondition(
    Object.keys(route ?? {}).sort().join(",") ===
      [
        "displayName",
        "labDirectoryEntryId",
        "manualPacketAllowed",
        "routeMode",
        "seamlessExchangeEligible",
        "synthetic"
      ].sort().join(",") &&
      route.labDirectoryEntryId === expectedLabDirectoryEntryId &&
      route.displayName === "Synthetic Review Lab" &&
      route.routeMode === "manual_review" &&
      route.manualPacketAllowed === true &&
      route.seamlessExchangeEligible === false &&
      route.synthetic === true,
    `${label} did not return the exact minimized manual-review lab route.`
  );

  const bindings = result.json.summaryBindings;
  requireCondition(
    Array.isArray(bindings) &&
      bindings.length === 3 &&
      bindings.every(
        (binding, index) =>
          Object.keys(binding ?? {}).sort().join(",") ===
            "displayOrder,labDirectoryEntryId,summaryId" &&
          binding.summaryId === expectedSummaryIds[index] &&
          binding.displayOrder === index + 1 &&
          binding.labDirectoryEntryId === expectedLabDirectoryEntryId
      ),
    `${label} did not bind the exact three actor-scoped summaries to the lab route.`
  );
  requireCondition(
    result.response.headers.get("cache-control") === "no-store, private" &&
      String(result.response.headers.get("vary") ?? "").includes("Authorization"),
    `${label} did not preserve private no-store response protection.`
  );
  return result.json;
}

function assertHandoffRehearsalCollection(
  result,
  label,
  { expectedWorkspaceId, expectedLabDirectoryEntryId, expectedSummaryIds, expectedStates, expectedFollowUp, expectedRevisions }
) {
  expectStatus(result, 200, label);
  requireCondition(
    Object.keys(result.json ?? {}).sort().join(",") === "rehearsals,workspaceId" &&
      result.json.workspaceId === expectedWorkspaceId,
    `${label} returned an expanded or cross-workspace response.`
  );
  const rehearsals = result.json.rehearsals;
  requireCondition(
    Array.isArray(rehearsals) &&
      rehearsals.length === 3 &&
      rehearsals.every(
        (item, index) =>
          Object.keys(item ?? {}).sort().join(",") ===
            [
              "displayOrder",
              "followUpRequired",
              "labDirectoryEntryId",
              "revision",
              "state",
              "summaryId",
              "workspaceId"
            ].sort().join(",") &&
          item.workspaceId === expectedWorkspaceId &&
          item.summaryId === expectedSummaryIds[index] &&
          item.displayOrder === index + 1 &&
          item.labDirectoryEntryId === expectedLabDirectoryEntryId &&
          item.state === expectedStates[index] &&
          item.followUpRequired === expectedFollowUp[index] &&
          item.revision === expectedRevisions[index]
      ),
    `${label} did not return the exact ordered packet/lab rehearsal projection.`
  );
  requireCondition(
    result.response.headers.get("cache-control") === "no-store, private" &&
      String(result.response.headers.get("vary") ?? "").includes("Authorization"),
    `${label} did not preserve private no-store response protection.`
  );
  return rehearsals;
}

function assertHandoffRehearsalItem(
  result,
  label,
  { expectedWorkspaceId, expectedSummaryId, expectedDisplayOrder, expectedLabDirectoryEntryId, expectedState, expectedFollowUp, expectedRevision }
) {
  expectStatus(result, 200, label);
  requireCondition(Object.keys(result.json ?? {}).join(",") === "rehearsal", `${label} returned an expanded response.`);
  const item = result.json.rehearsal;
  requireCondition(
    Object.keys(item ?? {}).sort().join(",") ===
      [
        "displayOrder",
        "followUpRequired",
        "labDirectoryEntryId",
        "revision",
        "state",
        "summaryId",
        "workspaceId"
      ].sort().join(",") &&
      item.workspaceId === expectedWorkspaceId &&
      item.summaryId === expectedSummaryId &&
      item.displayOrder === expectedDisplayOrder &&
      item.labDirectoryEntryId === expectedLabDirectoryEntryId &&
      item.state === expectedState &&
      item.followUpRequired === expectedFollowUp &&
      item.revision === expectedRevision &&
      result.response.headers.get("etag") === `"${expectedWorkspaceId}:${expectedSummaryId}:${expectedRevision}"`,
    `${label} did not return the exact packet/lab rehearsal DTO and ETag.`
  );
  return item;
}

function assertEvaluationReceipt(
  receipt,
  label,
  { expectedWorkspaceId, expectedSourceReportBackRevision }
) {
  const recordedAt = receipt?.recordedAt;
  requireCondition(
    Object.keys(receipt ?? {}).sort().join(",") === EVALUATION_RECEIPT_KEYS.join(",") &&
      receipt.workspaceId === expectedWorkspaceId &&
      receipt.contractVersion === 1 &&
      receipt.receiptType === "synthetic_trial_evaluation" &&
      receipt.status === "recorded" &&
      receipt.evaluationVersion === 1 &&
      receipt.synthetic === true &&
      receipt.sourceReportBackRevision === expectedSourceReportBackRevision &&
      typeof recordedAt === "string" &&
      !Number.isNaN(Date.parse(recordedAt)) &&
      new Date(recordedAt).toISOString() === recordedAt &&
      receipt.approval === "not_granted" &&
      receipt.humanVerification === "not_proven" &&
      receipt.staging === "not_started" &&
      receipt.production === "closed" &&
      receipt.phi === "excluded",
    `${label} did not return the exact minimized synthetic-only evaluation receipt.`
  );
  return receipt;
}

function assertEvaluationReceiptResponse(
  result,
  label,
  { expectedWorkspaceId, expectedSourceReportBackRevision }
) {
  expectStatus(result, 200, label);
  requireCondition(
    Object.keys(result.json ?? {}).join(",") === "evaluationReceipt",
    `${label} returned an expanded response.`
  );
  const receipt = assertEvaluationReceipt(result.json.evaluationReceipt, label, {
    expectedWorkspaceId,
    expectedSourceReportBackRevision
  });
  requireCondition(
    result.response.headers.get("cache-control") === "no-store, private" &&
      String(result.response.headers.get("vary") ?? "").includes("Authorization"),
    `${label} did not preserve private no-store response protection.`
  );
  return receipt;
}

function assertObservation(
  observation,
  label,
  {
    expectedWorkspaceId,
    expectedSourceReportBackRevision,
    expectedFrictionCategories = ["trial_entry", "readout_next_action"]
  }
) {
  const recordedAt = observation?.recordedAt;
  requireCondition(
    Object.keys(observation ?? {}).sort().join(",") === OBSERVATION_KEYS.join(",") &&
      observation.workspaceId === expectedWorkspaceId &&
      observation.contractVersion === 1 &&
      observation.observationVersion === 2 &&
      observation.facilitatedSessionContext === "assisted_rehearsal" &&
      observation.status === "recorded" &&
      observation.sourceReportBackRevision === expectedSourceReportBackRevision &&
      JSON.stringify(observation.frictionCategories) === JSON.stringify(expectedFrictionCategories) &&
      JSON.stringify(observation.sessionConditions) ===
        JSON.stringify({
          participantControlledBrowser: true,
          visibleGuidanceOnly: true,
          syntheticDataOnly: true
        }) &&
      typeof recordedAt === "string" &&
      !Number.isNaN(Date.parse(recordedAt)) &&
      new Date(recordedAt).toISOString() === recordedAt &&
      observation.observationScope === "facilitated_internal_synthetic" &&
      observation.independentHumanIdentity === "not_proven" &&
      observation.outsideLabValidation === "not_claimed" &&
      observation.approval === "not_granted" &&
      observation.production === "closed" &&
      observation.phi === "excluded" &&
      !hasForbiddenAuditKey(
        observation,
        new Set(["actorid", "userid", "participantid", "invitationid", "claimcode", "note", "freetext", "url", "screenshot"])
      ),
    `${label} did not return the exact de-identified internal synthetic observation.`
  );
  return observation;
}

function assertObservationResponse(
  result,
  label,
  {
    expectedStatus,
    expectedWorkspaceId,
    expectedSourceReportBackRevision,
    expectedFrictionCategories
  }
) {
  expectStatus(result, expectedStatus, label);
  requireCondition(
    Object.keys(result.json ?? {}).join(",") === "observation",
    `${label} returned an expanded response.`
  );
  return assertObservation(result.json.observation, label, {
    expectedWorkspaceId,
    expectedSourceReportBackRevision,
    expectedFrictionCategories
  });
}

function assertFollowUpRetest(
  followUpRetest,
  label,
  { expectedWorkspaceId, expectedSourceReportBackRevision }
) {
  const preparedAt = followUpRetest?.preparedAt;
  requireCondition(
    Object.keys(followUpRetest ?? {}).sort().join(",") === FOLLOW_UP_RETEST_KEYS.join(",") &&
      followUpRetest.workspaceId === expectedWorkspaceId &&
      followUpRetest.contractVersion === 1 &&
      followUpRetest.retestVersion === 1 &&
      followUpRetest.facilitatedSessionContext === "assisted_rehearsal" &&
      followUpRetest.status === "prepared" &&
      followUpRetest.sourceReportBackRevision === expectedSourceReportBackRevision &&
      JSON.stringify(followUpRetest.focusCategories) ===
        JSON.stringify(["trial_entry", "readout_next_action"]) &&
      typeof preparedAt === "string" &&
      !Number.isNaN(Date.parse(preparedAt)) &&
      new Date(preparedAt).toISOString() === preparedAt &&
      followUpRetest.attempt === 2 &&
      followUpRetest.attemptLimit === 2 &&
      followUpRetest.observationScope === "facilitated_internal_synthetic" &&
      followUpRetest.independentHumanIdentity === "not_proven" &&
      followUpRetest.outsideLabValidation === "not_claimed" &&
      followUpRetest.approval === "not_granted" &&
      followUpRetest.production === "closed" &&
      followUpRetest.phi === "excluded" &&
      !hasForbiddenAuditKey(
        followUpRetest,
        new Set(["actorid", "userid", "participantid", "invitationid", "claimcode", "note", "freetext", "url"])
      ),
    `${label} did not return the exact minimized bounded follow-up retest.`
  );
  return followUpRetest;
}

function assertFollowUpRetestResponse(
  result,
  label,
  { expectedStatus, expectedWorkspaceId, expectedSourceReportBackRevision }
) {
  expectStatus(result, expectedStatus, label);
  requireCondition(
    Object.keys(result.json ?? {}).join(",") === "followUpRetest",
    `${label} returned an expanded response.`
  );
  return assertFollowUpRetest(result.json.followUpRetest, label, {
    expectedWorkspaceId,
    expectedSourceReportBackRevision
  });
}

export async function runSyntheticStagingSmoke(
  plan,
  fetchImpl = globalThis.fetch,
  hostedTokenBundleOverride
) {
  if (!plan.ok) return { ok: false, checks: [], failures: plan.failures.map((failure) => failure.name) };
  const checks = [];
  const failures = [];
  let operatorToken;
  let sameActorViewerToken;
  let participantOperatorToken;
  let workspaceId;
  let operatorLabDirectoryEntryId;
  let invitationId;
  let invitationClaimCode;
  let operatorSummaryIds = [];
  let operatorReviewProgress;
  let operatorHandoffRehearsals = [];
  let operatorEvaluationReceipt;
  let participantEvaluationReceipt;
  let ownerObservation;
  let successfulHandoffTransitions = 0;
  let smokeCaseId;
  let smokePatientIdentifier;

  const check = async (label, operation) => {
    try {
      await operation();
      checks.push(label);
    } catch (error) {
      failures.push(error instanceof Error ? `${label}: ${error.message}` : `${label}: failed`);
    }
  };

  await check("health", async () => {
    const result = await request(fetchImpl, new URL("/health", plan.backendUrl), { headers: { Accept: "application/json" } });
    expectStatus(result, 200, "Backend health");
    requireCondition(result.json?.ok === true, "Backend health did not report ready.");
  });

  await check("web production load", async () => {
    const result = await request(fetchImpl, plan.webUrl, { headers: { Accept: "text/html" } });
    expectStatus(result, 200, "Web production load");
  });

  const tokens = {};
  if (plan.mode === "hosted_synthetic") {
    const bundle = hostedTokenBundleOverride ?? loadHostedOidcTokenBundle(plan.env);
    await check("external OIDC viewer/owner/participant/admin handoff", async () => {
      requireCondition(bundle.ok, "Protected external OIDC token bundle was unavailable.");
      tokens.viewer = bundle.tokens.viewer;
      tokens.operator = bundle.tokens.ownerOperator;
      tokens.admin = bundle.tokens.admin;
      operatorToken = tokens.operator;
      sameActorViewerToken = tokens.viewer;
      participantOperatorToken = bundle.tokens.participantOperator;

      const viewer = await authenticatedRequest(fetchImpl, plan, tokens.viewer, "/v1/me");
      const owner = await authenticatedRequest(fetchImpl, plan, operatorToken, "/v1/me");
      const participant = await authenticatedRequest(
        fetchImpl,
        plan,
        participantOperatorToken,
        "/v1/me"
      );
      const admin = await authenticatedRequest(fetchImpl, plan, tokens.admin, "/v1/me");
      assertHostedOidcActorSet({ viewer, owner, participant, admin });
    });
  } else {
    await check("OIDC PKCE viewer/operator/admin", async () => {
      for (const role of ["viewer", "operator", "admin"]) {
        tokens[role] = await acquireSyntheticOidcToken(plan, role, fetchImpl);
        const actor = await authenticatedRequest(fetchImpl, plan, tokens[role], "/v1/me");
        assertActor(actor, role);
      }
      operatorToken = tokens.operator;
    });

    await check("OIDC PKCE same-actor viewer identity override", async () => {
      sameActorViewerToken = await acquireSyntheticOidcToken(
        plan,
        "viewer",
        fetchImpl,
        createPkcePair,
        "operator"
      );
      const actor = await authenticatedRequest(fetchImpl, plan, sameActorViewerToken, "/v1/me");
      assertActor(actor, "viewer");
      requireCondition(
        actor.json?.id === "synthetic-operator-staff" &&
          actor.json?.email === "operator.synthetic@example.invalid",
        "Same-actor viewer token did not retain the allowlisted operator synthetic identity."
      );
    });

    await check("OIDC PKCE synthetic lab participant identity override", async () => {
      participantOperatorToken = await acquireSyntheticOidcToken(
        plan,
        "operator",
        fetchImpl,
        createPkcePair,
        "viewer"
      );
      const actor = await authenticatedRequest(fetchImpl, plan, participantOperatorToken, "/v1/me");
      assertActor(actor, "operator");
      requireCondition(
        actor.json?.id === "synthetic-viewer-staff" &&
          actor.json?.email === "viewer.synthetic@example.invalid",
        "Synthetic lab participant token did not retain its distinct allowlisted synthetic identity."
      );
    });
  }

  await check("fixture-only dental vision sources", async () => {
    requireCondition(Boolean(tokens.admin), "Admin token was unavailable.");
    const fixtures = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      "/v1/internal/caseproof/synthetic-vision/fixtures"
    );
    expectStatus(fixtures, 200, "CaseProof dental vision fixture registry");
    const exactFixtures = requireExactSyntheticVisionFixtureRegistry(fixtures.json);
    for (const fixture of exactFixtures) {
      for (const asset of fixture.evidenceAssets) {
        const source = await authenticatedBinaryRequest(
          fetchImpl,
          plan,
          tokens.admin,
          `/v1/internal/caseproof/synthetic-vision/fixtures/${encodeURIComponent(fixture.fixtureId)}/assets/${encodeURIComponent(asset.sourceId)}`,
          { headers: { Accept: "image/png" } }
        );
        requireSyntheticVisionPngSource(source);
      }
    }
  });

  await check("synthetic-only OIDC MFA runtime posture", async () => {
    requireCondition(Boolean(tokens.viewer), "Viewer token was unavailable.");
    const result = await authenticatedRequest(fetchImpl, plan, tokens.viewer, "/v1/internal/caseproof/runtime-posture");
    expectStatus(result, 200, "CaseProof runtime posture");
    const posture = result.json;
    requireCondition(
      posture?.environment === "synthetic_staging" &&
        posture?.dataBoundary === "synthetic_only" &&
        posture?.auth?.mode === "oidc" &&
        posture?.auth?.mfa === "verified" &&
        posture?.gates?.accountsEnabled === true &&
        posture?.gates?.syntheticTrialWorkspaceEnabled === true &&
        posture?.gates?.syntheticCaseSummariesEnabled === true &&
        posture?.gates?.syntheticTrialReviewProgressEnabled === true &&
        posture?.gates?.labDirectoryEnabled === true &&
        posture?.gates?.externalExchangeEnabled === false &&
        posture?.gates?.productionEnabled === false &&
        posture?.actions?.workspaceResetAvailable === true &&
        posture?.actions?.sendingAvailable === false &&
        posture?.actions?.uploadsAvailable === false &&
        posture?.actions?.aiAvailable === false,
      "CaseProof runtime posture was not isolated synthetic staging with verified OIDC MFA."
    );
  });

  await check("synthetic-only seeded cases", async () => {
    requireCondition(Boolean(tokens.viewer), "Viewer token was unavailable.");
    const result = await authenticatedRequest(fetchImpl, plan, tokens.viewer, "/v1/cdl-cases");
    expectStatus(result, 200, "Seeded case list");
    requireCondition(Array.isArray(result.json?.data) && result.json.data.length > 0, "No seeded synthetic cases were available.");
    requireCondition(result.json.data.every((item) => String(item?.record?.patientIdentifier ?? "").includes("SYNTHETIC")), "Seeded case list was not synthetic-only.");
  });

  await check("viewer/operator/admin role matrix and metadata-only audit", async () => {
    requireCondition(Boolean(tokens.viewer && tokens.operator && tokens.admin), "Role tokens were unavailable.");
    const fixture = syntheticSmokeCase();
    smokePatientIdentifier = fixture.record.patientIdentifier;

    const viewerCreate = await authenticatedRequest(fetchImpl, plan, tokens.viewer, "/v1/cdl-cases", {
      method: "POST",
      body: JSON.stringify(fixture)
    });
    expectStatus(viewerCreate, 403, "Viewer case create denial");

    const created = await authenticatedRequest(fetchImpl, plan, tokens.operator, "/v1/cdl-cases", {
      method: "POST",
      body: JSON.stringify(fixture)
    });
    expectStatus(created, 201, "Operator synthetic case create");
    smokeCaseId = requireUuid(
      created.json?.sync?.stableId,
      "Operator case create did not return a UUID stable identifier."
    );

    const updatePayload = cloneJson(created.json);
    updatePayload.record.needsReview = !updatePayload.record.needsReview;
    updatePayload.sync.baseSyncVersion = created.json.sync.syncVersion;
    updatePayload.sync.updatedAt = new Date().toISOString();
    const updated = await authenticatedRequest(fetchImpl, plan, tokens.operator, `/v1/cdl-cases/${smokeCaseId}`, {
      method: "PUT",
      body: JSON.stringify(updatePayload)
    });
    expectStatus(updated, 200, "Operator synthetic case update");

    const stalePayload = cloneJson(created.json);
    stalePayload.record.priority = "urgent";
    stalePayload.sync.baseSyncVersion = created.json.sync.syncVersion;
    stalePayload.sync.updatedAt = new Date().toISOString();
    const stale = await authenticatedRequest(fetchImpl, plan, tokens.operator, `/v1/cdl-cases/${smokeCaseId}`, {
      method: "PUT",
      body: JSON.stringify(stalePayload)
    });
    expectStatus(stale, 409, "Synthetic stale-write conflict");
    requireCondition(stale.json?.code === "sync_conflict", "Stale write did not return the sync conflict contract.");

    const audit = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.viewer,
      `/v1/audit/cdl-cases/${smokeCaseId}`
    );
    expectStatus(audit, 200, "Synthetic audit lookup");
    requireCondition(Array.isArray(audit.json?.data) && audit.json.data.length >= 2, "Synthetic audit metadata was incomplete.");
    const forbiddenAuditKeys = new Set(["record", "payload", "patientidentifier", "notes", "attachments", "ocr"]);
    requireCondition(!hasForbiddenAuditKey(audit.json, forbiddenAuditKeys), "Synthetic audit contained a raw case field.");
    requireCondition(
      !JSON.stringify(audit.json).includes(smokePatientIdentifier),
      "Synthetic audit contained a patient identifier value."
    );

    const operatorArchive = await authenticatedRequest(fetchImpl, plan, tokens.operator, `/v1/cdl-cases/${smokeCaseId}`, {
      method: "DELETE"
    });
    expectStatus(operatorArchive, 403, "Operator archive denial");

    const adminArchive = await authenticatedRequest(fetchImpl, plan, tokens.admin, `/v1/cdl-cases/${smokeCaseId}`, {
      method: "DELETE"
    });
    expectStatus(adminArchive, 200, "Admin archive cleanup");
    smokeCaseId = undefined;
  });

  await check("viewer workspace write denial", async () => {
    const result = await authenticatedRequest(fetchImpl, plan, tokens.viewer, WORKSPACE_PATH, { method: "POST" });
    expectStatus(result, 403, "Viewer workspace create denial");
  });

  await check("operator workspace and onboarding", async () => {
    requireCondition(Boolean(operatorToken), "Operator token was unavailable.");
    const created = await authenticatedRequest(fetchImpl, plan, operatorToken, WORKSPACE_PATH, { method: "POST" });
    workspaceId = requireUuid(
      created.json?.workspace?.workspaceId,
      "Operator workspace create did not return a UUID workspace."
    );
    expectOneOfStatuses(created, [200, 201], "Operator workspace create");

    const current = await authenticatedRequest(fetchImpl, plan, operatorToken, ONBOARDING_PATH);
    expectStatus(current, 200, "Operator onboarding read");
    const etag = current.response.headers.get("etag");
    requireCondition(Boolean(etag), "Operator onboarding read did not return a revision.");
    const saved = await authenticatedRequest(fetchImpl, plan, operatorToken, ONBOARDING_PATH, {
      method: "PUT",
      headers: { "If-Match": etag },
      body: JSON.stringify({ completedStepIds: ONBOARDING_STEPS })
    });
    expectStatus(saved, 200, "Operator onboarding save");
    requireCondition(saved.json?.progress?.completedStepIds?.length === ONBOARDING_STEPS.length, "All required onboarding steps were not persisted.");

    const invite = await authenticatedRequest(fetchImpl, plan, operatorToken, INVITE_PREVIEW_PATH);
    assertClosedInvitePreview(invite);
  });

  await check("operator one-lab manual-review route", async () => {
    requireCondition(Boolean(operatorToken && workspaceId), "Operator workspace was unavailable for lab routing.");
    const listed = await authenticatedRequest(fetchImpl, plan, operatorToken, LAB_DIRECTORY_PATH);
    const entry = assertSyntheticManualLabDirectory(listed, "Operator synthetic lab directory");
    operatorLabDirectoryEntryId = entry.id;

    const detail = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      `${LAB_DIRECTORY_PATH}/${operatorLabDirectoryEntryId}`
    );
    expectStatus(detail, 200, "Operator synthetic lab detail");
    requireCondition(
      JSON.stringify(detail.json?.entry) === JSON.stringify(entry),
      "Operator synthetic lab detail did not match the minimized list DTO."
    );

    const spoofed = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      `${LAB_DIRECTORY_PATH}?accountId=00000000-0000-4000-8000-000000000099`
    );
    const spoofedEntry = assertSyntheticManualLabDirectory(spoofed, "Operator account-spoof-resistant lab directory");
    requireCondition(
      spoofedEntry.id === operatorLabDirectoryEntryId,
      "A client account query changed the actor-scoped lab directory."
    );

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const listMutation = await authenticatedRequest(
        fetchImpl,
        plan,
        operatorToken,
        LAB_DIRECTORY_PATH,
        { method }
      );
      expectStatus(listMutation, 404, `${method} synthetic lab directory list`);
      const detailMutation = await authenticatedRequest(
        fetchImpl,
        plan,
        operatorToken,
        `${LAB_DIRECTORY_PATH}/${operatorLabDirectoryEntryId}`,
        { method }
      );
      expectStatus(detailMutation, 404, `${method} synthetic lab directory detail`);
    }

    const unchanged = await authenticatedRequest(fetchImpl, plan, operatorToken, LAB_DIRECTORY_PATH);
    const unchangedEntry = assertSyntheticManualLabDirectory(
      unchanged,
      "Operator synthetic lab directory after closed write methods"
    );
    requireCondition(
      unchangedEntry.id === operatorLabDirectoryEntryId,
      "Closed lab-directory write methods changed the actor-scoped route."
    );
  });

  await check("actor-scoped synthetic case summaries", async () => {
    requireCondition(Boolean(operatorToken && workspaceId), "Operator workspace was unavailable for case summaries.");
    const result = await authenticatedRequest(fetchImpl, plan, operatorToken, CASE_SUMMARIES_PATH);
    expectStatus(result, 200, "Synthetic case summaries");
    requireCondition(result.json?.workspaceId === workspaceId, "Case summaries were not scoped to the operator workspace.");
    requireCondition(Array.isArray(result.json?.summaries) && result.json.summaries.length === 3, "Case summary fixture cardinality was not exact.");
    const forbiddenKeys = new Set(["patientidentifier", "providername", "doctorcaseid", "notes", "attachments", "ocr", "aioutput", "rawpayload"]);
    requireCondition(!hasForbiddenAuditKey(result.json, forbiddenKeys), "Case summaries exposed a forbidden field.");
    requireCondition(
      result.json.summaries.every((summary, index) => summary?.displayOrder === index + 1),
      "Case summaries were not in the expected deterministic order."
    );
    operatorSummaryIds = result.json.summaries.map((summary) =>
      requireUuid(summary?.summaryId, "Case summaries included a non-UUID identifier.")
    );
    requireCondition(
      operatorSummaryIds.length === 3 && new Set(operatorSummaryIds).size === 3,
      "Operator case summary identifiers were not unique."
    );
  });

  await check("operator summary-to-lab route binding", async () => {
    requireCondition(
      Boolean(
        operatorToken &&
          workspaceId &&
          operatorLabDirectoryEntryId &&
          operatorSummaryIds.length === 3
      ),
      "Operator workspace, lab, or summaries were unavailable for route binding."
    );
    const route = await authenticatedRequest(fetchImpl, plan, operatorToken, LAB_ROUTE_PATH);
    assertSyntheticPacketLabRoute(route, "Operator synthetic packet lab route", {
      expectedWorkspaceId: workspaceId,
      expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
      expectedSummaryIds: operatorSummaryIds
    });

    const spoofed = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      `${LAB_ROUTE_PATH}?workspaceId=00000000-0000-4000-8000-000000000099`
    );
    expectStatus(spoofed, 400, "Operator lab-route workspace query rejection");

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const closed = await authenticatedRequest(fetchImpl, plan, operatorToken, LAB_ROUTE_PATH, { method });
      expectStatus(closed, 404, `${method} synthetic packet lab route`);
    }

    const unchanged = await authenticatedRequest(fetchImpl, plan, operatorToken, LAB_ROUTE_PATH);
    assertSyntheticPacketLabRoute(unchanged, "Operator synthetic packet lab route after closed methods", {
      expectedWorkspaceId: workspaceId,
      expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
      expectedSummaryIds: operatorSummaryIds
    });
  });

  await check("report-back prerequisite gate", async () => {
    requireCondition(Boolean(operatorToken && workspaceId), "Operator workspace was unavailable for report-back prerequisite checks.");
    const result = await authenticatedRequest(fetchImpl, plan, operatorToken, REPORT_BACK_PATH);
    expectStatus(result, 409, "Report-back before packet review completion");
    requireCondition(
      result.json?.error === "report_back_prerequisite_required",
      "Report-back before packet review completion did not return the prerequisite error."
    );
  });

  await check("handoff rehearsal default and review prerequisite", async () => {
    requireCondition(
      Boolean(operatorToken && workspaceId && operatorLabDirectoryEntryId && operatorSummaryIds.length === 3),
      "Operator packet/lab scope was unavailable for handoff rehearsal prerequisite checks."
    );
    const current = await authenticatedRequest(fetchImpl, plan, operatorToken, HANDOFF_REHEARSALS_PATH);
    assertHandoffRehearsalCollection(current, "Operator handoff rehearsal default", {
      expectedWorkspaceId: workspaceId,
      expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
      expectedSummaryIds: operatorSummaryIds,
      expectedStates: ["not_started", "not_started", "not_started"],
      expectedFollowUp: [false, false, false],
      expectedRevisions: [0, 0, 0]
    });
    const denied = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      `${HANDOFF_REHEARSALS_PATH}/${operatorSummaryIds[0]}`,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:${operatorSummaryIds[0]}:0"` },
        body: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: false })
      }
    );
    expectStatus(denied, 409, "Handoff rehearsal before packet review completion");
    requireCondition(
      denied.json?.error === "handoff_rehearsal_prerequisite_required",
      "Handoff rehearsal before packet review completion did not return the prerequisite error."
    );
  });

  await check("operator packet review exact 3x5 checkpoints", async () => {
    requireCondition(Boolean(operatorToken && workspaceId), "Operator workspace was unavailable for packet review.");
    const current = await authenticatedRequest(fetchImpl, plan, operatorToken, REVIEW_PROGRESS_PATH);
    expectStatus(current, 200, "Operator packet review progress read");
    requireCondition(
      current.json?.workspaceId === workspaceId &&
        Array.isArray(current.json?.progress) &&
        current.json.progress.length === 3 &&
        current.json.progress.every(
          (entry, index) =>
            entry?.workspaceId === workspaceId &&
            entry?.summaryId === operatorSummaryIds[index] &&
            entry?.displayOrder === index + 1 &&
            Array.isArray(entry?.completedCheckpointIds) &&
            entry.completedCheckpointIds.length === 0 &&
            entry?.revision === 0
        ),
      "Operator packet review progress was not an empty actor-scoped set."
    );
    for (const entry of current.json.progress) {
      const initialEtag = `"${workspaceId}:${entry.summaryId}:${entry.revision}"`;
      const saved = await authenticatedRequest(
        fetchImpl,
        plan,
        operatorToken,
        `${REVIEW_PROGRESS_PATH}/${entry.summaryId}`,
        {
          method: "PUT",
          headers: { "If-Match": initialEtag },
          body: JSON.stringify({ completedCheckpointIds: REVIEW_CHECKPOINTS })
        }
      );
      expectStatus(saved, 200, "Operator packet review progress save");
      requireCondition(
        saved.json?.progress?.workspaceId === workspaceId &&
          saved.json.progress.summaryId === entry.summaryId &&
          saved.json.progress.completedCheckpointIds?.join(",") === REVIEW_CHECKPOINTS.join(",") &&
          saved.json.progress.revision === 1 &&
          saved.response.headers.get("etag") === `"${workspaceId}:${entry.summaryId}:1"`,
        "Operator packet review progress did not persist the exact five-checkpoint set."
      );
    }

    const stale = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      `${REVIEW_PROGRESS_PATH}/${current.json.progress[0].summaryId}`,
      {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:${current.json.progress[0].summaryId}:0"` },
      body: JSON.stringify({ completedCheckpointIds: REVIEW_CHECKPOINTS.slice(0, 4) })
      }
    );
    expectStatus(stale, 412, "Stale packet review progress save");
    requireCondition(stale.json?.error === "precondition_failed", "Stale packet review progress did not fail on its old ETag.");

    const persisted = await authenticatedRequest(fetchImpl, plan, operatorToken, REVIEW_PROGRESS_PATH);
    expectStatus(persisted, 200, "Operator packet review progress reload");
    requireCondition(
      persisted.json?.progress?.length === 3 &&
        persisted.json.progress.every(
          (entry, index) =>
            entry.summaryId === current.json.progress[index].summaryId &&
            entry.completedCheckpointIds.join(",") === REVIEW_CHECKPOINTS.join(",") &&
            entry.revision === 1
        ),
      "Operator packet review progress was not preserved as the exact 3x5 set after the stale write."
    );
    operatorReviewProgress = persisted.json.progress[0];
  });

  await check("report-back handoff prerequisite gate", async () => {
    requireCondition(Boolean(operatorToken && workspaceId), "Operator workspace was unavailable for the handoff prerequisite gate.");
    const result = await authenticatedRequest(fetchImpl, plan, operatorToken, REPORT_BACK_PATH);
    expectStatus(result, 409, "Report-back after review but before handoff rehearsal");
    requireCondition(
      result.json?.error === "report_back_prerequisite_required",
      "Report-back opened before all three packet handoff rehearsals were recorded."
    );
    const bypass = await authenticatedRequest(fetchImpl, plan, operatorToken, REPORT_BACK_PATH, {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:0"` },
      body: JSON.stringify(REPORT_BACK_CHOICES)
    });
    expectStatus(bypass, 409, "Report-back write bypass before handoff rehearsal");
    requireCondition(
      bypass.json?.error === "report_back_prerequisite_required",
      "Report-back PUT bypassed the conditional handoff prerequisite."
    );
  });

  await check("operator handoff rehearsal exact 3x2 transitions", async () => {
    requireCondition(
      Boolean(operatorToken && workspaceId && operatorLabDirectoryEntryId && operatorSummaryIds.length === 3),
      "Operator packet/lab scope was unavailable for handoff rehearsal transitions."
    );
    const skipped = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      `${HANDOFF_REHEARSALS_PATH}/${operatorSummaryIds[0]}`,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:${operatorSummaryIds[0]}:0"` },
        body: JSON.stringify({ state: "rehearsal_recorded", followUpRequired: true })
      }
    );
    expectStatus(skipped, 409, "Skipped handoff rehearsal transition");

    const followUpRequired = [false, true, false];
    for (let index = 0; index < operatorSummaryIds.length; index += 1) {
      const summaryId = operatorSummaryIds[index];
      const prepared = await authenticatedRequest(
        fetchImpl,
        plan,
        operatorToken,
        `${HANDOFF_REHEARSALS_PATH}/${summaryId}`,
        {
          method: "PUT",
          headers: { "If-Match": `"${workspaceId}:${summaryId}:0"` },
          body: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: followUpRequired[index] })
        }
      );
      assertHandoffRehearsalItem(prepared, "Prepared handoff rehearsal", {
        expectedWorkspaceId: workspaceId,
        expectedSummaryId: summaryId,
        expectedDisplayOrder: index + 1,
        expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
        expectedState: "rehearsal_prepared",
        expectedFollowUp: followUpRequired[index],
        expectedRevision: 1
      });
      successfulHandoffTransitions += 1;

      if (index === 0) {
        const stale = await authenticatedRequest(
          fetchImpl,
          plan,
          operatorToken,
          `${HANDOFF_REHEARSALS_PATH}/${summaryId}`,
          {
            method: "PUT",
            headers: { "If-Match": `"${workspaceId}:${summaryId}:0"` },
            body: JSON.stringify({ state: "rehearsal_recorded", followUpRequired: followUpRequired[index] })
          }
        );
        expectStatus(stale, 412, "Stale handoff rehearsal transition");
        requireCondition(stale.json?.error === "precondition_failed", "Stale handoff rehearsal did not fail on its old ETag.");

        const repeated = await authenticatedRequest(
          fetchImpl,
          plan,
          operatorToken,
          `${HANDOFF_REHEARSALS_PATH}/${summaryId}`,
          {
            method: "PUT",
            headers: { "If-Match": `"${workspaceId}:${summaryId}:1"` },
            body: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: followUpRequired[index] })
          }
        );
        expectStatus(repeated, 409, "Repeated handoff rehearsal transition");
      }

      const recorded = await authenticatedRequest(
        fetchImpl,
        plan,
        operatorToken,
        `${HANDOFF_REHEARSALS_PATH}/${summaryId}`,
        {
          method: "PUT",
          headers: { "If-Match": `"${workspaceId}:${summaryId}:1"` },
          body: JSON.stringify({ state: "rehearsal_recorded", followUpRequired: followUpRequired[index] })
        }
      );
      assertHandoffRehearsalItem(recorded, "Recorded handoff rehearsal", {
        expectedWorkspaceId: workspaceId,
        expectedSummaryId: summaryId,
        expectedDisplayOrder: index + 1,
        expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
        expectedState: "rehearsal_recorded",
        expectedFollowUp: followUpRequired[index],
        expectedRevision: 2
      });
      successfulHandoffTransitions += 1;
    }

    const persisted = await authenticatedRequest(fetchImpl, plan, operatorToken, HANDOFF_REHEARSALS_PATH);
    operatorHandoffRehearsals = assertHandoffRehearsalCollection(persisted, "Recorded operator handoff rehearsals", {
      expectedWorkspaceId: workspaceId,
      expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
      expectedSummaryIds: operatorSummaryIds,
      expectedStates: ["rehearsal_recorded", "rehearsal_recorded", "rehearsal_recorded"],
      expectedFollowUp: followUpRequired,
      expectedRevisions: [2, 2, 2]
    });
  });

  await check("same-actor viewer handoff read and PUT denial", async () => {
    requireCondition(
      Boolean(sameActorViewerToken && workspaceId && operatorLabDirectoryEntryId && operatorHandoffRehearsals.length === 3),
      "Recorded handoff rehearsal state was unavailable for same-actor viewer proof."
    );
    const current = await authenticatedRequest(fetchImpl, plan, sameActorViewerToken, HANDOFF_REHEARSALS_PATH);
    assertHandoffRehearsalCollection(current, "Same-actor viewer handoff rehearsal read", {
      expectedWorkspaceId: workspaceId,
      expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
      expectedSummaryIds: operatorSummaryIds,
      expectedStates: operatorHandoffRehearsals.map((item) => item.state),
      expectedFollowUp: operatorHandoffRehearsals.map((item) => item.followUpRequired),
      expectedRevisions: operatorHandoffRehearsals.map((item) => item.revision)
    });
    const denied = await authenticatedRequest(
      fetchImpl,
      plan,
      sameActorViewerToken,
      `${HANDOFF_REHEARSALS_PATH}/${operatorSummaryIds[0]}`,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:${operatorSummaryIds[0]}:2"` },
        body: JSON.stringify({ state: "rehearsal_recorded", followUpRequired: false })
      }
    );
    expectStatus(denied, 403, "Same-actor viewer handoff rehearsal write denial");
    requireCondition(denied.json?.error === "insufficient_role", "Same-actor viewer handoff write did not fail on role enforcement.");
  });

  await check("operator report-back default/PUT/stale-ETag", async () => {
    requireCondition(Boolean(operatorToken && workspaceId), "Operator workspace was unavailable for report-back.");
    const current = await authenticatedRequest(fetchImpl, plan, operatorToken, REPORT_BACK_PATH);
    expectStatus(current, 200, "Operator report-back default read");
    const defaultReportBack = current.json?.reportBack;
    const expectedDefaultReportBack = {
      workspaceId,
      workflowClarity: "unanswered",
      packetEvidenceClarity: "unanswered",
      missingInformationClarity: "unanswered",
      routeOwnerClarity: "unanswered",
      trialReadoutClarity: "unanswered",
      revision: 0
    };
    requireCondition(
      JSON.stringify(defaultReportBack) === JSON.stringify(expectedDefaultReportBack) &&
        current.response.headers.get("etag") === `"${workspaceId}:0"`,
      "Operator report-back default was not all unanswered at revision zero."
    );
    const initialEtag = `"${workspaceId}:0"`;
    const saved = await authenticatedRequest(fetchImpl, plan, operatorToken, REPORT_BACK_PATH, {
      method: "PUT",
      headers: { "If-Match": initialEtag },
      body: JSON.stringify(REPORT_BACK_CHOICES)
    });
    expectStatus(saved, 200, "Operator report-back save");
    requireCondition(
      JSON.stringify(saved.json?.reportBack) === JSON.stringify({
        workspaceId,
        ...REPORT_BACK_CHOICES,
        revision: 1
      }) && saved.response.headers.get("etag") === `"${workspaceId}:1"`,
      "Operator report-back did not persist the exact five-choice DTO and revision ETag."
    );

    const stale = await authenticatedRequest(fetchImpl, plan, operatorToken, REPORT_BACK_PATH, {
      method: "PUT",
      headers: { "If-Match": initialEtag },
      body: JSON.stringify({ ...REPORT_BACK_CHOICES, trialReadoutClarity: "needs_follow_up" })
    });
    expectStatus(stale, 412, "Stale report-back save");
    requireCondition(stale.json?.error === "precondition_failed", "Stale report-back save did not fail on its old ETag.");

    const persisted = await authenticatedRequest(fetchImpl, plan, operatorToken, REPORT_BACK_PATH);
    expectStatus(persisted, 200, "Operator report-back reload");
    requireCondition(
      JSON.stringify(persisted.json?.reportBack) === JSON.stringify({
        workspaceId,
        ...REPORT_BACK_CHOICES,
        revision: 1
      }) && persisted.response.headers.get("etag") === `"${workspaceId}:1"`,
      "Operator report-back truth changed after the stale write."
    );
  });

  await check("owner evaluation receipt exact PUT/readback", async () => {
    requireCondition(Boolean(operatorToken && workspaceId), "Owner report-back was unavailable for evaluation receipt proof.");
    const saved = await authenticatedRequest(fetchImpl, plan, operatorToken, EVALUATION_RECEIPT_PATH, {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:1"` }
    });
    operatorEvaluationReceipt = assertEvaluationReceiptResponse(saved, "Owner evaluation receipt save", {
      expectedWorkspaceId: workspaceId,
      expectedSourceReportBackRevision: 1
    });

    const readback = await authenticatedRequest(fetchImpl, plan, operatorToken, SNAPSHOT_PATH);
    expectStatus(readback, 200, "Owner evaluation receipt snapshot readback");
    const readbackReceipt = assertEvaluationReceipt(
      readback.json?.evaluationReceipt,
      "Owner evaluation receipt snapshot readback",
      { expectedWorkspaceId: workspaceId, expectedSourceReportBackRevision: 1 }
    );
    requireCondition(
      JSON.stringify(readbackReceipt) === JSON.stringify(operatorEvaluationReceipt),
      "Owner evaluation receipt changed during server-authoritative readback."
    );
  });

  await check("same-actor viewer report-back exact GET and PUT denial", async () => {
    requireCondition(
      Boolean(workspaceId && operatorReviewProgress && sameActorViewerToken),
      "Operator report-back or same-actor viewer token was unavailable for read-only proof."
    );
    const expectedReportBack = {
      workspaceId,
      ...REPORT_BACK_CHOICES,
      revision: 1
    };
    const persisted = await authenticatedRequest(fetchImpl, plan, sameActorViewerToken, REPORT_BACK_PATH);
    expectStatus(persisted, 200, "Same-actor viewer report-back read");
    requireCondition(
      JSON.stringify(persisted.json?.reportBack) === JSON.stringify(expectedReportBack) &&
        persisted.response.headers.get("etag") === `"${workspaceId}:1"`,
      "Same-actor viewer did not receive the exact persisted report-back DTO and revision ETag."
    );

    const denied = await authenticatedRequest(
      fetchImpl,
      plan,
      sameActorViewerToken,
      REPORT_BACK_PATH,
      {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:1"` },
      body: JSON.stringify({ ...REPORT_BACK_CHOICES, workflowClarity: "needs_follow_up" })
      }
    );
    expectStatus(denied, 403, "Same-actor viewer report-back write denial");
    requireCondition(denied.json?.error === "insufficient_role", "Same-actor viewer write did not fail on role enforcement.");
  });

  await check("same-actor viewer evaluation receipt readback and PUT denial", async () => {
    requireCondition(
      Boolean(workspaceId && sameActorViewerToken && operatorEvaluationReceipt),
      "Owner evaluation receipt or same-actor viewer token was unavailable for read-only proof."
    );
    const readback = await authenticatedRequest(fetchImpl, plan, sameActorViewerToken, SNAPSHOT_PATH);
    expectStatus(readback, 200, "Same-actor viewer evaluation receipt readback");
    const readbackReceipt = assertEvaluationReceipt(
      readback.json?.evaluationReceipt,
      "Same-actor viewer evaluation receipt readback",
      { expectedWorkspaceId: workspaceId, expectedSourceReportBackRevision: 1 }
    );
    requireCondition(
      JSON.stringify(readbackReceipt) === JSON.stringify(operatorEvaluationReceipt),
      "Same-actor viewer did not receive the exact owner evaluation receipt readback."
    );

    const denied = await authenticatedRequest(
      fetchImpl,
      plan,
      sameActorViewerToken,
      EVALUATION_RECEIPT_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` }
      }
    );
    expectStatus(denied, 403, "Same-actor viewer evaluation receipt write denial");
    requireCondition(
      denied.json?.error === "insufficient_role",
      "Same-actor viewer evaluation receipt write did not fail on role enforcement."
    );
  });

  await check("closed invite-preview write methods", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const result = await authenticatedRequest(fetchImpl, plan, operatorToken, INVITE_PREVIEW_PATH, { method });
      expectStatus(result, 404, "Unsupported synthetic invite method");
    }
  });

  await check("internal synthetic invitation claim", async () => {
    requireCondition(
      Boolean(operatorToken && participantOperatorToken && workspaceId),
      "Owner or participant runtime was unavailable for the internal claim."
    );
    const initial = await authenticatedRequest(fetchImpl, plan, operatorToken, INVITATION_PATH);
    expectStatus(initial, 200, "Owner invitation initial lookup");
    requireCondition(
      Object.keys(initial.json ?? {}).join(",") === "invitation" && initial.json?.invitation === null,
      "Owner invitation lookup did not begin empty."
    );

    const created = await authenticatedRequest(fetchImpl, plan, operatorToken, INVITATION_PATH, {
      method: "POST",
      headers: { "If-Match": `"${workspaceId}"` }
    });
    expectStatus(created, 201, "Owner invitation creation");
    invitationId = requireUuid(
      created.json?.invitation?.invitationId,
      "Owner invitation creation did not return a UUID invitation."
    );
    invitationClaimCode = created.json?.claimCode;
    requireCondition(
      INVITATION_CLAIM_CODE_PATTERN.test(String(invitationClaimCode)) &&
        created.json?.invitation?.workspaceId === workspaceId &&
        created.json?.invitation?.status === "pending" &&
        created.json?.invitation?.participantRole === "operator" &&
        created.json?.invitation?.delivery === "manual_code_only" &&
        created.json?.invitation?.publicLink === "disabled" &&
        created.json?.invitation?.acceptedAt === null,
      "Owner invitation creation did not return the exact one-time synthetic claim contract."
    );

    const pending = await authenticatedRequest(fetchImpl, plan, operatorToken, INVITATION_PATH);
    expectStatus(pending, 200, "Owner pending invitation reload");
    requireCondition(
      Object.keys(pending.json ?? {}).join(",") === "invitation" &&
        pending.json?.invitation?.invitationId === invitationId &&
        pending.json?.invitation?.status === "pending" &&
        !Object.hasOwn(pending.json?.invitation ?? {}, "claimCode"),
      "Pending invitation reload recovered or changed the one-time claim code."
    );

    const originalInvitationId = invitationId;
    const originalInvitationClaimCode = invitationClaimCode;
    const replaced = await authenticatedRequest(fetchImpl, plan, operatorToken, INVITATION_PATH, {
      method: "PUT",
      headers: { "If-Match": `"${originalInvitationId}"` }
    });
    expectStatus(replaced, 200, "Owner atomic invitation replacement");
    invitationId = requireUuid(
      replaced.json?.invitation?.invitationId,
      "Atomic invitation replacement did not return a UUID invitation."
    );
    invitationClaimCode = replaced.json?.claimCode;
    requireCondition(
      invitationId !== originalInvitationId &&
        INVITATION_CLAIM_CODE_PATTERN.test(String(invitationClaimCode)) &&
        invitationClaimCode !== originalInvitationClaimCode &&
        replaced.json?.invitation?.workspaceId === workspaceId &&
        replaced.json?.invitation?.status === "pending" &&
        replaced.json?.invitation?.acceptedAt === null,
      "Atomic invitation replacement did not swap the pending one-time claim contract."
    );

    const rejectedOriginal = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      INVITATION_ACCEPT_PATH,
      {
        method: "POST",
        body: JSON.stringify({ claimCode: originalInvitationClaimCode })
      }
    );
    expectStatus(rejectedOriginal, 404, "Replaced invitation claim rejection");

    const accepted = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      INVITATION_ACCEPT_PATH,
      {
        method: "POST",
        body: JSON.stringify({ claimCode: invitationClaimCode })
      }
    );
    expectStatus(accepted, 200, "Synthetic participant invitation acceptance");
    requireCondition(
      accepted.json?.workspace?.workspaceId === workspaceId &&
        accepted.json?.workspace?.accountKind === "demo" &&
        accepted.json?.workspace?.environment === "demo" &&
        accepted.json?.workspace?.synthetic === true &&
        accepted.json?.workspace?.membershipRole === "operator",
      "Invitation acceptance did not create the exact operator participant membership."
    );

    const repeated = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      INVITATION_ACCEPT_PATH,
      {
        method: "POST",
        body: JSON.stringify({ claimCode: invitationClaimCode })
      }
    );
    expectStatus(repeated, 409, "Repeated invitation acceptance");

    const ownerAccepted = await authenticatedRequest(fetchImpl, plan, operatorToken, INVITATION_PATH);
    expectStatus(ownerAccepted, 200, "Owner accepted invitation reload");
    requireCondition(
      ownerAccepted.json?.invitation?.invitationId === invitationId &&
        ownerAccepted.json?.invitation?.workspaceId === workspaceId &&
        ownerAccepted.json?.invitation?.status === "accepted" &&
        typeof ownerAccepted.json?.invitation?.acceptedAt === "string" &&
        !Object.hasOwn(ownerAccepted.json?.invitation ?? {}, "acceptedByUserId"),
      "Owner invitation status did not minimize the accepted participant state."
    );

    const participantWorkspace = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      WORKSPACE_PATH
    );
    expectStatus(participantWorkspace, 200, "Participant workspace lookup");
    requireCondition(
      participantWorkspace.json?.workspace?.workspaceId === workspaceId &&
        participantWorkspace.json?.workspace?.membershipRole === "operator",
      "Accepted participant could not enter the claimed workspace."
    );

    const deniedReset = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      WORKSPACE_PATH,
      { method: "DELETE", headers: { "If-Match": `"${workspaceId}"` } }
    );
    expectStatus(deniedReset, 404, "Participant owner-only reset denial");
  });

  await check("participant persisted trial lifecycle", async () => {
    requireCondition(
      Boolean(participantOperatorToken && workspaceId),
      "Accepted participant workspace was unavailable for its persisted trial."
    );
    const participantLabs = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      LAB_DIRECTORY_PATH
    );
    const participantLab = assertSyntheticManualLabDirectory(
      participantLabs,
      "Participant synthetic lab directory"
    );
    requireCondition(
      participantLab.id === operatorLabDirectoryEntryId,
      "Participant lab routing did not remain scoped to the claimed workspace."
    );
    const participantRoute = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      LAB_ROUTE_PATH
    );
    assertSyntheticPacketLabRoute(participantRoute, "Participant synthetic packet lab route", {
      expectedWorkspaceId: workspaceId,
      expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
      expectedSummaryIds: operatorSummaryIds
    });
    const onboarding = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      ONBOARDING_PATH
    );
    expectStatus(onboarding, 200, "Participant onboarding read");
    requireCondition(
      onboarding.json?.progress?.workspaceId === workspaceId &&
        onboarding.json?.progress?.revision === 0 &&
        onboarding.json?.progress?.completedStepIds?.length === 0,
      "Participant onboarding did not begin as an independent empty record."
    );
    const savedOnboarding = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      ONBOARDING_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:0"` },
        body: JSON.stringify({ completedStepIds: ONBOARDING_STEPS })
      }
    );
    expectStatus(savedOnboarding, 200, "Participant onboarding save");
    requireCondition(
      savedOnboarding.json?.progress?.completedStepIds?.join(",") === ONBOARDING_STEPS.join(",") &&
        savedOnboarding.json?.progress?.revision === 1,
      "Participant onboarding did not persist the exact four-step checklist."
    );

    const summaries = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      CASE_SUMMARIES_PATH
    );
    expectStatus(summaries, 200, "Participant case summary read");
    requireCondition(
      summaries.json?.workspaceId === workspaceId &&
        summaries.json?.summaries?.map((summary) => summary.summaryId).join(",") ===
          operatorSummaryIds.join(","),
      "Participant did not receive the exact claimed workspace summaries."
    );

    const review = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      REVIEW_PROGRESS_PATH
    );
    expectStatus(review, 200, "Participant packet review read");
    requireCondition(
      review.json?.workspaceId === workspaceId &&
        review.json?.progress?.length === 3 &&
        review.json.progress.every(
          (entry) => entry.revision === 0 && entry.completedCheckpointIds?.length === 0
        ),
      "Participant packet review did not begin as three independent empty records."
    );
    for (const [index, entry] of review.json.progress.entries()) {
      requireUuid(entry?.summaryId, "Participant packet review included a non-UUID summary identifier.");
      const saved = await saveParticipantPacketReview(
        fetchImpl,
        plan,
        participantOperatorToken,
        workspaceId,
        entry,
        index === 0,
        "Participant packet review"
      );
      expectStatus(saved, 200, "Participant packet review save");
      requireCondition(
        saved.json?.progress?.revision === (index === 0 ? 2 : 1) &&
          saved.json?.progress?.completedCheckpointIds?.join(",") === REVIEW_CHECKPOINTS.join(","),
        "Participant packet review did not persist the exact five checkpoints."
      );
    }

    const blockedReportBack = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      REPORT_BACK_PATH
    );
    expectStatus(blockedReportBack, 409, "Participant report-back before handoff rehearsal");
    requireCondition(
      blockedReportBack.json?.error === "report_back_prerequisite_required",
      "Participant report-back opened after review without all three recorded handoff rehearsals."
    );

    const handoffs = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      HANDOFF_REHEARSALS_PATH
    );
    const participantHandoffs = assertHandoffRehearsalCollection(
      handoffs,
      "Participant handoff rehearsal default",
      {
        expectedWorkspaceId: workspaceId,
        expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
        expectedSummaryIds: operatorSummaryIds,
        expectedStates: ["not_started", "not_started", "not_started"],
        expectedFollowUp: [false, false, false],
        expectedRevisions: [0, 0, 0]
      }
    );
    for (const handoff of participantHandoffs) {
      const prepared = await authenticatedRequest(
        fetchImpl,
        plan,
        participantOperatorToken,
        `${HANDOFF_REHEARSALS_PATH}/${handoff.summaryId}`,
        {
          method: "PUT",
          headers: { "If-Match": `"${workspaceId}:${handoff.summaryId}:0"` },
          body: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: false })
        }
      );
      assertHandoffRehearsalItem(prepared, "Participant prepared handoff rehearsal", {
        expectedWorkspaceId: workspaceId,
        expectedSummaryId: handoff.summaryId,
        expectedDisplayOrder: handoff.displayOrder,
        expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
        expectedState: "rehearsal_prepared",
        expectedFollowUp: false,
        expectedRevision: 1
      });
      successfulHandoffTransitions += 1;
      const recorded = await authenticatedRequest(
        fetchImpl,
        plan,
        participantOperatorToken,
        `${HANDOFF_REHEARSALS_PATH}/${handoff.summaryId}`,
        {
          method: "PUT",
          headers: { "If-Match": `"${workspaceId}:${handoff.summaryId}:1"` },
          body: JSON.stringify({ state: "rehearsal_recorded", followUpRequired: false })
        }
      );
      assertHandoffRehearsalItem(recorded, "Participant recorded handoff rehearsal", {
        expectedWorkspaceId: workspaceId,
        expectedSummaryId: handoff.summaryId,
        expectedDisplayOrder: handoff.displayOrder,
        expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
        expectedState: "rehearsal_recorded",
        expectedFollowUp: false,
        expectedRevision: 2
      });
      successfulHandoffTransitions += 1;
    }

    const reportBack = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      REPORT_BACK_PATH
    );
    expectStatus(reportBack, 200, "Participant report-back default");
    requireCondition(
      reportBack.json?.reportBack?.workspaceId === workspaceId &&
        reportBack.json?.reportBack?.revision === 0,
      "Participant report-back did not open after its exact prerequisites."
    );
    const savedReportBack = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      REPORT_BACK_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:0"` },
        body: JSON.stringify(PARTICIPANT_REPORT_BACK_CHOICES)
      }
    );
    expectStatus(savedReportBack, 200, "Participant report-back save");
    requireCondition(
      JSON.stringify(savedReportBack.json?.reportBack) ===
        JSON.stringify({ workspaceId, ...PARTICIPANT_REPORT_BACK_CHOICES, revision: 1 }),
      "Participant report-back did not persist its exact fixed all-clear choices."
    );
  });

  await check("participant evaluation receipt exact PUT/readback", async () => {
    requireCondition(
      Boolean(participantOperatorToken && workspaceId),
      "Participant report-back was unavailable for evaluation receipt proof."
    );
    const saved = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      EVALUATION_RECEIPT_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` }
      }
    );
    participantEvaluationReceipt = assertEvaluationReceiptResponse(
      saved,
      "Participant evaluation receipt save",
      { expectedWorkspaceId: workspaceId, expectedSourceReportBackRevision: 1 }
    );

    const readback = await authenticatedRequest(fetchImpl, plan, participantOperatorToken, SNAPSHOT_PATH);
    expectStatus(readback, 200, "Participant evaluation receipt snapshot readback");
    const readbackReceipt = assertEvaluationReceipt(
      readback.json?.evaluationReceipt,
      "Participant evaluation receipt snapshot readback",
      { expectedWorkspaceId: workspaceId, expectedSourceReportBackRevision: 1 }
    );
    requireCondition(
      JSON.stringify(readbackReceipt) === JSON.stringify(participantEvaluationReceipt),
      "Participant evaluation receipt changed during server-authoritative readback."
    );
  });

  await check("owner-visible participant report-back and evaluation receipt", async () => {
    requireCondition(
      Boolean(operatorToken && participantOperatorToken && workspaceId && participantEvaluationReceipt),
      "Owner or participant workspace context was unavailable for evaluation projection."
    );
    const ownerProjection = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      PARTICIPANT_REPORT_BACK_PATH
    );
    expectStatus(ownerProjection, 200, "Owner-visible participant report-back");
    const projectedEvaluationReceipt = assertEvaluationReceipt(
      ownerProjection.json?.evaluationReceipt,
      "Owner-visible participant evaluation receipt",
      { expectedWorkspaceId: workspaceId, expectedSourceReportBackRevision: 1 }
    );
    requireCondition(
      Object.keys(ownerProjection.json ?? {}).sort().join(",") ===
        ["evaluationReceipt", "observation", "participantStatus", "reportBack", "stage", "workspaceId"].sort().join(",") &&
        ownerProjection.json?.workspaceId === workspaceId &&
        ownerProjection.json?.participantStatus === "joined" &&
        ownerProjection.json?.stage === "readout" &&
        JSON.stringify(ownerProjection.json?.reportBack) ===
          JSON.stringify({ workspaceId, ...PARTICIPANT_REPORT_BACK_CHOICES, revision: 1 }) &&
        JSON.stringify(projectedEvaluationReceipt) === JSON.stringify(participantEvaluationReceipt) &&
        ownerProjection.json?.observation === null &&
        !hasForbiddenAuditKey(
          ownerProjection.json,
          new Set(["actorid", "userid", "participantid", "invitationid", "claimcode", "note", "freetext"])
        ),
      "Owner-visible participant report-back or evaluation receipt was expanded, mismatched, or identity-bearing."
    );

    const participantDenied = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      PARTICIPANT_REPORT_BACK_PATH
    );
    expectStatus(participantDenied, 404, "Participant owner-only report-back denial");
  });

  await check("owner fixed observation save, retry, isolation, and readback", async () => {
    requireCondition(
      Boolean(operatorToken && participantOperatorToken && workspaceId && participantEvaluationReceipt),
      "Owner or participant workspace context was unavailable for observation proof."
    );
    const body = JSON.stringify({
      facilitatedSessionContext: "assisted_rehearsal",
      frictionCategories: ["readout_next_action", "trial_entry"],
      sessionConditions: {
        participantControlledBrowser: true,
        visibleGuidanceOnly: true,
        syntheticDataOnly: true
      }
    });
    const saved = await authenticatedRequest(fetchImpl, plan, operatorToken, OBSERVATION_PATH, {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:1"` },
      body
    });
    ownerObservation = assertObservationResponse(saved, "Owner observation save", {
      expectedStatus: 201,
      expectedWorkspaceId: workspaceId,
      expectedSourceReportBackRevision: 1
    });

    const retry = await authenticatedRequest(fetchImpl, plan, operatorToken, OBSERVATION_PATH, {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:1"` },
      body
    });
    const repeatedObservation = assertObservationResponse(retry, "Owner observation exact retry", {
      expectedStatus: 200,
      expectedWorkspaceId: workspaceId,
      expectedSourceReportBackRevision: 1
    });
    requireCondition(
      JSON.stringify(repeatedObservation) === JSON.stringify(ownerObservation),
      "Owner observation exact retry changed the immutable record."
    );

    const viewerDenied = await authenticatedRequest(fetchImpl, plan, tokens.viewer, OBSERVATION_PATH, {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:1"` },
      body
    });
    expectStatus(viewerDenied, 403, "Participant viewer observation write denial");
    const participantDenied = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      OBSERVATION_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` },
        body
      }
    );
    expectStatus(participantDenied, 404, "Participant operator observation write denial");

    const ownerReadback = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      PARTICIPANT_REPORT_BACK_PATH
    );
    expectStatus(ownerReadback, 200, "Owner observation readback");
    const projectedObservation = assertObservation(
      ownerReadback.json?.observation,
      "Owner observation readback",
      { expectedWorkspaceId: workspaceId, expectedSourceReportBackRevision: 1 }
    );
    requireCondition(
      JSON.stringify(projectedObservation) === JSON.stringify(ownerObservation),
      "Owner observation changed during minimized readback."
    );

    const frozenReportBack = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      REPORT_BACK_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` },
        body: JSON.stringify(PARTICIPANT_REPORT_BACK_CHOICES)
      }
    );
    expectStatus(frozenReportBack, 409, "Participant report-back freeze after observation");
    requireCondition(
      frozenReportBack.json?.error === "report_back_prerequisite_required",
      "Participant report-back was not frozen after the owner observation."
    );
  });

  await check("bounded follow-up retest full lifecycle and immutable two-attempt limit", async () => {
    requireCondition(
      Boolean(operatorToken && participantOperatorToken && workspaceId && ownerObservation),
      "The completed initial observation was unavailable for follow-up retest proof."
    );
    const absent = await authenticatedRequest(fetchImpl, plan, operatorToken, FOLLOW_UP_RETEST_PATH);
    expectStatus(absent, 200, "Follow-up retest initial read");
    requireCondition(
      Object.keys(absent.json ?? {}).join(",") === "followUpRetest" &&
        absent.json.followUpRetest === null,
      "Follow-up retest existed before the owner prepared it."
    );

    const preparedResult = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      FOLLOW_UP_RETEST_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` }
      }
    );
    const preparedRetest = assertFollowUpRetestResponse(
      preparedResult,
      "Follow-up retest prepare",
      {
        expectedStatus: 201,
        expectedWorkspaceId: workspaceId,
        expectedSourceReportBackRevision: 1
      }
    );

    const retry = await authenticatedRequest(fetchImpl, plan, operatorToken, FOLLOW_UP_RETEST_PATH, {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:1"` }
    });
    const retryRetest = assertFollowUpRetestResponse(retry, "Follow-up retest exact retry", {
      expectedStatus: 200,
      expectedWorkspaceId: workspaceId,
      expectedSourceReportBackRevision: 1
    });
    requireCondition(
      JSON.stringify(retryRetest) === JSON.stringify(preparedRetest),
      "Follow-up retest exact retry changed the immutable bounded record."
    );

    const participantRead = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      FOLLOW_UP_RETEST_PATH
    );
    assertFollowUpRetestResponse(participantRead, "Participant follow-up retest read", {
      expectedStatus: 200,
      expectedWorkspaceId: workspaceId,
      expectedSourceReportBackRevision: 1
    });

    const ownerProjectionAfterPrepare = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      PARTICIPANT_REPORT_BACK_PATH
    );
    expectStatus(ownerProjectionAfterPrepare, 200, "Owner projection after follow-up prepare");
    requireCondition(
      ownerProjectionAfterPrepare.json?.stage === "joined" &&
        ownerProjectionAfterPrepare.json?.reportBack === null &&
        ownerProjectionAfterPrepare.json?.evaluationReceipt === null &&
        ownerProjectionAfterPrepare.json?.observation === null,
      "Follow-up preparation did not reset the participant to one minimized joined stage."
    );

    const onboarding = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      ONBOARDING_PATH
    );
    expectStatus(onboarding, 200, "Follow-up onboarding reset read");
    requireCondition(
      onboarding.json?.progress?.workspaceId === workspaceId &&
        onboarding.json?.progress?.revision === 0 &&
        onboarding.json?.progress?.completedStepIds?.length === 0,
      "Follow-up preparation did not reset participant onboarding only."
    );
    const savedOnboarding = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      ONBOARDING_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:0"` },
        body: JSON.stringify({ completedStepIds: ONBOARDING_STEPS })
      }
    );
    expectStatus(savedOnboarding, 200, "Follow-up onboarding save");
    requireCondition(
      savedOnboarding.json?.progress?.revision === 1 &&
        savedOnboarding.json?.progress?.completedStepIds?.join(",") === ONBOARDING_STEPS.join(","),
      "Follow-up onboarding did not persist the four fixed steps."
    );

    const review = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      REVIEW_PROGRESS_PATH
    );
    expectStatus(review, 200, "Follow-up review reset read");
    requireCondition(
      review.json?.progress?.length === 3 &&
        review.json.progress.every(
          (entry) => entry.revision === 0 && entry.completedCheckpointIds?.length === 0
        ),
      "Follow-up preparation did not reset all three participant review records."
    );
    for (const [index, entry] of review.json.progress.entries()) {
      const saved = await saveParticipantPacketReview(
        fetchImpl,
        plan,
        participantOperatorToken,
        workspaceId,
        entry,
        index === 0,
        "Follow-up participant review"
      );
      expectStatus(saved, 200, "Follow-up review save");
    }

    const handoffs = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      HANDOFF_REHEARSALS_PATH
    );
    const resetHandoffs = assertHandoffRehearsalCollection(
      handoffs,
      "Follow-up handoff rehearsal reset",
      {
        expectedWorkspaceId: workspaceId,
        expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
        expectedSummaryIds: operatorSummaryIds,
        expectedStates: ["not_started", "not_started", "not_started"],
        expectedFollowUp: [false, false, false],
        expectedRevisions: [0, 0, 0]
      }
    );
    for (const handoff of resetHandoffs) {
      const prepared = await authenticatedRequest(
        fetchImpl,
        plan,
        participantOperatorToken,
        `${HANDOFF_REHEARSALS_PATH}/${handoff.summaryId}`,
        {
          method: "PUT",
          headers: { "If-Match": `"${workspaceId}:${handoff.summaryId}:0"` },
          body: JSON.stringify({ state: "rehearsal_prepared", followUpRequired: false })
        }
      );
      expectStatus(prepared, 200, "Follow-up handoff prepare");
      successfulHandoffTransitions += 1;
      const recorded = await authenticatedRequest(
        fetchImpl,
        plan,
        participantOperatorToken,
        `${HANDOFF_REHEARSALS_PATH}/${handoff.summaryId}`,
        {
          method: "PUT",
          headers: { "If-Match": `"${workspaceId}:${handoff.summaryId}:1"` },
          body: JSON.stringify({ state: "rehearsal_recorded", followUpRequired: false })
        }
      );
      expectStatus(recorded, 200, "Follow-up handoff record");
      successfulHandoffTransitions += 1;
    }

    const savedReportBack = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      REPORT_BACK_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:0"` },
        body: JSON.stringify(PARTICIPANT_REPORT_BACK_CHOICES)
      }
    );
    expectStatus(savedReportBack, 200, "Follow-up report-back save");
    const savedReceipt = await authenticatedRequest(
      fetchImpl,
      plan,
      participantOperatorToken,
      EVALUATION_RECEIPT_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` }
      }
    );
    participantEvaluationReceipt = assertEvaluationReceiptResponse(
      savedReceipt,
      "Follow-up evaluation receipt save",
      {
      expectedWorkspaceId: workspaceId,
      expectedSourceReportBackRevision: 1
      }
    );

    const secondObservationBody = JSON.stringify({
      facilitatedSessionContext: "assisted_rehearsal",
      frictionCategories: ["workspace_setup", "readout_next_action"],
      sessionConditions: {
        participantControlledBrowser: true,
        visibleGuidanceOnly: true,
        syntheticDataOnly: true
      }
    });
    const secondObservationResult = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      OBSERVATION_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` },
        body: secondObservationBody
      }
    );
    assertObservationResponse(secondObservationResult, "Follow-up observation save", {
      expectedStatus: 201,
      expectedWorkspaceId: workspaceId,
      expectedSourceReportBackRevision: 1,
      expectedFrictionCategories: ["workspace_setup", "readout_next_action"]
    });

    const thirdAttempt = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      FOLLOW_UP_RETEST_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` }
      }
    );
    expectStatus(thirdAttempt, 409, "Follow-up retest third-attempt denial");
    requireCondition(
      thirdAttempt.json?.error === "synthetic_trial_follow_up_retest_attempt_limit_reached",
      "A third follow-up attempt did not fail closed at the two-attempt limit."
    );
    const preservedObservation = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      PARTICIPANT_REPORT_BACK_PATH
    );
    expectStatus(preservedObservation, 200, "Follow-up comparison projection");
    assertObservation(
      preservedObservation.json?.observation,
      "Follow-up comparison observation",
      {
        expectedWorkspaceId: workspaceId,
        expectedSourceReportBackRevision: 1,
        expectedFrictionCategories: ["workspace_setup", "readout_next_action"]
      }
    );
  });

  await check("exact API handoff transition event budget", async () => {
    requireCondition(
      successfulHandoffTransitions === SYNTHETIC_STAGING_API_HANDOFF_TRANSITION_EVENT_COUNT,
      "API smoke did not produce exactly 18 event-backed handoff transitions across the initial and follow-up actors."
    );
  });

  await check("cross-actor packet/report-back/evaluation isolation and reset", async () => {
    requireCondition(typeof workspaceId === "string", "Operator workspace was unavailable for isolation checks.");
    const viewer = await authenticatedRequest(fetchImpl, plan, tokens.viewer, WORKSPACE_PATH);
    expectStatus(viewer, 200, "Participant viewer workspace read");
    requireCondition(
      viewer.json?.workspace?.workspaceId === workspaceId &&
        viewer.json?.workspace?.membershipRole === "operator",
      "Participant viewer could not read its claimed workspace."
    );
    const admin = await authenticatedRequest(fetchImpl, plan, tokens.admin, WORKSPACE_PATH);
    expectStatus(admin, 200, "Admin workspace isolation");
    requireCondition(admin.json?.workspace === null, "Admin could read another actor workspace.");
    const viewerSnapshot = await authenticatedRequest(fetchImpl, plan, tokens.viewer, SNAPSHOT_PATH);
    expectStatus(viewerSnapshot, 200, "Participant viewer evaluation receipt isolation read");
    const viewerEvaluationReceipt = assertEvaluationReceipt(
      viewerSnapshot.json?.evaluationReceipt,
      "Participant viewer evaluation receipt isolation read",
      { expectedWorkspaceId: workspaceId, expectedSourceReportBackRevision: 1 }
    );
    requireCondition(
      JSON.stringify(viewerEvaluationReceipt) === JSON.stringify(participantEvaluationReceipt),
      "Participant viewer evaluation receipt crossed actor scope."
    );
    const adminSnapshotBeforeWorkspace = await authenticatedRequest(fetchImpl, plan, tokens.admin, SNAPSHOT_PATH);
    expectStatus(adminSnapshotBeforeWorkspace, 404, "Admin cross-actor evaluation receipt read isolation");
    const viewerSummaries = await authenticatedRequest(fetchImpl, plan, tokens.viewer, CASE_SUMMARIES_PATH);
    expectStatus(viewerSummaries, 200, "Participant viewer case summary read");
    requireCondition(
      viewerSummaries.json?.workspaceId === workspaceId &&
        viewerSummaries.json?.summaries?.length === 3,
      "Participant viewer case summaries left the claimed workspace scope."
    );
    const adminSummaries = await authenticatedRequest(fetchImpl, plan, tokens.admin, CASE_SUMMARIES_PATH);
    expectStatus(adminSummaries, 404, "Admin cross-actor case summary isolation");
    const viewerLabRoute = await authenticatedRequest(fetchImpl, plan, tokens.viewer, LAB_ROUTE_PATH);
    assertSyntheticPacketLabRoute(viewerLabRoute, "Participant viewer synthetic packet lab route", {
      expectedWorkspaceId: workspaceId,
      expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
      expectedSummaryIds: operatorSummaryIds
    });
    const adminLabRouteBeforeWorkspace = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      LAB_ROUTE_PATH
    );
    expectStatus(adminLabRouteBeforeWorkspace, 404, "Admin cross-actor packet lab-route isolation");
    const viewerReview = await authenticatedRequest(fetchImpl, plan, tokens.viewer, REVIEW_PROGRESS_PATH);
    expectStatus(viewerReview, 200, "Participant viewer packet review read");
    requireCondition(
      viewerReview.json?.workspaceId === workspaceId &&
        viewerReview.json?.progress?.every(
          (entry, index) =>
            entry.revision === (index === 0 ? 2 : 1) &&
            entry.completedCheckpointIds?.length === 5
        ),
      "Participant viewer packet review did not preserve its own persisted progress."
    );
    const adminReview = await authenticatedRequest(fetchImpl, plan, tokens.admin, REVIEW_PROGRESS_PATH);
    expectStatus(adminReview, 404, "Admin cross-actor packet review isolation");
    const viewerHandoffs = await authenticatedRequest(fetchImpl, plan, tokens.viewer, HANDOFF_REHEARSALS_PATH);
    assertHandoffRehearsalCollection(viewerHandoffs, "Participant viewer handoff rehearsal read", {
      expectedWorkspaceId: workspaceId,
      expectedLabDirectoryEntryId: operatorLabDirectoryEntryId,
      expectedSummaryIds: operatorSummaryIds,
      expectedStates: ["rehearsal_recorded", "rehearsal_recorded", "rehearsal_recorded"],
      expectedFollowUp: [false, false, false],
      expectedRevisions: [2, 2, 2]
    });
    const adminHandoffs = await authenticatedRequest(fetchImpl, plan, tokens.admin, HANDOFF_REHEARSALS_PATH);
    expectStatus(adminHandoffs, 404, "Admin cross-actor handoff rehearsal isolation");
    const viewerReportBack = await authenticatedRequest(fetchImpl, plan, tokens.viewer, REPORT_BACK_PATH);
    expectStatus(viewerReportBack, 200, "Participant viewer report-back read");
    requireCondition(
      JSON.stringify(viewerReportBack.json?.reportBack) ===
        JSON.stringify({ workspaceId, ...PARTICIPANT_REPORT_BACK_CHOICES, revision: 1 }),
      "Participant viewer report-back did not preserve its own fixed choices."
    );
    const adminReportBack = await authenticatedRequest(fetchImpl, plan, tokens.admin, REPORT_BACK_PATH);
    expectStatus(adminReportBack, 404, "Admin cross-actor report-back isolation");

    const adminCreate = await authenticatedRequest(fetchImpl, plan, tokens.admin, WORKSPACE_PATH, {
      method: "POST"
    });
    expectOneOfStatuses(adminCreate, [200, 201], "Admin independent workspace create");
    const adminWorkspaceId = requireUuid(
      adminCreate.json?.workspace?.workspaceId,
      "Admin workspace create did not return a UUID workspace."
    );
    requireCondition(
      adminWorkspaceId !== workspaceId,
      "Admin workspace was not independent from the operator workspace."
    );
    const adminLabs = await authenticatedRequest(fetchImpl, plan, tokens.admin, LAB_DIRECTORY_PATH);
    const adminLab = assertSyntheticManualLabDirectory(adminLabs, "Admin independent synthetic lab directory");
    requireCondition(
      adminLab.id !== operatorLabDirectoryEntryId,
      "Independent actor lab routing crossed workspace scope."
    );
    const adminOwnedSummaries = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      CASE_SUMMARIES_PATH
    );
    expectStatus(adminOwnedSummaries, 200, "Admin independent case summaries");
    requireCondition(
      adminOwnedSummaries.json?.workspaceId === adminWorkspaceId &&
        Array.isArray(adminOwnedSummaries.json?.summaries) &&
        adminOwnedSummaries.json.summaries.length === 3,
      "Admin case summaries were not scoped to the independent workspace."
    );
    const adminSummaryIds = adminOwnedSummaries.json.summaries.map((summary) => summary.summaryId);
    requireCondition(
      adminSummaryIds.length === 3 &&
        new Set(adminSummaryIds).size === 3 &&
        adminSummaryIds.every((summaryId) => !operatorSummaryIds.includes(summaryId)),
      "Independent actor case summary identifiers crossed workspace scope."
    );
    const adminLabRoute = await authenticatedRequest(fetchImpl, plan, tokens.admin, LAB_ROUTE_PATH);
    assertSyntheticPacketLabRoute(adminLabRoute, "Admin independent synthetic packet lab route", {
      expectedWorkspaceId: adminWorkspaceId,
      expectedLabDirectoryEntryId: adminLab.id,
      expectedSummaryIds: adminSummaryIds
    });
    const operatorOwnedSummaries = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      CASE_SUMMARIES_PATH
    );
    expectStatus(operatorOwnedSummaries, 200, "Operator case summaries after admin create");
    requireCondition(
      operatorOwnedSummaries.json?.workspaceId === workspaceId &&
        operatorOwnedSummaries.json.summaries.every(
          (summary, index) => summary.summaryId === operatorSummaryIds[index]
        ),
      "Creating a second actor workspace changed the operator summary scope."
    );
    const adminOwnedReview = await authenticatedRequest(fetchImpl, plan, tokens.admin, REVIEW_PROGRESS_PATH);
    expectStatus(adminOwnedReview, 200, "Admin independent packet review progress");
    requireCondition(
      adminOwnedReview.json?.workspaceId === adminWorkspaceId &&
        adminOwnedReview.json.progress.every(
          (entry, index) =>
            entry.summaryId !== operatorSummaryIds[index] &&
            entry.completedCheckpointIds.length === 0 &&
            entry.revision === 0
        ),
      "Independent actor packet review progress crossed workspace scope."
    );
    const adminOwnedHandoffs = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      HANDOFF_REHEARSALS_PATH
    );
    assertHandoffRehearsalCollection(adminOwnedHandoffs, "Admin independent handoff rehearsal defaults", {
      expectedWorkspaceId: adminWorkspaceId,
      expectedLabDirectoryEntryId: adminLab.id,
      expectedSummaryIds: adminSummaryIds,
      expectedStates: ["not_started", "not_started", "not_started"],
      expectedFollowUp: [false, false, false],
      expectedRevisions: [0, 0, 0]
    });
    const adminReportBackBeforePrerequisite = await authenticatedRequest(fetchImpl, plan, tokens.admin, REPORT_BACK_PATH);
    expectStatus(adminReportBackBeforePrerequisite, 409, "Admin independent report-back prerequisite");
    requireCondition(
      adminReportBackBeforePrerequisite.json?.error === "report_back_prerequisite_required",
      "Admin report-back read did not remain scoped to its incomplete workspace."
    );
    const adminCrossActorEvaluationWrite = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      EVALUATION_RECEIPT_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` }
      }
    );
    expectStatus(adminCrossActorEvaluationWrite, 412, "Admin cross-actor evaluation receipt write isolation");
    requireCondition(
      adminCrossActorEvaluationWrite.json?.error === "precondition_failed",
      "Admin cross-actor evaluation receipt write did not fail on workspace-scoped preconditions."
    );
    const adminCrossActorObservationWrite = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      OBSERVATION_PATH,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:1"` },
        body: JSON.stringify({
          facilitatedSessionContext: "assisted_rehearsal",
          frictionCategories: [],
          sessionConditions: {
            participantControlledBrowser: true,
            visibleGuidanceOnly: true,
            syntheticDataOnly: true
          }
        })
      }
    );
    expectStatus(adminCrossActorObservationWrite, 412, "Admin cross-actor observation write isolation");
    const adminCrossActorWrite = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      `${REVIEW_PROGRESS_PATH}/${operatorReviewProgress.summaryId}`,
      {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:${operatorReviewProgress.summaryId}:1"` },
      body: JSON.stringify({ completedCheckpointIds: ["intake"] })
      }
    );
    expectStatus(adminCrossActorWrite, 412, "Admin cross-actor packet review write isolation");
    const adminCrossActorHandoffWrite = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      `${HANDOFF_REHEARSALS_PATH}/${operatorSummaryIds[0]}`,
      {
        method: "PUT",
        headers: { "If-Match": `"${workspaceId}:${operatorSummaryIds[0]}:2"` },
        body: JSON.stringify({ state: "rehearsal_recorded", followUpRequired: false })
      }
    );
    expectStatus(adminCrossActorHandoffWrite, 412, "Admin cross-actor handoff rehearsal write isolation");

    const resetHeaders = { "If-Match": `"${workspaceId}"` };
    const viewerReset = await authenticatedRequest(fetchImpl, plan, tokens.viewer, WORKSPACE_PATH, {
      method: "DELETE",
      headers: resetHeaders
    });
    expectStatus(viewerReset, 403, "Participant viewer owner-only workspace reset denial");
    const adminReset = await authenticatedRequest(fetchImpl, plan, tokens.admin, WORKSPACE_PATH, {
      method: "DELETE",
      headers: resetHeaders
    });
    expectStatus(adminReset, 412, "Admin cross-actor workspace reset isolation");
    const adminOwnReset = await authenticatedRequest(fetchImpl, plan, tokens.admin, WORKSPACE_PATH, {
      method: "DELETE",
      headers: { "If-Match": `"${adminWorkspaceId}"` }
    });
    expectStatus(adminOwnReset, 204, "Admin independent workspace reset");
    const adminSummariesAfterReset = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      CASE_SUMMARIES_PATH
    );
    expectStatus(adminSummariesAfterReset, 404, "Admin case summaries after own reset");
    const adminWorkspaceAfterReset = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      WORKSPACE_PATH
    );
    expectStatus(adminWorkspaceAfterReset, 200, "Admin workspace after own reset");
    requireCondition(
      adminWorkspaceAfterReset.json?.workspace === null,
      "Admin workspace remained visible after its reset."
    );
    const adminReviewAfterReset = await authenticatedRequest(fetchImpl, plan, tokens.admin, REVIEW_PROGRESS_PATH);
    expectStatus(adminReviewAfterReset, 404, "Admin packet review progress after own reset");
    const adminHandoffsAfterReset = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      HANDOFF_REHEARSALS_PATH
    );
    expectStatus(adminHandoffsAfterReset, 404, "Admin handoff rehearsals after own reset");
    const adminReportBackAfterReset = await authenticatedRequest(fetchImpl, plan, tokens.admin, REPORT_BACK_PATH);
    expectStatus(adminReportBackAfterReset, 404, "Admin report-back after own reset");
    const adminSnapshotAfterReset = await authenticatedRequest(fetchImpl, plan, tokens.admin, SNAPSHOT_PATH);
    expectStatus(adminSnapshotAfterReset, 404, "Admin evaluation receipt snapshot after own reset");
    const adminEvaluationAfterReset = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.admin,
      EVALUATION_RECEIPT_PATH,
      { method: "PUT", headers: { "If-Match": `"${adminWorkspaceId}:1"` } }
    );
    expectStatus(adminEvaluationAfterReset, 404, "Admin evaluation receipt write after own reset");
    const adminLabRouteAfterReset = await authenticatedRequest(fetchImpl, plan, tokens.admin, LAB_ROUTE_PATH);
    expectStatus(adminLabRouteAfterReset, 404, "Admin packet lab route after own reset");
    const adminLabsAfterReset = await authenticatedRequest(fetchImpl, plan, tokens.admin, LAB_DIRECTORY_PATH);
    expectStatus(adminLabsAfterReset, 403, "Admin lab directory after own reset");
    requireCondition(
      adminLabsAfterReset.json?.error === "active_account_required",
      "Admin lab directory did not fail closed after its workspace reset."
    );

    const operatorWorkspace = await authenticatedRequest(fetchImpl, plan, operatorToken, WORKSPACE_PATH);
    expectStatus(operatorWorkspace, 200, "Operator workspace retained after cross-actor reset attempts");
    requireCondition(
      operatorWorkspace.json?.workspace?.workspaceId === workspaceId,
      "A cross-actor reset changed the operator workspace."
    );
  });

  if (workspaceId && operatorToken) {
    try {
      const reset = await authenticatedRequest(fetchImpl, plan, operatorToken, WORKSPACE_PATH, {
        method: "DELETE",
        headers: { "If-Match": `\"${workspaceId}\"` }
      });
      expectStatus(reset, 204, "Operator workspace reset");
      const summariesAfterReset = await authenticatedRequest(fetchImpl, plan, operatorToken, CASE_SUMMARIES_PATH);
      expectStatus(summariesAfterReset, 404, "Operator case summaries after reset");
      const workspaceAfterReset = await authenticatedRequest(fetchImpl, plan, operatorToken, WORKSPACE_PATH);
      expectStatus(workspaceAfterReset, 200, "Operator workspace after reset");
      requireCondition(
        workspaceAfterReset.json?.workspace === null,
        "Operator workspace remained visible after reset."
      );
      const reviewAfterReset = await authenticatedRequest(fetchImpl, plan, operatorToken, REVIEW_PROGRESS_PATH);
      expectStatus(reviewAfterReset, 404, "Operator packet review progress after reset");
      const handoffsAfterReset = await authenticatedRequest(fetchImpl, plan, operatorToken, HANDOFF_REHEARSALS_PATH);
      expectStatus(handoffsAfterReset, 404, "Operator handoff rehearsals after reset");
      const reportBackAfterReset = await authenticatedRequest(fetchImpl, plan, operatorToken, REPORT_BACK_PATH);
      expectStatus(reportBackAfterReset, 404, "Operator report-back after reset");
      const followUpRetestAfterReset = await authenticatedRequest(
        fetchImpl,
        plan,
        operatorToken,
        FOLLOW_UP_RETEST_PATH
      );
      expectStatus(followUpRetestAfterReset, 404, "Operator follow-up retest after reset");
      const snapshotAfterReset = await authenticatedRequest(fetchImpl, plan, operatorToken, SNAPSHOT_PATH);
      expectStatus(snapshotAfterReset, 404, "Operator evaluation receipt snapshot after reset");
      const evaluationAfterReset = await authenticatedRequest(
        fetchImpl,
        plan,
        operatorToken,
        EVALUATION_RECEIPT_PATH,
        { method: "PUT", headers: { "If-Match": `"${workspaceId}:1"` } }
      );
      expectStatus(evaluationAfterReset, 404, "Operator evaluation receipt write after reset");
      const labRouteAfterReset = await authenticatedRequest(fetchImpl, plan, operatorToken, LAB_ROUTE_PATH);
      expectStatus(labRouteAfterReset, 404, "Operator packet lab route after reset");
      const labsAfterReset = await authenticatedRequest(fetchImpl, plan, operatorToken, LAB_DIRECTORY_PATH);
      expectStatus(labsAfterReset, 403, "Operator lab directory after reset");
      requireCondition(
        labsAfterReset.json?.error === "active_account_required",
        "Operator lab directory did not fail closed after reset."
      );
      if (participantOperatorToken) {
        const participantWorkspaceAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          WORKSPACE_PATH
        );
        expectStatus(participantWorkspaceAfterReset, 200, "Participant workspace after owner reset");
        requireCondition(
          participantWorkspaceAfterReset.json?.workspace === null,
          "Participant membership remained active after the owner reset."
        );
        const participantSummariesAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          CASE_SUMMARIES_PATH
        );
        expectStatus(participantSummariesAfterReset, 404, "Participant summaries after owner reset");
        const participantRetestAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          FOLLOW_UP_RETEST_PATH
        );
        expectStatus(
          participantRetestAfterReset,
          404,
          "Participant follow-up retest after owner reset"
        );
        const participantOnboardingAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          ONBOARDING_PATH
        );
        expectStatus(participantOnboardingAfterReset, 200, "Participant onboarding after owner reset");
        requireCondition(
          participantOnboardingAfterReset.json?.progress === null,
          "Participant onboarding state remained after the owner reset."
        );
        const participantReviewAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          REVIEW_PROGRESS_PATH
        );
        expectStatus(participantReviewAfterReset, 404, "Participant review after owner reset");
        const participantHandoffsAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          HANDOFF_REHEARSALS_PATH
        );
        expectStatus(participantHandoffsAfterReset, 404, "Participant handoff rehearsals after owner reset");
        const participantReportBackAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          REPORT_BACK_PATH
        );
        expectStatus(participantReportBackAfterReset, 404, "Participant report-back after owner reset");
        const participantSnapshotAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          SNAPSHOT_PATH
        );
        expectStatus(participantSnapshotAfterReset, 404, "Participant evaluation receipt snapshot after owner reset");
        const participantEvaluationAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          EVALUATION_RECEIPT_PATH,
          { method: "PUT", headers: { "If-Match": `"${workspaceId}:1"` } }
        );
        expectStatus(participantEvaluationAfterReset, 404, "Participant evaluation receipt write after owner reset");
        const participantLabRouteAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          LAB_ROUTE_PATH
        );
        expectStatus(participantLabRouteAfterReset, 404, "Participant packet lab route after owner reset");
        const participantLabsAfterReset = await authenticatedRequest(
          fetchImpl,
          plan,
          participantOperatorToken,
          LAB_DIRECTORY_PATH
        );
        expectStatus(participantLabsAfterReset, 403, "Participant lab directory after owner reset");
        requireCondition(
          participantLabsAfterReset.json?.error === "active_account_required",
          "Participant lab directory did not fail closed after owner reset."
        );
        if (invitationClaimCode) {
          const revokedClaim = await authenticatedRequest(
            fetchImpl,
            plan,
            participantOperatorToken,
            INVITATION_ACCEPT_PATH,
            {
              method: "POST",
              body: JSON.stringify({ claimCode: invitationClaimCode })
            }
          );
          expectStatus(revokedClaim, 404, "Revoked invitation claim after owner reset");
        }
      }
      checks.push("workspace reset");
    } catch (error) {
      failures.push(error instanceof Error ? `workspace reset: ${error.message}` : "workspace reset: failed");
    }
  }

  if (smokeCaseId && tokens.admin) {
    try {
      const cleanup = await authenticatedRequest(fetchImpl, plan, tokens.admin, `/v1/cdl-cases/${smokeCaseId}`, {
        method: "DELETE"
      });
      expectOneOfStatuses(cleanup, [200, 404], "Synthetic case cleanup");
    } catch {
      failures.push("synthetic case cleanup: failed");
    }
  }

  return { ok: failures.length === 0, checks, failures };
}

export function assertHostedOidcActorSet({ viewer, owner, participant, admin }) {
  assertActor(viewer, "viewer");
  assertActor(owner, "operator");
  assertActor(participant, "operator");
  assertActor(admin, "admin");
  for (const actor of [viewer, owner, participant, admin]) {
    requireCondition(
      typeof actor.json?.id === "string" && actor.json.id.length > 0,
      "Backend-verified OIDC actor identity was unavailable."
    );
  }
  requireCondition(
    viewer.json.id === owner.json.id,
    "Viewer and owner-operator tokens did not resolve to the same backend-verified actor."
  );
  requireCondition(
    participant.json.id !== owner.json.id,
    "Participant and owner tokens resolved to the same backend-verified actor."
  );
}

export function formatSyntheticStagingSmokeResult(result) {
  const summary = result.ok ? "PASS: CaseProof synthetic staging smoke passed." : "FAIL: CaseProof synthetic staging smoke failed.";
  const lines = [summary, ...result.checks.map((check) => `- ${check}`)];
  if (result.failures.length) lines.push(...result.failures.map((failure) => `- ${failure}`));
  return `${lines.join("\n")}\n`;
}

export async function main(baseEnv = process.env, fetchImpl = globalThis.fetch, approvedTargetsOverride) {
  const profile = trim(baseEnv.CASEPROOF_SYNTHETIC_STAGING_PROFILE).toLowerCase() || "exact_local";
  let approvedTargets = approvedTargetsOverride ?? { contractVersion: 1, targets: [] };
  if (profile === "hosted_synthetic" && !approvedTargetsOverride) {
    try {
      approvedTargets = await loadApprovedCaseProofTargets();
    } catch {
      approvedTargets = { contractVersion: 0, targets: [] };
    }
  }
  const plan = buildSyntheticStagingSmokePlan(baseEnv, approvedTargets);
  let rehearsalFetch = fetchImpl;
  if (plan.ok && plan.mode === "hosted_synthetic" && fetchImpl === globalThis.fetch) {
    try {
      rehearsalFetch = await createPinnedCaseProofFetch(plan, {
        allowedMutations: SYNTHETIC_STAGING_HOSTED_MUTATIONS
      });
    } catch {
      process.stdout.write(
        formatSyntheticStagingSmokeResult({
          ok: false,
          checks: [],
          failures: ["CASEPROOF_SYNTHETIC_STAGING_RESOLVED_TARGETS"]
        })
      );
      return 2;
    }
  }
  const result = await runSyntheticStagingSmoke(plan, rehearsalFetch);
  process.stdout.write(formatSyntheticStagingSmokeResult(result));
  return result.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((code) => {
    process.exitCode = code;
  });
}
