import type {
  CaseProofSyntheticTrialReportBack,
  CaseProofSyntheticTrialReportBackChoice,
  CaseProofSyntheticTrialReportBackChoices
} from "../types";

export type CaseProofSyntheticTrialReportBackReadoutTone = "good" | "warn" | "neutral";

export interface CaseProofSyntheticTrialReportBackReadoutCategory {
  readonly key: keyof CaseProofSyntheticTrialReportBackChoices;
  readonly label: string;
  readonly choice: CaseProofSyntheticTrialReportBackChoice;
  readonly choiceLabel: "Unanswered" | "Clear" | "Needs follow-up";
  readonly tone: CaseProofSyntheticTrialReportBackReadoutTone;
}

export interface CaseProofSyntheticTrialReportBackReadout {
  readonly workspaceId: string;
  readonly persisted: boolean;
  readonly revision: number;
  readonly answeredCount: number;
  readonly clearCount: number;
  readonly needsFollowUpCount: number;
  readonly unansweredCount: number;
  readonly statusLabel: string;
  readonly statusTone: CaseProofSyntheticTrialReportBackReadoutTone;
  readonly statusDetail: string;
  readonly nextSafeQuestion: string;
  readonly categories: readonly CaseProofSyntheticTrialReportBackReadoutCategory[];
}

const categoryDefinitions: ReadonlyArray<{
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

const choices = new Set<CaseProofSyntheticTrialReportBackChoice>([
  "unanswered",
  "clear",
  "needs_follow_up"
]);

/** Projects the verified server record into bounded read-only owner feedback. */
export function deriveCaseProofSyntheticTrialReportBackReadout(
  reportBack: CaseProofSyntheticTrialReportBack,
  expectedWorkspaceId: string
): CaseProofSyntheticTrialReportBackReadout | null {
  if (
    !reportBack ||
    !expectedWorkspaceId ||
    reportBack.workspaceId !== expectedWorkspaceId ||
    !Number.isInteger(reportBack.revision) ||
    reportBack.revision < 0
  ) {
    return null;
  }

  const categories: CaseProofSyntheticTrialReportBackReadoutCategory[] = [];
  for (const definition of categoryDefinitions) {
    const choice = reportBack[definition.key];
    if (!choices.has(choice)) {
      return null;
    }
    categories.push(
      Object.freeze({
        key: definition.key,
        label: definition.label,
        choice,
        choiceLabel:
          choice === "clear" ? "Clear" : choice === "needs_follow_up" ? "Needs follow-up" : "Unanswered",
        tone: choice === "clear" ? "good" : choice === "needs_follow_up" ? "warn" : "neutral"
      })
    );
  }

  const clearCount = categories.filter((category) => category.choice === "clear").length;
  const needsFollowUpCount = categories.filter((category) => category.choice === "needs_follow_up").length;
  const unansweredCount = categories.filter((category) => category.choice === "unanswered").length;
  const answeredCount = clearCount + needsFollowUpCount;
  if (reportBack.revision === 0 && answeredCount !== 0) {
    return null;
  }

  const firstFollowUp = categoryDefinitions.find(
    (definition) => reportBack[definition.key] === "needs_follow_up"
  );
  const firstUnanswered = categoryDefinitions.find((definition) => reportBack[definition.key] === "unanswered");
  const nextSafeQuestion = firstFollowUp
    ? firstFollowUp.followUpQuestion
    : firstUnanswered
      ? firstUnanswered.unansweredQuestion
      : "Is a controlled staging demo worth scoping with Tina?";

  const status = deriveStatus(reportBack.revision, answeredCount, needsFollowUpCount, unansweredCount);
  return Object.freeze({
    workspaceId: reportBack.workspaceId,
    persisted: reportBack.revision > 0,
    revision: reportBack.revision,
    answeredCount,
    clearCount,
    needsFollowUpCount,
    unansweredCount,
    statusLabel: status.label,
    statusTone: status.tone,
    statusDetail: status.detail,
    nextSafeQuestion,
    categories: Object.freeze(categories)
  });
}

function deriveStatus(
  revision: number,
  answeredCount: number,
  needsFollowUpCount: number,
  unansweredCount: number
): { label: string; tone: CaseProofSyntheticTrialReportBackReadoutTone; detail: string } {
  if (revision === 0) {
    return {
      label: "Not saved",
      tone: "neutral",
      detail: "No fixed synthetic evaluator choices have been saved for this workspace."
    };
  }
  if (needsFollowUpCount > 0) {
    return {
      label: `${needsFollowUpCount} ${needsFollowUpCount === 1 ? "needs" : "need"} follow-up`,
      tone: "warn",
      detail: "Saved synthetic evaluator feedback identifies bounded owner follow-up before any staging discussion."
    };
  }
  if (unansweredCount > 0) {
    return {
      label: `${answeredCount} of 5 saved`,
      tone: "warn",
      detail: "Fixed synthetic evaluator feedback is saved, with unanswered categories still visible."
    };
  }
  return {
    label: "All 5 clear",
    tone: "good",
    detail: "All five fixed synthetic evaluator categories are saved as clear. This is not approval or a decision."
  };
}
