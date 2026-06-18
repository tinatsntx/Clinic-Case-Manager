import { describe, expect, it } from "vitest";
import { buildCasePacketFromCDLCase } from "../src/platform/cdlCasePacketAdapter";
import { casePacketSchema } from "../src/platform/casePacket";
import type { AccountScope } from "../src/platform/accountIsolation";
import type { CDLCaseRecord } from "../src/types";

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 18, 13, minutes, 0)).toISOString();
}

function accountScope(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "synthetic-dental-office",
    accountKind: "doctor_office",
    userId: "synthetic-user",
    membershipRole: "operator",
    ...overrides
  };
}

function cdlCase(overrides: Partial<CDLCaseRecord> = {}): CDLCaseRecord {
  return {
    id: "00000000-0000-0000-0000-000000000401",
    caseDate: iso(0),
    direction: "Outgoing",
    status: "at-CDL",
    providerName: "Synthetic Provider",
    patientIdentifier: "SYNTHETIC, S0000",
    caseType: "Crown",
    priority: "routine",
    labName: "Synthetic Lab Display",
    doctorCaseId: "SYN-CASE-401",
    digitalCase: true,
    deliveryMode: "walk-over",
    product: "Synthetic Zirconia",
    tooth: "19",
    shade: "A2",
    shipDate: iso(5),
    estimatedArrivalAtCdl: iso(10),
    requestedReturnDate: iso(60),
    nextWalkoverDate: iso(15),
    sentToCdlAt: iso(20),
    receivedFromCdlAt: null,
    completedAt: null,
    cdlLastStatusRequestSentAt: null,
    cdlFollowUpResponseSummary: null,
    cdlPromisedReturnDate: null,
    cdlFollowUpAfterDate: null,
    cdlFollowUpRecordedAt: null,
    needsReview: false,
    ...overrides
  };
}

