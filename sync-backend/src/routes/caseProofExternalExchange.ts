import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { authenticate } from "../auth/auth";
import type { AppConfig } from "../config";
import { accountScopeSchema, type AccountScope } from "../platform/accountIsolation";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountStore
} from "../platform/caseProofAccountStoreContract";
import {
  evaluateCaseProofExternalExchangeDraftReadContract,
  type CaseProofExternalExchangeDraftReadResult
} from "../platform/caseProofExternalExchangeDraftReadContract";
import {
  evaluateCaseProofExternalExchangeDraftPreparationHandoffContract,
  type CaseProofExternalExchangeDraftPreparationHandoffResult
} from "../platform/caseProofExternalExchangeDraftPreparationHandoffContract";
import {
  evaluateCaseProofExternalExchangeDraftPreparationContract,
  type CaseProofExternalExchangeDraftPreparationResult
} from "../platform/caseProofExternalExchangeDraftPreparationContract";
import {
  evaluateCaseProofExternalExchangeDraftPreflightContract,
  type CaseProofExternalExchangeDraftPreflightResult,
  type CaseProofExternalExchangePreparedDraftIdempotencyDigestLookup
} from "../platform/caseProofExternalExchangePreparedDraftPreflightContract";
import {
  evaluateCaseProofExternalExchangeDraftAssemblyContract,
  type CaseProofExternalExchangeDraftAssemblyResult
} from "../platform/caseProofExternalExchangeDraftAssemblyContract";
import {
  evaluateCaseProofExternalExchangeDraftServerFactsReadinessContract,
  type CaseProofExternalExchangeDraftServerFactsReadinessResult
} from "../platform/caseProofExternalExchangeDraftServerFactsReadinessContract";
import {
  evaluateCaseProofExternalExchangeDraftServerFactsContract,
  type CaseProofExternalExchangeDraftServerFactsResult
} from "../platform/caseProofExternalExchangeDraftServerFactsContract";
import {
  evaluateCaseProofExternalExchangeDraftServerFactDerivationContract,
  type CaseProofExternalExchangeDraftServerFactDerivationResult
} from "../platform/caseProofExternalExchangeDraftServerFactDerivationContract";
import {
  evaluateCaseProofExternalExchangeDraftServerFactSourcesContract,
  type CaseProofExternalExchangeDraftServerFactSourcesResult
} from "../platform/caseProofExternalExchangeDraftServerFactSourcesContract";
import {
  evaluateCaseProofExternalExchangeDraftWriteReadinessContract,
  type CaseProofExternalExchangeDraftWriteReadinessResult
} from "../platform/caseProofExternalExchangeDraftWriteReadinessContract";
import {
  evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract,
  type CaseProofExternalExchangeTerminalDraftTransitionReadinessResult
} from "../platform/caseProofExternalExchangeTerminalDraftTransitionReadinessContract";
import {
  evaluateCaseProofExternalExchangeTerminalDraftTransitionContract,
  type CaseProofExternalExchangeTerminalDraftTransitionKind,
  type CaseProofExternalExchangeTerminalDraftTransitionRequest,
  type CaseProofExternalExchangeTerminalDraftTransitionResult
} from "../platform/caseProofExternalExchangeTerminalDraftTransitionContract";
import {
  isCaseProofExternalExchangeDraftIdempotencyAmbiguityError,
  type CaseProofExternalExchangeDraftReadStore,
  type CaseProofExternalExchangeDraftTerminalWriteStore,
  type CaseProofExternalExchangeDraftWriteStore,
  type CaseProofExternalExchangePreparedDraftWriteCandidate,
  type CaseProofExternalExchangePreparedDraftWriteResult,
  type CaseProofExternalExchangeTerminalDraftWriteCandidate,
  type CaseProofExternalExchangeTerminalDraftWriteResult
} from "../platform/caseProofPostgresExternalExchangeDraftStore";
import {
  evaluateCaseProofExternalExchangeRoutePolicy,
  type CaseProofExternalExchangeRouteBodyClass,
  type CaseProofExternalExchangeRouteMethod,
  type CaseProofExternalExchangeRouteOperation,
  type CaseProofExternalExchangeRoutePolicyResult
} from "../platform/caseProofExternalExchangeRoutePolicy";
import {
  evaluateCaseProofExternalExchangeRequestBodySchema,
  type CaseProofExternalExchangeRequestBodyReasonCode,
  type CaseProofExternalExchangeRequestBodyResult
} from "../platform/caseProofExternalExchangeRequestBodyContract";
import { roleRank } from "../types";

export type CaseProofExternalExchangeAccountScopeStore = Pick<CaseProofAccountStore, "listMembershipsForUser">;

export type CaseProofExternalExchangeDraftSourceRetrievalInput = Readonly<{
  routePolicy: CaseProofExternalExchangeRoutePolicyResult;
  activeAccountScope: AccountScope;
  requestBodySchemaResult: CaseProofExternalExchangeRequestBodyResult;
  draftRequestBody: unknown;
}>;

export type CaseProofExternalExchangeDraftSourceRetrievalResult = Readonly<{
  casePacket: unknown;
  templateKey: unknown;
  labDirectoryRow: unknown;
  serverDraftContext: unknown;
  ownerApprovedVaExternalExchange?: boolean;
  humanReviewConfirmed?: boolean;
  staffConfirmationRecorded?: boolean;
}>;

export interface CaseProofExternalExchangeDraftSourceRetriever {
  getDraftSourceFacts(
    input: CaseProofExternalExchangeDraftSourceRetrievalInput
  ): Promise<CaseProofExternalExchangeDraftSourceRetrievalResult | null>;
}

type DraftParams = {
  draftId?: string;
};

const requestBodyPolicyByRequest = new WeakMap<FastifyRequest, CaseProofExternalExchangeRoutePolicyResult>();
const requestBodyContextByRequest = new WeakMap<FastifyRequest, RequestBodyParserContext>();
const draftReadContextByRequest = new WeakMap<FastifyRequest, DraftReadContext>();

type DraftReadContext = Readonly<{
  policy: CaseProofExternalExchangeRoutePolicyResult;
  activeAccountScope: AccountScope;
  requestedDraftId: string;
}>;

type RequestBodyParserContext = Readonly<{
  policy: CaseProofExternalExchangeRoutePolicyResult;
  activeAccountScope: AccountScope;
  requestedDraftId: string | null;
}>;

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

async function notImplemented(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(501).send({ error: "external_exchange_route_not_implemented" });
}

function activeMembershipToScope(membership: CaseProofAccountMembershipRecord): AccountScope | null {
  if (!membership.active || membership.deleted || membership.membershipStatus !== "active") {
    return null;
  }

  const parsed = accountScopeSchema.safeParse({
    accountId: membership.accountId,
    accountKind: membership.accountKind,
    userId: membership.userId,
    membershipRole: membership.role
  });
  return parsed.success ? parsed.data : null;
}

async function activeScopeForActor(
  store: CaseProofExternalExchangeAccountScopeStore | undefined,
  userId: string
): Promise<AccountScope | null> {
  if (!store) {
    return null;
  }

  const activeMemberships = (await store.listMembershipsForUser(userId)).filter(
    (membership) => membership.active && !membership.deleted && membership.membershipStatus === "active"
  );
  if (activeMemberships.length !== 1) {
    return null;
  }

  return activeMembershipToScope(activeMemberships[0]);
}

