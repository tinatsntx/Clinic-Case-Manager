import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import { labRoutingModeSchema } from "./labRouting";
import { caseProofRoutingDecisionStatusSchema } from "./caseProofRoutingDecision";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof public-link identifier.");

const MIN_TTL_MINUTES = 5;
const MAX_TTL_MINUTES = 72 * 60;

export const caseProofPublicLinkPurposeSchema = z.enum([
  "unmanaged_lab_acknowledgement",
  "unmanaged_lab_missing_info_response",
  "unmanaged_lab_return_date_response"
]);

export const caseProofPublicLinkStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "eligible_draft"
]);

export const caseProofPublicLinkReasonCodeSchema = z.enum([
  "public_links_disabled",
  "disabled_before_scope",
  "standing_permission_required",
  "invalid_request",
  "invalid_account_scope",
  "doctor_office_scope_required",
  "account_scope_blocked",
  "invalid_routing_decision",
  "invalid_purpose",
  "ttl_required",
  "ttl_out_of_range",
  "manual_packet_route_required",
  "caseproof_exchange_forbidden",
  "in_house_link_forbidden",
  "missing_info_draft_required",
  "human_review_required",
  "autonomous_send_forbidden",
  "production_approval_forbidden",
  "single_purpose_required",
  "short_lived_required",
  "revocation_required",
  "audit_required",
  "rate_limit_required",
  "no_index_no_cache_required",
  "no_phi_in_public_surface",
  "link_not_issued"
]);

export const caseProofPublicLinkControlSchema = z.enum([
  "single_purpose",
  "short_lived",
  "revocable",
  "rate_limited",
  "metadata_only_audit",
  "no_index_no_cache",
  "no_phi_in_public_surface",
  "staff_review_before_issue"
]);

const routingDecisionInputSchema = z
  .object({
    decisionId: boundedIdentifier,
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    decisionStatus: caseProofRoutingDecisionStatusSchema,
    routingMode: labRoutingModeSchema,
    manualPacketAllowed: z.boolean(),
    seamlessExchangeEligible: z.boolean(),
    missingInfoDraftAvailable: z.boolean(),
    humanReviewRequired: z.literal(true),
    autonomousSendAllowed: z.literal(false),
    productionApprovalAllowed: z.literal(false),
    reasonCodes: z.array(z.string().trim().min(1).max(160)).max(40)
  })
  .strict();

export const caseProofPublicLinkContractResultSchema = z
  .object({
    status: caseProofPublicLinkStatusSchema,
    purpose: caseProofPublicLinkPurposeSchema.nullable(),
    ttlMinutes: z.number().int().min(MIN_TTL_MINUTES).max(MAX_TTL_MINUTES).nullable(),
    publicLinkContractEligible: z.boolean(),
    linkIssuanceAllowed: z.literal(false),
    publicAccessEnabled: z.literal(false),
    urlGenerated: z.literal(false),
    persistenceAllowed: z.literal(false),
    sendAllowed: z.literal(false),
    requiredControls: z.array(caseProofPublicLinkControlSchema),
    reasonCodes: z.array(caseProofPublicLinkReasonCodeSchema)
  })
  .strict();

export type CaseProofPublicLinkPurpose = z.infer<typeof caseProofPublicLinkPurposeSchema>;
export type CaseProofPublicLinkStatus = z.infer<typeof caseProofPublicLinkStatusSchema>;
export type CaseProofPublicLinkReasonCode = z.infer<typeof caseProofPublicLinkReasonCodeSchema>;
export type CaseProofPublicLinkControl = z.infer<typeof caseProofPublicLinkControlSchema>;
export type CaseProofPublicLinkContractResult = Readonly<{
  status: CaseProofPublicLinkStatus;
  purpose: CaseProofPublicLinkPurpose | null;
  ttlMinutes: number | null;
  publicLinkContractEligible: boolean;
  linkIssuanceAllowed: false;
  publicAccessEnabled: false;
  urlGenerated: false;
  persistenceAllowed: false;
  sendAllowed: false;
  requiredControls: readonly CaseProofPublicLinkControl[];
  reasonCodes: readonly CaseProofPublicLinkReasonCode[];
}>;

export interface CaseProofPublicLinkContractInput {
  publicLinksEnabled: boolean;
  standingPermissionConfirmed: boolean;
  accountScope: AccountScope;
  routingDecision: z.infer<typeof routingDecisionInputSchema>;
  purpose: CaseProofPublicLinkPurpose;
  requestedTtlMinutes: number;
}

const allowedInputKeys = Object.freeze([
  "accountScope",
  "publicLinksEnabled",
  "purpose",
  "requestedTtlMinutes",
  "routingDecision",
  "standingPermissionConfirmed"
]);

const requiredControls = Object.freeze([
  "single_purpose",
  "short_lived",
  "revocable",
  "rate_limited",
  "metadata_only_audit",
  "no_index_no_cache",
  "no_phi_in_public_surface",
  "staff_review_before_issue"
] satisfies CaseProofPublicLinkControl[]);

