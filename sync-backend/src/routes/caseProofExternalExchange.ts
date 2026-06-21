import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { authenticate } from "../auth/auth";
import type { AppConfig } from "../config";
import { accountScopeSchema, type AccountScope } from "../platform/accountIsolation";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountStore
} from "../platform/caseProofAccountStoreContract";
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

type DraftParams = {
  draftId?: string;
};

const requestBodyPolicyByRequest = new WeakMap<FastifyRequest, CaseProofExternalExchangeRoutePolicyResult>();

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

type SanitizedRequestBodySchemaResult = Omit<CaseProofExternalExchangeRequestBodyResult, "schemaVersion">;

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

async function requestBodyParserProofHandler(request: FastifyRequest, reply: FastifyReply) {
  const routePolicy = requestBodyPolicyByRequest.get(request);
  requestBodyPolicyByRequest.delete(request);
  if (!routePolicy) {
    return notImplemented(request, reply);
  }

  const requestBodySchema = sanitizeRequestBodySchemaResult(
    evaluateCaseProofExternalExchangeRequestBodySchema(request.body),
    routePolicy
  );
  const httpStatus = requestBodySchema.requestBodySchemaAllowed ? 200 : 400;

  return reply.code(httpStatus).send({
    policy: routePolicy,
    requestBodySchema
  });
}

function routePolicyGate(
  config: AppConfig,
  accountStore: CaseProofExternalExchangeAccountScopeStore | undefined,
  operation: CaseProofExternalExchangeRouteOperation,
  method: CaseProofExternalExchangeRouteMethod,
  bodyClass: CaseProofExternalExchangeRouteBodyClass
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
        return;
      }

      return sendPolicy(
        reply,
        evaluateRoutePolicy(config, true, activeAccountScope, operation, method, bodyClass, requestedDraftId, {
          requestBody: "present"
        })
      );
    }

    return sendPolicy(reply, policy);
  };
}

export function registerCaseProofExternalExchangeRoutes(
  app: FastifyInstance,
  config: AppConfig,
  accountStore?: CaseProofExternalExchangeAccountScopeStore
): void {
  app.post(
    "/v1/caseproof/external-exchange/drafts",
    {
      onRequest: routePolicyGate(config, accountStore, "create_draft", "POST", "metadata_only_draft_request")
    },
    requestBodyParserProofHandler
  );

  app.get(
    "/v1/caseproof/external-exchange/drafts/:draftId",
    {
      onRequest: routePolicyGate(config, accountStore, "read_draft", "GET", "none")
    },
    notImplemented
  );

  app.post(
    "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
    {
      onRequest: routePolicyGate(config, accountStore, "confirm_draft", "POST", "metadata_only_staff_confirmation")
    },
    requestBodyParserProofHandler
  );

  app.post(
    "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
    {
      onRequest: routePolicyGate(config, accountStore, "cancel_draft", "POST", "metadata_only_cancellation")
    },
    requestBodyParserProofHandler
  );
}
