import assert from "node:assert/strict";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import {
  buildPinnedChromiumHostResolverRules,
  loadApprovedCaseProofTargets
} from "../../scripts/caseproof-hosted-synthetic-target.mjs";
import { loadHostedOidcTokenBundle } from "../../scripts/caseproof-hosted-oidc-token-bundle.mjs";
import {
  SYNTHETIC_STAGING_BACKEND_URL,
  SYNTHETIC_STAGING_WEB_URL,
  validateSyntheticStagingEnv
} from "../../scripts/web-sync-caseproof-synthetic-staging-smoke.mjs";

const currentFile = fileURLToPath(import.meta.url);
const ACTION_TIMEOUT_MS = 20_000;
const CROSS_MODULE_CONVERGENCE_TIMEOUT_MS = 40_000;
export const SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR = 6;
export const SYNTHETIC_STAGING_BROWSER_REPORT_BACK_ACTOR_COUNT = 3;
export const SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITION_EVENT_COUNT =
  SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR *
  SYNTHETIC_STAGING_BROWSER_REPORT_BACK_ACTOR_COUNT;
const ONBOARDING_LABELS = [
  "Review synthetic demo workflow",
  "Inspect packet readiness",
  "Review closed actions",
  "Identify next safe action"
];
const INTERNAL_SYNTHETIC_REVIEW_INSPECTION_STEPS = [
  {
    inspectHeading: "Inspect packet intake evidence",
    inspectAction: "Open packet evidence",
    recordHeading: "Record the intake review checkpoint",
    targetName: "CaseProof case packets section"
  },
  {
    inspectHeading: "Inspect packet evidence",
    inspectAction: "Open packet evidence",
    recordHeading: "Record the evidence review checkpoint",
    targetName: "CaseProof case packets section"
  },
  {
    inspectHeading: "Inspect missing information",
    inspectAction: "Open missing information",
    recordHeading: "Record the missing-information review checkpoint",
    targetName: "CaseProof missing info section"
  },
  {
    inspectHeading: "Inspect the route draft",
    inspectAction: "Open route draft",
    recordHeading: "Record the route-draft review checkpoint",
    targetName: "CaseProof external exchange drafts section"
  },
  {
    inspectHeading: "Inspect human-ownership review",
    inspectAction: "Open trial readout",
    recordHeading: "Record the human-ownership review checkpoint",
    targetName: "CaseProof trial readout section"
  }
];
const INTERNAL_SYNTHETIC_SETUP_INSPECTION_STEPS = [
  {
    inspectHeading: "Inspect the synthetic demo workflow",
    inspectAction: "Open demo workflow",
    recordHeading: "Record the demo-workflow setup step",
    targetName: "CaseProof synthetic demo workflow section"
  },
  {
    inspectHeading: "Inspect packet readiness",
    inspectAction: "Open packet readiness",
    recordHeading: "Record the packet-readiness setup step",
    targetName: "CaseProof synthetic trial workbench"
  },
  {
    inspectHeading: "Inspect closed actions",
    inspectAction: "Open closed actions",
    recordHeading: "Record the closed-actions setup step",
    targetName: "CaseProof workflow boundaries"
  },
  {
    inspectHeading: "Inspect the next safe action",
    inspectAction: "Open next safe action",
    recordHeading: "Record the next-safe-action setup step",
    targetName: "CaseProof next safe action section"
  }
];
const REPORT_BACK_PROMPT_LABELS = [
  "Synthetic workflow entry",
  "Packet evidence",
  "Missing-information cue",
  "Route and owner posture",
  "Trial readout"
];
const INTERNAL_SYNTHETIC_REPORT_BACK_INSPECTION_STEPS = [
  {
    prompt: "Synthetic workflow entry",
    inspectHeading: "Inspect the synthetic workflow entry",
    inspectAction: "Open workflow entry",
    recordHeading: "Answer this report-back choice",
    targetName: "CaseProof synthetic trial workbench"
  },
  {
    prompt: "Packet evidence",
    inspectHeading: "Inspect packet evidence",
    inspectAction: "Open packet evidence",
    recordHeading: "Answer this report-back choice",
    targetName: "CaseProof case packets section"
  },
  {
    prompt: "Missing-information cue",
    inspectHeading: "Inspect the missing-information cue",
    inspectAction: "Open missing information",
    recordHeading: "Answer this report-back choice",
    targetName: "CaseProof missing info section"
  },
  {
    prompt: "Route and owner posture",
    inspectHeading: "Inspect the route and owner posture",
    inspectAction: "Open route draft",
    recordHeading: "Answer this report-back choice",
    targetName: "CaseProof external exchange drafts section"
  },
  {
    prompt: "Trial readout",
    inspectHeading: "Inspect the trial readout",
    inspectAction: "Open trial readout",
    recordHeading: "Answer this report-back choice",
    targetName: "CaseProof trial readout section"
  }
];
const REVIEW_CHECKPOINT_LABELS = [
  "intake",
  "packet evidence",
  "missing information",
  "route draft",
  "human review"
];
const TRIAL_HOME_STAGE_LABELS = Object.freeze([
  "Invite / Join",
  "Setup",
  "Review",
  "Report-Back",
  "Readout"
]);
const SYNTHETIC_TRIAL_EVALUATION_RECEIPT_PATH =
  "/v1/caseproof/synthetic-trial-workspace/evaluation-receipt";
const SYNTHETIC_TRIAL_EVALUATION_RECEIPT_MUTATION =
  `PUT ${SYNTHETIC_TRIAL_EVALUATION_RECEIPT_PATH}`;
const SYNTHETIC_TRIAL_INTERNAL_OBSERVATION_PATH =
  "/v1/caseproof/synthetic-trial-workspace/internal-observation";
const SYNTHETIC_TRIAL_INTERNAL_OBSERVATION_MUTATION =
  `PUT ${SYNTHETIC_TRIAL_INTERNAL_OBSERVATION_PATH}`;
const SYNTHETIC_TRIAL_FOLLOW_UP_RETEST_PATH =
  "/v1/caseproof/synthetic-trial-workspace/follow-up-retest";
const SYNTHETIC_TRIAL_FOLLOW_UP_RETEST_MUTATION =
  `PUT ${SYNTHETIC_TRIAL_FOLLOW_UP_RETEST_PATH}`;
const SYNTHETIC_TRIAL_WORKSPACE_SNAPSHOT_PATH =
  "/v1/caseproof/synthetic-trial-workspace/snapshot";
export const UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT = Object.freeze({
  contractVersion: 1,
  evidenceMode: "scripted_browser_proxy",
  independentHumanCompletion: false,
  evaluatorProfile: "fresh_synthetic_participant",
  entryPrerequisite: "owner_provided_one_time_code",
  guidanceSource: "visible_in_app_only",
  viewport: "320x740",
  completedStages: TRIAL_HOME_STAGE_LABELS,
  guidanceCheckpoints: Object.freeze([
    "join_path_selected",
    "workspace_joined",
    "setup_guidance_completed",
    "packet_review_completed",
    "handoff_rehearsal_completed",
    "report_back_completed",
    "self_guided_evaluation_completed",
    "terminal_readout_opened"
  ]),
  mutationCounts: Object.freeze({
    "POST /synthetic-oidc/token": 1,
    "POST /v1/caseproof/synthetic-trial-invitations/accept": 1,
    "PUT /v1/caseproof/synthetic-trial-workspace/onboarding-progress": 4,
    "PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId": 15,
    "PUT /v1/caseproof/synthetic-trial-workspace/missing-information-resolution/:summaryId": 1,
    "PUT /v1/caseproof/synthetic-trial-workspace/production-hold-choice/:summaryId": 1,
    "PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId": 6,
    "PUT /v1/caseproof/synthetic-trial-workspace/report-back": 1,
    [SYNTHETIC_TRIAL_EVALUATION_RECEIPT_MUTATION]: 1
  }),
  mutationSequence: Object.freeze([
    "POST /synthetic-oidc/token",
    "POST /v1/caseproof/synthetic-trial-invitations/accept",
    ...Array(4).fill("PUT /v1/caseproof/synthetic-trial-workspace/onboarding-progress"),
    ...Array(3).fill("PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId"),
    "PUT /v1/caseproof/synthetic-trial-workspace/missing-information-resolution/:summaryId",
    "PUT /v1/caseproof/synthetic-trial-workspace/production-hold-choice/:summaryId",
    ...Array(12).fill("PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId"),
    ...Array(6).fill("PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId"),
    "PUT /v1/caseproof/synthetic-trial-workspace/report-back",
    SYNTHETIC_TRIAL_EVALUATION_RECEIPT_MUTATION
  ])
});
export const HOSTED_UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT = Object.freeze({
  ...UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT,
  evidenceMode: "scripted_browser_proxy_post_login_handoff",
  mutationCounts: Object.freeze(
    Object.fromEntries(
      Object.entries(UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT.mutationCounts)
        .filter(([signature]) => signature !== "POST /synthetic-oidc/token")
    )
  ),
  mutationSequence: Object.freeze(
    UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT.mutationSequence
      .filter((signature) => signature !== "POST /synthetic-oidc/token")
  )
});
const SYNTHETIC_TRIAL_EVALUATION_STORAGE_KEY_PREFIX =
  "clinic-case-manager-caseproof-synthetic-trial-evaluation-run-v1";
const SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY =
  "clinic-case-manager-caseproof-synthetic-trial-follow-up-recovery-v1";
const SELF_GUIDED_EVALUATION_STEPS = [
  [
    1,
    "Trial Readiness Questions",
    "CaseProof trial readiness questions",
    "Trial Readiness Questions to evaluation handoff",
    "Continue to Trial Evaluation",
    "CaseProof trial evaluation section"
  ],
  [
    2,
    "Trial Evaluation",
    "CaseProof trial evaluation section",
    "Trial Evaluation to scorecard handoff",
    "Continue to Trial Evaluation Scorecard",
    "CaseProof trial evaluation scorecard section"
  ],
  [
    3,
    "Trial Evaluation Scorecard",
    "CaseProof trial evaluation scorecard section",
    "Trial Evaluation Scorecard to worksheet handoff",
    "Continue to Trial Review Worksheet",
    "CaseProof trial review worksheet section"
  ],
  [
    4,
    "Trial Review Worksheet",
    "CaseProof trial review worksheet section",
    "Trial Review Worksheet to self-guided review handoff",
    "Continue to Self-Guided Review",
    "CaseProof self-guided review section"
  ],
  [
    5,
    "Self-Guided Review",
    "CaseProof self-guided review section",
    "Self-Guided Review to readout handoff",
    "Continue to Review-To-Readout Handoff",
    "CaseProof review to readout handoff section"
  ],
  [
    6,
    "Review-To-Readout Handoff",
    "CaseProof review to readout handoff section",
    "Review-To-Readout Handoff to Trial Readout",
    "Continue to Trial Readout",
    "CaseProof trial readout section"
  ]
];
const SELF_GUIDED_EVALUATION_NEXT_STEP_IDS = [
  "trial_evaluation",
  "evaluation_scorecard",
  "review_worksheet",
  "self_guided_review",
  "review_to_readout_handoff",
  null
];
const EXPECTED_BROWSER_CLIENT_RESPONSES = new Set([
  "404 /favicon.ico",
  "403 /v1/caseproof/lab-directory",
  "404 /v1/improvement/config",
  "404 /v1/improvement/summary",
  "404 /v1/caseproof/synthetic-trial-workspace/lab-route",
  "409 /v1/caseproof/synthetic-trial-workspace/report-back",
  "404 /v1/sync/doctor-contacts",
  // The desk reads clinic settings (WEB-08); synthetic staging keeps that feature off.
  "404 /v1/settings/clinic",
  "404 /v1/sync/iphone-dashboard",
  "404 /v1/sync/patients",
  "404 /v1/sync/task-items"
]);
const SYNTHETIC_TRIAL_CLAIM_CODE_PATTERN = /^CPTRIAL-[A-Z2-9]{24}$/u;
const SYNTHETIC_TRIAL_WORKSPACE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const PROHIBITED_EVIDENCE_SECRET_MARKERS = Object.freeze([
  ["bear", "er"].join(""),
  ["access", "token"].join("_"),
  ["id", "token"].join("_"),
  ["refresh", "token"].join("_")
]);
const SAFE_BROWSER_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const ALLOWED_BROWSER_MUTATIONS = new Set([
  "POST /v1/caseproof/synthetic-trial-workspace",
  "DELETE /v1/caseproof/synthetic-trial-workspace",
  "PUT /v1/caseproof/synthetic-trial-workspace/onboarding-progress",
  "PUT /v1/caseproof/synthetic-trial-workspace/report-back",
  SYNTHETIC_TRIAL_EVALUATION_RECEIPT_MUTATION,
  SYNTHETIC_TRIAL_INTERNAL_OBSERVATION_MUTATION,
  SYNTHETIC_TRIAL_FOLLOW_UP_RETEST_MUTATION,
  "POST /v1/caseproof/synthetic-trial-workspace/invitation",
  "PUT /v1/caseproof/synthetic-trial-workspace/invitation",
  "DELETE /v1/caseproof/synthetic-trial-workspace/invitation",
  "POST /v1/caseproof/synthetic-trial-invitations/accept"
]);
const ALLOWED_REVIEW_PROGRESS_MUTATION_PATTERN =
  /^PUT \/v1\/caseproof\/synthetic-trial-workspace\/review-progress\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const ALLOWED_MISSING_INFORMATION_RESOLUTION_MUTATION_PATTERN =
  /^PUT \/v1\/caseproof\/synthetic-trial-workspace\/missing-information-resolution\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const ALLOWED_PRODUCTION_HOLD_CHOICE_MUTATION_PATTERN =
  /^PUT \/v1\/caseproof\/synthetic-trial-workspace\/production-hold-choice\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const ALLOWED_HANDOFF_REHEARSAL_MUTATION_PATTERN =
  /^PUT \/v1\/caseproof\/synthetic-trial-workspace\/handoff-rehearsals\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
let activeWebOrigin = SYNTHETIC_STAGING_WEB_URL;
let activeBackendOrigin = SYNTHETIC_STAGING_BACKEND_URL;
let activeMode = "exact_local";
let activeHostedTokenBundle;

function useBrowserSmokeTarget(plan, hostedTokenBundle) {
  activeWebOrigin = plan.webUrl.origin;
  activeBackendOrigin = plan.backendUrl.origin;
  activeMode = plan.mode;
  activeHostedTokenBundle = hostedTokenBundle;
}

function activeEvaluatorEvidenceContract() {
  return activeMode === "hosted_synthetic"
    ? HOSTED_UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT
    : UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT;
}

function isAllowedBrowserUrl(value) {
  const url = new URL(value);
  if (["about:", "blob:", "data:"].includes(url.protocol)) return true;
  return url.origin === activeWebOrigin || url.origin === activeBackendOrigin;
}

function isBrowserMutation(request) {
  return !SAFE_BROWSER_METHODS.has(request.method());
}

function isAllowedBrowserMutation(request) {
  if (!isBrowserMutation(request)) return true;
  const url = new URL(request.url());
  if (url.origin !== activeBackendOrigin) return false;
  const signature = `${request.method()} ${url.pathname}`;
  return (
    (activeMode === "exact_local" && signature === "POST /synthetic-oidc/token") ||
    ALLOWED_BROWSER_MUTATIONS.has(signature) ||
    ALLOWED_REVIEW_PROGRESS_MUTATION_PATTERN.test(signature) ||
    ALLOWED_MISSING_INFORMATION_RESOLUTION_MUTATION_PATTERN.test(signature) ||
    ALLOWED_PRODUCTION_HOLD_CHOICE_MUTATION_PATTERN.test(signature) ||
    ALLOWED_HANDOFF_REHEARSAL_MUTATION_PATTERN.test(signature)
  );
}

function browserResult(ok, checks, failures = []) {
  return { ok, checks: [...checks], failures: [...failures] };
}

function hasExactKeys(value, expectedKeys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const actualKeys = Object.keys(value).sort();
  return actualKeys.length === expectedKeys.length &&
    expectedKeys.every((key, index) => actualKeys[index] === key);
}

function hasExactList(value, expected) {
  return Array.isArray(value) &&
    value.length === expected.length &&
    expected.every((item, index) => value[index] === item);
}

function hasExactCounts(value, expected) {
  const expectedKeys = Object.keys(expected).sort();
  return hasExactKeys(value, expectedKeys) &&
    expectedKeys.every((key) => value[key] === expected[key]);
}

const SYNTHETIC_TRIAL_EVALUATION_RECEIPT_KEYS = Object.freeze([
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
]);

function assertMinimizedSyntheticTrialEvaluationReceipt(
  receipt,
  { assertionLabel, expectedWorkspaceId = null, expectedSourceReportBackRevision = null }
) {
  assert.ok(receipt && typeof receipt === "object" && !Array.isArray(receipt), `${assertionLabel} was absent.`);
  assert.deepEqual(
    Object.keys(receipt).sort(),
    SYNTHETIC_TRIAL_EVALUATION_RECEIPT_KEYS,
    `${assertionLabel} was not minimized.`
  );
  assert.match(receipt.workspaceId, SYNTHETIC_TRIAL_WORKSPACE_ID_PATTERN, `${assertionLabel} had an invalid workspace.`);
  assert.equal(receipt.contractVersion, 1, `${assertionLabel} had an unknown contract.`);
  assert.equal(receipt.receiptType, "synthetic_trial_evaluation", `${assertionLabel} had the wrong type.`);
  assert.equal(receipt.status, "recorded", `${assertionLabel} was not recorded.`);
  assert.equal(receipt.evaluationVersion, 1, `${assertionLabel} had an unknown evaluation version.`);
  assert.equal(receipt.synthetic, true, `${assertionLabel} was not synthetic-only.`);
  assert.ok(
    Number.isSafeInteger(receipt.sourceReportBackRevision) && receipt.sourceReportBackRevision >= 1,
    `${assertionLabel} did not bind to saved report-back.`
  );
  assert.equal(new Date(receipt.recordedAt).toISOString(), receipt.recordedAt, `${assertionLabel} had an invalid timestamp.`);
  assert.equal(receipt.approval, "not_granted", `${assertionLabel} changed approval posture.`);
  assert.equal(receipt.humanVerification, "not_proven", `${assertionLabel} claimed human verification.`);
  assert.equal(receipt.staging, "not_started", `${assertionLabel} changed staging posture.`);
  assert.equal(receipt.production, "closed", `${assertionLabel} changed production posture.`);
  assert.equal(receipt.phi, "excluded", `${assertionLabel} changed the PHI boundary.`);
  if (expectedWorkspaceId !== null) {
    assert.equal(receipt.workspaceId, expectedWorkspaceId, `${assertionLabel} changed workspace scope.`);
  }
  if (expectedSourceReportBackRevision !== null) {
    assert.equal(
      receipt.sourceReportBackRevision,
      expectedSourceReportBackRevision,
      `${assertionLabel} changed report-back revision.`
    );
  }
  assert.doesNotMatch(
    JSON.stringify(receipt),
    /patient|participant|actor|user|member|identity|email|contact|claim|recipient|subject|(?:^|["_])name/iu,
    `${assertionLabel} exposed an identity or participant detail.`
  );
}

const SYNTHETIC_TRIAL_OBSERVATION_KEYS = Object.freeze([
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
]);

function assertMinimizedSyntheticTrialObservation(
  observation,
  { assertionLabel, expectedWorkspaceId = null }
) {
  assert.ok(
    observation && typeof observation === "object" && !Array.isArray(observation),
    `${assertionLabel} was absent.`
  );
  assert.deepEqual(
    Object.keys(observation).sort(),
    SYNTHETIC_TRIAL_OBSERVATION_KEYS,
    `${assertionLabel} was not minimized.`
  );
  assert.match(
    observation.workspaceId,
    SYNTHETIC_TRIAL_WORKSPACE_ID_PATTERN,
    `${assertionLabel} had an invalid workspace.`
  );
  assert.equal(observation.contractVersion, 1);
  assert.equal(observation.observationVersion, 2);
  assert.equal(observation.facilitatedSessionContext, "assisted_rehearsal");
  assert.equal(observation.status, "recorded");
  assert.ok(
    Number.isSafeInteger(observation.sourceReportBackRevision) &&
      observation.sourceReportBackRevision >= 1,
    `${assertionLabel} did not bind to saved report-back.`
  );
  assert.deepEqual(observation.frictionCategories, ["trial_entry", "readout_next_action"]);
  assert.deepEqual(observation.sessionConditions, {
    participantControlledBrowser: true,
    visibleGuidanceOnly: true,
    syntheticDataOnly: true
  });
  assert.equal(new Date(observation.recordedAt).toISOString(), observation.recordedAt);
  assert.equal(observation.observationScope, "facilitated_internal_synthetic");
  assert.equal(observation.independentHumanIdentity, "not_proven");
  assert.equal(observation.outsideLabValidation, "not_claimed");
  assert.equal(observation.approval, "not_granted");
  assert.equal(observation.production, "closed");
  assert.equal(observation.phi, "excluded");
  if (expectedWorkspaceId !== null) {
    assert.equal(observation.workspaceId, expectedWorkspaceId, `${assertionLabel} changed workspace scope.`);
  }
  assert.doesNotMatch(
    JSON.stringify(observation),
    /patient|participantId|actorId|email|contact|claimCode|recipient|subject|url|note/iu,
    `${assertionLabel} exposed a prohibited detail.`
  );
}

export function validateUnfamiliarEvaluatorEvidence(evidence) {
  const failures = [];
  const expected = activeEvaluatorEvidenceContract();
  if (!hasExactKeys(evidence, [
    "completedStages",
    "contractVersion",
    "entryPrerequisite",
    "evaluatorProfile",
    "evidenceMode",
    "guidanceCheckpoints",
    "guidanceSource",
    "independentHumanCompletion",
    "mutationCounts",
    "mutationSequence",
    "viewport"
  ])) failures.push("evidence_shape");
  if (evidence?.contractVersion !== expected.contractVersion) failures.push("contract_version");
  if (evidence?.evidenceMode !== expected.evidenceMode) failures.push("evidence_mode");
  if (evidence?.independentHumanCompletion !== false) failures.push("human_completion_claim");
  if (evidence?.evaluatorProfile !== expected.evaluatorProfile) failures.push("evaluator_profile");
  if (evidence?.entryPrerequisite !== expected.entryPrerequisite) failures.push("entry_prerequisite");
  if (evidence?.guidanceSource !== expected.guidanceSource) failures.push("guidance_source");
  if (evidence?.viewport !== expected.viewport) failures.push("viewport");
  if (!hasExactList(evidence?.completedStages, expected.completedStages)) failures.push("completed_stages");
  if (!hasExactList(evidence?.guidanceCheckpoints, expected.guidanceCheckpoints)) {
    failures.push("guidance_checkpoints");
  }
  if (!hasExactCounts(evidence?.mutationCounts, expected.mutationCounts)) failures.push("mutation_counts");
  if (!hasExactList(evidence?.mutationSequence, expected.mutationSequence)) failures.push("mutation_sequence");
  const serializedEvidence = JSON.stringify(evidence ?? {});
  if (
    /https?:\/\/|CPTRIAL-|\bpatient_?identifier\b|"(?:workspaceId|actorKey)"|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/iu
      .test(serializedEvidence) ||
    PROHIBITED_EVIDENCE_SECRET_MARKERS.some((marker) =>
      new RegExp(`\\b${marker}\\b`, "iu").test(serializedEvidence)
    )
  ) failures.push("privacy_boundary");
  return Object.freeze({ ok: failures.length === 0, failures: Object.freeze(failures) });
}

export function buildUnfamiliarEvaluatorEvidence(observed) {
  const contract = activeEvaluatorEvidenceContract();
  const mutationSequence = Array.isArray(observed?.mutationSequence)
    ? [...observed.mutationSequence]
    : [];
  const mutationCounts = mutationSequence.reduce((counts, signature) => {
    counts[signature] = (counts[signature] ?? 0) + 1;
    return counts;
  }, {});
  const guidanceCheckpoints = Array.isArray(observed?.guidanceCheckpoints)
    ? [...observed.guidanceCheckpoints]
    : [];
  return Object.freeze({
    contractVersion: contract.contractVersion,
    evidenceMode: contract.evidenceMode,
    independentHumanCompletion: false,
    evaluatorProfile: observed?.evaluatorProfile,
    entryPrerequisite: observed?.entryPrerequisite,
    guidanceSource: hasExactList(
      guidanceCheckpoints,
      contract.guidanceCheckpoints
    )
      ? "visible_in_app_only"
      : "unverified",
    viewport: observed?.viewport,
    completedStages: Object.freeze(
      Array.isArray(observed?.completedStages) ? [...observed.completedStages] : []
    ),
    guidanceCheckpoints: Object.freeze(guidanceCheckpoints),
    mutationCounts: Object.freeze(mutationCounts),
    mutationSequence: Object.freeze(mutationSequence)
  });
}

function isExpectedBrowserResourceConsoleError(message) {
  return (
    message.type() === "error" &&
    /^Failed to load resource: the server responded with a status of 4\d\d\b/u.test(message.text())
  );
}

export function isExpectedBrowserClientResponseStatus(status, url) {
  const { pathname, search } = new URL(url);
  if (search) return false;
  return EXPECTED_BROWSER_CLIENT_RESPONSES.has(`${status} ${pathname}`);
}

export function isExpectedDisabledImprovementResponseBody(url, contentType, body) {
  const { pathname } = new URL(url);
  if (pathname !== "/v1/improvement/summary" && pathname !== "/v1/improvement/config") return true;
  return String(contentType ?? "").toLowerCase().includes("application/json") &&
    body && typeof body === "object" && !Array.isArray(body) &&
    Object.keys(body).length === 1 && body.error === "not_found";
}

export function buildSafeBrowserClientFailure(status, invalidBody = false) {
  const safeStatus = Number.isInteger(status) && status >= 400 && status <= 599
    ? String(status)
    : "unknown-status";
  return `${safeStatus} ${invalidBody ? "invalid-body" : "unexpected-response"}`;
}

async function hasExpectedDisabledImprovementBody(response) {
  const { pathname } = new URL(response.url());
  if (pathname !== "/v1/improvement/summary" && pathname !== "/v1/improvement/config") return true;
  try {
    return isExpectedDisabledImprovementResponseBody(
      response.url(),
      response.headers()["content-type"],
      await response.json()
    );
  } catch {
    return false;
  }
}

function isExpectedBrowserClientResponse(response) {
  return isExpectedBrowserClientResponseStatus(response.status(), response.url());
}

// The desk idle lock (WEB-05) records activity timestamps on input. They carry no CaseProof data,
// so storage checks ignore that key after confirming it holds only the two timestamps.
const DESK_IDLE_STORAGE_PREFIX = "ccm.auth.idle:";

function withoutDeskIdleActivity(storage) {
  return Object.fromEntries(
    Object.entries(storage).filter(([key, value]) => {
      if (!key.startsWith(DESK_IDLE_STORAGE_PREFIX)) return true;
      const record = JSON.parse(value);
      assert.ok(
        record && typeof record === "object" &&
          Object.keys(record).sort().join(",") === "activityAt,lockedAt" &&
          Number.isFinite(record.activityAt) && Number.isFinite(record.lockedAt),
        "Desk idle activity record carried more than its two timestamps."
      );
      return false;
    })
  );
}

function classifyBrowserFailure(error) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("strict mode violation")) return "browser locator was ambiguous";
  if (message.includes("not enabled") || message.includes("did not become enabled")) {
    return "browser control remained disabled";
  }
  if (message.includes("focus did not settle")) return "browser focus did not settle";
  if (message.includes("timeout")) return "browser checkpoint timed out";
  if (message.includes("attempted a mutation request")) return "navigation attempted a mutation request";
  if (message.includes("changed url, history, or browser storage")) {
    return "navigation changed URL, history, or browser storage";
  }
  if (message.includes("changed url")) return "navigation changed the URL";
  if (message.includes("changed browser history")) return "navigation changed browser history";
  if (message.includes("changed local storage")) return "navigation changed local storage";
  if (message.includes("changed session storage")) return "navigation changed session storage";
  if (message.includes("assertion") || error?.code === "ERR_ASSERTION") return "browser assertion failed";
  return "browser checkpoint failed";
}

