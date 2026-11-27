import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";

// The case route's 404 carries a reason; the global not-found handler's does not,
// so clients can tell a missing case from an unrouted path before acting on absence.
describe("GET /v1/cdl-cases/:id not-found reason", () => {
  it("distinguishes a missing case from an unrouted path", async () => {
    const app = buildApp({ config: testConfig(), store: new MemoryCaseStore() });
    try {
      const headers = { "x-dev-user": "synthetic-operator", "x-dev-role": "operator" };
      const missing = await app.inject({ method: "GET", url: "/v1/cdl-cases/00000000-0000-4000-8000-00000000abcd", headers });
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toEqual({ error: "not_found", reason: "case_not_found" });
      const unrouted = await app.inject({ method: "GET", url: "/v1/cdl-cases-unrouted/synthetic", headers });
      expect(unrouted.statusCode).toBe(404);
      expect(unrouted.json()).toEqual({ error: "not_found" });
    } finally {
      await app.close();
    }
  });
});
