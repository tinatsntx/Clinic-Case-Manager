import { opaqueActorId } from "./auth/actorId";
import { OperationalFailure } from "./observability/failureCodes";
import { roles, type Role } from "./types";

export type AuthMode = "token" | "oidc";
export type CaseProofSyntheticStagingProfile = "exact_local" | "hosted_synthetic";

/**
 * The only dataset policy an improvement analysis approval may name: the enum-only improvement event
 * metadata the analysis run already reads (improvementAnalysisReadableEventColumns). Nothing else.
 */
export const improvementAnalysisBehaviorOnlyDatasetPolicy = "behavior_only_improvement_events.v1" as const;
export type ImprovementAnalysisDatasetPolicy = typeof improvementAnalysisBehaviorOnlyDatasetPolicy;

/** One operator-set approval: exactly one account id and exactly one known dataset policy. */
export interface ImprovementAnalysisDatasetApproval {
  readonly accountId: string;
  readonly datasetPolicy: ImprovementAnalysisDatasetPolicy;
}

const caseProofSyntheticTesterAudience = "ccm-caseproof-synthetic-tester-api";

export interface BulkArchivePolicy {
  maxItems: number;
  windowMinutes: number;
  percent: number;
}

export const defaultBulkArchivePolicy: BulkArchivePolicy = { maxItems: 25, windowMinutes: 10, percent: 5 };

function archiveSetting(value: string | undefined, fallback: number, min: number, max: number, name: string): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!/^\d+$/u.test(value) || !Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return parsed;
}

export function parseIPhoneBuild(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^\d+$/u.test(value)) return undefined;
  const build = Number(value);
  return Number.isSafeInteger(build) && build > 0 ? build : undefined;
}

function frozenActorIds(value: string | undefined): ReadonlySet<string> {
  if (!value?.trim()) return new Set();
  const invalid = "IPHONE_FROZEN_ACTOR_IDS must be a JSON array of valid actor IDs.";
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(invalid);
  }
  if (!Array.isArray(parsed) || parsed.some((id) => opaqueActorId(id) === null)) {
    throw new Error(invalid);
  }
  return new Set<string>(parsed);
}

export interface AppConfig {
  bulkArchivePolicy: BulkArchivePolicy;
  nodeEnv: string;
  buildCommit?: string;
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
  oidcDisplayNameClaim: string;
  oidcRoleClaim: string;
  oidcMfaClaim?: string;
  oidcRequiredMfaValue?: string;
  oidcAuthDiagnosticsEnabled: boolean;
  corsOrigin: string;
  logLevel: string;
  supportFailureDrillEnabled: boolean;
  writesPaused: boolean;
  deviceRecordPushAdvertised: boolean;
  doctorContactAuthorityFeedEnabled: boolean;
  iphoneMinWriteBuild?: number;
  iphoneFrozenActorIds: ReadonlySet<string>;
  requestBodyLimitBytes: number;
  rateLimitMax: number;
  rateLimitWindow: string;
  runMigrationsOnStart: boolean;
  seedSyntheticData: boolean;
  syntheticOidcIdpEnabled: boolean;
  syntheticOidcClientId: string;
  syntheticOidcRedirectUri?: string;
  syntheticOidcTokenTtlSeconds?: number;
  iphoneBackupImportEnabled: boolean;
  iphoneBackupImportMaxBytes: number;
  iphoneImportSessionEnabled: boolean;
  iphoneImportSessionTtlMinutes: number;
  iphoneImportSessionCodeBytes: number;
  iphoneBidirectionalSyncEnabled: boolean;
  syncPullSettleMs: number;
  syncFenceLagWarnMs: number;
  iphoneBidirectionalSyncMaxBatch: number;
  iphoneBidirectionalSyncMaxBytes: number;
  labWorkLogSyncEnabled: boolean;
  labWorkLogImportEnabled: boolean;
  labWorkLogImportSessionEnabled: boolean;
  labWorkLogSyncMaxBatch: number;
  labWorkLogSyncMaxBytes: number;
  labWorkLogImportMaxBytes: number;
  executiveReportApiEnabled: boolean;
  clinicSettingsSyncEnabled: boolean;
  backendExportEnabled: boolean;
  doctorContactSyncEnabled: boolean;
  pendingReviewSyncEnabled: boolean;
  patientSyncEnabled: boolean;
  taskItemSyncEnabled: boolean;
  operationalAssetSyncEnabled: boolean;
  improvementSystemEnabled: boolean;
  improvementHashSecret?: string;
  /**
   * IMPROVEMENT_ANALYSIS_DATASET_APPROVALS (default empty). Only changes the dataset posture an
   * admin-triggered analysis run may persist for a listed NON-synthetic account; it enables no flag
   * and releases nothing.
   */
  improvementAnalysisDatasetApprovals: readonly ImprovementAnalysisDatasetApproval[];
  caseProofAccountsEnabled: boolean;
  caseProofLabDirectoryEnabled: boolean;
  caseProofExternalExchangeEnabled: boolean;
  caseProofPacketReadinessEnabled: boolean;
  caseProofSyntheticTrialWorkspaceEnabled: boolean;
  caseProofSyntheticCaseSummariesEnabled: boolean;
  caseProofSyntheticTrialReviewProgressEnabled: boolean;
  caseProofSyntheticTrialMissingInformationResolutionEnabled: boolean;
  caseProofSyntheticTrialProductionHoldChoiceEnabled: boolean;
  caseProofSyntheticTrialHandoffRehearsalEnabled: boolean;
  caseProofSyntheticStagingEnabled: boolean;
  caseProofSyntheticStagingProfile: CaseProofSyntheticStagingProfile;
  caseProofHostedHumanTrialEnabled: boolean;
  caseProofHostedHumanTrialWindowExpiresAt?: number;
  caseProofSyntheticVisionDemoEnabled: boolean;
  caseProofSyntheticTesterHostEnabled: boolean;
  caseProofSyntheticTesterEnabled: boolean;
  caseProofSyntheticTesterExpectedClientId?: string;
  caseProofSyntheticTesterExpectedSubjectSha256?: string;
  caseProofSyntheticTesterExpectedEmailSha256?: string;
  caseProofSyntheticTesterAssetAcceptanceSigningKey?: string;
  caseProofSyntheticTesterAssetAcceptanceManifestSha256?: string;
  caseProofSyntheticTesterAssetAcceptanceReceiptSha256?: string;
  caseProofSyntheticTesterAssetAcceptanceEvidenceJson?: string;
  aiExtractEnabled: boolean;
  aiProxyUrl?: string;
  aiProxyBearerToken?: string;
  caseProofSyntheticVisionProxyBearerToken?: string;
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

function requireCaseProofSyntheticVisionProxyUrl(
  nodeEnv: string,
  value: string | undefined,
  allowExactLocalSyntheticService: boolean,
  requirePrivateSyntheticTesterService: boolean
): void {
  try {
    const url = new URL(value ?? "");
    const isExactDevelopmentLoopback =
      (nodeEnv === "development" || nodeEnv === "test") &&
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    const isExactLocalSyntheticService =
      nodeEnv === "staging" &&
      allowExactLocalSyntheticService &&
      url.protocol === "http:" &&
      url.hostname === "caseproof-synthetic-staging-ai-proxy" &&
      url.port === "8787";
    const isPrivateSyntheticTesterService =
      nodeEnv === "production" &&
      requirePrivateSyntheticTesterService &&
      url.protocol === "http:" &&
      url.hostname === "caseproof-synthetic-tester-vision-proxy" &&
      url.port === "8787";
    const allowedProtocol = requirePrivateSyntheticTesterService
      ? isPrivateSyntheticTesterService
      : url.protocol === "https:" || isExactDevelopmentLoopback || isExactLocalSyntheticService;
    const valid =
      allowedProtocol &&
      url.username === "" &&
      url.password === "" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === "";
    if (!valid) throw new Error();
  } catch {
    throw new Error(
      "AI_PROXY_URL must be an HTTPS origin without credentials, query, or fragment; development and test may use exact loopback HTTP, exact-local synthetic staging may use only its fixed internal proxy service, and the synthetic tester host must use its dedicated Render private proxy."
    );
  }
}

function caseProofSyntheticVisionProxyUrl(
  value: string | undefined,
  caseProofSyntheticTesterHostEnabled: boolean
): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (
    caseProofSyntheticTesterHostEnabled &&
    trimmed === "caseproof-synthetic-tester-vision-proxy:8787"
  ) {
    return `http://${trimmed}`;
  }
  return trimmed;
}

