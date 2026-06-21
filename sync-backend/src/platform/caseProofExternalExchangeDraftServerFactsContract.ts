import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import {
  caseProofLabVerificationStatusSchema,
  labConnectionStatusSchema
} from "./labDirectory";
import {
  caseProofExternalExchangeDraftActionClassSchema
} from "./caseProofExternalExchangeDraftPersistenceContract";
import {
  caseProofExternalExchangeDraftRequestBodySchema,
  caseProofExternalExchangeRequestBodyResultSchema,
  type CaseProofExternalExchangeRequestBodyResult
} from "./caseProofExternalExchangeRequestBodyContract";
import {
  caseProofExternalExchangeRoutePolicyResultSchema,
  type CaseProofExternalExchangeRoutePolicyResult
} from "./caseProofExternalExchangeRoutePolicy";
import {
  caseProofExternalExchangeSendContractResultSchema,
  evaluateCaseProofExternalExchangeSendContract,
  type CaseProofExternalExchangeSendContractResult
} from "./caseProofExternalExchangeSendContract";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof draft server-fact identifier.");

const timestampSchema = z
  .string()
  .refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
    message: "Expected ISO 8601 date-time string."
  });

export const caseProofExternalExchangeDraftServerContextSchema = z
  .object({
    draftId: boundedIdentifier,
    targetLabDirectoryEntryId: boundedIdentifier,
    linkedCaseProofAccountId: boundedIdentifier.nullable(),
    idempotencyKeyDigest: boundedIdentifier,
    synthetic: z.literal(true),
    createdAt: timestampSchema,
    updatedAt: timestampSchema
  })
  .strict();

const verifiedLabLookupFactsSchema = z
  .object({
    status: z.literal("verified_active"),
    selectedLabDirectoryEntryId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    linkedCaseProofAccountId: boundedIdentifier,
    connectionStatus: labConnectionStatusSchema,
    verificationStatus: caseProofLabVerificationStatusSchema,
    reasonCodes: z.array(z.string().trim().min(1).max(160)).max(40),
    lookupAllowed: z.literal(false),
    labExchangeAllowed: z.literal(false),
    sendAllowed: z.literal(false)
  })
  .strict();

export const caseProofExternalExchangeDraftServerFactsStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "server_facts_ready"
]);