export function buildCaseProofBrowserSmokePlan(
  inputEnv = process.env,
  approvedTargets = { contractVersion: 1, targets: [] }
) {
  const validation = validateSyntheticStagingEnv(inputEnv, approvedTargets);
  return {
    ...validation,
    allowedOrigins: [validation.webUrl?.origin, validation.backendUrl?.origin].filter(Boolean),
    checks: [
      "operator synthetic OIDC browser sign-in",
      "dashboard patient drilldown and linked case",
      "synthetic runtime posture",
      "actor-scoped workspace create and reset",
      "selected actor-scoped packet evidence drill-in",
      "persisted onboarding reload",
      "single first-visible continuation through the persisted trial lifecycle",
      "persisted packet review reload and resume",
      "workspace review queue progress and continuation",
      "three-packet manual-handoff rehearsal and follow-up marker",
      "synthetic workspace Trial Readout",
      "persisted report-back readout synthesis and follow-up action",
      "saved follow-up evidence-to-fixed-choice recovery loop",
      "non-first saved follow-up mid-recovery reload at 320px",
      "browser-resumable follow-up-preserving self-guided evaluation",
      "owner-reviewed internal manual-code lifecycle with reload replacement",
      "scripted unfamiliar-evaluator proxy completes the visible invite-to-readout journey at 320px",
      "participant owner-control boundary at 320px",
      "owner fixed observation record at 1440px, 390px, and 320px",
      "owner prepares one bounded follow-up retest from Trial Home",
      "participant repeats Setup to Readout at 320px without owner controls",
      "owner compares fixed attempt-one and attempt-two friction at 1440px, 390px, and 320px",
      "same-actor viewer follow-up-preserving recorded readout at 320px",
      "same-actor viewer read-only handoff rehearsal state",
      "evaluation checkpoint isolation, reload resume, server-authoritative receipt, and viewer navigation-only proof",
      "compact six-card Reference and Trial lifecycle navigation",
      "owner reset removes the participant workspace",
      "mobile operator actor-scoped workbench",
      "mobile operator persisted reload and fail-closed summary and lab-route responses",
      "mobile viewer write denial",
      "mobile patient drilldown and linked case",
      "mobile viewer completed primary trial entry",
      "approved-target-only browser network",
      "exact synthetic lifecycle mutation allowlist and one-time claim privacy"
    ]
  };
}

async function waitForVisible(locator, timeout = ACTION_TIMEOUT_MS) {
  await locator.waitFor({ state: "visible", timeout });
  return locator;
}

function workspaceRuntimeStatus(workspace, status) {
  return workspace.locator(".caseproof-workspace-runtime-copy").getByText(status, { exact: true });
}

async function waitForFocused(locator) {
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await locator.evaluate((element) => element === document.activeElement)) return locator;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error("browser focus did not settle");
}

async function waitForAttribute(locator, name, expectedValue) {
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if ((await locator.getAttribute(name)) === expectedValue) return locator;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error(`browser ${name} state did not settle`);
}

async function waitForEnabled(locator) {
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await locator.isEnabled()) return locator;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error("Browser control did not become enabled.");
}

async function indexedDBInventory(page) {
  return page.evaluate(async () => {
    // Case and draft records contain plain data. Preserve undefined and array
    // holes, and fail on unsupported types so a write cannot go undetected.
    function encode(value) {
      if (value === null) return null;
      if (value === undefined) return ["undefined"];
      if (typeof value === "number") return ["number", Object.is(value, -0) ? "-0" : String(value)];
      if (typeof value === "string" || typeof value === "boolean") return value;
      if (Array.isArray(value)) return ["array", value.length, Object.entries(value).map(([key, item]) => [key, encode(item)])];
      if (Object.getPrototypeOf(value) === Object.prototype) {
        return ["object", Object.keys(value).sort().map((key) => [key, encode(value[key])])];
      }
      throw new Error("IndexedDB inventory encountered an unsupported record value.");
    }

    const databases = (await indexedDB.databases()).map(({ name }) => name).sort();
    const inventory = [];
    for (const name of databases) {
      const database = await new Promise((resolveOpen, reject) => {
        const request = indexedDB.open(name);
        // A database may disappear between enumeration and open. Abort the
        // upgrade to avoid recreating it.
        request.onupgradeneeded = () => request.transaction.abort();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolveOpen(request.result);
      });
      try {
        const storeNames = Array.from(database.objectStoreNames).sort();
        const stores = [];
        if (storeNames.length > 0) {
          const transaction = database.transaction(storeNames, "readonly");
          const done = new Promise((resolveRead, reject) => {
            transaction.oncomplete = resolveRead;
            transaction.onabort = () => reject(transaction.error);
          });
          const reads = storeNames.map((storeName) => new Promise((resolveStore, reject) => {
            const request = transaction.objectStore(storeName).openCursor();
            const records = [];
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const cursor = request.result;
              if (!cursor) {
                resolveStore(records);
                return;
              }
              try {
                records.push([encode(cursor.primaryKey), encode(cursor.value)]);
                cursor.continue();
              } catch (error) {
                reject(error);
              }
            };
          }));
          const [recordsByStore] = await Promise.all([Promise.all(reads), done]);
          for (const [index, records] of recordsByStore.entries()) {
            const bytes = new TextEncoder().encode(JSON.stringify(records));
            const digest = await crypto.subtle.digest("SHA-256", bytes);
            const contentHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
            stores.push({ name: storeNames[index], count: records.length, contentHash });
          }
        }
        inventory.push({ name, version: database.version, stores });
      } finally {
        database.close();
      }
    }
    return inventory;
  });
}

