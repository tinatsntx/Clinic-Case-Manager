import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";

const route = "/v1/staff-links";
const doctorContactId = "fe21482f-b19a-4fc7-b9da-ea86263f0501";
const actor = (id: string, role = "admin") => ({ "x-dev-user": id, "x-dev-role": role });
const admin = actor("fixture-admin");
const staff = actor("fixture-staff", "operator");
const emptyLink = { doctorContactId: null, active: true };

describe("staff link routes", () => {
  let store: MemoryCaseStore;
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    store = new MemoryCaseStore();
    app = buildApp({ config: testConfig({ iphoneBidirectionalSyncEnabled: true }), store });
  });
  afterEach(() => app.close());

  function put(key: string, ifMatch: string | undefined, payload: object = emptyLink, headers = admin) {
    return app.inject({
      method: "PUT", url: `${route}/${encodeURIComponent(key)}`,
      headers: { ...headers, ...(ifMatch === undefined ? {} : { "if-match": ifMatch }) }, payload
    });
  }

  it("lists, creates and updates links by opaque key with version ETags and field-only audits", async () => {
    const key = `fictional/%2F😀${"x".repeat(145)}`;
    expect((await app.inject({ url: route, headers: admin })).json()).toEqual({ staffLinks: [] });
    expect((await app.inject({ url: "/v1/me", headers: actor(key) })).json().id).toBe(key);
    const create = await put(key, '"0"');
    expect(create.statusCode).toBe(201);
    expect(create.headers.etag).toBe('"1"');
    expect(create.json()).toEqual({
      ...emptyLink, loginKey: key, updatedBy: admin["x-dev-user"], updatedAt: expect.any(String), version: 1
    });
    const update = await put(key, '"1"', { ...emptyLink, active: false });
    expect(update.statusCode).toBe(200);
    expect(update.headers.etag).toBe('"2"');
    expect((await app.inject({ url: route, headers: admin })).json()).toEqual({ staffLinks: [update.json()] });
    expect((await put(key, '"2"')).statusCode).toBe(200);
    expect((await store.listAuditEvents()).map(({ action, changedFields }) => ({ action, changedFields })))
      .toEqual(expect.arrayContaining([
        { action: "staff_link_create", changedFields: ["active"] },
        { action: "staff_link_deactivate", changedFields: ["active"] },
        { action: "staff_link_update", changedFields: ["active"] }
      ]));
    const deactivations = async () =>
      (await store.listAuditEvents()).filter(({ action }) => action === "staff_link_deactivate").length;
    const before = await deactivations();
    expect((await put("fictional-created-inactive", '"0"', { ...emptyLink, active: false })).statusCode).toBe(201);
    expect(await deactivations()).toBe(before + 1);
  });

  it.each(["viewer", "operator"])("refuses %s on both routes", async (role) => {
    const headers = actor("fictional-non-admin", role);
    for (const response of [await app.inject({ url: route, headers }), await put("target", '"0"', emptyLink, headers)]) {
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: "insufficient_role" });
    }
  });

  it("requires authentication on both routes", async () => {
    await app.close();
    app = buildApp({ config: testConfig({ devAuthEnabled: false }), store });
    expect((await app.inject({ url: route })).statusCode).toBe(401);
    expect((await put("target", '"0"', emptyLink, {} as typeof admin)).statusCode).toBe(401);
  });

  it("requires If-Match and rejects invalid versions, login keys and bodies", async () => {
    const missing = await put("target", undefined);
    expect(missing.statusCode).toBe(428);
    expect(missing.json()).toEqual({ error: "precondition_required" });
    for (const version of ["0", "*", 'W/"0"', '"01"', '"0", "1"', '"2147483648"']) {
      const response = await put("target", version);
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_if_match" });
    }
    for (const key of [" padded", "a".repeat(161), "target\u0000"]) {
      const response = await put(key, '"0"');
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_params" });
    }
    for (const payload of [{}, { active: true }, { doctorContactId: null }, { ...emptyLink, active: "true" },
      { ...emptyLink, role: "admin" }, { ...emptyLink, doctorContactId: "bad-id" }]) {
      const response = await put("target", '"0"', payload);
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_body" });
    }
    const unknownContact = await put("target", '"0"', { doctorContactId, active: true });
    expect(unknownContact.statusCode).toBe(400);
    expect(unknownContact.json()).toEqual({ error: "invalid_doctor_contact" });
    expect(await store.listAuditEvents()).toHaveLength(0);
  });

  it("returns the current version on stale creates and edits", async () => {
    for (const [expectedVersion, currentVersion] of [[1, 0], [0, 1], [2, 1]]) {
      const response = await put("target", `"${expectedVersion}"`);
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: "version_conflict", currentVersion });
      if (currentVersion === 0) expect((await put("target", '"0"')).statusCode).toBe(201);
    }
    expect(await store.listAuditEvents()).toHaveLength(1);
  });

  it("rejects writes while paused before body parsing or a store mutation", async () => {
    await app.close();
    app = buildApp({ config: testConfig({ writesPaused: true }), store });
    const mutate = vi.spyOn(store, "mutateStaffLink");
    const response = await app.inject({
      method: "PUT", url: `${route}/target`, headers: { ...admin, "content-type": "application/json" }, payload: "{"
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: "writes_paused" });
    expect(mutate).not.toHaveBeenCalled();
    expect((await app.inject({ url: route, headers: admin })).statusCode).toBe(200);
  });

  it("refuses the next request after deactivation, including both sync directions, and can reactivate", async () => {
    const pull = () => app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/pull", headers: staff, payload: { clientId: "fictional-phone" }
    });
    const me = () => app.inject({ url: "/v1/me", headers: staff });
    expect((await me()).json()).toEqual({ id: staff["x-dev-user"], role: "operator", authMode: "dev" });
    expect((await pull()).statusCode).toBe(200);
    expect((await put(staff["x-dev-user"], '"0"', { ...emptyLink, active: false })).statusCode).toBe(201);
    const push = await app.inject({ method: "POST", url: "/v1/sync/cdl-cases/push", headers: staff, payload: {} });
    for (const response of [await me(), await pull(), push]) {
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: "staff_link_inactive" });
    }
    expect((await put(staff["x-dev-user"], '"1"')).statusCode).toBe(200);
    expect((await me()).statusCode).toBe(200);
  });

  it("protects the acting admin and the default development login", async () => {
    const edit = { ...emptyLink, active: false };
    const self = await put(admin["x-dev-user"], '"0"', edit);
    expect(self.statusCode).toBe(409);
    expect(self.json()).toEqual({ error: "self_deactivation" });
    expect((await put("local-dev-user", '"0"')).statusCode).toBe(201);
    const defaultDev = await put("local-dev-user", '"1"', edit);
    expect(defaultDev.statusCode).toBe(409);
    expect(defaultDev.json()).toEqual({ error: "protected_login" });
  });

  it("links the singleton token admin and keeps it usable", async () => {
    await app.close();
    const config = testConfig({
      devAuthEnabled: false, syncApiToken: "synthetic-token-value-000000", syncApiRole: "admin"
    });
    app = buildApp({ config, store });
    const headers = { ...admin, authorization: "Bearer synthetic-token-value-000000" };
    expect((await put(config.syncApiActorId, '"0"', emptyLink, headers)).statusCode).toBe(201);
    const response = await put(config.syncApiActorId, '"1"', { ...emptyLink, active: false }, headers);
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: "self_deactivation" });
    expect((await app.inject({ url: "/v1/me", headers })).statusCode).toBe(200);
  });

  it("returns a live doctor from an active link and omits it for an archived or absent doctor", async () => {
    const me = () => app.inject({ url: "/v1/me", headers: staff });
    const fictionalDoctor = "Dr Fixture Only";
    await store.mutateDoctorContact(doctorContactId, 0, { id: admin["x-dev-user"], role: "admin" }, { name: fictionalDoctor });
    const key = staff["x-dev-user"];
    expect((await put(key, '"0"', { active: true, doctorContactId })).statusCode).toBe(201);
    expect((await me()).json().linkedDoctor).toEqual({ doctorContactId, name: fictionalDoctor });
    await store.mutateDoctorContact(doctorContactId, 1, { id: admin["x-dev-user"], role: "admin" });
    expect((await me()).json()).not.toHaveProperty("linkedDoctor");
    expect((await put(key, '"1"')).statusCode).toBe(200);
    expect((await me()).json()).not.toHaveProperty("linkedDoctor");
  });

  it("fails closed with bounded failures on both auth paths and keeps health and readiness public", async () => {
    await app.close();
    const logs: string[] = [];
    app = buildApp({
      config: testConfig({ logLevel: "info", caseProofExternalExchangeEnabled: true, iphoneBidirectionalSyncEnabled: true }),
      logStream: { write: (chunk) => logs.push(chunk) }, store
    });
    const key = "FICTIONAL-STAFF-LINK-SENTINEL";
    const headers = actor(key);
    const exchange = "/v1/caseproof/external-exchange/drafts/00000000-0000-4000-8000-000000000001";
    await put(key, '"0"', { ...emptyLink, active: false });
    const inactive = await app.inject({ url: exchange, headers });
    expect(inactive.statusCode).toBe(403);
    expect(inactive.json()).toEqual({ error: "staff_link_inactive" });
    vi.spyOn(store, "findStaffLink").mockRejectedValue(new Error("FICTIONAL-DATABASE-ERROR-SENTINEL"));
    for (const url of ["/v1/me", exchange]) {
      const response = await app.inject({ url, headers });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: "database_unavailable" });
    }
    expect((await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/pull", headers, payload: { clientId: "fictional-device" }
    })).statusCode).toBe(503);
    for (const url of ["/health", "/ready"]) expect((await app.inject({ url })).statusCode).toBe(200);
    const logText = logs.join("");
    expect(logText).toContain('"reason":"staff_link_inactive"');
    expect(logText).toContain('"failureCode":"database_unavailable"');
    expect(logText).not.toContain(key);
    expect(logText).not.toContain("FICTIONAL-DATABASE-ERROR-SENTINEL");
  });
});
