import type { CaseProofSyntheticTrialCaseSummary } from "../types";

export type CaseProofSyntheticWorkbenchTone = "good" | "warn" | "neutral";
export type CaseProofSyntheticWorkbenchFilter =
  | "all"
  | "ready"
  | "needs_information"
  | "reference_complete";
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
  readonly summaryLabel: string;
  readonly clinicLabel: string;
  readonly labLabel: string;
  readonly caseTypeLabel: string;
  readonly priorityLabel: string;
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
  readonly referenceComplete: number;
}

export interface CaseProofSyntheticWorkbenchEvidenceFact {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}

export interface CaseProofSyntheticWorkbenchEvidenceSignal {
  readonly statusLabel: string;
  readonly detail: string;
  readonly tone: CaseProofSyntheticWorkbenchTone;
}

export interface CaseProofSyntheticWorkbenchEvidenceProjection {
  readonly packetLabel: string;
  readonly summaryLabel: string;
  readonly facts: readonly CaseProofSyntheticWorkbenchEvidenceFact[];
  readonly requirements: readonly CaseProofSyntheticWorkbenchRequirement[];
  readonly missingInformation: CaseProofSyntheticWorkbenchEvidenceSignal;
  readonly routeDraft: CaseProofSyntheticWorkbenchEvidenceSignal;
  readonly humanReview: CaseProofSyntheticWorkbenchEvidenceSignal;
  readonly nextAction: string;
}

const syntheticPackets: readonly CaseProofSyntheticWorkbenchPacket[] = Object.freeze([
  freezePacket({
    packetLabel: "SYN-TRIAL-001",
    summaryLabel: "Demo crown readiness review",
    clinicLabel: "Synthetic Clinic A",
    labLabel: "Synthetic Lab Alpha",
    caseTypeLabel: "Crown",
    priorityLabel: "Urgent",
    stageLabel: "Needs review",
    readinessLabel: "Needs information",
    tone: "warn",
    missingInfoLabel: "Readiness detail needs review",
    exchangeDraftLabel: "Waiting for missing information",
    humanReviewLabel: "Trial reviewer follow-up",
    nextAction: "Review the missing-information cue",
    journey: journeySteps("needs_information"),
    requirements: [
      requirement("scope", "Synthetic scope", "Workspace-scoped synthetic summary", "Present", "good"),
      requirement("case-type", "Case type", "Crown demo category", "Present", "good"),
      requirement("workflow", "Workflow status", "Needs review", "Present", "good"),
      requirement("readiness", "Readiness detail", "Human detail review required", "Needs review", "warn")
    ]
  }),
  freezePacket({
    packetLabel: "SYN-TRIAL-002",
    summaryLabel: "Demo bridge route review",
    clinicLabel: "Synthetic Clinic B",
    labLabel: "Synthetic Lab Beta",
    caseTypeLabel: "Bridge",
    priorityLabel: "Routine",
    stageLabel: "Ready",
    readinessLabel: "Ready for review",
    tone: "good",
    missingInfoLabel: "No missing items",
    exchangeDraftLabel: "Draft preview only",
    humanReviewLabel: "Pending human review",
    nextAction: "Review the synthetic summary evidence",
    journey: journeySteps("ready"),
    requirements: [
      requirement("scope", "Synthetic scope", "Workspace-scoped synthetic summary", "Present", "good"),
      requirement("case-type", "Case type", "Bridge demo category", "Present", "good"),
      requirement("workflow", "Workflow status", "Ready", "Present", "good"),
      requirement("readiness", "Readiness detail", "Ready for human review", "Present", "good")
    ]
  }),
  freezePacket({
    packetLabel: "SYN-TRIAL-003",
    summaryLabel: "Completed demo reference",
    clinicLabel: "Synthetic Clinic C",
    labLabel: "Synthetic Lab Gamma",
    caseTypeLabel: "Night guard",
    priorityLabel: "Routine",
    stageLabel: "Completed",
    readinessLabel: "Reference complete",
    tone: "neutral",
    missingInfoLabel: "No missing items",
    exchangeDraftLabel: "Reference only; no route action",
    humanReviewLabel: "Completed synthetic reference",
    nextAction: "Use as a read-only reference",
    journey: journeySteps("reference_complete"),
    requirements: [
      requirement("scope", "Synthetic scope", "Workspace-scoped synthetic summary", "Present", "good"),
      requirement("case-type", "Case type", "Night guard demo category", "Present", "good"),
      requirement("workflow", "Workflow status", "Completed", "Present", "good"),
      requirement("readiness", "Readiness detail", "Completed synthetic reference", "Present", "good")
    ]
  })
]);

