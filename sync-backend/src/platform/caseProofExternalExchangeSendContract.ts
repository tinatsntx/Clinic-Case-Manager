import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import { labRoutingModeSchema } from "./labRouting";
import {
  caseProofLabVerificationStatusSchema,
  labConnectionStatusSchema
} from "./labDirectory";
import { caseProofRoutingDecisionStatusSchema } from "./caseProofRoutingDecision";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof exchange/send identifier.");

export const caseProofExternalExchangeSendActionClassSchema = z.enum([
  "caseproof_packet_submission",
  "caseproof_missing_info_request",
  "caseproof_status_event",
  "caseproof_lab_accept_hold_response",
  "unmanaged_manual_packet_handoff",
  "unmanaged_missing_info_request",
  "in_house_status_handoff"
]);

export const caseProofExternalExchangeSendDeliveryChannelSchema = z.enum([
  "caseproof_internal",
  "manual_staff_handoff",
  "in_house_internal"
]);

export const caseProofExternalExchangeSendContractStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "eligible_draft"
]);

export const caseProofExternalExchangeSendPacketReviewStatusSchema = z.enum([
  "ready_for_human_review",
  "missing_required_info",
  "blocked_by_scope",
  "invalid_packet"
]);

export const caseProofVerifiedLabLookupStatusSchema = z.enum([
  "not_found",
  "blocked",
  "verified_active"
]);

export const caseProofExternalExchangeSendControlSchema = z.enum([
  "server_derived_account_scope",
  "account_authorization_required",
  "verified_lab_lookup_required",
  "routing_decision_required",
  "human_review_required",
  "explicit_staff_confirmation_required",
  "delivery_channel_allowlist_required",
  "idempotency_required",
  "metadata_only_audit_required",
  "no_autosend",
  "public_link_gate_separate",
  "attachment_gate_separate",
  "ai_gate_separate",
  "disabled_by_default"
]);

export const caseProofExternalExchangeSendReasonCodeSchema = z.enum([
  "external_exchange_send_disabled",
  "disabled_before_scope",
  "standing_permission_required",
  "invalid_request",
  "invalid_account_scope",
  "source_account_scope_required",
  "account_scope_blocked",
  "invalid_packet_review",
  "packet_review_not_human_ready",
  "packet_review_scope_mismatch",
  "invalid_verified_lab_lookup",
  "lab_lookup_not_found",
  "lab_lookup_not_active",
  "lab_lookup_not_verified",
  "lab_lookup_scope_mismatch",
  "linked_caseproof_account_required",
  "invalid_routing_decision",
  "invalid_action_class",
  "invalid_delivery_channel",
  "human_review_confirmation_required",
  "staff_confirmation_required",
  "idempotency_required",
  "va_external_exchange_owner_gate_required",
  "caseproof_route_required",
  "seamless_candidate_required",
  "manual_packet_route_required",
  "in_house_route_required",
  "missing_info_draft_required",
  "lab_acceptance_not_office_send_approval",
  "send_dispatch_forbidden",
  "lab_exchange_forbidden",
  "status_event_write_forbidden",
  "lab_acceptance_write_forbidden",
  "writes_forbidden",
  "route_enablement_forbidden",
  "feature_flag_enablement_forbidden",
  "public_link_forbidden",
  "attachment_storage_forbidden",
  "ai_runtime_forbidden",
  "production_phi_entry_not_allowed"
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
    reasonCodes: z.array(z.string().trim().min(1).max(160)).max(50)
  })
  .strict();

const packetReviewInputSchema = z
  .object({
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    reviewStatus: caseProofExternalExchangeSendPacketReviewStatusSchema,
    missingInfoDraftAvailable: z.boolean(),
    missingInfoDraftSendState: z.literal("draft_only").nullable(),
    humanReviewRequired: z.literal(true),
    exchangeEligible: z.boolean(),
    manualPacketAllowed: z.boolean()
  })
  .strict();

