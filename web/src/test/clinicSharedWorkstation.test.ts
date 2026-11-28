import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error The browser runner is plain Node ESM.
import * as runner from "../../scripts/clinic-shared-workstation.mjs";

const label = "ccm-caseproof-synthetic-staging";

describe("clinic shared workstation runner", () => {
  it("checks D12 recovery by account switch, explicit deletion, and expiry", () => {
    expect(runner.SHARED_WORKSTATION_PLAN).toEqual([
      "8: switch accounts from an idle lock and recover the original account's draft",
      "8: confirm explicit sign-out warns and deletes the original account's draft",
      "15: expire an active session mid-edit and resume after fresh sign-in"
    ]);
  });

  it("restricts the stack to loopback and puts optional screenshots under RUNNER_TEMP", () => {
    const env = { CASEPROOF_SYNTHETIC_STAGING_LABEL: label };
    expect(runner.resolveSharedWorkstationConfig(env)).toMatchObject({
      webOrigin: "http://localhost:5174", backendOrigin: "http://localhost:8789",
      channel: "chrome", failureScreenshotDir: null
    });
    const runnerTemp = resolve("runner-temp");
    expect(runner.resolveSharedWorkstationConfig({ ...env, RUNNER_TEMP: runnerTemp }).failureScreenshotDir)
      .toBe(resolve(runnerTemp, "clinic-shared-workstation"));
    expect(runner.resolveSharedWorkstationConfig({ ...env, RUNNER_TEMP: "relative" }).failureScreenshotDir).toBeNull();
    expect(() => runner.resolveSharedWorkstationConfig({})).toThrow();
    expect(() => runner.resolveSharedWorkstationConfig({ ...env, NODE_ENV: "production" })).toThrow();
    expect(() => runner.resolveSharedWorkstationConfig({ ...env, CLINIC_DESK_LOOP_BACKEND_URL: "http://other.invalid" })).toThrow();
  });

  it("allows only expected synthetic requests and blocks case writes and outbound traffic", () => {
    const config = runner.resolveSharedWorkstationConfig({ CASEPROOF_SYNTHETIC_STAGING_LABEL: label });
    const allows = (method: string, origin: string, path: string, body?: string) =>
      runner.allowsWorkstationRequest(config, method, origin + path, body);
    expect(allows("GET", config.webOrigin, "/auth/callback?code=fictional")).toBe(true);
    expect(allows("GET", config.webOrigin, "/signed-out")).toBe(true);
    expect(allows("GET", config.webOrigin, "/version.json")).toBe(true);
    expect(allows("GET", config.backendOrigin, "/health")).toBe(true);
    expect(allows("GET", config.backendOrigin, "/synthetic-oidc/authorize?prompt=login")).toBe(true);
    expect(allows("POST", config.backendOrigin, "/synthetic-oidc/token")).toBe(true);
    expect(allows("GET", config.backendOrigin, "/synthetic-oidc/end-session")).toBe(true);
    expect(allows("POST", config.backendOrigin, "/v1/ai/extract-case", "{}")).toBe(true);
    expect(allows("POST", config.backendOrigin, "/v1/ai/extract-case", '{"draft":"fictional"}')).toBe(false);
    expect(allows("POST", config.backendOrigin, "/v1/cdl-cases")).toBe(false);
    expect(allows("PUT", config.backendOrigin, "/v1/cdl-cases/fictional")).toBe(false);
    expect(allows("GET", config.backendOrigin, "/v1/exports/backend-data")).toBe(false);
    expect(allows("GET", "https://outside.invalid", "/auth/callback")).toBe(false);
  });

  it("prints only bounded step labels, even when an error contains private values", () => {
    const input = "FICTIONAL, Q1234 actor@example.invalid";
    expect(runner.workstationFailure(0, new Error(input))).toBe(
      "Clinic shared workstation: FAIL " + runner.SHARED_WORKSTATION_PLAN[0] + "\n"
    );
    expect(runner.workstationFailure(input)).toBe("Clinic shared workstation: FAIL synthetic stack or browser setup\n");
    const source = readFileSync(resolve("scripts/clinic-shared-workstation.mjs"), "utf8");
    expect(source).not.toMatch(/console\.|upload-artifact|setInputFiles/u);
  });

  it("requires the Chrome step even after another synthetic staging step fails", () => {
    const workflow = readFileSync(resolve("../.github/workflows/web-sync-ci.yml"), "utf8").replace(/\r\n/gu, "\n");
    const check = "- name: Exercise clinic shared workstation in Chrome";
    const after = workflow.indexOf(check);
    expect(after).toBeGreaterThan(workflow.indexOf("- name: Exercise clinic desk loop in Chrome"));
    expect(workflow.indexOf("- name: Review synthetic staging logs")).toBeGreaterThan(after);
    expect(workflow.split(check)).toHaveLength(2);
    expect(workflow.slice(after, workflow.indexOf("\n      - name:", after + 1))).toBe([
      check,
      "        if: $" + "{{ !cancelled() }}",
      "        working-directory: web",
      "        env:",
      "          CLINIC_DESK_LOOP_BROWSER_CHANNEL: chrome",
      "        run: node scripts/clinic-shared-workstation.mjs",
      ""
    ].join("\n"));
  });
});
