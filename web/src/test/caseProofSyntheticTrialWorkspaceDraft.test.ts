import { describe, expect, it } from "vitest";
import { getSyntheticCaseProofTrialPackets } from "../domain/caseProofSyntheticTrialWorkbench";
import { createSyntheticCaseProofTrialWorkspaceDraft } from "../domain/caseProofSyntheticTrialWorkspaceDraft";

describe("CaseProof synthetic trial workspace draft", () => {
  it("maps every fixed packet preset into a deterministic workspace entry preview", () => {
    const packets = getSyntheticCaseProofTrialPackets();
    const drafts = packets.map((packet) => createSyntheticCaseProofTrialWorkspaceDraft(packet));

    expect(drafts.map((draft) => draft.workspaceLabel)).toEqual([
      "Synthetic Lab Alpha trial preview",
      "Synthetic Lab Beta trial preview",
      "Synthetic Lab Gamma trial preview"
    ]);
    expect(drafts.map((draft) => draft.packetLabel)).toEqual([
      "SYN-TRIAL-001",
      "SYN-TRIAL-002",
      "SYN-TRIAL-003"
    ]);
    expect(drafts.map((draft) => draft.readinessLabel)).toEqual([
      "Needs information",
      "Ready for review",
      "Reference complete"
    ]);
    expect(drafts.every((draft) => draft.phase === "preview_ready")).toBe(true);
    expect(drafts.every((draft) => draft.checklist.length === 4)).toBe(true);
  });

  it("keeps invite, provisioning, staging, data, and state posture visibly closed", () => {
    const draft = createSyntheticCaseProofTrialWorkspaceDraft(getSyntheticCaseProofTrialPackets()[0]!);

    expect(draft).toMatchObject({
      workspaceKindLabel: "Synthetic lab trial",
      reviewerLabel: "Trial reviewer preview",
      dataLabel: "Synthetic only",
      stateLabel: "Read-only | Not saved",
      inviteLabel: "Not created or delivered",
      provisioningLabel: "Not provisioned",
      stagingLabel: "Blocked pending owner evidence"
    });
    expect(draft.checklist.map((item) => item.label)).toEqual([
      "Lab preset",
      "Demo packet",
      "Data boundary",
      "Runtime actions"
    ]);
  });

  it("returns a deeply frozen preview without mutating the packet source", () => {
    const packet = getSyntheticCaseProofTrialPackets()[1]!;
    const packetSnapshot = JSON.stringify(packet);
    const draft = createSyntheticCaseProofTrialWorkspaceDraft(packet);

    expect(Object.isFrozen(draft)).toBe(true);
    expect(Object.isFrozen(draft.checklist)).toBe(true);
    expect(draft.checklist.every((item) => Object.isFrozen(item))).toBe(true);
    expect(() => {
      (draft as { workspaceLabel: string }).workspaceLabel = "Mutated";
    }).toThrow();
    expect(() => {
      (draft.checklist[0] as { statusLabel: string }).statusLabel = "Mutated";
    }).toThrow();
    expect(JSON.stringify(packet)).toBe(packetSnapshot);
  });

  it("contains only unmistakably synthetic presentation data and no runtime seams", () => {
    const serialized = JSON.stringify(
      getSyntheticCaseProofTrialPackets().map((packet) =>
        createSyntheticCaseProofTrialWorkspaceDraft(packet)
      )
    );

    expect(serialized).toContain("Synthetic Lab Alpha trial preview");
    expect(serialized).toContain("Synthetic only");
    expect(serialized).toContain("Not provisioned");
    expect(serialized).not.toMatch(
      /patient|\bphi\b|email|contact|attachment|ocr|prompt|response|token|secret|password|url|public link|\bsend\b|upload|download|openai|production|real account|account id|lab id|storage|persistence/i
    );
  });
});
