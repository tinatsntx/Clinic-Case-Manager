import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import {
  CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES,
  CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS,
  CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES,
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS,
  CASEPROOF_SYNTHETIC_TRIAL_PARTICIPANT_STAGES,
  CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
  type CaseProofSyntheticTrialWorkspaceStore
} from "../platform/caseProofSyntheticTrialWorkspaceStore.js";

const ROUTE = "/v1/caseproof/synthetic-trial-workspace";
const INVITATION_ROUTE = `${ROUTE}/invitation`;
const INVITE_PREVIEW_ROUTE = `${ROUTE}/invite-preview`;
const INVITATION_ACCEPT_ROUTE = "/v1/caseproof/synthetic-trial-invitations/accept";
const ONBOARDING_PROGRESS_ROUTE = `${ROUTE}/onboarding-progress`;
const CASE_SUMMARIES_ROUTE = `${ROUTE}/case-summaries`;
const LAB_ROUTE = `${ROUTE}/lab-route`;
const REVIEW_PROGRESS_ROUTE = `${ROUTE}/review-progress`;
const MISSING_INFORMATION_RESOLUTION_ROUTE = `${ROUTE}/missing-information-resolution`;
const PRODUCTION_HOLD_CHOICE_ROUTE = `${ROUTE}/production-hold-choice`;
const HANDOFF_REHEARSALS_ROUTE = `${ROUTE}/handoff-rehearsals`;
const REPORT_BACK_ROUTE = `${ROUTE}/report-back`;
const PARTICIPANT_REPORT_BACK_ROUTE = `${ROUTE}/participant-report-back`;
const EVALUATION_RECEIPT_ROUTE = `${ROUTE}/evaluation-receipt`;
const OBSERVATION_ROUTE = `${ROUTE}/internal-observation`;
const FOLLOW_UP_RETEST_ROUTE = `${ROUTE}/follow-up-retest`;
const SNAPSHOT_ROUTE = `${ROUTE}/snapshot`;

const INVITE_PREVIEW = {
  contractVersion: 1,
  mode: "internal_synthetic_invite_simulation",
  scope: "current_actor_workspace",
  ownerReview: "required",
  landing: "caseproof_trial_start",
  recipientAccess: "none",
  delivery: "disabled",
  workspaceProvisioning: "not_provisioned",
  externalSharing: "disabled",
  production: "closed",
  phi: "excluded",
  uploads: "excluded",
  exchange: "excluded",
  aiRuntime: "excluded"
} as const;

type SyntheticTrialWorkspaceConfig = AppConfig & {
  caseProofSyntheticTrialWorkspaceEnabled: boolean;
  caseProofSyntheticCaseSummariesEnabled: boolean;
  caseProofSyntheticTrialReviewProgressEnabled: boolean;
  caseProofSyntheticTrialMissingInformationResolutionEnabled: boolean;
  caseProofSyntheticTrialProductionHoldChoiceEnabled: boolean;
  caseProofSyntheticTrialHandoffRehearsalEnabled: boolean;
  caseProofLabDirectoryEnabled: boolean;
};

export type MinimizedSyntheticTrialWorkspace = {
  workspaceId: string;
  accountKind: "demo";
  environment: "demo";
  synthetic: true;
  membershipRole: "owner" | "operator";
};

export type MinimizedSyntheticTrialInvitation = {
  invitationId: string;
  workspaceId: string;
  status: "pending" | "accepted" | "revoked";
  participantRole: "operator";
  delivery: "manual_code_only";
  publicLink: "disabled";
  createdAt: string;
  acceptedAt: string | null;
};

export type MinimizedSyntheticTrialWorkspaceOnboardingProgress = {
  workspaceId: string;
  completedStepIds: string[];
  revision: number;
};

export type MinimizedSyntheticTrialCaseSummary = {
  summaryId: string;
  displayOrder: number;
  summaryLabel: string;
  caseType: string;
  workflowStatus: "needs_review" | "ready" | "completed";
  priority: "routine" | "urgent" | "rush";
  readinessStatus: "missing_information" | "ready_for_review" | "reference_complete";
};

export type MinimizedSyntheticTrialLabRoute = {
  labDirectoryEntryId: string;
  displayName: "Synthetic Review Lab";
  routeMode: "manual_review";
  manualPacketAllowed: true;
  seamlessExchangeEligible: false;
  synthetic: true;
};

export type MinimizedSyntheticTrialLabRouteSummaryBinding = {
  summaryId: string;
  displayOrder: number;
  labDirectoryEntryId: string;
};

export type MinimizedSyntheticTrialLabRouteResponse = {
  workspaceId: string;
  labRoute: MinimizedSyntheticTrialLabRoute;
  summaryBindings: MinimizedSyntheticTrialLabRouteSummaryBinding[];
};

export type MinimizedSyntheticTrialReviewProgress = {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  completedCheckpointIds: string[];
  revision: number;
};

export type MinimizedSyntheticTrialMissingInformationResolution = {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  resolutionState: "recorded";
  revision: 1;
  sourceReviewRevision: number;
};

export type MinimizedSyntheticTrialProductionHoldChoice = {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  choice: "hold_for_missing_information" | "continue_human_review";
  revision: number;
  sourceReviewRevision: number;
  sourceResolutionRevision: 1;
};

export type MinimizedSyntheticTrialHandoffRehearsal = {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  labDirectoryEntryId: string;
  state: "not_started" | "rehearsal_prepared" | "rehearsal_recorded";
  followUpRequired: boolean;
  revision: number;
};

export type MinimizedSyntheticTrialReportBack = {
  workspaceId: string;
  workflowClarity: "unanswered" | "clear" | "needs_follow_up";
  packetEvidenceClarity: "unanswered" | "clear" | "needs_follow_up";
  missingInformationClarity: "unanswered" | "clear" | "needs_follow_up";
  routeOwnerClarity: "unanswered" | "clear" | "needs_follow_up";
  trialReadoutClarity: "unanswered" | "clear" | "needs_follow_up";
  revision: number;
};

export type MinimizedSyntheticTrialParticipantReportBack = {
  workspaceId: string;
  participantStatus: "not_invited" | "claim_pending" | "joined";
  stage: (typeof CASEPROOF_SYNTHETIC_TRIAL_PARTICIPANT_STAGES)[number];
  reportBack: MinimizedSyntheticTrialReportBack | null;
  evaluationReceipt: MinimizedSyntheticTrialEvaluationReceipt | null;
  observation: MinimizedSyntheticTrialObservation | null;
};

