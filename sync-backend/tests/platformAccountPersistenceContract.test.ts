import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  caseProofAccountMembershipRowSchema,
  caseProofAccountRowSchema,
  caseProofAuditMetadataSchema,
  caseProofCasePacketRequirementRowSchema,
  caseProofCasePacketRowSchema,
  caseProofLabDirectoryRowSchema,
  caseProofMissingInfoDraftRowSchema,
  caseProofPersistenceMigrationPhases,
  caseProofPersistenceRowSchemas,
  caseProofRoutingDecisionRowSchema,
  deniedCaseProofPersistenceFieldNames,
  findDeniedCaseProofPersistenceFieldNames,
  listCaseProofPersistenceContractNames,
  listCaseProofPersistenceContractNamesForMigrationPhase,
  validateCaseProofAccountKindTransition,
  validateCaseProofMembershipAccountBoundary,
  type CaseProofPersistenceContractName
} from "../src/platform/accountPersistenceContract";

const migrationsDir = fileURLToPath(new URL("../src/db/migrations", import.meta.url));
const accountPersistenceContractDoc = fileURLToPath(
  new URL("../../docs/caseproof-account-persistence-contract.md", import.meta.url)
);
const now = "2026-06-18T12:00:00.000Z";

const expectedContractNames: CaseProofPersistenceContractName[] = [
  "account",
  "membership",
  "labDirectory",
  "casePacket",
  "casePacketRequirement",
  "missingInfoDraft",
  "routingDecision"
];

const requiredDeniedFieldNames = [
  "imageBase64",
  "fileBytes",
  "ocrText",
  "rawOcr",
  "rawPayload",
  "aiPrompt",
  "aiResponse",
  "fullPatientName",
  "patientName",
  "patientIdentifier",
  "patientId",
  "dateOfBirth",
  "ssn",
  "phone",
  "email",
  "physicalAddress",
  "credentialedUrl",
  "publicLinkToken",
  "accessToken",
  "attachmentBytes",
  "photoBytes",
  "clinicalNotes",
  "waiverReason",
  "messageText"
];

const safeMinimizedFieldNames = [
  "accountId",
  "accountKind",
  "membershipRole",
  "status",
  "synthetic",
  "labId",
  "displayName",
  "entryKind",
  "connectionStatus",
  "caseProofVerificationStatus",
  "sourceAccountId",
  "targetLabId",
  "routingMode",
  "patientDisplayKey",
  "providerName",
  "doctorCaseId",
  "caseType",
  "tooth",
  "shade",
  "requestedReturnDate",
  "requirementKey",
  "requirementStatus",
  "waiverReasonCode",
  "draftState",
  "humanReviewRequired",
  "autonomousSendAllowed",
  "productionApprovalAllowed",
  "changedFieldNames",
  "reasonCodes",
  "createdAt",
  "updatedAt"
];

function accountRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    accountId: "acct-va-clinic",
    accountKind: "va_clinic",
    accountStatus: "active",
    displayName: "Synthetic VA Clinic",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

function membershipRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    membershipId: "membership-va-owner",
    accountId: "acct-va-clinic",
    accountKind: "va_clinic",
    userId: "user-tina-va",
    role: "owner",
    membershipStatus: "active",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

function labDirectoryRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    accountId: "acct-va-clinic",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    labId: "lab-caseproof-verified",
    displayName: "Synthetic Verified CaseProof Lab",
    entryKind: "caseproof_lab",
    connectionStatus: "active",
    caseProofVerificationStatus: "verified",
    owningAccountId: null,
    linkedCaseProofAccountId: "acct-caseproof-lab",
    createdByAccountId: "acct-va-clinic",
    ...overrides
  };
}

function casePacketRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    accountId: "acct-va-clinic",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    packetId: "packet-single-crown",
    sourceAccountId: "acct-va-clinic",
    targetLabId: "lab-caseproof-verified",
    routingMode: "caseproof_lab",
    packetStatus: "review_ready",
    patientDisplayKey: "SYNTHETIC, S0000",
    providerName: "Synthetic Provider",
    doctorCaseId: "SYN-CASE-0001",
    caseType: "single crown",
    product: "synthetic zirconia",
    tooth: "19",
    shade: "A2",
    requestedReturnDate: "2026-07-01T12:00:00.000Z",
    ...overrides
  };
}

function requirementRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    accountId: "acct-va-clinic",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    requirementRowId: "requirement-rx-visible",
    packetId: "packet-single-crown",
    sourceAccountId: "acct-va-clinic",
    templateKey: "single_crown",
    requirementKey: "rx_visible",
    requirementStatus: "received",
    waiverReasonCode: null,
    ...overrides
  };
}

function missingInfoDraftRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    accountId: "acct-va-clinic",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    draftId: "draft-missing-info",
    packetId: "packet-single-crown",
    sourceAccountId: "acct-va-clinic",
    targetLabId: "lab-caseproof-verified",
    templateKey: "single_crown",
    draftState: "draft_only",
    missingRequirementKeys: ["shade_photo"],
    messagePreviewCode: "missing-shade-photo",
    ...overrides
  };
}

function routingDecisionRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    accountId: "acct-va-clinic",
    synthetic: true,
    createdAt: now,
    updatedAt: now,
    decisionId: "decision-single-crown",
    packetId: "packet-single-crown",
    sourceAccountId: "acct-va-clinic",
    targetLabId: "lab-caseproof-verified",
    routingMode: "caseproof_lab",
    decisionStatus: "seamless_exchange_candidate",
    manualPacketAllowed: true,
    seamlessExchangeEligible: true,
    missingInfoDraftAvailable: false,
    humanReviewRequired: true,
    autonomousSendAllowed: false,
    productionApprovalAllowed: false,
    reasonCodes: [
      "seamless_exchange_candidate",
      "human_review_required",
      "autonomous_send_forbidden",
      "production_approval_forbidden"
    ],
    ...overrides
  };
}

function validRows(): Record<CaseProofPersistenceContractName, Record<string, unknown>> {
  return {
    account: accountRow(),
    membership: membershipRow(),
    labDirectory: labDirectoryRow(),
    casePacket: casePacketRow(),
    casePacketRequirement: requirementRow(),
    missingInfoDraft: missingInfoDraftRow(),
    routingDecision: routingDecisionRow()
  };
}

function omitKey(row: Record<string, unknown>, key: string): Record<string, unknown> {
  const clone = { ...row };
  delete clone[key];
  return clone;
}

function schemaFor(contractName: CaseProofPersistenceContractName) {
  return caseProofPersistenceRowSchemas[contractName];
}

