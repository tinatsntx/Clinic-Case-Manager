import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { DoctorContactStore, OperationalAssetStore, PatientStore, PendingReviewStore, TaskItemStore } from "../db/types";
import type { AuditEvent } from "../types";
import { doctorContactBatchSchema } from "../validation/doctorContact";
import { operationalAssetBatchSchema } from "../validation/operationalAsset";
import { patientBatchSchema } from "../validation/patient";
import { pendingReviewBatchSchema, pendingReviewResolutionRequestSchema } from "../validation/pendingReview";
import { taskItemBatchSchema } from "../validation/taskItem";

const acknowledgeBodySchema = z
  .object({
    stableIds: z.array(z.string().uuid()).min(1).max(50)
  })
  .strict();

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

export interface AuditWriter {
  addAuditEvent(event: AuditEvent): Promise<void>;
}

/**
 * Device-record sync routes: DoctorContact, PendingReview, Patient, TaskItem,
 * and OperationalAsset projections.
 *
 * All route sets are disabled by default (404 for every role) behind their
 * respective feature flags. Resolution-request routes are gated behind
 * PENDING_REVIEW_SYNC_ENABLED and require operator or higher.
 */
export function registerDeviceRecordRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: DoctorContactStore & PendingReviewStore & PatientStore & TaskItemStore & OperationalAssetStore,
  auditWriter?: AuditWriter
): void {
  // ─── Doctor-Contact routes ──────────────────────────────────────────────

  app.post(
    "/v1/sync/doctor-contacts/push",
    {
      onRequest: async (request, reply) => {
        if (!config.doctorContactSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = doctorContactBatchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const results = await Promise.all(
        parsed.data.doctorContacts.map((envelope) => store.upsertDoctorContact(envelope))
      );
      return reply.code(200).send({ upserted: results.length });
    }
  );

  app.get(
    "/v1/sync/doctor-contacts",
    {
      onRequest: async (request, reply) => {
        if (!config.doctorContactSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (_request, reply) => {
      const contacts = await store.listDoctorContacts(false);
      return reply.send({ doctorContacts: contacts });
    }
  );

  // ─── Pending-Review routes ──────────────────────────────────────────────

  app.post(
    "/v1/sync/pending-reviews/push",
    {
      onRequest: async (request, reply) => {
        if (!config.pendingReviewSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = pendingReviewBatchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      await store.replaceDeviceProjection(parsed.data.deviceId, parsed.data);
      return reply.code(200).send({ replaced: true });
    }
  );

  app.get(
    "/v1/sync/pending-reviews",
    {
      onRequest: async (request, reply) => {
        if (!config.pendingReviewSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (_request, reply) => {
      const projections = await store.listPendingReviewProjections();
      return reply.send({ pendingReviews: projections });
    }
  );

  // ─── Resolution-request routes (gated, operator+) ─────────────────────

  app.post(
    "/v1/sync/pending-reviews/resolution-requests",
    {
      onRequest: async (request, reply) => {
        if (!config.pendingReviewSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = pendingReviewResolutionRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const stored = await store.saveResolutionRequest(parsed.data);

      const actor = request.actor;
      if (actor && auditWriter) {
        const event: AuditEvent = {
          id: randomUUID(),
          actorId: actor.id,
          role: actor.role,
          action: "web_resolution_request",
          recordId: parsed.data.stableId,
          sourceClient: "web",
          timestamp: new Date().toISOString(),
          changedFields: ["stableId", "choice"]
        };
        await auditWriter.addAuditEvent(event);
      }

      return reply.code(200).send({ saved: true, stableId: stored.stableId });
    }
  );

  app.get(
    "/v1/sync/pending-reviews/resolution-requests",
    {
      onRequest: async (request, reply) => {
        if (!config.pendingReviewSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (_request, reply) => {
      const requests = await store.listUnacknowledgedResolutionRequests();
      return reply.send({ resolutionRequests: requests });
    }
  );

  app.post(
    "/v1/sync/pending-reviews/resolution-requests/acknowledge",
    {
      onRequest: async (request, reply) => {
        if (!config.pendingReviewSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = acknowledgeBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const acknowledgedAt = new Date().toISOString();
      await store.acknowledgeResolutionRequests(parsed.data.stableIds, acknowledgedAt);
      return reply.code(200).send({ acknowledged: parsed.data.stableIds.length });
    }
  );

  // ─── Patient routes ─────────────────────────────────────────────────────

  app.post(
    "/v1/sync/patients/push",
    {
      onRequest: async (request, reply) => {
        if (!config.patientSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = patientBatchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const results = await Promise.all(
        parsed.data.patients.map((envelope) => store.upsertPatient(envelope))
      );
      return reply.code(200).send({ upserted: results.length });
    }
  );

  app.get(
    "/v1/sync/patients",
    {
      onRequest: async (request, reply) => {
        if (!config.patientSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (_request, reply) => {
      const patients = await store.listPatients(false);
      return reply.send({ patients });
    }
  );

  // ─── TaskItem routes ────────────────────────────────────────────────────

  app.post(
    "/v1/sync/task-items/push",
    {
      onRequest: async (request, reply) => {
        if (!config.taskItemSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = taskItemBatchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const results = await Promise.all(
        parsed.data.taskItems.map((envelope) => store.upsertTaskItem(envelope))
      );
      return reply.code(200).send({ upserted: results.length });
    }
  );

  app.get(
    "/v1/sync/task-items",
    {
      onRequest: async (request, reply) => {
        if (!config.taskItemSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (_request, reply) => {
      const taskItems = await store.listTaskItems(false);
      return reply.send({ taskItems });
    }
  );

  // ─── OperationalAsset routes ────────────────────────────────────────────

  app.post(
    "/v1/sync/operational-assets/push",
    {
      onRequest: async (request, reply) => {
        if (!config.operationalAssetSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = operationalAssetBatchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const results = await Promise.all(
        parsed.data.operationalAssets.map((envelope) => store.upsertOperationalAsset(envelope))
      );
      return reply.code(200).send({ upserted: results.length });
    }
  );

  app.get(
    "/v1/sync/operational-assets",
    {
      onRequest: async (request, reply) => {
        if (!config.operationalAssetSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "viewer")
    },
    async (_request, reply) => {
      const operationalAssets = await store.listOperationalAssets(false);
      return reply.send({ operationalAssets });
    }
  );
}
