import { roles, type Role } from "./types";

export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl?: string;
  devAuthEnabled: boolean;
  syncApiToken?: string;
  syncApiRole: Role;
  syncApiActorId: string;
  corsOrigin: string;
  logLevel: string;
  requestBodyLimitBytes: number;
  rateLimitMax: number;
  rateLimitWindow: string;
  runMigrationsOnStart: boolean;
  seedSyntheticData: boolean;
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

function intEnv(value: string | undefined, defaultValue: number): number {
  if (value === undefined || value === "") {
    return defaultValue;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV || "development";
  const devAuthEnabled = boolEnv(env.DEV_AUTH_ENABLED, false);
  const databaseUrl = env.DATABASE_URL;
  const syncApiToken = env.SYNC_API_TOKEN;
  const syncApiRole = roleEnv(env.SYNC_API_ROLE, "viewer");
  const syncApiActorId = (env.SYNC_API_ACTOR_ID || "sync-api-token").trim();
  const corsOrigin = env.CORS_ORIGIN || "http://localhost:5173";

  if (nodeEnv === "production") {
    if (devAuthEnabled) {
      throw new Error("DEV_AUTH_ENABLED must be false in production.");
    }
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required in production.");
    }
    if (!syncApiToken || syncApiToken.length < 24) {
      throw new Error("SYNC_API_TOKEN with at least 24 characters is required in production.");
    }
    if (!syncApiActorId) {
      throw new Error("SYNC_API_ACTOR_ID must not be empty in production.");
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
    syncApiToken,
    syncApiRole,
    syncApiActorId,
    corsOrigin,
    logLevel: env.LOG_LEVEL || (nodeEnv === "production" ? "info" : "warn"),
    requestBodyLimitBytes: intEnv(env.REQUEST_BODY_LIMIT_BYTES, 1_048_576),
    rateLimitMax: intEnv(env.RATE_LIMIT_MAX, 300),
    rateLimitWindow: env.RATE_LIMIT_WINDOW || "1 minute",
    runMigrationsOnStart: boolEnv(env.RUN_MIGRATIONS_ON_START, false),
    seedSyntheticData: boolEnv(env.SEED_SYNTHETIC_DATA, false)
  };
}

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    port: 0,
    devAuthEnabled: true,
    syncApiRole: "viewer",
    syncApiActorId: "sync-api-token",
    corsOrigin: "http://localhost:5173",
    logLevel: "silent",
    requestBodyLimitBytes: 1_048_576,
    rateLimitMax: 10_000,
    rateLimitWindow: "1 minute",
    runMigrationsOnStart: false,
    seedSyntheticData: false,
    ...overrides
  };
}