export type MinimizedSyntheticTrialObservation = {
  workspaceId: string;
  contractVersion: 1;
  observationVersion: 1 | 2;
  status: "recorded";
  sourceReportBackRevision: number;
  frictionCategories: Array<
    (typeof CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES)[number]
  >;
  facilitatedSessionContext:
    | (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number]
    | "not_recorded";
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

export type MinimizedSyntheticTrialFollowUpRetest = {
  workspaceId: string;
  contractVersion: 1;
  retestVersion: 1;
  status: "prepared";
  sourceReportBackRevision: number;
  focusCategories: Array<
    (typeof CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES)[number]
  >;
  facilitatedSessionContext:
    | (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number]
    | "not_recorded";
  preparedAt: string;
  attempt: 2;
  attemptLimit: 2;
  observationScope: "facilitated_internal_synthetic";
  independentHumanIdentity: "not_proven";
  outsideLabValidation: "not_claimed";
  approval: "not_granted";
  production: "closed";
  phi: "excluded";
};

export type MinimizedSyntheticTrialEvaluationReceipt = {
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

export type MinimizedSyntheticTrialWorkspaceSnapshot = {
  workspace: MinimizedSyntheticTrialWorkspace;
  participantStatus: "not_invited" | "claim_pending" | "joined";
  onboardingProgress: MinimizedSyntheticTrialWorkspaceOnboardingProgress;
  caseSummaries: MinimizedSyntheticTrialCaseSummary[];
  labRoute: MinimizedSyntheticTrialLabRoute;
  summaryBindings: MinimizedSyntheticTrialLabRouteSummaryBinding[];
  reviewProgress: MinimizedSyntheticTrialReviewProgress[];
  handoffRehearsals: MinimizedSyntheticTrialHandoffRehearsal[];
  reportBackState: "locked" | "ready";
  reportBack: MinimizedSyntheticTrialReportBack | null;
  evaluationReceipt: MinimizedSyntheticTrialEvaluationReceipt | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const CLAIM_CODE_PATTERN = /^CPTRIAL-[A-Z2-9]{24}$/u;
const QUOTED_UUID_PATTERN =
  /^"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"$/iu;
const QUOTED_ONBOARDING_PROGRESS_ETAG_PATTERN =
  /^"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(0|[1-9][0-9]*)"$/iu;
const QUOTED_REVIEW_PROGRESS_ETAG_PATTERN =
  /^"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(0|[1-9][0-9]*)"$/iu;
const ONBOARDING_STEP_IDS: ReadonlySet<string> = new Set(CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS);
const REVIEW_CHECKPOINT_IDS: ReadonlySet<string> = new Set(
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
);
const HANDOFF_REHEARSAL_STATES: ReadonlySet<string> = new Set(
  CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES
);
const REPORT_BACK_CHOICES: ReadonlySet<string> = new Set(CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES);
const OBSERVATION_FRICTION_CATEGORIES: ReadonlySet<string> = new Set(
  CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES
);

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function protectActorScopedResponse(reply: FastifyReply): void {
  reply.header("Cache-Control", "no-store, private");
  const vary = new Set(
    String(reply.getHeader("Vary") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  );
  vary.add("Authorization");
  vary.add("X-Dev-User");
  vary.add("X-Dev-Role");
  reply.header("Vary", Array.from(vary).join(", "));
}

function hasQuery(request: FastifyRequest): boolean {
  return Object.keys(request.query as Record<string, unknown>).length > 0;
}

function hasBody(request: FastifyRequest): boolean {
  if (request.body !== undefined) {
    return true;
  }
  const contentLength = request.headers["content-length"];
  if (contentLength !== undefined && contentLength !== "0") {
    return true;
  }
  return request.headers["transfer-encoding"] !== undefined;
}

function invalidRequest(reply: FastifyReply) {
  return reply.code(400).send({ error: "invalid_request" });
}

function minimizeWorkspace(workspace: unknown): MinimizedSyntheticTrialWorkspace | null {
  if (typeof workspace !== "object" || workspace === null) {
    return null;
  }
  const candidate = workspace as Record<string, unknown>;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    candidate.accountKind !== "demo" ||
    candidate.environment !== "demo" ||
    candidate.synthetic !== true ||
    !["owner", "operator"].includes(String(candidate.membershipRole))
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    accountKind: "demo",
    environment: "demo",
    synthetic: true,
    membershipRole: candidate.membershipRole as MinimizedSyntheticTrialWorkspace["membershipRole"]
  };
}

function minimizeInvitation(invitation: unknown): MinimizedSyntheticTrialInvitation | null {
  if (typeof invitation !== "object" || invitation === null || Array.isArray(invitation)) {
    return null;
  }
  const candidate = invitation as Record<string, unknown>;
  if (
    typeof candidate.invitationId !== "string" ||
    !UUID_PATTERN.test(candidate.invitationId) ||
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    !["pending", "accepted", "revoked"].includes(String(candidate.status)) ||
    candidate.participantRole !== "operator" ||
    candidate.delivery !== "manual_code_only" ||
    candidate.publicLink !== "disabled" ||
    typeof candidate.createdAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/iu.test(candidate.createdAt) ||
    !(
      candidate.acceptedAt === null ||
      (typeof candidate.acceptedAt === "string" && /^\d{4}-\d{2}-\d{2}T/iu.test(candidate.acceptedAt))
    )
  ) {
    return null;
  }
  return {
    invitationId: candidate.invitationId,
    workspaceId: candidate.workspaceId,
    status: candidate.status as MinimizedSyntheticTrialInvitation["status"],
    participantRole: "operator",
    delivery: "manual_code_only",
    publicLink: "disabled",
    createdAt: candidate.createdAt,
    acceptedAt: candidate.acceptedAt as string | null
  };
}

function minimizeOnboardingProgress(
  progress: unknown
): MinimizedSyntheticTrialWorkspaceOnboardingProgress | null {
  if (typeof progress !== "object" || progress === null) {
    return null;
  }
  const candidate = progress as Record<string, unknown>;
  const revision = candidate.revision;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    !Array.isArray(candidate.completedStepIds) ||
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  ) {
    return null;
  }
  const completedStepIds = candidate.completedStepIds;
  if (
    !completedStepIds.every((stepId) => typeof stepId === "string" && ONBOARDING_STEP_IDS.has(stepId)) ||
    new Set(completedStepIds).size !== completedStepIds.length
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    completedStepIds: [...completedStepIds],
    revision
  };
}

function onboardingProgressEtag(progress: MinimizedSyntheticTrialWorkspaceOnboardingProgress): string {
  return `"${progress.workspaceId}:${progress.revision}"`;
}

function minimizeCaseSummary(summary: unknown): MinimizedSyntheticTrialCaseSummary | null {
  if (typeof summary !== "object" || summary === null || Array.isArray(summary)) {
    return null;
  }
  const candidate = summary as Record<string, unknown>;
  if (
    typeof candidate.summaryId !== "string" ||
    !UUID_PATTERN.test(candidate.summaryId) ||
    typeof candidate.displayOrder !== "number" ||
    !Number.isSafeInteger(candidate.displayOrder) ||
    candidate.displayOrder < 1 ||
    candidate.displayOrder > 3 ||
    typeof candidate.summaryLabel !== "string" ||
    candidate.summaryLabel.trim() !== candidate.summaryLabel ||
    candidate.summaryLabel.length < 1 ||
    candidate.summaryLabel.length > 120 ||
    typeof candidate.caseType !== "string" ||
    candidate.caseType.trim() !== candidate.caseType ||
    candidate.caseType.length < 1 ||
    candidate.caseType.length > 80 ||
    !["needs_review", "ready", "completed"].includes(String(candidate.workflowStatus)) ||
    !["routine", "urgent", "rush"].includes(String(candidate.priority)) ||
    !["missing_information", "ready_for_review", "reference_complete"].includes(
      String(candidate.readinessStatus)
    )
  ) {
    return null;
  }
  return {
    summaryId: candidate.summaryId,
    displayOrder: candidate.displayOrder,
    summaryLabel: candidate.summaryLabel,
    caseType: candidate.caseType,
    workflowStatus: candidate.workflowStatus as MinimizedSyntheticTrialCaseSummary["workflowStatus"],
    priority: candidate.priority as MinimizedSyntheticTrialCaseSummary["priority"],
    readinessStatus: candidate.readinessStatus as MinimizedSyntheticTrialCaseSummary["readinessStatus"]
  };
}

function minimizeLabRouteResponse(result: unknown): MinimizedSyntheticTrialLabRouteResponse | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return null;
  }
  const candidate = result as Record<string, unknown>;
  const labRoute = candidate.labRoute;
  const summaryBindings = candidate.summaryBindings;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    typeof labRoute !== "object" ||
    labRoute === null ||
    Array.isArray(labRoute) ||
    !Array.isArray(summaryBindings) ||
    summaryBindings.length !== 3
  ) {
    return null;
  }

  const route = labRoute as Record<string, unknown>;
  if (
    typeof route.labDirectoryEntryId !== "string" ||
    !UUID_PATTERN.test(route.labDirectoryEntryId) ||
    route.displayName !== "Synthetic Review Lab" ||
    route.routeMode !== "manual_review" ||
    route.manualPacketAllowed !== true ||
    route.seamlessExchangeEligible !== false ||
    route.synthetic !== true
  ) {
    return null;
  }

  const bindings = summaryBindings.map((binding, index) => {
    if (typeof binding !== "object" || binding === null || Array.isArray(binding)) {
      return null;
    }
    const value = binding as Record<string, unknown>;
    if (
      typeof value.summaryId !== "string" ||
      !UUID_PATTERN.test(value.summaryId) ||
      value.displayOrder !== index + 1 ||
      value.labDirectoryEntryId !== route.labDirectoryEntryId
    ) {
      return null;
    }
    return {
      summaryId: value.summaryId,
      displayOrder: value.displayOrder,
      labDirectoryEntryId: value.labDirectoryEntryId
    } as MinimizedSyntheticTrialLabRouteSummaryBinding;
  });
  if (
    bindings.some((binding) => binding === null) ||
    new Set(bindings.map((binding) => binding?.summaryId)).size !== bindings.length
  ) {
    return null;
  }

  return {
    workspaceId: candidate.workspaceId,
    labRoute: {
      labDirectoryEntryId: route.labDirectoryEntryId,
      displayName: "Synthetic Review Lab",
      routeMode: "manual_review",
      manualPacketAllowed: true,
      seamlessExchangeEligible: false,
      synthetic: true
    },
    summaryBindings: bindings as MinimizedSyntheticTrialLabRouteSummaryBinding[]
  };
}

function minimizeReviewProgress(progress: unknown): MinimizedSyntheticTrialReviewProgress | null {
  if (typeof progress !== "object" || progress === null || Array.isArray(progress)) {
    return null;
  }
  const candidate = progress as Record<string, unknown>;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    typeof candidate.summaryId !== "string" ||
    !UUID_PATTERN.test(candidate.summaryId) ||
    typeof candidate.displayOrder !== "number" ||
    !Number.isSafeInteger(candidate.displayOrder) ||
    candidate.displayOrder < 1 ||
    candidate.displayOrder > 3 ||
    !Array.isArray(candidate.completedCheckpointIds) ||
    candidate.completedCheckpointIds.some(
      (checkpointId) => typeof checkpointId !== "string" || !REVIEW_CHECKPOINT_IDS.has(checkpointId)
    ) ||
    new Set(candidate.completedCheckpointIds).size !== candidate.completedCheckpointIds.length ||
    typeof candidate.revision !== "number" ||
    !Number.isSafeInteger(candidate.revision) ||
    candidate.revision < 0
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    summaryId: candidate.summaryId,
    displayOrder: candidate.displayOrder,
    completedCheckpointIds: [...candidate.completedCheckpointIds] as string[],
    revision: candidate.revision
  };
}

function reviewProgressEtag(progress: MinimizedSyntheticTrialReviewProgress): string {
  return `"${progress.workspaceId}:${progress.summaryId}:${progress.revision}"`;
}

function minimizeMissingInformationResolution(
  resolution: unknown
): MinimizedSyntheticTrialMissingInformationResolution | null {
  if (typeof resolution !== "object" || resolution === null || Array.isArray(resolution)) {
    return null;
  }
  const candidate = resolution as Record<string, unknown>;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    typeof candidate.summaryId !== "string" ||
    !UUID_PATTERN.test(candidate.summaryId) ||
    candidate.displayOrder !== 1 ||
    candidate.resolutionState !== "recorded" ||
    candidate.revision !== 1 ||
    typeof candidate.sourceReviewRevision !== "number" ||
    !Number.isSafeInteger(candidate.sourceReviewRevision) ||
    candidate.sourceReviewRevision < 1
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    summaryId: candidate.summaryId,
    displayOrder: 1,
    resolutionState: "recorded",
    revision: 1,
    sourceReviewRevision: candidate.sourceReviewRevision
  };
}

