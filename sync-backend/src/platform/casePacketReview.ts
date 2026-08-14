import type { AccountScope } from "./accountIsolation";
import {
  casePacketBaseSchema,
  evaluateCasePacketCompleteness,
  validateCasePacket,
  type CasePacket,
  type CasePacketIssue
} from "./casePacket";
import {
  evaluateTemplateRequirements,
  getRequirementTemplate,
  type CaseProofTemplateKey
} from "./caseRequirementTemplates";
import { evaluateLabRouting, type LabRoutingTarget } from "./labRouting";

export type CasePacketReviewStatus =
  | "ready_for_human_review"
  | "missing_required_info"
  | "blocked_by_scope"
  | "invalid_packet";

export type CasePacketReviewIssueCode =
  | "missing_required_requirement"
  | "missing_waiver_reason"
  | "template_not_applicable"
  | "packet_invalid"
  | "account_scope_blocked"
  | "routing_not_exchange_eligible"
  | "human_review_required";

export interface CasePacketReviewIssue {
  code: CasePacketReviewIssueCode;
  requirementKey?: string;
  message: string;
}

export interface MissingInfoRequestDraft {
  draftId: string;
  packetId: string;
  templateKey: CaseProofTemplateKey;
  targetLabId: string;
  sourceAccountId: string;
  missingRequirementKeys: string[];
  recommendedRequirementKeys: string[];
  messagePreview: string;
  createdBy: "system_draft";
  sendState: "draft_only";
}

export interface CasePacketReviewResult {
  packetId: string;
  templateKey: CaseProofTemplateKey;
  reviewStatus: CasePacketReviewStatus;
  issues: CasePacketReviewIssue[];
  missingInfoDraft: MissingInfoRequestDraft | null;
  exchangeEligible: boolean;
  manualPacketAllowed: boolean;
  routingExchangeEligible: boolean;
  routingManualPacketAllowed: boolean;
}

export interface CasePacketReviewOptions {
  accountScope: AccountScope;
  targetLabAccountId?: string | null;
  targetLabVerifiedCaseProof?: boolean;
  ownerApprovedExternalExchange?: boolean;
  draftId?: string;
}

export function reviewCasePacketWithTemplate(
  packetInput: unknown,
  templateKey: CaseProofTemplateKey,
  options: CasePacketReviewOptions
): CasePacketReviewResult {
  const parsed = casePacketBaseSchema.safeParse(packetInput);
  if (!parsed.success) {
    return {
      packetId: "invalid_packet",
      templateKey,
      reviewStatus: "invalid_packet",
      issues: [{ code: "packet_invalid", message: "Case packet failed contract validation." }],
      missingInfoDraft: null,
      exchangeEligible: false,
      manualPacketAllowed: false,
      routingExchangeEligible: false,
      routingManualPacketAllowed: false
    };
  }

  const packet = parsed.data;
  if (validateCasePacket(packet).issues.some((issue) => issue.code === "duplicate_requirement_key")) {
    return {
      packetId: packet.packetId,
      templateKey,
      reviewStatus: "invalid_packet",
      issues: [{ code: "packet_invalid", message: "Case packet failed contract validation." }],
      missingInfoDraft: null,
      exchangeEligible: false,
      manualPacketAllowed: false,
      routingExchangeEligible: false,
      routingManualPacketAllowed: false
    };
  }
  const template = safeGetTemplate(templateKey);
  if (!template) {
    return {
      packetId: packet.packetId,
      templateKey,
      reviewStatus: "invalid_packet",
      issues: [{ code: "template_not_applicable", message: "Unknown CaseProof requirement template." }],
      missingInfoDraft: null,
      exchangeEligible: false,
      manualPacketAllowed: false,
      routingExchangeEligible: false,
      routingManualPacketAllowed: false
    };
  }

  const templateResult = safeEvaluateTemplate(templateKey, packet);
  const routing = evaluateRouting(packet, options);
  const scopeBlocked = options.accountScope.accountId !== packet.sourceAccountId;
  const mappedIssues = [...mapPacketIssues(templateResult.issues)];

  if (!routing.exchangeEligible) {
    mappedIssues.push({
      code: "routing_not_exchange_eligible",
      message: "Packet routing is not eligible for automatic CaseProof exchange."
    });
  }

  if (scopeBlocked) {
    mappedIssues.push({
      code: "account_scope_blocked",
      message: "Active account scope does not match the packet source account."
    });
  }

  mappedIssues.push(buildHumanReviewIssue());

  const missingRequirementKeys = missingKeysInTemplateOrder(templateKey, mappedIssues);
  const reviewStatus: CasePacketReviewStatus = scopeBlocked
    ? "blocked_by_scope"
    : missingRequirementKeys.length > 0
      ? "missing_required_info"
      : "ready_for_human_review";

  const reviewResult: CasePacketReviewResult = {
    packetId: packet.packetId,
    templateKey,
    reviewStatus,
    issues: mappedIssues,
    missingInfoDraft: null,
    exchangeEligible: routing.exchangeEligible && !scopeBlocked,
    manualPacketAllowed: routing.manualPacketAllowed && !scopeBlocked,
    routingExchangeEligible: routing.exchangeEligible,
    routingManualPacketAllowed: routing.manualPacketAllowed
  };

  reviewResult.missingInfoDraft = buildMissingInfoRequestDraft(reviewResult, { packet, draftId: options.draftId });
  return reviewResult;
}

