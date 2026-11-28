import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";

const origin = "https://clinic-observability.invalid";
const buildCommit = "ab".repeat(20);
const patientMarker = "LOGSENTINEL, Z1337";
const credentialMarker = "LOGSENTINEL-CREDENTIAL-1337";
const databaseUrlMarker = ["postgresql://fixture_user", "fixture_password@fixture-host/fixture_db"].join(":");
const stackMarker = "LOGSENTINEL-STACK";
const invalidRequestId = "LOGSENTINEL-INVALID-REQUEST-ID";

function syntheticFailure() {
  const error = new Error(`${patientMarker} ${credentialMarker} ${databaseUrlMarker}`);
  error.stack = stackMarker;
  return error;
}

function captureLogs(store?: MemoryCaseStore) {
  const chunks: string[] = [];
  const app = buildApp({
    config: testConfig({ buildCommit, corsOrigin: origin, logLevel: "info", iphoneBidirectionalSyncEnabled: true }),
    logStream: { write: (chunk) => chunks.push(chunk) },
    store
  });
  return { app, chunks };
}

function failureLines(chunks: string[]) {
  return chunks.map((line) => JSON.parse(line)).filter((line) => line.level >= 40);
}

describe("bounded request observability", () => {
  it("logs a thrown error once with the same request ID the client receives", async () => {
    const { app, chunks } = captureLogs();
    const requestId = randomUUID();
    app.post("/test/failure/:id", async () => {
      throw syntheticFailure();
    });

    try {
      const response = await app.inject({
        method: "POST",
        url: "/test/failure/LOGSENTINEL-PATH?detail=LOGSENTINEL-QUERY",
        headers: {
          origin,
          "x-request-id": requestId,
          authorization: `Bearer ${credentialMarker}`
        },
        payload: { text: patientMarker }
      });

      expect(response.statusCode).toBe(500);
      expect(response.headers["x-request-id"]).toBe(requestId);
      expect(response.headers["access-control-expose-headers"]).toBe("X-Request-Id");
      expect(response.json()).toEqual({
        error: "internal_server_error",
        requestId,
        failureCode: "unexpected_error"
      });
      const failures = failureLines(chunks);
      expect(failures).toHaveLength(1);
      expect(failures[0]).toMatchObject({
        level: 50,
        reqId: requestId,
        buildCommit,
        component: "api",
        operation: "handle_request",
        failureCode: "unexpected_error"
      });
      expect(chunks.join("")).not.toMatch(/logsentinel|postgresql:\/\/|fixture_password|"stack"\s*:/i);
      expect(chunks.some((line) => line.includes("/test/failure/:id"))).toBe(true);
    } finally {
      await app.close();
    }
  });

  it("replaces invalid IDs and allows the header on CORS preflight", async () => {
    const { app, chunks } = captureLogs();
    try {
      const response = await app.inject({ url: "/health", headers: { "x-request-id": invalidRequestId } });
      const preflight = await app.inject({
        method: "OPTIONS",
        url: "/health",
        headers: {
          origin,
          "access-control-request-method": "GET",
          "access-control-request-headers": "x-request-id"
        }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ buildCommit });
      expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(preflight.statusCode).toBe(204);
      expect(preflight.headers["x-request-id"]).toEqual(expect.any(String));
      expect(preflight.headers["x-request-id"]).not.toBe(response.headers["x-request-id"]);
      expect(preflight.headers["access-control-allow-headers"]).toContain("X-Request-Id");
      expect(chunks.join("")).not.toContain(invalidRequestId);
    } finally {
      await app.close();
    }
  });

  it("correlates the framework response when shutdown rejects a request", async () => {
    const { app, chunks } = captureLogs();
    let signalClosing!: () => void;
    let resumeClosing!: () => void;
    const closingStarted = new Promise<void>((resolve) => { signalClosing = resolve; });
    const continueClosing = new Promise<void>((resolve) => { resumeClosing = resolve; });
    app.addHook("preClose", async () => {
      signalClosing();
      await continueClosing;
    });
    let closing: Promise<void> | undefined;
    try {
      const baseUrl = await app.listen({ host: "127.0.0.1", port: 0 });
      closing = app.close();
      await closingStarted;
      const response = await fetch(`${baseUrl}/health`, {
        headers: { "x-request-id": invalidRequestId },
        signal: AbortSignal.timeout(3_000)
      });
      expect(response.status).toBe(503);
      const requestId = response.headers.get("x-request-id");
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
      expect(failureLines(chunks)).toEqual([expect.objectContaining({
        reqId: requestId, buildCommit, component: "server", operation: "serve_request", failureCode: "server_closing"
      })]);
      expect(chunks.join("")).not.toContain(invalidRequestId);
    } finally {
      resumeClosing();
      await (closing ?? app.close());
    }
  });

  it("uses the sync failure code when the pull store rejects", async () => {
    const store = new MemoryCaseStore();
    vi.spyOn(store, "readCaseSyncPage").mockRejectedValueOnce(syntheticFailure());
    const { app, chunks } = captureLogs(store);
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/sync/cdl-cases/pull",
        headers: { "x-dev-user": "logsentinel-viewer", "x-dev-role": "viewer" },
        payload: { clientId: "logsentinel-client" }
      });

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        error: "internal_server_error",
        requestId: response.headers["x-request-id"],
        failureCode: "cdl_sync_pull_failed"
      });
      expect(failureLines(chunks)).toEqual([expect.objectContaining({
        reqId: response.headers["x-request-id"],
        component: "cdl_sync",
        operation: "pull",
        failureCode: "cdl_sync_pull_failed"
      })]);
      expect(chunks.join("")).not.toMatch(/logsentinel|"stack"\s*:/i);
    } finally {
      await app.close();
    }
  });

  it("logs only closed OIDC diagnostic reasons when diagnostics are enabled", async () => {
    const chunks: string[] = [];
    const app = buildApp({
      config: testConfig({
        authMode: "oidc",
        devAuthEnabled: false,
        oidcAuthDiagnosticsEnabled: true,
        logLevel: "warn"
      }),
      logStream: { write: (chunk) => chunks.push(chunk) }
    });
    try {
      const response = await app.inject({
        url: "/v1/me?detail=LOGSENTINEL-QUERY",
        headers: { authorization: `Basic ${credentialMarker}` }
      });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ reason: "missing_bearer_token" });
      expect(failureLines(chunks)).toEqual([expect.objectContaining({
        reqId: response.headers["x-request-id"],
        failureCode: "authentication_rejected",
        reason: "missing_bearer_token"
      })]);

      app.log.warn({ failureCode: "authentication_rejected", reason: credentialMarker });
      expect(failureLines(chunks).at(-1)).not.toHaveProperty("reason");
      expect(chunks.join("")).not.toMatch(/logsentinel/i);
    } finally {
      await app.close();
    }
  });

  it("discards raw framework warnings even when they carry an error and a message", async () => {
    const { app, chunks } = captureLogs();
    try {
      app.log.warn({ err: syntheticFailure(), failureCode: credentialMarker }, credentialMarker);
      expect(failureLines(chunks)).toEqual([expect.objectContaining({
        component: "http",
        operation: "serve_request",
        failureCode: "framework_error"
      })]);
      expect(chunks.join("")).not.toMatch(/logsentinel|"stack"\s*:/i);
    } finally {
      await app.close();
    }
  });
});

