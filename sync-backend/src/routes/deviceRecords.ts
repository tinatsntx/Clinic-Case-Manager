import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { DoctorContactStore, OperationalAssetStore, PatientStore, PendingReviewStore, TaskItemStore } from "../db/types";
import { doctorContactBatchSchema } from "../validation/doctorContact";
import { operationalAssetBatchSchema } from "../validation/operationalAsset";
import { patientBatchSchema } from "../validation/patient";
import { pendingReviewBatchSchema } from "../validation/pendingReview";
import { taskItemBatchSchema } from "../validation/taskItem";

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

/**
 * Device-record sync routes: DoctorContact, PendingReview, Patient, TaskItem,
 * and OperationalAsset projections.
 *
 * All route sets are disabled by default (404 for every role) behind their
 * respective feature flags. Resolution-request write routes are 404 stubs for
 * a later gated slice.
 */
export function registerDeviceRecordRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: DoctorContactStore & PendingReviewStore & PatientStore & TaskItemStore & OperationalAssetStore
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

  // ─── Resolution-request stubs (later gated slice) ──────────────────────

  for (const url of [
    "/v1/sync/pending-reviews/resolution-requests",
    "/v1/sync/pending-reviews/:stableId/resolution"
  ]) {
    app.post(url, { onRequest: disabled }, async (_request, reply) => disabled(_request, reply));
  }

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
