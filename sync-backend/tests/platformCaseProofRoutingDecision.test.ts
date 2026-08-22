import { describe, expect, it } from "vitest";
import {
  caseProofRoutingDecisionStatusSchema,
  caseProofRoutingReasonCodeSchema,
  decideCaseProofRouting
} from "../src/platform/caseProofRoutingDecision";
import type { AccountScope } from "../src/platform/accountIsolation";
import type { CasePacket } from "../src/platform/casePacket";
import type { LabDirectoryEntry } from "../src/platform/labDirectory";
import { mapLabDirectoryRowToEntry } from "../src/platform/labDirectoryPersistenceContract";
import {
  buildSyntheticInHouseLabRow,
  buildSyntheticUnmanagedLabRow,
  buildSyntheticVerifiedCaseProofLabRow
} from "./helpers/caseproofLabDirectoryFixtures";

const defaultAccountId = "synthetic-dental-office";
const defaultLabId = "synthetic-lab";

function account(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: defaultAccountId,
    accountKind: "doctor_office",
    userId: "synthetic-user",
    membershipRole: "operator",
    ...overrides
  };
}

function lab(overrides: Partial<LabDirectoryEntry> = {}): LabDirectoryEntry {
  const base = labEntryBaseFor(overrides);
  return {
    ...base,
    synthetic: false,
    ...overrides
  };
}

function labEntryBaseFor(overrides: Partial<LabDirectoryEntry>): LabDirectoryEntry {
  const labId = overrides.labId ?? defaultLabId;
  const createdByAccountId = overrides.createdByAccountId ?? defaultAccountId;

  if (overrides.entryKind === "caseproof_lab") {
    return entryFromSyntheticRow(
      buildSyntheticVerifiedCaseProofLabRow({
        id: labId,
        created_by_account_id: createdByAccountId,
        linked_caseproof_account_id: overrides.linkedCaseProofAccountId ?? "synthetic-caseproof-lab-account"
      })
    );
  }

  if (overrides.entryKind === "in_house_lab") {
    return entryFromSyntheticRow(
      buildSyntheticInHouseLabRow({
        id: labId,
        created_by_account_id: createdByAccountId,
        owning_account_id: overrides.owningAccountId ?? createdByAccountId
      })
    );
  }

  return entryFromSyntheticRow(
    buildSyntheticUnmanagedLabRow({
      id: labId,
      created_by_account_id: createdByAccountId,
      display_name: "Synthetic Lab"
    })
  );
}

function entryFromSyntheticRow(row: unknown): LabDirectoryEntry {
  const result = mapLabDirectoryRowToEntry(row);
  if (!result.ok) {
    throw new Error("Expected synthetic lab-directory row to map to a valid routing entry.");
  }
  return result.value;
}

function packet(overrides: Partial<CasePacket> = {}): CasePacket {
  return {
    packetId: "synthetic-packet",
    sourceAccountId: defaultAccountId,
    targetLabId: defaultLabId,
    routingMode: "unmanaged_lab",
    patientDisplayKey: "SYNTHETIC, S0000",
    providerName: "Synthetic Provider",
    caseType: "Crown",
    product: "Synthetic Zirconia",
    tooth: "19",
    shade: "A2",
    requestedReturnDate: "2026-06-30T13:00:00.000Z",
    doctorCaseId: "SYN-DECISION-001",
    requirementSummary: [
      { requirementKey: "scan_or_impression", status: "received", waiverReason: null },
      { requirementKey: "bite", status: "received", waiverReason: null },
      { requirementKey: "opposing", status: "received", waiverReason: null }
    ],
    ...overrides
  };
}

function decide(overrides: {
  accountScope?: unknown;
  labDirectoryEntry?: unknown;
  casePacket?: unknown;
  templateKey?: "single_crown" | "bridge" | "implant_crown" | "partial_denture";
  ownerApprovedExternalExchange?: boolean;
} = {}) {
  return decideCaseProofRouting({
    accountScope: Object.prototype.hasOwnProperty.call(overrides, "accountScope") ? overrides.accountScope : account(),
    labDirectoryEntry: Object.prototype.hasOwnProperty.call(overrides, "labDirectoryEntry")
      ? overrides.labDirectoryEntry
      : lab(),
    casePacket: Object.prototype.hasOwnProperty.call(overrides, "casePacket") ? overrides.casePacket : packet(),
    templateKey: Object.prototype.hasOwnProperty.call(overrides, "templateKey") ? overrides.templateKey : "single_crown",
    ownerApprovedExternalExchange: overrides.ownerApprovedExternalExchange
  });
}