describe("CaseProof account persistence row contracts", () => {
  it("lists deterministic, copy-safe contract names and migration phases", () => {
    expect(Object.isFrozen(caseProofPersistenceRowSchemas)).toBe(true);
    expect(Object.isFrozen(caseProofPersistenceMigrationPhases)).toBe(true);
    expect(listCaseProofPersistenceContractNames()).toEqual(expectedContractNames);

    const contractNames = listCaseProofPersistenceContractNames();
    contractNames.push("account");
    expect(listCaseProofPersistenceContractNames()).toEqual(expectedContractNames);

    expect(listCaseProofPersistenceContractNamesForMigrationPhase(1)).toEqual(["account", "membership"]);
    expect(listCaseProofPersistenceContractNamesForMigrationPhase(2)).toEqual(["labDirectory"]);
    expect(listCaseProofPersistenceContractNamesForMigrationPhase(3)).toEqual(["casePacket"]);
    expect(listCaseProofPersistenceContractNamesForMigrationPhase(4)).toEqual([
      "casePacketRequirement",
      "missingInfoDraft",
      "routingDecision"
    ]);
  });

  it("validates every future row only when an account boundary is explicit", () => {
    const rows = validRows();

    for (const contractName of expectedContractNames) {
      const parsed = schemaFor(contractName).safeParse(rows[contractName]);
      expect(parsed.success, contractName).toBe(true);
      expect(rows[contractName]).toHaveProperty("accountId");
      expect(rows[contractName].synthetic).toBe(true);
    }

    expect(caseProofCasePacketRowSchema.safeParse(casePacketRow({ sourceAccountId: undefined })).success).toBe(false);
    expect(caseProofCasePacketRowSchema.safeParse(casePacketRow({ sourceAccountId: "acct-other" })).success).toBe(false);
    expect(caseProofCasePacketRequirementRowSchema.safeParse(requirementRow({ sourceAccountId: "acct-other" })).success).toBe(false);
    expect(caseProofMissingInfoDraftRowSchema.safeParse(missingInfoDraftRow({ sourceAccountId: "acct-other" })).success).toBe(false);
    expect(caseProofRoutingDecisionRowSchema.safeParse(routingDecisionRow({ sourceAccountId: "acct-other" })).success).toBe(false);
  });

  it("requires membership rows to carry account, user, role, and account kind", () => {
    for (const requiredKey of ["accountId", "userId", "role", "accountKind"]) {
      expect(caseProofAccountMembershipRowSchema.safeParse(omitKey(membershipRow(), requiredKey)).success).toBe(false);
    }

    expect(validateCaseProofMembershipAccountBoundary(accountRow(), membershipRow())).toEqual({ valid: true });
    expect(
      validateCaseProofMembershipAccountBoundary(accountRow(), membershipRow({ accountKind: "doctor_office" }))
    ).toEqual({
      valid: false,
      code: "account_kind_reclassification",
      message: "Membership account kind must match the account row and must not be inferred from labels."
    });
    expect(
      validateCaseProofMembershipAccountBoundary(accountRow(), membershipRow({ accountId: "acct-commercial" }))
    ).toMatchObject({ valid: false, code: "account_id_mismatch" });
    expect(
      validateCaseProofMembershipAccountBoundary(accountRow({ synthetic: true }), membershipRow({ synthetic: false }))
    ).toMatchObject({ valid: false, code: "synthetic_reclassification" });
  });

  it("does not let display names participate in account/membership identity", () => {
    const renamedAccount = accountRow({
      displayName: "Commercial Doctor Office Label",
      updatedAt: "2026-06-18T13:00:00.000Z"
    });
    const matchingMembership = membershipRow({
      accountId: "acct-va-clinic",
      accountKind: "va_clinic",
      synthetic: true
    });

    expect(validateCaseProofMembershipAccountBoundary(renamedAccount, matchingMembership)).toEqual({
      valid: true
    });
    expect(
      validateCaseProofAccountKindTransition(accountRow(), {
        ...renamedAccount,
        displayName: "Another Display Label"
      })
    ).toEqual({ valid: true });
    expect(
      validateCaseProofMembershipAccountBoundary(
        accountRow({ displayName: "Synthetic VA Clinic" }),
        membershipRow({ accountId: "acct-commercial" })
      )
    ).toMatchObject({ valid: false, code: "account_id_mismatch" });
  });

  it("keeps VA account kind explicit and blocks display-label downgrade paths", () => {
    const vaAccount = accountRow({ accountKind: "va_clinic", displayName: "Doctor Office Label Text" });
    expect(caseProofAccountRowSchema.safeParse(vaAccount).success).toBe(true);
    expect(caseProofAccountRowSchema.safeParse(omitKey(vaAccount, "accountKind")).success).toBe(false);
    expect(caseProofAccountRowSchema.safeParse(accountRow({ accountKind: "commercial" })).success).toBe(false);
    expect(caseProofAccountRowSchema.safeParse(accountRow({ accountKind: "demo", synthetic: false })).success).toBe(false);

    expect(
      validateCaseProofAccountKindTransition(vaAccount, { ...vaAccount, accountKind: "doctor_office" })
    ).toMatchObject({ valid: false, code: "account_kind_reclassification" });
    expect(
      validateCaseProofAccountKindTransition(vaAccount, { ...vaAccount, accountKind: "dental_lab" })
    ).toMatchObject({ valid: false, code: "account_kind_reclassification" });
    expect(
      validateCaseProofAccountKindTransition(vaAccount, { ...vaAccount, accountKind: "platform_admin" })
    ).toMatchObject({ valid: false, code: "account_kind_reclassification" });
    expect(
      validateCaseProofAccountKindTransition(accountRow({ synthetic: true }), accountRow({ synthetic: false }))
    ).toMatchObject({ valid: false, code: "synthetic_reclassification" });
  });

  it("does not treat lab display names as verified identity", () => {
    const unmanagedNamedLikeVerified = labDirectoryRow({
      displayName: "Verified CaseProof Lab",
      entryKind: "unmanaged_lab",
      connectionStatus: "not_connected",
      caseProofVerificationStatus: "not_applicable",
      linkedCaseProofAccountId: null
    });

    expect(caseProofLabDirectoryRowSchema.safeParse(unmanagedNamedLikeVerified).success).toBe(true);
    expect(
      caseProofLabDirectoryRowSchema.safeParse(
        labDirectoryRow({ entryKind: "caseproof_lab", linkedCaseProofAccountId: null })
      ).success
    ).toBe(false);
    expect(
      caseProofLabDirectoryRowSchema.safeParse(
        labDirectoryRow({ entryKind: "caseproof_lab", caseProofVerificationStatus: "not_applicable" })
      ).success
    ).toBe(false);
    expect(
      caseProofLabDirectoryRowSchema.safeParse(
        labDirectoryRow({ entryKind: "in_house_lab", owningAccountId: "acct-other" })
      ).success
    ).toBe(false);
  });

  it("requires case packets to preserve source account separately from target lab", () => {
    expect(caseProofCasePacketRowSchema.safeParse(omitKey(casePacketRow(), "sourceAccountId")).success).toBe(false);
    expect(caseProofCasePacketRowSchema.safeParse(casePacketRow({ sourceAccountId: "acct-other" })).success).toBe(false);
    expect(caseProofCasePacketRowSchema.safeParse(omitKey(casePacketRow(), "targetLabId")).success).toBe(false);
    expect(caseProofCasePacketRowSchema.safeParse(casePacketRow()).success).toBe(true);
  });

  it("scopes requirements to packet and account with metadata-only waiver codes", () => {
    expect(caseProofCasePacketRequirementRowSchema.safeParse(omitKey(requirementRow(), "packetId")).success).toBe(false);
    expect(caseProofCasePacketRequirementRowSchema.safeParse(omitKey(requirementRow(), "accountId")).success).toBe(false);
    expect(
      caseProofCasePacketRequirementRowSchema.safeParse(
        requirementRow({ requirementStatus: "waived", waiverReasonCode: null })
      ).success
    ).toBe(false);
    expect(
      caseProofCasePacketRequirementRowSchema.safeParse(
        requirementRow({ requirementStatus: "received", waiverReasonCode: "human_reviewed_exception" })
      ).success
    ).toBe(false);
    expect(
      caseProofCasePacketRequirementRowSchema.safeParse(
        requirementRow({ requirementStatus: "waived", waiverReasonCode: "human_reviewed_exception" })
      ).success
    ).toBe(true);
  });

  it("keeps missing-info rows draft-only and unable to imply sending", () => {
    expect(caseProofMissingInfoDraftRowSchema.safeParse(missingInfoDraftRow()).success).toBe(true);
    expect(caseProofMissingInfoDraftRowSchema.safeParse(missingInfoDraftRow({ draftState: "sent" })).success).toBe(false);
    expect(caseProofMissingInfoDraftRowSchema.safeParse({ ...missingInfoDraftRow(), sentAt: now }).success).toBe(false);
    expect(caseProofMissingInfoDraftRowSchema.safeParse({ ...missingInfoDraftRow(), sendState: "queued" }).success).toBe(false);
    expect(caseProofMissingInfoDraftRowSchema.safeParse({ ...missingInfoDraftRow(), messageText: "free text" }).success).toBe(false);
  });

  it("preserves routing rows as advisory human-review decisions only", () => {
    expect(caseProofRoutingDecisionRowSchema.safeParse(routingDecisionRow()).success).toBe(true);
    expect(caseProofRoutingDecisionRowSchema.safeParse(routingDecisionRow({ humanReviewRequired: false })).success).toBe(false);
    expect(caseProofRoutingDecisionRowSchema.safeParse(routingDecisionRow({ autonomousSendAllowed: true })).success).toBe(false);
    expect(caseProofRoutingDecisionRowSchema.safeParse(routingDecisionRow({ productionApprovalAllowed: true })).success).toBe(false);
  });

  it("rejects first-phase excluded PHI, payload, credential, and free-text field names", () => {
    expect(Object.isFrozen(deniedCaseProofPersistenceFieldNames)).toBe(true);
    expect(deniedCaseProofPersistenceFieldNames).toEqual(expect.arrayContaining(requiredDeniedFieldNames));
    expect(findDeniedCaseProofPersistenceFieldNames(["patientName", "PHONE", "safeField"])).toEqual([
      "patientName",
      "PHONE"
    ]);
    expect(findDeniedCaseProofPersistenceFieldNames(["patient_name", "access-token", "safeField"])).toEqual([
      "patient_name",
      "access-token"
    ]);
    expect(findDeniedCaseProofPersistenceFieldNames(safeMinimizedFieldNames)).toEqual([]);

    const rows = validRows();
    for (const contractName of expectedContractNames) {
      const schema = schemaFor(contractName);
      const acceptedDeniedFields = deniedCaseProofPersistenceFieldNames.filter((fieldName) =>
        schema.safeParse({ ...rows[contractName], [fieldName]: "excluded" }).success
      );

      expect(acceptedDeniedFields, contractName).toEqual([]);
    }
  });

  it("keeps audit metadata bounded to safe IDs, counts, status, and reason codes", () => {
    const auditMetadata = {
      accountId: "acct-va-clinic",
      actorId: "user-tina-va",
      membershipRole: "owner",
      recordType: "casePacket",
      recordId: "packet-single-crown",
      action: "caseproof.persistence.contract_reviewed",
      changedFieldNames: ["packetStatus", "reasonCodes"],
      statusCode: "review_ready",
      reasonCodes: ["human_review_required"],
      count: 1
    };

    expect(caseProofAuditMetadataSchema.safeParse(auditMetadata).success).toBe(true);
    expect(caseProofAuditMetadataSchema.safeParse({ ...auditMetadata, rawPayload: "excluded" }).success).toBe(false);
    expect(
      caseProofAuditMetadataSchema.safeParse({ ...auditMetadata, changedFieldNames: ["packetStatus", "ocrText"] }).success
    ).toBe(false);
  });

  it("documents migration readiness while allowing only approved CaseProof SQL", () => {
    const phaseOneMigration = "018_caseproof_accounts.sql";
    const labDirectoryMigration = "019_caseproof_lab_directory.sql";
    const stillBlockedCaseProofMigrationPattern =
      /caseproof_case_packets?|caseproof_case_packet_requirements?|caseproof_missing_info|caseproof_routing_decisions?|caseproof_attachments?|caseproof_ai|caseproof_public/i;
    const sqlFiles = readdirSync(migrationsDir).filter((entry) => entry.endsWith(".sql"));
    const blockedMigrationFiles = sqlFiles.filter((entry) => stillBlockedCaseProofMigrationPattern.test(entry));
    const phaseOneSql = readFileSync(join(migrationsDir, phaseOneMigration), "utf8");
    const labDirectorySql = readFileSync(join(migrationsDir, labDirectoryMigration), "utf8");

    expect(sqlFiles).toContain(phaseOneMigration);
    expect(sqlFiles).toContain(labDirectoryMigration);
    expect(blockedMigrationFiles).toEqual([]);
    expect(phaseOneSql).toContain("CREATE TABLE IF NOT EXISTS caseproof_accounts");
    expect(phaseOneSql).toContain("CREATE TABLE IF NOT EXISTS caseproof_account_memberships");
    expect(phaseOneSql).not.toMatch(stillBlockedCaseProofMigrationPattern);
    expect(labDirectorySql).toContain("CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries");
    expect(labDirectorySql).not.toMatch(stillBlockedCaseProofMigrationPattern);
    expect(listCaseProofPersistenceContractNamesForMigrationPhase(1)).toEqual(["account", "membership"]);

    const doc = readFileSync(accountPersistenceContractDoc, "utf8");
    expect(doc).toContain("Registry order is not migration order");
    expect(doc).toContain("Phase 1 SQL may create only `accounts` and `account_memberships`");
    expect(doc).toContain("Phase 1 SQL exists as `018_caseproof_accounts.sql`");
    expect(doc).toContain("A disabled `CASEPROOF_ACCOUNTS_ENABLED` config/preflight/PHI-gate guard exists");
    expect(doc).toContain("no runtime routes, UI, auth behavior, account reads, account writes, or storage behavior");
  });
});
