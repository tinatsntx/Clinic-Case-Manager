import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AppConfig } from "../config";
import {
  evaluateCaseProofExternalExchangeRoutePolicy,
  type CaseProofExternalExchangeRouteBodyClass,
  type CaseProofExternalExchangeRouteMethod,
  type CaseProofExternalExchangeRouteOperation,
  type CaseProofExternalExchangeRoutePolicyResult
} from "../platform/caseProofExternalExchangeRoutePolicy";

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

async function notImplemented(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(501).send({ error: "external_exchange_route_not_implemented" });
}

function evaluateDisabledGate(
  config: AppConfig,
  operation: CaseProofExternalExchangeRouteOperation,
  method: CaseProofExternalExchangeRouteMethod,
  bodyClass: CaseProofExternalExchangeRouteBodyClass
): CaseProofExternalExchangeRoutePolicyResult {
  return evaluateCaseProofExternalExchangeRoutePolicy({
    externalExchangeRoutesEnabled: config.caseProofExternalExchangeEnabled,
    authenticated: false,
    activeAccountScope: null,
    operation,
    method,
    bodyClass
  });
}

function disabledGate(
  config: AppConfig,
  operation: CaseProofExternalExchangeRouteOperation,
  method: CaseProofExternalExchangeRouteMethod,
  bodyClass: CaseProofExternalExchangeRouteBodyClass
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const policy = evaluateDisabledGate(config, operation, method, bodyClass);
    if (policy.status === "disabled_not_found") {
      return disabled(request, reply);
    }

    return notImplemented(request, reply);
  };
}

export function registerCaseProofExternalExchangeRoutes(app: FastifyInstance, config: AppConfig): void {
  app.post(
    "/v1/caseproof/external-exchange/drafts",
    {
      onRequest: disabledGate(config, "create_draft", "POST", "metadata_only_draft_request")
    },
    notImplemented
  );

  app.get(
    "/v1/caseproof/external-exchange/drafts/:draftId",
    {
      onRequest: disabledGate(config, "read_draft", "GET", "none")
    },
    notImplemented
  );

  app.post(
    "/v1/caseproof/external-exchange/drafts/:draftId/confirm",
    {
      onRequest: disabledGate(config, "confirm_draft", "POST", "metadata_only_staff_confirmation")
    },
    notImplemented
  );

  app.post(
    "/v1/caseproof/external-exchange/drafts/:draftId/cancel",
    {
      onRequest: disabledGate(config, "cancel_draft", "POST", "metadata_only_cancellation")
    },
    notImplemented
  );
}