function minimizeProductionHoldChoice(
  productionHoldChoice: unknown
): MinimizedSyntheticTrialProductionHoldChoice | null {
  if (
    typeof productionHoldChoice !== "object" ||
    productionHoldChoice === null ||
    Array.isArray(productionHoldChoice)
  ) {
    return null;
  }
  const candidate = productionHoldChoice as Record<string, unknown>;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    typeof candidate.summaryId !== "string" ||
    !UUID_PATTERN.test(candidate.summaryId) ||
    candidate.displayOrder !== 1 ||
    (candidate.choice !== "hold_for_missing_information" &&
      candidate.choice !== "continue_human_review") ||
    typeof candidate.revision !== "number" ||
    !Number.isSafeInteger(candidate.revision) ||
    candidate.revision < 1 ||
    typeof candidate.sourceReviewRevision !== "number" ||
    !Number.isSafeInteger(candidate.sourceReviewRevision) ||
    candidate.sourceReviewRevision < 1 ||
    candidate.sourceResolutionRevision !== 1
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    summaryId: candidate.summaryId,
    displayOrder: 1,
    choice: candidate.choice,
    revision: candidate.revision,
    sourceReviewRevision: candidate.sourceReviewRevision,
    sourceResolutionRevision: 1
  };
}

function minimizeHandoffRehearsal(
  rehearsal: unknown
): MinimizedSyntheticTrialHandoffRehearsal | null {
  if (typeof rehearsal !== "object" || rehearsal === null || Array.isArray(rehearsal)) {
    return null;
  }
  const candidate = rehearsal as Record<string, unknown>;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    typeof candidate.summaryId !== "string" ||
    !UUID_PATTERN.test(candidate.summaryId) ||
    typeof candidate.displayOrder !== "number" ||
    !Number.isSafeInteger(candidate.displayOrder) ||
    candidate.displayOrder < 1 ||
    candidate.displayOrder > 3 ||
    typeof candidate.labDirectoryEntryId !== "string" ||
    !UUID_PATTERN.test(candidate.labDirectoryEntryId) ||
    typeof candidate.state !== "string" ||
    !HANDOFF_REHEARSAL_STATES.has(candidate.state) ||
    typeof candidate.followUpRequired !== "boolean" ||
    typeof candidate.revision !== "number" ||
    !Number.isSafeInteger(candidate.revision) ||
    candidate.revision < 0 ||
    candidate.revision > 2 ||
    !(
      (candidate.state === "not_started" && candidate.revision === 0) ||
      (candidate.state === "rehearsal_prepared" && candidate.revision === 1) ||
      (candidate.state === "rehearsal_recorded" && candidate.revision === 2)
    )
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    summaryId: candidate.summaryId,
    displayOrder: candidate.displayOrder,
    labDirectoryEntryId: candidate.labDirectoryEntryId,
    state: candidate.state as MinimizedSyntheticTrialHandoffRehearsal["state"],
    followUpRequired: candidate.followUpRequired,
    revision: candidate.revision
  };
}

function handoffRehearsalEtag(rehearsal: MinimizedSyntheticTrialHandoffRehearsal): string {
  return `"${rehearsal.workspaceId}:${rehearsal.summaryId}:${rehearsal.revision}"`;
}

function minimizeReportBack(reportBack: unknown): MinimizedSyntheticTrialReportBack | null {
  if (typeof reportBack !== "object" || reportBack === null || Array.isArray(reportBack)) {
    return null;
  }
  const candidate = reportBack as Record<string, unknown>;
  const values = [
    candidate.workflowClarity,
    candidate.packetEvidenceClarity,
    candidate.missingInformationClarity,
    candidate.routeOwnerClarity,
    candidate.trialReadoutClarity
  ];
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    !values.every((value) => typeof value === "string" && REPORT_BACK_CHOICES.has(value)) ||
    typeof candidate.revision !== "number" ||
    !Number.isSafeInteger(candidate.revision) ||
    candidate.revision < 0 ||
    (candidate.revision === 0 && values.some((value) => value !== "unanswered"))
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    workflowClarity: candidate.workflowClarity as MinimizedSyntheticTrialReportBack["workflowClarity"],
    packetEvidenceClarity:
      candidate.packetEvidenceClarity as MinimizedSyntheticTrialReportBack["packetEvidenceClarity"],
    missingInformationClarity:
      candidate.missingInformationClarity as MinimizedSyntheticTrialReportBack["missingInformationClarity"],
    routeOwnerClarity: candidate.routeOwnerClarity as MinimizedSyntheticTrialReportBack["routeOwnerClarity"],
    trialReadoutClarity:
      candidate.trialReadoutClarity as MinimizedSyntheticTrialReportBack["trialReadoutClarity"],
    revision: candidate.revision
  };
}

function minimizedReportBackIsFullyAnswered(
  reportBack: MinimizedSyntheticTrialReportBack
): boolean {
  return (
    reportBack.revision >= 1 &&
    [
      reportBack.workflowClarity,
      reportBack.packetEvidenceClarity,
      reportBack.missingInformationClarity,
      reportBack.routeOwnerClarity,
      reportBack.trialReadoutClarity
    ].every((choice) => choice !== "unanswered")
  );
}

function minimizeEvaluationReceipt(
  evaluationReceipt: unknown
): MinimizedSyntheticTrialEvaluationReceipt | null {
  if (
    typeof evaluationReceipt !== "object" ||
    evaluationReceipt === null ||
    Array.isArray(evaluationReceipt)
  ) {
    return null;
  }
  const candidate = evaluationReceipt as Record<string, unknown>;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    candidate.contractVersion !== 1 ||
    candidate.receiptType !== "synthetic_trial_evaluation" ||
    candidate.status !== "recorded" ||
    candidate.evaluationVersion !== 1 ||
    candidate.synthetic !== true ||
    typeof candidate.sourceReportBackRevision !== "number" ||
    !Number.isSafeInteger(candidate.sourceReportBackRevision) ||
    candidate.sourceReportBackRevision < 1 ||
    typeof candidate.recordedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/iu.test(candidate.recordedAt) ||
    Number.isNaN(Date.parse(candidate.recordedAt)) ||
    candidate.approval !== "not_granted" ||
    candidate.humanVerification !== "not_proven" ||
    candidate.staging !== "not_started" ||
    candidate.production !== "closed" ||
    candidate.phi !== "excluded"
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    contractVersion: 1,
    receiptType: "synthetic_trial_evaluation",
    status: "recorded",
    evaluationVersion: 1,
    synthetic: true,
    sourceReportBackRevision: candidate.sourceReportBackRevision,
    recordedAt: candidate.recordedAt,
    approval: "not_granted",
    humanVerification: "not_proven",
    staging: "not_started",
    production: "closed",
    phi: "excluded"
  };
}

function minimizeObservation(
  observation: unknown
): MinimizedSyntheticTrialObservation | null {
  if (
    typeof observation !== "object" ||
    observation === null ||
    Array.isArray(observation)
  ) {
    return null;
  }
  const candidate = observation as Record<string, unknown>;
  const sessionConditions = candidate.sessionConditions;
  const frictionCategories = candidate.frictionCategories;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    candidate.contractVersion !== 1 ||
    ![1, 2].includes(Number(candidate.observationVersion)) ||
    candidate.status !== "recorded" ||
    typeof candidate.sourceReportBackRevision !== "number" ||
    !Number.isSafeInteger(candidate.sourceReportBackRevision) ||
    candidate.sourceReportBackRevision < 1 ||
    !Array.isArray(frictionCategories) ||
    frictionCategories.length >
      CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.length ||
    frictionCategories.some(
      (category) => typeof category !== "string" || !OBSERVATION_FRICTION_CATEGORIES.has(category)
    ) ||
    new Set(frictionCategories).size !== frictionCategories.length ||
    !(
      (candidate.observationVersion === 1 &&
        candidate.facilitatedSessionContext === "not_recorded") ||
      (candidate.observationVersion === 2 &&
        typeof candidate.facilitatedSessionContext === "string" &&
        CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS.includes(
          candidate.facilitatedSessionContext as
            (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number]
        ))
    ) ||
    typeof sessionConditions !== "object" ||
    sessionConditions === null ||
    Array.isArray(sessionConditions) ||
    Object.keys(sessionConditions).length !== 3 ||
    (sessionConditions as Record<string, unknown>).participantControlledBrowser !== true ||
    (sessionConditions as Record<string, unknown>).visibleGuidanceOnly !== true ||
    (sessionConditions as Record<string, unknown>).syntheticDataOnly !== true ||
    typeof candidate.recordedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/iu.test(candidate.recordedAt) ||
    Number.isNaN(Date.parse(candidate.recordedAt)) ||
    candidate.observationScope !== "facilitated_internal_synthetic" ||
    candidate.independentHumanIdentity !== "not_proven" ||
    candidate.outsideLabValidation !== "not_claimed" ||
    candidate.approval !== "not_granted" ||
    candidate.production !== "closed" ||
    candidate.phi !== "excluded"
  ) {
    return null;
  }
  const categories = CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter(
    (category) => frictionCategories.includes(category)
  );
  return {
    workspaceId: candidate.workspaceId,
    contractVersion: 1,
    observationVersion: candidate.observationVersion as 1 | 2,
    status: "recorded",
    sourceReportBackRevision: candidate.sourceReportBackRevision,
    frictionCategories: categories,
    facilitatedSessionContext: candidate.facilitatedSessionContext as
      | (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number]
      | "not_recorded",
    sessionConditions: {
      participantControlledBrowser: true,
      visibleGuidanceOnly: true,
      syntheticDataOnly: true
    },
    recordedAt: candidate.recordedAt,
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded"
  };
}