export function getSyntheticCaseProofTrialPackets(): readonly CaseProofSyntheticWorkbenchPacket[] {
  return Object.freeze(syntheticPackets.map((packet) => freezePacket(copyPacket(packet))));
}

export function mapSyntheticCaseProofTrialSummariesToPackets(
  summaries: readonly CaseProofSyntheticTrialCaseSummary[]
): readonly CaseProofSyntheticWorkbenchPacket[] {
  if (summaries.length !== syntheticPackets.length) {
    return Object.freeze([]);
  }

  const ordered = [...summaries].sort((left, right) => left.displayOrder - right.displayOrder);
  const summaryIds = new Set<string>();
  const packets: CaseProofSyntheticWorkbenchPacket[] = [];

  for (const [index, summary] of ordered.entries()) {
    const expectedDisplayOrder = index + 1;
    if (
      summary.displayOrder !== expectedDisplayOrder ||
      !isBoundedText(summary.summaryId, 128) ||
      summaryIds.has(summary.summaryId) ||
      !isBoundedText(summary.summaryLabel, 120) ||
      !isBoundedText(summary.caseType, 80) ||
      !["needs_review", "ready", "completed"].includes(summary.workflowStatus) ||
      !["routine", "urgent", "rush"].includes(summary.priority) ||
      !["missing_information", "ready_for_review", "reference_complete"].includes(
        summary.readinessStatus
      ) ||
      !isConsistentSummaryStatus(summary)
    ) {
      return Object.freeze([]);
    }

    summaryIds.add(summary.summaryId);
    packets.push(packetFromSummary(summary, syntheticPackets[index]!));
  }

  return Object.freeze(packets.map((packet) => freezePacket(packet)));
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

          return packet.readinessLabel === "Reference complete";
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
          : "This completed reference remains read-only with no route action."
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
    referenceComplete: 0
  };

  for (const packet of packets) {
    if (packet.readinessLabel === "Ready for review") {
      summary.readyForReview += 1;
    } else if (packet.readinessLabel === "Needs information") {
      summary.needsInformation += 1;
    } else if (packet.readinessLabel === "Reference complete") {
      summary.referenceComplete += 1;
    }
  }

  return Object.freeze(summary);
}

export function projectSyntheticCaseProofTrialPacketEvidence(
  packet: CaseProofSyntheticWorkbenchPacket
): CaseProofSyntheticWorkbenchEvidenceProjection | null {
  if (!isValidEvidencePacket(packet)) {
    return null;
  }

  const missingInformation = evidenceSignal(
    packet.missingInfoLabel,
    packet.readinessLabel === "Needs information"
      ? "The selected workspace summary requires human follow-up before route review."
      : "The selected workspace summary contains no missing-information cue.",
    packet.readinessLabel === "Needs information" ? "warn" : "good"
  );
  const routeDraft = evidenceSignal(
    packet.exchangeDraftLabel,
    packet.readinessLabel === "Ready for review"
      ? "A synthetic draft preview can be inspected, but no route or delivery action exists."
      : packet.readinessLabel === "Needs information"
        ? "The synthetic route preview remains waiting on the visible missing-information cue."
        : "The completed synthetic reference has no route action.",
    packet.readinessLabel === "Needs information" ? "warn" : "neutral"
  );

  return Object.freeze({
    packetLabel: packet.packetLabel,
    summaryLabel: packet.summaryLabel,
    facts: Object.freeze([
      evidenceFact("scenario", "Selected scenario", packet.packetLabel, packet.summaryLabel),
      evidenceFact("case-type", "Case type", packet.caseTypeLabel, "Minimized synthetic category"),
      evidenceFact("priority", "Priority", packet.priorityLabel, "Synthetic workflow priority"),
      evidenceFact("workflow", "Workflow status", packet.stageLabel, "Actor-scoped summary state"),
      evidenceFact("readiness", "Packet readiness", packet.readinessLabel, "Human-review posture only")
    ]),
    requirements: Object.freeze(packet.requirements.map((item) => Object.freeze({ ...item }))),
    missingInformation,
    routeDraft,
    humanReview: evidenceSignal(
      packet.humanReviewLabel,
      "The next decision remains human-owned and outside runtime execution.",
      packet.readinessLabel === "Reference complete" ? "neutral" : "warn"
    ),
    nextAction: packet.nextAction
  });
}

