import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import {
  evaluateLabRouting,
  labRoutingModeSchema,
  type LabRoutingDecision,
  type LabRoutingMode,
  type LabRoutingTarget
} from "./labRouting";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe lab directory identifier.");
const boundedDisplayName = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 .,&'()/-]{0,159}$/u, "Expected a safe lab display name.");

export const labDirectoryEntryKindSchema = labRoutingModeSchema;
export const caseProofLabVerificationStatusSchema = z.enum([
  "verified",
  "pending",
  "revoked",
  "not_applicable"
]);
export const labConnectionStatusSchema = z.enum([
  "active",
  "inactive",
  "pending_invite",
  "blocked",
  "not_connected"
]);

export const labDirectoryEntrySchema = z
  .object({
    labId: boundedIdentifier,
    displayName: boundedDisplayName,
    entryKind: labDirectoryEntryKindSchema,
    connectionStatus: labConnectionStatusSchema,
    caseProofVerificationStatus: caseProofLabVerificationStatusSchema,
    owningAccountId: boundedIdentifier.nullable().default(null),
    linkedCaseProofAccountId: boundedIdentifier.nullable().default(null),
    createdByAccountId: boundedIdentifier,
    synthetic: z.boolean()
  })
  .strict()
  .superRefine((entry, context) => {
    if (entry.entryKind === "caseproof_lab" && entry.caseProofVerificationStatus === "not_applicable") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["caseProofVerificationStatus"],
        message: "CaseProof labs require a CaseProof verification status."
      });
    }

    if (entry.entryKind !== "caseproof_lab" && entry.caseProofVerificationStatus !== "not_applicable") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["caseProofVerificationStatus"],
        message: "Only CaseProof lab entries may carry CaseProof verification status."
      });
    }

    if (entry.entryKind === "in_house_lab" && entry.owningAccountId === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["owningAccountId"],
        message: "In-house lab entries require an owning account."
      });
    }

    if (entry.entryKind !== "in_house_lab" && entry.owningAccountId !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["owningAccountId"],
        message: "External lab entries must not be treated as owned in-house labs."
      });
    }

    if (entry.entryKind !== "caseproof_lab" && entry.linkedCaseProofAccountId !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linkedCaseProofAccountId"],
        message: "Only CaseProof lab entries may link a CaseProof account."
      });
    }

    if (entry.entryKind === "caseproof_lab" && entry.linkedCaseProofAccountId === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linkedCaseProofAccountId"],
        message: "CaseProof lab entries require a linked CaseProof account."
      });
    }
  });

export type LabDirectoryEntryKind = z.infer<typeof labDirectoryEntryKindSchema>;
export type CaseProofLabVerificationStatus = z.infer<typeof caseProofLabVerificationStatusSchema>;
export type LabConnectionStatus = z.infer<typeof labConnectionStatusSchema>;
export type LabDirectoryEntry = z.infer<typeof labDirectoryEntrySchema>;

export type LabDirectoryIssueCode =
  | "invalid_lab_directory_entry"
  | "display_only_untrusted_identity"
  | "caseproof_lab_not_verified"
  | "lab_connection_not_active"
  | "unmanaged_not_exchange_eligible"
  | "in_house_must_stay_internal"
  | "va_external_exchange_requires_approval"
  | "created_by_account_mismatch"
  | "synthetic_entry_not_production_routeable"
  | "directory_does_not_override_account_or_packet_rules";

export interface LabDirectoryIssue {
  code: LabDirectoryIssueCode;
  message: string;
}

export interface LabDirectoryValidationResult {
  valid: boolean;
  entry: LabDirectoryEntry | null;
  issues: LabDirectoryIssue[];
}

export interface LabDirectoryRoutingEvaluation {
  entryValid: boolean;
  entry: LabDirectoryEntry | null;
  targetLab: LabRoutingTarget | null;
  manualSelectable: boolean;
  seamlessExchangeCandidate: boolean;
  routingDecision: LabRoutingDecision;
  issues: LabDirectoryIssue[];
}

