import { describe, expect, it } from "vitest";
import {
  buildLabRoutingTargetFromDirectoryEntry,
  buildUnmanagedLabDirectoryCandidateFromDisplayName,
  evaluateLabDirectoryRouting,
  isManualLabSelectable,
  isSeamlessExchangeLabCandidate,
  isVerifiedCaseProofLab,
  labConnectionStatusSchema,
  labDirectoryEntryKindSchema,
  normalizeLabDirectoryEntry,
  resolveLabRoutingModeFromDirectoryEntry,
  validateLabDirectoryEntry,
  type LabDirectoryEntry
} from "../src/platform/labDirectory";
import type { AccountScope } from "../src/platform/accountIsolation";

function sourceAccount(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "synthetic-doctor-office",
    accountKind: "doctor_office",
    userId: "synthetic-user",
    membershipRole: "operator",
    ...overrides
  };
}

function entry(overrides: Partial<LabDirectoryEntry> = {}): LabDirectoryEntry {
  return {
    labId: "synthetic-lab",
    displayName: "Synthetic Lab",
    entryKind: "unmanaged_lab",
    connectionStatus: "not_connected",
    caseProofVerificationStatus: "not_applicable",
    owningAccountId: null,
    linkedCaseProofAccountId: null,
    createdByAccountId: "synthetic-doctor-office",
    synthetic: false,
    ...overrides
  };
}

const runtimeHookPattern =
  /endpoint|controller|server|database|migration|auth|email|sms|upload|storage|image|ocr|model|secret|token/i;

function expectNoRuntimeHooks(value: unknown): void {
  expect(JSON.stringify(value)).not.toMatch(runtimeHookPattern);
}

