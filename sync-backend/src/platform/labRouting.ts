import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe routing identifier.");

export const labRoutingModeSchema = z.enum(["unmanaged_lab", "caseproof_lab", "in_house_lab"]);

export const labRoutingTargetSchema = z
  .object({
    targetLabId: boundedIdentifier,
    targetLabAccountId: boundedIdentifier.nullable().default(null),
    routingMode: labRoutingModeSchema,
    caseproofEnabled: z.boolean().default(false),
    caseproofVerified: z.boolean().default(false),
    ownerApprovedExternalExchange: z.boolean().default(false)
  })
  .strict();

export const labRoutingRequestSchema = z
  .object({
    sourceAccount: accountScopeSchema,
    targetLab: labRoutingTargetSchema
  })
  .strict();

export type LabRoutingMode = z.infer<typeof labRoutingModeSchema>;
export type LabRoutingTarget = z.infer<typeof labRoutingTargetSchema>;
export type LabRoutingRequest = z.infer<typeof labRoutingRequestSchema>;

export type LabRoutingIssueCode =
  | "invalid_routing_request"
  | "missing_source_account"
  | "missing_target_lab"
  | "unmanaged_not_exchange_eligible"
  | "caseproof_lab_not_verified"
  | "caseproof_lab_account_required"
  | "va_external_exchange_requires_approval"
  | "in_house_must_stay_internal";

export interface LabRoutingIssue {
  code: LabRoutingIssueCode;
  message: string;
}

export interface LabRoutingDecision {
  manualPacketAllowed: boolean;
  exchangeEligible: boolean;
  issues: LabRoutingIssue[];
}

export function evaluateLabRouting(input: unknown): LabRoutingDecision {
  if (typeof input !== "object" || input === null) {
    return {
      manualPacketAllowed: false,
      exchangeEligible: false,
      issues: [{ code: "invalid_routing_request", message: "Routing requires source account and target lab identity." }]
    };
  }

  const candidate = input as Record<string, unknown>;
  if (!candidate.sourceAccount) {
    return {
      manualPacketAllowed: false,
      exchangeEligible: false,
      issues: [{ code: "missing_source_account", message: "Routing requires a source account." }]
    };
  }
  if (!candidate.targetLab) {
    return {
      manualPacketAllowed: false,
      exchangeEligible: false,
      issues: [{ code: "missing_target_lab", message: "Routing requires a target lab." }]
    };
  }
  if (typeof candidate.targetLab === "object" && candidate.targetLab !== null) {
    const targetLab = candidate.targetLab as Record<string, unknown>;
    if (typeof targetLab.targetLabId !== "string" || targetLab.targetLabId.trim().length === 0) {
      return {
        manualPacketAllowed: false,
        exchangeEligible: false,
        issues: [{ code: "missing_target_lab", message: "Routing requires a target lab." }]
      };
    }
  }

  const parsed = labRoutingRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      manualPacketAllowed: false,
      exchangeEligible: false,
      issues: [{ code: "invalid_routing_request", message: "Routing requires source account and target lab identity." }]
    };
  }

  return evaluateParsedLabRouting(parsed.data);
}

export function canPrepareManualPacket(input: unknown): boolean {
  return evaluateLabRouting(input).manualPacketAllowed;
}

export function canUseSeamlessCaseProofExchange(input: unknown): boolean {
  return evaluateLabRouting(input).exchangeEligible;
}

function evaluateParsedLabRouting(request: LabRoutingRequest): LabRoutingDecision {
  const issues: LabRoutingIssue[] = [];
  const { sourceAccount, targetLab } = request;

  if (targetLab.routingMode === "unmanaged_lab") {
    issues.push({
      code: "unmanaged_not_exchange_eligible",
      message: "Unmanaged labs can receive manual case packets but are not eligible for automatic exchange."
    });
  }

  if (targetLab.routingMode === "caseproof_lab") {
    if (!targetLab.caseproofEnabled || !targetLab.caseproofVerified) {
      issues.push({
        code: "caseproof_lab_not_verified",
        message: "CaseProof lab exchange requires a verified CaseProof-enabled target lab."
      });
    }
    if (targetLab.targetLabAccountId === null) {
      issues.push({
        code: "caseproof_lab_account_required",
        message: "CaseProof lab exchange requires a target lab account."
      });
    }
    if (sourceAccount.accountKind === "va_clinic" && !targetLab.ownerApprovedExternalExchange) {
      issues.push({
        code: "va_external_exchange_requires_approval",
        message: "VA clinic external exchange requires explicit owner policy approval."
      });
    }
  }

  if (targetLab.routingMode === "in_house_lab" && targetLab.targetLabAccountId !== null) {
    if (targetLab.targetLabAccountId !== sourceAccount.accountId) {
      issues.push({
        code: "in_house_must_stay_internal",
        message: "In-house lab routing must stay inside the source account."
      });
    }
  }

  const exchangeEligible =
    targetLab.routingMode === "caseproof_lab" &&
    targetLab.caseproofEnabled &&
    targetLab.caseproofVerified &&
    targetLab.targetLabAccountId !== null &&
    (sourceAccount.accountKind !== "va_clinic" || targetLab.ownerApprovedExternalExchange);

  return {
    manualPacketAllowed:
      targetLab.routingMode === "unmanaged_lab" ||
      targetLab.routingMode === "in_house_lab" ||
      exchangeEligible,
    exchangeEligible,
    issues
  };
}

export function requiresExternalExchangeApproval(sourceAccount: AccountScope, routingMode: LabRoutingMode): boolean {
  return sourceAccount.accountKind === "va_clinic" && routingMode === "caseproof_lab";
}
