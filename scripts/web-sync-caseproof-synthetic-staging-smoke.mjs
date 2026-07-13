import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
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

const PRODUCTION_LIKE = /(?:\bprod(?:uction)?\b|render\.com|onrender\.com|cliniccasemanager\.app)/iu;
const WORKSPACE_PATH = "/v1/caseproof/synthetic-trial-workspace";
const INVITE_PREVIEW_PATH = `${WORKSPACE_PATH}/invite-preview`;
const ONBOARDING_PATH = `${WORKSPACE_PATH}/onboarding-progress`;
const CASE_SUMMARIES_PATH = `${WORKSPACE_PATH}/case-summaries`;
const REVIEW_PROGRESS_PATH = `${WORKSPACE_PATH}/review-progress`;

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

export function validateSyntheticStagingEnv(inputEnv = process.env) {
  const env = { ...inputEnv };
  const failures = [];
  const label = trim(env.CASEPROOF_SYNTHETIC_STAGING_LABEL);
  if (label !== SYNTHETIC_STAGING_LABEL || PRODUCTION_LIKE.test(label)) {
    failures.push({
      name: "CASEPROOF_SYNTHETIC_STAGING_LABEL",
      action: `Set CASEPROOF_SYNTHETIC_STAGING_LABEL exactly to ${SYNTHETIC_STAGING_LABEL}.`
    });
  }
  if (trim(env.NODE_ENV).toLowerCase() === "production") {
    failures.push({ name: "NODE_ENV", action: "This runner refuses NODE_ENV=production." });
  }

  const webUrl = parseExactUrl("SMOKE_WEB_URL", env.SMOKE_WEB_URL, SYNTHETIC_STAGING_WEB_URL, failures);
  const backendUrl = parseExactUrl("SMOKE_BACKEND_URL", env.SMOKE_BACKEND_URL, SYNTHETIC_STAGING_BACKEND_URL, failures);
  const issuer = parseExactUrl("SMOKE_OIDC_ISSUER", env.SMOKE_OIDC_ISSUER, SYNTHETIC_STAGING_ISSUER, failures);
  const clientId = trim(env.SMOKE_OIDC_CLIENT_ID) || SYNTHETIC_STAGING_CLIENT_ID;
  const audience = trim(env.SMOKE_OIDC_AUDIENCE) || SYNTHETIC_STAGING_AUDIENCE;
  if (clientId !== SYNTHETIC_STAGING_CLIENT_ID || PRODUCTION_LIKE.test(clientId)) {
    failures.push({ name: "SMOKE_OIDC_CLIENT_ID", action: "Use the isolated synthetic staging OIDC client." });
  }
  if (audience !== SYNTHETIC_STAGING_AUDIENCE || PRODUCTION_LIKE.test(audience)) {
    failures.push({ name: "SMOKE_OIDC_AUDIENCE", action: "Use the isolated synthetic staging OIDC audience." });
  }

  return {
    ok: failures.length === 0,
    failures,
    env,
    label,
    webUrl,
    backendUrl,
    issuer,
    clientId,
    audience
  };
}

