import { describe, expect, it } from "vitest";
import {
  evaluateTemplateRequirements,
  getRequirementTemplate,
  listRequirementTemplates,
  requirementsForTemplate,
  type CaseProofTemplateKey
} from "../src/platform/caseRequirementTemplates";
import { evaluateCasePacketExchangeEligibility, type CasePacket } from "../src/platform/casePacket";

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
    doctorCaseId: "SYN-REQ-001",
    requirementSummary: [
      { requirementKey: "scan_or_impression", status: "received", waiverReason: null },
      { requirementKey: "bite", status: "received", waiverReason: null },
      { requirementKey: "opposing", status: "received", waiverReason: null }
    ],
    ...overrides
  };
}

describe("CaseProof requirement templates", () => {
  it("lists the supported CaseProof Dental templates with stable keys", () => {
    expect(listRequirementTemplates().map((template) => template.templateKey)).toEqual([
      "single_crown",
      "bridge",
      "implant_crown",
      "partial_denture",
      "complete_denture"
    ]);
  });

  it("keeps template keys and per-template requirement keys unique", () => {
    const templates = listRequirementTemplates();
    expect(new Set(templates.map((template) => template.templateKey)).size).toBe(templates.length);

    for (const template of templates) {
      const keys = template.requirements.map((requirement) => requirement.key);
      expect(new Set(keys).size, `${template.templateKey} should not repeat requirement keys`).toBe(keys.length);
    }
  });

  it("passes a complete synthetic single crown baseline", () => {
    const result = evaluateTemplateRequirements("single_crown", packet());

    expect(result.ready).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("reports missing tooth, shade, and requested return for single crown", () => {
    const result = evaluateTemplateRequirements(
      "single_crown",
      packet({ tooth: null, shade: null, requestedReturnDate: null })
    );

    expect(result.ready).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "tooth_number" }),
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "shade" }),
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "requested_return_date" })
      ])
    );
  });

  it("reports missing bridge units, abutment teeth, and pontic teeth", () => {
    const result = evaluateTemplateRequirements("bridge", packet({ caseType: "Bridge" }));

    expect(result.ready).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "bridge_units" }),
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "abutment_teeth" }),
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "pontic_teeth" })
      ])
    );

    const complete = evaluateTemplateRequirements(
      "bridge",
      packet({
        caseType: "Bridge",
        requirementSummary: [
          { requirementKey: "scan_or_impression", status: "received", waiverReason: null },
          { requirementKey: "bite", status: "received", waiverReason: null },
          { requirementKey: "opposing", status: "received", waiverReason: null },
          { requirementKey: "bridge_units", status: "received", waiverReason: null },
          { requirementKey: "abutment_teeth", status: "received", waiverReason: null },
          { requirementKey: "pontic_teeth", status: "received", waiverReason: null }
        ]
      })
    );
    expect(complete.ready).toBe(true);
  });

  it("reports missing implant site, system, platform, retention, custom abutment, and part confirmation", () => {
    const result = evaluateTemplateRequirements("implant_crown", packet({ caseType: "Implant Crown", tooth: null }));

    expect(result.ready).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ requirementKey: "implant_site" }),
        expect.objectContaining({ requirementKey: "implant_system" }),
        expect.objectContaining({ requirementKey: "implant_platform" }),
        expect.objectContaining({ requirementKey: "screw_retained_or_cement_retained" }),
        expect.objectContaining({ requirementKey: "custom_abutment_requested" }),
        expect.objectContaining({ requirementKey: "implant_parts_confirmed" })
      ])
    );
  });

  it("requires a working record, opposing, bite, design, arch, and Rx consistency for partial dentures", () => {
    const incomplete = evaluateTemplateRequirements(
      "partial_denture",
      packet({ caseType: "Removable Partial Denture", tooth: null })
    );
    expect(incomplete.ready).toBe(false);
    expect(incomplete.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ requirementKey: "prescribed_arch" }),
      expect.objectContaining({ requirementKey: "working_model_or_impression" }),
      expect.objectContaining({ requirementKey: "partial_design" }),
      expect.objectContaining({ requirementKey: "rx_consistency" })
    ]));

    const complete = evaluateTemplateRequirements("partial_denture", packet({
      caseType: "Removable Partial Denture",
      tooth: null,
      requirementSummary: [
        { requirementKey: "prescribed_arch", status: "received", waiverReason: null },
        { requirementKey: "working_model_or_impression", status: "received", waiverReason: null },
        { requirementKey: "opposing", status: "received", waiverReason: null },
        { requirementKey: "bite", status: "received", waiverReason: null },
        { requirementKey: "partial_design", status: "received", waiverReason: null },
        { requirementKey: "rx_consistency", status: "received", waiverReason: null }
      ]
    }));
    expect(complete.ready).toBe(true);
  });

  it("requires complete-denture setup and jaw-relation evidence", () => {
    const incomplete = evaluateTemplateRequirements("complete_denture", packet({
      caseType: "Complete Denture",
      product: "Upper and lower complete dentures",
      tooth: null,
      requirementSummary: [
        { requirementKey: "opposing", status: "received", waiverReason: null }
      ]
    }));
    expect(incomplete.ready).toBe(false);
    expect(incomplete.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ requirementKey: "prescribed_arch" }),
      expect.objectContaining({ requirementKey: "working_model_or_impression" }),
      expect.objectContaining({ requirementKey: "bite" }),
      expect.objectContaining({ requirementKey: "complete_design" })
    ]));

    const complete = evaluateTemplateRequirements("complete_denture", packet({
      caseType: "Complete Denture",
      product: "Upper and lower complete dentures",
      tooth: null,
      requirementSummary: [
        { requirementKey: "prescribed_arch", status: "received", waiverReason: null },
        { requirementKey: "working_model_or_impression", status: "received", waiverReason: null },
        { requirementKey: "opposing", status: "received", waiverReason: null },
        { requirementKey: "bite", status: "received", waiverReason: null },
        { requirementKey: "complete_design", status: "received", waiverReason: null },
        { requirementKey: "rx_consistency", status: "received", waiverReason: null }
      ]
    }));
    expect(complete.ready).toBe(true);
  });

  it("defines photo and scan requirements as evidence expectations only", () => {
    const singleCrown = getRequirementTemplate("single_crown");
    const implantCrown = getRequirementTemplate("implant_crown");
    const prepPhoto = singleCrown.requirements.find((requirement) => requirement.key === "prep_photo");
    const scan = singleCrown.requirements.find((requirement) => requirement.key === "scan_or_impression");
    const implantTissuePhoto = implantCrown.requirements.find((requirement) => requirement.key === "implant_tissue_photo");

    expect(prepPhoto).toMatchObject({ evidenceKind: "photo_expected", importance: "recommended" });
    expect(scan).toMatchObject({ evidenceKind: "scan_or_impression_expected", importance: "required" });
    expect(implantTissuePhoto).toMatchObject({ evidenceKind: "photo_expected", importance: "recommended" });
    expect(JSON.stringify(singleCrown)).not.toMatch(/upload|base64|storageRef|imagePayload/i);
    expect(JSON.stringify(implantCrown)).not.toMatch(/upload|base64|storageRef|imagePayload/i);
  });

  it("requires waiver reasons for waived requirements", () => {
    const result = evaluateTemplateRequirements(
      "single_crown",
      packet({
        requirementSummary: [
          { requirementKey: "scan_or_impression", status: "waived", waiverReason: null },
          { requirementKey: "bite", status: "received", waiverReason: null },
          { requirementKey: "opposing", status: "received", waiverReason: null }
        ]
      })
    );

    expect(result.ready).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "waiver_reason_required", requirementKey: "scan_or_impression" })
      ])
    );
  });

  it("fails closed for unknown template keys", () => {
    expect(() => getRequirementTemplate("veneer" as CaseProofTemplateKey)).toThrow(/Unknown CaseProof template key/u);
    expect(() => requirementsForTemplate("veneer" as CaseProofTemplateKey)).toThrow(/Unknown CaseProof template key/u);
  });

  it("does not make exchange eligibility depend on template existence alone", () => {
    const evaluation = evaluateTemplateRequirements("single_crown", packet());
    expect(evaluation.ready).toBe(true);

    const exchange = evaluateCasePacketExchangeEligibility({
      accountScope: {
        accountId: "synthetic-dental-office",
        accountKind: "doctor_office",
        userId: "synthetic-user",
        membershipRole: "operator"
      },
      packet: packet(),
      targetLab: {
        targetLabId: "synthetic-lab",
        targetLabAccountId: null,
        routingMode: "unmanaged_lab",
        caseproofEnabled: false,
        caseproofVerified: false,
        ownerApprovedExternalExchange: false
      }
    });

    expect(exchange.eligible).toBe(false);
  });

  it("does not weaken VA/commercial account safety", () => {
    const exchange = evaluateCasePacketExchangeEligibility({
      accountScope: {
        accountId: "synthetic-va-clinic",
        accountKind: "va_clinic",
        userId: "synthetic-user",
        membershipRole: "admin"
      },
      packet: packet({ sourceAccountId: "synthetic-va-clinic", routingMode: "caseproof_lab" }),
      targetLab: {
        targetLabId: "synthetic-lab",
        targetLabAccountId: "synthetic-lab-account",
        routingMode: "caseproof_lab",
        caseproofEnabled: true,
        caseproofVerified: true,
        ownerApprovedExternalExchange: false
      }
    });

    expect(exchange.eligible).toBe(false);
    expect(evaluateTemplateRequirements("single_crown", packet()).ready).toBe(true);
  });
});
