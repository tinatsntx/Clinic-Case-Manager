import { describe, expect, it } from "vitest";
import {
  evaluateCasePacketReadiness,
  resolveCaseProofTemplateKey
} from "../src/platform/casePacketReadiness";
import type { CDLCaseRecord } from "../src/types";

function cdlCase(overrides: Partial<CDLCaseRecord> = {}): CDLCaseRecord {
  return {
    id: "00000000-0000-0000-0000-000000000701",
    caseDate: "2026-07-26T14:00:00.000Z",
    direction: "Outgoing",
    status: "at-CDL",
    providerName: "Readiness Provider Sentinel",
    patientIdentifier: "READINESS, R0701",
    caseType: "Single Crown",
    priority: "routine",
    labName: "Readiness Lab Sentinel",
    doctorCaseId: "READINESS-701",
    digitalCase: true,
    deliveryMode: "readiness-delivery-sentinel",
    product: "Readiness Zirconia Sentinel",
    tooth: "19",
    shade: "A2-readiness-sentinel",
    shipDate: null,
    estimatedArrivalAtCdl: null,
    requestedReturnDate: "2026-08-03T14:00:00.000Z",
    nextWalkoverDate: null,
    sentToCdlAt: null,
    receivedFromCdlAt: null,
    completedAt: null,
    cdlLastStatusRequestSentAt: null,
    cdlFollowUpResponseSummary: "Readiness notes sentinel",
    cdlPromisedReturnDate: null,
    cdlFollowUpAfterDate: null,
    cdlFollowUpRecordedAt: null,
    needsReview: false,
    ...overrides
  };
}