function minimizeFollowUpRetest(
  followUpRetest: unknown
): MinimizedSyntheticTrialFollowUpRetest | null {
  if (
    typeof followUpRetest !== "object" ||
    followUpRetest === null ||
    Array.isArray(followUpRetest)
  ) {
    return null;
  }
  const candidate = followUpRetest as Record<string, unknown>;
  const focusCategories = candidate.focusCategories;
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    candidate.contractVersion !== 1 ||
    candidate.retestVersion !== 1 ||
    candidate.status !== "prepared" ||
    typeof candidate.sourceReportBackRevision !== "number" ||
    !Number.isSafeInteger(candidate.sourceReportBackRevision) ||
    candidate.sourceReportBackRevision < 1 ||
    !Array.isArray(focusCategories) ||
    focusCategories.length < 1 ||
    focusCategories.length >
      CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.length ||
    focusCategories.some(
      (category) =>
        typeof category !== "string" || !OBSERVATION_FRICTION_CATEGORIES.has(category)
    ) ||
    new Set(focusCategories).size !== focusCategories.length ||
    !(
      candidate.facilitatedSessionContext === "not_recorded" ||
      (typeof candidate.facilitatedSessionContext === "string" &&
        CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS.includes(
          candidate.facilitatedSessionContext as
            (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number]
        ))
    ) ||
    typeof candidate.preparedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/iu.test(candidate.preparedAt) ||
    Number.isNaN(Date.parse(candidate.preparedAt)) ||
    candidate.attempt !== 2 ||
    candidate.attemptLimit !== 2 ||
    candidate.observationScope !== "facilitated_internal_synthetic" ||
    candidate.independentHumanIdentity !== "not_proven" ||
    candidate.outsideLabValidation !== "not_claimed" ||
    candidate.approval !== "not_granted" ||
    candidate.production !== "closed" ||
    candidate.phi !== "excluded"
  ) {
    return null;
  }
  const categories = CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter(
    (category) => focusCategories.includes(category)
  );
  return {
    workspaceId: candidate.workspaceId,
    contractVersion: 1,
    retestVersion: 1,
    status: "prepared",
    sourceReportBackRevision: candidate.sourceReportBackRevision,
    focusCategories: categories,
    facilitatedSessionContext: candidate.facilitatedSessionContext as
      | (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number]
      | "not_recorded",
    preparedAt: candidate.preparedAt,
    attempt: 2,
    attemptLimit: 2,
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded"
  };
}

function minimizeParticipantReportBack(
  participantReportBack: unknown
): MinimizedSyntheticTrialParticipantReportBack | null {
  if (
    typeof participantReportBack !== "object" ||
    participantReportBack === null ||
    Array.isArray(participantReportBack)
  ) {
    return null;
  }
  const candidate = participantReportBack as Record<string, unknown>;
  const minimizedReportBack =
    candidate.reportBack === null ? null : minimizeReportBack(candidate.reportBack);
  const minimizedEvaluationReceipt =
    candidate.evaluationReceipt === null
      ? null
      : minimizeEvaluationReceipt(candidate.evaluationReceipt);
  const minimizedObservation =
    candidate.observation === null ? null : minimizeObservation(candidate.observation);
  if (
    typeof candidate.workspaceId !== "string" ||
    !UUID_PATTERN.test(candidate.workspaceId) ||
    !["not_invited", "claim_pending", "joined"].includes(
      String(candidate.participantStatus)
    ) ||
    !CASEPROOF_SYNTHETIC_TRIAL_PARTICIPANT_STAGES.includes(
      candidate.stage as (typeof CASEPROOF_SYNTHETIC_TRIAL_PARTICIPANT_STAGES)[number]
    ) ||
    (candidate.participantStatus === "not_invited" && candidate.stage !== "not_prepared") ||
    (candidate.participantStatus === "claim_pending" && candidate.stage !== "ready_for_tester") ||
    (candidate.participantStatus === "joined" &&
      !["joined", "setup", "review", "report_back", "readout"].includes(
        String(candidate.stage)
      )) ||
    (candidate.reportBack === null) !== (minimizedReportBack === null) ||
    (candidate.evaluationReceipt === null) !== (minimizedEvaluationReceipt === null) ||
    (candidate.observation === null) !== (minimizedObservation === null) ||
    (candidate.participantStatus !== "joined" && minimizedReportBack !== null) ||
    (candidate.participantStatus !== "joined" && minimizedEvaluationReceipt !== null) ||
    (candidate.participantStatus !== "joined" && minimizedObservation !== null) ||
    (!["report_back", "readout"].includes(String(candidate.stage)) &&
      minimizedReportBack !== null) ||
    (candidate.stage === "readout" && minimizedEvaluationReceipt === null) ||
    (candidate.stage !== "readout" && minimizedEvaluationReceipt !== null) ||
    (candidate.stage !== "readout" && minimizedObservation !== null) ||
    (minimizedReportBack !== null &&
      minimizedReportBack.workspaceId !== candidate.workspaceId) ||
    (minimizedEvaluationReceipt !== null &&
      (minimizedReportBack === null ||
        minimizedEvaluationReceipt.workspaceId !== candidate.workspaceId ||
        minimizedEvaluationReceipt.sourceReportBackRevision !== minimizedReportBack.revision ||
        !minimizedReportBackIsFullyAnswered(minimizedReportBack))) ||
    (minimizedObservation !== null &&
      (minimizedEvaluationReceipt === null ||
        minimizedObservation.workspaceId !== candidate.workspaceId ||
        minimizedObservation.sourceReportBackRevision !==
          minimizedEvaluationReceipt.sourceReportBackRevision))
  ) {
    return null;
  }
  return {
    workspaceId: candidate.workspaceId,
    participantStatus:
      candidate.participantStatus as MinimizedSyntheticTrialParticipantReportBack["participantStatus"],
    stage: candidate.stage as MinimizedSyntheticTrialParticipantReportBack["stage"],
    reportBack: minimizedReportBack,
    evaluationReceipt: minimizedEvaluationReceipt,
    observation: minimizedObservation
  };
}

function minimizeSnapshot(snapshot: unknown): MinimizedSyntheticTrialWorkspaceSnapshot | null {
  if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) {
    return null;
  }
  const candidate = snapshot as Record<string, unknown>;
  const workspace = minimizeWorkspace(candidate.workspace);
  const onboardingProgress = minimizeOnboardingProgress(candidate.onboardingProgress);
  const lab = minimizeLabRouteResponse({
    workspaceId: workspace?.workspaceId,
    labRoute: candidate.labRoute,
    summaryBindings: candidate.summaryBindings
  });
  const caseSummaries = Array.isArray(candidate.caseSummaries)
    ? candidate.caseSummaries.map(minimizeCaseSummary)
    : [];
  const reviewProgress = Array.isArray(candidate.reviewProgress)
    ? candidate.reviewProgress.map(minimizeReviewProgress)
    : [];
  const handoffRehearsals = Array.isArray(candidate.handoffRehearsals)
    ? candidate.handoffRehearsals.map(minimizeHandoffRehearsal)
    : [];
  const currentReportBack =
    candidate.reportBack === null ? null : minimizeReportBack(candidate.reportBack);
  const currentEvaluationReceipt =
    candidate.evaluationReceipt === null
      ? null
      : minimizeEvaluationReceipt(candidate.evaluationReceipt);
  if (
    workspace === null ||
    onboardingProgress === null ||
    onboardingProgress.workspaceId !== workspace.workspaceId ||
    lab === null ||
    lab.workspaceId !== workspace.workspaceId ||
    !["not_invited", "claim_pending", "joined"].includes(String(candidate.participantStatus)) ||
    (candidate.reportBackState !== "locked" && candidate.reportBackState !== "ready") ||
    (candidate.reportBackState === "locked") !== (candidate.reportBack === null) ||
    (candidate.reportBack === null) !== (currentReportBack === null) ||
    (currentReportBack !== null && currentReportBack.workspaceId !== workspace.workspaceId) ||
    (candidate.evaluationReceipt === null) !== (currentEvaluationReceipt === null) ||
    (currentEvaluationReceipt !== null &&
      (currentReportBack === null ||
        currentEvaluationReceipt.workspaceId !== workspace.workspaceId ||
        currentEvaluationReceipt.sourceReportBackRevision !== currentReportBack.revision ||
        !minimizedReportBackIsFullyAnswered(currentReportBack))) ||
    caseSummaries.length !== 3 ||
    reviewProgress.length !== 3 ||
    handoffRehearsals.length !== 3 ||
    caseSummaries.some((summary) => summary === null) ||
    reviewProgress.some((progress) => progress === null) ||
    handoffRehearsals.some((rehearsal) => rehearsal === null)
  ) {
    return null;
  }
  const summaries = caseSummaries as MinimizedSyntheticTrialCaseSummary[];
  const progress = reviewProgress as MinimizedSyntheticTrialReviewProgress[];
  const rehearsals = handoffRehearsals as MinimizedSyntheticTrialHandoffRehearsal[];
  const onboardingComplete =
    onboardingProgress.completedStepIds.length ===
      CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.length &&
    CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.every(
      (stepId, index) => onboardingProgress.completedStepIds[index] === stepId
    );
  const reviewComplete = progress.every(
    (entry) =>
      entry.completedCheckpointIds.length ===
        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length &&
      CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.every(
        (checkpointId, index) => entry.completedCheckpointIds[index] === checkpointId
      )
  );
  const rehearsalsComplete = rehearsals.every(
    (entry) => entry.state === "rehearsal_recorded"
  );
  const reportBackReady = candidate.reportBackState === "ready";
  if (
    (workspace.membershipRole === "operator" && candidate.participantStatus !== "joined") ||
    summaries.some((summary, index) => summary.displayOrder !== index + 1) ||
    progress.some(
      (entry, index) =>
        entry.workspaceId !== workspace.workspaceId ||
        entry.summaryId !== summaries[index]?.summaryId ||
        entry.displayOrder !== summaries[index]?.displayOrder
    ) ||
    rehearsals.some(
      (entry, index) =>
        entry.workspaceId !== workspace.workspaceId ||
        entry.summaryId !== summaries[index]?.summaryId ||
        entry.displayOrder !== summaries[index]?.displayOrder ||
        entry.labDirectoryEntryId !== lab.labRoute.labDirectoryEntryId
    ) ||
    lab.summaryBindings.some(
      (binding, index) =>
        binding.summaryId !== summaries[index]?.summaryId ||
        binding.displayOrder !== summaries[index]?.displayOrder
    ) ||
    rehearsals.some((entry) => entry.state === "not_started" && entry.followUpRequired) ||
    reportBackReady !== (onboardingComplete && reviewComplete && rehearsalsComplete)
  ) {
    return null;
  }
  return {
    workspace,
    participantStatus: candidate.participantStatus as MinimizedSyntheticTrialWorkspaceSnapshot["participantStatus"],
    onboardingProgress,
    caseSummaries: summaries,
    labRoute: lab.labRoute,
    summaryBindings: lab.summaryBindings,
    reviewProgress: progress,
    handoffRehearsals: rehearsals,
    reportBackState: candidate.reportBackState as MinimizedSyntheticTrialWorkspaceSnapshot["reportBackState"],
    reportBack: currentReportBack,
    evaluationReceipt: currentEvaluationReceipt
  };
}

function sendSnapshotLookupResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["getSnapshotForActor"]>>
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_snapshot_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const snapshot = minimizeSnapshot(result.snapshot);
  return snapshot === null
    ? reply.code(409).send({ error: "conflict" })
    : reply.send(snapshot);
}

function reportBackEtag(reportBack: MinimizedSyntheticTrialReportBack): string {
  return `"${reportBack.workspaceId}:${reportBack.revision}"`;
}

function sendCaseSummaryLookupResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["listCaseSummariesForActor"]>>
) {
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_case_summary_store_unavailable" });
  }
  if (result.status !== "ready") {
    return reply.code(404).send({ error: "not_found" });
  }
  const summaries = result.summaries.map(minimizeCaseSummary);
  if (
    summaries.some((summary) => summary === null) ||
    summaries.length !== 3 ||
    !UUID_PATTERN.test(result.workspaceId)
  ) {
    return reply.code(404).send({ error: "not_found" });
  }
  return reply.send({
    workspaceId: result.workspaceId,
    summaries: summaries as MinimizedSyntheticTrialCaseSummary[]
  });
}

function sendLabRouteLookupResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["getLabRouteForActor"]>>
) {
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_lab_route_store_unavailable" });
  }
  if (result.status !== "ready") {
    return reply.code(404).send({ error: "not_found" });
  }
  const minimized = minimizeLabRouteResponse(result);
  return minimized === null
    ? reply.code(404).send({ error: "not_found" })
    : reply.send(minimized);
}

function sendReviewProgressLookupResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["listReviewProgressForActor"]>>
) {
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_review_progress_store_unavailable" });
  }
  if (result.status !== "ready") {
    return reply.code(404).send({ error: "not_found" });
  }
  const progress = result.progress.map(minimizeReviewProgress);
  if (
    progress.some((entry) => entry === null) ||
    progress.length !== 3 ||
    !UUID_PATTERN.test(result.workspaceId) ||
    progress.some((entry, index) =>
      entry === null ||
      entry.workspaceId !== result.workspaceId ||
      entry.displayOrder !== index + 1
    ) ||
    new Set(progress.map((entry) => entry?.summaryId)).size !== progress.length
  ) {
    return reply.code(404).send({ error: "not_found" });
  }
  return reply.send({
    workspaceId: result.workspaceId,
    progress: progress as MinimizedSyntheticTrialReviewProgress[]
  });
}

function sendReviewProgressSaveResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["saveReviewProgressForActor"]>>
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "prerequisite_required" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_review_progress_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const progress = minimizeReviewProgress(result.progress);
  if (!progress) {
    return reply.code(409).send({ error: "conflict" });
  }
  reply.header("ETag", reviewProgressEtag(progress));
  return reply.send({ progress });
}

function sendMissingInformationResolutionLookupResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["getMissingInformationResolutionForParticipantActor"]
      >
    >
  >
) {
  if (result.status === "unavailable") {
    return reply.code(503).send({
      error: "synthetic_trial_missing_information_resolution_store_unavailable"
    });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  if (result.status !== "ready") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (!UUID_PATTERN.test(result.workspaceId)) {
    return reply.code(409).send({ error: "conflict" });
  }
  const resolution =
    result.resolution === null
      ? null
      : minimizeMissingInformationResolution(result.resolution);
  if (
    result.resolution !== null &&
    (resolution === null || resolution.workspaceId !== result.workspaceId)
  ) {
    return reply.code(409).send({ error: "conflict" });
  }
  return reply.send({ workspaceId: result.workspaceId, resolution });
}

function sendMissingInformationResolutionSaveResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["saveMissingInformationResolutionForParticipantActor"]
      >
    >
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "prerequisite_required" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({
      error: "synthetic_trial_missing_information_resolution_store_unavailable"
    });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const resolution = minimizeMissingInformationResolution(result.resolution);
  if (!resolution) {
    return reply.code(409).send({ error: "conflict" });
  }
  return reply.code(result.status === "saved" ? 201 : 200).send({ resolution });
}

function productionHoldChoiceEtag(productionHoldChoice: MinimizedSyntheticTrialProductionHoldChoice): string {
  return `"${productionHoldChoice.workspaceId}:${productionHoldChoice.summaryId}:${productionHoldChoice.revision}"`;
}

function sendProductionHoldChoiceLookupResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["getProductionHoldChoiceForParticipantActor"]
      >
    >
  >
) {
  if (result.status === "unavailable") {
    return reply.code(503).send({
      error: "synthetic_trial_production_hold_choice_store_unavailable"
    });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  if (result.status !== "ready") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (!UUID_PATTERN.test(result.workspaceId)) {
    return reply.code(409).send({ error: "conflict" });
  }
  const productionHoldChoice =
    result.productionHoldChoice === null
      ? null
      : minimizeProductionHoldChoice(result.productionHoldChoice);
  if (
    result.productionHoldChoice !== null &&
    (productionHoldChoice === null || productionHoldChoice.workspaceId !== result.workspaceId)
  ) {
    return reply.code(409).send({ error: "conflict" });
  }
  return reply.send({ workspaceId: result.workspaceId, productionHoldChoice });
}

function sendProductionHoldChoiceSaveResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["saveProductionHoldChoiceForParticipantActor"]
      >
    >
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "prerequisite_required" });
  }
  if (result.status === "invalid_transition") {
    return reply.code(409).send({ error: "invalid_transition" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({
      error: "synthetic_trial_production_hold_choice_store_unavailable"
    });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const productionHoldChoice = minimizeProductionHoldChoice(result.productionHoldChoice);
  if (!productionHoldChoice) {
    return reply.code(409).send({ error: "conflict" });
  }
  reply.header("ETag", productionHoldChoiceEtag(productionHoldChoice));
  return reply.code(result.status === "saved" ? 201 : 200).send({ productionHoldChoice });
}

function sendHandoffRehearsalLookupResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["listHandoffRehearsalsForActor"]>>
) {
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_handoff_rehearsal_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  if (result.status !== "ready") {
    return reply.code(404).send({ error: "not_found" });
  }
  const rehearsals = result.rehearsals.map(minimizeHandoffRehearsal);
  const labDirectoryEntryIds = new Set(
    rehearsals.map((rehearsal) => rehearsal?.labDirectoryEntryId)
  );
  if (
    rehearsals.some((rehearsal) => rehearsal === null) ||
    rehearsals.length !== 3 ||
    !UUID_PATTERN.test(result.workspaceId) ||
    rehearsals.some(
      (rehearsal, index) =>
        rehearsal === null ||
        rehearsal.workspaceId !== result.workspaceId ||
        rehearsal.displayOrder !== index + 1
    ) ||
    new Set(rehearsals.map((rehearsal) => rehearsal?.summaryId)).size !== rehearsals.length ||
    labDirectoryEntryIds.size !== 1
  ) {
    return reply.code(409).send({ error: "conflict" });
  }
  return reply.send({
    workspaceId: result.workspaceId,
    rehearsals: rehearsals as MinimizedSyntheticTrialHandoffRehearsal[]
  });
}

function sendHandoffRehearsalSaveResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["saveHandoffRehearsalForActor"]>>
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "handoff_rehearsal_prerequisite_required" });
  }
  if (result.status === "invalid_transition") {
    return reply.code(409).send({ error: "handoff_rehearsal_transition_invalid" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_handoff_rehearsal_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const rehearsal = minimizeHandoffRehearsal(result.rehearsal);
  if (!rehearsal) {
    return reply.code(409).send({ error: "conflict" });
  }
  reply.header("ETag", handoffRehearsalEtag(rehearsal));
  return reply.send({ rehearsal });
}

function sendReportBackLookupResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["getReportBackForActor"]>>>
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "report_back_prerequisite_required" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_report_back_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const reportBack = minimizeReportBack(result.reportBack);
  if (!reportBack) {
    return reply.code(409).send({ error: "conflict" });
  }
  reply.header("ETag", reportBackEtag(reportBack));
  return reply.send({ reportBack });
}

function sendParticipantReportBackLookupResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<
        CaseProofSyntheticTrialWorkspaceStore["getParticipantReportBackForOwnerActor"]
      >
    >
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "unavailable") {
    return reply
      .code(503)
      .send({ error: "synthetic_trial_participant_report_back_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const participantReportBack = minimizeParticipantReportBack(
    result.participantReportBack
  );
  return participantReportBack === null
    ? reply.code(409).send({ error: "conflict" })
    : reply.send(participantReportBack);
}

function sendReportBackSaveResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["saveReportBackForActor"]>>>
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "report_back_prerequisite_required" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_report_back_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const reportBack = minimizeReportBack(result.reportBack);
  if (!reportBack) {
    return reply.code(409).send({ error: "conflict" });
  }
  reply.header("ETag", reportBackEtag(reportBack));
  return reply.send({ reportBack });
}

function sendEvaluationReceiptSaveResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<CaseProofSyntheticTrialWorkspaceStore["saveEvaluationReceiptForActor"]>
    >
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "evaluation_receipt_prerequisite_required" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_evaluation_receipt_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const evaluationReceipt = minimizeEvaluationReceipt(result.evaluationReceipt);
  return evaluationReceipt === null
    ? reply.code(409).send({ error: "conflict" })
    : reply.send({ evaluationReceipt });
}

function sendObservationSaveResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<CaseProofSyntheticTrialWorkspaceStore["saveObservationForOwnerActor"]>
    >
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "synthetic_trial_observation_prerequisite_required" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_observation_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const observation = minimizeObservation(result.observation);
  return observation === null
    ? reply.code(409).send({ error: "conflict" })
    : reply.code(result.status === "saved" ? 201 : 200).send({ observation });
}

function sendFollowUpRetestLookupResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<CaseProofSyntheticTrialWorkspaceStore["getFollowUpRetestForActor"]>
    >
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_follow_up_retest_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const followUpRetest =
    result.followUpRetest === null
      ? null
      : minimizeFollowUpRetest(result.followUpRetest);
  return (result.followUpRetest === null) === (followUpRetest === null)
    ? reply.send({ followUpRetest })
    : reply.code(409).send({ error: "conflict" });
}

function sendFollowUpRetestPrepareResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<CaseProofSyntheticTrialWorkspaceStore["prepareFollowUpRetestForOwnerActor"]>
    >
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "prerequisite_required") {
    return reply.code(409).send({ error: "synthetic_trial_follow_up_retest_prerequisite_required" });
  }
  if (result.status === "attempt_limit_reached") {
    return reply.code(409).send({ error: "synthetic_trial_follow_up_retest_attempt_limit_reached" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_follow_up_retest_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const followUpRetest = minimizeFollowUpRetest(result.followUpRetest);
  if (followUpRetest === null) {
    return reply.code(409).send({ error: "conflict" });
  }
  reply.header(
    "ETag",
    `"${followUpRetest.workspaceId}:${followUpRetest.sourceReportBackRevision}:${followUpRetest.retestVersion}"`
  );
  return reply
    .code(result.status === "prepared" ? 201 : 200)
    .send({ followUpRetest });
}

function sendLookupResult(reply: FastifyReply, result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["getForActor"]>>) {
  if (result.status === "not_found") {
    return reply.send({ workspace: null });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const workspace = minimizeWorkspace(result.workspace);
  return workspace
    ? reply.send({ workspace })
    : reply.code(409).send({ error: "conflict" });
}

function sendInvitationLookupResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["getInvitationForOwnerActor"]>>>
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  if (result.invitation === null) {
    return reply.send({ invitation: null });
  }
  const invitation = minimizeInvitation(result.invitation);
  return invitation
    ? reply.send({ invitation })
    : reply.code(409).send({ error: "conflict" });
}

function sendInvitationCreateResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["createInvitationForOwnerActor"]>>>
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
  }
  if (result.status === "already_exists" || result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const invitation = minimizeInvitation(result.invitation);
  return invitation && CLAIM_CODE_PATTERN.test(result.claimCode)
    ? reply.code(201).send({ invitation, claimCode: result.claimCode })
    : reply.code(409).send({ error: "conflict" });
}

function sendInvitationRevokeResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["revokeInvitationForOwnerActor"]>>>
) {
  if (result.status === "revoked") {
    return reply.code(204).send();
  }
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
  }
  return reply.code(409).send({ error: "conflict" });
}

function sendInvitationReplaceResult(
  reply: FastifyReply,
  result: Awaited<
    ReturnType<
      NonNullable<CaseProofSyntheticTrialWorkspaceStore["replacePendingInvitationForOwnerActor"]>
    >
  >
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const invitation = minimizeInvitation(result.invitation);
  return invitation && CLAIM_CODE_PATTERN.test(result.claimCode)
    ? reply.send({ invitation, claimCode: result.claimCode })
    : reply.code(409).send({ error: "conflict" });
}

function sendInvitationAcceptResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<NonNullable<CaseProofSyntheticTrialWorkspaceStore["acceptInvitationForActor"]>>>
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
  }
  if (
    result.status === "already_active" ||
    result.status === "already_accepted" ||
    result.status === "ambiguous"
  ) {
    return reply.code(409).send({ error: "conflict" });
  }
  const workspace = minimizeWorkspace(result.workspace);
  return workspace
    ? reply.send({ workspace })
    : reply.code(409).send({ error: "conflict" });
}

function sendInvitePreviewResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["getForActor"]>>
) {
  if (result.status === "not_found") {
    return reply.code(409).send({ error: "workspace_required" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const workspace = minimizeWorkspace(result.workspace);
  return workspace
    ? reply.send({ workspaceId: workspace.workspaceId, preview: INVITE_PREVIEW })
    : reply.code(409).send({ error: "conflict" });
}

function sendCreateResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["createForActor"]>>
) {
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const workspace = minimizeWorkspace(result.workspace);
  return workspace
    ? reply
        .code(result.status === "created" ? 201 : 200)
        .send({ workspace, created: result.status === "created" })
    : reply.code(409).send({ error: "conflict" });
}

function sendResetResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["resetForActor"]>>
) {
  if (result.status === "reset") {
    return reply.code(204).send();
  }
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  return reply.code(409).send({ error: "conflict" });
}

function sendOnboardingProgressLookupResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["getOnboardingProgressForActor"]>>
) {
  if (result.status === "not_found") {
    return reply.send({ progress: null });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const progress = minimizeOnboardingProgress(result.progress);
  if (!progress) {
    return reply.code(409).send({ error: "conflict" });
  }
  reply.header("ETag", onboardingProgressEtag(progress));
  return reply.send({ progress });
}

function sendOnboardingProgressSaveResult(
  reply: FastifyReply,
  result: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["saveOnboardingProgressForActor"]>>
) {
  if (result.status === "not_found") {
    return reply.code(404).send({ error: "not_found" });
  }
  if (result.status === "stale") {
    return reply.code(412).send({ error: "precondition_failed" });
  }
  if (result.status === "unavailable") {
    return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
  }
  if (result.status === "ambiguous") {
    return reply.code(409).send({ error: "conflict" });
  }
  const progress = minimizeOnboardingProgress(result.progress);
  if (!progress) {
    return reply.code(409).send({ error: "conflict" });
  }
  reply.header("ETag", onboardingProgressEtag(progress));
  return reply.send({ progress });
}

function expectedWorkspaceId(request: FastifyRequest): string | null | undefined {
  const header = request.headers["if-match"];
  if (header === undefined) {
    return null;
  }
  if (Array.isArray(header) || typeof header !== "string") {
    return undefined;
  }

  const match = QUOTED_UUID_PATTERN.exec(header.trim());
  return match?.[1] ?? undefined;
}

function expectedInvitationId(request: FastifyRequest): string | null | undefined {
  return expectedWorkspaceId(request);
}

function expectedOnboardingProgressVersion(
  request: FastifyRequest
): { workspaceId: string; revision: number } | null | undefined {
  const header = request.headers["if-match"];
  if (header === undefined) {
    return null;
  }
  if (Array.isArray(header) || typeof header !== "string") {
    return undefined;
  }

  const match = QUOTED_ONBOARDING_PROGRESS_ETAG_PATTERN.exec(header.trim());
  if (!match) {
    return undefined;
  }
  const revision = Number(match[2]);
  return Number.isSafeInteger(revision) ? { workspaceId: match[1], revision } : undefined;
}

function completedOnboardingStepIds(request: FastifyRequest): string[] | null {
  if (typeof request.body !== "object" || request.body === null || Array.isArray(request.body)) {
    return null;
  }
  const body = request.body as Record<string, unknown>;
  if (Object.keys(body).length !== 1 || !Object.hasOwn(body, "completedStepIds") || !Array.isArray(body.completedStepIds)) {
    return null;
  }
  const completedStepIds = body.completedStepIds;
  if (
    !completedStepIds.every((stepId) => typeof stepId === "string" && ONBOARDING_STEP_IDS.has(stepId)) ||
    new Set(completedStepIds).size !== completedStepIds.length
  ) {
    return null;
  }
  return [...completedStepIds];
}

function invitationClaimCode(request: FastifyRequest): string | null {
  if (typeof request.body !== "object" || request.body === null || Array.isArray(request.body)) {
    return null;
  }
  const body = request.body as Record<string, unknown>;
  if (Object.keys(body).length !== 1 || !Object.hasOwn(body, "claimCode")) {
    return null;
  }
  return typeof body.claimCode === "string" && CLAIM_CODE_PATTERN.test(body.claimCode)
    ? body.claimCode
    : null;
}

function expectedReportBackVersion(
  request: FastifyRequest
): { workspaceId: string; revision: number } | null | undefined {
  return expectedOnboardingProgressVersion(request);
}

function reportBackChoices(
  request: FastifyRequest
): Readonly<{
  workflowClarity: string;
  packetEvidenceClarity: string;
  missingInformationClarity: string;
  routeOwnerClarity: string;
  trialReadoutClarity: string;
}> | null {
  if (typeof request.body !== "object" || request.body === null || Array.isArray(request.body)) {
    return null;
  }
  const body = request.body as Record<string, unknown>;
  const keys = [
    "workflowClarity",
    "packetEvidenceClarity",
    "missingInformationClarity",
    "routeOwnerClarity",
    "trialReadoutClarity"
  ] as const;
  if (
    Object.keys(body).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(body, key) && typeof body[key] === "string" && REPORT_BACK_CHOICES.has(body[key]))
  ) {
    return null;
  }
  return {
    workflowClarity: body.workflowClarity as string,
    packetEvidenceClarity: body.packetEvidenceClarity as string,
    missingInformationClarity: body.missingInformationClarity as string,
    routeOwnerClarity: body.routeOwnerClarity as string,
    trialReadoutClarity: body.trialReadoutClarity as string
  };
}

