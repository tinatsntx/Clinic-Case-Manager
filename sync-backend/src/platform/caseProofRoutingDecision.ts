import { z } from "zod";
import { accountScopeSchema } from "./accountIsolation";
import { casePacketBaseSchema, type CasePacket } from "./casePacket";
import {
  reviewCasePacketWithTemplate,
  type CasePacketReviewResult
} from "./casePacketReview";
import {
  getRequirementTemplate,
  type CaseProofTemplateKey
} from "./caseRequirementTemplates";
import {
  evaluateLabDirectoryRouting,
  labDirectoryEntrySchema,
  type LabDirectoryEntry,
  type LabDirectoryIssue
} from "./labDirectory";
import type { LabRoutingMode } from "./labRouting";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe routing decision identifier.");

export const caseProofRoutingDecisionStatusSchema = z.enum([
  "blocked",
  "manual_packet_only",
  "draft_missing_info",
  "seamless_exchange_candidate",
  "in_house_internal",
  "human_review_required"
]);

export const caseProofRoutingReasonCodeSchema = z.enum([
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

export type CaseProofRoutingDecisionStatus = z.infer<typeof caseProofRoutingDecisionStatusSchema>;
export type CaseProofRoutingReasonCode = z.infer<typeof caseProofRoutingReasonCodeSchema>;

export interface CaseProofRoutingDecision {
  decisionId: string;
  packetId: string;
  sourceAccountId: string;
  targetLabId: string;
  decisionStatus: CaseProofRoutingDecisionStatus;
  routingMode: LabRoutingMode;
  manualPacketAllowed: boolean;
  seamlessExchangeEligible: boolean;
  missingInfoDraftAvailable: boolean;
  humanReviewRequired: true;
  autonomousSendAllowed: false;
  productionApprovalAllowed: false;
  reasonCodes: CaseProofRoutingReasonCode[];
}

export interface CaseProofRoutingDecisionInput {
  accountScope: unknown;
  labDirectoryEntry: unknown;
  casePacket: unknown;
  templateKey: CaseProofTemplateKey;
  decisionId?: string;
  draftId?: string;
  ownerApprovedExternalExchange?: boolean;
}

interface ParsedDecisionInput {
  accountScope: z.infer<typeof accountScopeSchema>;
  labDirectoryEntry: LabDirectoryEntry;
  casePacket: CasePacket;
}

export function decideCaseProofRouting(input: CaseProofRoutingDecisionInput): CaseProofRoutingDecision {
  const accountParse = accountScopeSchema.safeParse(input.accountScope);
  const labParse = labDirectoryEntrySchema.safeParse(input.labDirectoryEntry);
  const packetParse = casePacketBaseSchema.safeParse(input.casePacket);
  const templateValid = isKnownTemplate(input.templateKey);

  const fallback = buildFallback(input, accountParse.data, labParse.data, packetParse.data);
  const baseReasons: CaseProofRoutingReasonCode[] = [
    "human_review_required",
    "autonomous_send_forbidden",
    "production_approval_forbidden"
  ];

  if (!accountParse.success) {
    return buildDecision({
      fallback,
      decisionStatus: "blocked",
      routingMode: fallback.routingMode,
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: ["invalid_account_scope", ...baseReasons]
    });
  }

  if (!labParse.success) {
    return buildDecision({
      fallback,
      decisionStatus: "blocked",
      routingMode: fallback.routingMode,
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: ["invalid_lab_directory_entry", ...baseReasons]
    });
  }

  if (!packetParse.success) {
    return buildDecision({
      fallback,
      decisionStatus: "blocked",
      routingMode: fallback.routingMode,
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: ["invalid_case_packet", ...baseReasons]
    });
  }

  if (!templateValid) {
    return buildDecision({
      fallback,
      decisionStatus: "blocked",
      routingMode: fallback.routingMode,
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: ["invalid_template", ...baseReasons]
    });
  }

  const parsed: ParsedDecisionInput = {
    accountScope: accountParse.data,
    labDirectoryEntry: labParse.data,
    casePacket: packetParse.data
  };

  const identityIssue = evaluatePacketAndDirectoryIdentity(parsed);
  if (identityIssue) {
    return buildDecision({
      fallback,
      decisionStatus: "blocked",
      routingMode: parsed.labDirectoryEntry.entryKind,
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: [identityIssue, ...baseReasons]
    });
  }

  const directoryEvaluation = evaluateLabDirectoryRouting({
    sourceAccount: parsed.accountScope,
    entry: parsed.labDirectoryEntry,
    ownerApprovedExternalExchange: input.ownerApprovedExternalExchange
  });
  const directoryReasonCodes = mapDirectoryIssues(directoryEvaluation.issues);
  const routingReasonCodes = mapRoutingIssues(directoryEvaluation.routingDecision.issues);
  const directoryBlocks = directoryReasonCodes.some((reasonCode) =>
    reasonCode === "account_scope_blocked" ||
    reasonCode === "va_external_exchange_not_approved" ||
    reasonCode === "lab_not_connected" ||
    reasonCode === "lab_not_verified_caseproof"
  ) || routingReasonCodes.some((reasonCode) => reasonCode === "account_scope_blocked") ||
    !directoryEvaluation.routingDecision.manualPacketAllowed;

  if (directoryBlocks) {
    return buildDecision({
      fallback,
      decisionStatus: "blocked",
      routingMode: parsed.labDirectoryEntry.entryKind,
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: [...directoryReasonCodes, ...routingReasonCodes, ...baseReasons]
    });
  }

  const packetReview = reviewCasePacketWithTemplate(parsed.casePacket, input.templateKey, {
    accountScope: parsed.accountScope,
    targetLabAccountId: directoryEvaluation.targetLab?.targetLabAccountId ?? null,
    targetLabVerifiedCaseProof: directoryEvaluation.seamlessExchangeCandidate,
    ownerApprovedExternalExchange: input.ownerApprovedExternalExchange,
    draftId: input.draftId
  });

  if (packetReview.reviewStatus === "invalid_packet") {
    return buildDecision({
      fallback,
      decisionStatus: "blocked",
      routingMode: parsed.labDirectoryEntry.entryKind,
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: ["invalid_case_packet", ...baseReasons]
    });
  }

  if (packetReview.reviewStatus === "blocked_by_scope") {
    return buildDecision({
      fallback,
      decisionStatus: "blocked",
      routingMode: parsed.labDirectoryEntry.entryKind,
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: ["account_scope_blocked", ...baseReasons]
    });
  }

  const reviewReasonCodes = mapPacketReview(packetReview);
  const missingInfoDraftAvailable = packetReview.missingInfoDraft !== null;

  if (parsed.labDirectoryEntry.entryKind === "unmanaged_lab" && parsed.labDirectoryEntry.connectionStatus === "pending_invite") {
    return buildDecision({
      fallback,
      decisionStatus: "human_review_required",
      routingMode: "unmanaged_lab",
      manualPacketAllowed: false,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable,
      reasonCodes: [...directoryReasonCodes, ...reviewReasonCodes, ...baseReasons]
    });
  }

  if (parsed.labDirectoryEntry.entryKind === "in_house_lab") {
    return buildDecision({
      fallback,
      decisionStatus: "in_house_internal",
      routingMode: "in_house_lab",
      manualPacketAllowed: packetReview.manualPacketAllowed && directoryEvaluation.manualSelectable,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable,
      reasonCodes: [...directoryReasonCodes, ...reviewReasonCodes, ...baseReasons]
    });
  }

  if (missingInfoDraftAvailable) {
    return buildDecision({
      fallback,
      decisionStatus: "draft_missing_info",
      routingMode: parsed.labDirectoryEntry.entryKind,
      manualPacketAllowed: packetReview.manualPacketAllowed && directoryEvaluation.manualSelectable,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: true,
      reasonCodes: [...directoryReasonCodes, ...reviewReasonCodes, ...baseReasons]
    });
  }

  if (directoryEvaluation.seamlessExchangeCandidate && packetReview.exchangeEligible) {
    return buildDecision({
      fallback,
      decisionStatus: "seamless_exchange_candidate",
      routingMode: "caseproof_lab",
      manualPacketAllowed: packetReview.manualPacketAllowed,
      seamlessExchangeEligible: true,
      missingInfoDraftAvailable: false,
      reasonCodes: [...directoryReasonCodes, ...reviewReasonCodes, "seamless_exchange_candidate", ...baseReasons]
    });
  }

  if (parsed.labDirectoryEntry.entryKind === "unmanaged_lab") {
    return buildDecision({
      fallback,
      decisionStatus: "manual_packet_only",
      routingMode: "unmanaged_lab",
      manualPacketAllowed: packetReview.manualPacketAllowed && directoryEvaluation.manualSelectable,
      seamlessExchangeEligible: false,
      missingInfoDraftAvailable: false,
      reasonCodes: [...directoryReasonCodes, ...reviewReasonCodes, ...baseReasons]
    });
  }

  return buildDecision({
    fallback,
    decisionStatus: "human_review_required",
    routingMode: parsed.labDirectoryEntry.entryKind,
    manualPacketAllowed: packetReview.manualPacketAllowed && directoryEvaluation.manualSelectable,
    seamlessExchangeEligible: false,
    missingInfoDraftAvailable: false,
    reasonCodes: [...directoryReasonCodes, ...reviewReasonCodes, ...baseReasons]
  });
}

function isKnownTemplate(templateKey: CaseProofTemplateKey): boolean {
  try {
    getRequirementTemplate(templateKey);
    return true;
  } catch {
    return false;
  }
}

function evaluatePacketAndDirectoryIdentity(input: ParsedDecisionInput): CaseProofRoutingReasonCode | null {
  if (input.casePacket.sourceAccountId !== input.accountScope.accountId) {
    return "account_scope_blocked";
  }
  if (input.accountScope.accountKind === "demo" && !input.labDirectoryEntry.synthetic) {
    return "account_scope_blocked";
  }
  if (
    input.labDirectoryEntry.entryKind === "in_house_lab" &&
    input.labDirectoryEntry.owningAccountId !== input.accountScope.accountId
  ) {
    return "account_scope_blocked";
  }
  if (input.casePacket.targetLabId !== input.labDirectoryEntry.labId) {
    return "invalid_case_packet";
  }
  if (input.casePacket.routingMode !== input.labDirectoryEntry.entryKind) {
    return "invalid_case_packet";
  }
  return null;
}

function mapDirectoryIssues(issues: LabDirectoryIssue[]): CaseProofRoutingReasonCode[] {
  const reasonCodes: CaseProofRoutingReasonCode[] = [];

  for (const issue of issues) {
    switch (issue.code) {
      case "created_by_account_mismatch":
      case "synthetic_entry_not_production_routeable":
        reasonCodes.push("account_scope_blocked");
        break;
      case "va_external_exchange_requires_approval":
        reasonCodes.push("va_external_exchange_not_approved");
        break;
      case "lab_connection_not_active":
        reasonCodes.push("lab_not_connected");
        break;
      case "caseproof_lab_not_verified":
        reasonCodes.push("lab_not_verified_caseproof");
        break;
      case "unmanaged_not_exchange_eligible":
        reasonCodes.push("unmanaged_lab_manual_only");
        break;
      case "in_house_must_stay_internal":
        reasonCodes.push("in_house_lab_internal_only");
        break;
      case "display_only_untrusted_identity":
      case "directory_does_not_override_account_or_packet_rules":
        break;
      default:
        reasonCodes.push("account_scope_blocked");
        break;
    }
  }

  return uniqueReasonCodes(reasonCodes);
}

function mapPacketReview(review: CasePacketReviewResult): CaseProofRoutingReasonCode[] {
  const reasonCodes: CaseProofRoutingReasonCode[] = [];

  if (review.reviewStatus === "missing_required_info") {
    reasonCodes.push("packet_missing_required_info");
  }
  if (review.missingInfoDraft !== null) {
    reasonCodes.push("missing_info_draft_available");
  }
  if (review.reviewStatus === "ready_for_human_review") {
    reasonCodes.push("packet_ready_for_human_review");
  }

  return uniqueReasonCodes(reasonCodes);
}

function mapRoutingIssues(issues: { code: string }[]): CaseProofRoutingReasonCode[] {
  const reasonCodes: CaseProofRoutingReasonCode[] = [];

  for (const issue of issues) {
    if (issue.code === "in_house_must_stay_internal") {
      reasonCodes.push("account_scope_blocked");
    }
  }

  return uniqueReasonCodes(reasonCodes);
}

function buildFallback(
  input: CaseProofRoutingDecisionInput,
  accountScope?: z.infer<typeof accountScopeSchema>,
  labDirectoryEntry?: LabDirectoryEntry,
  casePacket?: CasePacket
) {
  const packetId = casePacket?.packetId ?? "invalid_packet";
  const sourceAccountId = accountScope?.accountId ?? casePacket?.sourceAccountId ?? "invalid_account";
  const targetLabId = labDirectoryEntry?.labId ?? casePacket?.targetLabId ?? "invalid_lab";
  const routingMode = labDirectoryEntry?.entryKind ?? casePacket?.routingMode ?? "unmanaged_lab";
  const safeTemplateKey = getSafeTemplateKey(input.templateKey);
  const generatedDecisionId = `decision:${packetId}:${targetLabId}:${safeTemplateKey}`;
  const parsedDecisionId = boundedIdentifier.safeParse(input.decisionId);
  return {
    decisionId: parsedDecisionId.success ? parsedDecisionId.data : generatedDecisionId,
    packetId,
    sourceAccountId,
    targetLabId,
    routingMode
  };
}

function getSafeTemplateKey(templateKey: CaseProofTemplateKey): string {
  return isKnownTemplate(templateKey) ? templateKey : "invalid_template";
}

function buildDecision(input: {
  fallback: ReturnType<typeof buildFallback>;
  decisionStatus: CaseProofRoutingDecisionStatus;
  routingMode: LabRoutingMode;
  manualPacketAllowed: boolean;
  seamlessExchangeEligible: boolean;
  missingInfoDraftAvailable: boolean;
  reasonCodes: CaseProofRoutingReasonCode[];
}): CaseProofRoutingDecision {
  return {
    decisionId: input.fallback.decisionId,
    packetId: input.fallback.packetId,
    sourceAccountId: input.fallback.sourceAccountId,
    targetLabId: input.fallback.targetLabId,
    decisionStatus: input.decisionStatus,
    routingMode: input.routingMode,
    manualPacketAllowed: input.manualPacketAllowed,
    seamlessExchangeEligible: input.seamlessExchangeEligible,
    missingInfoDraftAvailable: input.missingInfoDraftAvailable,
    humanReviewRequired: true,
    autonomousSendAllowed: false,
    productionApprovalAllowed: false,
    reasonCodes: uniqueReasonCodes(input.reasonCodes)
  };
}

function uniqueReasonCodes(reasonCodes: CaseProofRoutingReasonCode[]): CaseProofRoutingReasonCode[] {
  return Array.from(new Set(reasonCodes));
}
