import { describe, expect, it } from "vitest";
import {
  casePacketSchema,
  evaluateCasePacketExchangeEligibility,
  evaluateCasePacketCompleteness,
  isCasePacketExchangeEligible,
  validateCasePacket,
  type CasePacket
} from "../src/platform/casePacket";

function packet(overrides: Partial<CasePacket> = {}): CasePacket {
  return {
    packetId: "synthetic-packet",
    sourceAccountId: "synthetic-dental-office",
    targetLabId: "synthetic-lab",
    routingMode: "unmanaged_lab",
    patientDisplayKey: "SYNTHETIC, S0000",
    providerName: "Synthetic Provider",
    caseType: "single crown",
    product: "Synthetic Zirconia",
    tooth: "19",
    shade: "A2",
    requestedReturnDate: "2026-06-30T13:00:00.000Z",
    doctorCaseId: "SYN-0001",
    requirementSummary: [
      { requirementKey: "rx_visible", status: "received", waiverReason: null },
      { requirementKey: "shade_photo", status: "waived", waiverReason: "Synthetic waiver reason" }
    ],
    ...overrides
  };
}

describe("CaseProof case packet contract", () => {
  it("accepts a synthetic neutral case packet without file or attachment payloads", () => {
    const parsed = casePacketSchema.safeParse(packet());

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.patientDisplayKey).toBe("SYNTHETIC, S0000");
      expect((parsed.data as Record<string, unknown>).attachments).toBeUndefined();
      expect((parsed.data as Record<string, unknown>).photoBase64).toBeUndefined();
    }
  });

  it("rejects raw file, attachment, or unknown payload fields", () => {
    for (const field of ["attachments", "photoBase64", "rawOcrText", "imagePayload", "aiResponse"]) {
      expect(casePacketSchema.safeParse({ ...packet(), [field]: "excluded" }).success).toBe(false);
    }
  });

  it("reports missing required fields as structured issues", () => {
    const result = evaluateCasePacketCompleteness(
      packet({ shade: null, doctorCaseId: null }),
      ["patientDisplayKey", "providerName", "caseType", "shade", "doctorCaseId"],
      ["rx_visible"]
    );

    expect(result.ready).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "missing_required_field", field: "shade" }),
        expect.objectContaining({ code: "missing_required_field", field: "doctorCaseId" })
      ])
    );
  });

  it("reports missing required requirements as structured issues", () => {
    const result = evaluateCasePacketCompleteness(
      packet({
        requirementSummary: [
          { requirementKey: "rx_visible", status: "received", waiverReason: null },
          { requirementKey: "opposing_bite", status: "missing", waiverReason: null }
        ]
      }),
      [],
      ["rx_visible", "shade_photo", "opposing_bite"]
    );

    expect(result.ready).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "shade_photo" }),
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "opposing_bite" })
      ])
    );
  });

  it("requires waived requirements to include a reason", () => {
    const result = validateCasePacket(
      packet({ requirementSummary: [{ requirementKey: "shade_photo", status: "waived", waiverReason: null }] })
    );

    expect(result.ready).toBe(false);
    expect(result.issues).toEqual([
      {
        code: "waiver_reason_required",
        requirementKey: "shade_photo",
        message: "Waived requirements require a waiver reason."
      }
    ]);
    expect(
      casePacketSchema.safeParse(
        packet({ requirementSummary: [{ requirementKey: "shade_photo", status: "waived", waiverReason: null }] })
      ).success
    ).toBe(false);
  });

  it("fails closed on duplicate requirement keys instead of accepting last-value-wins state", () => {
    const duplicatePacket = packet({
      routingMode: "caseproof_lab",
      requirementSummary: [
        { requirementKey: "rx_visible", status: "missing", waiverReason: null },
        { requirementKey: "rx_visible", status: "received", waiverReason: null }
      ]
    });

    expect(casePacketSchema.safeParse(duplicatePacket).success).toBe(false);
    expect(validateCasePacket(duplicatePacket)).toEqual({
      ready: false,
      issues: [
        {
          code: "duplicate_requirement_key",
          requirementKey: "rx_visible",
          message: "Requirement keys must be unique within a case packet."
        }
      ]
    });
    expect(evaluateCasePacketCompleteness(duplicatePacket, [], ["rx_visible"])).toEqual({
      ready: false,
      issues: [
        {
          code: "duplicate_requirement_key",
          requirementKey: "rx_visible",
          message: "Requirement keys must be unique within a case packet."
        }
      ]
    });
    expect(
      evaluateCasePacketCompleteness(
        {
          ...duplicatePacket,
          requirementSummary: [...duplicatePacket.requirementSummary].reverse()
        },
        [],
        ["rx_visible"]
      )
    ).toEqual({
      ready: false,
      issues: [
        {
          code: "duplicate_requirement_key",
          requirementKey: "rx_visible",
          message: "Requirement keys must be unique within a case packet."
        }
      ]
    });
    expect(
      evaluateCasePacketExchangeEligibility({
        accountScope: {
          accountId: "synthetic-dental-office",
          accountKind: "doctor_office",
          userId: "synthetic-user",
          membershipRole: "operator"
        },
        packet: duplicatePacket,
        targetLab: {
          targetLabId: "synthetic-lab",
          targetLabAccountId: "synthetic-lab-account",
          routingMode: "caseproof_lab",
          caseproofEnabled: true,
          caseproofVerified: true,
          ownerApprovedExternalExchange: false
        }
      })
    ).toEqual({
      eligible: false,
      issues: [
        {
          code: "invalid_case_packet",
          message: "Case packet exchange eligibility requires valid account scope and packet."
        }
      ]
    });
    expect(
      isCasePacketExchangeEligible({
        accountScope: {
          accountId: "synthetic-dental-office",
          accountKind: "doctor_office",
          userId: "synthetic-user",
          membershipRole: "operator"
        },
        packet: duplicatePacket,
        targetLab: {
          targetLabId: "synthetic-lab",
          targetLabAccountId: "synthetic-lab-account",
          routingMode: "caseproof_lab",
          caseproofEnabled: true,
          caseproofVerified: true,
          ownerApprovedExternalExchange: false
        }
      })
    ).toBe(false);
  });

  it("allows unmanaged lab packets to exist without automatic exchange eligibility", () => {
    expect(validateCasePacket(packet()).ready).toBe(true);
    expect(
      isCasePacketExchangeEligible({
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
      })
    ).toBe(false);
  });

  it("marks CaseProof packets exchange eligible only when account scope, routing mode, and lab verification pass", () => {
    const caseproofPacket = packet({ routingMode: "caseproof_lab" });
    const accountScope = {
      accountId: "synthetic-dental-office",
      accountKind: "doctor_office" as const,
      userId: "synthetic-user",
      membershipRole: "operator" as const
    };
    const verifiedTarget = {
      targetLabId: "synthetic-lab",
      targetLabAccountId: "synthetic-lab-account",
      routingMode: "caseproof_lab" as const,
      caseproofEnabled: true,
      caseproofVerified: true,
      ownerApprovedExternalExchange: false
    };

    expect(isCasePacketExchangeEligible({ accountScope, packet: caseproofPacket, targetLab: verifiedTarget })).toBe(true);
    expect(
      evaluateCasePacketExchangeEligibility({
        accountScope: { ...accountScope, accountId: "synthetic-other-office" },
        packet: caseproofPacket,
        targetLab: verifiedTarget
      })
    ).toEqual({
      eligible: false,
      issues: [
        {
          code: "source_account_mismatch",
          message: "Case packet source account must match the active account scope."
        }
      ]
    });
    expect(
      evaluateCasePacketExchangeEligibility({
        accountScope,
        packet: caseproofPacket,
        targetLab: { ...verifiedTarget, caseproofVerified: false }
      })
    ).toEqual({
      eligible: false,
      issues: [
        {
          code: "routing_not_exchange_eligible",
          message: "Case packet routing is not eligible for automatic CaseProof exchange."
        }
      ]
    });
  });
});