describe("bounded CLI diagnostics", () => {
  it.each([
    { entry: "server", env: { BUILD_COMMIT: credentialMarker }, component: "server", operation: "start", failureCode: "startup_failed" },
    { entry: "server", env: { WRITES_PAUSED: credentialMarker }, component: "server", operation: "start", failureCode: "writes_pause_invalid" },
    {
      entry: "server",
      env: { SUPPORT_FAILURE_DRILL_ENABLED: "true", PHI_PRODUCTION_RESOURCE_CONFIRMATION: credentialMarker },
      component: "server",
      operation: "start",
      failureCode: "support_drill_forbidden"
    },
    { entry: "db/migrate", env: { BUILD_COMMIT: credentialMarker }, component: "database", operation: "migrate", failureCode: "migration_failed" },
    { entry: "db/seed", env: { DATABASE_URL: "" }, component: "database", operation: "seed", failureCode: "seed_database_url_required" },
    {
      entry: "db/seed",
      env: { DATABASE_URL: ["postgresql://fixture_user", "fixture_password@127.0.0.1:1/fixture_db"].join(":") },
      component: "database",
      operation: "seed",
      failureCode: "seed_failed"
    }
  ])("$entry reports $failureCode without raw config or connection details", ({ entry, env, ...metadata }) => {
    const result = spawnSync(process.execPath, ["--import", "tsx", resolve("src", `${entry}.ts`)], {
      encoding: "utf8",
      timeout: 10_000,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        NODE_ENV: "development",
        DOTENV_CONFIG_PATH: resolve("tests", "nonexistent-observability-test.env"),
        ...env
      }
    });
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stderr)).toEqual(metadata);
    expect(result.stdout).toBe("");
  }, 15_000);
});
