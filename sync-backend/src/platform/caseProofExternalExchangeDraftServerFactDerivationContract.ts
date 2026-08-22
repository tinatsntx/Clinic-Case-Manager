import { z } from "zod";
import { accountScopeSchema, type AccountScope } from "./accountIsolation";
import { casePacketBaseSchema } from "./casePacket";
import {
  reviewCasePacketWithTemplate,
  type CasePacketReviewResult
} from "./casePacketReview";
import { caseProofTemplateKeys, type CaseProofTemplateKey } from "./caseRequirementTemplates";
import {
  caseProofExternalExchangeDraftServerContextSchema,
  type CaseProofExternalExchangeDraftServerContext
} from "./caseProofExternalExchangeDraftServerFactsContract";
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
  caseProofRoutingDecisionStatusSchema,
  decideCaseProofRouting,
  type CaseProofRoutingDecision
} from "./caseProofRoutingDecision";
import {
  caseProofLabVerificationStatusSchema,
  labConnectionStatusSchema
} from "./labDirectory";
import {
  assertLabDirectoryRowTrustedIdentityRules,
  mapLabDirectoryRowToEntry,
  mapCaseProofLabDirectoryRow,
  type CaseProofLabDirectoryPersistenceRecord
} from "./labDirectoryPersistenceContract";
import { labRoutingModeSchema } from "./labRouting";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof draft source-fact identifier.");

const templateKeySchema = z.enum(caseProofTemplateKeys);

const routingDecisionFactSchema = z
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

const packetReviewFactSchema = z
  .object({
    packetId: boundedIdentifier,
    sourceAccountId: boundedIdentifier,
    targetLabId: boundedIdentifier,
    reviewStatus: z.enum([
      "ready_for_human_review",
      "missing_required_info",
      "blocked_by_scope",
      "invalid_packet"
    ]),
    missingInfoDraftAvailable: z.boolean(),
    missingInfoDraftSendState: z.literal("draft_only").nullable(),
    humanReviewRequired: z.literal(true),
    exchangeEligible: z.boolean(),
    manualPacketAllowed: z.boolean()
  })
  .strict();

const verifiedLabLookupFactSchema = z
  .object({
    status: z.enum(["not_found", "blocked", "verified_active"]),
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

export const caseProofExternalExchangeDraftServerFactDerivationStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "server_fact_sources_derived"
]);

export const caseProofExternalExchangeDraftServerFactDerivationControlSchema = z.enum([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "case_packet_required",
  "requirement_template_required",
  "trusted_lab_directory_row_required",
  "routing_decision_derived_server_side",
  "packet_review_derived_server_side",
  "verified_lab_lookup_derived_server_side",
  "server_draft_context_derived_server_side",
  "server_facts_contract_not_called",
  "route_consumer_not_enabled",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_called",
  "store_write_not_called",
  "metadata_only_source_derivation",
  "no_autosend",
  "disabled_by_default"
]);