async function runNavigationOnlyAction(
  page,
  action,
  target,
  assertionLabel,
  {
    allowedSessionStorageKey = null,
    expectedPathname = null,
    diagnosticStage = null,
    diagnosticPrefix = null
  } = {}
) {
  const mutationRequests = [];
  const recordMutation = (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) {
      const url = new URL(request.url());
      mutationRequests.push(`${request.method()} ${url.origin}${url.pathname}`);
    }
  };
  const before = await page.evaluate(() => ({
    url: window.location.href,
    historyState: window.history.state,
    localStorage: Object.fromEntries(Object.entries(localStorage).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
    sessionStorage: Object.fromEntries(Object.entries(sessionStorage))
  }));
  const indexedDBBefore = await indexedDBInventory(page);
  page.on("request", recordMutation);
  try {
    if (diagnosticStage && diagnosticPrefix) {
      diagnosticStage.value = `${diagnosticPrefix} action ready`;
    }
    const enabledAction = await waitForEnabled(action);
    await enabledAction.scrollIntoViewIfNeeded();
    if (diagnosticStage && diagnosticPrefix) {
      diagnosticStage.value = `${diagnosticPrefix} action click`;
    }
    await enabledAction.click();
    if (diagnosticStage && diagnosticPrefix) {
      diagnosticStage.value = `${diagnosticPrefix} destination visible`;
    }
    await waitForVisible(target);
    if (diagnosticStage && diagnosticPrefix) {
      diagnosticStage.value = `${diagnosticPrefix} destination focused`;
    }
    await waitForFocused(target);
  } finally {
    page.off("request", recordMutation);
  }
  const after = await page.evaluate(() => ({
    url: window.location.href,
    historyState: window.history.state,
    localStorage: Object.fromEntries(Object.entries(localStorage).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
    sessionStorage: Object.fromEntries(Object.entries(sessionStorage))
  }));
  assert.deepEqual(mutationRequests, [], `${assertionLabel} attempted a mutation request.`);
  assert.deepEqual(await indexedDBInventory(page), indexedDBBefore, `${assertionLabel} changed IndexedDB.`);
  if (expectedPathname !== null) {
    assert.equal(
      after.url,
      new URL(expectedPathname, before.url).href,
      `${assertionLabel} did not navigate to the expected route.`
    );
  } else {
    assert.equal(after.url, before.url, `${assertionLabel} changed URL.`);
    assert.deepEqual(after.historyState, before.historyState, `${assertionLabel} changed browser history.`);
  }
  assert.deepEqual(
    withoutDeskIdleActivity(after.localStorage),
    withoutDeskIdleActivity(before.localStorage),
    `${assertionLabel} changed local storage.`
  );
  if (allowedSessionStorageKey === null) {
    assert.deepEqual(after.sessionStorage, before.sessionStorage, `${assertionLabel} changed session storage.`);
  } else {
    assert.deepEqual(
      Object.fromEntries(
        Object.entries(after.sessionStorage).filter(([key]) => key !== allowedSessionStorageKey)
      ),
      Object.fromEntries(
        Object.entries(before.sessionStorage).filter(([key]) => key !== allowedSessionStorageKey)
      ),
      `${assertionLabel} changed session storage outside its scoped recovery marker.`
    );
    const serialized = after.sessionStorage[allowedSessionStorageKey];
    assert.equal(typeof serialized, "string", `${assertionLabel} did not save its scoped recovery marker.`);
    const marker = JSON.parse(serialized);
    assert.deepEqual(
      Object.keys(marker).sort(),
      ["itemKey", "savedAt", "schemaVersion", "scope"],
      `${assertionLabel} saved an expanded recovery marker.`
    );
    assert.deepEqual(
      Object.keys(marker.scope ?? {}).sort(),
      ["actorKey", "workspaceId"],
      `${assertionLabel} saved an expanded recovery scope.`
    );
    assert.equal(marker.schemaVersion, 1, `${assertionLabel} saved an unknown recovery schema.`);
    assert.equal(
      marker.scope.actorKey,
      "synthetic-operator-staff",
      `${assertionLabel} saved the wrong synthetic actor scope.`
    );
    assert.match(
      marker.scope.workspaceId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
      `${assertionLabel} saved an invalid synthetic workspace scope.`
    );
    assert.equal(
      new Date(marker.savedAt).toISOString(),
      marker.savedAt,
      `${assertionLabel} saved a noncanonical recovery timestamp.`
    );
    assert.ok(
      Date.now() - Date.parse(marker.savedAt) >= -5 * 60 * 1_000 &&
        Date.now() - Date.parse(marker.savedAt) <= 5 * 60 * 1_000,
      `${assertionLabel} saved a recovery timestamp outside the browser journey.`
    );
    assert.ok(
      REPORT_BACK_PROMPT_LABELS.length === 5 &&
        [
          "workflowClarity",
          "packetEvidenceClarity",
          "missingInformationClarity",
          "routeOwnerClarity",
          "trialReadoutClarity"
        ].includes(marker.itemKey),
      `${assertionLabel} saved an unknown recovery item.`
    );
    assert.doesNotMatch(
      serialized,
      /patient|recipient|email|contact|attachment|ocr|base64|blob|token|secret|password|upload|download|\bsend\b|openai|prompt|response|answer|note|decision|approval|packetLabel|question/iu,
      `${assertionLabel} expanded the minimized recovery marker.`
    );
  }
  await assertNoHorizontalOverflow(page, target);
}

async function recordAllSelectedPacketCheckpoints(page, stage, packetLabel) {
  const packetControl = page.getByRole("button", { name: `Open ${packetLabel}`, exact: true });
  await waitForVisible(packetControl);
  assert.equal(
    await packetControl.getAttribute("aria-pressed"),
    "true",
    `${packetLabel} was not the selected packet before its checkpoints were recorded.`
  );
  await waitForVisible(
    page
      .getByRole("region", { name: "Selected synthetic packet detail", exact: true })
      .getByText(`Selected workspace summary | ${packetLabel}`, { exact: true })
  );
  const guidedReview = page.getByRole("region", {
    name: "Guided synthetic packet review",
    exact: true
  });
  for (let step = 1; step <= REVIEW_CHECKPOINT_LABELS.length; step += 1) {
    stage.value = `${packetLabel} checkpoint ${step} before record`;
    await waitForVisible(
      guidedReview.getByText(
        new RegExp(`Step ${step} of ${REVIEW_CHECKPOINT_LABELS.length} \\| ${step - 1} of 5 recorded`, "u")
      )
    );
    const checkpoint = guidedReview.getByRole("checkbox", {
      name: `Record ${REVIEW_CHECKPOINT_LABELS[step - 1]} as reviewed`,
      exact: true
    });
    if (await checkpoint.isDisabled()) {
      await inspectInternalSyntheticReviewCheckpoint(
        page,
        stage,
        packetLabel,
        INTERNAL_SYNTHETIC_REVIEW_INSPECTION_STEPS[step - 1]
      );
      const trialHome = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
      stage.value = `${packetLabel} record inspected review checkpoint ${step}`;
      await assertSingleTrialHomeAction(trialHome, "Record this review checkpoint");
      await trialHome.getByRole("button", { name: "Record this review checkpoint", exact: true }).click();
      const reopenReview = page.getByRole("button", {
        name: /^(?:Begin guided review|Continue saved review|Continue selected packet review)$/u,
        exact: true
      });
      if ((await reopenReview.count()) > 0) {
        await reopenReview.first().click();
      }
      await waitForVisible(guidedReview);
    } else {
      await waitForEnabled(checkpoint);
      if (!(await checkpoint.isChecked())) await checkpoint.click();
    }
    stage.value = `${packetLabel} checkpoint ${step} after record`;
    await waitForVisible(
      guidedReview.getByText(
        `${step} of 5 fixed checkpoints are recorded for this packet.`,
        { exact: true }
      )
    );
    if (packetLabel === "SYN-TRIAL-001" && step === 3) {
      const resolution = guidedReview.getByRole("region", {
        name: "Synthetic missing-information resolution",
        exact: true
      });
      if ((await resolution.count()) === 1) {
        stage.value = `${packetLabel} synthetic missing-information resolution`;
        const recordResolution = resolution.getByRole("button", {
          name: "Record synthetic resolution",
          exact: true
        });
        await waitForEnabled(recordResolution);
        await recordResolution.click();
        await waitForVisible(
          resolution.getByText(
            /Synthetic resolution recorded\. (?:Continue packet review\.|Choose a synthetic production-hold action before route review\.)/u
          )
        );
        await assertNoHorizontalOverflow(page, resolution);
        const productionHold = guidedReview.getByRole("region", {
          name: "Synthetic production-hold choice",
          exact: true
        });
        if ((await productionHold.count()) === 1) {
          stage.value = `${packetLabel} synthetic production-hold continue`;
          const continueHumanReview = productionHold.getByRole("button", {
            name: "Continue human review",
            exact: true
          });
          await waitForEnabled(continueHumanReview);
          await continueHumanReview.click();
          await waitForVisible(
            productionHold.getByText(
              "Synthetic continue recorded. You may record route and human-ownership review for this packet.",
              { exact: true }
            )
          );
          await assertNoHorizontalOverflow(page, productionHold);
        }
      }
    }
    if (step < REVIEW_CHECKPOINT_LABELS.length) {
      stage.value = `${packetLabel} checkpoint ${step} advance`;
      const currentStepProgress = guidedReview.getByRole("progressbar", {
        name: `Guided demo progress: step ${step} of ${REVIEW_CHECKPOINT_LABELS.length}`,
        exact: true
      });
      if ((await currentStepProgress.count()) === 1 && await currentStepProgress.isVisible()) {
        await guidedReview.getByRole("button", { name: "Next step", exact: true }).click();
      }
    }
  }
  stage.value = `${packetLabel} terminal readout`;
  await waitForVisible(
    guidedReview
      .getByRole("region", { name: "Synthetic trial terminal readout", exact: true })
      .getByRole("heading", { name: "Synthetic Trial Readout", exact: true })
  );
}

async function recordAllSyntheticManualHandoffRehearsals(
  page,
  stage,
  { followUpPacketLabel = null, viewportLabel = "desktop" } = {}
) {
  const packetLabels = ["SYN-TRIAL-001", "SYN-TRIAL-002", "SYN-TRIAL-003"];
  const mutationRequests = [];
  const recordMutation = (request) => {
    if (isBrowserMutation(request)) {
      const url = new URL(request.url());
      mutationRequests.push(`${request.method()} ${url.pathname}`);
    }
  };
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const guidedReview = page.getByRole("region", {
    name: "Guided synthetic packet review",
    exact: true
  });
  const rehearsalPathname = new URL(page.url()).pathname;
  const usesInternalTestRoute = rehearsalPathname === "/caseproof/internal-test";
  page.on("request", recordMutation);
  try {
    for (const packetLabel of packetLabels) {
      stage.value = `${packetLabel} manual-handoff rehearsal navigation ${viewportLabel}`;
      const terminalReadout = guidedReview.getByRole("region", {
        name: "Synthetic trial terminal readout",
        exact: true
      });
      const rehearsal = terminalReadout.getByRole("group", {
        name: "Synthetic manual-handoff rehearsal",
        exact: true
      });
      if (usesInternalTestRoute) {
        const prepareHeading = await inspectInternalSyntheticHandoffCheckpoint(
          page,
          stage,
          packetLabel,
          "rehearsal_prepared"
        );
        await runNavigationOnlyAction(
          page,
          trialEntry.getByRole("button", { name: prepareHeading, exact: true }),
          terminalReadout,
          `${packetLabel} handoff rehearsal continuation`,
          { expectedPathname: rehearsalPathname }
        );
      } else {
        await runNavigationOnlyAction(
          page,
          trialEntry.getByRole("button", { name: `Prepare ${packetLabel} rehearsal`, exact: true }),
          terminalReadout,
          `${packetLabel} handoff rehearsal continuation`,
          { expectedPathname: rehearsalPathname }
        );
      }
      await waitForVisible(rehearsal);
      await waitForVisible(
        page
          .getByRole("region", { name: "Selected synthetic packet detail", exact: true })
          .getByText(`Selected workspace summary | ${packetLabel}`, { exact: true })
      );
      const state = rehearsal.locator(".caseproof-handoff-rehearsal-heading strong").first();
      await waitForVisible(state.getByText("Not started", { exact: true }));
      const followUp = rehearsal.getByRole("checkbox", {
        name: "Mark follow-up as required for this rehearsal",
        exact: true
      });
      assert.equal(await followUp.isChecked(), false, `${packetLabel} rehearsal did not begin without follow-up.`);
      const browserStateBeforeMutation = await page.evaluate(() => ({
        url: window.location.href,
        historyState: window.history.state,
        localStorage: Object.fromEntries(Object.entries(window.localStorage).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
        sessionStorage: Object.fromEntries(Object.entries(window.sessionStorage))
      }));
      if (packetLabel === followUpPacketLabel) {
        await followUp.click();
        assert.equal(await followUp.isChecked(), true, `${packetLabel} follow-up marker was not selected.`);
      }

      const mutationStart = mutationRequests.length;
      stage.value = `${packetLabel} manual-handoff rehearsal prepared ${viewportLabel}`;
      await (await waitForEnabled(
        rehearsal.getByRole("button", { name: "Prepare rehearsal", exact: true })
      )).click();
      stage.value = `${packetLabel} manual-handoff rehearsal prepared state ${viewportLabel}`;
      await waitForVisible(state.getByText("Prepared", { exact: true }));
      stage.value = `${packetLabel} manual-handoff rehearsal prepared feedback ${viewportLabel}`;
      await waitForVisible(
        rehearsal.getByText("Synthetic manual-handoff rehearsal state saved. No delivery occurred.", {
          exact: true
        })
      );

      stage.value = `${packetLabel} manual-handoff rehearsal recorded ${viewportLabel}`;
      if (usesInternalTestRoute) {
        const recordHeading = await inspectInternalSyntheticHandoffCheckpoint(
          page,
          stage,
          packetLabel,
          "rehearsal_recorded"
        );
        await runNavigationOnlyAction(
          page,
          trialEntry.getByRole("button", { name: recordHeading, exact: true }),
          terminalReadout,
          `${packetLabel} handoff rehearsal record continuation`,
          { expectedPathname: rehearsalPathname }
        );
        await waitForVisible(rehearsal);
      }
      await (await waitForEnabled(
        rehearsal.getByRole("button", { name: "Record rehearsal", exact: true })
      )).click();
      stage.value = `${packetLabel} manual-handoff rehearsal recorded state ${viewportLabel}`;
      await waitForVisible(state.getByText("Recorded", { exact: true }));
      stage.value = `${packetLabel} manual-handoff rehearsal recorded feedback ${viewportLabel}`;
      await waitForVisible(
        rehearsal.getByText("Synthetic manual-handoff rehearsal state saved. No delivery occurred.", {
          exact: true
        })
      );
      assert.equal(
        await followUp.isChecked(),
        packetLabel === followUpPacketLabel,
        `${packetLabel} follow-up marker changed across the two fixed transitions.`
      );
      assert.equal(await followUp.isDisabled(), true, `${packetLabel} recorded follow-up marker remained editable.`);

      const packetMutations = mutationRequests.slice(mutationStart);
      assert.equal(packetMutations.length, 2, `${packetLabel} did not issue exactly two rehearsal mutations.`);
      assert.equal(
        packetMutations.every((signature) => ALLOWED_HANDOFF_REHEARSAL_MUTATION_PATTERN.test(signature)),
        true,
        `${packetLabel} issued a mutation outside its handoff-rehearsal endpoint.`
      );
      assert.equal(
        new Set(packetMutations).size,
        1,
        `${packetLabel} prepare and record transitions did not target one exact rehearsal record.`
      );
      const browserStateAfterMutation = await page.evaluate(() => ({
        url: window.location.href,
        historyState: window.history.state,
        localStorage: Object.fromEntries(Object.entries(window.localStorage).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
        sessionStorage: Object.fromEntries(Object.entries(window.sessionStorage))
      }));
      assert.deepEqual(
        browserStateAfterMutation,
        browserStateBeforeMutation,
        `${packetLabel} rehearsal changed the URL, history state, or browser storage.`
      );
      await assertNoHorizontalOverflow(page, rehearsal);
    }
  } finally {
    page.off("request", recordMutation);
  }
  assert.equal(
    mutationRequests.length,
    SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR,
    "The three-packet handoff flow did not issue exactly six transitions."
  );
  assert.equal(
    new Set(mutationRequests).size,
    3,
    "The three-packet handoff flow did not use three distinct packet-scoped endpoints."
  );
  return mutationRequests;
}

export async function installHostedOidcBrowserSession(
  page,
  { bundle, webOrigin, backendOrigin, role, identityRole }
) {
  assert.equal(bundle?.ok, true, "Hosted OIDC token handoff was unavailable.");
  const tokenKey = role === "viewer"
    ? "viewer"
    : identityRole === "viewer"
      ? "participantOperator"
      : "ownerOperator";
  const accessToken = bundle.tokens[tokenKey];
  await page.goto(webOrigin, { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ({ token, expectedRole, expiresAt }) => {
      window.sessionStorage.clear();
      window.sessionStorage.setItem(
        "clinic-case-manager-web-oidc-session",
        JSON.stringify({
          userId: "unverified-hosted-oidc",
          role: expectedRole,
          authMode: "oidc",
          accessToken: token,
          expiresAt,
          backendVerified: false
        })
      );
    },
      {
        token: accessToken,
        expectedRole: role,
        expiresAt: Math.floor(bundle.expiresAtMs / 1000)
      }
    );
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
  const verifiedSession = await page.evaluate(() => {
    try {
      return JSON.parse(
        window.sessionStorage.getItem("clinic-case-manager-web-oidc-session") ?? "null"
      );
    } catch {
      return null;
    }
  });
  assert.equal(verifiedSession?.backendVerified, true, "Hosted OIDC actor was not verified by /v1/me.");
  assert.equal(verifiedSession?.authMode, "oidc", "Hosted actor was not backend-verified OIDC.");
  assert.equal(verifiedSession?.role, role, "Hosted actor role did not match the required scalar role.");
  assert.ok(
    typeof verifiedSession?.userId === "string" &&
      verifiedSession.userId.length > 0 &&
      verifiedSession.userId !== "unverified-hosted-oidc",
    "Hosted OIDC actor identity was unavailable."
  );
  return verifiedSession.userId;
}

async function signIn(page, role, identityRole) {
  if (activeMode === "hosted_synthetic") {
    await installHostedOidcBrowserSession(page, {
      bundle: activeHostedTokenBundle,
      webOrigin: activeWebOrigin,
      backendOrigin: activeBackendOrigin,
      role,
      identityRole
    });
    return;
  }
  await page.goto(activeWebOrigin, { waitUntil: "domcontentloaded" });
  await (await waitForVisible(page.getByRole("button", { name: "Sign in", exact: true }))).click();
  const roleLink = await waitForVisible(page.getByRole("link", { name: `Sign in as ${role}`, exact: true }));
  if (identityRole) {
    const href = await roleLink.getAttribute("href");
    assert.ok(href, "Synthetic OIDC role link did not expose an OIDC URL.");
    const sameActorUrl = new URL(href, activeBackendOrigin);
    sameActorUrl.searchParams.set("identity_role", identityRole);
    await page.goto(sameActorUrl.toString(), { waitUntil: "domcontentloaded" });
  } else {
    await roleLink.click();
  }
  await page.waitForURL(
    (url) => url.origin === activeWebOrigin && url.pathname === "/",
    { timeout: ACTION_TIMEOUT_MS }
  );
  await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
}

async function runSelfGuidedEvaluation(
  page,
  stage,
  viewportLabel,
  continuationStateLabel = "all-clear",
  expectedTrialHomeActionLabel = "Start self-guided evaluation",
  launchFromWorklist = false
) {
  const mutationRequests = [];
  const recordMutation = (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) {
      const url = new URL(request.url());
      mutationRequests.push(`${request.method()} ${url.pathname}`);
    }
  };
  const locationBeforeRun = page.url();
  const evaluationPathname = new URL(locationBeforeRun).pathname;
  const usesInternalTestRoute = evaluationPathname === "/caseproof/internal-test";
  const historyStateBeforeRun = await page.evaluate(() => window.history.state);
  const storageBeforeRun = await page.evaluate(() => ({
    localStorage: Object.fromEntries(Object.entries(localStorage).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
    sessionStorage: Object.fromEntries(Object.entries(sessionStorage))
  }));
  let checkpointStorageKey = null;
  let savedEvaluationReceipt = null;
  const assertCheckpoint = async (expectedActiveStepId, expectedStatus = "in_progress") => {
    const candidates = await page.evaluate(
      ({ prefix, previous, knownKey }) =>
        Object.entries(window.localStorage)
          .filter(([key]) => key.startsWith(prefix))
          .filter(([key, value]) => key === knownKey || previous[key] !== value),
      {
        prefix: SYNTHETIC_TRIAL_EVALUATION_STORAGE_KEY_PREFIX,
        previous: storageBeforeRun.localStorage,
        knownKey: checkpointStorageKey
      }
    );
    assert.equal(candidates.length, 1, "Evaluation did not own exactly one scoped browser checkpoint.");
    const [storageKey, serialized] = candidates[0];
    checkpointStorageKey ??= storageKey;
    assert.equal(storageKey, checkpointStorageKey, "Evaluation changed browser checkpoint scope.");
    const record = JSON.parse(serialized);
    assert.deepEqual(
      Object.keys(record).sort(),
      ["activeStepId", "savedAt", "schemaVersion", "scope", "status"],
      "Evaluation checkpoint fields changed."
    );
    assert.deepEqual(
      Object.keys(record.scope ?? {}).sort(),
      ["actorKey", "workspaceId"],
      "Evaluation checkpoint scope fields changed."
    );
    assert.equal(record.schemaVersion, 1);
    assert.equal(record.status, expectedStatus);
    assert.equal(record.activeStepId, expectedActiveStepId);
    assert.equal(typeof record.scope.actorKey, "string");
    assert.ok(record.scope.actorKey.length > 0 && record.scope.actorKey.length <= 256);
    assert.match(
      record.scope.workspaceId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu
    );
    assert.equal(new Date(record.savedAt).toISOString(), record.savedAt);
    assert.doesNotMatch(
      serialized,
      /patient|clinic|recipient|invitee|email|contact|attachment|ocr|base64|blob|token|secret|password|upload|download|\bsend\b|openai|prompt|response|answer|note|decision|approval/iu,
      "Evaluation checkpoint contained a prohibited field or value."
    );
  };
  page.on("request", recordMutation);
  try {
    stage.value = `saved ${continuationStateLabel} trial readiness continuation ${viewportLabel}`;
    const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
    const primaryContinuation = trialEntry.getByRole("button", {
      name: expectedTrialHomeActionLabel,
      exact: true
    });
    await waitForVisible(primaryContinuation);
    await waitForEnabled(primaryContinuation);
    if (launchFromWorklist) {
      await runNavigationOnlyAction(
        page,
        primaryContinuation,
        page.getByRole("region", { name: "CaseProof trial readout section", exact: true }),
        `Primary saved-recovery continuation ${viewportLabel}`,
        {
          allowedSessionStorageKey: SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY,
          expectedPathname: "/caseproof/trial"
        }
      );
    }
    const continuation = launchFromWorklist
      ? page
        .getByRole("region", { name: "Saved trial follow-up worklist", exact: true })
        .getByRole("button", { name: "Start self-guided evaluation", exact: true })
      : primaryContinuation;
    const readinessQuestions = page.getByRole("region", {
      name: "CaseProof trial readiness questions",
      exact: true
    });
    await (await waitForEnabled(continuation)).click();
    await waitForVisible(readinessQuestions);
    await waitForFocused(readinessQuestions);
    await assertCheckpoint("readiness_questions");

    for (const [
      step,
      activeStepLabel,
      activeTargetLabel,
      continuationLabel,
      actionLabel,
      nextTargetLabel
    ] of SELF_GUIDED_EVALUATION_STEPS) {
      stage.value = `self-guided evaluation step ${step} primary continuation ${viewportLabel}`;
      const activeTarget = page.getByRole("region", { name: activeTargetLabel, exact: true });
      await runNavigationOnlyAction(
        page,
        trialEntry.getByRole("button", { name: `Continue ${activeStepLabel}`, exact: true }),
        activeTarget,
        `Resume ${activeStepLabel} ${viewportLabel}`,
        { expectedPathname: new URL(page.url()).pathname }
      );
      stage.value = `self-guided evaluation step ${step} continuation surface ${viewportLabel}`;
      const stepContinuation = page.getByRole("region", { name: continuationLabel, exact: true });
      await waitForVisible(
        stepContinuation.getByText(`Self-guided evaluation | Step ${step} of 6`, { exact: true })
      );
      const progress = stepContinuation.getByRole("progressbar", {
        name: "Self-guided evaluation progress",
        exact: true
      });
      await waitForVisible(progress);
      assert.equal(await progress.getAttribute("value"), String(step));
      assert.equal(await progress.getAttribute("max"), "6");
      await assertNoHorizontalOverflow(page, stepContinuation);
      stage.value = `self-guided evaluation step ${step} advance action ${viewportLabel}`;
      const evaluationReceiptResponsePromise = step === SELF_GUIDED_EVALUATION_STEPS.length
        ? page.waitForResponse((response) => {
            const url = new URL(response.url());
            return (
              response.request().method() === "PUT" &&
              url.pathname === SYNTHETIC_TRIAL_EVALUATION_RECEIPT_PATH
            );
          })
        : null;
      if (evaluationReceiptResponsePromise) {
        await waitForVisible(
          stepContinuation.getByText(
            "The final continuation records only a synthetic evaluation receipt. It is not approval, human verification, staging admission, production access, or PHI authority.",
            { exact: true }
          )
        );
      }
      await stepContinuation.getByRole("button", { name: actionLabel, exact: true }).click();
      if (evaluationReceiptResponsePromise) {
        const response = await evaluationReceiptResponsePromise;
        assert.equal(response.status(), 200, `Evaluation receipt save failed ${viewportLabel}.`);
        const payload = await response.json();
        assert.deepEqual(
          Object.keys(payload ?? {}).sort(),
          ["evaluationReceipt"],
          `Evaluation receipt response expanded ${viewportLabel}.`
        );
        savedEvaluationReceipt = payload.evaluationReceipt;
        assertMinimizedSyntheticTrialEvaluationReceipt(savedEvaluationReceipt, {
          assertionLabel: `Saved evaluation receipt ${viewportLabel}`
        });
      }
      stage.value = `self-guided evaluation step ${step} next surface ${viewportLabel}`;
      const target = page.getByRole("region", { name: nextTargetLabel, exact: true });
      await waitForVisible(target);
      if (evaluationReceiptResponsePromise) {
        await waitForVisible(
          target.getByText(
            "Synthetic evaluation receipt recorded for this workspace. It grants no approval, human verification, staging admission, production access, or PHI authority.",
            { exact: true }
          )
        );
      }
      await waitForFocused(target);
      await assertNoHorizontalOverflow(page, target);
      const nextStepId = SELF_GUIDED_EVALUATION_NEXT_STEP_IDS[step - 1];
      stage.value = `self-guided evaluation step ${step} checkpoint ${viewportLabel}`;
      await assertCheckpoint(nextStepId, nextStepId === null ? "complete" : "in_progress");

      if (step === 2) {
        stage.value = `self-guided evaluation reload resume ${viewportLabel}`;
        await page.reload({ waitUntil: "domcontentloaded" });
        stage.value = `self-guided evaluation checkpoint after reload ${viewportLabel}`;
        await assertCheckpoint("evaluation_scorecard");
        await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
        if (usesInternalTestRoute) {
          await openInternalSyntheticTest(page, stage);
        } else {
          await openCaseProof(page, stage);
        }
        const reloadedTrialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
        stage.value = `self-guided evaluation reload resume heading ${viewportLabel}`;
        const resumeHeading = reloadedTrialEntry.getByRole("heading", {
          name: "Resume self-guided evaluation",
          exact: true
        });
        try {
          await waitForVisible(resumeHeading);
        } catch (error) {
          if (
            await reloadedTrialEntry
              .getByRole("button", { name: "Start self-guided evaluation", exact: true })
              .isVisible()
          ) {
            stage.value = `self-guided evaluation reload showed fresh start ${viewportLabel}`;
          }
          throw error;
        }
        stage.value = `self-guided evaluation reload resume action ${viewportLabel}`;
        await waitForVisible(
          reloadedTrialEntry.getByRole("button", {
            name: "Continue Trial Evaluation Scorecard",
            exact: true
          })
        );
        await assertCheckpoint("evaluation_scorecard");
      }
    }

    assert.ok(savedEvaluationReceipt, `Operator evaluation did not save a receipt ${viewportLabel}.`);
    const completedReadout = page.getByRole("region", {
      name: "CaseProof trial readout section",
      exact: true
    });
    await waitForVisible(completedReadout.getByText("Evaluation recorded", { exact: true }));
    await waitForVisible(completedReadout.getByRole("heading", { name: "Trial Readout", exact: true }));
    await waitForVisible(
      completedReadout.getByText(
        "Trial Readout reached and the synthetic evaluation receipt is recorded for the current saved feedback.",
        { exact: true }
      )
    );
    const completedProgress = completedReadout.getByRole("progressbar", {
      name: "Self-guided evaluation progress",
      exact: true
    });
    assert.equal(await completedProgress.getAttribute("value"), "6");
    assert.equal(await completedProgress.getAttribute("max"), "6");
    await assertNoHorizontalOverflow(page, completedReadout);
    stage.value = `completed self-guided evaluation compact Reference ${viewportLabel}`;
    await page
      .getByRole("group", { name: "CaseProof view", exact: true })
      .getByRole("button", { name: "Reference", exact: true })
      .click();
    await assertCaseProofReferenceReadiness(page, stage);
    await page
      .getByRole("group", { name: "CaseProof view", exact: true })
      .getByRole("button", { name: "Trial", exact: true })
      .click();
    stage.value = `completed self-guided evaluation reload ${viewportLabel}`;
    const reloadedSnapshotResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === "GET" &&
        url.pathname === SYNTHETIC_TRIAL_WORKSPACE_SNAPSHOT_PATH
      );
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    if (usesInternalTestRoute) {
      await openInternalSyntheticTest(page, stage);
    } else {
      await openCaseProof(page, stage);
    }
    const reloadedSnapshotResponse = await reloadedSnapshotResponsePromise;
    assert.equal(reloadedSnapshotResponse.status(), 200, `Reloaded workspace snapshot failed ${viewportLabel}.`);
    const reloadedSnapshot = await reloadedSnapshotResponse.json();
    assertMinimizedSyntheticTrialEvaluationReceipt(reloadedSnapshot?.evaluationReceipt, {
      assertionLabel: `Reloaded server-authoritative evaluation receipt ${viewportLabel}`,
      expectedWorkspaceId: savedEvaluationReceipt.workspaceId,
      expectedSourceReportBackRevision: savedEvaluationReceipt.sourceReportBackRevision
    });
    assert.deepEqual(
      reloadedSnapshot.evaluationReceipt,
      savedEvaluationReceipt,
      `Reloaded server-authoritative evaluation receipt changed ${viewportLabel}.`
    );
    const reloadedTrialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
    await waitForVisible(
      reloadedTrialEntry.getByRole("heading", { name: "Open your Trial Readout", exact: true })
    );
    await assertCheckpoint(null, "complete");
    const reloadedReadout = page.getByRole("region", {
      name: "CaseProof trial readout section",
      exact: true
    });
    await runNavigationOnlyAction(
      page,
      reloadedTrialEntry.getByRole("button", { name: "Open Trial Readout", exact: true }),
      reloadedReadout,
      `Open completed Trial Readout ${viewportLabel}`,
      { expectedPathname: new URL(page.url()).pathname }
    );
    await waitForVisible(
      reloadedReadout.getByText(
        "Trial Readout reached and the synthetic evaluation receipt is recorded for the current saved feedback.",
        { exact: true }
      )
    );
    await waitForVisible(reloadedReadout.getByText("Evaluation recorded", { exact: true }));
  } finally {
    page.off("request", recordMutation);
  }

  const storageAfterRun = await page.evaluate(() => ({
    localStorage: Object.fromEntries(Object.entries(localStorage).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
    sessionStorage: Object.fromEntries(Object.entries(sessionStorage))
  }));
  assert.deepEqual(
    mutationRequests,
    [SYNTHETIC_TRIAL_EVALUATION_RECEIPT_MUTATION],
    `Operator self-guided evaluation did not issue exactly one durable receipt mutation ${viewportLabel}.`
  );
  assert.equal(
    page.url(),
    new URL(evaluationPathname, locationBeforeRun).href,
    "Self-guided evaluation did not finish on its originating trial route."
  );
  if (new URL(locationBeforeRun).pathname === evaluationPathname) {
    assert.deepEqual(
      await page.evaluate(() => window.history.state),
      historyStateBeforeRun,
      "Self-guided evaluation changed browser history without changing routes."
    );
  }
  const evaluationSessionStorage = (storage) =>
    Object.fromEntries(
      Object.entries(storage).filter(
        ([key]) => !launchFromWorklist || key !== SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY
      )
    );
  assert.deepEqual(
    evaluationSessionStorage(storageAfterRun.sessionStorage),
    evaluationSessionStorage(storageBeforeRun.sessionStorage),
    "Self-guided evaluation changed session storage outside its scoped recovery marker."
  );
  assert.ok(checkpointStorageKey, "Self-guided evaluation did not create a scoped browser checkpoint.");
  assert.deepEqual(
    withoutDeskIdleActivity(Object.fromEntries(
      Object.entries(storageAfterRun.localStorage).filter(([key]) => key !== checkpointStorageKey)
    )),
    withoutDeskIdleActivity(storageBeforeRun.localStorage),
    "Self-guided evaluation changed browser storage outside its scoped checkpoint."
  );
}

async function openCaseProof(page, stage) {
  const stagePrefix = stage?.value ?? "CaseProof";
  const navigation = page.getByRole("button", { name: "CaseProof", exact: true });
  const heading = page.getByRole("heading", { name: /^CaseProof(?: reference)?$/u });
  if (stage) stage.value = `${stagePrefix}: CaseProof navigation`;
  await navigation.click();
  await page.waitForURL(
    (url) => url.origin === activeWebOrigin && url.pathname === "/caseproof",
    { timeout: ACTION_TIMEOUT_MS }
  );
  if (stage) stage.value = `${stagePrefix}: CaseProof page heading`;
  try {
    await heading.waitFor({ state: "visible", timeout: 3_000 });
  } catch {
    if (stage) stage.value = `${stagePrefix}: CaseProof navigation retry`;
    await navigation.click();
    if (stage) stage.value = `${stagePrefix}: CaseProof page heading after retry`;
    await waitForVisible(heading);
  }
  const trial = page
    .getByRole("group", { name: "CaseProof view", exact: true })
    .getByRole("button", { name: "Trial", exact: true })
    .last();
  await waitForVisible(trial);
  if ((await trial.getAttribute("aria-pressed")) !== "true") {
    if (stage) stage.value = `${stagePrefix}: focused Trial selection`;
    const waitForTrialUrl = (timeout) =>
      page.waitForURL(
        (url) => url.origin === activeWebOrigin && url.pathname === "/caseproof/trial",
        { timeout }
      );
    try {
      await Promise.all([waitForTrialUrl(5_000), trial.click()]);
    } catch {
      if (stage) stage.value = `${stagePrefix}: focused Trial selection retry`;
      const retryTrial = page
        .getByRole("group", { name: "CaseProof view", exact: true })
        .getByRole("button", { name: "Trial", exact: true })
        .last();
      await waitForVisible(retryTrial);
      await Promise.all([waitForTrialUrl(ACTION_TIMEOUT_MS), retryTrial.click()]);
    }
    const activeTrial = page
      .getByRole("group", { name: "CaseProof view", exact: true })
      .getByRole("button", { name: "Trial", exact: true })
      .last();
    await waitForVisible(activeTrial);
    await waitForAttribute(activeTrial, "aria-pressed", "true");
  }
}

async function assertCaseProofReferenceReadiness(page, stage) {
  const reference = page.getByRole("region", { name: "CaseProof reference", exact: true });
  if (stage) stage.value = "CaseProof compact Reference";
  await waitForVisible(reference);
  const cards = reference.getByRole("article");
  assert.equal(await cards.count(), 6, "CaseProof Reference did not render exactly six clinic-facing cards.");
  for (const title of [
    "What CaseProof does",
    "What makes a packet complete",
    "Route types",
    "Is CaseProof on here?",
    "FAQ",
    "Support"
  ]) {
    await waitForVisible(reference.getByRole("heading", { name: title, exact: true }));
  }
}

async function openInternalSyntheticTest(page, stage, useHomeEntry = false) {
  const stagePrefix = stage?.value ?? "CaseProof Internal Synthetic Test";
  const destination = new URL("/caseproof/internal-test", activeWebOrigin);
  if (useHomeEntry) {
    if (stage) stage.value = `${stagePrefix}: home entry`;
    await page.goto(new URL("/caseproof", activeWebOrigin).href, {
      waitUntil: "domcontentloaded"
    });
    await (await waitForVisible(
      page.getByRole("button", { name: "Run Internal Synthetic Test", exact: true })
    )).click();
  } else {
    if (stage) stage.value = `${stagePrefix}: route`;
    await page.goto(destination.href, { waitUntil: "domcontentloaded" });
  }
  await page.waitForURL(
    (url) => url.origin === destination.origin && url.pathname === destination.pathname,
    { timeout: ACTION_TIMEOUT_MS }
  );
  if (stage) stage.value = `${stagePrefix}: page heading`;
  await waitForVisible(page.getByRole("heading", { name: "CaseProof", exact: true }));
  if (stage) stage.value = `${stagePrefix}: Trial Home`;
  const trialHome = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const waitForResolvedTrialHome = async () => {
    await waitForVisible(trialHome);
    await page.waitForFunction(
      () => {
        const home = document.querySelector('[aria-label="CaseProof Trial Home"]');
        return Boolean(home && !home.textContent?.includes("Checking verified trial state"));
      },
      undefined,
      { timeout: ACTION_TIMEOUT_MS }
    );
    return trialHome;
  };
  try {
    return await waitForResolvedTrialHome();
  } catch {
    if (stage) stage.value = `${stagePrefix}: Trial Home reload resume`;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForURL(
      (url) => url.origin === destination.origin && url.pathname === destination.pathname,
      { timeout: ACTION_TIMEOUT_MS }
    );
    await waitForVisible(page.getByRole("heading", { name: "CaseProof", exact: true }));
    try {
      return await waitForResolvedTrialHome();
    } catch (error) {
      const boundedStates = [
        "Review tester readout",
        "Review retest result",
        "Checking follow-up trial state",
        "Follow-up trial state unavailable",
        "Checking verified trial state",
        "Verified trial state unavailable",
        "Verified trial state could not be loaded",
        "Reconciling verified trial state",
        "Checking trial progress",
        "Checking report-back",
        "Report-back unavailable"
      ];
      let observedState = "no bounded Trial Home state";
      for (const label of boundedStates) {
        const candidate = trialHome.getByText(label, { exact: true }).first();
        if (await candidate.isVisible().catch(() => false)) {
          observedState = label;
          break;
        }
      }
      if (stage) stage.value = `${stagePrefix}: unresolved (${observedState})`;
      throw error;
    }
  }
}

async function completeInternalSyntheticSetupInspection(page, stage, prefix) {
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const caseProofView = page.getByRole("group", { name: "CaseProof view", exact: true });
  for (const [index, step] of INTERNAL_SYNTHETIC_SETUP_INSPECTION_STEPS.entries()) {
    stage.value = `${prefix} inspect setup surface ${index + 1}`;
    await waitForVisible(
      trialEntry.getByRole("heading", { name: step.inspectHeading, exact: true })
    );
    await assertSingleTrialHomeAction(trialEntry, step.inspectAction);
    await runNavigationOnlyAction(
      page,
      trialEntry.getByRole("button", { name: step.inspectAction, exact: true }),
      page.getByRole("region", { name: step.targetName, exact: true }),
      `${prefix} ${step.inspectAction}`,
      { expectedPathname: "/caseproof/internal-test" }
    );
    stage.value = `${prefix} return to record setup step ${index + 1}`;
    await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
    await waitForVisible(
      trialEntry.getByRole("heading", { name: step.recordHeading, exact: true })
    );
    await assertSingleTrialHomeAction(trialEntry, "Record this setup step");
    stage.value = `${prefix} record setup step ${index + 1}`;
    await trialEntry.getByRole("button", { name: "Record this setup step", exact: true }).click();
    const nextStep = INTERNAL_SYNTHETIC_SETUP_INSPECTION_STEPS[index + 1];
    stage.value = `${prefix} recorded setup step ${index + 1}`;
    if (nextStep) {
      await waitForVisible(
        trialEntry.getByRole("heading", { name: nextStep.inspectHeading, exact: true })
      );
    } else {
      await waitForVisible(
        trialEntry.getByRole("heading", { name: "Inspect packet intake evidence", exact: true })
      );
    }
  }
}

async function inspectInternalSyntheticReportBackChoice(page, stage, prefix, step, choice) {
  const caseProofView = page.getByRole("group", { name: "CaseProof view", exact: true });
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const reportBack = page.getByRole("region", {
    name: "CaseProof trial report-back checklist",
    exact: true
  });
  const inspectHeadingLocator = trialEntry.getByRole("heading", {
    name: step.inspectHeading,
    exact: true
  });
  const recordHeadingLocator = trialEntry.getByRole("heading", {
    name: step.recordHeading,
    exact: true
  });
  const legacyActionLocator = trialEntry.getByRole("button", {
    name: /^(?:Continue report-back|Review report-back status)$/u
  });
  stage.value = `${prefix} inspect report-back surface ${step.prompt}`;
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  let openedLegacy = false;
  while (Date.now() < deadline) {
    if (await inspectHeadingLocator.isVisible().catch(() => false)) {
      break;
    }
    if (await recordHeadingLocator.isVisible().catch(() => false)) {
      break;
    }
    if (await legacyActionLocator.isVisible().catch(() => false)) {
      openedLegacy = true;
      break;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  if (openedLegacy) {
    await runNavigationOnlyAction(
      page,
      legacyActionLocator,
      reportBack,
      `${prefix} legacy report-back continuation`,
      { expectedPathname: "/caseproof/internal-test" }
    );
    await waitForVisible(reportBack.getByRole("group", { name: step.prompt, exact: true }));
    await reportBack
      .getByRole("group", { name: step.prompt, exact: true })
      .getByRole("radio", { name: choice, exact: true })
      .click();
    return;
  }
  if (await inspectHeadingLocator.isVisible().catch(() => false)) {
    await assertSingleTrialHomeAction(trialEntry, step.inspectAction);
    await runNavigationOnlyAction(
      page,
      trialEntry.getByRole("button", { name: step.inspectAction, exact: true }),
      page.getByRole("region", { name: step.targetName, exact: true }),
      `${prefix} ${step.inspectAction}`,
      { expectedPathname: "/caseproof/internal-test" }
    );
    stage.value = `${prefix} return after inspect report-back ${step.prompt}`;
    await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  }
  const recordDeadline = Date.now() + ACTION_TIMEOUT_MS;
  while (Date.now() < recordDeadline) {
    if (await recordHeadingLocator.isVisible().catch(() => false)) {
      break;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  await waitForVisible(recordHeadingLocator);
  await assertSingleTrialHomeAction(trialEntry, step.recordHeading);
  const promptGroup = reportBack.getByRole("group", { name: step.prompt, exact: true });
  stage.value = `${prefix} answer inspected report-back ${step.prompt}`;
  await runNavigationOnlyAction(
    page,
    trialEntry.getByRole("button", { name: step.recordHeading, exact: true }),
    promptGroup,
    `${prefix} answer ${step.prompt}`,
    { expectedPathname: "/caseproof/internal-test" }
  );
  await (await waitForEnabled(
    promptGroup.getByRole("radio", { name: choice, exact: true })
  )).click();
}

async function completeInternalSyntheticReportBackInspection(page, stage, prefix, choice = "Clear") {
  for (const step of INTERNAL_SYNTHETIC_REPORT_BACK_INSPECTION_STEPS) {
    await inspectInternalSyntheticReportBackChoice(page, stage, prefix, step, choice);
  }
  const reportBack = page.getByRole("region", {
    name: "CaseProof trial report-back checklist",
    exact: true
  });
  stage.value = `${prefix} save inspected report-back`;
  await (await waitForEnabled(
    reportBack.getByRole("button", { name: "Save report-back", exact: true })
  )).click();
  await waitForVisible(reportBack.getByText(/Synthetic report-back choices were saved\./u));
}

async function inspectInternalSyntheticHandoffCheckpoint(page, stage, prefix, nextState) {
  const caseProofView = page.getByRole("group", { name: "CaseProof view", exact: true });
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const inspectHeading =
    nextState === "rehearsal_recorded"
      ? "Inspect the route draft before record"
      : "Inspect the route draft before prepare";
  const recordHeading = nextState === "rehearsal_recorded" ? "Record this rehearsal" : "Prepare this rehearsal";
  const legacyAction = nextState === "rehearsal_recorded"
    ? `Record ${prefix} rehearsal`
    : `Prepare ${prefix} rehearsal`;
  stage.value = `${prefix} inspect handoff surface ${nextState}`;
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  const inspectHeadingLocator = trialEntry.getByRole("heading", { name: inspectHeading, exact: true });
  const recordHeadingLocator = trialEntry.getByRole("heading", { name: recordHeading, exact: true });
  const legacyActionLocator = trialEntry.getByRole("button", { name: legacyAction, exact: true });
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await inspectHeadingLocator.isVisible().catch(() => false)) {
      break;
    }
    if (await recordHeadingLocator.isVisible().catch(() => false)) {
      return recordHeading;
    }
    if (await legacyActionLocator.isVisible().catch(() => false)) {
      return legacyAction;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  await waitForVisible(inspectHeadingLocator);
  await assertSingleTrialHomeAction(trialEntry, "Open route draft");
  await runNavigationOnlyAction(
    page,
    trialEntry.getByRole("button", { name: "Open route draft", exact: true }),
    page.getByRole("region", { name: "CaseProof external exchange drafts section", exact: true }),
    `${prefix} Open route draft`,
    { expectedPathname: "/caseproof/internal-test" }
  );
  stage.value = `${prefix} return after inspect handoff ${nextState}`;
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  await waitForVisible(recordHeadingLocator);
  return recordHeading;
}

async function inspectInternalSyntheticReviewCheckpoint(page, stage, prefix, step) {
  const caseProofView = page.getByRole("group", { name: "CaseProof view", exact: true });
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const diagnosticPrefix = `${prefix} inspect review surface ${step.inspectAction}`;
  stage.value = `${diagnosticPrefix} Trial Home`;
  const trialTab = await waitForVisible(
    caseProofView.getByRole("button", { name: "Trial", exact: true })
  );
  await trialTab.click();
  stage.value = `${diagnosticPrefix} continuation visible`;
  await waitForVisible(
    trialEntry.getByRole("heading", { name: step.inspectHeading, exact: true }),
    CROSS_MODULE_CONVERGENCE_TIMEOUT_MS
  );
  const inspectAction = await assertSingleTrialHomeAction(trialEntry, step.inspectAction);
  await runNavigationOnlyAction(
    page,
    inspectAction,
    page.getByRole("region", { name: step.targetName, exact: true }),
    `${prefix} ${step.inspectAction}`,
    {
      expectedPathname: "/caseproof/internal-test",
      diagnosticStage: stage,
      diagnosticPrefix
    }
  );
  stage.value = `${prefix} return after inspect ${step.inspectAction}`;
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  await waitForVisible(
    trialEntry.getByRole("heading", { name: step.recordHeading, exact: true }),
    CROSS_MODULE_CONVERGENCE_TIMEOUT_MS
  );
}

async function assertSyntheticLabDirectoryProof(page, stage) {
  if (stage) stage.value = "Synthetic Review Lab directory proof";
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const labDirectory = page.getByRole("region", { name: "CaseProof lab directory", exact: true });
  await waitForVisible(labDirectory);
  const rows = labDirectory.locator("tbody tr");
  await waitForVisible(rows.first());
  assert.equal(await rows.count(), 1, "Synthetic staging did not expose exactly one lab-directory entry.");
  const row = rows.first();
  await waitForVisible(row.getByText("Synthetic Review Lab", { exact: true }));
  await waitForVisible(row.getByText("Allowed candidate", { exact: true }));
  await waitForVisible(row.getByText("Not eligible", { exact: true }));
  await waitForVisible(row.getByText("Synthetic", { exact: true }));
  assert.equal(await labDirectory.getByRole("button").count(), 0, "Lab directory exposed an action button.");
  assert.equal(await labDirectory.getByRole("link").count(), 0, "Lab directory exposed an action link.");

  const humanReview = page.getByRole("region", { name: "CaseProof human review proof", exact: true });
  await waitForVisible(humanReview.getByText("Staff review required", { exact: true }));
  await waitForVisible(humanReview.getByText("No exchange action", { exact: true }));

  await page.getByRole("button", { name: "CaseProof", exact: true }).click();
  const caseProofView = page.getByRole("group", { name: "CaseProof view", exact: true });
  const trial = await waitForVisible(
    caseProofView.getByRole("button", { name: "Trial", exact: true })
  );
  if ((await trial.getAttribute("aria-pressed")) !== "true") {
    await trial.click();
  }
  const selectedPacket = page.getByRole("region", {
    name: "Selected synthetic packet detail",
    exact: true
  });
  await waitForVisible(selectedPacket.getByText("Synthetic Review Lab", { exact: true }));
  await waitForVisible(selectedPacket.getByText("Human review only", { exact: true }));
}

async function resetWorkspaceIfPresent(page) {
  const workspace = page.getByLabel("Synthetic workspace runtime");
  await waitForVisible(workspace);
  await waitForVisible(workspace.getByText(/^(?:Ready to create(?: or join)?|Workspace active)$/u));
  const reset = workspace.getByRole("button", { name: "Reset workspace", exact: true });
  if (await reset.isVisible()) {
    await reset.click();
    await waitForVisible(workspace.getByText(/^Ready to create(?: or join)?$/u));
  }
}

function requireSyntheticTrialClaimCode(value, message) {
  if (typeof value !== "string" || !SYNTHETIC_TRIAL_CLAIM_CODE_PATTERN.test(value)) {
    throw new Error(message);
  }
}

async function readSyntheticTrialClaimCode(claimHandoff) {
  const codeValue = claimHandoff.locator(".caseproof-invite-code-value strong");
  const deadline = Date.now() + ACTION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const code = (await codeValue.textContent())?.trim();
    if (typeof code === "string" && SYNTHETIC_TRIAL_CLAIM_CODE_PATTERN.test(code)) return code;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error("Manual claim code was not visible in the owner handoff.");
}

function requireSyntheticTrialHandoff(actual, expectedClaimCode, message) {
  if (
    typeof actual !== "string" ||
    !actual.includes("/caseproof/internal-test") ||
    !actual.includes("separate browser or device") ||
    !actual.includes("distinct operator test user") ||
    !actual.includes('Choose "Join with code".') ||
    !actual.includes("Use synthetic data only") ||
    !actual.includes(expectedClaimCode)
  ) {
    throw new Error(message);
  }
}

async function runPatientJourney(page, stage, audience) {
  stage.value = `${audience} dashboard patient count`;
  await waitForVisible(page.getByRole("heading", { name: "Dashboard", exact: true }));
  const patientWorkspace = page.getByRole("button", { name: "Open synced patients", exact: true });
  await waitForVisible(patientWorkspace.getByText("3", { exact: true }));
  await waitForVisible(patientWorkspace.getByText("From synced CDL cases", { exact: true }));
  await patientWorkspace.click();

  stage.value = `${audience} case-derived patient list`;
  await waitForVisible(page.getByRole("heading", { name: "Patients", exact: true }));
  await waitForVisible(page.getByText("Showing patient rows derived from synced CDL cases because the patient record endpoint is unavailable in this environment.", { exact: true }));
  const patientRow = page.getByRole("row", { name: "Patient row SYNTHETIC, S0000", exact: true });
  await waitForVisible(patientRow);
  await assertNoHorizontalOverflow(page);
  await patientRow.getByRole("button", { name: "Open patient SYNTHETIC, S0000", exact: true }).click();

  stage.value = `${audience} patient detail and linked case`;
  const patientDetail = page.getByRole("region", { name: "Patient detail: SYNTHETIC, S0000", exact: true });
  await waitForVisible(patientDetail);
  await waitForVisible(patientDetail.getByRole("heading", { name: "Linked CDL Cases (1)", exact: true }));
  await waitForVisible(patientDetail.getByText("Synthetic Provider Alpha", { exact: true }));
  await assertNoHorizontalOverflow(page);
  await patientDetail.getByRole("button", { name: "Open case SYN-CASE-101", exact: true }).click();

  stage.value = `${audience} linked patient case detail`;
  await waitForVisible(page.getByRole("heading", { name: "SYNTHETIC, S0000", exact: true }));
  const caseHeader = page.getByText("Crown - Synthetic Provider Alpha - CDL - SYN-CASE-101", { exact: true });
  await waitForVisible(caseHeader);
  await assertNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Patients", exact: true }).click();
  await waitForVisible(page.getByRole("heading", { name: "Patients", exact: true }));
  await waitForVisible(page.getByRole("row", { name: "Patient row SYNTHETIC, S0000", exact: true }));
  assert.equal(await caseHeader.count(), 0, "Linked case detail remained visible after returning to Patients.");
  await assertNoHorizontalOverflow(page);
}

async function captureHorizontalMeasurements(page, surface) {
  const documentMeasurements = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth
  }));
  const surfaceMeasurements = surface
    ? await surface.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const round = (value) => Math.round(value * 100) / 100;
        return {
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          left: round(rect.left),
          right: round(rect.right),
          viewportWidth: document.documentElement.clientWidth
        };
      })
    : null;
  return { document: documentMeasurements, surface: surfaceMeasurements };
}

async function assertNoHorizontalOverflow(page, surface) {
  await page.evaluate(async () => {
    await document.fonts?.ready;
  });

  let previousKey = "";
  let measurements;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await page.evaluate(
      () => new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)))
    );
    measurements = await captureHorizontalMeasurements(page, surface);
    const key = JSON.stringify(measurements);
    if (key === previousKey) break;
    previousKey = key;
  }

  assert.ok(measurements, "CaseProof browser measurements were unavailable.");
  assert.equal(
    measurements.document.scrollWidth <= measurements.document.clientWidth + 1,
    true,
    `CaseProof browser surface overflowed horizontally (${measurements.document.scrollWidth}px scroll, ${measurements.document.clientWidth}px client).`
  );
  if (measurements.surface) {
    assert.equal(
      measurements.surface.scrollWidth <= measurements.surface.clientWidth + 1,
      true,
      `CaseProof content overflowed its surface (${measurements.surface.scrollWidth}px scroll, ${measurements.surface.clientWidth}px client).`
    );
    assert.equal(
      measurements.surface.left >= -1,
      true,
      `CaseProof content escaped the left viewport edge (${measurements.surface.left}px).`
    );
    assert.equal(
      measurements.surface.right <= measurements.surface.viewportWidth + 1,
      true,
      `CaseProof content escaped the right viewport edge (${measurements.surface.right}px of ${measurements.surface.viewportWidth}px).`
    );
  }
}

