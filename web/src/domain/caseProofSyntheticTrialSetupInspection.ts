import {
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS,
  type CaseProofSyntheticTrialOnboardingStepId
} from "../types";

export const CASEPROOF_SYNTHETIC_TRIAL_SETUP_INSPECTION_TARGETS = {
  "review-demo-workflow": "caseproof-demo-workflow",
  "inspect-packet-readiness": "caseproof-synthetic-workbench",
  "review-closed-actions": "caseproof-workflow-boundaries",
  "identify-next-safe-action": "caseproof-next-safe-action"
} as const;

export type CaseProofSyntheticTrialSetupInspectionTargetId =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_SETUP_INSPECTION_TARGETS)[CaseProofSyntheticTrialOnboardingStepId];

export type CaseProofSyntheticTrialSetupInspectionPhase = "demo" | "status";

export interface CaseProofSyntheticTrialSetupInspectionStep {
  readonly stepId: CaseProofSyntheticTrialOnboardingStepId;
  readonly targetId: CaseProofSyntheticTrialSetupInspectionTargetId;
  readonly phase: CaseProofSyntheticTrialSetupInspectionPhase;
  readonly inspectTitle: string;
  readonly inspectDetail: string;
  readonly inspectActionLabel: string;
  readonly recordTitle: string;
  readonly recordDetail: string;
  readonly recordActionLabel: string;
}

export type CaseProofSyntheticTrialSetupInspectionAction =
  | {
      readonly kind: "inspect_setup_step";
      readonly stepId: CaseProofSyntheticTrialOnboardingStepId;
      readonly targetId: CaseProofSyntheticTrialSetupInspectionTargetId;
      readonly phase: CaseProofSyntheticTrialSetupInspectionPhase;
      readonly title: string;
      readonly detail: string;
      readonly actionLabel: string;
    }
  | {
      readonly kind: "record_setup_step";
      readonly stepId: CaseProofSyntheticTrialOnboardingStepId;
      readonly targetId: CaseProofSyntheticTrialSetupInspectionTargetId;
      readonly phase: CaseProofSyntheticTrialSetupInspectionPhase;
      readonly title: string;
      readonly detail: string;
      readonly actionLabel: string;
    };

export interface CaseProofSyntheticTrialSetupInspectionState {
  readonly actorKey: string | null;
  readonly workspaceId: string | null;
  readonly inspectedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[];
}

const setupInspectionSteps: Readonly<
  Record<CaseProofSyntheticTrialOnboardingStepId, CaseProofSyntheticTrialSetupInspectionStep>
> = Object.freeze({
  "review-demo-workflow": Object.freeze({
    stepId: "review-demo-workflow",
    targetId: "caseproof-demo-workflow",
    phase: "demo",
    inspectTitle: "Inspect the synthetic demo workflow",
    inspectDetail:
      "Open the existing clinic-to-lab demo story before this setup step can be recorded. This is not identity proof, training completion, or approval.",
    inspectActionLabel: "Open demo workflow",
    recordTitle: "Record the demo-workflow setup step",
    recordDetail:
      "This session opened the synthetic demo workflow. Recording saves only that setup checkbox for this workspace.",
    recordActionLabel: "Record this setup step"
  }),
  "inspect-packet-readiness": Object.freeze({
    stepId: "inspect-packet-readiness",
    targetId: "caseproof-synthetic-workbench",
    phase: "demo",
    inspectTitle: "Inspect packet readiness",
    inspectDetail:
      "Open the existing synthetic packet workbench before this setup step can be recorded. Packet facts stay unchanged.",
    inspectActionLabel: "Open packet readiness",
    recordTitle: "Record the packet-readiness setup step",
    recordDetail:
      "This session opened the synthetic packet workbench. Recording saves only that setup checkbox for this workspace.",
    recordActionLabel: "Record this setup step"
  }),
  "review-closed-actions": Object.freeze({
    stepId: "review-closed-actions",
    targetId: "caseproof-workflow-boundaries",
    phase: "status",
    inspectTitle: "Inspect closed actions",
    inspectDetail:
      "Open the existing closed-boundary facts before this setup step can be recorded. No send, upload, exchange, or production action is enabled.",
    inspectActionLabel: "Open closed actions",
    recordTitle: "Record the closed-actions setup step",
    recordDetail:
      "This session opened the closed-boundary facts. Recording saves only that setup checkbox for this workspace.",
    recordActionLabel: "Record this setup step"
  }),
  "identify-next-safe-action": Object.freeze({
    stepId: "identify-next-safe-action",
    targetId: "caseproof-next-safe-action",
    phase: "status",
    inspectTitle: "Inspect the next safe action",
    inspectDetail:
      "Open the existing next-safe-action cue before this setup step can be recorded. No staging, pilot, or production path is started.",
    inspectActionLabel: "Open next safe action",
    recordTitle: "Record the next-safe-action setup step",
    recordDetail:
      "This session opened the next-safe-action cue. Recording saves only that setup checkbox for this workspace.",
    recordActionLabel: "Record this setup step"
  })
});