function observationInput(
  request: FastifyRequest
): Readonly<{
  frictionCategories: string[];
  facilitatedSessionContext:
    (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number];
  sessionConditions: {
    participantControlledBrowser: true;
    visibleGuidanceOnly: true;
    syntheticDataOnly: true;
  };
}> | null {
  if (typeof request.body !== "object" || request.body === null || Array.isArray(request.body)) {
    return null;
  }
  const body = request.body as Record<string, unknown>;
  const conditions = body.sessionConditions;
  const frictionCategories = body.frictionCategories;
  const facilitatedSessionContext = body.facilitatedSessionContext;
  if (
    Object.keys(body).length !== 3 ||
    !Object.hasOwn(body, "frictionCategories") ||
    !Object.hasOwn(body, "facilitatedSessionContext") ||
    !Object.hasOwn(body, "sessionConditions") ||
    !Array.isArray(frictionCategories) ||
    frictionCategories.length >
      CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.length ||
    frictionCategories.some(
      (category) => typeof category !== "string" || !OBSERVATION_FRICTION_CATEGORIES.has(category)
    ) ||
    new Set(frictionCategories).size !== frictionCategories.length ||
    typeof facilitatedSessionContext !== "string" ||
    !CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS.includes(
      facilitatedSessionContext as
        (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number]
    ) ||
    typeof conditions !== "object" ||
    conditions === null ||
    Array.isArray(conditions) ||
    Object.keys(conditions).length !== 3 ||
    (conditions as Record<string, unknown>).participantControlledBrowser !== true ||
    (conditions as Record<string, unknown>).visibleGuidanceOnly !== true ||
    (conditions as Record<string, unknown>).syntheticDataOnly !== true
  ) {
    return null;
  }
  return Object.freeze({
    frictionCategories: CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter(
      (category) => frictionCategories.includes(category)
    ),
    facilitatedSessionContext: facilitatedSessionContext as
      (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number],
    sessionConditions: Object.freeze({
      participantControlledBrowser: true,
      visibleGuidanceOnly: true,
      syntheticDataOnly: true
    })
  });
}

function expectedReviewProgressVersion(
  request: FastifyRequest
): { workspaceId: string; summaryId: string; revision: number } | null | undefined {
  const header = request.headers["if-match"];
  if (header === undefined) {
    return null;
  }
  if (Array.isArray(header) || typeof header !== "string") {
    return undefined;
  }
  const match = QUOTED_REVIEW_PROGRESS_ETAG_PATTERN.exec(header.trim());
  if (!match) {
    return undefined;
  }
  const revision = Number(match[3]);
  return Number.isSafeInteger(revision)
    ? { workspaceId: match[1], summaryId: match[2], revision }
    : undefined;
}

function completedReviewCheckpointIds(request: FastifyRequest): string[] | null {
  if (typeof request.body !== "object" || request.body === null || Array.isArray(request.body)) {
    return null;
  }
  const body = request.body as Record<string, unknown>;
  if (
    Object.keys(body).length !== 1 ||
    !Object.hasOwn(body, "completedCheckpointIds") ||
    !Array.isArray(body.completedCheckpointIds)
  ) {
    return null;
  }
  const checkpointIds = body.completedCheckpointIds;
  if (
    checkpointIds.some(
      (checkpointId) => typeof checkpointId !== "string" || !REVIEW_CHECKPOINT_IDS.has(checkpointId)
    ) ||
    new Set(checkpointIds).size !== checkpointIds.length
  ) {
    return null;
  }
  return [...checkpointIds] as string[];
}

function reviewSummaryId(request: FastifyRequest): string | null {
  const params = request.params as Record<string, unknown>;
  return Object.keys(params).length === 1 && typeof params.summaryId === "string" && UUID_PATTERN.test(params.summaryId)
    ? params.summaryId
    : null;
}

function productionHoldChoiceBody(
  request: FastifyRequest
): (typeof CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES)[number] | null {
  if (typeof request.body !== "object" || request.body === null || Array.isArray(request.body)) {
    return null;
  }
  const body = request.body as Record<string, unknown>;
  if (Object.keys(body).length !== 1 || !Object.hasOwn(body, "choice")) {
    return null;
  }
  return CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES.includes(
    body.choice as (typeof CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES)[number]
  )
    ? (body.choice as (typeof CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES)[number])
    : null;
}

function expectedHandoffRehearsalVersion(
  request: FastifyRequest
): { workspaceId: string; summaryId: string; revision: number } | null | undefined {
  return expectedReviewProgressVersion(request);
}

function handoffRehearsalUpdate(
  request: FastifyRequest
): Readonly<{ state: string; followUpRequired: boolean }> | null {
  if (typeof request.body !== "object" || request.body === null || Array.isArray(request.body)) {
    return null;
  }
  const body = request.body as Record<string, unknown>;
  if (
    Object.keys(body).length !== 2 ||
    !Object.hasOwn(body, "state") ||
    !Object.hasOwn(body, "followUpRequired") ||
    typeof body.state !== "string" ||
    !HANDOFF_REHEARSAL_STATES.has(body.state) ||
    typeof body.followUpRequired !== "boolean"
  ) {
    return null;
  }
  return Object.freeze({
    state: body.state,
    followUpRequired: body.followUpRequired
  });
}

