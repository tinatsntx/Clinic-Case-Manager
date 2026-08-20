// Stateful synthetic-only trial workbench. Route-level CaseProof pages live beside this module.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Compass,
  Copy,
  FlaskConical,
  FolderOpen,
  Gauge,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Workflow
} from "lucide-react";
import { StatusPill } from "../../components/StatusPill";
import { webConfig } from "../../config";
import {
  getSyntheticCaseProofDemoPacketHandoffRouteBlockers,
  getSyntheticCaseProofDemoPacketHandoffRouteChoices,
  getSyntheticCaseProofDemoPacketOverview,
  getSyntheticCaseProofDemoPacketRequirements,
  getSyntheticCaseProofDemoPacketReadinessRollup,
  getSyntheticCaseProofDemoPacketReleaseReadiness,
  getSyntheticCaseProofDemoPacketTimeline,
  getSyntheticCaseProofDemoWorkflowChecklist,
  getSyntheticCaseProofDemoWorkflowPreview,
  summarizeCaseProofDemoPacketHandoffRouteBlockers,
  summarizeCaseProofDemoPacketHandoffRouteChoices,
  summarizeCaseProofDemoPacketOverview,
  summarizeCaseProofDemoPacketRequirements,
  summarizeCaseProofDemoPacketReadinessRollup,
  summarizeCaseProofDemoPacketReleaseReadiness,
  summarizeCaseProofDemoPacketTimeline,
  summarizeCaseProofDemoWorkflowChecklist,
  summarizeCaseProofDemoWorkflowPreview
} from "../../domain/caseProofDemoWorkflowPreview";
import {
  getSyntheticCaseProofHumanReviewPreview,
  summarizeCaseProofHumanReviewPreview
} from "../../domain/caseProofHumanReviewPreview";
import {
  filterSyntheticCaseProofTrialPackets,
  getSyntheticCaseProofGuidedReviewSteps,
  getSyntheticCaseProofTrialPackets,
  mapSyntheticCaseProofTrialSummariesToPackets,
  projectSyntheticCaseProofTrialPacketEvidence,
  summarizeSyntheticCaseProofTrialPackets,
  type CaseProofSyntheticWorkbenchPacket,
  type CaseProofSyntheticWorkbenchFilter
} from "../../domain/caseProofSyntheticTrialWorkbench";
import { projectCaseProofSyntheticTrialManualLabRoute } from "../../domain/caseProofSyntheticTrialLabRoute";
import { deriveCaseProofSyntheticTrialReviewQueue } from "../../domain/caseProofSyntheticTrialReviewQueue";
import {
  deriveCaseProofSyntheticTrialHandoffRehearsalQueue,
  getCaseProofSyntheticTrialHandoffRehearsalNextState,
  getCaseProofSyntheticTrialHandoffRehearsalStateLabel,
  isCaseProofSyntheticTrialHandoffRehearsalContext
} from "../../domain/caseProofSyntheticTrialHandoffRehearsal";
import { deriveCaseProofSyntheticTrialReportBackReadout } from "../../domain/caseProofSyntheticTrialReportBackReadout";
import {
  deriveCaseProofSyntheticTrialFollowUpWorklist,
  type CaseProofSyntheticTrialFollowUpWorklistItem
} from "../../domain/caseProofSyntheticTrialFollowUpWorklist";
import {
  clearCaseProofSyntheticTrialFollowUpRecovery,
  loadCaseProofSyntheticTrialFollowUpRecovery,
  saveCaseProofSyntheticTrialFollowUpRecovery
} from "../../domain/caseProofSyntheticTrialFollowUpRecoveryStore";
import { deriveCaseProofSyntheticTrialWorkspaceReadout } from "../../domain/caseProofSyntheticTrialWorkspaceReadout";
import {
  bindCaseProofSyntheticTrialSetupInspection,
  canRecordCaseProofSyntheticTrialSetupStep,
  deriveCaseProofSyntheticTrialSetupInspectionAction,
  EMPTY_CASEPROOF_SYNTHETIC_TRIAL_SETUP_INSPECTION_STATE,
  getCaseProofSyntheticTrialSetupInspectionStep,
  getCaseProofSyntheticTrialSetupInspectionStepForTarget,
  recordCaseProofSyntheticTrialSetupInspection,
  scopedCaseProofSyntheticTrialSetupInspection
} from "../../domain/caseProofSyntheticTrialSetupInspection";
import {
  bindCaseProofSyntheticTrialReviewInspection,
  canRecordCaseProofSyntheticTrialReviewCheckpoint,
  deriveCaseProofSyntheticTrialReviewInspectionAction,
  EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REVIEW_INSPECTION_STATE,
  getCaseProofSyntheticTrialReviewInspectionStep,
  recordCaseProofSyntheticTrialReviewInspection,
  reviewInspectionCheckpointForOpenedTarget,
  scopedCaseProofSyntheticTrialReviewInspection
} from "../../domain/caseProofSyntheticTrialReviewInspection";
import {
  bindCaseProofSyntheticTrialHandoffInspection,
  canRecordCaseProofSyntheticTrialHandoffRehearsal,
  deriveCaseProofSyntheticTrialHandoffInspectionAction,
  EMPTY_CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_STATE,
  getCaseProofSyntheticTrialHandoffInspectionStep,
  handoffInspectionTransitionForOpenedTarget,
  recordCaseProofSyntheticTrialHandoffInspection,
  scopedCaseProofSyntheticTrialHandoffInspection,
  type CaseProofSyntheticTrialHandoffInspectionTransition
} from "../../domain/caseProofSyntheticTrialHandoffInspection";
import {
  bindCaseProofSyntheticTrialReportBackInspection,
  canChangeCaseProofSyntheticTrialReportBackChoice,
  canSaveCaseProofSyntheticTrialReportBackChoices,
  deriveCaseProofSyntheticTrialReportBackInspectionAction,
  EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_STATE,
  getCaseProofSyntheticTrialReportBackInspectionStep,
  nextReportBackInspectionChoiceKey,
  recordCaseProofSyntheticTrialReportBackInspection,
  reportBackChoiceFocusTarget,
  reportBackInspectionChoiceForOpenedTarget,
  scopedCaseProofSyntheticTrialReportBackInspection,
  type CaseProofSyntheticTrialReportBackInspectionChoiceKey
} from "../../domain/caseProofSyntheticTrialReportBackInspection";
import {
  advanceCaseProofSyntheticTrialEvaluationRun,
  createCaseProofSyntheticTrialEvaluationRun,
  resolveCaseProofSyntheticTrialEvaluationRun,
  type CaseProofSyntheticTrialEvaluationRunScope,
  type CaseProofSyntheticTrialEvaluationRunState,
  type CaseProofSyntheticTrialEvaluationRunStepId
} from "../../domain/caseProofSyntheticTrialEvaluationRun";
import {
  caseProofSyntheticTrialEvaluationRunPersistenceAllowed,
  clearCaseProofSyntheticTrialEvaluationRun,
  loadCaseProofSyntheticTrialEvaluationRun,
  saveCaseProofSyntheticTrialEvaluationRun,
  type CaseProofSyntheticTrialEvaluationRunPersistenceState
} from "../../domain/caseProofSyntheticTrialEvaluationRunStore";
import {
  createSyntheticCaseProofTrialWorkspaceDraft,
  type CaseProofSyntheticTrialWorkspaceDraft
} from "../../domain/caseProofSyntheticTrialWorkspaceDraft";
import {
  createSyntheticCaseProofTrialInvitePreview,
  normalizeSyntheticCaseProofTrialClaimCode,
  markSyntheticCaseProofTrialInvitePreviewReviewed,
  type CaseProofSyntheticTrialInvitePreview
} from "../../domain/caseProofSyntheticTrialInvitePreview";
import {
  clearSyntheticCaseProofTrialWorkspaceDraft,
  loadSyntheticCaseProofTrialWorkspaceDraft,
  saveSyntheticCaseProofTrialWorkspaceDraft,
  type CaseProofSyntheticTrialWorkspaceDraftPersistenceState
} from "../../domain/caseProofSyntheticTrialWorkspaceDraftStore";
import {
  CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS,
  createCaseProofSyntheticStagingRehearsal,
  isCaseProofSyntheticStagingRehearsalInScope,
  setCaseProofSyntheticStagingRehearsalCheckpointCompletion,
  type CaseProofSyntheticStagingRehearsalPacketId,
  type CaseProofSyntheticStagingRehearsalState
} from "../../domain/caseProofSyntheticStagingRehearsal";
import {
  summarizeCaseProofRuntimePosture,
  type CaseProofRuntimePostureState
} from "../../domain/caseProofRuntimePosture";
import {
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS,
  CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES,
  CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
} from "../../types";
import type {
  CaseProofModuleView,
  CaseProofPageProps,
  CaseProofTrialWorkspaceClient
} from "./CaseProofTypes";
import { CaseProofTrialHome } from "./CaseProofTrialHome";
import type {
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CaseProofSyntheticTrialInvitation,
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialFollowUpRetest,
  CaseProofSyntheticTrialFacilitatedSessionContext,
  CaseProofSyntheticTrialLabRoute,
  CaseProofSyntheticTrialMissingInformationResolution,
  CaseProofSyntheticTrialProductionHoldChoice,
  CaseProofSyntheticTrialProductionHoldChoiceValue,
  CaseProofSyntheticTrialWorkspace,
  CaseProofSyntheticTrialOnboardingProgress,
  CaseProofSyntheticTrialOnboardingStepId,
  CaseProofSyntheticTrialObservationFrictionCategory,
  CaseProofSyntheticTrialParticipantReportBack,
  CaseProofSyntheticTrialReportBack,
  CaseProofSyntheticTrialReportBackChoice,
  CaseProofSyntheticTrialReportBackChoices,
  CaseProofSyntheticTrialReviewCheckpointId,
  CaseProofSyntheticTrialReviewProgress,
  CaseProofSyntheticTrialHandoffRehearsal,
  CaseProofSyntheticTrialWorkspaceSnapshot
} from "../../types";

type CaseProofTone = "neutral" | "good" | "warn" | "danger";

interface CaseProofSignal {
  label: string;
  status: string;
  detail: string;
  tone: CaseProofTone;
}

type CaseProofTrialWorkspaceRuntimeState =
  | { status: "unavailable" | "loading" | "empty" | "error"; workspace: null }
  | { status: "ready"; workspace: CaseProofSyntheticTrialWorkspace };

type CaseProofTrialWorkspaceSnapshotRuntimeState =
  | {
      status: "disabled" | "unavailable" | "loading" | "no_workspace" | "error";
      snapshot: null;
    }
  | { status: "ready"; snapshot: CaseProofSyntheticTrialWorkspaceSnapshot };

type CaseProofOnboardingProgressRuntimeState =
  | { status: "unavailable" | "loading" | "no_workspace" | "error"; progress: null }
  | { status: "ready"; progress: CaseProofSyntheticTrialOnboardingProgress };

type CaseProofTrialReportBackRuntimeState =
  | {
      status: "unavailable" | "loading" | "no_workspace" | "prerequisite_required" | "error";
      reportBack: null;
    }
  | { status: "ready"; reportBack: CaseProofSyntheticTrialReportBack };

type CaseProofTrialInvitationRuntimeState =
  | { status: "unavailable" | "loading" | "no_workspace" | "not_owner" | "error"; invitation: null }
  | {
      status: "ready";
      invitation: CaseProofSyntheticTrialInvitation | null;
      scopeKey: string;
    };

type CaseProofParticipantReportBackRuntimeState =
  | {
      status: "unavailable" | "loading" | "no_workspace" | "not_owner" | "error";
      participantReportBack: null;
    }
  | {
      status: "ready";
      participantReportBack: CaseProofSyntheticTrialParticipantReportBack;
      scopeKey: string;
    };

type CaseProofFollowUpRetestRuntimeState =
  | {
      status: "disabled" | "unavailable" | "loading" | "no_workspace" | "error";
      followUpRetest: null;
    }
  | {
      status: "ready";
      followUpRetest: CaseProofSyntheticTrialFollowUpRetest | null;
      scopeKey: string;
    };

type CaseProofTrialReportBackDraftState = {
  client: CaseProofTrialWorkspaceClient;
  actorKey: string | null;
  workspaceId: string;
  choices: CaseProofSyntheticTrialReportBackChoices;
};

type CaseProofTrialFollowUpRecoveryState = {
  client: CaseProofTrialWorkspaceClient;
  actorKey: string | null;
  workspaceId: string;
  itemKey: keyof CaseProofSyntheticTrialReportBackChoices;
};

type CaseProofTrialWorkspaceContinuation =
  | { kind: "blocked"; label: string; disabled: true }
  | {
      kind:
        | "open_onboarding"
        | "continue_packet_review"
        | "continue_handoff_rehearsal"
        | "open_report_back"
        | "start_evaluation"
        | "open_readout";
      label: string;
      disabled: boolean;
    }
  | {
      kind: "inspect_setup_step" | "record_setup_step";
      label: string;
      disabled: boolean;
      stepId: CaseProofSyntheticTrialOnboardingStepId;
      targetId: string;
      phase: "demo" | "status";
    }
  | {
      kind: "inspect_review_checkpoint" | "record_review_checkpoint";
      label: string;
      disabled: boolean;
      checkpointId: CaseProofSyntheticTrialReviewCheckpointId;
      displayOrder: 1 | 2 | 3;
      targetId: string;
      phase: "demo" | "review";
    }
  | {
      kind: "inspect_handoff_rehearsal" | "record_handoff_rehearsal";
      label: string;
      disabled: boolean;
      displayOrder: 1 | 2 | 3;
      nextState: CaseProofSyntheticTrialHandoffInspectionTransition;
      targetId: string;
      phase: "demo";
    }
  | {
      kind: "inspect_report_back_choice" | "record_report_back_choice";
      label: string;
      disabled: boolean;
      choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey;
      targetId: string;
      phase: "demo" | "review";
    }
  | {
      kind: "open_follow_up";
      label: string;
      disabled: boolean;
      itemKey: keyof CaseProofSyntheticTrialReportBackChoices;
    }
  | {
      kind: "resume_evaluation";
      label: string;
      disabled: boolean;
      targetId: string;
    };

type CaseProofPrimaryTrialEntry = {
  action:
    | "create_workspace"
    | "continue_workspace"
    | "prepare_owner_review"
    | "mark_owner_reviewed"
    | "create_claim_code"
    | "copy_tester_handoff"
    | "refresh_owner_handoff"
    | "open_owner_readout"
    | "prepare_follow_up_retest"
    | "replace_hidden_code"
    | "open_local_demo"
    | "blocked";
  eyebrowLabel: string;
  title: string;
  detail: string;
  progressLabel: string;
  actionLabel: string;
  contextLabel: string;
  contextValue: string;
  boundaryLabel: string;
  tone: CaseProofTone;
  disabled: boolean;
};

type CaseProofTrialWorkspacePath = "create" | "join";

const caseProofTrialStageLabels = Object.freeze([
  "Invite / Join",
  "Setup",
  "Review",
  "Report-Back",
  "Readout"
] as const);

const caseProofParticipantStageIndexes: Readonly<
  Record<Exclude<CaseProofSyntheticTrialParticipantReportBack["stage"], "not_prepared">, number>
> = Object.freeze({
  ready_for_tester: 0,
  joined: 1,
  setup: 1,
  review: 2,
  report_back: 3,
  readout: 4
});

export function getCaseProofParticipantStageIndex(
  stage: CaseProofSyntheticTrialParticipantReportBack["stage"] | null
): number | null {
  return stage === null || stage === "not_prepared"
    ? null
    : caseProofParticipantStageIndexes[stage];
}

type CaseProofTrialCaseSummaryRuntimeState =
  | {
      status: "unavailable" | "loading" | "no_workspace" | "error";
      workspaceId: null;
      summaries: readonly [];
    }
  | {
      status: "ready";
      actorKey: string | null;
      workspaceId: string;
      summaries: readonly CaseProofSyntheticTrialCaseSummary[];
    };

type CaseProofTrialReviewProgressRuntimeState =
  | {
      status: "unavailable" | "loading" | "no_workspace" | "error";
      workspaceId: null;
      progress: readonly [];
    }
  | {
      status: "ready";
      actorKey: string | null;
      workspaceId: string;
      progress: readonly CaseProofSyntheticTrialReviewProgress[];
    };

type CaseProofTrialMissingInformationResolutionRuntimeState =
  | {
      status: "disabled" | "unavailable" | "loading" | "no_workspace" | "not_participant" | "error";
      workspaceId: null;
      resolution: null;
    }
  | {
      status: "ready";
      actorKey: string | null;
      workspaceId: string;
      resolution: CaseProofSyntheticTrialMissingInformationResolution | null;
    };

type CaseProofTrialProductionHoldChoiceRuntimeState =
  | {
      status: "disabled" | "unavailable" | "loading" | "no_workspace" | "not_participant" | "error";
      workspaceId: null;
      productionHoldChoice: null;
    }
  | {
      status: "ready";
      actorKey: string | null;
      workspaceId: string;
      productionHoldChoice: CaseProofSyntheticTrialProductionHoldChoice | null;
    };

type CaseProofTrialHandoffRehearsalRuntimeState =
  | {
      status:
        | "disabled"
        | "unavailable"
        | "loading"
        | "no_workspace"
        | "prerequisite_required"
        | "error";
      workspaceId: null;
      rehearsals: readonly [];
    }
  | {
      status: "ready";
      actorKey: string | null;
      workspaceId: string;
      rehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[];
    };

type CaseProofTrialHandoffFollowUpDraft = {
  client: CaseProofTrialWorkspaceClient;
  actorKey: string | null;
  workspaceId: string;
  summaryId: string;
  revision: number;
  followUpRequired: boolean;
};

const caseProofOnboardingSteps: ReadonlyArray<{
  id: CaseProofSyntheticTrialOnboardingStepId;
  label: string;
}> = [
  { id: "review-demo-workflow", label: "Review synthetic demo workflow" },
  { id: "inspect-packet-readiness", label: "Inspect packet readiness" },
  { id: "review-closed-actions", label: "Review closed actions" },
  { id: "identify-next-safe-action", label: "Identify next safe action" }
];

const caseProofReportBackPrompts: ReadonlyArray<{
  key: keyof CaseProofSyntheticTrialReportBackChoices;
  label: string;
  followUpQuestion: string;
  unansweredQuestion: string;
}> = [
  {
    key: "workflowClarity",
    label: "Synthetic workflow entry",
    followUpQuestion: "What needs follow-up about the synthetic workflow entry?",
    unansweredQuestion: "How clear is the synthetic workflow entry?"
  },
  {
    key: "packetEvidenceClarity",
    label: "Packet evidence",
    followUpQuestion: "What needs follow-up about packet evidence?",
    unansweredQuestion: "How clear is the packet evidence?"
  },
  {
    key: "missingInformationClarity",
    label: "Missing-information cue",
    followUpQuestion: "What needs follow-up about the missing-information cue?",
    unansweredQuestion: "How clear is the missing-information cue?"
  },
  {
    key: "routeOwnerClarity",
    label: "Route and owner posture",
    followUpQuestion: "What needs follow-up about the route and owner posture?",
    unansweredQuestion: "How clear is the route and owner posture?"
  },
  {
    key: "trialReadoutClarity",
    label: "Trial readout",
    followUpQuestion: "What needs follow-up about the trial readout?",
    unansweredQuestion: "How clear is the trial readout?"
  }
];

const caseProofReportBackChoiceLabels: ReadonlyArray<{
  value: CaseProofSyntheticTrialReportBackChoice;
  label: string;
}> = [
  { value: "unanswered", label: "Unanswered" },
  { value: "clear", label: "Clear" },
  { value: "needs_follow_up", label: "Needs follow-up" }
];

const caseProofObservationFrictionLabels: ReadonlyArray<{
  value: CaseProofSyntheticTrialObservationFrictionCategory;
  label: string;
}> = [
  { value: "trial_entry", label: "Finding the trial entry" },
  { value: "workspace_setup", label: "Workspace setup" },
  { value: "packet_review", label: "Packet review" },
  { value: "report_back", label: "Report-Back" },
  { value: "readout_next_action", label: "Readout next action" }
];

const caseProofFacilitatedSessionContextLabels: ReadonlyArray<{
  value: CaseProofSyntheticTrialFacilitatedSessionContext;
  label: string;
  detail: string;
}> = [
  {
    value: "unfamiliar_dental_tester_observed",
    label: "Unfamiliar dental tester observed",
    detail:
      "An unfamiliar dental user controlled the separate browser from Join through Readout. This records the owner's observation; it does not verify identity or independent completion."
  },
  {
    value: "assisted_rehearsal",
    label: "Assisted rehearsal",
    detail:
      "Tina, automation, or another helper assisted preparation or the browser journey. Treat this as rehearsal evidence."
  }
];

const emptyCaseProofReportBackChoices: Readonly<CaseProofSyntheticTrialReportBackChoices> = Object.freeze({
  workflowClarity: "unanswered",
  packetEvidenceClarity: "unanswered",
  missingInformationClarity: "unanswered",
  routeOwnerClarity: "unanswered",
  trialReadoutClarity: "unanswered"
});

const caseProofModulePhases = [
  {
    id: "start",
    label: "Start",
    description: "First-visit guidance, workspace posture, onboarding, and static help.",
    icon: Compass
  },
  {
    id: "demo",
    label: "Demo",
    description: "Synthetic packet evidence, missing information, and route-draft posture.",
    icon: FlaskConical
  },
  {
    id: "review",
    label: "Review",
    description: "Human-owned evaluation, readout, and trial outcome guidance.",
    icon: ClipboardCheck
  },
  {
    id: "staging",
    label: "Staging",
    description: "Controlled-staging rehearsal and the still-closed production pilot path.",
    icon: ShieldCheck
  },
  {
    id: "status",
    label: "Status",
    description: "Backend readiness, account and lab scope, gates, and next safe action.",
    icon: Gauge
  }
] as const;

type CaseProofModulePhaseId = (typeof caseProofModulePhases)[number]["id"];

const SYNTHETIC_TRIAL_EVALUATION_RECEIPT_BOUNDARY =
  "Synthetic evaluation receipt recorded for this workspace. It grants no approval, human verification, staging admission, production access, or PHI authority.";

const caseProofModuleSections: ReadonlyArray<{
  label: string;
  phase: CaseProofModulePhaseId;
  target: string;
}> = [
  { label: "Overview/Readiness", phase: "status", target: "caseproof-readiness-status" },
  { label: "Accounts", phase: "status", target: "caseproof-accounts" },
  { label: "Labs", phase: "status", target: "caseproof-labs" },
  { label: "Trial Workspace Entry Draft", phase: "start", target: "caseproof-synthetic-workbench" },
  { label: "Synthetic Trial Workbench", phase: "demo", target: "caseproof-synthetic-workbench" },
  { label: "Synthetic Demo Workflow", phase: "demo", target: "caseproof-demo-workflow" },
  { label: "Demo Walkthrough", phase: "demo", target: "caseproof-demo-workflow" },
  { label: "Synthetic Demo Journey", phase: "demo", target: "caseproof-demo-workflow" },
  { label: "Trial Report-Back Checklist", phase: "review", target: "caseproof-trial-report-back" },
  { label: "Trial Readiness Questions", phase: "review", target: "caseproof-trial-readiness-questions" },
  { label: "Case Packet Evidence Preview", phase: "demo", target: "caseproof-case-packets" },
  { label: "Case Packets", phase: "demo", target: "caseproof-case-packets" },
  { label: "Missing Info Interpretation", phase: "demo", target: "caseproof-missing-info" },
  { label: "Missing Info", phase: "demo", target: "caseproof-missing-info" },
  { label: "External Exchange Draft Blockers", phase: "demo", target: "caseproof-exchange-drafts" },
  { label: "External Exchange Drafts", phase: "demo", target: "caseproof-exchange-drafts" },
  { label: "Trial Lab Start Here", phase: "start", target: "caseproof-trial-start" },
  { label: "Trial Demo Route Map", phase: "start", target: "caseproof-trial-route-map" },
  { label: "Trial Milestone Map", phase: "start", target: "caseproof-trial-milestones" },
  { label: "Trial Runway Summary", phase: "start", target: "caseproof-trial-runway" },
  { label: "Getting Started", phase: "start", target: "caseproof-getting-started" },
  { label: "Static Help", phase: "start", target: "caseproof-static-help" },
  { label: "Trial Help Center", phase: "start", target: "caseproof-trial-help" },
  { label: "Trial Workspace", phase: "start", target: "caseproof-trial-workspace" },
  { label: "Trial Workspace Setup Snapshot", phase: "start", target: "caseproof-workspace-setup" },
  { label: "Lab Invite Readiness", phase: "start", target: "caseproof-lab-invite" },
  { label: "Lab Onboarding Flow", phase: "start", target: "caseproof-lab-onboarding" },
  { label: "Setup Checklist Guide", phase: "start", target: "caseproof-setup-checklist" },
  { label: "Trial Execution State", phase: "review", target: "caseproof-trial-execution" },
  { label: "Trial Evaluation", phase: "review", target: "caseproof-trial-evaluation" },
  { label: "Trial Evaluation Scorecard", phase: "review", target: "caseproof-trial-scorecard" },
  { label: "Trial Review Worksheet", phase: "review", target: "caseproof-trial-worksheet" },
  { label: "Self-Guided Review", phase: "review", target: "caseproof-self-review" },
  { label: "Review-To-Readout Handoff", phase: "review", target: "caseproof-review-handoff" },
  { label: "Trial Readout", phase: "review", target: "caseproof-trial-readout" },
  { label: "Readout-To-Decision Brief", phase: "review", target: "caseproof-decision-bridge" },
  { label: "Trial Decision Brief", phase: "staging", target: "caseproof-trial-decision" },
  { label: "Controlled Staging Scope Brief", phase: "staging", target: "caseproof-staging-scope" },
  { label: "Controlled Staging Readiness", phase: "staging", target: "caseproof-staging-readiness" },
  { label: "Controlled Staging Demo Readiness", phase: "staging", target: "caseproof-demo-readiness" },
  { label: "Controlled Staging Demo Review", phase: "staging", target: "caseproof-demo-review" },
  { label: "Production Pilot Path", phase: "staging", target: "caseproof-pilot-path" },
  { label: "Pilot Evidence Checklist", phase: "staging", target: "caseproof-pilot-evidence" },
  { label: "Production Pilot Gate Review", phase: "staging", target: "caseproof-pilot-gate" },
  { label: "Pilot Gate Next Action", phase: "staging", target: "caseproof-pilot-next" },
  { label: "Trial Outcome Brief", phase: "review", target: "caseproof-trial-outcome" },
  { label: "Trial Setup Handoff", phase: "start", target: "caseproof-trial-setup-handoff" },
  {
    label: "Controlled Staging Prerequisites",
    phase: "staging",
    target: "caseproof-controlled-staging-prerequisites"
  },
  { label: "Staging And Pilot Review", phase: "staging", target: "caseproof-staging-pilot-review" },
  { label: "Guided Onboarding", phase: "start", target: "caseproof-guided-onboarding" },
  { label: "Gates/Setup", phase: "status", target: "caseproof-gates" },
  { label: "Next Safe Action", phase: "status", target: "caseproof-next-safe-action" },
  { label: "Workflow Boundaries", phase: "status", target: "caseproof-workflow-boundaries" }
];

function countText(count: number, label: string): string {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}

function formatFreshnessDate(value: string | null): string {
  if (!value) {
    return "not captured yet";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function readinessStatus({
  backendConnected,
  accountScopes,
  labDirectoryEntries,
  labDirectoryError,
  runtimePosture
}: {
  backendConnected: boolean;
  accountScopes: CaseProofAccountScope[] | null;
  labDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  labDirectoryError: boolean;
  runtimePosture: CaseProofRuntimePostureState;
}): CaseProofSignal {
  const hasAccounts = accountScopes !== null && accountScopes.length > 0;
  const hasLabEntries = Array.isArray(labDirectoryEntries) && labDirectoryEntries.length > 0;
  const hasSyntheticLab = Array.isArray(labDirectoryEntries) && labDirectoryEntries.some((entry) => entry.synthetic);
  const runtimeSignal = summarizeCaseProofRuntimePosture(runtimePosture);

  if (!backendConnected) {
    return {
      label: "CaseProof readiness",
      status: "Backend offline",
      tone: "danger",
      detail: "The CaseProof module is waiting for the sync backend before checking read-only setup status."
    };
  }
  if (labDirectoryError) {
    return {
      label: "CaseProof readiness",
      status: "Needs backend check",
      tone: "danger",
      detail: "The read-only lab directory check failed; raw backend details stay hidden."
    };
  }
  if (runtimePosture === undefined) {
    return {
      label: "CaseProof readiness",
      status: "Checking runtime",
      tone: "neutral",
      detail: "Read-only setup remains visible while the availability check completes."
    };
  }
  if (runtimePosture === null) {
    return {
      label: "CaseProof readiness",
      status: "Runtime unavailable",
      tone: "danger",
      detail: "Availability could not be verified, so protected capabilities remain unavailable."
    };
  }
  if (runtimePosture.environment === "production_closed") {
    return {
      label: "CaseProof readiness",
      status: "Production closed",
      tone: "warn",
      detail: "The backend reports a closed production posture; this read-only page does not enable protected actions."
    };
  }
  if (hasAccounts && hasLabEntries && hasSyntheticLab) {
    return {
      label: "CaseProof readiness",
      status: runtimeSignal.status,
      tone: runtimeSignal.tone,
      detail: "Account scope, lab directory, sample packet proof, and review status match the workspace availability check."
    };
  }
  return {
    label: "CaseProof readiness",
    status: "Setup needed",
    tone: "warn",
    detail: "One or more read-only setup inputs is not visible yet."
  };
}

function accountStatus(accountScopes: CaseProofAccountScope[] | null): CaseProofSignal {
  if (accountScopes === null) {
    return {
      label: "Account scope",
      status: "Unavailable",
      tone: "neutral",
      detail: "The read-only account-scope route returned no display data."
    };
  }
  if (accountScopes.length === 0) {
    return {
      label: "Account scope",
      status: "No scopes",
      tone: "warn",
      detail: "The route responded, but no active memberships were returned."
    };
  }
  return {
    label: "Account scope",
    status: `${accountScopes.length} active`,
    tone: "good",
    detail: `${countText(accountScopes.length, "active scope")} returned from the read-only route.`
  };
}

function labDirectoryStatus({
  labDirectoryEntries,
  labDirectoryError
}: {
  labDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  labDirectoryError: boolean;
}): CaseProofSignal {
  if (labDirectoryError) {
    return {
      label: "Lab directory",
      status: "Check failed",
      tone: "danger",
      detail: "The read-only lab directory probe failed; this module does not expose backend payloads."
    };
  }
  if (labDirectoryEntries === undefined) {
    return {
      label: "Lab directory",
      status: "Checking",
      tone: "neutral",
      detail: "Waiting for the read-only lab directory probe to finish."
    };
  }
  if (labDirectoryEntries === null) {
    return {
      label: "Lab directory",
      status: "Disabled",
      tone: "neutral",
      detail: "The lab-directory route returned no display data."
    };
  }
  if (labDirectoryEntries.length === 0) {
    return {
      label: "Lab directory",
      status: "No entries",
      tone: "warn",
      detail: "The route responded, but no lab entries are visible for this account."
    };
  }
  const syntheticCount = labDirectoryEntries.filter((entry) => entry.synthetic).length;
  return {
    label: "Lab directory",
    status: countText(labDirectoryEntries.length, "entry"),
    tone: syntheticCount > 0 ? "good" : "warn",
    detail: `${countText(syntheticCount, "synthetic entry")} available for demo-safe preview.`
  };
}

function nextSetupAction(signals: CaseProofSignal[]): string {
  if (signals.some((item) => item.status === "Backend offline")) {
    return "Start the sync backend and refresh the CaseProof module.";
  }
  if (signals.some((item) => item.label === "Account scope" && item.status === "Unavailable")) {
    return "Enable the local/dev account-scope route with synthetic memberships.";
  }
  if (signals.some((item) => item.label === "Lab directory" && item.status === "Checking")) {
    return "Wait for the lab directory check to finish.";
  }
  if (signals.some((item) => item.label === "Lab directory" && item.status === "Check failed")) {
    return "Check the read-only lab directory route and store wiring.";
  }
  if (signals.some((item) => item.label === "Lab directory" && item.status === "Disabled")) {
    return "Enable the local/dev lab-directory route with synthetic rows.";
  }
  return "Review the synthetic packet proof; exchange, sending, uploads, AI, public links, production flags, and PHI behavior remain disabled.";
}

function formatAccountKinds(accountScopes: CaseProofAccountScope[] | null): string {
  if (!accountScopes?.length) {
    return "No active scopes visible";
  }
  const kinds = Array.from(new Set(accountScopes.map((scope) => scope.accountKind.replace(/_/gu, " "))));
  return kinds.join(", ");
}

function formatMembershipRoles(accountScopes: CaseProofAccountScope[] | null): string {
  if (!accountScopes?.length) {
    return "No memberships returned";
  }
  const roles = Array.from(new Set(accountScopes.map((scope) => scope.membershipRole.replace(/_/gu, " "))));
  return roles.join(", ");
}

function formatLabRouteSummary(
  labDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined,
  labDirectoryError: boolean
): string {
  if (labDirectoryError) {
    return "Lab route check failed closed.";
  }
  if (labDirectoryEntries === undefined) {
    return "Lab route check is still loading.";
  }
  if (!labDirectoryEntries?.length) {
    return "No route candidates visible.";
  }
  const verified = labDirectoryEntries.filter((entry) => entry.caseProofVerificationStatus === "verified").length;
  const manual = labDirectoryEntries.filter((entry) => entry.manualPacketAllowed).length;
  const seamless = labDirectoryEntries.filter((entry) => entry.seamlessExchangeEligible).length;
  return `${verified} verified / ${countText(manual, "manual packet")} / ${countText(seamless, "seamless candidate")}`;
}

function MiniRow({
  label,
  status,
  detail,
  tone = "neutral"
}: {
  label: string;
  status: string;
  detail: string;
  tone?: CaseProofTone;
}) {
  return (
    <article className={`caseproof-mini-row caseproof-mini-row--${tone}`}>
      <span>{label}</span>
      <strong>{status}</strong>
      <small>{detail}</small>
    </article>
  );
}

function SignalCard({ signal }: { signal: CaseProofSignal }) {
  return (
    <article className={`metric-card metric-card--${signal.tone}`}>
      <span>{signal.label}</span>
      <strong>{signal.status}</strong>
      <small>{signal.detail}</small>
    </article>
  );
}

export function CaseProofPage({
  backendConnected,
  backendService,
  accountScopes,
  labDirectoryEntries,
  labDirectoryError,
  syntheticTrialLabRoute,
  syntheticTrialLabRouteError = false,
  runtimePosture,
  lastRefreshedAt,
  webBuildLabel,
  onOpenSettings,
  trialWorkspaceClient,
  trialWorkspaceActorKey = null,
  canManageTrialWorkspace = false,
  onRefreshReadiness,
  syntheticDraftPersistenceEnabled = webConfig.caseProofSyntheticDraftPersistenceEnabled,
  syntheticDraftStorage,
  syntheticFollowUpRecoveryStorage,
  initialView = "guided",
  onViewChange,
  onOpenReference,
  internalSyntheticTestMode = false,
  browserDemoOnly = false
}: CaseProofPageProps) {
  const syntheticDraftPersistenceAllowed =
    import.meta.env.DEV && syntheticDraftPersistenceEnabled;
  const workflowPreview = getSyntheticCaseProofDemoWorkflowPreview();
  const workflowSummary = summarizeCaseProofDemoWorkflowPreview(workflowPreview);
  const workflowChecklist = getSyntheticCaseProofDemoWorkflowChecklist();
  const workflowChecklistSummary = summarizeCaseProofDemoWorkflowChecklist(workflowChecklist);
  const packetRequirements = getSyntheticCaseProofDemoPacketRequirements();
  const packetRequirementsSummary = summarizeCaseProofDemoPacketRequirements(packetRequirements);
  const packetTimeline = getSyntheticCaseProofDemoPacketTimeline();
  const packetTimelineSummary = summarizeCaseProofDemoPacketTimeline(packetTimeline);
  const packetOverview = getSyntheticCaseProofDemoPacketOverview();
  const packetOverviewSummary = summarizeCaseProofDemoPacketOverview(packetOverview);
  const readinessRollupSummary = summarizeCaseProofDemoPacketReadinessRollup(
    getSyntheticCaseProofDemoPacketReadinessRollup()
  );
  const releaseReadinessSummary = summarizeCaseProofDemoPacketReleaseReadiness(
    getSyntheticCaseProofDemoPacketReleaseReadiness()
  );
  const exchangeBlockers = getSyntheticCaseProofDemoPacketHandoffRouteBlockers();
  const exchangeBlockersSummary = summarizeCaseProofDemoPacketHandoffRouteBlockers(exchangeBlockers);
  const routeChoices = getSyntheticCaseProofDemoPacketHandoffRouteChoices();
  const routeChoicesSummary = summarizeCaseProofDemoPacketHandoffRouteChoices(routeChoices);
  const humanReviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const humanReviewSummary = summarizeCaseProofHumanReviewPreview(humanReviewPreview);
  const missingInfoRequirements = humanReviewPreview.requirements.filter((item) => item.status === "missing");
  const fallbackSyntheticTrialPackets = getSyntheticCaseProofTrialPackets();
  const firstSyntheticTrialPacket = fallbackSyntheticTrialPackets[0]!;
  const [trialWorkspacePersistence, setTrialWorkspacePersistence] =
    useState<CaseProofSyntheticTrialWorkspaceDraftPersistenceState>(() =>
      loadSyntheticCaseProofTrialWorkspaceDraft({
        enabled: syntheticDraftPersistenceAllowed,
        storage: syntheticDraftStorage
      })
    );
  const initialSavedDraftRecord =
    trialWorkspacePersistence.status === "saved" ? trialWorkspacePersistence.record : null;
  const initialSavedPacket = initialSavedDraftRecord
    ? fallbackSyntheticTrialPackets.find(
        (packet) => packet.packetLabel === initialSavedDraftRecord.packetLabel
      )
    : undefined;
  const [selectedSyntheticPacketLabel, setSelectedSyntheticPacketLabel] = useState(
    initialSavedPacket?.packetLabel ?? firstSyntheticTrialPacket.packetLabel
  );
  const [syntheticWorkbenchFilter, setSyntheticWorkbenchFilter] =
    useState<CaseProofSyntheticWorkbenchFilter>("all");
  const [trialWorkspaceDraft, setTrialWorkspaceDraft] =
    useState<CaseProofSyntheticTrialWorkspaceDraft | null>(() =>
      initialSavedPacket ? createSyntheticCaseProofTrialWorkspaceDraft(initialSavedPacket) : null
    );
  const [focusWorkspacePrepareAfterReset, setFocusWorkspacePrepareAfterReset] = useState(false);
  const [focusWorkspaceDraftAfterPersistence, setFocusWorkspaceDraftAfterPersistence] = useState(false);
  const [focusTrialHandoffAfterOpen, setFocusTrialHandoffAfterOpen] = useState(false);
  const [pendingRuntimeCreateDraft, setPendingRuntimeCreateDraft] = useState<{
    client: CaseProofTrialWorkspaceClient;
    actorKey: string | null;
    workspaceId: string;
  } | null>(null);
  const [trialWorkspacePersistenceFeedback, setTrialWorkspacePersistenceFeedback] = useState<string | null>(
    null
  );
  const [trialWorkspaceRuntime, setTrialWorkspaceRuntime] =
    useState<CaseProofTrialWorkspaceRuntimeState>(() =>
      trialWorkspaceClient
        ? { status: "loading", workspace: null }
        : { status: "unavailable", workspace: null }
    );
  const [trialWorkspaceRuntimeBusy, setTrialWorkspaceRuntimeBusy] = useState(false);
  const [trialWorkspaceRuntimeFeedback, setTrialWorkspaceRuntimeFeedback] = useState<string | null>(null);
  const [trialWorkspaceRuntimeScope, setTrialWorkspaceRuntimeScope] = useState(() => ({
    client: trialWorkspaceClient,
    actorKey: trialWorkspaceActorKey
  }));
  const [trialWorkspaceSnapshotRuntime, setTrialWorkspaceSnapshotRuntime] =
    useState<CaseProofTrialWorkspaceSnapshotRuntimeState>(() =>
      trialWorkspaceClient?.getCaseProofSyntheticTrialWorkspaceSnapshot
        ? { status: "loading", snapshot: null }
        : { status: "disabled", snapshot: null }
    );
  const [trialWorkspaceSnapshotScope, setTrialWorkspaceSnapshotScope] = useState(() => ({
    client: trialWorkspaceClient,
    actorKey: trialWorkspaceActorKey,
    workspaceId: null as string | null
  }));
  const [trialStateRefreshCount, setTrialStateRefreshCount] = useState(0);
  const lastTrialSnapshotMismatchRef = useRef<string | null>(null);
  const [onboardingProgressRuntime, setOnboardingProgressRuntime] =
    useState<CaseProofOnboardingProgressRuntimeState>(() =>
      trialWorkspaceClient ? { status: "loading", progress: null } : { status: "unavailable", progress: null }
    );
  const [onboardingProgressBusy, setOnboardingProgressBusy] = useState(false);
  const [onboardingProgressFeedback, setOnboardingProgressFeedback] = useState<string | null>(null);
  const [reportBackRuntime, setReportBackRuntime] = useState<CaseProofTrialReportBackRuntimeState>(() =>
    trialWorkspaceClient ? { status: "loading", reportBack: null } : { status: "unavailable", reportBack: null }
  );
  const [reportBackDraft, setReportBackDraft] = useState<CaseProofTrialReportBackDraftState | null>(null);
  const [reportBackBusy, setReportBackBusy] = useState(false);
  const [reportBackFeedback, setReportBackFeedback] = useState<string | null>(null);
  const [trialFollowUpRecovery, setTrialFollowUpRecovery] =
    useState<CaseProofTrialFollowUpRecoveryState | null>(null);
  const [trialFollowUpRecoveryFeedback, setTrialFollowUpRecoveryFeedback] = useState<string | null>(null);
  const [trialFollowUpRecoveryHydratedScopeKey, setTrialFollowUpRecoveryHydratedScopeKey] =
    useState<string | null>(null);
  const [reportBackScope, setReportBackScope] = useState(() => ({
    client: trialWorkspaceClient,
    actorKey: trialWorkspaceActorKey
  }));
  const [focusReportBackSaveAfterPersistence, setFocusReportBackSaveAfterPersistence] = useState(false);
  const [trialInvitationRuntime, setTrialInvitationRuntime] =
    useState<CaseProofTrialInvitationRuntimeState>(() =>
      trialWorkspaceClient ? { status: "loading", invitation: null } : { status: "unavailable", invitation: null }
    );
  const [trialInvitationBusy, setTrialInvitationBusy] = useState(false);
  const [trialInvitationFeedback, setTrialInvitationFeedback] = useState<string | null>(null);
  const [participantReportBackRuntime, setParticipantReportBackRuntime] =
    useState<CaseProofParticipantReportBackRuntimeState>(() =>
      trialWorkspaceClient
        ? { status: "loading", participantReportBack: null }
        : { status: "unavailable", participantReportBack: null }
    );
  const [participantReportBackFeedback, setParticipantReportBackFeedback] =
    useState<string | null>(null);
  const [observationFrictionCategories, setObservationFrictionCategories] =
    useState<readonly CaseProofSyntheticTrialObservationFrictionCategory[]>([]);
  const [facilitatedSessionContext, setFacilitatedSessionContext] =
    useState<CaseProofSyntheticTrialFacilitatedSessionContext | null>(null);
  const [observationConditionsConfirmed, setObservationConditionsConfirmed] =
    useState(false);
  const [observationBusy, setObservationBusy] = useState(false);
  const [observationFeedback, setObservationFeedback] = useState<string | null>(null);
  const [followUpRetestRuntime, setFollowUpRetestRuntime] =
    useState<CaseProofFollowUpRetestRuntimeState>(() =>
      trialWorkspaceClient?.getCaseProofSyntheticTrialFollowUpRetest
        ? { status: "loading", followUpRetest: null }
        : { status: "disabled", followUpRetest: null }
    );
  const [followUpRetestBusy, setFollowUpRetestBusy] = useState(false);
  const [followUpRetestFeedback, setFollowUpRetestFeedback] = useState<string | null>(null);
  const [ownerHandoffRefreshCount, setOwnerHandoffRefreshCount] = useState(0);
  const [createdInvitationClaimCode, setCreatedInvitationClaimCode] = useState<{
    invitationId: string;
    claimCode: string;
  } | null>(null);
  const [claimCodeCopyFeedback, setClaimCodeCopyFeedback] = useState<string | null>(null);
  const [trialWorkspacePath, setTrialWorkspacePath] = useState<CaseProofTrialWorkspacePath>("create");
  const [joinClaimCodeInput, setJoinClaimCodeInput] = useState("");
  const [joinClaimBusy, setJoinClaimBusy] = useState(false);
  const [joinClaimFeedback, setJoinClaimFeedback] = useState<string | null>(null);
  const [trialCaseSummariesRuntime, setTrialCaseSummariesRuntime] =
    useState<CaseProofTrialCaseSummaryRuntimeState>(() =>
      trialWorkspaceClient
        ? { status: "loading", workspaceId: null, summaries: [] }
        : { status: "unavailable", workspaceId: null, summaries: [] }
    );
  const [trialReviewProgressRuntime, setTrialReviewProgressRuntime] =
    useState<CaseProofTrialReviewProgressRuntimeState>(() =>
      trialWorkspaceClient
        ? { status: "loading", workspaceId: null, progress: [] }
        : { status: "unavailable", workspaceId: null, progress: [] }
    );
  const [trialReviewProgressBusy, setTrialReviewProgressBusy] = useState(false);
  const [trialReviewProgressFeedback, setTrialReviewProgressFeedback] = useState<string | null>(null);
  const [trialMissingInformationResolutionRuntime, setTrialMissingInformationResolutionRuntime] =
    useState<CaseProofTrialMissingInformationResolutionRuntimeState>({
      status: "disabled",
      workspaceId: null,
      resolution: null
    });
  const [trialMissingInformationResolutionBusy, setTrialMissingInformationResolutionBusy] =
    useState(false);
  const [trialMissingInformationResolutionFeedback, setTrialMissingInformationResolutionFeedback] =
    useState<string | null>(null);
  const [trialProductionHoldChoiceRuntime, setTrialProductionHoldChoiceRuntime] =
    useState<CaseProofTrialProductionHoldChoiceRuntimeState>({
      status: "disabled",
      workspaceId: null,
      productionHoldChoice: null
    });
  const [trialProductionHoldChoiceBusy, setTrialProductionHoldChoiceBusy] = useState(false);
  const [trialProductionHoldChoiceFeedback, setTrialProductionHoldChoiceFeedback] =
    useState<string | null>(null);
  const [trialHandoffRehearsalRuntime, setTrialHandoffRehearsalRuntime] =
    useState<CaseProofTrialHandoffRehearsalRuntimeState>({
      status: "disabled",
      workspaceId: null,
      rehearsals: []
    });
  const [trialHandoffRehearsalBusy, setTrialHandoffRehearsalBusy] = useState(false);
  const [trialHandoffRehearsalFeedback, setTrialHandoffRehearsalFeedback] = useState<string | null>(null);
  const [trialHandoffFollowUpDraft, setTrialHandoffFollowUpDraft] =
    useState<CaseProofTrialHandoffFollowUpDraft | null>(null);
  const trialWorkspaceLifecycleBusy =
    trialWorkspaceRuntimeBusy || joinClaimBusy || trialHandoffRehearsalBusy || followUpRetestBusy;
  const [syntheticInvitePreview, setSyntheticInvitePreview] =
    useState<CaseProofSyntheticTrialInvitePreview | null>(null);
  const [syntheticInvitePreviewBusy, setSyntheticInvitePreviewBusy] = useState(false);
  const [syntheticInvitePreviewFeedback, setSyntheticInvitePreviewFeedback] = useState<string | null>(null);
  const [focusInvitePreviewAfterPrepare, setFocusInvitePreviewAfterPrepare] = useState(false);
  const [focusInvitePreviewStatusAfterReview, setFocusInvitePreviewStatusAfterReview] = useState(false);
  const [focusInvitePreviewPrepareAfterReset, setFocusInvitePreviewPrepareAfterReset] = useState(false);
  const [onboardingProgressScope, setOnboardingProgressScope] = useState(() => ({
    client: trialWorkspaceClient,
    actorKey: trialWorkspaceActorKey
  }));
  const trialWorkspaceClientRef = useRef(trialWorkspaceClient);
  const trialWorkspaceActorKeyRef = useRef(trialWorkspaceActorKey);
  const canManageTrialWorkspaceRef = useRef(canManageTrialWorkspace);
  const syntheticInvitePreviewGenerationRef = useRef(0);
  const ownerInvitationGenerationRef = useRef(0);
  const participantReportBackGenerationRef = useRef(0);
  const joinClaimGenerationRef = useRef(0);
  const activeTrialWorkspaceStateVerifiedRef = useRef(false);
  const createdInvitationClaimCodeRef = useRef(createdInvitationClaimCode);
  trialWorkspaceClientRef.current = trialWorkspaceClient;
  trialWorkspaceActorKeyRef.current = trialWorkspaceActorKey;
  canManageTrialWorkspaceRef.current = canManageTrialWorkspace;
  createdInvitationClaimCodeRef.current = createdInvitationClaimCode;
  const syntheticTrialHandoffRehearsalGateEnabled =
    runtimePosture?.gates.syntheticTrialWorkspaceEnabled === true &&
    runtimePosture.gates.syntheticCaseSummariesEnabled === true &&
    runtimePosture.gates.syntheticTrialReviewProgressEnabled === true &&
    runtimePosture.gates.syntheticTrialHandoffRehearsalEnabled === true &&
    runtimePosture.gates.labDirectoryEnabled === true &&
    runtimePosture.gates.productionEnabled === false;
  const syntheticTrialMissingInformationResolutionGateEnabled =
    runtimePosture?.gates.syntheticTrialWorkspaceEnabled === true &&
    runtimePosture.gates.syntheticCaseSummariesEnabled === true &&
    runtimePosture.gates.syntheticTrialReviewProgressEnabled === true &&
    runtimePosture.gates.syntheticTrialMissingInformationResolutionEnabled === true &&
    runtimePosture.gates.productionEnabled === false;
  const syntheticTrialProductionHoldChoiceGateEnabled =
    syntheticTrialMissingInformationResolutionGateEnabled &&
    runtimePosture?.gates.syntheticTrialProductionHoldChoiceEnabled === true;
  const trialWorkspaceRuntimeMatchesCurrentScope =
    trialWorkspaceRuntimeScope.client === trialWorkspaceClient &&
    trialWorkspaceRuntimeScope.actorKey === trialWorkspaceActorKey;
  const currentTrialWorkspaceRuntime: CaseProofTrialWorkspaceRuntimeState =
    trialWorkspaceRuntimeMatchesCurrentScope
      ? trialWorkspaceRuntime
      : { status: "loading", workspace: null };
  const activeTrialWorkspace =
    currentTrialWorkspaceRuntime.status === "ready" ? currentTrialWorkspaceRuntime.workspace : null;
  const activeTrialWorkspaceId =
    activeTrialWorkspace ? activeTrialWorkspace.workspaceId : null;
  const activeTrialWorkspaceMembershipRole = activeTrialWorkspace?.membershipRole ?? null;
  const canManageOwnerTrialWorkspace =
    canManageTrialWorkspace && activeTrialWorkspaceMembershipRole === "owner";
  const onboardingWorkspaceIdRef = useRef<string | null>(activeTrialWorkspaceId);
  onboardingWorkspaceIdRef.current = activeTrialWorkspaceId;
  const currentOnboardingProgressRuntime: CaseProofOnboardingProgressRuntimeState =
    onboardingProgressScope.client !== trialWorkspaceClient ||
    onboardingProgressScope.actorKey !== trialWorkspaceActorKey ||
    (onboardingProgressRuntime.status === "ready" &&
      (currentTrialWorkspaceRuntime.status !== "ready" ||
        onboardingProgressRuntime.progress.workspaceId !== currentTrialWorkspaceRuntime.workspace.workspaceId))
      ? { status: "loading", progress: null }
      : onboardingProgressRuntime;
  const currentReportBackRuntime: CaseProofTrialReportBackRuntimeState =
    reportBackScope.client !== trialWorkspaceClient ||
    reportBackScope.actorKey !== trialWorkspaceActorKey ||
    (reportBackRuntime.status === "ready" &&
      (currentTrialWorkspaceRuntime.status !== "ready" ||
        reportBackRuntime.reportBack.workspaceId !== currentTrialWorkspaceRuntime.workspace.workspaceId))
      ? { status: "loading", reportBack: null }
      : reportBackRuntime;
  const currentReportBackDraft =
    reportBackDraft !== null &&
    reportBackDraft.client === trialWorkspaceClient &&
    reportBackDraft.actorKey === trialWorkspaceActorKey &&
    currentTrialWorkspaceRuntime.status === "ready" &&
    reportBackDraft.workspaceId === currentTrialWorkspaceRuntime.workspace.workspaceId
      ? reportBackDraft.choices
      : null;
  const [guidedReviewPacketLabel, setGuidedReviewPacketLabel] = useState<string | null>(null);
  const [guidedReviewStepIndex, setGuidedReviewStepIndex] = useState(0);
  const [syntheticStagingRehearsal, setSyntheticStagingRehearsal] =
    useState<CaseProofSyntheticStagingRehearsalState | null>(null);
  const [syntheticTrialEvaluationRun, setSyntheticTrialEvaluationRun] =
    useState<CaseProofSyntheticTrialEvaluationRunState | null>(null);
  const [syntheticTrialEvaluationRunPersistence, setSyntheticTrialEvaluationRunPersistence] =
    useState<CaseProofSyntheticTrialEvaluationRunPersistenceState>({ status: "disabled" });
  const [syntheticTrialEvaluationReceiptBusy, setSyntheticTrialEvaluationReceiptBusy] = useState(false);
  const [syntheticTrialEvaluationReceiptFeedback, setSyntheticTrialEvaluationReceiptFeedback] =
    useState<string | null>(null);
  const syntheticTrialEvaluationReceiptGenerationRef = useRef(0);
  const trialWorkspaceDraftRef = useRef<HTMLElement>(null);
  const prepareTrialWorkspaceButtonRef = useRef<HTMLButtonElement>(null);
  const invitePreviewHeadingRef = useRef<HTMLHeadingElement>(null);
  const invitePreviewStatusRef = useRef<HTMLDivElement>(null);
  const invitePreviewPrepareButtonRef = useRef<HTMLButtonElement>(null);
  const reportBackSaveButtonRef = useRef<HTMLButtonElement>(null);
  const guidedReviewHeadingRef = useRef<HTMLHeadingElement>(null);
  const trialTerminalReadoutRef = useRef<HTMLDivElement>(null);
  const joinClaimCodeInputRef = useRef<HTMLInputElement>(null);
  const referenceLibraryRef = useRef<HTMLDivElement>(null);
  const [activeModulePhase, setActiveModulePhase] = useState<CaseProofModulePhaseId>("start");
  const [moduleView, setModuleView] = useState<CaseProofModuleView>(initialView);
  const [activeTrialSectionTarget, setActiveTrialSectionTarget] = useState<string | null>(null);
  const [pendingModuleSectionTarget, setPendingModuleSectionTarget] = useState<string | null>(null);
  const [setupInspectionState, setSetupInspectionState] = useState(
    EMPTY_CASEPROOF_SYNTHETIC_TRIAL_SETUP_INSPECTION_STATE
  );
  const [reviewInspectionState, setReviewInspectionState] = useState(
    EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REVIEW_INSPECTION_STATE
  );
  const [handoffInspectionState, setHandoffInspectionState] = useState(
    EMPTY_CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_STATE
  );
  const [reportBackInspectionState, setReportBackInspectionState] = useState(
    EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_STATE
  );
  const previousSetupInspectionTargetRef = useRef<string | null>(null);
  const previousReviewInspectionTargetRef = useRef<string | null>(null);
  const previousHandoffInspectionTargetRef = useRef<string | null>(null);
  const previousReportBackInspectionTargetRef = useRef<string | null>(null);
  useEffect(() => {
    syntheticTrialEvaluationReceiptGenerationRef.current += 1;
    setActiveTrialSectionTarget(null);
    setSyntheticTrialEvaluationReceiptBusy(false);
    setSyntheticTrialEvaluationReceiptFeedback(null);
  }, [trialWorkspaceActorKey, trialWorkspaceClient]);
  useEffect(() => {
    setModuleView(initialView);
  }, [initialView]);
  useLayoutEffect(() => {
    const library = referenceLibraryRef.current;
    if (!library) {
      return;
    }

    const syncFocusedTrialSurface = () => {
      library.querySelectorAll<HTMLElement>("[data-caseproof-guided-hidden]").forEach((element) => {
        element.hidden = false;
        delete element.dataset.caseproofGuidedHidden;
      });
      library.querySelectorAll<HTMLElement>("[data-caseproof-guided-active]").forEach((element) => {
        delete element.dataset.caseproofGuidedActive;
      });
      if (moduleView !== "guided" || activeTrialSectionTarget === null) {
        return;
      }

      Array.from(library.children).forEach((child) => {
        if (child instanceof HTMLElement && !child.classList.contains("caseproof-guided-active-surface")) {
          child.hidden = true;
          child.dataset.caseproofGuidedHidden = "true";
        }
      });
      const activeTarget = document.getElementById(activeTrialSectionTarget);
      if (activeTarget && library.contains(activeTarget)) {
        let activeTargetAncestor: HTMLElement | null = activeTarget;
        while (activeTargetAncestor && activeTargetAncestor !== library) {
          activeTargetAncestor.hidden = false;
          delete activeTargetAncestor.dataset.caseproofGuidedHidden;
          activeTargetAncestor.dataset.caseproofGuidedActive = "true";
          activeTargetAncestor = activeTargetAncestor.parentElement;
        }
      }
      library.querySelectorAll<HTMLElement>(".caseproof-guided-target-container").forEach((container) => {
        Array.from(container.children).forEach((child) => {
          if (
            child instanceof HTMLElement &&
            !child.classList.contains("caseproof-guided-active-target") &&
            child.dataset.caseproofGuidedActive !== "true"
          ) {
            child.hidden = true;
            child.dataset.caseproofGuidedHidden = "true";
          }
        });
      });
    };

    syncFocusedTrialSurface();
    const observer = new MutationObserver(syncFocusedTrialSurface);
    observer.observe(library, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [activeTrialSectionTarget, moduleView]);
  useEffect(() => {
    if (!pendingModuleSectionTarget) {
      return;
    }
    const section = document.getElementById(pendingModuleSectionTarget);
    if (!section) {
      return;
    }
    section.focus({ preventScroll: true });
    section.scrollIntoView?.({ behavior: "smooth", block: "start" });
    setPendingModuleSectionTarget(null);
  }, [activeModulePhase, activeTrialSectionTarget, moduleView, pendingModuleSectionTarget]);
  useEffect(() => {
    setSetupInspectionState((current) =>
      bindCaseProofSyntheticTrialSetupInspection(
        current,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId
      )
    );
    setReviewInspectionState((current) =>
      bindCaseProofSyntheticTrialReviewInspection(
        current,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId
      )
    );
    setHandoffInspectionState((current) =>
      bindCaseProofSyntheticTrialHandoffInspection(
        current,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId
      )
    );
    setReportBackInspectionState((current) =>
      bindCaseProofSyntheticTrialReportBackInspection(
        current,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId
      )
    );
  }, [trialWorkspaceActorKey, activeTrialWorkspaceId]);
  useEffect(() => {
    const previousTarget = previousSetupInspectionTargetRef.current;
    previousSetupInspectionTargetRef.current = activeTrialSectionTarget;
    if (
      !internalSyntheticTestMode ||
      activeTrialWorkspaceMembershipRole !== "operator" ||
      !trialWorkspaceActorKey ||
      !activeTrialWorkspaceId ||
      setupInspectionState.actorKey !== trialWorkspaceActorKey ||
      setupInspectionState.workspaceId !== activeTrialWorkspaceId ||
      !activeTrialSectionTarget ||
      activeTrialSectionTarget === previousTarget
    ) {
      return;
    }
    const inspectedStep = getCaseProofSyntheticTrialSetupInspectionStepForTarget(activeTrialSectionTarget);
    if (!inspectedStep) {
      return;
    }
    setSetupInspectionState((current) =>
      recordCaseProofSyntheticTrialSetupInspection(
        current,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId,
        inspectedStep.stepId
      )
    );
  }, [
    activeTrialSectionTarget,
    activeTrialWorkspaceId,
    activeTrialWorkspaceMembershipRole,
    internalSyntheticTestMode,
    setupInspectionState.actorKey,
    setupInspectionState.workspaceId,
    trialWorkspaceActorKey
  ]);
  const actorScopedTrialCaseSummariesRuntime: CaseProofTrialCaseSummaryRuntimeState =
    trialCaseSummariesRuntime.status === "ready" &&
    (trialCaseSummariesRuntime.actorKey !== trialWorkspaceActorKey ||
      activeTrialWorkspaceId === null ||
      trialCaseSummariesRuntime.workspaceId !== activeTrialWorkspaceId)
      ? { status: "loading", workspaceId: null, summaries: [] }
      : trialCaseSummariesRuntime;
  const actorScopedTrialReviewProgressRuntime: CaseProofTrialReviewProgressRuntimeState =
    trialReviewProgressRuntime.status === "ready" &&
    (trialReviewProgressRuntime.actorKey !== trialWorkspaceActorKey ||
      activeTrialWorkspaceId === null ||
      trialReviewProgressRuntime.workspaceId !== activeTrialWorkspaceId)
      ? { status: "loading", workspaceId: null, progress: [] }
      : trialReviewProgressRuntime;
  const actorScopedTrialMissingInformationResolutionRuntime:
    CaseProofTrialMissingInformationResolutionRuntimeState =
    trialMissingInformationResolutionRuntime.status === "ready" &&
    (trialMissingInformationResolutionRuntime.actorKey !== trialWorkspaceActorKey ||
      activeTrialWorkspaceId === null ||
      trialMissingInformationResolutionRuntime.workspaceId !== activeTrialWorkspaceId)
      ? { status: "loading", workspaceId: null, resolution: null }
      : trialMissingInformationResolutionRuntime;
  const actorScopedTrialProductionHoldChoiceRuntime: CaseProofTrialProductionHoldChoiceRuntimeState =
    trialProductionHoldChoiceRuntime.status === "ready" &&
    (trialProductionHoldChoiceRuntime.actorKey !== trialWorkspaceActorKey ||
      activeTrialWorkspaceId === null ||
      trialProductionHoldChoiceRuntime.workspaceId !== activeTrialWorkspaceId)
      ? { status: "loading", workspaceId: null, productionHoldChoice: null }
      : trialProductionHoldChoiceRuntime;
  const actorScopedTrialHandoffRehearsalRuntime: CaseProofTrialHandoffRehearsalRuntimeState =
    trialHandoffRehearsalRuntime.status === "ready" &&
    (trialHandoffRehearsalRuntime.actorKey !== trialWorkspaceActorKey ||
      activeTrialWorkspaceId === null ||
      trialHandoffRehearsalRuntime.workspaceId !== activeTrialWorkspaceId)
      ? { status: "loading", workspaceId: null, rehearsals: [] }
      : trialHandoffRehearsalRuntime;
  const actorScopedSyntheticTrialPackets =
    actorScopedTrialCaseSummariesRuntime.status === "ready"
      ? mapSyntheticCaseProofTrialSummariesToPackets(actorScopedTrialCaseSummariesRuntime.summaries)
      : Object.freeze([]);
  const fixedLocalSyntheticWorkbenchReady = !trialWorkspaceClient;
  const syntheticWorkbenchReady = activeTrialWorkspaceId
    ? actorScopedSyntheticTrialPackets.length === 3
    : fixedLocalSyntheticWorkbenchReady;
  const syntheticTrialPackets =
    activeTrialWorkspaceId === null || actorScopedSyntheticTrialPackets.length !== 3
      ? fallbackSyntheticTrialPackets
      : actorScopedSyntheticTrialPackets;
  const visibleSyntheticTrialPackets = filterSyntheticCaseProofTrialPackets(
    syntheticTrialPackets,
    syntheticWorkbenchFilter
  );
  const selectedSyntheticPacket =
    visibleSyntheticTrialPackets.find((packet) => packet.packetLabel === selectedSyntheticPacketLabel) ??
    visibleSyntheticTrialPackets[0] ??
    firstSyntheticTrialPacket;
  const selectedSyntheticPacketDisplayOrder =
    syntheticTrialPackets.findIndex(
      (packet) => packet.packetLabel === selectedSyntheticPacket.packetLabel
    ) + 1;
  const manualLabRouteForPacket = (packet: CaseProofSyntheticWorkbenchPacket) => {
    if (activeTrialWorkspaceId === null || actorScopedTrialCaseSummariesRuntime.status !== "ready") {
      return null;
    }
    const displayOrder =
      syntheticTrialPackets.findIndex((candidate) => candidate.packetLabel === packet.packetLabel) + 1;
    const rawSummary =
      actorScopedTrialCaseSummariesRuntime.summaries.find(
        (summary) => summary.displayOrder === displayOrder
      ) ?? null;
    return projectCaseProofSyntheticTrialManualLabRoute(
      activeTrialWorkspaceId,
      rawSummary,
      syntheticTrialLabRouteError ? null : syntheticTrialLabRoute
    );
  };
  const packetForCurrentLabPresentation = (packet: CaseProofSyntheticWorkbenchPacket) => {
    if (activeTrialWorkspaceId === null) {
      return packet;
    }
    const manualLabRoute = manualLabRouteForPacket(packet);
    return Object.freeze({
      ...packet,
      labLabel: manualLabRoute?.displayName ?? "Manual-review route unavailable"
    });
  };
  const selectedManualLabRoute = manualLabRouteForPacket(selectedSyntheticPacket);
  const selectedManualLabDirectoryEntryId =
    selectedManualLabRoute &&
    syntheticTrialLabRoute &&
    syntheticTrialLabRoute.workspaceId === activeTrialWorkspaceId
      ? syntheticTrialLabRoute.labRoute.labDirectoryEntryId
      : null;
  const selectedSyntheticPacketPresentation = packetForCurrentLabPresentation(selectedSyntheticPacket);
  const selectedPacketEvidence = syntheticWorkbenchReady
    ? projectSyntheticCaseProofTrialPacketEvidence(selectedSyntheticPacket)
    : null;
  const syntheticTrialReviewQueue =
    actorScopedTrialReviewProgressRuntime.status === "ready" &&
    actorScopedTrialCaseSummariesRuntime.status === "ready" &&
    activeTrialWorkspaceId !== null &&
    actorScopedTrialReviewProgressRuntime.workspaceId === activeTrialWorkspaceId &&
    actorScopedTrialCaseSummariesRuntime.workspaceId === activeTrialWorkspaceId &&
    actorScopedTrialReviewProgressRuntime.actorKey === trialWorkspaceActorKey &&
    actorScopedTrialCaseSummariesRuntime.actorKey === trialWorkspaceActorKey
      ? deriveCaseProofSyntheticTrialReviewQueue(
          actorScopedTrialCaseSummariesRuntime.summaries,
          actorScopedTrialReviewProgressRuntime.progress
        )
      : null;
  useEffect(() => {
    const previousTarget = previousReviewInspectionTargetRef.current;
    previousReviewInspectionTargetRef.current = activeTrialSectionTarget;
    const nextDisplayOrder = syntheticTrialReviewQueue?.firstIncompletePacketDisplayOrder ?? null;
    const nextCheckpointId = syntheticTrialReviewQueue?.firstMissingCheckpoint ?? null;
    if (
      !internalSyntheticTestMode ||
      activeTrialWorkspaceMembershipRole !== "operator" ||
      !trialWorkspaceActorKey ||
      !activeTrialWorkspaceId ||
      reviewInspectionState.actorKey !== trialWorkspaceActorKey ||
      reviewInspectionState.workspaceId !== activeTrialWorkspaceId ||
      !activeTrialSectionTarget ||
      activeTrialSectionTarget === previousTarget
    ) {
      return;
    }
    const inspectedCheckpoint = reviewInspectionCheckpointForOpenedTarget({
      targetId: activeTrialSectionTarget,
      displayOrder: nextDisplayOrder,
      checkpointId: nextCheckpointId
    });
    if (!inspectedCheckpoint || nextDisplayOrder === null) {
      return;
    }
    setReviewInspectionState((current) =>
      recordCaseProofSyntheticTrialReviewInspection(
        current,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId,
        nextDisplayOrder,
        inspectedCheckpoint
      )
    );
  }, [
    activeTrialSectionTarget,
    activeTrialWorkspaceId,
    activeTrialWorkspaceMembershipRole,
    internalSyntheticTestMode,
    reviewInspectionState.actorKey,
    reviewInspectionState.workspaceId,
    syntheticTrialReviewQueue?.firstIncompletePacketDisplayOrder,
    syntheticTrialReviewQueue?.firstMissingCheckpoint,
    trialWorkspaceActorKey
  ]);
  const syntheticTrialWorkspaceReadout =
    syntheticTrialReviewQueue &&
    actorScopedTrialReviewProgressRuntime.status === "ready" &&
    actorScopedTrialCaseSummariesRuntime.status === "ready"
      ? deriveCaseProofSyntheticTrialWorkspaceReadout(
          actorScopedTrialCaseSummariesRuntime.summaries,
          actorScopedTrialReviewProgressRuntime.progress
        )
      : null;
  const syntheticTrialHandoffRehearsalQueue =
    syntheticTrialHandoffRehearsalGateEnabled &&
    actorScopedTrialHandoffRehearsalRuntime.status === "ready" &&
    actorScopedTrialCaseSummariesRuntime.status === "ready" &&
    activeTrialWorkspaceId !== null &&
    actorScopedTrialHandoffRehearsalRuntime.workspaceId === activeTrialWorkspaceId &&
    actorScopedTrialCaseSummariesRuntime.workspaceId === activeTrialWorkspaceId &&
    actorScopedTrialHandoffRehearsalRuntime.actorKey === trialWorkspaceActorKey &&
    actorScopedTrialCaseSummariesRuntime.actorKey === trialWorkspaceActorKey &&
    !syntheticTrialLabRouteError &&
    syntheticTrialLabRoute
      ? deriveCaseProofSyntheticTrialHandoffRehearsalQueue(
          activeTrialWorkspaceId,
          actorScopedTrialCaseSummariesRuntime.summaries,
          syntheticTrialLabRoute,
          actorScopedTrialHandoffRehearsalRuntime.rehearsals
        )
      : null;
  const reportBackReviewCount = syntheticTrialWorkspaceReadout?.recordedCheckpoints ?? 0;
  const reportBackPrerequisitesMet =
    currentOnboardingProgressRuntime.status === "ready" &&
    currentOnboardingProgressRuntime.progress.completedStepIds.length === caseProofOnboardingSteps.length &&
    reportBackReviewCount === 15 &&
    (!syntheticTrialHandoffRehearsalGateEnabled ||
      syntheticTrialHandoffRehearsalQueue?.allRecorded === true);
  const reportBackPrerequisitesLoading =
    currentOnboardingProgressRuntime.status === "loading" ||
    actorScopedTrialCaseSummariesRuntime.status === "loading" ||
    actorScopedTrialReviewProgressRuntime.status === "loading" ||
    syntheticTrialLabRoute === undefined ||
    (syntheticTrialHandoffRehearsalGateEnabled &&
      actorScopedTrialHandoffRehearsalRuntime.status === "loading");
  useEffect(() => {
    setReportBackFeedback(null);
  }, [activeTrialWorkspaceId, trialWorkspaceActorKey, trialWorkspaceClient]);
  useEffect(() => {
    const activeWorkspace =
      currentTrialWorkspaceRuntime.status === "ready" ? currentTrialWorkspaceRuntime.workspace : null;
    const loadReportBack = trialWorkspaceClient?.getCaseProofSyntheticTrialReportBack;
    const actorKey = trialWorkspaceActorKey;
    setReportBackScope({ client: trialWorkspaceClient, actorKey });
    if (!activeWorkspace) {
      setReportBackBusy(false);
      setReportBackDraft(null);
      setReportBackRuntime({
        status: currentTrialWorkspaceRuntime.status === "unavailable" ? "unavailable" : "no_workspace",
        reportBack: null
      });
      return;
    }
    if (!reportBackPrerequisitesMet) {
      setReportBackBusy(false);
      setReportBackDraft(null);
      if (!reportBackPrerequisitesLoading) {
        setReportBackFeedback(null);
      }
      setReportBackRuntime({ status: "prerequisite_required", reportBack: null });
      return;
    }
    if (!loadReportBack || !trialWorkspaceClient) {
      setReportBackBusy(false);
      setReportBackDraft(null);
      setReportBackFeedback(null);
      setReportBackRuntime({ status: "unavailable", reportBack: null });
      return;
    }

    let cancelled = false;
    setReportBackBusy(false);
    setReportBackDraft(null);
    setReportBackRuntime({ status: "loading", reportBack: null });
    void loadReportBack()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (!result.available || !result.reportBack) {
          setReportBackRuntime({ status: "unavailable", reportBack: null });
          return;
        }
        if (result.reportBack.workspaceId !== activeWorkspace.workspaceId) {
          setReportBackRuntime({ status: "error", reportBack: null });
          return;
        }
        if (
          !deriveCaseProofSyntheticTrialReportBackReadout(
            result.reportBack,
            activeWorkspace.workspaceId
          )
        ) {
          setReportBackDraft(null);
          setReportBackRuntime({ status: "error", reportBack: null });
          setReportBackFeedback(
            "Report-back state could not be verified. No server choices are shown or treated as saved."
          );
          return;
        }
        setReportBackRuntime({ status: "ready", reportBack: result.reportBack });
        setReportBackDraft({
          client: trialWorkspaceClient,
          actorKey,
          workspaceId: result.reportBack.workspaceId,
          choices: {
            workflowClarity: result.reportBack.workflowClarity,
            packetEvidenceClarity: result.reportBack.packetEvidenceClarity,
            missingInformationClarity: result.reportBack.missingInformationClarity,
            routeOwnerClarity: result.reportBack.routeOwnerClarity,
            trialReadoutClarity: result.reportBack.trialReadoutClarity
          }
        });
      })
      .catch(() => {
        if (!cancelled) {
          setReportBackRuntime({ status: "error", reportBack: null });
          setReportBackFeedback(
            "Report-back choices could not be loaded. No local choices are treated as saved."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentTrialWorkspaceRuntime.status,
    activeTrialWorkspaceId,
    reportBackPrerequisitesLoading,
    reportBackPrerequisitesMet,
    trialStateRefreshCount,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  const actorScopedReviewProgressReady = syntheticTrialReviewQueue !== null;
  const selectedActorScopedReviewProgress = actorScopedReviewProgressReady
    ? actorScopedTrialReviewProgressRuntime.progress.find(
        (progress) => progress.displayOrder === selectedSyntheticPacketDisplayOrder
      ) ?? null
    : null;
  const participantMissingInformationResolution =
    activeTrialWorkspaceMembershipRole === "operator" &&
    actorScopedTrialMissingInformationResolutionRuntime.status === "ready"
      ? actorScopedTrialMissingInformationResolutionRuntime.resolution
      : null;
  const participantProductionHoldChoice =
    activeTrialWorkspaceMembershipRole === "operator" &&
    actorScopedTrialProductionHoldChoiceRuntime.status === "ready"
      ? actorScopedTrialProductionHoldChoiceRuntime.productionHoldChoice
      : null;
  const selectedTrialHandoffRehearsal = syntheticTrialHandoffRehearsalQueue
    ? syntheticTrialHandoffRehearsalQueue.rehearsals.find(
        (rehearsal) => rehearsal.displayOrder === selectedSyntheticPacketDisplayOrder
      ) ?? null
    : null;
  const selectedTrialHandoffNextState = selectedTrialHandoffRehearsal
    ? getCaseProofSyntheticTrialHandoffRehearsalNextState(selectedTrialHandoffRehearsal.state)
    : null;
  const selectedTrialHandoffFollowUpDraft =
    trialHandoffFollowUpDraft &&
    trialHandoffFollowUpDraft.client === trialWorkspaceClient &&
    trialHandoffFollowUpDraft.actorKey === trialWorkspaceActorKey &&
    trialHandoffFollowUpDraft.workspaceId === activeTrialWorkspaceId &&
    selectedTrialHandoffRehearsal !== null &&
    trialHandoffFollowUpDraft.summaryId === selectedTrialHandoffRehearsal.summaryId &&
    trialHandoffFollowUpDraft.revision === selectedTrialHandoffRehearsal.revision
      ? trialHandoffFollowUpDraft
      : null;
  const selectedTrialHandoffFollowUpRequired =
    selectedTrialHandoffFollowUpDraft?.followUpRequired ??
    selectedTrialHandoffRehearsal?.followUpRequired ??
    false;
  const firstPendingTrialHandoffRehearsal = syntheticTrialHandoffRehearsalQueue?.firstPendingDisplayOrder
    ? syntheticTrialHandoffRehearsalQueue.rehearsals[
        syntheticTrialHandoffRehearsalQueue.firstPendingDisplayOrder - 1
      ] ?? null
    : null;
  const firstPendingTrialHandoffPacket = firstPendingTrialHandoffRehearsal
    ? syntheticTrialPackets[firstPendingTrialHandoffRehearsal.displayOrder - 1] ?? null
    : null;
  const firstPendingTrialHandoffDisplayOrder =
    firstPendingTrialHandoffRehearsal?.displayOrder === 1 ||
    firstPendingTrialHandoffRehearsal?.displayOrder === 2 ||
    firstPendingTrialHandoffRehearsal?.displayOrder === 3
      ? firstPendingTrialHandoffRehearsal.displayOrder
      : null;
  const firstPendingTrialHandoffNextState = firstPendingTrialHandoffRehearsal
    ? getCaseProofSyntheticTrialHandoffRehearsalNextState(firstPendingTrialHandoffRehearsal.state)
    : null;
  useEffect(() => {
    const previousTarget = previousHandoffInspectionTargetRef.current;
    previousHandoffInspectionTargetRef.current = activeTrialSectionTarget;
    if (
      !internalSyntheticTestMode ||
      activeTrialWorkspaceMembershipRole !== "operator" ||
      !trialWorkspaceActorKey ||
      !activeTrialWorkspaceId ||
      handoffInspectionState.actorKey !== trialWorkspaceActorKey ||
      handoffInspectionState.workspaceId !== activeTrialWorkspaceId ||
      !activeTrialSectionTarget ||
      activeTrialSectionTarget === previousTarget
    ) {
      return;
    }
    const inspectedTransition = handoffInspectionTransitionForOpenedTarget({
      targetId: activeTrialSectionTarget,
      displayOrder: firstPendingTrialHandoffDisplayOrder,
      nextState: firstPendingTrialHandoffNextState
    });
    if (!inspectedTransition || firstPendingTrialHandoffDisplayOrder === null) {
      return;
    }
    setHandoffInspectionState((current) =>
      recordCaseProofSyntheticTrialHandoffInspection(
        current,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId,
        firstPendingTrialHandoffDisplayOrder,
        inspectedTransition
      )
    );
  }, [
    activeTrialSectionTarget,
    activeTrialWorkspaceId,
    activeTrialWorkspaceMembershipRole,
    firstPendingTrialHandoffDisplayOrder,
    firstPendingTrialHandoffNextState,
    handoffInspectionState.actorKey,
    handoffInspectionState.workspaceId,
    internalSyntheticTestMode,
    trialWorkspaceActorKey
  ]);
  useEffect(() => {
    const previousTarget = previousReportBackInspectionTargetRef.current;
    previousReportBackInspectionTargetRef.current = activeTrialSectionTarget;
    const reportBackStageOpen =
      reportBackPrerequisitesMet &&
      (!syntheticTrialHandoffRehearsalGateEnabled ||
        syntheticTrialHandoffRehearsalQueue?.allRecorded === true);
    if (
      !internalSyntheticTestMode ||
      activeTrialWorkspaceMembershipRole !== "operator" ||
      !trialWorkspaceActorKey ||
      !activeTrialWorkspaceId ||
      reportBackInspectionState.actorKey !== trialWorkspaceActorKey ||
      reportBackInspectionState.workspaceId !== activeTrialWorkspaceId ||
      !reportBackStageOpen ||
      !activeTrialSectionTarget ||
      activeTrialSectionTarget === previousTarget
    ) {
      return;
    }
    const inspectedChoice = reportBackInspectionChoiceForOpenedTarget(activeTrialSectionTarget);
    if (!inspectedChoice) {
      return;
    }
    setReportBackInspectionState((current) =>
      recordCaseProofSyntheticTrialReportBackInspection(
        current,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId,
        inspectedChoice
      )
    );
  }, [
    activeTrialSectionTarget,
    activeTrialWorkspaceId,
    activeTrialWorkspaceMembershipRole,
    internalSyntheticTestMode,
    reportBackInspectionState.actorKey,
    reportBackInspectionState.workspaceId,
    reportBackPrerequisitesMet,
    syntheticTrialHandoffRehearsalGateEnabled,
    syntheticTrialHandoffRehearsalQueue?.allRecorded,
    trialWorkspaceActorKey
  ]);
  const syntheticTrialWorkspaceReadoutContinuation = (() => {
    if (!syntheticTrialWorkspaceReadout) {
      return null;
    }
    if (syntheticTrialWorkspaceReadout.nextAction.kind !== "open_report_back") {
      return {
        kind: "continue_review" as const,
        label: `${syntheticTrialWorkspaceReadout.nextAction.packetLabel} | ${syntheticTrialWorkspaceReadout.nextAction.checkpointLabel}`,
        detail: syntheticTrialWorkspaceReadout.nextAction.detail,
        buttonLabel: `${canManageTrialWorkspace ? "Continue" : "View"} ${syntheticTrialWorkspaceReadout.nextAction.packetLabel}`,
        displayOrder: syntheticTrialWorkspaceReadout.nextAction.packetDisplayOrder
      };
    }
    if (!syntheticTrialHandoffRehearsalGateEnabled) {
      return {
        kind: "open_report_back" as const,
        label: "Prepare the trial report-back",
        detail: syntheticTrialWorkspaceReadout.nextAction.detail,
        buttonLabel: "Open Report-Back Checklist"
      };
    }
    if (!syntheticTrialHandoffRehearsalQueue) {
      return {
        kind: "blocked" as const,
        label: "Rehearsal progress unavailable",
        detail:
          "The exact three-packet rehearsal state could not be verified, so Report-Back remains locked.",
        buttonLabel: null
      };
    }
    if (
      !syntheticTrialHandoffRehearsalQueue.allRecorded &&
      firstPendingTrialHandoffRehearsal &&
      firstPendingTrialHandoffPacket
    ) {
      const nextState = getCaseProofSyntheticTrialHandoffRehearsalNextState(
        firstPendingTrialHandoffRehearsal.state
      );
      if (!nextState) {
        return {
          kind: "blocked" as const,
          label: "Rehearsal progress unavailable",
          detail: "The next fixed rehearsal transition could not be verified.",
          buttonLabel: null
        };
      }
      return {
        kind: "continue_handoff" as const,
        label: `${firstPendingTrialHandoffPacket.packetLabel} | Manual-handoff rehearsal`,
        detail: `${nextState === "rehearsal_prepared" ? "Prepare" : "Record"} the next synthetic rehearsal state. No delivery occurs.`,
        buttonLabel: `${nextState === "rehearsal_prepared" ? "Prepare" : "Record"} ${firstPendingTrialHandoffPacket.packetLabel} rehearsal`,
        displayOrder: firstPendingTrialHandoffRehearsal.displayOrder
      };
    }
    return {
      kind: "open_report_back" as const,
      label: "Prepare the trial report-back",
      detail: "All three synthetic manual-handoff rehearsals are recorded. Report-Back can now be reviewed.",
      buttonLabel: "Open Report-Back Checklist"
    };
  })();
  const selectedPacketRequirementSummary = selectedPacketEvidence
    ? {
        ready: selectedPacketEvidence.requirements.filter((item) => item.statusLabel === "Present").length,
        attention: selectedPacketEvidence.requirements.filter((item) => item.statusLabel !== "Present").length
      }
    : { ready: 0, attention: 0 };
  const syntheticTrialPacketSummary = summarizeSyntheticCaseProofTrialPackets(
    syntheticWorkbenchReady ? syntheticTrialPackets : []
  );
  const syntheticStagingRehearsalScope =
    activeTrialWorkspaceId && trialWorkspaceActorKey && syntheticWorkbenchReady
      ? {
          actorKey: trialWorkspaceActorKey,
          workspaceId: activeTrialWorkspaceId,
          packetId: selectedSyntheticPacket.packetLabel as CaseProofSyntheticStagingRehearsalPacketId
        }
      : null;
  const currentSyntheticStagingRehearsal =
    syntheticStagingRehearsal && syntheticStagingRehearsalScope
      ? isCaseProofSyntheticStagingRehearsalInScope(
          syntheticStagingRehearsal,
          syntheticStagingRehearsalScope
        )
        ? syntheticStagingRehearsal
        : null
      : null;
  const syntheticStagingRehearsalEnabled =
    canManageTrialWorkspace && syntheticWorkbenchReady && syntheticStagingRehearsalScope !== null;
  const syntheticStagingRehearsalStatus = !canManageTrialWorkspace
    ? "View only"
    : activeTrialWorkspaceId && !syntheticWorkbenchReady
      ? "Summaries unavailable"
    : !syntheticStagingRehearsalScope
      ? "Workspace required"
      : currentSyntheticStagingRehearsal?.status === "complete"
        ? "Rehearsal complete"
        : currentSyntheticStagingRehearsal
          ? "In progress"
          : "Ready";
  const syntheticStagingRehearsalTone: CaseProofTone =
    activeTrialWorkspaceId && !syntheticWorkbenchReady
      ? "danger"
      : !canManageTrialWorkspace || !syntheticStagingRehearsalScope
      ? "warn"
      : currentSyntheticStagingRehearsal?.status === "complete"
        ? "good"
        : "neutral";
  const selectedSyntheticPacketLabelRef = useRef(selectedSyntheticPacket.packetLabel);
  const selectedReviewSummaryIdRef = useRef(
    selectedActorScopedReviewProgress?.summaryId ?? null
  );
  const selectedHandoffSummaryIdRef = useRef(selectedTrialHandoffRehearsal?.summaryId ?? null);
  selectedSyntheticPacketLabelRef.current = selectedSyntheticPacket.packetLabel;
  selectedReviewSummaryIdRef.current = selectedActorScopedReviewProgress?.summaryId ?? null;
  selectedHandoffSummaryIdRef.current = selectedTrialHandoffRehearsal?.summaryId ?? null;
  const syntheticWorkbenchScopeKey = activeTrialWorkspaceId
    ? `${trialWorkspaceActorKey ?? "anonymous"}:${activeTrialWorkspaceId}`
    : "fixed-local-demo";
  const syntheticWorkbenchScopeKeyRef = useRef(syntheticWorkbenchScopeKey);
  useEffect(() => {
    if (syntheticWorkbenchScopeKeyRef.current === syntheticWorkbenchScopeKey) {
      return;
    }

    syntheticWorkbenchScopeKeyRef.current = syntheticWorkbenchScopeKey;
    setSyntheticWorkbenchFilter("all");
    setSelectedSyntheticPacketLabel(firstSyntheticTrialPacket.packetLabel);
    setTrialWorkspaceDraft(null);
    setGuidedReviewPacketLabel(null);
    setGuidedReviewStepIndex(0);
    setTrialWorkspacePersistenceFeedback(null);
  }, [firstSyntheticTrialPacket.packetLabel, syntheticWorkbenchScopeKey]);
  const ownerInvitationScopeKey = `${trialWorkspaceActorKey ?? "anonymous"}:${activeTrialWorkspaceId ?? "no-workspace"}:${
    activeTrialWorkspaceMembershipRole ?? "no-role"
  }`;
  const ownerInvitationScopeKeyRef = useRef(ownerInvitationScopeKey);
  useEffect(() => {
    if (ownerInvitationScopeKeyRef.current === ownerInvitationScopeKey) {
      return;
    }

    ownerInvitationScopeKeyRef.current = ownerInvitationScopeKey;
    ownerInvitationGenerationRef.current += 1;
    participantReportBackGenerationRef.current += 1;
    setSyntheticInvitePreview(null);
    setSyntheticInvitePreviewBusy(false);
    setSyntheticInvitePreviewFeedback(null);
    setCreatedInvitationClaimCode(null);
    setClaimCodeCopyFeedback(null);
    setTrialInvitationFeedback(null);
    setParticipantReportBackFeedback(null);
    setObservationFrictionCategories([]);
    setFacilitatedSessionContext(null);
    setObservationConditionsConfirmed(false);
    setObservationBusy(false);
    setObservationFeedback(null);
    setFollowUpRetestBusy(false);
    setFollowUpRetestFeedback(null);
  }, [ownerInvitationScopeKey]);
  const joinClaimScopeKey = `${trialWorkspaceActorKey ?? "anonymous"}:${currentTrialWorkspaceRuntime.status}:${
    activeTrialWorkspaceId ?? "no-workspace"
  }`;
  const joinClaimScopeKeyRef = useRef(joinClaimScopeKey);
  useEffect(() => {
    if (joinClaimScopeKeyRef.current === joinClaimScopeKey) {
      return;
    }

    joinClaimScopeKeyRef.current = joinClaimScopeKey;
    joinClaimGenerationRef.current += 1;
    setTrialWorkspacePath("create");
    setJoinClaimCodeInput("");
    setJoinClaimBusy(false);
    setJoinClaimFeedback(null);
  }, [joinClaimScopeKey]);
  useEffect(() => {
    if (!pendingRuntimeCreateDraft) {
      return;
    }

    const pendingScopeMatches =
      pendingRuntimeCreateDraft.client === trialWorkspaceClient &&
      pendingRuntimeCreateDraft.actorKey === trialWorkspaceActorKey &&
      pendingRuntimeCreateDraft.workspaceId === activeTrialWorkspaceId;
    if (!pendingScopeMatches) {
      setPendingRuntimeCreateDraft(null);
      return;
    }
    if (!syntheticWorkbenchReady) {
      return;
    }

    setTrialWorkspaceDraft(
      createSyntheticCaseProofTrialWorkspaceDraft(selectedSyntheticPacketPresentation)
    );
    setFocusWorkspaceDraftAfterPersistence(true);
    setPendingRuntimeCreateDraft(null);
  }, [
    activeTrialWorkspaceId,
    pendingRuntimeCreateDraft,
    selectedSyntheticPacketPresentation,
    syntheticWorkbenchReady,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  const currentSyntheticInvitePreview =
    canManageOwnerTrialWorkspace &&
    syntheticWorkbenchReady &&
    syntheticInvitePreview &&
    activeTrialWorkspaceId === syntheticInvitePreview.workspaceId &&
    selectedSyntheticPacket.packetLabel === syntheticInvitePreview.packetLabel &&
    (activeTrialWorkspaceId === null ||
      (selectedManualLabRoute !== null &&
        syntheticInvitePreview.labLabel === selectedManualLabRoute.displayName))
      ? syntheticInvitePreview
      : null;
  const currentTrialInvitationRuntime: CaseProofTrialInvitationRuntimeState =
    !activeTrialWorkspace
      ? currentTrialWorkspaceRuntime.status === "unavailable"
        ? { status: "unavailable", invitation: null }
        : { status: "no_workspace", invitation: null }
      : activeTrialWorkspace.membershipRole !== "owner"
        ? { status: "not_owner", invitation: null }
        : trialInvitationRuntime.status === "ready" && trialInvitationRuntime.scopeKey !== ownerInvitationScopeKey
          ? { status: "loading", invitation: null }
          : trialInvitationRuntime;
  const currentTrialInvitation =
    currentTrialInvitationRuntime.status === "ready" ? currentTrialInvitationRuntime.invitation : null;
  const trialWorkspaceSnapshotReaderAvailable = Boolean(
    trialWorkspaceClient?.getCaseProofSyntheticTrialWorkspaceSnapshot
  );
  const allowPartialTrialWorkspaceClientInTests = import.meta.env.MODE === "test";
  const trialWorkspaceSnapshotRequired = Boolean(
    activeTrialWorkspaceId &&
      trialWorkspaceClient &&
      (trialWorkspaceSnapshotReaderAvailable || !allowPartialTrialWorkspaceClientInTests)
  );
  const trialWorkspaceSnapshotMatchesCurrentScope =
    trialWorkspaceSnapshotScope.client === trialWorkspaceClient &&
    trialWorkspaceSnapshotScope.actorKey === trialWorkspaceActorKey &&
    trialWorkspaceSnapshotScope.workspaceId === activeTrialWorkspaceId;
  const currentTrialWorkspaceSnapshotRuntime: CaseProofTrialWorkspaceSnapshotRuntimeState =
    !trialWorkspaceSnapshotRequired
      ? { status: "disabled", snapshot: null }
      : !trialWorkspaceSnapshotReaderAvailable
        ? { status: "unavailable", snapshot: null }
      : trialWorkspaceSnapshotMatchesCurrentScope
        ? trialWorkspaceSnapshotRuntime
        : { status: "loading", snapshot: null };
  const expectedSnapshotParticipantStatus:
    | CaseProofSyntheticTrialWorkspaceSnapshot["participantStatus"]
    | null =
    activeTrialWorkspaceMembershipRole === "operator"
      ? "joined"
      : currentTrialInvitationRuntime.status !== "ready"
        ? null
        : currentTrialInvitation === null
          ? "not_invited"
          : currentTrialInvitation.status === "pending"
            ? "claim_pending"
            : currentTrialInvitation.status === "accepted"
              ? "joined"
              : null;
  const expectedSnapshotReportBack =
    currentReportBackRuntime.status === "prerequisite_required"
      ? ({ state: "locked", reportBack: null } as const)
      : currentReportBackRuntime.status === "ready"
        ? ({ state: "ready", reportBack: currentReportBackRuntime.reportBack } as const)
        : null;
  const expectedTrialWorkspaceSnapshot: CaseProofSyntheticTrialWorkspaceSnapshot | null =
    activeTrialWorkspace &&
    expectedSnapshotParticipantStatus &&
    currentOnboardingProgressRuntime.status === "ready" &&
    actorScopedTrialCaseSummariesRuntime.status === "ready" &&
    !syntheticTrialLabRouteError &&
    syntheticTrialLabRoute &&
    syntheticTrialLabRoute.workspaceId === activeTrialWorkspace.workspaceId &&
    actorScopedTrialReviewProgressRuntime.status === "ready" &&
    actorScopedTrialHandoffRehearsalRuntime.status === "ready" &&
    expectedSnapshotReportBack
      ? {
          workspace: activeTrialWorkspace,
          participantStatus: expectedSnapshotParticipantStatus,
          onboardingProgress: currentOnboardingProgressRuntime.progress,
          caseSummaries: actorScopedTrialCaseSummariesRuntime.summaries,
          labRoute: syntheticTrialLabRoute.labRoute,
          summaryBindings: syntheticTrialLabRoute.summaryBindings,
          reviewProgress: actorScopedTrialReviewProgressRuntime.progress,
          handoffRehearsals: actorScopedTrialHandoffRehearsalRuntime.rehearsals,
          reportBackState: expectedSnapshotReportBack.state,
          reportBack: expectedSnapshotReportBack.reportBack,
          evaluationReceipt:
            currentTrialWorkspaceSnapshotRuntime.status === "ready"
              ? currentTrialWorkspaceSnapshotRuntime.snapshot.evaluationReceipt
              : null
        }
      : null;
  const trialSnapshotReadFingerprint = JSON.stringify({
    invitation:
      currentTrialInvitationRuntime.status === "ready"
        ? currentTrialInvitationRuntime.invitation
        : currentTrialInvitationRuntime.status,
    onboarding: currentOnboardingProgressRuntime,
    summaries: actorScopedTrialCaseSummariesRuntime,
    labRoute: syntheticTrialLabRouteError ? "error" : syntheticTrialLabRoute,
    review: actorScopedTrialReviewProgressRuntime,
    handoff: actorScopedTrialHandoffRehearsalRuntime,
    reportBack: currentReportBackRuntime
  });
  const trialWorkspaceSnapshotConsistent =
    !trialWorkspaceSnapshotRequired ||
    (currentTrialWorkspaceSnapshotRuntime.status === "ready" &&
      expectedTrialWorkspaceSnapshot !== null &&
      JSON.stringify(currentTrialWorkspaceSnapshotRuntime.snapshot) ===
        JSON.stringify(expectedTrialWorkspaceSnapshot));
  const trialSnapshotDetailedReadsReady = expectedTrialWorkspaceSnapshot !== null;
  const trialSnapshotDetailedReadsLoading =
    currentTrialInvitationRuntime.status === "loading" ||
    currentOnboardingProgressRuntime.status === "loading" ||
    actorScopedTrialCaseSummariesRuntime.status === "loading" ||
    syntheticTrialLabRoute === undefined ||
    actorScopedTrialReviewProgressRuntime.status === "loading" ||
    actorScopedTrialHandoffRehearsalRuntime.status === "loading" ||
    currentReportBackRuntime.status === "loading";
  const verifiedTrialWorkspaceSnapshot =
    trialWorkspaceSnapshotRequired &&
    trialWorkspaceSnapshotConsistent &&
    currentTrialWorkspaceSnapshotRuntime.status === "ready"
      ? currentTrialWorkspaceSnapshotRuntime.snapshot
      : null;
  const activeTrialWorkspaceStateVerified =
    activeTrialWorkspaceId === null ||
    (allowPartialTrialWorkspaceClientInTests && !trialWorkspaceSnapshotReaderAvailable) ||
    verifiedTrialWorkspaceSnapshot !== null;
  activeTrialWorkspaceStateVerifiedRef.current = activeTrialWorkspaceStateVerified;
  const currentCreatedInvitationClaimCode =
    activeTrialWorkspaceStateVerified &&
    currentTrialInvitation?.status === "pending" &&
    createdInvitationClaimCode?.invitationId === currentTrialInvitation.invitationId
      ? createdInvitationClaimCode
      : null;
  useEffect(() => {
    if (!activeTrialWorkspaceId || activeTrialWorkspaceStateVerified) {
      return;
    }
    ownerInvitationGenerationRef.current += 1;
    setTrialInvitationBusy(false);
    setClaimCodeCopyFeedback(null);
  }, [activeTrialWorkspaceId, activeTrialWorkspaceStateVerified]);
  useEffect(() => {
    const loadSnapshot = trialWorkspaceClient?.getCaseProofSyntheticTrialWorkspaceSnapshot;
    const workspaceId = activeTrialWorkspaceId;
    setTrialWorkspaceSnapshotScope({
      client: trialWorkspaceClient,
      actorKey: trialWorkspaceActorKey,
      workspaceId
    });
    if (!loadSnapshot || !trialWorkspaceClient) {
      setTrialWorkspaceSnapshotRuntime({
        status: workspaceId && trialWorkspaceClient ? "unavailable" : "disabled",
        snapshot: null
      });
      return;
    }
    if (!workspaceId) {
      setTrialWorkspaceSnapshotRuntime({ status: "no_workspace", snapshot: null });
      return;
    }

    let cancelled = false;
    setTrialWorkspaceSnapshotRuntime({ status: "loading", snapshot: null });
    void loadSnapshot()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (!result.available || !result.snapshot) {
          setTrialWorkspaceSnapshotRuntime({ status: "unavailable", snapshot: null });
          return;
        }
        if (result.snapshot.workspace.workspaceId !== workspaceId) {
          setTrialWorkspaceSnapshotRuntime({ status: "error", snapshot: null });
          return;
        }
        setTrialWorkspaceSnapshotRuntime({ status: "ready", snapshot: result.snapshot });
      })
      .catch(() => {
        if (!cancelled) {
          setTrialWorkspaceSnapshotRuntime({ status: "error", snapshot: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTrialWorkspaceId,
    trialStateRefreshCount,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    lastTrialSnapshotMismatchRef.current = null;
  }, [activeTrialWorkspaceId, trialWorkspaceActorKey, trialWorkspaceClient]);
  useEffect(() => {
    const loadFollowUpRetest = trialWorkspaceClient?.getCaseProofSyntheticTrialFollowUpRetest;
    const workspaceId = activeTrialWorkspaceId;
    const scopeKey = `${trialWorkspaceActorKey ?? "anonymous"}:${workspaceId ?? "no-workspace"}`;
    if (!trialWorkspaceClient || !loadFollowUpRetest) {
      setFollowUpRetestRuntime({ status: "disabled", followUpRetest: null });
      return;
    }
    if (!workspaceId) {
      setFollowUpRetestRuntime({ status: "no_workspace", followUpRetest: null });
      return;
    }

    let cancelled = false;
    setFollowUpRetestRuntime({ status: "loading", followUpRetest: null });
    void loadFollowUpRetest()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (!result.available) {
          setFollowUpRetestRuntime({ status: "unavailable", followUpRetest: null });
          return;
        }
        if (
          result.followUpRetest !== null &&
          result.followUpRetest.workspaceId !== workspaceId
        ) {
          setFollowUpRetestRuntime({ status: "error", followUpRetest: null });
          return;
        }
        setFollowUpRetestRuntime({
          status: "ready",
          followUpRetest: result.followUpRetest,
          scopeKey
        });
      })
      .catch(() => {
        if (!cancelled) {
          setFollowUpRetestRuntime({ status: "error", followUpRetest: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTrialWorkspaceId,
    trialStateRefreshCount,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    if (
      !trialWorkspaceSnapshotRequired ||
      currentTrialWorkspaceSnapshotRuntime.status !== "ready" ||
      !trialSnapshotDetailedReadsReady
    ) {
      return;
    }
    if (trialWorkspaceSnapshotConsistent) {
      lastTrialSnapshotMismatchRef.current = null;
      return;
    }
    if (lastTrialSnapshotMismatchRef.current === "attempted") {
      return;
    }
    lastTrialSnapshotMismatchRef.current = "attempted";
    setTrialStateRefreshCount((count) => count + 1);
    void onRefreshReadiness?.({ preserveAuthorization: true }).catch(() => undefined);
  }, [
    currentTrialWorkspaceSnapshotRuntime,
    onRefreshReadiness,
    trialSnapshotReadFingerprint,
    trialSnapshotDetailedReadsReady,
    trialWorkspaceSnapshotConsistent,
    trialWorkspaceSnapshotRequired
  ]);
  const currentParticipantReportBackRuntime: CaseProofParticipantReportBackRuntimeState =
    !activeTrialWorkspace
      ? currentTrialWorkspaceRuntime.status === "unavailable"
        ? { status: "unavailable", participantReportBack: null }
        : { status: "no_workspace", participantReportBack: null }
      : activeTrialWorkspace.membershipRole !== "owner"
        ? { status: "not_owner", participantReportBack: null }
        : participantReportBackRuntime.status === "ready" &&
            (participantReportBackRuntime.scopeKey !== ownerInvitationScopeKey ||
              participantReportBackRuntime.participantReportBack.workspaceId !==
                activeTrialWorkspace.workspaceId)
          ? { status: "loading", participantReportBack: null }
          : participantReportBackRuntime;
  const followUpRetestScopeKey = `${trialWorkspaceActorKey ?? "anonymous"}:${
    activeTrialWorkspaceId ?? "no-workspace"
  }`;
  const currentFollowUpRetest =
    followUpRetestRuntime.status === "ready" &&
    followUpRetestRuntime.scopeKey === followUpRetestScopeKey &&
    (followUpRetestRuntime.followUpRetest === null ||
      followUpRetestRuntime.followUpRetest.workspaceId === activeTrialWorkspaceId)
      ? followUpRetestRuntime.followUpRetest
      : null;
  const followUpRetestStateVerified =
    followUpRetestRuntime.status === "disabled" ||
    (followUpRetestRuntime.status === "ready" &&
      followUpRetestRuntime.scopeKey === followUpRetestScopeKey);
  const guidedReviewSteps = getSyntheticCaseProofGuidedReviewSteps(
    selectedSyntheticPacketPresentation
  );
  const trialWorkspaceDraftMatchesSelection =
    syntheticWorkbenchReady &&
    trialWorkspaceDraft?.packetLabel === selectedSyntheticPacket.packetLabel &&
    (activeTrialWorkspaceId === null ||
      trialWorkspaceDraft.labLabel === selectedSyntheticPacketPresentation.labLabel);
  const browserLocalDraftInScope =
    activeTrialWorkspaceId === null && fixedLocalSyntheticWorkbenchReady;
  const savedTrialWorkspaceDraft =
    browserLocalDraftInScope && trialWorkspacePersistence.status === "saved"
      ? trialWorkspacePersistence.record
      : null;
  const savedTrialWorkspacePacket = savedTrialWorkspaceDraft
    ? syntheticTrialPackets.find(
        (packet) => packet.packetLabel === savedTrialWorkspaceDraft.packetLabel
      )
    : undefined;
  const savedTrialWorkspaceGuidedStepCount = savedTrialWorkspacePacket
    ? getSyntheticCaseProofGuidedReviewSteps(savedTrialWorkspacePacket).length
    : 0;
  const savedTrialWorkspaceAtFinalStep =
    savedTrialWorkspaceDraft !== null &&
    savedTrialWorkspaceDraft.guidedStepIndex !== null &&
    savedTrialWorkspaceDraft.guidedStepIndex === savedTrialWorkspaceGuidedStepCount - 1;
  const savedTrialWorkspaceDraftMatchesSelection =
    savedTrialWorkspaceDraft?.packetLabel === selectedSyntheticPacket.packetLabel;
  const savedGuidedReviewStepIndex = savedTrialWorkspaceDraftMatchesSelection
    ? savedTrialWorkspaceDraft.guidedStepIndex
    : null;
  const savedGuidedReviewAtFinalStep =
    savedGuidedReviewStepIndex !== null &&
    savedGuidedReviewStepIndex === guidedReviewSteps.length - 1;
  const guidedReviewActive =
    trialWorkspaceDraftMatchesSelection && guidedReviewPacketLabel === selectedSyntheticPacket.packetLabel;
  const activeGuidedReviewStep = guidedReviewSteps[guidedReviewStepIndex] ?? guidedReviewSteps[0]!;
  const guidedReviewAtFinalStep = guidedReviewStepIndex === guidedReviewSteps.length - 1;
  const activeReviewCheckpointId = CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.includes(
    activeGuidedReviewStep.key as CaseProofSyntheticTrialReviewCheckpointId
  )
    ? (activeGuidedReviewStep.key as CaseProofSyntheticTrialReviewCheckpointId)
    : null;
  const selectedCompletedReviewCheckpointIds =
    selectedActorScopedReviewProgress?.completedCheckpointIds ?? [];
  const selectedFirstUnrecordedCheckpointIndex =
    CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.findIndex(
      (checkpointId) => !selectedCompletedReviewCheckpointIds.includes(checkpointId)
    );
  const selectedPacketReviewStepIndex =
    selectedFirstUnrecordedCheckpointIndex === -1
      ? CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length - 1
      : selectedFirstUnrecordedCheckpointIndex;
  const selectedReviewCheckpointComplete = activeReviewCheckpointId
    ? selectedCompletedReviewCheckpointIds.includes(activeReviewCheckpointId)
    : false;
  const selectedReviewCheckpointCount = selectedCompletedReviewCheckpointIds.length;
  const selectedMissingInformationCheckpointRecorded =
    selectedSyntheticPacketDisplayOrder === 1 &&
    CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.slice(0, 3).every(
      (checkpointId, index) => selectedCompletedReviewCheckpointIds[index] === checkpointId
    );
  const selectedMissingInformationResolutionRecorded =
    participantMissingInformationResolution !== null &&
    selectedActorScopedReviewProgress !== null &&
    participantMissingInformationResolution.workspaceId ===
      selectedActorScopedReviewProgress.workspaceId &&
    participantMissingInformationResolution.summaryId === selectedActorScopedReviewProgress.summaryId;
  const selectedProductionHoldChoiceRecorded =
    participantProductionHoldChoice !== null &&
    selectedActorScopedReviewProgress !== null &&
    participantProductionHoldChoice.workspaceId === selectedActorScopedReviewProgress.workspaceId &&
    participantProductionHoldChoice.summaryId === selectedActorScopedReviewProgress.summaryId;
  const selectedProductionHoldContinueRecorded =
    selectedProductionHoldChoiceRecorded &&
    participantProductionHoldChoice?.choice === "continue_human_review";
  const selectedReviewCheckpointRequiresMissingInformationResolution =
    syntheticTrialMissingInformationResolutionGateEnabled &&
    activeTrialWorkspaceMembershipRole === "operator" &&
    selectedSyntheticPacketDisplayOrder === 1 &&
    (activeReviewCheckpointId === "route" || activeReviewCheckpointId === "review") &&
    (!selectedMissingInformationCheckpointRecorded ||
      !selectedMissingInformationResolutionRecorded ||
      (syntheticTrialProductionHoldChoiceGateEnabled && !selectedProductionHoldContinueRecorded));
  const selectedPacketReviewActionLabel = !canManageTrialWorkspace
    ? "View selected packet review"
    : selectedReviewCheckpointCount === 0
      ? "Start selected packet review"
      : selectedReviewCheckpointCount === CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length
        ? "Review selected packet record"
        : "Continue selected packet review";
  const nextTrialReviewPacket = syntheticTrialReviewQueue?.firstIncompletePacketDisplayOrder
    ? syntheticTrialPackets[syntheticTrialReviewQueue.firstIncompletePacketDisplayOrder - 1] ?? null
    : null;
  const nextTrialReviewCheckpointIndex = syntheticTrialReviewQueue?.firstMissingCheckpoint
    ? CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.indexOf(
        syntheticTrialReviewQueue.firstMissingCheckpoint
      )
    : -1;
  const nextTrialReviewCheckpointLabel =
    nextTrialReviewPacket && nextTrialReviewCheckpointIndex >= 0
      ? getSyntheticCaseProofGuidedReviewSteps(nextTrialReviewPacket)[nextTrialReviewCheckpointIndex]?.label ?? null
      : null;
  const reviewCheckpointControlDisabled =
    !activeTrialWorkspaceStateVerified ||
    !selectedActorScopedReviewProgress ||
    !activeReviewCheckpointId ||
    !canManageTrialWorkspace ||
    selectedReviewCheckpointRequiresMissingInformationResolution ||
    trialReviewProgressBusy ||
    trialMissingInformationResolutionBusy ||
    trialProductionHoldChoiceBusy ||
    trialHandoffRehearsalBusy ||
    reportBackBusy;
  const selectedPacketReviewFullyRecorded =
    selectedReviewCheckpointCount === CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length;
  const selectedTrialHandoffIsFirstPending =
    selectedTrialHandoffRehearsal !== null &&
    syntheticTrialHandoffRehearsalQueue?.firstPendingDisplayOrder ===
      selectedTrialHandoffRehearsal.displayOrder;
  const selectedTrialHandoffInspectionClosed =
    internalSyntheticTestMode &&
    canManageTrialWorkspace &&
    activeTrialWorkspaceMembershipRole === "operator" &&
    selectedTrialHandoffRehearsal !== null &&
    (selectedTrialHandoffRehearsal.displayOrder === 1 ||
      selectedTrialHandoffRehearsal.displayOrder === 2 ||
      selectedTrialHandoffRehearsal.displayOrder === 3) &&
    selectedTrialHandoffNextState !== null &&
    !canRecordCaseProofSyntheticTrialHandoffRehearsal(
      selectedTrialHandoffRehearsal.displayOrder,
      selectedTrialHandoffNextState,
      scopedCaseProofSyntheticTrialHandoffInspection(
        handoffInspectionState,
        trialWorkspaceActorKey,
        activeTrialWorkspaceId
      )
    );
  const selectedTrialHandoffControlsDisabled =
    !activeTrialWorkspaceStateVerified ||
    !canManageTrialWorkspace ||
    selectedReviewCheckpointRequiresMissingInformationResolution ||
    trialMissingInformationResolutionBusy ||
    !selectedPacketReviewFullyRecorded ||
    !selectedTrialHandoffIsFirstPending ||
    !selectedManualLabRoute ||
    !selectedTrialHandoffRehearsal ||
    selectedTrialHandoffNextState === null ||
    selectedTrialHandoffInspectionClosed ||
    trialReviewProgressBusy ||
    trialHandoffRehearsalBusy ||
    reportBackBusy ||
    !trialWorkspaceClient?.saveCaseProofSyntheticTrialHandoffRehearsal ||
    !trialWorkspaceClient?.getCaseProofSyntheticTrialHandoffRehearsals;
  const selectedTrialHandoffActionLabel =
    selectedTrialHandoffNextState === "rehearsal_prepared"
      ? "Prepare rehearsal"
      : selectedTrialHandoffNextState === "rehearsal_recorded"
        ? "Record rehearsal"
        : null;
  const reportBackChoices: CaseProofSyntheticTrialReportBackChoices =
    currentReportBackDraft ??
    (currentReportBackRuntime.status === "ready"
      ? {
          workflowClarity: currentReportBackRuntime.reportBack.workflowClarity,
          packetEvidenceClarity: currentReportBackRuntime.reportBack.packetEvidenceClarity,
          missingInformationClarity: currentReportBackRuntime.reportBack.missingInformationClarity,
          routeOwnerClarity: currentReportBackRuntime.reportBack.routeOwnerClarity,
          trialReadoutClarity: currentReportBackRuntime.reportBack.trialReadoutClarity
        }
      : emptyCaseProofReportBackChoices);
  const reportBackAnsweredCount = caseProofReportBackPrompts.filter(
    (prompt) => reportBackChoices?.[prompt.key] !== "unanswered"
  ).length;
  const reportBackNextSafeQuestion = (() => {
    const followUp = caseProofReportBackPrompts.find(
      (prompt) => reportBackChoices?.[prompt.key] === "needs_follow_up"
    );
    if (followUp) {
      return followUp.followUpQuestion;
    }
    const unanswered = caseProofReportBackPrompts.find(
      (prompt) => reportBackChoices?.[prompt.key] === "unanswered"
    );
    return unanswered
      ? unanswered.unansweredQuestion
      : "Is a controlled staging demo worth scoping with Tina?";
  })();
  const persistedReportBackReadout =
    syntheticTrialWorkspaceReadout &&
    currentTrialWorkspaceRuntime.status === "ready" &&
    currentReportBackRuntime.status === "ready"
      ? deriveCaseProofSyntheticTrialReportBackReadout(
          currentReportBackRuntime.reportBack,
          currentTrialWorkspaceRuntime.workspace.workspaceId
        )
      : null;
  const participantReportBackReadout =
    currentTrialWorkspaceRuntime.status === "ready" &&
    currentParticipantReportBackRuntime.status === "ready" &&
    currentParticipantReportBackRuntime.participantReportBack.participantStatus === "joined" &&
    currentParticipantReportBackRuntime.participantReportBack.reportBack
      ? deriveCaseProofSyntheticTrialReportBackReadout(
          currentParticipantReportBackRuntime.participantReportBack.reportBack,
          currentTrialWorkspaceRuntime.workspace.workspaceId
        )
      : null;
  const participantEvaluationReceipt =
    currentParticipantReportBackRuntime.status === "ready"
      ? currentParticipantReportBackRuntime.participantReportBack.evaluationReceipt
      : null;
  const participantObservation =
    currentParticipantReportBackRuntime.status === "ready"
      ? currentParticipantReportBackRuntime.participantReportBack.observation
      : null;
  const followUpRetestComparison =
    currentFollowUpRetest && participantObservation
      ? {
          resolved: currentFollowUpRetest.focusCategories.filter(
            (category) => !participantObservation.frictionCategories.includes(category)
          ),
          repeated: currentFollowUpRetest.focusCategories.filter((category) =>
            participantObservation.frictionCategories.includes(category)
          ),
          newFriction: participantObservation.frictionCategories.filter(
            (category) => !currentFollowUpRetest.focusCategories.includes(category)
          )
        }
      : null;
  const participantReportBackSummary: CaseProofSignal =
    currentParticipantReportBackRuntime.status === "ready"
      ? currentParticipantReportBackRuntime.participantReportBack.participantStatus === "not_invited"
        ? {
            label: "Participant report-back",
            status: "Not invited",
            tone: "neutral",
            detail: "No participant claim handoff exists for this workspace."
          }
        : currentParticipantReportBackRuntime.participantReportBack.participantStatus === "claim_pending"
          ? {
              label: "Participant report-back",
              status: "Claim pending",
              tone: "warn",
              detail: "A manual claim code is pending. No participant has joined or submitted feedback."
            }
          : participantEvaluationReceipt
            ? {
                label: "Participant evaluation",
                status: "Evaluation recorded",
                tone: "good",
                detail:
                  "The participant recorded the terminal synthetic evaluation for the current fixed feedback. This is not approval, human verification, staging admission, production access, or PHI authority."
              }
            : participantReportBackReadout
              ? {
                  label: "Participant report-back",
                  status: participantReportBackReadout.statusLabel,
                  tone: participantReportBackReadout.statusTone,
                  detail: participantReportBackReadout.statusDetail
                }
              : {
                  label: "Participant report-back",
                  status: "Response pending",
                  tone: "warn",
                  detail: "A participant joined, but no bounded report-back has been saved yet."
                }
      : currentParticipantReportBackRuntime.status === "loading"
        ? {
            label: "Participant report-back",
            status: "Refreshing",
            tone: "neutral",
            detail: "Checking the owner-visible participant status for this workspace."
          }
        : currentParticipantReportBackRuntime.status === "error"
          ? {
              label: "Participant report-back",
              status: "Unavailable",
              tone: "danger",
              detail: "Participant status could not be verified, so no fallback data is shown."
            }
          : {
              label: "Participant report-back",
              status: "Unavailable",
              tone: "neutral",
              detail: "This environment does not expose an owner-visible participant report-back."
            };
  const trialFollowUpWorklist =
    currentTrialWorkspaceRuntime.status === "ready" &&
    currentReportBackRuntime.status === "ready" &&
    actorScopedTrialCaseSummariesRuntime.status === "ready" &&
    actorScopedTrialReviewProgressRuntime.status === "ready"
      ? deriveCaseProofSyntheticTrialFollowUpWorklist(
          currentReportBackRuntime.reportBack,
          currentTrialWorkspaceRuntime.workspace.workspaceId,
          actorScopedTrialCaseSummariesRuntime.summaries,
          actorScopedTrialReviewProgressRuntime.progress
        )
      : null;
  const trialFollowUpRecoveryWorklistKey = trialFollowUpWorklist
    ? trialFollowUpWorklist.items.map((item) => item.key).join("|")
    : null;
  const activeTrialFollowUpRecoveryItem =
    trialFollowUpRecovery &&
    trialFollowUpRecovery.client === trialWorkspaceClient &&
    trialFollowUpRecovery.actorKey === trialWorkspaceActorKey &&
    activeTrialWorkspaceId === trialFollowUpRecovery.workspaceId &&
    trialFollowUpWorklist?.workspaceId === trialFollowUpRecovery.workspaceId
      ? trialFollowUpWorklist.items.find((item) => item.key === trialFollowUpRecovery.itemKey) ?? null
      : null;
  useEffect(() => {
    setTrialFollowUpRecovery(null);
    setTrialFollowUpRecoveryFeedback(null);
    setTrialFollowUpRecoveryHydratedScopeKey(null);
  }, [activeTrialWorkspaceId, trialWorkspaceActorKey, trialWorkspaceClient]);
  const syntheticTrialEvaluationCheckpointScope: CaseProofSyntheticTrialEvaluationRunScope | null =
    typeof trialWorkspaceActorKey === "string" &&
    trialWorkspaceActorKey.length > 0 &&
    trialWorkspaceActorKey.length <= 256 &&
    trialWorkspaceActorKey.trim() === trialWorkspaceActorKey &&
    currentTrialWorkspaceRuntime.status === "ready"
      ? {
          actorKey: trialWorkspaceActorKey,
          workspaceId: currentTrialWorkspaceRuntime.workspace.workspaceId
        }
      : null;
  const syntheticTrialEvaluationRunScope: CaseProofSyntheticTrialEvaluationRunScope | null =
    syntheticTrialEvaluationCheckpointScope &&
    activeTrialWorkspaceStateVerified &&
    persistedReportBackReadout?.persisted === true &&
    persistedReportBackReadout.answeredCount === 5 &&
    persistedReportBackReadout.unansweredCount === 0 &&
    trialFollowUpWorklist !== null &&
    trialFollowUpWorklist.workspaceId === syntheticTrialEvaluationCheckpointScope.workspaceId &&
    trialFollowUpWorklist.openItemCount === persistedReportBackReadout.needsFollowUpCount &&
    trialFollowUpWorklist.items.every((item) => item.choice === "needs_follow_up")
      ? syntheticTrialEvaluationCheckpointScope
      : null;
  const syntheticTrialEvaluationPersistenceAllowed =
    caseProofSyntheticTrialEvaluationRunPersistenceAllowed(
      syntheticDraftPersistenceAllowed,
      runtimePosture
    );
  const trialFollowUpRecoveryScopeKey = syntheticTrialEvaluationCheckpointScope
    ? JSON.stringify([
        syntheticTrialEvaluationCheckpointScope.actorKey,
        syntheticTrialEvaluationCheckpointScope.workspaceId
      ])
    : null;
  useEffect(() => {
    if (
      !syntheticTrialEvaluationCheckpointScope ||
      !trialWorkspaceClient ||
      !trialFollowUpWorklist ||
      trialFollowUpWorklist.workspaceId !== syntheticTrialEvaluationCheckpointScope.workspaceId
    ) {
      setTrialFollowUpRecovery(null);
      setTrialFollowUpRecoveryHydratedScopeKey(null);
      return;
    }

    const loaded = loadCaseProofSyntheticTrialFollowUpRecovery(
      syntheticTrialEvaluationCheckpointScope,
      {
        enabled: syntheticTrialEvaluationPersistenceAllowed,
        storage: syntheticFollowUpRecoveryStorage
      }
    );
    if (loaded.status === "saved") {
      const restoredItem = trialFollowUpWorklist.items.find(
        (item) => item.key === loaded.checkpoint.itemKey
      );
      if (restoredItem) {
        setTrialFollowUpRecovery({
          client: trialWorkspaceClient,
          actorKey: syntheticTrialEvaluationCheckpointScope.actorKey,
          workspaceId: syntheticTrialEvaluationCheckpointScope.workspaceId,
          itemKey: restoredItem.key
        });
      } else {
        const cleared = clearCaseProofSyntheticTrialFollowUpRecovery(
          syntheticTrialEvaluationCheckpointScope,
          {
            enabled: syntheticTrialEvaluationPersistenceAllowed,
            storage: syntheticFollowUpRecoveryStorage
          }
        );
        setTrialFollowUpRecovery(null);
        if (cleared.status === "unavailable") {
          setTrialFollowUpRecoveryFeedback(
            "A stale browser recovery marker could not be removed. The server-loaded follow-up worklist remains authoritative."
          );
        }
      }
    } else if (loaded.status === "unavailable") {
      setTrialFollowUpRecovery(null);
      setTrialFollowUpRecoveryFeedback(
        "Browser recovery is unavailable. Reopen the item from the server-loaded follow-up worklist after a reload."
      );
    } else {
      setTrialFollowUpRecovery(null);
    }
    setTrialFollowUpRecoveryHydratedScopeKey(
      JSON.stringify([
        syntheticTrialEvaluationCheckpointScope.actorKey,
        syntheticTrialEvaluationCheckpointScope.workspaceId
      ])
    );
  }, [
    syntheticFollowUpRecoveryStorage,
    syntheticTrialEvaluationCheckpointScope?.actorKey,
    syntheticTrialEvaluationCheckpointScope?.workspaceId,
    syntheticTrialEvaluationPersistenceAllowed,
    trialFollowUpRecoveryWorklistKey,
    trialWorkspaceClient
  ]);
  const currentSyntheticTrialEvaluationRun =
    syntheticTrialEvaluationRun && syntheticTrialEvaluationRunScope
      ? resolveCaseProofSyntheticTrialEvaluationRun(
          syntheticTrialEvaluationRun,
          syntheticTrialEvaluationRunScope
        )
      : null;
  const currentSyntheticTrialEvaluationReceipt =
    currentTrialWorkspaceSnapshotRuntime.status === "ready" &&
    currentReportBackRuntime.status === "ready" &&
    currentTrialWorkspaceSnapshotRuntime.snapshot.evaluationReceipt?.sourceReportBackRevision ===
      currentReportBackRuntime.reportBack.revision
      ? currentTrialWorkspaceSnapshotRuntime.snapshot.evaluationReceipt
      : null;
  const syntheticTrialEvaluationRecorded = currentSyntheticTrialEvaluationReceipt !== null;
  const syntheticTrialEvaluationRunComplete =
    syntheticTrialEvaluationRecorded || currentSyntheticTrialEvaluationRun?.status === "complete";
  const syntheticTrialEvaluationActionLabel =
    syntheticTrialEvaluationRecorded
      ? "Open Trial Readout"
      : currentSyntheticTrialEvaluationRun?.status === "in_progress"
      ? `Resume ${currentSyntheticTrialEvaluationRun.activeStep.label}`
      : currentSyntheticTrialEvaluationRun?.status === "complete"
        ? canManageTrialWorkspace
          ? "Resume Review-To-Readout Handoff"
          : "Open Trial Readout"
        : "Start self-guided evaluation";
  const syntheticTrialEvaluationPersistenceDetail =
    syntheticTrialEvaluationRunPersistence.status === "saved"
      ? "This browser remembers only the synthetic evaluation step for the verified actor and workspace."
      : syntheticTrialEvaluationRunPersistence.status === "unavailable"
        ? "Browser checkpoint saving is unavailable; the evaluation remains usable for this session."
        : syntheticTrialEvaluationRunPersistence.status === "invalid"
          ? "An invalid or stale browser checkpoint was discarded; start a fresh evaluation when ready."
          : syntheticTrialEvaluationPersistenceAllowed
            ? "The next evaluation step will be saved in this browser after you start."
            : "Evaluation progress is session-only in this environment.";
  const syntheticTrialEvaluationRunContinuationLabel = (
    stepId: CaseProofSyntheticTrialEvaluationRunStepId
  ): string =>
    currentSyntheticTrialEvaluationRun?.status === "in_progress" &&
    currentSyntheticTrialEvaluationRun.activeStep.id === stepId
      ? `Self-guided evaluation | Step ${currentSyntheticTrialEvaluationRun.stepNumber} of ${currentSyntheticTrialEvaluationRun.totalSteps}`
      : "Next review step";
  const syntheticTrialEvaluationRunProgress = (
    stepId: CaseProofSyntheticTrialEvaluationRunStepId
  ) =>
    currentSyntheticTrialEvaluationRun?.status === "in_progress" &&
    currentSyntheticTrialEvaluationRun.activeStep.id === stepId ? (
      <progress
        className="caseproof-evaluation-run-progress"
        aria-label="Self-guided evaluation progress"
        value={currentSyntheticTrialEvaluationRun.stepNumber}
        max={currentSyntheticTrialEvaluationRun.totalSteps}
      />
    ) : null;
  useEffect(() => {
    if (!syntheticTrialEvaluationRunScope) {
      setSyntheticTrialEvaluationRun(null);
      setSyntheticTrialEvaluationRunPersistence(
        syntheticTrialEvaluationPersistenceAllowed ? { status: "empty" } : { status: "disabled" }
      );
      return;
    }

    const loaded = loadCaseProofSyntheticTrialEvaluationRun(
      syntheticTrialEvaluationRunScope,
      {
        enabled: syntheticTrialEvaluationPersistenceAllowed,
        storage: syntheticDraftStorage
      }
    );
    setSyntheticTrialEvaluationRunPersistence(loaded);
    setSyntheticTrialEvaluationRun(loaded.status === "saved" ? loaded.state : null);
  }, [
    syntheticDraftStorage,
    syntheticTrialEvaluationPersistenceAllowed,
    syntheticTrialEvaluationRunScope?.actorKey,
    syntheticTrialEvaluationRunScope?.workspaceId
  ]);
  const reportBackReviewPrerequisitesMet =
    currentOnboardingProgressRuntime.status === "ready" &&
    currentOnboardingProgressRuntime.progress.completedStepIds.length === caseProofOnboardingSteps.length &&
    reportBackReviewCount === 15;
  const reportBackControlsDisabled =
    !activeTrialWorkspaceStateVerified ||
    !canManageTrialWorkspace ||
    !reportBackPrerequisitesMet ||
    currentReportBackRuntime.status !== "ready" ||
      onboardingProgressBusy ||
      trialReviewProgressBusy ||
      trialHandoffRehearsalBusy ||
      reportBackBusy ||
      syntheticTrialEvaluationReceiptBusy;
  const reportBackStatus: { label: string; tone: CaseProofTone; detail: string } = !reportBackPrerequisitesMet
      ? {
          label:
            syntheticTrialHandoffRehearsalGateEnabled &&
            reportBackReviewPrerequisitesMet
              ? `${syntheticTrialHandoffRehearsalQueue?.recordedCount ?? 0} of 3 rehearsals recorded`
              : `${reportBackAnsweredCount} of 5 answered`,
          tone: "warn",
          detail:
            !reportBackReviewPrerequisitesMet
              ? "Save remains locked until exact onboarding 4 of 4 and review 15 of 15 are recorded."
              : actorScopedTrialHandoffRehearsalRuntime.status === "loading"
                ? "Checking the exact three-packet rehearsal state. Report-Back remains locked."
                : syntheticTrialHandoffRehearsalQueue
                  ? `Report-Back remains locked until all three synthetic manual-handoff rehearsals are recorded. ${syntheticTrialHandoffRehearsalQueue.recordedCount} of 3 are recorded.`
                  : "The exact three-packet rehearsal state could not be verified. Report-Back remains locked."
        }
      : !canManageTrialWorkspace
        ? {
            label: "View only",
            tone: "neutral",
            detail: "View only. Operators or admins can save fixed synthetic evaluator feedback."
          }
      : currentReportBackRuntime.status === "ready"
        ? {
            label: reportBackAnsweredCount === caseProofReportBackPrompts.length
              ? "Complete"
              : `${reportBackAnsweredCount} of 5 answered`,
            tone: reportBackAnsweredCount === caseProofReportBackPrompts.length ? "good" : "warn",
            detail: "Only these five fixed synthetic choices can be saved. No note, approval, or decision is captured."
          }
        : currentReportBackRuntime.status === "loading"
          ? { label: "Loading", tone: "neutral", detail: "Checking saved report-back choices." }
          : currentReportBackRuntime.status === "error"
            ? {
                label: "Unavailable",
                tone: "danger",
                detail: "Saved report-back choices could not be verified, so saving remains closed."
              }
            : {
                label: "Unavailable",
                tone: "neutral",
                detail: "Report-back persistence is unavailable in this environment."
              };
  const activePhase =
    caseProofModulePhases.find((phase) => phase.id === activeModulePhase) ?? caseProofModulePhases[0];
  const activeModuleSections = caseProofModuleSections.filter((section) => section.phase === activeModulePhase);
  const syntheticWorkbenchFilters: ReadonlyArray<{
    id: CaseProofSyntheticWorkbenchFilter;
    label: string;
    count: number;
  }> = [
    { id: "all", label: "All", count: syntheticTrialPacketSummary.total },
    { id: "ready", label: "Ready", count: syntheticTrialPacketSummary.readyForReview },
    { id: "needs_information", label: "Needs info", count: syntheticTrialPacketSummary.needsInformation },
    {
      id: "reference_complete",
      label: "Reference",
      count: syntheticTrialPacketSummary.referenceComplete
    }
  ];
  useEffect(() => {
    setTrialWorkspaceRuntimeBusy(false);
    setOnboardingProgressBusy(false);
    setOnboardingProgressFeedback(null);
    setTrialReviewProgressBusy(false);
    setTrialReviewProgressFeedback(null);
    if (
      trialWorkspaceRuntimeScope.client !== trialWorkspaceClient ||
      trialWorkspaceRuntimeScope.actorKey !== trialWorkspaceActorKey
    ) {
      setTrialWorkspaceDraft(null);
      setGuidedReviewPacketLabel(null);
      setGuidedReviewStepIndex(0);
    }
    setTrialWorkspaceRuntimeScope({ client: trialWorkspaceClient, actorKey: trialWorkspaceActorKey });
    setOnboardingProgressScope({ client: trialWorkspaceClient, actorKey: trialWorkspaceActorKey });
    if (!trialWorkspaceClient) {
      setTrialWorkspaceRuntime({ status: "unavailable", workspace: null });
      setTrialWorkspaceRuntimeFeedback(null);
      setOnboardingProgressRuntime({ status: "unavailable", progress: null });
      setTrialReviewProgressRuntime({ status: "unavailable", workspaceId: null, progress: [] });
      return;
    }

    let cancelled = false;
    setTrialWorkspaceRuntime({ status: "loading", workspace: null });
    setTrialWorkspaceRuntimeFeedback(null);
    void trialWorkspaceClient
      .getCaseProofSyntheticTrialWorkspace()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (!result.available) {
          setTrialWorkspaceRuntime({ status: "unavailable", workspace: null });
          return;
        }
        setTrialWorkspaceRuntime(
          result.workspace
            ? { status: "ready", workspace: result.workspace }
            : { status: "empty", workspace: null }
        );
      })
      .catch(() => {
        if (!cancelled) {
          setTrialWorkspaceRuntime({ status: "error", workspace: null });
          setTrialWorkspaceRuntimeFeedback("Workspace status could not be loaded. No changes were made.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [trialWorkspaceActorKey, trialWorkspaceClient]);
  useEffect(() => {
    const loadInvitation = trialWorkspaceClient?.getCaseProofSyntheticTrialInvitation;
    if (!activeTrialWorkspace) {
      setTrialInvitationBusy(false);
      setTrialInvitationRuntime(
        currentTrialWorkspaceRuntime.status === "unavailable"
          ? { status: "unavailable", invitation: null }
          : { status: "no_workspace", invitation: null }
      );
      return;
    }
    if (activeTrialWorkspace.membershipRole !== "owner") {
      setTrialInvitationBusy(false);
      setTrialInvitationRuntime({ status: "not_owner", invitation: null });
      return;
    }
    if (!loadInvitation) {
      setTrialInvitationBusy(false);
      setTrialInvitationRuntime({ status: "unavailable", invitation: null });
      return;
    }

    let cancelled = false;
    setTrialInvitationBusy(false);
    setTrialInvitationRuntime({ status: "loading", invitation: null });
    void loadInvitation()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (!result.available) {
          setTrialInvitationRuntime({ status: "unavailable", invitation: null });
          return;
        }
        if (result.invitation && result.invitation.workspaceId !== activeTrialWorkspace.workspaceId) {
          setTrialInvitationRuntime({ status: "error", invitation: null });
          setTrialInvitationFeedback(
            "Invitation status could not be verified for the active workspace. Claim handoff remains closed."
          );
          return;
        }
        setTrialInvitationRuntime({
          status: "ready",
          invitation: result.invitation,
          scopeKey: ownerInvitationScopeKey
        });
        const revealedClaimCode = createdInvitationClaimCodeRef.current;
        if (
          revealedClaimCode &&
          (result.invitation?.status !== "pending" ||
            result.invitation.invitationId !== revealedClaimCode.invitationId)
        ) {
          setCreatedInvitationClaimCode(null);
          setClaimCodeCopyFeedback(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTrialInvitationRuntime({ status: "error", invitation: null });
          setTrialInvitationFeedback(
            "Invitation status could not be loaded. Claim handoff remains closed until the active workspace can be verified."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTrialWorkspace,
    currentTrialWorkspaceRuntime.status,
    ownerHandoffRefreshCount,
    ownerInvitationScopeKey,
    trialStateRefreshCount,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    const loadParticipantReportBack =
      trialWorkspaceClient?.getCaseProofSyntheticTrialParticipantReportBack;
    if (!activeTrialWorkspace) {
      setParticipantReportBackRuntime(
        currentTrialWorkspaceRuntime.status === "unavailable"
          ? { status: "unavailable", participantReportBack: null }
          : { status: "no_workspace", participantReportBack: null }
      );
      return;
    }
    if (activeTrialWorkspace.membershipRole !== "owner") {
      setParticipantReportBackRuntime({ status: "not_owner", participantReportBack: null });
      return;
    }
    if (!loadParticipantReportBack) {
      setParticipantReportBackRuntime({ status: "unavailable", participantReportBack: null });
      return;
    }

    let cancelled = false;
    const operationGeneration = participantReportBackGenerationRef.current;
    const operationScopeKey = ownerInvitationScopeKey;
    const isCurrentLoad = () =>
      !cancelled &&
      participantReportBackGenerationRef.current === operationGeneration &&
      ownerInvitationScopeKeyRef.current === operationScopeKey;
    setParticipantReportBackFeedback(null);
    setParticipantReportBackRuntime({ status: "loading", participantReportBack: null });
    void loadParticipantReportBack()
      .then((result) => {
        if (!isCurrentLoad()) {
          return;
        }
        if (!result.available || !result.participantReportBack) {
          setParticipantReportBackRuntime({ status: "unavailable", participantReportBack: null });
          return;
        }
        const participantReportBack = result.participantReportBack;
        const reportBackReadout = participantReportBack.reportBack
          ? deriveCaseProofSyntheticTrialReportBackReadout(
              participantReportBack.reportBack,
              activeTrialWorkspace.workspaceId
            )
          : null;
        if (
          participantReportBack.workspaceId !== activeTrialWorkspace.workspaceId ||
          (participantReportBack.participantStatus !== "joined" &&
            participantReportBack.reportBack !== null) ||
          (participantReportBack.reportBack !== null && reportBackReadout === null)
        ) {
          setParticipantReportBackRuntime({ status: "error", participantReportBack: null });
          setParticipantReportBackFeedback(
            "Participant report-back could not be verified for the active workspace. No fallback data is shown."
          );
          return;
        }
        setParticipantReportBackRuntime({
          status: "ready",
          participantReportBack,
          scopeKey: operationScopeKey
        });
      })
      .catch(() => {
        if (isCurrentLoad()) {
          setParticipantReportBackRuntime({ status: "error", participantReportBack: null });
          setParticipantReportBackFeedback(
            "Participant report-back could not be loaded. No changes were made."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTrialWorkspace,
    currentTrialWorkspaceRuntime.status,
    ownerInvitationScopeKey,
    ownerHandoffRefreshCount,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    const activeWorkspace =
      currentTrialWorkspaceRuntime.status === "ready" ? currentTrialWorkspaceRuntime.workspace : null;
    const loadProgress = trialWorkspaceClient?.getCaseProofSyntheticTrialOnboardingProgress;
    if (!activeWorkspace) {
      setOnboardingProgressBusy(false);
      setOnboardingProgressRuntime(
        currentTrialWorkspaceRuntime.status === "unavailable"
          ? { status: "unavailable", progress: null }
          : { status: "no_workspace", progress: null }
      );
      return;
    }
    if (!loadProgress) {
      setOnboardingProgressBusy(false);
      setOnboardingProgressFeedback(null);
      setOnboardingProgressRuntime({ status: "unavailable", progress: null });
      return;
    }

    let cancelled = false;
    setOnboardingProgressScope({ client: trialWorkspaceClient, actorKey: trialWorkspaceActorKey });
    setOnboardingProgressBusy(false);
    setOnboardingProgressRuntime({ status: "loading", progress: null });
    void loadProgress()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (!result.available) {
          setOnboardingProgressRuntime({ status: "unavailable", progress: null });
          return;
        }
        if (!result.progress || result.progress.workspaceId !== activeWorkspace.workspaceId) {
          setOnboardingProgressRuntime({ status: "no_workspace", progress: null });
          return;
        }
        setOnboardingProgressRuntime({ status: "ready", progress: result.progress });
      })
      .catch(() => {
        if (!cancelled) {
          setOnboardingProgressRuntime({ status: "error", progress: null });
          setOnboardingProgressFeedback(
            "Onboarding progress could not be loaded. Completion is unavailable until backend state can be verified."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    trialWorkspaceActorKey,
    trialWorkspaceClient,
    currentTrialWorkspaceRuntime.status,
    activeTrialWorkspaceId,
    trialStateRefreshCount
  ]);
  useEffect(() => {
    const loadResolution =
      trialWorkspaceClient?.getCaseProofSyntheticTrialMissingInformationResolution;
    if (!syntheticTrialMissingInformationResolutionGateEnabled) {
      setTrialMissingInformationResolutionBusy(false);
      setTrialMissingInformationResolutionFeedback(null);
      setTrialMissingInformationResolutionRuntime({
        status: "disabled",
        workspaceId: null,
        resolution: null
      });
      return;
    }
    if (!activeTrialWorkspace) {
      setTrialMissingInformationResolutionBusy(false);
      setTrialMissingInformationResolutionRuntime({
        status:
          currentTrialWorkspaceRuntime.status === "loading"
            ? "loading"
            : currentTrialWorkspaceRuntime.status === "error"
              ? "error"
              : "no_workspace",
        workspaceId: null,
        resolution: null
      });
      return;
    }
    if (activeTrialWorkspace.membershipRole !== "operator") {
      setTrialMissingInformationResolutionBusy(false);
      setTrialMissingInformationResolutionFeedback(null);
      setTrialMissingInformationResolutionRuntime({
        status: "not_participant",
        workspaceId: null,
        resolution: null
      });
      return;
    }
    if (!loadResolution) {
      setTrialMissingInformationResolutionRuntime({
        status: "unavailable",
        workspaceId: null,
        resolution: null
      });
      return;
    }

    const actorKey = trialWorkspaceActorKey;
    let cancelled = false;
    setTrialMissingInformationResolutionBusy(false);
    setTrialMissingInformationResolutionFeedback(null);
    setTrialMissingInformationResolutionRuntime({
      status: "loading",
      workspaceId: null,
      resolution: null
    });
    void loadResolution()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (!result.available || result.workspaceId !== activeTrialWorkspace.workspaceId) {
          setTrialMissingInformationResolutionRuntime({
            status: "error",
            workspaceId: null,
            resolution: null
          });
          return;
        }
        setTrialMissingInformationResolutionRuntime({
          status: "ready",
          actorKey,
          workspaceId: result.workspaceId,
          resolution: result.resolution
        });
      })
      .catch(() => {
        if (!cancelled) {
          setTrialMissingInformationResolutionRuntime({
            status: "error",
            workspaceId: null,
            resolution: null
          });
          setTrialMissingInformationResolutionFeedback(
            "Synthetic resolution state could not be verified. No completion is assumed."
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeTrialWorkspace,
    currentTrialWorkspaceRuntime.status,
    syntheticTrialMissingInformationResolutionGateEnabled,
    trialStateRefreshCount,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    const loadProductionHoldChoice =
      trialWorkspaceClient?.getCaseProofSyntheticTrialProductionHoldChoice;
    if (!syntheticTrialProductionHoldChoiceGateEnabled) {
      setTrialProductionHoldChoiceBusy(false);
      setTrialProductionHoldChoiceFeedback(null);
      setTrialProductionHoldChoiceRuntime({
        status: "disabled",
        workspaceId: null,
        productionHoldChoice: null
      });
      return;
    }
    if (!activeTrialWorkspace) {
      setTrialProductionHoldChoiceBusy(false);
      setTrialProductionHoldChoiceRuntime({
        status:
          currentTrialWorkspaceRuntime.status === "loading"
            ? "loading"
            : currentTrialWorkspaceRuntime.status === "error"
              ? "error"
              : "no_workspace",
        workspaceId: null,
        productionHoldChoice: null
      });
      return;
    }
    if (activeTrialWorkspace.membershipRole !== "operator") {
      setTrialProductionHoldChoiceBusy(false);
      setTrialProductionHoldChoiceFeedback(null);
      setTrialProductionHoldChoiceRuntime({
        status: "not_participant",
        workspaceId: null,
        productionHoldChoice: null
      });
      return;
    }
    if (!loadProductionHoldChoice) {
      setTrialProductionHoldChoiceRuntime({
        status: "unavailable",
        workspaceId: null,
        productionHoldChoice: null
      });
      return;
    }

    const actorKey = trialWorkspaceActorKey;
    let cancelled = false;
    setTrialProductionHoldChoiceBusy(false);
    setTrialProductionHoldChoiceFeedback(null);
    setTrialProductionHoldChoiceRuntime({
      status: "loading",
      workspaceId: null,
      productionHoldChoice: null
    });
    void loadProductionHoldChoice()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (!result.available || result.workspaceId !== activeTrialWorkspace.workspaceId) {
          setTrialProductionHoldChoiceRuntime({
            status: "error",
            workspaceId: null,
            productionHoldChoice: null
          });
          return;
        }
        setTrialProductionHoldChoiceRuntime({
          status: "ready",
          actorKey,
          workspaceId: result.workspaceId,
          productionHoldChoice: result.productionHoldChoice
        });
      })
      .catch(() => {
        if (!cancelled) {
          setTrialProductionHoldChoiceRuntime({
            status: "error",
            workspaceId: null,
            productionHoldChoice: null
          });
          setTrialProductionHoldChoiceFeedback(
            "Synthetic production-hold state could not be verified. Later Review stays closed."
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeTrialWorkspace,
    currentTrialWorkspaceRuntime.status,
    syntheticTrialProductionHoldChoiceGateEnabled,
    trialStateRefreshCount,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    const activeWorkspace =
      currentTrialWorkspaceRuntime.status === "ready" ? currentTrialWorkspaceRuntime.workspace : null;
    const loadReviewProgress = trialWorkspaceClient?.getCaseProofSyntheticTrialReviewProgress;
    if (!activeWorkspace) {
      const status =
        currentTrialWorkspaceRuntime.status === "unavailable"
          ? "unavailable"
          : currentTrialWorkspaceRuntime.status === "loading"
            ? "loading"
            : currentTrialWorkspaceRuntime.status === "error"
              ? "error"
              : "no_workspace";
      setTrialReviewProgressBusy(false);
      setTrialReviewProgressRuntime({ status, workspaceId: null, progress: [] });
      return;
    }
    if (!loadReviewProgress) {
      setTrialReviewProgressBusy(false);
      setTrialReviewProgressFeedback(null);
      setTrialHandoffFollowUpDraft(null);
      setTrialHandoffRehearsalFeedback(null);
      setTrialReviewProgressRuntime({ status: "unavailable", workspaceId: null, progress: [] });
      return;
    }

    const actorKey = trialWorkspaceActorKey;
    let cancelled = false;
    setTrialReviewProgressBusy(false);
    setTrialReviewProgressFeedback(null);
    setTrialReviewProgressRuntime({ status: "loading", workspaceId: null, progress: [] });
    void loadReviewProgress()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (
          !result.available ||
          result.workspaceId !== activeWorkspace.workspaceId ||
          result.progress.length !== 3
        ) {
          setTrialReviewProgressRuntime({ status: "error", workspaceId: null, progress: [] });
          return;
        }
        setTrialReviewProgressRuntime({
          status: "ready",
          actorKey,
          workspaceId: result.workspaceId,
          progress: result.progress
        });
      })
      .catch(() => {
        if (!cancelled) {
          setTrialReviewProgressRuntime({ status: "error", workspaceId: null, progress: [] });
          setTrialReviewProgressFeedback(
            "Packet review progress could not be verified. No checkpoint can be recorded."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    trialWorkspaceActorKey,
    trialWorkspaceClient,
    currentTrialWorkspaceRuntime.status,
    activeTrialWorkspaceId,
    trialStateRefreshCount
  ]);
  useEffect(() => {
    const activeWorkspace =
      currentTrialWorkspaceRuntime.status === "ready" ? currentTrialWorkspaceRuntime.workspace : null;
    const loadSummaries = trialWorkspaceClient?.getCaseProofSyntheticTrialCaseSummaries;
    if (!activeWorkspace) {
      const status =
        currentTrialWorkspaceRuntime.status === "unavailable"
          ? "unavailable"
          : currentTrialWorkspaceRuntime.status === "loading"
            ? "loading"
            : currentTrialWorkspaceRuntime.status === "error"
              ? "error"
              : "no_workspace";
      setTrialCaseSummariesRuntime({ status, workspaceId: null, summaries: [] });
      return;
    }
    if (!loadSummaries) {
      setTrialCaseSummariesRuntime({ status: "unavailable", workspaceId: null, summaries: [] });
      return;
    }

    const actorKey = trialWorkspaceActorKey;
    let cancelled = false;
    setTrialCaseSummariesRuntime({ status: "loading", workspaceId: null, summaries: [] });
    void loadSummaries()
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (
          !result.available ||
          result.workspaceId !== activeWorkspace.workspaceId ||
          result.summaries.length !== 3
        ) {
          setTrialCaseSummariesRuntime({ status: "error", workspaceId: null, summaries: [] });
          return;
        }
        setTrialCaseSummariesRuntime({
          status: "ready",
          actorKey,
          workspaceId: result.workspaceId,
          summaries: result.summaries
        });
      })
      .catch(() => {
        if (!cancelled) {
          setTrialCaseSummariesRuntime({ status: "error", workspaceId: null, summaries: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    trialWorkspaceActorKey,
    trialWorkspaceClient,
    currentTrialWorkspaceRuntime.status,
    activeTrialWorkspaceId,
    trialStateRefreshCount
  ]);
  useEffect(() => {
    setTrialHandoffFollowUpDraft(null);
    setTrialHandoffRehearsalFeedback(null);
  }, [activeTrialWorkspaceId, trialWorkspaceActorKey, trialWorkspaceClient]);
  useEffect(() => {
    const activeWorkspace =
      currentTrialWorkspaceRuntime.status === "ready" ? currentTrialWorkspaceRuntime.workspace : null;
    const loadRehearsals = trialWorkspaceClient?.getCaseProofSyntheticTrialHandoffRehearsals;
    setTrialHandoffRehearsalBusy(false);
    if (!syntheticTrialHandoffRehearsalGateEnabled) {
      setTrialHandoffRehearsalRuntime({ status: "disabled", workspaceId: null, rehearsals: [] });
      return;
    }
    if (!activeWorkspace) {
      const status =
        currentTrialWorkspaceRuntime.status === "loading"
          ? "loading"
          : currentTrialWorkspaceRuntime.status === "error"
            ? "error"
            : "no_workspace";
      setTrialHandoffRehearsalRuntime({ status, workspaceId: null, rehearsals: [] });
      return;
    }
    if (!loadRehearsals || !trialWorkspaceClient) {
      setTrialHandoffRehearsalRuntime({ status: "unavailable", workspaceId: null, rehearsals: [] });
      return;
    }
    if (
      actorScopedTrialCaseSummariesRuntime.status === "loading" ||
      actorScopedTrialReviewProgressRuntime.status === "loading" ||
      syntheticTrialLabRoute === undefined
    ) {
      setTrialHandoffRehearsalRuntime({ status: "loading", workspaceId: null, rehearsals: [] });
      return;
    }
    if (
      actorScopedTrialCaseSummariesRuntime.status !== "ready" ||
      actorScopedTrialReviewProgressRuntime.status !== "ready" ||
      syntheticTrialReviewQueue === null ||
      syntheticTrialLabRouteError ||
      !syntheticTrialLabRoute ||
      !isCaseProofSyntheticTrialHandoffRehearsalContext(
        activeWorkspace.workspaceId,
        actorScopedTrialCaseSummariesRuntime.summaries,
        syntheticTrialLabRoute
      )
    ) {
      setTrialHandoffRehearsalRuntime({
        status: "prerequisite_required",
        workspaceId: null,
        rehearsals: []
      });
      return;
    }

    const actorKey = trialWorkspaceActorKey;
    const summaries = actorScopedTrialCaseSummariesRuntime.summaries;
    const labRoute = syntheticTrialLabRoute;
    let cancelled = false;
    setTrialHandoffRehearsalRuntime({ status: "loading", workspaceId: null, rehearsals: [] });
    void loadRehearsals()
      .then((result) => {
        if (cancelled) {
          return;
        }
        const queue =
          result.available && result.workspaceId === activeWorkspace.workspaceId
            ? deriveCaseProofSyntheticTrialHandoffRehearsalQueue(
                activeWorkspace.workspaceId,
                summaries,
                labRoute,
                result.rehearsals
              )
            : null;
        if (!queue) {
          setTrialHandoffRehearsalRuntime({ status: "error", workspaceId: null, rehearsals: [] });
          setTrialHandoffRehearsalFeedback(
            "Rehearsal state could not be verified for all three synthetic packets. No rehearsal state is shown."
          );
          return;
        }
        setTrialHandoffRehearsalRuntime({
          status: "ready",
          actorKey,
          workspaceId: queue.workspaceId,
          rehearsals: queue.rehearsals
        });
      })
      .catch(() => {
        if (!cancelled) {
          setTrialHandoffRehearsalRuntime({ status: "error", workspaceId: null, rehearsals: [] });
          setTrialHandoffRehearsalFeedback(
            "Rehearsal state could not be loaded. No local state is treated as saved."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTrialWorkspaceId,
    actorScopedTrialCaseSummariesRuntime,
    actorScopedTrialReviewProgressRuntime,
    currentTrialWorkspaceRuntime.status,
    syntheticTrialHandoffRehearsalGateEnabled,
    syntheticTrialLabRoute,
    syntheticTrialLabRouteError,
    trialStateRefreshCount,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    syntheticInvitePreviewGenerationRef.current += 1;
    setSyntheticInvitePreview(null);
    setSyntheticInvitePreviewBusy(false);
    setSyntheticInvitePreviewFeedback(null);
    setFocusInvitePreviewAfterPrepare(false);
    setFocusInvitePreviewStatusAfterReview(false);
    setFocusInvitePreviewPrepareAfterReset(false);
  }, [
    activeTrialWorkspaceId,
    canManageTrialWorkspace,
    selectedSyntheticPacket.packetLabel,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    setSyntheticStagingRehearsal(null);
  }, [
    activeTrialWorkspaceId,
    canManageTrialWorkspace,
    selectedSyntheticPacket.packetLabel,
    trialWorkspaceActorKey,
    trialWorkspaceClient
  ]);
  useEffect(() => {
    if (currentSyntheticInvitePreview && focusInvitePreviewAfterPrepare) {
      invitePreviewHeadingRef.current?.focus();
      invitePreviewHeadingRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      setFocusInvitePreviewAfterPrepare(false);
    }
  }, [currentSyntheticInvitePreview, focusInvitePreviewAfterPrepare]);
  useEffect(() => {
    if (currentSyntheticInvitePreview?.phase === "reviewed" && focusInvitePreviewStatusAfterReview) {
      invitePreviewStatusRef.current?.focus();
      setFocusInvitePreviewStatusAfterReview(false);
    }
  }, [currentSyntheticInvitePreview, focusInvitePreviewStatusAfterReview]);
  useEffect(() => {
    if (!currentSyntheticInvitePreview && focusInvitePreviewPrepareAfterReset) {
      invitePreviewPrepareButtonRef.current?.focus();
      setFocusInvitePreviewPrepareAfterReset(false);
    }
  }, [currentSyntheticInvitePreview, focusInvitePreviewPrepareAfterReset]);
  useEffect(() => {
    if (moduleView === "guided" && activeTrialSectionTarget === null && guidedReviewActive) {
      if (guidedReviewAtFinalStep) {
        trialTerminalReadoutRef.current?.focus();
        if (focusTrialHandoffAfterOpen) {
          setFocusTrialHandoffAfterOpen(false);
        }
        return;
      }
      guidedReviewHeadingRef.current?.focus();
    }
  }, [
    activeTrialSectionTarget,
    focusTrialHandoffAfterOpen,
    guidedReviewActive,
    guidedReviewAtFinalStep,
    guidedReviewStepIndex,
    moduleView
  ]);
  useEffect(() => {
    if (!trialWorkspaceDraft && focusWorkspacePrepareAfterReset) {
      prepareTrialWorkspaceButtonRef.current?.focus();
      setFocusWorkspacePrepareAfterReset(false);
    }
  }, [focusWorkspacePrepareAfterReset, trialWorkspaceDraft]);
  useEffect(() => {
    if (trialWorkspaceDraft && focusWorkspaceDraftAfterPersistence) {
      trialWorkspaceDraftRef.current?.focus();
      setFocusWorkspaceDraftAfterPersistence(false);
    }
  }, [focusWorkspaceDraftAfterPersistence, trialWorkspaceDraft, trialWorkspacePersistence]);
  useEffect(() => {
    if (
      focusReportBackSaveAfterPersistence &&
      currentReportBackRuntime.status === "ready" &&
      (!trialWorkspaceSnapshotRequired || trialWorkspaceSnapshotConsistent)
    ) {
      reportBackSaveButtonRef.current?.focus();
      setFocusReportBackSaveAfterPersistence(false);
    }
  }, [
    focusReportBackSaveAfterPersistence,
    currentReportBackRuntime.status,
    trialWorkspaceSnapshotConsistent,
    trialWorkspaceSnapshotRequired
  ]);
  const runtimePostureSignal = summarizeCaseProofRuntimePosture(runtimePosture);
  const signals = [
    readinessStatus({ backendConnected, accountScopes, labDirectoryEntries, labDirectoryError, runtimePosture }),
    runtimePostureSignal,
    {
      label: "Backend",
      status: backendConnected ? "Connected" : "Unavailable",
      tone: backendConnected ? "good" : "danger",
      detail: backendConnected
        ? `${backendService ?? "Sync backend"} health check has responded.`
        : "The sync backend health check has not completed successfully."
    } satisfies CaseProofSignal,
    accountStatus(accountScopes),
    labDirectoryStatus({ labDirectoryEntries, labDirectoryError }),
    {
      label: "Draft exchange",
      status: "Gated off",
      tone: "neutral",
      detail: "This module does not call draft APIs, send packets, or create exchange records."
    } satisfies CaseProofSignal,
    {
      label: "Safeguards",
      status: "Locked",
      tone: "neutral",
      detail:
        "Case, packet, route, exchange, upload, AI, public-link, production, and PHI behavior remains off."
    } satisfies CaseProofSignal
  ];
  const accountSignal = signals.find((signal) => signal.label === "Account scope") ?? accountStatus(accountScopes);
  const labSignal =
    signals.find((signal) => signal.label === "Lab directory") ??
    labDirectoryStatus({ labDirectoryEntries, labDirectoryError });
  const trialWorkspaceCapabilitySignal: CaseProofSignal = (() => {
    switch (currentTrialWorkspaceRuntime.status) {
      case "ready":
        return {
          label: "Synthetic workspace",
          status: "Active",
          tone: "good",
          detail:
            activeTrialWorkspaceMembershipRole === "operator"
              ? "One demo account is active with operator access for this signed-in user."
              : "One demo account is active with owner access for this signed-in user."
        };
      case "empty":
        return {
          label: "Synthetic workspace",
          status: canManageTrialWorkspace ? "Ready to create or join" : "View only",
          tone: "warn",
          detail: canManageTrialWorkspace
            ? "Create one isolated demo workspace or join one with a manual internal claim code before continuing the guided trial."
            : "This role can inspect workspace status but cannot create or reset it."
        };
      case "loading":
        return {
          label: "Synthetic workspace",
          status: "Checking",
          tone: "neutral",
          detail: "Reading this signed-in user's sample workspace."
        };
      case "error":
        return {
          label: "Synthetic workspace",
          status: "Unavailable",
          tone: "danger",
          detail: "The backend did not return a safe workspace state; no workspace action is available."
        };
      default:
        return {
          label: "Synthetic workspace",
          status: "Disabled",
          tone: "neutral",
          detail: "The sample workspace setup flow is unavailable in this environment."
        };
    }
  })();
  const manualClaimCodeCapabilitySignal: CaseProofSignal = (() => {
    const clientSupportsClaimLifecycle = Boolean(
      trialWorkspaceClient?.getCaseProofSyntheticTrialInvitation &&
        trialWorkspaceClient.createCaseProofSyntheticTrialInvitation &&
        trialWorkspaceClient.revokeCaseProofSyntheticTrialInvitation &&
        trialWorkspaceClient.replaceCaseProofSyntheticTrialInvitation &&
        trialWorkspaceClient.acceptCaseProofSyntheticTrialInvitation
    );
    if (!clientSupportsClaimLifecycle || currentTrialWorkspaceRuntime.status === "unavailable") {
      return {
        label: "Internal claim-code path",
        status: "Disabled",
        tone: "neutral",
        detail: "Internal synthetic claim-code creation and in-app acceptance are unavailable in this environment."
      };
    }
    if (currentTrialWorkspaceRuntime.status === "loading") {
      return {
        label: "Internal claim-code path",
        status: "Checking",
        tone: "neutral",
        detail: "Internal synthetic claim-code availability is being verified with the workspace runtime."
      };
    }
    if (currentTrialWorkspaceRuntime.status === "error") {
      return {
        label: "Internal claim-code path",
        status: "Unavailable",
        tone: "danger",
        detail: "Internal synthetic claim-code actions remain closed until workspace state can be verified."
      };
    }
    return {
      label: "Internal claim-code path",
      status: "Manual code only",
      tone: "good",
      detail: "Internal synthetic claim-code creation and in-app acceptance are available."
    };
  })();
  const manualClaimCodeCapabilityAvailable = manualClaimCodeCapabilitySignal.status === "Manual code only";
  const onboardingCompletedStepIds =
    currentOnboardingProgressRuntime.status === "ready"
      ? currentOnboardingProgressRuntime.progress.completedStepIds
      : [];
  const onboardingCompletedCount = onboardingCompletedStepIds.length;
  const setupInspectionRequired =
    internalSyntheticTestMode &&
    canManageTrialWorkspace &&
    activeTrialWorkspaceMembershipRole === "operator";
  const reviewInspectionRequired = setupInspectionRequired;
  const handoffInspectionRequired = setupInspectionRequired;
  const reportBackInspectionRequired = setupInspectionRequired;
  const scopedSetupInspectedStepIds = scopedCaseProofSyntheticTrialSetupInspection(
    setupInspectionState,
    trialWorkspaceActorKey,
    activeTrialWorkspaceId
  );
  const scopedReviewInspectedCheckpointKeys = scopedCaseProofSyntheticTrialReviewInspection(
    reviewInspectionState,
    trialWorkspaceActorKey,
    activeTrialWorkspaceId
  );
  const scopedHandoffInspectedTransitionKeys = scopedCaseProofSyntheticTrialHandoffInspection(
    handoffInspectionState,
    trialWorkspaceActorKey,
    activeTrialWorkspaceId
  );
  const scopedReportBackInspectedChoiceKeys = scopedCaseProofSyntheticTrialReportBackInspection(
    reportBackInspectionState,
    trialWorkspaceActorKey,
    activeTrialWorkspaceId
  );
  const selectedReviewCheckpointInspectionClosed =
    reviewInspectionRequired &&
    activeReviewCheckpointId !== null &&
    (selectedSyntheticPacketDisplayOrder === 1 ||
      selectedSyntheticPacketDisplayOrder === 2 ||
      selectedSyntheticPacketDisplayOrder === 3) &&
    !canRecordCaseProofSyntheticTrialReviewCheckpoint(
      selectedSyntheticPacketDisplayOrder,
      activeReviewCheckpointId,
      selectedActorScopedReviewProgress?.completedCheckpointIds ?? [],
      scopedReviewInspectedCheckpointKeys
    );
  const onboardingChecklistDisabled =
    !activeTrialWorkspaceStateVerified ||
    currentOnboardingProgressRuntime.status !== "ready" ||
    !canManageTrialWorkspace ||
    onboardingProgressBusy ||
    reportBackBusy;
  const onboardingChecklistStatus: { label: string; tone: CaseProofTone; detail: string } = (() => {
    switch (currentOnboardingProgressRuntime.status) {
      case "ready": {
        const hasSavedProgress = currentOnboardingProgressRuntime.progress.revision > 0;
        if (canManageTrialWorkspace) {
          return hasSavedProgress
            ? {
                label: "Saved progress",
                tone: "good",
                detail: "Completion is saved only as onboarding progress; it does not change readiness or approval."
              }
            : {
                label: "Ready to begin",
                tone: "good",
                detail: "No checklist item is saved yet. Mark a reviewed step to save progress for this workspace."
              };
        }
        return {
          label: hasSavedProgress ? "View only" : "No saved progress",
          tone: "neutral",
          detail: hasSavedProgress
            ? "Saved onboarding progress is visible to this role but cannot be changed."
            : "No onboarding step has been saved for this workspace, and this role cannot change it."
        };
      }
      case "loading":
        return {
          label: "Loading progress",
          tone: "neutral",
          detail: "Checking onboarding progress for the active sample workspace."
        };
      case "error":
        return {
          label: "Progress unavailable",
          tone: "danger",
          detail: "Backend onboarding progress could not be verified, so no completion can be recorded."
        };
      case "no_workspace":
        return {
          label: "Workspace required",
          tone: "warn",
          detail: "Create or restore a synthetic workspace before onboarding progress can be saved."
        };
      default:
        return {
          label: "Progress unavailable",
          tone: "neutral",
          detail: "The production-fail-closed onboarding progress route is unavailable in this environment."
        };
    }
  })();
  const trialWorkspaceSnapshotBlock: {
    label: string;
    detail: string;
    tone: CaseProofTone;
  } | null = (() => {
    if (
      activeTrialWorkspaceId !== null &&
      trialWorkspaceClient?.getCaseProofSyntheticTrialFollowUpRetest &&
      !followUpRetestStateVerified
    ) {
      const checkingFollowUpRetest = followUpRetestRuntime.status === "loading";
      return {
        label: checkingFollowUpRetest
          ? "Checking follow-up trial state"
          : "Follow-up trial state unavailable",
        detail: checkingFollowUpRetest
          ? "The active synthetic workspace remains closed while its bounded retest state is checked."
          : "The bounded retest read failed closed, so no owner or participant trial action can continue.",
        tone: checkingFollowUpRetest ? "neutral" : "danger"
      };
    }
    if (!trialWorkspaceSnapshotRequired) {
      return null;
    }
    if (
      currentTrialWorkspaceSnapshotRuntime.status === "loading" ||
      currentTrialWorkspaceSnapshotRuntime.status === "no_workspace" ||
      (!trialSnapshotDetailedReadsReady && trialSnapshotDetailedReadsLoading)
    ) {
      return {
        label: "Checking verified trial state",
        detail: "The active synthetic workspace remains closed while its atomic server state is checked.",
        tone: "neutral"
      };
    }
    if (currentTrialWorkspaceSnapshotRuntime.status === "unavailable") {
      return {
        label: "Verified trial state unavailable",
        detail: "The atomic workspace read is unavailable, so no trial action can continue.",
        tone: "warn"
      };
    }
    if (currentTrialWorkspaceSnapshotRuntime.status === "error") {
      return {
        label: "Verified trial state could not be loaded",
        detail: "The atomic workspace read failed closed, so no trial action can continue.",
        tone: "danger"
      };
    }
    if (!trialSnapshotDetailedReadsReady) {
      return {
        label: "Verified trial state could not be loaded",
        detail: "One or more scoped trial reads failed closed, so no trial action can continue.",
        tone: "danger"
      };
    }
    if (!trialWorkspaceSnapshotConsistent) {
      return {
        label: "Reconciling verified trial state",
        detail: "The atomic workspace read and detailed controls do not agree, so all trial actions remain closed.",
        tone: "danger"
      };
    }
    return null;
  })();
  const workspaceContinuation: CaseProofTrialWorkspaceContinuation = (() => {
    const continuationBusy =
      trialWorkspaceRuntimeBusy ||
      onboardingProgressBusy ||
      trialReviewProgressBusy ||
      trialHandoffRehearsalBusy ||
      reportBackBusy ||
      syntheticTrialEvaluationReceiptBusy;
    if (trialWorkspaceSnapshotBlock) {
      return { kind: "blocked", label: trialWorkspaceSnapshotBlock.label, disabled: true };
    }
    if (!syntheticWorkbenchReady) {
      return { kind: "blocked", label: "Workspace summaries unavailable", disabled: true };
    }
    if (currentOnboardingProgressRuntime.status === "loading") {
      return { kind: "blocked", label: "Checking trial progress", disabled: true };
    }
    if (currentOnboardingProgressRuntime.status === "unavailable") {
      return { kind: "blocked", label: "Onboarding progress unavailable", disabled: true };
    }
    if (currentOnboardingProgressRuntime.status !== "ready") {
      return { kind: "blocked", label: "Onboarding progress unavailable", disabled: true };
    }
    if (onboardingCompletedCount < caseProofOnboardingSteps.length) {
      const setupInspectionAction = deriveCaseProofSyntheticTrialSetupInspectionAction({
        enabled: setupInspectionRequired,
        completedStepIds: onboardingCompletedStepIds,
        inspectedStepIds: scopedSetupInspectedStepIds
      });
      if (setupInspectionAction) {
        return {
          kind: setupInspectionAction.kind,
          label: setupInspectionAction.actionLabel,
          disabled: continuationBusy || onboardingProgressBusy,
          stepId: setupInspectionAction.stepId,
          targetId: setupInspectionAction.targetId,
          phase: setupInspectionAction.phase
        };
      }
      return { kind: "open_onboarding", label: "Continue onboarding", disabled: continuationBusy };
    }
    if (
      actorScopedTrialReviewProgressRuntime.status === "loading" ||
      actorScopedTrialCaseSummariesRuntime.status === "loading"
    ) {
      return { kind: "blocked", label: "Checking trial progress", disabled: true };
    }
    if (!syntheticTrialReviewQueue) {
      return { kind: "blocked", label: "Review progress unavailable", disabled: true };
    }
    if (!syntheticTrialReviewQueue.allPacketsRecorded) {
      const reviewInspectionAction = deriveCaseProofSyntheticTrialReviewInspectionAction({
        enabled: reviewInspectionRequired,
        displayOrder: syntheticTrialReviewQueue.firstIncompletePacketDisplayOrder,
        checkpointId: syntheticTrialReviewQueue.firstMissingCheckpoint,
        inspectedCheckpointKeys: scopedReviewInspectedCheckpointKeys
      });
      if (reviewInspectionAction) {
        return {
          kind: reviewInspectionAction.kind,
          label: reviewInspectionAction.actionLabel,
          disabled: continuationBusy || trialReviewProgressBusy,
          checkpointId: reviewInspectionAction.checkpointId,
          displayOrder: reviewInspectionAction.displayOrder,
          targetId: reviewInspectionAction.targetId,
          phase: reviewInspectionAction.phase
        };
      }
      return {
        kind: "continue_packet_review",
        label: "Continue packet review",
        disabled: continuationBusy
      };
    }
    if (
      !syntheticTrialWorkspaceReadout ||
      syntheticTrialWorkspaceReadout.recordedCheckpoints !== 15 ||
      syntheticTrialWorkspaceReadout.fullyRecordedPackets !== 3 ||
      !syntheticTrialWorkspaceReadout.allCheckpointsRecorded ||
      syntheticTrialWorkspaceReadout.nextAction.kind !== "open_report_back"
    ) {
      return { kind: "blocked", label: "Review progress unavailable", disabled: true };
    }
    if (syntheticTrialHandoffRehearsalGateEnabled) {
      if (actorScopedTrialHandoffRehearsalRuntime.status === "loading") {
        return { kind: "blocked", label: "Checking rehearsal progress", disabled: true };
      }
      if (!syntheticTrialHandoffRehearsalQueue) {
        return { kind: "blocked", label: "Rehearsal progress unavailable", disabled: true };
      }
      if (!syntheticTrialHandoffRehearsalQueue.allRecorded) {
        const nextState = firstPendingTrialHandoffRehearsal
          ? getCaseProofSyntheticTrialHandoffRehearsalNextState(firstPendingTrialHandoffRehearsal.state)
          : null;
        if (!firstPendingTrialHandoffPacket || !nextState) {
          return { kind: "blocked", label: "Rehearsal progress unavailable", disabled: true };
        }
        const handoffInspectionAction = deriveCaseProofSyntheticTrialHandoffInspectionAction({
          enabled: handoffInspectionRequired,
          displayOrder: firstPendingTrialHandoffDisplayOrder,
          nextState,
          inspectedTransitionKeys: scopedHandoffInspectedTransitionKeys
        });
        if (handoffInspectionAction) {
          return {
            kind: handoffInspectionAction.kind,
            label: handoffInspectionAction.actionLabel,
            disabled: continuationBusy || trialHandoffRehearsalBusy,
            displayOrder: handoffInspectionAction.displayOrder,
            nextState: handoffInspectionAction.nextState,
            targetId: handoffInspectionAction.targetId,
            phase: handoffInspectionAction.phase
          };
        }
        return {
          kind: "continue_handoff_rehearsal",
          label: `${nextState === "rehearsal_prepared" ? "Prepare" : "Record"} ${firstPendingTrialHandoffPacket.packetLabel} rehearsal`,
          disabled: continuationBusy
        };
      }
    }
    if (currentReportBackRuntime.status === "loading") {
      return { kind: "blocked", label: "Checking report-back", disabled: true };
    }
    if (currentReportBackRuntime.status !== "ready") {
      return {
        kind: "open_report_back",
        label: "Review report-back status",
        disabled: continuationBusy
      };
    }
    if (!persistedReportBackReadout) {
      return { kind: "blocked", label: "Report-back unavailable", disabled: true };
    }
    const nextReportBackChoice = nextReportBackInspectionChoiceKey(reportBackChoices);
    const reportBackInspectionAction = deriveCaseProofSyntheticTrialReportBackInspectionAction({
      enabled: reportBackInspectionRequired,
      choiceKey: nextReportBackChoice,
      inspectedChoiceKeys: scopedReportBackInspectedChoiceKeys
    });
    if (reportBackInspectionAction) {
      return {
        kind: reportBackInspectionAction.kind,
        label: reportBackInspectionAction.actionLabel,
        disabled: continuationBusy || reportBackBusy,
        choiceKey: reportBackInspectionAction.choiceKey,
        targetId: reportBackInspectionAction.targetId,
        phase: reportBackInspectionAction.phase
      };
    }
    if (!persistedReportBackReadout.persisted) {
      return {
        kind: "open_report_back",
        label: "Continue report-back",
        disabled: continuationBusy
      };
    }
    if (
      !trialFollowUpWorklist ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      trialFollowUpWorklist.workspaceId !== currentTrialWorkspaceRuntime.workspace.workspaceId ||
      trialFollowUpWorklist.openItemCount !== trialFollowUpWorklist.items.length
    ) {
      return { kind: "blocked", label: "Saved follow-up unavailable", disabled: true };
    }
    if (
      trialFollowUpWorklist.items.length > 0 &&
      trialFollowUpRecoveryScopeKey &&
      trialFollowUpRecoveryHydratedScopeKey !== trialFollowUpRecoveryScopeKey
    ) {
      return { kind: "blocked", label: "Restoring saved follow-up", disabled: true };
    }
    const allFeedbackAnswered =
      trialFollowUpWorklist.openItemCount === persistedReportBackReadout.needsFollowUpCount &&
      trialFollowUpWorklist.items.every((item) => item.choice === "needs_follow_up") &&
      persistedReportBackReadout.answeredCount === 5 &&
      persistedReportBackReadout.clearCount + persistedReportBackReadout.needsFollowUpCount === 5 &&
      persistedReportBackReadout.unansweredCount === 0;
    if (allFeedbackAnswered && syntheticTrialEvaluationRunScope) {
      if (currentSyntheticTrialEvaluationRun?.status === "in_progress") {
        return {
          kind: "resume_evaluation",
          label: `Continue ${currentSyntheticTrialEvaluationRun.activeStep.label}`,
          disabled: continuationBusy,
          targetId: currentSyntheticTrialEvaluationRun.activeStep.targetId
        };
      }
      if (syntheticTrialEvaluationRecorded) {
        return { kind: "open_readout", label: "Open Trial Readout", disabled: continuationBusy };
      }
      if (currentSyntheticTrialEvaluationRun?.status === "complete") {
        return canManageTrialWorkspace
          ? {
              kind: "resume_evaluation",
              label: "Resume Review-To-Readout Handoff",
              disabled: continuationBusy,
              targetId: "caseproof-review-handoff"
            }
          : { kind: "open_readout", label: "Open Trial Readout", disabled: continuationBusy };
      }
    }
    if (activeTrialFollowUpRecoveryItem) {
      return {
        kind: "open_follow_up",
        label: `Continue with ${activeTrialFollowUpRecoveryItem.label}`,
        disabled: continuationBusy,
        itemKey: activeTrialFollowUpRecoveryItem.key
      };
    }
    if (persistedReportBackReadout.unansweredCount > 0) {
      const nextFollowUpItem = trialFollowUpWorklist.items[0];
      if (nextFollowUpItem) {
        return {
          kind: "open_follow_up",
          label: `Continue with ${nextFollowUpItem.label}`,
          disabled: continuationBusy,
          itemKey: nextFollowUpItem.key
        };
      }
      return { kind: "blocked", label: "Complete all feedback", disabled: true };
    }
    if (!allFeedbackAnswered || !syntheticTrialEvaluationRunScope) {
      return { kind: "blocked", label: "Evaluation unavailable", disabled: true };
    }
    return {
      kind: "start_evaluation",
      label: "Start self-guided evaluation",
      disabled: continuationBusy
    };
  })();
  const trialMilestoneMap: CaseProofSignal[] = [
    {
      label: "First visit",
      status: "Start here",
      tone: "good",
      detail: "Begin in Trial Lab Start Here, then use the Trial Demo Route Map before reviewing packet detail."
    },
    {
      label: "Demo review",
      status: `${packetRequirementsSummary.ready} ready / ${packetRequirementsSummary.attention} review`,
      tone: packetRequirementsSummary.attention > 0 ? "warn" : "good",
      detail:
        "Inspect Synthetic Demo Workflow, Case Packet Evidence Preview, Missing Info Interpretation, and External Exchange Draft Blockers."
    },
    {
      label: "Staging rehearsal",
      status: "Owner-held",
      tone: "warn",
      detail: "Controlled Staging Demo Readiness and Controlled Staging Demo Review show rehearsal evidence only."
    },
    {
      label: "Pilot gate",
      status: "Closed",
      tone: "warn",
      detail: "Production Pilot Gate Review and Pilot Gate Next Action keep pilot proof owner-held; no pilot can start here."
    }
  ];
  const trialMilestoneBoundaries: CaseProofSignal[] = [
    {
      label: "Workspace",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} Invite delivery, account switching, and real lab connections remain closed.`
    },
    {
      label: "Runtime actions",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No external routing, sending, automatic email, upload/storage, public link, lab exchange, or external status-event write exists."
    },
    {
      label: "Decisions",
      status: "Not saved",
      tone: "neutral",
      detail: "No notes, answers, approval, signoff, go/no-go, staging decision, or pilot decision is captured."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "No PHI, real patient identifiers, photos, files, OCR text, or real case data is requested or displayed."
    }
  ];
  const trialLabStartHere: CaseProofSignal[] = [
    {
      label: "First visit",
      status: "Start here",
      tone: "good",
      detail: "Use this primary CaseProof tab as the trial landing page before opening Settings or setup details."
    },
    {
      label: "Demo path",
      status: "Walkthrough",
      tone: "good",
      detail: "Follow Synthetic Demo Workflow, Demo Walkthrough, Case Packets, Missing Info, and External Exchange Drafts."
    },
    {
      label: "Evaluation path",
      status: "Self-guided",
      tone: "good",
      detail:
        "Use Trial Evaluation, Self-Guided Review, Trial Readout, Trial Decision Brief, Controlled Staging Scope Brief, Controlled Staging Readiness, Production Pilot Path, Pilot Evidence Checklist, and Trial Outcome Brief."
    },
    {
      label: "Next safe action",
      status: "Human-owned",
      tone: "warn",
      detail: nextSetupAction(signals)
    }
  ];
  const trialLabClosedActions: CaseProofSignal[] = [
    {
      label: "Trial access",
      status: manualClaimCodeCapabilitySignal.status,
      tone: manualClaimCodeCapabilitySignal.tone,
      detail: `${manualClaimCodeCapabilitySignal.detail} Email, public links, recipient delivery, and external sharing remain unavailable.`
    },
    {
      label: "Workspace creation",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} No external delivery, account switching, or production provisioning is enabled.`
    },
    {
      label: "Live data",
      status: "Synthetic only",
      tone: "good",
      detail: "The landing guide uses generated demo proof only and never asks for real cases, files, or PHI."
    },
    {
      label: "Pilot execution",
      status: "Blocked",
      tone: "warn",
      detail: "Controlled staging, owner GO, production pilot, sending, exchange, uploads, and AI runtime remain closed."
    }
  ];
  const trialDemoRouteMap: CaseProofSignal[] = [
    {
      label: "1. Open demo",
      status: "Synthetic workspace",
      tone: "good",
      detail: "Start from Trial Lab Start Here and use generated demo proof only."
    },
    {
      label: "2. Review packet",
      status: `${packetRequirementsSummary.ready} ready / ${packetRequirementsSummary.attention} review`,
      tone: packetRequirementsSummary.attention > 0 ? "warn" : "good",
      detail: "Inspect Case Packets and packet requirements; readiness is not approval to send."
    },
    {
      label: "3. Check missing info",
      status: "Draft-only",
      tone: "warn",
      detail: "Missing Info shows what a staff reviewer would request without saving notes or sending."
    },
    {
      label: "4. Preview exchange",
      status: `${routeChoicesSummary.clear} preview / ${exchangeBlockersSummary.blocked} blocked`,
      tone: "warn",
      detail: "External Exchange Drafts show route choices and blockers without delivery, storage, or public links."
    },
    {
      label: "5. Review gates",
      status: `${releaseReadinessSummary.locked} locked`,
      tone: "warn",
      detail: "Controlled Staging Readiness, Production Pilot Path, and Pilot Evidence Checklist keep staging and pilot closed."
    },
    {
      label: "6. Confirm next",
      status: "Human-owned",
      tone: "warn",
      detail: nextSetupAction(signals)
    }
  ];
  const trialDemoRouteOutcomes: CaseProofSignal[] = [
    {
      label: "What the lab learns",
      status: "Demo clarity",
      tone: "good",
      detail: "Whether the workflow, packet proof, missing-info posture, and route blockers are understandable."
    },
    {
      label: "What Tina sees",
      status: "Setup gaps",
      tone: "warn",
      detail: "Which account, lab, route, staging, and pilot gates still need owner review before any trial execution."
    },
    {
      label: "What stays off",
      status: "Runtime closed",
      tone: "neutral",
      detail:
        "Only bounded synthetic trial progress and manual claim-code access can write. Uploads, sending, exchange, AI, public links, production, and PHI remain unavailable."
    },
    {
      label: "Where to go next",
      status: "Evaluation",
      tone: "good",
      detail: "Continue to Trial Evaluation, Self-Guided Review, and Trial Readout after scanning this route map."
    }
  ];
  const trialRunwaySummary: CaseProofSignal[] = [
    {
      label: "Demo review",
      status: "Reviewable now",
      tone: "good",
      detail: "A trial lab can inspect the synthetic workspace, packet proof, missing-info cue, exchange blockers, and report-back checklist."
    },
    {
      label: "Owner review",
      status: "Human-owned",
      tone: "warn",
      detail: "Trial Readout, Trial Decision Brief, Controlled Staging Scope Brief, and Staging And Pilot Review frame the owner review outside runtime execution."
    },
    {
      label: "Staging readiness",
      status: "Prerequisite only",
      tone: "warn",
      detail: "Controlled Staging Readiness and Controlled Staging Prerequisites show what must exist before any staging demo is scoped."
    },
    {
      label: "Pilot gate",
      status: "Closed",
      tone: "warn",
      detail: "Production Pilot Path and Pilot Evidence Checklist keep owner GO, PHI approval, one-case scope, support, and rollback proof closed."
    }
  ];
  const trialRunwayBoundaries: CaseProofSignal[] = [
    {
      label: "Runtime actions",
      status: "Unavailable",
      tone: "neutral",
      detail: "No staging start, production pilot start, route dispatch, email, public link, upload, download, or lab exchange exists."
    },
    {
      label: "Decision state",
      status: "Not saved",
      tone: "warn",
      detail: "No go/no-go, owner signoff, checklist state, acceptance, staging request, pilot decision, or approval is captured."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "The runway uses generated demo proof only and does not request real cases, files, identifiers, or PHI."
    },
    {
      label: "Production path",
      status: "Owner gate",
      tone: "warn",
      detail: "Production remains blocked until explicit owner, PHI, account, lab, support, rollback, and production-flag gates are satisfied."
    }
  ];
  const syntheticDemoJourney: CaseProofSignal[] = [
    {
      label: "1. Synthetic clinic",
      status: "Demo account",
      tone: "good",
      detail: "Starts from generated doctor-office workspace posture; no account is created, selected, or switched."
    },
    {
      label: "2. Synthetic lab",
      status: labSignal.status,
      tone: labSignal.tone,
      detail: "Uses the read-only lab-directory posture as demo context without creating a lab connection."
    },
    {
      label: "3. Demo case packet",
      status: `${packetRequirementsSummary.ready} ready / ${packetRequirementsSummary.attention} review`,
      tone: packetRequirementsSummary.attention > 0 ? "warn" : "good",
      detail: "Shows generated packet requirements and what a staff reviewer would inspect before any handoff."
    },
    {
      label: "4. Missing-info draft",
      status: "Draft only",
      tone: "warn",
      detail: "Shows a human-review prompt without saving notes, sending a request, or notifying a lab."
    },
    {
      label: "5. Exchange draft",
      status: `${routeChoicesSummary.clear} preview / ${exchangeBlockersSummary.blocked} blocked`,
      tone: "warn",
      detail: "Shows route choices and blockers without delivery, storage, public links, or lab exchange."
    },
    {
      label: "6. Human review",
      status: `${humanReviewSummary.attention} attention`,
      tone: humanReviewSummary.attention > 0 ? "warn" : "good",
      detail: "Keeps packet review human-owned; readiness labels are not approval to send or route."
    },
    {
      label: "7. Next safe action",
      status: "Human-owned",
      tone: "warn",
      detail: nextSetupAction(signals)
    }
  ];
  const syntheticDemoJourneyBoundaries: CaseProofSignal[] = [
    {
      label: "Demo data source",
      status: "Generated only",
      tone: "good",
      detail: "The journey uses synthetic proof only and does not request real cases, files, identifiers, or PHI."
    },
    {
      label: "Runtime actions",
      status: "Sample workspace only",
      tone: "neutral",
      detail:
        "Changes are limited to the sample workspace, checklist, feedback, and manual join-code flow. Real cases, routing, uploads, public links, sending, exchange, and AI remain unavailable."
    },
    {
      label: "Decision state",
      status: "Not saved",
      tone: "neutral",
      detail: "Readiness and route labels are preview only; they do not approve sending, staging, or production pilot."
    },
    {
      label: "Owner handoff",
      status: "Outside app",
      tone: "warn",
      detail: "Any trial notes, go/no-go, staging scope, or pilot decision remains outside this read-only module."
    }
  ];
  const trialReadinessQuestions: CaseProofSignal[] = [
    {
      label: "Can the lab follow the story?",
      status: "Ask after demo",
      tone: "good",
      detail: "Use the Synthetic Demo Journey and Trial Report-Back Checklist to confirm the flow is understandable."
    },
    {
      label: "Which setup gaps remain?",
      status: "Name gaps",
      tone: "warn",
      detail: "Review account scope, lab directory, route blockers, staging gates, and pilot gates without saving a decision."
    },
    {
      label: "Is controlled staging worth scoping?",
      status: "Owner question",
      tone: "warn",
      detail: "Use Trial Decision Brief and Controlled Staging Scope Brief to frame the question outside the app."
    },
    {
      label: "What should stay closed?",
      status: "Confirm gates",
      tone: "neutral",
      detail: "Confirm sending, uploads, public links, exchange, AI runtime, production, and PHI behavior remain unavailable."
    }
  ];
  const trialReadinessQuestionBoundaries: CaseProofSignal[] = [
    {
      label: "Answers",
      status: "Not captured",
      tone: "neutral",
      detail: "This is a question guide only; it does not store responses, notes, decisions, or acceptance."
    },
    {
      label: "Trial next step",
      status: "Human-owned",
      tone: "warn",
      detail: "Tina or an owner decides the next setup action outside this read-only module."
    },
    {
      label: "Approval state",
      status: "Not granted",
      tone: "warn",
      detail: "Readiness questions do not approve staging, pilot, routing, sending, exchange, AI runtime, or production."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "Questions refer only to generated demo proof and do not request real cases, files, account identifiers, or PHI."
    }
  ];
  const packetEvidencePreview: CaseProofSignal[] = [
    {
      label: "Selected packet",
      status: selectedPacketEvidence?.packetLabel ?? "Unavailable",
      tone: selectedPacketEvidence ? selectedSyntheticPacket.tone : "danger",
      detail: selectedPacketEvidence?.summaryLabel ?? "Actor and workspace scope could not be verified, so no packet evidence is shown."
    },
    {
      label: "Minimized facts",
      status: selectedPacketEvidence ? `${selectedPacketEvidence.facts.length} visible` : "Unavailable",
      tone: selectedPacketEvidence ? "good" : "danger",
      detail: selectedPacketEvidence
        ? `${selectedSyntheticPacket.caseTypeLabel} | ${selectedSyntheticPacket.priorityLabel} | ${selectedSyntheticPacket.stageLabel}`
        : "No fallback case detail is substituted."
    },
    {
      label: "Requirement proof",
      status: `${selectedPacketRequirementSummary.ready} present / ${selectedPacketRequirementSummary.attention} review`,
      tone: !selectedPacketEvidence
        ? "danger"
        : selectedPacketRequirementSummary.attention > 0
          ? "warn"
          : "good",
      detail: "Rows are derived only from the selected minimized synthetic workspace summary."
    },
    {
      label: "Human review cue",
      status: selectedPacketEvidence?.humanReview.statusLabel ?? "Unavailable",
      tone: selectedPacketEvidence?.humanReview.tone ?? "danger",
      detail: selectedPacketEvidence?.humanReview.detail ?? "No review cue is shown without verified selected-packet evidence."
    }
  ];
  const packetEvidenceBoundaries: CaseProofSignal[] = [
    {
      label: "Evidence source",
      status: "Synthetic only",
      tone: "good",
      detail: "The preview reuses generated demo packet proof and does not expose real identifiers, files, or PHI."
    },
    {
      label: "Approval",
      status: "Not granted",
      tone: "warn",
      detail: "Packet evidence clarity does not approve staging, pilot, sending, exchange, AI runtime, or production."
    },
    {
      label: "Runtime path",
      status: "Unavailable",
      tone: "neutral",
      detail: "No backend route, new API call, form, account switch, lab action, or status-event write is connected."
    },
    {
      label: "Storage and sending",
      status: "Closed",
      tone: "neutral",
      detail: "No upload, storage, download, email, public link, automatic message, or lab exchange path is present."
    }
  ];
  const missingInfoInterpretation: CaseProofSignal[] = [
    {
      label: "Selected packet",
      status: selectedPacketEvidence?.packetLabel ?? "Unavailable",
      tone: selectedPacketEvidence ? selectedSyntheticPacket.tone : "danger",
      detail: selectedPacketEvidence?.summaryLabel ?? "No selected packet evidence is available."
    },
    {
      label: "Missing information",
      status: selectedPacketEvidence?.missingInformation.statusLabel ?? "Unavailable",
      tone: selectedPacketEvidence?.missingInformation.tone ?? "danger",
      detail: selectedPacketEvidence?.missingInformation.detail ?? "No fallback missing-information state is shown."
    },
    {
      label: "Reviewer action",
      status: selectedPacketEvidence?.humanReview.statusLabel ?? "Unavailable",
      tone: selectedPacketEvidence?.humanReview.tone ?? "danger",
      detail: selectedPacketEvidence?.humanReview.detail ?? "Human-review scope could not be verified."
    },
    {
      label: "Next safe action",
      status: selectedPacketEvidence ? selectedSyntheticPacket.readinessLabel : "Unavailable",
      tone: selectedPacketEvidence ? selectedSyntheticPacket.tone : "danger",
      detail: selectedPacketEvidence?.nextAction ?? "No action is suggested from unverified evidence."
    }
  ];
  const missingInfoInterpretationBoundaries: CaseProofSignal[] = [
    {
      label: "Request state",
      status: "Draft only",
      tone: "neutral",
      detail: "The visible cue is not saved as a task, note, message, or route update."
    },
    {
      label: "Delivery",
      status: "Unavailable",
      tone: "neutral",
      detail: "No email, lab exchange, automatic message, public link, upload, or download path is present."
    },
    {
      label: "Decision state",
      status: "Not saved",
      tone: "warn",
      detail: "The module does not capture acceptance, rejection, signoff, or approval."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "The guide uses generated demo packet proof and does not request live case details."
    }
  ];
  const exchangeDraftBlockerSignals: CaseProofSignal[] = [
    {
      label: "Dispatch blocker",
      status: "Blocked",
      tone: "warn",
      detail: "No send, automatic email, or lab-dispatch path is available."
    },
    {
      label: "Persistence blocker",
      status: "Closed",
      tone: "neutral",
      detail: "No draft record, queue, saved note, or exchange state is created."
    },
    {
      label: "Sharing blocker",
      status: "Closed",
      tone: "neutral",
      detail: "No public link, upload, download, export, or storage path is present."
    },
    {
      label: "Protected-data blocker",
      status: "Off",
      tone: "neutral",
      detail: "No protected-data workflow, clinical interpretation, or AI runtime is available."
    }
  ];
  const exchangeDraftInterpretation: CaseProofSignal[] = [
    {
      label: "Selected packet",
      status: selectedPacketEvidence?.packetLabel ?? "Unavailable",
      tone: selectedPacketEvidence ? selectedSyntheticPacket.tone : "danger",
      detail: selectedPacketEvidence?.summaryLabel ?? "No selected packet evidence is available."
    },
    {
      label: "Route posture",
      status: selectedPacketEvidence?.routeDraft.statusLabel ?? "Unavailable",
      tone: selectedPacketEvidence?.routeDraft.tone ?? "danger",
      detail: selectedPacketEvidence?.routeDraft.detail ?? "No fallback route posture is shown."
    },
    {
      label: "Reviewer action",
      status: selectedPacketEvidence?.humanReview.statusLabel ?? "Unavailable",
      tone: selectedPacketEvidence?.humanReview.tone ?? "danger",
      detail: selectedPacketEvidence?.humanReview.detail ?? "Human-review scope could not be verified."
    },
    {
      label: "Next safe action",
      status: "Preview only",
      tone: selectedPacketEvidence ? "neutral" : "danger",
      detail: selectedPacketEvidence?.nextAction ?? "No action is suggested from unverified evidence."
    },
    {
      label: "Draft state",
      status: "Draft only",
      tone: "neutral",
      detail: "No exchange draft is saved, submitted, queued, or persisted."
    },
    {
      label: "Delivery",
      status: "Unavailable",
      tone: "neutral",
      detail: "No email, lab exchange, upload, storage, public link, or dispatch path is present."
    },
    {
      label: "Decision state",
      status: "Not saved",
      tone: "warn",
      detail: "No send approval, release decision, pilot state, or routing decision is captured."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "Only generated demo proof is shown; no live cases, identifiers, or files are rendered."
    }
  ];
  const setupChecklist: CaseProofSignal[] = [
    {
      label: "Demo workspace",
      status: "Visible",
      tone: "good",
      detail: "CaseProof opens as a primary tab with synthetic proof only."
    },
    {
      label: "Synthetic demo data",
      status: "Loaded",
      tone: "good",
      detail: `${workflowSummary.ready} workflow steps ready; no real cases or uploads are used.`
    },
    {
      label: "Account scope",
      status: accountSignal.status,
      tone: accountSignal.tone,
      detail: accountSignal.detail
    },
    {
      label: "Lab directory",
      status: labSignal.status,
      tone: labSignal.tone,
      detail: labSignal.detail
    },
    {
      label: "Exchange drafts",
      status: "Gated off",
      tone: "neutral",
      detail: "Draft posture is visible, but sending and lab exchange stay unavailable."
    },
    {
      label: "Static help",
      status: "Available",
      tone: "good",
      detail: "This module explains safe demo use before any AI help assistant exists."
    },
    {
      label: "AI help",
      status: "Planned only",
      tone: "neutral",
      detail: "Future help must answer from CaseProof docs/workflow guidance only."
    },
    {
      label: "Trial workspace",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} Invite delivery remains disabled.`
    },
    {
      label: "Production pilot",
      status: "Blocked",
      tone: "warn",
      detail: "Owner, PHI, staging, production, and safety gates remain closed."
    }
  ];
  const staticHelp: CaseProofSignal[] = [
    {
      label: "What can I try now?",
      status: "Inspect demo",
      tone: "good",
      detail: "Review synthetic workflow, packet readiness, missing-info state, and gate posture."
    },
    {
      label: "What is disabled?",
      status: "Protected",
      tone: "neutral",
      detail: "Case and packet writes, sending, uploads, public links, AI runtime, real exchange, production, and PHI are off."
    },
    {
      label: "What is missing?",
      status: "Trial execution",
      tone: "warn",
      detail:
        "External invite delivery, controlled staging, and production pilot evidence remain future capabilities; synthetic onboarding is resumable now."
    },
    {
      label: "What comes next?",
      status: "Setup checklist",
      tone: "warn",
      detail: nextSetupAction(signals)
    }
  ];
  const trialHelpCenterTopics: CaseProofSignal[] = [
    {
      label: "Where should I start?",
      status: "Trial Lab Start Here",
      tone: "good",
      detail: "Begin with the start guide, then use the route map to follow the synthetic demo in order."
    },
    {
      label: "How do I review a packet?",
      status: `${packetRequirementsSummary.ready} ready / ${packetRequirementsSummary.attention} review`,
      tone: packetRequirementsSummary.attention > 0 ? "warn" : "good",
      detail: "Use Case Packets, Missing Info, and Trial Evaluation to inspect readiness without approving a send."
    },
    {
      label: "Why can't I send?",
      status: "Closed gates",
      tone: "warn",
      detail: "Exchange, delivery, uploads, public links, staging, production, and AI runtime are intentionally unavailable."
    },
    {
      label: "What do I report back?",
      status: "Trial questions",
      tone: "good",
      detail: "Use Self-Guided Review and Trial Readout to note whether the workflow is understandable and which setup gaps remain."
    }
  ];
  const trialHelpQuickAnswers: CaseProofSignal[] = [
    {
      label: "What is CaseProof?",
      status: "Lab handoff loop",
      tone: "good",
      detail: "CaseProof shows the synthetic clinic-to-lab readiness story, packet evidence, blockers, and next setup action."
    },
    {
      label: "What can I inspect?",
      status: "Read-only demo",
      tone: "good",
      detail: "Review the setup checklist, synthetic packet proof, missing-info cue, exchange blockers, and staging/pilot gates."
    },
    {
      label: "What stays outside the app?",
      status: "Owner follow-up",
      tone: "warn",
      detail:
        "Trial decisions, recipient delivery, lab connection, staging scope, and pilot approval stay human-owned and are not created here."
    },
    {
      label: "Where do I learn more?",
      status: "Static guidance",
      tone: "neutral",
      detail: "Use the visible module sections and docs-backed help copy; no chat, ticket, AI answer, or clinical guidance is available."
    }
  ];
  const trialHelpAiBoundaries: CaseProofSignal[] = [
    {
      label: "Static help now",
      status: "Enabled",
      tone: "good",
      detail: "This help center is plain in-app guidance; it does not call an AI service or save questions."
    },
    {
      label: "Future AI help",
      status: "Docs only",
      tone: "neutral",
      detail: "Any future assistant must answer only from CaseProof docs and workflow guidance."
    },
    {
      label: "Clinical questions",
      status: "Out of scope",
      tone: "warn",
      detail: "Help must not answer diagnostic, treatment, or clinical decision questions."
    },
    {
      label: "Packet review AI",
      status: "Future gated",
      tone: "warn",
      detail: "Case-packet AI review remains human-reviewed, non-diagnostic, gated, and never automatic approval."
    }
  ];
  const trialOnboarding: CaseProofSignal[] = [
    {
      label: "Synthetic trial workspace",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: trialWorkspaceCapabilitySignal.detail
    },
    {
      label: "Lab invite path",
      status: manualClaimCodeCapabilitySignal.status,
      tone: manualClaimCodeCapabilitySignal.tone,
      detail: `${manualClaimCodeCapabilitySignal.detail} Email, public links, recipient delivery, and external sharing remain unavailable.`
    },
    {
      label: "Guided onboarding",
      status: "Checklist first",
      tone: "good",
      detail: "Trial users should land on setup, demo workflow, help, and next-action guidance before Settings."
    },
    {
      label: "Demo mode",
      status: "Synthetic only",
      tone: "good",
      detail: "The visible flow uses demo packet proof only; real cases, uploads, and PHI stay out."
    },
    {
      label: "Controlled staging demo",
      status: "Future gate",
      tone: "warn",
      detail: "Staging evidence and production pilot approval are still separate closed gates."
    }
  ];
  const trialOnboardingPath: CaseProofSignal[] = [
    {
      label: "Open demo workspace",
      status: "Synthetic only",
      tone: "good",
      detail: "Start in the CaseProof module with demo packet proof and no real lab data."
    },
    {
      label: "Review setup checklist",
      status: "Guided",
      tone: "good",
      detail: "Use Getting Started to see account scope, lab directory, draft gates, help, and pilot state."
    },
    {
      label: "Inspect packet readiness",
      status: "Demo proof",
      tone: "good",
      detail: "Follow the synthetic workflow, packet requirements, missing-info row, and route blocker summary."
    },
    {
      label: "Confirm next setup action",
      status: "Human-owned",
      tone: "warn",
      detail: nextSetupAction(signals)
    }
  ];
  const trialGateChecklist: CaseProofSignal[] = [
    {
      label: "Workspace creation",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} It does not switch an active clinic or lab account.`
    },
    {
      label: "Invite delivery",
      status: "Disabled",
      tone: "neutral",
      detail: "No email, public link, token redemption, or external sharing is available from this module."
    },
    {
      label: "Exchange actions",
      status: "Blocked",
      tone: "warn",
      detail: "Sending, lab exchange, uploads, storage, and AI runtime remain outside the demo flow."
    },
    {
      label: "Production pilot",
      status: "Closed gate",
      tone: "warn",
      detail: "Controlled staging and PHI production pilot entry still require separate owner-approved gates."
    }
  ];
  const trialWorkspaceSetupSnapshot: CaseProofSignal[] = [
    {
      label: "Lab profile",
      status: "Needed later",
      tone: "warn",
      detail:
        "A future controlled trial will need owner-approved lab profile details before external delivery or production account setup is scoped."
    },
    {
      label: "Trial contact",
      status: "Owner-held",
      tone: "warn",
      detail:
        "Trial contact and recipient review remain outside the app; no email, public link, recipient record, or external account is created here."
    },
    {
      label: "Demo scope",
      status: "Synthetic only",
      tone: "good",
      detail: "Setup uses generated demo proof only and does not ask for live cases, uploads, identifiers, or PHI."
    },
    {
      label: "Setup handoff",
      status: "Visible",
      tone: "good",
      detail: "Trial Setup Handoff and Controlled Staging Prerequisites explain what an owner would review before runtime work."
    }
  ];
  const trialWorkspaceSetupBoundaries: CaseProofSignal[] = [
    {
      label: "Workspace provisioning",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} No lab connection, recipient delivery, active-account switch, or production provisioning is created.`
    },
    {
      label: "Setup state",
      status: "Not saved",
      tone: "warn",
      detail: "No checklist state, setup acceptance, owner signoff, staging request, pilot decision, or note is captured."
    },
    {
      label: "Runtime path",
      status: "Unavailable",
      tone: "neutral",
      detail: "No route dispatch, exchange, upload, download, public link, automatic email, AI runtime, staging start, or pilot start exists."
    },
    {
      label: "Production boundary",
      status: "Closed",
      tone: "warn",
      detail: "Production remains blocked until explicit owner, PHI, account, lab, support, rollback, and production-flag gates are proven."
    }
  ];
  const pendingTrialInvitation = currentTrialInvitation?.status === "pending" ? currentTrialInvitation : null;
  const acceptedTrialInvitation = currentTrialInvitation?.status === "accepted" ? currentTrialInvitation : null;
  const invitePreviewSummary: CaseProofSignal =
    activeTrialWorkspaceMembershipRole === "operator"
      ? {
          label: "Internal claim handoff",
          status: "Participant access active",
          tone: "good",
          detail: "This workspace was joined with an internal synthetic trial code. Claim-code management and recovered codes stay hidden here."
        }
      : trialInvitationBusy
        ? {
            label: "Internal claim handoff",
            status: pendingTrialInvitation ? "Updating code" : "Updating handoff",
            tone: "neutral",
            detail: "The owner-managed claim handoff is being updated for the active workspace."
          }
        : pendingTrialInvitation
          ? {
              label: "Internal claim handoff",
              status: currentCreatedInvitationClaimCode ? "Code ready to copy" : "Pending claim code",
              tone: "good",
              detail: currentCreatedInvitationClaimCode
                ? "A one-time manual claim code is ready. Copy the tester handoff now; reloading preserves only the pending status."
                : "A one-time manual claim code is pending for this workspace. The raw code is not recovered on reload."
            }
          : acceptedTrialInvitation
            ? {
                label: "Internal claim handoff",
                status: "Participant joined",
                tone: "good",
                detail: "A participant joined this workspace. Claim-code history and participant identity remain hidden."
              }
            : syntheticInvitePreviewBusy
              ? {
                  label: "Internal claim handoff",
                  status: "Preparing owner review",
                  tone: "neutral",
                  detail: "The active owner workspace is being verified before any manual code can be created."
                }
              : currentSyntheticInvitePreview?.phase === "reviewed"
                ? {
                    label: "Internal claim handoff",
                    status: "Ready to create code",
                    tone: "good",
                    detail: "Owner review is complete in this browser session. A one-time manual claim code can be created when needed."
                  }
                : currentSyntheticInvitePreview
                  ? {
                      label: "Internal claim handoff",
                      status: "Owner review open",
                      tone: "warn",
                      detail: "Review the fixed synthetic preview first. Manual-code-only delivery stays closed until that review is marked."
                    }
                  : !activeTrialWorkspaceId
                    ? {
                        label: "Internal claim handoff",
                        status: "Workspace required",
                        tone: "warn",
                        detail: "Create or restore a verified synthetic workspace before reviewing or creating a claim code."
                      }
                    : !canManageTrialWorkspace
                      ? {
                          label: "Internal claim handoff",
                          status: "View only",
                          tone: "neutral",
                          detail: "Operator access is required to manage workspace-level claim handoff state."
                        }
                      : !syntheticWorkbenchReady
                        ? {
                            label: "Internal claim handoff",
                            status: "Summaries unavailable",
                            tone: "danger",
                            detail: "The sample packet summary must be verified before owner review or join-code creation can open."
                          }
                        : currentTrialInvitationRuntime.status === "loading"
                          ? {
                              label: "Internal claim handoff",
                              status: "Checking handoff",
                              tone: "neutral",
                              detail: "Checking whether a pending or accepted claim handoff already exists for this workspace."
                            }
                          : currentTrialInvitationRuntime.status === "error"
                            ? {
                                label: "Internal claim handoff",
                                status: "Unavailable",
                                tone: "danger",
                                detail: "Claim-handoff state could not be verified for the active workspace, so creation remains closed."
                              }
                            : currentTrialInvitationRuntime.status === "unavailable" ||
                                !trialWorkspaceClient?.getCaseProofSyntheticTrialInvitePreview
                              ? {
                                  label: "Internal claim handoff",
                                  status: "Unavailable",
                                  tone: "neutral",
                                  detail: "This environment does not expose the owner-reviewed claim handoff contract."
                                }
                              : {
                                  label: "Internal claim handoff",
                                  status: "Ready to preview",
                                  tone: "good",
                                  detail: "Review the fixed synthetic preview before creating a one-time manual claim code."
                                };
  const labInviteReadiness: CaseProofSignal[] = [
    {
      label: "Handoff mode",
      status: activeTrialWorkspaceId ? "Manual code only" : "Defined only",
      tone: activeTrialWorkspaceId ? "good" : "neutral",
      detail: "The handoff stays internal and synthetic-only, with no public link or delivery channel."
    },
    {
      label: "Review status",
      status: acceptedTrialInvitation
        ? "Joined"
        : pendingTrialInvitation
          ? currentCreatedInvitationClaimCode
            ? "Code visible now"
            : "Pending without code"
          : currentSyntheticInvitePreview?.phase === "reviewed"
            ? "Reviewed in session"
            : activeTrialWorkspaceMembershipRole === "operator"
              ? "Participant view"
              : "Review first",
      tone:
        acceptedTrialInvitation || currentSyntheticInvitePreview?.phase === "reviewed"
          ? "good"
          : pendingTrialInvitation
            ? "warn"
            : "neutral",
      detail:
        activeTrialWorkspaceMembershipRole === "operator"
          ? "Participant access keeps owner review and raw claim-code state hidden."
          : "Owner review stays session-only. It gates manual claim-code creation but does not grant access by itself."
    },
    {
      label: "Workspace landing",
      status: activeTrialWorkspaceId ? "Getting Started" : "Defined",
      tone: "good",
      detail: "Accepted claim codes continue in the existing Getting Started checklist and the same authoritative workspace flow."
    },
    {
      label: "Demo boundary",
      status: "Synthetic only",
      tone: "good",
      detail: "Invite readiness uses generated demo proof only and does not request live cases, uploads, identifiers, or PHI."
    }
  ];
  const labInviteBoundaries: CaseProofSignal[] = [
    {
      label: "Delivery path",
      status: manualClaimCodeCapabilitySignal.status,
      tone: manualClaimCodeCapabilitySignal.tone,
      detail: `${manualClaimCodeCapabilitySignal.detail} No email, message delivery, or public link is available.`
    },
    {
      label: "Public link",
      status: "Disabled",
      tone: "warn",
      detail: "The handoff never opens a public link, recipient picker, or account switcher."
    },
    {
      label: "Identity",
      status: acceptedTrialInvitation ? "Participant hidden" : "Not collected",
      tone: "warn",
      detail: "Accepted status shows only that a participant joined. Recipient identity and raw claim codes stay hidden."
    },
    {
      label: "Protected runtime",
      status: "Scoped only",
      tone: "neutral",
      detail: `${manualClaimCodeCapabilitySignal.detail} Exchange, upload, AI, staging, and production remain closed.`
    }
  ];
  const labOnboardingFlow: CaseProofSignal[] = [
    {
      label: "Owner handoff",
      status: "Owner-held",
      tone: "warn",
      detail:
        "Trial scope, recipient review, and setup expectations remain owner-held before a manual synthetic claim code is created."
    },
    {
      label: "First landing",
      status: "Start here",
      tone: "good",
      detail:
        "A participant who joins with a synthetic claim code lands in Trial Lab Start Here, the demo route map, and the visible setup checklist."
    },
    {
      label: "Demo review",
      status: "Guided tour",
      tone: "good",
      detail: "The lab can walk synthetic workspace posture, packet evidence, missing-info interpretation, and route blockers."
    },
    {
      label: "Report back",
      status: "Human-owned",
      tone: "neutral",
      detail: "Trial feedback stays in the report-back checklist, readiness questions, and owner follow-up before staging is scoped."
    }
  ];
  const labOnboardingBoundaries: CaseProofSignal[] = [
    {
      label: "Delivery channel",
      status: manualClaimCodeCapabilitySignal.status,
      tone: manualClaimCodeCapabilitySignal.tone,
      detail: `${manualClaimCodeCapabilitySignal.detail} Email, messaging, public links, recipient delivery, and external channels remain unavailable.`
    },
    {
      label: "Workspace creation",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} Lab connections, recipient delivery, account switching, and production provisioning remain unavailable.`
    },
    {
      label: "Progress state",
      status: onboardingChecklistStatus.label,
      tone: onboardingChecklistStatus.tone,
      detail: `${onboardingChecklistStatus.detail} No free-text note, trial decision, staging request, or pilot state is saved here.`
    },
    {
      label: "Data/runtime",
      status: "Closed",
      tone: "neutral",
      detail: "No real cases, PHI, upload, storage, AI runtime, lab exchange, controlled staging start, or production pilot start is enabled."
    }
  ];
  const setupChecklistGuide: CaseProofSignal[] = [
    {
      label: "Checklist path",
      status: "Scan order",
      tone: "good",
      detail: "Start with Getting Started, then inspect account scope, lab directory, packet proof, missing info, exchange blockers, and next safe action."
    },
    {
      label: "Trial user view",
      status: "Self-serve",
      tone: "good",
      detail: "A lab can see what to inspect and why each gate matters without Tina narrating the demo."
    },
    {
      label: "Evidence to compare",
      status: "Visible",
      tone: "neutral",
      detail: "Use backend, account, lab, synthetic packet, draft gate, safeguard, staging, and pilot rows already shown in this module."
    },
    {
      label: "Owner follow-up",
      status: "Human-owned",
      tone: "warn",
      detail: "Open questions stay in report-back, readiness questions, and owner review before any staging scope is decided."
    }
  ];
  const setupChecklistBoundaries: CaseProofSignal[] = [
    {
      label: "Checklist state",
      status: onboardingChecklistStatus.label,
      tone: onboardingChecklistStatus.tone,
      detail: `${onboardingChecklistStatus.detail} A checked item is never submission, approval, readiness, or permission to run a protected action.`
    },
    {
      label: "Setup actions",
      status: "Closed",
      tone: "neutral",
      detail: "Beyond this sample workspace, no lab connection, invite delivery, staging, pilot, or production setup action runs here."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "The guide uses generated demo proof and minimized status only; no real cases, files, photos, or PHI are requested."
    },
    {
      label: "Help runtime",
      status: "Off",
      tone: "neutral",
      detail: "Static help explains the workflow; no chatbot, model call, support ticket, or clinical guidance is available."
    }
  ];
  const trialExecutionState: CaseProofSignal[] = [
    {
      label: "Trial scope",
      status: "Demo workspace only",
      tone: "good",
      detail: "Execution state is based on synthetic proof; no real lab workspace is created."
    },
    {
      label: "Trial account",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} ${manualClaimCodeCapabilitySignal.detail} Account switching and external delivery are unavailable.`
    },
    {
      label: "Trial user landing",
      status: manualClaimCodeCapabilityAvailable ? "Guided only" : manualClaimCodeCapabilitySignal.status,
      tone: manualClaimCodeCapabilityAvailable ? "good" : manualClaimCodeCapabilitySignal.tone,
      detail: manualClaimCodeCapabilityAvailable
        ? "A trial user can join with a manual synthetic claim code, then continue through onboarding, setup, help, and the demo walkthrough."
        : "The guided participant landing remains closed until the internal synthetic claim-code path is available."
    },
    {
      label: "Execution state",
      status: "Not started",
      tone: "warn",
      detail: "The module explains the path but does not start staging, exchange, delivery, or pilot activity."
    }
  ];
  const controlledPilotGates: CaseProofSignal[] = [
    {
      label: "Controlled staging",
      status: "Closed gate",
      tone: "warn",
      detail: "Requires separate owner-approved staging evidence before any non-demo trial execution."
    },
    {
      label: "Production pilot",
      status: "Closed gate",
      tone: "warn",
      detail: "Requires separate PHI, production, safety, and governance approval before any live pilot."
    },
    {
      label: "External exchange",
      status: "Unavailable",
      tone: "neutral",
      detail: "No sending, automatic email, upload/storage, public link, or lab exchange runtime exists here."
    },
    {
      label: "AI help/runtime",
      status: "Off",
      tone: "neutral",
      detail: "Static help is available; AI help and case-packet review remain future, docs-grounded, human-reviewed, and non-diagnostic."
    }
  ];
  const trialEvaluationGuide: CaseProofSignal[] = [
    {
      label: "What should I evaluate?",
      status: "Demo clarity",
      tone: "good",
      detail: "Judge whether the synthetic workflow, setup checklist, packet readiness, missing-info state, and closed gates are understandable."
    },
    {
      label: "What evidence should I inspect?",
      status: "Synthetic proof",
      tone: "good",
      detail: `${packetRequirementsSummary.ready} packet requirements ready / ${packetRequirementsSummary.attention} review item; no real case data is used.`
    },
    {
      label: "What questions remain?",
      status: "Trial fit",
      tone: "warn",
      detail: "Use the visible account, lab, route blocker, and gate posture to decide what a controlled staging slice would need."
    },
    {
      label: "Who owns the next step?",
      status: "Owner review",
      tone: "warn",
      detail: manualClaimCodeCapabilityAvailable
        ? "Tina or an owner scopes recipient handoff, controlled staging proof, and any production pilot; only the internal synthetic claim is available here."
        : "Tina or an owner scopes recipient handoff, controlled staging proof, and any production pilot; the internal synthetic claim path is unavailable in this environment."
    }
  ];
  const trialEvaluationReadout: CaseProofSignal[] = [
    {
      label: "Demo value",
      status: "Reviewable",
      tone: "good",
      detail: "A lab can evaluate the product story without Tina narrating every section."
    },
    {
      label: "Data safety",
      status: "Synthetic only",
      tone: "good",
      detail: "The evaluation path displays generated proof only and avoids real accounts, cases, files, and PHI."
    },
    {
      label: "Trial execution",
      status: "Not started",
      tone: "warn",
      detail: "The demo can be judged, but it cannot create accounts, deliver invites, exchange packets, or start staging."
    },
    {
      label: "Go-live path",
      status: "Closed gate",
      tone: "warn",
      detail: "Production pilot remains separate from evaluation and requires explicit owner, safety, PHI, and governance approval."
    }
  ];
  const trialEvaluationScorecard: CaseProofSignal[] = [
    {
      label: "Workflow clarity",
      status: "Lab can follow",
      tone: "good",
      detail:
        "Use Trial Lab Start Here, Trial Demo Route Map, Trial Milestone Map, and Synthetic Demo Journey to judge whether the demo path is understandable."
    },
    {
      label: "Packet evidence",
      status: `${packetRequirementsSummary.ready} ready / ${packetRequirementsSummary.attention} review`,
      tone: packetRequirementsSummary.attention > 0 ? "warn" : "good",
      detail: "Compare Case Packet Evidence Preview, Case Packets, and Missing Info Interpretation; readiness is not approval."
    },
    {
      label: "Route blockers",
      status: `${exchangeBlockersSummary.blocked} blocked`,
      tone: "warn",
      detail: "External Exchange Draft Blockers show why delivery, public links, and real lab exchange remain closed."
    },
    {
      label: "Owner follow-up",
      status: "Human-owned",
      tone: "warn",
      detail: "Use Trial Readout and Trial Decision Brief to decide outside the app whether controlled staging is worth scoping."
    }
  ];
  const trialEvaluationScorecardBoundaries: CaseProofSignal[] = [
    {
      label: "Score state",
      status: "Not saved",
      tone: "neutral",
      detail: "No score, answer, note, acceptance, approval, signoff, go/no-go decision, or trial decision is captured."
    },
    {
      label: "Runtime path",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No external invite delivery, production workspace provisioning, routing, sending, upload/storage, public link, lab exchange, staging start, or pilot start exists here."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "Only generated demo proof is shown; no PHI, real patient identifiers, photos, files, OCR text, or real case data is requested."
    },
    {
      label: "AI help",
      status: "Off",
      tone: "neutral",
      detail: "No AI/model call, clinical guidance, diagnostic guidance, treatment planning, or patient-specific review is available."
    }
  ];
  const trialReviewWorksheet: CaseProofSignal[] = [
    {
      label: "Followability check",
      status: "Observe only",
      tone: "good",
      detail:
        "Compare the scorecard with Trial Lab Start Here, Trial Demo Route Map, Synthetic Demo Journey, and Self-Guided Review."
    },
    {
      label: "Evidence check",
      status: `${packetRequirementsSummary.ready} ready / ${packetRequirementsSummary.attention} review`,
      tone: packetRequirementsSummary.attention > 0 ? "warn" : "good",
      detail:
        "Name which generated packet requirement still needs human attention; this worksheet does not grant approval."
    },
    {
      label: "Blocker check",
      status: `${exchangeBlockersSummary.blocked} blocked`,
      tone: "warn",
      detail: "Use External Exchange Draft Blockers and route posture to explain why no delivery occurs."
    },
    {
      label: "Owner handoff check",
      status: "Outside app",
      tone: "neutral",
      detail: "Carry questions to Trial Readout and Trial Decision Brief; nothing is submitted from this page."
    }
  ];
  const trialReviewWorksheetBoundaries: CaseProofSignal[] = [
    {
      label: "Answer capture",
      status: "Not available",
      tone: "neutral",
      detail: "No answers, scores, notes, comments, decisions, signoff, acceptance, or go/no-go state are saved."
    },
    {
      label: "Runtime action",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No external invite delivery, production provisioning, account switch, routing, sending, exchange, staging request, pilot request, or production action is created."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "No PHI, real identifiers, photos, files, OCR text, live lab data, or real case details are requested."
    },
    {
      label: "AI/clinical",
      status: "Off",
      tone: "neutral",
      detail: "No AI help, model review, clinical advice, diagnostic guidance, treatment planning, or patient-specific interpretation runs."
    }
  ];
  const selfGuidedReviewScript: CaseProofSignal[] = [
    {
      label: "1. Orient to workspace",
      status: "Demo workspace",
      tone: "good",
      detail: "Confirm CaseProof is the visible module, demo mode is synthetic, and runtime actions stay closed."
    },
    {
      label: "2. Walk packet readiness",
      status: `${packetRequirementsSummary.ready} ready / ${packetRequirementsSummary.attention} review`,
      tone: packetRequirementsSummary.attention > 0 ? "warn" : "good",
      detail: "Review requirements, missing-info posture, human review, and why readiness is not approval to send."
    },
    {
      label: "3. Inspect lab route posture",
      status: `${routeChoicesSummary.clear} preview / ${exchangeBlockersSummary.review} review`,
      tone: exchangeBlockersSummary.review > 0 ? "warn" : "good",
      detail: "Check route choices and blockers; no packet delivery, email, exchange, storage, or public link occurs."
    },
    {
      label: "4. Confirm closed gates",
      status: `${releaseReadinessSummary.locked} locked`,
      tone: "warn",
      detail: "Controlled staging, production pilot, external exchange, and AI runtime remain closed until separate approval."
    },
    {
      label: "5. Decide trial fit",
      status: "Owner review",
      tone: "warn",
      detail: "Use Evaluation Readout to name questions for a future controlled staging demo; nothing is saved or submitted."
    }
  ];
  const selfGuidedReviewPrompts: CaseProofSignal[] = [
    {
      label: "Can a lab follow the flow?",
      status: "Reviewable",
      tone: "good",
      detail: "The script points from workspace orientation to packet readiness, route posture, gates, and trial-fit review."
    },
    {
      label: "Is synthetic data obvious?",
      status: "Synthetic only",
      tone: "good",
      detail: "Every review step stays generated/demo-safe and avoids real cases, files, accounts, and PHI."
    },
    {
      label: "Are blockers understandable?",
      status: "Visible",
      tone: "warn",
      detail: "Closed delivery, exchange, AI, staging, and production gates are shown before any action path exists."
    },
    {
      label: "Is the next action clear?",
      status: "Human-owned",
      tone: "warn",
      detail: "A person reviews the readout and decides the next controlled staging question outside this module."
    }
  ];
  const reviewToReadoutHandoff: CaseProofSignal[] = [
    {
      label: "Self-guided checkpoint",
      status: "Review complete",
      tone: "good",
      detail:
        "Use the review script to confirm the lab has walked workspace, packet, route, gate, and trial-fit evidence."
    },
    {
      label: "Readout summary",
      status: "Prepare narrative",
      tone: "warn",
      detail: "Carry only the visible synthetic proof, blocker count, and next setup action into the Trial Readout."
    },
    {
      label: "Blocker translation",
      status: `${exchangeBlockersSummary.blocked} blocked`,
      tone: "warn",
      detail:
        "Explain blocked delivery, exchange, public links, uploads/storage, AI runtime, and production pilot as boundaries, not failures."
    },
    {
      label: "Owner cue",
      status: "Human-owned",
      tone: "warn",
      detail: "Trial Readout frames the owner follow-up question; this handoff does not submit or decide anything."
    }
  ];
  const reviewToReadoutBoundaries: CaseProofSignal[] = [
    {
      label: "Saved readout",
      status: "Not saved",
      tone: "neutral",
      detail: "No readout, notes, answers, checklist state, decisions, approval, signoff, or go/no-go state are captured."
    },
    {
      label: "Runtime transition",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No external invite delivery, production workspace provisioning, account switch, routing, sending, exchange, staging request, or pilot request is created."
    },
    {
      label: "Data boundary",
      status: "Synthetic only",
      tone: "good",
      detail: "The handoff uses generated demo proof only and never asks for real patient identifiers, files, photos, or PHI."
    },
    {
      label: "AI boundary",
      status: "Off",
      tone: "neutral",
      detail:
        "No AI help, model review, clinical guidance, diagnostic guidance, treatment planning, or real-case interpretation runs."
    }
  ];
  const trialReadoutProgress: CaseProofSignal[] = [
    {
      label: "Selected packet",
      status: selectedPacketEvidence?.packetLabel ?? "Unavailable",
      tone: selectedPacketEvidence ? selectedSyntheticPacket.tone : "danger",
      detail: selectedPacketEvidence?.summaryLabel ?? "Actor and workspace scope could not be verified."
    },
    {
      label: "Review status",
      status: selectedPacketEvidence ? selectedSyntheticPacket.readinessLabel : "Unavailable",
      tone: selectedPacketEvidence ? selectedSyntheticPacket.tone : "danger",
      detail: selectedPacketEvidence
        ? `${selectedPacketRequirementSummary.ready} minimized requirements present; ${selectedPacketRequirementSummary.attention} needs review.`
        : "No selected-case review status is available."
    },
    {
      label: "Recorded checkpoints",
      status: selectedActorScopedReviewProgress
        ? `${selectedReviewCheckpointCount} of 5`
        : activeTrialWorkspaceId
          ? "Unavailable"
          : "Session only",
      tone: selectedActorScopedReviewProgress
        ? selectedReviewCheckpointCount === 5
          ? "good"
          : "warn"
        : activeTrialWorkspaceId
          ? "danger"
          : "neutral",
      detail: selectedActorScopedReviewProgress
        ? "Only the five fixed packet-review checkpoint IDs and revision are stored."
        : activeTrialWorkspaceId
          ? "Actor, workspace, and packet review scope could not be verified."
          : "The fixed local demo does not create backend packet-review progress."
    },
    {
      label: "Route posture",
      status: selectedPacketEvidence?.routeDraft.statusLabel ?? "Unavailable",
      tone: selectedPacketEvidence?.routeDraft.tone ?? "danger",
      detail: selectedPacketEvidence?.routeDraft.detail ?? "No fallback route posture is shown."
    },
    {
      label: "Next safe action",
      status: selectedPacketEvidence?.humanReview.statusLabel ?? "Unavailable",
      tone: selectedPacketEvidence?.humanReview.tone ?? "danger",
      detail: selectedPacketEvidence?.nextAction ?? "No action is suggested from unverified evidence."
    }
  ];
  const trialReadoutFollowUp: CaseProofSignal[] = [
    {
      label: "Owner follow-up",
      status: "Human-owned",
      tone: "warn",
      detail: nextSetupAction(signals)
    },
    {
      label: "Staging ask",
      status: "Not started",
      tone: "warn",
      detail:
        "An owner uses the Trial Decision Brief to decide whether a controlled staging demo is worth scoping; this readout does not start staging."
    },
    {
      label: "Setup gaps",
      status: "Visible",
      tone: "warn",
      detail: "Account, lab, draft-gate, route-blocker, and pilot-gate posture are visible so gaps can be named without saving notes."
    },
    {
      label: "Trial notes",
      status: "Outside app",
      tone: "neutral",
      detail: "Free-text notes, outreach, and owner decisions stay outside the app; only fixed synthetic review checkpoints can be recorded."
    }
  ];
  const readoutToDecisionBrief: CaseProofSignal[] = [
    {
      label: "Readout checkpoint",
      status: "Summarized",
      tone: "good",
      detail: "Use Trial Readout to confirm the demo review status, synthetic proof posture, route blockers, and closed runtime gates."
    },
    {
      label: "Decision framing",
      status: "Owner question",
      tone: "warn",
      detail:
        "Translate the readout into one outside-app question: whether a controlled staging demo is worth scoping."
    },
    {
      label: "Scope cue",
      status: "Scope only",
      tone: "warn",
      detail:
        "Carry setup gaps, blocker posture, and owner follow-up into Trial Decision Brief without opening staging or pilot work."
    },
    {
      label: "Evidence cue",
      status: "Synthetic proof",
      tone: "good",
      detail:
        "Decision preparation uses generated demo evidence only; readiness remains separate from approval, routing, sending, or PHI use."
    }
  ];
  const readoutToDecisionBoundaries: CaseProofSignal[] = [
    {
      label: "Decision capture",
      status: "Not saved",
      tone: "neutral",
      detail: "No owner decision, go/no-go state, notes, signoff, approval, or checklist state is saved."
    },
    {
      label: "Staging transition",
      status: "Not started",
      tone: "warn",
      detail: "No staging request, staging schedule, execution window, pilot request, or pilot nomination is created."
    },
    {
      label: "Runtime actions",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No external invite delivery, production workspace provisioning, account switching, routing, sending, lab exchange, upload/storage, or public link exists."
    },
    {
      label: "AI/PHI",
      status: "Off",
      tone: "neutral",
      detail: "No AI/model call, clinical guidance, real-case interpretation, PHI entry, or production behavior is enabled."
    }
  ];
  const trialDecisionInputs: CaseProofSignal[] = [
    {
      label: "Demo followability",
      status: "Reviewable",
      tone: "good",
      detail: "Self-Guided Review and Trial Readout show whether a lab can follow the synthetic path without Tina narrating."
    },
    {
      label: "Evidence posture",
      status: "Synthetic only",
      tone: "good",
      detail: `${packetRequirementsSummary.ready} packet items ready; ${humanReviewSummary.attention} attention item remains generated demo evidence only.`
    },
    {
      label: "Route blockers",
      status: "Visible",
      tone: "warn",
      detail: `${exchangeBlockersSummary.blocked} blocker remains before any delivery, exchange, upload, storage, or public link.`
    },
    {
      label: "Gate posture",
      status: "Closed",
      tone: "warn",
      detail: `${releaseReadinessSummary.locked} gates remain closed before staging, pilot, production, exchange, or AI runtime.`
    }
  ];
  const trialDecisionBoundaries: CaseProofSignal[] = [
    {
      label: "Decision owner",
      status: "Human-owned",
      tone: "warn",
      detail: "Tina or an owner decides outside this read-only module whether a controlled staging demo is worth scoping."
    },
    {
      label: "Decision state",
      status: "Not saved",
      tone: "neutral",
      detail: "No go/no-go, approval, notes, checklist state, or staging request is saved here."
    },
    {
      label: "Allowed next",
      status: "Scope only",
      tone: "warn",
      detail:
        "The safe next step is to review the Controlled Staging Scope Brief; this does not start staging or production pilot."
    },
    {
      label: "Blocked outcomes",
      status: "Still blocked",
      tone: "warn",
      detail:
        "External invite delivery, lab provisioning, sending, exchange, public links, uploads, AI runtime, and PHI behavior remain unavailable."
    }
  ];
  const controlledStagingScope: CaseProofSignal[] = [
    {
      label: "Scope question",
      status: "Define only",
      tone: "warn",
      detail:
        "Use the Trial Decision Brief to decide which synthetic evidence would be needed before scoping a controlled staging demo."
    },
    {
      label: "Demo candidate",
      status: "Synthetic only",
      tone: "good",
      detail: `${packetRequirementsSummary.ready} packet items ready and ${exchangeBlockersSummary.blocked} blocker remains in generated demo proof only.`
    },
    {
      label: "Workspace need",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} ${manualClaimCodeCapabilitySignal.detail} Account switching, external delivery, and lab provisioning remain future owner-scoped work.`
    },
    {
      label: "Evidence owner",
      status: "Owner-held",
      tone: "neutral",
      detail:
        "Any staging evidence package, notes, or decision record stays outside the app until a separately approved write slice exists."
    }
  ];
  const controlledStagingScopeExclusions: CaseProofSignal[] = [
    {
      label: "Staging start",
      status: "Not started",
      tone: "warn",
      detail:
        "This brief does not open staging, reserve a slot, release a case, or create an execution window."
    },
    {
      label: "Runtime actions",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No sending, automatic email, upload/storage, public link, lab exchange, status event, or staging provisioning is available."
    },
    {
      label: "AI and PHI",
      status: "Off",
      tone: "neutral",
      detail:
        "AI runtime, diagnostic guidance, real case interpretation, and PHI behavior remain unavailable."
    },
    {
      label: "Pilot path",
      status: "Separate gate",
      tone: "warn",
      detail:
        "Production Pilot Path and Pilot Evidence Checklist remain separate owner gates after any staging evidence is reviewed."
    }
  ];
  const controlledStagingReadiness: CaseProofSignal[] = [
    runtimePostureSignal,
    {
      label: "Demo review evidence",
      status: "Review first",
      tone: "good",
      detail:
        "Trial Evaluation, Self-Guided Review, Trial Readout, Trial Decision Brief, and Controlled Staging Scope Brief are the evidence a lab inspects before any staging ask."
    },
    {
      label: "Workspace scope",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} Invite delivery and staging workspace promotion remain future owner-scoped work.`
    },
    {
      label: "Account/lab proof",
      status:
        accountScopes === null || labDirectoryEntries === undefined || labDirectoryEntries === null
          ? "Check setup"
          : `${countText(accountScopes.length, "scope")} / ${countText(labDirectoryEntries.length, "lab")}`,
      tone: accountScopes?.length && Array.isArray(labDirectoryEntries) && labDirectoryEntries.length ? "good" : "warn",
      detail: "Only minimized account and lab-directory posture is visible; no account switch or lab connection is created."
    },
    {
      label: "Route posture",
      status: `${routeChoicesSummary.clear} preview / ${exchangeBlockersSummary.blocked} blocked`,
      tone: "warn",
      detail: "Route choices are review-only and cannot dispatch, email, publish, upload, store, or exchange a packet."
    }
  ];
  const controlledStagingGates: CaseProofSignal[] = [
    {
      label: "Owner staging decision",
      status: "Required",
      tone: "warn",
      detail: "A controlled staging demo still needs explicit owner scope, evidence review, and rollback expectations."
    },
    {
      label: "Data boundary",
      status: "Synthetic only",
      tone: "good",
      detail: "No real cases, files, patient identifiers, account identifiers, or PHI are part of this staging-readiness view."
    },
    {
      label: "Runtime actions",
      status: "Unavailable",
      tone: "neutral",
      detail: "No backend staging route, staging form/write path, invite delivery, lab provisioning, public link, or exchange action exists."
    },
    {
      label: "Pilot promotion",
      status: "Separate gate",
      tone: "warn",
      detail: "Production pilot remains separate from staging readiness and requires PHI, safety, governance, and owner approval."
    }
  ];
  const controlledStagingDemoReview: CaseProofSignal[] = [
    {
      label: "Review packet",
      status: "Owner-held",
      tone: "good",
      detail:
        "Compare the synthetic packet proof, missing-info posture, route blockers, and lab feedback before any pilot question."
    },
    {
      label: "Lab feedback",
      status: "Outside app",
      tone: "neutral",
      detail:
        "A trial lab should be able to name whether the demo flow is understandable, which setup gaps remain, and what support expectations need review."
    },
    {
      label: "Support rehearsal",
      status: "Named only",
      tone: "warn",
      detail:
        "Rollback owner, support contact, response expectations, and issue-triage expectations stay in the owner-held packet."
    },
    {
      label: "Pilot question",
      status: "Later gate",
      tone: "warn",
      detail:
        "Production Pilot Path remains a closed, separate question after staging-demo evidence is reviewed outside this app."
    }
  ];
  const controlledStagingDemoReviewBoundaries: CaseProofSignal[] = [
    {
      label: "Saved findings",
      status: "None",
      tone: "good",
      detail:
        "No findings, notes, signoff, review state, acceptance, go/no-go, staging request, or pilot decision is stored here."
    },
    {
      label: "Execution path",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No staging run, schedule, approval, route, delivery, exchange, public link, upload, production flag, or pilot action exists."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail:
        "Review guidance uses generated demo proof only and does not accept real cases, patient identifiers, files, photos, or PHI."
    },
    {
      label: "AI and clinical",
      status: "Off",
      tone: "neutral",
      detail:
        "No AI/model call, clinical guidance, diagnostic guidance, or real-case interpretation is part of the review."
    }
  ];
  const productionPilotPath: CaseProofSignal[] = [
    {
      label: "Staging outcome",
      status: "Required first",
      tone: "warn",
      detail: "A controlled staging demo must be reviewed outside this module before any production pilot question."
    },
    {
      label: "Owner go/no-go",
      status: "Not granted",
      tone: "warn",
      detail: "No owner GO, pilot start, PHI entry, or production flag change is recorded by this read-only view."
    },
    {
      label: "Pilot scope",
      status: "One-case gate",
      tone: "warn",
      detail: "Any future pilot must be separately scoped, rollback-owned, and limited before real-case entry."
    },
    {
      label: "Evidence package",
      status: "Owner-held",
      tone: "neutral",
      detail: "Production readiness proof stays outside the app until a separately approved pilot package exists."
    }
  ];
  const productionPilotGates: CaseProofSignal[] = [
    {
      label: "PHI approval",
      status: "Closed",
      tone: "warn",
      detail: "No PHI approval, real patient data, files, photos, or live identifiers are part of this module."
    },
    {
      label: "Production flag",
      status: "Off",
      tone: "neutral",
      detail: "This section does not enable, request, or imply any production runtime flag."
    },
    {
      label: "Operational exchange",
      status: "Unavailable",
      tone: "neutral",
      detail: "No sending, public links, uploads, storage, automatic email, lab exchange, or AI runtime is available."
    },
    {
      label: "Rollback/support",
      status: "Required",
      tone: "warn",
      detail: "Support owner, rollback path, and audit evidence must exist before any controlled production pilot."
    }
  ];
  const pilotEvidenceChecklist: CaseProofSignal[] = [
    {
      label: "Demo proof",
      status: "Available",
      tone: "good",
      detail:
        "Trial Evaluation, Self-Guided Review, Trial Readout, Trial Decision Brief, Controlled Staging Scope Brief, Controlled Staging Readiness, and Production Pilot Path show the demo review story without real data."
    },
    {
      label: "Staging proof",
      status: "Owner-held",
      tone: "warn",
      detail: "No staging result, owner decision, or pilot approval is saved or submitted from this module."
    },
    {
      label: "PHI gate proof",
      status: "Closed",
      tone: "warn",
      detail: "No PHI approval, real patient data, files, photos, identifiers, or live cases are available here."
    },
    {
      label: "Rollback/support proof",
      status: "Required",
      tone: "warn",
      detail: "Support owner, rollback path, audit evidence, and one-case scope must be reviewed before any pilot."
    }
  ];
  const pilotEvidenceBoundaries: CaseProofSignal[] = [
    {
      label: "Owner GO",
      status: "Not granted",
      tone: "warn",
      detail: "This checklist does not approve a pilot, open an entry window, or clear any production gate."
    },
    {
      label: "Pilot start",
      status: "Blocked",
      tone: "warn",
      detail: "No controlled staging start, production pilot start, or PHI entry can happen here."
    },
    {
      label: "Production flag",
      status: "Off",
      tone: "neutral",
      detail: "No runtime flag, backend route, environment setting, or deployment state is changed."
    },
    {
      label: "Runtime path",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No staging or pilot write path, invite delivery, lab provisioning, sending, uploads, public links, exchange, or AI runtime exists."
    }
  ];
  const productionPilotGateReview: CaseProofSignal[] = [
    {
      label: "Staging review",
      status: "Owner-reviewed",
      tone: "warn",
      detail:
        "A controlled staging demo outcome must be reviewed outside this module before a pilot candidate can be named."
    },
    {
      label: "Pilot candidate",
      status: "Not nominated",
      tone: "warn",
      detail:
        "No lab, workspace, case, patient, or production pilot candidate is selected or saved from this read-only view."
    },
    {
      label: "Production packet",
      status: "Not assembled",
      tone: "warn",
      detail:
        "Owner-held evidence, PHI approval, rollback proof, support owner, and one-case scope remain outside the app."
    },
    {
      label: "Support plan",
      status: "Required",
      tone: "warn",
      detail:
        "Pilot readiness still requires support coverage, rollback path, audit expectations, and owner signoff before any go-live."
    }
  ];
  const productionPilotGateBoundaries: CaseProofSignal[] = [
    {
      label: "Gate decision",
      status: "Outside app",
      tone: "warn",
      detail:
        "No go/no-go decision, signoff, approval, notes, checklist state, or staging result is captured here."
    },
    {
      label: "PHI entry",
      status: "Closed",
      tone: "warn",
      detail: "No real patient identifiers, PHI, photos, files, OCR text, or real case data can be entered from this module."
    },
    {
      label: "Runtime switch",
      status: "Off",
      tone: "neutral",
      detail:
        "No production flag, backend route, API call, deployment state, account switch, or lab exchange path is enabled."
    },
    {
      label: "Pilot launch",
      status: "Blocked",
      tone: "warn",
      detail:
        "No controlled staging start, production pilot start, sending, automatic email, upload/storage, public link, or AI runtime exists."
    }
  ];
  const pilotGateNextAction: CaseProofSignal[] = [
    {
      label: "Owner packet",
      status: "Prepare outside app",
      tone: "warn",
      detail:
        "Use Production Pilot Gate Review, Trial Outcome Brief, Controlled Staging Prerequisites, and Next Safe Action to brief the owner on what remains."
    },
    {
      label: "Missing proof",
      status: "Name only",
      tone: "warn",
      detail:
        "PHI approval, support owner, rollback proof, one-case scope, and staging outcome remain questions, not captured state."
    },
    {
      label: "Lab follow-up",
      status: "Human-owned",
      tone: "warn",
      detail:
        "A trial lab can report demo clarity and setup questions outside the app; this view does not message or invite anyone."
    },
    {
      label: "Pilot posture",
      status: "Gate closed",
      tone: "warn",
      detail: "No pilot candidate is nominated and no launch, route, or production action is available."
    }
  ];
  const pilotGateNextActionBoundaries: CaseProofSignal[] = [
    {
      label: "Saved next step",
      status: "None",
      tone: "neutral",
      detail: "No notes, checklist items, owner signoff, go/no-go decision, or pilot action is saved."
    },
    {
      label: "Pilot request",
      status: "Unavailable",
      tone: "neutral",
      detail: "No backend route, API call, form, approval button, scheduling, or ticket creation exists."
    },
    {
      label: "Runtime change",
      status: "Off",
      tone: "neutral",
      detail:
        "No production flag, deployment state, account switch, upload, sending, public link, or lab exchange is enabled."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "No PHI, real patient identifiers, photos, files, OCR text, or real case details are requested or displayed."
    }
  ];
  const trialOutcomeSignals: CaseProofSignal[] = [
    {
      label: "Demo outcome",
      status: "Reviewable",
      tone: "good",
      detail:
        "The synthetic workflow now shows setup, packet readiness, missing-info, route blockers, staging scope, and pilot evidence in one module."
    },
    {
      label: "Trial fit",
      status: "Owner review",
      tone: "warn",
      detail:
        "A lab or Tina can use this brief to decide what questions remain before controlled staging is scoped outside the app."
    },
    {
      label: "Evidence posture",
      status: "Synthetic proof",
      tone: "good",
      detail: `${packetRequirementsSummary.ready} packet items ready; ${humanReviewSummary.attention} generated attention item remains for review.`
    },
    {
      label: "Staging path",
      status: "Defined only",
      tone: "warn",
      detail:
        "Controlled Staging Scope Brief and Controlled Staging Readiness describe prerequisites but do not request, schedule, or start staging."
    }
  ];
  const trialOutcomeBlocked: CaseProofSignal[] = [
    {
      label: "Approval",
      status: "Not granted",
      tone: "warn",
      detail: "No owner approval, go/no-go, trial acceptance, staging signoff, or pilot clearance is saved."
    },
    {
      label: "Runtime",
      status: "Unavailable",
      tone: "neutral",
      detail:
        "No real-case, external-route, staging, or pilot writes; sending, automatic email, upload/storage, public links, lab exchange, and external status events remain unavailable."
    },
    {
      label: "Production",
      status: "Closed gate",
      tone: "warn",
      detail: "No production flag, PHI approval, real case entry, production pilot start, or deployment state changes."
    },
    {
      label: "AI and clinical",
      status: "Off",
      tone: "neutral",
      detail: "No AI runtime, diagnostic guidance, treatment planning, or real-case interpretation is available."
    }
  ];
  const trialSetupHandoff: CaseProofSignal[] = [
    {
      label: "Handoff summary",
      status: "Ready to brief",
      tone: "good",
      detail:
        "Use Trial Outcome Brief, External Exchange Draft Blockers, and Next Safe Action to explain the synthetic trial status in one owner conversation."
    },
    {
      label: "Owner evidence",
      status: "Outside app",
      tone: "warn",
      detail:
        "Any notes, signoff, staging evidence, support owner, or rollback expectation stays owner-held until a later approved write slice."
    },
    {
      label: "Lab trial question",
      status: "Scope only",
      tone: "warn",
      detail:
        "Decide whether a controlled staging demo is worth scoping after the lab reviews the synthetic workflow and closed gates."
    },
    {
      label: "Next owner action",
      status: "Human-owned",
      tone: "warn",
      detail: nextSetupAction(signals)
    }
  ];
  const trialSetupHandoffBoundaries: CaseProofSignal[] = [
    {
      label: "Workspace action",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} Invite delivery, lab provisioning, and account switching remain closed.`
    },
    {
      label: "Exchange action",
      status: "Unavailable",
      tone: "neutral",
      detail: "No sending, automatic email, lab exchange, upload, storage, public link, or packet dispatch path is present."
    },
    {
      label: "Decision record",
      status: "Not saved",
      tone: "warn",
      detail: "No approval, acceptance, go/no-go, staging state, pilot state, or trial checklist state is captured."
    },
    {
      label: "Data scope",
      status: "Synthetic only",
      tone: "good",
      detail: "The handoff refers only to generated demo proof and does not request real cases, files, identifiers, or PHI."
    }
  ];
  const ownerSetupEvidence: CaseProofSignal[] = [
    {
      label: "Evidence packet",
      status: "Owner-held",
      tone: "warn",
      detail:
        "Use Trial Outcome Brief, Trial Setup Handoff, Controlled Staging Readiness, and Pilot Evidence Checklist as the setup review packet."
    },
    {
      label: "Scope note",
      status: "Outside app",
      tone: "warn",
      detail:
        "Staging scope, support owner, rollback expectation, and decision owner stay in owner-held notes until a later approved write slice."
    },
    {
      label: "Setup proof",
      status:
        accountScopes === null || labDirectoryEntries === undefined || labDirectoryEntries === null
          ? "Check setup"
          : `${countText(accountScopes.length, "scope")} / ${countText(labDirectoryEntries.length, "lab")}`,
      tone: accountScopes?.length && Array.isArray(labDirectoryEntries) && labDirectoryEntries.length ? "good" : "warn",
      detail:
        "Only minimized account and lab-directory posture is used; no account switch, invite, lab connection, or provisioning action is created."
    },
    {
      label: "Owner question",
      status: "Scope only",
      tone: "warn",
      detail: "Decide what evidence would be enough to authorize a controlled staging demo outside this module."
    }
  ];
  const controlledStagingPrerequisites: CaseProofSignal[] = [
    {
      label: "Staging decision",
      status: "Not saved",
      tone: "warn",
      detail: "No controlled staging request, schedule, go/no-go, approval, or acceptance state is captured."
    },
    {
      label: "Workspace prerequisite",
      status: trialWorkspaceCapabilitySignal.status,
      tone: trialWorkspaceCapabilitySignal.tone,
      detail: `${trialWorkspaceCapabilitySignal.detail} Invite delivery, lab connections, staging promotion, and account switching remain unavailable.`
    },
    {
      label: "Safety prerequisite",
      status: "Closed gate",
      tone: "warn",
      detail: "No PHI approval, real case entry, production flag, AI runtime, clinical guidance, or protected-data workflow is enabled."
    },
    {
      label: "Runtime prerequisite",
      status: "Unavailable",
      tone: "neutral",
      detail: "No backend staging route, API call, write path, form, download, upload, public link, sending, or lab exchange exists."
    }
  ];
  const stagingPilotReviewInputs: CaseProofSignal[] = [
    {
      label: "Review packet",
      status: "Self-serve",
      tone: "good",
      detail:
        "Use Controlled Staging Prerequisites, Controlled Staging Readiness, Production Pilot Path, and Pilot Evidence Checklist as the review bundle."
    },
    {
      label: "Staging review",
      status: "Owner-owned",
      tone: "warn",
      detail:
        "An owner still reviews demo evidence, staging scope, support owner, rollback expectation, and decision owner outside this module."
    },
    {
      label: "Setup gaps",
      status: "Visible only",
      tone: "warn",
      detail:
        "Recipient delivery, lab connection, controlled-staging setup, and production-provisioning gaps are prerequisites only, not enabled setup actions."
    },
    {
      label: "Pilot question",
      status: "Not authorized",
      tone: "warn",
      detail:
        "The module can frame whether a one-case pilot could be scoped later, but it does not authorize PHI entry or production pilot."
    }
  ];
  const pilotPrerequisiteReview: CaseProofSignal[] = [
    {
      label: "PHI gate",
      status: "Closed",
      tone: "warn",
      detail: "No real patient or case entry, PHI approval, or production data use is enabled."
    },
    {
      label: "Production flag",
      status: "Off",
      tone: "warn",
      detail: "No production CaseProof, staging, exchange, or pilot flag is enabled by this page."
    },
    {
      label: "Operational route",
      status: "Unavailable",
      tone: "neutral",
      detail: "No route dispatch, lab exchange, automatic email, public link, upload, download, or storage workflow exists."
    },
    {
      label: "Pilot decision",
      status: "Not saved",
      tone: "warn",
      detail:
        "No owner GO, pilot acceptance, staging signoff, go/no-go, checklist state, or decision record is captured."
    }
  ];
  const guidedOnboarding: CaseProofSignal[] = [
    {
      label: "First screen",
      status: "Start here",
      tone: "good",
      detail: "A trial user can begin in CaseProof, then follow Getting Started before opening setup details."
    },
    {
      label: "Demo walkthrough",
      status: "Synthetic tour",
      tone: "good",
      detail: "Move from synthetic workflow to packet readiness, missing-info state, route blockers, and next action."
    },
    {
      label: "Lab review posture",
      status: "Minimized",
      tone: "neutral",
      detail: "Accounts and Labs show safe status without rendering account IDs, real lab exchange, or PHI."
    },
    {
      label: "Owner handoff",
      status: "Gate review",
      tone: "warn",
      detail: "Closed gates show what Tina or an owner must approve before any staging or production pilot step."
    }
  ];
  const demoWalkthrough: CaseProofSignal[] = [
    {
      label: "1. Start in demo workspace",
      status: "Synthetic",
      tone: "good",
      detail: "Open CaseProof to see generated packet proof; no real account, lab, or case is created."
    },
    {
      label: "2. Check packet readiness",
      status: `${workflowSummary.ready} ready / ${workflowSummary.attention} attention`,
      tone: workflowSummary.attention > 0 ? "warn" : "good",
      detail: "Clinic capture leads to completeness review, packet requirements, and human review."
    },
    {
      label: "3. Review missing info",
      status: countText(missingInfoRequirements.length, "attention item"),
      tone: missingInfoRequirements.length ? "warn" : "good",
      detail: "Shade stays as the synthetic missing-info example; no request is sent or saved."
    },
    {
      label: "4. Preview route blockers",
      status: `${routeChoicesSummary.clear} preview / ${exchangeBlockersSummary.review} review`,
      tone: exchangeBlockersSummary.review > 0 ? "warn" : "good",
      detail: "Choices and blockers explain why delivery and exchange remain closed."
    },
    {
      label: "5. Confirm next safe action",
      status: "Human-owned",
      tone: "warn",
      detail: nextSetupAction(signals)
    }
  ];
  const demoGuardrails: CaseProofSignal[] = [
    {
      label: "Demo data",
      status: "Synthetic only",
      tone: "good",
      detail: "Generated rows only; no real case, upload, photo, OCR, account ID, or PHI is displayed."
    },
    {
      label: "Delivery",
      status: "Unavailable",
      tone: "neutral",
      detail: "No packet download, email, public link, lab exchange, or status-event write is available."
    },
    {
      label: "AI",
      status: "Not running",
      tone: "neutral",
      detail: "AI help and case-packet review remain planned, gated, human-reviewed, and non-diagnostic."
    },
    {
      label: "Trial result",
      status: "Readiness preview",
      tone: "warn",
      detail: "Ready or eligible labels are not approval to send, route, release, or pilot anything."
    }
  ];

  const ActivePhaseIcon = activePhase.icon;
  const changeModuleView = (view: CaseProofModuleView, notify = false) => {
    setModuleView(view);
    if (notify) {
      onViewChange?.(view);
    }
  };
  const openModuleSection = (target: string) => {
    setActiveTrialSectionTarget(target);
    changeModuleView("guided");
    setPendingModuleSectionTarget(target);
  };
  const openTrialModuleSection = (target: string) => {
    setActiveTrialSectionTarget(target);
    changeModuleView("guided");
    setPendingModuleSectionTarget(target);
    if (
      !internalSyntheticTestMode ||
      activeTrialWorkspaceMembershipRole !== "operator" ||
      !trialWorkspaceActorKey ||
      !activeTrialWorkspaceId
    ) {
      return;
    }
    const setupStep = getCaseProofSyntheticTrialSetupInspectionStepForTarget(target);
    if (setupStep) {
      setSetupInspectionState((current) =>
        recordCaseProofSyntheticTrialSetupInspection(
          current,
          trialWorkspaceActorKey,
          activeTrialWorkspaceId,
          setupStep.stepId
        )
      );
    }
    const nextDisplayOrder = syntheticTrialReviewQueue?.firstIncompletePacketDisplayOrder ?? null;
    const nextCheckpointId = syntheticTrialReviewQueue?.firstMissingCheckpoint ?? null;
    const reviewCheckpoint = reviewInspectionCheckpointForOpenedTarget({
      targetId: target,
      displayOrder: nextDisplayOrder,
      checkpointId: nextCheckpointId
    });
    if (reviewCheckpoint && nextDisplayOrder !== null) {
      setReviewInspectionState((current) =>
        recordCaseProofSyntheticTrialReviewInspection(
          current,
          trialWorkspaceActorKey,
          activeTrialWorkspaceId,
          nextDisplayOrder,
          reviewCheckpoint
        )
      );
    }
    const handoffTransition = handoffInspectionTransitionForOpenedTarget({
      targetId: target,
      displayOrder: firstPendingTrialHandoffDisplayOrder,
      nextState: firstPendingTrialHandoffNextState
    });
    if (handoffTransition && firstPendingTrialHandoffDisplayOrder !== null) {
      setHandoffInspectionState((current) =>
        recordCaseProofSyntheticTrialHandoffInspection(
          current,
          trialWorkspaceActorKey,
          activeTrialWorkspaceId,
          firstPendingTrialHandoffDisplayOrder,
          handoffTransition
        )
      );
    }
    const reportBackStageOpen =
      reportBackPrerequisitesMet &&
      (!syntheticTrialHandoffRehearsalGateEnabled ||
        syntheticTrialHandoffRehearsalQueue?.allRecorded === true);
    const reportBackChoice = reportBackInspectionChoiceForOpenedTarget(target);
    if (reportBackStageOpen && reportBackChoice) {
      setReportBackInspectionState((current) =>
        recordCaseProofSyntheticTrialReportBackInspection(
          current,
          trialWorkspaceActorKey,
          activeTrialWorkspaceId,
          reportBackChoice
        )
      );
    }
  };
  const openTrialWorkbench = () => {
    setActiveTrialSectionTarget(null);
    changeModuleView("guided");
  };
  const openSelectedPacketReviewFromLab = () => {
    if (
      !selectedManualLabRoute ||
      !selectedPacketEvidence ||
      !selectedActorScopedReviewProgress ||
      trialReviewProgressBusy ||
      trialHandoffRehearsalBusy
    ) {
      return;
    }
    setActiveModulePhase("demo");
    setSyntheticWorkbenchFilter("all");
    openTrialWorkbench();
    setTrialWorkspaceDraft(
      createSyntheticCaseProofTrialWorkspaceDraft(selectedSyntheticPacketPresentation)
    );
    setGuidedReviewPacketLabel(selectedSyntheticPacket.packetLabel);
    setGuidedReviewStepIndex(selectedPacketReviewStepIndex);
    setTrialWorkspacePersistenceFeedback(null);
    setTrialReviewProgressFeedback(null);
  };
  const resetGuidedReview = () => {
    setGuidedReviewPacketLabel(null);
    setGuidedReviewStepIndex(0);
  };
  const resetTrialWorkspaceFlow = () => {
    setTrialWorkspaceDraft(null);
    resetGuidedReview();
  };
  const openTrialHandoffRehearsal = (displayOrder: number) => {
    const rehearsal = syntheticTrialHandoffRehearsalQueue?.rehearsals[displayOrder - 1];
    const packet = syntheticTrialPackets[displayOrder - 1];
    if (
      !rehearsal ||
      !packet ||
      rehearsal.displayOrder !== displayOrder ||
      rehearsal.state === "rehearsal_recorded"
    ) {
      return;
    }
    setActiveModulePhase("demo");
    openTrialWorkbench();
    setSyntheticWorkbenchFilter("all");
    setSelectedSyntheticPacketLabel(packet.packetLabel);
    setTrialWorkspaceDraft(createSyntheticCaseProofTrialWorkspaceDraft(packetForCurrentLabPresentation(packet)));
    setGuidedReviewPacketLabel(packet.packetLabel);
    setGuidedReviewStepIndex(CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length - 1);
    setTrialWorkspacePersistenceFeedback(null);
    setTrialReviewProgressFeedback(null);
    setTrialHandoffRehearsalFeedback(null);
    setFocusTrialHandoffAfterOpen(true);
  };
  const selectSyntheticTrialPacket = (packetLabel: string) => {
    if (packetLabel !== selectedSyntheticPacketLabel) {
      resetTrialWorkspaceFlow();
      setTrialWorkspacePersistenceFeedback(null);
      setTrialReviewProgressBusy(false);
      setTrialReviewProgressFeedback(null);
    }
    setSelectedSyntheticPacketLabel(packetLabel);
  };
  const continueWorkspacePacketReview = () => {
    if (!syntheticTrialReviewQueue) {
      return;
    }
    if (syntheticTrialReviewQueue.allPacketsRecorded) {
      if (syntheticTrialHandoffRehearsalGateEnabled) {
        if (!syntheticTrialHandoffRehearsalQueue) {
          return;
        }
        if (
          !syntheticTrialHandoffRehearsalQueue.allRecorded &&
          syntheticTrialHandoffRehearsalQueue.firstPendingDisplayOrder
        ) {
          openTrialHandoffRehearsal(
            syntheticTrialHandoffRehearsalQueue.firstPendingDisplayOrder
          );
          return;
        }
      }
      setActiveModulePhase("review");
      openTrialModuleSection("caseproof-trial-readout");
      return;
    }
    if (!nextTrialReviewPacket || nextTrialReviewCheckpointIndex < 0) {
      return;
    }

    setActiveModulePhase("demo");
    openTrialWorkbench();
    setSyntheticWorkbenchFilter("all");
    setSelectedSyntheticPacketLabel(nextTrialReviewPacket.packetLabel);
    setTrialWorkspaceDraft(
      createSyntheticCaseProofTrialWorkspaceDraft(packetForCurrentLabPresentation(nextTrialReviewPacket))
    );
    setGuidedReviewPacketLabel(nextTrialReviewPacket.packetLabel);
    setGuidedReviewStepIndex(nextTrialReviewCheckpointIndex);
    setTrialWorkspacePersistenceFeedback(null);
    setTrialReviewProgressBusy(false);
    setTrialReviewProgressFeedback(null);
  };
  const selectSyntheticWorkbenchFilter = (filter: CaseProofSyntheticWorkbenchFilter) => {
    const nextPackets = filterSyntheticCaseProofTrialPackets(syntheticTrialPackets, filter);
    const nextSelectedPacketLabel = nextPackets.some(
      (packet) => packet.packetLabel === selectedSyntheticPacketLabel
    )
      ? selectedSyntheticPacketLabel
      : (nextPackets[0]?.packetLabel ?? firstSyntheticTrialPacket.packetLabel);

    if (nextSelectedPacketLabel !== selectedSyntheticPacketLabel) {
      resetTrialWorkspaceFlow();
      setTrialWorkspacePersistenceFeedback(null);
      setTrialReviewProgressBusy(false);
      setTrialReviewProgressFeedback(null);
    }
    setSyntheticWorkbenchFilter(filter);
    setSelectedSyntheticPacketLabel(nextSelectedPacketLabel);
  };
  const prepareTrialWorkspacePreview = () => {
    resetGuidedReview();
    setTrialWorkspacePersistenceFeedback(null);
    setTrialWorkspaceDraft(
      createSyntheticCaseProofTrialWorkspaceDraft(selectedSyntheticPacketPresentation)
    );
    setFocusWorkspaceDraftAfterPersistence(true);
  };
  const resetPreparedTrialWorkspacePreview = () => {
    setFocusWorkspacePrepareAfterReset(true);
    setTrialWorkspacePersistenceFeedback(null);
    resetTrialWorkspaceFlow();
  };
  const savePreparedTrialWorkspaceDraft = () => {
    if (!trialWorkspaceDraftMatchesSelection) {
      return;
    }

    const result = saveSyntheticCaseProofTrialWorkspaceDraft(
      {
        packetLabel: selectedSyntheticPacket.packetLabel,
        guidedStepIndex: guidedReviewActive ? guidedReviewStepIndex : null
      },
      {
        enabled: syntheticDraftPersistenceAllowed,
        storage: syntheticDraftStorage
      }
    );
    if (result.status === "saved") {
      setTrialWorkspacePersistence(result);
      setTrialWorkspacePersistenceFeedback(
        guidedReviewActive
          ? `Saved on this browser at guided step ${guidedReviewStepIndex + 1} of ${guidedReviewSteps.length}. The draft is not shared.`
          : "Saved on this browser for local development evaluation only. The guided demo is ready to begin and the draft is not shared."
      );
      setFocusWorkspaceDraftAfterPersistence(true);
      return;
    }

    if (trialWorkspacePersistence.status !== "saved") {
      setTrialWorkspacePersistence(result);
    }
    setTrialWorkspacePersistenceFeedback(
      result.status === "disabled"
        ? "Local draft saving is disabled in this build. The preview remains available for this session."
        : "Browser saving is unavailable. The preview remains available for this session."
    );
  };
  const restoreSavedTrialWorkspaceDraft = (startGuidedReview: boolean) => {
    if (!savedTrialWorkspaceDraft || !savedTrialWorkspacePacket) {
      return;
    }

    setSyntheticWorkbenchFilter("all");
    setSelectedSyntheticPacketLabel(savedTrialWorkspacePacket.packetLabel);
    setTrialWorkspaceDraft(createSyntheticCaseProofTrialWorkspaceDraft(savedTrialWorkspacePacket));
    if (startGuidedReview) {
      openTrialWorkbench();
      const stepIndex = savedTrialWorkspaceDraft.guidedStepIndex ?? 0;
      setGuidedReviewPacketLabel(savedTrialWorkspacePacket.packetLabel);
      setGuidedReviewStepIndex(stepIndex);
      setFocusWorkspaceDraftAfterPersistence(false);
      if (savedTrialWorkspaceDraft.guidedStepIndex === null) {
        persistGuidedReviewStep(
          stepIndex,
          savedTrialWorkspacePacket.packetLabel,
          savedTrialWorkspaceGuidedStepCount
        );
      } else {
        setTrialWorkspacePersistenceFeedback(
          `Continuing saved synthetic demo at step ${stepIndex + 1} of ${savedTrialWorkspaceGuidedStepCount}.`
        );
      }
      return;
    }

    resetGuidedReview();
    setTrialWorkspacePersistenceFeedback(
      `Opened saved synthetic draft ${savedTrialWorkspacePacket.packetLabel}.`
    );
    setFocusWorkspaceDraftAfterPersistence(true);
  };
  const openSavedTrialWorkspaceDraft = () => {
    restoreSavedTrialWorkspaceDraft(false);
  };
  const removeSavedTrialWorkspaceDraft = () => {
    const result = clearSyntheticCaseProofTrialWorkspaceDraft({
      enabled: syntheticDraftPersistenceAllowed,
      storage: syntheticDraftStorage
    });
    if (result.status !== "empty") {
      setTrialWorkspacePersistenceFeedback(
        result.status === "disabled"
          ? "Local draft saving is disabled in this build."
          : "The saved draft could not be removed because browser storage is unavailable."
      );
      return;
    }

    const removedSelectedDraft = savedTrialWorkspaceDraftMatchesSelection;
    setTrialWorkspacePersistence(result);
    setTrialWorkspacePersistenceFeedback("Saved synthetic draft removed from this browser.");
    if (removedSelectedDraft) {
      setFocusWorkspacePrepareAfterReset(true);
      resetTrialWorkspaceFlow();
    } else if (trialWorkspaceDraftMatchesSelection) {
      setFocusWorkspaceDraftAfterPersistence(true);
    }
  };
  const persistGuidedReviewStep = (
    stepIndex: number,
    packetLabel = selectedSyntheticPacket.packetLabel,
    guidedStepCount = guidedReviewSteps.length
  ) => {
    if (savedTrialWorkspaceDraft?.packetLabel !== packetLabel) {
      return;
    }

    const result = saveSyntheticCaseProofTrialWorkspaceDraft(
      {
        packetLabel,
        guidedStepIndex: stepIndex
      },
      {
        enabled: syntheticDraftPersistenceAllowed,
        storage: syntheticDraftStorage
      }
    );
    if (result.status === "saved") {
      setTrialWorkspacePersistence(result);
      setTrialWorkspacePersistenceFeedback(
        stepIndex === guidedStepCount - 1
          ? "Final guided checkpoint saved on this browser. This is not an approval, route, or send decision."
          : `Guided step ${stepIndex + 1} of ${guidedStepCount} saved on this browser.`
      );
      return;
    }

    if (trialWorkspacePersistence.status !== "saved") {
      setTrialWorkspacePersistence(result);
    }
    setTrialWorkspacePersistenceFeedback(
      result.status === "disabled"
        ? "Guided progress is session-only because local saving is disabled in this build."
        : "Guided progress changed for this session, but browser saving is unavailable."
    );
  };
  const beginGuidedReview = () => {
    if (!trialWorkspaceDraftMatchesSelection) {
      return;
    }

    openTrialWorkbench();
    const firstUnrecordedCheckpointIndex = CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.findIndex(
      (checkpointId) => !selectedCompletedReviewCheckpointIds.includes(checkpointId)
    );
    const workspaceReviewStepIndex = selectedActorScopedReviewProgress
      ? firstUnrecordedCheckpointIndex === -1
        ? guidedReviewSteps.length - 1
        : firstUnrecordedCheckpointIndex
      : null;
    const stepIndex = guidedReviewActive
      ? 0
      : (workspaceReviewStepIndex ?? savedGuidedReviewStepIndex ?? 0);
    setGuidedReviewPacketLabel(selectedSyntheticPacket.packetLabel);
    setGuidedReviewStepIndex(stepIndex);
    if (savedTrialWorkspaceDraftMatchesSelection && (guidedReviewActive || savedGuidedReviewStepIndex === null)) {
      persistGuidedReviewStep(stepIndex);
    }
  };
  const startSelectedGuidedReview = () => {
    openTrialWorkbench();
    setTrialWorkspacePersistenceFeedback(null);
    setFocusWorkspaceDraftAfterPersistence(false);
    setTrialWorkspaceDraft(
      createSyntheticCaseProofTrialWorkspaceDraft(selectedSyntheticPacketPresentation)
    );
    setGuidedReviewPacketLabel(selectedSyntheticPacket.packetLabel);
    setGuidedReviewStepIndex(0);
  };
  const openGuidedReviewStep = (stepIndex: number) => {
    if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= guidedReviewSteps.length) {
      return;
    }
    openTrialWorkbench();
    setGuidedReviewStepIndex(stepIndex);
    persistGuidedReviewStep(stepIndex);
  };
  const openTrialReadoutFromGuidedReview = () => {
    if (!guidedReviewActive || !guidedReviewAtFinalStep) {
      return;
    }

    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-trial-readout");
  };
  const openSelectedPacketEvidence = () => {
    if (!selectedPacketEvidence) {
      return;
    }
    setActiveModulePhase("demo");
    openModuleSection("caseproof-case-packets");
  };
  const openTrialReportBackFromReadout = () => {
    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-trial-report-back");
  };
  const openWorkspaceReadoutPacket = (packetLabel: string) => {
    if (!syntheticTrialWorkspaceReadout?.packets.some((packet) => packet.packetLabel === packetLabel)) {
      return;
    }
    setSyntheticWorkbenchFilter("all");
    selectSyntheticTrialPacket(packetLabel);
    setActiveModulePhase("demo");
    openModuleSection("caseproof-case-packets");
  };
  const openTrialFollowUpWorkItem = (itemKey: keyof CaseProofSyntheticTrialReportBackChoices) => {
    if (
      !trialWorkspaceClient ||
      !trialFollowUpWorklist ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      trialFollowUpWorklist.workspaceId !== currentTrialWorkspaceRuntime.workspace.workspaceId
    ) {
      return;
    }
    const item = trialFollowUpWorklist.items.find((candidate) => candidate.key === itemKey);
    const packet = item ? syntheticTrialWorkspaceReadout?.packets[item.packetDisplayOrder - 1] : null;
    if (!item || !packet || packet.packetLabel !== item.packetLabel) {
      return;
    }

    setSyntheticWorkbenchFilter("all");
    selectSyntheticTrialPacket(item.packetLabel);
    setTrialFollowUpRecovery({
      client: trialWorkspaceClient,
      actorKey: trialWorkspaceActorKey,
      workspaceId: trialFollowUpWorklist.workspaceId,
      itemKey: item.key
    });
    let recoveryPersistenceUnavailable = false;
    if (
      syntheticTrialEvaluationCheckpointScope?.workspaceId === trialFollowUpWorklist.workspaceId
    ) {
      const savedRecovery = saveCaseProofSyntheticTrialFollowUpRecovery(
        {
          scope: syntheticTrialEvaluationCheckpointScope,
          itemKey: item.key
        },
        syntheticTrialEvaluationCheckpointScope,
        {
          enabled: syntheticTrialEvaluationPersistenceAllowed,
          storage: syntheticFollowUpRecoveryStorage
        }
      );
      recoveryPersistenceUnavailable = savedRecovery.status === "unavailable";
    }
    setTrialFollowUpRecoveryFeedback(
      recoveryPersistenceUnavailable
        ? `${item.label} is selected for this session, but browser recovery is unavailable. Review the mapped synthetic evidence, then return to its exact fixed choice.`
        : `${item.label} is selected. Review the mapped synthetic evidence, then return to its exact fixed choice.`
    );
    setActiveModulePhase(item.phase);
    openModuleSection(item.targetId);
  };
  const openActiveTrialFollowUpReportBack = () => {
    if (
      !activeTrialFollowUpRecoveryItem ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      currentReportBackRuntime.status !== "ready" ||
      currentReportBackRuntime.reportBack.workspaceId !== currentTrialWorkspaceRuntime.workspace.workspaceId
    ) {
      setTrialFollowUpRecoveryFeedback(
        "The saved follow-up scope could not be verified. Reopen it from the server-loaded worklist."
      );
      return;
    }

    setTrialFollowUpRecoveryFeedback(
      `${activeTrialFollowUpRecoveryItem.label} is ready for its fixed saved choice to be updated.`
    );
    setActiveModulePhase("review");
    openTrialModuleSection(`caseproof-report-back-choice-${activeTrialFollowUpRecoveryItem.key}`);
  };
  const renderActiveTrialFollowUpRecovery = (
    targetId: CaseProofSyntheticTrialFollowUpWorklistItem["targetId"]
  ) => {
    const item = activeTrialFollowUpRecoveryItem;
    if (!item || item.targetId !== targetId) {
      return null;
    }

    return (
      <div
        className="caseproof-review-continuation caseproof-follow-up-recovery"
        role="region"
        aria-label="Resolve saved trial follow-up"
      >
        <div>
          <span>Saved follow-up recovery</span>
          <h3>{`Review ${item.label}`}</h3>
          <p>
            Inspect the mapped {item.packetLabel} evidence, then return to this category's exact fixed report-back
            choice.
          </p>
        </div>
        <button
          type="button"
          className="primary-button"
          onClick={openActiveTrialFollowUpReportBack}
          disabled={reportBackControlsDisabled}
        >
          <ClipboardCheck size={17} aria-hidden="true" />
          Update saved choice
        </button>
        <small>
          {reportBackControlsDisabled
            ? "View-only evidence remains available. An authorized synthetic workspace operator must update the fixed choice."
            : "Only the existing fixed synthetic choice can change. No note, approval, route, send, upload, exchange, AI, production, or PHI behavior is available."}
        </small>
      </div>
    );
  };
  const continueWorkspaceReadout = () => {
    if (!syntheticTrialWorkspaceReadoutContinuation) {
      return;
    }
    switch (syntheticTrialWorkspaceReadoutContinuation.kind) {
      case "open_report_back":
        openTrialReportBackFromReadout();
        return;
      case "continue_handoff":
        openTrialHandoffRehearsal(syntheticTrialWorkspaceReadoutContinuation.displayOrder);
        return;
      case "continue_review":
        continueWorkspacePacketReview();
        return;
      default:
        return;
    }
  };
  const openTrialReadinessQuestionsFromReportBack = () => {
    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-trial-readiness-questions");
  };
  const persistSyntheticTrialEvaluationRun = (
    run: CaseProofSyntheticTrialEvaluationRunState,
    scope: CaseProofSyntheticTrialEvaluationRunScope
  ) => {
    setSyntheticTrialEvaluationRunPersistence(
      saveCaseProofSyntheticTrialEvaluationRun(run, scope, {
        enabled: syntheticTrialEvaluationPersistenceAllowed,
        storage: syntheticDraftStorage
      })
    );
  };
  const startSyntheticTrialEvaluationRun = () => {
    if (!syntheticTrialEvaluationRunScope) {
      setSyntheticTrialEvaluationRun(null);
      return;
    }

    const run = createCaseProofSyntheticTrialEvaluationRun(syntheticTrialEvaluationRunScope);
    setSyntheticTrialEvaluationRun(run);
    if (run) {
      persistSyntheticTrialEvaluationRun(run, syntheticTrialEvaluationRunScope);
      openTrialReadinessQuestionsFromReportBack();
    }
  };
  const advanceSyntheticTrialEvaluationRun = (
    expectedStepId: CaseProofSyntheticTrialEvaluationRunStepId
  ) => {
    if (!syntheticTrialEvaluationRun || !syntheticTrialEvaluationRunScope) {
      setSyntheticTrialEvaluationRun(null);
      return;
    }
    const resolved = resolveCaseProofSyntheticTrialEvaluationRun(
      syntheticTrialEvaluationRun,
      syntheticTrialEvaluationRunScope
    );
    if (!resolved) {
      setSyntheticTrialEvaluationRun(null);
      return;
    }
    if (resolved.status !== "in_progress" || resolved.activeStep.id !== expectedStepId) {
      return;
    }

    const next = advanceCaseProofSyntheticTrialEvaluationRun(
      syntheticTrialEvaluationRun,
      syntheticTrialEvaluationRunScope,
      expectedStepId
    );
    setSyntheticTrialEvaluationRun(next);
    if (next) {
      persistSyntheticTrialEvaluationRun(next, syntheticTrialEvaluationRunScope);
    }
  };
  const openOrStartSyntheticTrialEvaluationRun = () => {
    if (syntheticTrialEvaluationRecorded) {
      setActiveModulePhase("review");
      openTrialModuleSection("caseproof-trial-readout");
      return;
    }
    if (currentSyntheticTrialEvaluationRun?.status === "in_progress") {
      setActiveModulePhase("review");
      openTrialModuleSection(currentSyntheticTrialEvaluationRun.activeStep.targetId);
      return;
    }
    if (currentSyntheticTrialEvaluationRun?.status === "complete") {
      if (canManageTrialWorkspace && syntheticTrialEvaluationRunScope) {
        const finalStepRun: CaseProofSyntheticTrialEvaluationRunState = {
          scope: syntheticTrialEvaluationRunScope,
          status: "in_progress",
          activeStepId: "review_to_readout_handoff"
        };
        setSyntheticTrialEvaluationRun(finalStepRun);
        persistSyntheticTrialEvaluationRun(finalStepRun, syntheticTrialEvaluationRunScope);
        setActiveModulePhase("review");
        openTrialModuleSection("caseproof-review-handoff");
        return;
      }
      setActiveModulePhase("review");
      openTrialModuleSection("caseproof-trial-readout");
      return;
    }
    startSyntheticTrialEvaluationRun();
  };
  const openTrialEvaluationFromReadiness = () => {
    advanceSyntheticTrialEvaluationRun("readiness_questions");
    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-trial-evaluation");
  };
  const openTrialScorecardFromEvaluation = () => {
    advanceSyntheticTrialEvaluationRun("trial_evaluation");
    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-trial-scorecard");
  };
  const openTrialWorksheetFromScorecard = () => {
    advanceSyntheticTrialEvaluationRun("evaluation_scorecard");
    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-trial-worksheet");
  };
  const openSelfReviewFromWorksheet = () => {
    advanceSyntheticTrialEvaluationRun("review_worksheet");
    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-self-review");
  };
  const openReviewHandoffFromSelfReview = () => {
    advanceSyntheticTrialEvaluationRun("self_guided_review");
    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-review-handoff");
  };
  const openTrialReadoutFromReviewHandoff = async () => {
    const saveEvaluationReceipt =
      trialWorkspaceClient?.saveCaseProofSyntheticTrialEvaluationReceipt;
    const loadReportBack = trialWorkspaceClient?.getCaseProofSyntheticTrialReportBack;
    const evaluationRunAtFinalStep =
      currentSyntheticTrialEvaluationRun?.status === "in_progress" &&
      currentSyntheticTrialEvaluationRun.activeStep.id === "review_to_readout_handoff";
    if (!evaluationRunAtFinalStep) {
      setActiveModulePhase("review");
      openTrialModuleSection("caseproof-trial-readout");
      return;
    }
    if (
      syntheticTrialEvaluationReceiptBusy ||
      trialWorkspaceRuntimeBusy ||
      currentReportBackRuntime.status !== "ready" ||
      !syntheticTrialEvaluationRunScope
    ) {
      return;
    }

    if (canManageTrialWorkspace && !syntheticTrialEvaluationRecorded) {
      if (!saveEvaluationReceipt || !loadReportBack) {
        setSyntheticTrialEvaluationReceiptFeedback(
          "The synthetic evaluation receipt service is unavailable. The evaluation remains at this final step, and no approval or runtime state changed."
        );
        return;
      }
      const operationClient = trialWorkspaceClient;
      const operationActorKey = trialWorkspaceActorKey;
      const expectedReportBack = currentReportBackRuntime.reportBack;
      const expectedWorkspaceId = expectedReportBack.workspaceId;
      const operationGeneration = ++syntheticTrialEvaluationReceiptGenerationRef.current;
      const operationIsCurrent = () =>
        syntheticTrialEvaluationReceiptGenerationRef.current === operationGeneration &&
        isCurrentReportBackOperation(
          operationClient,
          operationActorKey,
          expectedWorkspaceId
        );
      setSyntheticTrialEvaluationReceiptBusy(true);
      setSyntheticTrialEvaluationReceiptFeedback(null);
      try {
        const receipt = await saveEvaluationReceipt(expectedReportBack);
        if (
          !operationIsCurrent() ||
          receipt.workspaceId !== expectedWorkspaceId ||
          receipt.sourceReportBackRevision !== expectedReportBack.revision
        ) {
          return;
        }
        setTrialWorkspaceSnapshotRuntime((current) =>
          current.status === "ready" &&
          current.snapshot.workspace.workspaceId === receipt.workspaceId
            ? {
                status: "ready",
                snapshot: { ...current.snapshot, evaluationReceipt: receipt }
              }
            : current
        );
        setSyntheticTrialEvaluationReceiptFeedback(SYNTHETIC_TRIAL_EVALUATION_RECEIPT_BOUNDARY);
      } catch {
        if (!operationIsCurrent()) {
          return;
        }
        try {
          const refreshed = await loadReportBack();
          if (
            !operationIsCurrent() ||
            !refreshed.available ||
            !refreshed.reportBack ||
            refreshed.reportBack.workspaceId !== expectedWorkspaceId ||
            !deriveCaseProofSyntheticTrialReportBackReadout(
              refreshed.reportBack,
              expectedWorkspaceId
            )
          ) {
            throw new Error("Report-back refresh failed");
          }
          const refreshedReportBack = refreshed.reportBack;
          setReportBackRuntime({ status: "ready", reportBack: refreshedReportBack });
          setReportBackDraft({
            client: operationClient,
            actorKey: operationActorKey,
            workspaceId: expectedWorkspaceId,
            choices: {
              workflowClarity: refreshedReportBack.workflowClarity,
              packetEvidenceClarity: refreshedReportBack.packetEvidenceClarity,
              missingInformationClarity: refreshedReportBack.missingInformationClarity,
              routeOwnerClarity: refreshedReportBack.routeOwnerClarity,
              trialReadoutClarity: refreshedReportBack.trialReadoutClarity
            }
          });

          const loadSnapshot = operationClient.getCaseProofSyntheticTrialWorkspaceSnapshot;
          if (loadSnapshot) {
            const snapshotResult = await loadSnapshot();
            if (!operationIsCurrent()) {
              return;
            }
            if (
              snapshotResult.available &&
              snapshotResult.snapshot?.workspace.workspaceId === expectedWorkspaceId
            ) {
              setTrialWorkspaceSnapshotRuntime({
                status: "ready",
                snapshot: snapshotResult.snapshot
              });
              const recoveredReceipt = snapshotResult.snapshot.evaluationReceipt;
              if (
                recoveredReceipt?.workspaceId === expectedWorkspaceId &&
                recoveredReceipt.sourceReportBackRevision === refreshedReportBack.revision
              ) {
                setSyntheticTrialEvaluationReceiptFeedback(
                  SYNTHETIC_TRIAL_EVALUATION_RECEIPT_BOUNDARY
                );
                advanceSyntheticTrialEvaluationRun("review_to_readout_handoff");
                setActiveModulePhase("review");
                openTrialModuleSection("caseproof-trial-readout");
                return;
              }
            }
          }
          setSyntheticTrialEvaluationReceiptFeedback(
            "The synthetic evaluation receipt was not recorded. Backend truth was refreshed; resume from the current fixed feedback before retrying. No approval or runtime state changed."
          );
        } catch {
          if (operationIsCurrent()) {
            setSyntheticTrialEvaluationReceiptFeedback(
              "The synthetic evaluation receipt could not be recorded and backend truth could not be refreshed. No approval or runtime state changed; reload before retrying."
            );
          }
        }
        return;
      } finally {
        if (operationIsCurrent()) {
          setSyntheticTrialEvaluationReceiptBusy(false);
        }
      }
    } else if (!canManageTrialWorkspace) {
      setSyntheticTrialEvaluationReceiptFeedback(
        "View-only evaluation reached the readout in this browser. No durable evaluation receipt was recorded."
      );
    }

    advanceSyntheticTrialEvaluationRun("review_to_readout_handoff");
    setActiveModulePhase("review");
    openTrialModuleSection("caseproof-trial-readout");
  };
  const openReadoutDecisionBriefFromReadout = () => {
    setActiveModulePhase("review");
    openModuleSection("caseproof-decision-bridge");
  };
  const openTrialDecisionFromDecisionBrief = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-trial-decision");
  };
  const openStagingScopeFromTrialDecision = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-staging-scope");
  };
  const openStagingReadinessFromScope = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-staging-readiness");
  };
  const openStagingDemoReadinessFromStagingReadiness = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-demo-readiness");
  };
  const startSyntheticStagingRehearsal = () => {
    if (!syntheticStagingRehearsalEnabled || !syntheticStagingRehearsalScope) {
      return;
    }

    setSyntheticStagingRehearsal(createCaseProofSyntheticStagingRehearsal(syntheticStagingRehearsalScope));
    setActiveModulePhase("staging");
    openModuleSection("caseproof-demo-readiness");
  };
  const setSyntheticStagingRehearsalCheckpointCompletion = (
    checkpointId: (typeof CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS)[number]["id"],
    completed: boolean
  ) => {
    if (!currentSyntheticStagingRehearsal || !syntheticStagingRehearsalEnabled) {
      return;
    }

    setSyntheticStagingRehearsal(
      setCaseProofSyntheticStagingRehearsalCheckpointCompletion(
        currentSyntheticStagingRehearsal,
        checkpointId,
        completed
      )
    );
  };
  const resetSyntheticStagingRehearsal = () => {
    setSyntheticStagingRehearsal(null);
  };
  const openStagingDemoReviewFromDemoReadiness = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-demo-review");
  };
  const openProductionPilotPathFromDemoReview = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-pilot-path");
  };
  const openPilotEvidenceFromPilotPath = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-pilot-evidence");
  };
  const openPilotGateReviewFromEvidence = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-pilot-gate");
  };
  const openPilotGateNextActionFromGateReview = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-pilot-next");
  };
  const openTrialOutcomeFromPilotNext = () => {
    setActiveModulePhase("review");
    openModuleSection("caseproof-trial-outcome");
  };
  const openTrialSetupHandoffFromOutcome = () => {
    setActiveModulePhase("start");
    openModuleSection("caseproof-trial-setup-handoff");
  };
  const openControlledStagingPrerequisitesFromSetupHandoff = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-controlled-staging-prerequisites");
  };
  const openStagingPilotReviewFromPrerequisites = () => {
    setActiveModulePhase("staging");
    openModuleSection("caseproof-staging-pilot-review");
  };
  const openGatesFromStagingPilotReview = () => {
    setActiveModulePhase("status");
    openModuleSection("caseproof-gates");
  };
  const openNextSafeActionFromGates = () => {
    setActiveModulePhase("status");
    openModuleSection("caseproof-next-safe-action");
  };
  const openWorkflowBoundariesFromGates = () => {
    setActiveModulePhase("status");
    openModuleSection("caseproof-workflow-boundaries");
  };
  const openDemoFromEntryCue = () => {
    if (!syntheticWorkbenchReady) {
      return;
    }
    openTrialWorkbench();
    if (guidedReviewActive) {
      guidedReviewHeadingRef.current?.focus({ preventScroll: true });
      guidedReviewHeadingRef.current?.scrollIntoView?.({
        behavior: "smooth",
        block: "center"
      });
      return;
    }
    if (savedTrialWorkspaceDraft) {
      restoreSavedTrialWorkspaceDraft(true);
      return;
    }
    if (trialWorkspaceDraftMatchesSelection) {
      beginGuidedReview();
      return;
    }
    startSelectedGuidedReview();
  };
  const isCurrentTrialWorkspaceOperation = (
    client: CaseProofTrialWorkspaceClient,
    actorKey: string | null
  ) =>
    trialWorkspaceClientRef.current === client &&
    trialWorkspaceActorKeyRef.current === actorKey;
  const isCurrentOnboardingProgressOperation = (
    client: CaseProofTrialWorkspaceClient,
    actorKey: string | null,
    workspaceId: string
  ) =>
    isCurrentTrialWorkspaceOperation(client, actorKey) &&
    onboardingWorkspaceIdRef.current === workspaceId;
  const isCurrentReportBackOperation = (
    client: CaseProofTrialWorkspaceClient,
    actorKey: string | null,
    workspaceId: string
  ) => isCurrentOnboardingProgressOperation(client, actorKey, workspaceId);
  const isCurrentTrialReviewProgressOperation = (
    client: CaseProofTrialWorkspaceClient,
    actorKey: string | null,
    workspaceId: string,
    summaryId: string,
    packetLabel: string
  ) =>
    isCurrentTrialWorkspaceOperation(client, actorKey) &&
    onboardingWorkspaceIdRef.current === workspaceId &&
    selectedSyntheticPacketLabelRef.current === packetLabel &&
    selectedReviewSummaryIdRef.current === summaryId;
  const isCurrentTrialHandoffRehearsalOperation = (
    client: CaseProofTrialWorkspaceClient,
    actorKey: string | null,
    workspaceId: string,
    summaryId: string,
    packetLabel: string
  ) =>
    isCurrentTrialWorkspaceOperation(client, actorKey) &&
    onboardingWorkspaceIdRef.current === workspaceId &&
    selectedSyntheticPacketLabelRef.current === packetLabel &&
    selectedHandoffSummaryIdRef.current === summaryId;
  const isCurrentInvitePreviewOperation = (
    client: CaseProofTrialWorkspaceClient,
    actorKey: string | null,
    workspaceId: string,
    packetLabel: string,
    generation: number
  ) =>
    syntheticInvitePreviewGenerationRef.current === generation &&
    canManageTrialWorkspaceRef.current &&
    isCurrentTrialWorkspaceOperation(client, actorKey) &&
    onboardingWorkspaceIdRef.current === workspaceId &&
    selectedSyntheticPacketLabelRef.current === packetLabel;
  const isCurrentOwnerInvitationOperation = (
    client: CaseProofTrialWorkspaceClient,
    actorKey: string | null,
    workspaceId: string,
    generation: number
  ) =>
    ownerInvitationGenerationRef.current === generation &&
    activeTrialWorkspaceStateVerifiedRef.current &&
    canManageTrialWorkspaceRef.current &&
    isCurrentTrialWorkspaceOperation(client, actorKey) &&
    onboardingWorkspaceIdRef.current === workspaceId;
  const isCurrentJoinClaimOperation = (
    client: CaseProofTrialWorkspaceClient,
    actorKey: string | null,
    generation: number
  ) =>
    joinClaimGenerationRef.current === generation &&
    canManageTrialWorkspaceRef.current &&
    isCurrentTrialWorkspaceOperation(client, actorKey) &&
    onboardingWorkspaceIdRef.current === null;
  const openInternalInvitePreview = () => {
    setActiveModulePhase("start");
    openModuleSection("caseproof-lab-invite");
  };
  const prepareInternalInvitePreview = async () => {
    const loadInvitePreview = trialWorkspaceClient?.getCaseProofSyntheticTrialInvitePreview;
    if (
      !trialWorkspaceClient ||
      !loadInvitePreview ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      syntheticInvitePreviewBusy ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      !syntheticWorkbenchReady ||
      !selectedManualLabRoute
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedWorkspaceId = currentTrialWorkspaceRuntime.workspace.workspaceId;
    const expectedPacket = selectedSyntheticPacketPresentation;
    const operationGeneration = syntheticInvitePreviewGenerationRef.current + 1;
    syntheticInvitePreviewGenerationRef.current = operationGeneration;
    setSyntheticInvitePreviewBusy(true);
    setSyntheticInvitePreviewFeedback(null);
    try {
      const result = await loadInvitePreview();
      if (
        !isCurrentInvitePreviewOperation(
          operationClient,
          operationActorKey,
          expectedWorkspaceId,
          expectedPacket.packetLabel,
          operationGeneration
        )
      ) {
        return;
      }
      if (!result.available || !result.preview || !result.workspaceId) {
        setSyntheticInvitePreview(null);
        setSyntheticInvitePreviewFeedback(
          "Internal invite simulation is unavailable in this environment. No invite record was created."
        );
        return;
      }
      if (result.workspaceId !== expectedWorkspaceId) {
        setSyntheticInvitePreview(null);
        setSyntheticInvitePreviewFeedback(
          "The active synthetic workspace changed before preview verification completed. Refresh the workspace before trying again."
        );
        return;
      }
      setSyntheticInvitePreview(
        createSyntheticCaseProofTrialInvitePreview(
          result.preview,
          result.workspaceId,
          expectedPacket,
          selectedManualLabRoute.displayName
        )
      );
      setSyntheticInvitePreviewFeedback(
        "Internal synthetic invite preview prepared for owner review. Nothing was created, provisioned, or sent."
      );
      setFocusInvitePreviewAfterPrepare(true);
    } catch {
      if (
        isCurrentInvitePreviewOperation(
          operationClient,
          operationActorKey,
          expectedWorkspaceId,
          expectedPacket.packetLabel,
          operationGeneration
        )
      ) {
        setSyntheticInvitePreview(null);
        setSyntheticInvitePreviewFeedback(
          "Internal invite preview could not be verified against the active workspace. No session review was recorded."
        );
      }
    } finally {
      if (
        isCurrentInvitePreviewOperation(
          operationClient,
          operationActorKey,
          expectedWorkspaceId,
          expectedPacket.packetLabel,
          operationGeneration
        )
      ) {
        setSyntheticInvitePreviewBusy(false);
      }
    }
  };
  const markInternalInvitePreviewReviewed = () => {
    if (
      !currentSyntheticInvitePreview ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      syntheticInvitePreviewBusy
    ) {
      return;
    }
    setSyntheticInvitePreview(
      markSyntheticCaseProofTrialInvitePreviewReviewed(currentSyntheticInvitePreview)
    );
    setSyntheticInvitePreviewFeedback(
      "Preview reviewed for this browser session. This is not approval, authorization, provisioning, or delivery."
    );
    setFocusInvitePreviewStatusAfterReview(true);
  };
  const resetInternalInvitePreview = () => {
    if (
      !currentSyntheticInvitePreview ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      syntheticInvitePreviewBusy
    ) {
      return;
    }
    setSyntheticInvitePreview(null);
    setSyntheticInvitePreviewFeedback(
      "Internal owner review reset. No backend claim code, public link, delivery, or recipient state existed."
    );
    setFocusInvitePreviewPrepareAfterReset(true);
  };
  const createInternalClaimCode = async () => {
    const createInvitation = trialWorkspaceClient?.createCaseProofSyntheticTrialInvitation;
    if (
      !trialWorkspaceClient ||
      !createInvitation ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      trialInvitationBusy ||
      syntheticInvitePreviewBusy ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      currentTrialInvitationRuntime.status !== "ready" ||
      currentTrialInvitation !== null ||
      !currentSyntheticInvitePreview ||
      currentSyntheticInvitePreview.phase !== "reviewed"
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedWorkspaceId = currentTrialWorkspaceRuntime.workspace.workspaceId;
    const operationGeneration = ownerInvitationGenerationRef.current;
    setTrialInvitationBusy(true);
    setTrialInvitationFeedback(null);
    setClaimCodeCopyFeedback(null);
    try {
      const result = await createInvitation(expectedWorkspaceId);
      if (!isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        return;
      }
      if (result.invitation.workspaceId !== expectedWorkspaceId || result.invitation.status !== "pending") {
        throw new Error("Mismatched synthetic trial invitation");
      }
      participantReportBackGenerationRef.current += 1;
      setTrialInvitationRuntime({
        status: "ready",
        invitation: result.invitation,
        scopeKey: ownerInvitationScopeKey
      });
      setCreatedInvitationClaimCode({
        invitationId: result.invitation.invitationId,
        claimCode: result.claimCode
      });
      setParticipantReportBackRuntime({
        status: "ready",
        participantReportBack: {
          workspaceId: expectedWorkspaceId,
          participantStatus: "claim_pending",
          stage: "ready_for_tester",
          reportBack: null,
          evaluationReceipt: null,
          observation: null
        },
        scopeKey: ownerInvitationScopeKey
      });
      setTrialInvitationFeedback(
        "One-time internal claim code created. Copy the tester handoff now; a reload keeps only the pending status."
      );
    } catch {
      if (!isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        return;
      }
      setCreatedInvitationClaimCode(null);
      setClaimCodeCopyFeedback(null);
      setTrialInvitationFeedback(
        "Internal claim code could not be created for the active workspace. No code or participant state was changed."
      );
    } finally {
      if (isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        setTrialInvitationBusy(false);
      }
    }
  };
  const revokeInternalClaimCode = async () => {
    const revokeInvitation = trialWorkspaceClient?.revokeCaseProofSyntheticTrialInvitation;
    if (
      !trialWorkspaceClient ||
      !revokeInvitation ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      trialInvitationBusy ||
      currentTrialInvitationRuntime.status !== "ready" ||
      !currentTrialInvitation ||
      currentTrialInvitation.status !== "pending"
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedWorkspaceId = currentTrialWorkspaceRuntime.status === "ready" ? currentTrialWorkspaceRuntime.workspace.workspaceId : null;
    if (!expectedWorkspaceId) {
      return;
    }
    const expectedInvitationId = currentTrialInvitation.invitationId;
    const operationGeneration = ownerInvitationGenerationRef.current;
    setTrialInvitationBusy(true);
    setTrialInvitationFeedback(null);
    setClaimCodeCopyFeedback(null);
    try {
      await revokeInvitation(expectedInvitationId);
      if (!isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        return;
      }
      participantReportBackGenerationRef.current += 1;
      setTrialInvitationRuntime({
        status: "ready",
        invitation: null,
        scopeKey: ownerInvitationScopeKey
      });
      setCreatedInvitationClaimCode(null);
      setParticipantReportBackRuntime({
        status: "ready",
        participantReportBack: {
          workspaceId: expectedWorkspaceId,
          participantStatus: "not_invited",
          stage: "not_prepared",
          reportBack: null,
          evaluationReceipt: null,
          observation: null
        },
        scopeKey: ownerInvitationScopeKey
      });
      setTrialInvitationFeedback(
        "Pending internal claim code revoked. Review remains local to this session, and a new code can be created."
      );
    } catch {
      if (!isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        return;
      }
      setTrialInvitationFeedback(
        "Pending internal claim code could not be revoked. Invitation state was left unchanged."
      );
    } finally {
      if (isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        setTrialInvitationBusy(false);
      }
    }
  };
  const replaceHiddenInternalClaimCode = async () => {
    const replaceInvitation = trialWorkspaceClient?.replaceCaseProofSyntheticTrialInvitation;
    if (
      !trialWorkspaceClient ||
      !replaceInvitation ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      trialInvitationBusy ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      currentTrialInvitationRuntime.status !== "ready" ||
      !currentTrialInvitation ||
      currentTrialInvitation.status !== "pending" ||
      currentCreatedInvitationClaimCode !== null
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedWorkspaceId = currentTrialWorkspaceRuntime.workspace.workspaceId;
    const expectedInvitationId = currentTrialInvitation.invitationId;
    const operationGeneration = ownerInvitationGenerationRef.current;
    setTrialInvitationBusy(true);
    setTrialInvitationFeedback(
      "Replacing the hidden pending code. The current code stays active unless the replacement succeeds."
    );
    setClaimCodeCopyFeedback(null);
    try {
      const result = await replaceInvitation(expectedInvitationId);
      if (!isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        return;
      }
      if (result.invitation.workspaceId !== expectedWorkspaceId || result.invitation.status !== "pending") {
        throw new Error("Mismatched replacement synthetic trial invitation");
      }
      participantReportBackGenerationRef.current += 1;
      setTrialInvitationRuntime({
        status: "ready",
        invitation: result.invitation,
        scopeKey: ownerInvitationScopeKey
      });
      setCreatedInvitationClaimCode({
        invitationId: result.invitation.invitationId,
        claimCode: result.claimCode
      });
      setParticipantReportBackRuntime({
        status: "ready",
        participantReportBack: {
          workspaceId: expectedWorkspaceId,
          participantStatus: "claim_pending",
          stage: "ready_for_tester",
          reportBack: null,
          evaluationReceipt: null,
          observation: null
        },
        scopeKey: ownerInvitationScopeKey
      });
      setTrialInvitationFeedback(
        "Replacement internal claim code created. The previous code was revoked only when this replacement succeeded."
      );
    } catch {
      if (!isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        return;
      }
      setClaimCodeCopyFeedback(null);
      setTrialInvitationFeedback(
        "The hidden code could not be replaced. The previous pending code remains active while authoritative status is refreshed."
      );
      setOwnerHandoffRefreshCount((current) => current + 1);
    } finally {
      if (isCurrentOwnerInvitationOperation(operationClient, operationActorKey, expectedWorkspaceId, operationGeneration)) {
        setTrialInvitationBusy(false);
      }
    }
  };
  const copyInternalClaimText = async (value: string, successMessage: string) => {
    let timeoutId: number | undefined;
    setClaimCodeCopyFeedback("Copy requested. Waiting for browser clipboard access.");
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard unavailable");
      }
      await Promise.race([
        navigator.clipboard.writeText(value),
        new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => reject(new Error("clipboard timed out")), 2_000);
        })
      ]);
      setClaimCodeCopyFeedback(successMessage);
    } catch {
      setClaimCodeCopyFeedback(
        'Copy unavailable. Manually share /caseproof/internal-test, a distinct operator test user, "Join with code", the visible one-time code, and synthetic data only.'
      );
    } finally {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    }
  };
  const copyInternalTesterHandoff = async () => {
    if (!currentCreatedInvitationClaimCode) {
      return;
    }
    await copyInternalClaimText(
      [
        "CaseProof Internal Synthetic Test",
        "Open /caseproof/internal-test on this CaseProof site in a separate browser or device.",
        "Sign in as a distinct operator test user.",
        'Choose "Join with code".',
        `One-time code: ${currentCreatedInvitationClaimCode.claimCode}`,
        "Use synthetic data only. Do not enter patient information."
      ].join("\n"),
      "Tester handoff copied."
    );
  };
  const toggleObservationFrictionCategory = (
    category: CaseProofSyntheticTrialObservationFrictionCategory
  ) => {
    if (participantObservation || observationBusy) {
      return;
    }
    setObservationFrictionCategories((current) =>
      current.includes(category)
        ? current.filter((value) => value !== category)
        : CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter(
            (value) => current.includes(value) || value === category
          )
    );
  };
  const inheritedFacilitatedSessionContext =
    currentFollowUpRetest?.facilitatedSessionContext ?? null;
  const effectiveFacilitatedSessionContext =
    inheritedFacilitatedSessionContext === "not_recorded"
      ? null
      : inheritedFacilitatedSessionContext ?? facilitatedSessionContext;
  const saveInternalObservation = async () => {
    const saveObservation = trialWorkspaceClient?.saveCaseProofSyntheticTrialObservation;
    if (
      !saveObservation ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      observationBusy ||
      effectiveFacilitatedSessionContext === null ||
      !observationConditionsConfirmed ||
      currentParticipantReportBackRuntime.status !== "ready" ||
      currentParticipantReportBackRuntime.participantReportBack.stage !== "readout" ||
      currentParticipantReportBackRuntime.participantReportBack.reportBack === null ||
      currentParticipantReportBackRuntime.participantReportBack.evaluationReceipt === null ||
      currentParticipantReportBackRuntime.participantReportBack.observation !== null
    ) {
      return;
    }
    const expectedScopeKey = ownerInvitationScopeKey;
    const expectedReportBack = currentParticipantReportBackRuntime.participantReportBack.reportBack;
    setObservationBusy(true);
    setObservationFeedback(null);
    try {
      const saved = await saveObservation(
        observationFrictionCategories,
        effectiveFacilitatedSessionContext,
        expectedReportBack
      );
      if (
        ownerInvitationScopeKeyRef.current !== expectedScopeKey ||
        saved.workspaceId !== expectedReportBack.workspaceId ||
        saved.sourceReportBackRevision !== expectedReportBack.revision
      ) {
        return;
      }
      setParticipantReportBackRuntime((current) =>
        current.status === "ready" && current.scopeKey === expectedScopeKey
          ? {
              ...current,
              participantReportBack: {
                ...current.participantReportBack,
                observation: saved
              }
            }
          : current
      );
      setObservationFeedback(
        "Internal observation recorded. It is synthetic-only and does not prove independent identity, outside-lab validation, approval, production readiness, or PHI authority."
      );
    } catch {
      if (ownerInvitationScopeKeyRef.current === expectedScopeKey) {
        setObservationFeedback(
          "The observation was not recorded. Refresh participant status before retrying; no validation or approval state changed."
        );
      }
    } finally {
      if (ownerInvitationScopeKeyRef.current === expectedScopeKey) {
        setObservationBusy(false);
      }
    }
  };
  const prepareFollowUpRetest = async () => {
    const prepareRetest =
      trialWorkspaceClient?.prepareCaseProofSyntheticTrialFollowUpRetest;
    if (
      !prepareRetest ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      !followUpRetestStateVerified ||
      currentFollowUpRetest !== null ||
      followUpRetestBusy ||
      currentParticipantReportBackRuntime.status !== "ready" ||
      currentParticipantReportBackRuntime.participantReportBack.stage !== "readout" ||
      currentParticipantReportBackRuntime.participantReportBack.reportBack === null ||
      participantObservation === null ||
      participantObservation.frictionCategories.length === 0
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedScopeKey = ownerInvitationScopeKey;
    const expectedReportBack =
      currentParticipantReportBackRuntime.participantReportBack.reportBack;
    setFollowUpRetestBusy(true);
    setFollowUpRetestFeedback(null);
    try {
      const prepared = await prepareRetest(expectedReportBack);
      if (
        !isCurrentTrialWorkspaceOperation(operationClient, operationActorKey) ||
        ownerInvitationScopeKeyRef.current !== expectedScopeKey ||
        prepared.workspaceId !== expectedReportBack.workspaceId ||
        prepared.sourceReportBackRevision !== expectedReportBack.revision
      ) {
        return;
      }
      setFollowUpRetestRuntime({
        status: "ready",
        followUpRetest: prepared,
        scopeKey: followUpRetestScopeKey
      });
      setParticipantReportBackRuntime((current) =>
        current.status === "ready" && current.scopeKey === expectedScopeKey
          ? {
              ...current,
              participantReportBack: {
                workspaceId: prepared.workspaceId,
                participantStatus: "joined",
                stage: "joined",
                reportBack: null,
                evaluationReceipt: null,
                observation: null
              }
            }
          : current
      );
      setObservationFrictionCategories([]);
      setObservationConditionsConfirmed(false);
      setObservationFeedback(null);
      setSyntheticTrialEvaluationRun(null);
      setTrialFollowUpRecovery(null);
      setReportBackDraft(null);
      setActiveModulePhase("start");
      openTrialModuleSection("caseproof-getting-started");
      setFollowUpRetestFeedback(
        "Follow-up retest prepared. The accepted tester remains joined and starts again at Setup; prior fixed friction is retained only for the bounded comparison."
      );
      setParticipantReportBackFeedback(
        "Follow-up retest prepared. Attempt 2 of 2 is waiting for the joined tester to repeat Setup through Readout."
      );
      setTrialStateRefreshCount((count) => count + 1);
      setOwnerHandoffRefreshCount((count) => count + 1);
      try {
        await onRefreshReadiness?.({ preserveAuthorization: true });
      } catch {
        // The retest is committed; the actor-scoped reads will retry independently.
      }
    } catch {
      if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        setFollowUpRetestFeedback(
          "The follow-up retest was not prepared. Refresh the completed readout before retrying; the current synthetic result remains unchanged."
        );
        setTrialStateRefreshCount((count) => count + 1);
        setOwnerHandoffRefreshCount((count) => count + 1);
      }
    } finally {
      if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        setFollowUpRetestBusy(false);
      }
    }
  };
  const refreshOwnerHandoff = () => {
    if (
      activeTrialWorkspaceMembershipRole !== "owner" ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      !activeTrialWorkspaceStateVerified ||
      trialInvitationBusy ||
      currentParticipantReportBackRuntime.status === "loading"
    ) {
      return;
    }
    participantReportBackGenerationRef.current += 1;
    setParticipantReportBackFeedback("Refreshing participant status and bounded report-back.");
    setOwnerHandoffRefreshCount((current) => current + 1);
  };
  const joinSyntheticTrialWithClaimCode = async () => {
    const acceptInvitation = trialWorkspaceClient?.acceptCaseProofSyntheticTrialInvitation;
    if (
      !trialWorkspaceClient ||
      !acceptInvitation ||
      !canManageTrialWorkspace ||
      trialWorkspaceLifecycleBusy ||
      currentTrialWorkspaceRuntime.status !== "empty"
    ) {
      return;
    }

    const normalizedClaimCode = normalizeSyntheticCaseProofTrialClaimCode(joinClaimCodeInput);
    if (!normalizedClaimCode) {
      setJoinClaimFeedback(
        "Enter a valid internal synthetic trial code: CPTRIAL- followed by 24 uppercase letters or digits 2-9."
      );
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const operationGeneration = joinClaimGenerationRef.current;
    setJoinClaimBusy(true);
    setJoinClaimFeedback(null);
    try {
      const accepted = await acceptInvitation(normalizedClaimCode);
      if (!isCurrentJoinClaimOperation(operationClient, operationActorKey, operationGeneration)) {
        return;
      }
      if (!accepted.available || !accepted.workspace) {
        setJoinClaimFeedback(
          "That synthetic trial code is invalid, expired, already used, or unavailable here. Workspace state was not changed."
        );
        return;
      }
      if (accepted.workspace.membershipRole !== "operator") {
        throw new Error("Mismatched claimed workspace");
      }
      setTrialWorkspaceRuntime({ status: "ready", workspace: accepted.workspace });
      setTrialWorkspaceRuntimeFeedback(
        "Synthetic trial workspace joined with operator access. No public link, delivery channel, or identity data was created."
      );
      setJoinClaimCodeInput("");
      setJoinClaimFeedback(
        internalSyntheticTestMode
          ? "Synthetic trial code accepted. Inspect the first setup surface next."
          : "Synthetic trial code accepted. Continue in Getting Started for this workspace."
      );
      setActiveModulePhase("start");
      if (!internalSyntheticTestMode) {
        openTrialModuleSection("caseproof-getting-started");
      }
      try {
        await onRefreshReadiness?.({ preserveAuthorization: true });
      } catch {
        // The claim is already committed; readiness refresh is best-effort only.
      }
    } catch {
      if (isCurrentJoinClaimOperation(operationClient, operationActorKey, operationGeneration)) {
        setJoinClaimFeedback(
          "Claim code could not be accepted for the active session. Workspace state was not changed."
        );
      }
    } finally {
      if (isCurrentJoinClaimOperation(operationClient, operationActorKey, operationGeneration)) {
        setJoinClaimBusy(false);
      }
    }
  };
  const createSyntheticTrialWorkspace = async () => {
    if (
      !trialWorkspaceClient ||
      !canManageTrialWorkspace ||
      !trialWorkspaceRuntimeMatchesCurrentScope ||
      trialWorkspaceLifecycleBusy
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    setTrialWorkspaceRuntimeBusy(true);
    setTrialWorkspaceRuntimeFeedback(null);
    try {
      const result = await operationClient.createCaseProofSyntheticTrialWorkspace();
      if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        return;
      }
      setTrialWorkspaceRuntime({ status: "ready", workspace: result.workspace });
      setTrialWorkspaceRuntimeFeedback(
        result.created
          ? "Synthetic workspace, three read-only case summaries, and one manual-review lab preview created for this signed-in user. No clinic case, claim code, upload, routing decision, exchange, or send channel was created."
          : "Existing synthetic workspace restored for this signed-in user. No duplicate workspace was created."
      );
      setPendingRuntimeCreateDraft({
        client: operationClient,
        actorKey: operationActorKey,
        workspaceId: result.workspace.workspaceId
      });
      await onRefreshReadiness?.({ preserveAuthorization: true });
    } catch {
      if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        setPendingRuntimeCreateDraft(null);
        setTrialWorkspaceRuntimeFeedback("Synthetic workspace could not be created. No changes were made.");
      }
    } finally {
      if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        setTrialWorkspaceRuntimeBusy(false);
      }
    }
  };
  const continueSyntheticTrialWorkspace = () => {
    if (
      currentTrialWorkspaceRuntime.status !== "ready" ||
      !syntheticWorkbenchReady ||
      workspaceContinuation.disabled
    ) {
      return;
    }

    switch (workspaceContinuation.kind) {
      case "inspect_setup_step":
        setActiveModulePhase(workspaceContinuation.phase);
        openTrialModuleSection(workspaceContinuation.targetId);
        return;
      case "record_setup_step":
        void toggleOnboardingStep(workspaceContinuation.stepId);
        return;
      case "inspect_review_checkpoint":
        setActiveModulePhase(workspaceContinuation.phase);
        openTrialModuleSection(workspaceContinuation.targetId);
        return;
      case "record_review_checkpoint":
        void toggleReviewCheckpoint(workspaceContinuation.checkpointId);
        return;
      case "open_onboarding":
        if (
          currentFollowUpRetest &&
          syntheticTrialEvaluationCheckpointScope?.workspaceId === currentFollowUpRetest.workspaceId
        ) {
          clearCaseProofSyntheticTrialEvaluationRun(syntheticTrialEvaluationCheckpointScope, {
            enabled: syntheticTrialEvaluationPersistenceAllowed,
            storage: syntheticDraftStorage
          });
          clearCaseProofSyntheticTrialFollowUpRecovery(syntheticTrialEvaluationCheckpointScope, {
            enabled: syntheticTrialEvaluationPersistenceAllowed,
            storage: syntheticFollowUpRecoveryStorage
          });
          setSyntheticTrialEvaluationRun(null);
          setSyntheticTrialEvaluationRunPersistence(
            syntheticTrialEvaluationPersistenceAllowed ? { status: "empty" } : { status: "disabled" }
          );
          setTrialFollowUpRecovery(null);
        }
        setActiveModulePhase("start");
        openTrialModuleSection("caseproof-getting-started");
        return;
      case "continue_packet_review":
        continueWorkspacePacketReview();
        return;
      case "inspect_handoff_rehearsal":
        setActiveModulePhase(workspaceContinuation.phase);
        openTrialModuleSection(workspaceContinuation.targetId);
        return;
      case "record_handoff_rehearsal":
        if (syntheticTrialHandoffRehearsalQueue?.firstPendingDisplayOrder) {
          openTrialHandoffRehearsal(syntheticTrialHandoffRehearsalQueue.firstPendingDisplayOrder);
        }
        return;
      case "continue_handoff_rehearsal":
        if (syntheticTrialHandoffRehearsalQueue?.firstPendingDisplayOrder) {
          openTrialHandoffRehearsal(
            syntheticTrialHandoffRehearsalQueue.firstPendingDisplayOrder
          );
        }
        return;
      case "inspect_report_back_choice":
        setActiveModulePhase(workspaceContinuation.phase);
        openTrialModuleSection(workspaceContinuation.targetId);
        return;
      case "record_report_back_choice":
        setActiveModulePhase("review");
        openTrialModuleSection(reportBackChoiceFocusTarget(workspaceContinuation.choiceKey));
        return;
      case "open_report_back":
        openTrialReportBackFromReadout();
        return;
      case "open_follow_up":
        openTrialFollowUpWorkItem(workspaceContinuation.itemKey);
        return;
      case "start_evaluation":
        startSyntheticTrialEvaluationRun();
        return;
      case "resume_evaluation":
        if (
          currentSyntheticTrialEvaluationRun?.status === "complete" &&
          !syntheticTrialEvaluationRecorded &&
          canManageTrialWorkspace &&
          syntheticTrialEvaluationRunScope
        ) {
          const finalStepRun: CaseProofSyntheticTrialEvaluationRunState = {
            scope: syntheticTrialEvaluationRunScope,
            status: "in_progress",
            activeStepId: "review_to_readout_handoff"
          };
          setSyntheticTrialEvaluationRun(finalStepRun);
          persistSyntheticTrialEvaluationRun(finalStepRun, syntheticTrialEvaluationRunScope);
        }
        setActiveModulePhase("review");
        openTrialModuleSection(workspaceContinuation.targetId);
        return;
      case "open_readout":
        setActiveModulePhase("review");
        openTrialModuleSection("caseproof-trial-readout");
        return;
      default:
        return;
    }
  };
  const resetSyntheticTrialWorkspace = async () => {
    if (
      !trialWorkspaceClient ||
      !canManageOwnerTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      trialWorkspaceRuntimeBusy ||
      syntheticTrialEvaluationReceiptBusy
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedWorkspaceId = currentTrialWorkspaceRuntime.workspace.workspaceId;
    const evaluationCheckpointScope =
      syntheticTrialEvaluationCheckpointScope?.workspaceId === expectedWorkspaceId
        ? syntheticTrialEvaluationCheckpointScope
        : null;
    const followUpRecoveryScope =
      syntheticTrialEvaluationCheckpointScope?.workspaceId === expectedWorkspaceId
        ? syntheticTrialEvaluationCheckpointScope
        : null;
    syntheticTrialEvaluationReceiptGenerationRef.current += 1;
    setTrialWorkspaceRuntimeBusy(true);
    setTrialWorkspaceRuntimeFeedback(null);
    try {
      await operationClient.resetCaseProofSyntheticTrialWorkspace(expectedWorkspaceId);
      if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        return;
      }
      const evaluationCheckpointClearResult = evaluationCheckpointScope
        ? clearCaseProofSyntheticTrialEvaluationRun(evaluationCheckpointScope, {
            enabled: true,
            storage: syntheticDraftStorage
          })
        : ({ status: "empty" } as const);
      setSyntheticTrialEvaluationRun(null);
      setSyntheticTrialEvaluationRunPersistence(evaluationCheckpointClearResult);
      const followUpRecoveryClearResult = followUpRecoveryScope
        ? clearCaseProofSyntheticTrialFollowUpRecovery(followUpRecoveryScope, {
            enabled: syntheticTrialEvaluationPersistenceAllowed,
            storage: syntheticFollowUpRecoveryStorage
          })
        : ({ status: "empty" } as const);
      resetTrialWorkspaceFlow();
      setActiveTrialSectionTarget(null);
      setTrialWorkspaceRuntime({ status: "empty", workspace: null });
      setPendingRuntimeCreateDraft(null);
      setOnboardingProgressRuntime({ status: "no_workspace", progress: null });
      setOnboardingProgressFeedback(null);
      setTrialInvitationRuntime({ status: "no_workspace", invitation: null });
      setTrialInvitationFeedback(null);
      participantReportBackGenerationRef.current += 1;
      setParticipantReportBackRuntime({ status: "no_workspace", participantReportBack: null });
      setParticipantReportBackFeedback(null);
      setFollowUpRetestRuntime({ status: "no_workspace", followUpRetest: null });
      setFollowUpRetestFeedback(null);
      setCreatedInvitationClaimCode(null);
      setClaimCodeCopyFeedback(null);
      setTrialReviewProgressRuntime({ status: "no_workspace", workspaceId: null, progress: [] });
      setTrialReviewProgressFeedback(null);
      setTrialMissingInformationResolutionRuntime({
        status: "no_workspace",
        workspaceId: null,
        resolution: null
      });
      setTrialMissingInformationResolutionFeedback(null);
      setTrialHandoffRehearsalRuntime({ status: "no_workspace", workspaceId: null, rehearsals: [] });
      setTrialHandoffFollowUpDraft(null);
      setTrialHandoffRehearsalFeedback(null);
      setTrialFollowUpRecovery(null);
      setTrialFollowUpRecoveryFeedback(null);
      setTrialWorkspaceRuntimeFeedback(
        evaluationCheckpointClearResult.status === "unavailable" ||
          followUpRecoveryClearResult.status === "unavailable"
          ? "Backend synthetic workspace reset. Its demo account, memberships, and manual-review lab preview are inactive; browser storage was unavailable, so one or more local checkpoints could not be removed. Server workspace state remains authoritative."
          : "Backend synthetic workspace reset. Its demo account, memberships, and manual-review lab preview are inactive; the scoped evaluation checkpoint was cleared and any browser-local demo draft was left unchanged."
      );
      await onRefreshReadiness?.({ preserveAuthorization: true });
    } catch {
      if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        return;
      }
      try {
        const refreshed = await operationClient.getCaseProofSyntheticTrialWorkspace();
        if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          return;
        }
        if (!refreshed.available) {
          resetTrialWorkspaceFlow();
          setActiveTrialSectionTarget(null);
          setTrialWorkspaceRuntime({ status: "unavailable", workspace: null });
          setTrialReviewProgressRuntime({ status: "unavailable", workspaceId: null, progress: [] });
          setTrialMissingInformationResolutionRuntime({
            status: "unavailable",
            workspaceId: null,
            resolution: null
          });
          setTrialHandoffRehearsalRuntime({ status: "no_workspace", workspaceId: null, rehearsals: [] });
        } else {
          if (!refreshed.workspace) {
            resetTrialWorkspaceFlow();
            setActiveTrialSectionTarget(null);
            setFollowUpRetestRuntime({ status: "no_workspace", followUpRetest: null });
          }
          setTrialWorkspaceRuntime(
            refreshed.workspace
              ? { status: "ready", workspace: refreshed.workspace }
              : { status: "empty", workspace: null }
          );
          if (!refreshed.workspace) {
            setTrialReviewProgressRuntime({ status: "no_workspace", workspaceId: null, progress: [] });
            setTrialMissingInformationResolutionRuntime({
              status: "no_workspace",
              workspaceId: null,
              resolution: null
            });
            setTrialHandoffRehearsalRuntime({ status: "no_workspace", workspaceId: null, rehearsals: [] });
          }
        }
        setTrialWorkspaceRuntimeFeedback(
          "Reset response could not be applied. Backend workspace status was refreshed."
        );
      } catch {
        if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          setTrialWorkspaceRuntime({ status: "error", workspace: null });
          setTrialWorkspaceRuntimeFeedback(
            "Synthetic workspace could not be reset or refreshed. No further action is available."
          );
        }
      }
    } finally {
      if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        setTrialWorkspaceRuntimeBusy(false);
      }
    }
  };
  const toggleOnboardingStep = async (stepId: CaseProofSyntheticTrialOnboardingStepId) => {
    const saveProgress = trialWorkspaceClient?.saveCaseProofSyntheticTrialOnboardingProgress;
    const loadProgress = trialWorkspaceClient?.getCaseProofSyntheticTrialOnboardingProgress;
    if (
      !trialWorkspaceClient ||
      !canManageTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      onboardingProgressBusy ||
      trialHandoffRehearsalBusy ||
      reportBackBusy ||
      currentOnboardingProgressRuntime.status !== "ready" ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      !saveProgress ||
      !loadProgress
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedProgress = currentOnboardingProgressRuntime.progress;
    const expectedWorkspaceId = expectedProgress.workspaceId;
    if (expectedWorkspaceId !== currentTrialWorkspaceRuntime.workspace.workspaceId) {
      return;
    }
    const isRemovingStep = expectedProgress.completedStepIds.includes(stepId);
    if (
      !isRemovingStep &&
      setupInspectionRequired &&
      !canRecordCaseProofSyntheticTrialSetupStep(
        stepId,
        expectedProgress.completedStepIds,
        scopedSetupInspectedStepIds
      )
    ) {
      setOnboardingProgressFeedback(
        "Open the matching setup surface in this session before recording this step."
      );
      return;
    }
    const nextCompletedStepIds = CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.filter((id) =>
      id === stepId
        ? !expectedProgress.completedStepIds.includes(id)
        : expectedProgress.completedStepIds.includes(id)
    );
    setOnboardingProgressBusy(true);
    setOnboardingProgressFeedback(null);
    try {
      const saved = await saveProgress(
        nextCompletedStepIds,
        expectedProgress
      );
      if (!isCurrentOnboardingProgressOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        return;
      }
      if (saved.workspaceId !== expectedWorkspaceId) {
        throw new Error("Mismatched onboarding workspace");
      }
      setOnboardingProgressRuntime({ status: "ready", progress: saved });
      setOnboardingProgressFeedback("Onboarding completion was saved. This progress does not change readiness or approval.");
    } catch {
      if (!isCurrentOnboardingProgressOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        return;
      }
      try {
        const refreshedWorkspace = await operationClient.getCaseProofSyntheticTrialWorkspace();
        if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          return;
        }
        if (!refreshedWorkspace.available) {
          resetTrialWorkspaceFlow();
          setTrialWorkspaceRuntime({ status: "unavailable", workspace: null });
          setOnboardingProgressRuntime({ status: "unavailable", progress: null });
          setOnboardingProgressFeedback(
            "Backend workspace state was refreshed, but onboarding progress is unavailable in this environment."
          );
          return;
        }
        if (!refreshedWorkspace.workspace) {
          resetTrialWorkspaceFlow();
          setTrialWorkspaceRuntime({ status: "empty", workspace: null });
          setOnboardingProgressRuntime({ status: "no_workspace", progress: null });
          setOnboardingProgressFeedback(
            "Backend workspace state was refreshed. The previous workspace is no longer active, so the checklist change was not applied."
          );
          return;
        }

        setTrialWorkspaceRuntime({ status: "ready", workspace: refreshedWorkspace.workspace });
        const refreshed = await loadProgress();
        if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          return;
        }
        if (!refreshed.available) {
          setOnboardingProgressRuntime({ status: "unavailable", progress: null });
          setOnboardingProgressFeedback(
            "Backend workspace state was refreshed, but onboarding progress is unavailable in this environment."
          );
          return;
        }
        if (refreshed.progress?.workspaceId !== refreshedWorkspace.workspace.workspaceId) {
          setOnboardingProgressRuntime({ status: "error", progress: null });
          setOnboardingProgressFeedback(
            "Workspace state changed during recovery. Progress remains closed until backend state can be verified again."
          );
          return;
        }

        setOnboardingProgressRuntime({ status: "ready", progress: refreshed.progress });
        const requestedChangeSaved =
          refreshed.progress.completedStepIds.length === nextCompletedStepIds.length &&
          nextCompletedStepIds.every((id) => refreshed.progress!.completedStepIds.includes(id));
        setOnboardingProgressFeedback(
          requestedChangeSaved
            ? "Backend truth was refreshed. The requested checklist change is saved."
            : "Backend truth was restored. The requested checklist change was not recorded."
        );
      } catch {
        if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          setTrialWorkspaceRuntime({ status: "error", workspace: null });
          setOnboardingProgressRuntime({ status: "error", progress: null });
          setOnboardingProgressFeedback(
            "The checklist change could not be saved and backend state could not be restored. No local completion was recorded."
          );
        }
      }
    } finally {
      if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        setOnboardingProgressBusy(false);
      }
    }
  };
  const updateReportBackChoice = (
    key: keyof CaseProofSyntheticTrialReportBackChoices,
    value: CaseProofSyntheticTrialReportBackChoice
  ) => {
    if (
      reportBackControlsDisabled ||
      !trialWorkspaceClient ||
      currentReportBackRuntime.status !== "ready" ||
      (reportBackInspectionRequired &&
        !canChangeCaseProofSyntheticTrialReportBackChoice(key, scopedReportBackInspectedChoiceKeys))
    ) {
      return;
    }
    setReportBackDraft({
      client: trialWorkspaceClient,
      actorKey: trialWorkspaceActorKey,
      workspaceId: currentReportBackRuntime.reportBack.workspaceId,
      choices: { ...reportBackChoices, [key]: value }
    });
    setReportBackFeedback(null);
  };
  const saveReportBack = async () => {
    const save = trialWorkspaceClient?.saveCaseProofSyntheticTrialReportBack;
    const load = trialWorkspaceClient?.getCaseProofSyntheticTrialReportBack;
    if (
      !trialWorkspaceClient ||
      !canManageTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      !reportBackPrerequisitesMet ||
      onboardingProgressBusy ||
      trialReviewProgressBusy ||
      trialHandoffRehearsalBusy ||
      reportBackBusy ||
      currentReportBackRuntime.status !== "ready" ||
      !save ||
      !load ||
      (reportBackInspectionRequired &&
        !canSaveCaseProofSyntheticTrialReportBackChoices(
          {
            workflowClarity: currentReportBackRuntime.reportBack.workflowClarity,
            packetEvidenceClarity: currentReportBackRuntime.reportBack.packetEvidenceClarity,
            missingInformationClarity: currentReportBackRuntime.reportBack.missingInformationClarity,
            routeOwnerClarity: currentReportBackRuntime.reportBack.routeOwnerClarity,
            trialReadoutClarity: currentReportBackRuntime.reportBack.trialReadoutClarity
          },
          reportBackChoices,
          scopedReportBackInspectedChoiceKeys
        ))
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedReportBack = currentReportBackRuntime.reportBack;
    const expectedWorkspaceId = expectedReportBack.workspaceId;
    if (currentTrialWorkspaceRuntime.status !== "ready" || currentTrialWorkspaceRuntime.workspace.workspaceId !== expectedWorkspaceId) {
      return;
    }
    const recoveryItem =
      activeTrialFollowUpRecoveryItem &&
      trialFollowUpRecovery?.workspaceId === expectedWorkspaceId
        ? activeTrialFollowUpRecoveryItem
        : null;
    setReportBackBusy(true);
    setReportBackFeedback(null);
    try {
      const saved = await save(reportBackChoices, expectedReportBack);
      if (!isCurrentReportBackOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        return;
      }
      if (saved.workspaceId !== expectedWorkspaceId) {
        throw new Error("Mismatched report-back workspace");
      }
      if (!deriveCaseProofSyntheticTrialReportBackReadout(saved, expectedWorkspaceId)) {
        throw new Error("Malformed report-back state");
      }
      setReportBackRuntime({ status: "ready", reportBack: saved });
      setReportBackDraft({
        client: operationClient,
        actorKey: operationActorKey,
        workspaceId: saved.workspaceId,
        choices: {
          workflowClarity: saved.workflowClarity,
          packetEvidenceClarity: saved.packetEvidenceClarity,
          missingInformationClarity: saved.missingInformationClarity,
          routeOwnerClarity: saved.routeOwnerClarity,
          trialReadoutClarity: saved.trialReadoutClarity
        }
      });
      setReportBackFeedback(
        "Synthetic report-back choices were saved. This does not approve staging, routing, exchange, sending, AI, production, or PHI behavior."
      );
      if (recoveryItem && saved[recoveryItem.key] === "clear") {
        let recoveryClearUnavailable = false;
        if (syntheticTrialEvaluationCheckpointScope?.workspaceId === expectedWorkspaceId) {
          const cleared = clearCaseProofSyntheticTrialFollowUpRecovery(
            syntheticTrialEvaluationCheckpointScope,
            {
              enabled: syntheticTrialEvaluationPersistenceAllowed,
              storage: syntheticFollowUpRecoveryStorage
            }
          );
          recoveryClearUnavailable = cleared.status === "unavailable";
        }
        setTrialFollowUpRecovery(null);
        setTrialFollowUpRecoveryFeedback(
          recoveryClearUnavailable
            ? `${recoveryItem.label} resolved. Browser marker cleanup was unavailable, but the refreshed server worklist prevents stale restoration.`
            : `${recoveryItem.label} resolved. The server-loaded follow-up worklist was refreshed.`
        );
        setFocusReportBackSaveAfterPersistence(false);
        setActiveModulePhase("review");
        openTrialModuleSection("caseproof-trial-readout");
      } else {
        if (recoveryItem) {
          setTrialFollowUpRecoveryFeedback(
            `${recoveryItem.label} remains open in the server-loaded follow-up worklist.`
          );
        }
        setFocusReportBackSaveAfterPersistence(true);
      }
    } catch {
      if (!isCurrentReportBackOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        return;
      }
      try {
        const refreshedWorkspace = await operationClient.getCaseProofSyntheticTrialWorkspace();
        if (!isCurrentReportBackOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
          return;
        }
        if (!refreshedWorkspace.available) {
          setReportBackDraft(null);
          setReportBackRuntime({ status: "unavailable", reportBack: null });
          setReportBackFeedback("Backend workspace state was refreshed, but report-back persistence is unavailable.");
          return;
        }
        if (!refreshedWorkspace.workspace) {
          setReportBackDraft(null);
          setReportBackRuntime({ status: "no_workspace", reportBack: null });
          setReportBackFeedback("The previous workspace is no longer active, so the report-back change was not applied.");
          return;
        }
        setTrialWorkspaceRuntime({ status: "ready", workspace: refreshedWorkspace.workspace });
        const refreshed = await load();
        if (!isCurrentReportBackOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
          return;
        }
        if (
          !refreshed.available ||
          !refreshed.reportBack ||
          refreshed.reportBack.workspaceId !== refreshedWorkspace.workspace.workspaceId ||
          !deriveCaseProofSyntheticTrialReportBackReadout(
            refreshed.reportBack,
            refreshedWorkspace.workspace.workspaceId
          )
        ) {
          setReportBackDraft(null);
          setReportBackRuntime({ status: "error", reportBack: null });
          setReportBackFeedback("Backend state changed during recovery. Report-back saving remains closed until it can be verified.");
          return;
        }
        setReportBackRuntime({ status: "ready", reportBack: refreshed.reportBack });
        const refreshedChoices: CaseProofSyntheticTrialReportBackChoices = {
          workflowClarity: refreshed.reportBack.workflowClarity,
          packetEvidenceClarity: refreshed.reportBack.packetEvidenceClarity,
          missingInformationClarity: refreshed.reportBack.missingInformationClarity,
          routeOwnerClarity: refreshed.reportBack.routeOwnerClarity,
          trialReadoutClarity: refreshed.reportBack.trialReadoutClarity
        };
        setReportBackDraft({
          client: operationClient,
          actorKey: operationActorKey,
          workspaceId: refreshed.reportBack.workspaceId,
          choices: refreshedChoices
        });
        const requestedChangeSaved = caseProofReportBackPrompts.every(
          (prompt) => refreshedChoices[prompt.key] === reportBackChoices[prompt.key]
        );
        setReportBackFeedback(
          requestedChangeSaved
            ? "Backend truth was refreshed. The requested report-back choices are saved."
            : "Backend truth was restored. The requested report-back choices were not saved."
        );
        if (recoveryItem && refreshedChoices[recoveryItem.key] === "clear") {
          let recoveryClearUnavailable = false;
          if (syntheticTrialEvaluationCheckpointScope?.workspaceId === expectedWorkspaceId) {
            const cleared = clearCaseProofSyntheticTrialFollowUpRecovery(
              syntheticTrialEvaluationCheckpointScope,
              {
                enabled: syntheticTrialEvaluationPersistenceAllowed,
                storage: syntheticFollowUpRecoveryStorage
              }
            );
            recoveryClearUnavailable = cleared.status === "unavailable";
          }
          setTrialFollowUpRecovery(null);
          setTrialFollowUpRecoveryFeedback(
            recoveryClearUnavailable
              ? `${recoveryItem.label} resolved after backend truth was refreshed. Browser marker cleanup was unavailable, but the server worklist prevents stale restoration.`
              : `${recoveryItem.label} resolved after backend truth was refreshed. The follow-up worklist is current.`
          );
          setFocusReportBackSaveAfterPersistence(false);
          setActiveModulePhase("review");
          openTrialModuleSection("caseproof-trial-readout");
        } else {
          if (recoveryItem) {
            setTrialFollowUpRecoveryFeedback(
              `${recoveryItem.label} remains open after backend truth was refreshed.`
            );
          }
          setFocusReportBackSaveAfterPersistence(true);
        }
      } catch {
        if (isCurrentReportBackOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
          setReportBackRuntime({ status: "error", reportBack: null });
          setReportBackFeedback(
            "The report-back choices could not be saved and backend state could not be restored. No local choices are treated as saved."
          );
          if (recoveryItem) {
            setTrialFollowUpRecoveryFeedback(
              `${recoveryItem.label} could not be verified as resolved and remains closed until backend state can be loaded.`
            );
          }
          setFocusReportBackSaveAfterPersistence(true);
        }
      }
    } finally {
      if (isCurrentReportBackOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        setReportBackBusy(false);
      }
    }
  };
  const toggleReviewCheckpoint = async (
    checkpointId: CaseProofSyntheticTrialReviewCheckpointId
  ) => {
    const saveProgress = trialWorkspaceClient?.saveCaseProofSyntheticTrialReviewProgress;
    const loadProgress = trialWorkspaceClient?.getCaseProofSyntheticTrialReviewProgress;
    if (
      !trialWorkspaceClient ||
      !canManageTrialWorkspace ||
      !activeTrialWorkspaceStateVerified ||
      trialReviewProgressBusy ||
      trialMissingInformationResolutionBusy ||
      trialProductionHoldChoiceBusy ||
      trialHandoffRehearsalBusy ||
      reportBackBusy ||
      currentTrialWorkspaceRuntime.status !== "ready" ||
      !selectedActorScopedReviewProgress ||
      !saveProgress ||
      !loadProgress
    ) {
      return;
    }
    if (
      syntheticTrialMissingInformationResolutionGateEnabled &&
      activeTrialWorkspaceMembershipRole === "operator" &&
      selectedSyntheticPacketDisplayOrder === 1 &&
      (checkpointId === "route" || checkpointId === "review") &&
      !selectedMissingInformationResolutionRecorded
    ) {
      setTrialReviewProgressFeedback(
        "Record the synthetic missing-information resolution before continuing this packet review."
      );
      return;
    }
    if (
      syntheticTrialProductionHoldChoiceGateEnabled &&
      activeTrialWorkspaceMembershipRole === "operator" &&
      selectedSyntheticPacketDisplayOrder === 1 &&
      (checkpointId === "route" || checkpointId === "review") &&
      !selectedProductionHoldContinueRecorded
    ) {
      setTrialReviewProgressFeedback(
        participantProductionHoldChoice?.choice === "hold_for_missing_information"
          ? "A synthetic hold is recorded. Choose Continue human review to reopen later Review."
          : "Record a synthetic continue choice before continuing this packet review."
      );
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedProgress = selectedActorScopedReviewProgress;
    const expectedWorkspaceId = expectedProgress.workspaceId;
    const expectedPacketLabel = selectedSyntheticPacket.packetLabel;
    const operationMatchesCurrentPacket = () =>
      isCurrentTrialReviewProgressOperation(
        operationClient,
        operationActorKey,
        expectedWorkspaceId,
        expectedProgress.summaryId,
        expectedPacketLabel
      );
    if (expectedWorkspaceId !== currentTrialWorkspaceRuntime.workspace.workspaceId) {
      return;
    }
    if (
      reviewInspectionRequired &&
      (selectedSyntheticPacketDisplayOrder === 1 ||
        selectedSyntheticPacketDisplayOrder === 2 ||
        selectedSyntheticPacketDisplayOrder === 3) &&
      !canRecordCaseProofSyntheticTrialReviewCheckpoint(
        selectedSyntheticPacketDisplayOrder,
        checkpointId,
        expectedProgress.completedCheckpointIds,
        scopedReviewInspectedCheckpointKeys
      )
    ) {
      setTrialReviewProgressFeedback(
        "Open the matching review surface in this session before recording this checkpoint."
      );
      return;
    }
    const nextCompletedCheckpointIds = CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.filter(
      (id) =>
        id === checkpointId
          ? !expectedProgress.completedCheckpointIds.includes(id)
          : expectedProgress.completedCheckpointIds.includes(id)
    );
    setTrialReviewProgressBusy(true);
    setTrialReviewProgressFeedback(null);
    try {
      const saved = await saveProgress(nextCompletedCheckpointIds, expectedProgress);
      if (!isCurrentOnboardingProgressOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        return;
      }
      if (
        saved.workspaceId !== expectedWorkspaceId ||
        saved.summaryId !== expectedProgress.summaryId ||
        saved.displayOrder !== expectedProgress.displayOrder
      ) {
        throw new Error("Mismatched packet review progress");
      }
      setTrialReviewProgressRuntime((current) =>
        current.status === "ready" &&
        current.actorKey === operationActorKey &&
        current.workspaceId === expectedWorkspaceId
          ? {
              ...current,
              progress: current.progress.map((entry) =>
                entry.summaryId === saved.summaryId ? saved : entry
              )
            }
          : current
      );
      if (operationMatchesCurrentPacket()) {
        setTrialReviewProgressFeedback(
          "Packet checkpoint saved to this synthetic workspace. This is not approval or a routing decision."
        );
      }
    } catch {
      if (!isCurrentOnboardingProgressOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        return;
      }
      try {
        const refreshedWorkspace = await operationClient.getCaseProofSyntheticTrialWorkspace();
        if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          return;
        }
        if (!refreshedWorkspace.available) {
          resetTrialWorkspaceFlow();
          setTrialWorkspaceRuntime({ status: "unavailable", workspace: null });
          setTrialReviewProgressRuntime({ status: "unavailable", workspaceId: null, progress: [] });
          setTrialReviewProgressFeedback(
            "Backend workspace state was refreshed, but packet review progress is unavailable."
          );
          return;
        }
        if (!refreshedWorkspace.workspace) {
          resetTrialWorkspaceFlow();
          setTrialWorkspaceRuntime({ status: "empty", workspace: null });
          setTrialReviewProgressRuntime({ status: "no_workspace", workspaceId: null, progress: [] });
          setTrialReviewProgressFeedback(
            "The previous workspace is no longer active, so the checkpoint change was not applied."
          );
          return;
        }
        setTrialWorkspaceRuntime({ status: "ready", workspace: refreshedWorkspace.workspace });
        const refreshed = await loadProgress();
        if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          return;
        }
        if (
          !refreshed.available ||
          refreshed.workspaceId !== refreshedWorkspace.workspace.workspaceId ||
          refreshed.progress.length !== 3
        ) {
          setTrialReviewProgressRuntime({ status: "error", workspaceId: null, progress: [] });
          setTrialReviewProgressFeedback(
            "Workspace state changed during recovery. Packet review remains closed until backend state is verified."
          );
          return;
        }
        setTrialReviewProgressRuntime({
          status: "ready",
          actorKey: operationActorKey,
          workspaceId: refreshed.workspaceId,
          progress: refreshed.progress
        });
        const latest = refreshed.progress.find(
          (entry) => entry.summaryId === expectedProgress.summaryId
        );
        const requestedChangeSaved =
          latest?.completedCheckpointIds.length === nextCompletedCheckpointIds.length &&
          nextCompletedCheckpointIds.every((id) =>
            latest.completedCheckpointIds.includes(id)
          );
        if (operationMatchesCurrentPacket()) {
          setTrialReviewProgressFeedback(
            requestedChangeSaved
              ? "Backend truth was refreshed. The requested checkpoint is saved."
              : "Backend truth was restored. The requested checkpoint change was not recorded."
          );
        }
      } catch {
        if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          setTrialReviewProgressRuntime({ status: "error", workspaceId: null, progress: [] });
          if (operationMatchesCurrentPacket()) {
            setTrialReviewProgressFeedback(
              "The checkpoint change could not be saved and backend state could not be restored."
            );
          }
        }
      }
    } finally {
      if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        setTrialReviewProgressBusy(false);
      }
    }
  };
  const recordSelectedMissingInformationResolution = async () => {
    const saveResolution =
      trialWorkspaceClient?.saveCaseProofSyntheticTrialMissingInformationResolution;
    const loadResolution =
      trialWorkspaceClient?.getCaseProofSyntheticTrialMissingInformationResolution;
    if (
      !syntheticTrialMissingInformationResolutionGateEnabled ||
      activeTrialWorkspaceMembershipRole !== "operator" ||
      !activeTrialWorkspaceStateVerified ||
      !trialWorkspaceClient ||
      !saveResolution ||
      !loadResolution ||
      !selectedActorScopedReviewProgress ||
      !selectedMissingInformationCheckpointRecorded ||
      selectedMissingInformationResolutionRecorded ||
      trialMissingInformationResolutionBusy ||
      trialReviewProgressBusy
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedProgress = selectedActorScopedReviewProgress;
    const operationIsCurrent = () =>
      isCurrentTrialWorkspaceOperation(operationClient, operationActorKey) &&
      currentTrialWorkspaceRuntime.status === "ready" &&
      currentTrialWorkspaceRuntime.workspace.workspaceId === expectedProgress.workspaceId;
    setTrialMissingInformationResolutionBusy(true);
    setTrialMissingInformationResolutionFeedback(null);
    try {
      const saved = await saveResolution(expectedProgress);
      if (!operationIsCurrent()) {
        return;
      }
      if (
        saved.workspaceId !== expectedProgress.workspaceId ||
        saved.summaryId !== expectedProgress.summaryId ||
        saved.sourceReviewRevision !== expectedProgress.revision
      ) {
        throw new Error("Mismatched synthetic resolution state");
      }
      setTrialMissingInformationResolutionRuntime({
        status: "ready",
        actorKey: operationActorKey,
        workspaceId: saved.workspaceId,
        resolution: saved
      });
      setTrialMissingInformationResolutionFeedback(
        syntheticTrialProductionHoldChoiceGateEnabled
          ? "Synthetic resolution recorded. Choose a synthetic production-hold action before route review."
          : "Synthetic resolution recorded. Continue packet review."
      );
    } catch {
      try {
        const refreshed = await loadResolution();
        if (!operationIsCurrent()) {
          return;
        }
        if (!refreshed.available || refreshed.workspaceId !== expectedProgress.workspaceId) {
          throw new Error("Resolution state unavailable");
        }
        setTrialMissingInformationResolutionRuntime({
          status: "ready",
          actorKey: operationActorKey,
          workspaceId: refreshed.workspaceId,
          resolution: refreshed.resolution
        });
        setTrialMissingInformationResolutionFeedback(
          refreshed.resolution?.summaryId === expectedProgress.summaryId
            ? "Backend truth was refreshed. The synthetic resolution is recorded."
            : "Backend truth was restored. The synthetic resolution was not recorded."
        );
      } catch {
        if (operationIsCurrent()) {
          setTrialMissingInformationResolutionRuntime({
            status: "error",
            workspaceId: null,
            resolution: null
          });
          setTrialMissingInformationResolutionFeedback(
            "The synthetic resolution could not be recorded or verified. Review remains closed."
          );
        }
      }
    } finally {
      if (operationIsCurrent()) {
        setTrialMissingInformationResolutionBusy(false);
      }
    }
  };
  const recordSelectedProductionHoldChoice = async (
    choice: CaseProofSyntheticTrialProductionHoldChoiceValue
  ) => {
    const saveChoice = trialWorkspaceClient?.saveCaseProofSyntheticTrialProductionHoldChoice;
    const loadChoice = trialWorkspaceClient?.getCaseProofSyntheticTrialProductionHoldChoice;
    if (
      !syntheticTrialProductionHoldChoiceGateEnabled ||
      activeTrialWorkspaceMembershipRole !== "operator" ||
      !activeTrialWorkspaceStateVerified ||
      !trialWorkspaceClient ||
      !saveChoice ||
      !loadChoice ||
      !selectedActorScopedReviewProgress ||
      !selectedMissingInformationResolutionRecorded ||
      trialProductionHoldChoiceBusy ||
      trialReviewProgressBusy
    ) {
      return;
    }
    if (participantProductionHoldChoice?.choice === "continue_human_review") {
      return;
    }
    if (
      participantProductionHoldChoice?.choice === "hold_for_missing_information" &&
      choice !== "continue_human_review"
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedProgress = selectedActorScopedReviewProgress;
    const expectedChoiceRevision = participantProductionHoldChoice?.revision ?? 0;
    const operationIsCurrent = () =>
      isCurrentTrialWorkspaceOperation(operationClient, operationActorKey) &&
      currentTrialWorkspaceRuntime.status === "ready" &&
      currentTrialWorkspaceRuntime.workspace.workspaceId === expectedProgress.workspaceId;
    setTrialProductionHoldChoiceBusy(true);
    setTrialProductionHoldChoiceFeedback(null);
    try {
      const saved = await saveChoice(choice, expectedProgress, expectedChoiceRevision);
      if (!operationIsCurrent()) {
        return;
      }
      if (
        saved.workspaceId !== expectedProgress.workspaceId ||
        saved.summaryId !== expectedProgress.summaryId ||
        saved.choice !== choice
      ) {
        throw new Error("Mismatched synthetic production-hold state");
      }
      setTrialProductionHoldChoiceRuntime({
        status: "ready",
        actorKey: operationActorKey,
        workspaceId: saved.workspaceId,
        productionHoldChoice: saved
      });
      setTrialProductionHoldChoiceFeedback(
        saved.choice === "continue_human_review"
          ? "Synthetic continue recorded. You may record route and human-ownership review for this packet."
          : "Synthetic hold recorded. Route and human-ownership review stay closed until you choose Continue human review."
      );
    } catch {
      try {
        const refreshed = await loadChoice();
        if (!operationIsCurrent()) {
          return;
        }
        if (!refreshed.available || refreshed.workspaceId !== expectedProgress.workspaceId) {
          throw new Error("Production-hold state unavailable");
        }
        setTrialProductionHoldChoiceRuntime({
          status: "ready",
          actorKey: operationActorKey,
          workspaceId: refreshed.workspaceId,
          productionHoldChoice: refreshed.productionHoldChoice
        });
        setTrialProductionHoldChoiceFeedback(
          refreshed.productionHoldChoice?.summaryId === expectedProgress.summaryId
            ? "Backend truth was refreshed. The synthetic production-hold choice is recorded."
            : "Backend truth was restored. The synthetic production-hold choice was not recorded."
        );
      } catch {
        if (operationIsCurrent()) {
          setTrialProductionHoldChoiceRuntime({
            status: "error",
            workspaceId: null,
            productionHoldChoice: null
          });
          setTrialProductionHoldChoiceFeedback(
            "The synthetic production-hold choice could not be recorded or verified. Later Review stays closed."
          );
        }
      }
    } finally {
      if (operationIsCurrent()) {
        setTrialProductionHoldChoiceBusy(false);
      }
    }
  };
  const updateTrialHandoffFollowUpRequired = (followUpRequired: boolean) => {
    if (
      selectedTrialHandoffControlsDisabled ||
      !trialWorkspaceClient ||
      !selectedTrialHandoffRehearsal
    ) {
      return;
    }
    setTrialHandoffFollowUpDraft({
      client: trialWorkspaceClient,
      actorKey: trialWorkspaceActorKey,
      workspaceId: selectedTrialHandoffRehearsal.workspaceId,
      summaryId: selectedTrialHandoffRehearsal.summaryId,
      revision: selectedTrialHandoffRehearsal.revision,
      followUpRequired
    });
    setTrialHandoffRehearsalFeedback(
      "Follow-up choice is ready for the next rehearsal action and is not yet saved."
    );
  };
  const saveSelectedTrialHandoffRehearsal = async () => {
    const saveRehearsal = trialWorkspaceClient?.saveCaseProofSyntheticTrialHandoffRehearsal;
    const loadRehearsals = trialWorkspaceClient?.getCaseProofSyntheticTrialHandoffRehearsals;
    if (
      !trialWorkspaceClient ||
      !activeTrialWorkspaceStateVerified ||
      selectedTrialHandoffControlsDisabled ||
      !selectedTrialHandoffRehearsal ||
      !selectedTrialHandoffNextState ||
      selectedTrialHandoffInspectionClosed ||
      !selectedManualLabRoute ||
      !syntheticTrialHandoffRehearsalQueue ||
      actorScopedTrialCaseSummariesRuntime.status !== "ready" ||
      !syntheticTrialLabRoute ||
      !saveRehearsal ||
      !loadRehearsals
    ) {
      return;
    }

    const operationClient = trialWorkspaceClient;
    const operationActorKey = trialWorkspaceActorKey;
    const expectedRehearsal = selectedTrialHandoffRehearsal;
    const expectedWorkspaceId = expectedRehearsal.workspaceId;
    const expectedPacketLabel = selectedSyntheticPacket.packetLabel;
    const requestedFollowUpRequired = selectedTrialHandoffFollowUpRequired;
    const requestedState = selectedTrialHandoffNextState;
    const summaries = actorScopedTrialCaseSummariesRuntime.summaries;
    const labRoute = syntheticTrialLabRoute;
    const operationMatchesCurrentPacket = () =>
      isCurrentTrialHandoffRehearsalOperation(
        operationClient,
        operationActorKey,
        expectedWorkspaceId,
        expectedRehearsal.summaryId,
        expectedPacketLabel
      );
    setTrialHandoffRehearsalBusy(true);
    setTrialHandoffRehearsalFeedback(null);
    try {
      const saved = await saveRehearsal(
        requestedState,
        requestedFollowUpRequired,
        expectedRehearsal
      );
      if (!isCurrentOnboardingProgressOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        return;
      }
      const nextRehearsals = syntheticTrialHandoffRehearsalQueue.rehearsals.map((rehearsal) =>
        rehearsal.summaryId === saved.summaryId ? saved : rehearsal
      );
      const nextQueue = deriveCaseProofSyntheticTrialHandoffRehearsalQueue(
        expectedWorkspaceId,
        summaries,
        labRoute,
        nextRehearsals
      );
      if (!nextQueue || saved.revision !== expectedRehearsal.revision + 1) {
        throw new Error("Mismatched rehearsal state");
      }
      setTrialHandoffRehearsalRuntime({
        status: "ready",
        actorKey: operationActorKey,
        workspaceId: nextQueue.workspaceId,
        rehearsals: nextQueue.rehearsals
      });
      if (operationMatchesCurrentPacket()) {
        setTrialHandoffFollowUpDraft(null);
        setTrialHandoffRehearsalFeedback(
          "Synthetic manual-handoff rehearsal state saved. No delivery occurred."
        );
      }
    } catch {
      if (!isCurrentOnboardingProgressOperation(operationClient, operationActorKey, expectedWorkspaceId)) {
        return;
      }
      try {
        const refreshedWorkspace = await operationClient.getCaseProofSyntheticTrialWorkspace();
        if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          return;
        }
        if (
          !refreshedWorkspace.available ||
          !refreshedWorkspace.workspace ||
          refreshedWorkspace.workspace.workspaceId !== expectedWorkspaceId
        ) {
          setTrialHandoffFollowUpDraft(null);
          setTrialHandoffRehearsalRuntime({ status: "no_workspace", workspaceId: null, rehearsals: [] });
          setTrialHandoffRehearsalFeedback(
            "The rehearsal state changed with the workspace. No local state is treated as saved."
          );
          return;
        }
        setTrialWorkspaceRuntime({ status: "ready", workspace: refreshedWorkspace.workspace });
        const refreshed = await loadRehearsals();
        if (!isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          return;
        }
        const refreshedQueue =
          refreshed.available && refreshed.workspaceId === expectedWorkspaceId
            ? deriveCaseProofSyntheticTrialHandoffRehearsalQueue(
                expectedWorkspaceId,
                summaries,
                labRoute,
                refreshed.rehearsals
              )
            : null;
        if (!refreshedQueue) {
          setTrialHandoffFollowUpDraft(null);
          setTrialHandoffRehearsalRuntime({ status: "error", workspaceId: null, rehearsals: [] });
          setTrialHandoffRehearsalFeedback(
            "Backend rehearsal state changed during recovery and could not be verified."
          );
          return;
        }
        setTrialHandoffRehearsalRuntime({
          status: "ready",
          actorKey: operationActorKey,
          workspaceId: refreshedQueue.workspaceId,
          rehearsals: refreshedQueue.rehearsals
        });
        const latest = refreshedQueue.rehearsals.find(
          (rehearsal) => rehearsal.summaryId === expectedRehearsal.summaryId
        );
        if (operationMatchesCurrentPacket()) {
          setTrialHandoffFollowUpDraft(null);
          setTrialHandoffRehearsalFeedback(
            latest?.state === requestedState &&
              latest.followUpRequired === requestedFollowUpRequired
              ? "Backend truth was refreshed. The requested rehearsal state is recorded."
              : "Backend truth was restored. The requested rehearsal state was not recorded."
          );
        }
      } catch {
        if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
          setTrialHandoffFollowUpDraft(null);
          setTrialHandoffRehearsalRuntime({ status: "error", workspaceId: null, rehearsals: [] });
          if (operationMatchesCurrentPacket()) {
            setTrialHandoffRehearsalFeedback(
              "The rehearsal state could not be saved and backend truth could not be restored."
            );
          }
        }
      }
    } finally {
      if (isCurrentTrialWorkspaceOperation(operationClient, operationActorKey)) {
        setTrialHandoffRehearsalBusy(false);
      }
    }
  };
  const trialWorkspaceDraftStatus = savedTrialWorkspaceDraftMatchesSelection
    ? savedGuidedReviewStepIndex === null
      ? "Saved | Ready to begin"
      : savedGuidedReviewAtFinalStep
        ? "Final demo step saved"
        : `Step ${savedGuidedReviewStepIndex + 1} of ${guidedReviewSteps.length} saved`
    : trialWorkspaceDraftMatchesSelection
      ? "Draft ready | Not saved"
      : savedTrialWorkspaceDraft
        ? "Preset changed"
        : "Not prepared";
  const trialWorkspaceDraftStatusTone: CaseProofTone = savedTrialWorkspaceDraftMatchesSelection
    ? "good"
    : trialWorkspaceDraftMatchesSelection
      ? "good"
      : savedTrialWorkspaceDraft
        ? "warn"
        : "neutral";
  const trialWorkspaceDraftStateLabel = savedTrialWorkspaceDraftMatchesSelection
    ? savedGuidedReviewStepIndex === null
      ? "Local browser | Ready"
      : `Local browser | Step ${savedGuidedReviewStepIndex + 1} of ${guidedReviewSteps.length}`
    : trialWorkspacePersistence.status === "unavailable"
      ? "Session only | Save unavailable"
      : "Read-only | Not saved";
  const defaultPersistenceMessage = !browserLocalDraftInScope
    ? "Browser-local draft progress stays in the fixed local demo and is not applied to a signed-in workspace."
    : !syntheticDraftPersistenceAllowed
    ? "Local draft saving is disabled in this build."
    : trialWorkspacePersistence.status === "saved" && !savedTrialWorkspaceDraftMatchesSelection
      ? `A saved draft exists for ${trialWorkspacePersistence.record.packetLabel}. This preset has not replaced it.`
      : trialWorkspacePersistence.status === "saved"
        ? trialWorkspacePersistence.record.guidedStepIndex === null
          ? `Saved in this browser at ${formatFreshnessDate(trialWorkspacePersistence.record.savedAt)}. The guided demo is ready to begin and is not shared or sent.`
          : trialWorkspacePersistence.record.guidedStepIndex === guidedReviewSteps.length - 1
            ? `Final guided checkpoint saved in this browser at ${formatFreshnessDate(trialWorkspacePersistence.record.savedAt)}. No approval, route, or send decision was created.`
            : `Continue from guided step ${trialWorkspacePersistence.record.guidedStepIndex + 1} of ${guidedReviewSteps.length}. Saved only in this browser and not shared or sent.`
        : trialWorkspacePersistence.status === "invalid"
          ? "An invalid saved draft was discarded. Prepare a fixed synthetic preset to save a clean draft."
          : trialWorkspacePersistence.status === "unavailable"
            ? "Browser saving is unavailable. Prepared previews remain in memory for this session."
            : "Local/dev saving is enabled. Only the fixed synthetic packet label, save time, and guided-step pointer can be stored.";
  const visiblePersistenceMessage = trialWorkspacePersistenceFeedback ?? defaultPersistenceMessage;
  const trialWorkspaceRuntimeSummary: {
    status: string;
    detail: string;
    tone: CaseProofTone;
  } = (() => {
    switch (currentTrialWorkspaceRuntime.status) {
      case "loading":
        return {
          status: "Checking workspace",
          detail: "Reading the signed-in user's synthetic workspace state.",
          tone: "neutral"
        };
      case "empty":
        return {
          status: canManageTrialWorkspace ? "Ready to create or join" : "Operator access required",
          detail: canManageTrialWorkspace
            ? "No synthetic trial workspace exists for this signed-in user yet."
            : "This signed-in role can view workspace status but cannot create or reset it.",
          tone: "warn"
        };
      case "ready":
        return {
          status: "Workspace active",
          detail:
            activeTrialWorkspaceMembershipRole === "operator"
              ? "One sample demo account is active with operator access."
              : "One sample demo account is active with owner access.",
          tone: "good"
        };
      case "error":
        return {
          status: "Status unavailable",
          detail: "The backend did not return a safe workspace state.",
          tone: "danger"
        };
      default:
        return {
          status: "Runtime disabled",
          detail: "The sample workspace setup flow is unavailable in this environment.",
          tone: "neutral"
        };
    }
  })();
  const trialCaseSummaryStatus: { label: string; detail: string; tone: CaseProofTone } = (() => {
    if (
      actorScopedTrialCaseSummariesRuntime.status === "ready" &&
      actorScopedSyntheticTrialPackets.length !== 3
    ) {
      return {
        label: "Summary integrity failed",
        detail: "The scoped rows did not map to the exact synthetic workbench contract.",
        tone: "danger"
      };
    }

    switch (actorScopedTrialCaseSummariesRuntime.status) {
      case "ready":
        return {
          label: `${actorScopedTrialCaseSummariesRuntime.summaries.length} isolated summaries`,
          detail: "Read-only synthetic case summaries are scoped to this active demo workspace.",
          tone: "good"
        };
      case "loading":
        return {
          label: "Loading summaries",
          detail: "Checking this workspace's sample cases.",
          tone: "neutral"
        };
      case "error":
        return {
          label: "Summaries unavailable",
          detail: "Ownership or summary integrity could not be verified, so no case summary is shown.",
          tone: "danger"
        };
      case "no_workspace":
        return {
          label: "Workspace required",
          detail: "Create an isolated synthetic workspace before its case summaries can be read.",
          tone: "warn"
        };
      default:
        return {
          label: "Packet summaries unavailable",
          detail: "Packet summaries are not available in this workspace.",
          tone: "neutral"
        };
    }
  })();
  const canSavePreparedTrialWorkspaceDraft =
    browserLocalDraftInScope &&
    syntheticDraftPersistenceAllowed &&
    trialWorkspacePersistence.status !== "unavailable";
  const guidedReviewLaunchLabel = guidedReviewActive
    ? "Restart guided demo"
    : selectedActorScopedReviewProgress
      ? selectedReviewCheckpointCount === CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length
        ? "Review recorded checkpoints"
        : selectedReviewCheckpointCount > 0
          ? "Continue saved review"
          : "Begin guided review"
      : savedGuidedReviewStepIndex === null
      ? "Begin guided demo"
      : savedGuidedReviewAtFinalStep
        ? "Review final demo step"
        : "Continue guided demo";
  const demoEntryStorageLabel = guidedReviewActive
    ? savedTrialWorkspaceDraftMatchesSelection
      ? "Saved in this browser"
      : "Session only"
    : savedTrialWorkspaceDraft
      ? "Saved in this browser"
      : trialWorkspacePersistence.status === "unavailable"
        ? "Session only | Browser save unavailable"
        : trialWorkspacePersistence.status === "invalid"
          ? "Session only | Invalid saved state discarded"
          : syntheticDraftPersistenceAllowed
            ? "Session only until explicitly saved"
            : "Session only | Local saving disabled";
  const demoEntry: {
    readonly title: string;
    readonly detail: string;
    readonly progressLabel: string;
    readonly actionLabel: string;
    readonly packetLabel: string;
    readonly tone: CaseProofTone;
  } = (() => {
    if (!syntheticWorkbenchReady) {
      return {
        title: "Demo temporarily unavailable",
        detail: "The current actor and workspace summaries must be verified before the guided demo can open.",
        progressLabel: "Waiting for verification",
        actionLabel: "Demo unavailable",
        packetLabel: "Unavailable",
        tone: "danger"
      };
    }
    if (guidedReviewActive) {
      return {
        title: "Guided demo in progress",
        detail: `Return to the current ${selectedSyntheticPacket.packetLabel} checkpoint without changing progress.`,
        progressLabel: `Step ${guidedReviewStepIndex + 1} of ${guidedReviewSteps.length} open`,
        actionLabel: `Return to step ${guidedReviewStepIndex + 1}`,
        packetLabel: selectedSyntheticPacket.packetLabel,
        tone: "good"
      };
    }
    if (savedTrialWorkspaceDraft && savedTrialWorkspacePacket) {
      if (savedTrialWorkspaceDraft.guidedStepIndex === null) {
        return {
          title: "Saved demo ready",
          detail: `${savedTrialWorkspacePacket.packetLabel} is saved in this browser and ready to begin. Nothing was shared or sent.`,
          progressLabel: "Ready to begin",
          actionLabel: "Begin saved demo",
          packetLabel: savedTrialWorkspacePacket.packetLabel,
          tone: "good"
        };
      }
      if (savedTrialWorkspaceAtFinalStep) {
        return {
          title: "Review the saved final checkpoint",
          detail: `${savedTrialWorkspacePacket.packetLabel} reached its final guided step. This is review-only, not approval or sending.`,
          progressLabel: "Final checkpoint saved",
          actionLabel: "Review final step",
          packetLabel: savedTrialWorkspacePacket.packetLabel,
          tone: "warn"
        };
      }
      return {
        title: "Continue your saved demo",
        detail: `Resume ${savedTrialWorkspacePacket.packetLabel} at the exact browser-local checkpoint.`,
        progressLabel: `Step ${savedTrialWorkspaceDraft.guidedStepIndex + 1} of ${savedTrialWorkspaceGuidedStepCount} saved`,
        actionLabel: "Continue saved demo",
        packetLabel: savedTrialWorkspacePacket.packetLabel,
        tone: "good"
      };
    }
    if (trialWorkspaceDraftMatchesSelection) {
      return {
        title: "Demo setup ready",
        detail: `${selectedSyntheticPacket.packetLabel} is prepared for the five-step synthetic review.`,
        progressLabel: "Ready to begin",
        actionLabel: "Begin demo",
        packetLabel: selectedSyntheticPacket.packetLabel,
        tone: "good"
      };
    }
    return {
      title: "Start the synthetic demo",
      detail: "Create or continue an isolated synthetic workspace, then review generated packet evidence with protected actions closed.",
      progressLabel: "Not started",
      actionLabel: "Start demo",
      packetLabel: selectedSyntheticPacket.packetLabel,
      tone: "neutral"
    };
  })();
  const canChooseTrialWorkspacePath =
    currentTrialWorkspaceRuntime.status === "empty" &&
    canManageTrialWorkspace &&
    Boolean(trialWorkspaceClient?.acceptCaseProofSyntheticTrialInvitation);
  const joinTrialWorkspacePathActive = canChooseTrialWorkspacePath && trialWorkspacePath === "join";
  const trialHomeOwnerInvitationUnverified =
    activeTrialWorkspaceMembershipRole === "owner" && currentTrialInvitationRuntime.status !== "ready";
  const ownerParticipantStage =
    activeTrialWorkspaceMembershipRole === "owner" &&
    currentParticipantReportBackRuntime.status === "ready"
      ? currentParticipantReportBackRuntime.participantReportBack.stage
      : null;
  useEffect(() => {
    if (joinTrialWorkspacePathActive) {
      joinClaimCodeInputRef.current?.focus();
    }
  }, [joinTrialWorkspacePathActive]);
  const primaryTrialEntry: CaseProofPrimaryTrialEntry = (() => {
    switch (currentTrialWorkspaceRuntime.status) {
      case "loading":
        return {
          action: "blocked",
          eyebrowLabel: "Internal Synthetic Test",
          title: "Checking your synthetic workspace",
          detail: "The signed-in actor and workspace scope must be verified before a trial action is available.",
          progressLabel: "Checking workspace",
          actionLabel: "Checking workspace",
          contextLabel: "Workspace",
          contextValue: trialWorkspaceRuntimeSummary.status,
          boundaryLabel: "No fallback workspace or progress is shown while actor scope is loading.",
          tone: "neutral",
          disabled: true
        };
      case "error":
        return {
          action: "blocked",
          eyebrowLabel: "Internal Synthetic Test",
          title: "Trial workspace unavailable",
          detail: "The backend did not return a safe workspace state, so the trial cannot advance.",
          progressLabel: "Verification failed",
          actionLabel: "Workspace unavailable",
          contextLabel: "Workspace",
          contextValue: trialWorkspaceRuntimeSummary.status,
          boundaryLabel: "No local or cross-actor workspace fallback is used after a runtime error.",
          tone: "danger",
          disabled: true
        };
      case "empty":
        if (!canManageTrialWorkspace) {
          return {
            action: "blocked",
            eyebrowLabel: "Internal Synthetic Test",
            title: "Trial workspace setup required",
            detail: "An operator must create the isolated synthetic workspace before this role can review it.",
            progressLabel: "Workspace not created",
            actionLabel: "Operator access required",
            contextLabel: "Workspace",
            contextValue: trialWorkspaceRuntimeSummary.status,
            boundaryLabel: "Viewer access remains read-only; no workspace or membership is created from this page.",
            tone: "warn",
            disabled: true
          };
        }
        if (joinTrialWorkspacePathActive) {
          return {
            action: "blocked",
            eyebrowLabel: "Internal Synthetic Test",
            title: internalSyntheticTestMode
              ? "Join an Internal Synthetic Test"
              : "Join a synthetic trial workspace",
            detail:
              "Enter the one-time manual code from a trial owner to join the same isolated synthetic workspace.",
            progressLabel: joinClaimBusy ? "Checking code" : "Code required",
            actionLabel: joinClaimBusy ? "Joining workspace" : "Join workspace",
            contextLabel: "Access path",
            contextValue: "Manual claim code",
            boundaryLabel:
              "Synthetic data only. No public link, delivery channel, recipient identity, clinic case, upload, routing decision, approval, or send state is created.",
            tone: "neutral",
            disabled: true
          };
        }
        return {
          action: "create_workspace",
          eyebrowLabel: "Internal Synthetic Test",
          title: internalSyntheticTestMode
            ? "Prepare an Internal Synthetic Test"
            : "Create your synthetic trial workspace",
          detail:
            "Start one isolated demo workspace, or join an existing one with a manual internal claim code, then continue through onboarding, packet review, report-back, and readout.",
          progressLabel: "Workspace not created",
          actionLabel: trialWorkspaceRuntimeBusy
            ? internalSyntheticTestMode
              ? "Preparing test"
              : "Creating workspace"
            : internalSyntheticTestMode
              ? "Prepare test"
              : "Create synthetic workspace",
          contextLabel: "Workspace",
          contextValue: trialWorkspaceRuntimeSummary.status,
          boundaryLabel:
            trialWorkspaceRuntimeFeedback ??
            "Synthetic data only. Join is manual-code-only with no public link or delivery path, and no clinic case, upload, routing decision, approval, or send state is created.",
          tone: "warn",
          disabled: trialWorkspaceLifecycleBusy || !trialWorkspaceRuntimeMatchesCurrentScope
        };
      case "ready": {
        if (trialWorkspaceSnapshotBlock) {
          return {
            action: "blocked",
            eyebrowLabel: "Internal Synthetic Test",
            title: trialWorkspaceSnapshotBlock.label,
            detail: trialWorkspaceSnapshotBlock.detail,
            progressLabel: trialWorkspaceSnapshotBlock.label,
            actionLabel: trialWorkspaceSnapshotBlock.label,
            contextLabel: "Workspace",
            contextValue: trialWorkspaceRuntimeSummary.status,
            boundaryLabel:
              "No active-workspace claim-code, setup, review, report-back, or readout action opens until one coherent server state is verified.",
            tone: trialWorkspaceSnapshotBlock.tone,
            disabled: true
          };
        }
        if (trialHomeOwnerInvitationUnverified) {
          const checkingHandoff = currentTrialInvitationRuntime.status === "loading";
          return {
            action: "blocked",
            eyebrowLabel: "Internal Synthetic Test",
            title: checkingHandoff ? "Checking the trial handoff" : "Trial handoff unavailable",
            detail: checkingHandoff
              ? "The active workspace is visible while its pending or accepted participant handoff is verified."
              : "Participant handoff state could not be verified, so the next trial action remains closed.",
            progressLabel: checkingHandoff ? "Checking handoff" : "Handoff unavailable",
            actionLabel: checkingHandoff ? "Checking handoff" : "Handoff unavailable",
            contextLabel: "Workspace",
            contextValue: trialWorkspaceRuntimeSummary.status,
            boundaryLabel:
              "No claim-code, participant, or workflow action opens until the owner handoff state is verified.",
            tone: checkingHandoff ? "neutral" : "danger",
            disabled: true
          };
        }
        if (
          internalSyntheticTestMode &&
          canManageOwnerTrialWorkspace &&
          currentTrialInvitationRuntime.status === "ready" &&
          currentTrialInvitation === null
        ) {
          if (!currentSyntheticInvitePreview) {
            return {
              action: "prepare_owner_review",
              eyebrowLabel: "Internal Synthetic Test",
              title: "Review the tester setup",
              detail:
                "Load the fixed synthetic workspace, sample packet, manual-code delivery, and closed-boundary facts before creating tester access.",
              progressLabel: syntheticInvitePreviewBusy ? "Preparing review" : "Owner review required",
              actionLabel: syntheticInvitePreviewBusy ? "Preparing review" : "Review tester setup",
              contextLabel: "Tester stage",
              contextValue: "Not prepared",
              boundaryLabel:
                "This review creates no participant, public link, delivery, external exchange, or approval.",
              tone: "warn",
              disabled: syntheticInvitePreviewBusy || !syntheticWorkbenchReady
            };
          }
          if (currentSyntheticInvitePreview.phase === "preview_open") {
            return {
              action: "mark_owner_reviewed",
              eyebrowLabel: "Internal Synthetic Test",
              title: "Confirm the synthetic setup",
              detail:
                "The fixed owner preview is open. Confirm that this browser session reviewed the synthetic-only handoff before creating a tester code.",
              progressLabel: "Preview ready",
              actionLabel: "Mark setup reviewed",
              contextLabel: "Tester stage",
              contextValue: "Owner review",
              boundaryLabel:
                "This session marker is not approval, authorization, provisioning, delivery, or independent-human evidence.",
              tone: "warn",
              disabled: syntheticInvitePreviewBusy
            };
          }
          return {
            action: "create_claim_code",
            eyebrowLabel: "Internal Synthetic Test",
            title: "Create the tester code",
            detail:
              "Create one manual claim code for a tester using a separate browser or device. The code is displayed only in this browser session.",
            progressLabel: trialInvitationBusy ? "Creating code" : "Setup reviewed",
            actionLabel: trialInvitationBusy ? "Creating tester code" : "Create tester code",
            contextLabel: "Tester stage",
            contextValue: "Ready for code",
            boundaryLabel:
              "No email, public link, recipient identity, upload, sending, exchange, production, or PHI behavior is enabled.",
            tone: "good",
            disabled: trialInvitationBusy
          };
        }
        if (
          canManageOwnerTrialWorkspace &&
          pendingTrialInvitation &&
          currentCreatedInvitationClaimCode === null
        ) {
          return {
            action: "replace_hidden_code",
            eyebrowLabel: "Internal Synthetic Test",
            title: "Restore the one-time claim handoff",
            detail:
              "The pending code is intentionally hidden after reload. Replace it before asking a participant to join.",
            progressLabel: trialInvitationBusy ? "Replacing code" : "Code replacement needed",
            actionLabel: trialInvitationBusy ? "Replacing code" : "Replace hidden code",
            contextLabel: "Workspace",
            contextValue: trialWorkspaceRuntimeSummary.status,
            boundaryLabel:
              "The old code remains active unless one atomic replacement succeeds. The new code is shown once in memory only, with no email, public link, or recipient identity.",
            tone: "warn",
            disabled: trialInvitationBusy
          };
        }
        if (
          internalSyntheticTestMode &&
          canManageOwnerTrialWorkspace &&
          pendingTrialInvitation &&
          currentCreatedInvitationClaimCode !== null
        ) {
          return {
            action: "copy_tester_handoff",
            eyebrowLabel: "Internal Synthetic Test",
            title: "Tester handoff ready",
            detail:
              claimCodeCopyFeedback?.startsWith("Copy unavailable.")
                ? claimCodeCopyFeedback
                : "Copy the route, separate-user steps, synthetic-only boundary, and one-time code for the tester.",
            progressLabel:
              claimCodeCopyFeedback === "Tester handoff copied."
                ? "Handoff copied"
                : claimCodeCopyFeedback?.startsWith("Copy unavailable.")
                  ? "Copy unavailable"
                : claimCodeCopyFeedback
                  ? "Copy attempted"
                  : "Code visible once",
            actionLabel:
              claimCodeCopyFeedback === "Tester handoff copied."
                ? "Copy tester handoff again"
                : "Copy tester handoff",
            contextLabel: "Tester stage",
            contextValue: "Ready for tester",
            boundaryLabel:
              "The code stays in memory only and is hidden after reload. Do not capture it in screenshots, logs, recordings, or shared notes.",
            tone: "good",
            disabled: false
          };
        }
        if (internalSyntheticTestMode && canManageOwnerTrialWorkspace && acceptedTrialInvitation) {
          if (currentParticipantReportBackRuntime.status === "loading") {
            return {
              action: "blocked",
              eyebrowLabel: "Internal Synthetic Test",
              title: "Checking tester progress",
              detail: "Loading the identity-free stage for the accepted tester.",
              progressLabel: "Refreshing",
              actionLabel: "Checking tester status",
              contextLabel: "Tester stage",
              contextValue: "Checking",
              boundaryLabel: "No participant identity or detailed checkpoint history is exposed to the owner.",
              tone: "neutral",
              disabled: true
            };
          }
          if (
            ownerParticipantStage === "readout" &&
            participantObservation !== null &&
            trialWorkspaceClient?.getCaseProofSyntheticTrialFollowUpRetest &&
            !followUpRetestStateVerified
          ) {
            return {
              action: "blocked",
              eyebrowLabel: "Internal Synthetic Test",
              title: "Checking follow-up eligibility",
              detail:
                "The bounded retest state must be verified before the owner can act on the recorded observation.",
              progressLabel: "Checking retest",
              actionLabel: "Checking retest",
              contextLabel: "Tester stage",
              contextValue: "Readout",
              boundaryLabel:
                "No progress is cleared and no follow-up is prepared until one exact actor/workspace state is verified.",
              tone: "neutral",
              disabled: true
            };
          }
          if (
            ownerParticipantStage === "readout" &&
            participantObservation !== null &&
            participantObservation.frictionCategories.length > 0 &&
            currentFollowUpRetest === null &&
            trialWorkspaceClient?.prepareCaseProofSyntheticTrialFollowUpRetest
          ) {
            return {
              action: "prepare_follow_up_retest",
              eyebrowLabel: "Internal Synthetic Test",
              title: "Prepare one follow-up retest",
              detail:
                "Keep the accepted tester in this isolated workspace and restart the synthetic Setup-to-Readout path against the recorded fixed friction.",
              progressLabel: followUpRetestBusy ? "Preparing retest" : "Follow-up available",
              actionLabel: followUpRetestBusy ? "Preparing retest" : "Prepare follow-up retest",
              contextLabel: "Attempt",
              contextValue: "1 of 2 complete",
              boundaryLabel:
                "Only the five fixed friction categories carry forward. No identity, free text, delivery, approval, production, PHI, send, upload, exchange, or AI state is added.",
              tone: "warn",
              disabled: followUpRetestBusy
            };
          }
          if (ownerParticipantStage === "readout") {
            return {
              action: "open_owner_readout",
              eyebrowLabel: "Internal Synthetic Test",
              title: currentFollowUpRetest
                ? participantObservation
                  ? "Follow-up retest complete"
                  : "Follow-up tester reached Readout"
                : "Tester reached Readout",
              detail:
                currentFollowUpRetest && participantObservation
                  ? "Review the fixed initial-versus-retest friction comparison and the second evaluation receipt."
                  : "Open the bounded participant result and evaluation receipt for this synthetic workspace.",
              progressLabel: "Readout ready",
              actionLabel:
                currentFollowUpRetest && participantObservation
                  ? "Review retest result"
                  : "Review tester readout",
              contextLabel: currentFollowUpRetest ? "Attempt" : "Tester stage",
              contextValue: currentFollowUpRetest ? "2 of 2" : "Readout",
              boundaryLabel:
                "This result is identity-free and does not prove independent-human completion, approval, hosted admission, or production readiness.",
              tone: "good",
              disabled: false
            };
          }
          const ownerStageLabel = ownerParticipantStage
            ? {
                not_prepared: "Not prepared",
                ready_for_tester: "Ready for tester",
                joined: "Joined",
                setup: "Setup",
                review: "Review",
                report_back: "Report-Back"
              }[ownerParticipantStage] ?? "Unavailable"
            : "Unavailable";
          return {
            action: "refresh_owner_handoff",
            eyebrowLabel: "Internal Synthetic Test",
            title: ownerParticipantStage
              ? `${currentFollowUpRetest ? "Follow-up tester" : "Tester"} is in ${ownerStageLabel}`
              : "Tester status needs verification",
            detail:
              "Refresh the minimized tester stage. The tester continues independently in the joined workspace.",
            progressLabel: ownerStageLabel,
            actionLabel: "Refresh tester status",
            contextLabel: currentFollowUpRetest ? "Attempt" : "Tester stage",
            contextValue: currentFollowUpRetest ? `2 of 2 | ${ownerStageLabel}` : ownerStageLabel,
            boundaryLabel:
              followUpRetestFeedback ??
              "Only the bounded stage and fixed report-back are visible; participant identity and detailed activity remain hidden.",
            tone: ownerParticipantStage ? "good" : "warn",
            disabled: false
          };
        }
        const continuationCopy: { title: string; detail: string; tone: CaseProofTone } = (() => {
          switch (workspaceContinuation.kind) {
            case "inspect_setup_step": {
              const setupStep = getCaseProofSyntheticTrialSetupInspectionStep(workspaceContinuation.stepId);
              return {
                title: setupStep.inspectTitle,
                detail: setupStep.inspectDetail,
                tone: "good"
              };
            }
            case "record_setup_step": {
              const setupStep = getCaseProofSyntheticTrialSetupInspectionStep(workspaceContinuation.stepId);
              return {
                title: setupStep.recordTitle,
                detail: setupStep.recordDetail,
                tone: "good"
              };
            }
            case "inspect_review_checkpoint": {
              const reviewStep = getCaseProofSyntheticTrialReviewInspectionStep(
                workspaceContinuation.checkpointId
              );
              return {
                title: reviewStep.inspectTitle,
                detail: reviewStep.inspectDetail,
                tone: "good"
              };
            }
            case "record_review_checkpoint": {
              const reviewStep = getCaseProofSyntheticTrialReviewInspectionStep(
                workspaceContinuation.checkpointId
              );
              return {
                title: reviewStep.recordTitle,
                detail: reviewStep.recordDetail,
                tone: "good"
              };
            }
            case "inspect_handoff_rehearsal": {
              const handoffStep = getCaseProofSyntheticTrialHandoffInspectionStep(
                workspaceContinuation.nextState
              );
              return {
                title: handoffStep.inspectTitle,
                detail: handoffStep.inspectDetail,
                tone: "good"
              };
            }
            case "record_handoff_rehearsal": {
              const handoffStep = getCaseProofSyntheticTrialHandoffInspectionStep(
                workspaceContinuation.nextState
              );
              return {
                title: handoffStep.recordTitle,
                detail: handoffStep.recordDetail,
                tone: "good"
              };
            }
            case "inspect_report_back_choice": {
              const reportBackStep = getCaseProofSyntheticTrialReportBackInspectionStep(
                workspaceContinuation.choiceKey
              );
              return {
                title: reportBackStep.inspectTitle,
                detail: reportBackStep.inspectDetail,
                tone: "good"
              };
            }
            case "record_report_back_choice": {
              const reportBackStep = getCaseProofSyntheticTrialReportBackInspectionStep(
                workspaceContinuation.choiceKey
              );
              return {
                title: reportBackStep.recordTitle,
                detail: reportBackStep.recordDetail,
                tone: "good"
              };
            }
            case "open_onboarding":
              return {
                title: currentFollowUpRetest
                  ? "Continue Follow-Up Retest Setup"
                  : "Continue Getting Started",
                detail: currentFollowUpRetest
                  ? "Repeat the fixed setup checklist for attempt 2 before reviewing the three sample packets again."
                  : "Resume this workspace's setup checklist before reviewing the three sample packets.",
                tone: "good"
              };
            case "continue_packet_review":
              return {
                title: currentFollowUpRetest
                  ? "Continue follow-up packet review"
                  : "Continue packet review",
                detail: currentFollowUpRetest
                  ? "Open the first unrecorded fixed checkpoint in the second and final synthetic attempt."
                  : "Open the first unrecorded fixed checkpoint in the persisted three-packet review.",
                tone: "good"
              };
            case "open_report_back":
              return {
                title: "Continue trial report-back",
                detail: "Review the five fixed evaluator choices or the exact unavailable status after all 15 checkpoints are recorded.",
                tone: "good"
              };
            case "open_follow_up":
              return {
                title: "Continue saved follow-up",
                detail: "Open the exact active category from the persisted report-back worklist.",
                tone: "warn"
              };
            case "start_evaluation":
              return {
                title: "Start self-guided evaluation",
                detail:
                  persistedReportBackReadout && persistedReportBackReadout.needsFollowUpCount > 0
                    ? `All five saved evaluator categories are answered. ${persistedReportBackReadout.needsFollowUpCount} follow-up ${persistedReportBackReadout.needsFollowUpCount === 1 ? "finding remains" : "findings remain"} visible while you begin the six-step evaluation${syntheticTrialEvaluationPersistenceAllowed ? "; this browser will remember the next step" : " for this session"}.`
                    : syntheticTrialEvaluationPersistenceAllowed
                      ? "All five saved evaluator categories are clear. Begin the six-step evaluation; this browser will remember the next step."
                      : "All five saved evaluator categories are clear. Begin the six-step evaluation for this session.",
                tone: "good"
              };
            case "resume_evaluation":
              return {
                title: "Resume self-guided evaluation",
                detail:
                  syntheticTrialEvaluationRunPersistence.status === "saved"
                    ? "Return to the exact browser-saved evaluation step for this verified actor and workspace."
                    : "Return to the exact active evaluation step for this actor and workspace.",
                tone: "good"
              };
            case "open_readout":
              return {
                title: "Open your Trial Readout",
                detail:
                  syntheticTrialEvaluationRunPersistence.status === "saved"
                    ? "The browser-saved evaluation is complete. Review the existing workspace readout and closed boundaries."
                    : "The evaluation is complete for this session. Review the existing workspace readout and closed boundaries.",
                tone: "good"
              };
            default:
              return {
                title: "Trial progress unavailable",
                detail: "The active workspace remains visible, but the next safe step could not be verified.",
                tone: workspaceContinuation.label.startsWith("Checking") ? "neutral" : "danger"
              };
          }
        })();
        return {
          action: workspaceContinuation.kind === "blocked" ? "blocked" : "continue_workspace",
          eyebrowLabel: "Internal Synthetic Test",
          title: continuationCopy.title,
          detail: continuationCopy.detail,
          progressLabel: workspaceContinuation.label,
          actionLabel: workspaceContinuation.label,
          contextLabel: "Workspace",
          contextValue: trialWorkspaceRuntimeSummary.status,
          boundaryLabel:
            trialWorkspaceRuntimeFeedback ??
            "Sample data for this workspace only. Sending, uploads, exchange, AI, production, and PHI use remain unavailable.",
          tone: continuationCopy.tone,
          disabled: workspaceContinuation.disabled
        };
      }
      case "unavailable":
        if (!trialWorkspaceClient) {
          if (browserDemoOnly) {
            return {
              action: "open_local_demo",
              eyebrowLabel: "Browser-only synthetic demo",
              title: "Start guided onboarding",
              detail:
                "Learn the sample workflow, then review a fixed synthetic packet without creating a workspace or saving progress.",
              progressLabel: "Ready to explore",
              actionLabel: "Start guided onboarding",
              contextLabel: "Demo preset",
              contextValue: demoEntry.packetLabel,
              boundaryLabel:
                "Session only. No workspace or backend changes. Production actions remain closed; no clinic case, invite, route, approval, upload, AI action, or send state is created.",
              tone: "good",
              disabled: false
            };
          }
          return {
            action: "open_local_demo",
            eyebrowLabel: "Internal Synthetic Test",
            title: demoEntry.title,
            detail: demoEntry.detail,
            progressLabel: demoEntry.progressLabel,
            actionLabel: demoEntry.actionLabel,
            contextLabel: "Demo preset",
            contextValue: demoEntry.packetLabel,
            boundaryLabel: `${demoEntryStorageLabel}. No clinic case, invite, route, approval, or send state is created.`,
            tone: demoEntry.tone,
            disabled: false
          };
        }
        return {
          action: "blocked",
          eyebrowLabel: "Internal Synthetic Test",
          title: "Trial workspace unavailable",
          detail: "The signed-in workspace setup flow is unavailable, so no local trial fallback is opened.",
          progressLabel: "Runtime unavailable",
          actionLabel: "Workspace unavailable",
          contextLabel: "Workspace",
          contextValue: trialWorkspaceRuntimeSummary.status,
          boundaryLabel: "Create, join, local fallback, progress, and workspace actions remain closed until backend scope is verified.",
          tone: "warn",
          disabled: true
        };
    }
  })();
  const trialHomeAccessLabel = browserDemoOnly
    ? "Guided browser demo"
    : !canManageTrialWorkspace
    ? "Read-only viewer"
    : activeTrialWorkspaceMembershipRole === "owner"
      ? "Workspace owner"
      : activeTrialWorkspaceMembershipRole === "operator"
        ? "Trial participant"
        : "Workspace manager";
  const trialHomeWorkspaceLabel = browserDemoOnly
    ? "No workspace | Session only"
    : currentTrialWorkspaceRuntime.status === "ready"
      ? trialWorkspaceSnapshotRequired
        ? verifiedTrialWorkspaceSnapshot
          ? "Verified synthetic workspace"
          : "Verifying synthetic workspace"
        : "Active synthetic workspace"
      : currentTrialWorkspaceRuntime.status === "empty"
        ? "Not created"
        : trialWorkspaceRuntimeSummary.status;
  const trialHomeHandoffLabel =
    ownerParticipantStage === "readout"
      ? "Tester at Readout"
      : ownerParticipantStage === "report_back"
        ? "Tester at Report-Back"
        : ownerParticipantStage === "review"
          ? "Tester reviewing"
          : ownerParticipantStage === "setup"
            ? "Tester in Setup"
            : ownerParticipantStage === "joined"
              ? "Tester joined"
    : verifiedTrialWorkspaceSnapshot?.participantStatus === "joined"
      ? "Tester joined"
      : verifiedTrialWorkspaceSnapshot?.participantStatus === "claim_pending"
        ? currentCreatedInvitationClaimCode
          ? "Code visible once"
          : "Replacement required"
        : verifiedTrialWorkspaceSnapshot?.participantStatus === "not_invited"
          ? "No participant yet"
          : trialHomeOwnerInvitationUnverified
      ? currentTrialInvitationRuntime.status === "loading"
        ? "Checking handoff"
        : "Handoff unavailable"
      : activeTrialWorkspaceMembershipRole === "operator" || acceptedTrialInvitation
      ? "Participant joined"
      : pendingTrialInvitation
        ? currentCreatedInvitationClaimCode
          ? "Code visible once"
          : "Replacement required"
        : currentTrialWorkspaceRuntime.status === "empty"
          ? "Create or join"
          : canManageOwnerTrialWorkspace
            ? "No participant yet"
            : "Not available";
  const trialHomeContextLabel = trialWorkspaceClient ? "Handoff" : primaryTrialEntry.contextLabel;
  const trialHomeContextValue = trialWorkspaceClient
    ? currentFollowUpRetest
      ? `Follow-up retest | ${trialHomeHandoffLabel}`
      : trialHomeHandoffLabel
    : primaryTrialEntry.contextValue;
  const trialHomeOnboardingComplete =
    currentTrialWorkspaceRuntime.status === "ready" &&
    (trialWorkspaceSnapshotRequired
      ? verifiedTrialWorkspaceSnapshot?.onboardingProgress.completedStepIds.length ===
        caseProofOnboardingSteps.length
      : currentOnboardingProgressRuntime.status === "ready" &&
        onboardingCompletedCount === caseProofOnboardingSteps.length);
  const trialHomeReviewComplete =
    trialHomeOnboardingComplete &&
    (trialWorkspaceSnapshotRequired
      ? verifiedTrialWorkspaceSnapshot?.reviewProgress.every(
          (progress) =>
            progress.completedCheckpointIds.length ===
            CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length
        ) === true &&
        verifiedTrialWorkspaceSnapshot.handoffRehearsals.every(
          (rehearsal) => rehearsal.state === "rehearsal_recorded"
        )
      : syntheticTrialWorkspaceReadout?.recordedCheckpoints === 15 &&
        syntheticTrialWorkspaceReadout.fullyRecordedPackets === 3 &&
        syntheticTrialWorkspaceReadout.allCheckpointsRecorded &&
        (!syntheticTrialHandoffRehearsalGateEnabled ||
          syntheticTrialHandoffRehearsalQueue?.allRecorded === true));
  const trialHomeReportBackComplete =
    trialHomeReviewComplete &&
    (trialWorkspaceSnapshotRequired
      ? verifiedTrialWorkspaceSnapshot?.reportBackState === "ready" &&
        verifiedTrialWorkspaceSnapshot.reportBack !== null &&
        [
          verifiedTrialWorkspaceSnapshot.reportBack.workflowClarity,
          verifiedTrialWorkspaceSnapshot.reportBack.packetEvidenceClarity,
          verifiedTrialWorkspaceSnapshot.reportBack.missingInformationClarity,
          verifiedTrialWorkspaceSnapshot.reportBack.routeOwnerClarity,
          verifiedTrialWorkspaceSnapshot.reportBack.trialReadoutClarity
        ].every((choice) => choice !== "unanswered")
      : currentReportBackRuntime.status === "ready" &&
        persistedReportBackReadout?.persisted === true &&
        persistedReportBackReadout.answeredCount === 5 &&
        persistedReportBackReadout.unansweredCount === 0 &&
        trialFollowUpWorklist?.openItemCount === persistedReportBackReadout.needsFollowUpCount &&
        trialFollowUpWorklist.items.every((item) => item.choice === "needs_follow_up"));
  const trialHomeReportBackNeedsFollowUp = trialWorkspaceSnapshotRequired
    ? verifiedTrialWorkspaceSnapshot?.reportBack !== null &&
      verifiedTrialWorkspaceSnapshot?.reportBack !== undefined &&
      [
        verifiedTrialWorkspaceSnapshot.reportBack.workflowClarity,
        verifiedTrialWorkspaceSnapshot.reportBack.packetEvidenceClarity,
        verifiedTrialWorkspaceSnapshot.reportBack.missingInformationClarity,
        verifiedTrialWorkspaceSnapshot.reportBack.routeOwnerClarity,
        verifiedTrialWorkspaceSnapshot.reportBack.trialReadoutClarity
      ].some((choice) => choice === "needs_follow_up")
    : (persistedReportBackReadout?.needsFollowUpCount ?? 0) > 0;
  const ownerParticipantStageIndex = getCaseProofParticipantStageIndex(ownerParticipantStage);
  const trialHomeCurrentStageIndex =
    ownerParticipantStageIndex !== null
      ? ownerParticipantStageIndex
      : trialWorkspaceSnapshotBlock !== null ||
    primaryTrialEntry.action === "replace_hidden_code" ||
    trialHomeOwnerInvitationUnverified ||
    currentTrialWorkspaceRuntime.status !== "ready"
      ? 0
      : canManageOwnerTrialWorkspace &&
          (primaryTrialEntry.action === "prepare_owner_review" ||
            primaryTrialEntry.action === "mark_owner_reviewed" ||
            primaryTrialEntry.action === "create_claim_code")
        ? 0
      : !trialHomeOnboardingComplete
        ? 1
        : !trialHomeReviewComplete
          ? 2
          : !trialHomeReportBackComplete
            ? 3
            : 4;
  const visibleTrialStageLabels = browserDemoOnly
    ? ["Onboarding", "Sample packet", "Readout"]
    : caseProofTrialStageLabels;
  const trialHomeStages = visibleTrialStageLabels.map((label, index) => {
    const completed = index < trialHomeCurrentStageIndex || (index === 4 && syntheticTrialEvaluationRunComplete);
    const current = index === trialHomeCurrentStageIndex && !completed;
    const state = completed
      ? "complete"
      : current && primaryTrialEntry.action === "blocked"
        ? "blocked"
        : current
          ? "current"
          : "upcoming";
    return {
      label,
      state,
      statusLabel:
        state === "complete"
          ? index === 3 && trialHomeReportBackNeedsFollowUp
            ? "Answered"
            : "Complete"
          : state === "blocked"
            ? "Needs attention"
            : state === "current"
              ? "Current"
              : "Upcoming"
    } as const;
  });
  const activatePrimaryTrialEntry = () => {
    if (primaryTrialEntry.disabled) {
      return;
    }
    switch (primaryTrialEntry.action) {
      case "create_workspace":
        void createSyntheticTrialWorkspace();
        return;
      case "continue_workspace":
        continueSyntheticTrialWorkspace();
        return;
      case "prepare_owner_review":
        void prepareInternalInvitePreview();
        return;
      case "mark_owner_reviewed":
        markInternalInvitePreviewReviewed();
        return;
      case "create_claim_code":
        void createInternalClaimCode();
        return;
      case "copy_tester_handoff":
        void copyInternalTesterHandoff();
        return;
      case "refresh_owner_handoff":
        refreshOwnerHandoff();
        return;
      case "open_owner_readout":
        openInternalInvitePreview();
        return;
      case "prepare_follow_up_retest":
        void prepareFollowUpRetest();
        return;
      case "replace_hidden_code":
        void replaceHiddenInternalClaimCode();
        return;
      case "open_local_demo":
        if (browserDemoOnly) {
          setActiveModulePhase("start");
          openTrialModuleSection("caseproof-guided-onboarding");
        } else {
          openDemoFromEntryCue();
        }
        return;
      default:
        return;
    }
  };
  const showJoinClaimEntry = joinTrialWorkspacePathActive;
  const joinClaimStatusMessage =
    joinClaimFeedback ??
    "Manual code only. No public link, delivery channel, or account switcher is used for this join step.";
  const trialReadoutHandoff: {
    readonly title: string;
    readonly detail: string;
    readonly packetLabel: string;
    readonly checkpointLabel: string;
    readonly stateLabel: string;
    readonly tone: CaseProofTone;
  } = (() => {
    if (guidedReviewActive && guidedReviewAtFinalStep) {
      return {
        title: "Final checkpoint ready for readout",
        detail:
          "The five-step synthetic walkthrough is open at its final checkpoint. The readout is derived only; the trial is not marked complete or approved.",
        packetLabel: selectedSyntheticPacket.packetLabel,
        checkpointLabel: selectedActorScopedReviewProgress
          ? `${selectedReviewCheckpointCount} of 5 recorded | final step open`
          : `Step ${guidedReviewSteps.length} of ${guidedReviewSteps.length} open`,
        stateLabel: "Ready to inspect",
        tone: "good"
      };
    }
    if (guidedReviewActive) {
      return {
        title: "Guided review still in progress",
        detail:
          "Finish the synthetic walkthrough before using this readout as the final checkpoint handoff.",
        packetLabel: selectedSyntheticPacket.packetLabel,
        checkpointLabel: selectedActorScopedReviewProgress
          ? `${selectedReviewCheckpointCount} of 5 recorded | step ${guidedReviewStepIndex + 1} open`
          : `Step ${guidedReviewStepIndex + 1} of ${guidedReviewSteps.length} open`,
        stateLabel: "Keep reviewing",
        tone: "warn"
      };
    }
    if (selectedActorScopedReviewProgress) {
      const allRecorded =
        selectedReviewCheckpointCount === CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length;
      return {
        title: allRecorded
          ? "All packet review checkpoints recorded"
          : selectedReviewCheckpointCount > 0
            ? "Saved packet review available"
            : "Packet review ready to begin",
        detail: allRecorded
          ? "All five fixed checkpoints are recorded for this synthetic packet. This is not completion, acceptance, or approval."
          : selectedReviewCheckpointCount > 0
            ? "Continue this workspace's packet review from the first unrecorded checkpoint."
            : "Begin the five-step review; only fixed checkpoint IDs can be saved.",
        packetLabel: selectedSyntheticPacket.packetLabel,
        checkpointLabel: `${selectedReviewCheckpointCount} of 5 recorded`,
        stateLabel: allRecorded
          ? "Recorded for review"
          : selectedReviewCheckpointCount > 0
            ? "Continue review"
            : "Ready to review",
        tone: allRecorded ? "good" : selectedReviewCheckpointCount > 0 ? "warn" : "neutral"
      };
    }
    if (savedTrialWorkspaceDraft && savedTrialWorkspacePacket) {
      const savedStepLabel =
        savedTrialWorkspaceDraft.guidedStepIndex === null
          ? "Ready to begin"
          : `Step ${savedTrialWorkspaceDraft.guidedStepIndex + 1} of ${savedTrialWorkspaceGuidedStepCount} saved`;
      return {
        title: savedTrialWorkspaceAtFinalStep
          ? "Saved final checkpoint ready to reopen"
          : "Saved walkthrough checkpoint available",
        detail: savedTrialWorkspaceAtFinalStep
          ? "Reopen the saved final checkpoint before handing the synthetic proof to this readout. No completion or decision state is stored."
          : "Continue the saved synthetic walkthrough before treating this readout as the final checkpoint handoff.",
        packetLabel: savedTrialWorkspacePacket.packetLabel,
        checkpointLabel: savedStepLabel,
        stateLabel: savedTrialWorkspaceAtFinalStep ? "Reopen final step" : "Continue demo",
        tone: "warn"
      };
    }
    if (trialWorkspaceDraftMatchesSelection) {
      return {
        title: "Synthetic walkthrough ready to begin",
        detail: "Begin the five-step guided demo before opening its final checkpoint handoff.",
        packetLabel: selectedSyntheticPacket.packetLabel,
        checkpointLabel: "Setup ready",
        stateLabel: "Begin demo first",
        tone: "neutral"
      };
    }
    return {
      title: "Guided checkpoint not started",
      detail: "Start with the fixed synthetic preset before using the Trial Readout handoff.",
      packetLabel: selectedSyntheticPacket.packetLabel,
      checkpointLabel: "Not started",
      stateLabel: "Start demo first",
      tone: "neutral"
    };
  })();
  const guidedGettingStartedActive = activeTrialSectionTarget === "caseproof-getting-started";
  const guidedReportBackActive =
    activeTrialSectionTarget === "caseproof-trial-report-back" ||
    activeTrialSectionTarget === "caseproof-trial-readiness-questions" ||
    activeTrialSectionTarget?.startsWith("caseproof-report-back-choice-") === true;
  const guidedReadinessQuestionsActive = activeTrialSectionTarget === "caseproof-trial-readiness-questions";
  const guidedLabInviteActive = activeTrialSectionTarget === "caseproof-lab-invite";
  const guidedAccountLabsActive =
    activeTrialSectionTarget === "caseproof-accounts" || activeTrialSectionTarget === "caseproof-labs";

  return (
    <div className={`page-stack caseproof-module caseproof-module--${moduleView}`}>
      <header className="page-header">
        <div>
          <h1>CaseProof</h1>
          <span className="eyebrow-label">Doctor-office module</span>
          <p>Check that every lab case is complete before it ships.</p>
        </div>
        <div className="status-cluster">
          <ShieldCheck size={20} />
          <StatusPill tone="neutral">Demo mode — sample data only</StatusPill>
          <StatusPill tone={signals[0].tone}>{signals[0].status}</StatusPill>
        </div>
      </header>

      <div className="caseproof-view-switcher" role="group" aria-label="CaseProof view">
        <button
          type="button"
          className={moduleView === "guided" ? "is-active" : ""}
          aria-pressed={moduleView === "guided"}
          onClick={() => {
            setActiveTrialSectionTarget(null);
            changeModuleView("guided", true);
          }}
        >
          <Play size={17} />
          Trial
        </button>
        <button
          type="button"
          className={moduleView === "reference" ? "is-active" : ""}
          aria-pressed={moduleView === "reference"}
          onClick={() => {
            if (onOpenReference) {
              onOpenReference();
              return;
            }
            changeModuleView("reference", true);
          }}
        >
          <FolderOpen size={17} />
          Reference
        </button>
      </div>

      <CaseProofTrialHome
        entry={primaryTrialEntry}
        onActivateEntry={activatePrimaryTrialEntry}
        singlePrimaryAction={internalSyntheticTestMode}
        secondaryActionLabel={
          persistedReportBackReadout?.persisted ? "Review Trial Readout" : undefined
        }
        onSecondaryAction={
          persistedReportBackReadout?.persisted
            ? () => {
                setActiveModulePhase("review");
                openTrialModuleSection("caseproof-trial-readout");
              }
            : undefined
        }
        ownerActionLabel={
          currentTrialWorkspaceRuntime.status === "ready" &&
          syntheticWorkbenchReady &&
          canManageOwnerTrialWorkspace
            ? "Claim handoff"
            : undefined
        }
        onOwnerAction={
          currentTrialWorkspaceRuntime.status === "ready" &&
          syntheticWorkbenchReady &&
          canManageOwnerTrialWorkspace
            ? openInternalInvitePreview
            : undefined
        }
        workspaceActionLabel={
          currentTrialWorkspaceRuntime.status === "ready" && syntheticWorkbenchReady
            ? "Workspace details"
            : undefined
        }
        onWorkspaceAction={
          currentTrialWorkspaceRuntime.status === "ready" && syntheticWorkbenchReady
            ? () => openTrialModuleSection("caseproof-getting-started")
            : undefined
        }
        canChooseWorkspacePath={canChooseTrialWorkspacePath}
        workspacePath={trialWorkspacePath}
        lifecycleBusy={trialWorkspaceLifecycleBusy}
        onSelectWorkspacePath={(path) => {
          setTrialWorkspacePath(path);
          setJoinClaimFeedback(null);
        }}
        accessLabel={trialHomeAccessLabel}
        workspaceLabel={trialHomeWorkspaceLabel}
        contextLabel={trialHomeContextLabel}
        contextValue={trialHomeContextValue}
        stages={trialHomeStages}
        showJoinClaimEntry={showJoinClaimEntry}
        joinClaimBusy={joinClaimBusy}
        joinClaimCodeInputRef={joinClaimCodeInputRef}
        joinClaimCodeInput={joinClaimCodeInput}
        onJoinClaimCodeInputChange={(value) => {
          setJoinClaimCodeInput(value.toUpperCase());
          if (joinClaimFeedback) {
            setJoinClaimFeedback(null);
          }
        }}
        onJoinWithClaimCode={() => void joinSyntheticTrialWithClaimCode()}
        joinClaimStatusMessage={joinClaimStatusMessage}
      />

      <section
        className="content-band caseproof-summary-card"
        aria-label="CaseProof module summary"
        hidden={moduleView === "guided"}
      >
        <div className="section-heading">
          <div>
            <h2>Module overview</h2>
            <span>
              First-class CaseProof workspace; Dashboard and operational reports stay focused on clinical operations.
            </span>
          </div>
          <button type="button" onClick={onOpenSettings}>
            Open setup details
          </button>
        </div>
        <div className="metric-grid">
          <article className="metric-card metric-card--good">
            <span>Visible surface</span>
            <strong>CaseProof tab</strong>
            <small>Primary navigation module with one compact Dashboard shortcut.</small>
          </article>
          <article className="metric-card metric-card--neutral">
            <span>Freshness</span>
            <strong>{webBuildLabel}</strong>
            <small>Last web refresh {formatFreshnessDate(lastRefreshedAt)}</small>
          </article>
          <article className="metric-card metric-card--warn">
            <span>Next setup action</span>
            <strong>
              {currentTrialWorkspaceRuntime.status === "ready"
                ? "Continue synthetic trial"
                : currentTrialWorkspaceRuntime.status === "empty" && canManageTrialWorkspace
                  ? "Create or join synthetic workspace"
                  : "Review workspace status"}
            </strong>
            <small>{trialWorkspaceCapabilitySignal.detail}</small>
          </article>
        </div>
      </section>

      <section
        id="caseproof-synthetic-workbench"
        className="content-band caseproof-workbench caseproof-guided-core"
        aria-label="CaseProof synthetic trial workbench"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Synthetic Trial Workbench</h2>
            <span>Sample packet inbox for this workspace. Sending, uploads, exchange, and AI are unavailable.</span>
          </div>
          <StatusPill tone="good">{`${syntheticTrialPacketSummary.total} demo packets`}</StatusPill>
        </div>

        {renderActiveTrialFollowUpRecovery("caseproof-synthetic-workbench")}

        <div className="caseproof-workbench-summary" aria-label="Synthetic packet workbench status summary">
          <article>
            <span>Ready for review</span>
            <strong>{syntheticTrialPacketSummary.readyForReview}</strong>
          </article>
          <article>
            <span>Needs information</span>
            <strong>{syntheticTrialPacketSummary.needsInformation}</strong>
          </article>
          <article>
            <span>Reference complete</span>
            <strong>{syntheticTrialPacketSummary.referenceComplete}</strong>
          </article>
          <article>
            <span>Workspace availability</span>
            <strong>{trialWorkspaceCapabilitySignal.status}</strong>
          </article>
        </div>

        <div className="caseproof-workbench-filters" role="group" aria-label="Synthetic packet filters">
          {syntheticWorkbenchFilters.map((filter) => (
            <button
              key={filter.id}
              type="button"
              className={filter.id === syntheticWorkbenchFilter ? "is-active" : ""}
              aria-pressed={filter.id === syntheticWorkbenchFilter}
              disabled={!syntheticWorkbenchReady}
              onClick={() => selectSyntheticWorkbenchFilter(filter.id)}
            >
              <span>{filter.label}</span>
              <strong>{filter.count}</strong>
            </button>
          ))}
        </div>

        <section className="caseproof-workspace-preview" aria-label="Synthetic trial workspace draft">
          <div className="caseproof-workspace-preview-heading">
            <FlaskConical size={19} />
            <div>
              <span>Trial workspace entry draft</span>
              <strong>
                {syntheticWorkbenchReady
                  ? selectedSyntheticPacketPresentation.labLabel
                  : "Workspace summaries unavailable"}
              </strong>
            </div>
            <StatusPill tone={trialWorkspaceDraftStatusTone}>
              {trialWorkspaceDraftStatus}
            </StatusPill>
          </div>
          <div className="caseproof-workspace-preview-facts">
            <div>
              <span>Selected preset</span>
              <strong>{syntheticWorkbenchReady ? selectedSyntheticPacket.packetLabel : "Unavailable"}</strong>
            </div>
            <div>
              <span>Scenario</span>
              <strong>{syntheticWorkbenchReady ? selectedSyntheticPacket.readinessLabel : "Unavailable"}</strong>
            </div>
            <div>
              <span>Data</span>
              <strong>Synthetic only</strong>
            </div>
            <div>
              <span>Draft state</span>
              <strong>{trialWorkspaceDraftStateLabel}</strong>
            </div>
          </div>

          <div
            className={`caseproof-workspace-runtime caseproof-workspace-runtime--${trialWorkspaceRuntimeSummary.tone}`}
            aria-label="Synthetic workspace runtime"
          >
            <div className="caseproof-workspace-runtime-copy" role="status" aria-live="polite">
              <span>Backend workspace</span>
              <strong>{trialWorkspaceRuntimeSummary.status}</strong>
              <small>{trialWorkspaceRuntimeFeedback ?? trialWorkspaceRuntimeSummary.detail}</small>
            </div>
            <div className="caseproof-workspace-runtime-actions">
              {currentTrialWorkspaceRuntime.status === "ready" ? (
                <button
                  type="button"
                  onClick={continueSyntheticTrialWorkspace}
                  disabled={workspaceContinuation.disabled}
                >
                  <Play size={17} />
                  {workspaceContinuation.label}
                </button>
              ) : null}
              {syntheticStagingRehearsalEnabled ? (
                <button type="button" onClick={startSyntheticStagingRehearsal} disabled={trialWorkspaceRuntimeBusy}>
                  <Play size={17} />
                  Start staging rehearsal
                </button>
              ) : null}
              {currentTrialWorkspaceRuntime.status === "ready" && syntheticWorkbenchReady && canManageOwnerTrialWorkspace ? (
                <button
                  type="button"
                  onClick={openInternalInvitePreview}
                  disabled={trialWorkspaceRuntimeBusy}
                >
                  <ShieldCheck size={17} />
                  Claim handoff
                </button>
              ) : null}
              {currentTrialWorkspaceRuntime.status === "ready" && canManageOwnerTrialWorkspace ? (
                <button
                  type="button"
                  className="caseproof-workspace-remove-button"
                  onClick={() => void resetSyntheticTrialWorkspace()}
                  disabled={
                    trialWorkspaceRuntimeBusy ||
                    syntheticTrialEvaluationReceiptBusy ||
                    !activeTrialWorkspaceStateVerified
                  }
                >
                  <RotateCcw size={17} />
                  {trialWorkspaceRuntimeBusy ? "Resetting workspace" : "Reset workspace"}
                </button>
              ) : null}
            </div>
          </div>

          <section className="caseproof-workspace-case-summaries" aria-label="Workspace case summaries">
            <div className="caseproof-workspace-case-summaries-heading">
              <div>
                <span>Workspace case summaries</span>
                <strong>{trialCaseSummaryStatus.label}</strong>
              </div>
              <StatusPill tone={trialCaseSummaryStatus.tone}>Read only</StatusPill>
            </div>
            <p>
              {trialCaseSummaryStatus.detail}
              {actorScopedTrialCaseSummariesRuntime.status === "ready"
                ? " These verified rows drive the inbox and guided review below."
                : " The workbench stays closed until the active scope is verified."}
            </p>
            <small>No patient, provider, lab-routing, attachment, OCR, AI, or raw case payload is stored or returned here.</small>
          </section>

          {syntheticWorkbenchReady && trialWorkspaceDraftMatchesSelection && trialWorkspaceDraft ? (
            <section
              ref={trialWorkspaceDraftRef}
              className={`caseproof-workspace-draft-ready${
                savedTrialWorkspaceDraftMatchesSelection ? " is-saved" : ""
              }`}
              aria-label={
                savedTrialWorkspaceDraftMatchesSelection
                  ? "Saved synthetic trial workspace draft"
                  : "Prepared synthetic workspace entry preview"
              }
              tabIndex={-1}
            >
              <div className="caseproof-workspace-draft-heading">
                <div>
                  <span>
                    {savedTrialWorkspaceDraftMatchesSelection
                      ? savedGuidedReviewStepIndex === null
                        ? "Saved draft ready"
                        : savedGuidedReviewAtFinalStep
                          ? "Final guided checkpoint saved"
                          : `Continue at guided step ${savedGuidedReviewStepIndex + 1}`
                      : "Entry preview ready"}
                  </span>
                  <strong>{trialWorkspaceDraft.workspaceLabel}</strong>
                </div>
                <StatusPill tone={selectedSyntheticPacket.tone}>
                  {trialWorkspaceDraft.readinessLabel}
                </StatusPill>
              </div>
              <div className="caseproof-workspace-draft-facts">
                <div>
                  <span>Reviewer</span>
                  <strong>{trialWorkspaceDraft.reviewerLabel}</strong>
                </div>
                <div>
                  <span>Invite</span>
                  <strong>{trialWorkspaceDraft.inviteLabel}</strong>
                </div>
                <div>
                  <span>Provisioning</span>
                  <strong>{trialWorkspaceDraft.provisioningLabel}</strong>
                </div>
                <div>
                  <span>Staging</span>
                  <strong>{trialWorkspaceDraft.stagingLabel}</strong>
                </div>
              </div>
              <div
                className="caseproof-workspace-draft-checklist"
                role="list"
                aria-label="Workspace entry preview checklist"
              >
                {trialWorkspaceDraft.checklist.map((item) => (
                  <div
                    key={item.key}
                    className={`caseproof-workspace-draft-checklist-item--${item.tone}`}
                    role="listitem"
                  >
                    <span>{item.label}</span>
                    <strong>{item.statusLabel}</strong>
                  </div>
                ))}
              </div>
              <div className="caseproof-workspace-draft-next">
                <span>Next safe action</span>
                <strong>{trialWorkspaceDraft.nextAction}</strong>
              </div>
              <div className="caseproof-workspace-preview-actions">
                {canSavePreparedTrialWorkspaceDraft && !savedTrialWorkspaceDraftMatchesSelection ? (
                  <button type="button" onClick={savePreparedTrialWorkspaceDraft}>
                    <Save size={17} />
                    Save draft locally
                  </button>
                ) : null}
                <button type="button" onClick={beginGuidedReview}>
                  {guidedReviewActive ? <RotateCcw size={17} /> : <Play size={17} />}
                  {guidedReviewLaunchLabel}
                </button>
                {savedTrialWorkspaceDraftMatchesSelection ? (
                  <button
                    type="button"
                    className="caseproof-workspace-remove-button"
                    onClick={removeSavedTrialWorkspaceDraft}
                  >
                    <Trash2 size={17} />
                    Remove saved draft
                  </button>
                ) : (
                  <button type="button" onClick={resetPreparedTrialWorkspacePreview}>
                    <RotateCcw size={17} />
                    Reset preview
                  </button>
                )}
              </div>
            </section>
          ) : syntheticWorkbenchReady ? (
            <div className="caseproof-workspace-draft-empty">
              <div>
                <strong>
                  {savedTrialWorkspaceDraft ? "Saved draft belongs to another preset" : "Entry preview not prepared"}
                </strong>
                <span>
                  {savedTrialWorkspaceDraft
                    ? `${savedTrialWorkspaceDraft.packetLabel} remains unchanged until you open or remove it. Preparing this preset will not overwrite it.`
                    : "The selected packet remains a fixed synthetic preset."}
                </span>
              </div>
              <div className="caseproof-workspace-draft-empty-actions">
                {savedTrialWorkspaceDraft ? (
                  <button type="button" onClick={openSavedTrialWorkspaceDraft}>
                    <FolderOpen size={17} />
                    Open saved draft
                  </button>
                ) : null}
                <button
                  ref={prepareTrialWorkspaceButtonRef}
                  type="button"
                  onClick={prepareTrialWorkspacePreview}
                >
                  <ClipboardCheck size={17} />
                  {savedTrialWorkspaceDraft ? "Prepare new preview" : "Prepare entry preview"}
                </button>
                {savedTrialWorkspaceDraft ? (
                  <button
                    type="button"
                    className="caseproof-workspace-remove-button"
                    onClick={removeSavedTrialWorkspaceDraft}
                  >
                    <Trash2 size={17} />
                    Remove saved draft
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="caseproof-workspace-draft-empty" role="status">
              <div>
                <strong>Workspace workflow unavailable</strong>
                <span>
                  The active actor and workspace summaries could not be verified. No fallback packet is opened.
                </span>
              </div>
            </div>
          )}

          <div
            className="caseproof-workspace-persistence-note"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <Save size={16} aria-hidden="true" />
            <span>{visiblePersistenceMessage}</span>
          </div>
          <small>
            {currentTrialWorkspaceRuntime.status === "ready"
              ? `The backend stores only this synthetic demo workspace with ${
                  activeTrialWorkspaceMembershipRole === "operator" ? "operator" : "owner"
                } membership plus bounded onboarding, review, report-back, claim-handoff records, and one synthetic manual-review lab preview. No case, upload, routing decision, exchange, or delivery channel is created.`
              : "No backend workspace, account, membership, invite, or delivery state is created."}
            {syntheticDraftPersistenceAllowed
              ? " Local saving stores only a fixed synthetic packet label, save time, and guided-step pointer in this browser."
              : ""}
          </small>
        </section>

        <section
          className="caseproof-workspace-review-queue"
          role="region"
          aria-label="Synthetic workspace packet review progress"
        >
          <div className="caseproof-workspace-review-queue-heading">
            <div>
              <Workflow size={19} aria-hidden="true" />
              <div>
                <span>Workspace review queue</span>
                <h3>Three-packet review progress</h3>
              </div>
            </div>
            <StatusPill
              tone={
                syntheticTrialReviewQueue
                  ? syntheticTrialReviewQueue.allPacketsRecorded
                    ? "good"
                    : "warn"
                  : activeTrialWorkspaceId
                    ? actorScopedTrialReviewProgressRuntime.status === "loading" ||
                      actorScopedTrialCaseSummariesRuntime.status === "loading"
                      ? "neutral"
                      : "danger"
                    : "neutral"
              }
            >
              {syntheticTrialReviewQueue
                ? syntheticTrialReviewQueue.allPacketsRecorded
                  ? "All recorded"
                  : "Review in progress"
                : activeTrialWorkspaceId
                  ? actorScopedTrialReviewProgressRuntime.status === "loading" ||
                    actorScopedTrialCaseSummariesRuntime.status === "loading"
                    ? "Checking"
                    : "Unavailable"
                  : "Workspace required"}
            </StatusPill>
          </div>
          {syntheticTrialReviewQueue ? (
            <>
              <progress
                aria-label="Recorded workspace review checkpoints"
                max={15}
                value={syntheticTrialReviewQueue.recordedCheckpoints}
              />
              <div className="caseproof-workspace-review-queue-facts">
                <div>
                  <span>Review checkpoints</span>
                  <strong>{`${syntheticTrialReviewQueue.recordedCheckpoints} of 15 recorded`}</strong>
                </div>
                <div>
                  <span>Packets reviewed</span>
                  <strong>{`${syntheticTrialReviewQueue.reviewedPackets} of 3 fully reviewed`}</strong>
                </div>
                <div>
                  <span>Next review</span>
                  <strong>
                    {syntheticTrialReviewQueue.allPacketsRecorded
                      ? syntheticTrialHandoffRehearsalGateEnabled
                        ? syntheticTrialHandoffRehearsalQueue?.allRecorded
                          ? "Open the trial readout"
                          : firstPendingTrialHandoffPacket && firstPendingTrialHandoffRehearsal
                            ? `${firstPendingTrialHandoffPacket.packetLabel} | Manual-handoff rehearsal`
                            : "Rehearsal progress unavailable"
                        : "Open the trial readout"
                      : nextTrialReviewPacket && nextTrialReviewCheckpointLabel
                        ? `${nextTrialReviewPacket.packetLabel} | ${nextTrialReviewCheckpointLabel}`
                        : "Unavailable"}
                  </strong>
                </div>
              </div>
              <div className="caseproof-workspace-review-queue-action">
                <p>
                  {syntheticTrialReviewQueue.allPacketsRecorded
                    ? syntheticTrialHandoffRehearsalGateEnabled
                      ? syntheticTrialHandoffRehearsalQueue?.allRecorded
                        ? "All 15 fixed checkpoints and all three synthetic rehearsals are recorded. Continue to the readout."
                        : syntheticTrialHandoffRehearsalQueue
                          ? "All 15 fixed checkpoints are recorded. Continue through each synthetic manual-handoff rehearsal before Report-Back."
                          : "All 15 fixed checkpoints are recorded, but the exact three-packet rehearsal state is unavailable."
                      : "All 15 fixed checkpoints are recorded across the three synthetic packets. This remains a human review handoff, not completion or approval."
                    : `Continue at the first missing checkpoint without changing any saved review state.`}
                </p>
                <button
                  type="button"
                  disabled={
                    trialHandoffRehearsalBusy ||
                    (syntheticTrialReviewQueue.allPacketsRecorded &&
                      syntheticTrialHandoffRehearsalGateEnabled &&
                      !syntheticTrialHandoffRehearsalQueue)
                  }
                  onClick={continueWorkspacePacketReview}
                >
                  {syntheticTrialReviewQueue.allPacketsRecorded ? (
                    <FolderOpen size={17} aria-hidden="true" />
                  ) : (
                    <Play size={17} aria-hidden="true" />
                  )}
                  {syntheticTrialReviewQueue.allPacketsRecorded
                    ? syntheticTrialHandoffRehearsalGateEnabled &&
                      !syntheticTrialHandoffRehearsalQueue?.allRecorded
                      ? firstPendingTrialHandoffPacket && firstPendingTrialHandoffRehearsal
                        ? `${
                            firstPendingTrialHandoffRehearsal.state === "not_started"
                              ? "Prepare"
                              : "Record"
                          } ${firstPendingTrialHandoffPacket.packetLabel} rehearsal`
                        : "Rehearsal progress unavailable"
                      : "Open Trial Readout"
                    : `${canManageTrialWorkspace ? "Continue" : "View"} ${
                        nextTrialReviewPacket?.packetLabel ?? "next packet"
                      }`}
                </button>
              </div>
            </>
          ) : (
            <div className="caseproof-workspace-review-queue-unavailable" role="status">
              <strong>{activeTrialWorkspaceId ? "Review progress unavailable" : "Synthetic workspace required"}</strong>
              <span>
                {activeTrialWorkspaceId
                  ? actorScopedTrialReviewProgressRuntime.status === "loading" ||
                    actorScopedTrialCaseSummariesRuntime.status === "loading"
                    ? "Checking the complete three-packet review for this workspace. No fallback progress is shown."
                    : "The complete three-packet review could not be verified. No fallback count or continuation action is shown."
                  : "Create or continue an isolated synthetic workspace to load its review queue."}
              </span>
            </div>
          )}
          <small>
            Derived from fixed synthetic summary and checkpoint records only. Recording does not create completion,
            acceptance, approval, routing, staging, or pilot state.
          </small>
        </section>

        {syntheticWorkbenchReady ? (
        <div className="caseproof-workbench-layout">
          <div className="caseproof-workbench-inbox" aria-label="Synthetic demo packet inbox">
            <div className="caseproof-workbench-label">
              <div>
                <FlaskConical size={18} />
                <h3>Demo packet inbox</h3>
              </div>
              <span>{activeTrialWorkspaceId ? "Current workspace" : "Fixed local demo"}</span>
            </div>
            <div className="caseproof-worklist">
              {visibleSyntheticTrialPackets.map((packet) => {
                const selected = packet.packetLabel === selectedSyntheticPacket.packetLabel;
                const packetDisplayOrder =
                  syntheticTrialPackets.findIndex(
                    (candidate) => candidate.packetLabel === packet.packetLabel
                  ) + 1;
                const packetReviewProgress = actorScopedReviewProgressReady
                  ? actorScopedTrialReviewProgressRuntime.progress.find(
                      (progress) => progress.displayOrder === packetDisplayOrder
                    )
                  : null;
                return (
                  <button
                    key={packet.packetLabel}
                    type="button"
                    className={`caseproof-worklist-button${selected ? " is-selected" : ""}`}
                    aria-pressed={selected}
                    aria-label={`Open ${packet.packetLabel}`}
                    onClick={() => selectSyntheticTrialPacket(packet.packetLabel)}
                  >
                    <span className="caseproof-worklist-title">
                      <strong>{packet.summaryLabel}</strong>
                      <StatusPill tone={packet.tone}>{packet.readinessLabel}</StatusPill>
                    </span>
                    <span>{`${packet.packetLabel} | ${packet.caseTypeLabel}`}</span>
                    <small>
                      {`${packet.priorityLabel} priority | ${packet.stageLabel}`}
                      {packetReviewProgress
                        ? ` | ${packetReviewProgress.completedCheckpointIds.length} of 5 recorded`
                        : ""}
                    </small>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          <section
            className="caseproof-workbench-detail"
            aria-label="Selected synthetic packet detail"
          >
            <div className="caseproof-workbench-detail-heading">
              <div>
                <span>{`Selected workspace summary | ${selectedSyntheticPacket.packetLabel}`}</span>
                <h3>{selectedSyntheticPacket.summaryLabel}</h3>
              </div>
              <StatusPill tone={selectedSyntheticPacket.tone}>{selectedSyntheticPacket.readinessLabel}</StatusPill>
            </div>

            <div className="caseproof-workbench-facts">
              <div>
                <span>Synthetic source</span>
                <strong>{selectedSyntheticPacket.clinicLabel}</strong>
              </div>
              <div>
                <span>Workspace lane</span>
                <strong>{selectedSyntheticPacketPresentation.labLabel}</strong>
              </div>
              {activeTrialWorkspaceId ? (
                <div>
                  <span>Route posture</span>
                  <strong>
                    {selectedManualLabRoute?.postureLabel ?? "Manual-review route unavailable"}
                  </strong>
                </div>
              ) : null}
              <div>
                <span>Case type</span>
                <strong>{selectedSyntheticPacket.caseTypeLabel}</strong>
              </div>
              <div>
                <span>Priority</span>
                <strong>{selectedSyntheticPacket.priorityLabel}</strong>
              </div>
              <div>
                <span>Packet stage</span>
                <strong>{selectedSyntheticPacket.stageLabel}</strong>
              </div>
            </div>

            <div className="caseproof-workbench-journey" aria-label="Selected packet journey">
              <div className="caseproof-workbench-journey-heading">
                <Workflow size={18} />
                <h4>Packet journey</h4>
              </div>
              <ol>
                {selectedSyntheticPacket.journey.map((step, index) => (
                  <li key={step.key} className={`caseproof-workbench-journey-step--${step.tone}`}>
                    <span>{index + 1}</span>
                    <div>
                      <small>{step.label}</small>
                      <strong>{step.statusLabel}</strong>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {guidedReviewActive ? (
              <section className="caseproof-guided-review" aria-label="Guided synthetic packet review">
                <div className="caseproof-guided-review-progress" aria-live="polite">
                  <div>
                    <span>
                      {`Step ${guidedReviewStepIndex + 1} of ${guidedReviewSteps.length} | ${
                        activeTrialWorkspaceId
                          ? selectedActorScopedReviewProgress
                            ? `${selectedReviewCheckpointCount} of 5 recorded`
                            : "Progress unavailable"
                          : savedTrialWorkspaceDraftMatchesSelection
                            ? "Saved locally"
                            : "Session only"
                      }`}
                    </span>
                    <strong>{activeGuidedReviewStep.label}</strong>
                  </div>
                  <progress
                    aria-label={`Guided demo progress: step ${guidedReviewStepIndex + 1} of ${guidedReviewSteps.length}`}
                    max={guidedReviewSteps.length}
                    value={guidedReviewStepIndex + 1}
                  />
                </div>

                <div className="caseproof-guided-review-steps" role="group" aria-label="Guided demo steps">
                  {guidedReviewSteps.map((step, index) => {
                    const recorded = selectedCompletedReviewCheckpointIds.includes(
                      step.key as CaseProofSyntheticTrialReviewCheckpointId
                    );
                    return (
                      <button
                        key={step.key}
                        type="button"
                        className={`${index === guidedReviewStepIndex ? "is-active" : ""}${
                          recorded ? " is-recorded" : ""
                        }`}
                        aria-pressed={index === guidedReviewStepIndex}
                        aria-label={`Open guided step ${index + 1}: ${step.label}${
                          recorded ? ", recorded" : ""
                        }`}
                        onClick={() => openGuidedReviewStep(index)}
                      >
                        <span>{index + 1}</span>
                        <small>{step.label}</small>
                      </button>
                    );
                  })}
                </div>

                <div className="caseproof-guided-review-card">
                  <div className="caseproof-guided-review-card-heading">
                    <div>
                      <span>Review focus</span>
                      <h4 ref={guidedReviewHeadingRef} tabIndex={-1}>
                        {activeGuidedReviewStep.reviewPrompt}
                      </h4>
                    </div>
                    <StatusPill tone={activeGuidedReviewStep.tone}>
                      {activeGuidedReviewStep.statusLabel}
                    </StatusPill>
                  </div>
                  <div className="caseproof-guided-review-evidence">
                    <div>
                      <span>Evidence in this packet</span>
                      <strong>{activeGuidedReviewStep.evidenceLabel}</strong>
                    </div>
                    <div>
                      <span>What this means</span>
                      <strong>{activeGuidedReviewStep.outcomeLabel}</strong>
                    </div>
                  </div>
                  {activeTrialWorkspaceId ? (
                    <fieldset
                      className="caseproof-guided-review-checkpoint"
                      disabled={
                        reviewCheckpointControlDisabled || selectedReviewCheckpointInspectionClosed
                      }
                    >
                      <legend>Workspace review checkpoint</legend>
                      <label>
                        <input
                          type="checkbox"
                          checked={selectedReviewCheckpointComplete}
                          onChange={() => {
                            if (activeReviewCheckpointId) {
                              void toggleReviewCheckpoint(activeReviewCheckpointId);
                            }
                          }}
                        />
                        <span>{`Record ${activeGuidedReviewStep.label.toLowerCase()} as reviewed`}</span>
                      </label>
                      <small role="status" aria-live="polite">
                        {trialReviewProgressBusy
                          ? "Saving checkpoint..."
                          : trialReviewProgressFeedback ??
                            (selectedActorScopedReviewProgress
                              ? canManageTrialWorkspace
                                ? `${selectedReviewCheckpointCount} of 5 fixed checkpoints are recorded for this packet.`
                                : `${selectedReviewCheckpointCount} of 5 fixed checkpoints are visible; this role is read-only.`
                              : "Checkpoint state is unavailable until the actor, workspace, and packet scope are verified.")}
                      </small>
                    </fieldset>
                  ) : null}
                  {syntheticTrialMissingInformationResolutionGateEnabled &&
                  activeTrialWorkspaceMembershipRole === "operator" &&
                  selectedSyntheticPacketDisplayOrder === 1 &&
                  selectedMissingInformationCheckpointRecorded ? (
                    <section
                      className="caseproof-missing-information-resolution"
                      aria-label="Synthetic missing-information resolution"
                    >
                      <div>
                        <span>Participant exercise</span>
                        <h4>Synthetic missing-information resolution</h4>
                        <p>
                          Record that you completed this fixed synthetic exercise. This does not
                          change packet data, send anything, or approve the case.
                        </p>
                      </div>
                      {selectedMissingInformationResolutionRecorded ? (
                        <StatusPill tone="good">Recorded</StatusPill>
                      ) : (
                        <button
                          type="button"
                          className="primary-button"
                          disabled={
                            trialMissingInformationResolutionBusy ||
                            actorScopedTrialMissingInformationResolutionRuntime.status !== "ready"
                          }
                          onClick={() => void recordSelectedMissingInformationResolution()}
                        >
                          <ClipboardCheck size={18} aria-hidden="true" />
                          {trialMissingInformationResolutionBusy
                            ? "Recording..."
                            : "Record synthetic resolution"}
                        </button>
                      )}
                      <small role="status" aria-live="polite">
                        {trialMissingInformationResolutionFeedback ??
                          (selectedMissingInformationResolutionRecorded
                            ? syntheticTrialProductionHoldChoiceGateEnabled
                              ? "Synthetic resolution recorded. Choose a synthetic production-hold action before route review."
                              : "Synthetic resolution recorded. Continue packet review."
                            : actorScopedTrialMissingInformationResolutionRuntime.status === "loading"
                              ? "Checking backend resolution state..."
                              : actorScopedTrialMissingInformationResolutionRuntime.status === "error"
                                ? "Resolution state is unavailable. Review remains closed."
                                : "This completion record contains fixed synthetic metadata only.")}
                      </small>
                    </section>
                  ) : null}
                  {syntheticTrialProductionHoldChoiceGateEnabled &&
                  activeTrialWorkspaceMembershipRole === "operator" &&
                  selectedSyntheticPacketDisplayOrder === 1 &&
                  selectedMissingInformationResolutionRecorded ? (
                    <section
                      className="caseproof-missing-information-resolution"
                      aria-label="Synthetic production-hold choice"
                    >
                      <div>
                        <span>Participant exercise</span>
                        <h4>Synthetic production-hold choice</h4>
                        <p>
                          Choose one fixed synthetic exercise action. This does not change packet
                          data, place a real clinical hold, send anything, contact a lab, or
                          approve the case.
                        </p>
                      </div>
                      {participantProductionHoldChoice?.choice === "continue_human_review" ? (
                        <StatusPill tone="good">Continue recorded</StatusPill>
                      ) : participantProductionHoldChoice?.choice ===
                        "hold_for_missing_information" ? (
                        <StatusPill tone="warn">Held</StatusPill>
                      ) : null}
                      {participantProductionHoldChoice?.choice !== "continue_human_review" ? (
                        <div className="caseproof-onboarding-step-list">
                          {participantProductionHoldChoice?.choice !==
                          "hold_for_missing_information" ? (
                            <button
                              type="button"
                              disabled={
                                trialProductionHoldChoiceBusy ||
                                actorScopedTrialProductionHoldChoiceRuntime.status !== "ready"
                              }
                              onClick={() =>
                                void recordSelectedProductionHoldChoice(
                                  "hold_for_missing_information"
                                )
                              }
                            >
                              {trialProductionHoldChoiceBusy
                                ? "Recording..."
                                : "Hold for missing information"}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="primary-button"
                            disabled={
                              trialProductionHoldChoiceBusy ||
                              actorScopedTrialProductionHoldChoiceRuntime.status !== "ready"
                            }
                            onClick={() =>
                              void recordSelectedProductionHoldChoice("continue_human_review")
                            }
                          >
                            {trialProductionHoldChoiceBusy
                              ? "Recording..."
                              : "Continue human review"}
                          </button>
                        </div>
                      ) : null}
                      <small role="status" aria-live="polite">
                        {trialProductionHoldChoiceFeedback ??
                          (participantProductionHoldChoice?.choice === "continue_human_review"
                            ? "Synthetic continue recorded. You may record route and human-ownership review for this packet."
                            : participantProductionHoldChoice?.choice ===
                                "hold_for_missing_information"
                              ? "Synthetic hold recorded. Route and human-ownership review stay closed until you choose Continue human review."
                              : actorScopedTrialProductionHoldChoiceRuntime.status === "loading"
                                ? "Checking backend production-hold state..."
                                : actorScopedTrialProductionHoldChoiceRuntime.status === "error"
                                  ? "Production-hold state is unavailable. Later Review remains closed."
                                  : "This choice contains fixed synthetic metadata only.")}
                      </small>
                    </section>
                  ) : null}
                  {guidedReviewAtFinalStep ? (
                    <div
                      ref={trialTerminalReadoutRef}
                      className="caseproof-trial-terminal-readout"
                      role="region"
                      aria-label="Synthetic trial terminal readout"
                      aria-live="polite"
                      tabIndex={-1}
                    >
                      <div className="caseproof-trial-terminal-readout-heading">
                        <ClipboardCheck size={20} />
                        <div>
                          <span>Final guided checkpoint reached</span>
                          <h4>Synthetic Trial Readout</h4>
                        </div>
                        <StatusPill tone={selectedSyntheticPacket.tone}>
                          {selectedSyntheticPacket.readinessLabel}
                        </StatusPill>
                      </div>
                      <div className="caseproof-trial-terminal-readout-facts">
                        <div>
                          <span>Workspace summary</span>
                          <strong>{selectedSyntheticPacket.summaryLabel}</strong>
                        </div>
                        <div>
                          <span>Case type</span>
                          <strong>{selectedSyntheticPacket.caseTypeLabel}</strong>
                        </div>
                        <div>
                          <span>Priority</span>
                          <strong>{selectedSyntheticPacket.priorityLabel}</strong>
                        </div>
                        <div>
                          <span>Packet readiness</span>
                          <strong>{selectedSyntheticPacket.readinessLabel}</strong>
                        </div>
                        <div>
                          <span>Review checkpoints</span>
                          <strong>
                            {selectedActorScopedReviewProgress
                              ? `${selectedReviewCheckpointCount} of 5 recorded`
                              : "Session only"}
                          </strong>
                        </div>
                        <div>
                          <span>Missing information</span>
                          <strong>{selectedSyntheticPacket.missingInfoLabel}</strong>
                        </div>
                        {activeTrialWorkspaceId ? (
                          <div>
                            <span>Manual-review lab</span>
                            <strong>{selectedSyntheticPacketPresentation.labLabel}</strong>
                          </div>
                        ) : null}
                        <div>
                          <span>Route posture</span>
                          <strong>
                            {activeTrialWorkspaceId
                              ? selectedManualLabRoute?.postureLabel ?? "Manual-review route unavailable"
                              : selectedSyntheticPacket.exchangeDraftLabel}
                          </strong>
                        </div>
                        <div>
                          <span>Human owner</span>
                          <strong>{selectedSyntheticPacket.humanReviewLabel}</strong>
                        </div>
                        <div>
                          <span>Next safe action</span>
                          <strong>{selectedSyntheticPacket.nextAction}</strong>
                        </div>
                      </div>
                      {syntheticTrialHandoffRehearsalGateEnabled ? (
                        selectedTrialHandoffRehearsal && selectedManualLabRoute ? (
                          <fieldset
                            className="caseproof-guided-review-checkpoint caseproof-handoff-rehearsal"
                            disabled={selectedTrialHandoffControlsDisabled}
                          >
                            <legend>Synthetic manual-handoff rehearsal</legend>
                            <div className="caseproof-handoff-rehearsal-heading">
                              <div>
                                <span>Rehearsal state</span>
                                <strong>
                                  {getCaseProofSyntheticTrialHandoffRehearsalStateLabel(
                                    selectedTrialHandoffRehearsal.state
                                  )}
                                </strong>
                              </div>
                              <StatusPill
                                tone={
                                  selectedTrialHandoffRehearsal.state === "rehearsal_recorded"
                                    ? "good"
                                    : selectedTrialHandoffRehearsal.state === "rehearsal_prepared"
                                      ? "warn"
                                      : "neutral"
                                }
                              >
                                {getCaseProofSyntheticTrialHandoffRehearsalStateLabel(
                                  selectedTrialHandoffRehearsal.state
                                )}
                              </StatusPill>
                            </div>
                            <label>
                              <input
                                type="checkbox"
                                checked={selectedTrialHandoffFollowUpRequired}
                                onChange={(event) =>
                                  updateTrialHandoffFollowUpRequired(event.currentTarget.checked)
                                }
                                aria-label="Mark follow-up as required for this rehearsal"
                              />
                              <span>Follow-up required</span>
                            </label>
                            <div className="caseproof-handoff-rehearsal-actions">
                              <small role="status" aria-live="polite">
                                {trialHandoffRehearsalBusy
                                  ? "Saving rehearsal state..."
                                  : trialHandoffRehearsalFeedback ??
                                    (!selectedPacketReviewFullyRecorded
                                      ? "Record all five fixed packet checkpoints before using the rehearsal action."
                                      : selectedTrialHandoffNextState !== null &&
                                          !selectedTrialHandoffIsFirstPending
                                        ? `Complete ${firstPendingTrialHandoffPacket?.packetLabel ?? "the first pending packet"} before this rehearsal.`
                                      : canManageTrialWorkspace
                                        ? "This is a synthetic manual-handoff rehearsal. No delivery occurs."
                                        : `View only. Follow-up is ${
                                            selectedTrialHandoffRehearsal.followUpRequired
                                              ? "required"
                                              : "not required"
                                          }.`)}
                              </small>
                              {canManageTrialWorkspace && selectedTrialHandoffActionLabel ? (
                                <button
                                  type="button"
                                  className="primary-button"
                                  disabled={selectedTrialHandoffControlsDisabled}
                                  onClick={() => void saveSelectedTrialHandoffRehearsal()}
                                >
                                  <ClipboardCheck size={17} aria-hidden="true" />
                                  {selectedTrialHandoffActionLabel}
                                </button>
                              ) : null}
                            </div>
                          </fieldset>
                        ) : (
                          <div className="caseproof-workspace-trial-readout-unavailable" role="status">
                            <strong>Rehearsal state unavailable</strong>
                            <span>
                              The exact actor, workspace, packet, lab binding, and three-packet rehearsal state could
                              not be verified. No fallback state is shown.
                            </span>
                          </div>
                        )
                      ) : null}
                      <small>
                        {selectedActorScopedReviewProgress
                          ? `${selectedReviewCheckpointCount} fixed review checkpoints are stored for this synthetic packet. `
                          : "The final guided step was reached for this browser session. "}
                        No answer, note, approval, route, send, staging, or pilot decision was created.
                      </small>
                    </div>
                  ) : null}
                </div>

                <div
                  className={`caseproof-guided-review-actions${guidedReviewAtFinalStep ? " is-final" : ""}`}
                >
                  <button
                    type="button"
                    disabled={guidedReviewStepIndex === 0}
                    onClick={() => openGuidedReviewStep(guidedReviewStepIndex - 1)}
                  >
                    <ChevronLeft size={17} />
                    Previous
                  </button>
                  {guidedReviewAtFinalStep ? (
                    <>
                      <button type="button" onClick={beginGuidedReview}>
                        <RotateCcw size={17} />
                        Restart demo
                      </button>
                      <button
                        type="button"
                        onClick={openTrialReadoutFromGuidedReview}
                      >
                        <FolderOpen size={17} />
                        Open reference readout
                      </button>
                      {selectedReviewCheckpointCount ===
                        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length &&
                      syntheticTrialReviewQueue ? (
                        <button
                          type="button"
                          disabled={
                            trialHandoffRehearsalBusy ||
                            (syntheticTrialReviewQueue.allPacketsRecorded &&
                              syntheticTrialHandoffRehearsalGateEnabled &&
                              !syntheticTrialHandoffRehearsalQueue)
                          }
                          onClick={continueWorkspacePacketReview}
                        >
                          {syntheticTrialReviewQueue.allPacketsRecorded ? (
                            <FolderOpen size={17} aria-hidden="true" />
                          ) : (
                            <ChevronRight size={17} aria-hidden="true" />
                          )}
                          {syntheticTrialReviewQueue.allPacketsRecorded
                            ? syntheticTrialHandoffRehearsalGateEnabled &&
                              !syntheticTrialHandoffRehearsalQueue?.allRecorded
                              ? firstPendingTrialHandoffPacket && firstPendingTrialHandoffRehearsal
                                ? `${
                                    firstPendingTrialHandoffRehearsal.state === "not_started"
                                      ? "Prepare"
                                      : "Record"
                                  } ${firstPendingTrialHandoffPacket.packetLabel} rehearsal`
                                : "Rehearsal progress unavailable"
                              : "Open Trial Readout"
                            : `Continue ${nextTrialReviewPacket?.packetLabel ?? "next packet"}`}
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openGuidedReviewStep(guidedReviewStepIndex + 1)}
                    >
                      Next step
                      <ChevronRight size={17} />
                    </button>
                  )}
                </div>

                <div className="caseproof-guided-review-boundary">
                  <ShieldCheck size={17} />
                  <span>
                    {activeTrialWorkspaceId
                      ? "Only five fixed checkpoint IDs and an optimistic revision can be saved for the selected synthetic packet; no answer, note, approval, route, send, staging, or pilot decision is created."
                      : savedTrialWorkspaceDraftMatchesSelection
                      ? "Only this fixed synthetic preset and current guided-step pointer are saved in this browser; no invite, packet, route, approval, or review decision is created."
                      : "Demo progress is session-only; no invite, packet, route, approval, or review decision is created."}
                  </span>
                </div>
              </section>
            ) : null}

            <div className="caseproof-workbench-requirements">
              <h4>Required packet evidence</h4>
              {selectedSyntheticPacket.requirements.map((requirement) => (
                <div key={requirement.key}>
                  <span>{requirement.label}</span>
                  <StatusPill tone={requirement.tone}>{requirement.statusLabel}</StatusPill>
                </div>
              ))}
            </div>

            <div className="caseproof-workbench-readout">
              <div>
                <span>Missing information</span>
                <strong>{selectedSyntheticPacket.missingInfoLabel}</strong>
              </div>
              <div>
                <span>Exchange draft</span>
                <strong>{selectedSyntheticPacket.exchangeDraftLabel}</strong>
              </div>
              <div>
                <span>Human review</span>
                <strong>{selectedSyntheticPacket.humanReviewLabel}</strong>
              </div>
              <div>
                <span>Next safe action</span>
                <strong>{selectedSyntheticPacket.nextAction}</strong>
              </div>
            </div>

            <div className="caseproof-workbench-evidence-handoff">
              <div>
                <span>Selected-case review</span>
                <strong>Carry this case into packet evidence</strong>
                <small>Case Packets, Missing Info, Exchange Drafts, and Trial Readout will follow this selection.</small>
              </div>
              <button type="button" onClick={openSelectedPacketEvidence} disabled={!selectedPacketEvidence}>
                <FolderOpen size={17} />
                Review packet evidence
              </button>
            </div>

            <div className="caseproof-workbench-boundary">
              <ShieldCheck size={18} />
              <span>No save, send, upload, AI review, public link, lab exchange, production action, or PHI path exists here.</span>
            </div>
          </section>
        </div>
        ) : (
          <div className="caseproof-workspace-draft-empty" role="status" aria-live="polite">
            <div>
              <strong>Demo packet inbox closed</strong>
              <span>
                The active workspace summaries are loading, unavailable, or invalid. The workbench does not substitute local presets.
              </span>
            </div>
          </div>
        )}
      </section>

      {moduleView === "reference" || activeTrialSectionTarget !== null ? (
        <div ref={referenceLibraryRef} className="caseproof-reference-library">
      <section className="content-band" aria-label="CaseProof module sections">
        <div className="section-heading">
          <div>
            <h2>Guided module navigator</h2>
            <span>Five stages organize the visible CaseProof work loop without changing runtime state.</span>
          </div>
          <StatusPill tone="neutral">{`${caseProofModuleSections.length} sections`}</StatusPill>
        </div>

        <div className="caseproof-stage-tabs" role="group" aria-label="CaseProof journey stages">
          {caseProofModulePhases.map((phase) => {
            const PhaseIcon = phase.icon;
            return (
              <button
                key={phase.id}
                type="button"
                className={phase.id === activeModulePhase ? "is-active" : ""}
                aria-pressed={phase.id === activeModulePhase}
                onClick={() => setActiveModulePhase(phase.id)}
              >
                <PhaseIcon size={17} />
                <span>{phase.label}</span>
              </button>
            );
          })}
        </div>

        <div className="caseproof-stage-panel" aria-live="polite">
          <div className="caseproof-stage-copy">
            <ActivePhaseIcon size={22} />
            <div>
              <strong>{activePhase.label}</strong>
              <span>{activePhase.description}</span>
            </div>
          </div>
          <div className="caseproof-section-map">
            {activeModuleSections.map((section) => (
              <button
                key={section.label}
                type="button"
                onClick={() => openModuleSection(section.target)}
              >
                <span>{section.label}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      </section>

      <section
        id="caseproof-trial-start"
        className="content-band"
        aria-label="CaseProof trial lab start here section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Lab Start Here</h2>
            <span>First-visit landing guide for a lab evaluating the synthetic CaseProof demo.</span>
          </div>
          <StatusPill tone="good">Start here</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial lab start here surface">
          <div className="caseproof-mini-group">
            <h3>Start Path</h3>
            <div className="caseproof-mini-list">
              {trialLabStartHere.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Closed Actions</h3>
            <div className="caseproof-mini-list">
              {trialLabClosedActions.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-trial-route-map"
        className="content-band"
        aria-label="CaseProof trial demo route map section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Demo Route Map</h2>
            <span>One-page route for scanning the synthetic clinic-to-lab demo before evaluation.</span>
          </div>
          <StatusPill tone="good">Route map</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial demo route map surface">
          <div className="caseproof-mini-group">
            <h3>Demo Route</h3>
            <div className="caseproof-mini-list">
              {trialDemoRouteMap.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Route Outcomes</h3>
            <div className="caseproof-mini-list">
              {trialDemoRouteOutcomes.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-trial-milestones"
        className="content-band"
        aria-label="CaseProof trial milestone map section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Milestone Map</h2>
            <span>One-screen path from first trial visit to demo review, staging rehearsal, and the closed pilot gate.</span>
          </div>
          <StatusPill tone="good">Guidance only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial milestone map surface">
          <div className="caseproof-mini-group">
            <h3>Milestone Path</h3>
            <div className="caseproof-mini-list">
              {trialMilestoneMap.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Milestone Boundaries</h3>
            <div className="caseproof-mini-list">
              {trialMilestoneBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-trial-runway"
        className="content-band"
        aria-label="CaseProof trial runway summary section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Runway Summary</h2>
            <span>Plain path from synthetic demo review to owner-held staging and pilot gates.</span>
          </div>
          <StatusPill tone="neutral">Runway</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial runway summary surface">
          <div className="caseproof-mini-group">
            <h3>Review Runway</h3>
            <div className="caseproof-mini-list">
              {trialRunwaySummary.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Runway Boundaries</h3>
            <div className="caseproof-mini-list">
              {trialRunwayBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        className={`caseproof-two-column${
          guidedGettingStartedActive
            ? " caseproof-guided-active-surface caseproof-guided-target-container"
            : ""
        }`}
        aria-label="CaseProof getting started and help"
      >
        <section
          id="caseproof-getting-started"
          className={`content-band${guidedGettingStartedActive ? " caseproof-guided-active-target" : ""}`}
          aria-label="CaseProof getting started checklist"
          tabIndex={-1}
        >
          <div className="section-heading">
            <div>
              <h2>Getting Started</h2>
              <span>Onboarding progress for this workspace alongside the visible CaseProof readiness context.</span>
            </div>
            <StatusPill tone={onboardingChecklistStatus.tone}>{onboardingChecklistStatus.label}</StatusPill>
          </div>
          <div className="caseproof-onboarding-progress" aria-label="Synthetic workspace onboarding progress">
            <div className="caseproof-onboarding-progress-summary">
              <strong>{onboardingCompletedCount} of {caseProofOnboardingSteps.length} complete</strong>
              <progress
                value={onboardingCompletedCount}
                max={caseProofOnboardingSteps.length}
                aria-label={`${onboardingCompletedCount} of ${caseProofOnboardingSteps.length} onboarding steps complete`}
              />
            </div>
            <p aria-live="polite">{onboardingProgressFeedback ?? onboardingChecklistStatus.detail}</p>
            <fieldset disabled={onboardingChecklistDisabled} aria-describedby="caseproof-onboarding-status">
              <legend>Onboarding checklist</legend>
              <div className="caseproof-onboarding-step-list">
                {caseProofOnboardingSteps.map((step) => {
                  const stepRecorded = onboardingCompletedStepIds.includes(step.id);
                  const stepRecordable = canRecordCaseProofSyntheticTrialSetupStep(
                    step.id,
                    onboardingCompletedStepIds,
                    scopedSetupInspectedStepIds
                  );
                  return (
                    <label key={step.id} className="caseproof-onboarding-step">
                      <input
                        type="checkbox"
                        checked={stepRecorded}
                        disabled={
                          onboardingChecklistDisabled ||
                          (setupInspectionRequired && !stepRecorded && !stepRecordable)
                        }
                        onChange={() => {
                          void toggleOnboardingStep(step.id);
                        }}
                      />
                      <span>{step.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <span id="caseproof-onboarding-status" className="caseproof-onboarding-status">
              {onboardingProgressBusy ? "Saving backend progress..." : onboardingChecklistStatus.label}
            </span>
            {onboardingCompletedCount === caseProofOnboardingSteps.length ? (
              <div
                className="caseproof-onboarding-handoff"
                role="region"
                aria-label="Onboarding to packet review handoff"
              >
                <div>
                  <span>Next trial step</span>
                  <strong>
                    {syntheticTrialReviewQueue?.allPacketsRecorded
                      ? "Review the workspace readout"
                      : syntheticTrialReviewQueue && nextTrialReviewPacket && nextTrialReviewCheckpointLabel
                        ? `${nextTrialReviewPacket.packetLabel} | ${nextTrialReviewCheckpointLabel}`
                        : "Packet review progress unavailable"}
                  </strong>
                  <p>
                    {syntheticTrialReviewQueue?.allPacketsRecorded
                      ? "All fixed packet checkpoints are recorded. Open the derived readout without creating completion or approval state."
                      : syntheticTrialReviewQueue
                        ? "The checklist is recorded. Continue to the first missing packet checkpoint without changing saved review state."
                        : "The complete three-packet review could not be verified, so no fallback packet is opened."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={continueWorkspacePacketReview}
                  disabled={!syntheticTrialReviewQueue}
                >
                  {syntheticTrialReviewQueue?.allPacketsRecorded ? (
                    <FolderOpen size={17} aria-hidden="true" />
                  ) : (
                    <Play size={17} aria-hidden="true" />
                  )}
                  {syntheticTrialReviewQueue?.allPacketsRecorded
                    ? "Open Trial Readout"
                    : syntheticTrialReviewQueue
                      ? `${canManageTrialWorkspace ? "Continue" : "View"} ${
                          nextTrialReviewPacket?.packetLabel ?? "next packet"
                        }`
                      : "Review progress unavailable"}
                </button>
                <small>
                  Navigation only. Onboarding and packet review remain separate workspace records; no answer,
                  decision, route, send, staging, or pilot state is created.
                </small>
              </div>
            ) : null}
          </div>
          <div className="caseproof-getting-started-context">
            <h3>Readiness Context</h3>
            <div className="caseproof-mini-list">
              {setupChecklist.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </section>

        <section
          id="caseproof-static-help"
          className="content-band"
          aria-label="CaseProof static help section"
          tabIndex={-1}
        >
          <div className="section-heading">
            <div>
              <h2>Static Help</h2>
              <span>In-app guidance before any AI help assistant is enabled.</span>
            </div>
            <StatusPill tone="neutral">Help first</StatusPill>
          </div>
          <div className="caseproof-mini-list">
            {staticHelp.map((item) => (
              <MiniRow
                key={item.label}
                label={item.label}
                status={item.status}
                detail={item.detail}
                tone={item.tone}
              />
            ))}
          </div>
        </section>
      </section>

      <section
        id="caseproof-trial-help"
        className="content-band"
        aria-label="CaseProof trial help center section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Help Center</h2>
            <span>Static trial guidance and AI-help boundaries before any assistant exists.</span>
          </div>
          <StatusPill tone="good">Static guidance</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial help center surface">
          <div className="caseproof-mini-group">
            <h3>Help Topics</h3>
            <div className="caseproof-mini-list">
              {trialHelpCenterTopics.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Quick Answers</h3>
            <div className="caseproof-mini-list">
              {trialHelpQuickAnswers.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>AI Help Boundaries</h3>
            <div className="caseproof-mini-list">
              {trialHelpAiBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-trial-workspace"
        className="content-band"
        aria-label="CaseProof trial workspace onboarding section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Workspace</h2>
            <span>Sample trial path for this workspace; joining stays code-only and protected actions remain unavailable.</span>
          </div>
          <StatusPill tone="warn">Gated runtime</StatusPill>
        </div>
        <div className="caseproof-mini-list">
          {trialOnboarding.map((item) => (
            <MiniRow
              key={item.label}
              label={item.label}
              status={item.status}
              detail={item.detail}
              tone={item.tone}
            />
          ))}
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial onboarding path">
          <div className="caseproof-mini-group">
            <h3>Trial Onboarding Path</h3>
            <div className="caseproof-mini-list">
              {trialOnboardingPath.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Trial Gate Checklist</h3>
            <div className="caseproof-mini-list">
              {trialGateChecklist.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-workspace-setup"
        className="content-band"
        aria-label="CaseProof trial workspace setup snapshot section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Workspace Setup Snapshot</h2>
            <span>Current sample workspace availability and the actions that remain unavailable.</span>
          </div>
          <StatusPill tone="warn">Snapshot only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial workspace setup snapshot surface">
          <div className="caseproof-mini-group">
            <h3>Workspace Snapshot</h3>
            <div className="caseproof-mini-list">
              {trialWorkspaceSetupSnapshot.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Closed Boundaries</h3>
            <div className="caseproof-mini-list">
              {trialWorkspaceSetupBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-lab-invite"
        className={`content-band${guidedLabInviteActive ? " caseproof-guided-active-surface" : ""}`}
        aria-label="CaseProof lab invite readiness section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Lab Invite Readiness</h2>
            <span>Owner-reviewed internal synthetic claim handoff with manual-code-only delivery and no public link.</span>
          </div>
          <StatusPill tone={invitePreviewSummary.tone}>{invitePreviewSummary.status}</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof lab invite readiness surface">
          <div className="caseproof-mini-group">
            <h3>Invite Readiness</h3>
            <div className="caseproof-mini-list">
              {labInviteReadiness.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Closed Invite Actions</h3>
            <div className="caseproof-mini-list">
              {labInviteBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <section
            className="caseproof-invite-simulation"
            role="region"
            aria-label="Internal synthetic claim handoff"
          >
            <div className="caseproof-invite-simulation-heading">
              <div>
                <span>
                  {activeTrialWorkspaceMembershipRole === "operator"
                    ? "Joined participant workspace"
                    : "Session-only owner review before claim-code creation"}
                </span>
                <h3 ref={invitePreviewHeadingRef} tabIndex={-1}>Internal Claim Handoff</h3>
              </div>
              <StatusPill tone={invitePreviewSummary.tone}>{invitePreviewSummary.status}</StatusPill>
            </div>
            {activeTrialWorkspaceMembershipRole === "operator" ? (
              <div className="caseproof-invite-simulation-empty">
                <div>
                  <strong>Participant access active</strong>
                  <span>
                    This workspace was joined with a manual synthetic claim code. Owner review, claim-code management,
                    and recovered codes stay hidden from participant access.
                  </span>
                </div>
              </div>
            ) : currentSyntheticInvitePreview ? (
              <>
                <div className="caseproof-invite-simulation-facts" aria-label="Internal invite preview facts">
                  <div>
                    <span>Trial lab</span>
                    <strong>{currentSyntheticInvitePreview.labLabel}</strong>
                  </div>
                  <div>
                    <span>Demo packet</span>
                    <strong>{currentSyntheticInvitePreview.packetLabel}</strong>
                  </div>
                  <div>
                    <span>Scope</span>
                    <strong>{currentSyntheticInvitePreview.scopeLabel}</strong>
                  </div>
                  <div>
                    <span>Data</span>
                    <strong>{currentSyntheticInvitePreview.dataLabel}</strong>
                  </div>
                  <div>
                    <span>Delivery</span>
                    <strong>{currentSyntheticInvitePreview.deliveryLabel}</strong>
                  </div>
                  <div>
                    <span>Recipient access</span>
                    <strong>{currentSyntheticInvitePreview.recipientAccessLabel}</strong>
                  </div>
                  <div>
                    <span>Landing</span>
                    <strong>{currentSyntheticInvitePreview.landingLabel}</strong>
                  </div>
                  <div>
                    <span>Provisioning</span>
                    <strong>{currentSyntheticInvitePreview.provisioningLabel}</strong>
                  </div>
                </div>
                <div className="caseproof-invite-simulation-next">
                  <span>Next safe action</span>
                    <strong>{currentSyntheticInvitePreview.nextAction}</strong>
                  </div>
                {canManageOwnerTrialWorkspace ? (
                  <div className="caseproof-invite-simulation-actions">
                    {currentSyntheticInvitePreview.phase === "preview_open" ? (
                      <button
                        type="button"
                        onClick={markInternalInvitePreviewReviewed}
                        disabled={!activeTrialWorkspaceStateVerified || syntheticInvitePreviewBusy}
                      >
                        <ShieldCheck size={17} />
                        Mark preview reviewed
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="caseproof-workspace-remove-button"
                      onClick={resetInternalInvitePreview}
                      disabled={!activeTrialWorkspaceStateVerified || syntheticInvitePreviewBusy}
                    >
                      <RotateCcw size={17} />
                      Reset preview
                    </button>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="caseproof-invite-simulation-empty">
                <div>
                  <strong>{invitePreviewSummary.status}</strong>
                  <span>{invitePreviewSummary.detail}</span>
                </div>
                {activeTrialWorkspaceId &&
                syntheticWorkbenchReady &&
                canManageOwnerTrialWorkspace &&
                trialWorkspaceClient?.getCaseProofSyntheticTrialInvitePreview ? (
                  <button
                    ref={invitePreviewPrepareButtonRef}
                    type="button"
                    onClick={() => void prepareInternalInvitePreview()}
                    disabled={!activeTrialWorkspaceStateVerified || syntheticInvitePreviewBusy}
                  >
                    <ClipboardCheck size={17} />
                    {syntheticInvitePreviewBusy ? "Preparing review" : "Prepare owner review"}
                  </button>
                ) : null}
              </div>
            )}
            {activeTrialWorkspaceMembershipRole === "owner" ? (
              <>
                <div className="caseproof-invite-claim" aria-label="Internal claim code management">
                <div className="caseproof-invite-claim-heading">
                  <div>
                    <span>Workspace claim code</span>
                    <strong>
                      {acceptedTrialInvitation
                        ? "Participant joined"
                        : pendingTrialInvitation
                          ? "Pending handoff"
                          : currentSyntheticInvitePreview?.phase === "reviewed"
                            ? "Ready after owner review"
                            : "Review required"}
                    </strong>
                  </div>
                  <StatusPill tone={invitePreviewSummary.tone}>
                    {acceptedTrialInvitation
                      ? "Accepted"
                      : pendingTrialInvitation
                        ? "Pending"
                        : currentSyntheticInvitePreview?.phase === "reviewed"
                          ? "Ready"
                          : "Blocked"}
                  </StatusPill>
                </div>
                <div className="caseproof-invite-simulation-facts" aria-label="Internal claim handoff facts">
                  <div>
                    <span>Status</span>
                    <strong>{acceptedTrialInvitation ? "Accepted" : pendingTrialInvitation ? "Pending" : "Not created"}</strong>
                  </div>
                  <div>
                    <span>Participant role</span>
                    <strong>Operator</strong>
                  </div>
                  <div>
                    <span>Delivery</span>
                    <strong>Manual code only</strong>
                  </div>
                  <div>
                    <span>Public link</span>
                    <strong>Disabled</strong>
                  </div>
                  <div>
                    <span>Claim code</span>
                    <div className="caseproof-invite-code-value">
                      <strong>
                        {currentCreatedInvitationClaimCode?.claimCode ??
                          (pendingTrialInvitation ? "Hidden after reload" : "Not created")}
                      </strong>
                      {currentCreatedInvitationClaimCode ? (
                        <button
                          type="button"
                          className="caseproof-icon-button"
                          aria-label="Copy tester handoff"
                          title="Copy tester handoff"
                          onClick={() => void copyInternalTesterHandoff()}
                        >
                          <Copy size={16} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div>
                    <span>Created</span>
                    <strong>{pendingTrialInvitation?.createdAt ?? acceptedTrialInvitation?.createdAt ?? "Not created"}</strong>
                  </div>
                  <div>
                    <span>Claim window</span>
                    <strong>{pendingTrialInvitation ? "7 days from creation" : "Closed"}</strong>
                  </div>
                  <div>
                    <span>Accepted</span>
                    <strong>{acceptedTrialInvitation?.acceptedAt ?? "Not accepted"}</strong>
                  </div>
                  <div>
                    <span>Participant identity</span>
                    <strong>{acceptedTrialInvitation ? "Hidden" : "Not shown"}</strong>
                  </div>
                </div>
                <div className="caseproof-invite-simulation-actions">
                  {canManageOwnerTrialWorkspace &&
                  currentTrialInvitationRuntime.status === "ready" &&
                  currentTrialInvitation === null &&
                  currentSyntheticInvitePreview?.phase === "reviewed" ? (
                    <button
                      type="button"
                      onClick={() => void createInternalClaimCode()}
                      disabled={trialInvitationBusy || !activeTrialWorkspaceStateVerified}
                    >
                      <ShieldCheck size={17} />
                      {trialInvitationBusy ? "Creating code" : "Create claim code"}
                    </button>
                  ) : null}
                  {canManageOwnerTrialWorkspace && pendingTrialInvitation && currentCreatedInvitationClaimCode ? (
                    <button
                      type="button"
                      className="caseproof-workspace-remove-button"
                      onClick={() => void revokeInternalClaimCode()}
                      disabled={trialInvitationBusy || !activeTrialWorkspaceStateVerified}
                    >
                      <RotateCcw size={17} />
                      {trialInvitationBusy ? "Revoking code" : "Revoke pending code"}
                    </button>
                  ) : null}
                  {canManageOwnerTrialWorkspace && pendingTrialInvitation && !currentCreatedInvitationClaimCode ? (
                    <button
                      type="button"
                      onClick={() => void replaceHiddenInternalClaimCode()}
                      disabled={trialInvitationBusy || !activeTrialWorkspaceStateVerified}
                    >
                      <RotateCcw size={17} />
                      {trialInvitationBusy ? "Replacing code" : "Replace hidden code"}
                    </button>
                  ) : null}
                </div>
                </div>
                <div
                  className="caseproof-participant-report-back"
                  role="region"
                  aria-label="Owner participant report-back"
                >
                  <div className="caseproof-report-back-readout-heading">
                    <div>
                      <span>{participantReportBackSummary.label}</span>
                      <h3>Participant Report-Back</h3>
                      <p>Participation state and five fixed choices, loaded from the active workspace.</p>
                    </div>
                    <StatusPill tone={participantReportBackSummary.tone}>
                      {participantReportBackSummary.status}
                    </StatusPill>
                  </div>
                  {participantReportBackReadout ? (
                    <>
                      <div
                        className="caseproof-report-back-readout-facts"
                        aria-label="Participant report-back totals"
                      >
                        <div>
                          <span>Answered</span>
                          <strong>{`${participantReportBackReadout.answeredCount} of 5`}</strong>
                        </div>
                        <div>
                          <span>Clear</span>
                          <strong>{participantReportBackReadout.clearCount}</strong>
                        </div>
                        <div>
                          <span>Needs follow-up</span>
                          <strong>{participantReportBackReadout.needsFollowUpCount}</strong>
                        </div>
                        <div>
                          <span>Unanswered</span>
                          <strong>{participantReportBackReadout.unansweredCount}</strong>
                        </div>
                      </div>
                      <div
                        className="caseproof-report-back-readout-categories"
                        role="list"
                        aria-label="Participant report-back categories"
                      >
                        {participantReportBackReadout.categories.map((category) => (
                          <div
                            key={category.key}
                            className="caseproof-report-back-readout-category"
                            role="listitem"
                          >
                            <span>{category.label}</span>
                            <StatusPill tone={category.tone}>{category.choiceLabel}</StatusPill>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="caseproof-report-back-readout-unavailable">
                      <strong>{participantReportBackSummary.status}</strong>
                      <span>{participantReportBackSummary.detail}</span>
                    </div>
                  )}
                  {currentParticipantReportBackRuntime.status === "ready" &&
                  currentParticipantReportBackRuntime.participantReportBack.stage === "readout" ? (
                    <div
                      className="caseproof-internal-observation"
                      role="region"
                      aria-label="Internal synthetic observation record"
                    >
                      <div className="caseproof-report-back-readout-heading">
                        <div>
                          <span>Owner evidence</span>
                          <h4>Internal Observation Record</h4>
                          <p>Capture fixed, de-identified usability friction from this completed synthetic test.</p>
                        </div>
                        <StatusPill tone={participantObservation ? "good" : "warn"}>
                          {participantObservation ? "Recorded" : "Ready to record"}
                        </StatusPill>
                      </div>
                      {participantObservation ? (
                        <>
                          <div className="caseproof-observation-facts" aria-label="Observation boundaries">
                            <div>
                              <span>Scope</span>
                              <strong>Facilitated internal synthetic</strong>
                            </div>
                            <div>
                              <span>Session context</span>
                              <strong>
                                {participantObservation.facilitatedSessionContext === "not_recorded"
                                  ? "Context not recorded"
                                  : caseProofFacilitatedSessionContextLabels.find(
                                      (item) =>
                                        item.value === participantObservation.facilitatedSessionContext
                                    )?.label ?? "Context unavailable"}
                              </strong>
                            </div>
                            <div>
                              <span>Friction</span>
                              <strong>
                                {participantObservation.frictionCategories.length === 0
                                  ? "None selected"
                                  : `${participantObservation.frictionCategories.length} selected`}
                              </strong>
                            </div>
                            <div>
                              <span>Outside-lab validation</span>
                              <strong>Not claimed</strong>
                            </div>
                          </div>
                          {participantObservation.frictionCategories.length > 0 ? (
                            <ul className="caseproof-observation-recorded-list">
                              {caseProofObservationFrictionLabels
                                .filter((item) =>
                                  participantObservation.frictionCategories.includes(item.value)
                                )
                                .map((item) => <li key={item.value}>{item.label}</li>)}
                            </ul>
                          ) : null}
                          {followUpRetestComparison ? (
                            <div
                              className="caseproof-retest-comparison"
                              role="region"
                              aria-label="Follow-up retest comparison"
                            >
                              <div className="caseproof-report-back-readout-heading">
                                <div>
                                  <span>Attempt 2 of 2</span>
                                  <h4>Follow-Up Retest Comparison</h4>
                                  <p>Fixed categories only, compared with the initial observation.</p>
                                </div>
                                <StatusPill
                                  tone={
                                    followUpRetestComparison.repeated.length === 0 &&
                                    followUpRetestComparison.newFriction.length === 0
                                      ? "good"
                                      : "warn"
                                  }
                                >
                                  Retest recorded
                                </StatusPill>
                              </div>
                              <div
                                className="caseproof-observation-facts"
                                aria-label="Follow-up retest category totals"
                              >
                                <div>
                                  <span>Resolved</span>
                                  <strong>{followUpRetestComparison.resolved.length}</strong>
                                </div>
                                <div>
                                  <span>Repeated</span>
                                  <strong>{followUpRetestComparison.repeated.length}</strong>
                                </div>
                                <div>
                                  <span>New</span>
                                  <strong>{followUpRetestComparison.newFriction.length}</strong>
                                </div>
                              </div>
                              <div className="caseproof-retest-comparison-groups">
                                {[
                                  ["Resolved from attempt 1", followUpRetestComparison.resolved],
                                  ["Repeated in attempt 2", followUpRetestComparison.repeated],
                                  ["New in attempt 2", followUpRetestComparison.newFriction]
                                ].map(([label, categories]) => (
                                  <div key={label as string}>
                                    <strong>{label as string}</strong>
                                    <span>
                                      {(categories as readonly CaseProofSyntheticTrialObservationFrictionCategory[])
                                        .map(
                                          (category) =>
                                            caseProofObservationFrictionLabels.find(
                                              (item) => item.value === category
                                            )?.label
                                        )
                                        .filter(Boolean)
                                        .join(", ") || "None"}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              <small>
                                This is a facilitated internal synthetic comparison, not outside-lab validation,
                                approval, production readiness, or PHI authority.
                              </small>
                            </div>
                          ) : null}
                        </>
                      ) : canManageOwnerTrialWorkspace ? (
                        <>
                          {currentFollowUpRetest ? (
                            <div
                              className="caseproof-observation-facts"
                              aria-label="Inherited facilitated session context"
                            >
                              <div>
                                <span>Facilitated session context</span>
                                <strong>
                                  {inheritedFacilitatedSessionContext === "not_recorded"
                                    ? "Context not recorded"
                                    : caseProofFacilitatedSessionContextLabels.find(
                                        (item) => item.value === inheritedFacilitatedSessionContext
                                      )?.label}
                                </strong>
                              </div>
                              {inheritedFacilitatedSessionContext === "not_recorded" ? (
                                <small>
                                  This legacy retest cannot create a new observation under the current evidence
                                  contract. Reset this synthetic workspace before preparing another test.
                                </small>
                              ) : null}
                            </div>
                          ) : (
                            <fieldset className="caseproof-observation-options">
                              <legend>Facilitated session context</legend>
                              {caseProofFacilitatedSessionContextLabels.map((item) => (
                                <label key={item.value}>
                                  <input
                                    type="radio"
                                    name="caseproof-facilitated-session-context"
                                    value={item.value}
                                    aria-label={item.label}
                                    checked={facilitatedSessionContext === item.value}
                                    onChange={() => setFacilitatedSessionContext(item.value)}
                                    disabled={observationBusy}
                                  />
                                  <span>
                                    <strong>{item.label}</strong>
                                    <small>{item.detail}</small>
                                  </span>
                                </label>
                              ))}
                            </fieldset>
                          )}
                          {inheritedFacilitatedSessionContext === "not_recorded" ? (
                            <button
                              type="button"
                              className="caseproof-workspace-remove-button"
                              onClick={() => void resetSyntheticTrialWorkspace()}
                              disabled={
                                trialWorkspaceRuntimeBusy ||
                                syntheticTrialEvaluationReceiptBusy ||
                                !activeTrialWorkspaceStateVerified
                              }
                            >
                              <RotateCcw size={17} aria-hidden="true" />
                              {trialWorkspaceRuntimeBusy
                                ? "Resetting synthetic test"
                                : "Reset workspace and discard this synthetic test"}
                            </button>
                          ) : (
                            <>
                          <fieldset className="caseproof-observation-options">
                            <legend>Observed friction, if any</legend>
                            {caseProofObservationFrictionLabels.map((item) => (
                              <label key={item.value}>
                                <input
                                  type="checkbox"
                                  checked={observationFrictionCategories.includes(item.value)}
                                  onChange={() => toggleObservationFrictionCategory(item.value)}
                                  disabled={observationBusy}
                                />
                                <span>{item.label}</span>
                              </label>
                            ))}
                          </fieldset>
                          <label className="caseproof-observation-confirmation">
                            <input
                              type="checkbox"
                              checked={observationConditionsConfirmed}
                              onChange={(event) =>
                                setObservationConditionsConfirmed(event.currentTarget.checked)
                              }
                              disabled={observationBusy}
                            />
                            <span>
                              I confirmed this session used a participant-controlled browser, visible guidance, and synthetic data only.
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => void saveInternalObservation()}
                            disabled={
                              observationBusy ||
                              !canManageOwnerTrialWorkspace ||
                              effectiveFacilitatedSessionContext === null ||
                              !observationConditionsConfirmed ||
                              !trialWorkspaceClient?.saveCaseProofSyntheticTrialObservation
                            }
                          >
                            <ClipboardCheck size={17} aria-hidden="true" />
                            {observationBusy ? "Recording observation" : "Record internal observation"}
                          </button>
                            </>
                          )}
                        </>
                      ) : (
                        <div className="caseproof-report-back-readout-unavailable">
                          <strong>Owner operator access required</strong>
                          <span>The minimized readout remains visible, but this account cannot record an observation.</span>
                        </div>
                      )}
                      <span role="status" aria-live="polite">
                        {observationFeedback ??
                          followUpRetestFeedback ??
                          (participantObservation
                            ? "The record contains no identity, claim code, free text, screenshot, URL, or approval."
                            : "No participant identity or free text is collected.")}
                      </span>
                    </div>
                  ) : null}
                  <div className="caseproof-participant-report-back-actions">
                    <button
                      type="button"
                      onClick={refreshOwnerHandoff}
                      disabled={
                        trialInvitationBusy ||
                        !activeTrialWorkspaceStateVerified ||
                        currentParticipantReportBackRuntime.status === "loading"
                      }
                    >
                      <RefreshCw size={17} aria-hidden="true" />
                      {currentParticipantReportBackRuntime.status === "loading"
                        ? "Refreshing status"
                        : "Refresh participant status"}
                    </button>
                    <span role="status" aria-live="polite">
                      {participantReportBackFeedback ?? participantReportBackSummary.detail}
                    </span>
                  </div>
                  <small>
                    This owner view excludes participant identity, claim codes, free text, screenshots, and URLs.
                  </small>
                </div>
              </>
            ) : null}
            <div
              ref={invitePreviewStatusRef}
              className="caseproof-invite-simulation-status"
              role="status"
              aria-live="polite"
              aria-atomic="true"
              tabIndex={-1}
            >
              {claimCodeCopyFeedback ?? trialInvitationFeedback ?? syntheticInvitePreviewFeedback ?? invitePreviewSummary.detail}
            </div>
            <small>
              Manual-code-only internal handoff. No email, public link, recipient picker, or identity disclosure appears
              here. Owner review stays session-only, and accepted participant identity remains hidden.
            </small>
          </section>
        </div>
      </section>

      <section
        id="caseproof-lab-onboarding"
        className="content-band"
        aria-label="CaseProof lab onboarding flow section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Lab Onboarding Flow</h2>
            <span>Guided path for how a trial lab should enter and evaluate the synthetic workspace.</span>
          </div>
          <StatusPill tone="warn">Guidance only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof lab onboarding flow surface">
          <div className="caseproof-mini-group">
            <h3>Onboarding Path</h3>
            <div className="caseproof-mini-list">
              {labOnboardingFlow.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Onboarding Boundaries</h3>
            <div className="caseproof-mini-list">
              {labOnboardingBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-setup-checklist"
        className="content-band"
        aria-label="CaseProof setup checklist guide section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Setup Checklist Guide</h2>
            <span>Read-only guide for what a trial lab should inspect after onboarding.</span>
          </div>
          <StatusPill tone="warn">Checklist guide</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof setup checklist guide surface">
          <div className="caseproof-mini-group">
            <h3>Checklist Path</h3>
            <div className="caseproof-mini-list">
              {setupChecklistGuide.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Checklist Boundaries</h3>
            <div className="caseproof-mini-list">
              {setupChecklistBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-trial-execution"
        className="content-band"
        aria-label="CaseProof trial execution state section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Execution State</h2>
            <span>Closed-gate view of what a trial can inspect versus what is still not started.</span>
          </div>
          <StatusPill tone="warn">Not started</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof controlled trial execution state">
          <div className="caseproof-mini-group">
            <h3>Execution State</h3>
            <div className="caseproof-mini-list">
              {trialExecutionState.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Controlled Pilot Gates</h3>
            <div className="caseproof-mini-list">
              {controlledPilotGates.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="caseproof-trial-evaluation"
        className={`content-band caseproof-review-target${
          activeTrialSectionTarget === "caseproof-trial-evaluation" ? " caseproof-guided-active-surface" : ""
        }`}
        aria-label="CaseProof trial evaluation section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Evaluation</h2>
            <span>Lab-facing readout for judging the synthetic demo without starting trial execution.</span>
          </div>
          <StatusPill tone="good">Reviewable demo</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial evaluation surface">
          <div className="caseproof-mini-group">
            <h3>Evaluation Guide</h3>
            <div className="caseproof-mini-list">
              {trialEvaluationGuide.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Evaluation Readout</h3>
            <div className="caseproof-mini-list">
              {trialEvaluationReadout.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Trial Evaluation to scorecard handoff"
        >
          <div>
            <span>{syntheticTrialEvaluationRunContinuationLabel("trial_evaluation")}</span>
            {syntheticTrialEvaluationRunProgress("trial_evaluation")}
            <h3>Compare the evaluation signals</h3>
            <p>Open the read-only scorecard to compare workflow clarity, packet evidence, blockers, and ownership.</p>
          </div>
          <button type="button" className="primary-button" onClick={openTrialScorecardFromEvaluation}>
            <Gauge size={17} />
            Continue to Trial Evaluation Scorecard
          </button>
          <small>
            Scorecard viewing only. No score, answer, note, acceptance, decision, approval, or review state is saved.
          </small>
        </div>
      </section>

      <section
        id="caseproof-trial-scorecard"
        className={`content-band caseproof-review-target${
          activeTrialSectionTarget === "caseproof-trial-scorecard" ? " caseproof-guided-active-surface" : ""
        }`}
        aria-label="CaseProof trial evaluation scorecard section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Evaluation Scorecard</h2>
            <span>Read-only scorecard for judging whether the synthetic demo is followable before owner review.</span>
          </div>
          <StatusPill tone="good">Scorecard only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial evaluation scorecard surface">
          <div className="caseproof-mini-group">
            <h3>Evaluation Signals</h3>
            <div className="caseproof-mini-list">
              {trialEvaluationScorecard.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Scorecard Boundaries</h3>
            <div className="caseproof-mini-list">
              {trialEvaluationScorecardBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Trial Evaluation Scorecard to worksheet handoff"
        >
          <div>
            <span>{syntheticTrialEvaluationRunContinuationLabel("evaluation_scorecard")}</span>
            {syntheticTrialEvaluationRunProgress("evaluation_scorecard")}
            <h3>Carry the signals into review</h3>
            <p>Use the static worksheet to turn followability, evidence, blockers, and owner follow-up into prompts.</p>
          </div>
          <button type="button" className="primary-button" onClick={openTrialWorksheetFromScorecard}>
            <ClipboardCheck size={17} />
            Continue to Trial Review Worksheet
          </button>
          <small>
            Worksheet viewing only. No answer, score, note, comment, decision, signoff, or checklist state is saved.
          </small>
        </div>
      </section>

      <section
        id="caseproof-trial-worksheet"
        className={`content-band caseproof-review-target${
          activeTrialSectionTarget === "caseproof-trial-worksheet" ? " caseproof-guided-active-surface" : ""
        }`}
        aria-label="CaseProof trial review worksheet section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Review Worksheet</h2>
            <span>Static worksheet for carrying the scorecard into self-guided review without saving answers.</span>
          </div>
          <StatusPill tone="good">Worksheet only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial review worksheet surface">
          <div className="caseproof-mini-group">
            <h3>Review Worksheet</h3>
            <div className="caseproof-mini-list">
              {trialReviewWorksheet.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Worksheet Boundaries</h3>
            <div className="caseproof-mini-list">
              {trialReviewWorksheetBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Trial Review Worksheet to self-guided review handoff"
        >
          <div>
            <span>{syntheticTrialEvaluationRunContinuationLabel("review_worksheet")}</span>
            {syntheticTrialEvaluationRunProgress("review_worksheet")}
            <h3>Open the self-guided review</h3>
            <p>Follow the existing script and prompts without Tina narrating or the app capturing responses.</p>
          </div>
          <button type="button" className="primary-button" onClick={openSelfReviewFromWorksheet}>
            <Compass size={17} />
            Continue to Self-Guided Review
          </button>
          <small>
            Review guidance only. No response, note, comment, decision, acceptance, signoff, or runtime action is saved.
          </small>
        </div>
      </section>

      <section
        id="caseproof-self-review"
        className={`content-band caseproof-review-target${
          activeTrialSectionTarget === "caseproof-self-review" ? " caseproof-guided-active-surface" : ""
        }`}
        aria-label="CaseProof self-guided review section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Self-Guided Review</h2>
            <span>Step-by-step script for reviewing the synthetic trial without Tina narrating.</span>
          </div>
          <StatusPill tone="good">Self-guided</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof self-guided trial review surface">
          <div className="caseproof-mini-group">
            <h3>Review Script</h3>
            <div className="caseproof-mini-list">
              {selfGuidedReviewScript.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Review Prompts</h3>
            <div className="caseproof-mini-list">
              {selfGuidedReviewPrompts.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Self-Guided Review to readout handoff"
        >
          <div>
            <span>{syntheticTrialEvaluationRunContinuationLabel("self_guided_review")}</span>
            {syntheticTrialEvaluationRunProgress("self_guided_review")}
            <h3>Prepare the readout handoff</h3>
            <p>Confirm the visible review checkpoints, then open the passive bridge into Trial Readout.</p>
          </div>
          <button type="button" className="primary-button" onClick={openReviewHandoffFromSelfReview}>
            <Workflow size={17} />
            Continue to Review-To-Readout Handoff
          </button>
          <small>
            Handoff guidance only. No readout, answer, note, decision, signoff, or runtime transition is saved.
          </small>
        </div>
      </section>

      <section
        id="caseproof-review-handoff"
        className={`content-band caseproof-review-target${
          activeTrialSectionTarget === "caseproof-review-handoff" ? " caseproof-guided-active-surface" : ""
        }`}
        aria-label="CaseProof review to readout handoff section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Review-To-Readout Handoff</h2>
            <span>Passive bridge from self-guided review into the trial readout without saving state.</span>
          </div>
          <StatusPill tone="warn">Handoff only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof review to readout handoff surface">
          <div className="caseproof-mini-group">
            <h3>Handoff Steps</h3>
            <div className="caseproof-mini-list">
              {reviewToReadoutHandoff.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Closed Handoff Actions</h3>
            <div className="caseproof-mini-list">
              {reviewToReadoutBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Review-To-Readout Handoff to Trial Readout"
        >
          <div>
            <span>{syntheticTrialEvaluationRunContinuationLabel("review_to_readout_handoff")}</span>
            {syntheticTrialEvaluationRunProgress("review_to_readout_handoff")}
            <h3>Open the trial readout</h3>
            <p>Carry the visible synthetic proof, blocker translation, and owner follow-up into the existing readout.</p>
          </div>
          <button
            type="button"
            className="primary-button"
            onClick={() => void openTrialReadoutFromReviewHandoff()}
            disabled={syntheticTrialEvaluationReceiptBusy || trialWorkspaceRuntimeBusy}
          >
            <ClipboardCheck size={17} />
            {syntheticTrialEvaluationReceiptBusy ? "Recording evaluation" : "Continue to Trial Readout"}
          </button>
          <small>
            {syntheticTrialEvaluationReceiptFeedback ??
              (canManageTrialWorkspace
                ? "The final continuation records only a synthetic evaluation receipt. It is not approval, human verification, staging admission, production access, or PHI authority."
                : "View-only evaluation can reach the readout in this browser, but it cannot record a durable receipt.")}
          </small>
        </div>
      </section>

      <section
        id="caseproof-trial-readout"
        className={`content-band caseproof-review-target${
          activeTrialSectionTarget === "caseproof-trial-readout" ? " caseproof-guided-active-surface" : ""
        }`}
        aria-label="CaseProof trial readout section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Readout</h2>
              <span>
                {syntheticTrialEvaluationRunComplete
                ? syntheticTrialEvaluationRecorded
                  ? "Trial Readout reached and the synthetic evaluation receipt is recorded for the current saved feedback."
                  : syntheticTrialEvaluationRunPersistence.status === "saved"
                    ? "Trial Readout reached and the completed synthetic evaluation checkpoint is saved in this browser."
                    : "Trial Readout reached for this evaluation session."
                    : "Progress snapshot for the synthetic demo before any staging decision."}
              </span>
              {syntheticTrialEvaluationRecorded ? (
                <small>{SYNTHETIC_TRIAL_EVALUATION_RECEIPT_BOUNDARY}</small>
              ) : null}
              {syntheticTrialEvaluationRunComplete && currentSyntheticTrialEvaluationRun ? (
              <progress
                className="caseproof-evaluation-run-progress"
                aria-label="Self-guided evaluation progress"
                value={currentSyntheticTrialEvaluationRun.stepNumber}
                max={currentSyntheticTrialEvaluationRun.totalSteps}
              />
            ) : null}
          </div>
          <StatusPill tone={syntheticTrialEvaluationRunComplete ? "good" : "warn"}>
            {syntheticTrialEvaluationRecorded
              ? "Evaluation recorded"
              : syntheticTrialEvaluationRunComplete
                ? "Self-guided evaluation complete"
                : "Progress snapshot"}
          </StatusPill>
        </div>
        {renderActiveTrialFollowUpRecovery("caseproof-trial-readout")}
        <div
          className="caseproof-workspace-trial-readout"
          role="region"
          aria-label="Synthetic workspace Trial Readout"
        >
          {syntheticTrialWorkspaceReadout ? (
            <>
              <div className="caseproof-workspace-trial-readout-heading">
                <div>
                  <span>Workspace readout</span>
                  <h3>Three-packet trial progress</h3>
                  <p>Derived from the sample summaries and fixed review records for this workspace.</p>
                </div>
                <StatusPill tone={syntheticTrialWorkspaceReadout.allCheckpointsRecorded ? "good" : "warn"}>
                  {`${syntheticTrialWorkspaceReadout.recordedCheckpoints} of 15 recorded`}
                </StatusPill>
              </div>
              <progress
                aria-label="Workspace Trial Readout checkpoint recording"
                value={syntheticTrialWorkspaceReadout.recordedCheckpoints}
                max={syntheticTrialWorkspaceReadout.totalCheckpoints}
              />
              <div
                className="caseproof-workspace-trial-readout-facts"
                aria-label="Workspace Trial Readout totals"
              >
                <div>
                  <span>Packets fully recorded</span>
                  <strong>{`${syntheticTrialWorkspaceReadout.fullyRecordedPackets} of 3`}</strong>
                </div>
                <div>
                  <span>Needs information</span>
                  <strong>{syntheticTrialWorkspaceReadout.distribution.needsInformation}</strong>
                </div>
                <div>
                  <span>Ready for review</span>
                  <strong>{syntheticTrialWorkspaceReadout.distribution.readyForReview}</strong>
                </div>
                <div>
                  <span>Reference complete</span>
                  <strong>{syntheticTrialWorkspaceReadout.distribution.referenceComplete}</strong>
                </div>
              </div>
              <div
                className="caseproof-workspace-trial-readout-packets"
                role="list"
                aria-label="Workspace Trial Readout packets"
              >
                {syntheticTrialWorkspaceReadout.packets.map((packet) => {
                  const selected = packet.packetLabel === selectedSyntheticPacket.packetLabel;
                  const handoffRehearsal = syntheticTrialHandoffRehearsalGateEnabled
                    ? syntheticTrialHandoffRehearsalQueue?.rehearsals[packet.displayOrder - 1] ?? null
                    : null;
                  return (
                    <div
                      key={packet.packetLabel}
                      className="caseproof-workspace-trial-readout-packet"
                      role="listitem"
                      aria-current={selected ? "true" : undefined}
                    >
                      <div className="caseproof-workspace-trial-readout-packet-identity">
                        <span>{`Packet ${packet.displayOrder}`}</span>
                        <strong>{packet.packetLabel}</strong>
                        <small>{packet.summaryLabel}</small>
                      </div>
                      <div>
                        <span>Case / readiness</span>
                        <strong>{packet.caseTypeLabel}</strong>
                        <StatusPill tone={packet.tone}>{packet.readinessLabel}</StatusPill>
                        <small>{`${packet.priorityLabel} | ${packet.missingInfoLabel}`}</small>
                      </div>
                      <div>
                        <span>Review record</span>
                        <strong>{`${packet.recordedCheckpoints} of 5 recorded`}</strong>
                        <small>{packet.firstMissingCheckpointLabel ?? "All fixed checkpoints recorded"}</small>
                      </div>
                      <div>
                        <span>
                          {syntheticTrialHandoffRehearsalGateEnabled
                            ? "Route / rehearsal"
                            : "Owner / route posture"}
                        </span>
                        <strong>
                          {syntheticTrialHandoffRehearsalGateEnabled
                            ? handoffRehearsal
                              ? getCaseProofSyntheticTrialHandoffRehearsalStateLabel(
                                  handoffRehearsal.state
                                )
                              : "Unavailable"
                            : packet.humanReviewLabel}
                        </strong>
                        <small>
                          {syntheticTrialHandoffRehearsalGateEnabled
                            ? handoffRehearsal
                              ? `${packet.humanReviewLabel} | Follow-up ${
                                  handoffRehearsal.followUpRequired ? "required" : "not required"
                                }`
                              : "Exact packet rehearsal state could not be verified"
                            : `${packet.routeDraftLabel} | ${packet.packetNextAction}`}
                        </small>
                      </div>
                      <button
                        type="button"
                        onClick={() => openWorkspaceReadoutPacket(packet.packetLabel)}
                        aria-pressed={selected}
                      >
                        <FolderOpen size={17} aria-hidden="true" />
                        {selected ? `Selected ${packet.packetLabel}` : `Inspect ${packet.packetLabel}`}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="caseproof-workspace-trial-readout-action">
                <div>
                  <span>Next safe action</span>
                  <strong>
                    {syntheticTrialWorkspaceReadoutContinuation?.label ?? "Continuation unavailable"}
                  </strong>
                  <p>
                    {syntheticTrialWorkspaceReadoutContinuation?.detail ??
                      "The exact workspace continuation could not be verified."}
                  </p>
                </div>
                {syntheticTrialWorkspaceReadoutContinuation?.buttonLabel ? (
                  <button
                    type="button"
                    className="primary-button"
                    disabled={trialHandoffRehearsalBusy}
                    onClick={continueWorkspaceReadout}
                  >
                    {syntheticTrialWorkspaceReadoutContinuation.kind === "open_report_back" ? (
                      <ClipboardCheck size={17} aria-hidden="true" />
                    ) : (
                      <Play size={17} aria-hidden="true" />
                    )}
                    {syntheticTrialWorkspaceReadoutContinuation.buttonLabel}
                  </button>
                ) : null}
              </div>
              <small>
                {syntheticTrialHandoffRehearsalGateEnabled
                  ? "Packet proof and practice rows come only from validated workspace data. Feedback stays locked until all three practices are recorded."
                  : "Packet proof remains derived. Only the five fixed report-back choices may be saved through the checklist; no note, decision, approval, route, send, staging, or pilot state is saved."}
              </small>
            </>
          ) : (
            <div className="caseproof-workspace-trial-readout-unavailable">
              <strong>Workspace readout unavailable</strong>
              <span>
                The exact three-packet summary and review records could not be verified, so no fallback
                workspace totals, packet rows, or continuation are shown.
              </span>
            </div>
          )}
        </div>
        <div
          className="caseproof-report-back-readout"
          role="region"
          aria-label="Saved trial report-back synthesis"
        >
          <div className="caseproof-report-back-readout-heading">
            <div>
              <span>Server-loaded report-back</span>
              <h3>Evaluator feedback synthesis</h3>
              <p>Five bounded categories carried back into this workspace readout.</p>
            </div>
            <StatusPill tone={persistedReportBackReadout?.statusTone ?? "neutral"}>
              {persistedReportBackReadout?.statusLabel ?? "Unavailable"}
            </StatusPill>
          </div>
          {persistedReportBackReadout ? (
            <>
              <div className="caseproof-report-back-readout-facts" aria-label="Saved report-back totals">
                <div>
                  <span>Answered</span>
                  <strong>{`${persistedReportBackReadout.answeredCount} of 5`}</strong>
                </div>
                <div>
                  <span>Clear</span>
                  <strong>{persistedReportBackReadout.clearCount}</strong>
                </div>
                <div>
                  <span>Needs follow-up</span>
                  <strong>{persistedReportBackReadout.needsFollowUpCount}</strong>
                </div>
                <div>
                  <span>Unanswered</span>
                  <strong>{persistedReportBackReadout.unansweredCount}</strong>
                </div>
              </div>
              <div
                className="caseproof-report-back-readout-categories"
                role="list"
                aria-label="Saved report-back categories"
              >
                {persistedReportBackReadout.categories.map((category) => (
                  <div key={category.key} className="caseproof-report-back-readout-category" role="listitem">
                    <span>{category.label}</span>
                    <StatusPill tone={category.tone}>{category.choiceLabel}</StatusPill>
                  </div>
                ))}
              </div>
              {trialFollowUpWorklist ? (
                <div
                  className="caseproof-trial-follow-up-worklist"
                  role="region"
                  aria-label="Saved trial follow-up worklist"
                >
                  <div className="caseproof-trial-follow-up-worklist-heading">
                    <div>
                      <span>Derived from saved choices</span>
                      <h4>Follow-up worklist</h4>
                    </div>
                    <StatusPill tone={trialFollowUpWorklist.openItemCount > 0 ? "warn" : "good"}>
                      {trialFollowUpWorklist.statusLabel}
                    </StatusPill>
                  </div>
                  {trialFollowUpRecoveryFeedback ? (
                    <p
                      className="caseproof-trial-follow-up-worklist-feedback"
                      role="status"
                      aria-live="polite"
                      aria-atomic="true"
                    >
                      {trialFollowUpRecoveryFeedback}
                    </p>
                  ) : null}
                  {trialFollowUpWorklist.items.length > 0 ? (
                    <div
                      className="caseproof-trial-follow-up-worklist-items"
                      role="list"
                      aria-label="Saved trial follow-up items"
                    >
                      {trialFollowUpWorklist.items.map((item) => (
                        <div className="caseproof-trial-follow-up-worklist-item" role="listitem" key={item.key}>
                          <div>
                            <span>{item.choiceLabel}</span>
                            <strong>{item.label}</strong>
                            <p>{item.detail}</p>
                            <small>{item.packetLabel}</small>
                          </div>
                          <button
                            type="button"
                            onClick={() => openTrialFollowUpWorkItem(item.key)}
                            disabled={reportBackBusy}
                          >
                            <ChevronRight size={17} />
                            {item.actionLabel}
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="caseproof-trial-follow-up-worklist-empty">
                      <strong>No open follow-up items</strong>
                      <span>
                        All five saved evaluator categories are clear. This does not grant approval or start staging.
                      </span>
                    </div>
                  )}
                  <div className="caseproof-report-back-readout-action">
                    <div>
                      <span>Next safe question</span>
                      <strong>{persistedReportBackReadout.nextSafeQuestion}</strong>
                      <p>{persistedReportBackReadout.statusDetail}</p>
                    </div>
                    {syntheticTrialEvaluationRunScope ? (
                      <button
                        type="button"
                        className="primary-button"
                        onClick={openOrStartSyntheticTrialEvaluationRun}
                      >
                        <Compass size={17} />
                        {syntheticTrialEvaluationActionLabel}
                      </button>
                    ) : null}
                  </div>
                  {syntheticTrialEvaluationRunScope ? (
                    <small>
                      {syntheticTrialEvaluationPersistenceDetail}
                      {persistedReportBackReadout.needsFollowUpCount > 0
                        ? " Saved follow-up findings remain unchanged and visible; completing the evaluation is not approval or staging."
                        : ""}
                    </small>
                  ) : null}
                  <small>
                    Evidence navigation returns to the existing fixed-choice checklist. Only an authorized synthetic
                    workspace operator can save a choice; no free text, approval, route, send, upload, exchange, AI,
                    staging, production, or PHI behavior is available.
                  </small>
                </div>
              ) : null}
              <small>
                Read-only synthesis of the verified server record. The checklist remains the only write surface; no
                free text, acceptance, decision, signoff, staging request, or approval is captured here.
              </small>
            </>
          ) : (
            <div className="caseproof-report-back-readout-unavailable">
              <strong>Feedback synthesis unavailable</strong>
              <span>
                Exact workspace readout and server-loaded report-back state could not both be verified, so no fallback
                choices, totals, question, or continuation are shown.
              </span>
            </div>
          )}
        </div>
        <div
          className="caseproof-trial-readout-handoff"
          role="region"
          aria-label="Guided demo to Trial Readout handoff"
        >
          <div className="caseproof-trial-readout-handoff-heading">
            <div>
              <span>Guided handoff</span>
              <h3>{trialReadoutHandoff.title}</h3>
              <p>{trialReadoutHandoff.detail}</p>
            </div>
            <StatusPill tone={trialReadoutHandoff.tone}>{trialReadoutHandoff.stateLabel}</StatusPill>
          </div>
          <div className="caseproof-trial-readout-handoff-facts">
            <div>
              <span>Demo packet</span>
              <strong>{trialReadoutHandoff.packetLabel}</strong>
            </div>
            <div>
              <span>Guided checkpoint</span>
              <strong>{trialReadoutHandoff.checkpointLabel}</strong>
            </div>
            <div>
              <span>Readout state</span>
              <strong>{selectedActorScopedReviewProgress ? "Checkpoint-backed" : "Derived only"}</strong>
            </div>
            <div>
              <span>Decision state</span>
              <strong>Not saved</strong>
            </div>
            {syntheticTrialReviewQueue ? (
              <>
                <div>
                  <span>Workspace checkpoints</span>
                  <strong>{`${syntheticTrialReviewQueue.recordedCheckpoints} of 15 recorded`}</strong>
                </div>
                <div>
                  <span>Packets reviewed</span>
                  <strong>{`${syntheticTrialReviewQueue.reviewedPackets} of 3 fully reviewed`}</strong>
                </div>
              </>
            ) : null}
          </div>
          <small>
            Synthetic proof only. Fixed checkpoint IDs may be saved; no answer, note, completion, approval, route, send,
            staging, or pilot state is created.
          </small>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial readout surface">
          <div className="caseproof-mini-group">
            <h3>Demo Progress</h3>
            <div className="caseproof-mini-list">
              {trialReadoutProgress.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Owner Follow-Up</h3>
            <div className="caseproof-mini-list">
              {trialReadoutFollowUp.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Trial Readout to decision brief handoff"
        >
          <div>
            <span>Owner decision path</span>
            <h3>Frame the owner decision</h3>
            <p>Carry the derived readout, visible blockers, and owner follow-up into decision preparation.</p>
          </div>
          <button type="button" className="primary-button" onClick={openReadoutDecisionBriefFromReadout}>
            <Compass size={17} />
            Continue to Readout-To-Decision Brief
          </button>
          <small>Decision framing only. Nothing is saved, approved, submitted, or started.</small>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Trial Readout to report-back handoff"
        >
          <div>
            <span>{persistedReportBackReadout?.persisted ? "Saved report-back path" : "Optional report-back path"}</span>
            <h3>
              {persistedReportBackReadout?.persisted
                ? "Review the saved report-back"
                : "Prepare the trial report-back"}
            </h3>
            <p>Review workflow clarity, evidence, missing-information cues, blockers, and follow-up before owner review.</p>
          </div>
          <button type="button" className="primary-button" onClick={openTrialReportBackFromReadout}>
            <ClipboardCheck size={17} />
            {persistedReportBackReadout?.persisted ? "Review Report-Back Checklist" : "Open Report-Back Checklist"}
          </button>
          <small>
            The checklist may save only five fixed synthetic choices. No free text, acceptance, decision, or approval is
            captured.
          </small>
        </div>
      </section>

      <section
        id="caseproof-decision-bridge"
        className="content-band caseproof-review-target"
        aria-label="CaseProof readout to decision brief section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Readout-To-Decision Brief</h2>
            <span>Passive bridge from trial readout into owner decision framing without saving decisions.</span>
          </div>
          <StatusPill tone="warn">Decision prep only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof readout to decision brief surface">
          <div className="caseproof-mini-group">
            <h3>Decision Prep</h3>
            <div className="caseproof-mini-list">
              {readoutToDecisionBrief.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Closed Decision Actions</h3>
            <div className="caseproof-mini-list">
              {readoutToDecisionBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Readout-To-Decision Brief to Trial Decision Brief"
        >
          <div>
            <span>Next owner step</span>
            <h3>Review the decision inputs</h3>
            <p>Use the readout checkpoint, scope cue, and synthetic evidence to review the owner decision frame.</p>
          </div>
          <button type="button" className="primary-button" onClick={openTrialDecisionFromDecisionBrief}>
            <ClipboardCheck size={17} />
            Continue to Trial Decision Brief
          </button>
          <small>
            Viewing aid only. No decision, signoff, approval, or staging transition is created.
          </small>
        </div>
      </section>

      <section
        id="caseproof-trial-decision"
        className="content-band caseproof-review-target"
        aria-label="CaseProof trial decision brief section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Decision Brief</h2>
            <span>Owner-facing summary of whether the synthetic demo is ready to scope staging.</span>
          </div>
          <StatusPill tone="warn">Decision not saved</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial decision brief surface">
          <div className="caseproof-mini-group">
            <h3>Decision Inputs</h3>
            <div className="caseproof-mini-list">
              {trialDecisionInputs.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Decision Boundary</h3>
            <div className="caseproof-mini-list">
              {trialDecisionBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Trial Decision Brief to staging scope handoff"
        >
          <div>
            <span>Next staging step</span>
            <h3>Define the staging question</h3>
            <p>Carry the synthetic evidence, blockers, and human-owned posture into staging-scope review.</p>
          </div>
          <button type="button" className="primary-button" onClick={openStagingScopeFromTrialDecision}>
            <Workflow size={17} />
            Continue to Controlled Staging Scope Brief
          </button>
          <small>Scope guidance only. No request, schedule, approval, or staging state is created.</small>
        </div>
      </section>

      <section
        id="caseproof-staging-scope"
        className="content-band caseproof-review-target"
        aria-label="CaseProof controlled staging scope brief section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Controlled Staging Scope Brief</h2>
            <span>Read-only staging-scope preview before any controlled staging demo can start.</span>
          </div>
          <StatusPill tone="warn">Scope only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof controlled staging scope brief surface">
          <div className="caseproof-mini-group">
            <h3>Scope Inputs</h3>
            <div className="caseproof-mini-list">
              {controlledStagingScope.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Exclusions</h3>
            <div className="caseproof-mini-list">
              {controlledStagingScopeExclusions.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Controlled Staging Scope Brief to staging readiness handoff"
        >
          <div>
            <span>Next staging step</span>
            <h3>Inspect staging readiness</h3>
            <p>Use the defined scope and exclusions to review what must be true before a controlled staging demo.</p>
          </div>
          <button type="button" className="primary-button" onClick={openStagingReadinessFromScope}>
            <ShieldCheck size={17} />
            Continue to Controlled Staging Readiness
          </button>
          <small>Readiness guidance only. Staging remains closed and no checklist or decision is saved.</small>
        </div>
      </section>

      <section
        id="caseproof-staging-readiness"
        className="content-band caseproof-review-target"
        aria-label="CaseProof controlled staging readiness section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Controlled Staging Readiness</h2>
            <span>Closed-gate checklist for what must be true before a controlled staging demo.</span>
          </div>
          <StatusPill tone="warn">Closed gate</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof controlled staging readiness surface">
          <div className="caseproof-mini-group">
            <h3>Staging Readiness</h3>
            <div className="caseproof-mini-list">
              {controlledStagingReadiness.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Staging Gates</h3>
            <div className="caseproof-mini-list">
              {controlledStagingGates.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Controlled Staging Readiness to staging demo readiness"
        >
          <div>
            <span>Next staging step</span>
            <h3>Rehearse controlled staging</h3>
            <p>Review the synthetic evidence and boundaries a controlled staging demo would inspect.</p>
          </div>
          <button type="button" className="primary-button" onClick={openStagingDemoReadinessFromStagingReadiness}>
            <FlaskConical size={17} />
            Continue to Controlled Staging Demo Readiness
          </button>
          <small>
            Focus only. Staging remains closed; no request, schedule, approval, workspace, or runtime state is created.
          </small>
        </div>
      </section>

      <section
        id="caseproof-demo-readiness"
        className="content-band caseproof-review-target"
        aria-label="CaseProof controlled staging demo readiness section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Controlled Staging Demo Readiness</h2>
            <span>Browser-session walkthrough for the current actor-owned synthetic workspace and fixed packet.</span>
          </div>
          <StatusPill tone={syntheticStagingRehearsalTone}>{syntheticStagingRehearsalStatus}</StatusPill>
        </div>
        <div
          className="caseproof-staging-rehearsal"
          role="region"
          aria-label="CaseProof controlled staging demo readiness surface"
        >
          <div className="caseproof-staging-rehearsal-summary">
            <div>
              <span>Workspace</span>
              <strong>
                {activeTrialWorkspaceId
                  ? `${activeTrialWorkspaceId.slice(0, 8)}...${activeTrialWorkspaceId.slice(-4)}`
                  : "Workspace required"}
              </strong>
            </div>
            <div>
              <span>Packet</span>
              <strong>
                {syntheticStagingRehearsalScope ? selectedSyntheticPacket.packetLabel : "Packet unavailable"}
              </strong>
            </div>
            <div>
              <span>Progress</span>
              <strong>
                {currentSyntheticStagingRehearsal?.completedCheckpointIds.length ?? 0} of{" "}
                {CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS.length} complete
              </strong>
            </div>
            <div>
              <span>Status</span>
              <strong>{syntheticStagingRehearsalStatus}</strong>
            </div>
          </div>
          <p className="caseproof-staging-rehearsal-status" role="status" aria-live="polite">
            {!canManageTrialWorkspace
              ? "View only. Operators or admins can start a browser-session walkthrough."
              : activeTrialWorkspaceId && !syntheticWorkbenchReady
                ? "Summaries unavailable. Verify this workspace's sample summaries before practice."
              : !syntheticStagingRehearsalScope
                ? "Workspace required. Start from an active actor-owned synthetic workspace."
                : currentSyntheticStagingRehearsal?.status === "complete"
                  ? "Rehearsal complete for this workspace and packet."
                  : currentSyntheticStagingRehearsal
                    ? "In progress for this workspace and packet."
                    : "Ready to start from the workspace runtime actions."}
          </p>
          <fieldset disabled={!syntheticStagingRehearsalEnabled || !currentSyntheticStagingRehearsal}>
            <legend>Session checkpoints</legend>
            <div className="caseproof-staging-rehearsal-checkpoints">
              {CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS.map((checkpoint) => (
                <label key={checkpoint.id} className="caseproof-staging-rehearsal-checkpoint">
                  <input
                    type="checkbox"
                    checked={currentSyntheticStagingRehearsal?.completedCheckpointIds.includes(checkpoint.id) ?? false}
                    onChange={(event) =>
                      setSyntheticStagingRehearsalCheckpointCompletion(checkpoint.id, event.currentTarget.checked)
                    }
                  />
                  <span>{checkpoint.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="caseproof-staging-rehearsal-actions">
            <button
              type="button"
              className="caseproof-workspace-remove-button"
              onClick={resetSyntheticStagingRehearsal}
              disabled={!currentSyntheticStagingRehearsal}
            >
              <RotateCcw size={17} />
              Reset rehearsal
            </button>
          </div>
          <small>
            This browser-session walkthrough is not independent smoke proof, saved staging evidence, approval,
            deployment, or production authorization.
          </small>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Controlled Staging Demo Readiness to demo review"
        >
          <div>
            <span>Next staging step</span>
            <h3>Review controlled staging proof</h3>
            <p>Carry the synthetic evidence, blockers, and support expectations into the owner-held demo review.</p>
          </div>
          <button type="button" className="primary-button" onClick={openStagingDemoReviewFromDemoReadiness}>
            <ClipboardCheck size={17} />
            Continue to Controlled Staging Demo Review
          </button>
          <small>
            Focus only. No findings, notes, signoff, staging result, pilot decision, or runtime transition is saved.
          </small>
        </div>
      </section>

      <section
        id="caseproof-demo-review"
        className="content-band caseproof-review-target"
        aria-label="CaseProof controlled staging demo review section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Controlled Staging Demo Review</h2>
            <span>Passive review packet for what a controlled staging demo would prove before pilot gates.</span>
          </div>
          <StatusPill tone="warn">Review only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof controlled staging demo review surface">
          <div className="caseproof-mini-group">
            <h3>Demo Review Packet</h3>
            <div className="caseproof-mini-list">
              {controlledStagingDemoReview.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Review Boundaries</h3>
            <div className="caseproof-mini-list">
              {controlledStagingDemoReviewBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Controlled Staging Demo Review to production pilot path"
        >
          <div>
            <span>Next staging step</span>
            <h3>Inspect the closed pilot path</h3>
            <p>Review what must be proven after staging and before any production pilot question.</p>
          </div>
          <button type="button" className="primary-button" onClick={openProductionPilotPathFromDemoReview}>
            <ShieldCheck size={17} />
            Continue to Production Pilot Path
          </button>
          <small>
            Focus only. Pilot guidance remains closed; no request, nomination, approval, PHI entry, production flag, or
            runtime state is created.
          </small>
        </div>
      </section>

      <section
        id="caseproof-pilot-path"
        className="content-band caseproof-review-target"
        aria-label="CaseProof production pilot path section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Production Pilot Path</h2>
            <span>Closed production path for what must be proven after staging before any pilot.</span>
          </div>
          <StatusPill tone="warn">Pilot closed</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof production pilot path surface">
          <div className="caseproof-mini-group">
            <h3>Pilot Path</h3>
            <div className="caseproof-mini-list">
              {productionPilotPath.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Pilot Gates</h3>
            <div className="caseproof-mini-list">
              {productionPilotGates.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Production Pilot Path to pilot evidence checklist"
        >
          <div>
            <span>Next pilot-gate step</span>
            <h3>Review the pilot evidence boundary</h3>
            <p>
              Inspect the synthetic and owner-held evidence required for a future pilot review; this page does not
              create, approve, or start a pilot.
            </p>
          </div>
          <button type="button" className="primary-button" onClick={openPilotEvidenceFromPilotPath}>
            <ClipboardCheck size={17} />
            Continue to Pilot Evidence Checklist
          </button>
          <small>
            Focus only. No checklist state, pilot nomination, PHI entry, production setting, or runtime action is
            created.
          </small>
        </div>
      </section>

      <section
        id="caseproof-pilot-evidence"
        className="content-band caseproof-review-target"
        aria-label="CaseProof pilot evidence checklist section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Pilot Evidence Checklist</h2>
            <span>Read-only proof list for what an owner would review before a pilot.</span>
          </div>
          <StatusPill tone="warn">Evidence only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof pilot evidence checklist surface">
          <div className="caseproof-mini-group">
            <h3>Evidence Checklist</h3>
            <div className="caseproof-mini-list">
              {pilotEvidenceChecklist.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Handoff Boundaries</h3>
            <div className="caseproof-mini-list">
              {pilotEvidenceBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Pilot Evidence Checklist to production pilot gate review"
        >
          <div>
            <span>Next pilot-gate step</span>
            <h3>Carry evidence into the closed gate review</h3>
            <p>Use the visible evidence gaps to frame owner review; nothing here confirms readiness or authorizes a pilot.</p>
          </div>
          <button type="button" className="primary-button" onClick={openPilotGateReviewFromEvidence}>
            <ShieldCheck size={17} />
            Continue to Production Pilot Gate Review
          </button>
          <small>
            Focus only. No evidence item, staging result, signoff, approval, pilot decision, or saved state is recorded.
          </small>
        </div>
      </section>

      <section
        id="caseproof-pilot-gate"
        className="content-band caseproof-review-target"
        aria-label="CaseProof production pilot gate review section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Production Pilot Gate Review</h2>
            <span>Read-only gate review for what must stay owner-held before any limited pilot.</span>
          </div>
          <StatusPill tone="warn">Gate closed</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof production pilot gate review surface">
          <div className="caseproof-mini-group">
            <h3>Gate Review Packet</h3>
            <div className="caseproof-mini-list">
              {productionPilotGateReview.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Launch Boundaries</h3>
            <div className="caseproof-mini-list">
              {productionPilotGateBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Production Pilot Gate Review to pilot gate next action"
        >
          <div>
            <span>Next pilot-gate step</span>
            <h3>Prepare the owner handoff</h3>
            <p>Review the remaining owner-held prerequisites while the production pilot gate stays closed.</p>
          </div>
          <button type="button" className="primary-button" onClick={openPilotGateNextActionFromGateReview}>
            <ChevronRight size={17} />
            Continue to Pilot Gate Next Action
          </button>
          <small>
            Focus only. No request, ticket, schedule, nomination, case selection, PHI entry, production change, or
            pilot state is created.
          </small>
        </div>
      </section>

      <section
        id="caseproof-pilot-next"
        className="content-band caseproof-review-target"
        aria-label="CaseProof pilot gate next action section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Pilot Gate Next Action</h2>
            <span>Read-only next step for the closed production pilot gate; no pilot can start here.</span>
          </div>
          <StatusPill tone="warn">Owner-held</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof pilot gate next action surface">
          <div className="caseproof-mini-group">
            <h3>Next Action Packet</h3>
            <div className="caseproof-mini-list">
              {pilotGateNextAction.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Closed Runtime Actions</h3>
            <div className="caseproof-mini-list">
              {pilotGateNextActionBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Pilot Gate Next Action to trial outcome brief"
        >
          <div>
            <span>Next review step</span>
            <h3>Review the synthetic trial outcome</h3>
            <p>
              Focus-only review of what the synthetic trial shows and which staging or pilot questions remain open. No
              outcome is saved, approved, or executed.
            </p>
          </div>
          <button type="button" className="primary-button" onClick={openTrialOutcomeFromPilotNext}>
            <ClipboardCheck size={17} />
            Continue to Trial Outcome Brief
          </button>
          <small>
            Focus only. No outcome, pilot request, staging run, PHI entry, approval, production change, or runtime
            action is created or saved.
          </small>
        </div>
      </section>

      <section
        id="caseproof-trial-outcome"
        className="content-band caseproof-review-target"
        aria-label="CaseProof trial outcome brief section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Trial Outcome Brief</h2>
            <span>Read-only wrap-up of what the synthetic trial demonstrates and what still blocks staging or pilot.</span>
          </div>
          <StatusPill tone="warn">Outcome only</StatusPill>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof trial outcome brief surface">
          <div className="caseproof-mini-group">
            <h3>Outcome Signals</h3>
            <div className="caseproof-mini-list">
              {trialOutcomeSignals.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Still Blocked</h3>
            <div className="caseproof-mini-list">
              {trialOutcomeBlocked.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className="caseproof-review-continuation"
          role="region"
          aria-label="Trial Outcome Brief to trial setup handoff"
        >
          <div>
            <span>Next setup step</span>
            <h3>Frame the next owner review</h3>
            <p>
              Use the synthetic outcome signals to identify setup questions for a later owner conversation. This does
              not create setup, provisioning, access, or a trial handoff.
            </p>
          </div>
          <button type="button" className="primary-button" onClick={openTrialSetupHandoffFromOutcome}>
            <FolderOpen size={17} />
            Continue to Trial Setup Handoff
          </button>
          <small>
            Focus only. No additional workspace, invite, lab connection, approval, saved decision, PHI entry, or protected runtime
            action is created.
          </small>
        </div>
      </section>

      <section
        id="caseproof-guided-onboarding"
        className="content-band"
        aria-label="CaseProof guided onboarding section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Guided Onboarding</h2>
            <span>Static first-visit guidance for a synthetic trial user.</span>
          </div>
          <StatusPill tone="good">Guided tour</StatusPill>
        </div>
        <div className="caseproof-flow-list">
          {guidedOnboarding.map((item) => (
            <MiniRow
              key={item.label}
              label={item.label}
              status={item.status}
              detail={item.detail}
              tone={item.tone}
            />
          ))}
        </div>
        {browserDemoOnly ? (
          <div className="caseproof-labs-action">
            <button type="button" className="primary-button" onClick={openDemoFromEntryCue}>
              <Play size={17} aria-hidden="true" />
              Continue to sample packet
            </button>
            <small>
              Uses fixed synthetic fixtures for this browser session only. Nothing is written, uploaded,
              shared, or sent.
            </small>
          </div>
        ) : null}
      </section>

      <section
        id="caseproof-readiness-status"
        className="metric-grid"
        aria-label="CaseProof readiness status"
        tabIndex={-1}
      >
        {signals.map((signal) => (
          <SignalCard key={signal.label} signal={signal} />
        ))}
      </section>

      <section
        className={`caseproof-two-column${
          guidedAccountLabsActive ? " caseproof-guided-active-surface caseproof-guided-target-container" : ""
        }`}
        aria-label="CaseProof accounts and labs"
      >
        <section
          id="caseproof-accounts"
          className={`content-band${
            activeTrialSectionTarget === "caseproof-accounts" ? " caseproof-guided-active-target" : ""
          }`}
          aria-label="CaseProof accounts section"
          tabIndex={-1}
        >
          <div className="section-heading">
            <div>
              <h2>Accounts</h2>
              <span>Minimized read-only scope status; no account switching or saved selection.</span>
            </div>
            <StatusPill tone={accountScopes?.length ? "good" : "neutral"}>
              {accountScopes === null ? "Unavailable" : countText(accountScopes.length, "scope")}
            </StatusPill>
          </div>
          <div className="caseproof-mini-list">
            <MiniRow
              label="Visible account kinds"
              status={formatAccountKinds(accountScopes)}
              detail="Derived from minimized account-scope DTOs without rendering account IDs."
              tone={accountScopes?.length ? "good" : "neutral"}
            />
            <MiniRow
              label="Membership roles"
              status={formatMembershipRoles(accountScopes)}
              detail="Read-only role labels only; active-account runtime state stays absent."
              tone={accountScopes?.length ? "good" : "neutral"}
            />
          </div>
        </section>

        <section
          id="caseproof-labs"
          className={`content-band${
            activeTrialSectionTarget === "caseproof-labs" ? " caseproof-guided-active-target" : ""
          }`}
          aria-label="CaseProof labs section"
          tabIndex={-1}
        >
          <div className="section-heading">
            <div>
              <h2>Labs</h2>
              <span>Read-only directory entries and manual-review routing posture.</span>
            </div>
            <StatusPill tone={labDirectoryEntries?.length ? "good" : labDirectoryError ? "danger" : "neutral"}>
              {labDirectoryStatus({ labDirectoryEntries, labDirectoryError }).status}
            </StatusPill>
          </div>
          <div className="caseproof-mini-list">
            <MiniRow
              label="Route posture"
              status={formatLabRouteSummary(labDirectoryEntries, labDirectoryError)}
              detail="Only minimized directory metadata is shown; account identifiers stay hidden."
              tone={labDirectoryEntries?.length ? "good" : labDirectoryError ? "danger" : "neutral"}
            />
            {activeTrialWorkspaceId ? (
              <>
                <MiniRow
                  label="Selected packet lab"
                  status={selectedManualLabRoute?.displayName ?? "Manual-review route unavailable"}
                  detail={
                    selectedManualLabRoute
                      ? selectedManualLabRoute.detail
                      : "The actor, workspace, selected summary, and exact lab binding could not be verified."
                  }
                  tone={selectedManualLabRoute ? "good" : "danger"}
                />
                {selectedManualLabRoute ? (
                  <MiniRow
                    label="Review posture"
                    status={selectedManualLabRoute.postureLabel}
                    detail="No route, exchange, delivery, or send action is available."
                    tone="good"
                  />
                ) : null}
              </>
            ) : null}
            {labDirectoryEntries
              ?.filter((entry) => entry.id !== selectedManualLabDirectoryEntryId)
              .map((entry) => (
              <MiniRow
                key={entry.id}
                label={entry.displayName}
                status={
                  entry.seamlessExchangeEligible
                    ? "Seamless candidate"
                    : entry.manualPacketAllowed
                      ? "Human review only"
                      : "Not selectable"
                }
                detail={`${entry.synthetic ? "Synthetic" : "Directory"} ${entry.entryKind.replace(/_/gu, " ")}. ${
                  entry.seamlessExchangeEligible
                    ? "Eligibility is informational; no exchange action is available."
                    : "Manual packet preview only; seamless exchange is unavailable."
                }`}
                tone={entry.manualPacketAllowed ? "good" : "neutral"}
              />
              ))}
            <MiniRow
              label="Directory safety"
              status="Read-only"
              detail="No lab onboarding, lookup, connection approval, or exchange action is available here."
            />
          </div>
          {selectedManualLabRoute && selectedPacketEvidence && selectedActorScopedReviewProgress ? (
            <div className="caseproof-labs-action">
              <button
                type="button"
                disabled={trialReviewProgressBusy || trialHandoffRehearsalBusy}
                onClick={openSelectedPacketReviewFromLab}
              >
                <FolderOpen size={17} aria-hidden="true" />
                {selectedPacketReviewActionLabel}
              </button>
              <small>
                {`${selectedReviewCheckpointCount} of 5 fixed checkpoints recorded. Opening the review changes no packet, route, exchange, or send state.`}
              </small>
            </div>
          ) : null}
        </section>
      </section>

      <section
        id="caseproof-demo-workflow"
        className={`content-band${
          guidedReportBackActive
            ? " caseproof-guided-active-surface caseproof-guided-target-container"
            : ""
        }`}
        aria-label="CaseProof synthetic demo workflow section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Synthetic Demo Workflow</h2>
            <span>Fake clinic-to-lab flow with staff review and route preview still parked.</span>
          </div>
          <StatusPill tone={workflowPreview.readinessTone}>{workflowPreview.readinessLabel}</StatusPill>
        </div>
        <div className="caseproof-flow-list">
          {workflowPreview.steps.map((step) => (
            <MiniRow key={step.key} label={step.label} status={step.statusLabel} detail={step.detail} tone={step.tone} />
          ))}
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof synthetic demo walkthrough">
          <div className="caseproof-mini-group">
            <h3>Demo Walkthrough</h3>
            <div className="caseproof-mini-list">
              {demoWalkthrough.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Demo Guardrails</h3>
            <div className="caseproof-mini-list">
              {demoGuardrails.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof synthetic demo journey">
          <div className="caseproof-mini-group">
            <h3>Synthetic Demo Journey</h3>
            <div className="caseproof-mini-list">
              {syntheticDemoJourney.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Journey Boundaries</h3>
            <div className="caseproof-mini-list">
              {syntheticDemoJourneyBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          id="caseproof-trial-report-back"
          className={`caseproof-trial-report-back caseproof-review-target${
            guidedReportBackActive && !guidedReadinessQuestionsActive ? " caseproof-guided-active-target" : ""
          }`}
          role="region"
          aria-label="CaseProof trial report-back checklist"
          tabIndex={-1}
        >
          <div className="caseproof-trial-report-back-heading">
            <div>
              <span>Synthetic evaluator feedback</span>
              <h3>Trial Report-Back Checklist</h3>
              <p>
                Five fixed choices persist only for the active synthetic workspace after review
                {syntheticTrialHandoffRehearsalGateEnabled
                  ? " and all three manual-handoff rehearsals are fully recorded."
                  : " is fully recorded."}
              </p>
            </div>
            <StatusPill tone={reportBackStatus.tone}>{reportBackStatus.label}</StatusPill>
          </div>
          <p id="caseproof-report-back-status" className="caseproof-trial-report-back-status" role="status" aria-live="polite" aria-atomic="true">
            {reportBackFeedback ?? reportBackStatus.detail}
          </p>
          <form
            className="caseproof-trial-report-back-form"
            onSubmit={(event) => {
              event.preventDefault();
              void saveReportBack();
            }}
          >
            <fieldset disabled={reportBackControlsDisabled} aria-describedby="caseproof-report-back-status">
              <legend>Fixed clarity choices</legend>
              <div className="caseproof-trial-report-back-rows">
                {caseProofReportBackPrompts.map((prompt) => (
                  <fieldset
                    key={prompt.key}
                    id={`caseproof-report-back-choice-${prompt.key}`}
                    className="caseproof-trial-report-back-row"
                    tabIndex={
                      activeTrialFollowUpRecoveryItem?.key === prompt.key ||
                      activeTrialSectionTarget === `caseproof-report-back-choice-${prompt.key}`
                        ? -1
                        : undefined
                    }
                    data-follow-up-active={activeTrialFollowUpRecoveryItem?.key === prompt.key ? "true" : undefined}
                  >
                    <legend>{prompt.label}</legend>
                    <div className="caseproof-trial-report-back-options">
                      {activeTrialFollowUpRecoveryItem?.key === prompt.key ? (
                        <span className="caseproof-follow-up-prompt" role="status">
                          Saved follow-up selected. Choose Clear only after reviewing the mapped synthetic evidence,
                          then save.
                        </span>
                      ) : null}
                      {reportBackInspectionRequired &&
                      !canChangeCaseProofSyntheticTrialReportBackChoice(
                        prompt.key,
                        scopedReportBackInspectedChoiceKeys
                      ) ? (
                        <span className="caseproof-follow-up-prompt" role="status">
                          Open the matching existing surface from Trial Home before this choice can be answered.
                        </span>
                      ) : null}
                      {caseProofReportBackChoiceLabels.map((choice) => (
                        <label key={choice.value}>
                          <input
                            type="radio"
                            name={`caseproof-report-back-${prompt.key}`}
                            value={choice.value}
                            checked={reportBackChoices?.[prompt.key] === choice.value}
                            disabled={
                              reportBackInspectionRequired &&
                              !canChangeCaseProofSyntheticTrialReportBackChoice(
                                prompt.key,
                                scopedReportBackInspectedChoiceKeys
                              )
                            }
                            onChange={() => updateReportBackChoice(prompt.key, choice.value)}
                          />
                          <span>{choice.label}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
            </fieldset>
            <div className="caseproof-trial-report-back-save">
              <div>
                <span>Next safe question</span>
                <strong>{reportBackNextSafeQuestion}</strong>
              </div>
              <button
                ref={reportBackSaveButtonRef}
                type="submit"
                className="primary-button"
                disabled={
                  reportBackControlsDisabled ||
                  (reportBackInspectionRequired &&
                    currentReportBackRuntime.status === "ready" &&
                    !canSaveCaseProofSyntheticTrialReportBackChoices(
                      {
                        workflowClarity: currentReportBackRuntime.reportBack.workflowClarity,
                        packetEvidenceClarity: currentReportBackRuntime.reportBack.packetEvidenceClarity,
                        missingInformationClarity:
                          currentReportBackRuntime.reportBack.missingInformationClarity,
                        routeOwnerClarity: currentReportBackRuntime.reportBack.routeOwnerClarity,
                        trialReadoutClarity: currentReportBackRuntime.reportBack.trialReadoutClarity
                      },
                      reportBackChoices,
                      scopedReportBackInspectedChoiceKeys
                    ))
                }
              >
                <Save size={17} aria-hidden="true" />
                {reportBackBusy ? "Saving report-back" : "Save report-back"}
              </button>
            </div>
          </form>
          <small>
            Synthetic only. No free text, approval, decision, route, send, upload, exchange, AI, public link, production,
            or PHI behavior is created.
          </small>
        </div>
        <div
          className={`caseproof-review-continuation${
            guidedReportBackActive && !guidedReadinessQuestionsActive ? " caseproof-guided-active-target" : ""
          }`}
          role="region"
          aria-label="Trial Report-Back to readiness questions handoff"
        >
          <div>
            <span>Next review step</span>
            <h3>Frame the trial readiness questions</h3>
            <p>
              Discuss whether the workflow was followable, which setup gaps remain, what controlled staging would
              require, and which gates must stay closed.
            </p>
          </div>
          <button type="button" className="primary-button" onClick={openTrialReadinessQuestionsFromReportBack}>
            <Compass size={17} />
            Open Trial Readiness Questions
          </button>
          <small>
            Question guide only. No response, note, acceptance, decision, staging scope, or approval is captured.
          </small>
        </div>
        <div
          id="caseproof-trial-readiness-questions"
          className={`caseproof-trial-path caseproof-review-target${
            guidedReadinessQuestionsActive ? " caseproof-guided-active-target" : ""
          }`}
          role="region"
          aria-label="CaseProof trial readiness questions"
          tabIndex={-1}
        >
          <div className="caseproof-mini-group">
            <h3>Trial Readiness Questions</h3>
            <div className="caseproof-mini-list">
              {trialReadinessQuestions.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Question Boundaries</h3>
            <div className="caseproof-mini-list">
              {trialReadinessQuestionBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div
          className={`caseproof-review-continuation${
            guidedReadinessQuestionsActive ? " caseproof-guided-active-target" : ""
          }`}
          role="region"
          aria-label="Trial Readiness Questions to evaluation handoff"
        >
          <div>
            <span>{syntheticTrialEvaluationRunContinuationLabel("readiness_questions")}</span>
            {syntheticTrialEvaluationRunProgress("readiness_questions")}
            <h3>Review the trial evaluation</h3>
            <p>
              Compare workflow clarity, packet evidence, blocker posture, and owner follow-up before opening the
              read-only scorecard.
            </p>
          </div>
          <button type="button" className="primary-button" onClick={openTrialEvaluationFromReadiness}>
            <ClipboardCheck size={17} />
            Continue to Trial Evaluation
          </button>
          <small>
            Viewing aid only. No response, score, note, decision, staging scope, approval, or runtime action is captured.
          </small>
        </div>
        <div className="caseproof-proof-grid">
          <article className="detail-field">
            <span>Workflow checklist</span>
            <strong>
              {workflowChecklistSummary.ready} ready / {workflowChecklistSummary.attention} attention /{" "}
              {workflowChecklistSummary.locked} locked
            </strong>
          </article>
          <article className="detail-field">
            <span>Demo route</span>
            <strong>{workflowPreview.routeLabel}</strong>
          </article>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof synthetic packet summary">
        <div className="section-heading">
          <div>
            <h2>Synthetic packet proof</h2>
            <span>Demo-safe preview only; no upload, storage, sending, AI, public link, or lab exchange action.</span>
          </div>
          <StatusPill tone="warn">Synthetic only</StatusPill>
        </div>
        <div className="caseproof-proof-grid">
          <article className="detail-field">
            <span>Workflow</span>
            <strong>
              {workflowSummary.ready} ready / {workflowSummary.attention} attention
            </strong>
          </article>
          <article className="detail-field">
            <span>Packet overview</span>
            <strong>
              {packetOverviewSummary.clear} clear / {packetOverviewSummary.review} review
            </strong>
          </article>
          <article className="detail-field">
            <span>Readiness checkpoints</span>
            <strong>
              {readinessRollupSummary.ready} ready / {readinessRollupSummary.review} review
            </strong>
          </article>
          <article className="detail-field">
            <span>Release gates</span>
            <strong>
              {releaseReadinessSummary.clear} clear / {releaseReadinessSummary.locked} locked
            </strong>
          </article>
          <article className="detail-field">
            <span>Timeline</span>
            <strong>
              {packetTimelineSummary.complete} complete / {packetTimelineSummary.review} review /{" "}
              {packetTimelineSummary.waiting} waiting
            </strong>
          </article>
          <article className="detail-field">
            <span>Human review</span>
            <strong>
              {humanReviewSummary.cleared} cleared / {humanReviewSummary.attention} needs review
            </strong>
          </article>
        </div>
      </section>

      <section
        id="caseproof-case-packets"
        className="content-band"
        aria-label="CaseProof case packets section"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Case Packets</h2>
            <span>The selected workspace summary drives these minimized synthetic facts and requirements.</span>
          </div>
          <StatusPill tone={selectedPacketEvidence ? selectedSyntheticPacket.tone : "danger"}>
            {selectedPacketEvidence
              ? `${selectedPacketRequirementSummary.ready} present / ${selectedPacketRequirementSummary.attention} review`
              : "Evidence unavailable"}
          </StatusPill>
        </div>
        {renderActiveTrialFollowUpRecovery("caseproof-case-packets")}
        <div className="caseproof-trial-path" role="region" aria-label="CaseProof case packet evidence preview">
          <div className="caseproof-mini-group">
            <h3>Case Packet Evidence Preview</h3>
            <div className="caseproof-mini-list">
              {packetEvidencePreview.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
          <div className="caseproof-mini-group">
            <h3>Evidence Boundaries</h3>
            <div className="caseproof-mini-list">
              {packetEvidenceBoundaries.map((item) => (
                <MiniRow
                  key={item.label}
                  label={item.label}
                  status={item.status}
                  detail={item.detail}
                  tone={item.tone}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="caseproof-two-column">
          <div className="caseproof-mini-list">
            {selectedPacketEvidence ? (
              selectedPacketEvidence.facts.map((item) => (
                <MiniRow key={item.key} label={item.label} status={item.value} detail={item.detail} />
              ))
            ) : (
              <MiniRow
                label="Selected packet"
                status="Unavailable"
                detail="No fallback packet facts are shown when actor or workspace scope cannot be verified."
                tone="danger"
              />
            )}
            {activeTrialWorkspaceId ? (
              <>
                <MiniRow
                  label="Manual-review lab"
                  status={selectedManualLabRoute?.displayName ?? "Manual-review route unavailable"}
                  detail={
                    selectedManualLabRoute
                      ? selectedManualLabRoute.detail
                      : "No lab name is inferred from the packet label, display order, or directory display name."
                  }
                  tone={selectedManualLabRoute ? "good" : "danger"}
                />
                {selectedManualLabRoute ? (
                  <MiniRow
                    label="Review posture"
                    status={selectedManualLabRoute.postureLabel}
                    detail="The packet remains a human-reviewed synthetic preview."
                    tone="good"
                  />
                ) : null}
              </>
            ) : null}
          </div>
          <div className="caseproof-mini-list">
            {selectedPacketEvidence ? (
              selectedPacketEvidence.requirements.map((item) => (
                <MiniRow
                  key={item.key}
                  label={item.label}
                  status={item.statusLabel}
                  detail={item.evidence}
                  tone={item.tone}
                />
              ))
            ) : (
              <MiniRow
                label="Requirement proof"
                status="Unavailable"
                detail="No fallback requirement rows are shown."
                tone="danger"
              />
            )}
          </div>
        </div>
      </section>

      <section className="caseproof-two-column" aria-label="CaseProof missing info and exchange drafts">
        <section
          id="caseproof-missing-info"
          className="content-band"
          aria-label="CaseProof missing info section"
          tabIndex={-1}
        >
          <div className="section-heading">
            <div>
              <h2>Missing Info</h2>
              <span>The selected packet's human-review cue stays draft-only and unsent.</span>
            </div>
            <StatusPill tone={selectedPacketEvidence?.missingInformation.tone ?? "danger"}>
              {selectedPacketEvidence?.missingInformation.statusLabel ?? "Unavailable"}
            </StatusPill>
          </div>
          {renderActiveTrialFollowUpRecovery("caseproof-missing-info")}
          <div className="caseproof-mini-list">
            {selectedPacketEvidence ? (
              <MiniRow
                label={selectedPacketEvidence.packetLabel}
                status={selectedPacketEvidence.missingInformation.statusLabel}
                detail={selectedPacketEvidence.missingInformation.detail}
                tone={selectedPacketEvidence.missingInformation.tone}
              />
            ) : (
              <MiniRow
                label="Selected packet"
                status="Unavailable"
                detail="No fallback missing-information cue is shown."
                tone="danger"
              />
            )}
            <MiniRow label="Draft behavior" status={humanReviewPreview.draftStateLabel} detail="No backend write or delivery path is called." />
          </div>
          <div className="caseproof-trial-path" role="region" aria-label="CaseProof missing info interpretation surface">
            <div className="caseproof-mini-group">
              <h3>Missing Info Interpretation</h3>
              <div className="caseproof-mini-list">
                {missingInfoInterpretation.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
            <div className="caseproof-mini-group">
              <h3>Interpretation Boundaries</h3>
              <div className="caseproof-mini-list">
                {missingInfoInterpretationBoundaries.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          id="caseproof-exchange-drafts"
          className="content-band"
          aria-label="CaseProof external exchange drafts section"
          tabIndex={-1}
        >
          <div className="section-heading">
            <div>
              <h2>External Exchange Drafts</h2>
              <span>Route candidates are visible, but sending and lab exchange remain disabled.</span>
            </div>
            <StatusPill tone="neutral">Gated off</StatusPill>
          </div>
          {renderActiveTrialFollowUpRecovery("caseproof-exchange-drafts")}
          <div className="caseproof-mini-list">
            {activeTrialWorkspaceId ? (
              <>
                <MiniRow
                  label="Manual-review lab"
                  status={selectedManualLabRoute?.displayName ?? "Manual-review route unavailable"}
                  detail={
                    selectedManualLabRoute
                      ? "The verified synthetic lab is visible only as a read-only route preview."
                      : "The exact lab binding for this workspace is unavailable, so no fallback route is shown."
                  }
                  tone={selectedManualLabRoute ? "good" : "danger"}
                />
                {selectedManualLabRoute ? (
                  <MiniRow
                    label="Review posture"
                    status={selectedManualLabRoute.postureLabel}
                    detail="No exchange or delivery action is available."
                    tone="good"
                  />
                ) : null}
              </>
            ) : null}
            <MiniRow
              label={selectedPacketEvidence?.packetLabel ?? "Selected packet"}
              status={selectedPacketEvidence?.routeDraft.statusLabel ?? "Unavailable"}
              detail={selectedPacketEvidence?.routeDraft.detail ?? "No fallback route posture is shown."}
              tone={selectedPacketEvidence?.routeDraft.tone ?? "danger"}
            />
            <MiniRow
              label="Human owner"
              status={selectedPacketEvidence?.humanReview.statusLabel ?? "Unavailable"}
              detail={selectedPacketEvidence?.humanReview.detail ?? "Workspace evidence could not be verified."}
              tone={selectedPacketEvidence?.humanReview.tone ?? "danger"}
            />
          </div>
          <div
            className="caseproof-trial-path"
            role="region"
            aria-label="CaseProof external exchange draft interpretation surface"
          >
            <div className="caseproof-mini-group">
              <h3>External Exchange Draft Blockers</h3>
              <div className="caseproof-mini-list">
                {exchangeDraftBlockerSignals.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
            <div className="caseproof-mini-group">
              <h3>Exchange Draft Interpretation</h3>
              <div className="caseproof-mini-list">
                {exchangeDraftInterpretation.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
      </section>

      <section className="caseproof-two-column" aria-label="CaseProof gates and next safe action">
        <section
          id="caseproof-gates"
          className="content-band"
          aria-label="CaseProof gates and setup section"
          tabIndex={-1}
        >
          <div className="section-heading">
            <div>
              <h2>Gates/Setup</h2>
              <span>Local/dev visibility without production enablement.</span>
            </div>
            <StatusPill tone="neutral">Protected</StatusPill>
          </div>
          <div className="caseproof-mini-list">
            <MiniRow label="Manual packet" status={humanReviewPreview.manualPacketLabel} detail="No packet download, upload, storage, or email path is present." />
            <MiniRow label="Exchange" status={humanReviewPreview.exchangeLabel} detail="No lab exchange or status-event write is available." />
            <MiniRow label="Release readiness" status={`${releaseReadinessSummary.locked} locked`} detail="Production and PHI gates remain closed." />
          </div>
        </section>

        <section
          id="caseproof-next-safe-action"
          className="content-band"
          aria-label="CaseProof next safe action section"
          tabIndex={-1}
        >
          <div className="section-heading">
            <div>
              <h2>Next Safe Action</h2>
              <span>What staff or a developer can safely inspect next.</span>
            </div>
            <StatusPill tone="warn">Read-only</StatusPill>
          </div>
          <div className="caseproof-mini-list">
            <MiniRow label="Next action" status="Inspect only" detail={nextSetupAction(signals)} tone="warn" />
            <MiniRow
              label="Do not do yet"
              status="No protected action"
              detail="No sending, uploads, AI review, public links, production flags, account switching, or PHI entry."
            />
          </div>
          <div
            id="caseproof-trial-setup-handoff"
            className="caseproof-trial-path caseproof-review-target"
            role="region"
            aria-label="CaseProof trial setup handoff surface"
            tabIndex={-1}
          >
            <div className="caseproof-mini-group">
              <h3>Trial Setup Handoff</h3>
              <div className="caseproof-mini-list">
                {trialSetupHandoff.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
            <div className="caseproof-mini-group">
              <h3>Handoff Boundaries</h3>
              <div className="caseproof-mini-list">
                {trialSetupHandoffBoundaries.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
          </div>
          <div
            className="caseproof-review-continuation"
            role="region"
            aria-label="Trial Setup Handoff to controlled staging prerequisites"
          >
            <div>
              <span>Next staging step</span>
              <h3>Controlled Staging Review</h3>
              <p>Read-only view of evidence and open questions for a possible future staging discussion.</p>
            </div>
            <button
              type="button"
              className="primary-button"
              onClick={openControlledStagingPrerequisitesFromSetupHandoff}
            >
              <ShieldCheck size={17} />
              Continue to Controlled Staging Prerequisites
            </button>
            <small>
              Focus only. No setup, provisioning, request, schedule, approval, checklist state, decision, PHI entry, or
              staging run is created or saved.
            </small>
          </div>
          <div
            id="caseproof-controlled-staging-prerequisites"
            className="caseproof-trial-path caseproof-review-target"
            role="region"
            aria-label="CaseProof controlled staging prerequisites surface"
            tabIndex={-1}
          >
            <div className="caseproof-mini-group">
              <h3>Owner Setup Evidence</h3>
              <div className="caseproof-mini-list">
                {ownerSetupEvidence.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
            <div className="caseproof-mini-group">
              <h3>Prerequisite Boundaries</h3>
              <div className="caseproof-mini-list">
                {controlledStagingPrerequisites.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
          </div>
          <div
            className="caseproof-review-continuation"
            role="region"
            aria-label="Controlled Staging Prerequisites to staging and pilot review"
          >
            <div>
              <span>Next staging step</span>
              <h3>Pilot Boundary Review</h3>
              <p>Read-only view of what remains owner-held before any separately authorized staging or pilot work.</p>
            </div>
            <button type="button" className="primary-button" onClick={openStagingPilotReviewFromPrerequisites}>
              <ClipboardCheck size={17} />
              Continue to Staging And Pilot Review
            </button>
            <small>
              Focus only. No staging or pilot execution, approval, nomination, case selection, PHI entry, production
              change, runtime action, or saved review state is created.
            </small>
          </div>
          <div
            id="caseproof-staging-pilot-review"
            className="caseproof-trial-path caseproof-review-target"
            role="region"
            aria-label="CaseProof staging and pilot review surface"
            tabIndex={-1}
          >
            <div className="caseproof-mini-group">
              <h3>Review Inputs</h3>
              <div className="caseproof-mini-list">
                {stagingPilotReviewInputs.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
            <div className="caseproof-mini-group">
              <h3>Pilot Prerequisites</h3>
              <div className="caseproof-mini-list">
                {pilotPrerequisiteReview.map((item) => (
                  <MiniRow
                    key={item.label}
                    label={item.label}
                    status={item.status}
                    detail={item.detail}
                    tone={item.tone}
                  />
                ))}
              </div>
            </div>
          </div>
          <div
            className="caseproof-review-continuation"
            role="region"
            aria-label="Staging And Pilot Review to gates and setup"
          >
            <div>
              <span>Final status step</span>
              <h3>Confirm Closed Gates</h3>
              <p>Review the existing gate posture before ending the synthetic walkthrough.</p>
            </div>
            <button type="button" className="primary-button" onClick={openGatesFromStagingPilotReview}>
              <ShieldCheck size={17} />
              Continue to Gates/Setup
            </button>
            <small>
              Focus only. No gate decision, setup request, staging run, pilot action, approval, PHI entry, production
              change, or saved status is created.
            </small>
          </div>
        </section>
        <div
          className="caseproof-review-continuation caseproof-status-closeout"
          role="region"
          aria-label="CaseProof status closeout"
        >
          <div>
            <span>Final status check</span>
            <h3>Close The Synthetic Review</h3>
            <p>Confirm the current next action or the boundaries that remain closed.</p>
          </div>
          <div className="caseproof-review-continuation-actions">
            <button type="button" className="primary-button" onClick={openNextSafeActionFromGates}>
              <ChevronRight size={17} />
              Continue to Next Safe Action
            </button>
            <button type="button" className="primary-button" onClick={openWorkflowBoundariesFromGates}>
              <Workflow size={17} />
              Continue to Workflow Boundaries
            </button>
          </div>
          <small>
            Focus only. No gate result, next action, setup state, staging state, pilot state, production change, or
            runtime action is created or saved.
          </small>
        </div>
      </section>

      <section
        id="caseproof-workflow-boundaries"
        className="content-band caseproof-review-target"
        aria-label="CaseProof workflow boundaries"
        tabIndex={-1}
      >
        <div className="section-heading">
          <div>
            <h2>Boundaries</h2>
            <span>This page is visible product progress without enabling risky behavior.</span>
          </div>
          <Workflow size={20} />
        </div>
        <div className="caseproof-boundary-list" role="list">
          {[
            currentTrialWorkspaceRuntime.status === "ready" || currentTrialWorkspaceRuntime.status === "empty"
              ? "Changes are limited to the sample workspace, bounded trial progress and feedback, and the manual join-code flow; no real-case, route, exchange, staging, or production change is available."
              : "No real-case, route, exchange, staging, or production write is available.",
            "No sending, dispatch, lab exchange, uploads, storage, or public links.",
            "No AI/model calls or diagnostic behavior.",
            "No production flag enablement, account switching, or PHI behavior."
          ].map((item) => (
            <span key={item} role="listitem">
              {item}
            </span>
          ))}
        </div>
      </section>
        </div>
      ) : null}
    </div>
  );
}
