import { promisify } from "node:util";
import { brotliCompress, constants as zlibConstants, gzip } from "node:zlib";
import type { Pool } from "pg";
import cors from "@fastify/cors";
import { isAuthenticationRejectionReason, StaffLinkAuthFailure } from "./auth/auth";
import formBody from "@fastify/formbody";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { LogController, type FastifyBaseLogger, type FastifyReply, type FastifyRequest } from "fastify";
import { createPostgresPool } from "./db/pool";
import { createPostgresReadinessCheck } from "./db/readiness";
import type { AppConfig } from "./config";
import { MemoryCaseStore } from "./db/memoryStore";
import { PostgresCaseStore } from "./db/postgres";
import type { CaseStore, ClinicSettingsStore, DoctorContactStore, LabWorkLogStore, OperationalAssetStore, PatientStore, PendingReviewStore, TaskItemStore } from "./db/types";
import { failureMetadata, isFailureCode, OperationalFailure, type FailureCode } from "./observability/failureCodes";
import { getRequestId, nonServerFailureStatus, requestIdHeader } from "./observability/requestContext";
import { PostgresCaseProofAccountStore } from "./platform/caseProofPostgresAccountStore";
import type { CaseProofAccountStore } from "./platform/caseProofAccountStoreContract";
import {
  PostgresCaseProofLabDirectoryStore,
  type CaseProofLabDirectoryStore
} from "./platform/caseProofPostgresLabDirectoryStore";
import {
  PostgresCaseProofExternalExchangeDraftStore,
  type CaseProofExternalExchangeDraftTerminalWriteStore
} from "./platform/caseProofPostgresExternalExchangeDraftStore";
import { PostgresCaseProofSyntheticTrialWorkspaceStore } from "./platform/caseProofPostgresSyntheticTrialWorkspaceStore";
import type { CaseProofSyntheticTrialWorkspaceStore } from "./platform/caseProofSyntheticTrialWorkspaceStore";
import { PostgresCaseProofSyntheticVisionObservationStore } from "./platform/caseProofPostgresSyntheticVisionObservationStore";
import type { CaseProofSyntheticVisionObservationStore } from "./platform/caseProofSyntheticVisionObservationStore";
import type { ImprovementStore } from "./platform/improvementStore";
import { PostgresImprovementStore } from "./platform/postgresImprovementStore";
import type { AuditWriter } from "./routes/deviceRecords";
import type { ExportStore } from "./routes/exports";
import { registerCDLCaseRoutes } from "./routes/cdlCases";
import { registerAIExtractRoutes, type FetchFn } from "./routes/aiExtract";
import { registerCaseProofAccountScopeRoutes } from "./routes/caseProofAccountScopes";
import {
  registerCaseProofExternalExchangeRoutes,
  type CaseProofExternalExchangeDraftSourceRetriever
} from "./routes/caseProofExternalExchange";
import { registerCaseProofLabDirectoryRoutes } from "./routes/caseProofLabDirectory";
import { registerCaseProofPacketReadinessRoute } from "./routes/caseProofPacketReadiness";
import { registerCaseProofRuntimePostureRoute } from "./routes/caseProofRuntimePosture";
import { registerCaseProofSyntheticTrialWorkspaceRoutes } from "./routes/caseProofSyntheticTrialWorkspace";
import {
  registerCaseProofSyntheticVisionRoutes,
  type CaseProofSyntheticVisionRouteOptions
} from "./routes/caseProofSyntheticVision";
import { registerDoctorContactAuthorityRoutes } from "./routes/doctorContactAuthority";
import { registerDeviceRecordRoutes } from "./routes/deviceRecords";
import { registerExportRoutes } from "./routes/exports";
import { registerImportRoutes } from "./routes/imports";
import { registerImprovementRoutes } from "./routes/improvement";
import { registerStaffLinkRoutes } from "./routes/staffLinks";
import { registerIdentityRoute } from "./routes/identity";
import { registerLabWorkLogRoutes } from "./routes/labWorkLogs";
import { registerClinicSettingsRoutes, registerDisabledClinicSettingsWriteRoute } from "./routes/clinicSettings";
import { registerReportRoutes } from "./routes/reports";
import { registerSupportDrillRoute } from "./routes/supportDrill";
import { registerSyncRoutes } from "./routes/sync";
import { registerSyntheticOidcIdpRoutes } from "./routes/syntheticOidcIdp";
import { CDLCaseService } from "./services/cdlCaseService";
import { CDLCaseSyncService } from "./services/cdlCaseSyncService";
import { IPhoneBackupImportService } from "./services/iphoneBackupImportService";
import { IPhoneImportSessionService } from "./services/importSessionService";
import { LabWorkLogImportPlanner } from "./services/labWorkLogImportPlanner";
import { LabWorkLogImportService } from "./services/labWorkLogImportService";

