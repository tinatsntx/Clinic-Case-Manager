import { afterEach, expect, it, vi } from "vitest";
import { createApiClient } from "../api/client";

afterEach(() => vi.unstubAllGlobals());

it("preserves legacy audit URLs and encodes opaque cursors on paged URLs", async () => {
  const baseUrl = "https://synthetic.example";
  const client = createApiClient({ baseUrl, getSession: () => null, devAuthEnabled: false, authMode: "token" });
  const page = { data: [], nextCursor: "next" };
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(page))));
  vi.stubGlobal("fetch", fetch);
  const path = baseUrl + "/v1/audit/cdl-cases";
  const id = "00000000-0000-4000-8000-000000000123";
  const cursor = "opaque+/&=";

  await expect(client.auditForCase(id)).resolves.toEqual(page);
  await expect(client.auditForCase(id, {})).resolves.toEqual(page);
  await expect(client.auditForCase(id, { cursor })).resolves.toEqual(page);
  await expect(client.listSyncConflictAudit()).resolves.toEqual(page);
  await expect(client.listSyncConflictAudit(cursor)).resolves.toEqual(page);

  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    `${path}/${id}`,
    `${path}/${id}?limit=50`,
    `${path}/${id}?limit=50&cursor=opaque%2B%2F%26%3D`,
    `${path}?limit=50`,
    `${path}?limit=50&cursor=opaque%2B%2F%26%3D`
  ]);
});