function queryMetadataFromUrl(url: string): Record<string, string> {
  const query = url.split("?", 2)[1];
  if (!query) {
    return {};
  }

  return Object.fromEntries(new URLSearchParams(query).entries());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requestHasBody(request: FastifyRequest): boolean {
  const contentLength = request.headers["content-length"];
  if (typeof contentLength === "string" && Number(contentLength) > 0) {
    return true;
  }
  if (Array.isArray(contentLength) && contentLength.some((value) => Number(value) > 0)) {
    return true;
  }
  return request.headers["transfer-encoding"] !== undefined;
}

function draftIdFromRequest(
  request: FastifyRequest,
  operation: CaseProofExternalExchangeRouteOperation
): string | null {
  if (operation === "create_draft") {
    return null;
  }

  const params = request.params as DraftParams;
  return params.draftId ?? null;
}

function evaluateRoutePolicy(
  config: AppConfig,
  authenticated: boolean,
  activeAccountScope: AccountScope | null,
  operation: CaseProofExternalExchangeRouteOperation,
  method: CaseProofExternalExchangeRouteMethod,
  bodyClass: CaseProofExternalExchangeRouteBodyClass,
  requestedDraftId: string | null,
  extraMetadata: Record<string, string> = {}
): CaseProofExternalExchangeRoutePolicyResult {
  return evaluateCaseProofExternalExchangeRoutePolicy({
    externalExchangeRoutesEnabled: config.caseProofExternalExchangeEnabled,
    authenticated,
    activeAccountScope,
    operation,
    method,
    bodyClass,
    requestedDraftId,
    ...extraMetadata
  });
}

function sendPolicy(reply: FastifyReply, policy: CaseProofExternalExchangeRoutePolicyResult) {
  return reply.code(policy.httpStatus).send({ policy });
}

function sendDraftRead(
  reply: FastifyReply,
  policy: CaseProofExternalExchangeRoutePolicyResult,
  draftRead: CaseProofExternalExchangeDraftReadResult
) {
  return reply.code(draftRead.httpStatus).send({ policy, draftRead });
}

function shouldIncludeDraftWriteReadiness(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return (
    policy.operation === "create_draft" &&
    policy.method === "POST" &&
    policy.bodyClass === "metadata_only_draft_request" &&
    requestBodySchema.requestBodySchemaAllowed === true
  );
}

function shouldIncludeDraftPreparationHandoff(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return shouldIncludeDraftWriteReadiness(policy, requestBodySchema);
}

function shouldIncludeDraftAssembly(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return shouldIncludeDraftWriteReadiness(policy, requestBodySchema);
}

function shouldIncludeDraftServerFactsReadiness(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return shouldIncludeDraftWriteReadiness(policy, requestBodySchema);
}

function shouldIncludeDraftServerFactSources(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return shouldIncludeDraftWriteReadiness(policy, requestBodySchema);
}

function shouldIncludeDraftServerFactDerivation(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return shouldIncludeDraftWriteReadiness(policy, requestBodySchema);
}

function shouldIncludeDraftServerFacts(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return shouldIncludeDraftWriteReadiness(policy, requestBodySchema);
}

function shouldIncludeDraftPreparation(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return shouldIncludeDraftWriteReadiness(policy, requestBodySchema);
}

function shouldIncludeDraftPreflight(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return shouldIncludeDraftWriteReadiness(policy, requestBodySchema);
}

function shouldIncludeTerminalTransitionReadiness(
  policy: CaseProofExternalExchangeRoutePolicyResult,
  requestBodySchema: SanitizedRequestBodySchemaResult
): boolean {
  return (
    policy.method === "POST" &&
    (policy.operation === "confirm_draft" || policy.operation === "cancel_draft") &&
    requestBodySchema.requestBodySchemaAllowed === true
  );
}

type SanitizedRequestBodySchemaResult = Omit<CaseProofExternalExchangeRequestBodyResult, "schemaVersion">;

type SanitizedDraftServerFactDerivationResult = Readonly<{
  status: CaseProofExternalExchangeDraftServerFactDerivationResult["status"];
  requiredRole: "operator_or_stricter";
  sourceRetrievalAllowed: boolean;
  routePolicyAccepted: boolean;
  serverDerivedActiveAccountScopeAvailable: boolean;
  draftRequestBodyAccepted: boolean;
  casePacketSourceAvailable: boolean;
  requirementTemplateSourceAvailable: boolean;
  labDirectoryRowSourceAvailable: boolean;
  serverDraftContextSourceAvailable: boolean;
  casePacketAccepted: boolean;
  trustedLabDirectoryRowAccepted: boolean;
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
  requiredControls: CaseProofExternalExchangeDraftServerFactDerivationResult["requiredControls"];
  reasonCodes: CaseProofExternalExchangeDraftServerFactDerivationResult["reasonCodes"];
}>;

type SanitizedDraftServerFactsResult = Omit<
  CaseProofExternalExchangeDraftServerFactsResult,
  "exchangeSendContractResult" | "serverDraftContext"
>;

type SanitizedDraftPreparationResult = Omit<CaseProofExternalExchangeDraftPreparationResult, "candidate">;

type SanitizedDraftPreflightResult = Omit<
  CaseProofExternalExchangeDraftPreflightResult,
  "newDraftCandidate" | "existingPreparedDraft"
>;

type SanitizedPreparedDraftWriteResult = Readonly<{
  status: CaseProofExternalExchangePreparedDraftWriteResult["status"];
  requiredRole: "operator_or_stricter";
  preparedDraftStoreCallAllowed: boolean;
  preparedDraftStoreCallAttempted: boolean;
  preparedDraftWriteCreated: boolean;
  idempotentExistingDraft: boolean;
  metadataOnlyPreparedDraftWrite: true;
  draftPayloadReturned: false;
  rawIdempotencyKeyIncluded: false;
  sendDispatchAllowed: false;
  labExchangeAllowed: false;
  statusEventWriteAllowed: false;
  labAcceptanceWriteAllowed: false;
  publicLinkAllowed: false;
  attachmentStorageAllowed: false;
  aiRuntimeAllowed: false;
  productionPhiEntryAllowed: false;
  routeEnablementAllowed: false;
  featureFlagEnablementAllowed: false;
  requiredControls: readonly string[];
  reasonCodes: readonly string[];
}>;

type SanitizedTerminalTransitionResult = Readonly<{
  status: CaseProofExternalExchangeTerminalDraftTransitionResult["status"];
  requiredRole: "operator_or_stricter";
  requestedTransition: CaseProofExternalExchangeTerminalDraftTransitionKind;
  terminalTransitionContractCallAllowed: boolean;
  terminalTransitionCandidateAllowed: boolean;
  terminalTransitionStoreCallAllowed: false;
  terminalTransitionWriteAllowed: false;
  metadataOnlyTransition: true;
  transitionPayloadReturned: false;
  rawIdempotencyKeyIncluded: false;
  draftWritePersistenceAllowed: false;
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
  requiredControls: CaseProofExternalExchangeTerminalDraftTransitionResult["requiredControls"];
  reasonCodes: CaseProofExternalExchangeTerminalDraftTransitionResult["reasonCodes"];
}>;

type SanitizedTerminalTransitionWriteResult = Readonly<{
  status: CaseProofExternalExchangeTerminalDraftWriteResult["status"];
  requiredRole: "operator_or_stricter";
  requestedTransition: CaseProofExternalExchangeTerminalDraftTransitionKind;
  terminalTransitionStoreCallAllowed: boolean;
  terminalTransitionStoreCallAttempted: boolean;
  terminalTransitionWriteApplied: boolean;
  metadataOnlyTerminalTransitionWrite: true;
  transitionPayloadReturned: false;
  draftPayloadReturned: false;
  rawIdempotencyKeyIncluded: false;
  sendDispatchAllowed: false;
  labExchangeAllowed: false;
  statusEventWriteAllowed: false;
  labAcceptanceWriteAllowed: false;
  publicLinkAllowed: false;
  attachmentStorageAllowed: false;
  aiRuntimeAllowed: false;
  productionPhiEntryAllowed: false;
  routeEnablementAllowed: false;
  featureFlagEnablementAllowed: false;
  requiredControls: readonly string[];
  reasonCodes: readonly string[];
}>;

type RouteDraftServerFactDerivationEvaluation = Readonly<{
  result: CaseProofExternalExchangeDraftServerFactDerivationResult;
  response: SanitizedDraftServerFactDerivationResult;
  ownerApprovedVaExternalExchange: boolean;
  humanReviewConfirmed: boolean;
  staffConfirmationRecorded: boolean;
}>;

function sanitizeRequestBodySchemaResult(
  result: CaseProofExternalExchangeRequestBodyResult,
  routePolicy: CaseProofExternalExchangeRoutePolicyResult
): SanitizedRequestBodySchemaResult {
  const bodyClassMatches = result.bodyClass === routePolicy.bodyClass;
  const requestBodySchemaAllowed = result.requestBodySchemaAllowed && bodyClassMatches;
  const reasonCodes: readonly CaseProofExternalExchangeRequestBodyReasonCode[] = requestBodySchemaAllowed
    ? result.reasonCodes
    : Array.from(new Set(["invalid_request" as const, ...result.reasonCodes]));

  return {
    status: requestBodySchemaAllowed ? result.status : "schema_rejected",
    bodyClass: result.bodyClass,
    requestBodySchemaAllowed,
    routeBodyParsingAllowed: result.routeBodyParsingAllowed,
    draftPersistenceAllowed: result.draftPersistenceAllowed,
    sendDispatchAllowed: result.sendDispatchAllowed,
    labExchangeAllowed: result.labExchangeAllowed,
    statusEventWriteAllowed: result.statusEventWriteAllowed,
    labAcceptanceWriteAllowed: result.labAcceptanceWriteAllowed,
    writesAllowed: result.writesAllowed,
    routeEnablementAllowed: result.routeEnablementAllowed,
    featureFlagEnablementAllowed: result.featureFlagEnablementAllowed,
    publicLinkAllowed: result.publicLinkAllowed,
    attachmentStorageAllowed: result.attachmentStorageAllowed,
    aiRuntimeAllowed: result.aiRuntimeAllowed,
    productionPhiEntryAllowed: result.productionPhiEntryAllowed,
    requiredControls: result.requiredControls,
    reasonCodes
  };
}

function sanitizeDraftServerFactDerivationResult(
  result: CaseProofExternalExchangeDraftServerFactDerivationResult,
  sourceAvailability: Pick<
    SanitizedDraftServerFactDerivationResult,
    | "sourceRetrievalAllowed"
    | "casePacketSourceAvailable"
    | "requirementTemplateSourceAvailable"
    | "labDirectoryRowSourceAvailable"
    | "serverDraftContextSourceAvailable"
  >
): SanitizedDraftServerFactDerivationResult {
  return Object.freeze({
    status: result.status,
    requiredRole: result.requiredRole,
    ...sourceAvailability,
    routePolicyAccepted: result.routePolicyAccepted,
    serverDerivedActiveAccountScopeAvailable: result.serverDerivedActiveAccountScopeAvailable,
    draftRequestBodyAccepted: result.draftRequestBodyAccepted,
    casePacketAccepted: result.casePacketAccepted,
    trustedLabDirectoryRowAccepted: result.trustedLabDirectoryRowAccepted,
    routingDecisionDerived: result.routingDecisionDerived,
    packetReviewDerived: result.packetReviewDerived,
    verifiedLabLookupDerived: result.verifiedLabLookupDerived,
    serverDraftContextDerived: result.serverDraftContextDerived,
    serverFactsInputReady: result.serverFactsInputReady,
    serverFactsContractCallAllowed: result.serverFactsContractCallAllowed,
    routeConsumerAllowed: result.routeConsumerAllowed,
    preparationInputReady: result.preparationInputReady,
    purePreparationContractCallAllowed: result.purePreparationContractCallAllowed,
    preparedDraftPreflightAvailable: result.preparedDraftPreflightAvailable,
    preparedDraftStoreCallAllowed: result.preparedDraftStoreCallAllowed,
    metadataOnlySourceDerivation: result.metadataOnlySourceDerivation,
    rawIdempotencyKeyIncluded: result.rawIdempotencyKeyIncluded,
    draftWritePersistenceAllowed: result.draftWritePersistenceAllowed,
    draftPersistenceAllowed: result.draftPersistenceAllowed,
    sendDispatchAllowed: result.sendDispatchAllowed,
    labExchangeAllowed: result.labExchangeAllowed,
    statusEventWriteAllowed: result.statusEventWriteAllowed,
    labAcceptanceWriteAllowed: result.labAcceptanceWriteAllowed,
    writesAllowed: result.writesAllowed,
    routeEnablementAllowed: result.routeEnablementAllowed,
    featureFlagEnablementAllowed: result.featureFlagEnablementAllowed,
    publicLinkAllowed: result.publicLinkAllowed,
    attachmentStorageAllowed: result.attachmentStorageAllowed,
    aiRuntimeAllowed: result.aiRuntimeAllowed,
    productionPhiEntryAllowed: result.productionPhiEntryAllowed,
    requiredControls: result.requiredControls,
    reasonCodes: result.reasonCodes
  });
}

function sanitizeDraftServerFactsResult(
  result: CaseProofExternalExchangeDraftServerFactsResult
): SanitizedDraftServerFactsResult {
  return Object.freeze({
    status: result.status,
    requiredRole: result.requiredRole,
    draftServerFactsAllowed: result.draftServerFactsAllowed,
    routePolicyAccepted: result.routePolicyAccepted,
    serverDerivedActiveAccountScopeAvailable: result.serverDerivedActiveAccountScopeAvailable,
    draftRequestBodyAccepted: result.draftRequestBodyAccepted,
    exchangeSendContractResultAvailable: result.exchangeSendContractResultAvailable,
    serverDraftContextAvailable: result.serverDraftContextAvailable,
    preparationInputFactsAvailable: result.preparationInputFactsAvailable,
    purePreparationContractCallAllowed: result.purePreparationContractCallAllowed,
    preparedDraftPreflightAvailable: result.preparedDraftPreflightAvailable,
    preparedDraftStoreCallAllowed: result.preparedDraftStoreCallAllowed,
    metadataOnlyServerFacts: result.metadataOnlyServerFacts,
    rawIdempotencyKeyIncluded: result.rawIdempotencyKeyIncluded,
    draftWritePersistenceAllowed: result.draftWritePersistenceAllowed,
    draftPersistenceAllowed: result.draftPersistenceAllowed,
    sendDispatchAllowed: result.sendDispatchAllowed,
    labExchangeAllowed: result.labExchangeAllowed,
    statusEventWriteAllowed: result.statusEventWriteAllowed,
    labAcceptanceWriteAllowed: result.labAcceptanceWriteAllowed,
    writesAllowed: result.writesAllowed,
    routeEnablementAllowed: result.routeEnablementAllowed,
    featureFlagEnablementAllowed: result.featureFlagEnablementAllowed,
    publicLinkAllowed: result.publicLinkAllowed,
    attachmentStorageAllowed: result.attachmentStorageAllowed,
    aiRuntimeAllowed: result.aiRuntimeAllowed,
    productionPhiEntryAllowed: result.productionPhiEntryAllowed,
    requiredControls: result.requiredControls,
    reasonCodes: result.reasonCodes
  });
}

function sanitizeDraftPreparationResult(
  result: CaseProofExternalExchangeDraftPreparationResult
): SanitizedDraftPreparationResult {
  return Object.freeze({
    status: result.status,
    requiredRole: result.requiredRole,
    draftPreparationCandidateAllowed: result.draftPreparationCandidateAllowed,
    metadataOnlyCandidate: result.metadataOnlyCandidate,
    rawIdempotencyKeyIncluded: result.rawIdempotencyKeyIncluded,
    draftWritePersistenceAllowed: result.draftWritePersistenceAllowed,
    sendDispatchAllowed: result.sendDispatchAllowed,
    labExchangeAllowed: result.labExchangeAllowed,
    statusEventWriteAllowed: result.statusEventWriteAllowed,
    labAcceptanceWriteAllowed: result.labAcceptanceWriteAllowed,
    writesAllowed: result.writesAllowed,
    routeEnablementAllowed: result.routeEnablementAllowed,
    featureFlagEnablementAllowed: result.featureFlagEnablementAllowed,
    publicLinkAllowed: result.publicLinkAllowed,
    attachmentStorageAllowed: result.attachmentStorageAllowed,
    aiRuntimeAllowed: result.aiRuntimeAllowed,
    productionPhiEntryAllowed: result.productionPhiEntryAllowed,
    requiredControls: result.requiredControls,
    reasonCodes: result.reasonCodes
  });
}

function sanitizeDraftPreflightResult(
  result: CaseProofExternalExchangeDraftPreflightResult
): SanitizedDraftPreflightResult {
  return Object.freeze({
    status: result.status,
    requiredRole: result.requiredRole,
    preparedDraftPreflightAllowed: result.preparedDraftPreflightAllowed,
    newPreparedDraftCandidateAllowed: result.newPreparedDraftCandidateAllowed,
    idempotentExistingDraftAllowed: result.idempotentExistingDraftAllowed,
    metadataOnlyPreflight: result.metadataOnlyPreflight,
    rawIdempotencyKeyIncluded: result.rawIdempotencyKeyIncluded,
    draftWritePersistenceAllowed: result.draftWritePersistenceAllowed,
    sendDispatchAllowed: result.sendDispatchAllowed,
    labExchangeAllowed: result.labExchangeAllowed,
    statusEventWriteAllowed: result.statusEventWriteAllowed,
    labAcceptanceWriteAllowed: result.labAcceptanceWriteAllowed,
    writesAllowed: result.writesAllowed,
    routeEnablementAllowed: result.routeEnablementAllowed,
    featureFlagEnablementAllowed: result.featureFlagEnablementAllowed,
    publicLinkAllowed: result.publicLinkAllowed,
    attachmentStorageAllowed: result.attachmentStorageAllowed,
    aiRuntimeAllowed: result.aiRuntimeAllowed,
    productionPhiEntryAllowed: result.productionPhiEntryAllowed,
    requiredControls: result.requiredControls,
    reasonCodes: result.reasonCodes
  });
}

function sanitizePreparedDraftWriteResult(
  result: CaseProofExternalExchangePreparedDraftWriteResult,
  attempted: boolean
): SanitizedPreparedDraftWriteResult {
  const accepted = attempted && result.draft !== null && result.status !== "blocked";
  const status = accepted ? result.status : "blocked";
  const successReason =
    status === "created" ? "prepared_draft_store_write_created" : "idempotent_existing_prepared_draft";

  return Object.freeze({
    status,
    requiredRole: "operator_or_stricter",
    preparedDraftStoreCallAllowed: attempted,
    preparedDraftStoreCallAttempted: attempted,
    preparedDraftWriteCreated: status === "created",
    idempotentExistingDraft: status === "idempotent_existing",
    metadataOnlyPreparedDraftWrite: true,
    draftPayloadReturned: false,
    rawIdempotencyKeyIncluded: false,
    sendDispatchAllowed: false,
    labExchangeAllowed: false,
    statusEventWriteAllowed: false,
    labAcceptanceWriteAllowed: false,
    publicLinkAllowed: false,
    attachmentStorageAllowed: false,
    aiRuntimeAllowed: false,
    productionPhiEntryAllowed: false,
    routeEnablementAllowed: false,
    featureFlagEnablementAllowed: false,
    requiredControls: Object.freeze([
      "prepared_draft_preflight_required",
      "create_prepared_draft_if_absent_store_call",
      "metadata_only_prepared_row",
      "draft_payload_omitted",
      "no_autosend",
      "disabled_by_default"
    ]),
    reasonCodes: Object.freeze(
      accepted
        ? [
            successReason,
            "metadata_only_prepared_draft_write",
            "draft_payload_omitted",
            "raw_idempotency_key_forbidden",
            "send_dispatch_forbidden",
            "lab_exchange_forbidden",
            "status_event_write_forbidden",
            "lab_acceptance_write_forbidden",
            "public_link_forbidden",
            "attachment_storage_forbidden",
            "ai_runtime_forbidden",
            "production_phi_entry_not_allowed"
          ]
        : [
            attempted ? "prepared_draft_store_write_blocked" : "prepared_draft_store_write_not_attempted",
            "draft_payload_omitted",
            "raw_idempotency_key_forbidden",
            "send_dispatch_forbidden",
            "lab_exchange_forbidden",
            "status_event_write_forbidden",
            "lab_acceptance_write_forbidden",
            "public_link_forbidden",
            "attachment_storage_forbidden",
            "ai_runtime_forbidden",
            "production_phi_entry_not_allowed"
          ]
    )
  });
}

function sanitizeTerminalTransitionResult(
  result: CaseProofExternalExchangeTerminalDraftTransitionResult,
  requestedTransition: CaseProofExternalExchangeTerminalDraftTransitionKind,
  contractCallAllowed: boolean
): SanitizedTerminalTransitionResult {
  return Object.freeze({
    status: result.status,
    requiredRole: result.requiredRole,
    requestedTransition,
    terminalTransitionContractCallAllowed: contractCallAllowed,
    terminalTransitionCandidateAllowed: result.terminalTransitionCandidateAllowed,
    terminalTransitionStoreCallAllowed: false,
    terminalTransitionWriteAllowed: result.terminalTransitionWriteAllowed,
    metadataOnlyTransition: result.metadataOnlyTransition,
    transitionPayloadReturned: false,
    rawIdempotencyKeyIncluded: result.rawIdempotencyKeyIncluded,
    draftWritePersistenceAllowed: result.draftWritePersistenceAllowed,
    sendDispatchAllowed: result.sendDispatchAllowed,
    labExchangeAllowed: result.labExchangeAllowed,
    statusEventWriteAllowed: result.statusEventWriteAllowed,
    labAcceptanceWriteAllowed: result.labAcceptanceWriteAllowed,
    writesAllowed: result.writesAllowed,
    routeEnablementAllowed: result.routeEnablementAllowed,
    featureFlagEnablementAllowed: result.featureFlagEnablementAllowed,
    publicLinkAllowed: result.publicLinkAllowed,
    attachmentStorageAllowed: result.attachmentStorageAllowed,
    aiRuntimeAllowed: result.aiRuntimeAllowed,
    productionPhiEntryAllowed: result.productionPhiEntryAllowed,
    requiredControls: result.requiredControls,
    reasonCodes: result.reasonCodes
  });
}

function sanitizeTerminalTransitionWriteResult(
  result: CaseProofExternalExchangeTerminalDraftWriteResult,
  requestedTransition: CaseProofExternalExchangeTerminalDraftTransitionKind,
  attempted: boolean
): SanitizedTerminalTransitionWriteResult {
  const transitioned = attempted && result.status === "transitioned" && result.draft !== null;
  return Object.freeze({
    status: transitioned ? "transitioned" : "blocked",
    requiredRole: "operator_or_stricter",
    requestedTransition,
    terminalTransitionStoreCallAllowed: attempted,
    terminalTransitionStoreCallAttempted: attempted,
    terminalTransitionWriteApplied: transitioned,
    metadataOnlyTerminalTransitionWrite: true,
    transitionPayloadReturned: false,
    draftPayloadReturned: false,
    rawIdempotencyKeyIncluded: false,
    sendDispatchAllowed: false,
    labExchangeAllowed: false,
    statusEventWriteAllowed: false,
    labAcceptanceWriteAllowed: false,
    publicLinkAllowed: false,
    attachmentStorageAllowed: false,
    aiRuntimeAllowed: false,
    productionPhiEntryAllowed: false,
    routeEnablementAllowed: false,
    featureFlagEnablementAllowed: false,
    requiredControls: Object.freeze([
      "terminal_transition_candidate_required",
      "transition_prepared_draft_to_terminal_state_store_call",
      "metadata_only_terminal_row",
      "transition_payload_omitted",
      "draft_payload_omitted",
      "no_autosend",
      "disabled_by_default"
    ]),
    reasonCodes: Object.freeze(
      transitioned
        ? [
            "terminal_draft_store_write_transitioned",
            "metadata_only_terminal_draft_write",
            "transition_payload_omitted",
            "draft_payload_omitted",
            "raw_idempotency_key_forbidden",
            "send_dispatch_forbidden",
            "lab_exchange_forbidden",
            "status_event_write_forbidden",
            "lab_acceptance_write_forbidden",
            "public_link_forbidden",
            "attachment_storage_forbidden",
            "ai_runtime_forbidden",
            "production_phi_entry_not_allowed"
          ]
        : [
            attempted
              ? "terminal_draft_store_write_blocked"
              : "terminal_draft_store_write_not_attempted",
            "transition_payload_omitted",
            "draft_payload_omitted",
            "raw_idempotency_key_forbidden",
            "send_dispatch_forbidden",
            "lab_exchange_forbidden",
            "status_event_write_forbidden",
            "lab_acceptance_write_forbidden",
            "public_link_forbidden",
            "attachment_storage_forbidden",
            "ai_runtime_forbidden",
            "production_phi_entry_not_allowed"
          ]
    )
  });
}

function requestedTerminalTransitionFromPolicy(
  policy: CaseProofExternalExchangeRoutePolicyResult
): CaseProofExternalExchangeTerminalDraftTransitionKind | null {
  if (policy.operation === "confirm_draft") return "confirm";
  if (policy.operation === "cancel_draft") return "cancel";
  return null;
}

function terminalTransitionRequestFromRouteBody(
  body: unknown
): CaseProofExternalExchangeTerminalDraftTransitionRequest | null {
  if (!isRecord(body) || typeof body.draftVersion !== "string" || typeof body.idempotencyKey !== "string") {
    return null;
  }

  if (body.schemaVersion === "caseproof.externalExchangeDraftConfirmation.v1") {
    if (body.staffIntent !== "confirm_draft_only" || !Array.isArray(body.acknowledgedControls)) {
      return null;
    }
    return {
      schemaVersion: "caseproof.externalExchangeDraftConfirmation.v1",
      draftVersion: body.draftVersion,
      idempotencyKeyDigest: digestCaseProofExternalExchangeIdempotencyKey(body.idempotencyKey),
      staffIntent: "confirm_draft_only",
      acknowledgedControls: body.acknowledgedControls
    } as CaseProofExternalExchangeTerminalDraftTransitionRequest;
  }

  if (body.schemaVersion === "caseproof.externalExchangeDraftCancellation.v1") {
    if (body.staffIntent !== "cancel_draft_only" || typeof body.cancellationReason !== "string") {
      return null;
    }
    return {
      schemaVersion: "caseproof.externalExchangeDraftCancellation.v1",
      draftVersion: body.draftVersion,
      idempotencyKeyDigest: digestCaseProofExternalExchangeIdempotencyKey(body.idempotencyKey),
      staffIntent: "cancel_draft_only",
      cancellationReason: body.cancellationReason
    } as CaseProofExternalExchangeTerminalDraftTransitionRequest;
  }

  return null;
}

function digestCaseProofExternalExchangeIdempotencyKey(idempotencyKey: string): string {
  return `digest:${createHash("sha256").update(idempotencyKey, "utf8").digest("base64url")}`;
}

function writeCandidateFromPreflight(
  result: CaseProofExternalExchangeDraftPreflightResult
): CaseProofExternalExchangePreparedDraftWriteCandidate | null {
  const candidate = result.newDraftCandidate ?? result.existingPreparedDraft;
  if (!candidate || result.preparedDraftPreflightAllowed !== true) {
    return null;
  }

  return {
    draftId: candidate.draftId,
    createdByAccountId: candidate.createdByAccountId,
    sourceAccountId: candidate.sourceAccountId,
    targetLabId: candidate.targetLabId,
    targetLabDirectoryEntryId: candidate.targetLabDirectoryEntryId,
    linkedCaseProofAccountId: candidate.linkedCaseProofAccountId,
    reviewedPacketId: candidate.reviewedPacketId,
    routingDecisionId: candidate.routingDecisionId,
    routingDecisionVersion: candidate.routingDecisionVersion,
    packetReviewVersion: candidate.packetReviewVersion,
    actionClass: candidate.actionClass,
    deliveryChannel: candidate.deliveryChannel,
    draftState: candidate.draftState,
    idempotencyKeyDigest: candidate.idempotencyKeyDigest,
    synthetic: candidate.synthetic,
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
    confirmedAt: candidate.confirmedAt,
    cancelledAt: candidate.cancelledAt,
    deletedAt: candidate.deletedAt
  };
}

async function createPreparedDraftFromPreflight(
  store: CaseProofExternalExchangeDraftWriteStore | undefined,
  preflight: CaseProofExternalExchangeDraftPreflightResult
): Promise<SanitizedPreparedDraftWriteResult | null> {
  const candidate = writeCandidateFromPreflight(preflight);
  if (!candidate) {
    return null;
  }

  if (!store) {
    return sanitizePreparedDraftWriteResult({ status: "blocked", draft: null }, false);
  }

  try {
    return sanitizePreparedDraftWriteResult(await store.createPreparedDraftIfAbsent(candidate), true);
  } catch {
    return sanitizePreparedDraftWriteResult({ status: "blocked", draft: null }, true);
  }
}

function terminalWriteCandidateFromTransition(
  activeAccountScope: AccountScope,
  terminalTransition: CaseProofExternalExchangeTerminalDraftTransitionResult,
  terminalRequest: CaseProofExternalExchangeTerminalDraftTransitionRequest
): CaseProofExternalExchangeTerminalDraftWriteCandidate | null {
  const transition = terminalTransition.transition;
  if (!terminalTransition.terminalTransitionCandidateAllowed || transition === null) {
    return null;
  }

  return Object.freeze({
    sourceAccountId: activeAccountScope.accountId,
    draftId: transition.draftId,
    requestedTransition: transition.requestedTransition,
    toDraftState: transition.toDraftState,
    draftVersion: transition.draftVersion,
    idempotencyKeyDigest: terminalRequest.idempotencyKeyDigest,
    terminalAt: transition.terminalAt,
    synthetic: true
  });
}

async function writeTerminalTransitionFromCandidate(
  store: CaseProofExternalExchangeDraftTerminalWriteStore | undefined,
  activeAccountScope: AccountScope,
  terminalTransition: CaseProofExternalExchangeTerminalDraftTransitionResult,
  terminalRequest: CaseProofExternalExchangeTerminalDraftTransitionRequest,
  requestedTransition: CaseProofExternalExchangeTerminalDraftTransitionKind
): Promise<SanitizedTerminalTransitionWriteResult | null> {
  const candidate = terminalWriteCandidateFromTransition(
    activeAccountScope,
    terminalTransition,
    terminalRequest
  );
  if (!candidate) {
    return null;
  }

  if (!store) {
    return sanitizeTerminalTransitionWriteResult({ status: "blocked", draft: null }, requestedTransition, false);
  }

  try {
    return sanitizeTerminalTransitionWriteResult(
      await store.transitionPreparedDraftToTerminalState(candidate),
      requestedTransition,
      true
    );
  } catch {
    return sanitizeTerminalTransitionWriteResult({ status: "blocked", draft: null }, requestedTransition, true);
  }
}

async function lookupPreparedDraftIdempotencyDigest(
  draftReadStore: CaseProofExternalExchangeDraftReadStore | undefined,
  sourceAccountId: string,
  idempotencyKeyDigest: string
): Promise<CaseProofExternalExchangePreparedDraftIdempotencyDigestLookup | null> {
  if (!draftReadStore) {
    return null;
  }

  try {
    const preparedDraft = await draftReadStore.findPreparedDraftByIdempotencyDigest(
      sourceAccountId,
      idempotencyKeyDigest
    );

    if (!preparedDraft) {
      return Object.freeze({ status: "no_active_match", existingPreparedDraft: null });
    }

    return Object.freeze({ status: "one_active_match", existingPreparedDraft: preparedDraft });
  } catch (error) {
    if (isCaseProofExternalExchangeDraftIdempotencyAmbiguityError(error)) {
      return Object.freeze({ status: "ambiguous_active_match", existingPreparedDraft: null });
    }
    return null;
  }
}

async function evaluateRouteDraftServerFactDerivation(
  sourceRetriever: CaseProofExternalExchangeDraftSourceRetriever | undefined,
  input: CaseProofExternalExchangeDraftSourceRetrievalInput
): Promise<RouteDraftServerFactDerivationEvaluation> {
  if (!sourceRetriever) {
    const result = evaluateCaseProofExternalExchangeDraftServerFactDerivationContract({
      serverFactDerivationGateEnabled: false
    });
    return {
      result,
      response: sanitizeDraftServerFactDerivationResult(result, {
        sourceRetrievalAllowed: false,
        casePacketSourceAvailable: false,
        requirementTemplateSourceAvailable: false,
        labDirectoryRowSourceAvailable: false,
        serverDraftContextSourceAvailable: false
      }),
      ownerApprovedVaExternalExchange: false,
      humanReviewConfirmed: false,
      staffConfirmationRecorded: false
    };
  }

  let sources: CaseProofExternalExchangeDraftSourceRetrievalResult | null = null;
  try {
    sources = await sourceRetriever.getDraftSourceFacts(input);
  } catch {
    sources = null;
  }

  const sourceAvailability = {
    sourceRetrievalAllowed: true,
    casePacketSourceAvailable: sources?.casePacket !== undefined && sources.casePacket !== null,
    requirementTemplateSourceAvailable: sources?.templateKey !== undefined && sources.templateKey !== null,
    labDirectoryRowSourceAvailable: sources?.labDirectoryRow !== undefined && sources.labDirectoryRow !== null,
    serverDraftContextSourceAvailable: sources?.serverDraftContext !== undefined && sources.serverDraftContext !== null
  };

  const result = evaluateCaseProofExternalExchangeDraftServerFactDerivationContract({
    serverFactDerivationGateEnabled: true,
    draftServerFactsGateEnabled: false,
    externalExchangeSendGateEnabled: false,
    standingPermissionConfirmed: true,
    ownerApprovedVaExternalExchange: sources?.ownerApprovedVaExternalExchange === true,
    routePolicy: input.routePolicy,
    activeAccountScope: input.activeAccountScope,
    requestBodySchemaResult: input.requestBodySchemaResult,
    draftRequestBody: input.draftRequestBody,
    casePacket: sources?.casePacket,
    templateKey: sources?.templateKey,
    labDirectoryRow: sources?.labDirectoryRow,
    serverDraftContext: sources?.serverDraftContext,
    humanReviewConfirmed: sources?.humanReviewConfirmed === true,
    staffConfirmationRecorded: sources?.staffConfirmationRecorded === true
  });

  return {
    result,
    response: sanitizeDraftServerFactDerivationResult(result, sourceAvailability),
    ownerApprovedVaExternalExchange: sources?.ownerApprovedVaExternalExchange === true,
    humanReviewConfirmed: sources?.humanReviewConfirmed === true,
    staffConfirmationRecorded: sources?.staffConfirmationRecorded === true
  };
}

function requestBodyParserProofHandler(
  sourceRetriever?: CaseProofExternalExchangeDraftSourceRetriever,
  draftStore?: CaseProofExternalExchangeDraftWriteStore,
  terminalDraftStore?: CaseProofExternalExchangeDraftTerminalWriteStore
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const legacyRoutePolicy = requestBodyPolicyByRequest.get(request);
    const context = requestBodyContextByRequest.get(request);
    requestBodyPolicyByRequest.delete(request);
    requestBodyContextByRequest.delete(request);
    const routePolicy = context?.policy ?? legacyRoutePolicy;
    if (!routePolicy) {
      return notImplemented(request, reply);
    }

    const rawRequestBody = request.body;
    const rawRequestBodySchema = evaluateCaseProofExternalExchangeRequestBodySchema(rawRequestBody);
    const requestBodySchema = sanitizeRequestBodySchemaResult(rawRequestBodySchema, routePolicy);
    const httpStatus = requestBodySchema.requestBodySchemaAllowed ? 200 : 400;
    const response: {
      policy: CaseProofExternalExchangeRoutePolicyResult;
      requestBodySchema: SanitizedRequestBodySchemaResult;
      draftWriteReadiness?: CaseProofExternalExchangeDraftWriteReadinessResult;
      draftPreparationHandoff?: CaseProofExternalExchangeDraftPreparationHandoffResult;
      draftAssembly?: CaseProofExternalExchangeDraftAssemblyResult;
      draftServerFactsReadiness?: CaseProofExternalExchangeDraftServerFactsReadinessResult;
      draftServerFactSources?: CaseProofExternalExchangeDraftServerFactSourcesResult;
      draftServerFactDerivation?: SanitizedDraftServerFactDerivationResult;
      draftServerFacts?: SanitizedDraftServerFactsResult;
      draftPreparation?: SanitizedDraftPreparationResult;
      draftPreflight?: SanitizedDraftPreflightResult;
      draftWrite?: SanitizedPreparedDraftWriteResult;
      terminalTransitionReadiness?: CaseProofExternalExchangeTerminalDraftTransitionReadinessResult;
      terminalTransition?: SanitizedTerminalTransitionResult;
      terminalTransitionWrite?: SanitizedTerminalTransitionWriteResult;
    } = {
      policy: routePolicy,
      requestBodySchema
    };
    let draftServerFactDerivationResult: RouteDraftServerFactDerivationEvaluation | null = null;
    let draftServerFactsResult: CaseProofExternalExchangeDraftServerFactsResult | null = null;
    let draftPreparationResult: CaseProofExternalExchangeDraftPreparationResult | null = null;
    let draftPreflightResult: CaseProofExternalExchangeDraftPreflightResult | null = null;

    if (shouldIncludeDraftWriteReadiness(routePolicy, requestBodySchema)) {
      response.draftWriteReadiness = evaluateCaseProofExternalExchangeDraftWriteReadinessContract({
        routePolicy,
        requestBodySchemaResult: rawRequestBodySchema
      });
    }

    if (context && shouldIncludeDraftPreparationHandoff(routePolicy, requestBodySchema)) {
      response.draftPreparationHandoff = evaluateCaseProofExternalExchangeDraftPreparationHandoffContract({
        routePolicy,
        activeAccountScope: context.activeAccountScope,
        requestBodySchemaResult: rawRequestBodySchema,
        draftRequestBody: rawRequestBody
      });
    }

    if (context && shouldIncludeDraftServerFactsReadiness(routePolicy, requestBodySchema)) {
      response.draftServerFactsReadiness =
        evaluateCaseProofExternalExchangeDraftServerFactsReadinessContract({
          routePolicy,
          activeAccountScope: context.activeAccountScope,
          requestBodySchemaResult: rawRequestBodySchema,
          draftRequestBody: rawRequestBody
        });
    }

    if (context && shouldIncludeDraftServerFactSources(routePolicy, requestBodySchema)) {
      response.draftServerFactSources =
        evaluateCaseProofExternalExchangeDraftServerFactSourcesContract({
          routePolicy,
          activeAccountScope: context.activeAccountScope,
          requestBodySchemaResult: rawRequestBodySchema,
          draftRequestBody: rawRequestBody
        });
    }

    if (context && shouldIncludeDraftServerFactDerivation(routePolicy, requestBodySchema)) {
      draftServerFactDerivationResult = await evaluateRouteDraftServerFactDerivation(sourceRetriever, {
        routePolicy,
        activeAccountScope: context.activeAccountScope,
        requestBodySchemaResult: rawRequestBodySchema,
        draftRequestBody: rawRequestBody
      });
      response.draftServerFactDerivation = draftServerFactDerivationResult.response;
    }

    if (
      context &&
      draftServerFactDerivationResult &&
      shouldIncludeDraftServerFacts(routePolicy, requestBodySchema)
    ) {
      const derivation = draftServerFactDerivationResult.result;
      draftServerFactsResult = evaluateCaseProofExternalExchangeDraftServerFactsContract({
        draftServerFactsGateEnabled: true,
        externalExchangeSendGateEnabled: true,
        standingPermissionConfirmed: true,
        ownerApprovedVaExternalExchange: draftServerFactDerivationResult.ownerApprovedVaExternalExchange,
        routePolicy,
        activeAccountScope: context.activeAccountScope,
        requestBodySchemaResult: rawRequestBodySchema,
        draftRequestBody: rawRequestBody,
        routingDecision: derivation.routingDecision,
        packetReview: derivation.packetReview,
        verifiedLabLookup: derivation.verifiedLabLookup,
        serverDraftContext: derivation.serverDraftContext,
        humanReviewConfirmed: draftServerFactDerivationResult.humanReviewConfirmed,
        staffConfirmationRecorded: draftServerFactDerivationResult.staffConfirmationRecorded
      });
      response.draftServerFacts = sanitizeDraftServerFactsResult(draftServerFactsResult);
    }

    if (
      context &&
      draftServerFactsResult &&
      shouldIncludeDraftPreparation(routePolicy, requestBodySchema)
    ) {
      draftPreparationResult = evaluateCaseProofExternalExchangeDraftPreparationContract({
        draftPreparationGateEnabled: true,
        activeAccountScope: context.activeAccountScope,
        requestBodySchemaResult: rawRequestBodySchema,
        draftRequestBody: rawRequestBody,
        exchangeSendContractResult: draftServerFactsResult.exchangeSendContractResult,
        serverDraftContext: draftServerFactsResult.serverDraftContext
      });
      response.draftPreparation = sanitizeDraftPreparationResult(draftPreparationResult);
    }

    if (
      context &&
      draftPreparationResult &&
      shouldIncludeDraftPreflight(routePolicy, requestBodySchema)
    ) {
      const idempotencyDigest = draftPreparationResult.candidate?.idempotencyKeyDigest;
      const idempotencyDigestLookup = idempotencyDigest
        ? await lookupPreparedDraftIdempotencyDigest(
            draftStore,
            context.activeAccountScope.accountId,
            idempotencyDigest
          )
        : null;
      draftPreflightResult = evaluateCaseProofExternalExchangeDraftPreflightContract({
        draftPreflightGateEnabled: true,
        activeAccountScope: context.activeAccountScope,
        preparationResult: draftPreparationResult,
        idempotencyDigestLookup
      });
      response.draftPreflight = sanitizeDraftPreflightResult(draftPreflightResult);
      const draftWrite = await createPreparedDraftFromPreflight(draftStore, draftPreflightResult);
      if (draftWrite) {
        response.draftWrite = draftWrite;
      }
    }

    if (context && shouldIncludeDraftAssembly(routePolicy, requestBodySchema)) {
      response.draftAssembly = evaluateCaseProofExternalExchangeDraftAssemblyContract({
        routePolicy,
        activeAccountScope: context.activeAccountScope,
        requestBodySchemaResult: rawRequestBodySchema,
        draftRequestBody: rawRequestBody,
        exchangeSendContractResult: draftServerFactsResult?.exchangeSendContractResult ?? null,
        serverDraftContext: draftServerFactsResult?.serverDraftContext ?? null
      });
    }

    if (shouldIncludeTerminalTransitionReadiness(routePolicy, requestBodySchema)) {
      const terminalDraftRead =
        context && context.requestedDraftId !== null
          ? await readPreparedDraftForTerminalTransition(
              terminalDraftStore,
              context.activeAccountScope.accountId,
              context.requestedDraftId
            )
          : null;
      const preparedDraftReadAvailable = terminalDraftRead?.preparedDraftReadAvailable === true;
      response.terminalTransitionReadiness =
        evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract({
          routePolicy,
          requestBodySchemaResult: rawRequestBodySchema,
          preparedDraftReadAvailable
        });
      const requestedTransition = requestedTerminalTransitionFromPolicy(routePolicy);
      if (context && context.requestedDraftId !== null && requestedTransition) {
        const terminalRequest = terminalTransitionRequestFromRouteBody(rawRequestBody);
        const terminalTransitionResult = evaluateCaseProofExternalExchangeTerminalDraftTransitionContract({
          terminalTransitionGateEnabled: terminalRequest !== null,
          activeAccountScope: context.activeAccountScope,
          requestedDraftId: context.requestedDraftId,
          requestedTransition,
          requestBodySchemaResult: rawRequestBodySchema,
          terminalRequest: terminalRequest ?? {},
          draftRecord: terminalDraftRead?.draftRecord ?? null,
          serverTransitionedAt: new Date().toISOString()
        });
        response.terminalTransition = sanitizeTerminalTransitionResult(
          terminalTransitionResult,
          requestedTransition,
          terminalRequest !== null
        );
        if (terminalRequest !== null) {
          const terminalTransitionWrite = await writeTerminalTransitionFromCandidate(
            terminalDraftStore,
            context.activeAccountScope,
            terminalTransitionResult,
            terminalRequest,
            requestedTransition
          );
          if (terminalTransitionWrite) {
            response.terminalTransitionWrite = terminalTransitionWrite;
          }
        }
      }
    }

    return reply.code(httpStatus).send(response);
  };
}

