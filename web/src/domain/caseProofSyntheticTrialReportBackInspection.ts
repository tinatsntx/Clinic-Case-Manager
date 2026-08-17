import type {
  CaseProofSyntheticTrialReportBackChoice,
  CaseProofSyntheticTrialReportBackChoices
} from "../types";

export const CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_CHOICE_KEYS = [
  "workflowClarity",
  "packetEvidenceClarity",
  "missingInformationClarity",
  "routeOwnerClarity",
  "trialReadoutClarity"
] as const;

export type CaseProofSyntheticTrialReportBackInspectionChoiceKey =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_CHOICE_KEYS)[number];

export const CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_TARGETS = {
  workflowClarity: "caseproof-synthetic-workbench",
  packetEvidenceClarity: "caseproof-case-packets",
  missingInformationClarity: "caseproof-missing-info",
  routeOwnerClarity: "caseproof-exchange-drafts",
  trialReadoutClarity: "caseproof-trial-readout"
} as const;

export type CaseProofSyntheticTrialReportBackInspectionTargetId =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_TARGETS)[CaseProofSyntheticTrialReportBackInspectionChoiceKey];

export type CaseProofSyntheticTrialReportBackInspectionPhase = "demo" | "review";

export type CaseProofSyntheticTrialReportBackInspectionKey =
  CaseProofSyntheticTrialReportBackInspectionChoiceKey;

export interface CaseProofSyntheticTrialReportBackInspectionStep {
  readonly choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey;
  readonly targetId: CaseProofSyntheticTrialReportBackInspectionTargetId;
  readonly phase: CaseProofSyntheticTrialReportBackInspectionPhase;
  readonly inspectTitle: string;
  readonly inspectDetail: string;
  readonly inspectActionLabel: string;
  readonly recordTitle: string;
  readonly recordDetail: string;
  readonly recordActionLabel: string;
}

export type CaseProofSyntheticTrialReportBackInspectionAction =
  | {
      readonly kind: "inspect_report_back_choice";
      readonly choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey;
      readonly targetId: CaseProofSyntheticTrialReportBackInspectionTargetId;
      readonly phase: CaseProofSyntheticTrialReportBackInspectionPhase;
      readonly title: string;
      readonly detail: string;
      readonly actionLabel: string;
    }
  | {
      readonly kind: "record_report_back_choice";
      readonly choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey;
      readonly targetId: CaseProofSyntheticTrialReportBackInspectionTargetId;
      readonly phase: CaseProofSyntheticTrialReportBackInspectionPhase;
      readonly title: string;
      readonly detail: string;
      readonly actionLabel: string;
    };

export interface CaseProofSyntheticTrialReportBackInspectionState {
  readonly actorKey: string | null;
  readonly workspaceId: string | null;
  readonly inspectedChoiceKeys: readonly CaseProofSyntheticTrialReportBackInspectionKey[];
}

const reportBackInspectionSteps: Readonly<
  Record<
    CaseProofSyntheticTrialReportBackInspectionChoiceKey,
    CaseProofSyntheticTrialReportBackInspectionStep
  >