export const APP_LOG_REDACTION_PATHS = Object.freeze([
  "req.headers.authorization",
  "req.headers[\"x-import-session-code\"]",
  "req.headers[\"x-import-preview-token\"]",
  "req.headers[\"x-dev-user\"]",
  "req.headers[\"x-dev-role\"]",
  "req.headers[\"if-match\"]",
  "headers.authorization",
  "headers[\"x-import-session-code\"]",
  "headers[\"x-import-preview-token\"]",
  "headers[\"x-dev-user\"]",
  "headers[\"x-dev-role\"]",
  "headers[\"if-match\"]",
  "authorization",
  "databaseUrl",
  "DATABASE_URL",
  "SYNC_API_TOKEN",
  "token",
  "*.token",
  "code",
  "claimCode",
  "*.claimCode",
  "req.body.claimCode",
  "body.claimCode",
  "res.body.claimCode",
  "response.claimCode",
  "*.body.claimCode",
  "code_verifier",
  "access_token",
  "id_token",
  "*.access_token",
  "*.id_token",
  "AI_PROXY_BEARER_TOKEN",
  "aiProxyBearerToken",
  "CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN",
  "caseProofSyntheticVisionProxyBearerToken",
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY",
  "caseProofSyntheticTesterAssetAcceptanceSigningKey",
  "IMPROVEMENT_HASH_SECRET",
  "improvementHashSecret"
]);

class RequestLogController extends LogController {
  override serviceUnavailable(logger: FastifyBaseLogger): void {
    logger.warn(failureMetadata("server_closing"));
  }
}

function sendInternalFailure(request: FastifyRequest, reply: FastifyReply, failureCode: FailureCode) {
  request.log.error(failureMetadata(failureCode));
  return reply.code(500).send({ error: "internal_server_error", requestId: request.id, failureCode });
}

// Safe methods normally read. These GET handlers persist an audit event, an
// import session expiry, or a synthetic authorization code.
const stateChangingGetRoutes = new Set([
  "/v1/exports/backend-data",
  "/v1/imports/iphone-backup/sessions/:id",
  "/synthetic-oidc/authorize/complete"
]);
const readOnlyPostRoutes = new Set([
  "/v1/sync/cdl-cases/pull",
  "/v1/sync/lab-work-logs/pull" // Disabled placeholder with no store calls.
]);

async function rejectPausedWrite(request: FastifyRequest, reply: FastifyReply) {
  const path = request.routeOptions.url ?? "";
  const method = request.method;
  if (method === "OPTIONS" || method === "TRACE") return;
  if ((method === "GET" || method === "HEAD") && !stateChangingGetRoutes.has(path)) return;
  if (method === "POST" && readOnlyPostRoutes.has(path)) return;
  return reply.header("Cache-Control", "no-store").code(503).send({ error: "writes_paused" });
}

export interface BuildAppOptions {
  config: AppConfig;
  logStream?: { write: (line: string) => void };
  store?: CaseStore;
  caseProofAccountStore?: ClosableCaseProofAccountStore;
  caseProofLabDirectoryStore?: ClosableCaseProofLabDirectoryStore;
  caseProofExternalExchangeDraftStore?: ClosableCaseProofExternalExchangeDraftStore;
  caseProofExternalExchangeDraftSourceRetriever?: CaseProofExternalExchangeDraftSourceRetriever;
  caseProofSyntheticTrialWorkspaceStore?: ClosableCaseProofSyntheticTrialWorkspaceStore;
  improvementStore?: ClosableImprovementStore;
  labWorkLogStore?: LabWorkLogStore;
  fetchFn?: FetchFn;
  caseProofSyntheticVision?: CaseProofSyntheticVisionRouteOptions;
}

type ClosableCaseProofAccountStore = CaseProofAccountStore & {
  close?: () => Promise<void>;
};

type ClosableCaseProofLabDirectoryStore = CaseProofLabDirectoryStore & {
  close?: () => Promise<void>;
};

type ClosableCaseProofExternalExchangeDraftStore = CaseProofExternalExchangeDraftTerminalWriteStore & {
  close?: () => Promise<void>;
};

type ClosableCaseProofSyntheticTrialWorkspaceStore = CaseProofSyntheticTrialWorkspaceStore & {
  close?: () => Promise<void>;
};

type ClosableCaseProofSyntheticVisionObservationStore = CaseProofSyntheticVisionObservationStore & {
  close?: () => Promise<void>;
};

