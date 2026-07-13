import type {
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialReportBack,
  CaseProofSyntheticTrialReviewProgress
} from "../types";
import { deriveCaseProofSyntheticTrialReportBackReadout } from "./caseProofSyntheticTrialReportBackReadout";
import { deriveCaseProofSyntheticTrialWorkspaceReadout } from "./caseProofSyntheticTrialWorkspaceReadout";

type FollowUpChoice = "needs_follow_up" | "unanswered";
type PacketDisplayOrder = 1 | 2 | 3;

export interface CaseProofSyntheticTrialFollowUpWorklistItem {
  readonly key:
    | "workflowClarity"
    | "packetEvidenceClarity"
    | "missingInformationClarity"
    | "routeOwnerClarity"
    | "trialReadoutClarity";
  readonly label: string;
  readonly choice: FollowUpChoice;
  readonly choiceLabel: "Needs follow-up" | "Unanswered";
  readonly detail: string;
  readonly packetDisplayOrder: PacketDisplayOrder;
  readonly packetLabel: string;
  readonly targetId:
    | "caseproof-synthetic-workbench"
    | "caseproof-case-packets"
    | "caseproof-missing-info"
    | "caseproof-exchange-drafts"
    | "caseproof-trial-readout";
  readonly phase: "demo" | "review";
  readonly actionLabel: string;
}

export interface CaseProofSyntheticTrialFollowUpWorklist {
  readonly workspaceId: string;
  readonly openItemCount: number;
  readonly statusLabel: string;
  readonly items: readonly CaseProofSyntheticTrialFollowUpWorklistItem[];
}

const categoryMapping = [
  {
    category: "workflowClarity",
    packetDisplayOrder: 1,
    targetCase: "caseproof-synthetic-workbench",
    phase: "demo",
    action: "Review workflow entry"
  },
  {
    category: "packetEvidenceClarity",
    packetDisplayOrder: 1,
    targetCase: "caseproof-case-packets",
    phase: "demo",
    action: "Review packet evidence"
  },
  {
    category: "missingInformationClarity",
    packetDisplayOrder: 1,
    targetCase: "caseproof-missing-info",
    phase: "demo",
    action: "Review missing information"
  },
  {
    category: "routeOwnerClarity",
    packetDisplayOrder: 2,
    targetCase: "caseproof-exchange-drafts",
    phase: "demo",
    action: "Review route and owner posture"
  },
  {
    category: "trialReadoutClarity",
    packetDisplayOrder: 3,
    targetCase: "caseproof-trial-readout",
    phase: "review",
    action: "Review trial readout"
  }
] as const;

/** Projects verified synthetic trial state into a PHI-free owner worklist. */
export function deriveCaseProofSyntheticTrialFollowUpWorklist(
  rawReportBack: unknown,
  expectedWorkspaceId: unknown,
  rawSummaries: unknown,
  rawProgress: unknown
): CaseProofSyntheticTrialFollowUpWorklist | null {
  if (!isBoundedText(expectedWorkspaceId, 128) || !isExactReportBack(rawReportBack)) {
    return null;
  }

  try {
    const reportBackReadout = deriveCaseProofSyntheticTrialReportBackReadout(
      rawReportBack as CaseProofSyntheticTrialReportBack,
      expectedWorkspaceId
    );
    if (!reportBackReadout?.persisted) {
      return null;
    }

    if (
      !Array.isArray(rawSummaries) ||
      !Array.isArray(rawProgress) ||
      rawProgress.some(
        (entry) => !isRecord(entry) || entry.workspaceId !== expectedWorkspaceId
      )
    ) {
      return null;
    }
    const workspaceReadout = deriveCaseProofSyntheticTrialWorkspaceReadout(
      rawSummaries as readonly CaseProofSyntheticTrialCaseSummary[],
      rawProgress as readonly CaseProofSyntheticTrialReviewProgress[]
    );
    if (!workspaceReadout?.allCheckpointsRecorded || workspaceReadout.totalCheckpoints !== 15) {
      return null;
    }

    const items = categoryMapping
      .filter(({ category }) => {
        const choice = reportBackReadout.categories.find((entry) => entry.key === category)?.choice;
        return choice === "needs_follow_up" || choice === "unanswered";
      })
      .sort((left, right) => {
        const leftChoice = reportBackReadout.categories.find((entry) => entry.key === left.category)?.choice;
        const rightChoice = reportBackReadout.categories.find((entry) => entry.key === right.category)?.choice;
        return choiceRank(leftChoice) - choiceRank(rightChoice);
      })
      .map((mapping) => {
        const category = reportBackReadout.categories.find((entry) => entry.key === mapping.category);
        const packet = workspaceReadout.packets[mapping.packetDisplayOrder - 1];
        if (!category || !packet || !isBoundedText(packet.packetLabel, 80)) {
          return null;
        }
        const choiceLabel = category.choice === "needs_follow_up" ? "Needs follow-up" : "Unanswered";
        return Object.freeze({
          key: mapping.category,
          label: category.label,
          choice: category.choice,
          choiceLabel,
          detail:
            category.choice === "needs_follow_up"
              ? "Saved synthetic feedback requires owner follow-up."
              : "Saved synthetic feedback is unanswered.",
          packetDisplayOrder: mapping.packetDisplayOrder,
          packetLabel: packet.packetLabel,
          targetId: mapping.targetCase,
          phase: mapping.phase,
          actionLabel: mapping.action
        });
      });

    if (items.some((item) => item === null)) {
      return null;
    }
    const frozenItems = Object.freeze(items as CaseProofSyntheticTrialFollowUpWorklistItem[]);
    const openItemCount = frozenItems.length;
    return Object.freeze({
      workspaceId: expectedWorkspaceId,
      openItemCount,
      statusLabel:
        openItemCount === 0
          ? "All clear"
          : `${openItemCount} open ${openItemCount === 1 ? "item" : "items"}`,
      items: frozenItems
    });
  } catch {
    return null;
  }
}

function choiceRank(choice: unknown): number {
  return choice === "needs_follow_up" ? 0 : choice === "unanswered" ? 1 : 2;
}

function isExactReportBack(value: unknown): value is CaseProofSyntheticTrialReportBack {
  if (!isRecord(value)) {
    return false;
  }
  const keys = [
    "workspaceId",
    "workflowClarity",
    "packetEvidenceClarity",
    "missingInformationClarity",
    "routeOwnerClarity",
    "trialReadoutClarity",
    "revision"
  ];
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength && value.trim() === value;
}
