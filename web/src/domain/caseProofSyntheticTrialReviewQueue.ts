import {
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
  type CaseProofSyntheticTrialCaseSummary,
  type CaseProofSyntheticTrialReviewCheckpointId,
  type CaseProofSyntheticTrialReviewProgress
} from "../types";

const PACKET_COUNT = 3;
const CHECKPOINT_COUNT = CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length;

type PacketDisplayOrder = 1 | 2 | 3;

export interface CaseProofSyntheticTrialReviewQueuePacket {
  readonly displayOrder: PacketDisplayOrder;
  readonly recordedCheckpoints: number;
  readonly totalCheckpoints: 5;
  readonly reviewed: boolean;
  readonly firstMissingCheckpoint: CaseProofSyntheticTrialReviewCheckpointId | null;
}

export interface CaseProofSyntheticTrialReviewQueue {
  readonly packets: readonly CaseProofSyntheticTrialReviewQueuePacket[];
  readonly recordedCheckpoints: number;
  readonly reviewedPackets: number;
  readonly firstIncompletePacketDisplayOrder: PacketDisplayOrder | null;
  readonly firstMissingCheckpoint: CaseProofSyntheticTrialReviewCheckpointId | null;
  readonly allPacketsRecorded: boolean;
}

/**
 * Derives review-recording progress from the complete synthetic trial shape.
 * Invalid scope or progress is deliberately represented as no queue.
 */
export function deriveCaseProofSyntheticTrialReviewQueue(
  summaries: readonly CaseProofSyntheticTrialCaseSummary[],
  progress: readonly CaseProofSyntheticTrialReviewProgress[]
): CaseProofSyntheticTrialReviewQueue | null {
  const orderedSummaries = canonicalizeSummaries(summaries);
  const orderedProgress = canonicalizeProgress(progress);
  if (!orderedSummaries || !orderedProgress) {
    return null;
  }

  const summaryIds = new Set(orderedSummaries.map((summary) => summary.summaryId));
  const workspaceIds = new Set(orderedProgress.map((entry) => entry.workspaceId));
  if (workspaceIds.size !== 1) {
    return null;
  }

  const progressByDisplayOrder = new Map(
    orderedProgress.map((entry) => [entry.displayOrder, entry] as const)
  );
  if (
    orderedProgress.some(
      (entry) =>
        !summaryIds.has(entry.summaryId) ||
        orderedSummaries[entry.displayOrder - 1]?.summaryId !== entry.summaryId
    ) ||
    new Set(orderedProgress.map((entry) => entry.summaryId)).size !== PACKET_COUNT
  ) {
    return null;
  }

  const packets = orderedSummaries.map((summary, index) => {
    const displayOrder = (index + 1) as PacketDisplayOrder;
    const entry = progressByDisplayOrder.get(displayOrder)!;
    const firstMissingCheckpoint = CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.find(
      (checkpointId) => !entry.completedCheckpointIds.includes(checkpointId)
    ) ?? null;
    const recordedCheckpoints = entry.completedCheckpointIds.length;

    return Object.freeze({
      displayOrder,
      recordedCheckpoints,
      totalCheckpoints: 5 as const,
      reviewed: recordedCheckpoints === CHECKPOINT_COUNT,
      firstMissingCheckpoint
    });
  });

  const recordedCheckpoints = packets.reduce(
    (total, packet) => total + packet.recordedCheckpoints,
    0
  );
  const reviewedPackets = packets.filter((packet) => packet.reviewed).length;
  const firstIncompletePacket = packets.find((packet) => !packet.reviewed) ?? null;

  return Object.freeze({
    packets: Object.freeze(packets),
    recordedCheckpoints,
    reviewedPackets,
    firstIncompletePacketDisplayOrder: firstIncompletePacket?.displayOrder ?? null,
    firstMissingCheckpoint: firstIncompletePacket?.firstMissingCheckpoint ?? null,
    allPacketsRecorded: reviewedPackets === PACKET_COUNT
  });
}

