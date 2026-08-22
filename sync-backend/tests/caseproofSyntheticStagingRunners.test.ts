import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const EXPECTED_API_HANDOFF_TRANSITION_EVENT_COUNT = 18;
const EXPECTED_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR = 6;
const EXPECTED_BROWSER_REPORT_BACK_ACTOR_COUNT = 3;
const EXPECTED_BROWSER_HANDOFF_TRANSITION_EVENT_COUNT =
  EXPECTED_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR * EXPECTED_BROWSER_REPORT_BACK_ACTOR_COUNT;
const EXPECTED_CONCURRENCY_HANDOFF_TRANSITION_EVENT_COUNT = 36;
const EXPECTED_PRE_ROLLBACK_HANDOFF_TRANSITION_EVENT_COUNT =
  EXPECTED_API_HANDOFF_TRANSITION_EVENT_COUNT +
  EXPECTED_CONCURRENCY_HANDOFF_TRANSITION_EVENT_COUNT +
  EXPECTED_BROWSER_HANDOFF_TRANSITION_EVENT_COUNT;

type SmokeModule = typeof import("../../scripts/web-sync-caseproof-synthetic-staging-smoke.mjs");
type LifecycleModule = typeof import("../../scripts/web-sync-caseproof-synthetic-staging.mjs");

async function loadSmoke(): Promise<SmokeModule> {
  return import("../../scripts/web-sync-caseproof-synthetic-staging-smoke.mjs") as Promise<SmokeModule>;
}

async function loadLifecycle(): Promise<LifecycleModule> {
  return import("../../scripts/web-sync-caseproof-synthetic-staging.mjs") as Promise<LifecycleModule>;
}

function safeEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging",
    SMOKE_WEB_URL: "http://localhost:5174",
    SMOKE_BACKEND_URL: "http://localhost:8789",
    SMOKE_OIDC_ISSUER: "http://localhost:8789/synthetic-oidc",
    SMOKE_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
    SMOKE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
    ...overrides
  };
}

function json(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", ...init.headers }, ...init });
}

type SmokeRole = "viewer" | "operator" | "admin";

function authRole(init?: RequestInit): SmokeRole | undefined {
  const value = new Headers(init?.headers).get("authorization") ?? "";
  return value.match(/token-(viewer|operator|admin)/u)?.[1] as SmokeRole | undefined;
}

function authIdentityRole(init?: RequestInit): SmokeRole | undefined {
  const value = new Headers(init?.headers).get("authorization") ?? "";
  const match = value.match(/token-(viewer|operator|admin)-identity-(viewer|operator|admin)/u);
  return (match?.[2] ?? match?.[1]) as SmokeRole | undefined;
}

const smokeAuditEvents = [
  { action: "create", actorRole: "operator", changedFields: ["status"] },
  { action: "update", actorRole: "operator", changedFields: ["needsReview"] }
];
const smokeWorkspaceRoles = new Set<string>();
const smokeWorkspaceIds = {
  operator: "11111111-1111-4111-8111-111111111111",
  admin: "22222222-2222-4222-8222-222222222222",
  viewer: "11111111-1111-4111-8111-111111111111"
} as const;
const smokeWorkspaceMembershipRoles = new Map<SmokeRole, "owner" | "operator">();
const smokeOnboarding = new Map<SmokeRole, {
  workspaceId: string;
  completedStepIds: string[];
  revision: number;
}>();
const initialSmokeClaimCode = `CPTRIAL-${"A".repeat(24)}`;
const replacementSmokeClaimCode = `CPTRIAL-${"B".repeat(24)}`;
let smokeClaimCode = initialSmokeClaimCode;
const smokeInvitation = {
  invitationId: "33333333-3333-4333-8333-333333333333",
  workspaceId: smokeWorkspaceIds.operator,
  status: "none" as "none" | "pending" | "accepted" | "revoked",
  participantRole: "operator" as const,
  delivery: "manual_code_only" as const,
  publicLink: "disabled" as const,
  createdAt: "2026-07-12T12:00:00.000Z",
  acceptedAt: null as string | null
};
const smokeReviewProgress = new Map<string, Array<{
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  completedCheckpointIds: string[];
  revision: number;
}>>();
const smokeMissingInformationResolutions = new Map<string, {
  workspaceId: string;
  summaryId: string;
  displayOrder: 1;
  resolutionState: "recorded";
  revision: 1;
  sourceReviewRevision: number;
}>();
const smokeProductionHoldChoices = new Map<string, {
  workspaceId: string;
  summaryId: string;
  displayOrder: 1;
  choice: "hold_for_missing_information" | "continue_human_review";
  revision: number;
  sourceReviewRevision: number;
  sourceResolutionRevision: 1;
}>();
type SmokeHandoffRehearsalState = "not_started" | "rehearsal_prepared" | "rehearsal_recorded";
type SmokeHandoffRehearsal = {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  labDirectoryEntryId: string;
  state: SmokeHandoffRehearsalState;
  followUpRequired: boolean;
  revision: number;
};
const smokeHandoffRehearsals = new Map<SmokeRole, SmokeHandoffRehearsal[]>();
type SmokeReportBackChoice = "unanswered" | "clear" | "needs_follow_up";
type SmokeReportBack = {
  workspaceId: string;
  workflowClarity: SmokeReportBackChoice;
  packetEvidenceClarity: SmokeReportBackChoice;
  missingInformationClarity: SmokeReportBackChoice;
  routeOwnerClarity: SmokeReportBackChoice;
  trialReadoutClarity: SmokeReportBackChoice;
  revision: number;
};
const smokeReportBack = new Map<string, SmokeReportBack>();
const smokeReportBackKeys = [
  "workflowClarity",
  "packetEvidenceClarity",
  "missingInformationClarity",
  "routeOwnerClarity",
  "trialReadoutClarity"
] as const;
const smokeReportBackChoices = new Set<SmokeReportBackChoice>(["unanswered", "clear", "needs_follow_up"]);
type SmokeEvaluationReceipt = {
  workspaceId: string;
  contractVersion: 1;
  receiptType: "synthetic_trial_evaluation";
  status: "recorded";
  evaluationVersion: 1;
  synthetic: true;
  sourceReportBackRevision: number;
  recordedAt: string;
  approval: "not_granted";
  humanVerification: "not_proven";
  staging: "not_started";
  production: "closed";
  phi: "excluded";
};
const smokeEvaluationReceipts = new Map<string, SmokeEvaluationReceipt>();
type SmokeObservation = {
  workspaceId: string;
  contractVersion: 1;
  observationVersion: 2;
  status: "recorded";
  sourceReportBackRevision: number;
  facilitatedSessionContext: "assisted_rehearsal";
  frictionCategories: string[];
  sessionConditions: {
    participantControlledBrowser: true;
    visibleGuidanceOnly: true;
    syntheticDataOnly: true;
  };
  recordedAt: string;
  observationScope: "facilitated_internal_synthetic";
  independentHumanIdentity: "not_proven";
  outsideLabValidation: "not_claimed";
  approval: "not_granted";
  production: "closed";
  phi: "excluded";
};
const smokeObservations = new Map<string, SmokeObservation>();
type SmokeFollowUpRetest = {
  workspaceId: string;
  contractVersion: 1;
  retestVersion: 1;
  status: "prepared";
  sourceReportBackRevision: number;
  facilitatedSessionContext: "assisted_rehearsal";
  focusCategories: string[];
  preparedAt: string;
  attempt: 2;
  attemptLimit: 2;
  observationScope: "facilitated_internal_synthetic";
  independentHumanIdentity: "not_proven";
  outsideLabValidation: "not_claimed";
  approval: "not_granted";
  production: "closed";
  phi: "excluded";
  completed: boolean;
};
const smokeFollowUpRetests = new Map<string, SmokeFollowUpRetest>();

function smokeSummaryIds(role: SmokeRole) {
  const summaryPrefix = role === "admin" ? "0000000010" : "0000000000";
  return [1, 2, 3].map(
    (displayOrder) => `00000000-0000-4000-8000-${summaryPrefix}${displayOrder.toString().padStart(2, "0")}`
  );
}

function smokeLabEntry(role: SmokeRole) {
  return {
    id:
      role === "admin"
        ? "44444444-4444-4444-8444-444444444444"
        : "55555555-5555-4555-8555-555555555555",
    entryKind: "unmanaged_lab",
    displayName: "Synthetic Review Lab",
    connectionStatus: "active",
    caseProofVerificationStatus: "not_applicable",
    manualPacketAllowed: true,
    seamlessExchangeEligible: false,
    synthetic: true
  };
}

