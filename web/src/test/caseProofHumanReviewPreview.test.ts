import { describe, expect, it } from "vitest";
import {
  getSyntheticCaseProofHumanReviewPreview,
  initialCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewPreview
} from "../domain/caseProofHumanReviewPreview";

describe("CaseProof human review preview", () => {
  it("returns a synthetic draft-only checklist that requires human review", () => {
    const preview = getSyntheticCaseProofHumanReviewPreview();

    expect(preview).toMatchObject({
      reviewId: "review.synthetic-settings",
      packetLabel: "SYN-REVIEW-001",
      templateLabel: "Single Crown",
      workflowLabel: "Pre-send completeness",
      reviewStatusLabel: "Staff review required",
      draftStateLabel: "Missing-info draft only",
      manualPacketLabel: "Blocked until review",
      exchangeLabel: "No exchange action",
      synthetic: true
    });
    expect(summarizeCaseProofHumanReviewPreview(preview)).toEqual({
      total: 8,
      attention: 1,
      cleared: 7
    });
    expect(preview.requirements.map((item) => item.key)).toEqual([
      "provider",
      "doctor_case_id",
      "requested_return_date",
      "tooth_number",
      "shade",
      "scan_or_impression",
      "bite",
      "opposing"
    ]);
    expect(preview.requirements.find((item) => item.key === "shade")).toMatchObject({
      status: "missing",
      statusLabel: "Needs review",
      tone: "warn"
    });
  });

  it("does not expose raw payload, storage, AI, upload, or PHI-shaped fields", () => {
    const serialized = JSON.stringify(getSyntheticCaseProofHumanReviewPreview());

    expect(serialized).not.toMatch(
      /patientData|caseData|attachmentData|ocrText|aiResult|rawDbRow|storageRef|base64|payload|upload|modelCall|diagnosis|treatment|clinical|PHI/iu
    );
  });

  it("returns defensive copies so callers cannot mutate the shared preview", () => {
    const first = getSyntheticCaseProofHumanReviewPreview();
    first.requirements[0] = { ...first.requirements[0], label: "Mutated" };
    first.requirements.push({
      key: "mutated",
      label: "Mutated",
      evidence: "Mutated",
      status: "missing",
      statusLabel: "Mutated",
      tone: "danger"
    });

    const second = getSyntheticCaseProofHumanReviewPreview();
    expect(second.requirements.map((item) => item.key)).not.toContain("mutated");
    expect(second.requirements[0]?.label).toBe("Provider");
    expect(second.requirements).toHaveLength(8);
  });

  it("keeps decision summaries deterministic and ignores external decision keys", () => {
    const preview = getSyntheticCaseProofHumanReviewPreview();
    const decisions = initialCaseProofHumanReviewDecisions(preview);

    expect(decisions).toMatchObject({
      provider: "confirmed",
      doctor_case_id: "confirmed",
      requested_return_date: "confirmed",
      tooth_number: "confirmed",
      shade: "held",
      scan_or_impression: "confirmed",
      bite: "confirmed",
      opposing: "waived"
    });
    expect(
      summarizeCaseProofHumanReviewDecisions(preview, {
        ...decisions,
        shade: "corrected",
        "external_extra": "confirmed"
      })
    ).toEqual({
      total: 8,
      confirmed: 6,
      corrected: 1,
      waived: 1,
      held: 0
    });
  });
});