export const caseProofExternalExchangeDraftServerFactsControlSchema = z.enum([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "external_exchange_send_contract_required",
  "server_derived_draft_context_required",
  "verified_lab_lookup_required_for_caseproof_actions",
  "idempotency_digest_required",
  "human_review_required",
  "explicit_staff_confirmation_required",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_called",
  "store_write_not_called",
  "metadata_only_server_facts",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftServerFactsReasonCodeSchema = z.enum([
  "draft_server_facts_disabled",
  "disabled_before_scope",
  "invalid_request",
  "route_policy_not_allowed",
  "create_draft_route_required",
  "invalid_active_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "request_body_schema_not_allowed",
  "draft_request_body_required",
  "action_not_draft_preparable",
  "exchange_send_contract_not_eligible",
  "server_draft_context_required",
  "invalid_server_draft_context",
  "invalid_draft_id",
  "invalid_timestamp",
  "synthetic_required",
  "action_class_mismatch",
  "delivery_channel_mismatch",
  "account_scope_blocked",
  "target_lab_mismatch",
  "target_lab_directory_entry_mismatch",
  "verified_lab_lookup_required",
  "verified_lab_lookup_mismatch",
  "linked_caseproof_account_required",
  "linked_caseproof_account_forbidden",
  "idempotency_digest_required",
  "server_facts_ready",
  "preparation_input_facts_not_available",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_server_facts",
  "no_phi_in_server_facts",
  "raw_idempotency_key_forbidden",
  "draft_write_forbidden",
  "draft_persistence_forbidden",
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

export const caseProofExternalExchangeDraftServerFactsResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftServerFactsStatusSchema,
    exchangeSendContractResult: caseProofExternalExchangeSendContractResultSchema.nullable(),
    serverDraftContext: caseProofExternalExchangeDraftServerContextSchema.nullable(),
    requiredRole: z.literal("operator_or_stricter"),
    draftServerFactsAllowed: z.boolean(),
    routePolicyAccepted: z.boolean(),
    serverDerivedActiveAccountScopeAvailable: z.boolean(),
    draftRequestBodyAccepted: z.boolean(),
    exchangeSendContractResultAvailable: z.boolean(),
    serverDraftContextAvailable: z.boolean(),
    preparationInputFactsAvailable: z.boolean(),
    purePreparationContractCallAllowed: z.literal(false),
    preparedDraftPreflightAvailable: z.literal(false),
    preparedDraftStoreCallAllowed: z.literal(false),
    metadataOnlyServerFacts: z.literal(true),
    rawIdempotencyKeyIncluded: z.literal(false),
    draftWritePersistenceAllowed: z.literal(false),
    draftPersistenceAllowed: z.literal(false),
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
    requiredControls: z.array(caseProofExternalExchangeDraftServerFactsControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftServerFactsReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftServerContext = Readonly<
  z.infer<typeof caseProofExternalExchangeDraftServerContextSchema>
>;
export type CaseProofExternalExchangeDraftServerFactsStatus = z.infer<
  typeof caseProofExternalExchangeDraftServerFactsStatusSchema
>;
export type CaseProofExternalExchangeDraftServerFactsControl = z.infer<
  typeof caseProofExternalExchangeDraftServerFactsControlSchema
>;
export type CaseProofExternalExchangeDraftServerFactsReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftServerFactsReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftServerFactsResult = Readonly<{
  status: CaseProofExternalExchangeDraftServerFactsStatus;
  exchangeSendContractResult: CaseProofExternalExchangeSendContractResult | null;
  serverDraftContext: CaseProofExternalExchangeDraftServerContext | null;
  requiredRole: "operator_or_stricter";
  draftServerFactsAllowed: boolean;
  routePolicyAccepted: boolean;
  serverDerivedActiveAccountScopeAvailable: boolean;
  draftRequestBodyAccepted: boolean;
  exchangeSendContractResultAvailable: boolean;
  serverDraftContextAvailable: boolean;
  preparationInputFactsAvailable: boolean;
  purePreparationContractCallAllowed: false;
  preparedDraftPreflightAvailable: false;
  preparedDraftStoreCallAllowed: false;
  metadataOnlyServerFacts: true;
  rawIdempotencyKeyIncluded: false;
  draftWritePersistenceAllowed: false;
  draftPersistenceAllowed: false;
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
  requiredControls: readonly CaseProofExternalExchangeDraftServerFactsControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactsReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftServerFactsInput {
  draftServerFactsGateEnabled: boolean;
  externalExchangeSendGateEnabled: boolean;
  standingPermissionConfirmed: boolean;
  ownerApprovedVaExternalExchange: boolean;
  routePolicy: CaseProofExternalExchangeRoutePolicyResult;
  activeAccountScope: AccountScope;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
  draftRequestBody: unknown;
  routingDecision: unknown;
  packetReview: unknown;
  verifiedLabLookup: unknown;
  serverDraftContext: unknown;
  humanReviewConfirmed: boolean;
  staffConfirmationRecorded: boolean;
}

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "draftRequestBody",
  "draftServerFactsGateEnabled",
  "externalExchangeSendGateEnabled",
  "humanReviewConfirmed",
  "ownerApprovedVaExternalExchange",
  "packetReview",
  "requestBodySchemaResult",
  "routePolicy",
  "routingDecision",
  "serverDraftContext",
  "staffConfirmationRecorded",
  "standingPermissionConfirmed",
  "verifiedLabLookup"
]);

const allowedServerDraftContextKeys = Object.freeze([
  "createdAt",
  "draftId",
  "idempotencyKeyDigest",
  "linkedCaseProofAccountId",
  "synthetic",
  "targetLabDirectoryEntryId",
  "updatedAt"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "external_exchange_send_contract_required",
  "server_derived_draft_context_required",
  "verified_lab_lookup_required_for_caseproof_actions",
  "idempotency_digest_required",
  "human_review_required",
  "explicit_staff_confirmation_required",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_called",
  "store_write_not_called",
  "metadata_only_server_facts",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftServerFactsControl[]);

const invariantReasonCodes = Object.freeze([
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_server_facts",
  "no_phi_in_server_facts",
  "raw_idempotency_key_forbidden",
  "draft_write_forbidden",
  "draft_persistence_forbidden",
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
] satisfies CaseProofExternalExchangeDraftServerFactsReasonCode[]);

const forbiddenBoundaryKeys = new Set(
  [
    "patient",
    "patientName",
    "patientIdentifier",
    "caseNote",
    "notes",
    "ocrText",
    "image",
    "photo",
    "file",
    "attachment",
    "publicLink",
    "publicUrl",
    "token",
    "credentialedUrl",
    "prompt",
    "modelResponse",
    "deliveryPayload",
    "labResponse",
    "email",
    "sms",
    "phone",
    "sendNow",
    "dispatch",
    "acceptLabCase",
    "holdLabCase",
    "writeStatusEvent",
    "rawPayload",
    "rawResponse",
    "providerPayload",
    "fileBytes",
    "imageBase64",
    "accessToken",
    "refreshToken",
    "signedUrl",
    "storageRef",
    "storageUri",
    "attachmentBytes",
    "rawAiResponse",
    "modelOutput"
  ].map((key) => key.toLowerCase())
);

export function evaluateCaseProofExternalExchangeDraftServerFactsContract(
  input: unknown
): CaseProofExternalExchangeDraftServerFactsResult {
  if (!isRecord(input) || input.draftServerFactsGateEnabled !== true) {
    return result(null, null, false, false, false, false, false, [
      "draft_server_facts_disabled",
      "disabled_before_scope",
      "draft_write_forbidden"
    ]);
  }

  if (hasForbiddenBoundaryKey(input) || hasUnexpectedKeys(input)) {
    return result(null, null, false, false, false, false, false, [
      "invalid_request",
      "preparation_input_facts_not_available",
      "draft_write_forbidden"
    ]);
  }

  const routePolicy = caseProofExternalExchangeRoutePolicyResultSchema.safeParse(input.routePolicy);
  if (
    !routePolicy.success ||
    routePolicy.data.status !== "allowed_metadata_only" ||
    routePolicy.data.routePolicyAllowed !== true
  ) {
    return result(null, null, false, false, false, false, false, [
      "route_policy_not_allowed",
      "preparation_input_facts_not_available",
      "draft_write_forbidden"
    ]);
  }

  if (
    routePolicy.data.operation !== "create_draft" ||
    routePolicy.data.method !== "POST" ||
    routePolicy.data.bodyClass !== "metadata_only_draft_request"
  ) {
    return result(null, null, false, false, false, false, false, [
      "create_draft_route_required",
      "preparation_input_facts_not_available",
      "draft_write_forbidden"
    ]);
  }

  const accountScope = accountScopeSchema.safeParse(input.activeAccountScope);
  if (!accountScope.success) {
    return result(null, null, true, false, false, false, false, [
      "invalid_active_account_scope",
      "preparation_input_facts_not_available",
      "draft_write_forbidden"
    ]);
  }

  if (!["owner", "admin", "operator"].includes(accountScope.data.membershipRole)) {
    return result(null, null, true, false, false, false, false, [
      "operator_role_required",
      "preparation_input_facts_not_available",
      "draft_write_forbidden"
    ]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result(null, null, true, false, false, false, false, [
      "source_account_scope_required",
      "preparation_input_facts_not_available",
      "draft_write_forbidden"
    ]);
  }

  const requestBodySchemaResult = caseProofExternalExchangeRequestBodyResultSchema.safeParse(
    input.requestBodySchemaResult
  );
  if (
    !requestBodySchemaResult.success ||
    requestBodySchemaResult.data.status !== "schema_allowed_metadata_only" ||
    requestBodySchemaResult.data.schemaVersion !== "caseproof.externalExchangeDraftRequest.v1" ||
    requestBodySchemaResult.data.bodyClass !== "metadata_only_draft_request" ||
    requestBodySchemaResult.data.requestBodySchemaAllowed !== true
  ) {
    return result(null, null, true, true, false, false, false, [
      "request_body_schema_not_allowed",
      "preparation_input_facts_not_available",
      "draft_write_forbidden"
    ]);
  }

  const draftRequestBody = caseProofExternalExchangeDraftRequestBodySchema.safeParse(input.draftRequestBody);
  if (!draftRequestBody.success) {
    return result(null, null, true, true, false, false, false, [
      "draft_request_body_required",
      "preparation_input_facts_not_available",
      "draft_write_forbidden"
    ]);
  }

  const draftActionClass = caseProofExternalExchangeDraftActionClassSchema.safeParse(
    draftRequestBody.data.actionClass
  );
  if (!draftActionClass.success) {
    return result(null, null, true, true, true, false, false, [
      "action_not_draft_preparable",
      "preparation_input_facts_not_available",
      ...invariantReasonCodes
    ]);
  }

  const exchangeSendContractResult = evaluateCaseProofExternalExchangeSendContract({
    exchangeSendGateEnabled: input.externalExchangeSendGateEnabled,
    standingPermissionConfirmed: input.standingPermissionConfirmed,
    ownerApprovedVaExternalExchange: input.ownerApprovedVaExternalExchange,
    accountScope: accountScope.data,
    routingDecision: input.routingDecision,
    packetReview: input.packetReview,
    verifiedLabLookup: input.verifiedLabLookup,
    actionClass: draftRequestBody.data.actionClass,
    deliveryChannel: draftRequestBody.data.deliveryChannel,
    humanReviewConfirmed: input.humanReviewConfirmed,
    staffConfirmationRecorded: input.staffConfirmationRecorded,
    idempotencyKey: draftRequestBody.data.idempotencyKey
  });

  if (
    exchangeSendContractResult.status !== "eligible_draft" ||
    exchangeSendContractResult.exchangeSendContractEligible !== true
  ) {
    return result(exchangeSendContractResult, null, true, true, true, true, false, [
      "exchange_send_contract_not_eligible",
      "preparation_input_facts_not_available",
      ...invariantReasonCodes
    ]);
  }

  const serverContext = parseServerDraftContext(
    input.serverDraftContext,
    draftRequestBody.data.idempotencyKey
  );
  if (!serverContext.ok) {
    const missing = input.serverDraftContext === null || input.serverDraftContext === undefined;
    return result(exchangeSendContractResult, null, true, true, true, true, false, [
      missing ? "server_draft_context_required" : serverContext.reasonCode,
      "preparation_input_facts_not_available",
      ...invariantReasonCodes
    ]);
  }

  const crossCheckReason = firstCrossCheckReason(
    accountScope.data,
    draftActionClass.data,
    draftRequestBody.data,
    exchangeSendContractResult,
    serverContext.value,
    input.verifiedLabLookup
  );
  if (crossCheckReason !== null) {
    return result(exchangeSendContractResult, null, true, true, true, true, false, [
      crossCheckReason,
      "preparation_input_facts_not_available",
      ...invariantReasonCodes
    ]);
  }

  return result(
    exchangeSendContractResult,
    Object.freeze(serverContext.value),
    true,
    true,
    true,
    true,
    true,
    ["server_facts_ready", ...invariantReasonCodes]
  );
}

export function isSafeCaseProofExternalExchangeDraftServerFactsResult(
  value: unknown
): value is CaseProofExternalExchangeDraftServerFactsResult {
  return caseProofExternalExchangeDraftServerFactsResultSchema.safeParse(value).success;
}

function parseServerDraftContext(
  input: unknown,
  rawIdempotencyKey: string
):
  | {
      ok: true;
      value: CaseProofExternalExchangeDraftServerContext;
    }
  | { ok: false; reasonCode: CaseProofExternalExchangeDraftServerFactsReasonCode } {
  if (!isRecord(input)) {
    return { ok: false, reasonCode: "invalid_server_draft_context" };
  }

  if (hasUnexpectedServerContextKeys(input)) {
    return { ok: false, reasonCode: "invalid_server_draft_context" };
  }

  const draftId = boundedIdentifier.safeParse(input.draftId);
  if (!draftId.success) {
    return { ok: false, reasonCode: "invalid_draft_id" };
  }

  const targetLabDirectoryEntryId = boundedIdentifier.safeParse(input.targetLabDirectoryEntryId);
  const linkedCaseProofAccountId = input.linkedCaseProofAccountId === null
    ? { success: true as const, data: null }
    : boundedIdentifier.safeParse(input.linkedCaseProofAccountId);
  const idempotencyKeyDigest = boundedIdentifier.safeParse(input.idempotencyKeyDigest);
  if (!targetLabDirectoryEntryId.success || !linkedCaseProofAccountId.success) {
    return { ok: false, reasonCode: "invalid_server_draft_context" };
  }

  if (!idempotencyKeyDigest.success || idempotencyKeyDigest.data === rawIdempotencyKey) {
    return { ok: false, reasonCode: "idempotency_digest_required" };
  }

  if (input.synthetic !== true) {
    return { ok: false, reasonCode: "synthetic_required" };
  }

  const createdAt = timestampSchema.safeParse(input.createdAt);
  const updatedAt = timestampSchema.safeParse(input.updatedAt);
  if (!createdAt.success || !updatedAt.success) {
    return { ok: false, reasonCode: "invalid_timestamp" };
  }

  return {
    ok: true,
    value: {
      draftId: draftId.data,
      targetLabDirectoryEntryId: targetLabDirectoryEntryId.data,
      linkedCaseProofAccountId: linkedCaseProofAccountId.data,
      idempotencyKeyDigest: idempotencyKeyDigest.data,
      synthetic: true,
      createdAt: createdAt.data,
      updatedAt: updatedAt.data
    }
  };
}

function firstCrossCheckReason(
  accountScope: AccountScope,
  actionClass: string,
  draftRequestBody: z.infer<typeof caseProofExternalExchangeDraftRequestBodySchema>,
  exchangeSendContractResult: CaseProofExternalExchangeSendContractResult,
  serverDraftContext: CaseProofExternalExchangeDraftServerContext,
  verifiedLabLookupInput: unknown
): CaseProofExternalExchangeDraftServerFactsReasonCode | null {
  if (exchangeSendContractResult.actionClass !== draftRequestBody.actionClass) {
    return "action_class_mismatch";
  }

  if (exchangeSendContractResult.deliveryChannel !== draftRequestBody.deliveryChannel) {
    return "delivery_channel_mismatch";
  }

  if (exchangeSendContractResult.sourceAccountId !== accountScope.accountId) {
    return "account_scope_blocked";
  }

  const targetLabId = boundedIdentifier.safeParse(exchangeSendContractResult.targetLabId);
  if (!targetLabId.success) {
    return "target_lab_mismatch";
  }

  if (serverDraftContext.targetLabDirectoryEntryId !== draftRequestBody.targetLabDirectoryEntryId) {
    return "target_lab_directory_entry_mismatch";
  }

  const linkReason = linkedAccountReasonCode(actionClass, serverDraftContext.linkedCaseProofAccountId);
  if (linkReason !== null) {
    return linkReason;
  }

  return verifiedLabLookupContextReasonCode(
    actionClass,
    accountScope,
    targetLabId.data,
    serverDraftContext,
    verifiedLabLookupInput
  );
}

function linkedAccountReasonCode(
  actionClass: string,
  linkedCaseProofAccountId: string | null
): CaseProofExternalExchangeDraftServerFactsReasonCode | null {
  if (actionClass.startsWith("caseproof_") && linkedCaseProofAccountId === null) {
    return "linked_caseproof_account_required";
  }

  if (!actionClass.startsWith("caseproof_") && linkedCaseProofAccountId !== null) {
    return "linked_caseproof_account_forbidden";
  }

  return null;
}

function verifiedLabLookupContextReasonCode(
  actionClass: string,
  accountScope: AccountScope,
  targetLabId: string,
  serverDraftContext: CaseProofExternalExchangeDraftServerContext,
  verifiedLabLookupInput: unknown
): CaseProofExternalExchangeDraftServerFactsReasonCode | null {
  if (!actionClass.startsWith("caseproof_")) {
    return null;
  }

  const lookup = verifiedLabLookupFactsSchema.safeParse(verifiedLabLookupInput);
  if (!lookup.success) {
    return "verified_lab_lookup_required";
  }

  if (
    lookup.data.sourceAccountId !== accountScope.accountId ||
    lookup.data.targetLabId !== targetLabId ||
    lookup.data.selectedLabDirectoryEntryId !== serverDraftContext.targetLabDirectoryEntryId ||
    lookup.data.linkedCaseProofAccountId !== serverDraftContext.linkedCaseProofAccountId ||
    lookup.data.connectionStatus !== "active" ||
    lookup.data.verificationStatus !== "verified"
  ) {
    return "verified_lab_lookup_mismatch";
  }

  return null;
}

function result(
  exchangeSendContractResult: CaseProofExternalExchangeSendContractResult | null,
  serverDraftContext: CaseProofExternalExchangeDraftServerContext | null,
  routePolicyAccepted: boolean,
  serverDerivedActiveAccountScopeAvailable: boolean,
  draftRequestBodyAccepted: boolean,
  exchangeSendContractResultAvailable: boolean,
  preparationInputFactsAvailable: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactsReasonCode[]
): CaseProofExternalExchangeDraftServerFactsResult {
  return Object.freeze({
    status: statusFor(preparationInputFactsAvailable, reasonCodes),
    exchangeSendContractResult,
    serverDraftContext,
    requiredRole: "operator_or_stricter",
    draftServerFactsAllowed: preparationInputFactsAvailable,
    routePolicyAccepted,
    serverDerivedActiveAccountScopeAvailable,
    draftRequestBodyAccepted,
    exchangeSendContractResultAvailable,
    serverDraftContextAvailable: serverDraftContext !== null,
    preparationInputFactsAvailable,
    purePreparationContractCallAllowed: false,
    preparedDraftPreflightAvailable: false,
    preparedDraftStoreCallAllowed: false,
    metadataOnlyServerFacts: true,
    rawIdempotencyKeyIncluded: false,
    draftWritePersistenceAllowed: false,
    draftPersistenceAllowed: false,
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
    requiredControls: Object.freeze(draftRequestBodyAccepted ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function statusFor(
  preparationInputFactsAvailable: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactsReasonCode[]
): CaseProofExternalExchangeDraftServerFactsStatus {
  if (preparationInputFactsAvailable) return "server_facts_ready";
  return reasonCodes.includes("draft_server_facts_disabled") ? "disabled_not_available" : "blocked";
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function hasUnexpectedServerContextKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedServerDraftContextKeys.includes(key));
}

function hasForbiddenBoundaryKey(input: unknown, seen = new Set<object>()): boolean {
  if (input === null || typeof input !== "object") return false;
  if (seen.has(input)) return false;
  seen.add(input);

  if (Array.isArray(input)) {
    return input.some((value) => hasForbiddenBoundaryKey(value, seen));
  }

  return Object.entries(input).some(([key, value]) => {
    return forbiddenBoundaryKeys.has(key.toLowerCase()) || hasForbiddenBoundaryKey(value, seen);
  });
}

function unique<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}
