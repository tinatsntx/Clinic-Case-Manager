import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig, type AppConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { deviceRecords, pushActor } from "./fixtures/deviceRecordPush";

const writerHeaders = { "x-dev-user": pushActor.id, "x-dev-role": pushActor.role };
const otherHeaders = { ...writerHeaders, "x-dev-user": "other-synthetic-operator" };
const buildHeader = "x-ccm-client-build";
const clientBuild = "700";
const deviceId = "synthetic-containment-phone";
const instant = "2026-11-30T14:00:00.000Z";

const deviceRoutes = [
  { resource: "patients", key: "patients", envelope: deviceRecords.patient, read: "getPatient" },
  { resource: "task-items", key: "taskItems", envelope: deviceRecords.taskItem, read: "getTaskItem" },
  { resource: "operational-assets", key: "operationalAssets", envelope: deviceRecords.operationalAsset, read: "getOperationalAsset" }
] as const;

function devicePayload({ key, envelope }: (typeof deviceRoutes)[number]) {
  return { pushContract: "version-checked-v1", [key]: [{ ...envelope, sync: { ...envelope.sync, deletedAt: null } }] };
}

const phoneRoutes = [
  ...deviceRoutes.map((route) => ({
    method: "POST" as const, url: `/v1/sync/${route.resource}/push`, payload: devicePayload(route),
    storeMethods: [route.read, "applyDeviceRecordPushWrite"] as const
  })),
  {
    method: "POST", url: "/v1/sync/cdl-cases/push",
    payload: { clientId: deviceId, changes: [] }, storeMethods: ["readSyncFeedEpoch"]
  },
  {
    method: "PUT", url: "/v1/sync/iphone-dashboard",
    payload: {
      source: "iphone_dashboard", schemaVersion: 1, capturedAt: instant, deviceId,
      counts: {
        patients: 0, openTasks: 0, dueTodayTasks: 0, casesOpen: 0, overdueCases: 0,
        reviewQueue: 0, inHouseLab: 0, overdueLab: 0, reports: 0, equipmentDue: 0,
        equipmentDueSoon: 0, assetDataMissing: 0
      }
    },
    storeMethods: ["saveIPhoneDashboardSnapshot"]
  },
  {
    method: "POST", url: "/v1/sync/pending-reviews/push",
    payload: { contractVersion: 1, recordType: "pendingReviewProjection", deviceId, capturedAt: instant, items: [] },
    storeMethods: ["replaceDeviceProjection"]
  },
  {
    method: "POST", url: "/v1/sync/pending-reviews/resolution-requests/acknowledge",
    payload: { stableIds: [deviceRecords.patient.sync.stableId] }, storeMethods: ["acknowledgeResolutionRequests"]
  }
] as const;

function makeApp(overrides: Partial<AppConfig> = {}, store = new MemoryCaseStore()) {
  return buildApp({
    config: testConfig({
      patientSyncEnabled: true, taskItemSyncEnabled: true, operationalAssetSyncEnabled: true,
      iphoneBidirectionalSyncEnabled: true, pendingReviewSyncEnabled: true,
      ...overrides
    }),
    store
  });
}

describe("BE-31 configuration", () => {
  it("defaults to disabled device push, no minimum build, and zero frozen accounts", () => {
    const config = loadConfig({});
    expect(config.deviceRecordPushAdvertised).toBe(false);
    expect(config.iphoneMinWriteBuild).toBeUndefined();
    expect(config.iphoneFrozenActorIds.size).toBe(0);
  });

  it("loads validated settings and preserves opaque, case-sensitive actor IDs", () => {
    const config = loadConfig({
      DEVICE_RECORD_PUSH_ADVERTISED: " TRUE ",
      IPHONE_MIN_WRITE_BUILD: ` ${clientBuild} `,
      IPHONE_FROZEN_ACTOR_IDS: '["Test|Account,1","Test|Account,1","test|account,1"]'
    });
    expect(config.deviceRecordPushAdvertised).toBe(true);
    expect(config.iphoneMinWriteBuild).toBe(Number(clientBuild));
    expect([...config.iphoneFrozenActorIds]).toEqual(["Test|Account,1", "test|account,1"]);
  });

  it.each([
    ["DEVICE_RECORD_PUSH_ADVERTISED", "maybe"],
    ["IPHONE_MIN_WRITE_BUILD", "0"],
    ["IPHONE_MIN_WRITE_BUILD", "-1"],
    ["IPHONE_MIN_WRITE_BUILD", "3e2"],
    ["IPHONE_MIN_WRITE_BUILD", "9007199254740992"],
    ["IPHONE_FROZEN_ACTOR_IDS", "synthetic-actor"],
    ["IPHONE_FROZEN_ACTOR_IDS", "[123]"],
    ["IPHONE_FROZEN_ACTOR_IDS", '[""]'],
    ["IPHONE_FROZEN_ACTOR_IDS", '[" synthetic-actor "]']
  ])("rejects invalid %s without echoing its value", (name, value) => {
    expect(() => loadConfig({ [name]: value })).toThrow(new RegExp(`^${name} must be `));
  });
});