type ClosableImprovementStore = ImprovementStore & {
  close?: () => Promise<void>;
  startMaintenance?: (onError: (error: unknown) => void) => void;
  stopMaintenance?: () => void;
};

function hasLabWorkLogStore(store: CaseStore): store is CaseStore & LabWorkLogStore {
  return (
    typeof (store as { getLabWorkLog?: unknown }).getLabWorkLog === "function" &&
    typeof (store as { saveLabWorkLog?: unknown }).saveLabWorkLog === "function" &&
    typeof (store as { labWorkLogsSince?: unknown }).labWorkLogsSince === "function"
  );
}

function noopLabWorkLogStore(): LabWorkLogStore {
  return {
    getLabWorkLog: async () => null,
    saveLabWorkLog: async () => null,
    labWorkLogsSince: async () => [],
    addAuditEvent: async () => undefined
  };
}

function hasDeviceRecordStore(
  store: CaseStore
): store is CaseStore & DoctorContactStore & PendingReviewStore & PatientStore & TaskItemStore & OperationalAssetStore & AuditWriter {
  return (
    typeof (store as { upsertDoctorContact?: unknown }).upsertDoctorContact === "function" &&
    typeof (store as { listDoctorContacts?: unknown }).listDoctorContacts === "function" &&
    typeof (store as { replaceDeviceProjection?: unknown }).replaceDeviceProjection === "function" &&
    typeof (store as { listPendingReviewProjections?: unknown }).listPendingReviewProjections === "function" &&
    typeof (store as { saveResolutionRequest?: unknown }).saveResolutionRequest === "function" &&
    typeof (store as { listUnacknowledgedResolutionRequests?: unknown }).listUnacknowledgedResolutionRequests === "function" &&
    typeof (store as { acknowledgeResolutionRequests?: unknown }).acknowledgeResolutionRequests === "function" &&
    typeof (store as { upsertPatient?: unknown }).upsertPatient === "function" &&
    typeof (store as { listPatients?: unknown }).listPatients === "function" &&
    typeof (store as { getPatient?: unknown }).getPatient === "function" &&
    typeof (store as { savePatient?: unknown }).savePatient === "function" &&
    typeof (store as { upsertTaskItem?: unknown }).upsertTaskItem === "function" &&
    typeof (store as { listTaskItems?: unknown }).listTaskItems === "function" &&
    typeof (store as { getTaskItem?: unknown }).getTaskItem === "function" &&
    typeof (store as { saveTaskItem?: unknown }).saveTaskItem === "function" &&
    typeof (store as { upsertOperationalAsset?: unknown }).upsertOperationalAsset === "function" &&
    typeof (store as { listOperationalAssets?: unknown }).listOperationalAssets === "function" &&
    typeof (store as { addAuditEvent?: unknown }).addAuditEvent === "function"
  );
}

function noopDeviceRecordStore(): DoctorContactStore & PendingReviewStore & PatientStore & TaskItemStore & OperationalAssetStore & AuditWriter & import("./db/types").DeviceRecordPushStore {
  return {
    getDoctorContact: async () => null,
    getOperationalAsset: async () => null,
    admitArchiveBatch: async () => { throw new Error("Archive admission store unavailable."); },
    withAdmittedArchive: async () => { throw new Error("Archive admission store unavailable."); },
    applyDeviceRecordPushWrite: async () => ({ status: "unknown_base_version" }),
    setDeviceRecordConflict: async () => false,
    upsertDoctorContact: async (e) => e,
    listDoctorContacts: async () => [],
    replaceDeviceProjection: async (deviceId, batch) => ({ deviceId, batch, storedAt: new Date().toISOString() }),
    listPendingReviewProjections: async () => [],
    saveResolutionRequest: async (r) => ({ ...r, acknowledgedAt: null }),
    listUnacknowledgedResolutionRequests: async () => [],
    acknowledgeResolutionRequests: async () => undefined,
    getPatient: async () => null,
    savePatient: async () => null,
    upsertPatient: async (e) => e,
    listPatients: async () => [],
    getTaskItem: async () => null,
    saveTaskItem: async () => null,
    upsertTaskItem: async (e) => e,
    listTaskItems: async () => [],
    upsertOperationalAsset: async (e) => e,
    listOperationalAssets: async () => [],
    addAuditEvent: async () => undefined
  };
}

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);
const COMPRESSION_MIN_BYTES = 1024;

