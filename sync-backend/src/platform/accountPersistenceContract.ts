import { z } from "zod";
import { accountKindSchema, membershipRoleSchema } from "./accountIsolation";
import { requirementStatusSchema } from "./casePacket";
import { type CaseProofTemplateKey } from "./caseRequirementTemplates";
import {
  caseProofRoutingDecisionStatusSchema,
  caseProofRoutingReasonCodeSchema
} from "./caseProofRoutingDecision";
import {
  caseProofLabVerificationStatusSchema,
  labConnectionStatusSchema,
  labDirectoryEntryKindSchema
} from "./labDirectory";
import { labRoutingModeSchema } from "./labRouting";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe persistence identifier.");

const boundedDisplayText = (max: number) =>
  z.string().trim().min(1).max(max);

const nullableBoundedDisplayText = (max: number) =>
  z.string().trim().min(1).max(max).nullable();

const isoDateTime = z
  .string()
  .refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
    message: "Expected ISO 8601 date-time string."
  });

const nullableIsoDateTime = isoDateTime.nullable();

const rowTimestamps = {
  createdAt: isoDateTime,
  updatedAt: isoDateTime
};

const rowScope = {
  accountId: boundedIdentifier,
  synthetic: z.boolean(),
  ...rowTimestamps
};

export const caseProofAccountStatusSchema = z.enum(["active", "inactive", "disabled"]);
export const caseProofMembershipStatusSchema = z.enum(["active", "inactive", "revoked"]);
export const caseProofCasePacketStatusSchema = z.enum([
  "draft",
  "review_ready",
  "missing_info_draft",
  "manual_packet_ready",
  "exchange_candidate",
  "archived"
]);
export const caseProofMissingInfoDraftStateSchema = z.literal("draft_only");
export const caseProofWaiverReasonCodeSchema = z.enum([
  "not_clinically_required",
  "already_confirmed_by_source",
  "lab_accepted_alternative",
  "human_reviewed_exception"
]);

export const deniedCaseProofPersistenceFieldNames = Object.freeze([
  "imageBase64",
  "fileBytes",
  "ocrText",
  "rawOcr",
  "rawOcrText",
  "rawText",
  "payload",
  "rawPayload",
  "aiPrompt",
  "aiResponse",
  "rawAiResponse",
  "modelOutput",
  "fullPatientName",
  "patientFullName",
  "patientFirstName",
  "patientLastName",
  "patientName",
  "patientIdentifier",
  "patientId",
  "dateOfBirth",
  "dob",
  "ssn",
  "phone",
  "email",
  "address",
  "physicalAddress",
  "credentialedUrl",
  "publicLinkToken",
  "accessToken",
  "refreshToken",
  "idToken",
  "password",
  "portalPassword",
  "sessionPayload",
  "apiKey",
  "secret",
  "attachmentBytes",
  "attachment",
  "attachments",
  "attachmentFilename",
  "photoBytes",
  "photo",
  "cardPhoto",
  "photoBase64",
  "imagePayload",
  "fileData",
  "storageRef",
  "storageUri",
  "fileUrl",
  "rawNotes",
  "clinicalNotes",
  "caseNotes",
  "notes",
  "rxInstructionsRaw",
  "chartingNotesRaw",
  "diagnosis",
  "treatmentPlan",
  "waiverReason",
  "reasonText",
  "messageText"
] as const);

const deniedCaseProofPersistenceFieldNameSet = new Set(
  deniedCaseProofPersistenceFieldNames.map((fieldName) => fieldName.toLowerCase())
);
const deniedCaseProofPersistenceCanonicalFieldNameSet = new Set(
  deniedCaseProofPersistenceFieldNames.map(canonicalFieldName)
);

function canonicalFieldName(fieldName: string): string {
  return fieldName.replace(/[^A-Za-z0-9]/gu, "").toLowerCase();
}

export type CaseProofPersistenceInvariantResult =
  | { valid: true }
  | {
      valid: false;
      code:
        | "invalid_account_row"
        | "invalid_membership_row"
        | "account_id_mismatch"
        | "account_kind_reclassification"
        | "synthetic_reclassification";
      message: string;
    };