export function buildMissingInfoRequestDraft(
  reviewResult: CasePacketReviewResult,
  options: { packet: CasePacket; draftId?: string }
): MissingInfoRequestDraft | null {
  const template = safeGetTemplate(reviewResult.templateKey);
  if (!template) {
    return null;
  }

  if (reviewResult.reviewStatus !== "missing_required_info") {
    return null;
  }

  const missingRequirementKeys = missingKeysInTemplateOrder(reviewResult.templateKey, reviewResult.issues);
  if (missingRequirementKeys.length === 0) {
    return null;
  }

  const recommendedRequirementKeys = template.requirements
    .filter((requirement) => requirement.importance === "recommended" || requirement.importance === "conditional")
    .map((requirement) => requirement.key);

  return {
    draftId: options.draftId ?? `draft:${reviewResult.packetId}:${reviewResult.templateKey}`,
    packetId: reviewResult.packetId,
    templateKey: reviewResult.templateKey,
    targetLabId: options.packet.targetLabId,
    sourceAccountId: options.packet.sourceAccountId,
    missingRequirementKeys,
    recommendedRequirementKeys,
    messagePreview: buildMessagePreview(missingRequirementKeys),
    createdBy: "system_draft",
    sendState: "draft_only"
  };
}

export function isCasePacketReadyForHumanReview(reviewResult: CasePacketReviewResult): boolean {
  return reviewResult.reviewStatus === "ready_for_human_review" && reviewResult.missingInfoDraft === null;
}

function safeEvaluateTemplate(templateKey: CaseProofTemplateKey, packet: CasePacket) {
  try {
    return evaluateTemplateRequirements(templateKey, packet);
  } catch {
    return {
      templateKey,
      ready: false,
      issues: [{ code: "invalid_case_packet", message: "Unknown template key." } satisfies CasePacketIssue]
    };
  }
}

function safeGetTemplate(templateKey: CaseProofTemplateKey) {
  try {
    return getRequirementTemplate(templateKey);
  } catch {
    return null;
  }
}

function buildHumanReviewIssue(): CasePacketReviewIssue {
  return {
    code: "human_review_required",
    message: "Completeness is not approval; a human must review the packet before lab action."
  };
}

function evaluateRouting(packet: CasePacket, options: CasePacketReviewOptions) {
  const targetLab: LabRoutingTarget = {
    targetLabId: packet.targetLabId,
    targetLabAccountId: options.targetLabAccountId ?? null,
    routingMode: packet.routingMode,
    caseproofEnabled: packet.routingMode === "caseproof_lab" && options.targetLabVerifiedCaseProof === true,
    caseproofVerified: packet.routingMode === "caseproof_lab" && options.targetLabVerifiedCaseProof === true,
    ownerApprovedExternalExchange: options.ownerApprovedExternalExchange === true
  };

  return evaluateLabRouting({ sourceAccount: options.accountScope, targetLab });
}

function mapPacketIssues(issues: CasePacketIssue[]): CasePacketReviewIssue[] {
  return issues.map((issue) => {
    switch (issue.code) {
      case "waiver_reason_required":
        return {
          code: "missing_waiver_reason",
          requirementKey: issue.requirementKey,
          message: issue.message
        };
      case "invalid_case_packet":
        return {
          code: "packet_invalid",
          requirementKey: issue.requirementKey,
          message: issue.message
        };
      default:
        return {
          code: "missing_required_requirement",
          requirementKey: issue.requirementKey ?? issue.field,
          message: issue.message
        };
    }
  });
}

function missingKeysInTemplateOrder(templateKey: CaseProofTemplateKey, issues: CasePacketReviewIssue[]): string[] {
  const template = safeGetTemplate(templateKey);
  if (!template) {
    return [];
  }

  const missing = new Set(
    issues
      .filter((issue) => issue.code === "missing_required_requirement" || issue.code === "missing_waiver_reason")
      .map((issue) => issue.requirementKey)
      .filter((key): key is string => !!key)
  );

  return template.requirements
    .map((requirement) => requirement.key)
    .filter((key) => missing.has(key));
}

function buildMessagePreview(missingRequirementKeys: string[]): string {
  const labels = missingRequirementKeys.map(humanizeRequirementKey);
  return `Staff review is required before lab review can continue. This case is missing required information: ${labels.join(", ")}.`;
}

function humanizeRequirementKey(key: string): string {
  return key.replace(/_/gu, " ");
}