export function validateLabDirectoryEntry(entryInput: unknown): LabDirectoryValidationResult {
  const parsed = labDirectoryEntrySchema.safeParse(entryInput);
  if (!parsed.success) {
    return {
      valid: false,
      entry: null,
      issues: [{ code: "invalid_lab_directory_entry", message: "Lab directory entry failed contract validation." }]
    };
  }

  return { valid: true, entry: parsed.data, issues: [] };
}

export function normalizeLabDirectoryEntry(entryInput: unknown): LabDirectoryEntry | null {
  return validateLabDirectoryEntry(entryInput).entry;
}

export function isVerifiedCaseProofLab(entryInput: unknown): boolean {
  const entry = normalizeLabDirectoryEntry(entryInput);
  return !!entry && entry.entryKind === "caseproof_lab" && entry.caseProofVerificationStatus === "verified";
}

export function isManualLabSelectable(entryInput: unknown): boolean {
  const entry = normalizeLabDirectoryEntry(entryInput);
  if (!entry || entry.connectionStatus === "blocked" || entry.connectionStatus === "inactive") {
    return false;
  }

  return (
    entry.entryKind === "unmanaged_lab" ||
    entry.entryKind === "in_house_lab" ||
    isSeamlessExchangeLabCandidate(entry)
  );
}

export function isSeamlessExchangeLabCandidate(entryInput: unknown): boolean {
  const entry = normalizeLabDirectoryEntry(entryInput);
  return !!entry &&
    entry.entryKind === "caseproof_lab" &&
    entry.connectionStatus === "active" &&
    entry.caseProofVerificationStatus === "verified" &&
    entry.linkedCaseProofAccountId !== null;
}

export function resolveLabRoutingModeFromDirectoryEntry(entryInput: unknown): LabRoutingMode | null {
  const entry = normalizeLabDirectoryEntry(entryInput);
  return entry?.entryKind ?? null;
}

export function buildLabRoutingTargetFromDirectoryEntry(
  entryInput: unknown,
  options: { ownerApprovedExternalExchange?: boolean } = {}
): LabRoutingTarget | null {
  const entry = normalizeLabDirectoryEntry(entryInput);
  if (!entry) {
    return null;
  }

  return {
    targetLabId: entry.labId,
    targetLabAccountId: entry.entryKind === "caseproof_lab"
      ? entry.linkedCaseProofAccountId
      : entry.entryKind === "in_house_lab"
        ? entry.owningAccountId
        : null,
    routingMode: entry.entryKind,
    caseproofEnabled: isSeamlessExchangeLabCandidate(entry),
    caseproofVerified: isSeamlessExchangeLabCandidate(entry),
    ownerApprovedExternalExchange: options.ownerApprovedExternalExchange === true
  };
}

export function evaluateLabDirectoryRouting(
  input: {
    sourceAccount: AccountScope;
    entry: unknown;
    ownerApprovedExternalExchange?: boolean;
  }
): LabDirectoryRoutingEvaluation {
  const sourceParse = accountScopeSchema.safeParse(input.sourceAccount);
  const validation = validateLabDirectoryEntry(input.entry);
  if (!sourceParse.success || !validation.entry) {
    return {
      entryValid: false,
      entry: null,
      targetLab: null,
      manualSelectable: false,
      seamlessExchangeCandidate: false,
      routingDecision: {
        manualPacketAllowed: false,
        exchangeEligible: false,
        issues: [{ code: "invalid_routing_request", message: "Routing requires source account and target lab identity." }]
      },
      issues: validation.issues.length > 0
        ? validation.issues
        : [{ code: "invalid_lab_directory_entry", message: "Lab directory routing requires a valid source account." }]
    };
  }

  const entry = validation.entry;
  const targetLab = buildLabRoutingTargetFromDirectoryEntry(entry, {
    ownerApprovedExternalExchange: input.ownerApprovedExternalExchange
  });
  const directoryIssues = evaluateDirectoryPolicyIssues(entry, sourceParse.data, input.ownerApprovedExternalExchange === true);
  const routingDecision = evaluateLabRouting({
    sourceAccount: sourceParse.data,
    targetLab
  });
  const directoryBlocksRouting = directoryIssues.some(isDirectoryRoutingBlocker);

  return {
    entryValid: true,
    entry,
    targetLab,
    manualSelectable: !directoryBlocksRouting && isManualLabSelectable(entry),
    seamlessExchangeCandidate: !directoryBlocksRouting && isSeamlessExchangeLabCandidate(entry),
    routingDecision: directoryBlocksRouting
      ? {
          manualPacketAllowed: false,
          exchangeEligible: false,
          issues: routingDecision.issues
        }
      : routingDecision,
    issues: [
      ...directoryIssues,
      {
        code: "display_only_untrusted_identity",
        message: "Lab display name is not trusted identity and must not override directory verification."
      },
      {
        code: "directory_does_not_override_account_or_packet_rules",
        message: "Directory metadata does not override account isolation, routing policy, or packet completeness."
      }
    ]
  };
}