const improvementAnalysisDatasetApprovalsName = "IMPROVEMENT_ANALYSIS_DATASET_APPROVALS";
const lowercaseCanonicalUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/**
 * Strict parser: "<lowercase account UUID>:behavior_only_improvement_events.v1[,...]". Unset or
 * blank means no approvals. Any malformed entry, unknown policy, or repeated account is a boot error
 * (the value itself is never echoed).
 */
function improvementAnalysisDatasetApprovalsEnv(
  value: string | undefined
): readonly ImprovementAnalysisDatasetApproval[] {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return Object.freeze([]);
  const seenAccounts = new Set<string>();
  const approvals = trimmed.split(",").map((rawEntry) => {
    const parts = rawEntry.trim().split(":");
    if (parts.length !== 2 || !lowercaseCanonicalUuidPattern.test(parts[0])) {
      throw new Error(
        `${improvementAnalysisDatasetApprovalsName} entries must be <lowercase account UUID>:<dataset policy>, separated by commas.`
      );
    }
    const [accountId, datasetPolicy] = parts;
    if (datasetPolicy !== improvementAnalysisBehaviorOnlyDatasetPolicy) {
      throw new Error(
        `${improvementAnalysisDatasetApprovalsName} names an unknown dataset policy; the only known policy is ${improvementAnalysisBehaviorOnlyDatasetPolicy}.`
      );
    }
    if (seenAccounts.has(accountId)) {
      throw new Error(`${improvementAnalysisDatasetApprovalsName} lists the same account more than once.`);
    }
    seenAccounts.add(accountId);
    return Object.freeze({ accountId, datasetPolicy: improvementAnalysisBehaviorOnlyDatasetPolicy });
  });
  return Object.freeze(approvals);
}

function intEnv(value: string | undefined, defaultValue: number): number {
  if (value === undefined || value === "") {
    return defaultValue;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function strictIsoTimestampEnv(name: string, value: string | undefined): number | undefined {
  const candidate = value?.trim();
  if (!candidate) return undefined;
  const parsed = Date.parse(candidate);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== candidate) {
    throw new Error(`${name} must be an exact ISO-8601 UTC timestamp.`);
  }
  return parsed;
}

function caseProofSyntheticStagingProfileEnv(
  value: string | undefined
): CaseProofSyntheticStagingProfile {
  const candidate = value?.trim() || "exact_local";
  if (candidate === "exact_local" || candidate === "hosted_synthetic") {
    return candidate;
  }
  throw new Error(
    "CASEPROOF_SYNTHETIC_STAGING_PROFILE must be either exact_local or hosted_synthetic."
  );
}

const syntheticStagingIdentity = {
  databaseHost: "caseproof-synthetic-staging-postgres",
  databaseName: "caseproof_synthetic_staging",
  databaseUser: "caseproof_synthetic_staging",
  oidcIssuer: "http://localhost:8789/synthetic-oidc",
  oidcJwksUrl: "http://caseproof-synthetic-staging-backend:8789/synthetic-oidc/jwks",
  oidcAudience: "ccm-caseproof-synthetic-staging-api",
  oidcClientId: "ccm-caseproof-synthetic-staging-web",
  oidcRedirectUri: "http://localhost:5174/auth/callback",
  corsOrigin: "http://localhost:5174"
} as const;

const knownProductionHostnames = [
  "api.cliniccasemanager.app",
  "www.cliniccasemanager.app",
  "cliniccasemanager.app",
  "clinic-case-manager-sync-backend.onrender.com",
  "clinic-case-manager-sync-backend-prod.onrender.com",
  "clinic-case-manager-sync-backend-prod-rehearsal.onrender.com",
  "clinic-case-manager-sync-backend-phi.onrender.com",
  "clinic-case-manager-web-prod-rehearsal.onrender.com",
  "clinic-case-manager-web-phi-production.onrender.com"
] as const;

function isKnownProductionHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.$/u, "");
  return knownProductionHostnames.some(
    (knownHostname) =>
      normalized === knownHostname || normalized.endsWith(`.${knownHostname}`)
  );
}

function hasProductionLookingHostLabel(hostname: string): boolean {
  return hostname.toLowerCase().split(".").some((label) => /(^|-)(prod|production|phi)(-|$)/.test(label));
}

function hasSyntheticStagingHostLabels(hostname: string): boolean {
  const labels = hostname.toLowerCase().split(/[.-]/);
  return labels.includes("synthetic") && labels.includes("staging");
}

function isLoopbackOrLocalHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local")
  ) {
    return true;
  }
  if (
    /^127\./.test(normalized) ||
    /^10\./.test(normalized) ||
    /^192\.168\./.test(normalized) ||
    /^169\.254\./.test(normalized) ||
    /^(fc|fd|fe80):/.test(normalized)
  ) {
    return true;
  }
  const private172 = normalized.match(/^172\.(\d{1,3})\./);
  return Boolean(private172 && Number(private172[1]) >= 16 && Number(private172[1]) <= 31);
}

function isSafeHostedSyntheticHostname(hostname: string): boolean {
  return (
    hostname !== "" &&
    !hasProductionLookingHostLabel(hostname) &&
    !isKnownProductionHostname(hostname)
  );
}

function requireIsolatedSyntheticStagingDatabase(databaseUrl: string | undefined): void {
  try {
    const url = new URL(databaseUrl ?? "");
    const isolated =
      url.protocol === "postgresql:" &&
      url.hostname === syntheticStagingIdentity.databaseHost &&
      url.port === "5432" &&
      url.username === syntheticStagingIdentity.databaseUser &&
      url.password === "" &&
      url.pathname === `/${syntheticStagingIdentity.databaseName}` &&
      url.search === "" &&
      url.hash === "";
    if (!isolated) {
      throw new Error();
    }
  } catch {
    throw new Error(
      "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires the isolated caseproof_synthetic_staging database service."
    );
  }
}

