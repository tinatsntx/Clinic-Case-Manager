import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { registerCaseProofSyntheticTrialWorkspaceRoutes } from "../src/routes/caseProofSyntheticTrialWorkspace";
import { testConfig, type AppConfig } from "../src/config";
import type { CaseProofSyntheticTrialWorkspaceStore } from "../src/platform/caseProofSyntheticTrialWorkspaceStore.js";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const actorId = "actor-from-auth";
const endpoint = "/v1/caseproof/synthetic-trial-workspace";

const workspaceRecord = (extra: Record<string, unknown> = {}) => ({
  workspaceId,
  accountKind: "demo" as const,
  environment: "demo" as const,
  synthetic: true as const,
  membershipRole: "owner" as const,
  ...extra
});

class FakeStore implements CaseProofSyntheticTrialWorkspaceStore {
  readonly calls: Array<{ method: string; actorId: string; expectedWorkspaceId?: string }> = [];
  lookupResult: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["getForActor"]>> = { status: "not_found" };
  createResult: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["createForActor"]>> = {
    status: "created",
    workspace: workspaceRecord()
  };
  resetResult: Awaited<ReturnType<CaseProofSyntheticTrialWorkspaceStore["resetForActor"]>> = { status: "reset" };

  async getForActor(actorId: string) {
    this.calls.push({ method: "get", actorId });
    return this.lookupResult;
  }

  async createForActor(actorId: string) {
    this.calls.push({ method: "create", actorId });
    return this.createResult;
  }

  async resetForActor(actorId: string, expectedWorkspaceId: string) {
    this.calls.push({ method: "reset", actorId, expectedWorkspaceId });
    return this.resetResult;
  }
}

const baseConfig = (): AppConfig & { caseProofSyntheticTrialWorkspaceEnabled: boolean } => ({
  ...testConfig(),
  caseProofSyntheticTrialWorkspaceEnabled: true
});

function buildRouteApp(
  store: CaseProofSyntheticTrialWorkspaceStore | undefined,
  overrides: Partial<AppConfig> & { caseProofSyntheticTrialWorkspaceEnabled?: boolean } = {}
): FastifyInstance {
  const app = Fastify({ logger: false });
  registerCaseProofSyntheticTrialWorkspaceRoutes(app, {
    ...baseConfig(),
    ...overrides
  }, store);
  app.setErrorHandler((_error, _request, reply) => reply.code(400).send({ error: "request_failed" }));
  return app;
}

function authHeaders(role: "viewer" | "operator" | "admin" = "viewer") {
  return {
    "x-dev-user": actorId,
    "x-dev-role": role
  };
}

