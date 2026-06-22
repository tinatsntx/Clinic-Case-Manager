import { describe, expect, it } from "vitest";
import {
  getSyntheticCaseProofDemoWorkflowChecklist,
  getSyntheticCaseProofDemoWorkflowPreview,
  summarizeCaseProofDemoWorkflowChecklist,
  summarizeCaseProofDemoWorkflowPreview
} from "../domain/caseProofDemoWorkflowPreview";

describe("CaseProof demo workflow preview", () => {
  it("returns a synthetic packet-to-lab-readiness workflow", () => {
    const preview = getSyntheticCaseProofDemoWorkflowPreview();

    expect(preview).toMatchObject({
      workflowId: "workflow.synthetic-settings",
      packetLabel: "SYN-WORKFLOW-001",
      accountLabel: "Synthetic Doctor Office",
      labLabel: "Synthetic Ready Lab",
      routeLabel: "Universal packet preview",
      readinessLabel: "Demo readiness only",
      readinessTone: "warn",
      synthetic: true
    });
    expect(summarizeCaseProofDemoWorkflowPreview(preview)).toEqual({
      total: 4,
      ready: 2,
      attention: 2
    });
    expect(preview.steps.map((step) => step.key)).toEqual(["capture", "review", "route", "ready"]);
    expect(preview.steps.find((step) => step.key === "ready")).toMatchObject({
      statusLabel: "Blocked before send",
      tone: "warn"
    });
  });

  it("does not expose raw payload, storage, AI, upload, or PHI-shaped fields", () => {
    const serialized = JSON.stringify({
      preview: getSyntheticCaseProofDemoWorkflowPreview(),
      checklist: getSyntheticCaseProofDemoWorkflowChecklist()
    });

    expect(serialized).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
  });

  it("returns a synthetic readiness checklist summary", () => {
    const checklist = getSyntheticCaseProofDemoWorkflowChecklist();

    expect(checklist.map((item) => item.key)).toEqual(["packet", "requirements", "route", "exchange", "release"]);
    expect(checklist.find((item) => item.key === "release")).toMatchObject({
      requirement: "Release safety",
      statusLabel: "Locked",
      ownerLabel: "System",
      tone: "neutral"
    });
    expect(summarizeCaseProofDemoWorkflowChecklist(checklist)).toEqual({
      total: 5,
      ready: 2,
      attention: 2,
      locked: 1
    });
  });

  it("returns defensive copies so callers cannot mutate the shared workflow", () => {
    const first = getSyntheticCaseProofDemoWorkflowPreview();
    first.steps[0] = { ...first.steps[0], label: "Mutated" };
    first.steps.push({
      key: "mutated",
      label: "Mutated",
      statusLabel: "Mutated",
      detail: "Mutated",
      tone: "danger"
    });

    const second = getSyntheticCaseProofDemoWorkflowPreview();
    expect(second.steps.map((step) => step.key)).not.toContain("mutated");
    expect(second.steps[0]?.label).toBe("Clinic capture");
    expect(second.steps).toHaveLength(4);

    const checklist = getSyntheticCaseProofDemoWorkflowChecklist();
    checklist[0] = { ...checklist[0], requirement: "Mutated" };

    expect(getSyntheticCaseProofDemoWorkflowChecklist()[0]?.requirement).toBe("Packet foundation");
  });
});
