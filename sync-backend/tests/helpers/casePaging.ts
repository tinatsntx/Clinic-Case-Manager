import type { FastifyInstance } from "fastify";
import { beforeAll, expect, it } from "vitest";
import { syntheticSeedCases } from "../../src/db/seedData";
import type { CaseStore } from "../../src/db/types";
import type { CDLCaseSyncEnvelope } from "../../src/types";

export const activeCasesPath = "/v1/cdl-cases";
export const archivedCasesPath = "/v1/archived-cdl-cases";
export const caseId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

export function pagingCase(index: number, deletedAt: string | null = null): CDLCaseSyncEnvelope {
  const seed = syntheticSeedCases[0];
  const id = caseId(index);
  return {
    ...seed,
    record: { ...seed.record, id },
    sync: {
      ...seed.sync,
      stableId: id,
      deletedAt,
      updatedAt: new Date(Date.UTC(2026, 5, 30, 0, 0, -index)).toISOString()
    }
  };
}

const activeIds = Array.from({ length: 53 }, (_, index) => caseId(53 - index));
const archivedIds = [caseId(101), caseId(103), caseId(102),
  ...Array.from({ length: 50 }, (_, index) => caseId(153 - index))];

export function casePagingContract(getContext: () => {
  app: FastifyInstance;
  store: CaseStore;
  advanceEpoch: () => void | Promise<void>;
}) {
  beforeAll(async () => {
    const { store } = getContext();
    for (let index = 1; index <= 53; index++) {
      await store.saveCase(pagingCase(index));
      await store.saveCase(pagingCase(index + 100,
        index === 1 ? "2026-06-11T09:00:00.123999Z" :
          index <= 3 ? "2026-06-11T09:00:00.123001Z" : "2026-06-10T09:00:00.000Z"));
    }
  }, 30_000);

  function request(url: string, role = "admin", user = "synthetic-case-reader") {
    return getContext().app.inject({
      method: "GET", url, headers: { "x-dev-user": user, "x-dev-role": role }
    });
  }

  async function page(url: string, role?: string) {
    const response = await request(url, role);
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    return response.json<{ data: CDLCaseSyncEnvelope[]; nextCursor: string | null }>();
  }

  const ids = (data: CDLCaseSyncEnvelope[]) => data.map(({ sync }) => sync.stableId);

  it("keeps the unpaged response and legacy ordering for all roles", async () => {
    const expected = { data: await getContext().store.listCases() };
    expect(ids(expected.data)).toEqual([...activeIds].reverse());
    for (const role of ["viewer", "operator", "admin"]) {
      expect(await page(activeCasesPath, role)).toEqual(expected);
      expect(await page(activeCasesPath + "?unused=legacy", role)).toEqual(expected);
    }
  });

  it("pages active cases by descending xid and allows a cursor-only continuation", async () => {
    const first = await page(activeCasesPath + "?limit=1", "viewer");
    expect(ids(first.data)).toEqual(activeIds.slice(0, 1));
    expect(first.nextCursor).toEqual(expect.any(String));
    const middle = await page(`${activeCasesPath}?cursor=${first.nextCursor}`, "viewer");
    expect(ids(middle.data)).toEqual(activeIds.slice(1, 51));
    const last = await page(`${activeCasesPath}?limit=100&cursor=${middle.nextCursor}`, "viewer");
    expect(ids(last.data)).toEqual(activeIds.slice(51));
    expect(last.nextCursor).toBeNull();
  });

  it("pages only archived cases by timestamp and descending ID at microsecond boundaries", async () => {
    const first = await page(archivedCasesPath);
    expect(ids(first.data)).toEqual(archivedIds.slice(0, 50));
    const last = await page(`${archivedCasesPath}?cursor=${first.nextCursor}`);
    expect(ids(last.data)).toEqual(archivedIds.slice(50));
    expect(last.nextCursor).toBeNull();
    const top = await page(archivedCasesPath + "?limit=1");
    const next = await page(`${archivedCasesPath}?limit=1&cursor=${top.nextCursor}`);
    const tied = await page(`${archivedCasesPath}?limit=1&cursor=${next.nextCursor}`);
    expect(ids([...top.data, ...next.data, ...tied.data])).toEqual(archivedIds.slice(0, 3));
  });

  it("rejects malformed or out-of-scope paging parameters", async () => {
    for (const path of [activeCasesPath, archivedCasesPath]) {
      for (const query of [
        "limit=0", "limit=101", "limit=1.5", "limit=1e1", "limit=%201", "limit=1&limit=2",
        "cursor=", "cursor=YQ", "cursor=YQ&cursor=Yg", "limit=2&extra=1"
      ]) {
        const response = await request(`${path}?${query}`);
        expect(response.statusCode, query).toBe(400);
        expect(response.json().error).toBe("validation_failed");
      }
    }

    const active = await page(activeCasesPath + "?limit=1");
    const archived = await page(archivedCasesPath + "?limit=1");
    const query = "?cursor=" + active.nextCursor;
    const decoded = JSON.parse(Buffer.from(active.nextCursor!, "base64url").toString("utf8"));
    const oversizedXid = Buffer.from(JSON.stringify({ ...decoded, xid: "18446744073709551616" })).toString("base64url");
    for (const response of await Promise.all([
      request(archivedCasesPath + query),
      request(activeCasesPath + "?cursor=" + archived.nextCursor),
      request(activeCasesPath + query, "viewer"),
      request(activeCasesPath + query, "admin", "synthetic-other-case-reader"),
      request(activeCasesPath + "?cursor=" + oversizedXid),
      request("/v1/audit/cdl-cases" + query)
    ])) {
      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe("validation_failed");
    }
  });

  it("expires an active cursor after rebaseline and keeps archived cursors valid", async () => {
    const active = await page(activeCasesPath + "?limit=1");
    const archived = await page(archivedCasesPath + "?limit=1");
    await getContext().advanceEpoch();

    const expired = await request(`${activeCasesPath}?cursor=${active.nextCursor}`);
    expect(expired.statusCode).toBe(400);
    expect(expired.json()).toEqual({ error: "paging_cursor_expired" });
    expect((await page(activeCasesPath + "?limit=1")).nextCursor).not.toBe(active.nextCursor);
    const archiveContinuation = await page(`${archivedCasesPath}?limit=1&cursor=${archived.nextCursor}`);
    expect(ids(archiveContinuation.data)).toEqual(archivedIds.slice(1, 2));
  });
}
