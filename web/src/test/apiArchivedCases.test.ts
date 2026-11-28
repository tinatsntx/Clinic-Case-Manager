import { afterEach, expect, it, vi } from "vitest";
import { createApiClient } from "../api/client";

afterEach(() => vi.unstubAllGlobals());

it("uses the archived list and detail endpoints with the server page size and encoded cursor", async () => {
  const baseUrl = "https://synthetic.example";
  const client = createApiClient({ baseUrl, getSession: () => null, devAuthEnabled: false, authMode: "token" });
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response("{}")));
  vi.stubGlobal("fetch", fetch);
  const path = baseUrl + "/v1/archived-cdl-cases";
  const id = "00000000-0000-4000-8000-000000000123";

  await client.listArchivedCases();
  await client.listArchivedCases("opaque+/&=");
  await client.getArchivedCase(id);

  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    `${path}?limit=50`,
    `${path}?limit=50&cursor=opaque%2B%2F%26%3D`,
    `${path}/${id}`
  ]);
});