> = Object.freeze({
  workflowClarity: Object.freeze({
    choiceKey: "workflowClarity",
    targetId: "caseproof-synthetic-workbench",
    phase: "demo",
    inspectTitle: "Inspect the synthetic workflow entry",
    inspectDetail:
      "Open the existing Trial Workbench surface before this report-back choice can be answered. This is not identity proof, approval, or a decision.",
    inspectActionLabel: "Open workflow entry",
    recordTitle: "Answer this report-back choice",
    recordDetail:
      "This session opened Trial Workbench. Choose Clear or Needs follow-up for synthetic workflow entry, then save the existing report-back row.",
    recordActionLabel: "Answer this report-back choice"
  }),
  packetEvidenceClarity: Object.freeze({
    choiceKey: "packetEvidenceClarity",
    targetId: "caseproof-case-packets",
    phase: "demo",
    inspectTitle: "Inspect packet evidence",
    inspectDetail:
      "Open the existing Case Packets surface before this report-back choice can be answered. Packet facts stay unchanged.",
    inspectActionLabel: "Open packet evidence",
    recordTitle: "Answer this report-back choice",
    recordDetail:
      "This session opened Case Packets. Choose Clear or Needs follow-up for packet evidence, then save the existing report-back row.",
    recordActionLabel: "Answer this report-back choice"
  }),
  missingInformationClarity: Object.freeze({
    choiceKey: "missingInformationClarity",
    targetId: "caseproof-missing-info",
    phase: "demo",
    inspectTitle: "Inspect the missing-information cue",
    inspectDetail:
      "Open the existing Missing Info surface before this report-back choice can be answered. No clinical fact is changed.",
    inspectActionLabel: "Open missing information",
    recordTitle: "Answer this report-back choice",
    recordDetail:
      "This session opened Missing Info. Choose Clear or Needs follow-up for the missing-information cue, then save the existing report-back row.",
    recordActionLabel: "Answer this report-back choice"
  }),
  routeOwnerClarity: Object.freeze({
    choiceKey: "routeOwnerClarity",
    targetId: "caseproof-exchange-drafts",
    phase: "demo",
    inspectTitle: "Inspect the route and owner posture",
    inspectDetail:
      "Open the existing External Exchange Drafts surface before this report-back choice can be answered. No send or lab exchange is enabled.",
    inspectActionLabel: "Open route draft",
    recordTitle: "Answer this report-back choice",
    recordDetail:
      "This session opened External Exchange Drafts. Choose Clear or Needs follow-up for route and owner posture, then save the existing report-back row.",
    recordActionLabel: "Answer this report-back choice"
  }),
  trialReadoutClarity: Object.freeze({
    choiceKey: "trialReadoutClarity",
    targetId: "caseproof-trial-readout",
    phase: "review",
    inspectTitle: "Inspect the trial readout",
    inspectDetail:
      "Open the existing Trial Readout surface before this report-back choice can be answered. This is not approval or a routing decision.",
    inspectActionLabel: "Open trial readout",
    recordTitle: "Answer this report-back choice",
    recordDetail:
      "This session opened Trial Readout. Choose Clear or Needs follow-up for the trial readout, then save the existing report-back row.",
    recordActionLabel: "Answer this report-back choice"
  })
});

export const EMPTY_CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_STATE: CaseProofSyntheticTrialReportBackInspectionState =
  Object.freeze({
    actorKey: null,
    workspaceId: null,
    inspectedChoiceKeys: Object.freeze([])
  });

export function getCaseProofSyntheticTrialReportBackInspectionStep(
  choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey
): CaseProofSyntheticTrialReportBackInspectionStep {
  return reportBackInspectionSteps[choiceKey];
}

export function bindCaseProofSyntheticTrialReportBackInspection(
  state: CaseProofSyntheticTrialReportBackInspectionState,
  actorKey: string | null,
  workspaceId: string | null
): CaseProofSyntheticTrialReportBackInspectionState {
  if (state.actorKey === actorKey && state.workspaceId === workspaceId) {
    return state;
  }
  return Object.freeze({
    actorKey,
    workspaceId,
    inspectedChoiceKeys: Object.freeze([])
  });
}

export function scopedCaseProofSyntheticTrialReportBackInspection(
  state: CaseProofSyntheticTrialReportBackInspectionState,
  actorKey: string | null,
  workspaceId: string | null
): readonly CaseProofSyntheticTrialReportBackInspectionKey[] {
  if (!actorKey || !workspaceId || state.actorKey !== actorKey || state.workspaceId !== workspaceId) {
    return Object.freeze([]);
  }
  return state.inspectedChoiceKeys;
}