describe("CDL case to CaseProof packet adapter", () => {
  it("maps a complete synthetic crown case to a valid unmanaged-lab packet", () => {
    const result = buildCasePacketFromCDLCase(cdlCase(), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-unmanaged-lab",
      routingMode: "unmanaged_lab"
    });

    expect(casePacketSchema.safeParse(result.packet).success).toBe(true);
    expect(result.packet).toMatchObject({
      packetId: "cdl:00000000-0000-0000-0000-000000000401",
      sourceAccountId: "synthetic-dental-office",
      targetLabId: "synthetic-unmanaged-lab",
      routingMode: "unmanaged_lab",
      patientDisplayKey: "SYNTHETIC, S0000",
      providerName: "Synthetic Provider",
      caseType: "Crown",
      product: "Synthetic Zirconia",
      tooth: "19",
      shade: "A2",
      doctorCaseId: "SYN-CASE-401"
    });
    expect(result.sourceMetadata).toMatchObject({
      sourceRecordType: "cdlCaseLog",
      labDisplayName: "Synthetic Lab Display",
      labIdentityTrusted: false,
      digitalCase: true,
      deliveryMode: "walk-over"
    });
    expect(result.routingDecision.manualPacketAllowed).toBe(true);
    expect(result.routingDecision.issues.map((issue) => issue.code)).toContain("unmanaged_not_exchange_eligible");
    expect(result.exchangeEligible).toBe(false);
    expect(result.packetIssues).toEqual([
      {
        code: "routing_not_exchange_eligible",
        message: "Case packet routing is not eligible for automatic CaseProof exchange."
      }
    ]);
  });

  it("surfaces missing provider as a structured requirement issue", () => {
    const result = buildCasePacketFromCDLCase(cdlCase({ providerName: "   " }), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-unmanaged-lab",
      routingMode: "unmanaged_lab"
    });

    expect(result.packet.providerName).toBe("Unspecified provider");
    expect(result.packetIssues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "missing_required_requirement", requirementKey: "provider" })])
    );
  });

  it("surfaces missing case type and product as a structured issue", () => {
    const result = buildCasePacketFromCDLCase(cdlCase({ caseType: " ", product: null }), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-unmanaged-lab",
      routingMode: "unmanaged_lab"
    });

    expect(result.packet.caseType).toBe("unspecified_case_type");
    expect(result.packetIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "case_type_or_product" })
      ])
    );
  });

  it("surfaces missing requested return date as a structured issue", () => {
    const result = buildCasePacketFromCDLCase(cdlCase({ requestedReturnDate: null }), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-unmanaged-lab",
      routingMode: "unmanaged_lab"
    });

    expect(result.packet.requestedReturnDate).toBeNull();
    expect(result.packetIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "missing_required_requirement", requirementKey: "requested_return_date" })
      ])
    );
  });

  it("does not treat CDL labName as trusted CaseProof identity", () => {
    const result = buildCasePacketFromCDLCase(cdlCase({ labName: "Synthetic CaseProof Lab Name" }), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-target-lab",
      routingMode: "caseproof_lab",
      targetLabAccountId: "synthetic-target-lab-account",
      targetLabVerifiedCaseProof: false
    });

    expect(result.sourceMetadata.labDisplayName).toBe("Synthetic CaseProof Lab Name");
    expect(result.sourceMetadata.labIdentityTrusted).toBe(false);
    expect(result.packet.targetLabId).toBe("synthetic-target-lab");
    expect(result.exchangeEligible).toBe(false);
  });

  it("marks CaseProof packets exchange eligible only when routing, verification, and account scope pass", () => {
    const unverified = buildCasePacketFromCDLCase(cdlCase(), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-caseproof-lab",
      targetLabAccountId: "synthetic-caseproof-lab-account",
      routingMode: "caseproof_lab",
      targetLabVerifiedCaseProof: false
    });
    expect(unverified.exchangeEligible).toBe(false);
    expect(unverified.routingDecision.manualPacketAllowed).toBe(false);

    const verified = buildCasePacketFromCDLCase(cdlCase(), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-caseproof-lab",
      targetLabAccountId: "synthetic-caseproof-lab-account",
      routingMode: "caseproof_lab",
      targetLabVerifiedCaseProof: true
    });
    expect(verified.exchangeEligible).toBe(true);
    expect(verified.routingDecision.manualPacketAllowed).toBe(true);
  });

  it("does not silently turn VA source accounts into normal commercial routing", () => {
    const result = buildCasePacketFromCDLCase(cdlCase(), {
      sourceAccountScope: accountScope({ accountId: "synthetic-va-clinic", accountKind: "va_clinic" }),
      targetLabId: "synthetic-caseproof-lab",
      targetLabAccountId: "synthetic-caseproof-lab-account",
      routingMode: "caseproof_lab",
      targetLabVerifiedCaseProof: true,
      ownerApprovedExternalExchange: false
    });

    expect(result.packet.sourceAccountId).toBe("synthetic-va-clinic");
    expect(result.exchangeEligible).toBe(false);
    expect(result.routingDecision.issues.map((issue) => issue.code)).toContain("va_external_exchange_requires_approval");
  });

  it("carries needsReview forward as adapter review metadata", () => {
    const result = buildCasePacketFromCDLCase(cdlCase({ needsReview: true }), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-unmanaged-lab",
      routingMode: "unmanaged_lab"
    });

    expect(result.sourceMetadata.needsReview).toBe(true);
    expect(result.reviewSignals).toEqual([
      {
        code: "source_needs_review",
        message: "Source CDL case was already marked as needing review."
      }
    ]);
  });

  it("does not include notes, OCR text, payloads, images, attachments, or patient expansion fields", () => {
    const result = buildCasePacketFromCDLCase(cdlCase(), {
      sourceAccountScope: accountScope(),
      targetLabId: "synthetic-unmanaged-lab",
      routingMode: "unmanaged_lab"
    });
    const serialized = JSON.stringify(result);

    expect(serialized).not.toMatch(/note|ocr|payload|image|attachment|fullName|dateOfBirth|phone|email/i);
    expect((result.packet as Record<string, unknown>).attachments).toBeUndefined();
    expect((result.packet as Record<string, unknown>).rawOcrText).toBeUndefined();
    expect((result.packet as Record<string, unknown>).patientFullName).toBeUndefined();
  });
});
