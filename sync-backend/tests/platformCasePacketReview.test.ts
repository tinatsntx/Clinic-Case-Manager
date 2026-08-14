import { describe, expect, it } from "vitest";
import {
  isCasePacketReadyForHumanReview,
  reviewCasePacketWithTemplate,
  type CasePacketReviewOptions
} from "../src/platform/casePacketReview";
import type { CasePacket } from "../src/platform/casePacket";

function packet(overrides: Partial<CasePacket> = {}): CasePacket {
  return {
    packetId: "synthetic-packet",
    sourceAccountId: "synthetic-dental-office",
    targetLabId: "synthetic-lab",
    routingMode: "unmanaged_lab",
    patientDisplayKey: "SYNTHETIC, S0000",
    providerName: "Synthetic Provider",
    caseType: "Crown",
    product: "Synthetic Zirconia",
    tooth: "19",
    shade: "A2",
    requestedReturnDate: "2026-06-30T13:00:00.000Z",
    doctorCaseId: "SYN-REVIEW-001",
    requirementSummary: [
      { requirementKey: "scan_or_impression", status: "received", waiverReason: null },
      { requirementKey: "bite", status: "received", waiverReason: null },
      { requirementKey: "opposing", status: "received", waiverReason: null }
    ],
    ...overrides
  };
}

function options(overrides: Partial<CasePacketReviewOptions> = {}): CasePacketReviewOptions {
  return {
    accountScope: {
      accountId: "synthetic-dental-office",
      accountKind: "doctor_office",
      userId: "synthetic-user",
      membershipRole: "operator"
    },
    ...overrides
  };
}