export const EMPTY_CASEPROOF_SYNTHETIC_TRIAL_SETUP_INSPECTION_STATE: CaseProofSyntheticTrialSetupInspectionState =
  Object.freeze({
    actorKey: null,
    workspaceId: null,
    inspectedStepIds: Object.freeze([])
  });

export function getCaseProofSyntheticTrialSetupInspectionStep(
  stepId: CaseProofSyntheticTrialOnboardingStepId
): CaseProofSyntheticTrialSetupInspectionStep {
  return setupInspectionSteps[stepId];
}

export function getCaseProofSyntheticTrialSetupInspectionStepForTarget(
  targetId: string | null
): CaseProofSyntheticTrialSetupInspectionStep | null {
  if (!targetId) {
    return null;
  }
  const stepId = CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.find(
    (candidate) => setupInspectionSteps[candidate].targetId === targetId
  );
  return stepId ? setupInspectionSteps[stepId] : null;
}

export function nextCaseProofSyntheticTrialSetupInspectionStep(
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[]
): CaseProofSyntheticTrialSetupInspectionStep | null {
  const completed = new Set(completedStepIds);
  const stepId = CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.find((candidate) => !completed.has(candidate));
  return stepId ? setupInspectionSteps[stepId] : null;
}

export function scopedCaseProofSyntheticTrialSetupInspection(
  state: CaseProofSyntheticTrialSetupInspectionState,
  actorKey: string | null,
  workspaceId: string | null
): readonly CaseProofSyntheticTrialOnboardingStepId[] {
  if (!actorKey || !workspaceId || state.actorKey !== actorKey || state.workspaceId !== workspaceId) {
    return Object.freeze([]);
  }
  return state.inspectedStepIds;
}

export function bindCaseProofSyntheticTrialSetupInspection(
  state: CaseProofSyntheticTrialSetupInspectionState,
  actorKey: string | null,
  workspaceId: string | null
): CaseProofSyntheticTrialSetupInspectionState {
  if (state.actorKey === actorKey && state.workspaceId === workspaceId) {
    return state;
  }
  return Object.freeze({
    actorKey,
    workspaceId,
    inspectedStepIds: Object.freeze([])
  });
}

export function recordCaseProofSyntheticTrialSetupInspection(
  state: CaseProofSyntheticTrialSetupInspectionState,
  actorKey: string | null,
  workspaceId: string | null,
  stepId: CaseProofSyntheticTrialOnboardingStepId
): CaseProofSyntheticTrialSetupInspectionState {
  if (!actorKey || !workspaceId) {
    return bindCaseProofSyntheticTrialSetupInspection(state, actorKey, workspaceId);
  }
  const bound = bindCaseProofSyntheticTrialSetupInspection(state, actorKey, workspaceId);
  if (bound.inspectedStepIds.includes(stepId)) {
    return bound;
  }
  return Object.freeze({
    actorKey,
    workspaceId,
    inspectedStepIds: Object.freeze([...bound.inspectedStepIds, stepId])
  });
}

export function canRecordCaseProofSyntheticTrialSetupStep(
  stepId: CaseProofSyntheticTrialOnboardingStepId,
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[],
  inspectedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[]
): boolean {
  return completedStepIds.includes(stepId) || inspectedStepIds.includes(stepId);
}

export function deriveCaseProofSyntheticTrialSetupInspectionAction(input: {
  enabled: boolean;
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[];
  inspectedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[];
}): CaseProofSyntheticTrialSetupInspectionAction | null {
  if (!input.enabled) {
    return null;
  }
  const nextStep = nextCaseProofSyntheticTrialSetupInspectionStep(input.completedStepIds);
  if (!nextStep) {
    return null;
  }
  if (input.inspectedStepIds.includes(nextStep.stepId)) {
    return Object.freeze({
      kind: "record_setup_step",
      stepId: nextStep.stepId,
      targetId: nextStep.targetId,
      phase: nextStep.phase,
      title: nextStep.recordTitle,
      detail: nextStep.recordDetail,
      actionLabel: nextStep.recordActionLabel
    });
  }
  return Object.freeze({
    kind: "inspect_setup_step",
    stepId: nextStep.stepId,
    targetId: nextStep.targetId,
    phase: nextStep.phase,
    title: nextStep.inspectTitle,
    detail: nextStep.inspectDetail,
    actionLabel: nextStep.inspectActionLabel
  });
}