function requireLocalSyntheticStagingIdentity(input: {
  corsOrigin: string;
  oidcIssuer?: string;
  oidcAudience?: string;
  oidcJwksUrl?: string;
  syntheticOidcClientId: string;
  syntheticOidcRedirectUri?: string;
}): void {
  const matches =
    input.corsOrigin === syntheticStagingIdentity.corsOrigin &&
    input.oidcIssuer === syntheticStagingIdentity.oidcIssuer &&
    input.oidcAudience === syntheticStagingIdentity.oidcAudience &&
    input.oidcJwksUrl === syntheticStagingIdentity.oidcJwksUrl &&
    input.syntheticOidcClientId === syntheticStagingIdentity.oidcClientId &&
    input.syntheticOidcRedirectUri === syntheticStagingIdentity.oidcRedirectUri;
  if (!matches) {
    throw new Error(
      "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires the isolated localhost synthetic OIDC and web identity."
    );
  }
}

function requireHostedSyntheticStagingDatabase(databaseUrl: string | undefined): void {
  try {
    const url = new URL(databaseUrl ?? "");
    const isolated =
      (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
      isSafeHostedSyntheticHostname(url.hostname) &&
      url.username === syntheticStagingIdentity.databaseUser &&
      url.password !== "" &&
      url.pathname === `/${syntheticStagingIdentity.databaseName}` &&
      url.search === "" &&
      url.hash === "";
    if (!isolated) {
      throw new Error();
    }
  } catch {
    throw new Error(
      "CASEPROOF_SYNTHETIC_STAGING_PROFILE=hosted_synthetic requires an isolated hosted synthetic staging database."
    );
  }
}

function hostedOrigin(value: string | undefined): URL | undefined {
  try {
    const url = new URL(value ?? "");
    const isOrigin =
      url.protocol === "https:" &&
      url.username === "" &&
      url.password === "" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === "" &&
      isSafeHostedSyntheticHostname(url.hostname) &&
      !isLoopbackOrLocalHostname(url.hostname) &&
      hasSyntheticStagingHostLabels(url.hostname);
    return isOrigin ? url : undefined;
  } catch {
    return undefined;
  }
}

function requireHostedSyntheticStagingIdentity(input: {
  corsOrigin: string;
  oidcIssuer?: string;
  oidcAudience?: string;
  oidcJwksUrl?: string;
  oidcUserIdClaim: string;
  oidcEmailClaim: string;
  oidcRoleClaim: string;
  oidcMfaClaim?: string;
  oidcRequiredMfaValue?: string;
  syntheticOidcIdpEnabled: boolean;
  syntheticOidcClientConfigured: boolean;
  syntheticOidcRedirectUri?: string;
}): void {
  const webOrigin = hostedOrigin(input.corsOrigin);
  const externalOidcUrl = (value: string | undefined) => {
    try {
      const url = new URL(value ?? "");
      return url.protocol === "https:" &&
        url.username === "" &&
        url.password === "" &&
        url.search === "" &&
        url.hash === "" &&
        !isLoopbackOrLocalHostname(url.hostname) &&
        isSafeHostedSyntheticHostname(url.hostname) &&
        !url.pathname.toLowerCase().includes("/synthetic-oidc")
        ? url
        : undefined;
    } catch {
      return undefined;
    }
  };
  const issuerUrl = externalOidcUrl(input.oidcIssuer);
  const jwksUrl = externalOidcUrl(input.oidcJwksUrl);
  const matches =
    webOrigin !== undefined &&
    issuerUrl !== undefined &&
    jwksUrl !== undefined &&
    issuerUrl.origin === jwksUrl.origin &&
    issuerUrl.origin !== webOrigin.origin &&
    input.corsOrigin === webOrigin.origin &&
    input.oidcAudience === syntheticStagingIdentity.oidcAudience &&
    input.oidcUserIdClaim === "sub" &&
    input.oidcEmailClaim === "email" &&
    input.oidcRoleClaim === "ccm_role" &&
    input.oidcMfaClaim === "amr" &&
    input.oidcRequiredMfaValue === "mfa" &&
    input.syntheticOidcIdpEnabled === false &&
    input.syntheticOidcClientConfigured === false &&
    input.syntheticOidcRedirectUri === undefined;
  if (!matches) {
    throw new Error(
      "CASEPROOF_SYNTHETIC_STAGING_PROFILE=hosted_synthetic requires external authenticated OIDC with exact role/MFA claims and no synthetic IdP."
    );
  }
}

function supportDrillAllowed(env: NodeJS.ProcessEnv, nodeEnv: string, corsOrigin: string): boolean {
  if (Object.entries(env).some(([name, value]) => /^PHI_/i.test(name) && value?.trim())) return false;

  const renderHost = env.RENDER_EXTERNAL_HOSTNAME?.trim() ?? "";
  const renderService = env.RENDER_SERVICE_NAME?.trim() ?? "";
  try {
    const database = new URL(env.DATABASE_URL ?? "");
    const origins = corsOrigin.split(",").map((origin) => new URL(origin.trim()).hostname);
    // The synthetic staging guards also require an exact synthetic DB identity and no query overrides.
    if (database.search || database.hash ||
        ![renderHost, renderService, ...origins].every((host) =>
          !host || isSafeHostedSyntheticHostname(host)
        ) ||
        (renderService && isKnownProductionHostname(renderService + ".onrender.com"))) return false;

    if (nodeEnv !== "production" && boolEnv(env.CASEPROOF_SYNTHETIC_STAGING_ENABLED, false)) return true;

    // Match the production-mode CI log exercise's disposable loopback target.
    return env.CI === "true" && !renderHost && !renderService &&
      corsOrigin === "https://clinic-ci.invalid" &&
      (database.protocol === "postgresql:" || database.protocol === "postgres:") &&
      database.hostname === "127.0.0.1" &&
      database.username === "synthetic_bootstrap" && !database.password &&
      database.pathname === "/ccm_clinic_ci";
  } catch {
    return false;
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (env.NODE_ENV || "development").trim().toLowerCase();
  const buildCommit = (env.RENDER_GIT_COMMIT || env.BUILD_COMMIT)?.trim() || undefined;
  if (buildCommit && !/^[0-9a-f]{40}$/u.test(buildCommit)) {
    throw new Error("RENDER_GIT_COMMIT or BUILD_COMMIT must be an exact lowercase 40-character Git SHA.");
  }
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
  const oidcDisplayNameClaim = env.OIDC_DISPLAY_NAME_CLAIM?.trim() || "name";
  const oidcRoleClaim = (env.OIDC_ROLE_CLAIM || "ccm_role").trim();
  const oidcMfaClaim = env.OIDC_MFA_CLAIM?.trim() || undefined;
  const oidcRequiredMfaValue = env.OIDC_REQUIRED_MFA_VALUE?.trim() || undefined;
  const oidcAuthDiagnosticsEnabled = boolEnv(env.OIDC_AUTH_DIAGNOSTICS_ENABLED, false);
  const corsOrigin = env.CORS_ORIGIN || "http://localhost:5173";
  const supportFailureDrillEnabled = boolEnv(env.SUPPORT_FAILURE_DRILL_ENABLED?.trim(), false);
  if (supportFailureDrillEnabled && !supportDrillAllowed(env, nodeEnv, corsOrigin)) {
    throw new OperationalFailure("support_drill_forbidden");
  }
  // A blank value means unset (false), like every other boolean flag; unknown words fail closed.
  const writePauseFlag = env.WRITES_PAUSED?.trim().toLowerCase() || "false";
  if (!["true", "false", "1", "0"].includes(writePauseFlag)) {
    throw new OperationalFailure("writes_pause_invalid");
  }
  const writesPaused = writePauseFlag === "true" || writePauseFlag === "1";
  const devicePushFlag = env.DEVICE_RECORD_PUSH_ADVERTISED?.trim().toLowerCase() || "false";
  if (!["true", "false", "1", "0"].includes(devicePushFlag)) {
    throw new Error("DEVICE_RECORD_PUSH_ADVERTISED must be true, false, 1 or 0.");
  }
  const deviceRecordPushAdvertised = devicePushFlag === "true" || devicePushFlag === "1";
  // Build 677 and earlier reconcile doctor contacts from /v1/doctor-contacts with no marker check, and can
  // remove or replace recovered phone contacts. Production 7ce4d0bd has no such route, so keep it 404 unless
  // contact reconciliation is explicitly approved.
  const contactFeedFlag = env.DOCTOR_CONTACT_AUTHORITY_FEED_ENABLED?.trim().toLowerCase() || "false";
  if (!["true", "false", "1", "0"].includes(contactFeedFlag)) {
    throw new Error("DOCTOR_CONTACT_AUTHORITY_FEED_ENABLED must be true, false, 1 or 0.");
  }
  const doctorContactAuthorityFeedEnabled = contactFeedFlag === "true" || contactFeedFlag === "1";
  const minBuildSetting = env.IPHONE_MIN_WRITE_BUILD?.trim();
  const iphoneMinWriteBuild = parseIPhoneBuild(minBuildSetting);
  if (minBuildSetting && iphoneMinWriteBuild === undefined) {
    throw new Error("IPHONE_MIN_WRITE_BUILD must be a positive safe integer.");
  }
  const iphoneFrozenActorIds = frozenActorIds(env.IPHONE_FROZEN_ACTOR_IDS);
  const runMigrationsOnStart = boolEnv(env.RUN_MIGRATIONS_ON_START, false);
  const seedSyntheticData = boolEnv(env.SEED_SYNTHETIC_DATA, false);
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
  const clinicSettingsSyncFlag = env.CLINIC_SETTINGS_SYNC_ENABLED?.trim().toLowerCase() || "false";
  if (!["true", "false", "1", "0"].includes(clinicSettingsSyncFlag)) {
    throw new Error("CLINIC_SETTINGS_SYNC_ENABLED must be true, false, 1, or 0.");
  }
  const clinicSettingsSyncEnabled = clinicSettingsSyncFlag === "true" || clinicSettingsSyncFlag === "1";
  const backendExportEnabled = boolEnv(env.BACKEND_EXPORT_ENABLED, false);
  const doctorContactSyncEnabled = boolEnv(env.DOCTOR_CONTACT_SYNC_ENABLED, false);
  const pendingReviewSyncEnabled = boolEnv(env.PENDING_REVIEW_SYNC_ENABLED, false);
  const patientSyncEnabled = boolEnv(env.PATIENT_SYNC_ENABLED, false);
  const taskItemSyncEnabled = boolEnv(env.TASK_ITEM_SYNC_ENABLED, false);
  const operationalAssetSyncEnabled = boolEnv(env.OPERATIONAL_ASSET_SYNC_ENABLED, false);
  const improvementSystemEnabled = boolEnv(env.IMPROVEMENT_SYSTEM_ENABLED, false);
  const improvementHashSecret = env.IMPROVEMENT_HASH_SECRET?.trim() || undefined;
  if (improvementSystemEnabled && (!improvementHashSecret || improvementHashSecret.length < 32)) {
    throw new Error("IMPROVEMENT_HASH_SECRET must contain at least 32 characters when IMPROVEMENT_SYSTEM_ENABLED=true.");
  }
  const improvementAnalysisDatasetApprovals = improvementAnalysisDatasetApprovalsEnv(
    env.IMPROVEMENT_ANALYSIS_DATASET_APPROVALS
  );
  const caseProofAccountsEnabled = boolEnv(env.CASEPROOF_ACCOUNTS_ENABLED, false);
  const caseProofLabDirectoryEnabled = boolEnv(env.CASEPROOF_LAB_DIRECTORY_ENABLED, false);
  const caseProofExternalExchangeEnabled = boolEnv(env.CASEPROOF_EXTERNAL_EXCHANGE_ENABLED, false);
  const caseProofPacketReadinessEnabled = boolEnv(
    env.CASEPROOF_PACKET_READINESS_ENABLED,
    false
  );
  const caseProofSyntheticTrialWorkspaceEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED,
    false
  );
  const caseProofSyntheticCaseSummariesEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED,
    false
  );
  const caseProofSyntheticTrialReviewProgressEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED,
    false
  );
  const caseProofSyntheticTrialMissingInformationResolutionEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED,
    false
  );
  const caseProofSyntheticTrialProductionHoldChoiceEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED,
    false
  );
  const caseProofSyntheticTrialHandoffRehearsalEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED,
    false
  );
  const caseProofSyntheticStagingEnabled = boolEnv(env.CASEPROOF_SYNTHETIC_STAGING_ENABLED, false);
  const caseProofSyntheticStagingProfile = caseProofSyntheticStagingProfileEnv(
    env.CASEPROOF_SYNTHETIC_STAGING_PROFILE
  );
  const caseProofHostedHumanTrialEnabled = boolEnv(
    env.CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED,
    false
  );
  const caseProofHostedHumanTrialWindowExpiresAt = strictIsoTimestampEnv(
    "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT",
    env.CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT
  );
  const caseProofSyntheticVisionDemoEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED,
    false
  );
  const caseProofSyntheticTesterHostEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED,
    false
  );
  const caseProofSyntheticTesterEnabled = boolEnv(
    env.CASEPROOF_SYNTHETIC_TESTER_ENABLED,
    false
  );
  const caseProofSyntheticTesterExpectedClientId =
    env.CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID?.trim() || undefined;
  const caseProofSyntheticTesterExpectedSubjectSha256 =
    env.CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256?.trim() || undefined;
  const caseProofSyntheticTesterExpectedEmailSha256 =
    env.CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256?.trim() || undefined;
  const caseProofSyntheticTesterAssetAcceptanceSigningKey =
    env.CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY?.trim() || undefined;
  const caseProofSyntheticTesterAssetAcceptanceManifestSha256 =
    env.CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256?.trim() || undefined;
  const caseProofSyntheticTesterAssetAcceptanceReceiptSha256 =
    env.CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256?.trim() || undefined;
  const caseProofSyntheticTesterAssetAcceptanceEvidenceJson =
    env.CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON?.trim() || undefined;
  if (caseProofSyntheticTesterAssetAcceptanceEvidenceJson) {
    let evidence: unknown;
    try {
      evidence = JSON.parse(caseProofSyntheticTesterAssetAcceptanceEvidenceJson);
    } catch {
      throw new Error("CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON must contain valid JSON.");
    }
    if (
      caseProofSyntheticTesterAssetAcceptanceEvidenceJson.length > 4096 ||
      !evidence ||
      typeof evidence !== "object" ||
      Array.isArray(evidence)
    ) {
      throw new Error("CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON must contain one bounded JSON object.");
    }
  }
  const aiExtractEnabled = boolEnv(env.AI_EXTRACT_ENABLED, false);
  const aiProxyUrl = caseProofSyntheticVisionProxyUrl(
    env.AI_PROXY_URL,
    caseProofSyntheticTesterHostEnabled
  );
  const aiProxyBearerToken = env.AI_PROXY_BEARER_TOKEN?.trim() || undefined;
  const caseProofSyntheticVisionProxyBearerToken =
    env.CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN?.trim() || undefined;

  if (caseProofSyntheticVisionDemoEnabled && (!aiProxyUrl || !caseProofSyntheticVisionProxyBearerToken)) {
    throw new Error(
      "CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED requires AI_PROXY_URL and a non-empty CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN."
    );
  }
  if (caseProofSyntheticVisionDemoEnabled) {
    requireCaseProofSyntheticVisionProxyUrl(
      nodeEnv,
      aiProxyUrl,
      caseProofSyntheticStagingEnabled && caseProofSyntheticStagingProfile === "exact_local",
      caseProofSyntheticTesterHostEnabled
    );
    if (nodeEnv === "production" && (devAuthEnabled || authMode !== "oidc")) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED in production requires DEV_AUTH_ENABLED=false and AUTH_MODE=oidc."
      );
    }
  }
  if (caseProofSyntheticTesterEnabled && !caseProofSyntheticTesterHostEnabled) {
    throw new Error(
      "CASEPROOF_SYNTHETIC_TESTER_ENABLED requires CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED=true."
    );
  }
  if (
    caseProofSyntheticTesterHostEnabled &&
    (nodeEnv !== "production" || devAuthEnabled || authMode !== "oidc" || syntheticOidcIdpEnabled)
  ) {
    throw new Error(
      "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED requires NODE_ENV=production and provider-managed OIDC with DEV_AUTH_ENABLED=false and SYNTHETIC_OIDC_IDP_ENABLED=false."
    );
  }
  if (caseProofSyntheticTesterHostEnabled) {
    if (
      !caseProofSyntheticTesterExpectedClientId ||
      !/^[A-Za-z0-9._~:@/+\-=]{3,200}$/u.test(caseProofSyntheticTesterExpectedClientId) ||
      !/^[a-f0-9]{64}$/u.test(caseProofSyntheticTesterExpectedSubjectSha256 ?? "") ||
      !/^[a-f0-9]{64}$/u.test(caseProofSyntheticTesterExpectedEmailSha256 ?? "")
    ) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED requires one exact approved OIDC client plus SHA-256 commitments for one tester subject and email."
      );
    }
    if (
      oidcUserIdClaim !== "sub" ||
      oidcEmailClaim !== "email" ||
      oidcRoleClaim !== "ccm_role" ||
      oidcMfaClaim !== "amr" ||
      oidcRequiredMfaValue !== "mfa" ||
      oidcAudience !== caseProofSyntheticTesterAudience ||
      !oidcIssuer ||
      !oidcJwksUrl
    ) {
      throw new Error(
        `CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED requires OIDC_AUDIENCE=${caseProofSyntheticTesterAudience} and exact sub, email, ccm_role, and amr=mfa OIDC bindings.`
      );
    }
    if (new URL(oidcIssuer).origin !== new URL(oidcJwksUrl).origin) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED requires OIDC issuer and JWKS URLs on the same reviewed origin."
      );
    }
    if (databaseUrl) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED requires DATABASE_URL to remain unset."
      );
    }
    const forbiddenTesterFeatures = [
      ["RUN_MIGRATIONS_ON_START", runMigrationsOnStart],
      ["SEED_SYNTHETIC_DATA", seedSyntheticData],
      ["IPHONE_BACKUP_IMPORT_ENABLED", iphoneBackupImportEnabled],
      ["IPHONE_IMPORT_SESSION_ENABLED", iphoneImportSessionEnabled],
      ["IPHONE_BIDIRECTIONAL_SYNC_ENABLED", iphoneBidirectionalSyncEnabled],
      ["LAB_WORKLOG_SYNC_ENABLED", labWorkLogSyncEnabled],
      ["LAB_WORKLOG_IMPORT_ENABLED", labWorkLogImportEnabled],
      ["LAB_WORKLOG_IMPORT_SESSION_ENABLED", labWorkLogImportSessionEnabled],
      ["EXECUTIVE_REPORT_API_ENABLED", executiveReportApiEnabled],
      ["CLINIC_SETTINGS_SYNC_ENABLED", clinicSettingsSyncEnabled],
      ["BACKEND_EXPORT_ENABLED", backendExportEnabled],
      ["DOCTOR_CONTACT_SYNC_ENABLED", doctorContactSyncEnabled],
      ["PENDING_REVIEW_SYNC_ENABLED", pendingReviewSyncEnabled],
      ["PATIENT_SYNC_ENABLED", patientSyncEnabled],
      ["TASK_ITEM_SYNC_ENABLED", taskItemSyncEnabled],
      ["OPERATIONAL_ASSET_SYNC_ENABLED", operationalAssetSyncEnabled],
      ["IMPROVEMENT_SYSTEM_ENABLED", improvementSystemEnabled],
      ["CASEPROOF_ACCOUNTS_ENABLED", caseProofAccountsEnabled],
      ["CASEPROOF_LAB_DIRECTORY_ENABLED", caseProofLabDirectoryEnabled],
      ["CASEPROOF_EXTERNAL_EXCHANGE_ENABLED", caseProofExternalExchangeEnabled],
      ["CASEPROOF_PACKET_READINESS_ENABLED", caseProofPacketReadinessEnabled],
      ["CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED", caseProofSyntheticTrialWorkspaceEnabled],
      ["CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED", caseProofSyntheticCaseSummariesEnabled],
      [
        "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED",
        caseProofSyntheticTrialReviewProgressEnabled
      ],
      [
        "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED",
        caseProofSyntheticTrialMissingInformationResolutionEnabled
      ],
      [
        "CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED",
        caseProofSyntheticTrialProductionHoldChoiceEnabled
      ],
      [
        "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED",
        caseProofSyntheticTrialHandoffRehearsalEnabled
      ],
      ["CASEPROOF_SYNTHETIC_STAGING_ENABLED", caseProofSyntheticStagingEnabled],
      ["CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED", caseProofHostedHumanTrialEnabled],
      ["AI_EXTRACT_ENABLED", aiExtractEnabled]
    ].flatMap(([name, enabled]) => (enabled ? [name] : []));
    if (forbiddenTesterFeatures.length > 0) {
      throw new Error(
        `CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED requires all non-vision runtime features to remain false: ${forbiddenTesterFeatures.join(
          ", "
        )}.`
      );
    }
    if (caseProofSyntheticTesterEnabled !== caseProofSyntheticVisionDemoEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED requires tester and vision activation flags to be both false or both true."
      );
    }
  }
  if (caseProofSyntheticTesterEnabled) {
    if (
      !caseProofSyntheticVisionProxyBearerToken ||
      caseProofSyntheticVisionProxyBearerToken.length < 32 ||
      caseProofSyntheticVisionProxyBearerToken === aiProxyBearerToken
    ) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TESTER_ENABLED requires a dedicated synthetic-vision proxy bearer token with at least 32 characters."
      );
    }
    if (
      !caseProofSyntheticTesterAssetAcceptanceSigningKey ||
      caseProofSyntheticTesterAssetAcceptanceSigningKey.length < 32
    ) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TESTER_ENABLED requires an asset-acceptance signing key with at least 32 characters."
      );
    }
    if (
      !/^[a-f0-9]{64}$/u.test(
        caseProofSyntheticTesterAssetAcceptanceManifestSha256 ?? ""
      ) ||
      !/^[a-f0-9]{64}$/u.test(
        caseProofSyntheticTesterAssetAcceptanceReceiptSha256 ?? ""
      ) ||
      !caseProofSyntheticTesterAssetAcceptanceEvidenceJson
    ) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TESTER_ENABLED requires the exact accepted synthetic asset manifest, receipt SHA-256, and bounded receipt evidence JSON."
      );
    }
  } else if (
    caseProofSyntheticTesterAssetAcceptanceManifestSha256 ||
    caseProofSyntheticTesterAssetAcceptanceReceiptSha256 ||
    caseProofSyntheticTesterAssetAcceptanceEvidenceJson
  ) {
    throw new Error(
      "Synthetic tester asset-acceptance evidence must remain unset while CASEPROOF_SYNTHETIC_TESTER_ENABLED=false."
    );
  }

  if (caseProofSyntheticStagingEnabled && nodeEnv === "production") {
    throw new Error("CASEPROOF_SYNTHETIC_STAGING_ENABLED must be false in production.");
  }

  if (
    caseProofSyntheticStagingProfile === "hosted_synthetic" &&
    !caseProofSyntheticStagingEnabled
  ) {
    throw new Error(
      "CASEPROOF_SYNTHETIC_STAGING_PROFILE=hosted_synthetic requires CASEPROOF_SYNTHETIC_STAGING_ENABLED=true."
    );
  }

  if (
    caseProofHostedHumanTrialEnabled &&
    (!caseProofSyntheticStagingEnabled || caseProofSyntheticStagingProfile !== "hosted_synthetic")
  ) {
    throw new Error(
      "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED requires the approved hosted synthetic-staging profile."
    );
  }
  if (caseProofHostedHumanTrialEnabled && caseProofHostedHumanTrialWindowExpiresAt === undefined) {
    throw new Error(
      "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT is required when the hosted human-trial gate is enabled."
    );
  }
  if (
    caseProofHostedHumanTrialWindowExpiresAt !== undefined &&
    !caseProofHostedHumanTrialEnabled
  ) {
    throw new Error(
      "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT requires CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=true."
    );
  }
  if (
    caseProofHostedHumanTrialWindowExpiresAt !== undefined &&
    caseProofHostedHumanTrialWindowExpiresAt > Date.now() + 2 * 60 * 60 * 1000
  ) {
    throw new Error(
      "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT must be no more than two hours in the future."
    );
  }

  if (caseProofSyntheticStagingEnabled) {
    if (env.NODE_ENV !== "staging") {
      throw new Error("CASEPROOF_SYNTHETIC_STAGING_ENABLED requires NODE_ENV=staging.");
    }
    if (devAuthEnabled) {
      throw new Error("CASEPROOF_SYNTHETIC_STAGING_ENABLED requires DEV_AUTH_ENABLED=false.");
    }
    if (authMode !== "oidc") {
      throw new Error("CASEPROOF_SYNTHETIC_STAGING_ENABLED requires AUTH_MODE=oidc.");
    }
    if (!oidcMfaClaim || !oidcRequiredMfaValue) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires OIDC_MFA_CLAIM and OIDC_REQUIRED_MFA_VALUE."
      );
    }
    if (!caseProofAccountsEnabled) {
      throw new Error("CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_ACCOUNTS_ENABLED=true.");
    }
    if (!caseProofSyntheticTrialWorkspaceEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED=true."
      );
    }
    if (!caseProofSyntheticCaseSummariesEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED=true."
      );
    }
    if (!caseProofSyntheticTrialReviewProgressEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED=true."
      );
    }
    if (!caseProofSyntheticTrialMissingInformationResolutionEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED=true."
      );
    }
    if (!caseProofSyntheticTrialProductionHoldChoiceEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED=true."
      );
    }
    if (!caseProofSyntheticTrialHandoffRehearsalEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED=true."
      );
    }
    if (!caseProofLabDirectoryEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_LAB_DIRECTORY_ENABLED=true."
      );
    }
    if (!seedSyntheticData) {
      throw new Error("CASEPROOF_SYNTHETIC_STAGING_ENABLED requires SEED_SYNTHETIC_DATA=true.");
    }
    if (caseProofSyntheticStagingProfile === "hosted_synthetic") {
      if (syntheticOidcIdpEnabled) {
        throw new Error(
          "CASEPROOF_SYNTHETIC_STAGING_PROFILE=hosted_synthetic requires SYNTHETIC_OIDC_IDP_ENABLED=false."
        );
      }
      if (!boolEnv(env.CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED, false)) {
        throw new Error(
          "CASEPROOF_SYNTHETIC_STAGING_PROFILE=hosted_synthetic requires CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED=true."
        );
      }
      if (!boolEnv(env.CASEPROOF_SYNTHETIC_STAGING_DATABASE_ISOLATION_CONFIRMED, false)) {
        throw new Error(
          "CASEPROOF_SYNTHETIC_STAGING_PROFILE=hosted_synthetic requires CASEPROOF_SYNTHETIC_STAGING_DATABASE_ISOLATION_CONFIRMED=true."
        );
      }
      requireHostedSyntheticStagingDatabase(databaseUrl);
      requireHostedSyntheticStagingIdentity({
        corsOrigin,
        oidcIssuer,
        oidcAudience,
        oidcJwksUrl,
        oidcUserIdClaim,
        oidcEmailClaim,
        oidcRoleClaim,
        oidcMfaClaim,
        oidcRequiredMfaValue,
        syntheticOidcIdpEnabled,
        syntheticOidcClientConfigured: Boolean(env.SYNTHETIC_OIDC_CLIENT_ID?.trim()),
        syntheticOidcRedirectUri
      });
    } else {
      if (!syntheticOidcIdpEnabled) {
        throw new Error(
          "CASEPROOF_SYNTHETIC_STAGING_PROFILE=exact_local requires SYNTHETIC_OIDC_IDP_ENABLED=true."
        );
      }
      requireIsolatedSyntheticStagingDatabase(databaseUrl);
      requireLocalSyntheticStagingIdentity({
        corsOrigin,
        oidcIssuer,
        oidcAudience,
        oidcJwksUrl,
        syntheticOidcClientId,
        syntheticOidcRedirectUri
      });
    }

    const enabledRiskyRuntimeFeatures = [
      ["IPHONE_BACKUP_IMPORT_ENABLED", iphoneBackupImportEnabled],
      ["IPHONE_IMPORT_SESSION_ENABLED", iphoneImportSessionEnabled],
      ["IPHONE_BIDIRECTIONAL_SYNC_ENABLED", iphoneBidirectionalSyncEnabled],
      ["LAB_WORKLOG_SYNC_ENABLED", labWorkLogSyncEnabled],
      ["LAB_WORKLOG_IMPORT_ENABLED", labWorkLogImportEnabled],
      ["LAB_WORKLOG_IMPORT_SESSION_ENABLED", labWorkLogImportSessionEnabled],
      ["EXECUTIVE_REPORT_API_ENABLED", executiveReportApiEnabled],
      ["CLINIC_SETTINGS_SYNC_ENABLED", clinicSettingsSyncEnabled],
      ["BACKEND_EXPORT_ENABLED", backendExportEnabled],
      ["DOCTOR_CONTACT_SYNC_ENABLED", doctorContactSyncEnabled],
      ["PENDING_REVIEW_SYNC_ENABLED", pendingReviewSyncEnabled],
      ["PATIENT_SYNC_ENABLED", patientSyncEnabled],
      ["TASK_ITEM_SYNC_ENABLED", taskItemSyncEnabled],
      ["OPERATIONAL_ASSET_SYNC_ENABLED", operationalAssetSyncEnabled],
      ["CASEPROOF_EXTERNAL_EXCHANGE_ENABLED", caseProofExternalExchangeEnabled],
      ["AI_EXTRACT_ENABLED", aiExtractEnabled]
    ].flatMap(([name, enabled]) => (enabled ? [name] : []));
    if (enabledRiskyRuntimeFeatures.length > 0) {
      throw new Error(
        `CASEPROOF_SYNTHETIC_STAGING_ENABLED requires risky runtime features to remain false: ${enabledRiskyRuntimeFeatures.join(
          ", "
        )}.`
      );
    }
  }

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

  const syntheticOidcTokenTtlEnv = env.SYNTHETIC_OIDC_TOKEN_TTL_SECONDS?.trim() || undefined;
  let syntheticOidcTokenTtlSeconds: number | undefined;
  if (syntheticOidcTokenTtlEnv !== undefined) {
    if (!syntheticOidcIdpEnabled) {
      throw new Error("SYNTHETIC_OIDC_TOKEN_TTL_SECONDS requires SYNTHETIC_OIDC_IDP_ENABLED=true.");
    }
    syntheticOidcTokenTtlSeconds = Number(syntheticOidcTokenTtlEnv);
    if (!/^\d{2,4}$/u.test(syntheticOidcTokenTtlEnv) ||
        syntheticOidcTokenTtlSeconds < 30 || syntheticOidcTokenTtlSeconds > 3600) {
      throw new Error("SYNTHETIC_OIDC_TOKEN_TTL_SECONDS must be an integer between 30 and 3600.");
    }
  }

  if (syntheticOidcIdpEnabled) {
    if (nodeEnv === "production") {
      throw new Error("SYNTHETIC_OIDC_IDP_ENABLED must be false in production.");
    }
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

  if (caseProofSyntheticCaseSummariesEnabled) {
    if (!caseProofSyntheticTrialWorkspaceEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED requires the synthetic trial workspace runtime gate."
      );
    }
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required when CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED=true.");
    }
    if (nodeEnv === "production") {
      throw new Error("CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED must be false in production.");
    }
  }

  if (caseProofSyntheticTrialReviewProgressEnabled) {
    if (!caseProofSyntheticCaseSummariesEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED requires the synthetic case summaries runtime gate."
      );
    }
    if (!databaseUrl) {
      throw new Error(
        "DATABASE_URL is required when CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED=true."
      );
    }
    if (nodeEnv === "production") {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED must be false in production."
      );
    }
  }

  if (caseProofSyntheticTrialMissingInformationResolutionEnabled) {
    if (!caseProofSyntheticTrialWorkspaceEnabled || !caseProofSyntheticCaseSummariesEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED requires the synthetic trial workspace and case summaries runtime gates."
      );
    }
    if (!caseProofSyntheticTrialReviewProgressEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED requires the synthetic trial review progress runtime gate."
      );
    }
    if (!databaseUrl) {
      throw new Error(
        "DATABASE_URL is required when CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED=true."
      );
    }
    if (nodeEnv === "production") {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED must be false in production."
      );
    }
  }

  if (caseProofSyntheticTrialProductionHoldChoiceEnabled) {
    if (!caseProofSyntheticTrialMissingInformationResolutionEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED requires the synthetic missing-information resolution runtime gate."
      );
    }
    if (!databaseUrl) {
      throw new Error(
        "DATABASE_URL is required when CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED=true."
      );
    }
    if (nodeEnv === "production") {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED must be false in production."
      );
    }
  }

  if (caseProofSyntheticTrialHandoffRehearsalEnabled) {
    if (!caseProofSyntheticTrialWorkspaceEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED requires the synthetic trial workspace runtime gate."
      );
    }
    if (!caseProofSyntheticCaseSummariesEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED requires the synthetic case summaries runtime gate."
      );
    }
    if (!caseProofSyntheticTrialReviewProgressEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED requires the synthetic trial review progress runtime gate."
      );
    }
    if (!caseProofLabDirectoryEnabled) {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED requires the CaseProof lab directory runtime gate."
      );
    }
    if (!databaseUrl) {
      throw new Error(
        "DATABASE_URL is required when CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED=true."
      );
    }
    if (nodeEnv === "production") {
      throw new Error(
        "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED must be false in production."
      );
    }
  }

  if (nodeEnv === "production") {
    if (devAuthEnabled) {
      throw new Error("DEV_AUTH_ENABLED must be false in production.");
    }
    if (!databaseUrl && !caseProofSyntheticTesterHostEnabled) {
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
    if (!corsOrigin || corsOrigin === "*") {
      throw new Error("CORS_ORIGIN must be a specific production origin.");
    }
    if (caseProofSyntheticTesterHostEnabled && !buildCommit) {
      throw new Error("A full build commit is required for the production CaseProof synthetic tester host.");
    }
  }

  return {
    nodeEnv,
    buildCommit,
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
    oidcDisplayNameClaim,
    oidcRoleClaim,
    oidcMfaClaim,
    oidcRequiredMfaValue,
    oidcAuthDiagnosticsEnabled,
    corsOrigin,
    supportFailureDrillEnabled,
    writesPaused,
    deviceRecordPushAdvertised,
    doctorContactAuthorityFeedEnabled,
    iphoneMinWriteBuild,
    iphoneFrozenActorIds,
    logLevel: env.LOG_LEVEL || (nodeEnv === "production" ? "info" : "warn"),
    requestBodyLimitBytes: intEnv(env.REQUEST_BODY_LIMIT_BYTES, 1_048_576),
    rateLimitMax: intEnv(env.RATE_LIMIT_MAX, 300),
    rateLimitWindow: env.RATE_LIMIT_WINDOW || "1 minute",
    runMigrationsOnStart,
    seedSyntheticData,
    syntheticOidcIdpEnabled,
    syntheticOidcClientId,
    syntheticOidcRedirectUri,
    syntheticOidcTokenTtlSeconds,
    iphoneBackupImportEnabled,
    iphoneBackupImportMaxBytes,
    iphoneImportSessionEnabled,
    iphoneImportSessionTtlMinutes,
    iphoneImportSessionCodeBytes,
    bulkArchivePolicy: {
      maxItems: archiveSetting(env.IPHONE_BULK_ARCHIVE_MAX_ITEMS, defaultBulkArchivePolicy.maxItems, 5, 10000, "IPHONE_BULK_ARCHIVE_MAX_ITEMS"),
      windowMinutes: archiveSetting(env.IPHONE_BULK_ARCHIVE_WINDOW_MINUTES, defaultBulkArchivePolicy.windowMinutes, 1, 1440, "IPHONE_BULK_ARCHIVE_WINDOW_MINUTES"),
      percent: archiveSetting(env.IPHONE_BULK_ARCHIVE_PERCENT, defaultBulkArchivePolicy.percent, 1, 100, "IPHONE_BULK_ARCHIVE_PERCENT")
    },
    iphoneBidirectionalSyncEnabled,
    syncPullSettleMs: Math.max(0, intEnv(env.SYNC_PULL_SETTLE_MS, 0)),
    syncFenceLagWarnMs: Math.max(0, intEnv(env.SYNC_FENCE_LAG_WARN_MS, 300_000)),
    iphoneBidirectionalSyncMaxBatch,
    iphoneBidirectionalSyncMaxBytes,
    labWorkLogSyncEnabled,
    labWorkLogImportEnabled,
    labWorkLogImportSessionEnabled,
    labWorkLogSyncMaxBatch,
    labWorkLogSyncMaxBytes,
    labWorkLogImportMaxBytes,
    executiveReportApiEnabled,
    clinicSettingsSyncEnabled,
    backendExportEnabled,
    doctorContactSyncEnabled,
    pendingReviewSyncEnabled,
    patientSyncEnabled,
    taskItemSyncEnabled,
    operationalAssetSyncEnabled,
    improvementSystemEnabled,
    improvementHashSecret,
    improvementAnalysisDatasetApprovals,
    caseProofAccountsEnabled,
    caseProofLabDirectoryEnabled,
    caseProofExternalExchangeEnabled,
    caseProofPacketReadinessEnabled,
    caseProofSyntheticTrialWorkspaceEnabled,
    caseProofSyntheticCaseSummariesEnabled,
    caseProofSyntheticTrialReviewProgressEnabled,
    caseProofSyntheticTrialMissingInformationResolutionEnabled,
    caseProofSyntheticTrialProductionHoldChoiceEnabled,
    caseProofSyntheticTrialHandoffRehearsalEnabled,
    caseProofSyntheticStagingEnabled,
    caseProofSyntheticStagingProfile,
    caseProofHostedHumanTrialEnabled,
    caseProofHostedHumanTrialWindowExpiresAt,
    caseProofSyntheticVisionDemoEnabled,
    caseProofSyntheticTesterHostEnabled,
    caseProofSyntheticTesterEnabled,
    caseProofSyntheticTesterExpectedClientId,
    caseProofSyntheticTesterExpectedSubjectSha256,
    caseProofSyntheticTesterExpectedEmailSha256,
    caseProofSyntheticTesterAssetAcceptanceSigningKey,
    caseProofSyntheticTesterAssetAcceptanceManifestSha256,
    caseProofSyntheticTesterAssetAcceptanceReceiptSha256,
    caseProofSyntheticTesterAssetAcceptanceEvidenceJson,
    aiExtractEnabled,
    aiProxyUrl,
    aiProxyBearerToken,
    caseProofSyntheticVisionProxyBearerToken
  };
}

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    buildCommit: "0000000000000000000000000000000000000000",
    port: 0,
    devAuthEnabled: true,
    authMode: "token",
    syncApiRole: "viewer",
    syncApiActorId: "sync-api-token",
    oidcUserIdClaim: "sub",
    oidcEmailClaim: "email",
    oidcDisplayNameClaim: "name",
    oidcRoleClaim: "ccm_role",
    oidcAuthDiagnosticsEnabled: false,
    corsOrigin: "http://localhost:5173",
    logLevel: "silent",
    supportFailureDrillEnabled: false,
    writesPaused: false,
    deviceRecordPushAdvertised: false,
    doctorContactAuthorityFeedEnabled: false,
    iphoneFrozenActorIds: new Set(),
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
    bulkArchivePolicy: { ...defaultBulkArchivePolicy },
    iphoneBidirectionalSyncEnabled: false,
    syncPullSettleMs: 0,
    syncFenceLagWarnMs: 300_000,
    iphoneBidirectionalSyncMaxBatch: 100,
    iphoneBidirectionalSyncMaxBytes: 1_048_576,
    labWorkLogSyncEnabled: false,
    labWorkLogImportEnabled: false,
    labWorkLogImportSessionEnabled: false,
    labWorkLogSyncMaxBatch: 100,
    labWorkLogSyncMaxBytes: 1_048_576,
    labWorkLogImportMaxBytes: 5_242_880,
    executiveReportApiEnabled: false,
    clinicSettingsSyncEnabled: false,
    backendExportEnabled: false,
    doctorContactSyncEnabled: false,
    pendingReviewSyncEnabled: false,
    patientSyncEnabled: false,
    taskItemSyncEnabled: false,
    operationalAssetSyncEnabled: false,
    improvementSystemEnabled: false,
    improvementHashSecret: undefined,
    improvementAnalysisDatasetApprovals: Object.freeze([]),
    caseProofAccountsEnabled: false,
    caseProofLabDirectoryEnabled: false,
    caseProofExternalExchangeEnabled: false,
    caseProofPacketReadinessEnabled: false,
    caseProofSyntheticTrialWorkspaceEnabled: false,
    caseProofSyntheticCaseSummariesEnabled: false,
    caseProofSyntheticTrialReviewProgressEnabled: false,
    caseProofSyntheticTrialMissingInformationResolutionEnabled: false,
    caseProofSyntheticTrialProductionHoldChoiceEnabled: false,
    caseProofSyntheticTrialHandoffRehearsalEnabled: false,
    caseProofSyntheticStagingEnabled: false,
    caseProofSyntheticStagingProfile: "exact_local",
    caseProofHostedHumanTrialEnabled: false,
    caseProofHostedHumanTrialWindowExpiresAt: undefined,
    caseProofSyntheticVisionDemoEnabled: false,
    caseProofSyntheticTesterHostEnabled: false,
    caseProofSyntheticTesterEnabled: false,
    caseProofSyntheticTesterExpectedClientId: undefined,
    caseProofSyntheticTesterExpectedSubjectSha256: undefined,
    caseProofSyntheticTesterExpectedEmailSha256: undefined,
    caseProofSyntheticTesterAssetAcceptanceSigningKey: undefined,
    caseProofSyntheticTesterAssetAcceptanceManifestSha256: undefined,
    caseProofSyntheticTesterAssetAcceptanceReceiptSha256: undefined,
    caseProofSyntheticTesterAssetAcceptanceEvidenceJson: undefined,
    aiExtractEnabled: false,
    ...overrides
  };
}
