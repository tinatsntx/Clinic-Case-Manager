import { z } from "zod";
import { accountScopeSchema, assertSameAccountAccess, type AccountScope } from "./accountIsolation";
import {
  evaluateLabRouting,
  labRoutingModeSchema,
  labRoutingTargetSchema,
  type LabRoutingRequest
} from "./labRouting";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe case-packet identifier.");

const boundedText = (max: number) => z.string().trim().min(1).max(max);
const nullableBoundedText = (max: number) => z.string().trim().min(1).max(max).nullable().default(null);
const nullableIsoDateTime = z
  .string()
  .refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
    message: "Expected ISO 8601 date-time string."
  })
  .nullable()
  .default(null);

export const requirementStatusSchema = z.enum(["missing", "received", "waived", "not_applicable"]);

export const casePacketRequirementSchema = z
  .object({
    requirementKey: boundedIdentifier,
    status: requirementStatusSchema,
    waiverReason: nullableBoundedText(240)
  })
  .strict();

export const casePacketBaseSchema = z
  .object({
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    routingMode: labRoutingModeSchema,
    patientDisplayKey: boundedText(120),
    providerName: boundedText(160),
    caseType: boundedText(120),
    product: nullableBoundedText(160),
    tooth: nullableBoundedText(40),
    shade: nullableBoundedText(40),
    requestedReturnDate: nullableIsoDateTime,
    doctorCaseId: nullableBoundedText(120),
    requirementSummary: z.array(casePacketRequirementSchema).max(80).default([])
  })
  .strict();

export const casePacketSchema = casePacketBaseSchema
  .superRefine((value, context) => {
    duplicateRequirementEntries(value.requirementSummary).forEach(({ index }) => {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["requirementSummary", index, "requirementKey"],
        message: "Requirement keys must be unique within a case packet."
      });
    });
    value.requirementSummary.forEach((requirement, index) => {
      if (requirement.status === "waived" && requirement.waiverReason === null) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["requirementSummary", index, "waiverReason"],
          message: "Waived requirements require a waiver reason."
        });
      }
    });
  });

export type RequirementStatus = z.infer<typeof requirementStatusSchema>;
export type CasePacketRequirement = z.infer<typeof casePacketRequirementSchema>;
export type CasePacket = z.infer<typeof casePacketSchema>;

export type CasePacketFieldKey =
  | "patientDisplayKey"
  | "providerName"
  | "caseType"
  | "product"
  | "tooth"
  | "shade"
  | "requestedReturnDate"
  | "doctorCaseId";

export type CasePacketIssueCode =
  | "invalid_case_packet"
  | "duplicate_requirement_key"
  | "missing_required_field"
  | "missing_required_requirement"
  | "waiver_reason_required"
  | "source_account_mismatch"
  | "routing_not_exchange_eligible";

export interface CasePacketIssue {
  code: CasePacketIssueCode;
  field?: CasePacketFieldKey;
  requirementKey?: string;
  message: string;
}

export interface CasePacketCompletenessResult {
  ready: boolean;
  issues: CasePacketIssue[];
}

export interface CasePacketExchangeEligibilityResult {
  eligible: boolean;
  issues: CasePacketIssue[];
}

export interface CasePacketExchangeEligibilityInput {
  accountScope: AccountScope;
  packet: CasePacket;
  targetLab: z.infer<typeof labRoutingTargetSchema>;
}

export function validateCasePacket(input: unknown): CasePacketCompletenessResult {
  const parsed = casePacketBaseSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ready: false,
      issues: [{ code: "invalid_case_packet", message: "Case packet failed contract validation." }]
    };
  }

  return validateRequirementSummary(parsed.data.requirementSummary);
}

