import type { CaseProofSyntheticTrialHandoffRehearsalState } from "../types";

export const CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_TARGET = "caseproof-exchange-drafts" as const;

export type CaseProofSyntheticTrialHandoffInspectionTargetId =
  typeof CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_TARGET;

export type CaseProofSyntheticTrialHandoffInspectionPhase = "demo";

export type CaseProofSyntheticTrialHandoffInspectionTransition = Exclude<
  CaseProofSyntheticTrialHandoffRehearsalState,
  "not_started"
>;

export type CaseProofSyntheticTrialHandoffInspectionKey =
  `${1 | 2 | 3}:${CaseProofSyntheticTrialHandoffInspectionTransition}`;

export interface CaseProofSyntheticTrialHandoffInspectionStep {
  readonly nextState: CaseProofSyntheticTrialHandoffInspectionTransition;
  readonly targetId: CaseProofSyntheticTrialHandoffInspectionTargetId;
  readonly phase: CaseProofSyntheticTrialHandoffInspectionPhase;
  readonly inspectTitle: string;
  readonly inspectDetail: string;
  readonly inspectActionLabel: string;
  readonly recordTitle: string;
  readonly recordDetail: string;
  readonly recordActionLabel: string;
}

export type CaseProofSyntheticTrialHandoffInspectionAction =
  | {
      readonly kind: "inspect_handoff_rehearsal";
      readonly displayOrder: 1 | 2 | 3;
      readonly nextState: CaseProofSyntheticTrialHandoffInspectionTransition;
      readonly targetId: CaseProofSyntheticTrialHandoffInspectionTargetId;
      readonly phase: CaseProofSyntheticTrialHandoffInspectionPhase;
      readonly title: string;
      readonly detail: string;
      readonly actionLabel: string;
    }
  | {
      readonly kind: "record_handoff_rehearsal";
      readonly displayOrder: 1 | 2 | 3;
      readonly nextState: CaseProofSyntheticTrialHandoffInspectionTransition;
      readonly targetId: CaseProofSyntheticTrialHandoffInspectionTargetId;
      readonly phase: CaseProofSyntheticTrialHandoffInspectionPhase;
      readonly title: string;
      readonly detail: string;
      readonly actionLabel: string;
    };

export interface CaseProofSyntheticTrialHandoffInspectionState {
  readonly actorKey: string | null;
  readonly workspaceId: string | null;
  readonly inspectedTransitionKeys: readonly CaseProofSyntheticTrialHandoffInspectionKey[];
}

const handoffInspectionSteps: Readonly<
  Record<CaseProofSyntheticTrialHandoffInspectionTransition, CaseProofSyntheticTrialHandoffInspectionStep>
> = Object.freeze({
  rehearsal_prepared: Object.freeze({
    nextState: "rehearsal_prepared",
    targetId: CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_TARGET,
    phase: "demo",
    inspectTitle: "Inspect the route draft before prepare",
    inspectDetail:
      "Open the existing External Exchange Drafts surface before this rehearsal can be prepared. No send or lab exchange is enabled. This is not identity proof.",
    inspectActionLabel: "Open route draft",
    recordTitle: "Prepare this rehearsal",
    recordDetail:
      "This session opened External Exchange Drafts. Preparing saves only the existing rehearsal-prepared transition for the current packet.",
    recordActionLabel: "Prepare this rehearsal"
  }),
  rehearsal_recorded: Object.freeze({
    nextState: "rehearsal_recorded",
    targetId: CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_TARGET,
    phase: "demo",
    inspectTitle: "Inspect the route draft before record",
    inspectDetail:
      "Open the existing External Exchange Drafts surface before this rehearsal can be recorded. No send or lab exchange is enabled. This is not identity proof.",
    inspectActionLabel: "Open route draft",
    recordTitle: "Record this rehearsal",
    recordDetail:
      "This session opened External Exchange Drafts. Recording saves only the existing rehearsal-recorded transition for the current packet.",
    recordActionLabel: "Record this rehearsal"
  })
});

export const EMPTY_CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_INSPECTION_STATE: CaseProofSyntheticTrialHandoffInspectionState =
  Object.freeze({
    actorKey: null,
    workspaceId: null,
    inspectedTransitionKeys: Object.freeze([])
  });

export function handoffInspectionKey(
  displayOrder: 1 | 2 | 3,
  nextState: CaseProofSyntheticTrialHandoffInspectionTransition
): CaseProofSyntheticTrialHandoffInspectionKey {
  return `${displayOrder}:${nextState}`;
}