function createSmokeReviewProgress(role: SmokeRole) {
  const workspaceId = smokeWorkspaceIds[role];
  const progress = smokeSummaryIds(role).map((summaryId, index) => ({
    workspaceId,
    summaryId,
    displayOrder: index + 1,
    completedCheckpointIds: [],
    revision: 0
  }));
  smokeReviewProgress.set(role, progress);
  return progress;
}

function createSmokeHandoffRehearsals(role: SmokeRole) {
  const workspaceId = smokeWorkspaceIds[role];
  const labDirectoryEntryId = smokeLabEntry(role).id;
  const rehearsals = smokeSummaryIds(role).map((summaryId, index) => ({
    workspaceId,
    summaryId,
    displayOrder: index + 1,
    labDirectoryEntryId,
    state: "not_started" as const,
    followUpRequired: false,
    revision: 0
  }));
  smokeHandoffRehearsals.set(role, rehearsals);
  return rehearsals;
}

function createSmokeOnboarding(role: SmokeRole) {
  const progress = {
    workspaceId: smokeWorkspaceIds[role],
    completedStepIds: [] as string[],
    revision: 0
  };
  smokeOnboarding.set(role, progress);
  return progress;
}

function createSmokeReportBack(role: SmokeRole) {
  const reportBack: SmokeReportBack = {
    workspaceId: smokeWorkspaceIds[role],
    workflowClarity: "unanswered",
    packetEvidenceClarity: "unanswered",
    missingInformationClarity: "unanswered",
    routeOwnerClarity: "unanswered",
    trialReadoutClarity: "unanswered",
    revision: 0
  };
  smokeReportBack.set(role, reportBack);
  return reportBack;
}

function createSmokeEvaluationReceipt(role: SmokeRole, sourceReportBackRevision: number) {
  const evaluationReceipt: SmokeEvaluationReceipt = {
    workspaceId: smokeWorkspaceIds[role],
    contractVersion: 1,
    receiptType: "synthetic_trial_evaluation",
    status: "recorded",
    evaluationVersion: 1,
    synthetic: true,
    sourceReportBackRevision,
    recordedAt: role === "viewer" ? "2026-07-15T12:01:00.000Z" : "2026-07-15T12:00:00.000Z",
    approval: "not_granted",
    humanVerification: "not_proven",
    staging: "not_started",
    production: "closed",
    phi: "excluded"
  };
  smokeEvaluationReceipts.set(role, evaluationReceipt);
  return evaluationReceipt;
}

function hasFullyAnsweredSmokeReportBack(reportBack: SmokeReportBack) {
  return reportBack.revision >= 1 && smokeReportBackKeys.every((key) => reportBack[key] !== "unanswered");
}

function hasExactSmokeReviewPrerequisite(role: SmokeRole) {
  return (smokeReviewProgress.get(role) ?? []).every(
    (entry) =>
      entry.completedCheckpointIds.length === 5 &&
      entry.completedCheckpointIds.join(",") === ["intake", "evidence", "missing", "route", "review"].join(",")
  );
}

function hasExactSmokeResolutionPrerequisite(role: SmokeRole) {
  const resolution = smokeMissingInformationResolutions.get(role);
  const firstProgress = smokeReviewProgress.get(role)?.[0];
  return Boolean(
    resolution &&
      firstProgress &&
      resolution.workspaceId === smokeWorkspaceIds[role] &&
      resolution.summaryId === firstProgress.summaryId &&
      resolution.sourceReviewRevision <= firstProgress.revision
  );
}

function hasExactSmokeHandoffPrerequisite(role: SmokeRole) {
  const rehearsals = smokeHandoffRehearsals.get(role) ?? [];
  return rehearsals.length === 3 && rehearsals.every(
    (rehearsal) => rehearsal.state === "rehearsal_recorded" && rehearsal.revision === 2
  );
}

function smokeFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const url = new URL(String(input));
  const role = authRole(init);
  const identityRole = authIdentityRole(init);
  if (url.pathname === "/health") return Promise.resolve(json({ ok: true }));
  if (url.port === "5174") return Promise.resolve(new Response("<!doctype html><html></html>", { status: 200 }));
  if (url.pathname.endsWith("/.well-known/openid-configuration")) {
    return Promise.resolve(json({
      issuer: "http://localhost:8789/synthetic-oidc",
      authorization_endpoint: "http://localhost:8789/synthetic-oidc/authorize",
      token_endpoint: "http://localhost:8789/synthetic-oidc/token"
    }));
  }
  if (url.pathname.endsWith("/authorize/complete")) {
    const requestedRole = url.searchParams.get("role") ?? "viewer";
    const requestedIdentityRole = url.searchParams.get("identity_role") ?? requestedRole;
    return Promise.resolve(new Response(null, {
      status: 302,
      headers: {
        location: `http://localhost:5174/auth/callback?code=code-${requestedRole}-identity-${requestedIdentityRole}&state=${url.searchParams.get("state")}`
      }
    }));
  }
  if (url.pathname.endsWith("/token")) {
    const body = new URLSearchParams(String(init.body));
    const requestedClaims = body.get("code")?.replace("code-", "") ?? "viewer-identity-viewer";
    return Promise.resolve(json({ access_token: `token-${requestedClaims}-long-enough-not-to-print` }));
  }
  if (url.pathname === "/v1/me") {
    return Promise.resolve(json({
      id: `synthetic-${identityRole}-staff`,
      role,
      email: `${identityRole}.synthetic@example.invalid`,
      authMode: "oidc"
    }));
  }
  if (url.pathname === "/v1/internal/caseproof/runtime-posture") {
    return Promise.resolve(json({
      environment: "synthetic_staging",
      dataBoundary: "synthetic_only",
      auth: { mode: "oidc", mfa: "verified" },
      gates: {
        accountsEnabled: true,
        syntheticTrialWorkspaceEnabled: true,
        syntheticCaseSummariesEnabled: true,
        syntheticTrialReviewProgressEnabled: true,
        syntheticTrialHandoffRehearsalEnabled: true,
        labDirectoryEnabled: true,
        externalExchangeEnabled: false,
        productionEnabled: false
      },
      actions: { workspaceResetAvailable: true, sendingAvailable: false, uploadsAvailable: false, aiAvailable: false }
    }));
  }
  if (url.pathname === "/v1/internal/caseproof/synthetic-vision/fixtures") {
    return Promise.resolve(json({
      schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
      fixtures: Array.from({ length: 4 }, (_, fixtureIndex) => ({
        fixtureId: `synthetic-evidence-case-${String(fixtureIndex + 1).padStart(2, "0")}-v2`,
              evidenceAssets: Array.from({ length: 5 }, (_, assetIndex) => ({
                sourceId: `source-${String(assetIndex + 1).padStart(2, "0")}`
              }))
      }))
    }));
  }
  if (/^\/v1\/internal\/caseproof\/synthetic-vision\/fixtures\/synthetic-evidence-case-\d{2}-v2\/assets\/source-\d{2}$/u.test(url.pathname)) {
    const bytes = new Uint8Array(1024);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    return Promise.resolve(new Response(bytes, {
      status: 200,
      headers: { "Content-Type": "image/png" }
    }));
  }
  if (url.pathname === "/v1/cdl-cases" && init.method === "POST") {
    if (role === "viewer") return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    return Promise.resolve(json(JSON.parse(String(init.body)), { status: 201 }));
  }
  if (url.pathname === "/v1/cdl-cases") {
    return Promise.resolve(json({ data: [{ record: { patientIdentifier: "SYNTHETIC, S0001" } }] }));
  }
  if (url.pathname.startsWith("/v1/cdl-cases/")) {
    if (init.method === "DELETE") {
      return Promise.resolve(role === "operator"
        ? json({ error: "insufficient_role" }, { status: 403 })
        : json({ archived: true }));
    }
    if (init.method === "PUT") {
      const payload = JSON.parse(String(init.body));
      return Promise.resolve(payload.record.priority === "urgent"
        ? json({ code: "sync_conflict" }, { status: 409 })
        : json(payload));
    }
  }
  if (url.pathname.startsWith("/v1/audit/cdl-cases/")) {
    return Promise.resolve(json({ data: smokeAuditEvents }));
  }
  if (url.pathname === "/v1/caseproof/lab-directory" || url.pathname.startsWith("/v1/caseproof/lab-directory/")) {
    if (init.method && init.method !== "GET") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "active_account_required" }, { status: 403 }));
    }
    const entry = smokeLabEntry(identityRole);
    if (url.pathname === "/v1/caseproof/lab-directory") {
      return Promise.resolve(json({ entries: [entry] }));
    }
    return Promise.resolve(
      url.pathname.endsWith(`/${entry.id}`)
        ? json({ entry })
        : json({ error: "not_found" }, { status: 404 })
    );
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-workspace") {
    if (init.method === "POST") {
      if ((role === "operator" || role === "admin") && identityRole) {
        smokeWorkspaceRoles.add(identityRole);
        smokeWorkspaceMembershipRoles.set(identityRole, "owner");
        createSmokeOnboarding(identityRole);
        createSmokeReviewProgress(identityRole);
        createSmokeHandoffRehearsals(identityRole);
        createSmokeReportBack(identityRole);
        smokeEvaluationReceipts.delete(identityRole);
        smokeObservations.delete(smokeWorkspaceIds[identityRole]);
        smokeFollowUpRetests.delete(smokeWorkspaceIds[identityRole]);
      }
      return Promise.resolve(role === "viewer"
        ? json({ error: "insufficient_role" }, { status: 403 })
        : json({ workspace: {
            workspaceId: smokeWorkspaceIds[identityRole as SmokeRole],
            accountKind: "demo",
            environment: "demo",
            synthetic: true,
            membershipRole: "owner"
          } }, { status: 201 }));
    }
    if (init.method === "DELETE") {
      if (role === "viewer") return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
      if (!identityRole || smokeWorkspaceMembershipRoles.get(identityRole) !== "owner") {
        return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
      }
      const ownWorkspaceId = smokeWorkspaceIds[identityRole];
      const expectedWorkspaceId = new Headers(init.headers).get("if-match")?.replaceAll('"', "");
      if (!smokeWorkspaceRoles.has(identityRole)) {
        return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
      }
      if (expectedWorkspaceId !== ownWorkspaceId) {
        return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
      }
      smokeWorkspaceRoles.delete(identityRole);
      smokeWorkspaceMembershipRoles.delete(identityRole);
      smokeOnboarding.delete(identityRole);
      smokeReviewProgress.delete(identityRole);
      smokeMissingInformationResolutions.delete(identityRole);
      smokeProductionHoldChoices.delete(identityRole);
      smokeHandoffRehearsals.delete(identityRole);
      smokeReportBack.delete(identityRole);
      smokeEvaluationReceipts.delete(identityRole);
      smokeObservations.delete(ownWorkspaceId);
      smokeFollowUpRetests.delete(ownWorkspaceId);
      if (identityRole === "operator") {
        smokeWorkspaceRoles.delete("viewer");
        smokeWorkspaceMembershipRoles.delete("viewer");
        smokeOnboarding.delete("viewer");
        smokeReviewProgress.delete("viewer");
        smokeMissingInformationResolutions.delete("viewer");
        smokeProductionHoldChoices.delete("viewer");
        smokeHandoffRehearsals.delete("viewer");
        smokeReportBack.delete("viewer");
        smokeEvaluationReceipts.delete("viewer");
        if (smokeInvitation.status === "pending" || smokeInvitation.status === "accepted") {
          smokeInvitation.status = "revoked";
          smokeInvitation.acceptedAt = null;
        }
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    const ownWorkspaceId = identityRole ? smokeWorkspaceIds[identityRole] : null;
    return Promise.resolve(json({
      workspace: ownWorkspaceId && identityRole && smokeWorkspaceRoles.has(identityRole)
        ? {
            workspaceId: ownWorkspaceId,
            accountKind: "demo",
            environment: "demo",
            synthetic: true,
            membershipRole: smokeWorkspaceMembershipRoles.get(identityRole)
          }
        : null
      }));
  }
  if (url.pathname.endsWith("/lab-route")) {
    if (url.searchParams.size > 0) {
      return Promise.resolve(json({ error: "invalid_request" }, { status: 400 }));
    }
    if (init.method && init.method !== "GET") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const lab = smokeLabEntry(identityRole);
    return Promise.resolve(json({
      workspaceId: smokeWorkspaceIds[identityRole],
      labRoute: {
        labDirectoryEntryId: lab.id,
        displayName: lab.displayName,
        routeMode: "manual_review",
        manualPacketAllowed: true,
        seamlessExchangeEligible: false,
        synthetic: true
      },
      summaryBindings: smokeSummaryIds(identityRole).map((summaryId, index) => ({
        summaryId,
        displayOrder: index + 1,
        labDirectoryEntryId: lab.id
      }))
    }, {
      headers: {
        "cache-control": "no-store, private",
        vary: "Authorization, X-Dev-User, X-Dev-Role"
      }
    }));
  }
  if (url.pathname.endsWith("/case-summaries")) {
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const workspaceId = smokeWorkspaceIds[identityRole];
    return Promise.resolve(json({
      workspaceId,
      summaries: smokeSummaryIds(identityRole).map((summaryId, index) => ({
        summaryId,
        displayOrder: index + 1
      }))
    }));
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-workspace/snapshot") {
    if (init.method && init.method !== "GET") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    return Promise.resolve(json({
      evaluationReceipt: smokeEvaluationReceipts.get(identityRole) ?? null
    }, {
      headers: {
        "cache-control": "no-store, private",
        vary: "Authorization, X-Dev-User, X-Dev-Role"
      }
    }));
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-workspace/evaluation-receipt") {
    if (init.method !== "PUT") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (url.searchParams.size > 0 || init.body !== undefined) {
      return Promise.resolve(json({ error: "invalid_request" }, { status: 400 }));
    }
    const reportBack = smokeReportBack.get(identityRole) ?? createSmokeReportBack(identityRole);
    const requested = new Headers(init.headers).get("if-match");
    if (requested !== `"${reportBack.workspaceId}:${reportBack.revision}"`) {
      return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
    }
    if (!hasFullyAnsweredSmokeReportBack(reportBack)) {
      return Promise.resolve(json({ error: "evaluation_receipt_prerequisite_required" }, { status: 409 }));
    }
    const evaluationReceipt =
      smokeEvaluationReceipts.get(identityRole) ??
      createSmokeEvaluationReceipt(identityRole, reportBack.revision);
    return Promise.resolve(json({ evaluationReceipt }, {
      headers: {
        "cache-control": "no-store, private",
        vary: "Authorization, X-Dev-User, X-Dev-Role"
      }
    }));
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-workspace/participant-report-back") {
    if (
      identityRole !== "operator" ||
      !smokeWorkspaceRoles.has(identityRole) ||
      smokeWorkspaceMembershipRoles.get(identityRole) !== "owner"
    ) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const participantStatus =
      smokeInvitation.status === "accepted"
        ? "joined"
        : smokeInvitation.status === "pending"
          ? "claim_pending"
          : "not_invited";
    const stage =
      participantStatus === "not_invited"
        ? "not_prepared"
        : participantStatus === "claim_pending"
          ? "ready_for_tester"
          : smokeEvaluationReceipts.has("viewer")
            ? "readout"
            : smokeReportBack.has("viewer") &&
                hasFullyAnsweredSmokeReportBack(smokeReportBack.get("viewer")!)
              ? "report_back"
              : "joined";
    return Promise.resolve(json({
      workspaceId: smokeWorkspaceIds.operator,
      participantStatus,
      stage,
      reportBack: participantStatus === "joined" ? (smokeReportBack.get("viewer") ?? null) : null,
      evaluationReceipt:
        participantStatus === "joined" ? (smokeEvaluationReceipts.get("viewer") ?? null) : null,
      observation:
        participantStatus === "joined"
          ? (smokeObservations.get(smokeWorkspaceIds.operator) ?? null)
          : null
    }));
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-workspace/follow-up-retest") {
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const workspaceId = smokeWorkspaceIds[identityRole];
    const existing = smokeFollowUpRetests.get(workspaceId);
    if (!init.method || init.method === "GET") {
      if (!existing) return Promise.resolve(json({ followUpRetest: null }));
      const { completed: _completed, ...followUpRetest } = existing;
      return Promise.resolve(json({ followUpRetest }));
    }
    if (init.method !== "PUT") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (smokeWorkspaceMembershipRoles.get(identityRole) !== "owner") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (existing?.completed) {
      return Promise.resolve(
        json(
          { error: "synthetic_trial_follow_up_retest_attempt_limit_reached" },
          { status: 409 }
        )
      );
    }
    if (existing) {
      const { completed: _completed, ...followUpRetest } = existing;
      return Promise.resolve(json({ followUpRetest }));
    }
    const sourceObservation = smokeObservations.get(workspaceId);
    const participantReportBack = smokeReportBack.get("viewer");
    if (
      !sourceObservation ||
      !participantReportBack ||
      new Headers(init.headers).get("if-match") !==
        `"${workspaceId}:${participantReportBack.revision}"`
    ) {
      return Promise.resolve(
        json(
          { error: "synthetic_trial_follow_up_retest_prerequisite_required" },
          { status: 409 }
        )
      );
    }
    const followUpRetest: SmokeFollowUpRetest = {
      workspaceId,
      contractVersion: 1,
      retestVersion: 1,
      status: "prepared",
      sourceReportBackRevision: participantReportBack.revision,
      facilitatedSessionContext: sourceObservation.facilitatedSessionContext,
      focusCategories: [...sourceObservation.frictionCategories],
      preparedAt: "2026-07-15T12:10:00.000Z",
      attempt: 2,
      attemptLimit: 2,
      observationScope: "facilitated_internal_synthetic",
      independentHumanIdentity: "not_proven",
      outsideLabValidation: "not_claimed",
      approval: "not_granted",
      production: "closed",
      phi: "excluded",
      completed: false
    };
    smokeFollowUpRetests.set(workspaceId, followUpRetest);
    smokeObservations.delete(workspaceId);
    createSmokeOnboarding("viewer");
    createSmokeReviewProgress("viewer");
    smokeMissingInformationResolutions.delete("viewer");
    smokeProductionHoldChoices.delete("viewer");
    createSmokeHandoffRehearsals("viewer");
    smokeReportBack.delete("viewer");
    smokeEvaluationReceipts.delete("viewer");
    const { completed: _completed, ...responseRetest } = followUpRetest;
    return Promise.resolve(json({ followUpRetest: responseRetest }, { status: 201 }));
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-workspace/internal-observation") {
    if (init.method !== "PUT") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (
      !identityRole ||
      !smokeWorkspaceRoles.has(identityRole) ||
      smokeWorkspaceMembershipRoles.get(identityRole) !== "owner"
    ) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const ownerWorkspaceId = smokeWorkspaceIds[identityRole];
    const requested = new Headers(init.headers).get("if-match");
    const participantRole = identityRole === "operator" ? "viewer" : undefined;
    const participantReport = participantRole ? smokeReportBack.get(participantRole) : undefined;
    if (!requested?.startsWith(`"${ownerWorkspaceId}:`)) {
      return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
    }
    if (
      !participantReport ||
      requested !== `"${ownerWorkspaceId}:${participantReport.revision}"` ||
      !hasFullyAnsweredSmokeReportBack(participantReport) ||
      !smokeEvaluationReceipts.has(participantRole)
    ) {
      return Promise.resolve(json({ error: "synthetic_trial_observation_prerequisite_required" }, { status: 409 }));
    }
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    if (body.facilitatedSessionContext !== "assisted_rehearsal") {
      return Promise.resolve(json({ error: "invalid_request" }, { status: 400 }));
    }
    const categories = Array.isArray(body.frictionCategories)
      ? ["trial_entry", "workspace_setup", "packet_review", "report_back", "readout_next_action"].filter(
          (category) => body.frictionCategories?.includes(category)
        )
      : [];
    const existing = smokeObservations.get(ownerWorkspaceId);
    if (existing) {
      return Promise.resolve(
        existing.facilitatedSessionContext === body.facilitatedSessionContext &&
          JSON.stringify(existing.frictionCategories) === JSON.stringify(categories)
          ? json({ observation: existing })
          : json({ error: "conflict" }, { status: 409 })
      );
    }
    const observation: SmokeObservation = {
      workspaceId: ownerWorkspaceId,
      contractVersion: 1,
      observationVersion: 2,
      status: "recorded",
      sourceReportBackRevision: participantReport.revision,
      facilitatedSessionContext: "assisted_rehearsal",
      frictionCategories: categories,
      sessionConditions: {
        participantControlledBrowser: true,
        visibleGuidanceOnly: true,
        syntheticDataOnly: true
      },
      recordedAt: "2026-07-15T12:05:00.000Z",
      observationScope: "facilitated_internal_synthetic",
      independentHumanIdentity: "not_proven",
      outsideLabValidation: "not_claimed",
      approval: "not_granted",
      production: "closed",
      phi: "excluded"
    };
    smokeObservations.set(ownerWorkspaceId, observation);
    const retest = smokeFollowUpRetests.get(ownerWorkspaceId);
    if (retest) retest.completed = true;
    return Promise.resolve(json({ observation }, { status: 201 }));
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-workspace/report-back") {
    if (init.method === "PUT" && role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (
      !hasExactSmokeReviewPrerequisite(identityRole) ||
      (smokeWorkspaceMembershipRoles.get(identityRole) === "operator" &&
        !hasExactSmokeResolutionPrerequisite(identityRole)) ||
      !hasExactSmokeHandoffPrerequisite(identityRole)
    ) {
      return Promise.resolve(json({ error: "report_back_prerequisite_required" }, { status: 409 }));
    }
    const reportBack = smokeReportBack.get(identityRole) ?? createSmokeReportBack(identityRole);
    if (init.method === "PUT") {
      if (smokeObservations.has(reportBack.workspaceId)) {
        return Promise.resolve(json({ error: "report_back_prerequisite_required" }, { status: 409 }));
      }
      const requested = new Headers(init.headers).get("if-match");
      const expected = `"${reportBack.workspaceId}:${reportBack.revision}"`;
      if (requested !== expected) {
        return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
      }
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (
        Object.keys(body).length !== smokeReportBackKeys.length ||
        !smokeReportBackKeys.every(
          (key) => typeof body[key] === "string" && smokeReportBackChoices.has(body[key] as SmokeReportBackChoice)
        )
      ) {
        return Promise.resolve(json({ error: "invalid_request" }, { status: 400 }));
      }
      Object.assign(reportBack, {
        workflowClarity: body.workflowClarity,
        packetEvidenceClarity: body.packetEvidenceClarity,
        missingInformationClarity: body.missingInformationClarity,
        routeOwnerClarity: body.routeOwnerClarity,
        trialReadoutClarity: body.trialReadoutClarity,
        revision: reportBack.revision + 1
      });
      return Promise.resolve(json({ reportBack }, {
        headers: { etag: `"${reportBack.workspaceId}:${reportBack.revision}"` }
      }));
    }
    if (init.method && init.method !== "GET") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    return Promise.resolve(json({ reportBack }, {
      headers: { etag: `"${reportBack.workspaceId}:${reportBack.revision}"` }
    }));
  }
  if (url.pathname.startsWith("/v1/caseproof/synthetic-trial-workspace/handoff-rehearsals")) {
    if (init.method === "PUT" && role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const rehearsals = smokeHandoffRehearsals.get(identityRole) ?? createSmokeHandoffRehearsals(identityRole);
    if (init.method === "PUT") {
      const summaryId = url.pathname.split("/").at(-1);
      const rehearsal = rehearsals.find((candidate) => candidate.summaryId === summaryId);
      const requested = new Headers(init.headers).get("if-match");
      const expected = rehearsal
        ? `"${rehearsal.workspaceId}:${rehearsal.summaryId}:${rehearsal.revision}"`
        : null;
      if (!rehearsal || requested !== expected) {
        return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
      }
      if (!hasExactSmokeReviewPrerequisite(identityRole)) {
        return Promise.resolve(json({ error: "handoff_rehearsal_prerequisite_required" }, { status: 409 }));
      }
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      const nextState = rehearsal.state === "not_started"
        ? "rehearsal_prepared"
        : rehearsal.state === "rehearsal_prepared"
          ? "rehearsal_recorded"
          : null;
      if (
        Object.keys(body).sort().join(",") !== "followUpRequired,state" ||
        typeof body.followUpRequired !== "boolean" ||
        body.state !== nextState
      ) {
        return Promise.resolve(json({ error: "handoff_rehearsal_transition_invalid" }, { status: 409 }));
      }
      rehearsal.state = body.state as SmokeHandoffRehearsalState;
      rehearsal.followUpRequired = body.followUpRequired;
      rehearsal.revision += 1;
      return Promise.resolve(json({ rehearsal }, {
        headers: {
          etag: `"${rehearsal.workspaceId}:${rehearsal.summaryId}:${rehearsal.revision}"`,
          "cache-control": "no-store, private",
          vary: "Authorization, X-Dev-User, X-Dev-Role"
        }
      }));
    }
    if (init.method && init.method !== "GET") {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    return Promise.resolve(json({
      workspaceId: smokeWorkspaceIds[identityRole],
      rehearsals
    }, {
      headers: {
        "cache-control": "no-store, private",
        vary: "Authorization, X-Dev-User, X-Dev-Role"
      }
    }));
  }
  if (url.pathname.startsWith("/v1/caseproof/synthetic-trial-workspace/missing-information-resolution")) {
    if (init.method === "PUT" && role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (
      !identityRole ||
      !smokeWorkspaceRoles.has(identityRole) ||
      smokeWorkspaceMembershipRoles.get(identityRole) !== "operator"
    ) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const progress = smokeReviewProgress.get(identityRole) ?? createSmokeReviewProgress(identityRole);
    const firstProgress = progress[0];
    if (!firstProgress) {
      return Promise.resolve(json({ error: "conflict" }, { status: 409 }));
    }
    if (init.method === "PUT") {
      const requested = new Headers(init.headers).get("if-match");
      if (
        requested !== `"${firstProgress.workspaceId}:${firstProgress.summaryId}:${firstProgress.revision}"` ||
        firstProgress.completedCheckpointIds.join(",") !== ["intake", "evidence", "missing"].join(",")
      ) {
        return Promise.resolve(json({ error: "prerequisite_required" }, { status: 409 }));
      }
      const existing = smokeMissingInformationResolutions.get(identityRole);
      const resolution = existing ?? {
        workspaceId: firstProgress.workspaceId,
        summaryId: firstProgress.summaryId,
        displayOrder: 1 as const,
        resolutionState: "recorded" as const,
        revision: 1 as const,
        sourceReviewRevision: firstProgress.revision
      };
      smokeMissingInformationResolutions.set(identityRole, resolution);
      return Promise.resolve(json({ resolution }, { status: existing ? 200 : 201 }));
    }
    return Promise.resolve(json({
      workspaceId: smokeWorkspaceIds[identityRole],
      resolution: smokeMissingInformationResolutions.get(identityRole) ?? null
    }));
  }
  if (url.pathname.startsWith("/v1/caseproof/synthetic-trial-workspace/production-hold-choice")) {
    if (init.method === "PUT" && role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (
      !identityRole ||
      !smokeWorkspaceRoles.has(identityRole) ||
      smokeWorkspaceMembershipRoles.get(identityRole) !== "operator"
    ) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const progress = smokeReviewProgress.get(identityRole) ?? createSmokeReviewProgress(identityRole);
    const firstProgress = progress[0];
    const resolution = smokeMissingInformationResolutions.get(identityRole);
    if (!firstProgress || !resolution) {
      return Promise.resolve(json({ error: "prerequisite_required" }, { status: 409 }));
    }
    if (init.method === "PUT") {
      const requested = new Headers(init.headers).get("if-match");
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      const existing = smokeProductionHoldChoices.get(identityRole);
      const expectedRevision = existing?.revision ?? 0;
      if (
        requested !== `"${firstProgress.workspaceId}:${firstProgress.summaryId}:${expectedRevision}"` ||
        Object.keys(body).join(",") !== "choice" ||
        (body.choice !== "hold_for_missing_information" && body.choice !== "continue_human_review")
      ) {
        return Promise.resolve(json({ error: "conflict" }, { status: 409 }));
      }
      if (
        existing?.choice === "continue_human_review" &&
        body.choice === "hold_for_missing_information"
      ) {
        return Promise.resolve(json({ error: "invalid_transition" }, { status: 409 }));
      }
      const productionHoldChoice = {
        workspaceId: firstProgress.workspaceId,
        summaryId: firstProgress.summaryId,
        displayOrder: 1 as const,
        choice: body.choice,
        revision: expectedRevision + 1,
        sourceReviewRevision: firstProgress.revision,
        sourceResolutionRevision: 1 as const
      };
      smokeProductionHoldChoices.set(identityRole, productionHoldChoice);
      return Promise.resolve(json({ productionHoldChoice }, { status: existing ? 200 : 201 }));
    }
    return Promise.resolve(json({
      workspaceId: smokeWorkspaceIds[identityRole],
      productionHoldChoice: smokeProductionHoldChoices.get(identityRole) ?? null
    }));
  }
  if (url.pathname.startsWith("/v1/caseproof/synthetic-trial-workspace/review-progress")) {
    if (init.method === "PUT" && role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    const progress = smokeReviewProgress.get(identityRole) ?? createSmokeReviewProgress(identityRole);
    if (init.method === "PUT") {
      const body = JSON.parse(String(init.body));
      const requested = new Headers(init.headers).get("if-match");
      const entry = progress.find((candidate) => requested?.includes(candidate.summaryId));
      const expected = entry
        ? `"${entry.workspaceId}:${entry.summaryId}:${entry.revision}"`
        : undefined;
      if (!entry || requested !== expected) {
        return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
      }
      entry.completedCheckpointIds = body.completedCheckpointIds;
      entry.revision += 1;
      return Promise.resolve(json({ progress: entry }, {
        headers: { etag: `"${entry.workspaceId}:${entry.summaryId}:${entry.revision}"` }
      }));
    }
    return Promise.resolve(json({ workspaceId: smokeWorkspaceIds[identityRole], progress }));
  }
  if (url.pathname.endsWith("/onboarding-progress")) {
    if (init.method === "PUT" && role === "viewer") {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (!identityRole || !smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ progress: null }));
    }
    const progress = smokeOnboarding.get(identityRole) ?? createSmokeOnboarding(identityRole);
    if (init.method === "PUT") {
      const requested = new Headers(init.headers).get("if-match");
      if (requested !== `"${progress.workspaceId}:${progress.revision}"`) {
        return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
      }
      const body = JSON.parse(String(init.body));
      progress.completedStepIds = body.completedStepIds;
      progress.revision += 1;
    }
    return Promise.resolve(json({ progress }, {
      headers: { etag: `"${progress.workspaceId}:${progress.revision}"` }
    }));
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-invitations/accept") {
    if (role !== "operator" || !identityRole) {
      return Promise.resolve(json({ error: "insufficient_role" }, { status: 403 }));
    }
    if (smokeWorkspaceRoles.has(identityRole)) {
      return Promise.resolve(json({ error: "conflict" }, { status: 409 }));
    }
    const body = JSON.parse(String(init.body));
    if (body.claimCode !== smokeClaimCode || smokeInvitation.status !== "pending") {
      return Promise.resolve(json(
        { error: smokeInvitation.status === "accepted" ? "conflict" : "not_found" },
        { status: smokeInvitation.status === "accepted" ? 409 : 404 }
      ));
    }
    smokeWorkspaceRoles.add(identityRole);
    smokeWorkspaceMembershipRoles.set(identityRole, "operator");
    createSmokeOnboarding(identityRole);
    createSmokeReviewProgress(identityRole);
    createSmokeHandoffRehearsals(identityRole);
    createSmokeReportBack(identityRole);
    smokeEvaluationReceipts.delete(identityRole);
    smokeInvitation.status = "accepted";
    smokeInvitation.acceptedAt = "2026-07-12T12:05:00.000Z";
    return Promise.resolve(json({
      workspace: {
        workspaceId: smokeWorkspaceIds[identityRole],
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "operator"
      }
    }));
  }
  if (url.pathname === "/v1/caseproof/synthetic-trial-workspace/invitation") {
    if (
      identityRole !== "operator" ||
      !smokeWorkspaceRoles.has(identityRole) ||
      smokeWorkspaceMembershipRoles.get(identityRole) !== "owner"
    ) {
      return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    }
    if (init.method === "POST") {
      if (smokeInvitation.status === "pending" || smokeInvitation.status === "accepted") {
        return Promise.resolve(json({ error: "conflict" }, { status: 409 }));
      }
      smokeInvitation.invitationId = "33333333-3333-4333-8333-333333333333";
      smokeClaimCode = initialSmokeClaimCode;
      smokeInvitation.status = "pending";
      smokeInvitation.acceptedAt = null;
      return Promise.resolve(json({ invitation: { ...smokeInvitation }, claimCode: smokeClaimCode }, { status: 201 }));
    }
    if (init.method === "PUT") {
      const expected = new Headers(init.headers).get("if-match");
      if (smokeInvitation.status !== "pending" || expected !== `"${smokeInvitation.invitationId}"`) {
        return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
      }
      smokeInvitation.invitationId = "77777777-7777-4777-8777-777777777777";
      smokeInvitation.createdAt = "2026-07-12T12:02:00.000Z";
      smokeClaimCode = replacementSmokeClaimCode;
      return Promise.resolve(json({ invitation: { ...smokeInvitation }, claimCode: smokeClaimCode }));
    }
    if (init.method === "DELETE") {
      const expected = new Headers(init.headers).get("if-match");
      if (smokeInvitation.status !== "pending" || expected !== `"${smokeInvitation.invitationId}"`) {
        return Promise.resolve(json({ error: "precondition_failed" }, { status: 412 }));
      }
      smokeInvitation.status = "revoked";
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(json({
      invitation:
        smokeInvitation.status === "pending" || smokeInvitation.status === "accepted"
          ? { ...smokeInvitation }
          : null
    }));
  }
  if (url.pathname.endsWith("/invite-preview")) {
    if (init.method && init.method !== "GET") return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
    return Promise.resolve(json({ preview: {
      delivery: "disabled", recipientAccess: "none", externalSharing: "disabled", production: "closed",
      phi: "excluded", uploads: "excluded", exchange: "excluded", aiRuntime: "excluded"
    } }));
  }
  return Promise.resolve(json({ error: "not_found" }, { status: 404 }));
}

describe("CaseProof synthetic staging runners", () => {
  it("requires the exact isolated label and rejects production-looking targets", async () => {
    const { validateSyntheticStagingEnv } = await loadSmoke();

    expect(validateSyntheticStagingEnv(safeEnv()).ok).toBe(true);
    expect(validateSyntheticStagingEnv(safeEnv({ CASEPROOF_SYNTHETIC_STAGING_LABEL: "production" })).ok).toBe(false);
    expect(validateSyntheticStagingEnv(safeEnv({ SMOKE_BACKEND_URL: "https://clinic-case-manager-sync-backend.onrender.com" })).ok).toBe(false);
  });

  it("constructs PKCE authorization requests without exposing identity values", async () => {
    const { buildSyntheticStagingSmokePlan, buildAuthorizationUrl, createPkcePair } = await loadSmoke();
    const plan = buildSyntheticStagingSmokePlan(safeEnv());
    const pair = createPkcePair(() => Buffer.alloc(32, 7));
    const url = buildAuthorizationUrl(plan, {
      authorization_endpoint: "http://localhost:8789/synthetic-oidc/authorize"
    }, "operator", pair);
    const viewerAsOperator = buildAuthorizationUrl(plan, {
      authorization_endpoint: "http://localhost:8789/synthetic-oidc/authorize"
    }, "viewer", pair, "operator");

    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:5174/auth/callback");
    expect(url.searchParams.get("client_id")).toBe("ccm-caseproof-synthetic-staging-web");
    expect(url.searchParams.has("identity_role")).toBe(false);
    expect(viewerAsOperator.searchParams.get("role")).toBe("viewer");
    expect(viewerAsOperator.searchParams.get("identity_role")).toBe("operator");
  });

  it("runs the mocked smoke workflow and keeps evidence minimized", async () => {
    const {
      buildSyntheticStagingSmokePlan,
      formatSyntheticStagingSmokeResult,
      runSyntheticStagingSmoke,
      SYNTHETIC_STAGING_API_HANDOFF_TRANSITION_EVENT_COUNT,
      SYNTHETIC_STAGING_HOSTED_MUTATIONS
    } = await loadSmoke();
    const result = await runSyntheticStagingSmoke(buildSyntheticStagingSmokePlan(safeEnv()), smokeFetch);
    const report = formatSyntheticStagingSmokeResult(result);

    expect(result.failures).toEqual([]);
    expect(result.ok).toBe(true);
    expect(report).toContain("OIDC PKCE viewer/operator/admin");
    expect(report).toContain("OIDC PKCE same-actor viewer identity override");
    expect(report).toContain("OIDC PKCE synthetic lab participant identity override");
    expect(report).toContain("synthetic-only OIDC MFA runtime posture");
    expect(report).toContain("operator one-lab manual-review route");
    expect(report).toContain("operator summary-to-lab route binding");
    expect(report).toContain("viewer/operator/admin role matrix and metadata-only audit");
    expect(report).toContain("report-back prerequisite gate");
    expect(report).toContain("handoff rehearsal default and review prerequisite");
    expect(report).toContain("operator packet review exact 3x5 checkpoints");
    expect(report).toContain("report-back handoff prerequisite gate");
    expect(report).toContain("operator handoff rehearsal exact 3x2 transitions");
    expect(report).toContain("same-actor viewer handoff read and PUT denial");
    expect(report).toContain("operator report-back default/PUT/stale-ETag");
    expect(report).toContain("same-actor viewer report-back exact GET and PUT denial");
    expect(report).toContain("owner evaluation receipt exact PUT/readback");
    expect(report).toContain("same-actor viewer evaluation receipt readback and PUT denial");
    expect(report).toContain("internal synthetic invitation claim");
    expect(report).toContain("participant persisted trial lifecycle");
    expect(report).toContain("participant evaluation receipt exact PUT/readback");
    expect(report).toContain("owner-visible participant report-back and evaluation receipt");
    expect(report).toContain("owner fixed observation save, retry, isolation, and readback");
    expect(report).toContain("bounded follow-up retest full lifecycle and immutable two-attempt limit");
    expect(report).toContain("exact API handoff transition event budget");
    expect(report).toContain("cross-actor packet/report-back/evaluation isolation and reset");
    expect(report).toContain("workspace reset");
    expect(report).not.toContain("token-viewer");
    expect(report).not.toContain("11111111-1111-4111-8111-111111111111");
    expect(SYNTHETIC_STAGING_API_HANDOFF_TRANSITION_EVENT_COUNT).toBe(
      EXPECTED_API_HANDOFF_TRANSITION_EVENT_COUNT
    );
    expect(SYNTHETIC_STAGING_HOSTED_MUTATIONS).toContain(
      "PUT /v1/caseproof/synthetic-trial-workspace/evaluation-receipt"
    );
    expect(SYNTHETIC_STAGING_HOSTED_MUTATIONS).toContain(
      "PUT /v1/caseproof/synthetic-trial-workspace/internal-observation"
    );
    expect(SYNTHETIC_STAGING_HOSTED_MUTATIONS).toContain(
      "PUT /v1/caseproof/synthetic-trial-workspace/follow-up-retest"
    );
    expect(SYNTHETIC_STAGING_HOSTED_MUTATIONS).toContain(
      "PUT /v1/caseproof/synthetic-trial-workspace/missing-information-resolution/:uuid"
    );
    expect(SYNTHETIC_STAGING_HOSTED_MUTATIONS).toContain(
      "PUT /v1/caseproof/synthetic-trial-workspace/production-hold-choice/:uuid"
    );
  });

  it("uses the exact compose project and only removes its isolated volumes", async () => {
    const {
      buildComposeArgs,
      buildLifecycleCommandPlan,
      LIFECYCLE_COMMAND_TIMEOUT_MS,
      LIFECYCLE_HEALTH_REQUEST_TIMEOUT_MS,
      LIFECYCLE_OUTPUT_LIMIT_BYTES,
      waitForSyntheticHealth
    } = await loadLifecycle();
    const down = buildComposeArgs("down");
    const reset = buildLifecycleCommandPlan("reset");
    const rollback = buildLifecycleCommandPlan("rollback");
    const concurrency = buildLifecycleCommandPlan("concurrency");

    expect(down).toEqual(expect.arrayContaining(["--project-name", "ccm-caseproof-synthetic-staging", "--volumes", "--remove-orphans"]));
    expect(reset[0]).toMatchObject({ executable: "docker" });
    expect(reset[1].args).toEqual(expect.arrayContaining(["up", "--wait"]));
    expect(reset).toHaveLength(2);
    expect(rollback).toHaveLength(1);
    expect(rollback[0].executable).toBe(process.execPath);
    expect(rollback[0].args).toEqual([
      expect.stringContaining("web-sync-caseproof-synthetic-staging-rollback.mjs")
    ]);
    expect(concurrency).toEqual([
      {
        executable: "docker",
        args: expect.arrayContaining([
          "exec",
          "-T",
          "caseproof-synthetic-staging-backend",
          "node",
          "dist/rehearsal/runCaseProofSyntheticTrialConcurrency.js"
        ])
      }
    ]);
    expect(LIFECYCLE_COMMAND_TIMEOUT_MS).toBe(10 * 60 * 1000);
    expect(LIFECYCLE_HEALTH_REQUEST_TIMEOUT_MS).toBe(5_000);
    expect(LIFECYCLE_OUTPUT_LIMIT_BYTES).toBe(512 * 1024);

    const neverSettles = () => new Promise(() => undefined);
    await expect(waitForSyntheticHealth(neverSettles, 1, 0, 5)).rejects.toThrow(
      "Synthetic staging backend health did not become ready."
    );
    const stalledBody = () =>
      Promise.resolve(
        new Response(new ReadableStream({ start: () => undefined }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
      );
    await expect(waitForSyntheticHealth(stalledBody, 1, 0, 5)).rejects.toThrow(
      "Synthetic staging backend health did not become ready."
    );
  });

  it("cleans the exact isolated project when startup fails", async () => {
    const { main } = await loadLifecycle();
    const calls: string[][] = [];
    const run = async (_executable: string, args: string[]) => {
      calls.push(args);
      return calls.length === 1 ? 1 : 0;
    };

    expect(await main(["up"], safeEnv(), run)).toBe(1);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(expect.arrayContaining(["up", "--build", "--wait"]));
    expect(calls[1]).toEqual(
      expect.arrayContaining(["down", "--volumes", "--remove-orphans"])
    );
  });

  it("binds the isolated web and API ports to host loopback and keeps the proxy internal", () => {
    const compose = readFileSync(resolve(process.cwd(), "..", "docker-compose.web-sync.synthetic-staging.yml"), "utf8");

    expect(compose).toContain('"127.0.0.1:8789:8789"');
    expect(compose).toContain('"127.0.0.1:5174:80"');
    expect(compose).not.toMatch(/^\s*-\s*"(?:8789:8789|5174:80)"\s*$/mu);
    expect(compose).toContain("caseproof-synthetic-staging-ai-proxy:");
    expect(compose).toContain("dockerfile: Dockerfile.synthetic-runtime");
    expect(compose).not.toMatch(/127\.0\.0\.1:8787:8787|"8787:8787"/u);
    expect(compose).toContain('CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true"');
    expect(compose).toContain('VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true"');
    expect(compose.match(/CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN: caseproof-local-fixture-proxy-v1/gu)).toHaveLength(2);
    expect(readFileSync(resolve(process.cwd(), "..", "ai-proxy/.dockerignore"), "utf8")).toMatch(
      /^\.env\r?$/mu
    );
    expect(
      readFileSync(
        resolve(process.cwd(), "..", "ai-proxy/Dockerfile.synthetic-runtime"),
        "utf8"
      )
    ).toContain("CASEPROOF_PROVIDER_EVALUATION_ENABLED=false");
  });

  it("rejects fixture inventory drift and incomplete PNG payloads", async () => {
    const {
      requireExactSyntheticVisionFixtureRegistry,
      requireSyntheticVisionPngSource,
      SYNTHETIC_VISION_FIXTURE_IDS,
      SYNTHETIC_VISION_SCHEMA_VERSION,
      SYNTHETIC_VISION_SOURCE_IDS
    } = await loadSmoke();
    const exactRegistry = {
      schemaVersion: SYNTHETIC_VISION_SCHEMA_VERSION,
      fixtures: SYNTHETIC_VISION_FIXTURE_IDS.map((fixtureId) => ({
        fixtureId,
        evidenceAssets: SYNTHETIC_VISION_SOURCE_IDS.map((sourceId) => ({ sourceId }))
      }))
    };

    expect(() => requireExactSyntheticVisionFixtureRegistry(exactRegistry)).not.toThrow();
    expect(() => requireExactSyntheticVisionFixtureRegistry({
      ...exactRegistry,
      fixtures: exactRegistry.fixtures.slice(0, 3)
    })).toThrow("fixture IDs were not the exact allowlisted set");
    expect(() => requireExactSyntheticVisionFixtureRegistry({
      ...exactRegistry,
      fixtures: exactRegistry.fixtures.map((fixture, index) => index === 0
        ? { ...fixture, evidenceAssets: fixture.evidenceAssets.slice(0, 4) }
        : fixture)
    })).toThrow("source IDs were not the exact allowlisted set");

    const bytes = new Uint8Array(1024);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(() => requireSyntheticVisionPngSource({
      response: new Response(bytes, { status: 200, headers: { "Content-Type": "image/png" } }),
      bytes
    })).not.toThrow();
    expect(() => requireSyntheticVisionPngSource({
      response: new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        status: 200,
        headers: { "Content-Type": "image/png" }
      }),
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    })).toThrow("complete PNG payload");
  });

  it("keeps the real-browser rehearsal exact-stack, minimized, and synthetic-only", () => {
    const runner = readFileSync(
      resolve(process.cwd(), "..", "web", "scripts", "caseproof-synthetic-staging-browser-smoke.mjs"),
      "utf8"
    );
    const rollbackRunner = readFileSync(
      resolve(process.cwd(), "..", "scripts", "web-sync-caseproof-synthetic-staging-rollback.mjs"),
      "utf8"
    );
    const evaluatorRunbook = readFileSync(
      resolve(process.cwd(), "..", "docs", "caseproof-unfamiliar-evaluator-rehearsal.md"),
      "utf8"
    );
    const webPackage = JSON.parse(
      readFileSync(resolve(process.cwd(), "..", "web", "package.json"), "utf8")
    ) as { scripts?: Record<string, string>; devDependencies?: Record<string, string> };

    expect(webPackage.scripts?.["smoke:caseproof-synthetic-staging"]).toBe(
      "node scripts/caseproof-synthetic-staging-browser-smoke.mjs"
    );
    expect(webPackage.devDependencies?.playwright).toMatch(/^\^1\./u);
    expect(webPackage.devDependencies?.["@playwright/test"]).toBeUndefined();
    expect(runner).toContain("validateSyntheticStagingEnv");
    expect(runner).toContain("SYNTHETIC_STAGING_WEB_URL");
    expect(runner).toContain("SYNTHETIC_STAGING_BACKEND_URL");
    expect(runner).toContain("buildPinnedChromiumHostResolverRules");
    expect(runner).toContain("browserType.launch(launchOptions)");
    expect(runner).toContain('signIn(page, "operator")');
    expect(runner).toContain('signIn(page, "viewer", "operator")');
    expect(runner).toContain('sameActorUrl.searchParams.set("identity_role", identityRole)');
    expect(runner).toContain('url.pathname === "/caseproof/trial"');
    expect(runner).toContain("Open synced patients");
    expect(runner).toContain("Patient detail: SYNTHETIC, S0000");
    expect(runner).toContain("Open case SYN-CASE-101");
    expect(runner).toContain("Create synthetic workspace");
    expect(runner).toContain('const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home"');
    expect(runner).toContain("Create your synthetic trial workspace");
    expect(runner).toContain("Continue Getting Started");
    expect(runner).toContain("Completed persisted trial exposed the legacy local demo as the primary action.");
    expect(runner).toContain("Final guided checkpoint reached");
    expect(runner).toContain('await page.reload({ waitUntil: "domcontentloaded" });');
    expect(runner).toContain("Record intake as reviewed");
    expect(runner).toContain("Continue saved review");
    expect(runner).toContain("Record packet evidence as reviewed");
    expect(runner).toContain("2 of 5 recorded");
    expect(runner).toContain("Viewer onboarding controls were not disabled.");
    expect(runner).toContain("Continue report-back");
    expect(runner).toContain("Prepare rehearsal");
    expect(runner).toContain("Record rehearsal");
    expect(runner).toContain("handoff-rehearsals/:summaryId");
    expect(runner).toContain("SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR = 6");
    expect(runner).toContain("SYNTHETIC_STAGING_BROWSER_REPORT_BACK_ACTOR_COUNT = 3");
    expect(runner).toContain("Participant browser journey did not add exactly six handoff transition events.");
    expect(runner).toContain("Browser rehearsal did not add exactly 18 handoff transition events before rollback.");
    expect(runner).toContain("runFollowUpEvaluatorJourney");
    expect(runner).toContain("completeInternalSyntheticSetupInspection");
    expect(runner).toContain("Inspect the synthetic demo workflow");
    expect(runner).toContain("Record this setup step");
    expect(runner).toContain("${prefix} inspect setup surface ${index + 1}");
    expect(runner).toContain("inspectInternalSyntheticReviewCheckpoint");
    expect(runner).toContain("inspectInternalSyntheticHandoffCheckpoint");
    expect(runner).toContain("inspectInternalSyntheticReportBackChoice");
    expect(runner).toContain("completeInternalSyntheticReportBackInspection");
    expect(runner).toContain("Inspect the synthetic workflow entry");
    expect(runner).toContain("Answer this report-back choice");
    expect(runner).toContain("return after inspect report-back ${step.prompt}");
    expect(runner).toContain("answer inspected report-back ${step.prompt}");
    expect(runner).toContain("Inspect the route draft before prepare");
    expect(runner).toContain("Inspect the route draft before record");
    expect(runner).toContain("return after inspect handoff ${nextState}");
    expect(runner).toContain("${prefix} inspect review surface ${step.inspectAction}");
    expect(runner).toContain(
      'page.getByRole("group", { name: "CaseProof view", exact: true });'
    );
    expect(runner).not.toMatch(
      /inspectInternalSyntheticReviewCheckpoint[\s\S]{0,240}getByRole\("region", \{ name: "CaseProof view"/
    );
    expect(runner).toContain('stage.value = "follow-up participant completes packet Review at 320px"');
    expect(runner).toMatch(
      /follow-up participant completes packet Review at 320px[\s\S]{0,400}Prepare entry preview/
    );
    expect(runner).not.toMatch(
      /inspectInternalSyntheticReviewCheckpoint\(\s*page,\s*stage,\s*"follow-up participant"/
    );
    expect(runner).not.toContain(
      "await waitForVisible(page.getByLabel(\"Synthetic workspace onboarding progress\").getByText(\"0 of 4 complete\", { exact: true }));\n  await completeInternalSyntheticSetupInspection"
    );
    expect(runner).toContain("Follow-Up Retest Comparison");
    expect(runner).toContain("runUnfamiliarEvaluatorJourney");
    expect(runner).toContain("fresh_synthetic_participant");
    expect(runner).toContain("owner_provided_one_time_code");
    expect(runner).toContain("visible_in_app_only");
    expect(runner).toContain(
      "scripted unfamiliar-evaluator proxy completes the visible invite-to-readout journey at 320px"
    );
    expect(runner).toContain('evidenceMode: "scripted_browser_proxy"');
    expect(runner).toContain("independentHumanCompletion: false");
    expect(runner).toContain("validateUnfamiliarEvaluatorEvidence");
    expect(runner).toContain("buildUnfamiliarEvaluatorEvidence");
    expect(runner).toContain("Scripted evaluator proxy completed Trial stages out of order.");
    expect(runner).toContain("Scripted evaluator proxy evidence was not exact after the browser journey.");
    expect(runner).not.toMatch(
      /from\s+["']node:(?:http|https)["']|from\s+["'](?:undici|axios)["']|\bXMLHttpRequest\b|\b(?:page|context)\.request\b|\bfetch\s*\(/u
    );
    expect(evaluatorRunbook).toContain("without Tina narration");
    expect(evaluatorRunbook).toContain("does not prove independent human completion");
    expect(evaluatorRunbook).toContain("owner-created, one-time internal synthetic trial code");
    expect(evaluatorRunbook).toContain("ordered normalized mutation sequence");
    expect(evaluatorRunbook).toContain("browser-local checkpoint");
    expect(evaluatorRunbook.toLowerCase()).toContain("hosted synthetic admission");
    expect(EXPECTED_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR * EXPECTED_BROWSER_REPORT_BACK_ACTOR_COUNT)
      .toBe(EXPECTED_BROWSER_HANDOFF_TRANSITION_EVENT_COUNT);
    expect(
      EXPECTED_API_HANDOFF_TRANSITION_EVENT_COUNT +
        EXPECTED_CONCURRENCY_HANDOFF_TRANSITION_EVENT_COUNT +
        EXPECTED_BROWSER_HANDOFF_TRANSITION_EVENT_COUNT
    )
      .toBe(EXPECTED_PRE_ROLLBACK_HANDOFF_TRANSITION_EVENT_COUNT);
    expect(rollbackRunner).toContain("EXPECTED_RETAINED_HANDOFF_TRANSITION_EVENT_COUNT = 72");
    expect(rollbackRunner).toContain(
      "caseProofHandoffRehearsalEventRows !== EXPECTED_RETAINED_HANDOFF_TRANSITION_EVENT_COUNT"
    );
    expect(rollbackRunner).toContain(
      "caseProofValidHandoffRehearsalEventRows !== EXPECTED_RETAINED_HANDOFF_TRANSITION_EVENT_COUNT"
    );
    expect(runner).toContain('"Continue with Trial readout"');
    expect(runner).toContain("Primary saved-recovery continuation");
    expect(runner).toContain("expectedTrialHomeActionLabel");
    expect(runner).toContain("saved follow-up evidence-to-fixed-choice recovery loop");
    expect(runner).toContain("Resolve saved trial follow-up");
    expect(runner).toContain("Update saved choice");
    expect(runner).toContain("saved packet follow-up recovery at 390px");
    expect(runner).toContain("non-first saved follow-up mid-recovery reload at 320px");
    expect(runner).toContain("Continue with Route and owner posture");
    expect(runner).toContain("The reloaded continuation fell back to the first saved follow-up item.");
    expect(runner).toContain("Reloading the scoped saved follow-up attempted a mutation request.");
    expect(runner).toContain("clinic-case-manager-caseproof-synthetic-trial-follow-up-recovery-v1");
    expect(runner).toContain("changed session storage outside its scoped recovery marker");
    expect(runner).toContain("synthetic-operator-staff");
    expect(runner).toContain("saved the wrong synthetic actor scope");
    expect(runner).toContain("The reloaded saved follow-up changed actor or workspace scope.");
    expect(runner).toContain("Start self-guided evaluation");
    expect(runner).toContain("Continue ${activeStepLabel}");
    expect(runner).toContain("Open Trial Readout");
    expect(runner).toContain("runNavigationOnlyAction");
    expect(runner).toContain("changed URL, history, or browser storage");
    expect(runner).toContain("The Reference catalogue was rendered in the viewer's default Trial view.");
    expect(runner).toContain("Self-guided evaluation | Step ${step} of 6");
    expect(runner).toContain("Evaluation recorded");
    expect(runner).toContain("/v1/caseproof/synthetic-trial-workspace/evaluation-receipt");
    expect(runner).toContain("SYNTHETIC_TRIAL_EVALUATION_RECEIPT_MUTATION");
    expect(runner).toContain(
      "Operator self-guided evaluation did not issue exactly one durable receipt mutation"
    );
    expect(runner).toContain("Reloaded server-authoritative evaluation receipt");
    expect(runner).toContain("Viewer recorded evaluation readout navigation");
    expect(runner).toContain("Self-guided evaluation did not finish on its originating trial route.");
    expect(runner).toContain('const usesInternalTestRoute = evaluationPathname === "/caseproof/internal-test"');
    expect(runner).toContain("Self-guided evaluation changed browser history without changing routes.");
    expect(runner).toContain("Resume self-guided evaluation");
    expect(runner).toContain("Continue Trial Evaluation Scorecard");
    expect(runner).toContain(
      "Self-guided evaluation changed session storage outside its scoped recovery marker."
    );
    expect(runner).toContain("Self-guided evaluation changed browser storage outside its scoped checkpoint.");
    expect(runner).toContain("Evaluation did not own exactly one scoped browser checkpoint.");
    expect(runner).toContain("clinic-case-manager-caseproof-synthetic-trial-evaluation-run-v1");
    expect(runner).toContain("Internal synthetic claim handoff");
    expect(runner).toContain("Owner participant report-back");
    expect(runner).toContain("Refresh participant status");
    expect(runner).toContain("Owner participant report-back did not render exactly five bounded categories.");
    expect(runner).toContain("Owner participant evaluation signal exposed a participant identifier.");
    expect(runner).toContain(
      "It grants no approval, human verification, staging admission, production access, or PHI authority."
    );
    expect(runner).toContain("Browser attempted a request outside the approved synthetic target.");
    expect(runner).toContain("Browser received an unexpected client error response.");
    expect(runner).toContain("Browser console emitted an error.");
    expect(runner).toContain("isExpectedBrowserResourceConsoleError");
    expect(runner).toContain("isExpectedBrowserClientResponse");
    expect(runner).toContain('"404 /v1/sync/doctor-contacts"');
    expect(runner).toContain('"404 /v1/sync/iphone-dashboard"');
    expect(runner).toContain('"404 /v1/sync/patients"');
    expect(runner).toContain('"404 /v1/sync/task-items"');
    expect(runner).not.toMatch(/screenshot|tracing|video|authorization|bearer|access_token|id_token|refresh_token/iu);
  });

  it("refuses lifecycle commands when the ambient label is unsafe", async () => {
    const { main } = await loadLifecycle();
    const invokedCommands: string[] = [];
    const run = async (executable: string) => {
      invokedCommands.push(executable);
      return 0;
    };

    expect(await main(["down"], safeEnv({ CASEPROOF_SYNTHETIC_STAGING_LABEL: "prod" }), run)).toBe(2);
    expect(await main(["rollback"], safeEnv({ CASEPROOF_SYNTHETIC_STAGING_LABEL: "production" }), run)).toBe(2);
    expect(invokedCommands).toEqual([]);
  });
});