function parseAcceptedEncoding(header: string | string[] | undefined): "br" | "gzip" | null {
  if (!header) return null;
  const raw = Array.isArray(header) ? header.join(",") : header;
  const encodings = raw
    .split(",")
    .map((part) => {
      const [namePart, ...params] = part.trim().toLowerCase().split(";");
      const qParam = params.find((param) => param.trim().startsWith("q="));
      const q = qParam ? Number(qParam.trim().slice(2)) : 1;
      return { name: namePart.trim(), q: Number.isFinite(q) ? q : 0 };
    })
    .filter((entry) => entry.q > 0);
  if (encodings.some((entry) => entry.name === "br")) return "br";
  if (encodings.some((entry) => entry.name === "gzip")) return "gzip";
  return null;
}

function postgresCaseProofAccountStore(databaseUrl: string, sharedPool?: Pool): ClosableCaseProofAccountStore {
  const pool = sharedPool ?? createPostgresPool({
    connectionString: databaseUrl,
    ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
  });
  const accountStore = new PostgresCaseProofAccountStore(pool) as ClosableCaseProofAccountStore;
  if (!sharedPool) accountStore.close = () => pool.end();
  return accountStore;
}

function postgresCaseProofLabDirectoryStore(databaseUrl: string, sharedPool?: Pool): ClosableCaseProofLabDirectoryStore {
  const pool = sharedPool ?? createPostgresPool({
    connectionString: databaseUrl,
    ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
  });
  const labDirectoryStore = new PostgresCaseProofLabDirectoryStore(pool) as ClosableCaseProofLabDirectoryStore;
  if (!sharedPool) labDirectoryStore.close = () => pool.end();
  return labDirectoryStore;
}

function postgresCaseProofExternalExchangeDraftStore(
  databaseUrl: string,
  sharedPool?: Pool
): ClosableCaseProofExternalExchangeDraftStore {
  const pool = sharedPool ?? createPostgresPool({
    connectionString: databaseUrl,
    ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
  });
  const draftStore = new PostgresCaseProofExternalExchangeDraftStore(
    pool
  ) as ClosableCaseProofExternalExchangeDraftStore;
  if (!sharedPool) draftStore.close = () => pool.end();
  return draftStore;
}

function postgresCaseProofSyntheticTrialWorkspaceStore(
  databaseUrl: string,
  caseSummariesEnabled: boolean,
  reviewProgressEnabled: boolean,
  missingInformationResolutionEnabled: boolean,
  productionHoldChoiceEnabled: boolean,
  syntheticLabRouteEnabled: boolean,
  handoffRehearsalEnabled: boolean,
  sharedPool?: Pool
): ClosableCaseProofSyntheticTrialWorkspaceStore {
  const pool = sharedPool ?? createPostgresPool({
    connectionString: databaseUrl,
    ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
  });
  const workspaceStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
    pool,
    {
      caseSummariesEnabled,
      reviewProgressEnabled,
      missingInformationResolutionEnabled,
      productionHoldChoiceEnabled,
      syntheticLabRouteEnabled,
      handoffRehearsalEnabled,
      evaluationReceiptEnabled:
        caseSummariesEnabled &&
        reviewProgressEnabled &&
        syntheticLabRouteEnabled &&
        handoffRehearsalEnabled,
      observationEnabled:
        caseSummariesEnabled &&
        reviewProgressEnabled &&
        syntheticLabRouteEnabled &&
        handoffRehearsalEnabled
    }
  ) as ClosableCaseProofSyntheticTrialWorkspaceStore;
  if (!sharedPool) workspaceStore.close = () => pool.end();
  return workspaceStore;
}

function postgresImprovementStore(databaseUrl: string, sharedPool?: Pool): ClosableImprovementStore {
  const pool = sharedPool ?? createPostgresPool({
    connectionString: databaseUrl,
    ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
  });
  const store = new PostgresImprovementStore(pool) as ClosableImprovementStore;
  store.close = async () => {
    store.stopMaintenance?.();
    if (!sharedPool) await pool.end();
  };
  return store;
}

function postgresCaseProofSyntheticVisionObservationStore(
  databaseUrl: string,
  sharedPool?: Pool
): ClosableCaseProofSyntheticVisionObservationStore {
  const pool = sharedPool ?? createPostgresPool({
    connectionString: databaseUrl,
    ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
  });
  const store = new PostgresCaseProofSyntheticVisionObservationStore(
    pool
  ) as ClosableCaseProofSyntheticVisionObservationStore;
  if (!sharedPool) store.close = () => pool.end();
  return store;
}