export const caseProofAccountRowSchema = z
  .object({
    accountId: boundedIdentifier,
    accountKind: accountKindSchema,
    accountStatus: caseProofAccountStatusSchema,
    displayName: boundedDisplayText(160),
    synthetic: z.boolean(),
    ...rowTimestamps
  })
  .strict()
  .superRefine((row, context) => {
    if (row.accountKind === "demo" && !row.synthetic) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["synthetic"],
        message: "Demo account rows must stay explicitly synthetic."
      });
    }
  });

export const caseProofAccountMembershipRowSchema = z
  .object({
    membershipId: boundedIdentifier,
    accountId: boundedIdentifier,
    accountKind: accountKindSchema,
    userId: boundedIdentifier,
    role: membershipRoleSchema,
    membershipStatus: caseProofMembershipStatusSchema,
    synthetic: z.boolean(),
    ...rowTimestamps
  })
  .strict();

export const caseProofLabDirectoryRowSchema = z
  .object({
    ...rowScope,
    labId: boundedIdentifier,
    displayName: boundedDisplayText(160),
    entryKind: labDirectoryEntryKindSchema,
    connectionStatus: labConnectionStatusSchema,
    caseProofVerificationStatus: caseProofLabVerificationStatusSchema,
    owningAccountId: boundedIdentifier.nullable(),
    linkedCaseProofAccountId: boundedIdentifier.nullable(),
    createdByAccountId: boundedIdentifier
  })
  .strict()
  .superRefine((row, context) => {
    if (row.createdByAccountId !== row.accountId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["createdByAccountId"],
        message: "Lab directory rows must be created by the owning account."
      });
    }

    if (row.entryKind === "caseproof_lab" && row.linkedCaseProofAccountId === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linkedCaseProofAccountId"],
        message: "CaseProof lab rows require linked account identity before future exchange."
      });
    }

    if (row.entryKind === "caseproof_lab" && row.caseProofVerificationStatus === "not_applicable") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["caseProofVerificationStatus"],
        message: "CaseProof lab rows require verification status."
      });
    }

    if (row.entryKind !== "caseproof_lab" && row.linkedCaseProofAccountId !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linkedCaseProofAccountId"],
        message: "Only CaseProof lab rows may link a CaseProof account."
      });
    }

    if (row.entryKind !== "caseproof_lab" && row.caseProofVerificationStatus !== "not_applicable") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["caseProofVerificationStatus"],
        message: "Only CaseProof lab rows may carry CaseProof verification status."
      });
    }

    if (row.entryKind === "in_house_lab" && row.owningAccountId !== row.accountId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["owningAccountId"],
        message: "In-house lab rows must stay inside their owning account."
      });
    }

    if (row.entryKind !== "in_house_lab" && row.owningAccountId !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["owningAccountId"],
        message: "External lab rows must not claim in-house ownership."
      });
    }
  });

export const caseProofCasePacketRowSchema = z
  .object({
    ...rowScope,
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    routingMode: labRoutingModeSchema,
    packetStatus: caseProofCasePacketStatusSchema,
    patientDisplayKey: boundedDisplayText(120),
    providerName: boundedDisplayText(160),
    doctorCaseId: nullableBoundedDisplayText(120),
    caseType: boundedDisplayText(120),
    product: nullableBoundedDisplayText(160),
    tooth: nullableBoundedDisplayText(40),
    shade: nullableBoundedDisplayText(40),
    requestedReturnDate: nullableIsoDateTime
  })
  .strict()
  .superRefine((row, context) => {
    if (row.accountId !== row.sourceAccountId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceAccountId"],
        message: "Case packet rows must be owned by their source account."
      });
    }
  });

export const caseProofCasePacketRequirementRowSchema = z
  .object({
    ...rowScope,
    requirementRowId: boundedIdentifier,
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    templateKey: z.custom<CaseProofTemplateKey>((value) =>
      value === "single_crown" || value === "bridge" || value === "implant_crown"
    ),
    requirementKey: boundedIdentifier,
    requirementStatus: requirementStatusSchema,
    waiverReasonCode: caseProofWaiverReasonCodeSchema.nullable()
  })
  .strict()
  .superRefine((row, context) => {
    if (row.accountId !== row.sourceAccountId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceAccountId"],
        message: "Requirement rows must be owned by their source account."
      });
    }

    if (row.requirementStatus === "waived" && row.waiverReasonCode === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["waiverReasonCode"],
        message: "Waived requirement rows require a metadata-only waiver reason code."
      });
    }

    if (row.requirementStatus !== "waived" && row.waiverReasonCode !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["waiverReasonCode"],
        message: "Only waived requirement rows may carry a waiver reason code."
      });
    }
  });

