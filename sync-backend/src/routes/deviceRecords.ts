import { randomUUID, createHash } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { CaseStore, DeviceRecordPushStore, DoctorContactStore, OperationalAssetStore, PatientStore, PendingReviewStore, TaskItemStore } from "../db/types";
import type { AuditEvent, CDLCaseSyncEnvelope } from "../types";
import { DeviceRecordPushService, type DeviceRecordPushWriter } from "../services/deviceRecordPushService";
import { PatientService, NotFoundError as PatientNotFoundError, SyncConflictError as PatientSyncConflictError } from "../services/patientService";
import { TaskItemService, NotFoundError as TaskItemNotFoundError, SyncConflictError as TaskItemSyncConflictError } from "../services/taskItemService";
import { doctorContactBatchSchema } from "../validation/doctorContact";
import { operationalAssetBatchSchema } from "../validation/operationalAsset";
import { patientBatchSchema, patientEnvelopeSchema, patientRecordSchema, type PatientEnvelope } from "../validation/patient";
import { pendingReviewBatchSchema, pendingReviewResolutionRequestSchema } from "../validation/pendingReview";
import { taskItemBatchSchema, taskItemEnvelopeSchema } from "../validation/taskItem";
import { checkIPhoneBuild, requireIPhoneWriter } from "./iphoneWriteContainment";

const acknowledgeBodySchema = z
  .object({
    stableIds: z.array(z.string().guid()).min(1).max(50)
  })
  .strict();

const stableIdParamsSchema = z.object({ stableId: z.string().guid() }).strict();

const webPatientEnvelopeSchema = patientEnvelopeSchema.safeExtend({
  record: patientRecordSchema.extend({ last4: z.string().regex(/^[0-9]{4}$/u) })
});

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

export interface AuditWriter {
  addAuditEvent(event: AuditEvent): Promise<void>;
}

type CaseProjectionReader = Pick<CaseStore, "listCases">;

declare module "fastify" {
  interface FastifyContextConfig {
    deviceRecordPushEnabled?: boolean;
  }
}

function supportsVersionCheckedPush(store: Partial<DeviceRecordPushWriter>): store is DeviceRecordPushWriter {
  return typeof store.applyDeviceRecordPushWrite === "function" && typeof store.setDeviceRecordConflict === "function" &&
    typeof store.admitArchiveBatch === "function" && typeof store.withAdmittedArchive === "function" &&
    typeof store.addAuditEvent === "function";
}

