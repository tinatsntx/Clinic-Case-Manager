import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { DoctorContactStore, PendingReviewStore } from "../db/types";
import { doctorContactBatchSchema } from "../validation/doctorContact";
import { pendingReviewBatchSchema } from "../validation/pendingReview";

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

/**
 * Device-record sync routes: DoctorContact and PendingReview projections.
 *
 * Both route sets are disabled by default (404 for every role) behind
 * DOCTOR_CONTACT_SYNC_ENABLED and PENDING_REVIEW_SYNC_ENABLED respectively.
 * Resolution-request write routes are 404 stubs for a later gated slice.
 */
export function registerDeviceRecordRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: DoctorContactStore & PendingReviewStore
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
}