export function getCaseProofSyntheticTrialHandoffInspectionStep(
  nextState: CaseProofSyntheticTrialHandoffInspectionTransition
): CaseProofSyntheticTrialHandoffInspectionStep {
  return handoffInspectionSteps[nextState];
}

export function bindCaseProofSyntheticTrialHandoffInspection(
  state: CaseProofSyntheticTrialHandoffInspectionState,
  actorKey: string | null,
  workspaceId: string | null
): CaseProofSyntheticTrialHandoffInspectionState {
  if (state.actorKey === actorKey && state.workspaceId === workspaceId) {
    return state;
  }
  return Object.freeze({
    actorKey,
    workspaceId,
    inspectedTransitionKeys: Object.freeze([])
  });
}

export function scopedCaseProofSyntheticTrialHandoffInspection(
  state: CaseProofSyntheticTrialHandoffInspectionState,
  actorKey: string | null,
  workspaceId: string | null
): readonly CaseProofSyntheticTrialHandoffInspectionKey[] {
  if (!actorKey || !workspaceId || state.actorKey !== actorKey || state.workspaceId !== workspaceId) {
    return Object.freeze([]);
  }
  return state.inspectedTransitionKeys;
}

export function recordCaseProofSyntheticTrialHandoffInspection(
  state: CaseProofSyntheticTrialHandoffInspectionState,
  actorKey: string | null,
  workspaceId: string | null,
  displayOrder: 1 | 2 | 3,
  nextState: CaseProofSyntheticTrialHandoffInspectionTransition
): CaseProofSyntheticTrialHandoffInspectionState {
  if (!actorKey || !workspaceId) {
    return bindCaseProofSyntheticTrialHandoffInspection(state, actorKey, workspaceId);
  }
  const bound = bindCaseProofSyntheticTrialHandoffInspection(state, actorKey, workspaceId);
  const key = handoffInspectionKey(displayOrder, nextState);
  if (bound.inspectedTransitionKeys.includes(key)) {
    return bound;
  }
  return Object.freeze({
    actorKey,
    workspaceId,
    inspectedTransitionKeys: Object.freeze([...bound.inspectedTransitionKeys, key])
  });
}

export function canRecordCaseProofSyntheticTrialHandoffRehearsal(
  displayOrder: 1 | 2 | 3,
  nextState: CaseProofSyntheticTrialHandoffInspectionTransition,
  inspectedTransitionKeys: readonly CaseProofSyntheticTrialHandoffInspectionKey[]
): boolean {
  return inspectedTransitionKeys.includes(handoffInspectionKey(displayOrder, nextState));
}

export function deriveCaseProofSyntheticTrialHandoffInspectionAction(input: {
  enabled: boolean;
  displayOrder: 1 | 2 | 3 | null;
  nextState: CaseProofSyntheticTrialHandoffInspectionTransition | null;
  inspectedTransitionKeys: readonly CaseProofSyntheticTrialHandoffInspectionKey[];
}): CaseProofSyntheticTrialHandoffInspectionAction | null {
  if (!input.enabled || input.displayOrder === null || input.nextState === null) {
    return null;
  }
  const step = handoffInspectionSteps[input.nextState];
  const inspected = input.inspectedTransitionKeys.includes(
    handoffInspectionKey(input.displayOrder, input.nextState)
  );
  if (inspected) {
    return Object.freeze({
      kind: "record_handoff_rehearsal",
      displayOrder: input.displayOrder,
      nextState: step.nextState,
      targetId: step.targetId,
      phase: step.phase,
      title: step.recordTitle,
      detail: step.recordDetail,
      actionLabel: step.recordActionLabel
    });
  }
  return Object.freeze({
    kind: "inspect_handoff_rehearsal",
    displayOrder: input.displayOrder,
    nextState: step.nextState,
    targetId: step.targetId,
    phase: step.phase,
    title: step.inspectTitle,
    detail: step.inspectDetail,
    actionLabel: step.inspectActionLabel
  });
}

export function handoffInspectionTransitionForOpenedTarget(input: {
  targetId: string | null;
  displayOrder: 1 | 2 | 3 | null;
  nextState: CaseProofSyntheticTrialHandoffInspectionTransition | null;
}): CaseProofSyntheticTrialHandoffInspectionTransition | null {
  if (!input.targetId || input.displayOrder === null || input.nextState === null) {
    return null;
  }
  return handoffInspectionSteps[input.nextState].targetId === input.targetId ? input.nextState : null;
}