export function buildUnmanagedLabDirectoryCandidateFromDisplayName(input: {
  labId: string;
  displayName: string;
  createdByAccountId: string;
  synthetic?: boolean;
}): LabDirectoryValidationResult {
  return validateLabDirectoryEntry({
    labId: input.labId,
    displayName: input.displayName,
    entryKind: "unmanaged_lab",
    connectionStatus: "not_connected",
    caseProofVerificationStatus: "not_applicable",
    owningAccountId: null,
    linkedCaseProofAccountId: null,
    createdByAccountId: input.createdByAccountId,
    synthetic: input.synthetic === true
  });
}

function evaluateDirectoryPolicyIssues(
  entry: LabDirectoryEntry,
  sourceAccount: AccountScope,
  ownerApprovedExternalExchange: boolean
): LabDirectoryIssue[] {
  const issues: LabDirectoryIssue[] = [];

  if (entry.createdByAccountId !== sourceAccount.accountId) {
    issues.push({
      code: "created_by_account_mismatch",
      message: "Lab directory entry must be created by the active source account before routing."
    });
  }

  if (entry.synthetic && sourceAccount.accountKind !== "demo") {
    issues.push({
      code: "synthetic_entry_not_production_routeable",
      message: "Synthetic lab directory entries must stay out of production routing."
    });
  }

  if (entry.entryKind === "caseproof_lab") {
    if (entry.caseProofVerificationStatus !== "verified") {
      issues.push({
        code: "caseproof_lab_not_verified",
        message: "CaseProof lab directory entries must be verified before seamless exchange."
      });
    }
    if (entry.connectionStatus !== "active") {
      issues.push({
        code: "lab_connection_not_active",
        message: "CaseProof lab directory entries must be active before seamless exchange."
      });
    }
    if (sourceAccount.accountKind === "va_clinic" && !ownerApprovedExternalExchange) {
      issues.push({
        code: "va_external_exchange_requires_approval",
        message: "VA clinic external exchange requires explicit owner policy approval."
      });
    }
  }

  if (entry.entryKind === "unmanaged_lab") {
    issues.push({
      code: "unmanaged_not_exchange_eligible",
      message: "Unmanaged labs can be selected for manual packets but are not seamless exchange targets."
    });
  }

  if (entry.entryKind === "in_house_lab") {
    issues.push({
      code: "in_house_must_stay_internal",
      message: "In-house labs stay internal and are not external CaseProof exchange targets."
    });
  }

  if (entry.connectionStatus === "blocked" || entry.connectionStatus === "inactive") {
    issues.push({
      code: "lab_connection_not_active",
      message: "Blocked or inactive lab directory entries fail closed."
    });
  }

  return issues;
}

function isDirectoryRoutingBlocker(issue: LabDirectoryIssue): boolean {
  return (
    issue.code === "caseproof_lab_not_verified" ||
    issue.code === "lab_connection_not_active" ||
    issue.code === "created_by_account_mismatch" ||
    issue.code === "synthetic_entry_not_production_routeable"
  );
}