export const caseProofMissingInfoDraftRowSchema = z
  .object({
    ...rowScope,
    draftId: boundedIdentifier,
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    templateKey: z.custom<CaseProofTemplateKey>((value) =>
      value === "single_crown" || value === "bridge" || value === "implant_crown"
    ),
    draftState: caseProofMissingInfoDraftStateSchema,
    missingRequirementKeys: z.array(boundedIdentifier).min(1).max(80),
    messagePreviewCode: boundedIdentifier.nullable()
  })
  .strict()
  .superRefine((row, context) => {
    if (row.accountId !== row.sourceAccountId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceAccountId"],
        message: "Missing-info draft rows must be owned by their source account."
      });
    }
  });

export const caseProofRoutingDecisionRowSchema = z
  .object({
    ...rowScope,
    decisionId: boundedIdentifier,
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    routingMode: labRoutingModeSchema,
    decisionStatus: caseProofRoutingDecisionStatusSchema,
    manualPacketAllowed: z.boolean(),
    seamlessExchangeEligible: z.boolean(),
    missingInfoDraftAvailable: z.boolean(),
    humanReviewRequired: z.literal(true),
    autonomousSendAllowed: z.literal(false),
    productionApprovalAllowed: z.literal(false),
    reasonCodes: z.array(caseProofRoutingReasonCodeSchema).min(1).max(40)
  })
  .strict()
  .superRefine((row, context) => {
    if (row.accountId !== row.sourceAccountId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceAccountId"],
        message: "Routing decision rows must be owned by their source account."
      });
    }
  });

export const caseProofAuditMetadataSchema = z
  .object({
    accountId: boundedIdentifier,
    actorId: boundedIdentifier,
    membershipRole: membershipRoleSchema,
    recordType: boundedIdentifier,
    recordId: boundedIdentifier,
    action: boundedIdentifier,
    changedFieldNames: z.array(boundedIdentifier).max(80),
    statusCode: boundedIdentifier.nullable(),
    reasonCodes: z.array(boundedIdentifier).max(80),
    count: z.number().int().min(0).nullable()
  })
  .strict()
  .superRefine((row, context) => {
    const deniedFields = findDeniedCaseProofPersistenceFieldNames(row.changedFieldNames);
    if (deniedFields.length > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["changedFieldNames"],
        message: "Audit metadata must not reference first-phase excluded PHI or payload fields."
      });
    }
  });

export const caseProofPersistenceRowSchemas = Object.freeze({
  account: caseProofAccountRowSchema,
  membership: caseProofAccountMembershipRowSchema,
  labDirectory: caseProofLabDirectoryRowSchema,
  casePacket: caseProofCasePacketRowSchema,
  casePacketRequirement: caseProofCasePacketRequirementRowSchema,
  missingInfoDraft: caseProofMissingInfoDraftRowSchema,
  routingDecision: caseProofRoutingDecisionRowSchema
});

export const caseProofPersistenceMigrationPhases = Object.freeze({
  account: 1,
  membership: 1,
  labDirectory: 2,
  casePacket: 3,
  casePacketRequirement: 4,
  missingInfoDraft: 4,
  routingDecision: 4
} satisfies Record<keyof typeof caseProofPersistenceRowSchemas, 1 | 2 | 3 | 4>);

