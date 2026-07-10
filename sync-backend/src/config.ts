import { roles, type Role } from "./types";

export type AuthMode = "token" | "oidc";

export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl?: string;
  devAuthEnabled: boolean;
  authMode: AuthMode;
  syncApiToken?: string;
  syncApiRole: Role;
  syncApiActorId: string;
  oidcIssuer?: string;
  oidcAudience?: string;
  oidcJwksUrl?: string;
  oidcUserIdClaim: string;
  oidcEmailClaim: string;
  oidcRoleClaim: string;
  oidcMfaClaim?: string;
  oidcRequiredMfaValue?: string;
  oidcAuthDiagnosticsEnabled: boolean;
  corsOrigin: string;
  logLevel: string;
  requestBodyLimitBytes: number;
  rateLimitMax: number;
  rateLimitWindow: string;
  runMigrationsOnStart: boolean;
  seedSyntheticData: boolean;
  syntheticOidcIdpEnabled: boolean;
  syntheticOidcClientId: string;
  syntheticOidcRedirectUri?: string;
  iphoneBackupImportEnabled: boolean;
  iphoneBackupImportMaxBytes: number;
  iphoneImportSessionEnabled: boolean;
  iphoneImportSessionTtlMinutes: number;
  iphoneImportSessionCodeBytes: number;
  iphoneBidirectionalSyncEnabled: boolean;
  iphoneBidirectionalSyncMaxBatch: number;
  iphoneBidirectionalSyncMaxBytes: number;
  labWorkLogSyncEnabled: boolean;
  labWorkLogImportEnabled: boolean;
  labWorkLogImportSessionEnabled: boolean;
  labWorkLogSyncMaxBatch: number;
  labWorkLogSyncMaxBytes: number;
  labWorkLogImportMaxBytes: number;
  executiveReportApiEnabled: boolean;
  backendExportEnabled: boolean;
  doctorContactSyncEnabled: boolean;
  pendingReviewSyncEnabled: boolean;
  patientSyncEnabled: boolean;
  taskItemSyncEnabled: boolean;
  operationalAssetSyncEnabled: boolean;
  caseProofAccountsEnabled: boolean;
  caseProofLabDirectoryEnabled: boolean;
  caseProofExternalExchangeEnabled: boolean;
  caseProofSyntheticTrialWorkspaceEnabled: boolean;
  aiExtractEnabled: boolean;
  aiProxyUrl?: string;
  aiProxyBearerToken?: string;
}

function boolEnv(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value === "") {
    return defaultValue;
  }
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function roleEnv(value: string | undefined, defaultValue: Role): Role {
  if (value === undefined || value.trim() === "") {
    return defaultValue;
  }
  const candidate = value.trim().toLowerCase();
  if (roles.includes(candidate as Role)) {
    return candidate as Role;
  }
  throw new Error(`SYNC_API_ROLE must be one of: ${roles.join(", ")}`);
}

function authModeEnv(value: string | undefined): AuthMode {
  const candidate = (value || "token").trim().toLowerCase();
  if (candidate === "token" || candidate === "oidc") {
    return candidate;
  }
  throw new Error("AUTH_MODE must be either token or oidc");
}

function requiredOidcValue(name: string, value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new Error(`${name} is required when AUTH_MODE=oidc.`);
  }
  return value.trim();
}

function requireProductionHttpsUrl(name: string, value: string | undefined): void {
  try {
    const url = new URL(value ?? "");
    if (url.protocol !== "https:") {
      throw new Error();
    }
  } catch {
    throw new Error(`${name} must be an HTTPS URL in production.`);
  }
}

