import {
  type CaseProofSyntheticTrialCaseSummary,
  type CaseProofSyntheticTrialReviewCheckpointId,
  type CaseProofSyntheticTrialReviewProgress
} from "../types";
import {
  getSyntheticCaseProofGuidedReviewSteps,
  mapSyntheticCaseProofTrialSummariesToPackets,
  summarizeSyntheticCaseProofTrialPackets,
  type CaseProofSyntheticWorkbenchTone
} from "./caseProofSyntheticTrialWorkbench";
import { deriveCaseProofSyntheticTrialReviewQueue } from "./caseProofSyntheticTrialReviewQueue";

type PacketDisplayOrder = 1 | 2 | 3;

export interface CaseProofSyntheticTrialWorkspaceReadoutPacket {
  readonly displayOrder: PacketDisplayOrder;
  readonly packetLabel: string;
  readonly summaryLabel: string;
  readonly caseTypeLabel: string;
  readonly priorityLabel: string;
  readonly readinessLabel: string;
  readonly tone: CaseProofSyntheticWorkbenchTone;
  readonly missingInfoLabel: string;
  readonly routeDraftLabel: string;
  readonly humanReviewLabel: string;
  readonly packetNextAction: string;
  readonly recordedCheckpoints: number;
  readonly totalCheckpoints: 5;
  readonly allCheckpointsRecorded: boolean;
  readonly firstMissingCheckpoint: CaseProofSyntheticTrialReviewCheckpointId | null;
  readonly firstMissingCheckpointLabel: string | null;
}

export interface CaseProofSyntheticTrialWorkspaceReadoutDistribution {
  readonly needsInformation: number;
  readonly readyForReview: number;
  readonly referenceComplete: number;
}

export type CaseProofSyntheticTrialWorkspaceReadoutNextAction =
  | {
      readonly kind: "continue_packet_review";
      readonly packetDisplayOrder: PacketDisplayOrder;
      readonly packetLabel: string;
      readonly checkpointId: CaseProofSyntheticTrialReviewCheckpointId;
      readonly checkpointLabel: string;
      readonly detail: string;
    }
  | {
      readonly kind: "open_report_back";
      readonly detail: string;
    };

export interface CaseProofSyntheticTrialWorkspaceReadout {
  readonly packets: readonly CaseProofSyntheticTrialWorkspaceReadoutPacket[];
  readonly distribution: CaseProofSyntheticTrialWorkspaceReadoutDistribution;
  readonly recordedCheckpoints: number;
  readonly totalCheckpoints: 15;
  readonly fullyRecordedPackets: number;
  readonly totalPackets: 3;
  readonly allCheckpointsRecorded: boolean;
  readonly nextAction: CaseProofSyntheticTrialWorkspaceReadoutNextAction;
}

/**
 * Projects the exact actor-scoped synthetic workspace into a read-only readout.
 * Invalid, partial, or mismatched summary/progress state produces no projection.
 */
export function deriveCaseProofSyntheticTrialWorkspaceReadout(
  summaries: readonly CaseProofSyntheticTrialCaseSummary[],
  progress: readonly CaseProofSyntheticTrialReviewProgress[]
): CaseProofSyntheticTrialWorkspaceReadout | null {
  const queue = deriveCaseProofSyntheticTrialReviewQueue(summaries, progress);
  const workbenchPackets = mapSyntheticCaseProofTrialSummariesToPackets(summaries);
  if (!queue || queue.packets.length !== 3 || workbenchPackets.length !== 3) {
    return null;
  }

  const packets: CaseProofSyntheticTrialWorkspaceReadoutPacket[] = [];
  for (const [index, queuePacket] of queue.packets.entries()) {
    const displayOrder = (index + 1) as PacketDisplayOrder;
    const workbenchPacket = workbenchPackets[index];
    if (!workbenchPacket || queuePacket.displayOrder !== displayOrder) {
      return null;
    }
    const firstMissingStep = queuePacket.firstMissingCheckpoint
      ? getSyntheticCaseProofGuidedReviewSteps(workbenchPacket).find(
          (step) => step.key === queuePacket.firstMissingCheckpoint
        ) ?? null
      : null;
    if (queuePacket.firstMissingCheckpoint && !firstMissingStep) {
      return null;
    }

    packets.push(
      Object.freeze({
        displayOrder,
        packetLabel: workbenchPacket.packetLabel,
        summaryLabel: workbenchPacket.summaryLabel,
        caseTypeLabel: workbenchPacket.caseTypeLabel,
        priorityLabel: workbenchPacket.priorityLabel,
        readinessLabel: workbenchPacket.readinessLabel,
        tone: workbenchPacket.tone,
        missingInfoLabel: workbenchPacket.missingInfoLabel,
        routeDraftLabel: workbenchPacket.exchangeDraftLabel,
        humanReviewLabel: workbenchPacket.humanReviewLabel,
        packetNextAction: workbenchPacket.nextAction,
        recordedCheckpoints: queuePacket.recordedCheckpoints,
        totalCheckpoints: 5 as const,
        allCheckpointsRecorded: queuePacket.reviewed,
        firstMissingCheckpoint: queuePacket.firstMissingCheckpoint,
        firstMissingCheckpointLabel: firstMissingStep?.label ?? null
      })
    );
  }

  const summary = summarizeSyntheticCaseProofTrialPackets(workbenchPackets);
  const nextAction = deriveNextAction(queue, packets);
  if (!nextAction) {
    return null;
  }

  return Object.freeze({
    packets: Object.freeze(packets),
    distribution: Object.freeze({
      needsInformation: summary.needsInformation,
      readyForReview: summary.readyForReview,
      referenceComplete: summary.referenceComplete
    }),
    recordedCheckpoints: queue.recordedCheckpoints,
    totalCheckpoints: 15 as const,
    fullyRecordedPackets: queue.reviewedPackets,
    totalPackets: 3 as const,
    allCheckpointsRecorded: queue.allPacketsRecorded,
    nextAction
  });
}

function deriveNextAction(
  queue: NonNullable<ReturnType<typeof deriveCaseProofSyntheticTrialReviewQueue>>,
  packets: readonly CaseProofSyntheticTrialWorkspaceReadoutPacket[]
): CaseProofSyntheticTrialWorkspaceReadoutNextAction | null {
  if (queue.allPacketsRecorded) {
    return Object.freeze({
      kind: "open_report_back" as const,
      detail: "All fixed packet checkpoints are recorded. Prepare the synthetic report-back for owner review."
    });
  }

  const displayOrder = queue.firstIncompletePacketDisplayOrder;
  const checkpointId = queue.firstMissingCheckpoint;
  const packet = displayOrder ? packets[displayOrder - 1] : null;
  if (!displayOrder || !checkpointId || !packet || !packet.firstMissingCheckpointLabel) {
    return null;
  }

  return Object.freeze({
    kind: "continue_packet_review" as const,
    packetDisplayOrder: displayOrder,
    packetLabel: packet.packetLabel,
    checkpointId,
    checkpointLabel: packet.firstMissingCheckpointLabel,
    detail: `Resume ${packet.packetLabel} at ${packet.firstMissingCheckpointLabel}.`
  });
}