function canonicalizeSummaries(
  summaries: readonly CaseProofSyntheticTrialCaseSummary[]
): readonly CaseProofSyntheticTrialCaseSummary[] | null {
  if (!Array.isArray(summaries) || summaries.length !== PACKET_COUNT) {
    return null;
  }

  const candidates = [...summaries];
  if (candidates.some((summary) => !isRecord(summary))) {
    return null;
  }
  const ordered = candidates.sort((left, right) =>
    numericDisplayOrder(left) - numericDisplayOrder(right)
  ) as CaseProofSyntheticTrialCaseSummary[];
  const summaryIds = new Set<string>();
  for (const [index, summary] of ordered.entries()) {
    if (
      !isRecord(summary) ||
      !hasExactKeys(summary, [
        "summaryId",
        "displayOrder",
        "summaryLabel",
        "caseType",
        "workflowStatus",
        "priority",
        "readinessStatus"
      ]) ||
      !isNonEmptyText(summary.summaryId) ||
      summaryIds.has(summary.summaryId) ||
      summary.displayOrder !== index + 1 ||
      !isNonEmptyText(summary.summaryLabel) ||
      summary.summaryLabel.length > 120 ||
      !isNonEmptyText(summary.caseType) ||
      summary.caseType.length > 80 ||
      !isValidSummaryStatus(summary)
    ) {
      return null;
    }
    summaryIds.add(summary.summaryId);
  }

  return ordered;
}

function canonicalizeProgress(
  progress: readonly CaseProofSyntheticTrialReviewProgress[]
): readonly CaseProofSyntheticTrialReviewProgress[] | null {
  if (!Array.isArray(progress) || progress.length !== PACKET_COUNT) {
    return null;
  }

  const candidates = [...progress];
  if (candidates.some((entry) => !isRecord(entry))) {
    return null;
  }
  const ordered = candidates.sort((left, right) =>
    numericDisplayOrder(left) - numericDisplayOrder(right)
  ) as CaseProofSyntheticTrialReviewProgress[];
  const summaryIds = new Set<string>();
  for (const [index, entry] of ordered.entries()) {
    if (
      !isRecord(entry) ||
      !hasExactKeys(entry, [
        "workspaceId",
        "summaryId",
        "displayOrder",
        "completedCheckpointIds",
        "revision"
      ]) ||
      !isNonEmptyText(entry.workspaceId) ||
      !isNonEmptyText(entry.summaryId) ||
      summaryIds.has(entry.summaryId) ||
      entry.displayOrder !== index + 1 ||
      typeof entry.revision !== "number" ||
      !Number.isSafeInteger(entry.revision) ||
      entry.revision < 0 ||
      !isCanonicalCheckpointList(entry.completedCheckpointIds)
    ) {
      return null;
    }
    summaryIds.add(entry.summaryId);
  }

  return ordered;
}

function isCanonicalCheckpointList(value: unknown): value is readonly CaseProofSyntheticTrialReviewCheckpointId[] {
  if (!Array.isArray(value) || value.length > CHECKPOINT_COUNT) {
    return false;
  }

  const seen = new Set<string>();
  let previousIndex = -1;
  for (const checkpointId of value) {
    const index = CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.indexOf(
      checkpointId as CaseProofSyntheticTrialReviewCheckpointId
    );
    if (index < 0 || seen.has(checkpointId) || index <= previousIndex) {
      return false;
    }
    seen.add(checkpointId);
    previousIndex = index;
  }
  return true;
}

function isValidSummaryStatus(summary: CaseProofSyntheticTrialCaseSummary): boolean {
  return (
    (summary.workflowStatus === "needs_review" && summary.readinessStatus === "missing_information") ||
    (summary.workflowStatus === "ready" && summary.readinessStatus === "ready_for_review") ||
    (summary.workflowStatus === "completed" && summary.readinessStatus === "reference_complete")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numericDisplayOrder(value: Record<string, unknown>): number {
  return typeof value.displayOrder === "number" ? value.displayOrder : Number.POSITIVE_INFINITY;
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function isNonEmptyText(value: unknown): value is string {
  return typeof value === "string" && value.trim() === value && value.length > 0;
}