export type CaseProofAccountStatus = z.infer<typeof caseProofAccountStatusSchema>;
export type CaseProofMembershipStatus = z.infer<typeof caseProofMembershipStatusSchema>;
export type CaseProofCasePacketStatus = z.infer<typeof caseProofCasePacketStatusSchema>;
export type CaseProofMissingInfoDraftState = z.infer<typeof caseProofMissingInfoDraftStateSchema>;
export type CaseProofWaiverReasonCode = z.infer<typeof caseProofWaiverReasonCodeSchema>;
export type CaseProofAccountRow = z.infer<typeof caseProofAccountRowSchema>;
export type CaseProofAccountMembershipRow = z.infer<typeof caseProofAccountMembershipRowSchema>;
export type CaseProofLabDirectoryRow = z.infer<typeof caseProofLabDirectoryRowSchema>;
export type CaseProofCasePacketRow = z.infer<typeof caseProofCasePacketRowSchema>;
export type CaseProofCasePacketRequirementRow = z.infer<typeof caseProofCasePacketRequirementRowSchema>;
export type CaseProofMissingInfoDraftRow = z.infer<typeof caseProofMissingInfoDraftRowSchema>;
export type CaseProofRoutingDecisionRow = z.infer<typeof caseProofRoutingDecisionRowSchema>;
export type CaseProofAuditMetadata = z.infer<typeof caseProofAuditMetadataSchema>;
export type CaseProofPersistenceContractName = keyof typeof caseProofPersistenceRowSchemas;
export type CaseProofPersistenceMigrationPhase =
  typeof caseProofPersistenceMigrationPhases[CaseProofPersistenceContractName];

export function listCaseProofPersistenceContractNames(): CaseProofPersistenceContractName[] {
  return Object.keys(caseProofPersistenceRowSchemas) as CaseProofPersistenceContractName[];
}

export function listCaseProofPersistenceContractNamesForMigrationPhase(
  phase: CaseProofPersistenceMigrationPhase
): CaseProofPersistenceContractName[] {
  return listCaseProofPersistenceContractNames().filter((contractName) =>
    caseProofPersistenceMigrationPhases[contractName] === phase
  );
}

export function findDeniedCaseProofPersistenceFieldNames(fieldNames: Iterable<string>): string[] {
  const denied: string[] = [];
  for (const fieldName of fieldNames) {
    if (
      deniedCaseProofPersistenceFieldNameSet.has(fieldName.toLowerCase()) ||
      deniedCaseProofPersistenceCanonicalFieldNameSet.has(canonicalFieldName(fieldName))
    ) {
      denied.push(fieldName);
    }
  }
  return denied;
}

export function validateCaseProofAccountKindTransition(
  previousInput: unknown,
  nextInput: unknown
): CaseProofPersistenceInvariantResult {
  const previous = caseProofAccountRowSchema.safeParse(previousInput);
  if (!previous.success) {
    return {
      valid: false,
      code: "invalid_account_row",
      message: "Previous account row failed the persistence contract."
    };
  }

  const next = caseProofAccountRowSchema.safeParse(nextInput);
  if (!next.success) {
    return {
      valid: false,
      code: "invalid_account_row",
      message: "Next account row failed the persistence contract."
    };
  }

  if (previous.data.accountId !== next.data.accountId) {
    return {
      valid: false,
      code: "account_id_mismatch",
      message: "Account kind transitions must compare the same account row."
    };
  }

  if (previous.data.accountKind !== next.data.accountKind) {
    return {
      valid: false,
      code: "account_kind_reclassification",
      message: "Account kind is identity and must not be downgraded by display labels or repair paths."
    };
  }

  if (previous.data.synthetic && !next.data.synthetic) {
    return {
      valid: false,
      code: "synthetic_reclassification",
      message: "Synthetic accounts must not become production accounts by metadata update."
    };
  }

  return { valid: true };
}

export function validateCaseProofMembershipAccountBoundary(
  accountInput: unknown,
  membershipInput: unknown
): CaseProofPersistenceInvariantResult {
  const account = caseProofAccountRowSchema.safeParse(accountInput);
  if (!account.success) {
    return {
      valid: false,
      code: "invalid_account_row",
      message: "Account row failed the persistence contract."
    };
  }

  const membership = caseProofAccountMembershipRowSchema.safeParse(membershipInput);
  if (!membership.success) {
    return {
      valid: false,
      code: "invalid_membership_row",
      message: "Membership row failed the persistence contract."
    };
  }

  if (account.data.accountId !== membership.data.accountId) {
    return {
      valid: false,
      code: "account_id_mismatch",
      message: "Membership rows must stay scoped to their owning account."
    };
  }

  if (account.data.accountKind !== membership.data.accountKind) {
    return {
      valid: false,
      code: "account_kind_reclassification",
      message: "Membership account kind must match the account row and must not be inferred from labels."
    };
  }

  if (account.data.synthetic !== membership.data.synthetic) {
    return {
      valid: false,
      code: "synthetic_reclassification",
      message: "Membership synthetic boundary must match the account row."
    };
  }

  return { valid: true };
}
