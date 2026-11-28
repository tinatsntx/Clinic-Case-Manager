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

  const ciEnv = {
    NODE_ENV: "production",
    CI: "true",
    DATABASE_URL: "postgresql://synthetic_bootstrap@127.0.0.1:55439/ccm_clinic_ci",
    AUTH_MODE: "token",
    SYNC_API_TOKEN: "fictional-ci-token-for-support-drill-tests",
    SYNC_API_ACTOR_ID: "fictional-ci-admin",
    CORS_ORIGIN: "https://clinic-ci.invalid"
  };

  it.each([
    { PHI_PRODUCTION_RESOURCE_CONFIRMATION: "true" },
    { PHI_OWNER_GO_NO_GO_CONFIRMED: "true" },
    { CORS_ORIGIN: "https://www.cliniccasemanager.app", RENDER_SERVICE_NAME: "clinic-case-manager-sync-backend-prod-rehearsal" },
    { RENDER_EXTERNAL_HOSTNAME: "clinic-case-manager-sync-backend.onrender.com" },
    { DATABASE_URL: ciEnv.DATABASE_URL + "?host=example-phi.invalid" },
    { DATABASE_URL: ciEnv.DATABASE_URL + "?user=ccm_sync_phi" },
    { DATABASE_URL: ciEnv.DATABASE_URL + "?%68ost=example-phi.invalid&%75ser=ccm_sync_phi" },
    { DATABASE_URL: "postgresql://synthetic_bootstrap@127.0.0.1/spare_database" },
    { CI: undefined }
  ])("refuses the enabled drill outside the exact CI target (%j)", (overrides) => {
    expect(() => loadConfig({ ...ciEnv, ...overrides, SUPPORT_FAILURE_DRILL_ENABLED: "true" }))
      .toThrow("support_drill_forbidden");
    expect(loadConfig({ ...ciEnv, ...overrides, SUPPORT_FAILURE_DRILL_ENABLED: "false" }).supportFailureDrillEnabled)
      .toBe(false);
  });

  it("accepts the enabled flag in the clinic CI log exercise", () => {
    expect(loadConfig({ ...ciEnv, SUPPORT_FAILURE_DRILL_ENABLED: "true" }).supportFailureDrillEnabled).toBe(true);
  });

  it("requires isolated staging or CI even outside production mode", () => {
    expect(() => loadConfig({ NODE_ENV: "development", SUPPORT_FAILURE_DRILL_ENABLED: "true" }))
      .toThrow("support_drill_forbidden");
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