describe("CaseProof packet readiness evaluator", () => {
  it("evaluates a single crown without reporting untracked evidence as missing", () => {
    const result = evaluateCasePacketReadiness(cdlCase());

    expect(result).toMatchObject({
      contractVersion: 1,
      templateKey: "single_crown",
      templateLabel: "Single Crown",
      status: "needs_confirmation",
      ready: false,
      counts: {
        required: 11,
        present: 8,
        missing: 0,
        unverified: 3,
        recommendedMissing: 0
      }
    });
    expect(result.items.find((item) => item.key === "patient_display_key")).toMatchObject({
      status: "present",
      blocking: false
    });
    // Clinic Case Manager stores no scan, bite, or photo evidence, so it cannot
    // claim these are absent from the case.
    expect(result.items.find((item) => item.key === "scan_or_impression")).toMatchObject({
      evidenceKind: "scan_or_impression_expected",
      status: "unverified",
      blocking: true
    });
    expect(result.items.find((item) => item.key === "prep_photo")).toMatchObject({
      importance: "recommended",
      status: "unverified",
      blocking: false
    });
    expect(result.items.find((item) => item.key === "stump_shade")).toMatchObject({
      importance: "conditional",
      status: "not_applicable",
      blocking: false
    });
  });

  it("blocks only on a tracked field that is genuinely empty", () => {
    const result = evaluateCasePacketReadiness(cdlCase({ shade: null }));

    expect(result).toMatchObject({
      status: "incomplete",
      ready: false,
      counts: { required: 11, present: 7, missing: 1, unverified: 3 }
    });
    expect(result.items.find((item) => item.key === "shade")).toMatchObject({
      status: "missing",
      blocking: true
    });
  });

  it("treats bridge geometry with no backing field as unverified rather than missing", () => {
    const result = evaluateCasePacketReadiness(
      cdlCase({ caseType: "Three-unit Bridge", product: "Zirconia Bridge" })
    );

    expect(result).toMatchObject({
      templateKey: "bridge",
      templateLabel: "Bridge",
      status: "needs_confirmation",
      ready: false,
      counts: {
        required: 13,
        present: 7,
        missing: 0,
        unverified: 6,
        recommendedMissing: 0
      }
    });
    for (const key of ["bridge_units", "abutment_teeth", "pontic_teeth"]) {
      expect(result.items.find((item) => item.key === key)).toMatchObject({
        status: "unverified",
        blocking: true
      });
    }
  });

  it("evaluates an implant crown with the implant site but no invented implant details", () => {
    const result = evaluateCasePacketReadiness(
      cdlCase({ caseType: "Implant Crown", product: "Implant Zirconia" })
    );

    expect(result).toMatchObject({
      templateKey: "implant_crown",
      templateLabel: "Implant Crown",
      status: "needs_confirmation",
      ready: false,
      counts: {
        required: 16,
        present: 8,
        missing: 0,
        unverified: 8,
        recommendedMissing: 0
      }
    });
    expect(result.items.find((item) => item.key === "implant_site")).toMatchObject({
      status: "present",
      blocking: false
    });
    expect(result.items.find((item) => item.key === "implant_system")).toMatchObject({
      status: "unverified",
      blocking: true
    });
    expect(result.items.find((item) => item.key === "implant_tissue_photo")).toMatchObject({
      status: "unverified",
      blocking: false
    });
  });

  it("maps removable partial metadata to the shared partial-denture template", () => {
    const result = evaluateCasePacketReadiness(
      cdlCase({ caseType: "Removable Partial Denture", product: "Cast Metal Framework" })
    );
    expect(result).toMatchObject({
      templateKey: "partial_denture",
      templateLabel: "Removable Partial Denture",
      status: "needs_confirmation",
      ready: false,
      counts: { required: 12, present: 6, missing: 0, unverified: 6 }
    });
  });

  it("returns a stable minimized unsupported state for unknown case types", () => {
    expect(evaluateCasePacketReadiness(cdlCase({ caseType: "Night Guard", product: null }))).toEqual({
      contractVersion: 1,
      caseId: "00000000-0000-0000-0000-000000000701",
      templateKey: null,
      templateLabel: "Unsupported case type",
      status: "unsupported",
      ready: false,
      counts: {
        required: 0,
        present: 0,
        missing: 0,
        unverified: 0,
        recommendedMissing: 0
      },
      items: []
    });
  });

  it("classifies from normalized case type and product metadata deterministically", () => {
    expect(resolveCaseProofTemplateKey({ caseType: "CROWN", product: null })).toBe("single_crown");
    expect(resolveCaseProofTemplateKey({ caseType: "Crown / Bridge", product: null })).toBe("bridge");
    expect(resolveCaseProofTemplateKey({ caseType: "Crown", product: "Implant-supported" })).toBe(
      "implant_crown"
    );
    expect(resolveCaseProofTemplateKey({ caseType: "Removable Partial", product: "Cast framework" })).toBe(
      "partial_denture"
    );
    expect(resolveCaseProofTemplateKey({ caseType: "Full Denture", product: "Upper and lower" })).toBe(
      "complete_denture"
    );
    expect(resolveCaseProofTemplateKey({ caseType: "Complete Partial Denture", product: null })).toBeNull();
    expect(resolveCaseProofTemplateKey({ caseType: "Veneer", product: "Porcelain" })).toBeNull();
  });

  it("classifies the canonical case-type labels the iPhone app stores", () => {
    const resolve = (caseType: string, product: string | null = null) =>
      resolveCaseProofTemplateKey({ caseType, product });

    expect(resolve("Crown", "Zirconia crown")).toBe("single_crown");
    expect(resolve("Bridge", "Three-unit bridge")).toBe("bridge");
    expect(resolve("RPD")).toBe("partial_denture");
    expect(resolve("RPD", "Partial denture")).toBe("partial_denture");
    expect(resolve("Denture")).toBe("complete_denture");
    expect(resolve("Denture", "Complete denture")).toBe("complete_denture");
    expect(resolve("Implant")).toBe("implant_crown");
    expect(resolve("Implant", "Implant crown")).toBe("implant_crown");
  });

  it("keeps ambiguous and not-yet-supported iPhone labels unsupported", () => {
    const resolve = (caseType: string, product: string | null = null) =>
      resolveCaseProofTemplateKey({ caseType, product });

    expect(resolve("Denture + RPD Combo")).toBeNull();
    expect(resolve("Denture + RPD Combo", "Complete denture over partial")).toBeNull();
    expect(resolve("Implant", "Implant overdenture")).toBeNull();
    expect(resolve("Implant", "Implant bar")).toBeNull();
    expect(resolve("Implant Denture")).toBeNull();
    for (const label of ["C/C", "Night Guard", "Flipper", "Retainer", "Model", "Unspecified"]) {
      expect(resolve(label)).toBeNull();
    }
  });

  it("matches a canonical label only as the exact case type with a neutral product", () => {
    const resolve = (caseType: string, product: string | null = null) =>
      resolveCaseProofTemplateKey({ caseType, product });

    // A service or unknown product word keeps the case unsupported.
    expect(resolve("Denture", "Reline")).toBeNull();
    expect(resolve("Denture", "Repair")).toBeNull();
    expect(resolve("Denture", "Flipper")).toBeNull();
    expect(resolve("RPD", "Repair")).toBeNull();
    expect(resolve("Implant", "All-on-4")).toBeNull();
    expect(resolve("Implant", "Custom abutment")).toBeNull();
    expect(resolve("Implant", "Surgical guide")).toBeNull();
    expect(resolve("Implant", "Dentures")).toBeNull();
    // The label must be the whole case type, not one word in it.
    expect(resolve("Immediate denture")).toBeNull();
    expect(resolve("Denture repair")).toBeNull();
    // Neutral descriptors are accepted.
    expect(resolve("Denture", "Upper and lower")).toBe("complete_denture");
    expect(resolve("RPD", "Cast metal framework")).toBe("partial_denture");
    expect(resolve("Implant", "Implant")).toBe("implant_crown");
    // "Implant" is an umbrella label, so material or retention words are not enough.
    expect(resolve("Implant", "Screw retained")).toBeNull();
    expect(resolve("Implant", "Zirconia")).toBeNull();
    expect(resolve("Implant", "Full arch")).toBeNull();
    expect(resolve("Denture", "Acrylic setup")).toBeNull();
    expect(resolve("RPD", "Full")).toBeNull();
    // Case, spacing and punctuation of the label are normalised.
    expect(resolve(" Denture ", "  ")).toBe("complete_denture");
    expect(resolve("rpd", "")).toBe("partial_denture");
    // An ambiguous complete-plus-partial product is never resolved by a label.
    expect(resolve("Denture", "Complete partial")).toBeNull();
    // A label word in the product alone is not a case type.
    expect(resolveCaseProofTemplateKey({ caseType: null as unknown as string, product: "Denture" })).toBeNull();
  });

  it("never lets a canonical label override an existing restoration rule", () => {
    const resolve = (caseType: string, product: string | null = null) =>
      resolveCaseProofTemplateKey({ caseType, product });

    expect(resolve("Crown", "Under existing denture")).toBe("single_crown");
    expect(resolve("Crown", "Survey crown for RPD")).toBe("single_crown");
    expect(resolve("Crown", "Combo pack")).toBe("single_crown");
    expect(resolve("Bridge", "Opposing denture")).toBe("bridge");
    expect(resolve("Bridge", "Combo")).toBe("bridge");
    expect(resolve("RPD", "Complete denture")).toBe("complete_denture");
    expect(resolve("Implant", "Implant bridge")).toBe("bridge");
    expect(resolve("Denture", "Partial")).toBe("partial_denture");
    expect(resolve("Implant", "Complete denture")).toBe("complete_denture");
  });
});