type PreparedDraftTerminalRead = Readonly<{
  preparedDraftReadAvailable: boolean;
  draftRecord: Awaited<ReturnType<CaseProofExternalExchangeDraftReadStore["getPreparedDraftById"]>>;
}>;

async function readPreparedDraftForTerminalTransition(
  draftReadStore: CaseProofExternalExchangeDraftReadStore | undefined,
  sourceAccountId: string,
  requestedDraftId: string
): Promise<PreparedDraftTerminalRead> {
  if (!draftReadStore) return Object.freeze({ preparedDraftReadAvailable: false, draftRecord: null });

  try {
    const draftRecord = await draftReadStore.getPreparedDraftById(sourceAccountId, requestedDraftId);
    return Object.freeze({ preparedDraftReadAvailable: draftRecord !== null, draftRecord });
  } catch {
    return Object.freeze({ preparedDraftReadAvailable: false, draftRecord: null });
  }
}

function routePolicyGate(
  config: AppConfig,
  accountStore: CaseProofExternalExchangeAccountScopeStore | undefined,
  operation: CaseProofExternalExchangeRouteOperation,
  method: CaseProofExternalExchangeRouteMethod,
  bodyClass: CaseProofExternalExchangeRouteBodyClass,
  options: { handoffAllowedNoBody?: boolean } = {}
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const requestedDraftId = draftIdFromRequest(request, operation);
    const disabledPolicy = evaluateRoutePolicy(config, false, null, operation, method, bodyClass, requestedDraftId);
    if (disabledPolicy.status === "disabled_not_found") {
      return disabled(request, reply);
    }

    const actor = await authenticate(request, config);
    if (!actor) {
      return sendPolicy(reply, evaluateRoutePolicy(config, false, null, operation, method, bodyClass, requestedDraftId));
    }
    if (roleRank[actor.role] < roleRank.operator) {
      return reply.code(403).send({ error: "insufficient_role" });
    }

    const queryMetadata = queryMetadataFromUrl(request.url);
    if (Object.keys(queryMetadata).length > 0) {
      return sendPolicy(
        reply,
        evaluateRoutePolicy(config, true, null, operation, method, bodyClass, requestedDraftId, {
          invalidQuery: "present"
        })
      );
    }

    const activeAccountScope = await activeScopeForActor(accountStore, actor.id);
    const policy = evaluateRoutePolicy(
      config,
      true,
      activeAccountScope,
      operation,
      method,
      bodyClass,
      requestedDraftId
    );
    if (!policy.routePolicyAllowed) {
      return sendPolicy(reply, policy);
    }

    if (requestHasBody(request)) {
      if (method === "POST") {
        requestBodyPolicyByRequest.set(request, policy);
        if (activeAccountScope !== null) {
          requestBodyContextByRequest.set(
            request,
            Object.freeze({ policy, activeAccountScope, requestedDraftId })
          );
        }
        return;
      }

      return sendPolicy(
        reply,
        evaluateRoutePolicy(config, true, activeAccountScope, operation, method, bodyClass, requestedDraftId, {
          requestBody: "present"
        })
      );
    }

    if (options.handoffAllowedNoBody) {
      if (activeAccountScope === null || requestedDraftId === null) {
        return sendPolicy(reply, policy);
      }

      draftReadContextByRequest.set(request, Object.freeze({ policy, activeAccountScope, requestedDraftId }));
      return;
    }

    return sendPolicy(reply, policy);
  };
}