describe("CaseProof lab directory contracts", () => {
  it("keeps lab kinds and connection statuses stable", () => {
    expect(labDirectoryEntryKindSchema.options).toEqual([
      "unmanaged_lab",
      "caseproof_lab",
      "in_house_lab"
    ]);
    expect(labConnectionStatusSchema.options).toEqual([
      "active",
      "inactive",
      "pending_invite",
      "blocked",
      "not_connected"
    ]);
  });

  it("normalizes and validates metadata-only lab directory entries", () => {
    const result = validateLabDirectoryEntry({
      ...entry({ displayName: "  Synthetic Lab  " }),
      owningAccountId: undefined,
      linkedCaseProofAccountId: undefined
    });

    expect(result.valid).toBe(true);
    expect(result.entry?.displayName).toBe("Synthetic Lab");
    expect(result.entry?.owningAccountId).toBeNull();
    expect(result.entry?.linkedCaseProofAccountId).toBeNull();
    expect(normalizeLabDirectoryEntry(entry())?.synthetic).toBe(false);
    expect(normalizeLabDirectoryEntry(entry({ synthetic: true }))?.synthetic).toBe(true);
    expect(JSON.stringify(result.entry)).not.toMatch(/image|storage|url|token|secret|attachment|ocr/i);
  });

  it("rejects invalid directory shapes and inconsistent account fields", () => {
    expect(validateLabDirectoryEntry({ labId: "" }).valid).toBe(false);
    expect(validateLabDirectoryEntry(entry({ entryKind: "caseproof_lab", caseProofVerificationStatus: "not_applicable" })).valid).toBe(false);
    expect(validateLabDirectoryEntry(entry({ entryKind: "unmanaged_lab", linkedCaseProofAccountId: "synthetic-linked-lab" })).valid).toBe(false);
    expect(validateLabDirectoryEntry(entry({ entryKind: "caseproof_lab", linkedCaseProofAccountId: null })).valid).toBe(false);
    expect(validateLabDirectoryEntry(entry({ entryKind: "in_house_lab", owningAccountId: null })).valid).toBe(false);
    expect(validateLabDirectoryEntry(entry({ entryKind: "unmanaged_lab", owningAccountId: "synthetic-doctor-office" })).valid).toBe(false);
    expect(validateLabDirectoryEntry({ ...entry(), unknownField: "synthetic" }).valid).toBe(false);
    expect(validateLabDirectoryEntry(entry({ labId: "bad lab id" })).valid).toBe(false);
    expect(validateLabDirectoryEntry(entry({ labId: "  synthetic-trimmed-lab  " })).entry?.labId).toBe("synthetic-trimmed-lab");
  });

  it("treats current display lab names as unmanaged display candidates only", () => {
    const candidate = buildUnmanagedLabDirectoryCandidateFromDisplayName({
      labId: "candidate-lab",
      displayName: "Display Only Dental Lab",
      createdByAccountId: "synthetic-doctor-office",
      synthetic: true
    });

    expect(candidate.valid).toBe(true);
    expect(candidate.entry).toMatchObject({
      entryKind: "unmanaged_lab",
      connectionStatus: "not_connected",
      caseProofVerificationStatus: "not_applicable",
      linkedCaseProofAccountId: null,
      owningAccountId: null,
      synthetic: true
    });
    expect(isSeamlessExchangeLabCandidate(candidate.entry)).toBe(false);
    expect(isManualLabSelectable(candidate.entry)).toBe(true);
  });

  it("defaults display candidates to non-synthetic unless explicitly marked", () => {
    expect(
      buildUnmanagedLabDirectoryCandidateFromDisplayName({
        labId: "candidate-lab",
        displayName: "Display Only Dental Lab",
        createdByAccountId: "synthetic-doctor-office"
      }).entry?.synthetic
    ).toBe(false);
    expect(
      buildUnmanagedLabDirectoryCandidateFromDisplayName({
        labId: "candidate-lab",
        displayName: "Display Only Dental Lab",
        createdByAccountId: "synthetic-doctor-office",
        synthetic: false
      }).entry?.synthetic
    ).toBe(false);
  });

  it("requires active verified account-backed CaseProof labs for seamless exchange candidates", () => {
    const verified = entry({
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
    });
    expect(isVerifiedCaseProofLab(verified)).toBe(true);
    expect(isSeamlessExchangeLabCandidate(verified)).toBe(true);
    expect(isManualLabSelectable(verified)).toBe(true);
    expect(resolveLabRoutingModeFromDirectoryEntry(verified)).toBe("caseproof_lab");
    expect(buildLabRoutingTargetFromDirectoryEntry(verified)).toMatchObject({
      routingMode: "caseproof_lab",
      targetLabAccountId: "synthetic-caseproof-lab-account",
      caseproofEnabled: true,
      caseproofVerified: true
    });

    const pending = entry({
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "pending",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
    });
    expect(isVerifiedCaseProofLab(pending)).toBe(false);
    expect(isSeamlessExchangeLabCandidate(pending)).toBe(false);
    expect(isManualLabSelectable(pending)).toBe(false);
    expect(buildLabRoutingTargetFromDirectoryEntry(pending)).toMatchObject({
      routingMode: "caseproof_lab",
      targetLabAccountId: "synthetic-caseproof-lab-account",
      caseproofEnabled: false,
      caseproofVerified: false
    });

    const missingLinkedAccount = entry({
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: null
    });
    expect(isSeamlessExchangeLabCandidate(missingLinkedAccount)).toBe(false);
    expect(isManualLabSelectable(missingLinkedAccount)).toBe(false);
    expect(buildLabRoutingTargetFromDirectoryEntry(missingLinkedAccount)).toBeNull();
  });

  it("keeps unmanaged and in-house labs out of seamless external exchange", () => {
    const unmanaged = entry();
    expect(isManualLabSelectable(unmanaged)).toBe(true);
    expect(isSeamlessExchangeLabCandidate(unmanaged)).toBe(false);
    expect(buildLabRoutingTargetFromDirectoryEntry(unmanaged)).toMatchObject({
      routingMode: "unmanaged_lab",
      targetLabAccountId: null,
      caseproofEnabled: false,
      caseproofVerified: false
    });

    const inHouse = entry({
      labId: "synthetic-in-house-lab",
      entryKind: "in_house_lab",
      connectionStatus: "active",
      owningAccountId: "synthetic-doctor-office"
    });
    expect(isManualLabSelectable(inHouse)).toBe(true);
    expect(isSeamlessExchangeLabCandidate(inHouse)).toBe(false);
    expect(buildLabRoutingTargetFromDirectoryEntry(inHouse)).toMatchObject({
      routingMode: "in_house_lab",
      targetLabAccountId: "synthetic-doctor-office",
      caseproofEnabled: false,
      caseproofVerified: false
    });
  });

  it("passes in-house ownership mismatches through routing as account-boundary issues", () => {
    const inHouse = entry({
      labId: "synthetic-in-house-lab",
      entryKind: "in_house_lab",
      connectionStatus: "active",
      owningAccountId: "synthetic-other-office"
    });
    const evaluation = evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: inHouse });

    expect(evaluation.entryValid).toBe(true);
    expect(evaluation.manualSelectable).toBe(true);
    expect(evaluation.routingDecision.exchangeEligible).toBe(false);
    expect(evaluation.routingDecision.issues.map((issue) => issue.code)).toContain("in_house_must_stay_internal");
    expect(evaluation.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "directory_does_not_override_account_or_packet_rules" })])
    );
  });

  it("fails closed for revoked, blocked, inactive, or pending CaseProof lab entries", () => {
    const blockedEntries = [
      {
        entry: entry({
          entryKind: "caseproof_lab",
          connectionStatus: "blocked",
          caseProofVerificationStatus: "verified",
          linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
        }),
        expectedCode: "lab_connection_not_active"
      },
      {
        entry: entry({
          entryKind: "caseproof_lab",
          connectionStatus: "active",
          caseProofVerificationStatus: "revoked",
          linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
        }),
        expectedCode: "caseproof_lab_not_verified"
      },
      {
        entry: entry({
          entryKind: "caseproof_lab",
          connectionStatus: "inactive",
          caseProofVerificationStatus: "verified",
          linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
        }),
        expectedCode: "lab_connection_not_active"
      },
      {
        entry: entry({
          entryKind: "caseproof_lab",
          connectionStatus: "pending_invite",
          caseProofVerificationStatus: "pending",
          linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
        }),
        expectedCode: "caseproof_lab_not_verified"
      }
    ];

    for (const blockedEntry of blockedEntries) {
      const evaluation = evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: blockedEntry.entry });
      expect(evaluation.entryValid).toBe(true);
      expect(evaluation.seamlessExchangeCandidate).toBe(false);
      expect(evaluation.routingDecision.exchangeEligible).toBe(false);
      expect(evaluation.manualSelectable).toBe(false);
      expect(evaluation.issues.map((issue) => issue.code)).toEqual(
        expect.arrayContaining([blockedEntry.expectedCode])
      );
    }
  });

  it("blocks manual selection for blocked or inactive unmanaged and in-house entries", () => {
    for (const blockedEntry of [
      entry({ connectionStatus: "blocked" }),
      entry({ connectionStatus: "inactive" }),
      entry({
        entryKind: "in_house_lab",
        connectionStatus: "blocked",
        owningAccountId: "synthetic-doctor-office"
      }),
      entry({
        entryKind: "in_house_lab",
        connectionStatus: "inactive",
        owningAccountId: "synthetic-doctor-office"
      })
    ]) {
      const evaluation = evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: blockedEntry });
      expect(isManualLabSelectable(blockedEntry)).toBe(false);
      expect(evaluation.manualSelectable).toBe(false);
      expect(evaluation.routingDecision.manualPacketAllowed).toBe(false);
      expect(evaluation.issues.map((issue) => issue.code)).toContain("lab_connection_not_active");
    }
  });

  it("delegates VA external exchange conservatism to routing policy", () => {
    const verified = entry({
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account",
      createdByAccountId: "synthetic-va-clinic"
    });
    const vaSource = sourceAccount({
      accountId: "synthetic-va-clinic",
      accountKind: "va_clinic",
      membershipRole: "admin"
    });

    const blocked = evaluateLabDirectoryRouting({ sourceAccount: vaSource, entry: verified });
    expect(blocked.seamlessExchangeCandidate).toBe(true);
    expect(blocked.routingDecision.exchangeEligible).toBe(false);
    expect(blocked.issues.map((issue) => issue.code)).toContain("va_external_exchange_requires_approval");
    expect(blocked.routingDecision.issues.map((issue) => issue.code)).toContain("va_external_exchange_requires_approval");

    const approved = evaluateLabDirectoryRouting({
      sourceAccount: vaSource,
      entry: verified,
      ownerApprovedExternalExchange: true
    });
    expect(approved.routingDecision.exchangeEligible).toBe(true);
  });

  it("never lets directory metadata override account isolation or packet completeness rules", () => {
    const verified = entry({
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
    });
    const evaluation = evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: verified });

    expect(evaluation.routingDecision.exchangeEligible).toBe(true);
    expect(evaluation.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "display_only_untrusted_identity" }),
        expect.objectContaining({ code: "directory_does_not_override_account_or_packet_rules" })
      ])
    );
  });

  it("fails closed for malformed source accounts", () => {
    const evaluation = evaluateLabDirectoryRouting({
      sourceAccount: {
        accountId: "",
        accountKind: "doctor_office",
        userId: "synthetic-user",
        membershipRole: "operator"
      } as AccountScope,
      entry: entry()
    });

    expect(evaluation.entryValid).toBe(false);
    expect(evaluation.entry).toBeNull();
    expect(evaluation.targetLab).toBeNull();
    expect(evaluation.routingDecision).toEqual({
      manualPacketAllowed: false,
      exchangeEligible: false,
      issues: [{ code: "invalid_routing_request", message: "Routing requires source account and target lab identity." }]
    });
    expect(evaluation.issues).toEqual([
      { code: "invalid_lab_directory_entry", message: "Lab directory routing requires a valid source account." }
    ]);
  });

  it("blocks synthetic production entries and foreign-created entries from routeable decisions", () => {
    const verifiedSynthetic = entry({
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account",
      synthetic: true
    });
    const syntheticProduction = evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: verifiedSynthetic });
    expect(syntheticProduction.entryValid).toBe(true);
    expect(syntheticProduction.manualSelectable).toBe(false);
    expect(syntheticProduction.seamlessExchangeCandidate).toBe(false);
    expect(syntheticProduction.routingDecision.exchangeEligible).toBe(false);
    expect(syntheticProduction.issues.map((issue) => issue.code)).toContain("synthetic_entry_not_production_routeable");

    const syntheticDemo = evaluateLabDirectoryRouting({
      sourceAccount: sourceAccount({
        accountId: "synthetic-demo-account",
        accountKind: "demo"
      }),
      entry: { ...verifiedSynthetic, createdByAccountId: "synthetic-demo-account" }
    });
    expect(syntheticDemo.seamlessExchangeCandidate).toBe(true);

    const foreignCreated = evaluateLabDirectoryRouting({
      sourceAccount: sourceAccount(),
      entry: { ...verifiedSynthetic, synthetic: false, createdByAccountId: "synthetic-other-account" }
    });
    expect(foreignCreated.manualSelectable).toBe(false);
    expect(foreignCreated.routingDecision.exchangeEligible).toBe(false);
    expect(foreignCreated.issues.map((issue) => issue.code)).toContain("created_by_account_mismatch");
  });

  it("does not let displayName change trust, routing mode, or exchange decisions", () => {
    const base = entry({
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account",
      displayName: "Synthetic Verified Lab"
    });
    const renamed = { ...base, displayName: "Looks Like CaseProof Verified Lab" };

    expect(isSeamlessExchangeLabCandidate(renamed)).toBe(isSeamlessExchangeLabCandidate(base));
    expect(resolveLabRoutingModeFromDirectoryEntry(renamed)).toBe(resolveLabRoutingModeFromDirectoryEntry(base));
    expect(buildLabRoutingTargetFromDirectoryEntry(renamed)).toEqual(buildLabRoutingTargetFromDirectoryEntry(base));
    expect(evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: renamed }).routingDecision).toEqual(
      evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: base }).routingDecision
    );
  });

  it("keeps helpers deterministic, copied, and free of runtime hook fields", () => {
    const original = entry({
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "synthetic-caseproof-lab-account"
    });
    const first = evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: original });
    const second = evaluateLabDirectoryRouting({ sourceAccount: sourceAccount(), entry: original });

    expect(first).toEqual(second);
    expect(first.entry).not.toBe(original);
    expect(first.targetLab).not.toBe(buildLabRoutingTargetFromDirectoryEntry(original));
    expectNoRuntimeHooks(first);
    expectNoRuntimeHooks(second);
  });
});