const verifiedLabLookupInputSchema = z
  .object({
    status: caseProofVerifiedLabLookupStatusSchema,
    selectedLabDirectoryEntryId: boundedIdentifier.nullable(),
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    linkedCaseProofAccountId: boundedIdentifier.nullable(),
    connectionStatus: labConnectionStatusSchema,
    verificationStatus: caseProofLabVerificationStatusSchema,
    reasonCodes: z.array(z.string().trim().min(1).max(160)).max(40),
    lookupAllowed: z.literal(false),
    labExchangeAllowed: z.literal(false),
    sendAllowed: z.literal(false)
  })
  .strict();

export const caseProofExternalExchangeSendContractResultSchema = z
  .object({
    status: caseProofExternalExchangeSendContractStatusSchema,
    actionClass: caseProofExternalExchangeSendActionClassSchema.nullable(),
    sourceAccountId: boundedIdentifier.nullable(),
    targetLabId: boundedIdentifier.nullable(),
    deliveryChannel: caseProofExternalExchangeSendDeliveryChannelSchema.nullable(),
    exchangeSendContractEligible: z.boolean(),
    sendDispatchAllowed: z.literal(false),
    labExchangeAllowed: z.literal(false),
    statusEventWriteAllowed: z.literal(false),
    labAcceptanceWriteAllowed: z.literal(false),
    writesAllowed: z.literal(false),
    routeEnablementAllowed: z.literal(false),
    featureFlagEnablementAllowed: z.literal(false),
    publicLinkAllowed: z.literal(false),
    attachmentStorageAllowed: z.literal(false),
    aiRuntimeAllowed: z.literal(false),
    productionPhiEntryAllowed: z.literal(false),
    requiredControls: z.array(caseProofExternalExchangeSendControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeSendReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeSendActionClass = z.infer<
  typeof caseProofExternalExchangeSendActionClassSchema
>;
export type CaseProofExternalExchangeSendDeliveryChannel = z.infer<
  typeof caseProofExternalExchangeSendDeliveryChannelSchema
>;
export type CaseProofExternalExchangeSendContractStatus = z.infer<
  typeof caseProofExternalExchangeSendContractStatusSchema
>;
export type CaseProofExternalExchangeSendPacketReviewStatus = z.infer<
  typeof caseProofExternalExchangeSendPacketReviewStatusSchema
>;
export type CaseProofVerifiedLabLookupStatus = z.infer<typeof caseProofVerifiedLabLookupStatusSchema>;
export type CaseProofExternalExchangeSendControl = z.infer<typeof caseProofExternalExchangeSendControlSchema>;
export type CaseProofExternalExchangeSendReasonCode = z.infer<
  typeof caseProofExternalExchangeSendReasonCodeSchema
>;

export type CaseProofExternalExchangeSendContractResult = Readonly<{
  status: CaseProofExternalExchangeSendContractStatus;
  actionClass: CaseProofExternalExchangeSendActionClass | null;
  sourceAccountId: string | null;
  targetLabId: string | null;
  deliveryChannel: CaseProofExternalExchangeSendDeliveryChannel | null;
  exchangeSendContractEligible: boolean;
  sendDispatchAllowed: false;
  labExchangeAllowed: false;
  statusEventWriteAllowed: false;
  labAcceptanceWriteAllowed: false;
  writesAllowed: false;
  routeEnablementAllowed: false;
  featureFlagEnablementAllowed: false;
  publicLinkAllowed: false;
  attachmentStorageAllowed: false;
  aiRuntimeAllowed: false;
  productionPhiEntryAllowed: false;
  requiredControls: readonly CaseProofExternalExchangeSendControl[];
  reasonCodes: readonly CaseProofExternalExchangeSendReasonCode[];
}>;

export interface CaseProofExternalExchangeSendContractInput {
  exchangeSendGateEnabled: boolean;
  standingPermissionConfirmed: boolean;
  ownerApprovedVaExternalExchange: boolean;
  accountScope: AccountScope;
  routingDecision: z.infer<typeof routingDecisionInputSchema>;
  packetReview: z.infer<typeof packetReviewInputSchema>;
  verifiedLabLookup: z.infer<typeof verifiedLabLookupInputSchema> | null;
  actionClass: CaseProofExternalExchangeSendActionClass;
  deliveryChannel: CaseProofExternalExchangeSendDeliveryChannel;
  humanReviewConfirmed: boolean;
  staffConfirmationRecorded: boolean;
  idempotencyKey: string;
}

const allowedInputKeys = Object.freeze([
  "accountScope",
  "actionClass",
  "deliveryChannel",
  "exchangeSendGateEnabled",
  "humanReviewConfirmed",
  "idempotencyKey",
  "ownerApprovedVaExternalExchange",
  "packetReview",
  "routingDecision",
  "staffConfirmationRecorded",
  "standingPermissionConfirmed",
  "verifiedLabLookup"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "server_derived_account_scope",
  "account_authorization_required",
  "verified_lab_lookup_required",
  "routing_decision_required",
  "human_review_required",
  "explicit_staff_confirmation_required",
  "delivery_channel_allowlist_required",
  "idempotency_required",
  "metadata_only_audit_required",
  "no_autosend",
  "public_link_gate_separate",
  "attachment_gate_separate",
  "ai_gate_separate",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeSendControl[]);

const invariantReasonCodes = Object.freeze([
  "send_dispatch_forbidden",
  "lab_exchange_forbidden",
  "status_event_write_forbidden",
  "lab_acceptance_write_forbidden",
  "writes_forbidden",
  "route_enablement_forbidden",
  "feature_flag_enablement_forbidden",
  "public_link_forbidden",
  "attachment_storage_forbidden",
  "ai_runtime_forbidden",
  "production_phi_entry_not_allowed"
] satisfies CaseProofExternalExchangeSendReasonCode[]);

export function evaluateCaseProofExternalExchangeSendContract(
  input: unknown
): CaseProofExternalExchangeSendContractResult {
  if (!isRecord(input) || input.exchangeSendGateEnabled !== true) {
    return result(null, null, null, null, false, [
      "external_exchange_send_disabled",
      "disabled_before_scope",
      "send_dispatch_forbidden"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(null, null, null, null, false, ["invalid_request", "send_dispatch_forbidden"]);
  }

  if (input.standingPermissionConfirmed !== true) {
    return result(null, null, null, null, false, [
      "standing_permission_required",
      "send_dispatch_forbidden"
    ]);
  }

  const accountScope = accountScopeSchema.safeParse(input.accountScope);
  if (!accountScope.success) {
    return result(null, null, null, null, false, ["invalid_account_scope", "send_dispatch_forbidden"]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result(null, accountScope.data.accountId, null, null, false, [
      "source_account_scope_required",
      "send_dispatch_forbidden"
    ]);
  }

  const routingDecision = routingDecisionInputSchema.safeParse(input.routingDecision);
  if (!routingDecision.success) {
    return result(null, accountScope.data.accountId, null, null, false, [
      "invalid_routing_decision",
      "send_dispatch_forbidden"
    ]);
  }

  if (routingDecision.data.sourceAccountId !== accountScope.data.accountId) {
    return result(null, accountScope.data.accountId, routingDecision.data.targetLabId, null, false, [
      "account_scope_blocked",
      "send_dispatch_forbidden"
    ]);
  }

  const packetReview = packetReviewInputSchema.safeParse(input.packetReview);
  if (!packetReview.success) {
    return result(null, accountScope.data.accountId, routingDecision.data.targetLabId, null, false, [
      "invalid_packet_review",
      "send_dispatch_forbidden"
    ]);
  }

  const packetScopeReasons = packetReviewScopeReasonCodes(accountScope.data, routingDecision.data, packetReview.data);
  if (packetScopeReasons.length > 0) {
    return result(null, accountScope.data.accountId, routingDecision.data.targetLabId, null, false, [
      ...packetScopeReasons,
      "send_dispatch_forbidden"
    ]);
  }

  const actionClass = caseProofExternalExchangeSendActionClassSchema.safeParse(input.actionClass);
  if (!actionClass.success) {
    return result(null, accountScope.data.accountId, routingDecision.data.targetLabId, null, false, [
      "invalid_action_class",
      "send_dispatch_forbidden"
    ]);
  }

  const deliveryChannel = caseProofExternalExchangeSendDeliveryChannelSchema.safeParse(input.deliveryChannel);
  if (!deliveryChannel.success) {
    return result(actionClass.data, accountScope.data.accountId, routingDecision.data.targetLabId, null, false, [
      "invalid_delivery_channel",
      "send_dispatch_forbidden"
    ]);
  }

  const blockingReasons: CaseProofExternalExchangeSendReasonCode[] = [
    ...reviewAndConfirmationReasonCodes(input),
    ...vaExternalExchangeReasonCodes(accountScope.data, actionClass.data, input.ownerApprovedVaExternalExchange),
    ...packetReadinessReasonCodes(actionClass.data, packetReview.data),
    ...verifiedLabLookupReasonCodes(actionClass.data, accountScope.data, routingDecision.data, input.verifiedLabLookup),
    ...actionRouteReasonCodes(actionClass.data, deliveryChannel.data, routingDecision.data, packetReview.data)
  ];

  if (blockingReasons.length > 0) {
    return result(
      actionClass.data,
      accountScope.data.accountId,
      routingDecision.data.targetLabId,
      deliveryChannel.data,
      false,
      [...blockingReasons, "send_dispatch_forbidden"]
    );
  }

  return result(
    actionClass.data,
    accountScope.data.accountId,
    routingDecision.data.targetLabId,
    deliveryChannel.data,
    true,
    invariantReasonCodes
  );
}

export function isSafeCaseProofExternalExchangeSendContractResult(
  value: unknown
): value is CaseProofExternalExchangeSendContractResult {
  return caseProofExternalExchangeSendContractResultSchema.safeParse(value).success;
}

function reviewAndConfirmationReasonCodes(
  input: Record<string, unknown>
): CaseProofExternalExchangeSendReasonCode[] {
  const reasons: CaseProofExternalExchangeSendReasonCode[] = [];
  if (input.humanReviewConfirmed !== true) reasons.push("human_review_confirmation_required");
  if (input.staffConfirmationRecorded !== true) reasons.push("staff_confirmation_required");
  if (!boundedIdentifier.safeParse(input.idempotencyKey).success) reasons.push("idempotency_required");
  return reasons;
}

function packetReviewScopeReasonCodes(
  accountScope: AccountScope,
  routingDecision: z.infer<typeof routingDecisionInputSchema>,
  packetReview: z.infer<typeof packetReviewInputSchema>
): CaseProofExternalExchangeSendReasonCode[] {
  if (
    packetReview.sourceAccountId !== accountScope.accountId ||
    packetReview.sourceAccountId !== routingDecision.sourceAccountId ||
    packetReview.packetId !== routingDecision.packetId ||
    packetReview.targetLabId !== routingDecision.targetLabId
  ) {
    return ["packet_review_scope_mismatch"];
  }

  return [];
}

function vaExternalExchangeReasonCodes(
  accountScope: AccountScope,
  actionClass: CaseProofExternalExchangeSendActionClass,
  ownerApprovedVaExternalExchange: unknown
): CaseProofExternalExchangeSendReasonCode[] {
  if (
    accountScope.accountKind === "va_clinic" &&
    actionClass !== "in_house_status_handoff" &&
    ownerApprovedVaExternalExchange !== true
  ) {
    return ["va_external_exchange_owner_gate_required"];
  }

  return [];
}

function actionRouteReasonCodes(
  actionClass: CaseProofExternalExchangeSendActionClass,
  deliveryChannel: CaseProofExternalExchangeSendDeliveryChannel,
  routingDecision: z.infer<typeof routingDecisionInputSchema>,
  packetReview: z.infer<typeof packetReviewInputSchema>
): CaseProofExternalExchangeSendReasonCode[] {
  switch (actionClass) {
    case "caseproof_packet_submission":
    case "caseproof_status_event":
      return caseProofRouteReasons(routingDecision, deliveryChannel, packetReview, false);
    case "caseproof_missing_info_request":
      return caseProofRouteReasons(routingDecision, deliveryChannel, packetReview, true);
    case "caseproof_lab_accept_hold_response":
      return [
        ...caseProofRouteReasons(routingDecision, deliveryChannel, packetReview, false),
        "lab_acceptance_not_office_send_approval"
      ];
    case "unmanaged_manual_packet_handoff":
      return unmanagedRouteReasons(routingDecision, deliveryChannel, packetReview, false);
    case "unmanaged_missing_info_request":
      return unmanagedRouteReasons(routingDecision, deliveryChannel, packetReview, true);
    case "in_house_status_handoff":
      return inHouseRouteReasons(routingDecision, deliveryChannel);
  }
}

function caseProofRouteReasons(
  routingDecision: z.infer<typeof routingDecisionInputSchema>,
  deliveryChannel: CaseProofExternalExchangeSendDeliveryChannel,
  packetReview: z.infer<typeof packetReviewInputSchema>,
  requireMissingInfoDraft: boolean
): CaseProofExternalExchangeSendReasonCode[] {
  const reasons: CaseProofExternalExchangeSendReasonCode[] = [];
  if (deliveryChannel !== "caseproof_internal") reasons.push("invalid_delivery_channel");
  if (routingDecision.routingMode !== "caseproof_lab") reasons.push("caseproof_route_required");
  if (
    !routingDecision.seamlessExchangeEligible ||
    !packetReview.exchangeEligible ||
    routingDecision.decisionStatus !== "seamless_exchange_candidate"
  ) {
    reasons.push("seamless_candidate_required");
  }
  if (
    requireMissingInfoDraft &&
    (!routingDecision.missingInfoDraftAvailable ||
      !packetReview.missingInfoDraftAvailable ||
      packetReview.missingInfoDraftSendState !== "draft_only")
  ) {
    reasons.push("missing_info_draft_required");
  }
  return reasons;
}

function unmanagedRouteReasons(
  routingDecision: z.infer<typeof routingDecisionInputSchema>,
  deliveryChannel: CaseProofExternalExchangeSendDeliveryChannel,
  packetReview: z.infer<typeof packetReviewInputSchema>,
  requireMissingInfoDraft: boolean
): CaseProofExternalExchangeSendReasonCode[] {
  const reasons: CaseProofExternalExchangeSendReasonCode[] = [];
  if (deliveryChannel !== "manual_staff_handoff") reasons.push("invalid_delivery_channel");
  if (
    routingDecision.routingMode !== "unmanaged_lab" ||
    !routingDecision.manualPacketAllowed ||
    !packetReview.manualPacketAllowed ||
    (
      routingDecision.decisionStatus !== "manual_packet_only" &&
      routingDecision.decisionStatus !== "draft_missing_info"
    )
  ) {
    reasons.push("manual_packet_route_required");
  }
  if (
    requireMissingInfoDraft &&
    (!routingDecision.missingInfoDraftAvailable ||
      !packetReview.missingInfoDraftAvailable ||
      packetReview.missingInfoDraftSendState !== "draft_only")
  ) {
    reasons.push("missing_info_draft_required");
  }
  return reasons;
}

function packetReadinessReasonCodes(
  actionClass: CaseProofExternalExchangeSendActionClass,
  packetReview: z.infer<typeof packetReviewInputSchema>
): CaseProofExternalExchangeSendReasonCode[] {
  if (actionClass === "caseproof_missing_info_request" || actionClass === "unmanaged_missing_info_request") {
    return packetReview.reviewStatus === "missing_required_info" ? [] : ["missing_info_draft_required"];
  }

  return packetReview.reviewStatus === "ready_for_human_review"
    ? []
    : ["packet_review_not_human_ready"];
}

function verifiedLabLookupReasonCodes(
  actionClass: CaseProofExternalExchangeSendActionClass,
  accountScope: AccountScope,
  routingDecision: z.infer<typeof routingDecisionInputSchema>,
  verifiedLabLookupInput: unknown
): CaseProofExternalExchangeSendReasonCode[] {
  if (!requiresVerifiedLabLookup(actionClass)) {
    return [];
  }

  const parsed = verifiedLabLookupInputSchema.safeParse(verifiedLabLookupInput);
  if (!parsed.success) {
    return ["invalid_verified_lab_lookup"];
  }

  const lookup = parsed.data;
  const reasons: CaseProofExternalExchangeSendReasonCode[] = [];

  if (lookup.sourceAccountId !== accountScope.accountId || lookup.targetLabId !== routingDecision.targetLabId) {
    reasons.push("lab_lookup_scope_mismatch");
  }
  if (lookup.status === "not_found") reasons.push("lab_lookup_not_found");
  if (lookup.status !== "verified_active" || lookup.connectionStatus !== "active") {
    reasons.push("lab_lookup_not_active");
  }
  if (lookup.verificationStatus !== "verified") {
    reasons.push("lab_lookup_not_verified");
  }
  if (lookup.linkedCaseProofAccountId === null) {
    reasons.push("linked_caseproof_account_required");
  }

  return reasons;
}

function requiresVerifiedLabLookup(actionClass: CaseProofExternalExchangeSendActionClass): boolean {
  return actionClass === "caseproof_packet_submission" ||
    actionClass === "caseproof_missing_info_request" ||
    actionClass === "caseproof_status_event" ||
    actionClass === "caseproof_lab_accept_hold_response";
}

function inHouseRouteReasons(
  routingDecision: z.infer<typeof routingDecisionInputSchema>,
  deliveryChannel: CaseProofExternalExchangeSendDeliveryChannel
): CaseProofExternalExchangeSendReasonCode[] {
  const reasons: CaseProofExternalExchangeSendReasonCode[] = [];
  if (deliveryChannel !== "in_house_internal") reasons.push("invalid_delivery_channel");
  if (routingDecision.routingMode !== "in_house_lab" || routingDecision.decisionStatus !== "in_house_internal") {
    reasons.push("in_house_route_required");
  }
  return reasons;
}

function result(
  actionClass: CaseProofExternalExchangeSendActionClass | null,
  sourceAccountId: string | null,
  targetLabId: string | null,
  deliveryChannel: CaseProofExternalExchangeSendDeliveryChannel | null,
  exchangeSendContractEligible: boolean,
  reasonCodes: readonly CaseProofExternalExchangeSendReasonCode[]
): CaseProofExternalExchangeSendContractResult {
  return Object.freeze({
    status: statusFor(exchangeSendContractEligible, reasonCodes),
    actionClass,
    sourceAccountId,
    targetLabId,
    deliveryChannel,
    exchangeSendContractEligible,
    sendDispatchAllowed: false,
    labExchangeAllowed: false,
    statusEventWriteAllowed: false,
    labAcceptanceWriteAllowed: false,
    writesAllowed: false,
    routeEnablementAllowed: false,
    featureFlagEnablementAllowed: false,
    publicLinkAllowed: false,
    attachmentStorageAllowed: false,
    aiRuntimeAllowed: false,
    productionPhiEntryAllowed: false,
    requiredControls: Object.freeze(exchangeSendContractEligible ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function statusFor(
  exchangeSendContractEligible: boolean,
  reasonCodes: readonly CaseProofExternalExchangeSendReasonCode[]
): CaseProofExternalExchangeSendContractStatus {
  if (exchangeSendContractEligible) return "eligible_draft";
  return reasonCodes.includes("external_exchange_send_disabled") ? "disabled_not_available" : "blocked";
}

function unique<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}
