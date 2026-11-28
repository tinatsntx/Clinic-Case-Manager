import type { FastifyInstance } from "fastify";
import { beforeAll, expect, it } from "vitest";
import type { CaseStore } from "../../src/db/types";
import { syntheticSeedCases } from "../../src/db/seedData";
import type { AuditEvent } from "../../src/types";

const base = "/v1/audit/cdl-cases";
const uuid = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
const nil = "00000000-0000-0000-0000-000000000000";
const active = uuid(600);
const archived = uuid(601);
const tied = uuid(602);
const activeUrl = `${base}/${active}`;
const timestamp = "2026-06-10T09:00:00.000Z";

function event(id: number, recordId: string, overrides: Partial<AuditEvent> = {}): AuditEvent {
  return {
    id: uuid(id),
    recordId,
    timestamp,
    actorId: "synthetic-audit-writer",
    role: "operator",
    action: "iphone_sync_conflict",
    sourceClient: "synthetic-phone",
    changedFields: ["status"],
    ...overrides
  };
}

const activeHistory = Array.from({ length: 502 }, (_, index) => event(index + 1, active, {
  timestamp: new Date(Date.parse(timestamp) - index * 1000).toISOString(),
  action: index < 51 ? "iphone_sync_conflict" : "update"
}));
const archiveEvent = event(600, archived, { timestamp: "2026-06-11T09:00:00.000Z" });
const tiedEvents = [
  event(601, tied, { action: "update" }),
  event(603, tied, { action: "update" }),
  event(602, tied, { action: "update" })
];

export function auditPagingContract(getContext: () => { app: FastifyInstance; store: CaseStore }) {
  beforeAll(async () => {
    const { store } = getContext();
    const seed = syntheticSeedCases[0];
    for (const id of [active, archived, tied]) {
      await store.saveCase({
        ...seed,
        record: { ...seed.record, id },
        sync: { ...seed.sync, stableId: id, deletedAt: id === archived ? timestamp : null }
      });
    }
    for (const row of [...activeHistory, archiveEvent, ...tiedEvents, event(604, nil, { action: "iphone_sync_push" })]) {
      await store.addAuditEvent(row);
    }
  }, 30_000);

  function request(url: string, role = "viewer", user = "synthetic-audit-reader") {
    return getContext().app.inject({
      method: "GET",
      url,
      headers: { "x-dev-user": user, "x-dev-role": role }
    });
  }

  async function page(url: string, role?: string) {
    const result = await request(url, role);
    expect(result.statusCode).toBe(200);
    return result.json<{ data: AuditEvent[]; nextCursor: string | null }>();
  }

  it("preserves unpaged history and applies the 500-row default after a cursor", async () => {
    expect(await page(activeUrl)).toEqual({ data: activeHistory, nextCursor: null });
    const first = await page(`${activeUrl}?limit=1`);
    expect(first).toEqual({ data: activeHistory.slice(0, 1), nextCursor: expect.any(String) });
    const middle = await page(`${activeUrl}?cursor=${first.nextCursor}`);
    expect(middle).toEqual({ data: activeHistory.slice(1, 501), nextCursor: expect.any(String) });
    expect(await page(`${activeUrl}?limit=500&cursor=${middle.nextCursor}`))
      .toEqual({ data: activeHistory.slice(501), nextCursor: null });
  });

  it("preserves the default conflict rows and continues from the last returned tuple", async () => {
    const first = await page(base);
    expect(first).toEqual({ data: activeHistory.slice(0, 50), nextCursor: expect.any(String) });
    expect(await page(`${base}?cursor=${first.nextCursor}`))
      .toEqual({ data: activeHistory.slice(50, 51), nextCursor: null });
    expect(await page(`${base}?limit=100`))
      .toEqual({ data: activeHistory.slice(0, 51), nextCursor: null });
  });

  it("breaks timestamp ties by descending ID across page boundaries", async () => {
    const url = `${base}/${tied}?limit=1`;
    const first = await page(url);
    const second = await page(`${url}&cursor=${first.nextCursor}`);
    const third = await page(`${url}&cursor=${second.nextCursor}`);
    expect([...first.data, ...second.data, ...third.data]).toEqual([tiedEvents[1], tiedEvents[2], tiedEvents[0]]);
    expect(third.nextCursor).toBeNull();
  });

  it("filters archived history before paging and rejects the nil metadata case for every role", async () => {
    for (const role of ["viewer", "operator", "admin"]) {
      const expectedArchive = role === "admin" ? [archiveEvent] : [];
      expect(await page(`${base}/${archived}`, role)).toEqual({ data: expectedArchive, nextCursor: null });
      expect(await page(`${base}/${archived}?limit=1`, role)).toEqual({ data: expectedArchive, nextCursor: null });
      const first = await page(`${base}?limit=1`, role);
      expect(first.data).toEqual(role === "admin" ? [archiveEvent] : activeHistory.slice(0, 1));
      expect((await page(`${base}?limit=1&cursor=${first.nextCursor}`, role)).data)
        .toEqual(role === "admin" ? activeHistory.slice(0, 1) : activeHistory.slice(1, 2));

      for (const query of ["", "?limit=1"]) {
        const result = await request(`${base}/${nil}${query}`, role);
        expect(result.statusCode).toBe(400);
        expect(result.json().error).toBe("validation_failed");
      }
    }
  });

  it("rejects invalid, duplicated, and out-of-range parameters with validation_failed", async () => {
    for (const [url, max] of [[base, 100], [activeUrl, 500]] as const) {
      for (const query of [
        "limit=0", `limit=${max + 1}`, "limit=1e1", "limit=1.0", "limit=0x10", "limit=%201",
        "limit=1&limit=2", "cursor=", "cursor=aa&cursor=bb", "cursor=%2B", "cursor=YQ", "extra=1"
      ]) {
        const result = await request(`${url}?${query}`);
        expect(result.statusCode, query).toBe(400);
        expect(result.json().error).toBe("validation_failed");
      }
    }
  });

  it("rejects cursors across endpoints, cases, roles and authenticated identities", async () => {
    const first = await page(`${activeUrl}?limit=1`);
    const cursor = `?cursor=${first.nextCursor}`;
    const decoded = JSON.parse(Buffer.from(first.nextCursor!, "base64url").toString("utf8"));
    const invalidTimestamp = Buffer.from(JSON.stringify({ ...decoded, timestamp: "0000-01-01T00:00:00.000000Z" }))
      .toString("base64url");
    const results = await Promise.all([
      request(base + cursor),
      request(`${base}/${tied}${cursor}`),
      request(activeUrl + cursor, "admin"),
      request(activeUrl + cursor, "viewer", "synthetic-other-reader"),
      request(activeUrl + cursor + "%3D"),
      request(`${activeUrl}?cursor=${invalidTimestamp}`)
    ]);
    for (const result of results) {
      expect(result.statusCode).toBe(400);
      expect(result.json().error).toBe("validation_failed");
    }
  });
}
