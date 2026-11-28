import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { failureMetadata } from "../observability/failureCodes";
import { CDLCaseSyncService, SyncApiError } from "../services/cdlCaseSyncService";
import { offsetDatetimeStringSchema } from "../validation/offsetDatetime";

function disabled(reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function byteLength(value: unknown): number {
  const serialized = JSON.stringify(value);
  return typeof serialized === "string" ? Buffer.byteLength(serialized, "utf8") : 0;
}

function handleSyncError(error: unknown, reply: FastifyReply) {
  if (error instanceof z.ZodError) {
    return reply.code(400).send({ error: "validation_failed" });
  }
  if (error instanceof SyncApiError) {
    return reply.code(error.statusCode).send({ error: error.code, feedEpoch: error.feedEpoch });
  }
  throw error;
}

export function registerSyncRoutes(
  app: FastifyInstance,
  config: AppConfig,
  syncService: CDLCaseSyncService
): void {
  const requireViewer = requireRole(config, "viewer");
  const requireOperator = requireRole(config, "operator");
  const requireAdmin = requireRole(config, "admin");

  if (config.databaseUrl) {
    app.addHook("onListen", async () => {
      try {
        const { hasFutureRows } = await syncService.syncFeedStatus();
        if (hasFutureRows) app.log.warn(failureMetadata("cdl_sync_feed_future_rows"));
      } catch {
        app.log.warn(failureMetadata("cdl_sync_feed_status_unavailable"));
      }
    });
  }

  const dashboardCountSchema = z.number().int().min(0).max(1_000_000);
  const dashboardCountsSchema = z.object({
    patients: dashboardCountSchema,
    openTasks: dashboardCountSchema,
    dueTodayTasks: dashboardCountSchema,
    casesOpen: dashboardCountSchema,
    overdueCases: dashboardCountSchema,
    reviewQueue: dashboardCountSchema,
    inHouseLab: dashboardCountSchema,
    overdueLab: dashboardCountSchema,
    reports: dashboardCountSchema,
    equipmentDue: dashboardCountSchema,
    equipmentDueSoon: dashboardCountSchema,
    assetDataMissing: dashboardCountSchema
  }).strict();
  const iphoneDashboardSnapshotBaseSchema = z.object({
    source: z.literal("iphone_dashboard"),
    capturedAt: offsetDatetimeStringSchema,
    deviceId: z.string().trim().min(1).max(120).nullable().optional(),
    counts: dashboardCountsSchema
  });
  const iphoneDashboardSnapshotV1Schema = iphoneDashboardSnapshotBaseSchema.extend({
    schemaVersion: z.literal(1)
  }).strict();
  const iphoneDashboardSnapshotV2Schema = iphoneDashboardSnapshotBaseSchema.extend({
    schemaVersion: z.literal(2),
    overdue: z.object({
      policyVersion: z.literal("ios_cdl_turnaround_v1"),
      timeZone: z.string().trim().min(1).max(120).refine((timeZone) => {
        try {
          new Intl.DateTimeFormat("en-US", { timeZone }).format();
          return true;
        } catch {
          return false;
        }
      }, "Expected an IANA time zone."),
      caseStableIds: z.array(z.string().guid().transform((stableId) => stableId.toLowerCase())).max(100_000)
    }).strict()
  }).strict();
  const iphoneDashboardSnapshotSchema = z
    .discriminatedUnion("schemaVersion", [iphoneDashboardSnapshotV1Schema, iphoneDashboardSnapshotV2Schema])
    .superRefine((snapshot, context) => {
      if (snapshot.schemaVersion !== 2) return;
      const normalized = snapshot.overdue.caseStableIds.map((stableId) => stableId.toLowerCase());
      if (new Set(normalized).size !== normalized.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["overdue", "caseStableIds"],
          message: "Overdue case stable IDs must be unique."
        });
      }
      if (snapshot.counts.overdueCases !== normalized.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["overdue", "caseStableIds"],
          message: "Overdue case stable IDs must match the overdue count."
        });
      }
    });

  async function authorize(request: FastifyRequest, reply: FastifyReply, minimumRole: "viewer" | "operator"): Promise<boolean> {
    await (minimumRole === "viewer" ? requireViewer : requireOperator)(request, reply);
    return !reply.sent;
  }

  app.post("/v1/sync/cdl-cases/pull", async (request, reply) => {
    if (!config.iphoneBidirectionalSyncEnabled) {
      return disabled(reply);
    }
    if (!(await authorize(request, reply, "viewer"))) {
      return;
    }
    if (byteLength(request.body) > config.iphoneBidirectionalSyncMaxBytes) {
      return reply.code(413).send({ error: "payload_too_large" });
    }
    try {
      return reply.send(await syncService.pull(request.body, request.actor!, request.log, config.writesPaused));
    } catch (error) {
      return handleSyncError(error, reply);
    }
  });

  app.post("/v1/sync/cdl-cases/push", async (request, reply) => {
    if (!config.iphoneBidirectionalSyncEnabled) {
      return disabled(reply);
    }
    if (!(await authorize(request, reply, "operator"))) {
      return;
    }
    if (byteLength(request.body) > config.iphoneBidirectionalSyncMaxBytes) {
      return reply.code(413).send({ error: "payload_too_large" });
    }
    try {
      return reply.send(await syncService.push(request.body, request.actor!, request.log));
    } catch (error) {
      return handleSyncError(error, reply);
    }
  });

  app.get("/v1/sync/cdl-cases/feed-status", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    await requireAdmin(request, reply);
    if (reply.sent) return;
    try {
      return reply.send(await syncService.syncFeedStatus());
    } catch {
      request.log.warn(failureMetadata("cdl_sync_feed_status_unavailable"));
      return reply.code(503).send({ error: "sync_feed_status_unavailable" });
    }
  });

  app.get("/v1/sync/cdl-cases/metrics", async (request, reply) => {
    if (!config.iphoneBidirectionalSyncEnabled) {
      return disabled(reply);
    }
    await requireAdmin(request, reply);
    if (reply.sent) return;
    return reply.header("Cache-Control", "private, no-store").send(syncService.syncFeedMetrics());
  });

  app.get("/v1/sync/iphone-dashboard", async (request, reply) => {
    if (!config.iphoneBidirectionalSyncEnabled) {
      return disabled(reply);
    }
    if (!(await authorize(request, reply, "viewer"))) {
      return;
    }
    return reply.header("Cache-Control", "private, no-store")
      .send({ snapshot: await syncService.getIPhoneDashboardSnapshot(request.actor!) });
  });

  app.put("/v1/sync/iphone-dashboard", async (request, reply) => {
    if (!config.iphoneBidirectionalSyncEnabled) {
      return disabled(reply);
    }
    if (!(await authorize(request, reply, "operator"))) {
      return;
    }
    if (byteLength(request.body) > config.iphoneBidirectionalSyncMaxBytes) {
      return reply.code(413).send({ error: "payload_too_large" });
    }

    try {
      const parsed = iphoneDashboardSnapshotSchema.parse(request.body);
      const snapshotInput = parsed.schemaVersion === 2
        ? {
            source: parsed.source,
            schemaVersion: 2 as const,
            capturedAt: parsed.capturedAt,
            deviceId: parsed.deviceId ?? null,
            counts: parsed.counts,
            overdue: {
              ...parsed.overdue,
              caseStableIds: [...parsed.overdue.caseStableIds].sort()
            }
          }
        : {
            source: parsed.source,
            schemaVersion: 1 as const,
            capturedAt: parsed.capturedAt,
            deviceId: parsed.deviceId ?? null,
            counts: parsed.counts
          };
      return reply.send({
        snapshot: await syncService.saveIPhoneDashboardSnapshot(snapshotInput, request.actor!)
      });
    } catch (error) {
      return handleSyncError(error, reply);
    }
  });
}
