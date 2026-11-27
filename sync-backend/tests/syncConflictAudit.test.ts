import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";
import type { AuditEvent } from "../src/types";

const viewerHeaders = {
  "x-dev-user": "synthetic-viewer",
  "x-dev-role": "viewer"
};

function conflictEvent(number: number, timestamp: string, overrides: Partial<AuditEvent> = {}): AuditEvent {
  return {
    id: `00000000-0000-0000-0000-${String(number).padStart(12, "0")}`,
    actorId: "synthetic-iphone",
    role: "operator",
    action: "iphone_sync_conflict",
    recordId: `00000000-0000-0000-0000-${String(9000 + number).padStart(12, "0")}`,
    sourceClient: "synthetic-iphone-device",
    timestamp,
    changedFields: ["operation:upsert", "reason:stale_base", "status", "receivedFromCdlAt"],
    ...overrides
  };
}

async function appWithEvents(events: AuditEvent[]) {
  const seed = syntheticSeedCases[0];
  const store = new MemoryCaseStore(events.map(({ recordId }) => ({
    ...seed,
    record: { ...seed.record, id: recordId },
    sync: { ...seed.sync, stableId: recordId }
  })));
  for (const event of events) {
    await store.addAuditEvent(event);
  }
  return buildApp({ config: testConfig(), store });
}

describe("sync conflict audit listing", () => {
  it("lists only iPhone sync conflict events, newest first", async () => {
    const app = await appWithEvents([
      conflictEvent(1, "2026-06-09T15:00:00.000Z"),
      conflictEvent(2, "2026-06-10T09:00:00.000Z"),
      conflictEvent(3, "2026-06-08T12:00:00.000Z", { action: "update", changedFields: ["status"] })
    ]);

    const response = await app.inject({ method: "GET", url: "/v1/audit/cdl-cases", headers: viewerHeaders });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data).toHaveLength(2);
    expect(data.map((event: AuditEvent) => event.timestamp)).toEqual([
      "2026-06-10T09:00:00.000Z",
      "2026-06-09T15:00:00.000Z"
    ]);
    expect(data[0].action).toBe("iphone_sync_conflict");
    expect(data[0].changedFields).toContain("reason:stale_base");
  });

  it("respects the limit parameter", async () => {
    const app = await appWithEvents([
      conflictEvent(1, "2026-06-09T15:00:00.000Z"),
      conflictEvent(2, "2026-06-10T09:00:00.000Z")
    ]);

    const response = await app.inject({ method: "GET", url: "/v1/audit/cdl-cases?limit=1", headers: viewerHeaders });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toHaveLength(1);
    expect(response.json().data[0].timestamp).toBe("2026-06-10T09:00:00.000Z");
  });

  it("rejects malformed limit values and unknown query keys", async () => {
    const app = await appWithEvents([]);

    for (const url of ["/v1/audit/cdl-cases?limit=0", "/v1/audit/cdl-cases?limit=999", "/v1/audit/cdl-cases?nope=1"]) {
      const response = await app.inject({ method: "GET", url, headers: viewerHeaders });
      expect(response.statusCode).toBe(400);
    }
  });

  it("returns an empty list when no conflicts are recorded", async () => {
    const app = await appWithEvents([]);

    const response = await app.inject({ method: "GET", url: "/v1/audit/cdl-cases", headers: viewerHeaders });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual([]);
  });
});