const allowedDecisionKeys = [
  "decisionId",
  "packetId",
  "sourceAccountId",
  "targetLabId",
  "decisionStatus",
  "routingMode",
  "manualPacketAllowed",
  "seamlessExchangeEligible",
  "missingInfoDraftAvailable",
  "humanReviewRequired",
  "autonomousSendAllowed",
  "productionApprovalAllowed",
  "reasonCodes"
].sort();

function expectRuntimeNeutralDecision(decision: ReturnType<typeof decideCaseProofRouting>): void {
  expect(Object.keys(decision).sort()).toEqual(allowedDecisionKeys);
  expect(Object.values(decision).some((value) => typeof value === "function")).toBe(false);
  expect(decision.humanReviewRequired).toBe(true);
  expect(decision.autonomousSendAllowed).toBe(false);
  expect(decision.productionApprovalAllowed).toBe(false);
  expect(JSON.stringify(decision)).not.toMatch(/endpoint|controller|server|database|migration|auth|email|sms|upload|storage|image|ocr|model|secret|token/i);
}

describe("CaseProof routing decision contract", () => {
  it("keeps decision statuses and reason codes stable", () => {
    expect(caseProofRoutingDecisionStatusSchema.options).toEqual([
      "blocked",
      "manual_packet_only",
      "draft_missing_info",
      "seamless_exchange_candidate",
      "in_house_internal",
      "human_review_required"
    ]);
    expect(caseProofRoutingReasonCodeSchema.options).toEqual([
      "invalid_account_scope",
      "invalid_lab_directory_entry",
      "invalid_case_packet",
      "invalid_template",
      "account_scope_blocked",
      "va_external_exchange_not_approved",
      "lab_not_connected",
      "lab_not_verified_caseproof",
      "unmanaged_lab_manual_only",
      "in_house_lab_internal_only",
      "packet_missing_required_info",
      "missing_info_draft_available",
      "packet_ready_for_human_review",
      "seamless_exchange_candidate",
      "human_review_required",
      "autonomous_send_forbidden",
      "production_approval_forbidden"
    ]);
  });

  it("returns manual packet only for a complete unmanaged lab packet", () => {
    const decision = decide();

    expect(decision).toMatchObject({
      decisionStatus: "manual_packet_only",
      routingMode: "unmanaged_lab",
      manualPacketAllowed: true,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      humanReviewRequired: true,
      autonomousSendAllowed: false,
      productionApprovalAllowed: false
    });
    expect(decision.reasonCodes).toEqual([
      "unmanaged_lab_manual_only",
      "packet_ready_for_human_review",
      "human_review_required",
      "autonomous_send_forbidden",
      "production_approval_forbidden"
    ]);
  });

  it("returns draft missing info before seamless exchange when required information is missing", () => {
    const caseProofLab = lab({
      labId: "synthetic-caseproof-lab",
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
    });
    const incompletePacket = packet({
      targetLabId: "synthetic-caseproof-lab",
      routingMode: "caseproof_lab",
      shade: null
    });

    const decision = decide({
      labDirectoryEntry: caseProofLab,
      casePacket: incompletePacket
    });

    expect(decision.decisionStatus).toBe("draft_missing_info");
    expect(decision.manualPacketAllowed).toBe(true);
    expect(decision.seamlessExchangeEligible).toBe(false);
    expect(decision.missingInfoDraftAvailable).toBe(true);
    expect(decision.reasonCodes).toEqual(
      expect.arrayContaining(["packet_missing_required_info", "missing_info_draft_available"])
    );
  });

  it("returns seamless exchange candidate only for complete verified CaseProof lab packets", () => {
    const caseProofLab = lab({
      labId: "synthetic-caseproof-lab",
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
    });
    const completePacket = packet({
      targetLabId: "synthetic-caseproof-lab",
      routingMode: "caseproof_lab"
    });

    const decision = decide({
      labDirectoryEntry: caseProofLab,
      casePacket: completePacket
    });

    expect(decision.decisionStatus).toBe("seamless_exchange_candidate");
    expect(decision.manualPacketAllowed).toBe(true);
    expect(decision.seamlessExchangeEligible).toBe(true);
    expect(decision.missingInfoDraftAvailable).toBe(false);
    expect(decision.reasonCodes).toEqual(
      expect.arrayContaining([
        "packet_ready_for_human_review",
        "seamless_exchange_candidate",
        "human_review_required",
        "autonomous_send_forbidden",
        "production_approval_forbidden"
      ])
    );
  });

  it("returns in-house internal and never external exchange for in-house labs", () => {
    const inHouseLab = lab({
      labId: "synthetic-in-house-lab",
      entryKind: "in_house_lab",
      connectionStatus: "active",
      owningAccountId: "synthetic-dental-office"
    });
    const inHousePacket = packet({
      targetLabId: "synthetic-in-house-lab",
      routingMode: "in_house_lab"
    });

    const decision = decide({ labDirectoryEntry: inHouseLab, casePacket: inHousePacket });

    expect(decision.decisionStatus).toBe("in_house_internal");
    expect(decision.manualPacketAllowed).toBe(true);
    expect(decision.seamlessExchangeEligible).toBe(false);
    expect(decision.reasonCodes).toEqual(
      expect.arrayContaining(["in_house_lab_internal_only", "packet_ready_for_human_review"])
    );
  });

  it("keeps incomplete in-house packets internal while surfacing a missing-info draft", () => {
    const inHouseLab = lab({
      labId: "synthetic-in-house-lab",
      entryKind: "in_house_lab",
      connectionStatus: "active",
      owningAccountId: "synthetic-dental-office"
    });
    const incompleteInHousePacket = packet({
      targetLabId: "synthetic-in-house-lab",
      routingMode: "in_house_lab",
      shade: null
    });

    const decision = decide({ labDirectoryEntry: inHouseLab, casePacket: incompleteInHousePacket });

    expect(decision.decisionStatus).toBe("in_house_internal");
    expect(decision.manualPacketAllowed).toBe(true);
    expect(decision.seamlessExchangeEligible).toBe(false);
    expect(decision.missingInfoDraftAvailable).toBe(true);
    expect(decision.reasonCodes).toEqual(
      expect.arrayContaining([
        "in_house_lab_internal_only",
        "packet_missing_required_info",
        "missing_info_draft_available"
      ])
    );
  });

  it("fails closed for invalid account, lab, packet, and template inputs", () => {
    expect(decide({ accountScope: { accountId: "" } }).decisionStatus).toBe("blocked");
    expect(decide({ accountScope: { accountId: "" } }).reasonCodes).toContain("invalid_account_scope");
    expect(decide({ accountScope: null }).reasonCodes).toContain("invalid_account_scope");
    expect(decide({ accountScope: undefined }).reasonCodes).toContain("invalid_account_scope");
    expect(decide({ accountScope: "synthetic-account" }).reasonCodes).toContain("invalid_account_scope");

    expect(decide({ labDirectoryEntry: { labId: "" } }).decisionStatus).toBe("blocked");
    expect(decide({ labDirectoryEntry: { labId: "" } }).reasonCodes).toContain("invalid_lab_directory_entry");
    expect(decide({ labDirectoryEntry: null }).reasonCodes).toContain("invalid_lab_directory_entry");
    expect(decide({ labDirectoryEntry: undefined }).reasonCodes).toContain("invalid_lab_directory_entry");
    expect(decide({ labDirectoryEntry: "synthetic-lab" }).reasonCodes).toContain("invalid_lab_directory_entry");

    expect(decide({ casePacket: { packetId: "" } }).decisionStatus).toBe("blocked");
    expect(decide({ casePacket: { packetId: "" } }).reasonCodes).toContain("invalid_case_packet");
    expect(decide({ casePacket: null }).reasonCodes).toContain("invalid_case_packet");
    expect(decide({ casePacket: undefined }).reasonCodes).toContain("invalid_case_packet");
    expect(decide({ casePacket: "synthetic-packet" }).reasonCodes).toContain("invalid_case_packet");

    const badTemplate = decide({ templateKey: "veneer" as never });
    expect(badTemplate.decisionStatus).toBe("blocked");
    expect(badTemplate.reasonCodes).toContain("invalid_template");
    expect(
      decideCaseProofRouting({
        accountScope: account(),
        labDirectoryEntry: lab(),
        casePacket: packet(),
        templateKey: "bad template" as never
      }).decisionId
    ).toBe("decision:synthetic-packet:synthetic-lab:invalid_template");

    const badOwnerApproval = decideCaseProofRouting({
      accountScope: account(),
      labDirectoryEntry: lab({
        labId: "synthetic-caseproof-lab",
        entryKind: "caseproof_lab",
        connectionStatus: "active",
        caseProofVerificationStatus: "verified",
        linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
      }),
      casePacket: packet({ targetLabId: "synthetic-caseproof-lab", routingMode: "caseproof_lab" }),
      templateKey: "single_crown",
      ownerApprovedExternalExchange: "true" as never
    });
    expect(badOwnerApproval.decisionStatus).toBe("seamless_exchange_candidate");
  });

  it("falls back to generated deterministic IDs for malformed caller decision IDs", () => {
    const decision = decideCaseProofRouting({
      accountScope: account(),
      labDirectoryEntry: lab(),
      casePacket: packet(),
      templateKey: "single_crown",
      decisionId: "bad id with spaces"
    });

    expect(decision.decisionId).toBe("decision:synthetic-packet:synthetic-lab:single_crown");
  });

  it("blocks account scope and packet or lab identity mismatches before routing decisions", () => {
    const mismatchedPacketAccount = decide({
      casePacket: packet({ sourceAccountId: "synthetic-other-office" })
    });
    expect(mismatchedPacketAccount.decisionStatus).toBe("blocked");
    expect(mismatchedPacketAccount.reasonCodes).toContain("account_scope_blocked");

    const mismatchedLab = decide({
      casePacket: packet({ targetLabId: "synthetic-other-lab" })
    });
    expect(mismatchedLab.decisionStatus).toBe("blocked");
    expect(mismatchedLab.reasonCodes).toContain("invalid_case_packet");

    const mismatchedMode = decide({
      casePacket: packet({ routingMode: "caseproof_lab" })
    });
    expect(mismatchedMode.decisionStatus).toBe("blocked");
    expect(mismatchedMode.reasonCodes).toContain("invalid_case_packet");
  });

  it("blocks unverified, inactive, VA-unapproved, synthetic, and foreign-created exchange paths", () => {
    const pendingLab = lab({
      labId: "synthetic-caseproof-lab",
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "pending",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
    });
    const caseProofPacket = packet({ targetLabId: "synthetic-caseproof-lab", routingMode: "caseproof_lab" });
    expect(decide({ labDirectoryEntry: pendingLab, casePacket: caseProofPacket }).reasonCodes).toContain(
      "lab_not_verified_caseproof"
    );

    const blockedLab = { ...pendingLab, caseProofVerificationStatus: "verified" as const, connectionStatus: "blocked" as const };
    expect(decide({ labDirectoryEntry: blockedLab, casePacket: caseProofPacket }).reasonCodes).toContain("lab_not_connected");

    const vaAccount = account({ accountId: "synthetic-va-clinic", accountKind: "va_clinic", membershipRole: "admin" });
    const vaLab = { ...blockedLab, connectionStatus: "active" as const, createdByAccountId: "synthetic-va-clinic" };
    const vaPacket = { ...caseProofPacket, sourceAccountId: "synthetic-va-clinic" };
    expect(decide({ accountScope: vaAccount, labDirectoryEntry: vaLab, casePacket: vaPacket }).reasonCodes).toContain(
      "va_external_exchange_not_approved"
    );

    const approvedVaDecision = decide({
      accountScope: vaAccount,
      labDirectoryEntry: vaLab,
      casePacket: vaPacket,
      ownerApprovedExternalExchange: true
    });
    expect(approvedVaDecision.decisionStatus).toBe("seamless_exchange_candidate");
    expect(approvedVaDecision.seamlessExchangeEligible).toBe(true);
    expect(approvedVaDecision.reasonCodes).not.toContain("va_external_exchange_not_approved");

    const syntheticLab = { ...blockedLab, connectionStatus: "active" as const, synthetic: true };
    expect(decide({ labDirectoryEntry: syntheticLab, casePacket: caseProofPacket }).reasonCodes).toContain("account_scope_blocked");

    const foreignLab = { ...blockedLab, connectionStatus: "active" as const, createdByAccountId: "synthetic-other-office" };
    expect(decide({ labDirectoryEntry: foreignLab, casePacket: caseProofPacket }).reasonCodes).toContain("account_scope_blocked");
  });

  it("blocks in-house entries whose owning account does not match the source account", () => {
    const inHouseLab = lab({
      labId: "synthetic-in-house-lab",
      entryKind: "in_house_lab",
      connectionStatus: "active",
      owningAccountId: "synthetic-other-office"
    });
    const inHousePacket = packet({
      targetLabId: "synthetic-in-house-lab",
      routingMode: "in_house_lab"
    });
    const decision = decide({ labDirectoryEntry: inHouseLab, casePacket: inHousePacket });

    expect(decision.decisionStatus).toBe("blocked");
    expect(decision.manualPacketAllowed).toBe(false);
    expect(decision.seamlessExchangeEligible).toBe(false);
    expect(decision.reasonCodes).toEqual(expect.arrayContaining(["account_scope_blocked"]));
    expect(decision.reasonCodes).not.toContain("in_house_lab_internal_only");
  });

  it("blocks demo accounts from using non-synthetic production-style directory entries", () => {
    const demoAccount = account({
      accountId: "synthetic-demo-account",
      accountKind: "demo"
    });
    const productionLab = lab({
      labId: "synthetic-caseproof-lab",
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account",
      createdByAccountId: "synthetic-demo-account",
      synthetic: false
    });
    const demoPacket = packet({
      sourceAccountId: "synthetic-demo-account",
      targetLabId: "synthetic-caseproof-lab",
      routingMode: "caseproof_lab"
    });

    const decision = decide({
      accountScope: demoAccount,
      labDirectoryEntry: productionLab,
      casePacket: demoPacket
    });

    expect(decision.decisionStatus).toBe("blocked");
    expect(decision.manualPacketAllowed).toBe(false);
    expect(decision.seamlessExchangeEligible).toBe(false);
    expect(decision.reasonCodes).toContain("account_scope_blocked");
  });

  it("keeps known advisory directory issues non-blocking", () => {
    const driftedLab = lab({
      labId: "synthetic-drift-lab",
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
    });
    const driftedDecision = decideCaseProofRouting({
      accountScope: account(),
      labDirectoryEntry: driftedLab,
      casePacket: packet({ targetLabId: "synthetic-drift-lab", routingMode: "caseproof_lab" }),
      templateKey: "single_crown",
      ownerApprovedExternalExchange: true
    });

    expect(driftedDecision.decisionStatus).toBe("seamless_exchange_candidate");
    expect(driftedDecision.reasonCodes).not.toContain("account_scope_blocked");
  });

  it("returns human review required for unmanaged labs with pending invites", () => {
    const pendingInviteLab = lab({ connectionStatus: "pending_invite" });
    const decision = decide({ labDirectoryEntry: pendingInviteLab });

    expect(decision.decisionStatus).toBe("human_review_required");
    expect(decision.manualPacketAllowed).toBe(false);
    expect(decision.seamlessExchangeEligible).toBe(false);
    expectRuntimeNeutralDecision(decision);
  });

  it("keeps unmanaged pending-invite cases in human review even when information is missing", () => {
    const pendingInviteLab = lab({ connectionStatus: "pending_invite" });
    const incompletePacket = packet({ shade: null });
    const decision = decide({ labDirectoryEntry: pendingInviteLab, casePacket: incompletePacket });

    expect(decision.decisionStatus).toBe("human_review_required");
    expect(decision.manualPacketAllowed).toBe(false);
    expect(decision.missingInfoDraftAvailable).toBe(true);
    expect(decision.reasonCodes).toEqual(
      expect.arrayContaining(["packet_missing_required_info", "missing_info_draft_available"])
    );
  });

  it("keeps approval and sending forbidden across every decision branch", () => {
    const decisions = [
      decide(),
      decide({
        labDirectoryEntry: lab({
          labId: "synthetic-caseproof-lab",
          entryKind: "caseproof_lab",
          connectionStatus: "active",
          caseProofVerificationStatus: "verified",
          linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
        }),
        casePacket: packet({ targetLabId: "synthetic-caseproof-lab", routingMode: "caseproof_lab" })
      }),
      decide({ casePacket: { packetId: "" } })
    ];

    for (const decision of decisions) {
      expectRuntimeNeutralDecision(decision);
      expect(decision.reasonCodes).toEqual(
        expect.arrayContaining([
          "human_review_required",
          "autonomous_send_forbidden",
          "production_approval_forbidden"
        ])
      );
    }
  });

  it("returns deterministic copied decisions with stable reason-code order", () => {
    const input = {
      accountScope: account(),
      labDirectoryEntry: lab({
        labId: "synthetic-caseproof-lab",
        entryKind: "caseproof_lab",
        connectionStatus: "active",
        caseProofVerificationStatus: "verified",
        linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
      }),
      casePacket: packet({ targetLabId: "synthetic-caseproof-lab", routingMode: "caseproof_lab" }),
      templateKey: "single_crown" as const
    };
    const first = decideCaseProofRouting(input);
    const second = decideCaseProofRouting(input);

    expect(first).toEqual(second);
    expect(first.reasonCodes).toEqual(Array.from(new Set(first.reasonCodes)));
    first.reasonCodes.push("invalid_case_packet");

    const third = decideCaseProofRouting(input);
    expect(third).toEqual(second);
    expect(third.reasonCodes).not.toContain("invalid_case_packet");
  });
});