export const caseProofExternalExchangeDraftServerFactDerivationReasonCodeSchema = z.enum([
  "server_fact_derivation_disabled",
  "disabled_before_scope",
  "invalid_request",
  "route_policy_not_allowed",
  "create_draft_route_required",
  "invalid_active_account_scope",
  "operator_role_required",
  "source_account_scope_required",
  "request_body_schema_not_allowed",
  "draft_request_body_required",
  "invalid_requirement_template",
  "invalid_case_packet",
  "invalid_lab_directory_row",
  "inactive_lab_directory_row",
  "lab_directory_scope_mismatch",
  "lab_directory_identity_not_trusted",
  "routing_decision_derived",
  "packet_review_derived",
  "verified_lab_lookup_derived",
  "verified_lab_lookup_not_required",
  "server_draft_context_derived",
  "server_draft_context_required",
  "idempotency_digest_required",
  "server_facts_input_ready",
  "preparation_input_facts_not_available",
  "server_facts_contract_not_called",
  "route_consumer_not_enabled",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_source_derivation",
  "no_phi_in_source_derivation",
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

export const caseProofExternalExchangeDraftServerFactDerivationResultSchema = z
  .object({
    status: caseProofExternalExchangeDraftServerFactDerivationStatusSchema,
    requiredRole: z.literal("operator_or_stricter"),
    serverFactDerivationAllowed: z.boolean(),
    routePolicyAccepted: z.boolean(),
    serverDerivedActiveAccountScopeAvailable: z.boolean(),
    draftRequestBodyAccepted: z.boolean(),
    casePacketAccepted: z.boolean(),
    trustedLabDirectoryRowAccepted: z.boolean(),
    routingDecision: routingDecisionFactSchema.nullable(),
    packetReview: packetReviewFactSchema.nullable(),
    verifiedLabLookup: verifiedLabLookupFactSchema.nullable(),
    serverDraftContext: caseProofExternalExchangeDraftServerContextSchema.nullable(),
    routingDecisionDerived: z.boolean(),
    packetReviewDerived: z.boolean(),
    verifiedLabLookupDerived: z.boolean(),
    serverDraftContextDerived: z.boolean(),
    serverFactsInputReady: z.boolean(),
    serverFactsContractCallAllowed: z.literal(false),
    routeConsumerAllowed: z.literal(false),
    preparationInputReady: z.literal(false),
    purePreparationContractCallAllowed: z.literal(false),
    preparedDraftPreflightAvailable: z.literal(false),
    preparedDraftStoreCallAllowed: z.literal(false),
    metadataOnlySourceDerivation: z.literal(true),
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
    requiredControls: z.array(caseProofExternalExchangeDraftServerFactDerivationControlSchema),
    reasonCodes: z.array(caseProofExternalExchangeDraftServerFactDerivationReasonCodeSchema)
  })
  .strict();

export type CaseProofExternalExchangeDraftServerFactDerivationStatus = z.infer<
  typeof caseProofExternalExchangeDraftServerFactDerivationStatusSchema
>;
export type CaseProofExternalExchangeDraftServerFactDerivationControl = z.infer<
  typeof caseProofExternalExchangeDraftServerFactDerivationControlSchema
>;
export type CaseProofExternalExchangeDraftServerFactDerivationReasonCode = z.infer<
  typeof caseProofExternalExchangeDraftServerFactDerivationReasonCodeSchema
>;
export type CaseProofExternalExchangeDraftServerFactDerivationResult = Readonly<{
  status: CaseProofExternalExchangeDraftServerFactDerivationStatus;
  requiredRole: "operator_or_stricter";
  serverFactDerivationAllowed: boolean;
  routePolicyAccepted: boolean;
  serverDerivedActiveAccountScopeAvailable: boolean;
  draftRequestBodyAccepted: boolean;
  casePacketAccepted: boolean;
  trustedLabDirectoryRowAccepted: boolean;
  routingDecision: CaseProofRoutingDecision | null;
  packetReview: z.infer<typeof packetReviewFactSchema> | null;
  verifiedLabLookup: z.infer<typeof verifiedLabLookupFactSchema> | null;
  serverDraftContext: CaseProofExternalExchangeDraftServerContext | null;
  routingDecisionDerived: boolean;
  packetReviewDerived: boolean;
  verifiedLabLookupDerived: boolean;
  serverDraftContextDerived: boolean;
  serverFactsInputReady: boolean;
  serverFactsContractCallAllowed: false;
  routeConsumerAllowed: false;
  preparationInputReady: false;
  purePreparationContractCallAllowed: false;
  preparedDraftPreflightAvailable: false;
  preparedDraftStoreCallAllowed: false;
  metadataOnlySourceDerivation: true;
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
  requiredControls: readonly CaseProofExternalExchangeDraftServerFactDerivationControl[];
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactDerivationReasonCode[];
}>;

export interface CaseProofExternalExchangeDraftServerFactDerivationInput {
  serverFactDerivationGateEnabled: boolean;
  draftServerFactsGateEnabled: boolean;
  externalExchangeSendGateEnabled: boolean;
  standingPermissionConfirmed: boolean;
  ownerApprovedVaExternalExchange: boolean;
  routePolicy: CaseProofExternalExchangeRoutePolicyResult;
  activeAccountScope: AccountScope;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
  draftRequestBody: unknown;
  casePacket: unknown;
  templateKey: CaseProofTemplateKey;
  labDirectoryRow: unknown;
  serverDraftContext: unknown;
  humanReviewConfirmed: boolean;
  staffConfirmationRecorded: boolean;
}

const allowedInputKeys = Object.freeze([
  "activeAccountScope",
  "casePacket",
  "draftRequestBody",
  "draftServerFactsGateEnabled",
  "externalExchangeSendGateEnabled",
  "humanReviewConfirmed",
  "labDirectoryRow",
  "ownerApprovedVaExternalExchange",
  "requestBodySchemaResult",
  "routePolicy",
  "serverDraftContext",
  "serverFactDerivationGateEnabled",
  "staffConfirmationRecorded",
  "standingPermissionConfirmed",
  "templateKey"
]);

const sourceAccountKinds = Object.freeze(["doctor_office", "va_clinic", "demo"]);

const requiredControls = Object.freeze([
  "route_policy_required",
  "server_derived_active_account_scope_required",
  "request_body_schema_required",
  "strict_draft_request_body_required",
  "case_packet_required",
  "requirement_template_required",
  "trusted_lab_directory_row_required",
  "routing_decision_derived_server_side",
  "packet_review_derived_server_side",
  "verified_lab_lookup_derived_server_side",
  "server_draft_context_derived_server_side",
  "server_facts_contract_not_called",
  "route_consumer_not_enabled",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_called",
  "store_write_not_called",
  "metadata_only_source_derivation",
  "no_autosend",
  "disabled_by_default"
] satisfies CaseProofExternalExchangeDraftServerFactDerivationControl[]);

const invariantReasonCodes = Object.freeze([
  "route_consumer_not_enabled",
  "server_facts_contract_not_called",
  "pure_preparation_contract_not_called",
  "prepared_draft_preflight_not_available",
  "store_write_not_called",
  "metadata_only_source_derivation",
  "no_phi_in_source_derivation",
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
] satisfies CaseProofExternalExchangeDraftServerFactDerivationReasonCode[]);

const forbiddenTopLevelKeys = new Set(
  [
    "routingDecision",
    "packetReview",
    "verifiedLabLookup",
    "serverFactsResult",
    "preparationResult",
    "idempotencyDigestLookup",
    "draftStore",
    "draftWriteStore",
    "createPreparedDraftIfAbsent",
    "rawIdempotencyKey",
    "sourceFacts",
    "clientProvidedSourceFacts",
    "rawPayload",
    "rawRequestBody",
    "rawResponse",
    "providerPayload",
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
    "sendNow",
    "dispatch",
    "acceptLabCase",
    "holdLabCase",
    "writeStatusEvent"
  ].map((key) => key.toLowerCase())
);

export function evaluateCaseProofExternalExchangeDraftServerFactDerivationContract(
  input: unknown
): CaseProofExternalExchangeDraftServerFactDerivationResult {
  if (!isRecord(input) || input.serverFactDerivationGateEnabled !== true) {
    return result({
      reasonCodes: ["server_fact_derivation_disabled", "disabled_before_scope", "draft_write_forbidden"]
    });
  }

  if (hasUnexpectedKeys(input) || hasForbiddenTopLevelKey(input)) {
    return result({
      reasonCodes: ["invalid_request", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const routePolicy = caseProofExternalExchangeRoutePolicyResultSchema.safeParse(input.routePolicy);
  if (
    !routePolicy.success ||
    routePolicy.data.status !== "allowed_metadata_only" ||
    routePolicy.data.routePolicyAllowed !== true
  ) {
    return result({
      routePolicyAccepted: false,
      reasonCodes: ["route_policy_not_allowed", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  if (
    routePolicy.data.operation !== "create_draft" ||
    routePolicy.data.method !== "POST" ||
    routePolicy.data.bodyClass !== "metadata_only_draft_request"
  ) {
    return result({
      routePolicyAccepted: true,
      reasonCodes: ["create_draft_route_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const accountScope = accountScopeSchema.safeParse(input.activeAccountScope);
  if (!accountScope.success) {
    return result({
      routePolicyAccepted: true,
      reasonCodes: ["invalid_active_account_scope", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  if (!["owner", "admin", "operator"].includes(accountScope.data.membershipRole)) {
    return result({
      routePolicyAccepted: true,
      reasonCodes: ["operator_role_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  if (!sourceAccountKinds.includes(accountScope.data.accountKind)) {
    return result({
      routePolicyAccepted: true,
      reasonCodes: ["source_account_scope_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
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
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      reasonCodes: ["request_body_schema_not_allowed", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const draftRequestBody = caseProofExternalExchangeDraftRequestBodySchema.safeParse(input.draftRequestBody);
  if (!draftRequestBody.success) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      reasonCodes: ["draft_request_body_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const templateKey = templateKeySchema.safeParse(input.templateKey);
  if (!templateKey.success) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      reasonCodes: ["invalid_requirement_template", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const packet = casePacketBaseSchema.safeParse(input.casePacket);
  if (!packet.success) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      reasonCodes: ["invalid_case_packet", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const labDirectoryRecord = mapCaseProofLabDirectoryRow(input.labDirectoryRow);
  if (!labDirectoryRecord.ok) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      casePacketAccepted: true,
      reasonCodes: ["invalid_lab_directory_row", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  if (!labDirectoryRecord.value.active) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      casePacketAccepted: true,
      reasonCodes: ["inactive_lab_directory_row", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  if (labDirectoryRecord.value.createdByAccountId !== accountScope.data.accountId) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      casePacketAccepted: true,
      reasonCodes: ["lab_directory_scope_mismatch", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const trustedIdentity = assertLabDirectoryRowTrustedIdentityRules(input.labDirectoryRow);
  if (!trustedIdentity.ok) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      casePacketAccepted: true,
      reasonCodes: [
        "lab_directory_identity_not_trusted",
        "preparation_input_facts_not_available",
        "draft_write_forbidden"
      ]
    });
  }

  const serverDraftContext = caseProofExternalExchangeDraftServerContextSchema.safeParse(input.serverDraftContext);
  if (!serverDraftContext.success) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      casePacketAccepted: true,
      trustedLabDirectoryRowAccepted: true,
      reasonCodes: ["server_draft_context_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  if (serverDraftContext.data.idempotencyKeyDigest === draftRequestBody.data.idempotencyKey) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      casePacketAccepted: true,
      trustedLabDirectoryRowAccepted: true,
      reasonCodes: ["idempotency_digest_required", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const labDirectoryEntry = mapLabDirectoryRowToEntry(input.labDirectoryRow);
  if (!labDirectoryEntry.ok) {
    return result({
      routePolicyAccepted: true,
      serverDerivedActiveAccountScopeAvailable: true,
      draftRequestBodyAccepted: true,
      casePacketAccepted: true,
      reasonCodes: ["invalid_lab_directory_row", "preparation_input_facts_not_available", "draft_write_forbidden"]
    });
  }

  const routingDecision = decideCaseProofRouting({
    accountScope: accountScope.data,
    labDirectoryEntry: labDirectoryEntry.value,
    casePacket: packet.data,
    templateKey: templateKey.data,
    decisionId: draftRequestBody.data.routingDecisionId,
    draftId: serverDraftContext.data.draftId,
    ownerApprovedExternalExchange: input.ownerApprovedVaExternalExchange === true
  });

  const packetReview = compactPacketReview(
    reviewCasePacketWithTemplate(packet.data, templateKey.data, {
      accountScope: accountScope.data,
      targetLabAccountId: trustedIdentity.value.verifiedCaseProofAccountId,
      targetLabVerifiedCaseProof: trustedIdentity.value.seamlessExchangeCandidate,
      ownerApprovedExternalExchange: input.ownerApprovedVaExternalExchange === true,
      draftId: serverDraftContext.data.draftId
    }),
    packet.data
  );

  const verifiedLabLookup = buildVerifiedLabLookupFact(accountScope.data, labDirectoryRecord.value);

  const readinessBlocker = sourceReadinessBlocker(
    accountScope.data,
    draftRequestBody.data,
    packet.data,
    routingDecision,
    packetReview,
    verifiedLabLookup,
    serverDraftContext.data
  );
  return result({
    routePolicyAccepted: true,
    serverDerivedActiveAccountScopeAvailable: true,
    draftRequestBodyAccepted: true,
    casePacketAccepted: true,
    trustedLabDirectoryRowAccepted: true,
    routingDecision,
    packetReview,
    verifiedLabLookup,
    serverDraftContext: serverDraftContext.data,
    reasonCodes: [
      "routing_decision_derived",
      "packet_review_derived",
      verifiedLabLookup === null ? "verified_lab_lookup_not_required" : "verified_lab_lookup_derived",
      "server_draft_context_derived",
      readinessBlocker ?? "server_facts_input_ready",
      ...(readinessBlocker === null ? [] : ["preparation_input_facts_not_available" as const]),
      ...invariantReasonCodes
    ]
  });
}

export function isSafeCaseProofExternalExchangeDraftServerFactDerivationResult(
  value: unknown
): value is CaseProofExternalExchangeDraftServerFactDerivationResult {
  return caseProofExternalExchangeDraftServerFactDerivationResultSchema.safeParse(value).success;
}

function compactPacketReview(
  review: CasePacketReviewResult,
  packet: z.infer<typeof casePacketBaseSchema>
): z.infer<typeof packetReviewFactSchema> {
  return Object.freeze({
    packetId: review.packetId,
    sourceAccountId: packet.sourceAccountId,
    targetLabId: packet.targetLabId,
    reviewStatus: review.reviewStatus,
    missingInfoDraftAvailable: review.missingInfoDraft !== null,
    missingInfoDraftSendState: review.missingInfoDraft?.sendState ?? null,
    humanReviewRequired: true,
    exchangeEligible: review.exchangeEligible,
    manualPacketAllowed: review.manualPacketAllowed
  });
}

function buildVerifiedLabLookupFact(
  accountScope: AccountScope,
  labDirectoryEntry: CaseProofLabDirectoryPersistenceRecord
): z.infer<typeof verifiedLabLookupFactSchema> | null {
  if (labDirectoryEntry.entryKind !== "caseproof_lab") {
    return null;
  }

  return Object.freeze({
    status: labDirectoryEntry.seamlessExchangeCandidate ? "verified_active" : "blocked",
    selectedLabDirectoryEntryId: labDirectoryEntry.labId,
    sourceAccountId: accountScope.accountId,
    targetLabId: labDirectoryEntry.labId,
    linkedCaseProofAccountId: labDirectoryEntry.linkedCaseProofAccountId,
    connectionStatus: labDirectoryEntry.connectionStatus,
    verificationStatus: labDirectoryEntry.caseProofVerificationStatus,
    reasonCodes: [
      labDirectoryEntry.seamlessExchangeCandidate
        ? "verified_active_caseproof_lab"
        : "verified_lab_lookup_blocked"
    ],
    lookupAllowed: false,
    labExchangeAllowed: false,
    sendAllowed: false
  });
}

function sourceReadinessBlocker(
  accountScope: AccountScope,
  draftRequestBody: z.infer<typeof caseProofExternalExchangeDraftRequestBodySchema>,
  packet: z.infer<typeof casePacketBaseSchema>,
  routingDecision: CaseProofRoutingDecision,
  packetReview: z.infer<typeof packetReviewFactSchema>,
  verifiedLabLookup: z.infer<typeof verifiedLabLookupFactSchema> | null,
  serverDraftContext: CaseProofExternalExchangeDraftServerContext
): CaseProofExternalExchangeDraftServerFactDerivationReasonCode | null {
  if (
    packet.sourceAccountId !== accountScope.accountId ||
    routingDecision.sourceAccountId !== accountScope.accountId ||
    packetReview.sourceAccountId !== accountScope.accountId
  ) {
    return "lab_directory_scope_mismatch";
  }

  if (
    draftRequestBody.reviewedPacketId !== packet.packetId ||
    routingDecision.packetId !== packet.packetId ||
    packetReview.packetId !== packet.packetId
  ) {
    return "invalid_case_packet";
  }

  if (
    draftRequestBody.routingDecisionId !== routingDecision.decisionId ||
    routingDecision.targetLabId !== packet.targetLabId ||
    packetReview.targetLabId !== packet.targetLabId
  ) {
    return "invalid_case_packet";
  }

  if (
    draftRequestBody.targetLabDirectoryEntryId !== packet.targetLabId ||
    serverDraftContext.targetLabDirectoryEntryId !== draftRequestBody.targetLabDirectoryEntryId
  ) {
    return "lab_directory_scope_mismatch";
  }

  if (serverDraftContext.idempotencyKeyDigest === draftRequestBody.idempotencyKey) {
    return "idempotency_digest_required";
  }

  if (draftRequestBody.actionClass.startsWith("caseproof_")) {
    if (
      verifiedLabLookup === null ||
      verifiedLabLookup.status !== "verified_active" ||
      verifiedLabLookup.sourceAccountId !== accountScope.accountId ||
      verifiedLabLookup.targetLabId !== packet.targetLabId ||
      verifiedLabLookup.selectedLabDirectoryEntryId !== draftRequestBody.targetLabDirectoryEntryId ||
      verifiedLabLookup.linkedCaseProofAccountId !== serverDraftContext.linkedCaseProofAccountId
    ) {
      return "lab_directory_identity_not_trusted";
    }
  } else if (serverDraftContext.linkedCaseProofAccountId !== null) {
    return "lab_directory_identity_not_trusted";
  }

  return null;
}

function result(input: {
  routePolicyAccepted?: boolean;
  serverDerivedActiveAccountScopeAvailable?: boolean;
  draftRequestBodyAccepted?: boolean;
  casePacketAccepted?: boolean;
  trustedLabDirectoryRowAccepted?: boolean;
  routingDecision?: CaseProofRoutingDecision | null;
  packetReview?: z.infer<typeof packetReviewFactSchema> | null;
  verifiedLabLookup?: z.infer<typeof verifiedLabLookupFactSchema> | null;
  serverDraftContext?: CaseProofExternalExchangeDraftServerContext | null;
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactDerivationReasonCode[];
}): CaseProofExternalExchangeDraftServerFactDerivationResult {
  const routingDecision = input.routingDecision ?? null;
  const packetReview = input.packetReview ?? null;
  const verifiedLabLookup = input.verifiedLabLookup ?? null;
  const serverDraftContext = input.serverDraftContext ?? null;
  const serverFactsInputReady = input.reasonCodes.includes("server_facts_input_ready");

  return Object.freeze({
    status: statusFor(serverFactsInputReady, input.reasonCodes),
    requiredRole: "operator_or_stricter",
    serverFactDerivationAllowed: serverFactsInputReady,
    routePolicyAccepted: input.routePolicyAccepted === true,
    serverDerivedActiveAccountScopeAvailable: input.serverDerivedActiveAccountScopeAvailable === true,
    draftRequestBodyAccepted: input.draftRequestBodyAccepted === true,
    casePacketAccepted: input.casePacketAccepted === true,
    trustedLabDirectoryRowAccepted: input.trustedLabDirectoryRowAccepted === true,
    routingDecision,
    packetReview,
    verifiedLabLookup,
    serverDraftContext,
    routingDecisionDerived: routingDecision !== null,
    packetReviewDerived: packetReview !== null,
    verifiedLabLookupDerived: verifiedLabLookup !== null,
    serverDraftContextDerived: serverDraftContext !== null,
    serverFactsInputReady,
    serverFactsContractCallAllowed: false,
    routeConsumerAllowed: false,
    preparationInputReady: false,
    purePreparationContractCallAllowed: false,
    preparedDraftPreflightAvailable: false,
    preparedDraftStoreCallAllowed: false,
    metadataOnlySourceDerivation: true,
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
    requiredControls: Object.freeze(serverFactsInputReady ? [...requiredControls] : []),
    reasonCodes: Object.freeze(unique(input.reasonCodes))
  });
}

function statusFor(
  serverFactsInputReady: boolean,
  reasonCodes: readonly CaseProofExternalExchangeDraftServerFactDerivationReasonCode[]
): CaseProofExternalExchangeDraftServerFactDerivationStatus {
  if (serverFactsInputReady) return "server_fact_sources_derived";
  return reasonCodes.includes("server_fact_derivation_disabled") ? "disabled_not_available" : "blocked";
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}

function hasForbiddenTopLevelKey(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => forbiddenTopLevelKeys.has(key.toLowerCase()));
}

function unique<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}
