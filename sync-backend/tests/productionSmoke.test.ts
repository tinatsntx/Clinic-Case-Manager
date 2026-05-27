import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type SmokeModule = typeof import("../../scripts/web-sync-production-smoke.mjs");

async function loadSmoke(): Promise<SmokeModule> {
  return import("../../scripts/web-sync-production-smoke.mjs") as Promise<SmokeModule>;
}

function validEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    SMOKE_WEB_URL: "https://clinic-case-manager-web-synthetic-staging.example.invalid",
    SMOKE_BACKEND_URL: "https://clinic-case-manager-sync-backend-synthetic-staging.example.invalid",
    SMOKE_API_TOKEN: "synthetic-token-value-000000",
    SMOKE_EXPECTED_AUTH_MODE: "token",
    SMOKE_EXPECTED_ROLE: "viewer",
    SMOKE_SKIP_WRITE_TESTS: "true",
    SMOKE_EXPECT_SYNTHETIC_ONLY: "true",
    ...overrides
  };
}

function failureNames(result: { failures: Array<{ name: string }> }) {
  return result.failures.map((failure) => failure.name);
}

describe("web sync production smoke runner", () => {
  it("lets env-file values override ambient process env values", async () => {
    const { loadEnvFile, mergeSmokeEnv, validateSmokeEnv } = await loadSmoke();
    const dir = mkdtempSync(join(tmpdir(), "ccm-smoke-env-"));
    const envFile = join(dir, "smoke.env");
    writeFileSync(envFile, [
      "SMOKE_EXPECTED_AUTH_MODE=oidc",
      "SMOKE_API_TOKEN=",
      "SMOKE_OIDC_ACCESS_TOKEN=file-oidc-token"
    ].join("\n"));

    const merged = mergeSmokeEnv(validEnv({
      SMOKE_EXPECTED_AUTH_MODE: "token",
      SMOKE_API_TOKEN: "ambient-token"
    }), loadEnvFile(envFile));
    const result = validateSmokeEnv(merged);

    expect(result.ok).toBe(true);
    expect(result.expectedAuthMode).toBe("oidc");
    expect(result.authToken).toBe("file-oidc-token");
  });

  it("fails when required env values are missing", async () => {
    const { validateSmokeEnv } = await loadSmoke();

    const result = validateSmokeEnv({});

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(expect.arrayContaining([
      "SMOKE_WEB_URL",
      "SMOKE_BACKEND_URL",
      "SMOKE_EXPECTED_AUTH_MODE"
    ]));
  });

  it("fails invalid URLs", async () => {
    const { validateSmokeEnv } = await loadSmoke();

    const result = validateSmokeEnv(validEnv({ SMOKE_WEB_URL: "not a url" }));

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("SMOKE_WEB_URL");
  });

  it("redacts bearer tokens, raw tokens, JWTs, and database URLs", async () => {
    const { redactSensitive } = await loadSmoke();
    const secret = "super-secret-smoke-token";
    const jwt = ["eyJaaaaaaaaaaa", "bbbbbbbbbbbbb", "ccccccccccccc"].join(".");
    const dbUrl = "postgres://" + "user:password" + "@host.example.invalid/db";
    const text = `Bearer ${secret} ${secret} ${jwt} ${dbUrl}`;

    const redacted = redactSensitive(text, [secret]);

    expect(redacted).not.toContain(secret);
    expect(redacted).not.toContain(jwt);
    expect(redacted).not.toContain("password");
    expect(redacted).toContain("Bearer REDACTED");
  });

  it("skips write tests unless explicitly enabled", async () => {
    const { buildSmokePlan } = await loadSmoke();

    const plan = buildSmokePlan(validEnv({ SMOKE_SKIP_WRITE_TESTS: undefined }));

    expect(plan.ok).toBe(true);
    expect(plan.writeTestsEnabled).toBe(false);
    expect(plan.checks.map((check) => check.key)).not.toContain("createSyntheticCase");
  });

  it("requires a synthetic/staging/dev/test context for synthetic write tests", async () => {
    const { validateSmokeEnv } = await loadSmoke();

    const result = validateSmokeEnv(validEnv({
      SMOKE_WEB_URL: "https://clinic.example.invalid",
      SMOKE_BACKEND_URL: "https://api.example.invalid",
      SMOKE_SKIP_WRITE_TESTS: "false",
      SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS: "true",
      SMOKE_EXPECT_SYNTHETIC_ONLY: "true"
    }));

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS");
  });

  it("enables synthetic write checks with explicit allow flags and safe context", async () => {
    const { buildSmokePlan } = await loadSmoke();

    const plan = buildSmokePlan(validEnv({
      SMOKE_SKIP_WRITE_TESTS: "false",
      SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS: "true",
      SMOKE_EXPECT_SYNTHETIC_ONLY: "true"
    }));

    expect(plan.ok).toBe(true);
    expect(plan.writeTestsEnabled).toBe(true);
    expect(plan.checks.map((check) => check.key)).toEqual(expect.arrayContaining([
      "createSyntheticCase",
      "staleWriteConflict",
      "auditLookup",
      "archiveIfAdmin"
    ]));
  });

  it("includes invalid token and OIDC header spoof checks in the plan", async () => {
    const { buildSmokePlan } = await loadSmoke();

    const plan = buildSmokePlan(validEnv({
      SMOKE_EXPECTED_AUTH_MODE: "oidc",
      SMOKE_API_TOKEN: undefined,
      SMOKE_OIDC_ACCESS_TOKEN: "synthetic-oidc-token-value",
      SMOKE_EXPECTED_ROLE: "operator"
    }));

    expect(plan.ok).toBe(true);
    expect(plan.checks.map((check) => check.key)).toEqual(expect.arrayContaining([
      "invalidToken",
      "oidcSpoof"
    ]));
  });

  it("does not include secret token values in formatted output", async () => {
    const { buildSmokePlan, formatPlan, formatSmokeResult } = await loadSmoke();
    const secret = "very-secret-smoke-token-value";
    const plan = buildSmokePlan(validEnv({ SMOKE_API_TOKEN: secret }));
    const report = formatPlan(plan) + formatSmokeResult({
      ok: false,
      results: [],
      failures: [{ label: "sample", message: `Bearer ${secret}` }],
      warnings: [],
      safe: plan.safe,
      checkedAt: "2026-05-27T00:00:00.000Z"
    }, [secret]);

    expect(report).not.toContain(secret);
    expect(report).toContain("Bearer REDACTED");
  });

  it("plans the required read-only checks", async () => {
    const { buildSmokePlan } = await loadSmoke();

    const plan = buildSmokePlan(validEnv());

    expect(plan.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "health", endpoint: "GET /health" }),
      expect.objectContaining({ key: "webRoot", endpoint: "GET /" }),
      expect.objectContaining({ key: "me", endpoint: "GET /v1/me" }),
      expect.objectContaining({ key: "caseList", endpoint: "GET /v1/cdl-cases" }),
      expect.objectContaining({ key: "invalidToken", endpoint: "GET /v1/me" })
    ]));
  });

  it("uses a backend-valid synthetic patient identifier for write smoke", async () => {
    const { syntheticSmokeCase } = await loadSmoke();

    const payload = syntheticSmokeCase("00000000-0000-0000-0000-000000009000");

    expect(payload.record.patientIdentifier).toBe("SYNTHETIC, S9000");
    expect(payload.record.patientIdentifier).toMatch(/^[A-Z0-9 .'-]+, [A-Z][0-9]{4}$/u);
  });
});
