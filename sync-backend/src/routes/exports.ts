import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { AuditEvent } from "../types";
import type { StoredIPhoneDashboardSnapshot } from "../types";
import type { CDLCaseSyncEnvelope } from "../types";
import type { DoctorContactEnvelope } from "../validation/doctorContact";
import type { OperationalAssetEnvelope } from "../validation/operationalAsset";
import type { PatientEnvelope } from "../validation/patient";
import type { PendingReviewProjection } from "../db/types";
import type { TaskItemEnvelope } from "../validation/taskItem";

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

export interface ExportStore {
  listCases(includeDeleted?: boolean): Promise<CDLCaseSyncEnvelope[]>;
  getIPhoneDashboardSnapshot(): Promise<StoredIPhoneDashboardSnapshot | null>;
  addAuditEvent(event: AuditEvent): Promise<void>;
  listDoctorContacts(includeDeleted?: boolean): Promise<DoctorContactEnvelope[]>;
  listPendingReviewProjections(): Promise<PendingReviewProjection[]>;
  listPatients(includeDeleted?: boolean): Promise<PatientEnvelope[]>;
  listTaskItems(includeDeleted?: boolean): Promise<TaskItemEnvelope[]>;
  listOperationalAssets(includeDeleted?: boolean): Promise<OperationalAssetEnvelope[]>;
}

export const BACKEND_EXPORT_AUDIT_RECORD_ID = "00000000-0000-4000-8000-000000000002";

/**
 * Backend data export route.
 *
 * Disabled by default behind BACKEND_EXPORT_ENABLED (404 for every role).
 * Admin-only when enabled. Returns a metadata-only JSON snapshot of all
 * backend-held records: CDL cases (including archived), the last iPhone
 * dashboard snapshot, doctor contacts, pending reviews, patients, task items,
 * and operational assets.
 *
 * This is NOT a .ccmbackup package — it contains only server-side metadata,
 * not photos or notes (which never reach the backend).
 */
export function registerExportRoutes(app: FastifyInstance, config: AppConfig, store: ExportStore): void {
  app.get(
    "/v1/exports/backend-data",
    {
      onRequest: async (request, reply) => {
        if (!config.backendExportEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "admin")
    },
    async (request, reply) => {
      const actor = request.actor!;
      const exportedAt = new Date().toISOString();

      const [
        cdlCases,
        dashboardSnapshot,
        doctorContacts,
        pendingReviews,
        patients,
        taskItems,
        operationalAssets
      ] = await Promise.all([
        store.listCases(true),
        store.getIPhoneDashboardSnapshot(),
        store.listDoctorContacts(true),
        store.listPendingReviewProjections(),
        store.listPatients(true),
        store.listTaskItems(true),
        store.listOperationalAssets(true)
      ]);

      const counts = {
        cdlCases: cdlCases.length,
        doctorContacts: doctorContacts.length,
        pendingReviews: pendingReviews.length,
        patients: patients.length,
        taskItems: taskItems.length,
        operationalAssets: operationalAssets.length
      };

      await store.addAuditEvent({
        id: randomUUID(),
        actorId: actor.id,
        role: actor.role,
        action: "backend_export",
        recordId: BACKEND_EXPORT_AUDIT_RECORD_ID,
        sourceClient: "web",
        timestamp: exportedAt,
        changedFields: Object.entries(counts).map(([key, value]) => `${key}:${value}`)
      });

      return reply.send({
        exportedAt,
        contractVersion: 1,
        counts,
        cdlCases,
        dashboardSnapshot,
        doctorContacts,
        pendingReviews,
        patients,
        taskItems,
        operationalAssets
      });
    }
  );
}
