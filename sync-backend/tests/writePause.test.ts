import type { FastifyServerOptions, HTTPMethods } from "fastify";
import { beforeEach, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";

const routes: { method: HTTPMethods; path: string }[] = [];
vi.mock("fastify", async (importOriginal) => {
  const original = await importOriginal<typeof import("fastify")>();
  return {
    ...original,
    default: (options: FastifyServerOptions) => {
      const app = original.default(options);
      app.addHook("onRoute", ({ method, url }) => {
        for (const verb of [method].flat()) routes.push({ method: verb, path: url });
      });
      return app;
    }
  };
});

const admin = { "x-dev-role": "admin", "x-dev-user": "fictional-admin" };
const getWithWrites = [
  "/synthetic-oidc/authorize/complete",
  "/v1/exports/backend-data",
  "/v1/imports/iphone-backup/sessions/:id"
];
const postReads = ["/v1/sync/cdl-cases/pull", "/v1/sync/lab-work-logs/pull"];

beforeEach(() => { routes.length = 0; });

function buildPausedApp() {
  const observationStore = {
    prepareForActor: vi.fn(),
    getLatestForActor: vi.fn(),
    recordForActor: vi.fn(),
    closeForActor: vi.fn(),
    getAssetAcceptanceForActor: vi.fn(),
    recordAssetAcceptanceForActor: vi.fn()
  };
  const store = new MemoryCaseStore();
  const app = buildApp({
    config: testConfig({
      writesPaused: true,
      supportFailureDrillEnabled: true,
      syntheticOidcIdpEnabled: true,
      iphoneBidirectionalSyncEnabled: true,
      backendExportEnabled: true,
      iphoneBackupImportEnabled: true,
      iphoneImportSessionEnabled: true,
      caseProofPacketReadinessEnabled: true
    }),
    store,
    caseProofSyntheticVision: { observationStore }
  });
  return { app, store };
}

it("parses the startup write pause flag, defaulting to open", () => {
  expect(loadConfig({}).writesPaused).toBe(false);
  expect(loadConfig({ WRITES_PAUSED: "true" }).writesPaused).toBe(true);
});

it("rejects every registered write before validation, with CORS and the request ID intact", async () => {
  const { app, store } = buildPausedApp();
  const saveCase = vi.spyOn(store, "saveCase");
  const addAuditEvent = vi.spyOn(store, "addAuditEvent");
  try {
    await app.ready();

    // Review all new GET handlers for side effects before adding them to this inventory.
    expect(routes.filter(({ method }) => method === "GET").map(({ path }) => path).sort()).toMatchSnapshot();
    const writes = routes.filter(({ method, path }) => {
      if (method === "GET" || method === "HEAD") return getWithWrites.includes(path);
      return method !== "OPTIONS" && !(method === "POST" && postReads.includes(path));
    });
    expect(writes.map(({ method, path }) => `${method} ${path}`).sort()).toMatchSnapshot();
    for (const { method, path } of writes) {
      const url = path.replace(/:[^/]+/gu, "00000000-0000-4000-8000-000000000001");
      const body = method === "GET" || method === "HEAD" ? {} : { payload: "{" };
      const response = await app.inject({
        method,
        url,
        headers: { ...admin, origin: "http://localhost:5173", ...(body.payload ? { "content-type": "application/json" } : {}) },
        ...body
      });
      expect(response.statusCode, `${method} ${path}`).toBe(503);
      expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/u);
      if (method !== "HEAD") expect(response.json()).toEqual({ error: "writes_paused" });
    }
    expect(saveCase).not.toHaveBeenCalled();
    expect(addAuditEvent).not.toHaveBeenCalled();

    const preflight = await app.inject({
      method: "OPTIONS",
      url: "/v1/cdl-cases",
      headers: { origin: "http://localhost:5173", "access-control-request-method": "POST" }
    });
    expect(preflight.statusCode).toBe(204);
  } finally {
    await app.close();
  }
});

it("keeps reads available and reports the pause on health and readiness", async () => {
  const { app, store } = buildPausedApp();
  try {
    await store.saveCase(syntheticSeedCases[0]);
    const health = await app.inject("/health");
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ ok: true, writesPaused: true });
    const ready = await app.inject("/ready");
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toEqual({ ok: true, writesPaused: true });

    const cases = await app.inject({ url: "/v1/cdl-cases", headers: admin });
    expect(cases.statusCode).toBe(200);
    const feedStatus = await app.inject({ url: "/v1/sync/cdl-cases/feed-status", headers: admin });
    expect(feedStatus.statusCode).toBe(200);
    expect(feedStatus.json()).toMatchObject({ hasFutureRows: false });
    const pull = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/pull", headers: admin, payload: { clientId: "fictional-phone" }
    });
    expect(pull.statusCode).toBe(200);
    expect(pull.json().cases).toHaveLength(1);
  } finally {
    await app.close();
  }
});
