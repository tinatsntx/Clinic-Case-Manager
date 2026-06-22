import { describe, expect, it } from "vitest";
import {
  getSyntheticCaseProofDemoWorkflowPreview,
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
    const serialized = JSON.stringify(getSyntheticCaseProofDemoWorkflowPreview());

    expect(serialized).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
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
  });
});