export function recordCaseProofSyntheticTrialReportBackInspection(
  state: CaseProofSyntheticTrialReportBackInspectionState,
  actorKey: string | null,
  workspaceId: string | null,
  choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey
): CaseProofSyntheticTrialReportBackInspectionState {
  if (!actorKey || !workspaceId) {
    return bindCaseProofSyntheticTrialReportBackInspection(state, actorKey, workspaceId);
  }
  const bound = bindCaseProofSyntheticTrialReportBackInspection(state, actorKey, workspaceId);
  if (bound.inspectedChoiceKeys.includes(choiceKey)) {
    return bound;
  }
  return Object.freeze({
    actorKey,
    workspaceId,
    inspectedChoiceKeys: Object.freeze([...bound.inspectedChoiceKeys, choiceKey])
  });
}

export function canChangeCaseProofSyntheticTrialReportBackChoice(
  choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey,
  inspectedChoiceKeys: readonly CaseProofSyntheticTrialReportBackInspectionKey[]
): boolean {
  return inspectedChoiceKeys.includes(choiceKey);
}

export function canSaveCaseProofSyntheticTrialReportBackChoices(
  persisted: CaseProofSyntheticTrialReportBackChoices,
  draft: CaseProofSyntheticTrialReportBackChoices,
  inspectedChoiceKeys: readonly CaseProofSyntheticTrialReportBackInspectionKey[]
): boolean {
  return CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_CHOICE_KEYS.every(
    (choiceKey) =>
      persisted[choiceKey] === draft[choiceKey] || inspectedChoiceKeys.includes(choiceKey)
  );
}

export function nextReportBackInspectionChoiceKey(
  choices: CaseProofSyntheticTrialReportBackChoices | null | undefined
): CaseProofSyntheticTrialReportBackInspectionChoiceKey | null {
  if (!choices) {
    return null;
  }
  return (
    CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_CHOICE_KEYS.find(
      (choiceKey) => choices[choiceKey] === "unanswered"
    ) ?? null
  );
}

export function deriveCaseProofSyntheticTrialReportBackInspectionAction(input: {
  enabled: boolean;
  choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey | null;
  inspectedChoiceKeys: readonly CaseProofSyntheticTrialReportBackInspectionKey[];
}): CaseProofSyntheticTrialReportBackInspectionAction | null {
  if (!input.enabled || input.choiceKey === null) {
    return null;
  }
  const step = reportBackInspectionSteps[input.choiceKey];
  const inspected = input.inspectedChoiceKeys.includes(input.choiceKey);
  if (inspected) {
    return Object.freeze({
      kind: "record_report_back_choice",
      choiceKey: step.choiceKey,
      targetId: step.targetId,
      phase: step.phase,
      title: step.recordTitle,
      detail: step.recordDetail,
      actionLabel: step.recordActionLabel
    });
  }
  return Object.freeze({
    kind: "inspect_report_back_choice",
    choiceKey: step.choiceKey,
    targetId: step.targetId,
    phase: step.phase,
    title: step.inspectTitle,
    detail: step.inspectDetail,
    actionLabel: step.inspectActionLabel
  });
}

export function reportBackInspectionChoiceForOpenedTarget(
  targetId: string | null
): CaseProofSyntheticTrialReportBackInspectionChoiceKey | null {
  if (!targetId) {
    return null;
  }
  return (
    CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_CHOICE_KEYS.find(
      (choiceKey) => reportBackInspectionSteps[choiceKey].targetId === targetId
    ) ?? null
  );
}

export function isReportBackInspectionChoiceKey(
  value: string
): value is CaseProofSyntheticTrialReportBackInspectionChoiceKey {
  return CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_INSPECTION_CHOICE_KEYS.some(
    (choiceKey) => choiceKey === value
  );
}

export function reportBackChoiceFocusTarget(
  choiceKey: CaseProofSyntheticTrialReportBackInspectionChoiceKey
): `caseproof-report-back-choice-${CaseProofSyntheticTrialReportBackInspectionChoiceKey}` {
  return `caseproof-report-back-choice-${choiceKey}`;
}

export type { CaseProofSyntheticTrialReportBackChoice };