async function assertCaseProofTrialHome(page, { accessLabel, currentStage }) {
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const homeStatus = trialEntry.getByLabel("CaseProof trial home status", { exact: true });
  const access = homeStatus.getByText("Access", { exact: true }).locator("..");
  await waitForVisible(access.getByText(accessLabel, { exact: true }));
  const dataBoundary = homeStatus.getByText("Data boundary", { exact: true }).locator("..");
  await waitForVisible(dataBoundary.getByText("Synthetic only", { exact: true }));

  const progress = trialEntry.getByRole("list", { name: "CaseProof trial progress", exact: true });
  const stages = progress.getByRole("listitem");
  assert.equal(await stages.count(), TRIAL_HOME_STAGE_LABELS.length, "Trial Home did not expose five fixed stages.");
  for (const [index, label] of TRIAL_HOME_STAGE_LABELS.entries()) {
    const stage = stages.nth(index);
    await waitForVisible(stage.getByText(label, { exact: true }));
    assert.equal(
      await stage.getByText(String(index + 1), { exact: true }).count(),
      1,
      `${label} did not retain its fixed Trial Home position.`
    );
    assert.match(
      (await stage.getAttribute("data-state")) ?? "",
      /^(?:complete|current|blocked|upcoming)$/u,
      `${label} did not expose a bounded Trial Home state.`
    );
  }

  const currentStages = progress.locator('[aria-current="step"]');
  if (currentStage === null) {
    assert.equal(await currentStages.count(), 0, "A completed Trial Home exposed a competing current stage.");
  } else if (currentStage !== undefined) {
    assert.equal(await currentStages.count(), 1, "Trial Home did not expose exactly one current stage.");
    await waitForVisible(currentStages.getByText(currentStage, { exact: true }));
  }
  await assertNoHorizontalOverflow(page, trialEntry);
  return trialEntry;
}

async function assertSingleTrialHomeAction(trialEntry, actionName) {
  const actionRegion = trialEntry.getByLabel("CaseProof trial primary action", { exact: true });
  const action = actionRegion.getByRole("button", { name: actionName, exact: true });
  await waitForVisible(action);
  assert.equal(
    await actionRegion.getByRole("button").count(),
    1,
    `Trial Home exposed a competing action while ${actionName} was authoritative.`
  );
  return action;
}

async function assertTrialHomeStageState(trialEntry, stageLabel, expectedState) {
  const stageIndex = TRIAL_HOME_STAGE_LABELS.indexOf(stageLabel);
  assert.notEqual(stageIndex, -1, `Unknown Trial Home stage ${stageLabel}.`);
  const progress = trialEntry.getByRole("list", { name: "CaseProof trial progress", exact: true });
  const stage = progress.getByRole("listitem").nth(stageIndex);
  await waitForVisible(stage.getByText(stageLabel, { exact: true }));
  await waitForAttribute(stage, "data-state", expectedState);
}

async function openTrialReportBack(page) {
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const reportBackAction = trialEntry.getByRole("button", {
    name: /^(?:Open|Review) Report-Back Checklist$/u
  });
  const openReadout = trialEntry.getByRole("button", {
    name: /^(?:Open|Review) Trial Readout$/u
  });
  await waitForVisible(reportBackAction.or(openReadout).first());
  if ((await reportBackAction.count()) > 0 && (await reportBackAction.first().isVisible())) {
    await reportBackAction.first().click();
  } else {
    await openReadout.first().click();
    const readout = page.getByRole("region", { name: "CaseProof trial readout section", exact: true });
    await (await waitForVisible(
      readout.getByRole("button", { name: "Open Report-Back Checklist", exact: true })
    )).click();
  }
  const reportBack = page.getByRole("region", {
    name: "CaseProof trial report-back checklist",
    exact: true
  });
  await waitForVisible(reportBack.getByRole("heading", { name: "Trial Report-Back Checklist", exact: true }));
  return reportBack;
}

async function assertTrialReportBackWriteLocked(page, { statusLabel, detailText }) {
  const reportBack = await openTrialReportBack(page);
  await waitForVisible(reportBack.getByText(statusLabel, { exact: true }));
  await waitForVisible(reportBack.getByText(detailText, { exact: true }));
  const radios = reportBack.getByRole("radio");
  assert.equal(await radios.count(), 15, "Trial report-back did not render exactly five fixed three-choice prompts.");
  for (let index = 0; index < 15; index += 1) {
    assert.equal(await radios.nth(index).isDisabled(), true, `Trial report-back choice ${index + 1} was enabled.`);
  }
  assert.equal(
    await reportBack.getByRole("button", { name: "Save report-back", exact: true }).isDisabled(),
    true,
    "Trial report-back save was enabled."
  );
  await assertNoHorizontalOverflow(page, reportBack);
}

async function assertSyntheticWorkspaceTrialReadout(
  page,
  { recordedCheckpoints, fullyRecordedPackets, packetCheckpoints, selectedPacketLabel }
) {
  const readout = page.getByRole("region", { name: "Synthetic workspace Trial Readout", exact: true });
  await waitForVisible(readout);
  await waitForVisible(readout.getByText(`${recordedCheckpoints} of 15 recorded`, { exact: true }));

  const totals = readout.getByLabel("Workspace Trial Readout totals", { exact: true });
  await waitForVisible(totals.getByText(`${fullyRecordedPackets} of 3`, { exact: true }));
  for (const [label, value] of [
    ["Needs information", "1"],
    ["Ready for review", "1"],
    ["Reference complete", "1"]
  ]) {
    await waitForVisible(
      totals.getByText(label, { exact: true }).locator("..").getByText(value, { exact: true })
    );
  }

  const packetList = readout.getByRole("list", { name: "Workspace Trial Readout packets", exact: true });
  const packetItems = packetList.getByRole("listitem");
  assert.equal(
    await packetItems.count(),
    3,
    "Synthetic workspace Trial Readout did not expose exactly three canonical packet listitems."
  );
  const packets = [
    ["SYN-TRIAL-001", "Demo crown readiness review", "Needs information"],
    ["SYN-TRIAL-002", "Demo bridge route review", "Ready for review"],
    ["SYN-TRIAL-003", "Completed demo reference", "Reference complete"]
  ];
  for (const [packetLabel, summaryLabel, readinessLabel] of packets) {
    const packet = packetItems.filter({ hasText: packetLabel });
    assert.equal(
      await packet.count(),
      1,
      `${packetLabel} did not resolve to exactly one workspace Trial Readout row.`
    );
    await waitForVisible(packet.getByText(summaryLabel, { exact: true }));
    await waitForVisible(packet.getByText(readinessLabel, { exact: true }));
    await waitForVisible(packet.getByText(`${packetCheckpoints[packetLabel]} of 5 recorded`, { exact: true }));
    const selected = packetLabel === selectedPacketLabel;
    assert.equal(
      await packet.getAttribute("aria-current"),
      selected ? "true" : null,
      `${packetLabel} selected packet semantics were incorrect.`
    );
    assert.equal(
      await packet
        .getByRole("button", { name: `${selected ? "Selected" : "Inspect"} ${packetLabel}`, exact: true })
        .getAttribute("aria-pressed"),
      selected ? "true" : "false",
      `${packetLabel} packet control semantics were incorrect.`
    );
  }

  const nextAction = readout.getByText("Next safe action", { exact: true }).locator("..").locator("..");
  await waitForVisible(nextAction.getByText("SYN-TRIAL-001 | Intake", { exact: true }));
  await waitForVisible(
    nextAction.getByRole("button", { name: "Continue SYN-TRIAL-001", exact: true })
  );
  await assertNoHorizontalOverflow(page);
}

