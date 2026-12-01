import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig, type AppConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { doctorContactItemSchema } from "../src/validation/doctorContact";
import { deviceRecords } from "./fixtures/deviceRecordPush";

const feed = "/v1/doctor-contacts";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const admin = { "x-dev-user": "fictional-admin", "x-dev-role": "admin" };
const operator = { "x-dev-user": "fictional-phone", "x-dev-role": "operator" };
const viewer = { "x-dev-user": "fictional-viewer", "x-dev-role": "viewer" };
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (token: string) => JSON.parse(Buffer.from(token, "base64url").toString());

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

function setup(overrides: Partial<AppConfig> = {}, logStream?: { write(line: string): void }) {
  const store = new MemoryCaseStore();
  app = buildApp({
    config: testConfig({ doctorContactSyncEnabled: true, doctorContactAuthorityFeedEnabled: true, operationalAssetSyncEnabled: true, pendingReviewSyncEnabled: true, ...overrides }),
    store,
    logStream
  });
  const request = app.inject.bind(app);
  return {
    store,
    read: (params = "", headers = viewer) => request({ method: "GET", url: feed + params, headers }),
    change: (method: "PUT" | "DELETE", n: number, version?: string, payload: object = { name: "Dr Fictional" }, headers = admin) =>
      request({ method, url: `${feed}/${id(n)}`, headers: { ...headers, ...(version === undefined ? {} : { "if-match": version }) },
        ...(method === "PUT" ? { payload } : {}) }),
    request
  };
}

describe("doctor contact authority feed gate (BE-31)", () => {
  it("stays 404 when doctor-contact sync is on but the authority feed is not approved", async () => {
    // Build 677 reconciles /v1/doctor-contacts without a marker check; production 7ce4d0bd has no such route.
    const gated = setup({ doctorContactAuthorityFeedEnabled: false });
    expect((await gated.read()).statusCode).toBe(404);
    expect((await gated.change("PUT", 1)).statusCode).toBe(404);
    expect((await gated.change("DELETE", 1)).statusCode).toBe(404);
    await app!.close();
  });

  it("is off by default even when DOCTOR_CONTACT_SYNC_ENABLED is true", () => {
    expect(loadConfig({ DOCTOR_CONTACT_SYNC_ENABLED: "true" }).doctorContactAuthorityFeedEnabled).toBe(false);
    expect(loadConfig({ DOCTOR_CONTACT_AUTHORITY_FEED_ENABLED: "1" }).doctorContactAuthorityFeedEnabled).toBe(true);
    expect(() => loadConfig({ DOCTOR_CONTACT_AUTHORITY_FEED_ENABLED: "yes" })).toThrow();
  });
});

