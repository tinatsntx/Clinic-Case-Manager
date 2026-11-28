import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";

const path = "/v1/settings/clinic";
const origin = "http://localhost:5173";
const roleHeaders = (role: string) => ({ "x-dev-user": `fictional-${role}`, "x-dev-role": role });
const admin = roleHeaders("admin");

describe("clinic settings routes", () => {
  let app: ReturnType<typeof buildApp>;
  let store: MemoryCaseStore;

  function start(clinicSettingsSyncEnabled = true, writesPaused = false) {
    app = buildApp({ config: testConfig({ clinicSettingsSyncEnabled, writesPaused }), store });
  }

  beforeEach(() => { store = new MemoryCaseStore(); });
  afterEach(async () => { await app?.close(); });

  it.each([false, true])("returns 404 with sync disabled and writesPaused=%s", async (writesPaused) => {
    start(false, writesPaused);
    const requests = [
      { method: "GET", url: path },
      { method: "GET", url: `${path}/labs` },
      { method: "PUT", url: `${path}/labs`, payload: { value: [] } },
      { method: "PUT", url: `${path}/labs`, payload: "{" }
    ] as const;
    for (const request of requests) {
      const response = await app.inject({ ...request, headers: { ...admin, "content-type": "application/json" } });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it.each(["viewer", "operator", "admin"])("returns version-zero defaults to a signed-in %s", async (role) => {
    start();
    const headers = { ...roleHeaders(role), origin };
    const sections = [
      { section: "turnaround_rules", value: { defaultWorkdays: 11, caseTypeOverrides: {} } },
      { section: "labs", value: [] },
      { section: "pan_colors", value: {} }
    ].map((entry) => ({ ...entry, version: 0, updatedAt: null, updatedBy: null }));
    const all = await app.inject({ url: path, headers });
    expect(all.statusCode).toBe(200);
    expect(all.json()).toEqual({ sections });
    expect(all.headers.etag).toBeUndefined();
    for (const entry of sections) {
      const response = await app.inject({ url: `${path}/${entry.section}`, headers });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(entry);
      expect(response.headers.etag).toBe('"0"');
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
      expect(response.headers["access-control-expose-headers"]).toBe("X-Request-Id, ETag");
    }
  });

  it("requires sign-in and returns 404 for unknown sections", async () => {
    app = buildApp({ config: testConfig({ clinicSettingsSyncEnabled: true, devAuthEnabled: false, syncApiToken: "synthetic-token-value-000000", syncApiRole: "admin" }), store });
    expect((await app.inject({ url: path })).statusCode).toBe(401);
    const headers = { authorization: "Bearer synthetic-token-value-000000" };
    expect((await app.inject({ url: `${path}/fictional`, headers })).statusCode).toBe(404);
  });

  it.each(["viewer", "operator"])("forbids a %s PUT", async (role) => {
    start();
    const response = await app.inject({
      method: "PUT", url: `${path}/labs`, headers: { ...roleHeaders(role), "if-match": '"0"' }, payload: { value: [] }
    });
    expect(response.statusCode).toBe(403);
    expect(await store.listAuditEvents()).toEqual([]);
  });

  it.each([
    [undefined, 428, "precondition_required"], ["", 400, "invalid_if_match"], ["0", 400, "invalid_if_match"],
    ['W/"0"', 400, "invalid_if_match"], ["*", 400, "invalid_if_match"], ['"0", "1"', 400, "invalid_if_match"],
    ['"01"', 400, "invalid_if_match"], ['"2147483648"', 400, "invalid_if_match"]
  ] as const)("rejects If-Match %j with %s", async (ifMatch, status, error) => {
    start();
    const headers = ifMatch === undefined ? admin : { ...admin, "if-match": ifMatch };
    const response = await app.inject({ method: "PUT", url: `${path}/labs`, headers, payload: { value: [] } });
    expect(response.statusCode).toBe(status);
    expect(response.json()).toEqual({ error });
    expect(await store.listAuditEvents()).toEqual([]);
  });

  it.each([
    ["labs", { value: [], "Fictional extra field": "Fictional value" }, ["value"]],
    ["labs", { value: ["Fictional\u0000 Lab"] }, ["value.0"]],
    ["pan_colors", { value: { "Fictional contact": "Fictional color" } }, ["value"]],
    ["turnaround_rules", { value: { defaultWorkdays: 91, caseTypeOverrides: { "Fictional key": 91 } } },
      ["value.defaultWorkdays", "value.caseTypeOverrides"]]
  ] as const)("returns only safe field paths for invalid %s", async (section, payload, fields) => {
    start();
    const response = await app.inject({ method: "PUT", url: `${path}/${section}`, headers: { ...admin, "if-match": '"0"' }, payload });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_body", fields });
    expect(await store.listAuditEvents()).toEqual([]);
  });

  it("saves and versions one section, and audits each successful write once with field names only", async () => {
    start();
    const url = `${path}/turnaround_rules`;
    const put = (version: number, days: number) => app.inject({
      method: "PUT", url, headers: { ...admin, "if-match": `"${version}"` },
      payload: { value: { defaultWorkdays: 90, caseTypeOverrides: { "Fictional case-type": days } } }
    });

    const saved = await put(0, 80);
    expect(saved.statusCode).toBe(200);
    expect(saved.headers.etag).toBe('"1"');
    expect(saved.json()).toEqual({
      section: "turnaround_rules", value: { defaultWorkdays: 90, caseTypeOverrides: { "fictional case type": 80 } },
      version: 1, updatedAt: expect.any(String), updatedBy: "fictional-admin"
    });
    const stale = await put(0, 85);
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toEqual({ error: "sync_conflict", currentVersion: 1 });
    expect(await store.getClinicSettings("turnaround_rules")).toEqual(saved.json());

    const updated = await put(1, 82);
    expect(updated.statusCode).toBe(200);
    expect(updated.headers.etag).toBe('"2"');
    expect((await app.inject({ url, headers: roleHeaders("viewer") })).json()).toEqual(updated.json());

    const events = await store.listAuditEvents();
    expect(events).toHaveLength(2);
    for (const event of events) {
      expect(event).toEqual({
        id: expect.any(String), recordId: expect.any(String), action: "clinic_settings_update", actorId: "fictional-admin",
        role: "admin", timestamp: expect.any(String), sourceClient: "web", changedFields: ["value"]
      });
    }
  });

  it("rejects paused writes before parsing or mutation while reads stay available", async () => {
    const save = vi.spyOn(store, "saveClinicSettings");
    start(true, true);
    const url = `${path}/labs`;
    const response = await app.inject({ method: "PUT", url, headers: { ...admin, "content-type": "application/json" }, payload: "{" });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: "writes_paused" });
    expect(save).not.toHaveBeenCalled();
    expect(await store.listAuditEvents()).toEqual([]);
    expect((await app.inject({ url, headers: admin })).statusCode).toBe(200);
  });
});
