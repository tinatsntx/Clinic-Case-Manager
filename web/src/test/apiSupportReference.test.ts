import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../api/client";

const requestId = "abcdef12-3456-4789-abcd-ef1234567890";
const api = createApiClient({ baseUrl: "https://synthetic.example", getSession: () => null, devAuthEnabled: false, authMode: "token" });

afterEach(() => vi.unstubAllGlobals());

describe("support metadata on API failures", () => {
  it.each([undefined, "fictional patient id"])("falls back to the response body when the ID header is %s", async (header) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      requestId, failureCode: "cdl_sync_pull_failed"
    }), { status: 500, headers: header ? { "X-Request-Id": header } : undefined })));

    await expect(api.health()).rejects.toMatchObject({ status: 500, requestId, failureCode: "cdl_sync_pull_failed" });
  });

  it("uses a valid header even when the response body is unreadable", async () => {
    const response = new Response("synthetic failure", { status: 500, headers: { "X-Request-Id": requestId } });
    vi.spyOn(response, "text").mockRejectedValue(new TypeError("Body could not be read"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));

    await expect(api.health()).rejects.toMatchObject({ status: 500, requestId, failureCode: undefined });
  });

  it("ignores malformed UUIDs even if a recognized code is present", async () => {
    const malformed = "abcdef12-3456-4789-zbcd-ef1234567890";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      requestId: malformed, failureCode: "unexpected_error"
    }), { status: 500, headers: { "X-Request-Id": malformed } })));

    await expect(api.health()).rejects.toMatchObject({ status: 500, requestId: undefined });
  });

  it.each(["Fictional Patient", "fictional_patient", "x".repeat(65)])(
    "ignores a failure code outside the bounded vocabulary (%s)",
    async (failureCode) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
        requestId, failureCode
      }), { status: 500 })));

      await expect(api.health()).rejects.toMatchObject({ status: 500, requestId, failureCode: undefined });
    }
  );
});