async function runOperatorJourney(page, stage) {
  let workspaceActive = false;
  let preserveWorkspaceForViewer = false;
  let createdWorkspaceId = null;
  try {
    stage.value = "operator sign-in";
    await signIn(page, "operator");
    await runPatientJourney(page, stage, "operator");
    stage.value = "operator CaseProof readiness";
    await openCaseProof(page, stage);
    await assertNoHorizontalOverflow(page);
    const caseProofView = page.getByRole("group", { name: "CaseProof view" });
    stage.value = "focused Trial view";
    await waitForAttribute(
      caseProofView.getByRole("button", { name: "Trial", exact: true }).last(),
      "aria-pressed",
      "true"
    );
    await assertCaseProofTrialHome(page, {
      accessLabel: /^(?:Workspace manager|Workspace owner)$/u,
      currentStage: "Invite / Join"
    });
    stage.value = "hidden Reference catalogue";
    assert.equal(
      await page.getByRole("region", { name: "CaseProof module sections" }).isVisible(),
      false,
      "The reference catalogue was visible in the default Trial view."
    );
    const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
    await caseProofView.getByRole("button", { name: "Reference", exact: true }).click();
    await assertCaseProofReferenceReadiness(page, stage);

    stage.value = "operator workspace creation";
    await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
    const workspace = page.getByLabel("Synthetic workspace runtime");
    stage.value = "operator workspace preflight reset";
    await resetWorkspaceIfPresent(page);
    stage.value = "operator workspace create action visibility";
    await waitForVisible(
      trialEntry.getByRole("heading", { name: "Create your synthetic trial workspace", exact: true })
    );
    assert.equal(
      await workspace.getByRole("button", { name: "Create synthetic workspace", exact: true }).count(),
      0,
      "The workspace detail duplicated the authoritative Trial create action."
    );
    const workspacePath = trialEntry.getByRole("group", { name: "Trial workspace path", exact: true });
    stage.value = "operator workspace path visibility";
    await waitForVisible(workspacePath);
    assert.equal(
      await workspacePath.getByRole("button", { name: "Create workspace", exact: true }).getAttribute("aria-pressed"),
      "true",
      "The owner Trial front door did not default to workspace creation."
    );
    assert.equal(
      await trialEntry.getByRole("group", { name: "Join synthetic trial code", exact: true }).count(),
      0,
      "The manual claim form was visible before the owner selected the join path."
    );
    const create = trialEntry.getByRole("button", { name: "Create synthetic workspace", exact: true });
    stage.value = "operator workspace create request";
    let workspaceCreateRequestSeen = false;
    const observeWorkspaceCreateRequest = (request) => {
      const url = new URL(request.url());
      if (
        request.method() === "POST" &&
        url.pathname === "/v1/caseproof/synthetic-trial-workspace"
      ) {
        workspaceCreateRequestSeen = true;
        stage.value = "operator workspace create request observed";
      }
    };
    page.on("request", observeWorkspaceCreateRequest);
    const createWorkspaceResponsePromise = page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === "POST" &&
          url.pathname === "/v1/caseproof/synthetic-trial-workspace"
        );
      },
      { timeout: ACTION_TIMEOUT_MS / 2 }
    );
    await (await waitForEnabled(create)).click();
    stage.value = "operator workspace create response";
    let createWorkspaceResponse;
    try {
      createWorkspaceResponse = await createWorkspaceResponsePromise;
    } catch {
      stage.value = workspaceCreateRequestSeen
        ? "operator workspace create response absent"
        : "operator workspace create request absent";
      throw new Error("browser checkpoint timed out");
    } finally {
      page.off("request", observeWorkspaceCreateRequest);
    }
    assert.equal(createWorkspaceResponse.status(), 201, "Synthetic workspace creation did not return Created.");
    stage.value = "operator workspace create body";
    const createWorkspacePayload = await createWorkspaceResponse.json();
    stage.value = "operator workspace create payload";
    createdWorkspaceId = createWorkspacePayload?.workspace?.workspaceId;
    assert.match(
      createdWorkspaceId,
      SYNTHETIC_TRIAL_WORKSPACE_ID_PATTERN,
      "Synthetic workspace creation did not return one workspace UUID."
    );
    workspaceActive = true;
    await page.waitForTimeout(250);
    const workspaceHomeHeading = await trialEntry.getByRole("heading", { level: 2 }).textContent();
    stage.value = workspaceHomeHeading === "Continue Getting Started"
      ? "operator workspace Trial Home state"
      : workspaceHomeHeading === "Create your synthetic trial workspace"
        ? "operator workspace Trial Home remained empty"
        : "operator workspace Trial Home state unknown";
    await assertCaseProofTrialHome(page, {
      accessLabel: "Workspace owner",
      currentStage: "Setup"
    });
    await assertSyntheticLabDirectoryProof(page, stage);
    stage.value = "operator onboarding continuation";
    await waitForVisible(
      trialEntry.getByRole("heading", { name: "Continue Getting Started", exact: true })
    );
    const continueOnboarding = trialEntry.getByRole("button", { name: "Continue onboarding", exact: true });
    const gettingStarted = page.getByRole("region", {
      name: "CaseProof getting started checklist",
      exact: true
    });
    await runNavigationOnlyAction(
      page,
      continueOnboarding,
      gettingStarted,
      "Continue onboarding",
      { expectedPathname: "/caseproof/trial" }
    );
    await waitForVisible(gettingStarted.getByRole("heading", { name: "Getting Started", exact: true }));
    await waitForVisible(
      page.getByLabel("Synthetic workspace onboarding progress").getByText("0 of 4 complete", { exact: true })
    );
    assert.equal(
      await caseProofView.getByRole("button", { name: "Trial", exact: true }).getAttribute("aria-pressed"),
      "true",
      "Continue onboarding did not remain in the focused Trial view."
    );
    await assertCaseProofTrialHome(page, {
      accessLabel: "Workspace owner",
      currentStage: "Setup"
    });
    await caseProofView.getByRole("button", { name: "Reference", exact: true }).click();
    await assertCaseProofReferenceReadiness(page, stage);
    await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
    const resumedTrialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
    await waitForVisible(
      resumedTrialEntry.getByRole("heading", { name: "Continue Getting Started", exact: true })
    );
    const resumedGettingStarted = page.getByRole("region", {
      name: "CaseProof getting started checklist",
      exact: true
    });
    await runNavigationOnlyAction(
      page,
      resumedTrialEntry.getByRole("button", { name: "Continue onboarding", exact: true }),
      resumedGettingStarted,
      "Continue onboarding after Reference",
      { expectedPathname: "/caseproof/trial" }
    );
    await waitForVisible(page.getByLabel("Synthetic workspace onboarding progress").getByText("0 of 4 complete", { exact: true }));
    stage.value = "operator account-scoped case summaries";
    const caseSummaries = page.getByRole("region", { name: "Workspace case summaries", exact: true });
    await waitForVisible(caseSummaries.getByText("3 isolated summaries", { exact: true }));
    stage.value = "operator actor-scoped packet inbox";
    const scopedInbox = page.getByLabel("Synthetic demo packet inbox", { exact: true });
    await waitForVisible(scopedInbox.getByText("Current workspace", { exact: true }));
    await waitForVisible(scopedInbox.getByText("Demo crown readiness review", { exact: true }));
    await waitForVisible(scopedInbox.getByText("Demo bridge route review", { exact: true }));
    await waitForVisible(scopedInbox.getByText("Completed demo reference", { exact: true }));
    stage.value = "operator packet review initial progress";
    await waitForVisible(scopedInbox.getByText(/0 of 5 recorded/u).first());
    await scopedInbox.getByRole("button", { name: "Open SYN-TRIAL-002", exact: true }).click();
    const selectedSummary = page.getByRole("region", { name: "Selected synthetic packet detail", exact: true });
    await waitForVisible(selectedSummary.getByRole("heading", { name: "Demo bridge route review", exact: true }));
    await waitForVisible(selectedSummary.getByText("Ready for review", { exact: true }).first());
    await waitForVisible(selectedSummary.getByText("Synthetic Review Lab", { exact: true }));
    await waitForVisible(selectedSummary.getByText("Human review only", { exact: true }));
    await assertNoHorizontalOverflow(page);

    stage.value = "selected actor-scoped packet evidence drill-in";
    await selectedSummary.getByRole("button", { name: "Review packet evidence", exact: true }).click();
    const casePackets = page.getByRole("region", { name: "CaseProof case packets section", exact: true });
    await waitForVisible(casePackets.getByRole("heading", { name: "Case Packets", exact: true }));
    assert.equal(await casePackets.evaluate((element) => element === document.activeElement), true);
    await waitForVisible(casePackets.getByText("SYN-TRIAL-002", { exact: true }).first());
    await waitForVisible(casePackets.getByText("Bridge", { exact: true }));
    await waitForVisible(casePackets.getByText("Routine", { exact: true }));
    await waitForVisible(casePackets.getByText("Synthetic Review Lab", { exact: true }));
    await waitForVisible(casePackets.getByText("Human review only", { exact: true }));
    assert.equal(
      await page.locator('[aria-label="CaseProof missing info section"]').isVisible(),
      false,
      "Packet evidence drill-in also exposed the legacy missing-info catalogue."
    );
    assert.equal(
      await page.locator('[aria-label="CaseProof external exchange drafts section"]').isVisible(),
      false,
      "Packet evidence drill-in also exposed the legacy exchange-draft catalogue."
    );
    await assertNoHorizontalOverflow(page);

    stage.value = "persisted packet review launch";
    await page.getByRole("button", { name: "Prepare entry preview", exact: true }).click();
    await page.getByRole("button", { name: "Begin guided review", exact: true }).click();
    assert.equal(
      await caseProofView.getByRole("button", { name: "Trial", exact: true }).getAttribute("aria-pressed"),
      "true",
      "Starting a guided demo did not restore the focused Trial view."
    );
    const initialGuidedReview = page.getByRole("region", { name: "Guided synthetic packet review" });
    await waitForVisible(initialGuidedReview);
    await waitForVisible(initialGuidedReview.getByText(/Step 1 of 5 \| 0 of 5 recorded/u));
    const intakeCheckpoint = initialGuidedReview.getByRole("checkbox", {
      name: "Record intake as reviewed",
      exact: true
    });
    await waitForEnabled(intakeCheckpoint);
    await intakeCheckpoint.click();
    await waitForVisible(initialGuidedReview.getByText(/Step 1 of 5 \| 1 of 5 recorded/u));
    stage.value = "persisted packet review step two";
    await initialGuidedReview.getByRole("button", { name: "Next step", exact: true }).click();
    await waitForVisible(initialGuidedReview.getByText(/Step 2 of 5 \| 1 of 5 recorded/u));

    stage.value = "first onboarding control";
    await runNavigationOnlyAction(
      page,
      trialEntry.getByRole("button", { name: "Continue onboarding", exact: true }),
      gettingStarted,
      "Continue onboarding during packet review",
      { expectedPathname: "/caseproof/trial" }
    );
    const onboarding = page.getByLabel("Synthetic workspace onboarding progress");
    const firstOnboardingStep = onboarding.getByRole("checkbox", { name: ONBOARDING_LABELS[0], exact: true });
    await waitForVisible(firstOnboardingStep);
    await waitForEnabled(firstOnboardingStep);
    if (!(await firstOnboardingStep.isChecked())) await firstOnboardingStep.click();
    stage.value = "first onboarding persisted state";
    await waitForVisible(onboarding.getByText("1 of 4 complete", { exact: true }));

    stage.value = "onboarding and guided demo reload";
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await openCaseProof(page, stage);
    await page
      .getByRole("group", { name: "CaseProof view" })
      .getByRole("button", { name: "Reference", exact: true })
      .click();
    await assertCaseProofReferenceReadiness(page, stage);
    await page
      .getByRole("group", { name: "CaseProof view" })
      .getByRole("button", { name: "Trial", exact: true })
      .click();
    await runNavigationOnlyAction(
      page,
      page
        .getByRole("region", { name: "CaseProof Trial Home", exact: true })
        .getByRole("button", { name: "Continue onboarding", exact: true }),
      page.getByRole("region", { name: "CaseProof getting started checklist", exact: true }),
      "Restore onboarding after reload",
      { expectedPathname: "/caseproof/trial" }
    );
    await waitForVisible(page.getByRole("region", { name: "Workspace case summaries", exact: true }).getByText(
      "3 isolated summaries",
      { exact: true }
    ));
    const reloadedScopedInbox = page.getByLabel("Synthetic demo packet inbox", { exact: true });
    await waitForVisible(reloadedScopedInbox.getByText("Current workspace", { exact: true }));
    await waitForVisible(reloadedScopedInbox.getByText("Demo crown readiness review", { exact: true }));
    await waitForVisible(reloadedScopedInbox.getByText("Demo bridge route review", { exact: true }));
    await waitForVisible(reloadedScopedInbox.getByText("Completed demo reference", { exact: true }));
    const reloadedOnboarding = page.getByLabel("Synthetic workspace onboarding progress");
    await waitForVisible(reloadedOnboarding.getByText("1 of 4 complete", { exact: true }));
    assert.equal(
      await reloadedOnboarding.getByRole("checkbox", { name: ONBOARDING_LABELS[0], exact: true }).isChecked(),
      true,
      "Saved onboarding progress was not restored after reload."
    );
    const restoredFirstStep = reloadedOnboarding.getByRole("checkbox", {
      name: ONBOARDING_LABELS[0],
      exact: true
    });
    await restoredFirstStep.click();
    await waitForVisible(reloadedOnboarding.getByText("0 of 4 complete", { exact: true }));
    await waitForEnabled(restoredFirstStep);
    await restoredFirstStep.click();
    await waitForVisible(reloadedOnboarding.getByText("1 of 4 complete", { exact: true }));
    assert.equal(await page.getByRole("button", { name: "Continue saved demo", exact: true }).count(), 0);
    await reloadedScopedInbox.getByRole("button", { name: "Open SYN-TRIAL-002", exact: true }).click();
    await waitForVisible(reloadedScopedInbox.getByText(/1 of 5 recorded/u));
    const reloadedSelectedSummary = page.getByRole("region", {
      name: "Selected synthetic packet detail",
      exact: true
    });
    await waitForVisible(
      reloadedSelectedSummary.getByRole("heading", { name: "Demo bridge route review", exact: true })
    );
    await waitForVisible(reloadedSelectedSummary.getByText("Bridge", { exact: true }));
    await waitForVisible(reloadedSelectedSummary.getByText("Routine", { exact: true }));
    await waitForVisible(reloadedSelectedSummary.getByText("Ready for review", { exact: true }).first());
    await page.getByRole("button", { name: "Prepare entry preview", exact: true }).click();
    await (await waitForVisible(
      page.getByRole("button", { name: "Continue saved review", exact: true })
    )).click();
    const reloadedGuidedReview = page.getByRole("region", {
      name: "Guided synthetic packet review",
      exact: true
    });
    await waitForVisible(reloadedGuidedReview.getByText(/Step 2 of 5 \| 1 of 5 recorded/u));
    const evidenceCheckpoint = reloadedGuidedReview.getByRole("checkbox", {
      name: "Record packet evidence as reviewed",
      exact: true
    });
    await waitForEnabled(evidenceCheckpoint);
    await evidenceCheckpoint.click();
    await waitForVisible(reloadedGuidedReview.getByText(/Step 2 of 5 \| 2 of 5 recorded/u));

    const remainingPacketCheckpoints = [
      "Missing information",
      "Route draft",
      "Human review"
    ];
    for (let step = 3; step <= 5; step += 1) {
      await reloadedGuidedReview.getByRole("button", { name: "Next step", exact: true }).click();
      await waitForVisible(
        reloadedGuidedReview.getByText(new RegExp(`Step ${step} of 5 \\| ${step - 1} of 5 recorded`, "u"))
      );
      const checkpoint = reloadedGuidedReview.getByRole("checkbox", {
        name: `Record ${remainingPacketCheckpoints[step - 3].toLowerCase()} as reviewed`,
        exact: true
      });
      await waitForEnabled(checkpoint);
      await checkpoint.click();
      await waitForVisible(
        reloadedGuidedReview.getByText(new RegExp(`Step ${step} of 5 \\| ${step} of 5 recorded`, "u"))
      );
    }
    await waitForVisible(page.getByText("Final guided checkpoint reached", { exact: true }));
    const terminalReadout = page.getByRole("region", { name: "Synthetic trial terminal readout" });
    await waitForVisible(terminalReadout.getByRole("heading", { name: "Synthetic Trial Readout", exact: true }));
    await waitForVisible(terminalReadout.getByText("Demo bridge route review", { exact: true }));
    await waitForVisible(terminalReadout.getByText("Bridge", { exact: true }));
    await waitForVisible(terminalReadout.getByText("Routine", { exact: true }));
    await waitForVisible(terminalReadout.getByText("Ready for review", { exact: true }).first());
    await waitForVisible(terminalReadout.getByText("5 of 5 recorded", { exact: true }));
    const reviewQueue = page.getByRole("region", {
      name: "Synthetic workspace packet review progress",
      exact: true
    });
    stage.value = "workspace review queue continuation";
    await waitForVisible(reviewQueue.getByText("5 of 15 recorded", { exact: true }));
    await waitForVisible(reviewQueue.getByText("1 of 3 fully reviewed", { exact: true }));
    await reviewQueue.getByRole("button", { name: "Continue SYN-TRIAL-001", exact: true }).click();
    await waitForVisible(reloadedGuidedReview.getByText(/Step 1 of 5 \| 0 of 5 recorded/u));
    assert.equal(
      await reloadedGuidedReview
        .getByRole("button", { name: "Open guided step 1: Intake", exact: true })
        .getAttribute("aria-pressed"),
      "true",
      "Workspace review queue did not open SYN-TRIAL-001 at guided step 1."
    );
    await waitForVisible(
      page
        .getByRole("region", { name: "Selected synthetic packet detail", exact: true })
        .getByRole("heading", { name: "Demo crown readiness review", exact: true })
    );

    stage.value = "restored packet2 terminal readout";
    await reloadedScopedInbox.getByRole("button", { name: "Open SYN-TRIAL-002", exact: true }).click();
    await waitForVisible(
      reloadedSelectedSummary.getByRole("heading", { name: "Demo bridge route review", exact: true })
    );
    await page.getByRole("button", { name: "Prepare entry preview", exact: true }).click();
    await (await waitForVisible(
      page.getByRole("button", { name: "Review recorded checkpoints", exact: true })
    )).click();
    await waitForVisible(reloadedGuidedReview.getByText(/Step 5 of 5 \| 5 of 5 recorded/u));
    await assertNoHorizontalOverflow(page);
    stage.value = "trial readout navigation";
    await page.getByRole("button", { name: "Open reference readout", exact: true }).click();
    await waitForVisible(page.getByRole("heading", { name: "Trial Readout", exact: true }));
    await assertSyntheticWorkspaceTrialReadout(page, {
      recordedCheckpoints: 5,
      fullyRecordedPackets: 1,
      packetCheckpoints: {
        "SYN-TRIAL-001": 0,
        "SYN-TRIAL-002": 5,
        "SYN-TRIAL-003": 0
      },
      selectedPacketLabel: "SYN-TRIAL-002"
    });
    stage.value = "filtered workspace Trial Readout packet drilldown";
    const packetFilters = page.getByRole("group", { name: "Synthetic packet filters", exact: true });
    stage.value = "filtered workspace Trial Readout filter selection";
    await packetFilters.getByRole("button", { name: "Needs info 1", exact: true }).click();
    const workspaceReadout = page.getByRole("region", {
      name: "Synthetic workspace Trial Readout",
      exact: true
    });
    stage.value = "filtered workspace Trial Readout packet selection";
    await workspaceReadout
      .getByRole("button", { name: "Inspect SYN-TRIAL-002", exact: true })
      .click();
    const casePacketsSection = page.getByRole("region", {
      name: "CaseProof case packets section",
      exact: true
    });
    stage.value = "filtered workspace Trial Readout packet section";
    await waitForVisible(casePacketsSection);
    stage.value = "filtered workspace Trial Readout packet focus";
    try {
      await page.waitForFunction(
        () => document.activeElement?.getAttribute("aria-label") === "CaseProof case packets section",
        undefined,
        { timeout: ACTION_TIMEOUT_MS }
      );
    } catch (error) {
      const focusClass = await page.evaluate(() => {
        const activeElement = document.activeElement;
        if (activeElement === document.body) return "body";
        if (activeElement?.closest('[aria-label="Guided synthetic packet review"]')) return "guided_review";
        if (activeElement?.tagName === "BUTTON") return "button";
        return "other";
      });
      stage.value = `filtered workspace Trial Readout packet focus (${focusClass})`;
      throw error;
    }
    stage.value = "filtered workspace Trial Readout restored packet filter";
    assert.equal(
      await packetFilters.getByRole("button", { name: "All 3", exact: true }).getAttribute("aria-pressed"),
      "true",
      "Workspace readout drill-down did not restore the complete packet inbox."
    );
    stage.value = "filtered workspace Trial Readout selected packet detail";
    const selectedPacketDetail = page.getByRole("region", {
      name: "Selected synthetic packet detail",
      exact: true
    });
    try {
      await waitForVisible(
        selectedPacketDetail.getByRole("heading", { name: "Demo bridge route review", exact: true })
      );
    } catch (error) {
      const headingText = await selectedPacketDetail.getByRole("heading").textContent().catch(() => null);
      const selectionClass =
        headingText === "Demo crown readiness review"
          ? "packet_001"
          : headingText === "Demo bridge route review"
            ? "packet_002"
            : headingText === "Completed demo reference"
              ? "packet_003"
              : headingText === null
                ? "missing"
                : "other";
      stage.value = `filtered workspace Trial Readout selected packet detail (${selectionClass})`;
      throw error;
    }

    await runNavigationOnlyAction(
      page,
      page
        .getByRole("region", { name: "CaseProof Trial Home", exact: true })
        .getByRole("button", { name: "Continue onboarding", exact: true }),
      page.getByRole("region", { name: "CaseProof getting started checklist", exact: true }),
      "Continue remaining onboarding",
      { expectedPathname: "/caseproof/trial" }
    );
    for (const [index, label] of ONBOARDING_LABELS.slice(1).entries()) {
      const checkbox = reloadedOnboarding.getByRole("checkbox", { name: label, exact: true });
      stage.value = `remaining onboarding checkpoint ${index + 2} visible`;
      await waitForVisible(checkbox);
      stage.value = `remaining onboarding checkpoint ${index + 2} enabled`;
      await waitForEnabled(checkbox);
      if (!(await checkbox.isChecked())) await checkbox.click();
      stage.value = `remaining onboarding checkpoint ${index + 2} saved`;
      await waitForVisible(page.getByText(/Onboarding completion was saved\./u));
    }
    await waitForVisible(reloadedOnboarding.getByText("4 of 4 complete", { exact: true }));
    stage.value = "workspace review queue continuation";
    await waitForVisible(reviewQueue.getByText("5 of 15 recorded", { exact: true }));
    await waitForVisible(reviewQueue.getByText("1 of 3 fully reviewed", { exact: true }));
    const onboardingHandoff = page.getByRole("region", {
      name: "Onboarding to packet review handoff",
      exact: true
    });
    await waitForVisible(onboardingHandoff);
    await waitForVisible(onboardingHandoff.getByText("SYN-TRIAL-001 | Intake", { exact: true }));
    const continuePacketReview = trialEntry.getByRole("button", { name: "Continue packet review", exact: true });
    const guidedReviewHeading = reloadedGuidedReview.getByRole("heading", {
      name: "Confirm the synthetic clinic, lab, case type, and intake stage.",
      exact: true
    });
    await runNavigationOnlyAction(
      page,
      continuePacketReview,
      guidedReviewHeading,
      "Continue packet review",
      { expectedPathname: "/caseproof/trial" }
    );
    await waitForVisible(reloadedGuidedReview.getByText(/Step 1 of 5 \| 0 of 5 recorded/u));
    assert.equal(
      await reloadedGuidedReview
        .getByRole("button", { name: "Open guided step 1: Intake", exact: true })
        .getAttribute("aria-pressed"),
      "true",
      "Completed runtime continuation did not open SYN-TRIAL-001 at guided step 1."
    );
    await waitForVisible(
      page
        .getByRole("region", { name: "Selected synthetic packet detail", exact: true })
        .getByRole("heading", { name: "Demo crown readiness review", exact: true })
    );
    stage.value = "complete remaining actor-scoped packet reviews";
    await recordAllSelectedPacketCheckpoints(page, stage, "SYN-TRIAL-001");
    await waitForVisible(reviewQueue.getByText("10 of 15 recorded", { exact: true }));
    await waitForVisible(reviewQueue.getByText("2 of 3 fully reviewed", { exact: true }));
    await reviewQueue.getByRole("button", { name: "Continue SYN-TRIAL-003", exact: true }).click();
    await recordAllSelectedPacketCheckpoints(page, stage, "SYN-TRIAL-003");
    await waitForVisible(reviewQueue.getByText("15 of 15 recorded", { exact: true }));
    await waitForVisible(reviewQueue.getByText("3 of 3 fully reviewed", { exact: true }));
    stage.value = "report-back remains locked after review and before handoff rehearsal";
    const trialHomeBeforeHandoff = page.getByRole("region", {
      name: "CaseProof Trial Home",
      exact: true
    });
    assert.equal(
      await trialHomeBeforeHandoff.getByRole("button", { name: /Report-Back/u }).count(),
      0,
      "Report-Back became reachable before all three handoff rehearsals were recorded."
    );
    await page
      .getByRole("group", { name: "CaseProof view", exact: true })
      .getByRole("button", { name: "Trial", exact: true })
      .click();
    stage.value = "owner records exact three-packet manual-handoff rehearsal";
    const ownerHandoffMutations = await recordAllSyntheticManualHandoffRehearsals(page, stage, {
      followUpPacketLabel: "SYN-TRIAL-002",
      viewportLabel: "desktop"
    });
    assert.deepEqual(
      ownerHandoffMutations.map((signature) =>
        ALLOWED_HANDOFF_REHEARSAL_MUTATION_PATTERN.test(signature)
          ? "PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId"
          : signature
      ),
      Array(6).fill("PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId"),
      "Owner handoff rehearsal used an unexpected mutation route or count."
    );
    stage.value = "runtime continuation to fixed-choice trial report-back";
    const reportBack = page.getByRole("region", {
      name: "CaseProof trial report-back checklist",
      exact: true
    });
    const reportBackContinuation = trialEntry.getByRole("button", {
      name: /^(?:Continue report-back|Review report-back status)$/u
    });
    stage.value = "runtime continuation action to fixed-choice trial report-back";
    await waitForEnabled(reportBackContinuation);
    stage.value = "runtime continuation navigation to fixed-choice trial report-back";
    await runNavigationOnlyAction(
      page,
      reportBackContinuation,
      reportBack,
      "Report-back continuation",
      { expectedPathname: "/caseproof/trial" }
    );
    stage.value = "runtime continuation content at fixed-choice trial report-back";
    try {
      await waitForVisible(reportBack.getByText("0 of 5 answered", { exact: true }));
    } catch (error) {
      const contentClass = (await reportBack.getByText("Loading", { exact: true }).count()) > 0
        ? "loading"
        : (await reportBack.getByText("Unavailable", { exact: true }).count()) > 0
          ? "unavailable"
          : (await reportBack.getByText(/of 3 rehearsals recorded/u).count()) > 0
            ? "handoff_locked"
            : "other";
      stage.value = `runtime continuation content at fixed-choice trial report-back (${contentClass})`;
      throw error;
    }
    const reportBackChoices = [
      ["Synthetic workflow entry", "Needs follow-up"],
      ["Packet evidence", "Needs follow-up"],
      ["Missing-information cue", "Needs follow-up"],
      ["Route and owner posture", "Needs follow-up"],
      ["Trial readout", "Needs follow-up"]
    ];
    for (const [prompt, choice] of reportBackChoices) {
      await reportBack
        .getByRole("group", { name: prompt, exact: true })
        .getByRole("radio", { name: choice, exact: true })
        .click();
    }
    await waitForVisible(reportBack.getByText("Complete", { exact: true }));
    await waitForVisible(
      reportBack.getByText("What needs follow-up about the synthetic workflow entry?", { exact: true })
    );
    const saveReportBack = reportBack.getByRole("button", { name: "Save report-back", exact: true });
    stage.value = "save fixed-choice trial report-back";
    await (await waitForEnabled(saveReportBack)).click();
    stage.value = "saved fixed-choice trial report-back feedback";
    await waitForVisible(reportBack.getByText(/Synthetic report-back choices were saved\./u));
    stage.value = "saved fixed-choice trial report-back focus";
    await waitForFocused(saveReportBack);
    await assertNoHorizontalOverflow(page);

    stage.value = "persisted trial report-back reload";
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await openCaseProof(page, stage);
    const reloadedReportBack = await openTrialReportBack(page);
    await waitForVisible(reloadedReportBack.getByText("Complete", { exact: true }));
    for (const [prompt, choice] of reportBackChoices) {
      assert.equal(
        await reloadedReportBack
          .getByRole("group", { name: prompt, exact: true })
          .getByRole("radio", { name: choice, exact: true })
          .isChecked(),
        true,
        `${prompt} report-back choice was not restored after reload.`
      );
    }
    await waitForVisible(
      reloadedReportBack.getByText("What needs follow-up about the synthetic workflow entry?", { exact: true })
    );
    stage.value = "persisted trial report-back synthesis";
    await page
      .getByRole("region", { name: "CaseProof Trial Home", exact: true })
      .getByRole("button", { name: "Review Trial Readout", exact: true })
      .click();
    const reportBackSynthesis = page.getByRole("region", {
      name: "Saved trial report-back synthesis",
      exact: true
    });
    await waitForVisible(reportBackSynthesis.getByText("5 need follow-up", { exact: true }));
    const synthesisTotals = reportBackSynthesis.getByLabel("Saved report-back totals", { exact: true });
    for (const [label, value] of [
      ["Answered", "5 of 5"],
      ["Clear", "0"],
      ["Needs follow-up", "5"],
      ["Unanswered", "0"]
    ]) {
      await waitForVisible(
        synthesisTotals.getByText(label, { exact: true }).locator("..").getByText(value, { exact: true })
      );
    }
    const synthesisCategories = reportBackSynthesis.getByRole("list", {
      name: "Saved report-back categories",
      exact: true
    });
    assert.equal(await synthesisCategories.getByRole("listitem").count(), 5);
    assert.equal(
      await synthesisCategories.getByText("Needs follow-up", { exact: true }).count(),
      5,
      "Saved report-back synthesis did not show all five follow-up categories."
    );
    await waitForVisible(
      reportBackSynthesis.getByText("What needs follow-up about the synthetic workflow entry?", { exact: true })
    );
    const followUpWorklist = reportBackSynthesis.getByRole("region", {
      name: "Saved trial follow-up worklist",
      exact: true
    });
    await waitForVisible(followUpWorklist.getByText("5 open items", { exact: true }));
    assert.equal(
      await followUpWorklist.getByRole("list", { name: "Saved trial follow-up items", exact: true }).getByRole("listitem").count(),
      5,
      "Saved report-back did not produce the exact five bounded follow-up items."
    );
    const synthesisContinuation = reportBackSynthesis.getByRole("button", {
      name: "Open Trial Readiness Questions",
      exact: true
    });
    assert.equal(
      await synthesisContinuation.count(),
      0,
      "Open saved follow-up items left the trial-readiness continuation available."
    );
    const desktopViewport = page.viewportSize();
    assert.ok(desktopViewport, "Browser viewport was unavailable before narrow synthesis proof.");
    const trialReadoutSection = page.getByRole("region", {
      name: "CaseProof trial readout section",
      exact: true
    });

    stage.value = "resolve exact saved workflow follow-up from desktop evidence";
    const workflowTarget = page.getByRole("region", {
      name: "CaseProof synthetic trial workbench",
      exact: true
    });
    await runNavigationOnlyAction(
      page,
      followUpWorklist.getByRole("button", {
        name: "Review workflow entry",
        exact: true
      }),
      workflowTarget,
      "Review saved workflow follow-up",
      {
        allowedSessionStorageKey: SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY,
        expectedPathname: "/caseproof/trial"
      }
    );
    const workflowRecovery = page.getByRole("region", {
      name: "Resolve saved trial follow-up",
      exact: true
    });
    await waitForVisible(
      workflowRecovery.getByRole("heading", {
        name: "Review Synthetic workflow entry",
        exact: true
      })
    );
    await assertNoHorizontalOverflow(page, workflowRecovery);
    await workflowRecovery.getByRole("button", { name: "Update saved choice", exact: true }).click();
    const workflowPrompt = reloadedReportBack.getByRole("group", {
      name: "Synthetic workflow entry",
      exact: true
    });
    await waitForFocused(workflowPrompt);
    await waitForVisible(
      workflowPrompt.getByText(/Saved follow-up selected\. Choose Clear only after reviewing/u)
    );
    await workflowPrompt.getByRole("radio", { name: "Clear", exact: true }).click();
    await (await waitForEnabled(
      reloadedReportBack.getByRole("button", { name: "Save report-back", exact: true })
    )).click();
    await waitForFocused(trialReadoutSection);
    await waitForVisible(reportBackSynthesis.getByText("4 need follow-up", { exact: true }));
    await waitForVisible(followUpWorklist.getByText("4 open items", { exact: true }));
    assert.equal(
      await followUpWorklist
        .getByRole("list", { name: "Saved trial follow-up items", exact: true })
        .getByRole("listitem")
        .count(),
      4,
      "Resolving the workflow category did not remove exactly one saved follow-up item."
    );
    assert.equal(
      await followUpWorklist.getByRole("button", { name: "Review workflow entry", exact: true }).count(),
      0,
      "Resolved workflow feedback remained in the saved follow-up worklist."
    );
    await waitForVisible(followUpWorklist.getByText(/Synthetic workflow entry resolved\./u));

    stage.value = "saved packet follow-up recovery at 390px";
    await page.setViewportSize({ width: 390, height: desktopViewport.height });
    const packetEvidenceTarget = page.getByRole("region", {
      name: "CaseProof case packets section",
      exact: true
    });
    await runNavigationOnlyAction(
      page,
      followUpWorklist.getByRole("button", { name: "Review packet evidence", exact: true }),
      packetEvidenceTarget,
      "Review packet evidence follow-up at 390px",
      {
        allowedSessionStorageKey: SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY,
        expectedPathname: "/caseproof/trial"
      }
    );
    await waitForVisible(
      page.getByRole("region", { name: "Resolve saved trial follow-up", exact: true })
    );
    await assertNoHorizontalOverflow(page, packetEvidenceTarget);
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: /^(?:Open|Review) Trial Readout$/u })
    )).click();
    await waitForVisible(followUpWorklist);
    await waitForFocused(trialReadoutSection);

    stage.value = "persisted trial report-back synthesis at 320px";
    await page.setViewportSize({ width: 320, height: desktopViewport.height });
    await assertNoHorizontalOverflow(page);
    await assertNoHorizontalOverflow(page, reportBackSynthesis);
    await assertNoHorizontalOverflow(page, followUpWorklist);

    stage.value = "non-first saved follow-up mid-recovery reload at 320px";
    const restoredRouteTarget = page.getByRole("region", {
      name: "CaseProof external exchange drafts section",
      exact: true
    });
    await runNavigationOnlyAction(
      page,
      followUpWorklist.getByRole("button", { name: "Review route and owner posture", exact: true }),
      restoredRouteTarget,
      "Review non-first route follow-up before reload",
      {
        allowedSessionStorageKey: SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY,
        expectedPathname: "/caseproof/trial"
      }
    );
    await waitForVisible(
      page
        .getByRole("region", { name: "Resolve saved trial follow-up", exact: true })
        .getByRole("heading", { name: "Review Route and owner posture", exact: true })
    );
    const recoveryMarkerBeforeReload = await page.evaluate((storageKey) => {
      const serialized = window.sessionStorage.getItem(storageKey);
      return serialized ? JSON.parse(serialized) : null;
    }, SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY);
    assert.equal(
      recoveryMarkerBeforeReload?.itemKey,
      "routeOwnerClarity",
      "The non-first saved follow-up did not own the scoped recovery marker before reload."
    );
    const recoveryReloadMutations = [];
    const recordRecoveryReloadMutation = (request) => {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) {
        const url = new URL(request.url());
        recoveryReloadMutations.push(`${request.method()} ${url.origin}${url.pathname}`);
      }
    };
    page.on("request", recordRecoveryReloadMutation);
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
      await openCaseProof(page, stage);
    } finally {
      page.off("request", recordRecoveryReloadMutation);
    }
    assert.deepEqual(
      recoveryReloadMutations,
      [],
      "Reloading the scoped saved follow-up attempted a mutation request."
    );
    const restoredRouteContinuation = await waitForVisible(
      trialEntry.getByRole("button", {
        name: "Continue with Route and owner posture",
        exact: true
      })
    );
    assert.equal(
      await trialEntry
        .getByRole("button", { name: "Continue with Packet evidence", exact: true })
        .count(),
      0,
      "The reloaded continuation fell back to the first saved follow-up item."
    );
    await runNavigationOnlyAction(
      page,
      restoredRouteContinuation,
      restoredRouteTarget,
      "Continue restored non-first route follow-up after reload",
      {
        allowedSessionStorageKey: SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY,
        expectedPathname: "/caseproof/trial"
      }
    );
    const recoveryMarkerAfterReload = await page.evaluate((storageKey) => {
      const serialized = window.sessionStorage.getItem(storageKey);
      return serialized ? JSON.parse(serialized) : null;
    }, SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY);
    assert.deepEqual(
      recoveryMarkerAfterReload?.scope,
      recoveryMarkerBeforeReload?.scope,
      "The reloaded saved follow-up changed actor or workspace scope."
    );
    const restoredRouteRecovery = page.getByRole("region", {
      name: "Resolve saved trial follow-up",
      exact: true
    });
    await waitForVisible(
      restoredRouteRecovery.getByRole("heading", {
        name: "Review Route and owner posture",
        exact: true
      })
    );
    await waitForAttribute(
      page
        .getByLabel("Synthetic demo packet inbox", { exact: true })
        .getByRole("button", { name: "Open SYN-TRIAL-002", exact: true }),
      "aria-pressed",
      "true"
    );
    await assertNoHorizontalOverflow(page, restoredRouteTarget);
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: /^(?:Open|Review) Trial Readout$/u })
    )).click();
    await waitForVisible(followUpWorklist);
    await waitForFocused(trialReadoutSection);

    for (const [actionLabel, targetLabel, packetLabel] of [
      ["Review packet evidence", "CaseProof case packets section", "SYN-TRIAL-001"],
      ["Review missing information", "CaseProof missing info section", "SYN-TRIAL-001"],
      ["Review route and owner posture", "CaseProof external exchange drafts section", "SYN-TRIAL-002"],
      ["Review trial readout", "CaseProof trial readout section", "SYN-TRIAL-003"]
    ]) {
      stage.value = `${actionLabel} follow-up action at 320px`;
      const target = page.getByRole("region", { name: targetLabel, exact: true });
      await followUpWorklist.getByRole("button", { name: actionLabel, exact: true }).click();
      stage.value = `${actionLabel} target visibility at 320px`;
      await waitForVisible(target);
      stage.value = `${actionLabel} target focus at 320px`;
      await waitForFocused(target);
      stage.value = `${actionLabel} recovery control at 320px`;
      await waitForVisible(
        page.getByRole("region", { name: "Resolve saved trial follow-up", exact: true })
      );
      stage.value = `${actionLabel} packet selection at 320px`;
      const selectedPacket = page
        .getByLabel("Synthetic demo packet inbox", { exact: true })
        .getByRole("button", { name: `Open ${packetLabel}`, exact: true });
      await waitForAttribute(selectedPacket, "aria-pressed", "true");
      stage.value = `${actionLabel} overflow proof at 320px`;
      await assertNoHorizontalOverflow(page, target);
      stage.value = `${actionLabel} return to follow-up worklist at 320px`;
      await (await waitForVisible(
        trialEntry.getByRole("button", { name: /^(?:Open|Review) Trial Readout$/u })
      )).click();
      await waitForVisible(followUpWorklist);
      await waitForFocused(trialReadoutSection);
    }

    stage.value = "resolve remaining saved trial follow-up choices at 320px";
    const remainingRecovery = page.getByRole("region", {
      name: "Resolve saved trial follow-up",
      exact: true
    });
    stage.value = "reopen remaining trial readout follow-up at 320px";
    await followUpWorklist
      .getByRole("button", { name: "Review trial readout", exact: true })
      .click();
    await waitForVisible(remainingRecovery);
    stage.value = "open remaining fixed-choice update at 320px";
    await remainingRecovery.getByRole("button", { name: "Update saved choice", exact: true }).click();
    const editableReportBack = page.getByRole("region", {
      name: "CaseProof trial report-back checklist",
      exact: true
    });
    const remainingChoiceGroup = editableReportBack.getByRole("group", {
      name: "Trial readout",
      exact: true
    });
    await waitForVisible(remainingChoiceGroup);
    await page.waitForTimeout(1_000);
    const settledReportBackFocus = await page.evaluate(() => ({
      tag: document.activeElement?.tagName.toLowerCase() ?? "none",
      id: document.activeElement?.id || "none"
    }));
    stage.value = `focus remaining fixed-choice update at 320px (settled ${settledReportBackFocus.tag}#${settledReportBackFocus.id})`;
    assert.equal(
      settledReportBackFocus.id,
      "caseproof-report-back-choice-trialReadoutClarity",
      "The exact remaining fixed-choice target did not retain focus."
    );
    for (const [prompt] of reportBackChoices.slice(1, -1)) {
      await editableReportBack
        .getByRole("group", { name: prompt, exact: true })
        .getByRole("radio", { name: "Clear", exact: true })
        .click();
    }
    const saveFollowUpPreservingReportBack = editableReportBack.getByRole("button", {
      name: "Save report-back",
      exact: true
    });
    stage.value = "save follow-up-preserving report-back at 320px";
    await (await waitForEnabled(saveFollowUpPreservingReportBack)).click();
    await waitForFocused(saveFollowUpPreservingReportBack);
    stage.value = "open follow-up-preserving Trial Readout at 320px";
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: /^(?:Open|Review) Trial Readout$/u })
    )).click();
    await page.waitForTimeout(1_000);
    const settledTrialReadoutFocus = await page.evaluate(() => ({
      tag: document.activeElement?.tagName.toLowerCase() ?? "none",
      id: document.activeElement?.id || "none"
    }));
    stage.value = `focus follow-up-preserving Trial Readout at 320px (settled ${settledTrialReadoutFocus.tag}#${settledTrialReadoutFocus.id})`;
    assert.equal(
      settledTrialReadoutFocus.id,
      "caseproof-trial-readout",
      "The follow-up-preserving Trial Readout did not retain focus."
    );
    stage.value = "verify follow-up-preserving readout at 320px";
    await waitForVisible(reportBackSynthesis.getByText("1 needs follow-up", { exact: true }));
    const preservedSynthesisTotals = reportBackSynthesis.getByLabel("Saved report-back totals", { exact: true });
    for (const [label, value] of [
      ["Answered", "5 of 5"],
      ["Clear", "4"],
      ["Needs follow-up", "1"],
      ["Unanswered", "0"]
    ]) {
      await waitForVisible(
        preservedSynthesisTotals.getByText(label, { exact: true }).locator("..").getByText(value, { exact: true })
      );
    }
    await waitForVisible(followUpWorklist.getByText("1 open item", { exact: true }));
    assert.equal(
      await followUpWorklist
        .getByRole("list", { name: "Saved trial follow-up items", exact: true })
        .getByRole("listitem")
        .count(),
      1,
      "Follow-up-preserving saved feedback did not retain exactly one open item."
    );
    assert.equal(
      await followUpWorklist.getByRole("button", { name: "Review trial readout", exact: true }).count(),
      1,
      "Follow-up-preserving saved feedback did not retain Trial readout as the open item."
    );
    await assertNoHorizontalOverflow(page, reportBackSynthesis);
    await assertNoHorizontalOverflow(page, followUpWorklist);

    stage.value = "persisted follow-up-preserving trial readiness reload at 320px";
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await openCaseProof(page, stage);
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: /^(?:Open|Review) Trial Readout$/u })
    )).click();
    await waitForVisible(reportBackSynthesis.getByText("1 needs follow-up", { exact: true }));
    const reloadedPreservedSynthesisTotals = reportBackSynthesis.getByLabel("Saved report-back totals", { exact: true });
    for (const [label, value] of [
      ["Answered", "5 of 5"],
      ["Clear", "4"],
      ["Needs follow-up", "1"],
      ["Unanswered", "0"]
    ]) {
      await waitForVisible(
        reloadedPreservedSynthesisTotals.getByText(label, { exact: true }).locator("..").getByText(value, { exact: true })
      );
    }
    await waitForVisible(followUpWorklist.getByText("1 open item", { exact: true }));
    assert.equal(
      await followUpWorklist
        .getByRole("list", { name: "Saved trial follow-up items", exact: true })
        .getByRole("listitem")
        .count(),
      1,
      "Reloaded follow-up-preserving saved feedback did not retain exactly one open item."
    );
    assert.equal(
      await followUpWorklist.getByRole("button", { name: "Review trial readout", exact: true }).count(),
      1,
      "Reloaded follow-up-preserving saved feedback did not retain Trial readout as the open item."
    );
    await assertNoHorizontalOverflow(page);
    await assertNoHorizontalOverflow(page, reportBackSynthesis);
    await assertNoHorizontalOverflow(page, followUpWorklist);

    stage.value = "follow-up-preserving self-guided evaluation at 320px";
    await runSelfGuidedEvaluation(
      page,
      stage,
      "at 320px with Trial readout follow-up preserved",
      "follow-up-preserving",
      "Continue with Trial readout",
      true
    );
    await page.setViewportSize(desktopViewport);
    await assertNoHorizontalOverflow(page);
    assert.equal(
      await caseProofView.getByRole("button", { name: "Trial", exact: true }).getAttribute("aria-pressed"),
      "true",
      "Completed evaluation did not return to its focused Trial readout."
    );

    stage.value = "compact Reference after completed evaluation";
    await caseProofView.getByRole("button", { name: "Reference", exact: true }).click();
    await assertCaseProofReferenceReadiness(page, stage);
    await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();

    stage.value = "owner Internal Synthetic Test entry";
    await openInternalSyntheticTest(page, stage, true);
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: "Review tester setup", exact: true })
    )).click();
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: "Mark setup reviewed", exact: true })
    )).click();

    stage.value = "owner manual claim code creation";
    const ownerInvitationMutations = [];
    const recordOwnerInvitationMutation = (request) => {
      const url = new URL(request.url());
      if (
        url.pathname === "/v1/caseproof/synthetic-trial-workspace/invitation" &&
        !SAFE_BROWSER_METHODS.has(request.method())
      ) {
        ownerInvitationMutations.push(`${request.method()} ${url.pathname}`);
      }
    };
    page.on("request", recordOwnerInvitationMutation);
    const createClaimCode = trialEntry.getByRole("button", { name: "Create tester code", exact: true });
    const createClaimCodeResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === "POST" &&
        url.pathname === "/v1/caseproof/synthetic-trial-workspace/invitation"
      );
    });
    stage.value = "owner manual claim code action enabled";
    await (await waitForEnabled(createClaimCode)).click();
    const createClaimCodeResponse = await createClaimCodeResponsePromise;
    assert.equal(createClaimCodeResponse.status(), 201, "Manual claim-code creation did not return Created.");
    const createClaimCodePayload = await createClaimCodeResponse.json();
    const originalClaimCode = createClaimCodePayload?.claimCode;
    requireSyntheticTrialClaimCode(originalClaimCode, "Manual claim-code creation did not return one valid code.");
    stage.value = "owner manual claim code visible";
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: "Copy tester handoff", exact: true })
    )).click();
    stage.value = "owner manual tester handoff copy proof";
    requireSyntheticTrialHandoff(
      await page.evaluate(() => navigator.clipboard.readText()),
      originalClaimCode,
      "Manual tester handoff did not reach the browser clipboard with the bounded route and join steps."
    );

    stage.value = "owner manual claim code packet-switch persistence";
    await page
      .getByLabel("Synthetic demo packet inbox", { exact: true })
      .getByRole("button", { name: "Open SYN-TRIAL-001", exact: true })
      .click();
    await waitForVisible(
      trialEntry.getByRole("button", { name: /^Copy tester handoff(?: again)?$/u })
    );
    await assertNoHorizontalOverflow(page, trialEntry);

    stage.value = "owner hidden claim code after reload";
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await waitForVisible(page.getByRole("heading", { name: "CaseProof", exact: true }));
    await assertCaseProofTrialHome(page, {
      accessLabel: "Workspace owner",
      currentStage: "Invite / Join"
    });
    await waitForVisible(
      trialEntry.getByRole("heading", { name: "Restore the one-time claim handoff", exact: true })
    );
    assert.equal(
      await trialEntry.getByRole("button", { name: "Replace hidden code", exact: true }).count(),
      1,
      "Owner Trial Home did not expose exactly one authoritative hidden-code recovery action."
    );
    assert.equal(
      await page.getByText(originalClaimCode, { exact: true }).count(),
      0,
      "Owner reload recovered the original one-time claim code."
    );
    assert.equal(
      await trialEntry.getByRole("button", { name: "Revoke pending code", exact: true }).count(),
      0,
      "Hidden claim recovery exposed a revoke-only dead end."
    );

    stage.value = "owner hidden claim code replacement";
    const replacementResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === "PUT" &&
        url.pathname === "/v1/caseproof/synthetic-trial-workspace/invitation"
      );
    });
    await (await waitForEnabled(
      trialEntry.getByRole("button", { name: "Replace hidden code", exact: true })
    )).click();
    stage.value = "owner replacement response";
    const replacementResponse = await replacementResponsePromise;
    assert.equal(replacementResponse.status(), 200, "Atomic claim-code replacement did not return OK.");
    const replacementPayload = await replacementResponse.json();
    const workspaceId = replacementPayload?.invitation?.workspaceId;
    const claimCode = replacementPayload?.claimCode;
    requireSyntheticTrialClaimCode(claimCode, "Claim-code replacement did not return one valid code.");
    stage.value = "owner replacement workspace binding";
    assert.equal(
      workspaceId,
      createdWorkspaceId,
      "Claim-code replacement did not remain bound to the originally created synthetic workspace."
    );
    stage.value = "owner replacement code visibility";
    assert.notEqual(claimCode, originalClaimCode, "Claim-code replacement returned the revoked code.");
    await waitForVisible(
      trialEntry.getByRole("button", { name: "Copy tester handoff", exact: true })
    );
    stage.value = "owner replacement mutation order";
    assert.deepEqual(
      ownerInvitationMutations,
      [
        "POST /v1/caseproof/synthetic-trial-workspace/invitation",
        "PUT /v1/caseproof/synthetic-trial-workspace/invitation"
      ],
      "Owner claim-code recovery did not use exactly one atomic replacement mutation."
    );
    page.off("request", recordOwnerInvitationMutation);
    stage.value = "owner replacement layout";
    await assertNoHorizontalOverflow(page, trialEntry);

    stage.value = "owner workspace retained for participant claim";
    preserveWorkspaceForViewer = true;
    return {
      claimCode,
      workspaceId,
      handoffTransitionEventCount: ownerHandoffMutations.length
    };
  } finally {
    if (workspaceActive && !preserveWorkspaceForViewer) {
      await resetWorkspaceIfPresent(page).catch(() => undefined);
    }
  }
}