export function evaluateCasePacketCompleteness(
  packetInput: unknown,
  requiredFields: CasePacketFieldKey[],
  requiredRequirementKeys: string[]
): CasePacketCompletenessResult {
  const parsed = casePacketBaseSchema.safeParse(packetInput);
  if (!parsed.success) {
    return {
      ready: false,
      issues: [{ code: "invalid_case_packet", message: "Case packet failed contract validation." }]
    };
  }

  const packet = parsed.data;
  const requirementValidation = validateRequirementSummary(packet.requirementSummary);
  const duplicateIssues = requirementValidation.issues.filter(
    (issue) => issue.code === "duplicate_requirement_key"
  );
  if (duplicateIssues.length > 0) {
    return { ready: false, issues: duplicateIssues };
  }
  const issues: CasePacketIssue[] = [...requirementValidation.issues];

  for (const field of requiredFields) {
    if (!hasPacketField(packet, field)) {
      issues.push({
        code: "missing_required_field",
        field,
        message: `${field} is required for this case packet.`
      });
    }
  }

  const requirements = new Map(packet.requirementSummary.map((requirement) => [requirement.requirementKey, requirement]));
  for (const requirementKey of requiredRequirementKeys) {
    const requirement = requirements.get(requirementKey);
    if (!requirement || requirement.status === "missing") {
      issues.push({
        code: "missing_required_requirement",
        requirementKey,
        message: `${requirementKey} is required and has not been received or waived.`
      });
    }
  }

  return { ready: issues.length === 0, issues };
}

export function evaluateCasePacketExchangeEligibility(
  input: CasePacketExchangeEligibilityInput
): CasePacketExchangeEligibilityResult {
  const accountParse = accountScopeSchema.safeParse(input.accountScope);
  const packetParse = casePacketSchema.safeParse(input.packet);
  if (!accountParse.success || !packetParse.success) {
    return {
      eligible: false,
      issues: [{ code: "invalid_case_packet", message: "Case packet exchange eligibility requires valid account scope and packet." }]
    };
  }

  const sameAccount = assertSameAccountAccess(accountParse.data, packetParse.data.sourceAccountId);
  if (!sameAccount.allowed) {
    return {
      eligible: false,
      issues: [
        {
          code: "source_account_mismatch",
          message: "Case packet source account must match the active account scope."
        }
      ]
    };
  }

  const routingRequest: LabRoutingRequest = {
    sourceAccount: accountParse.data,
    targetLab: {
      ...input.targetLab,
      targetLabId: packetParse.data.targetLabId,
      routingMode: packetParse.data.routingMode
    }
  };

  const routing = evaluateLabRouting(routingRequest);
  if (!routing.exchangeEligible) {
    return {
      eligible: false,
      issues: [
        {
          code: "routing_not_exchange_eligible",
          message: "Case packet routing is not eligible for automatic CaseProof exchange."
        }
      ]
    };
  }

  return { eligible: true, issues: [] };
}

export function isCasePacketExchangeEligible(input: CasePacketExchangeEligibilityInput): boolean {
  return evaluateCasePacketExchangeEligibility(input).eligible;
}

function validateRequirementSummary(requirements: CasePacketRequirement[]): CasePacketCompletenessResult {
  const issues: CasePacketIssue[] = duplicateRequirementEntries(requirements).map(
    ({ requirementKey }) => ({
      code: "duplicate_requirement_key",
      requirementKey,
      message: "Requirement keys must be unique within a case packet."
    })
  );
  requirements.forEach((requirement) => {
    if (requirement.status === "waived" && requirement.waiverReason === null) {
      issues.push({
        code: "waiver_reason_required",
        requirementKey: requirement.requirementKey,
        message: "Waived requirements require a waiver reason."
      });
    }
  });

  return { ready: issues.length === 0, issues };
}

function duplicateRequirementEntries(
  requirements: readonly CasePacketRequirement[]
): readonly { index: number; requirementKey: string }[] {
  const seen = new Set<string>();
  const duplicates: { index: number; requirementKey: string }[] = [];
  requirements.forEach((requirement, index) => {
    if (seen.has(requirement.requirementKey)) {
      duplicates.push({ index, requirementKey: requirement.requirementKey });
    }
    seen.add(requirement.requirementKey);
  });
  return duplicates;
}

function hasPacketField(packet: CasePacket, field: CasePacketFieldKey): boolean {
  const value = packet[field];
  return typeof value === "string" && value.trim().length > 0;
}
