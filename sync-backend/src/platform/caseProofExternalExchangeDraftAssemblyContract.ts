import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import { caseProofExternalExchangeDraftActionClassSchema } from "./caseProofExternalExchangeDraftPersistenceContract";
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
  type CaseProofExternalExchangeSendContractResult
} from "./caseProofExternalExchangeSendContract";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof draft assembly identifier.");

const timestampSchema = z
  .string()
  .refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
    message: "Expected ISO 8601 date-time string."
  });

const serverDraftContextSchema = z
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

export const caseProofExternalExchangeDraftAssemblyStatusSchema = z.enum([
  "blocked",
  "server_assembly_required",
  "preparation_input_ready"
]);

export const caseProofExternalExchangeDraftAssemblyControlSchema = z.enum([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "external_exchange_send_contract_result_required",
  "server_draft_context_required",
  "idempotency_digest_required",
  "pure_preparation_contract_not_called_by_route",
  "prepared_draft_preflight_not_called_by_route",
  "store_write_not_called_by_route",
  "metadata_only_assembly",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftAssemblyReasonCodeSchema = z.enum([
  "invalid_request",
  "route_policy_not_allowed",
  "create_draft_route_required",
  "invalid_active_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "request_body_schema_not_allowed",
  "draft_request_body_required",
  "exchange_send_contract_result_required",
  "exchange_send_contract_not_eligible",
  "server_draft_context_required",
  "invalid_server_draft_context",
  "action_not_draft_preparable",
  "action_class_mismatch",
  "delivery_channel_mismatch",
  "account_scope_blocked",
  "target_lab_mismatch",
  "target_lab_directory_entry_mismatch",
  "linked_caseproof_account_required",
  "linked_caseproof_account_forbidden",
  "idempotency_digest_required",
  "preparation_input_ready",
  "preparation_input_not_ready",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_assembly",
  "no_phi_in_assembly",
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

export const caseProofExternalExchangeDraftAssemblyResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftAssemblyStatusSchema,
    requiredRole: z.literal("operator_or_stricter"),
    draftAssemblyAllowed: z.boolean(),
    serverDerivedActiveAccountScopeAvailable: z.boolean(),
    draftRequestBodyAccepted: z.boolean(),
    exchangeSendContractResultAvailable: z.boolean(),
    serverDraftContextAvailable: z.boolean(),
    preparationInputReady: z.boolean(),
    purePreparationContractCallAllowed: z.literal(false),
    preparedDraftPreflightAvailable: z.literal(false),
    preparedDraftStoreCallAllowed: z.literal(false),
    metadataOnlyAssembly: z.literal(true),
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
    requiredControls: z.array(caseProofExternalExchangeDraftAssemblyControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftAssemblyReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftAssemblyStatus = z.infer<
  typeof caseProofExternalExchangeDraftAssemblyStatusSchema
>;
export type CaseProofExternalExchangeDraftAssemblyControl = z.infer<
  typeof caseProofExternalExchangeDraftAssemblyControlSchema
>;
export type CaseProofExternalExchangeDraftAssemblyReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftAssemblyReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftAssemblyResult = Readonly<{
  status: CaseProofExternalExchangeDraftAssemblyStatus;
  requiredRole: "operator_or_stricter";
  draftAssemblyAllowed: boolean;
  serverDerivedActiveAccountScopeAvailable: boolean;
  draftRequestBodyAccepted: boolean;
  exchangeSendContractResultAvailable: boolean;
  serverDraftContextAvailable: boolean;
  preparationInputReady: boolean;
  purePreparationContractCallAllowed: false;
  preparedDraftPreflightAvailable: false;
  preparedDraftStoreCallAllowed: false;
  metadataOnlyAssembly: true;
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
  requiredControls: readonly CaseProofExternalExchangeDraftAssemblyControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftAssemblyReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftAssemblyInput {
  routePolicy: CaseProofExternalExchangeRoutePolicyResult;
  activeAccountScope: AccountScope;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
  draftRequestBody: unknown;
  exchangeSendContractResult: CaseProofExternalExchangeSendContractResult | null;
  serverDraftContext: unknown | null;
}

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "draftRequestBody",
  "exchangeSendContractResult",
  "requestBodySchemaResult",
  "routePolicy",
  "serverDraftContext"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "external_exchange_send_contract_result_required",
  "server_draft_context_required",
  "idempotency_digest_required",
  "pure_preparation_contract_not_called_by_route",
  "prepared_draft_preflight_not_called_by_route",
  "store_write_not_called_by_route",
  "metadata_only_assembly",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftAssemblyControl[]);

const invariantReasonCodes = Object.freeze([
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_assembly",
  "no_phi_in_assembly",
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
] satisfies CaseProofExternalExchangeDraftAssemblyReasonCode[]);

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

export function evaluateCaseProofExternalExchangeDraftAssemblyContract(
  input: unknown
): CaseProofExternalExchangeDraftAssemblyResult {
  if (!isRecord(input)) {
    return result(false, false, false, false, false, [
      "invalid_request",
      "preparation_input_not_ready",
      "draft_write_forbidden"
    ]);
  }

  if (hasForbiddenBoundaryKey(input) || hasUnexpectedKeys(input)) {
    return result(false, false, false, false, false, [
      "invalid_request",
      "preparation_input_not_ready",
      "draft_write_forbidden"
    ]);
  }

  const routePolicy = caseProofExternalExchangeRoutePolicyResultSchema.safeParse(input.routePolicy);
  if (
    !routePolicy.success ||
    routePolicy.data.status !== "allowed_metadata_only" ||
    routePolicy.data.routePolicyAllowed !== true
  ) {
    return result(false, false, false, false, false, [
      "route_policy_not_allowed",
      "preparation_input_not_ready",
      "draft_write_forbidden"
    ]);
  }

  if (
    routePolicy.data.operation !== "create_draft" ||
    routePolicy.data.method !== "POST" ||
    routePolicy.data.bodyClass !== "metadata_only_draft_request"
  ) {
    return result(false, false, false, false, false, [
      "create_draft_route_required",
      "preparation_input_not_ready",
      "draft_write_forbidden"
    ]);
  }

  const accountScope = accountScopeSchema.safeParse(input.activeAccountScope);
  if (!accountScope.success) {
    return result(false, false, false, false, false, [
      "invalid_active_account_scope",
      "preparation_input_not_ready",
      "draft_write_forbidden"
    ]);
  }

  if (!["owner", "admin", "operator"].includes(accountScope.data.membershipRole)) {
    return result(false, false, false, false, false, [
      "operator_role_required",
      "preparation_input_not_ready",
      "draft_write_forbidden"
    ]);
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result(false, false, false, false, false, [
      "source_account_scope_required",
      "preparation_input_not_ready",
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
    return result(true, false, false, false, false, [
      "request_body_schema_not_allowed",
      "preparation_input_not_ready",
      "draft_write_forbidden"
    ]);
  }

  const draftRequestBody = caseProofExternalExchangeDraftRequestBodySchema.safeParse(input.draftRequestBody);
  if (!draftRequestBody.success) {
    return result(true, false, false, false, false, [
      "draft_request_body_required",
      "preparation_input_not_ready",
      "draft_write_forbidden"
    ]);
  }

  const exchangeSendContractResult = caseProofExternalExchangeSendContractResultSchema.safeParse(
    input.exchangeSendContractResult
  );
  const serverDraftContext = serverDraftContextSchema.safeParse(input.serverDraftContext);

  if (!exchangeSendContractResult.success || !serverDraftContext.success) {
    const exchangeMissing = input.exchangeSendContractResult === null || input.exchangeSendContractResult === undefined;
    const serverContextMissing = input.serverDraftContext === null || input.serverDraftContext === undefined;
    return result(
      true,
      true,
      exchangeSendContractResult.success,
      serverDraftContext.success,
      false,
      [
        ...(!exchangeSendContractResult.success
          ? [
              exchangeMissing
                ? "exchange_send_contract_result_required" as const
                : "exchange_send_contract_not_eligible" as const
            ]
          : []),
        ...(!serverDraftContext.success
          ? [
              serverContextMissing
                ? "server_draft_context_required" as const
                : "invalid_server_draft_context" as const
            ]
          : []),
        "preparation_input_not_ready",
        ...invariantReasonCodes
      ]
    );
  }

  if (
    exchangeSendContractResult.data.status !== "eligible_draft" ||
    exchangeSendContractResult.data.exchangeSendContractEligible !== true
  ) {
    return result(true, true, true, true, false, [
      "exchange_send_contract_not_eligible",
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  const draftActionClass = caseProofExternalExchangeDraftActionClassSchema.safeParse(
    draftRequestBody.data.actionClass
  );
  if (!draftActionClass.success) {
    return result(true, true, true, true, false, [
      "action_not_draft_preparable",
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  if (exchangeSendContractResult.data.actionClass !== draftRequestBody.data.actionClass) {
    return result(true, true, true, true, false, [
      "action_class_mismatch",
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  if (exchangeSendContractResult.data.deliveryChannel !== draftRequestBody.data.deliveryChannel) {
    return result(true, true, true, true, false, [
      "delivery_channel_mismatch",
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  if (exchangeSendContractResult.data.sourceAccountId !== accountScope.data.accountId) {
    return result(true, true, true, true, false, [
      "account_scope_blocked",
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  const targetLabId = boundedIdentifier.safeParse(exchangeSendContractResult.data.targetLabId);
  if (!targetLabId.success) {
    return result(true, true, true, true, false, [
      "target_lab_mismatch",
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  if (serverDraftContext.data.targetLabDirectoryEntryId !== draftRequestBody.data.targetLabDirectoryEntryId) {
    return result(true, true, true, true, false, [
      "target_lab_directory_entry_mismatch",
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  const linkedReason = linkedAccountReasonCode(
    draftActionClass.data,
    serverDraftContext.data.linkedCaseProofAccountId
  );
  if (linkedReason !== null) {
    return result(true, true, true, true, false, [
      linkedReason,
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  if (
    serverDraftContext.data.idempotencyKeyDigest === draftRequestBody.data.idempotencyKey ||
    !boundedIdentifier.safeParse(serverDraftContext.data.idempotencyKeyDigest).success
  ) {
    return result(true, true, true, true, false, [
      "idempotency_digest_required",
      "preparation_input_not_ready",
      ...invariantReasonCodes
    ]);
  }

  return result(true, true, true, true, true, [
    "preparation_input_ready",
    ...invariantReasonCodes
  ]);
}

export function isSafeCaseProofExternalExchangeDraftAssemblyResult(
  value: unknown
): value is CaseProofExternalExchangeDraftAssemblyResult {
  return caseProofExternalExchangeDraftAssemblyResultSchema.safeParse(value).success;
}

function result(
  serverDerivedActiveAccountScopeAvailable: boolean,
  draftRequestBodyAccepted: boolean,
  exchangeSendContractResultAvailable: boolean,
  serverDraftContextAvailable: boolean,
  preparationInputReady: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftAssemblyReasonCode[]
): CaseProofExternalExchangeDraftAssemblyResult {
  return Object.freeze({
    status: statusFor(preparationInputReady, draftRequestBodyAccepted),
    requiredRole: "operator_or_stricter",
    draftAssemblyAllowed: draftRequestBodyAccepted,
    serverDerivedActiveAccountScopeAvailable,
    draftRequestBodyAccepted,
    exchangeSendContractResultAvailable,
    serverDraftContextAvailable,
    preparationInputReady,
    purePreparationContractCallAllowed: false,
    preparedDraftPreflightAvailable: false,
    preparedDraftStoreCallAllowed: false,
    metadataOnlyAssembly: true,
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
  preparationInputReady: boolean,
  draftRequestBodyAccepted: boolean
): CaseProofExternalExchangeDraftAssemblyStatus {
  if (preparationInputReady) return "preparation_input_ready";
  return draftRequestBodyAccepted ? "server_assembly_required" : "blocked";
}

function linkedAccountReasonCode(
  actionClass: string,
  linkedCaseProofAccountId: string | null
): CaseProofExternalExchangeDraftAssemblyReasonCode | null {
  if (actionClass.startsWith("caseproof_") && linkedCaseProofAccountId === null) {
    return "linked_caseproof_account_required";
  }

  if (!actionClass.startsWith("caseproof_") && linkedCaseProofAccountId !== null) {
    return "linked_caseproof_account_forbidden";
  }

  return null;
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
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