async function runMobileOperatorWorkspaceJourney(page, stage) {
  let workspaceActive = false;
  try {
    stage.value = "mobile operator sign-in";
    await signIn(page, "operator");
    stage.value = "mobile operator CaseProof navigation";
    await openCaseProof(page, stage);
    await assertNoHorizontalOverflow(page);

    const workspace = page.getByLabel("Synthetic workspace runtime");
    const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
    await resetWorkspaceIfPresent(page);
    stage.value = "mobile operator workspace creation";
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: "Create synthetic workspace", exact: true })
    )).click();
    workspaceActive = true;
    await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
    await assertCaseProofTrialHome(page, {
      accessLabel: "Workspace owner",
      currentStage: "Setup"
    });

    stage.value = "mobile operator locked trial report-back";
    await waitForVisible(
      trialEntry.getByRole("button", { name: "Continue onboarding", exact: true })
    );
    assert.equal(
      await page
        .getByRole("region", { name: "CaseProof trial report-back checklist", exact: true })
        .isVisible(),
      false,
      "Report-Back became visible before onboarding and packet review were complete."
    );
    const caseProofView = page.getByRole("group", { name: "CaseProof view" });
    await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
    await (await waitForVisible(
      trialEntry.getByRole("button", { name: "Workspace details", exact: true })
    )).click();

    stage.value = "mobile operator actor-scoped workbench";
    const caseSummaries = page.getByRole("region", { name: "Workspace case summaries", exact: true });
    await waitForVisible(caseSummaries.getByText("3 isolated summaries", { exact: true }));
    const inbox = page.getByLabel("Synthetic demo packet inbox", { exact: true });
    await waitForVisible(inbox.getByText("Current workspace", { exact: true }));
    await waitForVisible(inbox.getByText("Demo crown readiness review", { exact: true }));
    await waitForVisible(inbox.getByText("Demo bridge route review", { exact: true }));
    await waitForVisible(inbox.getByText("Completed demo reference", { exact: true }));
    await inbox.getByRole("button", { name: "Open SYN-TRIAL-002", exact: true }).click();
    const detail = page.getByRole("region", { name: "Selected synthetic packet detail", exact: true });
    await waitForVisible(detail.getByRole("heading", { name: "Demo bridge route review", exact: true }));
    await waitForVisible(detail.getByText("Bridge", { exact: true }));
    await waitForVisible(detail.getByText("Routine", { exact: true }));
    await waitForVisible(detail.getByText("Synthetic Review Lab", { exact: true }));
    await waitForVisible(detail.getByText("Human review only", { exact: true }));
    await assertNoHorizontalOverflow(page);

    stage.value = "mobile operator selected packet evidence drill-in";
    await detail.getByRole("button", { name: "Review packet evidence", exact: true }).click();
    const mobileCasePackets = page.getByRole("region", { name: "CaseProof case packets section", exact: true });
    await waitForVisible(mobileCasePackets.getByText("SYN-TRIAL-002", { exact: true }).first());
    assert.equal(await mobileCasePackets.evaluate((element) => element === document.activeElement), true);
    await waitForVisible(mobileCasePackets.getByText("Bridge", { exact: true }));
    await waitForVisible(mobileCasePackets.getByText("Synthetic Review Lab", { exact: true }));
    await waitForVisible(mobileCasePackets.getByText("Human review only", { exact: true }));
    await assertNoHorizontalOverflow(page);

    stage.value = "mobile operator persisted-summary readout";
    await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
    await page.getByRole("button", { name: "Prepare entry preview", exact: true }).click();
    await page.getByRole("button", { name: "Begin guided review", exact: true }).click();
    const guidedReview = page.getByRole("region", { name: "Guided synthetic packet review" });
    await waitForVisible(guidedReview);
    for (let step = 2; step <= 5; step += 1) {
      await guidedReview.getByRole("button", { name: "Next step", exact: true }).click();
    }
    const terminalReadout = guidedReview.getByRole("region", {
      name: "Synthetic trial terminal readout",
      exact: true
    });
    await waitForVisible(terminalReadout.getByText("Demo bridge route review", { exact: true }));
    await waitForVisible(terminalReadout.getByText("Bridge", { exact: true }));
    await waitForVisible(terminalReadout.getByText("Routine", { exact: true }));
    await assertNoHorizontalOverflow(page);

    stage.value = "mobile operator workspace Trial Readout";
    await guidedReview.getByRole("button", { name: "Open reference readout", exact: true }).click();
    await waitForVisible(page.getByRole("heading", { name: "Trial Readout", exact: true }));
    await assertSyntheticWorkspaceTrialReadout(page, {
      recordedCheckpoints: 0,
      fullyRecordedPackets: 0,
      packetCheckpoints: {
        "SYN-TRIAL-001": 0,
        "SYN-TRIAL-002": 0,
        "SYN-TRIAL-003": 0
      },
      selectedPacketLabel: "SYN-TRIAL-002"
    });

    stage.value = "mobile operator persisted workspace reload";
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await openCaseProof(page, stage);
    await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
    const reloadedInbox = page.getByLabel("Synthetic demo packet inbox", { exact: true });
    await waitForVisible(reloadedInbox.getByText("Current workspace", { exact: true }));
    await reloadedInbox.getByRole("button", { name: "Open SYN-TRIAL-002", exact: true }).click();
    const reloadedDetail = page.getByRole("region", { name: "Selected synthetic packet detail", exact: true });
    await waitForVisible(reloadedDetail.getByRole("heading", { name: "Demo bridge route review", exact: true }));
    await waitForVisible(reloadedDetail.getByText("Bridge", { exact: true }));
    await waitForVisible(reloadedDetail.getByText("Routine", { exact: true }));
    await waitForVisible(reloadedDetail.getByText("Ready for review", { exact: true }).first());
    await waitForVisible(reloadedDetail.getByText("Synthetic Review Lab", { exact: true }));
    await waitForVisible(reloadedDetail.getByText("Human review only", { exact: true }));
    await assertNoHorizontalOverflow(page);

    stage.value = "mobile operator fail-closed summary response";
    const summaryRoute = "**/v1/caseproof/synthetic-trial-workspace/case-summaries";
    await page.route(summaryRoute, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          workspaceId: "11111111-1111-4111-8111-111111111111",
          summaries: []
        })
      });
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await openCaseProof(page, stage);
    const summaryStatus = page.getByRole("region", { name: "Workspace case summaries", exact: true });
    stage.value = "mobile operator fail-closed summary unavailable status";
    await waitForVisible(summaryStatus.getByText("Summaries unavailable", { exact: true }));
    stage.value = "mobile operator fail-closed summary inbox removal";
    assert.equal(await page.getByLabel("Synthetic demo packet inbox", { exact: true }).count(), 0);
    const demoEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
    const disabledDemo = demoEntry.getByRole("button", {
      name: "Verified trial state could not be loaded",
      exact: true
    });
    stage.value = "mobile operator fail-closed summary Trial Home";
    await waitForVisible(disabledDemo);
    assert.equal(await disabledDemo.isDisabled(), true, "Malformed summaries did not disable the demo entry.");
    assert.equal(await workspace.getByRole("button", { name: "Claim handoff", exact: true }).count(), 0);

    assert.equal(await workspace.getByRole("button", { name: "Start staging rehearsal", exact: true }).count(), 0);
    await assertNoHorizontalOverflow(page);

    await page.unroute(summaryRoute);
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await openCaseProof(page, stage);
    await (await waitForVisible(
      demoEntry.getByRole("button", { name: "Workspace details", exact: true })
    )).click();
    await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
    await waitForVisible(page.getByLabel("Synthetic demo packet inbox", { exact: true }));

    stage.value = "mobile operator fail-closed lab route response";
    const labRoutePath = "**/v1/caseproof/synthetic-trial-workspace/lab-route";
    await page.route(labRoutePath, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          workspaceId: "11111111-1111-4111-8111-111111111111",
          labRoute: {
            labDirectoryEntryId: "22222222-2222-4222-8222-222222222222",
            displayName: "Synthetic Review Lab",
            routeMode: "manual_review",
            manualPacketAllowed: true,
            seamlessExchangeEligible: false,
            synthetic: true
          },
          summaryBindings: []
        })
      });
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await openCaseProof(page, stage);
    await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
    const routeDeniedEntryAction = demoEntry.locator("button:disabled").first();
    await waitForVisible(routeDeniedEntryAction);
    assert.equal(
      await page.getByText(/Synthetic Lab (Alpha|Beta|Gamma)/u).count(),
      0,
      "Malformed lab-route data exposed a historical fixture route."
    );

    assert.equal(
      await page
        .getByRole("button", {
          name: /^(?:(?:Start|Continue|View) selected packet review|Review selected packet record)$/u
        })
        .count(),
      0,
      "Malformed lab-route data left the packet handoff available."
    );
    await assertNoHorizontalOverflow(page);

    await page.unroute(labRoutePath);
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
    await openCaseProof(page, stage);
    await (await waitForVisible(
      demoEntry.getByRole("button", { name: "Workspace details", exact: true })
    )).click();
    await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
    await page
      .getByLabel("Synthetic demo packet inbox", { exact: true })
      .getByRole("button", { name: "Open SYN-TRIAL-002", exact: true })
      .click();
    await waitForVisible(
      page
        .getByRole("region", { name: "Selected synthetic packet detail", exact: true })
        .getByText("Synthetic Review Lab", { exact: true })
    );
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" }).catch(() => undefined);
    if (workspaceActive) {
      await resetWorkspaceIfPresent(page).catch(() => undefined);
    }
  }
}

