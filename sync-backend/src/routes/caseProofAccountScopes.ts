import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { accountScopeSchema, type AccountScope } from "../platform/accountIsolation";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountStore
} from "../platform/caseProofAccountStoreContract";

export type CaseProofAccountScopeStore = Pick<CaseProofAccountStore, "listMembershipsForUser">;

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function membershipToScope(membership: CaseProofAccountMembershipRecord): AccountScope | null {
  const parsed = accountScopeSchema.safeParse({
    accountId: membership.accountId,
    accountKind: membership.accountKind,
    userId: membership.userId,
    membershipRole: membership.role
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Read-only internal CaseProof account-scope API.
 *
 * Disabled by default behind `CASEPROOF_ACCOUNTS_ENABLED` (404 before auth),
 * viewer-authenticated when enabled, and response-minimized by construction:
 * account ID, account kind, actor user ID, and membership role only.
 */
export function registerCaseProofAccountScopeRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: CaseProofAccountScopeStore | undefined
): void {
  app.get(
    "/v1/caseproof/account-scopes",
    {
      onRequest: async (request, reply) => {
        if (!config.caseProofAccountsEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      if (!store) {
        return reply.code(503).send({ error: "account_store_unavailable" });
      }

      const memberships = await store.listMembershipsForUser(request.actor!.id);
      const scopes = memberships.flatMap((membership) => {
        const scope = membershipToScope(membership);
        return scope === null ? [] : [scope];
      });

      return reply.send({ scopes });
    }
  );
}
