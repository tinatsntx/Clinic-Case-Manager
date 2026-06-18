import { describe, expect, it } from "vitest";
import {
  canPrepareManualPacket,
  canUseSeamlessCaseProofExchange,
  evaluateLabRouting,
  requiresExternalExchangeApproval,
  type LabRoutingRequest
} from "../src/platform/labRouting";

function request(overrides: Partial<LabRoutingRequest> = {}): LabRoutingRequest {
  return {
    sourceAccount: {
      accountId: "synthetic-doctor-office",
      accountKind: "doctor_office",
      userId: "synthetic-user",
      membershipRole: "operator"
    },
    targetLab: {
      targetLabId: "synthetic-lab",
      targetLabAccountId: null,
      routingMode: "unmanaged_lab",
      caseproofEnabled: false,
      caseproofVerified: false,
      ownerApprovedExternalExchange: false
    },
    ...overrides
  };
}

describe("CaseProof lab routing contract", () => {
  it("allows unmanaged labs to receive manual packets but not seamless exchange", () => {
    const decision = evaluateLabRouting(request());

    expect(canPrepareManualPacket(request())).toBe(true);
    expect(decision.exchangeEligible).toBe(false);
    expect(decision.issues.map((issue) => issue.code)).toContain("unmanaged_not_exchange_eligible");
  });

  it("allows CaseProof exchange only when the target lab is enabled, verified, and account-backed", () => {
    const unverified = request({
      targetLab: {
        targetLabId: "synthetic-caseproof-lab",
        targetLabAccountId: "synthetic-lab-account",
        routingMode: "caseproof_lab",
        caseproofEnabled: true,
        caseproofVerified: false,
        ownerApprovedExternalExchange: false
      }
    });
    expect(canUseSeamlessCaseProofExchange(unverified)).toBe(false);
    expect(canPrepareManualPacket(unverified)).toBe(false);
    expect(evaluateLabRouting(unverified).issues.map((issue) => issue.code)).toContain("caseproof_lab_not_verified");

    const missingLabAccount = request({
      targetLab: {
        targetLabId: "synthetic-caseproof-lab",
        targetLabAccountId: null,
        routingMode: "caseproof_lab",
        caseproofEnabled: true,
        caseproofVerified: true,
        ownerApprovedExternalExchange: false
      }
    });
    expect(canUseSeamlessCaseProofExchange(missingLabAccount)).toBe(false);
    expect(canPrepareManualPacket(missingLabAccount)).toBe(false);
    expect(evaluateLabRouting(missingLabAccount).issues.map((issue) => issue.code)).toContain("caseproof_lab_account_required");

    const verified = request({
      targetLab: {
        targetLabId: "synthetic-caseproof-lab",
        targetLabAccountId: "synthetic-lab-account",
        routingMode: "caseproof_lab",
        caseproofEnabled: true,
        caseproofVerified: true,
        ownerApprovedExternalExchange: false
      }
    });
    expect(canUseSeamlessCaseProofExchange(verified)).toBe(true);
    expect(canPrepareManualPacket(verified)).toBe(true);
  });

  it("requires explicit owner policy approval before VA external CaseProof exchange", () => {
    const vaRequest = request({
      sourceAccount: {
        accountId: "synthetic-va-clinic",
        accountKind: "va_clinic",
        userId: "synthetic-user",
        membershipRole: "admin"
      },
      targetLab: {
        targetLabId: "synthetic-caseproof-lab",
        targetLabAccountId: "synthetic-lab-account",
        routingMode: "caseproof_lab",
        caseproofEnabled: true,
        caseproofVerified: true,
        ownerApprovedExternalExchange: false
      }
    });

    expect(requiresExternalExchangeApproval(vaRequest.sourceAccount, "caseproof_lab")).toBe(true);
    expect(canUseSeamlessCaseProofExchange(vaRequest)).toBe(false);
    expect(canPrepareManualPacket(vaRequest)).toBe(false);
    expect(evaluateLabRouting(vaRequest).issues.map((issue) => issue.code)).toContain(
      "va_external_exchange_requires_approval"
    );

    expect(
      canUseSeamlessCaseProofExchange({
        ...vaRequest,
        targetLab: { ...vaRequest.targetLab, ownerApprovedExternalExchange: true }
      })
    ).toBe(true);
    expect(
      canPrepareManualPacket({
        ...vaRequest,
        targetLab: { ...vaRequest.targetLab, ownerApprovedExternalExchange: true }
      })
    ).toBe(true);
  });

  it("keeps in-house lab routing inside the source account", () => {
    const internal = request({
      targetLab: {
        targetLabId: "synthetic-in-house-lab",
        targetLabAccountId: "synthetic-doctor-office",
        routingMode: "in_house_lab",
        caseproofEnabled: false,
        caseproofVerified: false,
        ownerApprovedExternalExchange: false
      }
    });
    expect(evaluateLabRouting(internal).issues).toEqual([]);
    expect(canPrepareManualPacket(internal)).toBe(true);
    expect(canUseSeamlessCaseProofExchange(internal)).toBe(false);

    const external = request({
      targetLab: { ...internal.targetLab, targetLabAccountId: "synthetic-other-account" }
    });
    expect(evaluateLabRouting(external).issues.map((issue) => issue.code)).toContain("in_house_must_stay_internal");
  });

  it("fails closed when source account or target lab identity is missing", () => {
    expect(evaluateLabRouting({ targetLab: request().targetLab })).toEqual({
      manualPacketAllowed: false,
      exchangeEligible: false,
      issues: [{ code: "missing_source_account", message: "Routing requires a source account." }]
    });
    expect(evaluateLabRouting({ ...request(), targetLab: { ...request().targetLab, targetLabId: "" } }).issues).toEqual([
      {
        code: "missing_target_lab",
        message: "Routing requires a target lab."
      }
    ]);
  });
});
