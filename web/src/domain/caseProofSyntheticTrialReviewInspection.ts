import {
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
  type CaseProofSyntheticTrialReviewCheckpointId
} from "../types";

export const CASEPROOF_SYNTHETIC_TRIAL_REVIEW_INSPECTION_TARGETS = {
  intake: "caseproof-case-packets",
  evidence: "caseproof-case-packets",
  missing: "caseproof-missing-info",
  route: "caseproof-exchange-drafts",
  review: "caseproof-trial-readout"
} as const;

export type CaseProofSyntheticTrialReviewInspectionTargetId =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_REVIEW_INSPECTION_TARGETS)[CaseProofSyntheticTrialReviewCheckpointId];

export type CaseProofSyntheticTrialReviewInspectionPhase = "demo" | "review";

export interface CaseProofSyntheticTrialReviewInspectionStep {
  readonly checkpointId: CaseProofSyntheticTrialReviewCheckpointId;
  readonly targetId: CaseProofSyntheticTrialReviewInspectionTargetId;
  readonly phase: CaseProofSyntheticTrialReviewInspectionPhase;
  readonly inspectTitle: string;
  readonly inspectDetail: string;
  readonly inspectActionLabel: string;
  readonly recordTitle: string;
  readonly recordDetail: string;
  readonly recordActionLabel: string;
}

export type CaseProofSyntheticTrialReviewInspectionKey = `${1 | 2 | 3}:${CaseProofSyntheticTrialReviewCheckpointId}`;

export type CaseProofSyntheticTrialReviewInspectionAction =
  | {
      readonly kind: "inspect_review_checkpoint";
      readonly checkpointId: CaseProofSyntheticTrialReviewCheckpointId;
      readonly displayOrder: 1 | 2 | 3;
      readonly targetId: CaseProofSyntheticTrialReviewInspectionTargetId;
      readonly phase: CaseProofSyntheticTrialReviewInspectionPhase;
      readonly title: string;
      readonly detail: string;
      readonly actionLabel: string;
    }
  | {
      readonly kind: "record_review_checkpoint";
      readonly checkpointId: CaseProofSyntheticTrialReviewCheckpointId;
      readonly displayOrder: 1 | 2 | 3;
      readonly targetId: CaseProofSyntheticTrialReviewInspectionTargetId;
      readonly phase: CaseProofSyntheticTrialReviewInspectionPhase;
      readonly title: string;
      readonly detail: string;
      readonly actionLabel: string;
    };

export interface CaseProofSyntheticTrialReviewInspectionState {
  readonly actorKey: string | null;
  readonly workspaceId: string | null;
  readonly inspectedCheckpointKeys: readonly CaseProofSyntheticTrialReviewInspectionKey[];
}

const reviewInspectionSteps: Readonly<
  Record<CaseProofSyntheticTrialReviewCheckpointId, CaseProofSyntheticTrialReviewInspectionStep>
> = Object.freeze({
  intake: Object.freeze({
    checkpointId: "intake",
    targetId: "caseproof-case-packets",
    phase: "demo",
    inspectTitle: "Inspect packet intake evidence",
    inspectDetail:
      "Open the existing Case Packets surface before intake can be recorded. This is not identity proof, training completion, or approval.",
    inspectActionLabel: "Open packet evidence",
    recordTitle: "Record the intake review checkpoint",
    recordDetail:
      "This session opened Case Packets. Recording saves only the intake checkbox for the current packet.",
    recordActionLabel: "Record this review checkpoint"
  }),
  evidence: Object.freeze({
    checkpointId: "evidence",
    targetId: "caseproof-case-packets",
    phase: "demo",
    inspectTitle: "Inspect packet evidence",
    inspectDetail:
      "Open the existing Case Packets surface before evidence can be recorded. Packet facts stay unchanged.",
    inspectActionLabel: "Open packet evidence",
    recordTitle: "Record the evidence review checkpoint",
    recordDetail:
      "This session opened Case Packets. Recording saves only the evidence checkbox for the current packet.",
    recordActionLabel: "Record this review checkpoint"
  }),
  missing: Object.freeze({
    checkpointId: "missing",
    targetId: "caseproof-missing-info",
    phase: "demo",
    inspectTitle: "Inspect missing information",
    inspectDetail:
      "Open the existing Missing Info surface before this checkpoint can be recorded. No clinical fact is changed.",
    inspectActionLabel: "Open missing information",
    recordTitle: "Record the missing-information review checkpoint",
    recordDetail:
      "This session opened Missing Info. Recording saves only that review checkbox for the current packet.",
    recordActionLabel: "Record this review checkpoint"
  }),
  route: Object.freeze({
    checkpointId: "route",
    targetId: "caseproof-exchange-drafts",
    phase: "demo",
    inspectTitle: "Inspect the route draft",
    inspectDetail:
      "Open the existing External Exchange Drafts surface before route review can be recorded. No send or lab exchange is enabled.",
    inspectActionLabel: "Open route draft",
    recordTitle: "Record the route-draft review checkpoint",
    recordDetail:
      "This session opened External Exchange Drafts. Recording saves only that review checkbox for the current packet.",
    recordActionLabel: "Record this review checkpoint"
  }),
  review: Object.freeze({
    checkpointId: "review",
    targetId: "caseproof-trial-readout",
    phase: "review",
    inspectTitle: "Inspect human-ownership review",
    inspectDetail:
      "Open the existing Trial Readout surface before human-ownership review can be recorded. This is not approval or a routing decision.",
    inspectActionLabel: "Open trial readout",
    recordTitle: "Record the human-ownership review checkpoint",
    recordDetail:
      "This session opened Trial Readout. Recording saves only that review checkbox for the current packet.",
    recordActionLabel: "Record this review checkpoint"
  })
});

