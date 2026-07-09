export type CaseProofSyntheticWorkbenchTone = "good" | "warn" | "neutral";
export type CaseProofSyntheticWorkbenchFilter =
  | "all"
  | "ready"
  | "needs_information"
  | "route_blocked";
export type CaseProofSyntheticWorkbenchJourneyStepStatus = CaseProofSyntheticWorkbenchTone;

export interface CaseProofSyntheticWorkbenchJourneyStep {
  readonly key: string;
  readonly label: string;
  readonly statusLabel: string;
  readonly tone: CaseProofSyntheticWorkbenchJourneyStepStatus;
}

export interface CaseProofSyntheticGuidedReviewStep
  extends CaseProofSyntheticWorkbenchJourneyStep {
  readonly reviewPrompt: string;
  readonly evidenceLabel: string;
  readonly outcomeLabel: string;
}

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
  readonly journey: readonly CaseProofSyntheticWorkbenchJourneyStep[];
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
    journey: journeySteps("ready"),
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
    journey: journeySteps("needs_information"),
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
    journey: journeySteps("route_blocked"),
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

export function filterSyntheticCaseProofTrialPackets(
  packets: readonly CaseProofSyntheticWorkbenchPacket[],
  filter: CaseProofSyntheticWorkbenchFilter
): readonly CaseProofSyntheticWorkbenchPacket[] {
  const filtered =
    filter === "all"
      ? packets
      : packets.filter((packet) => {
          if (filter === "ready") {
            return packet.readinessLabel === "Ready for review";
          }

          if (filter === "needs_information") {
            return packet.readinessLabel === "Needs information";
          }

          return packet.readinessLabel === "Route blocked";
        });

  return Object.freeze(filtered.map((packet) => freezePacket(copyPacket(packet))));
}

export function getSyntheticCaseProofGuidedReviewSteps(
  packet: CaseProofSyntheticWorkbenchPacket
): readonly CaseProofSyntheticGuidedReviewStep[] {
  const presentRequirementCount = packet.requirements.filter(
    (requirement) => requirement.statusLabel === "Present"
  ).length;
  const missingRequirementCount = packet.requirements.length - presentRequirementCount;

  return Object.freeze([
    guidedReviewStep(
      packet,
      "intake",
      "Confirm the synthetic clinic, lab, case type, and intake stage.",
      `${packet.clinicLabel} to ${packet.labLabel} | ${packet.caseTypeLabel} | ${packet.stageLabel}`,
      "Workspace context stays synthetic; no workspace or review decision is saved."
    ),
    guidedReviewStep(
      packet,
      "evidence",
      "Compare every required item before moving to route posture.",
      `${presentRequirementCount} of ${packet.requirements.length} required items present`,
      missingRequirementCount === 0
        ? "All required demo items are visible."
        : `${missingRequirementCount} item needs more detail.`
    ),
    guidedReviewStep(
      packet,
      "missing",
      "Check whether a human follow-up is needed.",
      packet.missingInfoLabel,
      packet.missingInfoLabel === "No missing items"
        ? "No missing-information follow-up is shown."
        : "The missing-information cue stays a preview."
    ),
    guidedReviewStep(
      packet,
      "route",
      "Inspect the draft route posture without changing it.",
      packet.exchangeDraftLabel,
      packet.readinessLabel === "Ready for review"
        ? "Draft route evidence is visible for review."
        : packet.readinessLabel === "Needs information"
          ? "Route review waits for the missing-information follow-up."
          : "Route status remains blocked for owner review."
    ),
    guidedReviewStep(
      packet,
      "review",
      "Confirm who owns the next decision.",
      packet.humanReviewLabel,
      packet.nextAction
    )
  ]);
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

function journeySteps(
  state: Exclude<CaseProofSyntheticWorkbenchFilter, "all">
): readonly CaseProofSyntheticWorkbenchJourneyStep[] {
  if (state === "ready") {
    return Object.freeze([
      journeyStep("intake", "Intake", "Complete", "good"),
      journeyStep("evidence", "Packet evidence", "Complete", "good"),
      journeyStep("missing", "Missing information", "Clear", "good"),
      journeyStep("route", "Route draft", "Preview ready", "neutral"),
      journeyStep("review", "Human review", "Next step", "warn")
    ]);
  }

  if (state === "needs_information") {
    return Object.freeze([
      journeyStep("intake", "Intake", "Complete", "good"),
      journeyStep("evidence", "Packet evidence", "Needs detail", "warn"),
      journeyStep("missing", "Missing information", "Current step", "warn"),
      journeyStep("route", "Route draft", "Waiting", "neutral"),
      journeyStep("review", "Human review", "After follow-up", "neutral")
    ]);
  }

  return Object.freeze([
    journeyStep("intake", "Intake", "Complete", "good"),
    journeyStep("evidence", "Packet evidence", "Complete", "good"),
    journeyStep("missing", "Missing information", "Clear", "good"),
    journeyStep("route", "Route draft", "Blocked", "warn"),
    journeyStep("review", "Human review", "Owner review", "warn")
  ]);
}

function journeyStep(
  key: string,
  label: string,
  statusLabel: string,
  tone: CaseProofSyntheticWorkbenchJourneyStepStatus
): CaseProofSyntheticWorkbenchJourneyStep {
  return Object.freeze({ key, label, statusLabel, tone });
}

function guidedReviewStep(
  packet: CaseProofSyntheticWorkbenchPacket,
  key: string,
  reviewPrompt: string,
  evidenceLabel: string,
  outcomeLabel: string
): CaseProofSyntheticGuidedReviewStep {
  const journeyStep = packet.journey.find((step) => step.key === key);
  if (!journeyStep) {
    throw new Error(`Synthetic guided review step is missing: ${key}`);
  }

  return Object.freeze({
    ...journeyStep,
    reviewPrompt,
    evidenceLabel,
    outcomeLabel
  });
}

function freezePacket(
  packet: CaseProofSyntheticWorkbenchPacket
): CaseProofSyntheticWorkbenchPacket {
  return Object.freeze({
    ...packet,
    journey: Object.freeze(packet.journey.map((item) => Object.freeze({ ...item }))),
    requirements: Object.freeze(packet.requirements.map((item) => Object.freeze({ ...item })))
  });
}

function copyPacket(
  packet: CaseProofSyntheticWorkbenchPacket
): CaseProofSyntheticWorkbenchPacket {
  return {
    ...packet,
    journey: packet.journey.map((item) => ({ ...item })),
    requirements: packet.requirements.map((item) => ({ ...item }))
  };
}