describe("doctor contact authority", () => {
  it.each(["PUT", "DELETE"] as const)("applies gate, role, write pause and preconditions for %s", async (method) => {
    const disabled = setup({ doctorContactSyncEnabled: false, writesPaused: true });
    expect((await disabled.read()).statusCode).toBe(404);
    expect((await disabled.change(method, 1)).statusCode).toBe(404);
    await app!.close();
    const paused = setup({ writesPaused: true });
    expect((await paused.change(method, 1, undefined, {}, operator)).statusCode).toBe(403);
    expect((await paused.change(method, 1, undefined, {}, viewer)).statusCode).toBe(403);
    const pause = await paused.change(method, 1);
    expect(pause.statusCode).toBe(503);
    expect(pause.json()).toEqual({ error: "writes_paused" });
    expect((await paused.read()).statusCode).toBe(200);
    expect(await paused.store.listAuditEvents()).toEqual([]);
    await app!.close();
    const enabled = setup();
    const missing = await enabled.change(method, 1);
    expect(missing.statusCode).toBe(428);
    expect(missing.json()).toEqual({ error: "precondition_required" });
    for (const tag of ["0", "W/\"1\"", "*", '"1","2"', '"01"', '"2147483648"']) {
      const malformed = await enabled.change(method, 1, tag);
      expect(malformed.statusCode).toBe(400);
      expect(malformed.json()).toEqual({ error: "invalid_if_match" });
    }
  });

  it("implements create, replace, restore, conflict, missing and idempotent delete", async () => {
    const { change, store } = setup();
    const created = await change("PUT", 1, '"0"', { name: "  Dr Fictional  ", practice: " Clinic ", phone: " 555-0100 ", email: " report@example.test " });
    expect(created.statusCode).toBe(201);
    expect(created.headers.etag).toBe('"1"');
    expect(doctorContactItemSchema.parse(created.json())).toMatchObject({
      id: id(1), name: "Dr Fictional", practice: "Clinic", phone: "555-0100", email: "report@example.test", emailCc: [], sendDailyReport: true
    });
    expect(created.json()).not.toHaveProperty("preferredTimezone");

    async function conflict(method: "PUT" | "DELETE", tag: string, currentVersion: number, deleted: boolean) {
      const response = await change(method, 1, tag);
      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: "version_conflict", currentVersion, deleted });
    }
    for (const method of ["PUT", "DELETE"] as const) {
      await conflict(method, '"0"', 1, false);
      expect((await change(method, 2, '"1"')).json()).toEqual({ error: "not_found" });
      expect((await change(method, 2, '"1"')).statusCode).toBe(404);
    }
    expect((await change("DELETE", 2, '"0"')).statusCode).toBe(404);

    const updated = await change("PUT", 1, '"1"', { name: "Another doctor", phone: null });
    expect(updated.statusCode).toBe(200);
    expect(updated.headers.etag).toBe('"2"');
    expect(updated.json()).toMatchObject({ practice: null, email: null, phone: null, createdAt: created.json().createdAt });
    for (const method of ["PUT", "DELETE"] as const) await conflict(method, '"1"', 2, false);

    const deleted = await change("DELETE", 1, '"2"');
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ stableId: id(1), syncVersion: 3, deletedAt: expect.any(String) });
    for (const method of ["PUT", "DELETE"] as const) {
      await conflict(method, '"0"', 3, true);
      await conflict(method, '"2"', 3, true);
    }
    const repeated = await change("DELETE", 1, '"3"');
    expect(repeated.statusCode).toBe(200);
    expect(repeated.json()).toEqual(deleted.json());
    const restored = await change("PUT", 1, '"3"');
    expect(restored.statusCode).toBe(200);
    expect(restored.headers.etag).toBe('"4"');
    expect(restored.json()).toMatchObject({ id: id(1), syncVersion: 4, createdAt: created.json().createdAt });
    const events = await store.listAuditEvents(id(1));
    expect(events.map((event) => event.action).sort()).toEqual([
      "doctor_contact_web_create", "doctor_contact_web_delete", "doctor_contact_web_update", "doctor_contact_web_update"
    ]);
    expect(events.every((event) => event.sourceClient === "web" && event.actorId === admin["x-dev-user"] && event.role === "admin")).toBe(true);
  });

  it("validates the UUID, strict body, bounds and legacy-compatible email format", async () => {
    const { change, request, store } = setup();
    for (const payload of [
      { name: " " }, { name: "D".repeat(161) }, { name: "D", practice: "P".repeat(121) },
      { name: "D", phone: "5".repeat(41) }, { name: "D", email: "bad@domain" },
      { name: "D", email: "b".repeat(188) + "@example.test" },
      { name: "D", emailCc: [] }, { name: "D", sendDailyReport: true }, { name: "D", preferredTimezone: "America/Chicago" },
      { name: "D", other: "fictional" }
    ]) {
      const invalid = await change("PUT", 1, '"0"', payload);
      expect(invalid.statusCode).toBe(400);
      expect(invalid.json()).toEqual({ error: "invalid_body" });
    }
    expect((await request({ method: "PUT", url: feed + "/bad", headers: { ...admin, "if-match": '"0"' }, payload: { name: "D" } })).statusCode).toBe(400);
    expect(await store.listAuditEvents()).toEqual([]);
    expect((await change("PUT", 1, '"0"', { name: "D".repeat(160), practice: "P".repeat(120), phone: "5".repeat(40), email: "d".repeat(187) + "@example.test" })).statusCode).toBe(201);
  });

  it("requires sign-in, rejects incompatible tokens, and resets invalid/ahead or wrong-epoch positions", async () => {
    const unauthenticated = setup({ devAuthEnabled: false });
    expect((await unauthenticated.request({ method: "GET", url: feed })).statusCode).toBe(401);
    await app!.close();
    const { read, change } = setup();
    for (const headers of [viewer, operator, admin]) expect((await read("", headers)).statusCode).toBe(200);
    await change("PUT", 1, '"0"');
    const checkpoint = (await read()).json().nextCursor;
    expect((await read("?since=0&cursor=invalid")).statusCode).toBe(400);
    const token = decode(checkpoint);
    for (const query of [
      "?cursor=", "?cursor=corrupt", "?since=1", "?since=18446744073709551616", "?since=0&since=0",
      "?cursor=" + checkpoint, "?since=" + encode({ ...token, upper: "bad" }),
      "?since=" + encode({ ...token, upper: "18446744073709551616" }),
      "?since=" + encode({ ...token, epoch: id(123) }), "?since=" + encode({ ...token, upper: "900" }),
      "?cursor=" + encode({ ...token, after: id(123) }), "?cursor=" + encode({ ...token, after: id(1), upper: "900" }),
      "?cursor=" + encode({ ...token, after: id(1), since: "2" })
    ]) {
      const response = await read(query);
      expect(response.statusCode, query).toBe(410);
      expect(response.json()).toEqual({ error: "cursor_reset" });
    }
    expect((await read("?since=" + checkpoint)).json()).toEqual({
      doctorContacts: [], tombstones: [], hasMore: false, nextCursor: checkpoint
    });
  });

  it("keeps fixed snapshot and delta marks, pages by ID and returns the latest state", async () => {
    const { read, store, change } = setup();
    for (let n = 202; n >= 1; n--) await store.mutateDoctorContact(id(n), 0, { id: "fictional-admin", role: "admin" }, { name: "Dr Fictional" });
    const page = (await read()).json();
    expect(page).toMatchObject({ tombstones: [], hasMore: true });
    expect(page.doctorContacts.map((item: { id: string }) => item.id)).toEqual(Array.from({ length: 200 }, (_, i) => id(i + 1)));
    const mark = decode(page.nextCursor).upper;
    await change("PUT", 201, '"1"', { name: "Dr Changed" });
    await change("DELETE", 1, '"1"');
    const last = (await read("?cursor=" + page.nextCursor)).json();
    expect(last).toMatchObject({ doctorContacts: [{ id: id(201), name: "Dr Changed" }, { id: id(202) }], tombstones: [], hasMore: false });
    expect(decode(last.nextCursor).upper).toBe(mark);
    const incremental = (await read("?since=" + last.nextCursor)).json();
    expect(incremental).toMatchObject({
      doctorContacts: [{ id: id(201), name: "Dr Changed" }],
      tombstones: [{ stableId: id(1), syncVersion: 2, deletedAt: expect.any(String) }], hasMore: false
    });

    const beginning = (await read("?since=0")).json();
    expect(beginning.doctorContacts).toHaveLength(199);
    expect(beginning.tombstones).toHaveLength(1);
    expect(beginning.hasMore).toBe(true);
    const upper = decode(beginning.nextCursor).upper;
    await change("DELETE", 202, '"1"');
    const end = (await read("?cursor=" + beginning.nextCursor)).json();
    expect(end).toMatchObject({ doctorContacts: [{ id: id(201), syncVersion: 2 }], tombstones: [], hasMore: false });
    expect(decode(end.nextCursor).upper).toBe(upper);
    expect((await read("?since=" + end.nextCursor)).json()).toMatchObject({
      doctorContacts: [], tombstones: [{ stableId: id(202), syncVersion: 2 }]
    });
  });

  it.each([
    ["doctor-contacts", "doctorContacts", deviceRecords.doctorContact, "doctorContactSyncEnabled"],
    ["operational-assets", "operationalAssets", deviceRecords.operationalAsset, "operationalAssetSyncEnabled"]
  ] as const)("uses the version-checked response for the legacy %s push", async (path, key, original, flag) => {
    const url = `/v1/sync/${path}/push`;
    const disabled = setup({ [flag]: false, writesPaused: true });
    expect((await disabled.request({ method: "POST", url, headers: operator, payload: { [key]: [original] } })).statusCode).toBe(404);
    await app!.close();
    const { request, store } = setup({ deviceRecordPushAdvertised: true });
    const push = (...envelopes: unknown[]) => request({ method: "POST", url, headers: operator, payload: { [key]: envelopes } });
    const stableId = original.sync.stableId;
    const withBase = (baseSyncVersion: number) => ({ ...original, sync: { ...original.sync, baseSyncVersion } });
    expect((await push(original, { ...original, sync: { ...original.sync, updateSource: "web" } })).json())
      .toEqual({ error: "invalid_body" });
    expect(await store.listAuditEvents()).toEqual([]);
    expect((await push(withBase(1))).json()).toEqual({
      upserted: 0, accepted: [], conflicts: [], rejected: [{ stableId, error: "unknown_base_version" }]
    });
    expect((await push(original, original)).json()).toEqual({
      upserted: 1, accepted: [{ stableId, syncVersion: 1, status: "upserted" }],
      conflicts: [], rejected: [{ stableId, error: "duplicate_stable_id" }]
    });
    expect((await push(withBase(1))).json()).toEqual({
      upserted: 0, accepted: [{ stableId, syncVersion: 1, status: "unchanged" }], conflicts: [], rejected: []
    });
    expect((await push(original)).json()).toEqual({
      upserted: 0, accepted: [], conflicts: [{ stableId, code: "sync_conflict", clientBaseSyncVersion: 0,
        serverSyncVersion: 1, conflictingFields: [] }], rejected: []
    });
  });

  it("redacts legacy push responses, invalid requests, conflicts, audit records and runtime logs", async () => {
    const logs: string[] = [];
    const { request, store } = setup({ logLevel: "info" }, { write: (line) => logs.push(line) });
    const sentinel = "private-fictional-be10-sentinel@example.test";
    const payload = { ...deviceRecords.doctorContact, record: { ...deviceRecords.doctorContact.record, emailTo: sentinel } };
    const post = (value: unknown) => request({
      method: "POST", url: "/v1/sync/doctor-contacts/push", headers: operator, payload: value as object
    });
    const accepted = await post({ doctorContacts: [payload] });
    expect(accepted.json()).toMatchObject({ upserted: 1, accepted: [{ syncVersion: 1, status: "upserted" }] });
    const conflict = await post({ doctorContacts: [payload] });
    expect(conflict.json()).toMatchObject({ upserted: 0, conflicts: [{ code: "sync_conflict" }] });
    const rejected = await post({ doctorContacts: [{ ...payload, record: { ...payload.record, email: sentinel } }] });
    expect(rejected.statusCode).toBe(400);
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify([logs, accepted.body, conflict.body, rejected.body, await store.listAuditEvents()])).not.toContain(sentinel);
  });
});