export const EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REVIEW_INSPECTION_STATE: CaseProofSyntheticTrialReviewInspectionState =
  Object.freeze({
    actorKey: null,
    workspaceId: null,
    inspectedCheckpointKeys: Object.freeze([])
  });

export function reviewInspectionKey(
  displayOrder: 1 | 2 | 3,
  checkpointId: CaseProofSyntheticTrialReviewCheckpointId
): CaseProofSyntheticTrialReviewInspectionKey {
  return `${displayOrder}:${checkpointId}`;
}

export function getCaseProofSyntheticTrialReviewInspectionStep(
  checkpointId: CaseProofSyntheticTrialReviewCheckpointId
): CaseProofSyntheticTrialReviewInspectionStep {
  return reviewInspectionSteps[checkpointId];
}

export function bindCaseProofSyntheticTrialReviewInspection(
  state: CaseProofSyntheticTrialReviewInspectionState,
  actorKey: string | null,
  workspaceId: string | null
): CaseProofSyntheticTrialReviewInspectionState {
  if (state.actorKey === actorKey && state.workspaceId === workspaceId) {
    return state;
  }
  return Object.freeze({
    actorKey,
    workspaceId,
    inspectedCheckpointKeys: Object.freeze([])
  });
}

export function scopedCaseProofSyntheticTrialReviewInspection(
  state: CaseProofSyntheticTrialReviewInspectionState,
  actorKey: string | null,
  workspaceId: string | null
): readonly CaseProofSyntheticTrialReviewInspectionKey[] {
  if (!actorKey || !workspaceId || state.actorKey !== actorKey || state.workspaceId !== workspaceId) {
    return Object.freeze([]);
  }
  return state.inspectedCheckpointKeys;
}

export function recordCaseProofSyntheticTrialReviewInspection(
  state: CaseProofSyntheticTrialReviewInspectionState,
  actorKey: string | null,
  workspaceId: string | null,
  displayOrder: 1 | 2 | 3,
  checkpointId: CaseProofSyntheticTrialReviewCheckpointId
): CaseProofSyntheticTrialReviewInspectionState {
  if (!actorKey || !workspaceId) {
    return bindCaseProofSyntheticTrialReviewInspection(state, actorKey, workspaceId);
  }
  const bound = bindCaseProofSyntheticTrialReviewInspection(state, actorKey, workspaceId);
  const key = reviewInspectionKey(displayOrder, checkpointId);
  if (bound.inspectedCheckpointKeys.includes(key)) {
    return bound;
  }
  return Object.freeze({
    actorKey,
    workspaceId,
    inspectedCheckpointKeys: Object.freeze([...bound.inspectedCheckpointKeys, key])
  });
}

export function canRecordCaseProofSyntheticTrialReviewCheckpoint(
  displayOrder: 1 | 2 | 3,
  checkpointId: CaseProofSyntheticTrialReviewCheckpointId,
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[],
  inspectedCheckpointKeys: readonly CaseProofSyntheticTrialReviewInspectionKey[]
): boolean {
  return (
    completedCheckpointIds.includes(checkpointId) ||
    inspectedCheckpointKeys.includes(reviewInspectionKey(displayOrder, checkpointId))
  );
}

export function deriveCaseProofSyntheticTrialReviewInspectionAction(input: {
  enabled: boolean;
  displayOrder: 1 | 2 | 3 | null;
  checkpointId: CaseProofSyntheticTrialReviewCheckpointId | null;
  inspectedCheckpointKeys: readonly CaseProofSyntheticTrialReviewInspectionKey[];
}): CaseProofSyntheticTrialReviewInspectionAction | null {
  if (!input.enabled || input.displayOrder === null || input.checkpointId === null) {
    return null;
  }
  const step = reviewInspectionSteps[input.checkpointId];
  const inspected = input.inspectedCheckpointKeys.includes(
    reviewInspectionKey(input.displayOrder, input.checkpointId)
  );
  if (inspected) {
    return Object.freeze({
      kind: "record_review_checkpoint",
      checkpointId: step.checkpointId,
      displayOrder: input.displayOrder,
      targetId: step.targetId,
      phase: step.phase,
      title: step.recordTitle,
      detail: step.recordDetail,
      actionLabel: step.recordActionLabel
    });
  }
  return Object.freeze({
    kind: "inspect_review_checkpoint",
    checkpointId: step.checkpointId,
    displayOrder: input.displayOrder,
    targetId: step.targetId,
    phase: step.phase,
    title: step.inspectTitle,
    detail: step.inspectDetail,
    actionLabel: step.inspectActionLabel
  });
}

export function reviewInspectionCheckpointForOpenedTarget(input: {
  targetId: string | null;
  displayOrder: 1 | 2 | 3 | null;
  checkpointId: CaseProofSyntheticTrialReviewCheckpointId | null;
}): CaseProofSyntheticTrialReviewCheckpointId | null {
  if (!input.targetId || input.displayOrder === null || input.checkpointId === null) {
    return null;
  }
  return reviewInspectionSteps[input.checkpointId].targetId === input.targetId
    ? input.checkpointId
    : null;
}

export function nextReviewInspectionCheckpointId(
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[]
): CaseProofSyntheticTrialReviewCheckpointId | null {
  return (
    CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.find(
      (checkpointId) => !completedCheckpointIds.includes(checkpointId)
    ) ?? null
  );
}
