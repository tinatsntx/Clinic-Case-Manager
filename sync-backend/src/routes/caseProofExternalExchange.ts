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
import type { CaseProofExternalExchangeDraftReadStore } from "../platform/caseProofPostgresExternalExchangeDraftStore";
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

async function lookupPreparedDraftIdempotencyDigest(
  draftReadStore: CaseProofExternalExchangeDraftReadStore | undefined,
  sourceAccountId: string,
  idempotencyKeyDigest: string
): Promise<CaseProofExternalExchangePreparedDraftIdempotencyDigestLookup | null> {
  if (!draftReadStore) {
    return null;
  }

  try {
    const preparedDrafts = await draftReadStore.listPreparedDraftsForSourceAccount(sourceAccountId);
    const matches = preparedDrafts.filter(
      (draft) =>
        draft.idempotencyKeyDigest === idempotencyKeyDigest &&
        draft.draftState === "prepared" &&
        draft.active &&
        !draft.deleted &&
        draft.deletedAt === null
    );

    if (matches.length === 0) {
      return Object.freeze({ status: "no_active_match", existingPreparedDraft: null });
    }

    if (matches.length === 1) {
      return Object.freeze({ status: "one_active_match", existingPreparedDraft: matches[0] });
    }

    return Object.freeze({ status: "ambiguous_active_match", existingPreparedDraft: null });
  } catch {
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
  draftReadStore?: CaseProofExternalExchangeDraftReadStore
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
    } = {
      policy: routePolicy,
      requestBodySchema
    };
    let draftServerFactDerivationResult: RouteDraftServerFactDerivationEvaluation | null = null;
    let draftServerFactsResult: CaseProofExternalExchangeDraftServerFactsResult | null = null;
    let draftPreparationResult: CaseProofExternalExchangeDraftPreparationResult | null = null;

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
            draftReadStore,
            context.activeAccountScope.accountId,
            idempotencyDigest
          )
        : null;
      const draftPreflight = evaluateCaseProofExternalExchangeDraftPreflightContract({
        draftPreflightGateEnabled: true,
        activeAccountScope: context.activeAccountScope,
        preparationResult: draftPreparationResult,
        idempotencyDigestLookup
      });
      response.draftPreflight = sanitizeDraftPreflightResult(draftPreflight);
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

    return reply.code(httpStatus).send(response);
  };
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
          requestBodyContextByRequest.set(request, Object.freeze({ policy, activeAccountScope }));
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
  draftReadStore?: CaseProofExternalExchangeDraftReadStore,
  draftSourceRetriever?: CaseProofExternalExchangeDraftSourceRetriever
): void {
  app.post(
    "/v1/caseproof/external-exchange/drafts",
    {
      onRequest: routePolicyGate(config, accountStore, "create_draft", "POST", "metadata_only_draft_request")
    },
    requestBodyParserProofHandler(draftSourceRetriever, draftReadStore)
  );

  app.get(
    "/v1/caseproof/external-exchange/drafts/:draftId",
    {
      onRequest: routePolicyGate(config, accountStore, "read_draft", "GET", "none", {
        handoffAllowedNoBody: true
      })
    },
    readDraftHandler(config, draftReadStore)
  );

  app.post(
    "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
    {
      onRequest: routePolicyGate(config, accountStore, "confirm_draft", "POST", "metadata_only_staff_confirmation")
    },
    requestBodyParserProofHandler(draftSourceRetriever, draftReadStore)
  );

  app.post(
    "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
    {
      onRequest: routePolicyGate(config, accountStore, "cancel_draft", "POST", "metadata_only_cancellation")
    },
    requestBodyParserProofHandler(draftSourceRetriever, draftReadStore)
  );
}