const apps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("CaseProof synthetic trial workspace routes", () => {
  it("registers the lifecycle through the application and allows the If-Match CORS header", async () => {
    const store = new FakeStore();
    store.lookupResult = { status: "ready", workspace: workspaceRecord() };
    const app = buildApp({
      config: testConfig({
        caseProofAccountsEnabled: true,
        caseProofSyntheticTrialWorkspaceEnabled: true
      }),
      caseProofSyntheticTrialWorkspaceStore: store
    });
    apps.push(app);

    const response = await app.inject({
      method: "GET",
      url: endpoint,
      headers: authHeaders("viewer")
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ workspace: workspaceRecord() });
    expect(response.headers["cache-control"]).toBe("no-store, private");
    expect(response.headers.vary).toContain("Authorization");
    expect(response.headers.vary).toContain("X-Dev-User");
    expect(response.headers.vary).toContain("X-Dev-Role");

    const preflight = await app.inject({
      method: "OPTIONS",
      url: endpoint,
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "DELETE",
        "access-control-request-headers": "if-match,x-dev-user,x-dev-role"
      }
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-headers"]).toContain("If-Match");
  });

  it("returns 404 before auth or store access when disabled", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store, { caseProofSyntheticTrialWorkspaceEnabled: false, devAuthEnabled: false });
    apps.push(app);

    const response = await app.inject({ method: "GET", url: endpoint });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "not_found" });
    expect(store.calls).toEqual([]);
  });

  it("allows viewer, operator, and admin GET access and uses the authenticated actor id", async () => {
    for (const role of ["viewer", "operator", "admin"] as const) {
      const store = new FakeStore();
      store.lookupResult = { status: "ready", workspace: workspaceRecord({ phi: "do-not-return" }) };
      const app = buildRouteApp(store);
      apps.push(app);

      const response = await app.inject({
        method: "GET",
        url: endpoint,
        headers: { ...authHeaders(role), "x-caseproof-actor-id": "spoofed-header" }
      });

      expect(response.statusCode).toBe(200);
      expect(store.calls).toEqual([{ method: "get", actorId }]);
    }

    const store = new FakeStore();
    store.lookupResult = { status: "ready", workspace: workspaceRecord({ phi: "do-not-return" }) };
    const app = buildRouteApp(store);
    apps.push(app);
    const response = await app.inject({ method: "GET", url: endpoint, headers: authHeaders("viewer") });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    expect(store.calls).toEqual([{ method: "get", actorId }]);
  });

  it("returns not found, ambiguous, and store-unavailable GET outcomes", async () => {
    const notFoundStore = new FakeStore();
    const notFoundApp = buildRouteApp(notFoundStore);
    apps.push(notFoundApp);
    expect((await notFoundApp.inject({ method: "GET", url: endpoint, headers: authHeaders() })).json()).toEqual({
      workspace: null
    });

    const ambiguousStore = new FakeStore();
    ambiguousStore.lookupResult = { status: "ambiguous" };
    const ambiguousApp = buildRouteApp(ambiguousStore);
    apps.push(ambiguousApp);
    const ambiguousResponse = await ambiguousApp.inject({ method: "GET", url: endpoint, headers: authHeaders() });
    expect(ambiguousResponse.statusCode).toBe(409);
    expect(ambiguousResponse.json()).toEqual({ error: "conflict" });

    const failedStore = new FakeStore();
    failedStore.lookupResult = { status: "unavailable" };
    const failedApp = buildRouteApp(failedStore);
    apps.push(failedApp);
    const failedResponse = await failedApp.inject({ method: "GET", url: endpoint, headers: authHeaders() });
    expect(failedResponse.statusCode).toBe(503);
    expect(failedResponse.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });

    const unavailableApp = buildRouteApp(undefined);
    apps.push(unavailableApp);
    const unavailableResponse = await unavailableApp.inject({ method: "GET", url: endpoint, headers: authHeaders() });
    expect(unavailableResponse.statusCode).toBe(503);
    expect(unavailableResponse.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });

    const malformedStore = new FakeStore();
    malformedStore.lookupResult = {
      status: "ready",
      workspace: { ...workspaceRecord(), workspaceId: "unsafe-workspace-id" }
    } as never;
    const malformedApp = buildRouteApp(malformedStore);
    apps.push(malformedApp);
    const malformedResponse = await malformedApp.inject({ method: "GET", url: endpoint, headers: authHeaders() });
    expect(malformedResponse.statusCode).toBe(409);
    expect(malformedResponse.json()).toEqual({ error: "conflict" });

    const unavailablePost = await unavailableApp.inject({
      method: "POST",
      url: endpoint,
      headers: authHeaders("operator")
    });
    expect(unavailablePost.statusCode).toBe(503);

    const unavailableDelete = await unavailableApp.inject({
      method: "DELETE",
      url: endpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}"` }
    });
    expect(unavailableDelete.statusCode).toBe(503);
  });

  it("requires operator+ for POST and maps created, existing, ambiguous, and unavailable outcomes", async () => {
    const viewerStore = new FakeStore();
    const viewerApp = buildRouteApp(viewerStore);
    apps.push(viewerApp);
    const forbidden = await viewerApp.inject({ method: "POST", url: endpoint, headers: authHeaders("viewer") });
    expect(forbidden.statusCode).toBe(403);
    expect(viewerStore.calls).toEqual([]);

    const createdStore = new FakeStore();
    const createdApp = buildRouteApp(createdStore);
    apps.push(createdApp);
    const created = await createdApp.inject({ method: "POST", url: endpoint, headers: authHeaders("operator") });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      },
      created: true
    });

    createdStore.createResult = { status: "existing", workspace: workspaceRecord() };
    const existing = await createdApp.inject({ method: "POST", url: endpoint, headers: authHeaders("admin") });
    expect(existing.statusCode).toBe(200);
    expect(existing.json()).toEqual({ workspace: workspaceRecord(), created: false });

    createdStore.createResult = { status: "ambiguous" };
    const ambiguous = await createdApp.inject({ method: "POST", url: endpoint, headers: authHeaders("operator") });
    expect(ambiguous.statusCode).toBe(409);
    expect(ambiguous.json()).toEqual({ error: "conflict" });

    createdStore.createResult = { status: "unavailable" };
    const unavailable = await createdApp.inject({ method: "POST", url: endpoint, headers: authHeaders("operator") });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ error: "synthetic_trial_workspace_store_unavailable" });
    expect(createdStore.calls.map(({ method, actorId: id }) => ({ method, actorId: id }))).toEqual([
      { method: "create", actorId },
      { method: "create", actorId },
      { method: "create", actorId },
      { method: "create", actorId }
    ]);
  });

  it("rejects query and body identity surfaces without store access", async () => {
    for (const request of [
      { method: "GET" as const, url: `${endpoint}?userId=spoofed` },
      {
        method: "POST" as const,
        url: endpoint,
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ workspaceId: "spoofed" })
      },
      {
        method: "DELETE" as const,
        url: endpoint,
        headers: { "if-match": `"${workspaceId}"`, "content-type": "application/json" },
        payload: JSON.stringify({ actorId: "spoofed" })
      }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({ ...request, headers: { ...authHeaders("operator"), ...request.headers } });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_request" });
      expect(store.calls).toEqual([]);
    }
  });

  it("requires operator+ for DELETE and validates quoted UUID If-Match preconditions", async () => {
    const viewerStore = new FakeStore();
    const viewerApp = buildRouteApp(viewerStore);
    apps.push(viewerApp);
    const forbidden = await viewerApp.inject({ method: "DELETE", url: endpoint, headers: authHeaders("viewer") });
    expect(forbidden.statusCode).toBe(403);
    expect(viewerStore.calls).toEqual([]);

    for (const headers of [
      authHeaders("operator"),
      { ...authHeaders("operator"), "if-match": workspaceId },
      { ...authHeaders("operator"), "if-match": `W/"${workspaceId}"` },
      { ...authHeaders("operator"), "if-match": '"not-a-uuid"' }
    ]) {
      const store = new FakeStore();
      const app = buildRouteApp(store);
      apps.push(app);
      const response = await app.inject({ method: "DELETE", url: endpoint, headers });
      expect(response.statusCode).toBe(headers["if-match"] ? 400 : 428);
      expect(store.calls).toEqual([]);
    }
  });

  it("maps reset, stale, not-found, ambiguous, and unavailable results and forwards only auth actor plus ETag UUID", async () => {
    const store = new FakeStore();
    const app = buildRouteApp(store);
    apps.push(app);

    const reset = await app.inject({
      method: "DELETE",
      url: endpoint,
      headers: { ...authHeaders("operator"), "if-match": `"${workspaceId}"` }
    });
    expect(reset.statusCode).toBe(204);
    expect(reset.body).toBe("");
    expect(store.calls).toEqual([{ method: "reset", actorId, expectedWorkspaceId: workspaceId }]);

    for (const [status, expectedCode, expectedBody] of [
      ["stale", 412, { error: "precondition_failed" }],
      ["not_found", 404, { error: "not_found" }],
      ["ambiguous", 409, { error: "conflict" }],
      ["unavailable", 503, { error: "synthetic_trial_workspace_store_unavailable" }]
    ] as const) {
      store.resetResult = { status } as never;
      const response = await app.inject({
        method: "DELETE",
        url: endpoint,
        headers: { ...authHeaders("admin"), "if-match": `"${workspaceId}"` }
      });
      expect(response.statusCode).toBe(expectedCode);
      expect(response.json()).toEqual(expectedBody);
    }
  });
});