function stableUuidFromText(value: string): string {
  const hex = createHash("sha256").update(value).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function last4FromDisplayKey(value: string): string {
  return value.match(/(\d{4})(?!.*\d)/u)?.[1] ?? "unknown";
}

function derivePatientsFromCases(items: CDLCaseSyncEnvelope[]): PatientEnvelope[] {
  const byKey = new Map<string, PatientEnvelope>();

  for (const item of items) {
    if (item.sync.deletedAt) {
      continue;
    }
    const displayKey = item.record.patientIdentifier.trim();
    if (!displayKey) {
      continue;
    }
    const normalizedKey = displayKey.toUpperCase();
    const existing = byKey.get(normalizedKey);
    const createdAt =
      existing && existing.record.createdAt.localeCompare(item.sync.createdAt) < 0
        ? existing.record.createdAt
        : item.sync.createdAt;
    const updatedAt =
      existing && existing.record.updatedAt.localeCompare(item.sync.updatedAt) > 0
        ? existing.record.updatedAt
        : item.sync.updatedAt;
    const stableId = existing?.sync.stableId ?? stableUuidFromText(normalizedKey);

    byKey.set(normalizedKey, {
      contractVersion: 1,
      recordType: "patient",
      record: {
        id: stableId,
        displayKey: existing?.record.displayKey ?? displayKey,
        last4: existing?.record.last4 ?? last4FromDisplayKey(displayKey),
        riskLevel: existing?.record.riskLevel ?? "low",
        createdAt,
        updatedAt
      },
      sync: {
        stableId,
        syncVersion: existing?.sync.syncVersion ?? 0,
        createdAt,
        updatedAt,
        deletedAt: null,
        lastSyncedAt: null,
        baseSyncVersion: null,
        updateSource: "backend-import",
        sourceDeviceId: null,
        updatedByUserId: null,
        conflict: null
      }
    });
  }

  return [...byKey.values()].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt));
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
  store: DoctorContactStore & PendingReviewStore & PatientStore & TaskItemStore & OperationalAssetStore & AuditWriter &
    Partial<DeviceRecordPushWriter & Pick<DeviceRecordPushStore, "getDoctorContact" | "getOperationalAsset">>,
  auditWriter?: AuditWriter & Partial<CaseProjectionReader>
): void {
  const patientService = new PatientService(store);
  const taskItemService = new TaskItemService(store);
  const pushService = supportsVersionCheckedPush(store) ? new DeviceRecordPushService(store, config.bulkArchivePolicy) : null;
  const pushContract = config.deviceRecordPushAdvertised && pushService ? "version-checked-v1" : undefined;

  function pushErrorHandler(error: { code?: string }, request: FastifyRequest, reply: FastifyReply) {
    if (error.code === "FST_ERR_CTP_INVALID_JSON_BODY" || error.code === "FST_ERR_CTP_EMPTY_JSON_BODY") {
      return reply.code(400).send({ error: "invalid_body" });
    }
    return app.errorHandler(error, request, reply);
  }
  // ─── Doctor-Contact routes ──────────────────────────────────────────────

  app.post(
    "/v1/sync/doctor-contacts/push",
    {
      config: { deviceRecordPushEnabled: config.doctorContactSyncEnabled },
      errorHandler: pushErrorHandler,
      onRequest: async (request, reply) => {
        if (!config.doctorContactSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = doctorContactBatchSchema.safeParse(request.body);
      if (!parsed.success || parsed.data.doctorContacts.some(({ sync }) => sync.updateSource !== "iphone")) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (!pushService || !store.getDoctorContact) throw new Error("Version-checked device-record push store is unavailable.");
      return reply.send(await pushService.push(parsed.data.doctorContacts, request.actor!, (id) => store.getDoctorContact!(id)));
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
      return reply.send({ doctorContacts: contacts, pushContract: store.getDoctorContact ? pushContract : undefined });
    }
  );

  // ─── Pending-Review routes ──────────────────────────────────────────────

  app.post(
    "/v1/sync/pending-reviews/push",
    {
      config: { deviceRecordPushEnabled: config.pendingReviewSyncEnabled },
      onRequest: async (request, reply) => {
        if (!config.pendingReviewSyncEnabled) {
          return disabled(request, reply);
        }
        return checkIPhoneBuild(config, request, reply);
      },
      preHandler: requireIPhoneWriter(config)
    },
    async (request, reply) => {
      const parsed = pendingReviewBatchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      await store.replaceDeviceProjection(parsed.data.deviceId, parsed.data, request.actor!);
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
        return checkIPhoneBuild(config, request, reply);
      },
      preHandler: requireIPhoneWriter(config)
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
      errorHandler: pushErrorHandler,
      onRequest: async (request, reply) => {
        if (!config.patientSyncEnabled || !config.deviceRecordPushAdvertised) {
          return disabled(request, reply);
        }
        return checkIPhoneBuild(config, request, reply);
      },
      preHandler: requireIPhoneWriter(config)
    },
    async (request, reply) => {
      const parsed = patientBatchSchema.safeParse(request.body);
      if (!parsed.success || parsed.data.patients.some(({ sync }) => sync.updateSource !== "iphone") ||
          (parsed.data.pushContract !== undefined && !pushService)) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (!pushService) throw new Error("Version-checked device-record push store is unavailable.");
      return reply.send(await pushService.push(parsed.data.patients, request.actor!, (id) => store.getPatient(id)));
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
      if (patients.length > 0 || typeof auditWriter?.listCases !== "function") {
        return reply.send({ patients, pushContract });
      }
      const caseDerivedPatients = derivePatientsFromCases(await auditWriter.listCases(false));
      return reply.send({ patients: caseDerivedPatients, pushContract });
    }
  );

  app.post(
    "/v1/sync/patients",
    {
      onRequest: async (request, reply) => {
        if (!config.patientSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = webPatientEnvelopeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (parsed.data.sync.updateSource !== "web") {
        return reply.code(400).send({ error: "invalid_body" });
      }
      try {
        const saved = await patientService.createPatient(parsed.data, request.actor!);
        return reply.code(201).send(saved);
      } catch (error) {
        if (error instanceof PatientNotFoundError) {
          return reply.code(404).send({ error: "not_found" });
        }
        if (error instanceof PatientSyncConflictError) {
          return reply.code(409).send(error.response);
        }
        throw error;
      }
    }
  );

  app.put(
    "/v1/sync/patients/:stableId",
    {
      onRequest: async (request, reply) => {
        if (!config.patientSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const paramsParsed = stableIdParamsSchema.safeParse(request.params);
      if (!paramsParsed.success) {
        return reply.code(400).send({ error: "invalid_params" });
      }
      const parsed = webPatientEnvelopeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (parsed.data.sync.updateSource !== "web") {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const { stableId } = paramsParsed.data;
      if (stableId !== parsed.data.sync.stableId) {
        return reply.code(404).send({ error: "not_found" });
      }
      try {
        const saved = await patientService.updatePatient(stableId, parsed.data, request.actor!);
        return reply.send(saved);
      } catch (error) {
        if (error instanceof PatientNotFoundError) {
          return reply.code(404).send({ error: "record_deleted" });
        }
        if (error instanceof PatientSyncConflictError) {
          return reply.code(409).send(error.response);
        }
        throw error;
      }
    }
  );

  app.delete(
    "/v1/sync/patients/:stableId",
    {
      onRequest: async (request, reply) => {
        if (!config.patientSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "admin")
    },
    async (request, reply) => {
      const paramsParsed = stableIdParamsSchema.safeParse(request.params);
      if (!paramsParsed.success) {
        return reply.code(400).send({ error: "invalid_params" });
      }
      try {
        const saved = await patientService.softDeletePatient(paramsParsed.data.stableId, request.actor!);
        return reply.send(saved);
      } catch (error) {
        if (error instanceof PatientNotFoundError) {
          return reply.code(404).send({ error: "record_deleted" });
        }
        if (error instanceof PatientSyncConflictError) {
          return reply.code(409).send(error.response);
        }
        throw error;
      }
    }
  );

  // ─── TaskItem routes ────────────────────────────────────────────────────

  app.post(
    "/v1/sync/task-items/push",
    {
      errorHandler: pushErrorHandler,
      onRequest: async (request, reply) => {
        if (!config.taskItemSyncEnabled || !config.deviceRecordPushAdvertised) {
          return disabled(request, reply);
        }
        return checkIPhoneBuild(config, request, reply);
      },
      preHandler: requireIPhoneWriter(config)
    },
    async (request, reply) => {
      const parsed = taskItemBatchSchema.safeParse(request.body);
      if (!parsed.success || parsed.data.taskItems.some(({ sync }) => sync.updateSource !== "iphone") ||
          (parsed.data.pushContract !== undefined && !pushService)) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (!pushService) throw new Error("Version-checked device-record push store is unavailable.");
      return reply.send(await pushService.push(parsed.data.taskItems, request.actor!, (id) => store.getTaskItem(id)));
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
      return reply.send({ taskItems, pushContract });
    }
  );

  app.post(
    "/v1/sync/task-items",
    {
      onRequest: async (request, reply) => {
        if (!config.taskItemSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = taskItemEnvelopeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (parsed.data.sync.updateSource !== "web") {
        return reply.code(400).send({ error: "invalid_body" });
      }
      try {
        const saved = await taskItemService.createTaskItem(parsed.data, request.actor!);
        return reply.code(201).send(saved);
      } catch (error) {
        if (error instanceof TaskItemNotFoundError) {
          return reply.code(404).send({ error: "not_found" });
        }
        if (error instanceof TaskItemSyncConflictError) {
          return reply.code(409).send(error.response);
        }
        throw error;
      }
    }
  );

  app.put(
    "/v1/sync/task-items/:stableId",
    {
      onRequest: async (request, reply) => {
        if (!config.taskItemSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const paramsParsed = stableIdParamsSchema.safeParse(request.params);
      if (!paramsParsed.success) {
        return reply.code(400).send({ error: "invalid_params" });
      }
      const parsed = taskItemEnvelopeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (parsed.data.sync.updateSource !== "web") {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const { stableId } = paramsParsed.data;
      if (stableId !== parsed.data.sync.stableId) {
        return reply.code(404).send({ error: "not_found" });
      }
      try {
        const saved = await taskItemService.updateTaskItem(stableId, parsed.data, request.actor!);
        return reply.send(saved);
      } catch (error) {
        if (error instanceof TaskItemNotFoundError) {
          return reply.code(404).send({ error: "record_deleted" });
        }
        if (error instanceof TaskItemSyncConflictError) {
          return reply.code(409).send(error.response);
        }
        throw error;
      }
    }
  );

  app.delete(
    "/v1/sync/task-items/:stableId",
    {
      onRequest: async (request, reply) => {
        if (!config.taskItemSyncEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "admin")
    },
    async (request, reply) => {
      const paramsParsed = stableIdParamsSchema.safeParse(request.params);
      if (!paramsParsed.success) {
        return reply.code(400).send({ error: "invalid_params" });
      }
      try {
        const saved = await taskItemService.softDeleteTaskItem(paramsParsed.data.stableId, request.actor!);
        return reply.send(saved);
      } catch (error) {
        if (error instanceof TaskItemNotFoundError) {
          return reply.code(404).send({ error: "record_deleted" });
        }
        if (error instanceof TaskItemSyncConflictError) {
          return reply.code(409).send(error.response);
        }
        throw error;
      }
    }
  );

  // ─── OperationalAsset routes ────────────────────────────────────────────

  app.post(
    "/v1/sync/operational-assets/push",
    {
      config: { deviceRecordPushEnabled: config.operationalAssetSyncEnabled },
      errorHandler: pushErrorHandler,
      onRequest: async (request, reply) => {
        if (!config.operationalAssetSyncEnabled || !config.deviceRecordPushAdvertised) {
          return disabled(request, reply);
        }
        return checkIPhoneBuild(config, request, reply);
      },
      preHandler: requireIPhoneWriter(config)
    },
    async (request, reply) => {
      const parsed = operationalAssetBatchSchema.safeParse(request.body);
      if (!parsed.success || parsed.data.operationalAssets.some(({ sync }) => sync.updateSource !== "iphone") ||
          (parsed.data.pushContract !== undefined && (!pushService || !store.getOperationalAsset))) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (!pushService || !store.getOperationalAsset) throw new Error("Version-checked device-record push store is unavailable.");
      return reply.send(await pushService.push(parsed.data.operationalAssets, request.actor!, (id) => store.getOperationalAsset!(id)));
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
      return reply.send({ operationalAssets, pushContract: store.getOperationalAsset ? pushContract : undefined });
    }
  );
}
