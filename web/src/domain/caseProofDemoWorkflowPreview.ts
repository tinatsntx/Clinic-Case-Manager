export type CaseProofDemoWorkflowTone = "neutral" | "good" | "warn" | "danger";

export interface CaseProofDemoWorkflowStep {
  key: string;
  label: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDemoWorkflowTone;
}

export interface CaseProofDemoWorkflowPreview {
  workflowId: string;
  packetLabel: string;
  accountLabel: string;
  labLabel: string;
  routeLabel: string;
  readinessLabel: string;
  readinessTone: CaseProofDemoWorkflowTone;
  synthetic: true;
  steps: CaseProofDemoWorkflowStep[];
}

export interface CaseProofDemoWorkflowSummary {
  total: number;
  ready: number;
  attention: number;
}

const syntheticSteps: readonly CaseProofDemoWorkflowStep[] = Object.freeze([
  step("capture", "Clinic capture", "Draft packet", "Synthetic case facts are gathered into a case packet.", "neutral"),
  step("review", "Completeness review", "Needs staff review", "One checklist item is still marked for human review.", "warn"),
  step("route", "Lab route", "Manual packet candidate", "The selected lab can be previewed without starting exchange.", "neutral"),
  step("ready", "Lab readiness", "Blocked before send", "The packet is not sent until review and delivery are explicitly approved.", "warn")
]);

const syntheticPreview: Readonly<CaseProofDemoWorkflowPreview> = Object.freeze({
  workflowId: "workflow.synthetic-settings",
  packetLabel: "SYN-WORKFLOW-001",
  accountLabel: "Synthetic Doctor Office",
  labLabel: "Synthetic Ready Lab",
  routeLabel: "Universal packet preview",
  readinessLabel: "Demo readiness only",
  readinessTone: "warn",
  synthetic: true,
  steps: [...syntheticSteps]
});

export function getSyntheticCaseProofDemoWorkflowPreview(): CaseProofDemoWorkflowPreview {
  return {
    ...syntheticPreview,
    steps: syntheticPreview.steps.map((item) => ({ ...item }))
  };
}

export function summarizeCaseProofDemoWorkflowPreview(
  preview: CaseProofDemoWorkflowPreview
): CaseProofDemoWorkflowSummary {
  const attention = preview.steps.filter((item) => item.tone === "warn" || item.tone === "danger").length;
  return {
    total: preview.steps.length,
    attention,
    ready: preview.steps.length - attention
  };
}

function step(
  key: string,
  label: string,
  statusLabel: string,
  detail: string,
  tone: CaseProofDemoWorkflowTone
): CaseProofDemoWorkflowStep {
  return Object.freeze({
    key,
    label,
    statusLabel,
    detail,
    tone
  });
}