async function runUnfamiliarEvaluatorJourney(page, stage, claimCode) {
  requireSyntheticTrialClaimCode(claimCode, "Participant claim input was unavailable.");
  const viewport = page.viewportSize();
  assert.deepEqual(viewport, { width: 320, height: 740 }, "Scripted evaluator proxy viewport changed.");
  const evaluatorViewport = `${viewport.width}x${viewport.height}`;
  let evaluatorProfile = "unverified";
  let entryPrerequisite = "unverified";
  const completedStages = [];
  const guidanceCheckpoints = [];
  const recordEvaluatorStage = (stageLabel) => {
    assert.equal(
      stageLabel,
      UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT.completedStages[completedStages.length],
      "Scripted evaluator proxy completed Trial stages out of order."
    );
    completedStages.push(stageLabel);
  };
  const recordGuidanceCheckpoint = (checkpoint) => {
    assert.equal(
      checkpoint,
      UNFAMILIAR_EVALUATOR_EVIDENCE_CONTRACT.guidanceCheckpoints[guidanceCheckpoints.length],
      "Scripted evaluator proxy used an unexpected guidance checkpoint."
    );
    guidanceCheckpoints.push(checkpoint);
  };
  const participantMutationRequests = [];
  const recordParticipantMutation = (request) => {
    if (!isBrowserMutation(request)) return;
    const url = new URL(request.url());
    participantMutationRequests.push(`${request.method()} ${url.pathname}`);
  };
  page.on("request", recordParticipantMutation);
  stage.value = "distinct synthetic operator participant sign-in";
  await signIn(page, "operator", "viewer");
  await openCaseProof(page, stage);
  const caseProofView = page.getByRole("group", { name: "CaseProof view", exact: true });
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  await assertCaseProofTrialHome(page, {
    accessLabel: "Workspace manager",
    currentStage: "Invite / Join"
  });
  await waitForVisible(
    trialEntry.getByRole("heading", { name: "Create your synthetic trial workspace", exact: true })
  );
  evaluatorProfile = "fresh_synthetic_participant";
  const workspacePath = trialEntry.getByRole("group", { name: "Trial workspace path", exact: true });
  await waitForVisible(workspacePath);
  assert.equal(
    await workspacePath.getByRole("button", { name: "Create workspace", exact: true }).getAttribute("aria-pressed"),
    "true",
    "The participant Trial front door did not begin at an explicit path choice."
  );
  assert.equal(
    await workspacePath.getByRole("button", { name: "Join with code", exact: true }).getAttribute("aria-pressed"),
    "false",
    "The participant Trial front door exposed Join as selected before the user chose it."
  );
  assert.equal(
    await trialEntry.getByRole("group", { name: "Join synthetic trial code", exact: true }).count(),
    0,
    "The participant claim form was visible before Join with code was selected."
  );
  await workspacePath.getByRole("button", { name: "Join with code", exact: true }).click();
  recordGuidanceCheckpoint("join_path_selected");
  await waitForVisible(
    trialEntry.getByRole("heading", { name: "Join a synthetic trial workspace", exact: true })
  );
  await waitForVisible(
    trialEntry.getByText(
      "Enter the one-time manual code from a trial owner to join the same isolated synthetic workspace.",
      { exact: true }
    )
  );
  entryPrerequisite = "owner_provided_one_time_code";
  assert.equal(
    await workspacePath.getByRole("button", { name: "Join with code", exact: true }).getAttribute("aria-pressed"),
    "true",
    "The participant Trial front door did not retain the selected join path."
  );
  assert.equal(
    await workspacePath.getByRole("button", { name: "Create workspace", exact: true }).getAttribute("aria-pressed"),
    "false",
    "The participant Trial front door retained both paths as selected."
  );
  const joinEntry = trialEntry.getByRole("group", { name: "Join synthetic trial code", exact: true });
  await waitForVisible(joinEntry);
  await waitForFocused(joinEntry.getByLabel("Synthetic trial code", { exact: true }));

  const workspace = page.getByLabel("Synthetic workspace runtime");
  assert.equal(
    await workspace.getByRole("button", { name: "Create synthetic workspace", exact: true }).count(),
    0,
    "The participant workspace detail exposed a competing create action."
  );
  stage.value = "participant malformed manual-code validation";
  const malformedClaimMutationStart = participantMutationRequests.length;
  await joinEntry.getByLabel("Synthetic trial code", { exact: true }).fill("not-a-claim-code");
  await joinEntry.getByRole("button", { name: "Join workspace", exact: true }).click();
  await waitForVisible(
    joinEntry.getByText(
      "Enter a valid internal synthetic trial code: CPTRIAL- followed by 24 uppercase letters or digits 2-9.",
      { exact: true }
    )
  );
  assert.deepEqual(
    participantMutationRequests.slice(malformedClaimMutationStart),
    [],
    "Malformed claim input reached a mutation route."
  );
  await waitForVisible(workspace.getByText("Ready to create or join", { exact: true }));
  await waitForVisible(joinEntry);

  stage.value = "distinct participant manual-code join";
  const validClaimMutationStart = participantMutationRequests.length;
  const joinUrlBeforeMutation = page.url();
  await joinEntry.getByLabel("Synthetic trial code", { exact: true }).fill(claimCode);
  const acceptanceResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === "POST" &&
      url.pathname === "/v1/caseproof/synthetic-trial-invitations/accept"
    );
  });
  await joinEntry.getByRole("button", { name: "Join workspace", exact: true }).click();
  const acceptanceResponse = await acceptanceResponsePromise;
  assert.equal(acceptanceResponse.status(), 200, "Replacement claim-code acceptance did not return OK.");
  const acceptancePayload = await acceptanceResponse.json();
  const workspaceId = acceptancePayload?.workspace?.workspaceId;
  assert.match(
    workspaceId,
    SYNTHETIC_TRIAL_WORKSPACE_ID_PATTERN,
    "Replacement claim-code acceptance did not return one synthetic workspace."
  );
  const gettingStarted = page.getByRole("region", {
    name: "CaseProof getting started checklist",
    exact: true
  });
  stage.value = "participant Getting Started visibility after join";
  try {
    await waitForVisible(gettingStarted.getByRole("heading", { name: "Getting Started", exact: true }));
  } catch (error) {
    const joinSurface = await page.evaluate(() => {
      const trialButton = [...document.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Trial"
      );
      const referenceButton = [...document.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Reference"
      );
      const gettingStartedHeading = [...document.querySelectorAll("h1,h2,h3")].find(
        (heading) => heading.textContent?.trim() === "Getting Started"
      );
      return {
        pathname: window.location.pathname,
        trialPressed: trialButton?.getAttribute("aria-pressed") ?? "missing",
        referencePressed: referenceButton?.getAttribute("aria-pressed") ?? "missing",
        gettingStartedPresent: Boolean(gettingStartedHeading),
        gettingStartedHidden: Boolean(gettingStartedHeading?.closest("[hidden]"))
      };
    });
    stage.value =
      `participant Getting Started visibility after join (` +
      `${joinSurface.pathname}; trial=${joinSurface.trialPressed}; ` +
      `reference=${joinSurface.referencePressed}; present=${joinSurface.gettingStartedPresent}; ` +
      `hidden=${joinSurface.gettingStartedHidden})`;
    throw error;
  }
  assert.equal(
    await caseProofView.getByRole("button", { name: "Trial", exact: true }).getAttribute("aria-pressed"),
    "true",
    "Participant join did not remain in the focused Trial view."
  );
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Setup"
  });
  await assertTrialHomeStageState(trialEntry, "Invite / Join", "complete");
  recordEvaluatorStage("Invite / Join");
  recordGuidanceCheckpoint("workspace_joined");
  assert.deepEqual(
    participantMutationRequests.slice(validClaimMutationStart),
    ["POST /v1/caseproof/synthetic-trial-invitations/accept"],
    "The valid participant claim used a mutation outside the exact accept route."
  );
  stage.value = "participant joined trial route";
  assert.equal(
    page.url(),
    new URL("/caseproof/trial", joinUrlBeforeMutation).href,
    "The one-time participant claim did not advance to the trial route."
  );
  const browserStorageAfterJoin = await page.evaluate(() => ({
    local: Object.fromEntries(Object.entries(window.localStorage).filter(([key, value]) => !(key.startsWith("ccm.auth.idle:") && /^\{"activityAt":\d+,"lockedAt":\d+\}$/u.test(value)))),
    session: Object.fromEntries(Object.entries(window.sessionStorage))
  }));
  const serializedBrowserStorage = JSON.stringify(browserStorageAfterJoin);
  assert.equal(
    serializedBrowserStorage.includes(claimCode),
    false,
    "The one-time participant claim was retained in browser storage."
  );
  assert.equal(
    serializedBrowserStorage.includes("CPTRIAL-"),
    false,
    "Browser storage retained a synthetic trial claim-shaped value."
  );
  stage.value = "participant Getting Started focus after join";
  await waitForFocused(gettingStarted);
  stage.value = "participant authoritative continuation after join";
  await waitForVisible(
    trialEntry.getByRole("heading", { name: "Continue Getting Started", exact: true })
  );
  await waitForVisible(trialEntry.getByRole("button", { name: "Continue onboarding", exact: true }));
  stage.value = "participant joined-workspace feedback";
  await waitForVisible(
    workspace.getByText(
      "Synthetic trial workspace joined with operator access. No public link, delivery channel, or identity data was created.",
      { exact: true }
    )
  );

  stage.value = "participant claimed workspace boundary";
  await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
  await waitForVisible(
    page
      .getByRole("region", { name: "Workspace case summaries", exact: true })
      .getByText("3 isolated summaries", { exact: true })
  );
  assert.equal(await workspace.getByRole("button", { name: "Reset workspace", exact: true }).count(), 0);
  assert.equal(await workspace.getByRole("button", { name: "Claim handoff", exact: true }).count(), 0);
  stage.value = "participant owner-control boundary";
  assert.equal(await page.getByText(/^CPTRIAL-/u).count(), 0);
  assert.equal(await page.getByText("synthetic-viewer-staff", { exact: true }).count(), 0);

  stage.value = "participant persisted onboarding state";
  const onboarding = page.getByLabel("Synthetic workspace onboarding progress");
  const firstOnboardingStep = onboarding.getByRole("checkbox", { name: ONBOARDING_LABELS[0], exact: true });
  await waitForEnabled(firstOnboardingStep);
  if (!(await firstOnboardingStep.isChecked())) await firstOnboardingStep.click();
  await waitForVisible(onboarding.getByText("1 of 4 complete", { exact: true }));
  await waitForEnabled(firstOnboardingStep);
  const participantTrialUrlBeforeReload = page.url();
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
  await waitForVisible(page.getByRole("heading", { name: "CaseProof", exact: true }));
  assert.equal(
    page.url(),
    participantTrialUrlBeforeReload,
    "Reloading participant onboarding did not preserve its CaseProof deep link."
  );
  stage.value = "participant reloaded Trial Home";
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Setup"
  });
  await (await waitForVisible(
    trialEntry.getByRole("button", { name: "Continue onboarding", exact: true })
  )).click();
  stage.value = "participant reloaded workspace status";
  await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
  const reloadedOnboarding = page.getByLabel("Synthetic workspace onboarding progress");
  stage.value = "participant reloaded onboarding progress";
  await waitForVisible(reloadedOnboarding.getByText("1 of 4 complete", { exact: true }));
  stage.value = "participant reloaded onboarding checkbox";
  assert.equal(
    await reloadedOnboarding.getByRole("checkbox", { name: ONBOARDING_LABELS[0], exact: true }).isChecked(),
    true,
    "Participant onboarding state was not restored after reload."
  );

  stage.value = "participant completes independent onboarding at 320px";
  for (let index = 1; index < ONBOARDING_LABELS.length; index += 1) {
    const checkbox = reloadedOnboarding.getByRole("checkbox", {
      name: ONBOARDING_LABELS[index],
      exact: true
    });
    await waitForEnabled(checkbox);
    if (!(await checkbox.isChecked())) await checkbox.click();
    await waitForVisible(reloadedOnboarding.getByText(`${index + 1} of 4 complete`, { exact: true }));
  }
  await assertNoHorizontalOverflow(page, reloadedOnboarding);
  await assertTrialHomeStageState(trialEntry, "Setup", "complete");
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Review"
  });
  recordEvaluatorStage("Setup");
  recordGuidanceCheckpoint("setup_guidance_completed");

  const reviewQueue = page.getByRole("region", {
    name: "Synthetic workspace packet review progress",
    exact: true
  });
  const guidedReview = page.getByRole("region", {
    name: "Guided synthetic packet review",
    exact: true
  });
  const firstCheckpointHeading = guidedReview.getByRole("heading", {
    name: "Confirm the synthetic clinic, lab, case type, and intake stage.",
    exact: true
  });
  await runNavigationOnlyAction(
    page,
    trialEntry.getByRole("button", { name: "Continue packet review", exact: true }),
    firstCheckpointHeading,
    "Participant continue packet review",
    { expectedPathname: "/caseproof/trial" }
  );
  await waitForVisible(reviewQueue.getByText("0 of 15 recorded", { exact: true }));
  await waitForVisible(reviewQueue.getByText("0 of 3 fully reviewed", { exact: true }));

  const participantReviewMutationPathByPacket = {};
  for (const [index, packetLabel] of ["SYN-TRIAL-001", "SYN-TRIAL-002", "SYN-TRIAL-003"].entries()) {
    stage.value = `participant completes ${packetLabel} review at 320px`;
    const packetReviewMutationStart = participantMutationRequests.length;
    await recordAllSelectedPacketCheckpoints(page, stage, packetLabel);
    const packetMutations = participantMutationRequests.slice(packetReviewMutationStart);
    const packetReviewMutations = packetMutations.filter((signature) =>
      ALLOWED_REVIEW_PROGRESS_MUTATION_PATTERN.test(signature)
    );
    const packetResolutionMutations = packetMutations.filter((signature) =>
      ALLOWED_MISSING_INFORMATION_RESOLUTION_MUTATION_PATTERN.test(signature)
    );
    const packetProductionHoldMutations = packetMutations.filter((signature) =>
      ALLOWED_PRODUCTION_HOLD_CHOICE_MUTATION_PATTERN.test(signature)
    );
    assert.equal(
      packetReviewMutations.length,
      REVIEW_CHECKPOINT_LABELS.length,
      `${packetLabel} did not issue exactly five checkpoint mutations.`
    );
    assert.equal(
      packetReviewMutations.every((signature) => ALLOWED_REVIEW_PROGRESS_MUTATION_PATTERN.test(signature)),
      true,
      `${packetLabel} issued a mutation outside its review-progress endpoint.`
    );
    assert.equal(
      new Set(packetReviewMutations).size,
      1,
      `${packetLabel} wrote checkpoints to more than one review-progress record.`
    );
    assert.equal(
      packetResolutionMutations.length,
      packetLabel === "SYN-TRIAL-001" ? 1 : 0,
      `${packetLabel} issued an unexpected missing-information resolution mutation count.`
    );
    assert.equal(
      packetProductionHoldMutations.length,
      packetLabel === "SYN-TRIAL-001" ? 1 : 0,
      `${packetLabel} issued an unexpected production-hold choice mutation count.`
    );
    participantReviewMutationPathByPacket[packetLabel] = packetReviewMutations[0];
    await waitForVisible(reviewQueue.getByText(`${(index + 1) * 5} of 15 recorded`, { exact: true }));
    await waitForVisible(reviewQueue.getByText(`${index + 1} of 3 fully reviewed`, { exact: true }));
    const nextPacketLabel = ["SYN-TRIAL-002", "SYN-TRIAL-003"][index];
    if (nextPacketLabel) {
      await reviewQueue.getByRole("button", { name: `Continue ${nextPacketLabel}`, exact: true }).click();
      await waitForVisible(guidedReview.getByText(/Step 1 of 5 \| 0 of 5 recorded/u));
    }
  }
  assert.equal(
    new Set(Object.values(participantReviewMutationPathByPacket)).size,
    3,
    "The distinct participant did not write five checkpoints to three distinct packet records."
  );
  recordGuidanceCheckpoint("packet_review_completed");

  stage.value = "participant report-back locked before handoff rehearsal at 320px";
  await waitForVisible(
    trialEntry.getByRole("button", { name: "Prepare SYN-TRIAL-001 rehearsal", exact: true })
  );
  assert.equal(
    await page
      .getByRole("region", { name: "CaseProof trial report-back checklist", exact: true })
      .isVisible(),
    false,
    "Report-Back became visible before the three synthetic handoff rehearsals were recorded."
  );
  await page
    .getByRole("group", { name: "CaseProof view", exact: true })
    .getByRole("button", { name: "Trial", exact: true })
    .click();
  const participantHandoffMutations = await recordAllSyntheticManualHandoffRehearsals(page, stage, {
    viewportLabel: "participant 320px"
  });
  assert.equal(
    participantHandoffMutations.length,
    SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR,
    "Participant browser journey did not add exactly six handoff transition events."
  );
  await assertTrialHomeStageState(trialEntry, "Review", "complete");
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Report-Back"
  });
  recordEvaluatorStage("Review");
  recordGuidanceCheckpoint("handoff_rehearsal_completed");

  stage.value = "participant saves independent all-clear report-back at 320px";
  const reportBack = page.getByRole("region", {
    name: "CaseProof trial report-back checklist",
    exact: true
  });
  stage.value = "participant opens independent report-back at 320px";
  await runNavigationOnlyAction(
    page,
    trialEntry.getByRole("button", { name: /^(?:Continue report-back|Review report-back status)$/u }),
    reportBack,
    "Participant report-back continuation",
    { expectedPathname: "/caseproof/trial" }
  );
  stage.value = "participant sees empty report-back at 320px";
  await waitForVisible(reportBack.getByText("0 of 5 answered", { exact: true }));
  for (const prompt of REPORT_BACK_PROMPT_LABELS) {
    stage.value = `participant records ${prompt} report-back at 320px`;
    await reportBack
      .getByRole("group", { name: prompt, exact: true })
      .getByRole("radio", { name: "Clear", exact: true })
      .click();
  }
  const saveReportBack = reportBack.getByRole("button", { name: "Save report-back", exact: true });
  stage.value = "participant saves report-back mutation at 320px";
  await (await waitForEnabled(saveReportBack)).click();
  stage.value = "participant sees saved report-back feedback at 320px";
  await waitForVisible(reportBack.getByText(/Synthetic report-back choices were saved\./u));
  await assertTrialHomeStageState(trialEntry, "Report-Back", "complete");
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Readout"
  });
  recordEvaluatorStage("Report-Back");
  recordGuidanceCheckpoint("report_back_completed");
  await (await waitForVisible(
    trialEntry.getByRole("button", { name: /^(?:Open|Review) Trial Readout$/u })
  )).click();
  const reportBackSynthesis = page.getByRole("region", {
    name: "Saved trial report-back synthesis",
    exact: true
  });
  const followUpWorklist = reportBackSynthesis.getByRole("region", {
    name: "Saved trial follow-up worklist",
    exact: true
  });
  stage.value = "participant sees all-clear report-back synthesis at 320px";
  await waitForVisible(reportBackSynthesis.getByText("All 5 clear", { exact: true }));
  await waitForVisible(followUpWorklist.getByText("All clear", { exact: true }));
  assert.equal(
    await followUpWorklist.getByRole("list", { name: "Saved trial follow-up items", exact: true }).count(),
    0,
    "The distinct participant all-clear report-back retained an open follow-up list."
  );

  stage.value = "participant reloads completed persisted trial at 320px";
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForVisible(page.getByRole("button", { name: "CaseProof", exact: true }));
  await openCaseProof(page, stage);
  const reloadedReportBack = await openTrialReportBack(page);
  await waitForVisible(reloadedReportBack.getByText("Complete", { exact: true }));
  for (const prompt of REPORT_BACK_PROMPT_LABELS) {
    assert.equal(
      await reloadedReportBack
        .getByRole("group", { name: prompt, exact: true })
        .getByRole("radio", { name: "Clear", exact: true })
        .isChecked(),
      true,
      `${prompt} participant report-back choice was not restored after reload.`
    );
  }
  await page
    .getByRole("group", { name: "CaseProof view", exact: true })
    .getByRole("button", { name: "Trial", exact: true })
    .click();
  await (await waitForVisible(
    trialEntry.getByRole("button", { name: /^(?:Open|Review) Trial Readout$/u })
  )).click();
  await waitForVisible(reportBackSynthesis.getByText("All 5 clear", { exact: true }));
  await waitForVisible(followUpWorklist.getByText("All clear", { exact: true }));
  await runSelfGuidedEvaluation(page, stage, "as a distinct participant at 320px");
  const terminalReadout = page.getByRole("region", {
    name: "CaseProof trial readout section",
    exact: true
  });
  await waitForVisible(terminalReadout.getByRole("heading", { name: "Trial Readout", exact: true }));
  await waitForVisible(
    terminalReadout.getByText(
      "Trial Readout reached and the synthetic evaluation receipt is recorded for the current saved feedback.",
      { exact: true }
    )
  );
  await waitForVisible(
    terminalReadout.getByText(
      "Synthetic evaluation receipt recorded for this workspace. It grants no approval, human verification, staging admission, production access, or PHI authority.",
      { exact: true }
    )
  );
  recordGuidanceCheckpoint("self_guided_evaluation_completed");
  stage.value = "participant completed primary trial entry at 320px";
  const completedTrialHome = await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: null
  });
  await assertTrialHomeStageState(completedTrialHome, "Readout", "complete");
  await waitForVisible(trialEntry.getByRole("heading", { name: "Open your Trial Readout", exact: true }));
  await waitForVisible(trialEntry.getByRole("button", { name: "Open Trial Readout", exact: true }));
  recordEvaluatorStage("Readout");
  recordGuidanceCheckpoint("terminal_readout_opened");
  assert.equal(await workspace.getByRole("button", { name: "Reset workspace", exact: true }).count(), 0);
  assert.equal(await workspace.getByRole("button", { name: "Claim handoff", exact: true }).count(), 0);
  assert.equal(
    await page.getByRole("region", { name: "Internal synthetic observation record", exact: true }).count(),
    0,
    "Participant view exposed the owner-only observation record."
  );
  assert.equal(await page.getByText(/^CPTRIAL-/u).count(), 0);

  stage.value = "participant owner-control boundary at 320px";
  await assertNoHorizontalOverflow(page);
  await assertNoHorizontalOverflow(page, trialEntry);
  page.off("request", recordParticipantMutation);
  const participantMutationSequence = participantMutationRequests.map((signature) =>
    ALLOWED_REVIEW_PROGRESS_MUTATION_PATTERN.test(signature)
      ? "PUT /v1/caseproof/synthetic-trial-workspace/review-progress/:summaryId"
      : ALLOWED_MISSING_INFORMATION_RESOLUTION_MUTATION_PATTERN.test(signature)
        ? "PUT /v1/caseproof/synthetic-trial-workspace/missing-information-resolution/:summaryId"
      : ALLOWED_PRODUCTION_HOLD_CHOICE_MUTATION_PATTERN.test(signature)
        ? "PUT /v1/caseproof/synthetic-trial-workspace/production-hold-choice/:summaryId"
      : ALLOWED_HANDOFF_REHEARSAL_MUTATION_PATTERN.test(signature)
        ? "PUT /v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/:summaryId"
        : signature
  );
  const evaluatorEvidence = buildUnfamiliarEvaluatorEvidence({
    evaluatorProfile,
    entryPrerequisite,
    viewport: evaluatorViewport,
    completedStages,
    guidanceCheckpoints,
    mutationSequence: participantMutationSequence
  });
  const evaluatorValidation = validateUnfamiliarEvaluatorEvidence(evaluatorEvidence);
  assert.equal(
    evaluatorValidation.ok,
    true,
    `Scripted evaluator proxy evidence failed: ${evaluatorValidation.failures.join(",")}`
  );
  return {
    workspaceId,
    handoffTransitionEventCount: participantHandoffMutations.length,
    evaluatorEvidence
  };
}

async function runOwnerRetestPrepareJourney(page, stage) {
  stage.value = "owner reload after participant claim";
  await signIn(page, "operator");
  await openInternalSyntheticTest(page, stage);
  const workspace = page.getByLabel("Synthetic workspace runtime");
  stage.value = "owner reloaded workspace status";
  await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
  stage.value = "owner accepted-handoff Trial Home";
  const ownerTrialHome = await assertCaseProofTrialHome(page, {
    accessLabel: "Workspace owner"
  });
  const ownerHandoffStatus = ownerTrialHome.getByText("Handoff", { exact: true }).locator("..");
  await waitForVisible(ownerHandoffStatus.getByText("Tester at Readout", { exact: true }));
  await waitForVisible(
    ownerTrialHome.getByRole("heading", { name: "Tester reached Readout", exact: true })
  );
  assert.equal(
    await ownerTrialHome.getByRole("button", { name: "Replace hidden code", exact: true }).count(),
    0,
    "Accepted owner Trial Home exposed claim-code replacement."
  );
  stage.value = "owner reloaded accepted claim handoff";
  await ownerTrialHome.getByRole("button", { name: "Review tester readout", exact: true }).click();
  const claimHandoff = page.getByRole("region", { name: "Internal synthetic claim handoff", exact: true });
  const claimManagement = claimHandoff.getByLabel("Internal claim code management", { exact: true });
  await waitForVisible(claimManagement.getByText("Participant joined", { exact: true }));
  await waitForVisible(
    claimManagement.locator(".caseproof-invite-claim-heading").getByText("Accepted", { exact: true })
  );
  await waitForVisible(claimManagement.getByText("Not created", { exact: true }));
  const participantIdentity = claimManagement.getByText("Participant identity", { exact: true }).locator("..");
  await waitForVisible(participantIdentity.getByText("Hidden", { exact: true }));
  assert.equal(
    await claimManagement.getByText(/^CPTRIAL-/u).count(),
    0,
    "Owner reload recovered a one-time claim code after participant acceptance."
  );
  assert.equal(
    await claimManagement.getByRole("button", { name: "Replace hidden code", exact: true }).count(),
    0,
    "Accepted claim handoff exposed claim-code replacement."
  );
  stage.value = "owner refreshes participant report-back after completed claim";
  const participantReportBack = claimHandoff.getByRole("region", {
    name: "Owner participant report-back",
    exact: true
  });
  await waitForVisible(participantReportBack);
  const refreshParticipantStatus = participantReportBack.getByRole("button", {
    name: "Refresh participant status",
    exact: true
  });
  await (await waitForEnabled(refreshParticipantStatus)).click();
  await waitForVisible(participantReportBack.getByText("Participant evaluation", { exact: true }));
  await waitForVisible(participantReportBack.getByText("Evaluation recorded", { exact: true }));
  await waitForVisible(
    participantReportBack.getByText(
      "The participant recorded the terminal synthetic evaluation for the current fixed feedback. This is not approval, human verification, staging admission, production access, or PHI authority.",
      { exact: true }
    )
  );
  const participantTotals = participantReportBack.getByLabel("Participant report-back totals", {
    exact: true
  });
  await waitForVisible(participantTotals.getByText("5 of 5", { exact: true }));
  const participantCategories = participantReportBack.getByRole("list", {
    name: "Participant report-back categories",
    exact: true
  });
  assert.equal(
    await participantCategories.getByRole("listitem").count(),
    REPORT_BACK_PROMPT_LABELS.length,
    "Owner participant report-back did not render exactly five bounded categories."
  );
  assert.equal(
    await participantCategories.getByText("Clear", { exact: true }).count(),
    REPORT_BACK_PROMPT_LABELS.length,
    "Owner participant report-back did not render the participant's exact all-clear choices."
  );
  assert.equal(
    await participantReportBack.getByText("Participant identity", { exact: true }).count(),
    0,
    "Owner participant report-back exposed participant identity."
  );
  assert.doesNotMatch(
    (await participantReportBack.textContent()) ?? "",
    /CPTRIAL-|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|synthetic-(?:operator|viewer)-staff|\S+@\S+/iu,
    "Owner participant evaluation signal exposed a participant identifier."
  );
  assert.equal(
    await participantReportBack.getByRole("textbox").count(),
    0,
    "Owner participant report-back exposed free-text input."
  );
  const observationRegion = participantReportBack.getByRole("region", {
    name: "Internal synthetic observation record",
    exact: true
  });
  await waitForVisible(observationRegion);
  stage.value = "owner records minimized internal synthetic observation";
  const observationButton = observationRegion.getByRole("button", {
    name: "Record internal observation",
    exact: true
  });
  await waitForVisible(observationButton);
  assert.equal(await observationButton.isDisabled(), true);
  await observationRegion
    .getByRole("radio", { name: "Assisted rehearsal", exact: true })
    .check();
  await observationRegion
    .getByRole("checkbox", { name: "Finding the trial entry", exact: true })
    .check();
  await observationRegion
    .getByRole("checkbox", { name: "Readout next action", exact: true })
    .check();
  await observationRegion
    .getByRole("checkbox", {
      name: "I confirmed this session used a participant-controlled browser, visible guidance, and synthetic data only.",
      exact: true
    })
    .check();
  const observationResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === "PUT" &&
      url.pathname === SYNTHETIC_TRIAL_INTERNAL_OBSERVATION_PATH
    );
  });
  await (await waitForEnabled(observationButton)).click();
  const observationResponse = await observationResponsePromise;
  assert.equal(observationResponse.status(), 201, "Owner observation save failed.");
  const observationPayload = await observationResponse.json();
  assert.deepEqual(Object.keys(observationPayload ?? {}).sort(), ["observation"]);
  assertMinimizedSyntheticTrialObservation(observationPayload.observation, {
    assertionLabel: "Saved internal synthetic observation"
  });
  await waitForVisible(observationRegion.getByText("Recorded", { exact: true }));
  await waitForVisible(observationRegion.getByText("Finding the trial entry", { exact: true }));
  await waitForVisible(observationRegion.getByText("Readout next action", { exact: true }));
  await waitForVisible(observationRegion.getByText("Not claimed", { exact: true }));
  assert.equal(await observationRegion.getByRole("checkbox").count(), 0);
  assert.equal(await observationRegion.getByRole("textbox").count(), 0);
  assert.doesNotMatch(
    (await observationRegion.textContent()) ?? "",
    /CPTRIAL-|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|synthetic-(?:operator|viewer)-staff|\S+@\S+/iu,
    "Recorded observation view exposed a participant or workspace identifier."
  );
  await assertNoHorizontalOverflow(page, participantReportBack);
  await assertNoHorizontalOverflow(page, observationRegion);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 740 }
  ]) {
    stage.value = `owner recorded observation responsive proof at ${viewport.width}px`;
    await page.setViewportSize(viewport);
    await waitForVisible(observationRegion.getByText("Recorded", { exact: true }));
    await waitForVisible(observationRegion.getByText("Not claimed", { exact: true }));
    await assertNoHorizontalOverflow(page, participantReportBack);
    await assertNoHorizontalOverflow(page, observationRegion);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  stage.value = "owner prepares bounded follow-up retest";
  await waitForVisible(
    ownerTrialHome.getByRole("heading", { name: "Prepare one follow-up retest", exact: true })
  );
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 740 }
  ]) {
    stage.value = `owner follow-up preparation responsive proof at ${viewport.width}px`;
    await page.setViewportSize(viewport);
    await assertSingleTrialHomeAction(ownerTrialHome, "Prepare follow-up retest");
    await assertNoHorizontalOverflow(page, ownerTrialHome);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const prepareResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === "PUT" &&
      url.pathname === SYNTHETIC_TRIAL_FOLLOW_UP_RETEST_PATH
    );
  });
  await (await assertSingleTrialHomeAction(ownerTrialHome, "Prepare follow-up retest")).click();
  const prepareResponse = await prepareResponsePromise;
  assert.equal(prepareResponse.status(), 201, "Owner follow-up retest preparation failed.");
  await waitForVisible(
    ownerTrialHome.getByRole("heading", { name: "Follow-up tester is in Joined", exact: true })
  );
  await waitForVisible(
    ownerTrialHome.getByText(
      "Follow-up retest prepared. The accepted tester remains joined and starts again at Setup; prior fixed friction is retained only for the bounded comparison.",
      { exact: true }
    )
  );
  assert.equal(
    await ownerTrialHome.getByRole("button", { name: "Prepare follow-up retest", exact: true }).count(),
    0,
    "Owner Trial Home exposed a second follow-up preparation action."
  );
  await assertNoHorizontalOverflow(page, ownerTrialHome);
}