export function buildApp({
  config,
  logStream,
  store,
  caseProofAccountStore,
  caseProofLabDirectoryStore,
  caseProofExternalExchangeDraftStore,
  caseProofExternalExchangeDraftSourceRetriever,
  caseProofSyntheticTrialWorkspaceStore,
  improvementStore,
  labWorkLogStore,
  fetchFn,
  caseProofSyntheticVision
}: BuildAppOptions) {
  if (config.improvementSystemEnabled && (!config.improvementHashSecret || config.improvementHashSecret.length < 32)) {
    throw new Error("IMPROVEMENT_HASH_SECRET must contain at least 32 characters when the improvement system is enabled.");
  }
  let sharedPostgresPool: Pool | undefined;
  const getSharedPostgresPool = (databaseUrl: string): Pool => {
    if (!sharedPostgresPool) {
      sharedPostgresPool = createPostgresPool({
        connectionString: databaseUrl,
        ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
      });
    }
    return sharedPostgresPool;
  };
  const sharedLabDirectoryStore = (databaseUrl: string) =>
    postgresCaseProofLabDirectoryStore(databaseUrl, getSharedPostgresPool(databaseUrl));
  const caseStore: CaseStore =
    store ?? (config.caseProofSyntheticTesterHostEnabled
      ? new MemoryCaseStore()
      : config.databaseUrl
        ? new PostgresCaseStore(config.databaseUrl, getSharedPostgresPool(config.databaseUrl), { ownsPool: false })
        : new MemoryCaseStore());
  const shouldResolveCaseProofAccountStore =
    config.improvementSystemEnabled ||
    config.caseProofAccountsEnabled ||
    config.caseProofLabDirectoryEnabled ||
    config.caseProofExternalExchangeEnabled ||
    config.caseProofSyntheticTrialWorkspaceEnabled ||
    config.caseProofSyntheticCaseSummariesEnabled;
  const resolvedCaseProofAccountStore =
    caseProofAccountStore ??
    (shouldResolveCaseProofAccountStore && config.databaseUrl
      ? postgresCaseProofAccountStore(config.databaseUrl, getSharedPostgresPool(config.databaseUrl))
      : undefined);
  // Keep the static boundary helper call form while sharing the app's single Postgres pool.
  const postgresCaseProofLabDirectoryStoreForApp = sharedLabDirectoryStore;
  const resolvedCaseProofLabDirectoryStore =
    caseProofLabDirectoryStore ??
    (config.caseProofLabDirectoryEnabled && config.databaseUrl
      ? (() => {
          const postgresCaseProofLabDirectoryStore = postgresCaseProofLabDirectoryStoreForApp;
          return postgresCaseProofLabDirectoryStore(config.databaseUrl);
        })()
      : undefined);
  const resolvedCaseProofExternalExchangeDraftStore =
    caseProofExternalExchangeDraftStore ??
    (config.caseProofExternalExchangeEnabled && config.databaseUrl
      ? postgresCaseProofExternalExchangeDraftStore(config.databaseUrl, getSharedPostgresPool(config.databaseUrl))
      : undefined);
  const resolvedCaseProofSyntheticTrialWorkspaceStore =
    caseProofSyntheticTrialWorkspaceStore ??
    ((config.caseProofSyntheticTrialWorkspaceEnabled ||
      config.caseProofSyntheticCaseSummariesEnabled ||
      config.caseProofSyntheticTrialHandoffRehearsalEnabled) && config.databaseUrl
      ? postgresCaseProofSyntheticTrialWorkspaceStore(
          config.databaseUrl,
          config.caseProofSyntheticCaseSummariesEnabled,
          config.caseProofSyntheticTrialReviewProgressEnabled,
          config.caseProofSyntheticTrialMissingInformationResolutionEnabled,
          config.caseProofSyntheticTrialProductionHoldChoiceEnabled,
          (config.caseProofSyntheticStagingEnabled ||
            config.caseProofSyntheticTrialHandoffRehearsalEnabled) &&
            config.caseProofLabDirectoryEnabled,
          config.caseProofSyntheticTrialHandoffRehearsalEnabled,
          getSharedPostgresPool(config.databaseUrl)
        )
      : undefined);
  const resolvedImprovementStore =
    improvementStore ??
    (config.improvementSystemEnabled && config.databaseUrl
      ? postgresImprovementStore(config.databaseUrl, getSharedPostgresPool(config.databaseUrl))
      : undefined);
  const injectedSyntheticVisionObservationStore = caseProofSyntheticVision?.observationStore;
  const { observationStore: _ignoredObservationStore, ...syntheticVisionRouteOptions } =
    caseProofSyntheticVision ?? {};
  const resolvedSyntheticVisionObservationStore: ClosableCaseProofSyntheticVisionObservationStore | undefined =
    injectedSyntheticVisionObservationStore ??
    (!config.caseProofSyntheticTesterHostEnabled &&
    config.caseProofSyntheticVisionDemoEnabled &&
    config.databaseUrl
      ? postgresCaseProofSyntheticVisionObservationStore(config.databaseUrl, getSharedPostgresPool(config.databaseUrl))
      : undefined);
  const resolvedLabWorkLogStore: LabWorkLogStore =
    labWorkLogStore ?? (hasLabWorkLogStore(caseStore) ? caseStore : noopLabWorkLogStore());
  const service = new CDLCaseService(caseStore);
  const syncService = new CDLCaseSyncService(
    caseStore,
    config.iphoneBidirectionalSyncMaxBatch,
    config.iphoneBidirectionalSyncMaxBytes,
    config.syncPullSettleMs,
    config.syncFenceLagWarnMs,
    undefined,
    config.bulkArchivePolicy
  );
  const importService = new IPhoneBackupImportService(caseStore, config.iphoneBackupImportMaxBytes);
  const importSessionService = new IPhoneImportSessionService(
    caseStore,
    importService,
    config.iphoneImportSessionTtlMinutes,
    config.iphoneImportSessionCodeBytes,
    config.iphoneFrozenActorIds
  );
  const labWorkLogImportPlanner = new LabWorkLogImportPlanner(resolvedLabWorkLogStore);
  const labWorkLogImportService = new LabWorkLogImportService(resolvedLabWorkLogStore);
  const deviceRecordStore = hasDeviceRecordStore(caseStore) ? caseStore : noopDeviceRecordStore();
  const settingsStore = caseStore as CaseStore & Partial<ClinicSettingsStore>;
  const clinicSettingsStore = config.clinicSettingsSyncEnabled &&
    typeof settingsStore.getClinicSettings === "function" && typeof settingsStore.saveClinicSettings === "function"
    ? settingsStore as CaseStore & ClinicSettingsStore
    : undefined;
  if (config.clinicSettingsSyncEnabled && !clinicSettingsStore) {
    throw new Error("Clinic settings sync requires a clinic settings store.");
  }

  const corsOrigins = config.corsOrigin.split(",").map((origin) => origin.trim());
  const allowAnyOrigin = corsOrigins.includes("*");
  const app = Fastify({
    logger:
      config.logLevel === "silent"
        ? false
        : {
            level: config.logLevel,
            stream: logStream,
            base: { buildCommit: config.buildCommit ?? null },
            redact: [...APP_LOG_REDACTION_PATHS],
            serializers: {
              req: (request: FastifyRequest) => ({
                method: request.method,
                url: request.routeOptions.url ?? "(unmatched)"
              })
            },
            hooks: {
              logMethod(args, method, level) {
                const input = args[0] as { err?: unknown; failureCode?: unknown; waitMs?: unknown; reason?: unknown } | undefined;
                if (level < 40 && !(input instanceof Error) && input?.err === undefined) {
                  method.apply(this, args);
                  return;
                }
                // Framework failures can pass raw errors or interpolate request URLs.
                // Reconstruct the fields and message from the code, discarding that input.
                const code = isFailureCode(input?.failureCode) ? input.failureCode : "framework_error";
                const waitMs = code === "cdl_sync_fence_lag" && Number.isFinite(input?.waitMs)
                  ? { waitMs: input?.waitMs }
                  : {};
                const reason = code === "authentication_rejected" && isAuthenticationRejectionReason(input?.reason)
                  ? { reason: input.reason }
                  : {};
                method.call(this, { ...failureMetadata(code), ...waitMs, ...reason }, code);
              }
            }
          },
    requestIdHeader: false,
    genReqId: getRequestId,
    logController: new RequestLogController(),
    frameworkErrors(error, request: FastifyRequest, reply: FastifyReply) {
      reply.header(requestIdHeader, request.id);
      // Router rejections skip the CORS plugin's onRequest hook.
      const origin = request.headers.origin;
      if (!allowAnyOrigin) reply.header("Vary", "Origin");
      if (allowAnyOrigin || (origin && corsOrigins.includes(origin))) {
        reply.header("Access-Control-Allow-Origin", allowAnyOrigin ? "*" : origin);
        reply.header("Access-Control-Expose-Headers", requestIdHeader);
      }
      const statusCode = error.statusCode ?? 500;
      if (statusCode >= 500) {
        sendInternalFailure(request, reply, "framework_error");
        return;
      }
      reply.code(statusCode).send({
        error: "Bad Request",
        code: error.code,
        message: error.message,
        statusCode
      });
    },
    bodyLimit: config.requestBodyLimitBytes
  });

  // Fastify can return a 503 while draining before any onRequest hook runs.
  app.server.prependListener("request", (request, response) => {
    response.setHeader(requestIdHeader, getRequestId(request));
  });
  app.addHook("onRequest", async (request, reply) => {
    reply.header(requestIdHeader, request.id);
  });

  app.register(helmet, {
    global: true
  });
  app.register(cors, {
    origin: corsOrigins,
    credentials: false,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Accept",
      "Authorization",
      "Content-Type",
      "If-Match",
      "If-None-Match",
      "X-Dev-Role",
      "X-Dev-User",
      "X-Import-Session-Code",
      "X-Import-Preview-Token",
      requestIdHeader
    ],
    exposedHeaders: [requestIdHeader]
  });
  app.addHook("onSend", async (request, reply, payload) => {
    if (request.method === "HEAD" || reply.statusCode === 204 || reply.statusCode === 304) return payload;
    if (reply.getHeader("content-encoding")) return payload;
    const encoding = parseAcceptedEncoding(request.headers["accept-encoding"]);
    if (!encoding) return payload;
    const contentType = String(reply.getHeader("content-type") ?? "").toLowerCase();
    if (!contentType.includes("application/json") && !contentType.startsWith("text/")) return payload;
    const buffer = typeof payload === "string"
      ? Buffer.from(payload, "utf8")
      : Buffer.isBuffer(payload)
        ? payload
        : null;
    if (!buffer || buffer.byteLength < COMPRESSION_MIN_BYTES) return payload;
    const compressed = encoding === "br"
      ? await brotliAsync(buffer, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } })
      : await gzipAsync(buffer, { level: 6 });
    if (compressed.byteLength >= buffer.byteLength) return payload;
    reply.header("Content-Encoding", encoding);
    const existingVary = reply.getHeader("vary");
    if (existingVary) {
      const existingList = String(existingVary).split(",").map((part) => part.trim().toLowerCase());
      if (!existingList.includes("accept-encoding")) {
        reply.header("Vary", `${String(existingVary)}, Accept-Encoding`);
      }
    } else {
      reply.header("Vary", "Accept-Encoding");
    }
    reply.removeHeader("content-length");
    return compressed;
  });
  if (!config.caseProofSyntheticTesterHostEnabled) {
    app.register(formBody);
    app.register(multipart, {
      preservePath: true,
      limits: {
        fileSize: config.iphoneBackupImportMaxBytes,
        files: 64
      }
    });
  }
  app.register(rateLimit, {
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindow
  });

  if (!config.caseProofSyntheticTesterHostEnabled && !config.clinicSettingsSyncEnabled) {
    // Disabled PUTs return 404 before the write pause and JSON body parsing.
    registerDisabledClinicSettingsWriteRoute(app);
  }
  if (!config.caseProofSyntheticTesterHostEnabled) {
    // Authority routes check their feature flag and admin role before the write pause.
    registerDoctorContactAuthorityRoutes(app, config, caseStore);
    registerStaffLinkRoutes(app, config, caseStore);
  }
  if (config.writesPaused) {
    app.addHook("onRoute", (route) => {
      if (route.config?.deviceRecordPushEnabled === false) return;
      // Run after global CORS, before route-specific gates and body parsing.
      const hooks = route.onRequest ?? [];
      route.onRequest = [rejectPausedWrite, ...[hooks].flat()];
    });
  }
  const writePauseStatus = config.writesPaused ? { writesPaused: true } : {};

  const readiness = config.databaseUrl && !config.caseProofSyntheticTesterHostEnabled
    ? createPostgresReadinessCheck(config.databaseUrl, app.log)
    : undefined;

  if (!config.caseProofSyntheticTesterHostEnabled) {
    app.get("/ready", async (_request, reply) => {
      reply.header("Cache-Control", "no-store");
      const status = await readiness?.check();
      if (status === "schema_ahead") return { ok: true, detail: status, ...writePauseStatus };
      if (status) return reply.code(503).send({ ok: false, failureCode: status, ...writePauseStatus });
      return { ok: true, ...writePauseStatus };
    });
  }

  app.get("/health", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
    return {
      ok: true,
      ...writePauseStatus,
      service: config.caseProofSyntheticTesterHostEnabled
        ? "caseproof-synthetic-tester-backend"
        : "clinic-case-manager-sync-backend",
      ...(config.buildCommit ? { buildCommit: config.buildCommit } : {}),
      time: new Date().toISOString()
    };
  });

  if (config.caseProofSyntheticTesterHostEnabled) {
    if (config.caseProofSyntheticTesterEnabled && config.caseProofSyntheticVisionDemoEnabled) {
      registerIdentityRoute(app, config);
      registerCaseProofSyntheticVisionRoutes(app, config, {
        fetchFn,
        ...syntheticVisionRouteOptions
      });
    }
  } else {
    registerIdentityRoute(app, config);
    registerCaseProofSyntheticVisionRoutes(app, config, {
      fetchFn,
      ...syntheticVisionRouteOptions,
      observationStore: resolvedSyntheticVisionObservationStore
    });
    registerSyntheticOidcIdpRoutes(app, config);
    registerSupportDrillRoute(app, config);
    registerCaseProofRuntimePostureRoute(app, config);
    registerCDLCaseRoutes(app, config, service);
    if (config.caseProofPacketReadinessEnabled) {
      registerCaseProofPacketReadinessRoute(app, config, service);
    }
    registerSyncRoutes(app, config, syncService);
    registerImportRoutes(app, config, importService, importSessionService);
    registerLabWorkLogRoutes(app, config, labWorkLogImportPlanner, labWorkLogImportService);
    if (clinicSettingsStore) {
      registerClinicSettingsRoutes(app, config, clinicSettingsStore);
    }
    registerReportRoutes(app, config, caseStore, clinicSettingsStore);
    registerDeviceRecordRoutes(app, config, deviceRecordStore, caseStore);
    registerCaseProofAccountScopeRoutes(app, config, resolvedCaseProofAccountStore);
    registerCaseProofLabDirectoryRoutes(app, config, resolvedCaseProofAccountStore, resolvedCaseProofLabDirectoryStore);
    app.register(async (app) => {
      // These routes authenticate inside their own request policy hook.
      app.setErrorHandler((error, request, reply) => {
        if (error instanceof StaffLinkAuthFailure) return error.send(request, reply);
        throw error;
      });
      registerCaseProofExternalExchangeRoutes(
        app,
        config,
        resolvedCaseProofAccountStore,
        resolvedCaseProofExternalExchangeDraftStore,
        caseProofExternalExchangeDraftSourceRetriever
      );
    });
    registerCaseProofSyntheticTrialWorkspaceRoutes(
      app,
      config,
      resolvedCaseProofSyntheticTrialWorkspaceStore
    );
    if (!config.writesPaused) {
      if (caseStore instanceof PostgresCaseStore) {
        caseStore.startArchiveAdmissionMaintenance(() => app.log.error({ component: "cdl_sync", operation: "prune_archive_admissions" }));
      }
      resolvedImprovementStore?.startMaintenance?.(() => {
        app.log.error(failureMetadata("improvement_retention_maintenance_failure"));
      });
    }
    registerImprovementRoutes(app, config, resolvedCaseProofAccountStore, resolvedImprovementStore);

    const exportStore: ExportStore = {
      listCases: (includeDeleted) => caseStore.listCases(includeDeleted),
      getIPhoneDashboardSnapshot: () => caseStore.getIPhoneDashboardSnapshot(),
      addAuditEvent: (event) => caseStore.addAuditEvent(event),
      listDoctorContacts: (includeDeleted) => deviceRecordStore.listDoctorContacts(includeDeleted),
      listPendingReviewProjections: () => deviceRecordStore.listPendingReviewProjections(),
      listPatients: (includeDeleted) => deviceRecordStore.listPatients(includeDeleted),
      listTaskItems: (includeDeleted) => deviceRecordStore.listTaskItems(includeDeleted),
      listOperationalAssets: (includeDeleted) => deviceRecordStore.listOperationalAssets(includeDeleted)
    };
    registerExportRoutes(app, config, exportStore);
    registerAIExtractRoutes(app, config, caseStore, fetchFn);
  }

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "not_found" }));

  app.setErrorHandler((error, request, reply) => {
    const statusCode = nonServerFailureStatus(error);
    if (statusCode !== undefined) {
      return reply.code(statusCode).send({ error: "request_failed" });
    }
    const failureCode = error instanceof OperationalFailure && isFailureCode(error.failureCode)
      ? error.failureCode
      : "unexpected_error";
    return sendInternalFailure(request, reply, failureCode);
  });

  app.addHook("onClose", async () => {
    const closing = await Promise.allSettled([
      Promise.resolve().then(() => caseStore.close?.()),
      Promise.resolve().then(() => resolvedCaseProofAccountStore?.close?.()),
      Promise.resolve().then(() => resolvedCaseProofLabDirectoryStore?.close?.()),
      Promise.resolve().then(() => resolvedCaseProofExternalExchangeDraftStore?.close?.()),
      Promise.resolve().then(() => resolvedCaseProofSyntheticTrialWorkspaceStore?.close?.()),
      Promise.resolve().then(() => resolvedSyntheticVisionObservationStore?.close?.()),
      Promise.resolve().then(() => resolvedImprovementStore?.close?.()),
      Promise.resolve().then(() => sharedPostgresPool?.end()),
      Promise.resolve().then(() => readiness?.close())
    ]);
    if (closing.some((result) => result.status === "rejected")) {
      throw new OperationalFailure("shutdown_failed");
    }
  });

  return app;
}