describe("CaseProof packet review and missing-info drafts", () => {
  it("returns ready for human review for a complete synthetic single crown without a draft", () => {
    const result = reviewCasePacketWithTemplate(packet(), "single_crown", options());

    expect(result.reviewStatus).toBe("ready_for_human_review");
    expect(result.missingInfoDraft).toBeNull();
    expect(result.exchangeEligible).toBe(false);
    expect(result.manualPacketAllowed).toBe(true);
    expect(result.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: "human_review_required" })]));
    expect(isCasePacketReadyForHumanReview(result)).toBe(true);
  });

  it("returns a deterministic draft for missing required single crown fields", () => {
    const result = reviewCasePacketWithTemplate(
      packet({ tooth: null, shade: null, requestedReturnDate: null }),
      "single_crown",
      options({ draftId: "draft-fixed" })
    );

    expect(result.reviewStatus).toBe("missing_required_info");
    expect(result.missingInfoDraft).toEqual({
      draftId: "draft-fixed",
      packetId: "synthetic-packet",
      templateKey: "single_crown",
      targetLabId: "synthetic-lab",
      sourceAccountId: "synthetic-dental-office",
      missingRequirementKeys: ["requested_return_date", "tooth_number", "shade"],
      recommendedRequirementKeys: ["prep_photo", "shade_photo", "stump_shade"],
      messagePreview:
        "Staff review is required before lab review can continue. This case is missing required information: requested return date, tooth number, shade.",
      createdBy: "system_draft",
      sendState: "draft_only"
    });
  });

  it("builds bridge-specific missing-info draft keys", () => {
    const result = reviewCasePacketWithTemplate(packet({ caseType: "Bridge" }), "bridge", options());

    expect(result.reviewStatus).toBe("missing_required_info");
    expect(result.missingInfoDraft?.missingRequirementKeys).toEqual([
      "bridge_units",
      "abutment_teeth",
      "pontic_teeth"
    ]);
  });

  it("builds implant-specific missing-info draft keys", () => {
    const result = reviewCasePacketWithTemplate(packet({ caseType: "Implant Crown", tooth: null }), "implant_crown", options());

    expect(result.reviewStatus).toBe("missing_required_info");
    expect(result.missingInfoDraft?.missingRequirementKeys).toEqual([
      "implant_site",
      "implant_system",
      "implant_platform",
      "screw_retained_or_cement_retained",
      "custom_abutment_requested",
      "implant_parts_confirmed"
    ]);
  });

  it("includes waived-without-reason requirements in draft logic", () => {
    const result = reviewCasePacketWithTemplate(
      packet({
        requirementSummary: [
          { requirementKey: "scan_or_impression", status: "waived", waiverReason: null },
          { requirementKey: "bite", status: "received", waiverReason: null },
          { requirementKey: "opposing", status: "received", waiverReason: null }
        ]
      }),
      "single_crown",
      options()
    );

    expect(result.reviewStatus).toBe("missing_required_info");
    expect(result.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "missing_waiver_reason", requirementKey: "scan_or_impression" })])
    );
    expect(result.missingInfoDraft?.missingRequirementKeys).toContain("scan_or_impression");
  });

  it("fails closed for unknown templates and invalid packets", () => {
    const unknown = reviewCasePacketWithTemplate(packet(), "veneer" as never, options());
    expect(unknown.reviewStatus).toBe("invalid_packet");
    expect(unknown.issues).toEqual([{ code: "template_not_applicable", message: "Unknown CaseProof requirement template." }]);
    expect(unknown.exchangeEligible).toBe(false);
    expect(unknown.manualPacketAllowed).toBe(false);
    expect(unknown.routingExchangeEligible).toBe(false);
    expect(unknown.routingManualPacketAllowed).toBe(false);
    expect(unknown.missingInfoDraft).toBeNull();

    const invalid = reviewCasePacketWithTemplate({ packetId: "" }, "single_crown", options());
    expect(invalid.reviewStatus).toBe("invalid_packet");
    expect(invalid.issues).toEqual([{ code: "packet_invalid", message: "Case packet failed contract validation." }]);
    expect(invalid.exchangeEligible).toBe(false);
    expect(invalid.manualPacketAllowed).toBe(false);
    expect(invalid.routingExchangeEligible).toBe(false);
    expect(invalid.routingManualPacketAllowed).toBe(false);
    expect(invalid.missingInfoDraft).toBeNull();
  });

  it("fails the complete review path closed on duplicate requirement keys", () => {
    const duplicate = reviewCasePacketWithTemplate(
      packet({
        routingMode: "caseproof_lab",
        requirementSummary: [
          { requirementKey: "scan_or_impression", status: "missing", waiverReason: null },
          { requirementKey: "scan_or_impression", status: "received", waiverReason: null },
          { requirementKey: "bite", status: "received", waiverReason: null },
          { requirementKey: "opposing", status: "received", waiverReason: null }
        ]
      }),
      "single_crown",
      options({ targetLabAccountId: "synthetic-lab-account", targetLabVerifiedCaseProof: true })
    );

    expect(duplicate).toMatchObject({
      reviewStatus: "invalid_packet",
      issues: [{ code: "packet_invalid", message: "Case packet failed contract validation." }],
      missingInfoDraft: null,
      exchangeEligible: false,
      manualPacketAllowed: false,
      routingExchangeEligible: false,
      routingManualPacketAllowed: false
    });
  });

  it("keeps exchange eligibility separate from completeness for unmanaged and verified CaseProof labs", () => {
    const unmanaged = reviewCasePacketWithTemplate(packet(), "single_crown", options());
    expect(unmanaged.reviewStatus).toBe("ready_for_human_review");
    expect(unmanaged.exchangeEligible).toBe(false);

    const verifiedCaseProof = reviewCasePacketWithTemplate(
      packet({ routingMode: "caseproof_lab", targetLabId: "synthetic-caseproof-lab" }),
      "single_crown",
      options({ targetLabAccountId: "synthetic-caseproof-lab-account", targetLabVerifiedCaseProof: true })
    );
    expect(verifiedCaseProof.reviewStatus).toBe("ready_for_human_review");
    expect(verifiedCaseProof.exchangeEligible).toBe(true);
  });

  it("can be exchange eligible and still produce a missing-info draft", () => {
    const result = reviewCasePacketWithTemplate(
      packet({ routingMode: "caseproof_lab", targetLabId: "synthetic-caseproof-lab", shade: null }),
      "single_crown",
      options({ targetLabAccountId: "synthetic-caseproof-lab-account", targetLabVerifiedCaseProof: true })
    );

    expect(result.exchangeEligible).toBe(true);
    expect(result.reviewStatus).toBe("missing_required_info");
    expect(result.missingInfoDraft?.missingRequirementKeys).toContain("shade");
  });

  it("blocks mismatched account scope and keeps VA external routing conservative", () => {
    const mismatched = reviewCasePacketWithTemplate(
      packet({ sourceAccountId: "synthetic-other-office" }),
      "single_crown",
      options()
    );
    expect(mismatched.reviewStatus).toBe("blocked_by_scope");
    expect(mismatched.exchangeEligible).toBe(false);
    expect(mismatched.manualPacketAllowed).toBe(false);
    expect(mismatched.routingExchangeEligible).toBe(false);
    expect(mismatched.routingManualPacketAllowed).toBe(true);
    expect(mismatched.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: "account_scope_blocked" })]));

    const va = reviewCasePacketWithTemplate(
      packet({ sourceAccountId: "synthetic-va-clinic", routingMode: "caseproof_lab", targetLabId: "synthetic-caseproof-lab" }),
      "single_crown",
      options({
        accountScope: {
          accountId: "synthetic-va-clinic",
          accountKind: "va_clinic",
          userId: "synthetic-user",
          membershipRole: "admin"
        },
        targetLabAccountId: "synthetic-caseproof-lab-account",
        targetLabVerifiedCaseProof: true,
        ownerApprovedExternalExchange: false
      })
    );
    expect(va.exchangeEligible).toBe(false);
    expect(va.manualPacketAllowed).toBe(false);
    expect(va.routingExchangeEligible).toBe(false);
    expect(va.routingManualPacketAllowed).toBe(false);
  });

  it("keeps draft messages free of notes, OCR, attachments, image hints, and full patient details", () => {
    const result = reviewCasePacketWithTemplate(
      packet({ tooth: null, shade: null }),
      "single_crown",
      options()
    );
    const serializedDraft = JSON.stringify(result.missingInfoDraft);

    expect(result.missingInfoDraft?.messagePreview).not.toMatch(/note|ocr|attachment|image|photo|fullName|dateOfBirth|phone|email/i);
    expect(serializedDraft).not.toMatch(/ocr|attachment|imagePayload|fullName|dateOfBirth|phone|email/i);
    expect(result.missingInfoDraft?.messagePreview).toBe(
      "Staff review is required before lab review can continue. This case is missing required information: tooth number, shade."
    );
  });

  it("does not create upload behavior for recommended photo evidence", () => {
    const result = reviewCasePacketWithTemplate(packet(), "implant_crown", options());

    expect(JSON.stringify(result)).not.toMatch(/upload|base64|storageRef|imagePayload/i);
    expect(result.missingInfoDraft?.recommendedRequirementKeys ?? []).toContain("implant_tissue_photo");
  });

  it("does not share mutable human-review issue objects between results", () => {
    const first = reviewCasePacketWithTemplate(packet(), "single_crown", options());
    const second = reviewCasePacketWithTemplate(packet(), "single_crown", options());
    const firstHumanReview = first.issues.find((issue) => issue.code === "human_review_required");
    const secondHumanReview = second.issues.find((issue) => issue.code === "human_review_required");

    expect(firstHumanReview).toEqual(secondHumanReview);
    expect(firstHumanReview).not.toBe(secondHumanReview);
  });
});