async function runFollowUpEvaluatorJourney(page, stage) {
  stage.value = "follow-up participant sign-in at 320px";
  await signIn(page, "operator", "viewer");
  await openInternalSyntheticTest(page, stage);
  const workspace = page.getByLabel("Synthetic workspace runtime");
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  stage.value = "follow-up participant active workspace at 320px";
  await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
  stage.value = "follow-up participant Setup stage at 320px";
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Setup"
  });
  stage.value = "follow-up participant Setup continuation at 320px";
  await waitForVisible(
    trialEntry.getByRole("heading", { name: "Inspect the synthetic demo workflow", exact: true })
  );
  stage.value = "follow-up participant minimized handoff at 320px";
  await waitForVisible(
    trialEntry.getByText("Follow-up retest | Tester joined", { exact: true })
  );
  await assertSingleTrialHomeAction(trialEntry, "Open demo workflow");
  assert.equal(
    await trialEntry.getByRole("button", { name: "Prepare follow-up retest", exact: true }).count(),
    0,
    "Participant follow-up view exposed the owner preparation action."
  );
  assert.equal(
    await page.getByRole("region", { name: "Owner participant report-back", exact: true }).count(),
    0,
    "Participant follow-up view exposed the owner report-back surface."
  );

  stage.value = "follow-up participant completes Setup at 320px";
  await completeInternalSyntheticSetupInspection(page, stage, "follow-up participant");
  await assertTrialHomeStageState(trialEntry, "Setup", "complete");
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Review"
  });
  await assertSingleTrialHomeAction(trialEntry, "Open packet evidence");

  stage.value = "follow-up participant completes packet Review at 320px";
  const guidedReview = page.getByRole("region", {
    name: "Guided synthetic packet review",
    exact: true
  });
  await page.getByRole("button", { name: "Prepare entry preview", exact: true }).click();
  await runNavigationOnlyAction(
    page,
    page.getByRole("button", { name: "Begin guided review", exact: true }),
    guidedReview.getByRole("heading", {
      name: "Confirm the synthetic clinic, lab, case type, and intake stage.",
      exact: true
    }),
    "Follow-up participant packet review",
    { expectedPathname: "/caseproof/internal-test" }
  );
  const reviewQueue = page.getByRole("region", {
    name: "Synthetic workspace packet review progress",
    exact: true
  });
  for (const [index, packetLabel] of ["SYN-TRIAL-001", "SYN-TRIAL-002", "SYN-TRIAL-003"].entries()) {
    stage.value = `follow-up participant completes ${packetLabel} review at 320px`;
    await recordAllSelectedPacketCheckpoints(page, stage, packetLabel);
    await waitForVisible(reviewQueue.getByText(`${(index + 1) * 5} of 15 recorded`, { exact: true }));
    const nextPacketLabel = ["SYN-TRIAL-002", "SYN-TRIAL-003"][index];
    if (nextPacketLabel) {
      await reviewQueue
        .getByRole("button", { name: `Continue ${nextPacketLabel}`, exact: true })
        .click();
      await waitForVisible(guidedReview.getByText(/Step 1 of 5 \| 0 of 5 recorded/u));
    }
  }

  stage.value = "follow-up participant completes handoff rehearsals at 320px";
  await page
    .getByRole("group", { name: "CaseProof view", exact: true })
    .getByRole("button", { name: "Trial", exact: true })
    .click();
  await waitForVisible(
    trialEntry
      .getByRole("heading", { name: "Inspect the route draft before prepare", exact: true })
      .or(trialEntry.getByRole("heading", { name: "Prepare this rehearsal", exact: true }))
      .or(trialEntry.getByRole("button", { name: "Prepare SYN-TRIAL-001 rehearsal", exact: true }))
  );
  const handoffMutations = await recordAllSyntheticManualHandoffRehearsals(page, stage, {
    viewportLabel: "follow-up participant 320px"
  });
  assert.equal(
    handoffMutations.length,
    SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR,
    "Follow-up participant did not add exactly six handoff transition events."
  );
  await assertTrialHomeStageState(trialEntry, "Review", "complete");
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Report-Back"
  });
  assert.equal(
    await trialEntry.getByRole("button").count(),
    1,
    "Trial Home exposed a competing follow-up Report-Back action."
  );

  stage.value = "follow-up participant completes Report-Back at 320px";
  await waitForVisible(
    trialEntry
      .getByRole("heading", { name: "Inspect the synthetic workflow entry", exact: true })
      .or(trialEntry.getByRole("heading", { name: "Answer this report-back choice", exact: true }))
      .or(trialEntry.getByRole("button", { name: /^(?:Continue report-back|Review report-back status)$/u }))
  );
  await completeInternalSyntheticReportBackInspection(page, stage, "follow-up participant");
  await assertTrialHomeStageState(trialEntry, "Report-Back", "complete");
  await assertCaseProofTrialHome(page, {
    accessLabel: "Trial participant",
    currentStage: "Readout"
  });
  assert.equal(
    await trialEntry.getByRole("button").count(),
    1,
    "Trial Home exposed a competing follow-up Readout action."
  );

  stage.value = "follow-up participant reaches Readout at 320px";
  await runSelfGuidedEvaluation(page, stage, "during the bounded follow-up retest at 320px");
  const terminalReadout = page.getByRole("region", {
    name: "CaseProof trial readout section",
    exact: true
  });
  await waitForVisible(terminalReadout.getByText("Evaluation recorded", { exact: true }));
  await waitForVisible(
    trialEntry.getByRole("heading", { name: "Open your Trial Readout", exact: true })
  );
  assert.equal(
    await workspace.getByRole("button", { name: "Reset workspace", exact: true }).count(),
    0,
    "Follow-up participant view exposed owner reset."
  );
  assert.equal(await page.getByText(/^CPTRIAL-/u).count(), 0);
  await assertNoHorizontalOverflow(page);
  await assertNoHorizontalOverflow(page, trialEntry);
  return { handoffTransitionEventCount: handoffMutations.length };
}

async function runOwnerRetestReadoutAndResetJourney(page, stage) {
  stage.value = "owner opens completed follow-up readout";
  await signIn(page, "operator");
  const trialHome = await openInternalSyntheticTest(page, stage);
  const workspace = page.getByLabel("Synthetic workspace runtime");
  stage.value = "owner activates completed follow-up readout";
  try {
    await trialHome
      .getByLabel("CaseProof trial primary action", { exact: true })
      .getByRole("button", { name: "Review tester readout", exact: true })
      .click({ timeout: ACTION_TIMEOUT_MS });
  } catch (error) {
    const boundedStates = [
      "Review retest result",
      "Checking follow-up trial state",
      "Follow-up trial state unavailable",
      "Checking verified trial state",
      "Verified trial state unavailable",
      "Verified trial state could not be loaded",
      "Reconciling verified trial state",
      "Checking trial progress",
      "Checking report-back",
      "Report-back unavailable"
    ];
    let observedState = "no bounded Trial Home state";
    for (const label of boundedStates) {
      const candidate = trialHome.getByText(label, { exact: true }).first();
      if (await candidate.isVisible().catch(() => false)) {
        observedState = label;
        break;
      }
    }
    stage.value = `owner activates completed follow-up readout (${observedState})`;
    throw error;
  }
  const claimHandoff = page.getByRole("region", {
    name: "Internal synthetic claim handoff",
    exact: true
  });
  const participantReportBack = claimHandoff.getByRole("region", {
    name: "Owner participant report-back",
    exact: true
  });
  stage.value = "owner verifies completed follow-up evaluation receipt";
  await waitForVisible(participantReportBack.getByText("Evaluation recorded", { exact: true }));
  const observationRegion = participantReportBack.getByRole("region", {
    name: "Internal synthetic observation record",
    exact: true
  });
  const observationButton = observationRegion.getByRole("button", {
    name: "Record internal observation",
    exact: true
  });
  stage.value = "owner verifies inherited assisted follow-up context";
  const inheritedContext = observationRegion.getByLabel("Inherited facilitated session context", {
    exact: true
  });
  await waitForVisible(inheritedContext.getByText("Assisted rehearsal", { exact: true }));
  assert.equal(
    await observationRegion.getByRole("radio").count(),
    0,
    "Follow-up observation exposed an editable facilitated-session context."
  );
  stage.value = "owner selects fixed follow-up friction categories";
  await observationRegion.getByRole("checkbox", { name: "Workspace setup", exact: true }).check();
  await observationRegion
    .getByRole("checkbox", { name: "Readout next action", exact: true })
    .check();
  await observationRegion
    .getByRole("checkbox", {
      name: "I confirmed this session used a participant-controlled browser, visible guidance, and synthetic data only.",
      exact: true
    })
    .check();
  const observationResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === "PUT" &&
      url.pathname === SYNTHETIC_TRIAL_INTERNAL_OBSERVATION_PATH
    );
  });
  stage.value = "owner records completed follow-up observation";
  await (await waitForEnabled(observationButton)).click();
  assert.equal(
    (await observationResponsePromise).status(),
    201,
    "Owner follow-up observation save failed."
  );

  stage.value = "owner verifies fixed follow-up comparison";
  const comparison = observationRegion.getByRole("region", {
    name: "Follow-up retest comparison",
    exact: true
  });
  await waitForVisible(comparison.getByRole("heading", { name: "Follow-Up Retest Comparison", exact: true }));
  await waitForVisible(comparison.getByText("Resolved from attempt 1", { exact: true }));
  await waitForVisible(comparison.getByText("Repeated in attempt 2", { exact: true }));
  await waitForVisible(comparison.getByText("New in attempt 2", { exact: true }));
  await waitForVisible(comparison.getByText("Finding the trial entry", { exact: true }));
  await waitForVisible(comparison.getByText("Readout next action", { exact: true }));
  await waitForVisible(comparison.getByText("Workspace setup", { exact: true }));
  assert.equal(
    await trialHome.getByRole("button", { name: "Prepare follow-up retest", exact: true }).count(),
    0,
    "Completed follow-up readout exposed a third-attempt action."
  );
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 740 }
  ]) {
    stage.value = `owner follow-up comparison responsive proof at ${viewport.width}px`;
    await page.setViewportSize(viewport);
    await waitForVisible(comparison);
    await assertNoHorizontalOverflow(page, comparison);
    await assertNoHorizontalOverflow(page, workspace);
  }

  stage.value = "owner resets completed follow-up workspace at 320px";
  await workspace.getByRole("button", { name: "Reset workspace", exact: true }).click();
  await waitForVisible(workspace.getByText(/^Ready to create(?: or join)?$/u));
  await assertNoHorizontalOverflow(page, workspace);
}

async function runParticipantResetProof(page, stage) {
  stage.value = "participant workspace removed after owner reset";
  await signIn(page, "operator", "viewer");
  await openCaseProof(page, stage);
  const workspace = page.getByLabel("Synthetic workspace runtime");
  await waitForVisible(workspace.getByText(/^Ready to create(?: or join)?$/u));
  assert.equal(
    await page.getByLabel("Synthetic demo packet inbox", { exact: true }).count(),
    0,
    "The reset participant regained the legacy local packet inbox."
  );
  await waitForVisible(page.getByText("Demo packet inbox closed", { exact: true }));
  const trialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  const workspacePath = trialEntry.getByRole("group", { name: "Trial workspace path", exact: true });
  await waitForVisible(workspacePath);
  assert.equal(
    await trialEntry.getByRole("group", { name: "Join synthetic trial code", exact: true }).count(),
    0,
    "The reset participant retained a stale claim form."
  );
  await workspacePath.getByRole("button", { name: "Join with code", exact: true }).click();
  await waitForVisible(trialEntry.getByRole("group", { name: "Join synthetic trial code", exact: true }));
  await assertNoHorizontalOverflow(page);
  await assertNoHorizontalOverflow(page, trialEntry);
  await assertNoHorizontalOverflow(page, workspace);
}

async function runViewerJourney(page, stage) {
  stage.value = "mobile same-actor viewer sign-in";
  await signIn(page, "viewer", "operator");
  await runPatientJourney(page, stage, "mobile viewer");
  stage.value = "mobile viewer CaseProof boundary";
  await openCaseProof(page, stage);
  await assertNoHorizontalOverflow(page);
  const caseProofView = page.getByRole("group", { name: "CaseProof view" });
  await assertCaseProofTrialHome(page, {
    accessLabel: "Read-only viewer",
    currentStage: null
  });
  assert.equal(
    await page.getByRole("region", { name: "CaseProof module sections", exact: true }).count(),
    0,
    "The Reference catalogue was rendered in the viewer's default Trial view."
  );
  await caseProofView.getByRole("button", { name: "Reference", exact: true }).click();
  await assertCaseProofReferenceReadiness(page, stage);
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  const viewerTrialEntry = page.getByRole("region", { name: "CaseProof Trial Home", exact: true });
  await (await waitForVisible(
    viewerTrialEntry.getByRole("button", { name: "Open Trial Readout", exact: true })
  )).click();
  await assertNoHorizontalOverflow(page);
  const viewerWorkspaceReadout = page.getByRole("region", {
    name: "Synthetic workspace Trial Readout",
    exact: true
  });
  await waitForVisible(viewerWorkspaceReadout.getByText("15 of 15 recorded", { exact: true }));
  await assertNoHorizontalOverflow(page);
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  await (await waitForVisible(
    viewerTrialEntry.getByRole("button", { name: "Workspace details", exact: true })
  )).click();
  const workspace = page.getByLabel("Synthetic workspace runtime");
  await waitForVisible(workspaceRuntimeStatus(workspace, "Workspace active"));
  await waitForVisible(
    page
      .getByRole("region", { name: "Workspace case summaries", exact: true })
      .getByText("3 isolated summaries", { exact: true })
  );
  assert.equal(await workspace.getByRole("button", { name: "Create synthetic workspace", exact: true }).count(), 0);
  assert.equal(await workspace.getByRole("button", { name: "Reset workspace", exact: true }).count(), 0);
  assert.equal(await workspace.getByRole("button", { name: "Claim handoff", exact: true }).count(), 0);
  assert.equal(
    await page
      .getByLabel("Synthetic workspace onboarding progress")
      .getByRole("checkbox", { name: ONBOARDING_LABELS[0], exact: true })
      .isDisabled(),
    true,
    "Viewer onboarding controls were not disabled."
  );

  stage.value = "mobile viewer read-only handoff rehearsal follow-up marker";
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  await (await waitForVisible(
    viewerTrialEntry.getByRole("button", { name: "Workspace details", exact: true })
  )).click();
  await page
    .getByLabel("Synthetic demo packet inbox", { exact: true })
    .getByRole("button", { name: "Open SYN-TRIAL-002", exact: true })
    .click();
  await page.getByRole("button", { name: "Prepare entry preview", exact: true }).click();
  await (await waitForVisible(
    page.getByRole("button", { name: "Review recorded checkpoints", exact: true })
  )).click();
  const viewerHandoffRehearsal = page
    .getByRole("region", { name: "Guided synthetic packet review", exact: true })
    .getByRole("group", { name: "Synthetic manual-handoff rehearsal", exact: true });
  await waitForVisible(
    viewerHandoffRehearsal
      .locator(".caseproof-handoff-rehearsal-heading strong")
      .first()
      .getByText("Recorded", { exact: true })
  );
  const viewerFollowUp = viewerHandoffRehearsal.getByRole("checkbox", {
    name: "Mark follow-up as required for this rehearsal",
    exact: true
  });
  assert.equal(await viewerFollowUp.isChecked(), true, "Viewer did not receive the persisted follow-up marker.");
  assert.equal(await viewerFollowUp.isDisabled(), true, "Viewer could edit the persisted follow-up marker.");
  await waitForVisible(
    viewerHandoffRehearsal.getByText("View only. Follow-up is required.", { exact: true })
  );
  assert.equal(
    await viewerHandoffRehearsal.getByRole("button", { name: /rehearsal/iu }).count(),
    0,
    "Viewer received a handoff rehearsal mutation control."
  );
  await assertNoHorizontalOverflow(page, viewerHandoffRehearsal);

  stage.value = "mobile viewer read-only trial report-back";
  await assertTrialReportBackWriteLocked(page, {
    statusLabel: "View only",
    detailText: "View only. Operators or admins can save fixed synthetic evaluator feedback."
  });
  await caseProofView.getByRole("button", { name: "Trial", exact: true }).click();
  await (await waitForVisible(
    viewerTrialEntry.getByRole("button", { name: /^(?:Open|Review) Trial Readout$/u }).first()
  )).click();
  const viewerSynthesis = page.getByRole("region", {
    name: "Saved trial report-back synthesis",
    exact: true
  });
  await waitForVisible(viewerSynthesis.getByText("1 needs follow-up", { exact: true }));
  const viewerFollowUpWorklist = viewerSynthesis.getByRole("region", {
    name: "Saved trial follow-up worklist",
    exact: true
  });
  await waitForVisible(viewerFollowUpWorklist.getByText("1 open item", { exact: true }));
  await waitForVisible(viewerFollowUpWorklist.getByText("Trial readout", { exact: true }));
  assert.equal(
    await viewerFollowUpWorklist.getByRole("button", { name: "Open Trial Readout", exact: true }).count(),
    1,
    "The same-actor viewer could not open the recorded evaluation while preserving the saved follow-up."
  );
  const viewerTrialReadout = page.getByRole("region", {
    name: "CaseProof trial readout section",
    exact: true
  });
  await runNavigationOnlyAction(
    page,
    viewerFollowUpWorklist.getByRole("button", { name: "Open Trial Readout", exact: true }),
    viewerTrialReadout,
    "Viewer recorded evaluation readout navigation",
    { expectedPathname: "/caseproof/trial" }
  );
  await waitForVisible(viewerTrialReadout.getByText("Evaluation recorded", { exact: true }));
  await waitForVisible(
    viewerTrialReadout.getByText(
      "Trial Readout reached and the synthetic evaluation receipt is recorded for the current saved feedback.",
      { exact: true }
    )
  );

  stage.value = "mobile viewer completed primary trial entry";
  const trialEntry = await assertCaseProofTrialHome(page, {
    accessLabel: "Read-only viewer",
    currentStage: null
  });
  await waitForVisible(trialEntry.getByRole("heading", { name: "Open your Trial Readout", exact: true }));
  assert.equal(
    await trialEntry.getByRole("button", { name: "Start demo", exact: true }).count(),
    0,
    "Completed persisted trial exposed the legacy local demo as the primary action."
  );
  await assertNoHorizontalOverflow(page, trialEntry);
}

async function runGuardedJourney(browser, viewport, journey, stage) {
  const context = await browser.newContext({
    viewport,
    colorScheme: "light",
    reducedMotion: "reduce",
    serviceWorkers: "block",
    permissions: ["clipboard-read", "clipboard-write"]
  });
  let blockedRequests = 0;
  let blockedMutations = 0;
  const clientErrors = [];
  let consoleErrors = 0;
  let pageErrors = 0;
  let serverErrors = 0;
  const expectedClientResponseChecks = [];
  try {
    await context.route("**/*", async (route) => {
      if (!isAllowedBrowserUrl(route.request().url())) {
        blockedRequests += 1;
        await route.abort("blockedbyclient");
        return;
      }
      if (!isAllowedBrowserMutation(route.request())) {
        blockedMutations += 1;
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(ACTION_TIMEOUT_MS);
    page.on("pageerror", () => {
      pageErrors += 1;
    });
    page.on("console", (message) => {
      if (message.type() === "error" && !isExpectedBrowserResourceConsoleError(message)) {
        consoleErrors += 1;
      }
    });
    page.on("response", (response) => {
      if (response.status() >= 400 && response.status() < 500 && isExpectedBrowserClientResponse(response)) {
        expectedClientResponseChecks.push(
          hasExpectedDisabledImprovementBody(response).then((valid) => {
            if (!valid) {
              clientErrors.push(buildSafeBrowserClientFailure(response.status(), true));
            }
          })
        );
      } else if (response.status() >= 400 && response.status() < 500) {
        clientErrors.push(buildSafeBrowserClientFailure(response.status()));
      }
      if (response.status() >= 500) serverErrors += 1;
    });
    const journeyResult = await journey(page, stage);
    await Promise.all(expectedClientResponseChecks);
    stage.value = "browser approved-target safety assertion";
    assert.equal(blockedRequests, 0, "Browser attempted a request outside the approved synthetic target.");
    stage.value = "browser mutation-allowlist safety assertion";
    assert.equal(blockedMutations, 0, "Browser attempted a mutation outside the synthetic lifecycle allowlist.");
    stage.value = clientErrors.length === 0
      ? "browser client-response safety assertion"
      : `browser client-response safety assertion (${[...new Set(clientErrors)].join(", ")})`;
    assert.deepEqual(clientErrors, [], "Browser received an unexpected client error response.");
    stage.value = "browser console safety assertion";
    assert.equal(consoleErrors, 0, "Browser console emitted an error.");
    stage.value = "browser page-error safety assertion";
    assert.equal(pageErrors, 0, "Browser page emitted an unhandled runtime error.");
    stage.value = "browser server-response safety assertion";
    assert.equal(serverErrors, 0, "Browser received an unexpected server error response.");
    return journeyResult;
  } finally {
    await context.close();
  }
}

export async function runCaseProofBrowserSmoke(
  inputEnv = process.env,
  browserType = chromium,
  options = {}
) {
  const profile = String(inputEnv.CASEPROOF_SYNTHETIC_STAGING_PROFILE ?? "exact_local").trim().toLowerCase();
  let approvedTargets = options.approvedTargets ?? { contractVersion: 1, targets: [] };
  if (profile === "hosted_synthetic" && !options.approvedTargets) {
    try {
      approvedTargets = await loadApprovedCaseProofTargets();
    } catch {
      approvedTargets = { contractVersion: 0, targets: [] };
    }
  }
  const plan = buildCaseProofBrowserSmokePlan(inputEnv, approvedTargets);
  if (!plan.ok) {
    return browserResult(false, [], plan.failures.map((failure) => failure.name));
  }
  const hostedTokenBundle = plan.mode === "hosted_synthetic"
    ? (options.hostedTokenBundle ?? loadHostedOidcTokenBundle(inputEnv))
    : undefined;
  if (plan.mode === "hosted_synthetic" && !hostedTokenBundle.ok) {
    return browserResult(false, [], hostedTokenBundle.failures);
  }
  useBrowserSmokeTarget(plan, hostedTokenBundle);

  let browser;
  const stage = { value: "browser launch" };
  try {
    const launchOptions = { headless: true };
    if (plan.mode === "hosted_synthetic") {
      stage.value = "hosted target DNS pinning";
      const resolverRules = await buildPinnedChromiumHostResolverRules(plan, options.resolver ?? {});
      launchOptions.args = [`--host-resolver-rules=${resolverRules}`];
      stage.value = "browser launch";
    }
    browser = await browserType.launch(launchOptions);
    const ownerEvidence = await runGuardedJourney(browser, { width: 1440, height: 900 }, runOperatorJourney, stage);
    requireSyntheticTrialClaimCode(
      ownerEvidence?.claimCode,
      "Owner manual claim code was unavailable for participant browser proof."
    );
    assert.equal(
      ownerEvidence?.handoffTransitionEventCount,
      SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR,
      "Owner browser journey did not add exactly six handoff transition events."
    );
    const participantEvidence = await runGuardedJourney(
      browser,
      { width: 320, height: 740 },
      (page, participantStage) =>
        runUnfamiliarEvaluatorJourney(page, participantStage, ownerEvidence.claimCode),
      stage
    );
    assert.equal(
      validateUnfamiliarEvaluatorEvidence(participantEvidence.evaluatorEvidence).ok,
      true,
      "Scripted evaluator proxy evidence was not exact after the browser journey."
    );
    assert.equal(
      participantEvidence.handoffTransitionEventCount,
      SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR,
      "Participant browser journey did not add exactly six handoff transition events."
    );
    assert.equal(
      participantEvidence.workspaceId,
      ownerEvidence.workspaceId,
      "Replacement claim code joined a different synthetic workspace than its owner handoff."
    );
    await runGuardedJourney(browser, { width: 320, height: 740 }, runViewerJourney, stage);
    await runGuardedJourney(
      browser,
      { width: 1440, height: 900 },
      runOwnerRetestPrepareJourney,
      stage
    );
    const followUpEvidence = await runGuardedJourney(
      browser,
      { width: 320, height: 740 },
      runFollowUpEvaluatorJourney,
      stage
    );
    assert.equal(
      followUpEvidence.handoffTransitionEventCount,
      SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITIONS_PER_REPORT_BACK_ACTOR,
      "Follow-up participant browser journey did not add exactly six handoff transition events."
    );
    assert.equal(
      ownerEvidence.handoffTransitionEventCount +
        participantEvidence.handoffTransitionEventCount +
        followUpEvidence.handoffTransitionEventCount,
      SYNTHETIC_STAGING_BROWSER_HANDOFF_TRANSITION_EVENT_COUNT,
      "Browser rehearsal did not add exactly 18 handoff transition events before rollback."
    );
    stage.value = "restart isolated owner browser after participant follow-up";
    await browser.close();
    browser = await browserType.launch(launchOptions);
    await runGuardedJourney(
      browser,
      { width: 1440, height: 900 },
      runOwnerRetestReadoutAndResetJourney,
      stage
    );
    await runGuardedJourney(browser, { width: 320, height: 740 }, runParticipantResetProof, stage);
    await runGuardedJourney(
      browser,
      { width: 390, height: 844 },
      runMobileOperatorWorkspaceJourney,
      stage
    );
    return browserResult(true, plan.checks);
  } catch (error) {
    if (inputEnv.CASEPROOF_BROWSER_SMOKE_DEBUG === "1") {
      process.stderr.write(
        `[caseproof-browser-smoke] ${stage.value}\nRaw browser errors are suppressed because they can contain claim codes, tokens, or callback URLs.\n`
      );
    }
    return browserResult(false, [], [
      `browser rehearsal did not complete at ${stage.value}`,
      classifyBrowserFailure(error)
    ]);
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

export function formatCaseProofBrowserSmokeResult(result) {
  const lines = [
    result.ok
      ? "PASS: CaseProof synthetic staging browser rehearsal passed."
      : "FAIL: CaseProof synthetic staging browser rehearsal failed.",
    ...result.checks.map((check) => `- ${check}`),
    ...result.failures.map((failure) => `- ${failure}`)
  ];
  return `${lines.join("\n")}\n`;
}

export async function main(inputEnv = process.env) {
  const result = await runCaseProofBrowserSmoke(inputEnv);
  process.stdout.write(formatCaseProofBrowserSmokeResult(result));
  return result.ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then((code) => {
    process.exitCode = code;
  });
}