describe.each(deviceRoutes)("$resource containment default", (route) => {
  it("omits the marker and refuses a valid push as a disabled route before store access", async () => {
    const store = new MemoryCaseStore();
    const app = makeApp({}, store);
    try {
      const list = await app.inject({ method: "GET", url: `/v1/sync/${route.resource}`, headers: writerHeaders });
      expect(list.statusCode).toBe(200);
      expect(list.json()).toEqual({ [route.key]: [] });

      const staff = vi.spyOn(store, "findStaffLink");
      const read = vi.spyOn(store, route.read);
      const write = vi.spyOn(store, "applyDeviceRecordPushWrite");
      const push = await app.inject({
        method: "POST", url: `/v1/sync/${route.resource}/push`, headers: writerHeaders, payload: devicePayload(route)
      });
      expect(push.statusCode).toBe(404);
      expect(push.json()).toEqual({ error: "not_found" });
      for (const spy of [staff, read, write]) expect(spy).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });
});

describe.each(phoneRoutes)("$method $url containment", ({ method, url, payload, storeMethods }) => {
  it("accepts requests without a build header when the floor is unset", async () => {
    const app = makeApp({ deviceRecordPushAdvertised: true });
    try {
      expect((await app.inject({ method, url, headers: writerHeaders, payload })).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it("refuses missing, low and malformed builds before any store access and allows the minimum build", async () => {
    const store = new MemoryCaseStore();
    const app = makeApp({ deviceRecordPushAdvertised: true, iphoneMinWriteBuild: Number(clientBuild) }, store);
    const spies = ["findStaffLink" as const, ...storeMethods].map((name) => vi.spyOn(store, name));
    try {
      for (const build of [undefined, "699", "700, 700", "700.0", "9007199254740992"]) {
        const headers = build === undefined ? writerHeaders : { ...writerHeaders, [buildHeader]: build };
        const response = await app.inject({ method, url, headers, payload });
        expect(response.statusCode).toBe(503);
        expect(response.json()).toEqual({ error: "client_build_unsupported" });
      }
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();

      const allowed = await app.inject({ method, url, headers: { ...writerHeaders, [buildHeader]: clientBuild }, payload });
      expect(allowed.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it("freezes the authenticated actor before store access and allows another actor", async () => {
    const store = new MemoryCaseStore();
    const app = makeApp({ deviceRecordPushAdvertised: true, iphoneFrozenActorIds: new Set([pushActor.id]) }, store);
    const spies = ["findStaffLink" as const, ...storeMethods].map((name) => vi.spyOn(store, name));
    try {
      const frozen = await app.inject({ method, url, headers: writerHeaders, payload });
      expect(frozen.statusCode).toBe(503);
      expect(frozen.json()).toEqual({ error: "account_writes_frozen" });
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();

      expect((await app.inject({ method, url, headers: otherHeaders, payload })).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});

it("keeps web writes and phone pulls available to the same actor without a build header", async () => {
  const app = makeApp({
    iphoneMinWriteBuild: Number(clientBuild), iphoneFrozenActorIds: new Set([pushActor.id])
  });
  const { patient } = deviceRecords;
  try {
    const webWrite = await app.inject({
      method: "POST", url: "/v1/sync/patients", headers: writerHeaders,
      payload: { ...patient, sync: { ...patient.sync, updateSource: "web", deletedAt: null } }
    });
    expect(webWrite.statusCode).toBe(201);

    const webCommand = await app.inject({
      method: "POST", url: "/v1/sync/pending-reviews/resolution-requests", headers: writerHeaders,
      payload: {
        contractVersion: 1, recordType: "pendingReviewResolutionRequest",
        stableId: patient.sync.stableId, choice: "use-web", requestedAt: instant, requestedByUserId: pushActor.id
      }
    });
    expect(webCommand.statusCode).toBe(200);

    const pull = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/pull", headers: writerHeaders, payload: { clientId: deviceId }
    });
    expect(pull.statusCode).toBe(200);
  } finally {
    await app.close();
  }
});