function intEnv(value: string | undefined, defaultValue: number): number {
  if (value === undefined || value === "") {
    return defaultValue;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (env.NODE_ENV || "development").trim().toLowerCase();
  const devAuthEnabled = boolEnv(env.DEV_AUTH_ENABLED, false);
  const authMode = authModeEnv(env.AUTH_MODE);
  const databaseUrl = env.DATABASE_URL;
  const syncApiToken = env.SYNC_API_TOKEN;
  const syncApiRole = roleEnv(env.SYNC_API_ROLE, "viewer");
  const syncApiActorId = (env.SYNC_API_ACTOR_ID || (nodeEnv === "production" ? "" : "sync-api-token")).trim();
  const oidcIssuer = env.OIDC_ISSUER?.trim();
  const oidcAudience = env.OIDC_AUDIENCE?.trim();
  const oidcJwksUrl = env.OIDC_JWKS_URL?.trim();
  const oidcUserIdClaim = (env.OIDC_USER_ID_CLAIM || "sub").trim();
  const oidcEmailClaim = (env.OIDC_EMAIL_CLAIM || "email").trim();
  const oidcRoleClaim = (env.OIDC_ROLE_CLAIM || "ccm_role").trim();
  const oidcMfaClaim = env.OIDC_MFA_CLAIM?.trim() || undefined;
  const oidcRequiredMfaValue = env.OIDC_REQUIRED_MFA_VALUE?.trim() || undefined;
  const oidcAuthDiagnosticsEnabled = boolEnv(env.OIDC_AUTH_DIAGNOSTICS_ENABLED, false);
  const corsOrigin = env.CORS_ORIGIN || "http://localhost:5173";
  const syntheticOidcIdpEnabled = boolEnv(env.SYNTHETIC_OIDC_IDP_ENABLED, false);
  const syntheticOidcClientId = (env.SYNTHETIC_OIDC_CLIENT_ID || "clinic-case-manager-synthetic-web").trim();
  const syntheticOidcRedirectUri = env.SYNTHETIC_OIDC_REDIRECT_URI?.trim() || undefined;
  const iphoneBackupImportEnabled = boolEnv(env.IPHONE_BACKUP_IMPORT_ENABLED, false);
  const iphoneBackupImportMaxBytes = intEnv(env.IPHONE_BACKUP_IMPORT_MAX_BYTES, 5_242_880);
  const iphoneImportSessionEnabled = boolEnv(env.IPHONE_IMPORT_SESSION_ENABLED, false);
  const iphoneImportSessionTtlMinutes = intEnv(env.IPHONE_IMPORT_SESSION_TTL_MINUTES, 10);
  const iphoneImportSessionCodeBytes = intEnv(env.IPHONE_IMPORT_SESSION_CODE_BYTES, 16);
  const iphoneBidirectionalSyncEnabled = boolEnv(env.IPHONE_BIDIRECTIONAL_SYNC_ENABLED, false);
  const iphoneBidirectionalSyncMaxBatch = intEnv(env.IPHONE_BIDIRECTIONAL_SYNC_MAX_BATCH, 100);
  const iphoneBidirectionalSyncMaxBytes = intEnv(env.IPHONE_BIDIRECTIONAL_SYNC_MAX_BYTES, 1_048_576);
  const labWorkLogSyncEnabled = boolEnv(env.LAB_WORKLOG_SYNC_ENABLED, false);
  const labWorkLogImportEnabled = boolEnv(env.LAB_WORKLOG_IMPORT_ENABLED, false);
  const labWorkLogImportSessionEnabled = boolEnv(env.LAB_WORKLOG_IMPORT_SESSION_ENABLED, false);
  const labWorkLogSyncMaxBatch = intEnv(env.LAB_WORKLOG_SYNC_MAX_BATCH, 100);
  const labWorkLogSyncMaxBytes = intEnv(env.LAB_WORKLOG_SYNC_MAX_BYTES, 1_048_576);
  const labWorkLogImportMaxBytes = intEnv(env.LAB_WORKLOG_IMPORT_MAX_BYTES, 5_242_880);
  const executiveReportApiEnabled = boolEnv(env.EXECUTIVE_REPORT_API_ENABLED, false);
  const backendExportEnabled = boolEnv(env.BACKEND_EXPORT_ENABLED, false);
  const doctorContactSyncEnabled = boolEnv(env.DOCTOR_CONTACT_SYNC_ENABLED, false);
  const pendingReviewSyncEnabled = boolEnv(env.PENDING_REVIEW_SYNC_ENABLED, false);
  const patientSyncEnabled = boolEnv(env.PATIENT_SYNC_ENABLED, false);
  const taskItemSyncEnabled = boolEnv(env.TASK_ITEM_SYNC_ENABLED, false);
  const operationalAssetSyncEnabled = boolEnv(env.OPERATIONAL_ASSET_SYNC_ENABLED, false);
  const caseProofAccountsEnabled = boolEnv(env.CASEPROOF_ACCOUNTS_ENABLED, false);
  const caseProofLabDirectoryEnabled = boolEnv(env.CASEPROOF_LAB_DIRECTORY_ENABLED, false);
  const caseProofExternalExchangeEnabled = boolEnv(env.CASEPROOF_EXTERNAL_EXCHANGE_ENABLED, false);
  const caseProofSyntheticTrialWorkspaceEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED,
    false
  );
  const aiExtractEnabled = boolEnv(env.AI_EXTRACT_ENABLED, false);
  const aiProxyUrl = env.AI_PROXY_URL?.trim() || undefined;
  const aiProxyBearerToken = env.AI_PROXY_BEARER_TOKEN?.trim() || undefined;

  if (authMode === "oidc") {
    requiredOidcValue("OIDC_ISSUER", oidcIssuer);
    requiredOidcValue("OIDC_AUDIENCE", oidcAudience);
    requiredOidcValue("OIDC_JWKS_URL", oidcJwksUrl);
    requiredOidcValue("OIDC_USER_ID_CLAIM", oidcUserIdClaim);
    requiredOidcValue("OIDC_ROLE_CLAIM", oidcRoleClaim);
    if (oidcMfaClaim && !oidcRequiredMfaValue) {
      throw new Error("OIDC_REQUIRED_MFA_VALUE is required when OIDC_MFA_CLAIM is set.");
    }
  }

  if (syntheticOidcIdpEnabled) {
    if (authMode !== "oidc") {
      throw new Error("SYNTHETIC_OIDC_IDP_ENABLED requires AUTH_MODE=oidc.");
    }
    requiredOidcValue("SYNTHETIC_OIDC_CLIENT_ID", syntheticOidcClientId);
    requiredOidcValue("SYNTHETIC_OIDC_REDIRECT_URI", syntheticOidcRedirectUri);
  }

  if (caseProofSyntheticTrialWorkspaceEnabled) {
    if (!caseProofAccountsEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED requires the CaseProof accounts runtime gate."
      );
    }
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required when CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED=true.");
    }
    if (nodeEnv === "production") {
      throw new Error("CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED must be false in production.");
    }
  }

  if (nodeEnv === "production") {
    if (devAuthEnabled) {
      throw new Error("DEV_AUTH_ENABLED must be false in production.");
    }
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required in production.");
    }
    if (authMode === "token" && (!syncApiToken || syncApiToken.length < 24)) {
      throw new Error("SYNC_API_TOKEN with at least 24 characters is required in production.");
    }
    if (authMode === "token" && !syncApiActorId) {
      throw new Error("SYNC_API_ACTOR_ID must not be empty in production.");
    }
    if (authMode === "oidc") {
      requireProductionHttpsUrl("OIDC_ISSUER", oidcIssuer);
      requireProductionHttpsUrl("OIDC_JWKS_URL", oidcJwksUrl);
    }
    if (syntheticOidcIdpEnabled) {
      requireProductionHttpsUrl("SYNTHETIC_OIDC_REDIRECT_URI", syntheticOidcRedirectUri);
    }
    if (!corsOrigin || corsOrigin === "*") {
      throw new Error("CORS_ORIGIN must be a specific production origin.");
    }
  }

  return {
    nodeEnv,
    port: intEnv(env.PORT, 8788),
    databaseUrl,
    devAuthEnabled,
    authMode,
    syncApiToken,
    syncApiRole,
    syncApiActorId,
    oidcIssuer,
    oidcAudience,
    oidcJwksUrl,
    oidcUserIdClaim,
    oidcEmailClaim,
    oidcRoleClaim,
    oidcMfaClaim,
    oidcRequiredMfaValue,
    oidcAuthDiagnosticsEnabled,
    corsOrigin,
    logLevel: env.LOG_LEVEL || (nodeEnv === "production" ? "info" : "warn"),
    requestBodyLimitBytes: intEnv(env.REQUEST_BODY_LIMIT_BYTES, 1_048_576),
    rateLimitMax: intEnv(env.RATE_LIMIT_MAX, 300),
    rateLimitWindow: env.RATE_LIMIT_WINDOW || "1 minute",
    runMigrationsOnStart: boolEnv(env.RUN_MIGRATIONS_ON_START, false),
    seedSyntheticData: boolEnv(env.SEED_SYNTHETIC_DATA, false),
    syntheticOidcIdpEnabled,
    syntheticOidcClientId,
    syntheticOidcRedirectUri,
    iphoneBackupImportEnabled,
    iphoneBackupImportMaxBytes,
    iphoneImportSessionEnabled,
    iphoneImportSessionTtlMinutes,
    iphoneImportSessionCodeBytes,
    iphoneBidirectionalSyncEnabled,
    iphoneBidirectionalSyncMaxBatch,
    iphoneBidirectionalSyncMaxBytes,
    labWorkLogSyncEnabled,
    labWorkLogImportEnabled,
    labWorkLogImportSessionEnabled,
    labWorkLogSyncMaxBatch,
    labWorkLogSyncMaxBytes,
    labWorkLogImportMaxBytes,
    executiveReportApiEnabled,
    backendExportEnabled,
    doctorContactSyncEnabled,
    pendingReviewSyncEnabled,
    patientSyncEnabled,
    taskItemSyncEnabled,
    operationalAssetSyncEnabled,
    caseProofAccountsEnabled,
    caseProofLabDirectoryEnabled,
    caseProofExternalExchangeEnabled,
    caseProofSyntheticTrialWorkspaceEnabled,
    aiExtractEnabled,
    aiProxyUrl,
    aiProxyBearerToken
  };
}

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    port: 0,
    devAuthEnabled: true,
    authMode: "token",
    syncApiRole: "viewer",
    syncApiActorId: "sync-api-token",
    oidcUserIdClaim: "sub",
    oidcEmailClaim: "email",
    oidcRoleClaim: "ccm_role",
    oidcAuthDiagnosticsEnabled: false,
    corsOrigin: "http://localhost:5173",
    logLevel: "silent",
    requestBodyLimitBytes: 1_048_576,
    rateLimitMax: 10_000,
    rateLimitWindow: "1 minute",
    runMigrationsOnStart: false,
    seedSyntheticData: false,
    syntheticOidcIdpEnabled: false,
    syntheticOidcClientId: "clinic-case-manager-synthetic-web",
    iphoneBackupImportEnabled: false,
    iphoneBackupImportMaxBytes: 5_242_880,
    iphoneImportSessionEnabled: false,
    iphoneImportSessionTtlMinutes: 10,
    iphoneImportSessionCodeBytes: 16,
    iphoneBidirectionalSyncEnabled: false,
    iphoneBidirectionalSyncMaxBatch: 100,
    iphoneBidirectionalSyncMaxBytes: 1_048_576,
    labWorkLogSyncEnabled: false,
    labWorkLogImportEnabled: false,
    labWorkLogImportSessionEnabled: false,
    labWorkLogSyncMaxBatch: 100,
    labWorkLogSyncMaxBytes: 1_048_576,
    labWorkLogImportMaxBytes: 5_242_880,
    executiveReportApiEnabled: false,
    backendExportEnabled: false,
    doctorContactSyncEnabled: false,
    pendingReviewSyncEnabled: false,
    patientSyncEnabled: false,
    taskItemSyncEnabled: false,
    operationalAssetSyncEnabled: false,
    caseProofAccountsEnabled: false,
    caseProofLabDirectoryEnabled: false,
    caseProofExternalExchangeEnabled: false,
    caseProofSyntheticTrialWorkspaceEnabled: false,
    aiExtractEnabled: false,
    ...overrides
  };
}