const invariantReasonCodes = Object.freeze([
  "human_review_required",
  "autonomous_send_forbidden",
  "production_approval_forbidden",
  "single_purpose_required",
  "short_lived_required",
  "revocation_required",
  "audit_required",
  "rate_limit_required",
  "no_index_no_cache_required",
  "no_phi_in_public_surface",
  "link_not_issued"
] satisfies CaseProofPublicLinkReasonCode[]);

export function evaluateCaseProofPublicLinkContract(input: unknown): CaseProofPublicLinkContractResult {
  if (!isRecord(input) || input.publicLinksEnabled !== true) {
    return result("disabled_not_available", null, null, false, [
      "public_links_disabled",
      "disabled_before_scope",
      "link_not_issued"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result("blocked", null, null, false, ["invalid_request", "link_not_issued"]);
  }

  if (input.standingPermissionConfirmed !== true) {
    return result("blocked", null, null, false, ["standing_permission_required", "link_not_issued"]);
  }

  const accountScope = accountScopeSchema.safeParse(input.accountScope);
  if (!accountScope.success) {
    return result("blocked", null, null, false, ["invalid_account_scope", "link_not_issued"]);
  }

  if (accountScope.data.accountKind !== "doctor_office") {
    return result("blocked", null, null, false, ["doctor_office_scope_required", "link_not_issued"]);
  }

  const routingDecision = routingDecisionInputSchema.safeParse(input.routingDecision);
  if (!routingDecision.success) {
    return result("blocked", null, null, false, ["invalid_routing_decision", "link_not_issued"]);
  }

  if (routingDecision.data.sourceAccountId !== accountScope.data.accountId) {
    return result("blocked", null, null, false, ["account_scope_blocked", "link_not_issued"]);
  }

  const purpose = caseProofPublicLinkPurposeSchema.safeParse(input.purpose);
  if (!purpose.success) {
    return result("blocked", null, null, false, ["invalid_purpose", "link_not_issued"]);
  }

  const ttl = parseTtl(input.requestedTtlMinutes);
  if (ttl.status !== "ok") {
    return result("blocked", purpose.data, null, false, [ttl.reason, "link_not_issued"]);
  }

  const routeBlock = evaluateRoutingDecisionForPublicLink(routingDecision.data, purpose.data);
  if (routeBlock) {
    return result("blocked", purpose.data, ttl.value, false, [routeBlock, "link_not_issued"]);
  }

  return result("eligible_draft", purpose.data, ttl.value, true, invariantReasonCodes);
}

export function isSafeCaseProofPublicLinkContractResult(
  value: unknown
): value is CaseProofPublicLinkContractResult {
  return caseProofPublicLinkContractResultSchema.safeParse(value).success;
}

function evaluateRoutingDecisionForPublicLink(
  routingDecision: z.infer<typeof routingDecisionInputSchema>,
  purpose: CaseProofPublicLinkPurpose
): CaseProofPublicLinkReasonCode | null {
  if (routingDecision.routingMode === "caseproof_lab" || routingDecision.seamlessExchangeEligible) {
    return "caseproof_exchange_forbidden";
  }

  if (routingDecision.routingMode === "in_house_lab") {
    return "in_house_link_forbidden";
  }

  if (routingDecision.routingMode !== "unmanaged_lab" || !routingDecision.manualPacketAllowed) {
    return "manual_packet_route_required";
  }

  if (
    routingDecision.decisionStatus !== "manual_packet_only" &&
    routingDecision.decisionStatus !== "draft_missing_info"
  ) {
    return "manual_packet_route_required";
  }

  if (
    purpose === "unmanaged_lab_missing_info_response" &&
    !routingDecision.missingInfoDraftAvailable
  ) {
    return "missing_info_draft_required";
  }

  return null;
}

function parseTtl(value: unknown): { status: "ok"; value: number } | {
  status: "error";
  reason: "ttl_required" | "ttl_out_of_range";
} {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { status: "error", reason: "ttl_required" };
  }

  if (value < MIN_TTL_MINUTES || value > MAX_TTL_MINUTES) {
    return { status: "error", reason: "ttl_out_of_range" };
  }

  return { status: "ok", value };
}

function result(
  status: CaseProofPublicLinkStatus,
  purpose: CaseProofPublicLinkPurpose | null,
  ttlMinutes: number | null,
  publicLinkContractEligible: boolean,
  reasonCodes: readonly CaseProofPublicLinkReasonCode[]
): CaseProofPublicLinkContractResult {
  return Object.freeze({
    status,
    purpose,
    ttlMinutes,
    publicLinkContractEligible,
    linkIssuanceAllowed: false,
    publicAccessEnabled: false,
    urlGenerated: false,
    persistenceAllowed: false,
    sendAllowed: false,
    requiredControls: Object.freeze(publicLinkContractEligible ? [...requiredControls] : []),
    reasonCodes: Object.freeze(uniqueReasonCodes(reasonCodes))
  });
}

function uniqueReasonCodes(reasonCodes: readonly CaseProofPublicLinkReasonCode[]): CaseProofPublicLinkReasonCode[] {
  return Array.from(new Set(reasonCodes));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}
