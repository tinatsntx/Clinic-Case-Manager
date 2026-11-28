import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";

const drill = "/v1/support/failure-drill";
const admin = { "x-dev-role": "admin", "x-dev-user": "fixture-admin" };
const fixturePatient = "LOGSENTINEL, Z0120";
const fixtureCredential = "LOGSENTINEL-DRILL-CREDENTIAL";

describe("support failure drill", () => {
  it("is off by default even for an admin", async () => {
    expect(loadConfig({}).supportFailureDrillEnabled).toBe(false);
    const app = buildApp({ config: testConfig() });
    try {
      const response = await app.inject({ method: "POST", url: drill, headers: admin });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    } finally {
      await app.close();
    }
  });

  it.each([
    { PHI_PRODUCTION_RESOURCE_CONFIRMATION: "true" },
    { PHI_OWNER_GO_NO_GO_CONFIRMED: "true" },
    { CORS_ORIGIN: "https://practice.example, https://www.cliniccasemanager.app" },
    { DATABASE_URL: "postgresql://127.0.0.1/ccm_sync_phi_production" },
    { PGDATABASE: "ccm_sync_phi_production" },
    { RENDER_EXTERNAL_HOSTNAME: "clinic-case-manager-sync-backend-phi-production.onrender.com" }
  ])("refuses the enabled drill with PHI production markers (%j)", (env) => {
    expect(() => loadConfig({ ...env, SUPPORT_FAILURE_DRILL_ENABLED: "true" }))
      .toThrow(/SUPPORT_FAILURE_DRILL_ENABLED must be false/);
    expect(loadConfig({ ...env, SUPPORT_FAILURE_DRILL_ENABLED: "false" }).supportFailureDrillEnabled).toBe(false);
  });

  it("accepts the enabled flag in synthetic configuration", () => {
    expect(loadConfig({ SUPPORT_FAILURE_DRILL_ENABLED: "true" }).supportFailureDrillEnabled).toBe(true);
  });

  it.each([
    ["unauthenticated with spoofed dev headers", admin, 401],
    ["viewer", { ...admin, "x-dev-role": "viewer" }, 403],
    ["operator", { ...admin, "x-dev-role": "operator" }, 403]
  ] as const)("rejects %s before running the drill", async (_name, headers, statusCode) => {
    const lines: string[] = [];
    const app = buildApp({
      config: testConfig({ supportFailureDrillEnabled: true, devAuthEnabled: statusCode !== 401, logLevel: "info" }),
      logStream: { write: (line) => lines.push(line) }
    });
    try {
      const response = await app.inject({ method: "POST", url: drill, headers });
      expect(response.statusCode).toBe(statusCode);
      expect(lines.some((line) => line.includes("support_failure_drill"))).toBe(false);
    } finally {
      await app.close();
    }
  });

  it("returns one correlated, bounded failure with no raw exception or fixture data", async () => {
    const lines: string[] = [];
    const config = testConfig({ supportFailureDrillEnabled: true, logLevel: "info" });
    const app = buildApp({ config, logStream: { write: (line) => lines.push(line) } });
    try {
      const response = await app.inject({
        method: "POST",
        url: drill,
        headers: { ...admin, "x-import-session-code": fixtureCredential },
        payload: { patientIdentifier: fixturePatient, credential: fixtureCredential }
      });
      const requestId = response.headers["x-request-id"];
      expect(response.statusCode).toBe(500);
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/u);
      expect(response.json()).toEqual({ error: "internal_server_error", requestId, failureCode: "support_failure_drill" });

      const errors = lines.map((line) => JSON.parse(line)).filter((entry) => entry.level >= 40);
      expect(errors).toEqual([{
        level: 50,
        time: expect.any(Number),
        reqId: requestId,
        buildCommit: config.buildCommit,
        component: "support",
        operation: "failure_drill",
        failureCode: "support_failure_drill",
        msg: "support_failure_drill"
      }]);
      expect(lines.join("")).not.toMatch(/logsentinel|"stack"|"err"/iu);
    } finally {
      await app.close();
    }
  });
});
