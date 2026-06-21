export type CaseProofHumanReviewTone = "neutral" | "good" | "warn" | "danger";

export type CaseProofHumanReviewRequirementStatus = "present" | "missing" | "received" | "waived";

export type CaseProofHumanReviewDecision = "confirmed" | "corrected" | "waived" | "held";

export interface CaseProofHumanReviewRequirement {
  key: string;
  label: string;
  evidence: string;
  status: CaseProofHumanReviewRequirementStatus;
  statusLabel: string;
  tone: CaseProofHumanReviewTone;
}

export interface CaseProofHumanReviewPreview {
  reviewId: string;
  packetLabel: string;
  templateLabel: string;
  workflowLabel: string;
  reviewStatusLabel: string;
  reviewTone: CaseProofHumanReviewTone;
  draftStateLabel: string;
  manualPacketLabel: string;
  exchangeLabel: string;
  synthetic: true;
  requirements: CaseProofHumanReviewRequirement[];
}

export interface CaseProofHumanReviewSummary {
  total: number;
  attention: number;
  cleared: number;
}

export type CaseProofHumanReviewDecisions = Record<string, CaseProofHumanReviewDecision>;

export interface CaseProofHumanReviewDecisionOption {
  value: CaseProofHumanReviewDecision;
  label: string;
  tone: CaseProofHumanReviewTone;
}

export interface CaseProofHumanReviewDecisionSummary {
  total: number;
  confirmed: number;
  corrected: number;
  waived: number;
  held: number;
}

export const caseProofHumanReviewDecisionOptions: readonly CaseProofHumanReviewDecisionOption[] = Object.freeze([
  Object.freeze({ value: "confirmed", label: "Confirmed", tone: "good" }),
  Object.freeze({ value: "corrected", label: "Corrected", tone: "warn" }),
  Object.freeze({ value: "waived", label: "Waived", tone: "neutral" }),
  Object.freeze({ value: "held", label: "Hold", tone: "danger" })
]);

const syntheticRequirements: readonly CaseProofHumanReviewRequirement[] = Object.freeze([
  requirement("provider", "Provider", "Scalar field", "present", "Present", "good"),
  requirement("doctor_case_id", "Doctor case ID", "Scalar field", "present", "Present", "good"),
  requirement("requested_return_date", "Requested return", "Scalar field", "present", "Present", "good"),
  requirement("tooth_number", "Tooth number", "Scalar field", "present", "Present", "good"),
  requirement("shade", "Shade", "Scalar field", "missing", "Needs review", "warn"),
  requirement("scan_or_impression", "Scan or impression", "Packet evidence", "received", "Received", "good"),
  requirement("bite", "Bite record", "Human confirmation", "received", "Received", "good"),
  requirement("opposing", "Opposing model or scan", "Human confirmation", "waived", "Waived with reason", "neutral")
]);

const syntheticPreview: Readonly<CaseProofHumanReviewPreview> = Object.freeze({
  reviewId: "review.synthetic-settings",
  packetLabel: "SYN-REVIEW-001",
  templateLabel: "Single Crown",
  workflowLabel: "Pre-send completeness",
  reviewStatusLabel: "Staff review required",
  reviewTone: "warn",
  draftStateLabel: "Missing-info draft only",
  manualPacketLabel: "Blocked until review",
  exchangeLabel: "No exchange action",
  synthetic: true,
  requirements: [...syntheticRequirements]
});

export function getSyntheticCaseProofHumanReviewPreview(): CaseProofHumanReviewPreview {
  return {
    ...syntheticPreview,
    requirements: syntheticPreview.requirements.map((item) => ({ ...item }))
  };
}

export function summarizeCaseProofHumanReviewPreview(
  preview: CaseProofHumanReviewPreview
): CaseProofHumanReviewSummary {
  const attention = preview.requirements.filter((item) => item.status === "missing").length;
  return {
    total: preview.requirements.length,
    attention,
    cleared: preview.requirements.length - attention
  };
}

export function initialCaseProofHumanReviewDecisions(
  preview: CaseProofHumanReviewPreview
): CaseProofHumanReviewDecisions {
  return Object.fromEntries(
    preview.requirements.map((item) => [item.key, defaultDecisionForRequirement(item)])
  );
}

export function summarizeCaseProofHumanReviewDecisions(
  preview: CaseProofHumanReviewPreview,
  decisions: CaseProofHumanReviewDecisions
): CaseProofHumanReviewDecisionSummary {
  const summary: CaseProofHumanReviewDecisionSummary = {
    total: preview.requirements.length,
    confirmed: 0,
    corrected: 0,
    waived: 0,
    held: 0
  };

  for (const item of preview.requirements) {
    const decision = decisions[item.key] ?? defaultDecisionForRequirement(item);
    summary[decision] += 1;
  }

  return summary;
}

export function formatCaseProofHumanReviewDecisionSummary(
  summary: CaseProofHumanReviewDecisionSummary
): string {
  return [
    `${summary.confirmed} confirmed`,
    `${summary.corrected} corrected`,
    `${summary.waived} waived`,
    `${summary.held} held`
  ].join(", ");
}

function requirement(
  key: string,
  label: string,
  evidence: string,
  status: CaseProofHumanReviewRequirementStatus,
  statusLabel: string,
  tone: CaseProofHumanReviewTone
): CaseProofHumanReviewRequirement {
  return Object.freeze({
    key,
    label,
    evidence,
    status,
    statusLabel,
    tone
  });
}

function defaultDecisionForRequirement(
  requirementItem: CaseProofHumanReviewRequirement
): CaseProofHumanReviewDecision {
  switch (requirementItem.status) {
    case "missing":
      return "held";
    case "waived":
      return "waived";
    default:
      return "confirmed";
  }
}
