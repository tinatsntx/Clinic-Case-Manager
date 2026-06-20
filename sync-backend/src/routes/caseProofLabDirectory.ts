import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { accountScopeSchema, type AccountScope } from "../platform/accountIsolation";
import type {
  CaseProofAccountMembershipRecord,
  CaseProofAccountStore
} from "../platform/caseProofAccountStoreContract";
import type { CaseProofLabDirectoryStore } from "../platform/caseProofPostgresLabDirectoryStore";
import type { LabDirectoryEntry } from "../platform/labDirectory";
import type { CaseProofLabDirectoryPersistenceRecord } from "../platform/labDirectoryPersistenceContract";
import {
  buildLabDirectoryEntryResponse,
  buildLabDirectoryListResponse
} from "../platform/labDirectoryApiDto";
import {
  evaluateCaseProofLabDirectoryApiPolicy,
  type CaseProofLabDirectoryApiOperation,
  type CaseProofLabDirectoryApiPolicyResult
} from "../platform/labDirectoryApiPolicy";

export type CaseProofLabDirectoryAccountScopeStore = Pick<CaseProofAccountStore, "listMembershipsForUser">;
export type CaseProofLabDirectoryReadStore = Pick<
  CaseProofLabDirectoryStore,
  "getLabDirectoryEntryById" | "listLabDirectoryEntriesForAccount"
>;

type DetailParams = {
  entryId?: string;
};

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function evaluateDisabledGate(
  config: AppConfig,
  operation: CaseProofLabDirectoryApiOperation
): CaseProofLabDirectoryApiPolicyResult {
  return evaluateCaseProofLabDirectoryApiPolicy({
    labDirectoryEnabled: config.caseProofLabDirectoryEnabled,
    authenticated: false,
    activeAccountScope: null,
    operation
  });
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
  store: CaseProofLabDirectoryAccountScopeStore | undefined,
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

function sendPolicyFailure(reply: FastifyReply, policy: CaseProofLabDirectoryApiPolicyResult) {
  const error =
    policy.status === "disabled_not_found"
      ? "not_found"
      : policy.status === "unauthenticated"
        ? "authentication_required"
        : policy.status === "active_account_required"
          ? "active_account_required"
          : "invalid_request";

  return reply.code(policy.httpStatus).send({ error });
}

function evaluateAuthorizedPolicy(
  config: AppConfig,
  activeAccountScope: AccountScope | null,
  operation: CaseProofLabDirectoryApiOperation,
  requestedEntryId?: string
): CaseProofLabDirectoryApiPolicyResult {
  return evaluateCaseProofLabDirectoryApiPolicy({
    labDirectoryEnabled: config.caseProofLabDirectoryEnabled,
    authenticated: true,
    activeAccountScope,
    operation,
    requestedEntryId
  });
}

function labDirectoryEntryFromRecord(record: CaseProofLabDirectoryPersistenceRecord): LabDirectoryEntry {
  return {
    labId: record.labId,
    displayName: record.displayName,
    entryKind: record.entryKind,
    connectionStatus: record.connectionStatus,
    caseProofVerificationStatus: record.caseProofVerificationStatus,
    owningAccountId: record.owningAccountId,
    linkedCaseProofAccountId: record.linkedCaseProofAccountId,
    createdByAccountId: record.createdByAccountId,
    synthetic: record.synthetic
  };
}

export function registerCaseProofLabDirectoryRoutes(
  app: FastifyInstance,
  config: AppConfig,
  accountStore: CaseProofLabDirectoryAccountScopeStore | undefined,
  labDirectoryStore: CaseProofLabDirectoryReadStore | undefined
): void {
  app.get(
    "/v1/caseproof/lab-directory",
    {
      onRequest: async (request, reply) => {
        const policy = evaluateDisabledGate(config, "list");
        if (policy.status === "disabled_not_found") {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      const activeAccountScope = await activeScopeForActor(accountStore, request.actor!.id);
      const policy = evaluateAuthorizedPolicy(config, activeAccountScope, "list");
      if (policy.status !== "allowed") {
        return sendPolicyFailure(reply, policy);
      }
      if (!labDirectoryStore) {
        return reply.code(503).send({ error: "lab_directory_store_unavailable" });
      }

      const entries = await labDirectoryStore.listLabDirectoryEntriesForAccount(activeAccountScope!.accountId);
      return reply.send(buildLabDirectoryListResponse(entries.map(labDirectoryEntryFromRecord)));
    }
  );

  app.get<{ Params: DetailParams }>(
    "/v1/caseproof/lab-directory/:entryId",
    {
      onRequest: async (request, reply) => {
        const policy = evaluateDisabledGate(config, "detail");
        if (policy.status === "disabled_not_found") {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (request, reply) => {
      const entryId = request.params.entryId;
      const activeAccountScope = await activeScopeForActor(accountStore, request.actor!.id);
      const policy = evaluateAuthorizedPolicy(config, activeAccountScope, "detail", entryId);
      if (policy.status !== "allowed") {
        return sendPolicyFailure(reply, policy);
      }
      if (!labDirectoryStore) {
        return reply.code(503).send({ error: "lab_directory_store_unavailable" });
      }

      const entry = await labDirectoryStore.getLabDirectoryEntryById(activeAccountScope!.accountId, entryId!);
      if (!entry) {
        return reply.code(404).send({ error: "not_found" });
      }

      const response = buildLabDirectoryEntryResponse(labDirectoryEntryFromRecord(entry));
      return response === null ? reply.code(404).send({ error: "not_found" }) : reply.send(response);
    }
  );
}