export function registerCaseProofSyntheticTrialWorkspaceRoutes(
  app: FastifyInstance,
  config: SyntheticTrialWorkspaceConfig,
  store?: CaseProofSyntheticTrialWorkspaceStore
): void {
  app.get(
    SNAPSHOT_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofLabDirectoryEnabled ||
          !config.caseProofSyntheticTrialHandoffRehearsalEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store?.getSnapshotForActor) {
        return reply.code(503).send({ error: "synthetic_trial_snapshot_store_unavailable" });
      }
      return sendSnapshotLookupResult(reply, await store.getSnapshotForActor(request.actor!.id));
    }
  );

  app.get(
    HANDOFF_REHEARSALS_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofLabDirectoryEnabled ||
          !config.caseProofSyntheticTrialHandoffRehearsalEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply
          .code(503)
          .send({ error: "synthetic_trial_handoff_rehearsal_store_unavailable" });
      }
      return sendHandoffRehearsalLookupResult(
        reply,
        await store.listHandoffRehearsalsForActor(request.actor!.id)
      );
    }
  );

  app.put(
    `${HANDOFF_REHEARSALS_ROUTE}/:summaryId`,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofLabDirectoryEnabled ||
          !config.caseProofSyntheticTrialHandoffRehearsalEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request)) {
        return invalidRequest(reply);
      }
      const summaryId = reviewSummaryId(request);
      const update = handoffRehearsalUpdate(request);
      const expected = expectedHandoffRehearsalVersion(request);
      if (!summaryId || !update || expected === undefined) {
        return invalidRequest(reply);
      }
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expected.summaryId !== summaryId) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply
          .code(503)
          .send({ error: "synthetic_trial_handoff_rehearsal_store_unavailable" });
      }
      return sendHandoffRehearsalSaveResult(
        reply,
        await store.saveHandoffRehearsalForActor(
          request.actor!.id,
          summaryId,
          update.state,
          update.followUpRequired,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );

  app.get(
    PARTICIPANT_REPORT_BACK_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store?.getParticipantReportBackForOwnerActor) {
        return reply
          .code(503)
          .send({ error: "synthetic_trial_participant_report_back_store_unavailable" });
      }
      return sendParticipantReportBackLookupResult(
        reply,
        await store.getParticipantReportBackForOwnerActor(request.actor!.id)
      );
    }
  );

  app.get(
    REPORT_BACK_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store?.getReportBackForActor) {
        return reply.code(503).send({ error: "synthetic_trial_report_back_store_unavailable" });
      }
      return sendReportBackLookupResult(reply, await store.getReportBackForActor(request.actor!.id));
    }
  );

  app.put(
    REPORT_BACK_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request)) {
        return invalidRequest(reply);
      }
      const choices = reportBackChoices(request);
      const expected = expectedReportBackVersion(request);
      if (!choices || expected === undefined) {
        return invalidRequest(reply);
      }
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (!store?.saveReportBackForActor) {
        return reply.code(503).send({ error: "synthetic_trial_report_back_store_unavailable" });
      }
      return sendReportBackSaveResult(
        reply,
        await store.saveReportBackForActor(
          request.actor!.id,
          choices,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );

  app.put(
    EVALUATION_RECEIPT_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofSyntheticTrialHandoffRehearsalEnabled ||
          !config.caseProofLabDirectoryEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      const expected = expectedReportBackVersion(request);
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expected === undefined) {
        return invalidRequest(reply);
      }
      if (!store?.saveEvaluationReceiptForActor) {
        return reply
          .code(503)
          .send({ error: "synthetic_trial_evaluation_receipt_store_unavailable" });
      }
      return sendEvaluationReceiptSaveResult(
        reply,
        await store.saveEvaluationReceiptForActor(
          request.actor!.id,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );

  app.put(
    OBSERVATION_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofSyntheticTrialHandoffRehearsalEnabled ||
          !config.caseProofLabDirectoryEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request)) {
        return invalidRequest(reply);
      }
      const input = observationInput(request);
      const expected = expectedReportBackVersion(request);
      if (!input || expected === undefined) {
        return invalidRequest(reply);
      }
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (!store?.saveObservationForOwnerActor) {
        return reply.code(503).send({ error: "synthetic_trial_observation_store_unavailable" });
      }
      return sendObservationSaveResult(
        reply,
        await store.saveObservationForOwnerActor(
          request.actor!.id,
          input.frictionCategories,
          input.facilitatedSessionContext,
          input.sessionConditions,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );

  app.get(
    FOLLOW_UP_RETEST_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofSyntheticTrialHandoffRehearsalEnabled ||
          !config.caseProofLabDirectoryEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store?.getFollowUpRetestForActor) {
        return reply
          .code(503)
          .send({ error: "synthetic_trial_follow_up_retest_store_unavailable" });
      }
      return sendFollowUpRetestLookupResult(
        reply,
        await store.getFollowUpRetestForActor(request.actor!.id)
      );
    }
  );

  app.put(
    FOLLOW_UP_RETEST_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofSyntheticTrialHandoffRehearsalEnabled ||
          !config.caseProofLabDirectoryEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      const expected = expectedReportBackVersion(request);
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expected === undefined) {
        return invalidRequest(reply);
      }
      if (!store?.prepareFollowUpRetestForOwnerActor) {
        return reply
          .code(503)
          .send({ error: "synthetic_trial_follow_up_retest_store_unavailable" });
      }
      return sendFollowUpRetestPrepareResult(
        reply,
        await store.prepareFollowUpRetestForOwnerActor(
          request.actor!.id,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );

  app.get(
    REVIEW_PROGRESS_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_review_progress_store_unavailable" });
      }
      return sendReviewProgressLookupResult(
        reply,
        await store.listReviewProgressForActor(request.actor!.id)
      );
    }
  );

  app.put(
    `${REVIEW_PROGRESS_ROUTE}/:summaryId`,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request)) {
        return invalidRequest(reply);
      }
      const summaryId = reviewSummaryId(request);
      const checkpointIds = completedReviewCheckpointIds(request);
      const expected = expectedReviewProgressVersion(request);
      if (!summaryId || !checkpointIds || expected === undefined) {
        return invalidRequest(reply);
      }
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expected.summaryId !== summaryId) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_review_progress_store_unavailable" });
      }
      return sendReviewProgressSaveResult(
        reply,
        await store.saveReviewProgressForActor(
          request.actor!.id,
          summaryId,
          checkpointIds,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );

  app.get(
    MISSING_INFORMATION_RESOLUTION_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofSyntheticTrialMissingInformationResolutionEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      const load = store?.getMissingInformationResolutionForParticipantActor;
      if (!load) {
        return reply.code(503).send({
          error: "synthetic_trial_missing_information_resolution_store_unavailable"
        });
      }
      return sendMissingInformationResolutionLookupResult(
        reply,
        await load.call(store, request.actor!.id)
      );
    }
  );

  app.put(
    `${MISSING_INFORMATION_RESOLUTION_ROUTE}/:summaryId`,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofSyntheticTrialMissingInformationResolutionEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      const summaryId = reviewSummaryId(request);
      const expected = expectedReviewProgressVersion(request);
      if (!summaryId || expected === undefined) {
        return invalidRequest(reply);
      }
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expected.summaryId !== summaryId) {
        return invalidRequest(reply);
      }
      const save = store?.saveMissingInformationResolutionForParticipantActor;
      if (!save) {
        return reply.code(503).send({
          error: "synthetic_trial_missing_information_resolution_store_unavailable"
        });
      }
      return sendMissingInformationResolutionSaveResult(
        reply,
        await save.call(
          store,
          request.actor!.id,
          summaryId,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );

  app.get(
    PRODUCTION_HOLD_CHOICE_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofSyntheticTrialMissingInformationResolutionEnabled ||
          !config.caseProofSyntheticTrialProductionHoldChoiceEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      const load = store?.getProductionHoldChoiceForParticipantActor;
      if (!load) {
        return reply.code(503).send({
          error: "synthetic_trial_production_hold_choice_store_unavailable"
        });
      }
      return sendProductionHoldChoiceLookupResult(reply, await load.call(store, request.actor!.id));
    }
  );

  app.put(
    `${PRODUCTION_HOLD_CHOICE_ROUTE}/:summaryId`,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofSyntheticTrialReviewProgressEnabled ||
          !config.caseProofSyntheticTrialMissingInformationResolutionEnabled ||
          !config.caseProofSyntheticTrialProductionHoldChoiceEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request)) {
        return invalidRequest(reply);
      }
      const summaryId = reviewSummaryId(request);
      const expected = expectedReviewProgressVersion(request);
      const choice = productionHoldChoiceBody(request);
      if (!summaryId || expected === undefined || choice === null) {
        return invalidRequest(reply);
      }
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expected.summaryId !== summaryId) {
        return invalidRequest(reply);
      }
      const save = store?.saveProductionHoldChoiceForParticipantActor;
      if (!save) {
        return reply.code(503).send({
          error: "synthetic_trial_production_hold_choice_store_unavailable"
        });
      }
      return sendProductionHoldChoiceSaveResult(
        reply,
        await save.call(
          store,
          request.actor!.id,
          summaryId,
          choice,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );

  app.get(
    LAB_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled ||
          !config.caseProofLabDirectoryEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_lab_route_store_unavailable" });
      }
      return sendLabRouteLookupResult(reply, await store.getLabRouteForActor(request.actor!.id));
    }
  );

  app.get(
    CASE_SUMMARIES_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (
          !config.caseProofSyntheticTrialWorkspaceEnabled ||
          !config.caseProofSyntheticCaseSummariesEnabled
        ) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_case_summary_store_unavailable" });
      }
      return sendCaseSummaryLookupResult(reply, await store.listCaseSummariesForActor(request.actor!.id));
    }
  );

  app.get(
    INVITE_PREVIEW_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }
      return sendInvitePreviewResult(reply, await store.getForActor(request.actor!.id));
    }
  );

  app.get(
    INVITATION_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store?.getInvitationForOwnerActor) {
        return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
      }
      return sendInvitationLookupResult(
        reply,
        await store.getInvitationForOwnerActor(request.actor!.id)
      );
    }
  );

  app.post(
    INVITATION_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      const expectedId = expectedWorkspaceId(request);
      if (expectedId === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expectedId === undefined) {
        return invalidRequest(reply);
      }
      if (!store?.createInvitationForOwnerActor) {
        return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
      }
      return sendInvitationCreateResult(
        reply,
        await store.createInvitationForOwnerActor(request.actor!.id, expectedId)
      );
    }
  );

  app.delete(
    INVITATION_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      const expectedId = expectedInvitationId(request);
      if (expectedId === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expectedId === undefined) {
        return invalidRequest(reply);
      }
      if (!store?.revokeInvitationForOwnerActor) {
        return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
      }
      return sendInvitationRevokeResult(
        reply,
        await store.revokeInvitationForOwnerActor(request.actor!.id, expectedId)
      );
    }
  );

  app.put(
    INVITATION_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      const expectedId = expectedInvitationId(request);
      if (expectedId === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expectedId === undefined) {
        return invalidRequest(reply);
      }
      if (!store?.replacePendingInvitationForOwnerActor) {
        return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
      }
      return sendInvitationReplaceResult(
        reply,
        await store.replacePendingInvitationForOwnerActor(request.actor!.id, expectedId)
      );
    }
  );

  app.post(
    INVITATION_ACCEPT_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request)) {
        return invalidRequest(reply);
      }
      const claimCode = invitationClaimCode(request);
      if (!claimCode) {
        return invalidRequest(reply);
      }
      if (!store?.acceptInvitationForActor) {
        return reply.code(503).send({ error: "synthetic_trial_invitation_store_unavailable" });
      }
      return sendInvitationAcceptResult(
        reply,
        await store.acceptInvitationForActor(request.actor!.id, claimCode)
      );
    }
  );

  app.get(
    ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }
      return sendLookupResult(reply, await store.getForActor(request.actor!.id));
    }
  );

  app.post(
    ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }
      return sendCreateResult(reply, await store.createForActor(request.actor!.id));
    }
  );

  app.delete(
    ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }

      const expectedId = expectedWorkspaceId(request);
      if (expectedId === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expectedId === undefined) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }

      return sendResetResult(reply, await store.resetForActor(request.actor!.id, expectedId));
    }
  );

  app.get(
    ONBOARDING_PROGRESS_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (hasQuery(request) || hasBody(request)) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }
      return sendOnboardingProgressLookupResult(reply, await store.getOnboardingProgressForActor(request.actor!.id));
    }
  );

  app.put(
    ONBOARDING_PROGRESS_ROUTE,
    {
      onRequest: async (request, reply) => {
        protectActorScopedResponse(reply);
        if (!config.caseProofSyntheticTrialWorkspaceEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      if (hasQuery(request)) {
        return invalidRequest(reply);
      }
      const completedStepIds = completedOnboardingStepIds(request);
      if (!completedStepIds) {
        return invalidRequest(reply);
      }
      const expected = expectedOnboardingProgressVersion(request);
      if (expected === null) {
        return reply.code(428).send({ error: "precondition_required" });
      }
      if (expected === undefined) {
        return invalidRequest(reply);
      }
      if (!store) {
        return reply.code(503).send({ error: "synthetic_trial_workspace_store_unavailable" });
      }
      return sendOnboardingProgressSaveResult(
        reply,
        await store.saveOnboardingProgressForActor(
          request.actor!.id,
          completedStepIds,
          expected.workspaceId,
          expected.revision
        )
      );
    }
  );
}
