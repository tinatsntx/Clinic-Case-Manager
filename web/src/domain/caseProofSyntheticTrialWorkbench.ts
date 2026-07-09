export type CaseProofSyntheticWorkbenchTone = "good" | "warn" | "neutral";

export interface CaseProofSyntheticWorkbenchRequirement {
  readonly key: string;
  readonly label: string;
  readonly evidence: string;
  readonly statusLabel: string;
  readonly tone: CaseProofSyntheticWorkbenchTone;
}

export interface CaseProofSyntheticWorkbenchPacket {
  readonly packetLabel: string;
  readonly clinicLabel: string;
  readonly labLabel: string;
  readonly caseTypeLabel: string;
  readonly stageLabel: string;
  readonly readinessLabel: string;
  readonly tone: CaseProofSyntheticWorkbenchTone;
  readonly missingInfoLabel: string;
  readonly exchangeDraftLabel: string;
  readonly humanReviewLabel: string;
  readonly nextAction: string;
  readonly requirements: readonly CaseProofSyntheticWorkbenchRequirement[];
}

export interface CaseProofSyntheticWorkbenchSummary {
  readonly total: number;
  readonly readyForReview: number;
  readonly needsInformation: number;
  readonly routeBlocked: number;
}

const syntheticPackets: readonly CaseProofSyntheticWorkbenchPacket[] = Object.freeze([
  freezePacket({
    packetLabel: "SYN-TRIAL-001",
    clinicLabel: "Synthetic Clinic A",
    labLabel: "Synthetic Lab Alpha",
    caseTypeLabel: "Alignment check",
    stageLabel: "Intake complete",
    readinessLabel: "Ready for review",
    tone: "good",
    missingInfoLabel: "No missing items",
    exchangeDraftLabel: "Draft preview only",
    humanReviewLabel: "Pending human review",
    nextAction: "Review packet evidence",
    requirements: [
      requirement("scope", "Scope card", "Synthetic scope card attached", "Present", "good"),
      requirement("finish", "Finish note", "Synthetic finish note attached", "Present", "good"),
      requirement("timeline", "Timeline note", "Synthetic timeline note attached", "Present", "good"),
      requirement("handoff", "Handoff note", "Synthetic handoff note attached", "Present", "good")
    ]
  }),
  freezePacket({
    packetLabel: "SYN-TRIAL-002",
    clinicLabel: "Synthetic Clinic B",
    labLabel: "Synthetic Lab Beta",
    caseTypeLabel: "Estimate check",
    stageLabel: "Waiting on details",
    readinessLabel: "Needs information",
    tone: "warn",
    missingInfoLabel: "Finish note needs detail",
    exchangeDraftLabel: "Blocked by missing information",
    humanReviewLabel: "Clinic follow-up needed",
    nextAction: "Review missing-information draft",
    requirements: [
      requirement("scope", "Scope card", "Synthetic scope card attached", "Present", "good"),
      requirement("finish", "Finish note", "Synthetic finish note awaiting detail", "Missing detail", "warn"),
      requirement("timeline", "Timeline note", "Synthetic timeline note attached", "Present", "good"),
      requirement("handoff", "Handoff note", "Synthetic handoff note attached", "Present", "good")
    ]
  }),
  freezePacket({
    packetLabel: "SYN-TRIAL-003",
    clinicLabel: "Synthetic Clinic C",
    labLabel: "Synthetic Lab Gamma",
    caseTypeLabel: "Exception check",
    stageLabel: "Route paused",
    readinessLabel: "Route blocked",
    tone: "neutral",
    missingInfoLabel: "No missing items",
    exchangeDraftLabel: "Blocked by route gate",
    humanReviewLabel: "Owner route review",
    nextAction: "Review lab-directory and route gates",
    requirements: [
      requirement("scope", "Scope card", "Synthetic scope card attached", "Present", "good"),
      requirement("finish", "Finish note", "Synthetic finish note attached", "Present", "good"),
      requirement("timeline", "Timeline note", "Synthetic timeline note attached", "Present", "good"),
      requirement("handoff", "Handoff note", "Synthetic handoff note attached", "Present", "good")
    ]
  })
]);

export function getSyntheticCaseProofTrialPackets(): readonly CaseProofSyntheticWorkbenchPacket[] {
  return Object.freeze(syntheticPackets.map((packet) => freezePacket(copyPacket(packet))));
}

export function summarizeSyntheticCaseProofTrialPackets(
  packets: readonly CaseProofSyntheticWorkbenchPacket[] = syntheticPackets
): CaseProofSyntheticWorkbenchSummary {
  const summary = {
    total: packets.length,
    readyForReview: 0,
    needsInformation: 0,
    routeBlocked: 0
  };

  for (const packet of packets) {
    if (packet.readinessLabel === "Ready for review") {
      summary.readyForReview += 1;
    } else if (packet.readinessLabel === "Needs information") {
      summary.needsInformation += 1;
    } else if (packet.readinessLabel === "Route blocked") {
      summary.routeBlocked += 1;
    }
  }

  return Object.freeze(summary);
}

function requirement(
  key: string,
  label: string,
  evidence: string,
  statusLabel: string,
  tone: CaseProofSyntheticWorkbenchTone
): CaseProofSyntheticWorkbenchRequirement {
  return Object.freeze({
    key,
    label,
    evidence,
    statusLabel,
    tone
  });
}

function freezePacket(
  packet: CaseProofSyntheticWorkbenchPacket
): CaseProofSyntheticWorkbenchPacket {
  return Object.freeze({
    ...packet,
    requirements: Object.freeze(packet.requirements.map((item) => Object.freeze({ ...item })))
  });
}

function copyPacket(
  packet: CaseProofSyntheticWorkbenchPacket
): CaseProofSyntheticWorkbenchPacket {
  return {
    ...packet,
    requirements: packet.requirements.map((item) => ({ ...item }))
  };
}
