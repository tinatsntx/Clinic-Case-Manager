import { describe, expect, it } from "vitest";
import {
  getSyntheticCaseProofTrialPackets,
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
      routeBlocked: 1
    });
    expect(packets.map((packet) => packet.readinessLabel)).toEqual([
      "Ready for review",
      "Needs information",
      "Route blocked"
    ]);
    expect(packets.map((packet) => packet.tone)).toEqual(["good", "warn", "neutral"]);
    expect(packets.map((packet) => packet.packetLabel)).toEqual([
      "SYN-TRIAL-001",
      "SYN-TRIAL-002",
      "SYN-TRIAL-003"
    ]);
    expect(packets.every((packet) => packet.requirements.length === 4)).toBe(true);
  });

  it("freezes returned packets and requirement rows defensively", () => {
    const first = getSyntheticCaseProofTrialPackets();

    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first[0])).toBe(true);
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
    expect(second[0]?.requirements).not.toBe(first[0]?.requirements);
    expect(second[0]?.requirements[0]).not.toBe(first[0]?.requirements[0]);
    expect(second[0]?.requirements[0]?.label).toBe(originalLabel);
    expect(Object.isFrozen(summarizeSyntheticCaseProofTrialPackets(first))).toBe(true);
  });

  it("uses unmistakably synthetic labels and avoids patient, PHI, send, upload, AI, or production language", () => {
    const serialized = JSON.stringify(getSyntheticCaseProofTrialPackets());

    expect(serialized).toContain("Synthetic Clinic A");
    expect(serialized).toContain("Synthetic Lab Alpha");
    expect(serialized).toContain("SYN-TRIAL-001");
    expect(serialized).not.toMatch(
      /patient|\bphi\b|\bsend\b|\bupload\b|\bAI\b|openai|production|real account|lab id|url|production state|persistence/i
    );
  });
});