function packetFromSummary(
  summary: CaseProofSyntheticTrialCaseSummary,
  template: CaseProofSyntheticWorkbenchPacket
): CaseProofSyntheticWorkbenchPacket {
  const workflowLabel =
    summary.workflowStatus === "needs_review"
      ? "Needs review"
      : summary.workflowStatus === "ready"
        ? "Ready"
        : "Completed";
  const priorityLabel =
    summary.priority === "rush" ? "Rush" : summary.priority === "urgent" ? "Urgent" : "Routine";
  const sharedRequirements: readonly CaseProofSyntheticWorkbenchRequirement[] = [
    requirement("scope", "Synthetic scope", "Workspace-scoped synthetic summary", "Present", "good"),
    requirement("case-type", "Case type", `${summary.caseType} demo category`, "Present", "good"),
    requirement("workflow", "Workflow status", workflowLabel, "Present", "good")
  ];

  if (summary.readinessStatus === "missing_information") {
    return {
      ...template,
      summaryLabel: summary.summaryLabel,
      caseTypeLabel: summary.caseType,
      priorityLabel,
      stageLabel: workflowLabel,
      readinessLabel: "Needs information",
      tone: "warn",
      missingInfoLabel: "Readiness detail needs review",
      exchangeDraftLabel: "Waiting for missing information",
      humanReviewLabel: "Trial reviewer follow-up",
      nextAction: "Review the missing-information cue",
      journey: journeySteps("needs_information"),
      requirements: [
        ...sharedRequirements,
        requirement("readiness", "Readiness detail", "Human detail review required", "Needs review", "warn")
      ]
    };
  }

  if (summary.readinessStatus === "ready_for_review") {
    return {
      ...template,
      summaryLabel: summary.summaryLabel,
      caseTypeLabel: summary.caseType,
      priorityLabel,
      stageLabel: workflowLabel,
      readinessLabel: "Ready for review",
      tone: "good",
      missingInfoLabel: "No missing items",
      exchangeDraftLabel: "Draft preview only",
      humanReviewLabel: "Pending human review",
      nextAction: "Review the synthetic summary evidence",
      journey: journeySteps("ready"),
      requirements: [
        ...sharedRequirements,
        requirement("readiness", "Readiness detail", "Ready for human review", "Present", "good")
      ]
    };
  }

  return {
    ...template,
    summaryLabel: summary.summaryLabel,
    caseTypeLabel: summary.caseType,
    priorityLabel,
    stageLabel: workflowLabel,
    readinessLabel: "Reference complete",
    tone: "neutral",
    missingInfoLabel: "No missing items",
    exchangeDraftLabel: "Reference only; no route action",
    humanReviewLabel: "Completed synthetic reference",
    nextAction: "Use as a read-only reference",
    journey: journeySteps("reference_complete"),
    requirements: [
      ...sharedRequirements,
      requirement("readiness", "Readiness detail", "Completed synthetic reference", "Present", "good")
    ]
  };
}

function isBoundedText(value: unknown, maximumLength: number): value is string {
  return typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= maximumLength;
}

function isConsistentSummaryStatus(summary: CaseProofSyntheticTrialCaseSummary): boolean {
  return (
    (summary.workflowStatus === "needs_review" && summary.readinessStatus === "missing_information") ||
    (summary.workflowStatus === "ready" && summary.readinessStatus === "ready_for_review") ||
    (summary.workflowStatus === "completed" && summary.readinessStatus === "reference_complete")
  );
}

function isValidEvidencePacket(packet: CaseProofSyntheticWorkbenchPacket): boolean {
  const textValues = [
    packet.packetLabel,
    packet.summaryLabel,
    packet.caseTypeLabel,
    packet.priorityLabel,
    packet.stageLabel,
    packet.readinessLabel,
    packet.missingInfoLabel,
    packet.exchangeDraftLabel,
    packet.humanReviewLabel,
    packet.nextAction
  ];
  const requirementKeys = new Set(packet.requirements.map((item) => item.key));
  return (
    textValues.every((value) => isBoundedText(value, 160)) &&
    ["Needs information", "Ready for review", "Reference complete"].includes(packet.readinessLabel) &&
    packet.requirements.length === 4 &&
    requirementKeys.size === packet.requirements.length &&
    packet.requirements.every(
      (item) =>
        isBoundedText(item.key, 40) &&
        isBoundedText(item.label, 80) &&
        isBoundedText(item.evidence, 160) &&
        isBoundedText(item.statusLabel, 40) &&
        ["good", "warn", "neutral"].includes(item.tone)
    )
  );
}

function evidenceFact(
  key: string,
  label: string,
  value: string,
  detail: string
): CaseProofSyntheticWorkbenchEvidenceFact {
  return Object.freeze({ key, label, value, detail });
}

function evidenceSignal(
  statusLabel: string,
  detail: string,
  tone: CaseProofSyntheticWorkbenchTone
): CaseProofSyntheticWorkbenchEvidenceSignal {
  return Object.freeze({ statusLabel, detail, tone });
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
    journeyStep("route", "Route draft", "Not applicable", "neutral"),
    journeyStep("review", "Human review", "Reference complete", "neutral")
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
