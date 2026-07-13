import { describe, expect, it } from "vitest";
import {
  filterSyntheticCaseProofTrialPackets,
  getSyntheticCaseProofGuidedReviewSteps,
  getSyntheticCaseProofTrialPackets,
  mapSyntheticCaseProofTrialSummariesToPackets,
  projectSyntheticCaseProofTrialPacketEvidence,
  summarizeSyntheticCaseProofTrialPackets
} from "../domain/caseProofSyntheticTrialWorkbench";

describe("CaseProof synthetic trial workbench", () => {
  it("returns exactly three deterministic demo-safe packets with distinct states", () => {
    const packets = getSyntheticCaseProofTrialPackets();

    expect(packets).toHaveLength(3);
    expect(summarizeSyntheticCaseProofTrialPackets(packets)).toEqual({
      total: 3,
      readyForReview: 1,
      needsInformation: 1,
      referenceComplete: 1
    });
    expect(packets.map((packet) => packet.readinessLabel)).toEqual([
      "Needs information",
      "Ready for review",
      "Reference complete"
    ]);
    expect(packets.map((packet) => packet.tone)).toEqual(["warn", "good", "neutral"]);
    expect(packets.map((packet) => packet.packetLabel)).toEqual([
      "SYN-TRIAL-001",
      "SYN-TRIAL-002",
      "SYN-TRIAL-003"
    ]);
    expect(packets.map((packet) => packet.journey.map((step) => step.label))).toEqual([
      ["Intake", "Packet evidence", "Missing information", "Route draft", "Human review"],
      ["Intake", "Packet evidence", "Missing information", "Route draft", "Human review"],
      ["Intake", "Packet evidence", "Missing information", "Route draft", "Human review"]
    ]);
    expect(packets.map((packet) => packet.journey.map((step) => step.tone))).toEqual([
      ["good", "warn", "warn", "neutral", "neutral"],
      ["good", "good", "good", "neutral", "warn"],
      ["good", "good", "good", "neutral", "neutral"]
    ]);
    expect(packets.every((packet) => packet.requirements.length === 4)).toBe(true);
    expect(packets.every((packet) => packet.journey.length === 5)).toBe(true);
  });

  it("freezes returned packets and requirement rows defensively", () => {
    const first = getSyntheticCaseProofTrialPackets();

    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first[0])).toBe(true);
    expect(Object.isFrozen(first[0]?.journey)).toBe(true);
    expect(Object.isFrozen(first[0]?.journey[0] as object)).toBe(true);
    expect(Object.isFrozen(first[0]?.requirements)).toBe(true);
    expect(Object.isFrozen(first[0]?.requirements[0] as object)).toBe(true);

    const originalLabel = first[0]?.requirements[0]?.label;
    expect(() => {
      (first[0].requirements[0] as { label: string }).label = "Mutated";
    }).toThrow();
    expect(first[0]?.requirements[0]?.label).toBe(originalLabel);

    const second = getSyntheticCaseProofTrialPackets();
    expect(second).not.toBe(first);
    expect(second[0]).not.toBe(first[0]);
    expect(second[0]?.journey).not.toBe(first[0]?.journey);
    expect(second[0]?.journey[0]).not.toBe(first[0]?.journey[0]);
    expect(second[0]?.requirements).not.toBe(first[0]?.requirements);
    expect(second[0]?.requirements[0]).not.toBe(first[0]?.requirements[0]);
    expect(second[0]?.requirements[0]?.label).toBe(originalLabel);
    expect(Object.isFrozen(summarizeSyntheticCaseProofTrialPackets(first))).toBe(true);
  });

  it("filters packets purely by workbench readiness and returns frozen copies", () => {
    const source = getSyntheticCaseProofTrialPackets();
    const sourceSnapshot = JSON.stringify(source);

    const all = filterSyntheticCaseProofTrialPackets(source, "all");
    const ready = filterSyntheticCaseProofTrialPackets(source, "ready");
    const needsInformation = filterSyntheticCaseProofTrialPackets(source, "needs_information");
    const referenceComplete = filterSyntheticCaseProofTrialPackets(source, "reference_complete");

    expect(all).toHaveLength(3);
    expect(ready.map((packet) => packet.packetLabel)).toEqual(["SYN-TRIAL-002"]);
    expect(needsInformation.map((packet) => packet.packetLabel)).toEqual(["SYN-TRIAL-001"]);
    expect(referenceComplete.map((packet) => packet.packetLabel)).toEqual(["SYN-TRIAL-003"]);
    expect(Object.isFrozen(all)).toBe(true);
    expect(Object.isFrozen(ready)).toBe(true);
    expect(Object.isFrozen(needsInformation)).toBe(true);
    expect(Object.isFrozen(referenceComplete)).toBe(true);
    expect(ready[0]).not.toBe(source[1]);
    expect(JSON.stringify(source)).toBe(sourceSnapshot);
  });

  it("derives an immutable five-step guided review for every synthetic packet", () => {
    const packets = getSyntheticCaseProofTrialPackets();
    const guidedReviews = packets.map((packet) => getSyntheticCaseProofGuidedReviewSteps(packet));

    expect(guidedReviews.map((steps) => steps.map((step) => step.label))).toEqual([
      ["Intake", "Packet evidence", "Missing information", "Route draft", "Human review"],
      ["Intake", "Packet evidence", "Missing information", "Route draft", "Human review"],
      ["Intake", "Packet evidence", "Missing information", "Route draft", "Human review"]
    ]);
    expect(guidedReviews[0]?.[1]?.evidenceLabel).toBe("3 of 4 required items present");
    expect(guidedReviews[1]?.[1]?.evidenceLabel).toBe("4 of 4 required items present");
    expect(guidedReviews[0]?.[2]?.evidenceLabel).toBe("Readiness detail needs review");
    expect(guidedReviews[2]?.[3]?.outcomeLabel).toBe(
      "This completed reference remains read-only with no route action."
    );
    expect(guidedReviews[1]?.[4]?.outcomeLabel).toBe("Review the synthetic summary evidence");

    for (const steps of guidedReviews) {
      expect(steps).toHaveLength(5);
      expect(Object.isFrozen(steps)).toBe(true);
      expect(steps.every((step) => Object.isFrozen(step))).toBe(true);
    }

    expect(() => {
      (guidedReviews[0][0] as { reviewPrompt: string }).reviewPrompt = "Mutated";
    }).toThrow();

    const serialized = JSON.stringify(guidedReviews);
    expect(serialized).toContain(
      "Workspace context stays synthetic; no workspace or review decision is saved."
    );
    expect(serialized).not.toMatch(
      /patient|\bphi\b|\bsend\b|\bupload\b|\bAI\b|openai|production|real account|token|email|public link|persistence/i
    );
  });

  it("maps the exact actor-scoped summary contract into the workbench without exposing row IDs", () => {
    const packets = mapSyntheticCaseProofTrialSummariesToPackets([
      {
        summaryId: "hidden-summary-a",
        displayOrder: 1,
        summaryLabel: "Scoped crown review",
        caseType: "Crown",
        workflowStatus: "needs_review",
        priority: "urgent",
        readinessStatus: "missing_information"
      },
      {
        summaryId: "hidden-summary-b",
        displayOrder: 2,
        summaryLabel: "Scoped bridge review",
        caseType: "Bridge",
        workflowStatus: "ready",
        priority: "rush",
        readinessStatus: "ready_for_review"
      },
      {
        summaryId: "hidden-summary-c",
        displayOrder: 3,
        summaryLabel: "Scoped completed reference",
        caseType: "Night guard",
        workflowStatus: "completed",
        priority: "routine",
        readinessStatus: "reference_complete"
      }
    ]);

    expect(packets.map((packet) => packet.summaryLabel)).toEqual([
      "Scoped crown review",
      "Scoped bridge review",
      "Scoped completed reference"
    ]);
    expect(packets.map((packet) => packet.priorityLabel)).toEqual(["Urgent", "Rush", "Routine"]);
    expect(JSON.stringify(packets)).not.toContain("hidden-summary");
    expect(Object.isFrozen(packets)).toBe(true);
    expect(Object.isFrozen(packets[0])).toBe(true);
  });

  it("projects each selected summary into distinct minimized evidence without inventing case facts", () => {
    const projections = getSyntheticCaseProofTrialPackets().map((packet) =>
      projectSyntheticCaseProofTrialPacketEvidence(packet)
    );

    expect(projections.map((projection) => projection?.packetLabel)).toEqual([
      "SYN-TRIAL-001",
      "SYN-TRIAL-002",
      "SYN-TRIAL-003"
    ]);
    expect(projections.map((projection) => projection?.missingInformation.statusLabel)).toEqual([
      "Readiness detail needs review",
      "No missing items",
      "No missing items"
    ]);
    expect(projections.map((projection) => projection?.routeDraft.statusLabel)).toEqual([
      "Waiting for missing information",
      "Draft preview only",
      "Reference only; no route action"
    ]);
    expect(projections[1]?.facts.map((fact) => fact.value)).toEqual([
      "SYN-TRIAL-002",
      "Bridge",
      "Routine",
      "Ready",
      "Ready for review"
    ]);
    expect(projections.every((projection) => projection && Object.isFrozen(projection))).toBe(true);
    expect(projections.every((projection) => projection && Object.isFrozen(projection.facts))).toBe(true);
    expect(projections.every((projection) => projection && Object.isFrozen(projection.requirements))).toBe(true);

    const serialized = JSON.stringify(projections);
    expect(serialized).not.toMatch(/summaryId|patient|provider|doctor|photo|ocr|attachment|token|email/i);
  });

  it("fails selected-packet evidence closed for malformed or duplicate requirement state", () => {
    const valid = getSyntheticCaseProofTrialPackets()[0]!;

    expect(
      projectSyntheticCaseProofTrialPacketEvidence({
        ...valid,
        readinessLabel: "Unknown"
      })
    ).toBeNull();
    expect(
      projectSyntheticCaseProofTrialPacketEvidence({
        ...valid,
        requirements: [valid.requirements[0]!, valid.requirements[0]!, ...valid.requirements.slice(2)]
      })
    ).toBeNull();
    expect(
      projectSyntheticCaseProofTrialPacketEvidence({
        ...valid,
        summaryLabel: ""
      })
    ).toBeNull();
  });

  it("fails closed on partial, duplicate, or out-of-contract scoped summaries", () => {
    const valid = [
      {
        summaryId: "one",
        displayOrder: 1,
        summaryLabel: "One",
        caseType: "Crown",
        workflowStatus: "needs_review" as const,
        priority: "urgent" as const,
        readinessStatus: "missing_information" as const
      },
      {
        summaryId: "two",
        displayOrder: 2,
        summaryLabel: "Two",
        caseType: "Bridge",
        workflowStatus: "ready" as const,
        priority: "routine" as const,
        readinessStatus: "ready_for_review" as const
      },
      {
        summaryId: "three",
        displayOrder: 3,
        summaryLabel: "Three",
        caseType: "Night guard",
        workflowStatus: "completed" as const,
        priority: "routine" as const,
        readinessStatus: "reference_complete" as const
      }
    ];

    expect(mapSyntheticCaseProofTrialSummariesToPackets(valid.slice(0, 2))).toEqual([]);
    expect(
      mapSyntheticCaseProofTrialSummariesToPackets([
        valid[0]!,
        { ...valid[1]!, summaryId: "one" },
        valid[2]!
      ])
    ).toEqual([]);
    expect(
      mapSyntheticCaseProofTrialSummariesToPackets([
        valid[0]!,
        { ...valid[1]!, displayOrder: 3 },
        valid[2]!
      ])
    ).toEqual([]);
    expect(
      mapSyntheticCaseProofTrialSummariesToPackets([
        valid[0]!,
        { ...valid[1]!, workflowStatus: "completed" },
        valid[2]!
      ])
    ).toEqual([]);
  });

  it("uses unmistakably synthetic labels and avoids patient, PHI, send, upload, AI, or production language", () => {
    const serialized = JSON.stringify(getSyntheticCaseProofTrialPackets());

    expect(serialized).toContain("Synthetic Clinic A");
    expect(serialized).toContain("Synthetic Lab Alpha");
    expect(serialized).toContain("SYN-TRIAL-001");
    expect(serialized).not.toMatch(
      /patient|\bphi\b|\bsend\b|\bupload\b|\bAI\b|openai|production|real account|lab id|url|production state|persistence/i
    );
    expect(serialized).toContain("Packet evidence");
    expect(serialized).toContain("Missing information");
    expect(serialized).toContain("Route draft");
    expect(serialized).toContain("Human review");
  });
});