function readDraftHandler(
  config: AppConfig,
  draftReadStore: CaseProofExternalExchangeDraftReadStore | undefined
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const context = draftReadContextByRequest.get(request);
    draftReadContextByRequest.delete(request);
    if (!context) {
      return notImplemented(request, reply);
    }

    let draftRecord = null;
    if (draftReadStore) {
      try {
        draftRecord = await draftReadStore.getPreparedDraftById(
          context.activeAccountScope.accountId,
          context.requestedDraftId
        );
      } catch {
        draftRecord = null;
      }
    }

    const draftRead = evaluateCaseProofExternalExchangeDraftReadContract({
      draftReadEnabled: config.caseProofExternalExchangeEnabled && draftReadStore !== undefined,
      activeAccountScope: context.activeAccountScope,
      requestedDraftId: context.requestedDraftId,
      draftRecord
    });

    return sendDraftRead(reply, context.policy, draftRead);
  };
}

export function registerCaseProofExternalExchangeRoutes(
  app: FastifyInstance,
  config: AppConfig,
  accountStore?: CaseProofExternalExchangeAccountScopeStore,
  draftStore?: CaseProofExternalExchangeDraftTerminalWriteStore,
  draftSourceRetriever?: CaseProofExternalExchangeDraftSourceRetriever
): void {
  app.post(
    "/v1/caseproof/external-exchange/drafts",
    {
      onRequest: routePolicyGate(config, accountStore, "create_draft", "POST", "metadata_only_draft_request")
    },
    requestBodyParserProofHandler(draftSourceRetriever, draftStore)
  );

  app.get(
    "/v1/caseproof/external-exchange/drafts/:draftId",
    {
      onRequest: routePolicyGate(config, accountStore, "read_draft", "GET", "none", {
        handoffAllowedNoBody: true
      })
    },
    readDraftHandler(config, draftStore)
  );

  app.post(
    "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
    {
      onRequest: routePolicyGate(config, accountStore, "confirm_draft", "POST", "metadata_only_staff_confirmation")
    },
    requestBodyParserProofHandler(draftSourceRetriever, undefined, draftStore)
  );

  app.post(
    "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
    {
      onRequest: routePolicyGate(config, accountStore, "cancel_draft", "POST", "metadata_only_cancellation")
    },
    requestBodyParserProofHandler(draftSourceRetriever, undefined, draftStore)
  );
}