export function buildSyntheticStagingSmokePlan(inputEnv = process.env) {
  const validation = validateSyntheticStagingEnv(inputEnv);
  return {
    ...validation,
    checks: [
      "health",
      "web production load",
      "OIDC PKCE viewer/operator/admin",
      "synthetic-only OIDC MFA runtime posture",
      "synthetic-only seeded cases",
      "viewer/operator/admin role matrix and metadata-only audit",
      "operator workspace and onboarding",
      "actor-scoped synthetic case summaries",
      "operator packet review GET/PUT/stale-ETag",
      "viewer packet review write denial",
      "closed invite methods",
      "cross-actor packet review isolation and reset"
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

export function buildAuthorizationUrl(plan, metadata, role, pkce) {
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

export async function acquireSyntheticOidcToken(plan, role, fetchImpl = globalThis.fetch, createPkce = createPkcePair) {
  const discovery = await request(fetchImpl, `${plan.issuer.toString().replace(/\/$/u, "")}/.well-known/openid-configuration`);
  expectStatus(discovery, 200, "OIDC discovery");
  const metadata = discovery.json;
  requireCondition(metadata?.issuer === plan.issuer.toString().replace(/\/$/u, ""), "OIDC discovery issuer did not match the isolated issuer.");
  requireCondition(typeof metadata?.authorization_endpoint === "string" && typeof metadata?.token_endpoint === "string", "OIDC discovery was incomplete.");

  const pkce = createPkce();
  const authorize = buildAuthorizationUrl(plan, metadata, role, pkce);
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

export async function runSyntheticStagingSmoke(plan, fetchImpl = globalThis.fetch) {
  if (!plan.ok) return { ok: false, checks: [], failures: plan.failures.map((failure) => failure.name) };
  const checks = [];
  const failures = [];
  let operatorToken;
  let workspaceId;
  let operatorSummaryIds = [];
  let operatorReviewProgress;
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
  await check("OIDC PKCE viewer/operator/admin", async () => {
    for (const role of ["viewer", "operator", "admin"]) {
      tokens[role] = await acquireSyntheticOidcToken(plan, role, fetchImpl);
      const actor = await authenticatedRequest(fetchImpl, plan, tokens[role], "/v1/me");
      assertActor(actor, role);
    }
    operatorToken = tokens.operator;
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
        posture?.gates?.labDirectoryEnabled === false &&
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
    smokeCaseId = created.json?.sync?.stableId;
    requireCondition(typeof smokeCaseId === "string", "Operator case create did not return a stable identifier.");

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
    workspaceId = created.json?.workspace?.workspaceId;
    expectOneOfStatuses(created, [200, 201], "Operator workspace create");
    requireCondition(typeof workspaceId === "string", "Operator workspace create did not return a workspace.");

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
    operatorSummaryIds = result.json.summaries.map((summary) => summary.summaryId);
    requireCondition(
      operatorSummaryIds.length === 3 && new Set(operatorSummaryIds).size === 3,
      "Operator case summary identifiers were not unique."
    );
  });

  await check("operator packet review GET/PUT/stale-ETag", async () => {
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
    operatorReviewProgress = current.json.progress[0];
    const initialEtag = `"${workspaceId}:${operatorReviewProgress.summaryId}:${operatorReviewProgress.revision}"`;
    const completedCheckpointIds = REVIEW_CHECKPOINTS.slice(0, 2);
    const saved = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      `${REVIEW_PROGRESS_PATH}/${operatorReviewProgress.summaryId}`,
      {
      method: "PUT",
      headers: { "If-Match": initialEtag },
      body: JSON.stringify({ completedCheckpointIds })
      }
    );
    expectStatus(saved, 200, "Operator packet review progress save");
    requireCondition(
      saved.json?.progress?.completedCheckpointIds?.join(",") === completedCheckpointIds.join(",") &&
        saved.json.progress.revision === 1 &&
        saved.response.headers.get("etag") === `"${workspaceId}:${operatorReviewProgress.summaryId}:1"`,
      "Operator packet review progress did not return the persisted revision ETag."
    );

    const stale = await authenticatedRequest(
      fetchImpl,
      plan,
      operatorToken,
      `${REVIEW_PROGRESS_PATH}/${operatorReviewProgress.summaryId}`,
      {
      method: "PUT",
      headers: { "If-Match": initialEtag },
      body: JSON.stringify({ completedCheckpointIds: ["intake", "evidence", "missing"] })
      }
    );
    expectStatus(stale, 412, "Stale packet review progress save");
    requireCondition(stale.json?.error === "precondition_failed", "Stale packet review progress did not fail on its old ETag.");

    const persisted = await authenticatedRequest(fetchImpl, plan, operatorToken, REVIEW_PROGRESS_PATH);
    expectStatus(persisted, 200, "Operator packet review progress reload");
    requireCondition(
      persisted.json?.progress?.[0]?.completedCheckpointIds?.join(",") === "intake,evidence" &&
        persisted.json.progress[0].revision === 1,
      "Operator packet review progress was not preserved after the stale write."
    );
  });

  await check("viewer packet review write denial", async () => {
    requireCondition(Boolean(workspaceId && operatorReviewProgress), "Operator packet review progress was unavailable for viewer denial.");
    const result = await authenticatedRequest(
      fetchImpl,
      plan,
      tokens.viewer,
      `${REVIEW_PROGRESS_PATH}/${operatorReviewProgress.summaryId}`,
      {
      method: "PUT",
      headers: { "If-Match": `"${workspaceId}:${operatorReviewProgress.summaryId}:1"` },
      body: JSON.stringify({ completedCheckpointIds: ["intake"] })
      }
    );
    expectStatus(result, 403, "Viewer packet review progress write denial");
  });

  await check("closed invite methods", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const result = await authenticatedRequest(fetchImpl, plan, operatorToken, INVITE_PREVIEW_PATH, { method });
      expectStatus(result, 404, "Unsupported synthetic invite method");
    }
  });

  await check("cross-actor packet review isolation and reset", async () => {
    requireCondition(typeof workspaceId === "string", "Operator workspace was unavailable for isolation checks.");
    const viewer = await authenticatedRequest(fetchImpl, plan, tokens.viewer, WORKSPACE_PATH);
    expectStatus(viewer, 200, "Viewer workspace isolation");
    requireCondition(viewer.json?.workspace === null, "Viewer could read another actor workspace.");
    const admin = await authenticatedRequest(fetchImpl, plan, tokens.admin, WORKSPACE_PATH);
    expectStatus(admin, 200, "Admin workspace isolation");
    requireCondition(admin.json?.workspace === null, "Admin could read another actor workspace.");
    const viewerSummaries = await authenticatedRequest(fetchImpl, plan, tokens.viewer, CASE_SUMMARIES_PATH);
    expectStatus(viewerSummaries, 404, "Viewer cross-actor case summary isolation");
    const adminSummaries = await authenticatedRequest(fetchImpl, plan, tokens.admin, CASE_SUMMARIES_PATH);
    expectStatus(adminSummaries, 404, "Admin cross-actor case summary isolation");
    const viewerReview = await authenticatedRequest(fetchImpl, plan, tokens.viewer, REVIEW_PROGRESS_PATH);
    expectStatus(viewerReview, 404, "Viewer cross-actor packet review isolation");
    const adminReview = await authenticatedRequest(fetchImpl, plan, tokens.admin, REVIEW_PROGRESS_PATH);
    expectStatus(adminReview, 404, "Admin cross-actor packet review isolation");

    const adminCreate = await authenticatedRequest(fetchImpl, plan, tokens.admin, WORKSPACE_PATH, {
      method: "POST"
    });
    expectOneOfStatuses(adminCreate, [200, 201], "Admin independent workspace create");
    const adminWorkspaceId = adminCreate.json?.workspace?.workspaceId;
    requireCondition(
      typeof adminWorkspaceId === "string" && adminWorkspaceId !== workspaceId,
      "Admin workspace was not independent from the operator workspace."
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

    const resetHeaders = { "If-Match": `"${workspaceId}"` };
    const viewerReset = await authenticatedRequest(fetchImpl, plan, tokens.viewer, WORKSPACE_PATH, {
      method: "DELETE",
      headers: resetHeaders
    });
    expectStatus(viewerReset, 403, "Viewer cross-actor workspace reset denial");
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

export function formatSyntheticStagingSmokeResult(result) {
  const summary = result.ok ? "PASS: CaseProof synthetic staging smoke passed." : "FAIL: CaseProof synthetic staging smoke failed.";
  const lines = [summary, ...result.checks.map((check) => `- ${check}`)];
  if (result.failures.length) lines.push(...result.failures.map((failure) => `- ${failure}`));
  return `${lines.join("\n")}\n`;
}

export async function main(baseEnv = process.env, fetchImpl = globalThis.fetch) {
  const plan = buildSyntheticStagingSmokePlan(baseEnv);
  const result = await runSyntheticStagingSmoke(plan, fetchImpl);
  process.stdout.write(formatSyntheticStagingSmokeResult(result));
  return result.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((code) => {
    process.exitCode = code;
  });
}
