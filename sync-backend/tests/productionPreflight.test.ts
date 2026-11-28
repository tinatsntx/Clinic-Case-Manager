import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { caseInsensitiveEnv, reportFailureNames, runCliInProcess } from "./helpers/caseInsensitiveEnv";

type PreflightModule = typeof import("../../scripts/web-sync-production-preflight.mjs");

const syntheticImprovementHashSecret = "synthetic-improvement-hash-secret-for-tests";

// Synthetic PHI production target evidence that passes scripts/web-sync-phi-production-gate.mjs.
const syntheticPhiTargetEnv = {
  PHI_PRODUCTION_RESOURCE_CONFIRMATION: "true",
  PHI_OWNER_GO_NO_GO_CONFIRMED: "true",
  PHI_VENDOR_BAA_CONFIRMED: "true",
  PHI_BACKUP_RESTORE_CONFIRMED: "true",
  PHI_LOG_REVIEW_CONFIRMED: "true",
  PHI_DATABASE_CLEAN_START_CONFIRMED: "true",
  PHI_DATABASE_HAS_NO_SYNTHETIC_REHEARSAL_ROWS: "true",
  PHI_DATABASE_HAS_NO_REHEARSAL_AUDIT_ROWS: "true",
  PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND: "true",
  PHI_BACKEND_SERVICE_NAME: "ccm-sync-backend-phi-example",
  PHI_WEB_SERVICE_NAME: "ccm-web-phi-example",
  PHI_DATABASE_NAME: "ccm-sync-phi-example-db",
  PHI_BACKEND_ORIGIN: "https://api.example.invalid",
  PHI_WEB_ORIGIN: "https://ccm.example.invalid",
  PHI_API_ORIGIN: "https://api.example.invalid",
  PHI_CORS_ORIGIN: "https://ccm.example.invalid",
  PHI_ENTRA_REDIRECT_URI: "https://ccm.example.invalid/auth/callback",
  // Non-secret declarations of the approved PHI Postgres endpoint; they match validEnv's DATABASE_URL.
  PHI_DATABASE_HOST: "db.example.invalid",
  PHI_DATABASE_DB_NAME: "ccm",
  IPHONE_SYNC_ENABLED: "false",
  IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "false",
  OIDC_AUTH_DIAGNOSTICS_ENABLED: "false"
};

// The same evidence pointed at the known non-PHI prod-rehearsal resources.
const syntheticRehearsalTargetEnv = {
  ...syntheticPhiTargetEnv,
  PHI_BACKEND_SERVICE_NAME: "clinic-case-manager-sync-backend-prod-rehearsal",
  PHI_WEB_SERVICE_NAME: "clinic-case-manager-web-prod-rehearsal",
  PHI_DATABASE_NAME: "clinic-case-manager-sync-prod-rehearsal-db"
};

const enabledOnPhiTarget = {
  ...syntheticPhiTargetEnv,
  IMPROVEMENT_SYSTEM_ENABLED: "true",
  // validEnv's DATABASE_URL names no user, so pg would connect as PGUSER (then the OS user); the enabled path
  // fails closed when that effective role is unknown, so the fixture declares a synthetic PHI role.
  PGUSER: "ccm_sync_phi"
};

// Declares the approved PHI Postgres endpoint for an enabled fixture that uses a different synthetic DATABASE_URL.
function phiDatabaseDeclaration(host: string, databaseName: string, port?: string) {
  return { PHI_DATABASE_HOST: host, PHI_DATABASE_DB_NAME: databaseName, PHI_DATABASE_PORT: port };
}

// Builds a synthetic credentialed postgres URL without writing one as a source literal, so the Web Sync CI
// secret scan (database URL with credentials) stays clean. The resulting string is identical to the literal.
function syntheticDatabaseUrl(scheme: string, user: string, password: string, hostAndPath: string) {
  return [scheme, "://", user, ":", password, "@", hostAndPath].join("");
}

async function loadPreflight(): Promise<PreflightModule> {
  return import("../../scripts/web-sync-production-preflight.mjs") as Promise<PreflightModule>;
}

function validEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    NODE_ENV: "production",
    AUTH_MODE: "oidc",
    DEV_AUTH_ENABLED: "false",
    SYNTHETIC_OIDC_IDP_ENABLED: "false",
    SEED_SYNTHETIC_DATA: "false",
    CORS_ORIGIN: "https://ccm.example.invalid",
    DATABASE_URL: "postgres://db.example.invalid/ccm",
    OIDC_ISSUER: "https://idp.example.invalid/",
    OIDC_AUDIENCE: "ccm-sync-api",
    OIDC_JWKS_URL: "https://idp.example.invalid/.well-known/jwks.json",
    OIDC_ROLE_CLAIM: "ccm_role",
    RUN_MIGRATIONS_ON_START: "false",
    SYNC_API_ROLE: "viewer",
    LAB_WORKLOG_SYNC_ENABLED: "false",
    LAB_WORKLOG_IMPORT_ENABLED: "false",
    LAB_WORKLOG_IMPORT_SESSION_ENABLED: "false",
    EXECUTIVE_REPORT_API_ENABLED: "false",
    BACKEND_EXPORT_ENABLED: "false",
    DOCTOR_CONTACT_SYNC_ENABLED: "false",
    PENDING_REVIEW_SYNC_ENABLED: "false",
    PATIENT_SYNC_ENABLED: "false",
    TASK_ITEM_SYNC_ENABLED: "false",
    OPERATIONAL_ASSET_SYNC_ENABLED: "false",
    IMPROVEMENT_SYSTEM_ENABLED: "false",
    CASEPROOF_ACCOUNTS_ENABLED: "false",
    CASEPROOF_LAB_DIRECTORY_ENABLED: "false",
    CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "false",
    CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "false",
    CASEPROOF_SYNTHETIC_STAGING_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED: "false",
    CASEPROOF_SYNTHETIC_TESTER_ENABLED: "false",
    CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "false",
    AI_EXTRACT_ENABLED: "false",
    VITE_AUTH_MODE: "oidc",
    VITE_DEV_AUTH_ENABLED: "false",
    VITE_API_BASE_URL: "https://api.example.invalid",
    VITE_OIDC_AUTHORITY: "https://idp.example.invalid",
    VITE_OIDC_CLIENT_ID: "ccm-web",
    VITE_OIDC_REDIRECT_URI: "https://ccm.example.invalid/auth/callback",
    CSP_CONNECT_SRC: "'self' https://api.example.invalid https://idp.example.invalid",
    ...overrides
  };
}

async function run(overrides: Record<string, string | undefined> = {}) {
  const { runPreflight } = await loadPreflight();
  return runPreflight(validEnv(overrides));
}

const preflightScriptPath = fileURLToPath(new URL("../../scripts/web-sync-production-preflight.mjs", import.meta.url));

// Runs the preflight CLI with --env-file pointing at a temporary file holding `fileEnv` (undefined values are
// omitted) and with only PATH plus `shellEnv` as the reviewer's process environment.
function runPreflightCli(fileEnv: Record<string, string | undefined>, shellEnv: Record<string, string>) {
  return runPreflightCliWithFileText(envFileText(fileEnv), shellEnv);
}

function envFileText(fileEnv: Record<string, string | undefined>, extraLines: string[] = []) {
  const lines = Object.entries(fileEnv)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value}`);
  return `${[...lines, ...extraLines].join("\n")}\n`;
}

// Same as runPreflightCli, but writes `fileText` verbatim so tests control quoting and inline comments.
function runPreflightCliWithFileText(fileText: string, shellEnv: Record<string, string>) {
  const directory = mkdtempSync(join(tmpdir(), "ccm-preflight-env-file-"));
  try {
    const envFile = join(directory, "target.env");
    writeFileSync(envFile, fileText);
    const result = spawnSync(process.execPath, [preflightScriptPath, "--env-file", envFile], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", ...shellEnv }
    });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function cliFailureNames(stdout: string) {
  const failed = stdout.split("Failed checks:")[1] ?? "";
  return [...failed.matchAll(/^- ([A-Z0-9_]+):/gmu)].map((match) => match[1]);
}

function failureNames(result: { failures: Array<{ name: string }> }) {
  return result.failures.map((failure) => failure.name);
}

describe("web sync production preflight", () => {
  it("passes a valid production OIDC environment", async () => {
    const result = await run();

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it("fails token mode", async () => {
    const result = await run({ AUTH_MODE: "token" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("AUTH_MODE");
  });

  it("fails when dev auth is enabled", async () => {
    const result = await run({ DEV_AUTH_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("DEV_AUTH_ENABLED");
  });

  it("fails when required false toggles are missing", async () => {
    const result = await run({
      DEV_AUTH_ENABLED: undefined,
      SYNTHETIC_OIDC_IDP_ENABLED: undefined,
      SEED_SYNTHETIC_DATA: undefined,
      LAB_WORKLOG_SYNC_ENABLED: undefined,
      LAB_WORKLOG_IMPORT_ENABLED: undefined,
      LAB_WORKLOG_IMPORT_SESSION_ENABLED: undefined,
      EXECUTIVE_REPORT_API_ENABLED: undefined,
      BACKEND_EXPORT_ENABLED: undefined,
      DOCTOR_CONTACT_SYNC_ENABLED: undefined,
      PENDING_REVIEW_SYNC_ENABLED: undefined,
      PATIENT_SYNC_ENABLED: undefined,
      TASK_ITEM_SYNC_ENABLED: undefined,
      OPERATIONAL_ASSET_SYNC_ENABLED: undefined,
      IMPROVEMENT_SYSTEM_ENABLED: undefined,
      CASEPROOF_ACCOUNTS_ENABLED: undefined,
      CASEPROOF_LAB_DIRECTORY_ENABLED: undefined,
      CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: undefined,
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: undefined,
      CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: undefined,
      CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: undefined,
      CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: undefined,
      CASEPROOF_SYNTHETIC_STAGING_ENABLED: undefined,
      CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED: undefined,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: undefined,
      CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: undefined,
      AI_EXTRACT_ENABLED: undefined,
      VITE_DEV_AUTH_ENABLED: undefined
    });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(expect.arrayContaining([
      "DEV_AUTH_ENABLED",
      "SYNTHETIC_OIDC_IDP_ENABLED",
      "SEED_SYNTHETIC_DATA",
      "LAB_WORKLOG_SYNC_ENABLED",
      "LAB_WORKLOG_IMPORT_ENABLED",
      "LAB_WORKLOG_IMPORT_SESSION_ENABLED",
      "EXECUTIVE_REPORT_API_ENABLED",
      "BACKEND_EXPORT_ENABLED",
      "DOCTOR_CONTACT_SYNC_ENABLED",
      "PENDING_REVIEW_SYNC_ENABLED",
      "PATIENT_SYNC_ENABLED",
      "TASK_ITEM_SYNC_ENABLED",
      "OPERATIONAL_ASSET_SYNC_ENABLED",
      "IMPROVEMENT_SYSTEM_ENABLED",
      "CASEPROOF_ACCOUNTS_ENABLED",
      "CASEPROOF_LAB_DIRECTORY_ENABLED",
      "CASEPROOF_EXTERNAL_EXCHANGE_ENABLED",
      "CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED",
      "CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED",
      "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED",
      "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED",
      "CASEPROOF_SYNTHETIC_STAGING_ENABLED",
      "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED",
      "CASEPROOF_SYNTHETIC_TESTER_ENABLED",
      "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED",
      "AI_EXTRACT_ENABLED",
      "VITE_DEV_AUTH_ENABLED"
    ]));
  });

  it("fails when the executive report API flag is enabled in production", async () => {
    const result = await run({ EXECUTIVE_REPORT_API_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("EXECUTIVE_REPORT_API_ENABLED");
  });

  it("passes with the bounded improvement runtime disabled", async () => {
    const result = await run();
    expect(result.ok).toBe(true);
    expect((await run({ IMPROVEMENT_HASH_SECRET: "too-short" })).ok).toBe(true);
  });

  it("allows the bounded improvement runtime with a valid hash secret on a verified PHI target", async () => {
    const { runPhiProductionGate } = await import("../../scripts/web-sync-phi-production-gate.mjs");
    const env = validEnv({ ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret });
    expect(runPhiProductionGate(env).ok).toBe(true);

    const result = await run({ ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret });

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it("fails the same valid hash secret for generic and rehearsal production runs", async () => {
    for (const target of [{}, syntheticRehearsalTargetEnv]) {
      const result = await run({
        ...target,
        IMPROVEMENT_SYSTEM_ENABLED: "true",
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
      });

      expect(result.ok).toBe(false);
      // The gate failure no longer hides the gate's own findings or the target checks (no-hide fix): the
      // IMPROVEMENT_SYSTEM_ENABLED finding comes first, then each "PHI gate:" finding and the target findings.
      expect(failureNames(result)[0]).toBe("IMPROVEMENT_SYSTEM_ENABLED");
      expect(result.failures[0].action).toContain("verified PHI production target");
      expect(result.failures.filter((failure) => failure.name === "IMPROVEMENT_SYSTEM_ENABLED")).toHaveLength(1);
      expect(result.failures.some((failure) => failure.action.startsWith("PHI gate: "))).toBe(true);
      expect(failureNames(result)).toEqual(
        expect.arrayContaining(
          target === syntheticRehearsalTargetEnv
            ? ["PHI_BACKEND_SERVICE_NAME", "PHI_WEB_SERVICE_NAME", "PHI_DATABASE_NAME"]
            : ["VITE_API_BASE_URL", "CORS_ORIGIN", "VITE_OIDC_REDIRECT_URI", "PHI_DATABASE_HOST", "PHI_DATABASE_DB_NAME"]
        )
      );
      expect((await run({ ...target, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret })).ok).toBe(true);
    }
  });

  it("fails an enabled improvement runtime whose effective targets differ from the valid PHI declarations", async () => {
    const { runPhiProductionGate } = await import("../../scripts/web-sync-phi-production-gate.mjs");
    const rehearsalApi = "https://clinic-case-manager-sync-backend-prod-rehearsal.example.invalid";
    const rehearsalWeb = "https://clinic-case-manager-web-prod-rehearsal.example.invalid";
    const otherApi = "https://api-other.example.invalid";
    const otherWeb = "https://ccm-other.example.invalid";
    const cases: Array<[string, Record<string, string>, string[]?]> = [
      [
        "VITE_API_BASE_URL",
        {
          VITE_API_BASE_URL: rehearsalApi,
          CSP_CONNECT_SRC: `'self' ${rehearsalApi} https://idp.example.invalid`
        }
      ],
      [
        "VITE_API_BASE_URL",
        { VITE_API_BASE_URL: otherApi, CSP_CONNECT_SRC: `'self' ${otherApi} https://idp.example.invalid` }
      ],
      // The preflight already requires the redirect under CORS_ORIGIN, so moving the web origin moves both.
      ["CORS_ORIGIN", { CORS_ORIGIN: otherWeb, VITE_OIDC_REDIRECT_URI: `${otherWeb}/auth/callback` }, ["CORS_ORIGIN", "VITE_OIDC_REDIRECT_URI"]],
      [
        "CORS_ORIGIN",
        { CORS_ORIGIN: rehearsalWeb, VITE_OIDC_REDIRECT_URI: `${rehearsalWeb}/auth/callback` },
        ["CORS_ORIGIN", "VITE_OIDC_REDIRECT_URI"]
      ],
      ["VITE_OIDC_REDIRECT_URI", { VITE_OIDC_REDIRECT_URI: "https://ccm.example.invalid/other/callback" }],
      ["DATABASE_URL", { DATABASE_URL: syntheticDatabaseUrl("postgres", "rehearsal-user", "rehearsal-pass", "dpg-example-a/ccm_sync_prod_rehearsal") }],
      ["DATABASE_URL", { DATABASE_URL: syntheticDatabaseUrl("postgresql", "ccm_sync_rehearsal", "rehearsal-pass", "dpg-example-a/ccm_phi") }],
      ["DATABASE_URL", { DATABASE_URL: syntheticDatabaseUrl("postgres", "synthetic-user", "synthetic-pass", "dpg-example-a/caseproof_synthetic_staging") }],
      ["DATABASE_URL", { DATABASE_URL: syntheticDatabaseUrl("postgres", "generic-user", "generic-pass", "dpg-example-a/ccm_sync") }],
      ["DATABASE_URL", { DATABASE_URL: syntheticDatabaseUrl("postgres", "local-user", "local-pass", "localhost:5433/ccm_phi") }],
      ["DATABASE_URL", { DATABASE_URL: syntheticDatabaseUrl("postgres", "db-user", "db-pass", "db.example.invalid/ccm_dev") }],
      ["DATABASE_URL", { DATABASE_URL: syntheticDatabaseUrl("postgres", "db-user", "db-pass", "db.example.invalid/") }],
      ["DATABASE_URL", { DATABASE_URL: "mysql://db-user:db-pass@db.example.invalid/ccm_phi" }]
    ];

    for (const [expectedName, effectiveOverride, expectedNames = [expectedName]] of cases) {
      const env = validEnv({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        ...effectiveOverride
      });
      // The PHI_* declarations themselves stay valid.
      expect(runPhiProductionGate(env).ok).toBe(true);

      const result = await run({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        ...effectiveOverride
      });
      expect(result.ok, `${expectedName} ${JSON.stringify(effectiveOverride)}`).toBe(false);
      expect(failureNames(result)).toEqual(expectedNames);
      for (const failure of result.failures) expect(failure.action).toContain("IMPROVEMENT_SYSTEM_ENABLED=true");

      // The same effective target still passes with the improvement runtime disabled.
      expect((await run({ ...syntheticPhiTargetEnv, ...effectiveOverride })).ok).toBe(true);
    }
  });

  it("never reports DATABASE_URL credentials, host, user, or database name", async () => {
    const { formatReport, runPreflight } = await loadPreflight();
    const databaseUrl = syntheticDatabaseUrl(
      "postgres",
      "rehearsal-user",
      "synthetic-db-password",
      "dpg-rehearsal-host-a/ccm_sync_prod_rehearsal"
    );
    const result = runPreflight(
      validEnv({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        DATABASE_URL: databaseUrl
      })
    );
    const report = formatReport(result);

    expect(failureNames(result)).toEqual(["DATABASE_URL"]);
    for (const fragment of [
      databaseUrl,
      "rehearsal-user",
      "synthetic-db-password",
      "dpg-rehearsal-host-a",
      "ccm_sync_prod_rehearsal",
      syntheticImprovementHashSecret
    ]) {
      expect(report).not.toContain(fragment);
      expect(JSON.stringify(result)).not.toContain(fragment);
    }
  });

  async function expectOnlyEnabledFailure(effectiveOverride: Record<string, string>, expectedName: string) {
    const { formatReport, runPreflight } = await loadPreflight();
    const { runPhiProductionGate } = await import("../../scripts/web-sync-phi-production-gate.mjs");
    const enabledEnv = validEnv({
      ...enabledOnPhiTarget,
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
      ...effectiveOverride
    });
    // The PHI_* declarations themselves stay valid.
    expect(runPhiProductionGate(enabledEnv).ok).toBe(true);

    const result = runPreflight(enabledEnv);
    expect(result.ok, `${expectedName} ${JSON.stringify(effectiveOverride)}`).toBe(false);
    expect(failureNames(result)).toEqual([expectedName]);
    expect(result.failures[0].action).toContain("IMPROVEMENT_SYSTEM_ENABLED=true");

    // The same effective target still passes with the improvement runtime disabled (unchanged behavior).
    expect((await run({ ...syntheticPhiTargetEnv, ...effectiveOverride })).ok).toBe(true);
    return { result, report: formatReport(result) };
  }

  it("fails an enabled improvement runtime whose DATABASE_URL query parameters change the pg target", async () => {
    const base = syntheticDatabaseUrl(
      "postgres",
      "ccm_sync_phi",
      "synthetic-db-password",
      "dpg-example-a/ccm_sync_phi_production"
    );
    for (const query of [
      "?host=localhost",
      "?host=127.0.0.1",
      "?sslmode=require&host=%2Ftmp",
      "?hostaddr=127.0.0.1",
      "?port=5433",
      "?user=ccm_sync_rehearsal",
      "?dbname=ccm_sync_prod_rehearsal",
      "?database=ccm_sync",
      "?service=rehearsal",
      "?HOST=localhost"
    ]) {
      const databaseUrl = `${base}${query}`;
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [databaseUrl, query, "synthetic-db-password", "dpg-example-a", "ccm_sync_phi_production"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
    // A non-target query parameter on the same PHI database is still accepted.
    expect(
      (
        await run({
          ...enabledOnPhiTarget,
          IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
          ...phiDatabaseDeclaration("dpg-example-a", "ccm_sync_phi_production"),
          DATABASE_URL: `${base}?sslmode=require&application_name=ccm-sync-backend`
        })
      ).ok
    ).toBe(true);
  });

  it("fails an enabled improvement runtime whose decoded DATABASE_URL host is non-PHI", async () => {
    for (const host of [
      "ccm-staging-db.example.invalid",
      "ccm-db-staging",
      "st%61ging-db.example.invalid",
      "clinic-case-manager-sync-prod-rehearsal-db",
      "ccm-rehearsal-db.example.invalid",
      "%6cocalhost"
    ]) {
      const databaseUrl = syntheticDatabaseUrl(
        "postgres",
        "ccm_sync_phi",
        "synthetic-db-password",
        `${host}/ccm_sync_phi_production`
      );
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [databaseUrl, host, "synthetic-db-password", "ccm_sync_phi_production"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
  });

  it("fails an enabled improvement runtime whose decoded DATABASE_URL host is a Unix socket path", async () => {
    // pg decodes these hosts to a socket directory (for example /var/run/postgresql), i.e. a local server.
    for (const [databaseUrl, fragments] of [
      ["postgres://%2Fvar%2Frun%2Fpostgresql/ccm", ["%2Fvar%2Frun%2Fpostgresql", "/var/run/postgresql"]],
      ["postgresql://%2ftmp/ccm_sync_phi_production", ["%2ftmp", "ccm_sync_phi_production"]],
      [
        syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "%2Fvar%2Frun%2Fpostgresql/ccm_sync_phi_production"),
        ["synthetic-db-password", "%2Fvar%2Frun%2Fpostgresql", "/var/run/postgresql", "ccm_sync_phi_production"]
      ]
    ] as Array<[string, string[]]>) {
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [databaseUrl, ...fragments]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
  });

  it("fails an enabled improvement runtime whose DATABASE_URL host is a numeric IPv4 loopback shorthand", async () => {
    // pg keeps these hosts verbatim and the OS resolver maps each to 127.0.0.1 without DNS.
    for (const [host, withCredentials] of [
      ["2130706433", false],
      ["0x7f000001", false],
      ["127.1", false],
      ["0177.0.0.1", false],
      ["2130706433", true],
      ["0x7F000001:5433", true]
    ] as Array<[string, boolean]>) {
      const databaseUrl = withCredentials
        ? syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", `${host}/ccm_sync_phi_production`)
        : ["postgres://", host, "/ccm"].join("");
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [databaseUrl, host, "synthetic-db-password", "ccm_sync_phi_production", "127.0.0.1"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
  });

  it("fails an enabled improvement runtime whose DATABASE_URL host is an IPv6 loopback or IPv4-embedding IPv6 loopback", async () => {
    // WHATWG serializes these as hex (for example [::ffff:7f00:1]); each still reaches a local server.
    for (const [host, withCredentials] of [
      ["[::1]", false],
      ["[0:0:0:0:0:0:0:1]", false],
      ["[::]", false],
      ["[::ffff:127.0.0.1]", false],
      ["[::ffff:7f00:1]", false],
      ["[::FFFF:7F01:203]", false],
      ["[::ffff:0:127.0.0.1]", false],
      ["[::127.0.0.1]", false],
      ["[::ffff:0.0.0.0]", false],
      ["[::ffff:127.0.0.1]", true],
      ["[::ffff:7f00:1]:5433", true]
    ] as Array<[string, boolean]>) {
      const databaseUrl = withCredentials
        ? syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", `${host}/ccm_sync_phi_production`)
        : ["postgres://", host, "/ccm"].join("");
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [
        databaseUrl,
        host,
        "synthetic-db-password",
        "ccm_sync_phi_production",
        "127.0.0.1",
        "7f00:1",
        "::1"
      ]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
    // Astra round 15 P1: a bracketed DATABASE_URL host fails even when it is a non-loopback IPv6 literal, because
    // the installed pg keeps the brackets and net.connect looks "[2001:db8::1]" up as a hostname.
    for (const host of ["2001:db8::1", "::ffff:a00:1"]) {
      await expectOnlyEnabledFailure(
        {
          ...phiDatabaseDeclaration(host, "ccm_sync_phi_production"),
          DATABASE_URL: syntheticDatabaseUrl(
            "postgres",
            "ccm_sync_phi",
            "synthetic-db-password",
            `[${host}]/ccm_sync_phi_production`
          )
        },
        "DATABASE_URL"
      );
    }
    // Non-loopback IPv6 hosts, including an IPv4-mapped non-loopback address, are still accepted as an unbracketed
    // PGHOST, which pg passes to net.connect as an IP address.
    for (const host of ["2001:db8::1", "::ffff:a00:1"]) {
      expect(
        (
          await run({
            ...enabledOnPhiTarget,
            IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
            ...phiDatabaseDeclaration(host, "ccm_sync_phi_production"),
            DATABASE_URL: "postgres:///ccm_sync_phi_production",
            PGHOST: host
          })
        ).ok,
        host
      ).toBe(true);
    }
  });

  it("fails an enabled improvement runtime whose DATABASE_URL loopback host has a trailing DNS root dot", async () => {
    for (const host of ["localhost.", "LOCALHOST.", "localhost..", "db.localhost.", "127.0.0.1.", "localhost.:5433"]) {
      const databaseUrl = syntheticDatabaseUrl(
        "postgres",
        "ccm_sync_phi",
        "synthetic-db-password",
        `${host}/ccm_sync_phi_production`
      );
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [databaseUrl, host, "synthetic-db-password", "ccm_sync_phi_production"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
    // A trailing root dot on a real network host is accepted when the declaration spells the same absolute host.
    for (const declaredHost of ["dpg-example-a.oregon-postgres.render.com.", "DPG-Example-A.oregon-postgres.render.com."]) {
      const passed = await run({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        ...phiDatabaseDeclaration(declaredHost, "ccm_sync_phi_production"),
        DATABASE_URL: syntheticDatabaseUrl(
          "postgres",
          "ccm_sync_phi",
          "synthetic-db-password",
          "dpg-example-a.oregon-postgres.render.com./ccm_sync_phi_production"
        )
      });
      expect(passed.ok, declaredHost).toBe(true);
      expect(passed.failures, declaredHost).toEqual([]);
    }
  });

  // Astra round 9 P1: `db.` is absolute while `db` may resolve through a resolver search suffix, and pg keeps the
  // spelling, so the root dot must match between the declaration and the effective connection host.
  it("fails an enabled improvement runtime whose DATABASE_URL host differs from the declaration only by a root dot", async () => {
    const relativeHost = "dpg-example-a.oregon-postgres.render.com";
    for (const [declaredHost, connectionHost] of [
      // Absolute declaration, relative connection host.
      [`${relativeHost}.`, relativeHost],
      [`${relativeHost}.`.toUpperCase(), relativeHost],
      // Relative declaration, absolute connection host.
      [relativeHost, `${relativeHost}.`],
      [relativeHost, `${relativeHost}..`],
      ["dpg-example-a", "dpg-example-a."],
      ["dpg-example-a.", "dpg-example-a"],
      ["10.0.0.5", "10.0.0.5."]
    ]) {
      const databaseUrl = syntheticDatabaseUrl(
        "postgres",
        "ccm_sync_phi",
        "synthetic-db-password",
        `${connectionHost}/ccm_sync_phi_production`
      );
      const { result, report } = await expectOnlyEnabledFailure(
        { ...phiDatabaseDeclaration(declaredHost, "ccm_sync_phi_production"), DATABASE_URL: databaseUrl },
        "DATABASE_URL"
      );
      for (const fragment of [databaseUrl, relativeHost, "dpg-example-a", "10.0.0.5", "synthetic-db-password"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
    // The same rule applies to a PGHOST fallback when DATABASE_URL omits the host.
    await expectOnlyEnabledFailure(
      { DATABASE_URL: "postgres:///ccm", PGHOST: "db.example.invalid." },
      "DATABASE_URL"
    );
  });

  // Astra round 14 P1: pg-connection-string keeps an unmatched bracket (`db.example.invalid%5D` connects to
  // `db.example.invalid]`) and decodes a host once, so the gate must neither strip brackets nor decode a second
  // time. The host is compared exactly as pg supplies it, and any "%" in the URL host fails closed.
  it("fails an enabled improvement runtime whose DATABASE_URL host is malformed or percent-encoded", async () => {
    const backendRequire = createRequire(import.meta.url);
    const pgConnectionString = createRequire(backendRequire.resolve("pg"))("pg-connection-string") as {
      parse: (value: string) => { host?: string | null };
    };
    // Document the driver behavior the gate must not paper over (no credentials in these URLs).
    expect(pgConnectionString.parse("postgres://db.example.invalid%5D/ccm").host).toBe("db.example.invalid]");
    expect(pgConnectionString.parse("postgres://db%252Eexample.invalid/ccm").host).toBe("db%2Eexample.invalid");

    for (const host of [
      // The Astra repro: unmatched encoded closing bracket.
      "db.example.invalid%5D",
      "db.example.invalid%5d",
      "%5Bdb.example.invalid%5D",
      "%5Bdb.example.invalid",
      // Double-encoded: pg decodes once (db%2Eexample.invalid); the gate must not decode it again.
      "db%252Eexample.invalid",
      "db.example.invalid%252E",
      // Single-encoded escapes and percent-encoded non-ASCII are rejected too (no decoding at all).
      "db%2Eexample.invalid",
      "%64b.example.invalid",
      "d\u00e9.example.invalid",
      // Characters outside letters, digits, dots, and hyphens.
      "db_example.invalid",
      "db.example.invalid!",
      "db.example.invalid$"
    ]) {
      const databaseUrl = ["postgres://", host, "/ccm"].join("");
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [databaseUrl, host, "db.example.invalid"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
    // Credentialed variant of the repro (built without a credentialed source literal).
    await expectOnlyEnabledFailure(
      {
        ...phiDatabaseDeclaration("dpg-example-a", "ccm_sync_phi_production"),
        DATABASE_URL: syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "dpg-example-a%5D/ccm_sync_phi_production")
      },
      "DATABASE_URL"
    );
    // The same character rule applies to a PGHOST fallback, which pg passes to the resolver unchanged.
    for (const pgHost of ["db.example.invalid]", "[db.example.invalid]", "db.example.invalid%5D", "db_example.invalid", "[2001:db8::1"]) {
      await expectOnlyEnabledFailure({ DATABASE_URL: "postgres:///ccm", PGHOST: pgHost }, "DATABASE_URL");
    }
    // Astra round 15 P1: a bracketed effective host fails for this driver, as a URL host or as PGHOST, because pg
    // passes "[2001:db8::1]" to net.connect, which treats it as a hostname to look up.
    expect(pgConnectionString.parse("postgres://[2001:db8::1]/ccm").host).toBe("[2001:db8::1]");
    for (const declaredHost of ["2001:db8::1", "2001:DB8:0::1"]) {
      const bracketedFailures = [
        await expectOnlyEnabledFailure(
          { ...phiDatabaseDeclaration(declaredHost, "ccm"), DATABASE_URL: "postgres://[2001:db8::1]/ccm" },
          "DATABASE_URL"
        ),
        await expectOnlyEnabledFailure(
          { ...phiDatabaseDeclaration(declaredHost, "ccm"), DATABASE_URL: "postgres:///ccm", PGHOST: "[2001:db8::1]" },
          "DATABASE_URL"
        )
      ];
      // Astra round 16 P2: the finding steers IPv6 operators to the accepted form (URL host omitted, unbracketed
      // PGHOST) and no longer claims a bracketed IPv6 literal is accepted. It still never echoes the host.
      for (const { result, report } of bracketedFailures) {
        const action = result.failures[0].action;
        expect(action).not.toContain("valid bracketed IPv6 literal");
        expect(action).toContain("no brackets");
        expect(action).toContain(
          "for an IPv6 database address, omit the host from DATABASE_URL and set PGHOST to the unbracketed IPv6 literal"
        );
        expect(report).toContain("set PGHOST to the unbracketed IPv6 literal");
        expect(report).not.toContain("2001:db8::1");
      }
    }
    // Positive controls: the declared host still passes case-insensitively (ASCII case only), and a valid
    // unbracketed IPv6 PGHOST still passes against an unbracketed declaration in any hex case or compression.
    const enabled = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };
    expect((await run({ ...enabled, DATABASE_URL: "postgres://DB.Example.Invalid/ccm" })).ok).toBe(true);
    for (const declaredHost of ["2001:db8::1", "2001:DB8:0::1"]) {
      for (const pgHost of ["2001:db8::1", "2001:DB8:0:0::1"]) {
        expect(
          (await run({ ...enabled, ...phiDatabaseDeclaration(declaredHost, "ccm"), DATABASE_URL: "postgres:///ccm", PGHOST: pgHost })).ok,
          `${declaredHost} ${pgHost}`
        ).toBe(true);
      }
    }
  });

  // Astra round 15 P1: Unicode lowercasing maps some non-ASCII characters to ASCII (the Kelvin sign U+212A becomes
  // "k"), while pg passes the original PGHOST to the resolver. The original host string is validated against the
  // ASCII character set before any case folding.
  it("fails an enabled improvement runtime whose effective host only matches the declaration after Unicode case folding", async () => {
    const kelvin = "\u212a";
    expect(`db.${kelvin}.invalid`.toLowerCase()).toBe("db.k.invalid");
    const declaration = phiDatabaseDeclaration("db.k.invalid", "ccm");
    // The Astra repro: PGHOST fallback with a Kelvin sign against the ASCII declaration.
    for (const pgHost of [`db.${kelvin}.invalid`, `DB.${kelvin}.INVALID`, `db.${kelvin}.invalid.`]) {
      const { result, report } = await expectOnlyEnabledFailure(
        { ...declaration, DATABASE_URL: "postgres:///ccm", PGHOST: pgHost },
        "DATABASE_URL"
      );
      for (const fragment of [pgHost, "db.k.invalid"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
    // The URL form is percent-encoded by the URL parser and already fails on "%".
    await expectOnlyEnabledFailure({ ...declaration, DATABASE_URL: `postgres://db.${kelvin}.invalid/ccm` }, "DATABASE_URL");
    // A declaration that only becomes ASCII after case folding is malformed.
    const { formatReport, runPreflight } = await loadPreflight();
    const enabled = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };
    const declared = runPreflight(
      validEnv({ ...enabled, ...phiDatabaseDeclaration(`db.${kelvin}.invalid`, "ccm"), DATABASE_URL: "postgres:///ccm", PGHOST: "db.k.invalid" })
    );
    expect(declared.ok).toBe(false);
    expect(failureNames(declared)).toEqual(["PHI_DATABASE_HOST"]);
    expect(formatReport(declared)).not.toContain("db.k.invalid");
    // Positive control: ASCII case differences still match.
    for (const pgHost of ["db.k.invalid", "DB.K.INVALID"]) {
      expect((await run({ ...enabled, ...declaration, DATABASE_URL: "postgres:///ccm", PGHOST: pgHost })).ok, pgHost).toBe(true);
    }
  });

  it("fails an enabled improvement runtime whose comma-separated CORS_ORIGIN adds another origin", async () => {
    const rehearsalWeb = "https://clinic-case-manager-web-prod-rehearsal.example.invalid";
    for (const corsOrigin of [
      // The backend splits on commas, so this allows the rehearsal origin as a second origin.
      `https://ccm.example.invalid/,${rehearsalWeb}`,
      `https://ccm.example.invalid/, ${rehearsalWeb}`,
      // A trailing slash never equals a browser Origin header, so the PHI web app would be blocked.
      "https://ccm.example.invalid/"
    ]) {
      await expectOnlyEnabledFailure({ CORS_ORIGIN: corsOrigin }, "CORS_ORIGIN");
    }
  });

  it("fails an enabled improvement runtime whose redirect URI differs only by query or fragment", async () => {
    for (const redirect of [
      "https://ccm.example.invalid/auth/callback?next=other",
      "https://ccm.example.invalid/auth/callback?",
      "https://ccm.example.invalid/auth/callback#other"
    ]) {
      await expectOnlyEnabledFailure({ VITE_OIDC_REDIRECT_URI: redirect }, "VITE_OIDC_REDIRECT_URI");
    }
  });

  it("accepts an enabled improvement runtime on the declared PHI targets with a PHI database", async () => {
    for (const [databaseUrl, declaration] of [
      ["postgres://db.example.invalid/ccm", phiDatabaseDeclaration("db.example.invalid", "ccm")],
      [
        syntheticDatabaseUrl("postgresql", "ccm_sync_phi", "synthetic-db-password", "dpg-example-a/ccm_sync_phi_production"),
        phiDatabaseDeclaration("dpg-example-a", "ccm_sync_phi_production")
      ],
      [
        syntheticDatabaseUrl(
          "postgres",
          "ccm_sync_phi",
          "synthetic-db-password",
          "dpg-example-a.oregon-postgres.render.com:5432/ccm_sync_phi_production?sslmode=require"
        ),
        // Host is case-insensitive (a trailing root dot must match exactly); the default port is 5432.
        phiDatabaseDeclaration("DPG-Example-A.oregon-postgres.render.com", "ccm_sync_phi_production")
      ],
      [
        syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "dpg-example-a:6543/ccm_sync_phi_production"),
        phiDatabaseDeclaration("dpg-example-a", "ccm_sync_phi_production", "6543")
      ]
    ] as Array<[string, Record<string, string | undefined>]>) {
      const result = await run({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        ...declaration,
        DATABASE_URL: databaseUrl,
        VITE_API_BASE_URL: "https://api.example.invalid/",
        VITE_OIDC_REDIRECT_URI: "https://ccm.example.invalid/auth/callback"
      });

      expect(result.ok, databaseUrl).toBe(true);
      expect(result.failures, databaseUrl).toEqual([]);
    }
  });

  // Astra P1: a neutral-named unrelated database (no blocked host, user, or database terms) must not pass.
  it("fails an enabled improvement runtime whose neutral-named DATABASE_URL is not the declared PHI database", async () => {
    for (const [databaseUrl, fragments] of [
      ["postgres://warehouse.example.invalid/analytics", ["warehouse.example.invalid", "analytics"]],
      [
        syntheticDatabaseUrl("postgres", "report_reader", "synthetic-db-password", "warehouse.example.invalid/analytics"),
        ["report_reader", "synthetic-db-password", "warehouse.example.invalid", "analytics"]
      ],
      // Same declared host, different database name (exact, case-sensitive match).
      ["postgres://db.example.invalid/analytics", ["analytics"]],
      ["postgres://db.example.invalid/CCM", ["CCM"]],
      // Same declared database name, different host.
      ["postgres://warehouse.example.invalid/ccm", ["warehouse.example.invalid"]]
    ] as Array<[string, string[]]>) {
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [databaseUrl, ...fragments, "db.example.invalid"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
  });

  // Astra round 8 P1: a raw space or malformed percent escape sends pg-connection-string through encodeURI,
  // which keeps %2D (and similar escapes) literally encoded, so pg would select a different database than the
  // one the preflight compared.
  it("fails an enabled improvement runtime whose DATABASE_URL makes pg select a different database name", async () => {
    const declaredRecords = { PHI_DATABASE_DB_NAME: "ccm-records" };
    // pg itself selects ccm%2Drecords for this URL, not the declared ccm-records.
    const spacedQueryUrl = "postgres://db.example.invalid/ccm%2Drecords?application_name=clinic sync";
    const { result, report } = await expectOnlyEnabledFailure(
      { ...declaredRecords, DATABASE_URL: spacedQueryUrl },
      "DATABASE_URL"
    );
    for (const fragment of [spacedQueryUrl, "db.example.invalid", "ccm%2Drecords", "ccm-records", "clinic sync"]) {
      expect(report).not.toContain(fragment);
      expect(JSON.stringify(result)).not.toContain(fragment);
    }

    for (const databaseUrl of [
      // Malformed percent escapes in the database name, user, or query.
      "postgres://db.example.invalid/ccm%2Drecords?application_name=clinic%zzsync",
      "postgres://db.example.invalid/ccm%zzrecords",
      "postgres://db.example.invalid/ccm-records%",
      "postgres://db.example.invalid/ccm-records%2",
      syntheticDatabaseUrl("postgres", "ccm%zzuser", "synthetic-db-password", "db.example.invalid/ccm-records"),
      // Raw whitespace or control characters anywhere (the backend passes DATABASE_URL to pg untrimmed).
      "postgres://db.example.invalid/ccm-records ",
      "postgres://db.example.invalid/ccm records",
      "postgres://db.example.invalid/ccm\trecords",
      "postgres://db.example.invalid/ccm-records?application_name=clinic sync"
    ]) {
      const { result: failed, report: failedReport } = await expectOnlyEnabledFailure(
        { ...declaredRecords, DATABASE_URL: databaseUrl },
        "DATABASE_URL"
      );
      for (const fragment of [databaseUrl, databaseUrl.trim(), "db.example.invalid", "synthetic-db-password"]) {
        expect(failedReport).not.toContain(fragment);
        expect(JSON.stringify(failed)).not.toContain(fragment);
      }
    }

    // Well-formed escapes that pg decodes to the declared name still pass.
    for (const databaseUrl of [
      "postgres://db.example.invalid/ccm%2Drecords",
      "postgres://db.example.invalid/ccm-records?application_name=clinic%20sync",
      "postgres://db.example.invalid/ccm%2Drecords?application_name=clinic%20sync"
    ]) {
      const passed = await run({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        ...declaredRecords,
        DATABASE_URL: databaseUrl
      });
      expect(passed.ok, databaseUrl).toBe(true);
      expect(passed.failures, databaseUrl).toEqual([]);
    }
  });

  it("compares the DATABASE_URL database name selected by pg's parser and fails closed without it", async () => {
    const { runPreflight } = await loadPreflight();
    const enabledEnv = (databaseUrl: string) =>
      validEnv({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        PHI_DATABASE_DB_NAME: "ccm-records",
        DATABASE_URL: databaseUrl
      });

    // A parser that selects a different database name than the URL path fails.
    const divergentParse = () => ({ database: "ccm-other" });
    expect(
      failureNames(
        runPreflight(enabledEnv("postgres://db.example.invalid/ccm-records"), { pgConnectionStringParse: divergentParse })
      )
    ).toEqual(["DATABASE_URL"]);
    // A parser that throws fails closed.
    const throwingParse = () => {
      throw new Error("synthetic parser failure");
    };
    const thrown = runPreflight(enabledEnv("postgres://db.example.invalid/ccm-records"), {
      pgConnectionStringParse: throwingParse
    });
    expect(failureNames(thrown)).toEqual(["DATABASE_URL"]);
    expect(JSON.stringify(thrown)).not.toContain("synthetic parser failure");

    // Without a resolvable pg-connection-string, any "%" in the database-name segment fails closed.
    const unresolved = { pgConnectionStringParse: null };
    expect(failureNames(runPreflight(enabledEnv("postgres://db.example.invalid/ccm%2Drecords"), unresolved))).toEqual([
      "DATABASE_URL"
    ]);
    expect(runPreflight(enabledEnv("postgres://db.example.invalid/ccm-records"), unresolved).ok).toBe(true);
    expect(
      runPreflight(enabledEnv("postgres://db.example.invalid/ccm-records?application_name=clinic%20sync"), unresolved).ok
    ).toBe(true);

    // The installed parser (resolved from sync-backend/node_modules) accepts the declared target.
    expect(runPreflight(enabledEnv("postgres://db.example.invalid/ccm%2Drecords")).ok).toBe(true);
  });

  it("fails an enabled improvement runtime whose DATABASE_URL port is not the declared PHI database port", async () => {
    // The URL port differs from the default declared port 5432.
    await expectOnlyEnabledFailure({ DATABASE_URL: "postgres://db.example.invalid:6543/ccm" }, "DATABASE_URL");
    // The declared port differs from the default URL port 5432.
    await expectOnlyEnabledFailure(
      { DATABASE_URL: "postgres://db.example.invalid/ccm", PHI_DATABASE_PORT: "6543" },
      "DATABASE_URL"
    );
    // pg uses PGPORT when the URL has no port, so a PGPORT that moves the target also fails.
    await expectOnlyEnabledFailure({ DATABASE_URL: "postgres://db.example.invalid/ccm", PGPORT: "6543" }, "DATABASE_URL");
    // An explicit 5432 equals the default declaration.
    expect(
      (
        await run({
          ...enabledOnPhiTarget,
          IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
          DATABASE_URL: "postgres://db.example.invalid:5432/ccm"
        })
      ).ok
    ).toBe(true);
  });

  // Astra round 9 P1: pg takes the role from the URL user, then PGUSER, then the OS user (USER, or USERNAME on
  // Windows), so the non-PHI role checks must apply to that effective role, not only to the URL user.
  it("applies the non-PHI role checks to the role pg selects when DATABASE_URL omits the user", async () => {
    const blockedRoles = ["ccm_sync_prod_rehearsal", "ccm_sync_rehearsal", "CCM_SYNC", "caseproof_synthetic_staging", "ccm_dev_reader"];
    for (const role of blockedRoles) {
      // The Astra repro: user-less synthetic PHI fixture URL plus a non-PHI PGUSER.
      const { result, report } = await expectOnlyEnabledFailure({ PGUSER: role }, "DATABASE_URL");
      for (const fragment of [role, "db.example.invalid"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
      // Without URL user or PGUSER, pg falls back to the OS user variable for this platform (USER, or USERNAME on
      // win32); both are set here so the case holds on any test host. Platform-specific selection is covered by
      // the Astra round 16 test below.
      for (const osUser of [{ USER: role, USERNAME: role }]) {
        const { result: osResult, report: osReport } = await expectOnlyEnabledFailure(
          { PGUSER: "", ...osUser },
          "DATABASE_URL"
        );
        expect(osReport).not.toContain(role);
        expect(JSON.stringify(osResult)).not.toContain(role);
      }
    }
    // With no URL user, PGUSER, or OS user the effective role is unknown and fails closed.
    await expectOnlyEnabledFailure({ PGUSER: "" }, "DATABASE_URL");

    const enabled = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };
    // A URL user wins over PGUSER and the OS user, exactly as in pg.
    const withPhiUser = syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "db.example.invalid/ccm");
    for (const fallbacks of [{ PGUSER: "ccm_sync_prod_rehearsal" }, { PGUSER: "", USER: "ccm_sync_prod_rehearsal" }]) {
      const passed = await run({ ...enabled, ...fallbacks, DATABASE_URL: withPhiUser });
      expect(passed.ok, JSON.stringify(fallbacks)).toBe(true);
    }
    // A blocked URL user still fails even when PGUSER names a PHI role.
    const withRehearsalUser = syntheticDatabaseUrl(
      "postgres",
      "ccm_sync_prod_rehearsal",
      "synthetic-db-password",
      "db.example.invalid/ccm"
    );
    const { report: urlUserReport } = await expectOnlyEnabledFailure({ DATABASE_URL: withRehearsalUser }, "DATABASE_URL");
    for (const fragment of [withRehearsalUser, "ccm_sync_prod_rehearsal", "synthetic-db-password"]) {
      expect(urlUserReport).not.toContain(fragment);
    }
    // A PHI OS user passes when the URL and PGUSER name none.
    expect((await run({ ...enabled, PGUSER: "", USER: "ccm_sync_phi", USERNAME: "ccm_sync_phi" })).ok).toBe(true);
  });

  // Astra round 16 P1: pg reads only process.env.USER on POSIX and only process.env.USERNAME on win32
  // (pg/lib/defaults.js). The process-environment check selects the same platform-specific variable and fails
  // closed when it is absent, instead of accepting whichever of the two is present.
  it("takes the default role only from the OS user variable pg reads on the runtime platform", async () => {
    const { runPreflight } = await loadPreflight();
    const pgDefaultsSource = readFileSync(createRequire(import.meta.url).resolve("pg/lib/defaults.js"), "utf8");
    expect(pgDefaultsSource).toContain("process.platform === 'win32' ? process.env.USERNAME : process.env.USER");

    // The user-less synthetic PHI fixture with no PGUSER, so pg would fall back to the OS user.
    const userless = (osUser: Record<string, string | undefined>) =>
      validEnv({ ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret, PGUSER: undefined, ...osUser });
    const check = (osUser: Record<string, string | undefined>, platform: string) => {
      const result = runPreflight(userless(osUser), { platform });
      return { ok: result.ok, names: failureNames(result), result };
    };

    // The Astra repro: Linux, only USERNAME names the PHI role, so pg's role would be undefined.
    for (const platform of ["linux", "darwin"]) {
      for (const osUser of [{ USERNAME: "ccm_sync_phi" }, { USER: "", USERNAME: "ccm_sync_phi" }]) {
        const outcome = check(osUser, platform);
        expect(outcome.ok, `${platform} ${JSON.stringify(osUser)}`).toBe(false);
        expect(outcome.names).toEqual(["DATABASE_URL"]);
        expect(JSON.stringify(outcome.result)).not.toContain("ccm_sync_phi");
      }
      // USER is the variable pg reads here: a PHI USER passes even when USERNAME names a non-PHI role, and a
      // non-PHI USER fails even when USERNAME names the PHI role.
      expect(check({ USER: "ccm_sync_phi", USERNAME: "ccm_sync_prod_rehearsal" }, platform).ok).toBe(true);
      expect(check({ USER: "ccm_sync_phi" }, platform).ok).toBe(true);
      expect(check({ USER: "ccm_sync_prod_rehearsal", USERNAME: "ccm_sync_phi" }, platform).names).toEqual(["DATABASE_URL"]);
    }

    // win32 mirrors it: only USERNAME counts.
    expect(check({ USER: "ccm_sync_phi" }, "win32").names).toEqual(["DATABASE_URL"]);
    expect(check({ USER: "ccm_sync_phi", USERNAME: "" }, "win32").names).toEqual(["DATABASE_URL"]);
    expect(check({ USERNAME: "ccm_sync_phi" }, "win32").ok).toBe(true);
    expect(check({ USER: "ccm_sync_prod_rehearsal", USERNAME: "ccm_sync_phi" }, "win32").ok).toBe(true);
    expect(check({ USER: "ccm_sync_phi", USERNAME: "ccm_sync_prod_rehearsal" }, "win32").names).toEqual(["DATABASE_URL"]);

    // Without an option the check uses this process's platform, exactly as the installed pg does.
    const hostVariable = process.platform === "win32" ? "USERNAME" : "USER";
    const otherVariable = hostVariable === "USER" ? "USERNAME" : "USER";
    expect(runPreflight(userless({ [hostVariable]: "ccm_sync_phi" })).ok).toBe(true);
    expect(failureNames(runPreflight(userless({ [otherVariable]: "ccm_sync_phi" })))).toEqual(["DATABASE_URL"]);

    // A URL user or PGUSER still wins over the OS user on every platform.
    for (const platform of ["linux", "win32"]) {
      expect(check({ PGUSER: "ccm_sync_phi" }, platform).ok).toBe(true);
    }
  });

  // Astra round 17 P1: on Windows process.env is case-insensitive, so pg's process.env.PGUSER finds a lowercase
  // "pguser" entry. The CLI's process-environment path must check that environment itself, not a plain-object copy
  // that loses the case-insensitive lookup and lets the OS-user fallback approve a role pg will not use.
  it("checks the CLI process environment in place so a case-insensitive lowercase pguser is honored", async () => {
    const { main } = await loadPreflight();

    // The Astra repro: a user-less DATABASE_URL, no uppercase PGUSER, lowercase pguser naming a non-PHI role, and
    // the OS user variable naming the PHI role (USER and USERNAME both set, so the case holds on every host platform).
    const userless = (overrides: Record<string, string | undefined>) =>
      caseInsensitiveEnv(
        validEnv({ ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret, PGUSER: undefined, ...overrides })
      );
    const rehearsalPgUser = userless({ pguser: "ccm_sync_prod_rehearsal", USER: "ccm_sync_phi", USERNAME: "ccm_sync_phi" });
    expect(rehearsalPgUser.PGUSER).toBe("ccm_sync_prod_rehearsal");
    expect(validEnv().DATABASE_URL).toBe("postgres://db.example.invalid/ccm");

    const runCli = (env: NodeJS.ProcessEnv) => runCliInProcess(main, env);

    const rejected = runCli(rehearsalPgUser);
    expect(rejected.status, rejected.stdout).toBe(1);
    expect(cliFailureNames(rejected.stdout)).toEqual(["DATABASE_URL"]);
    expect(rejected.stdout).not.toContain("ccm_sync_prod_rehearsal");
    expect(rejected.stdout).not.toContain("ccm_sync_phi");

    // The lowercase variable is honored in the other direction too: it names the PHI role while the OS user
    // variables name a non-PHI role, so pg connects as the PHI role and the check passes.
    const phiPgUser = userless({ pguser: "ccm_sync_phi", USER: "ccm_sync_prod_rehearsal", USERNAME: "ccm_sync_prod_rehearsal" });
    const accepted = runCli(phiPgUser);
    expect(accepted.status, accepted.stdout).toBe(0);

    // Control: without the lowercase entry the PHI OS user is the effective role and the CLI passes.
    const osUserOnly = runCli(userless({ USER: "ccm_sync_phi", USERNAME: "ccm_sync_phi" }));
    expect(osUserOnly.status, osUserOnly.stdout).toBe(0);
  });

  // Astra round 18 P1: on Windows a shell-only lowercase "pgoptions" is PGOPTIONS to pg, so on the enabled --env-file
  // path it must be reported by name (never its value), even though the PG* prefix is spelled in uppercase.
  it("reports a shell-only lowercase pgoptions under Windows env-name semantics on the enabled --env-file path", async () => {
    const { main } = await loadPreflight();
    const startupOptions = "-c role=ccm_sync_prod_rehearsal";
    // With --env-file a port neither the URL nor the file sets fails closed, so the fixture URL names it.
    const targetFile = validEnv({
      ...enabledOnPhiTarget,
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
      DATABASE_URL: "postgres://db.example.invalid:5432/ccm"
    });
    const fileText = envFileText(targetFile);

    const control = runCliInProcess(main, caseInsensitiveEnv({}), { fileText, platform: "win32" });
    expect(control.status, control.stdout).toBe(0);

    const windows = runCliInProcess(main, caseInsensitiveEnv({ pgoptions: startupOptions }), { fileText, platform: "win32" });
    expect(windows.status, windows.stdout).toBe(1);
    expect(reportFailureNames(windows.stdout)).toEqual(["pgoptions"]);
    expect(windows.stdout).toContain("the shell's pgoptions is PGOPTIONS");
    expect(windows.stdout).not.toContain(startupOptions);
    expect(windows.stdout).not.toContain(syntheticImprovementHashSecret);

    // A lowercase pgoptions in the reviewed file is PGOPTIONS on Windows too, and startup options fail closed.
    const inFile = runCliInProcess(main, caseInsensitiveEnv({}), {
      fileText: envFileText({ ...targetFile, pgoptions: startupOptions }),
      platform: "win32"
    });
    expect(inFile.status, inFile.stdout).toBe(1);
    expect(reportFailureNames(inFile.stdout)).toEqual(["DATABASE_URL"]);
    expect(inFile.stdout).not.toContain(startupOptions);

    // pg on POSIX reads only the exact PGOPTIONS name, so a lowercase shell entry stays inert there.
    const posix = runCliInProcess(main, { pgoptions: startupOptions }, { fileText, platform: "linux" });
    expect(posix.status, posix.stdout).toBe(0);
  });

  // Astra round 9 P1: when DATABASE_URL omits the host or database name, pg uses PGHOST (then localhost) and
  // PGDATABASE (then the effective user name), so those fallbacks must match the PHI_DATABASE_* declarations.
  it("binds the PGHOST and PGDATABASE fallbacks pg uses when DATABASE_URL omits the host or database", async () => {
    const enabled = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };
    for (const fallbacks of [
      { DATABASE_URL: "postgres:///ccm", PGHOST: "db.example.invalid" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "DB.Example.Invalid" },
      { DATABASE_URL: "postgres://db.example.invalid", PGDATABASE: "ccm" },
      { DATABASE_URL: "postgres://db.example.invalid/", PGDATABASE: "ccm" },
      // pg defaults the database name to the effective user name.
      { DATABASE_URL: "postgres://db.example.invalid", PGUSER: "ccm" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "db.example.invalid", PGPORT: "5432" },
      // URL parts win over the PG* fallbacks.
      { DATABASE_URL: "postgres://db.example.invalid/ccm", PGHOST: "warehouse.example.invalid", PGDATABASE: "analytics" }
    ]) {
      const passed = await run({ ...enabled, ...fallbacks });
      expect(passed.ok, JSON.stringify(fallbacks)).toBe(true);
      expect(passed.failures, JSON.stringify(fallbacks)).toEqual([]);
    }

    for (const fallbacks of [
      // No PGHOST: pg connects to localhost.
      { DATABASE_URL: "postgres:///ccm" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "warehouse.example.invalid" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "127.0.0.1" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "/var/run/postgresql" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "db.example.invalid:5432" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: " db.example.invalid" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "dpg-rehearsal-host-a" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "db.example.invalid", PGPORT: "6543" },
      { DATABASE_URL: "postgres:///ccm", PGHOST: "db.example.invalid", PGPORT: "not-a-port" },
      // No PGDATABASE: pg uses the effective user name (ccm_sync_phi), which is not the declared ccm.
      { DATABASE_URL: "postgres://db.example.invalid" },
      { DATABASE_URL: "postgres://db.example.invalid", PGDATABASE: "analytics" },
      { DATABASE_URL: "postgres://db.example.invalid", PGDATABASE: "CCM" },
      { DATABASE_URL: "postgres://db.example.invalid", PGDATABASE: "ccm_sync_prod_rehearsal" },
      // The user-name default is checked as a database name too.
      { DATABASE_URL: "postgres://db.example.invalid", PHI_DATABASE_DB_NAME: "ccm_sync_rehearsal", PGUSER: "ccm_sync_rehearsal" }
    ] as Array<Record<string, string>>) {
      const { result, report } = await expectOnlyEnabledFailure(fallbacks, "DATABASE_URL");
      for (const fragment of ["warehouse.example.invalid", "analytics", "dpg-rehearsal-host-a", "not-a-port", "/var/run/postgresql"]) {
        expect(report, JSON.stringify(fallbacks)).not.toContain(fragment);
        expect(JSON.stringify(result), JSON.stringify(fallbacks)).not.toContain(fragment);
      }
    }
  });

  // Astra round 9 P2: pg-connection-string reads sslcert/sslkey/sslrootcert files while parsing, so the preflight
  // parses a copy without them; a valid deployment URL must not fail on a review machine without the mounts.
  it("parses DATABASE_URL without reading sslcert, sslkey, or sslrootcert files", async () => {
    const { runPreflight } = await loadPreflight();
    const absentCertPath = "/nonexistent/ccm-synthetic-review/root-ca.pem";
    const enabledEnv = (databaseUrl: string, overrides: Record<string, string> = {}) =>
      validEnv({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        ...phiDatabaseDeclaration("dpg-example-a", "ccm_sync_phi_production"),
        DATABASE_URL: databaseUrl,
        ...overrides
      });
    const certQueries = [
      `sslmode=verify-full&sslrootcert=${absentCertPath}`,
      `sslrootcert=${encodeURIComponent(absentCertPath)}&sslmode=require`,
      `sslcert=/nonexistent/ccm-synthetic-review/client.crt&sslkey=/nonexistent/ccm-synthetic-review/client.key`,
      `uselibpqcompat=true&sslmode=verify-ca&sslrootcert=${absentCertPath}`,
      `application_name=ccm-sync&ssl%72ootcert=${absentCertPath}&sslmode=verify-full`
    ];
    for (const query of certQueries) {
      const databaseUrl = syntheticDatabaseUrl(
        "postgres",
        "ccm_sync_phi",
        "synthetic-db-password",
        `dpg-example-a/ccm_sync_phi_production?${query}`
      );
      // The installed pg-connection-string accepts the declared target without touching the absent files.
      const passed = runPreflight(enabledEnv(databaseUrl));
      expect(passed.ok, query).toBe(true);
      expect(passed.failures, query).toEqual([]);

      // The parser receives a copy without the file-reading parameters; everything else is kept.
      const seen: string[] = [];
      const recordingParse = (value: string) => {
        seen.push(value);
        const parsed = new URL(value);
        return {
          host: decodeURIComponent(parsed.hostname),
          port: parsed.port,
          user: decodeURIComponent(parsed.username),
          database: decodeURI(parsed.pathname.slice(1)) || null
        };
      };
      expect(runPreflight(enabledEnv(databaseUrl), { pgConnectionStringParse: recordingParse }).ok, query).toBe(true);
      expect(seen).toHaveLength(1);
      const keys = [...new URL(seen[0]).searchParams.keys()];
      for (const key of ["sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) {
        expect(keys, query).not.toContain(key);
      }
      expect(seen[0]).not.toContain("nonexistent");
      expect(seen[0].startsWith(syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "dpg-example-a/ccm_sync_phi_production"))).toBe(true);

      // A wrong database with the same cert parameters still fails with a redacted DATABASE_URL finding.
      const wrongDatabaseUrl = databaseUrl.replace("/ccm_sync_phi_production?", "/analytics?");
      const { result, report } = await expectOnlyEnabledFailure(
        { ...phiDatabaseDeclaration("dpg-example-a", "ccm_sync_phi_production"), DATABASE_URL: wrongDatabaseUrl },
        "DATABASE_URL"
      );
      for (const fragment of [wrongDatabaseUrl, "analytics", "dpg-example-a", "synthetic-db-password", "nonexistent", "root-ca.pem"]) {
        expect(report, query).not.toContain(fragment);
        expect(JSON.stringify(result), query).not.toContain(fragment);
      }
    }
    // Target-changing parameters are still rejected alongside the stripped ones.
    await expectOnlyEnabledFailure(
      {
        ...phiDatabaseDeclaration("dpg-example-a", "ccm_sync_phi_production"),
        DATABASE_URL: syntheticDatabaseUrl(
          "postgres",
          "ccm_sync_phi",
          "synthetic-db-password",
          `dpg-example-a/ccm_sync_phi_production?sslrootcert=${absentCertPath}&host=warehouse.example.invalid`
        )
      },
      "DATABASE_URL"
    );
  });

  // Astra round 10 P1: with --env-file the file is the reviewed target environment. The reviewer's shell must not
  // supply the PGHOST/PGPORT/PGUSER/PGDATABASE fallbacks pg uses when DATABASE_URL omits a part, and a part neither
  // the URL nor the file's PG* variable sets fails closed instead of assuming pg's defaults.
  it("resolves omitted DATABASE_URL parts only from the --env-file target, never the reviewer's shell", async () => {
    const { mergePreflightEnv, runPreflight } = await loadPreflight();
    // Hostless synthetic URL; the file supplies every other omitted part, and the matching PGHOST only in the shell.
    const targetFile = validEnv({
      ...enabledOnPhiTarget,
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
      DATABASE_URL: "postgres:///ccm",
      PGUSER: "ccm_sync_phi",
      PGPORT: "5432"
    });
    const reviewerShell = { PGHOST: "db.example.invalid" };

    // Positive control: the same target passes when the env file itself sets PGHOST.
    const control = runPreflightCli({ ...targetFile, PGHOST: "db.example.invalid" }, {});
    expect(control.status, control.stdout + control.stderr).toBe(0);
    expect(control.stdout).toContain("PASS:");

    // The Astra repro: only the reviewer's shell supplies the matching PGHOST; the backend would use localhost.
    // (The merged environment alone would pass, which is why the CLI binds the fallbacks to the file.)
    expect(runPreflight(mergePreflightEnv(reviewerShell, targetFile)).ok).toBe(true);
    // Astra round 11: the shell-only PGHOST is also reported by name (never its value).
    const shellHost = runPreflightCli(targetFile, reviewerShell);
    expect(shellHost.status, shellHost.stdout + shellHost.stderr).toBe(1);
    expect(cliFailureNames(shellHost.stdout)).toEqual(["PGHOST", "DATABASE_URL"]);
    expect(shellHost.stdout).not.toContain("db.example.invalid");

    // The same for the port, role, and database: each comes only from the shell, so each fails closed.
    const explicitUrl = syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "db.example.invalid:5432/ccm");
    const shellOnlyCases: Array<{ file: Record<string, string | undefined>; shell: Record<string, string> }> = [
      // URL omits the port; only the shell sets PGPORT.
      { file: { DATABASE_URL: "postgres://db.example.invalid/ccm", PGPORT: undefined }, shell: { PGPORT: "5432" } },
      // URL omits the user; only the shell sets PGUSER (or the OS user).
      { file: { DATABASE_URL: "postgres://db.example.invalid:5432/ccm", PGUSER: undefined }, shell: { PGUSER: "ccm_sync_phi" } },
      { file: { DATABASE_URL: "postgres://db.example.invalid:5432/ccm", PGUSER: undefined }, shell: { USER: "ccm_sync_phi" } },
      { file: { DATABASE_URL: "postgres://db.example.invalid:5432/ccm", PGUSER: undefined }, shell: { USERNAME: "ccm_sync_phi" } },
      // URL omits the database; only the shell sets PGDATABASE.
      { file: { DATABASE_URL: "postgres://db.example.invalid:5432" }, shell: { PGDATABASE: "ccm" } }
    ];
    for (const { file, shell } of shellOnlyCases) {
      const outcome = runPreflightCli({ ...targetFile, ...file }, shell);
      expect(outcome.status, JSON.stringify({ file, shell })).toBe(1);
      // A shell-only PG* variable is also reported by name; USER and USERNAME are not improvement-relevant variables.
      const shellOnlyNames = Object.keys(shell).filter((name) => name.startsWith("PG"));
      expect(cliFailureNames(outcome.stdout), JSON.stringify({ file, shell })).toEqual([...shellOnlyNames, "DATABASE_URL"]);
      // Supplying the same value from the env file passes.
      const fromFile = runPreflightCli({ ...targetFile, ...file, ...shell }, {});
      expect(fromFile.status, JSON.stringify({ file, shell }) + fromFile.stdout).toBe(shell.USER || shell.USERNAME ? 1 : 0);
    }

    // pg defaults are not assumed for the target: no PGHOST (localhost), no PGPORT (5432), no PGUSER (the OS user,
    // even one set in the file), and no PGDATABASE (the role name) each fail closed with nothing in the shell.
    for (const file of [
      { DATABASE_URL: "postgres:///ccm" },
      { DATABASE_URL: "postgres://db.example.invalid/ccm", PGPORT: undefined },
      { DATABASE_URL: "postgres://db.example.invalid:5432/ccm", PGUSER: undefined, USER: "ccm_sync_phi" },
      { DATABASE_URL: "postgres://db.example.invalid:5432/ccm", PGUSER: undefined, USERNAME: "ccm_sync_phi" },
      { DATABASE_URL: "postgres://db.example.invalid:5432/ccm", PGUSER: undefined, USER: "ccm_sync_phi", USERNAME: "ccm_sync_phi" },
      { DATABASE_URL: "postgres://db.example.invalid:5432", PGUSER: "ccm" }
    ] as Array<Record<string, string | undefined>>) {
      const outcome = runPreflightCli({ ...targetFile, ...file }, {});
      expect(outcome.status, JSON.stringify(file)).toBe(1);
      expect(cliFailureNames(outcome.stdout), JSON.stringify(file)).toEqual(["DATABASE_URL"]);
    }

    // A URL that names every part needs no PG* fallback and passes on its own.
    const explicitFile = { ...targetFile, DATABASE_URL: explicitUrl, PGUSER: undefined, PGPORT: undefined };
    const explicit = runPreflightCli(explicitFile, {});
    expect(explicit.status, explicit.stdout + explicit.stderr).toBe(0);
    // Astra round 11: on the enabled path, shell-only PG* values are no longer silently ignored; each is reported
    // by name (never its value) so the reviewer sees the target is not the file alone.
    const explicitWithShellPg = runPreflightCli(explicitFile, {
      PGHOST: "warehouse.example.invalid",
      PGPORT: "6543",
      PGUSER: "ccm_sync_prod_rehearsal",
      PGDATABASE: "analytics"
    });
    expect(explicitWithShellPg.status, explicitWithShellPg.stdout).toBe(1);
    expect(cliFailureNames(explicitWithShellPg.stdout)).toEqual(["PGDATABASE", "PGHOST", "PGPORT", "PGUSER"]);
    for (const fragment of ["warehouse.example.invalid", "6543", "ccm_sync_prod_rehearsal", "analytics"]) {
      expect(explicitWithShellPg.stdout + explicitWithShellPg.stderr).not.toContain(fragment);
    }

    // The file's own non-matching fallback still fails, and nothing about the database target is reported.
    const wrongFileHost = runPreflightCli({ ...targetFile, PGHOST: "warehouse.example.invalid" }, reviewerShell);
    expect(cliFailureNames(wrongFileHost.stdout)).toEqual(["DATABASE_URL"]);
    for (const outcome of [shellHost, wrongFileHost]) {
      for (const fragment of ["warehouse.example.invalid", "db.example.invalid", "ccm_sync_phi", "postgres:"]) {
        expect(outcome.stdout + outcome.stderr).not.toContain(fragment);
      }
    }

    // The in-process option behaves the same way: fallbacks come only from databaseFallbackEnv.
    const merged = mergePreflightEnv(reviewerShell, targetFile);
    expect(runPreflight(merged, { databaseFallbackEnv: targetFile }).ok).toBe(false);
    expect(runPreflight(merged, { databaseFallbackEnv: { ...targetFile, PGHOST: "db.example.invalid" } }).ok).toBe(true);
  });

  // Astra round 11 P1: with --env-file on the enabled path, the reviewed file alone must supply the hash secret, the
  // database target, and every other improvement-relevant variable. A value only the reviewer's shell supplies is
  // removed from the evaluated target and reported by name, never by value.
  it("fails an enabled --env-file target when only the reviewer's shell supplies an improvement-relevant variable", async () => {
    const databaseUrl = syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "db.example.invalid:5432/ccm");
    const targetFile: Record<string, string | undefined> = validEnv({
      ...enabledOnPhiTarget,
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
      DATABASE_URL: databaseUrl
    });

    // Positive control: the complete file passes with an empty shell, and a matching shell copy is harmless.
    const control = runPreflightCli(targetFile, {});
    expect(control.status, control.stdout + control.stderr).toBe(0);
    expect(runPreflightCli(targetFile, { IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret }).status).toBe(0);

    // The Astra repro: the file omits IMPROVEMENT_HASH_SECRET and only the shell has a valid one.
    const shellSecret = runPreflightCli({ ...targetFile, IMPROVEMENT_HASH_SECRET: undefined }, {
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
    });
    expect(shellSecret.status, shellSecret.stdout).toBe(1);
    // The short-secret finding no longer returns early, so the embedded gate runs, fails on the same secret, and
    // adds IMPROVEMENT_SYSTEM_ENABLED plus its own hash-secret finding, once, with the "PHI gate: " prefix.
    expect(cliFailureNames(shellSecret.stdout)).toEqual([
      "IMPROVEMENT_HASH_SECRET",
      "IMPROVEMENT_HASH_SECRET",
      "IMPROVEMENT_SYSTEM_ENABLED",
      "IMPROVEMENT_HASH_SECRET"
    ]);
    expect(shellSecret.stdout.match(/- IMPROVEMENT_HASH_SECRET: PHI gate: /g)).toHaveLength(1);
    expect(shellSecret.stdout).toContain("IMPROVEMENT_HASH_SECRET is set only in the reviewer's shell");
    expect(shellSecret.stdout + shellSecret.stderr).not.toContain(syntheticImprovementHashSecret);

    // The file omits DATABASE_URL and only the shell has the matching PHI URL.
    const shellDatabaseUrl = runPreflightCli({ ...targetFile, DATABASE_URL: undefined }, { DATABASE_URL: databaseUrl });
    expect(shellDatabaseUrl.status, shellDatabaseUrl.stdout).toBe(1);
    expect(cliFailureNames(shellDatabaseUrl.stdout)[0]).toBe("DATABASE_URL");
    expect(new Set(cliFailureNames(shellDatabaseUrl.stdout))).toEqual(new Set(["DATABASE_URL"]));
    expect(shellDatabaseUrl.stdout).toContain("DATABASE_URL is set only in the reviewer's shell");
    for (const fragment of [databaseUrl, "synthetic-db-password", "db.example.invalid", "ccm_sync_phi", "postgres:"]) {
      expect(shellDatabaseUrl.stdout + shellDatabaseUrl.stderr).not.toContain(fragment);
    }

    // Every other improvement-relevant variable: moving it from the file to the shell fails and names it first.
    for (const name of [
      "IMPROVEMENT_SYSTEM_ENABLED",
      "PGUSER",
      "PHI_DATABASE_HOST",
      "PHI_DATABASE_DB_NAME",
      "PHI_DATABASE_NAME",
      "VITE_API_BASE_URL",
      "CORS_ORIGIN",
      "VITE_OIDC_REDIRECT_URI",
      "CSP_CONNECT_SRC",
      "PHI_API_ORIGIN",
      "PHI_WEB_ORIGIN",
      "PHI_CORS_ORIGIN",
      "PHI_ENTRA_REDIRECT_URI",
      "PHI_BACKEND_ORIGIN"
    ]) {
      const value = targetFile[name];
      expect(value, name).toBeTruthy();
      const outcome = runPreflightCli({ ...targetFile, [name]: undefined }, { [name]: value as string });
      expect(outcome.status, name + outcome.stdout).toBe(1);
      expect(cliFailureNames(outcome.stdout)[0], name).toBe(name);
      expect(outcome.stdout, name).toContain(`${name} is set only in the reviewer's shell`);
    }
    // PHI_DATABASE_PORT is optional; a shell-only declaration still fails by name.
    const shellPort = runPreflightCli(targetFile, { PHI_DATABASE_PORT: "5432" });
    expect(cliFailureNames(shellPort.stdout)).toEqual(["PHI_DATABASE_PORT"]);

    // The disabled path keeps the documented merge: an explicit false in the file passes with shell-only values.
    const disabledFile = validEnv({ DATABASE_URL: undefined });
    const disabled = runPreflightCli(disabledFile, {
      DATABASE_URL: "postgres://db.example.invalid/ccm",
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
      PGHOST: "db.example.invalid"
    });
    expect(disabled.status, disabled.stdout + disabled.stderr).toBe(0);

    // Under the documented merge rule (file overrides shell), the disabled path accepts a shell-only
    // IMPROVEMENT_SYSTEM_ENABLED=false for a file that omits it: the merged flag is an explicit false.
    const shellFalse = runPreflightCli(validEnv({ IMPROVEMENT_SYSTEM_ENABLED: undefined }), { IMPROVEMENT_SYSTEM_ENABLED: "false" });
    expect(shellFalse.status).toBe(0);
  });

  // Astra round 19 P1: dotenv.parse keeps an embedded NUL while the backend's dotenv.populate truncates the value at
  // that byte, so the preflight must not approve a secret config.ts would read as 3 characters. The shared loader
  // rejects the file, naming only the variable and printing no part of the value.
  it("fails an --env-file whose hash secret contains a NUL byte without printing either part of the secret", () => {
    const beforeNul = "q7z";
    const afterNul = "synthetic-after-nul-value-000032";
    expect(afterNul).toHaveLength(32);
    const databaseUrl = syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "db.example.invalid:5432/ccm");
    const targetFile: Record<string, string | undefined> = validEnv({
      ...enabledOnPhiTarget,
      IMPROVEMENT_HASH_SECRET: afterNul,
      DATABASE_URL: databaseUrl
    });

    const control = runPreflightCli(targetFile, {});
    expect(control.status, control.stdout + control.stderr).toBe(0);

    const nulSecret = runPreflightCli({ ...targetFile, IMPROVEMENT_HASH_SECRET: `${beforeNul}\u0000${afterNul}` }, {});
    expect(nulSecret.status, nulSecret.stdout + nulSecret.stderr).toBe(1);
    expect(nulSecret.stdout).not.toContain("Status: PASS");
    expect(nulSecret.stderr).toContain("FAIL: The --env-file value of IMPROVEMENT_HASH_SECRET contains a NUL character.");
    for (const fragment of [beforeNul, afterNul, "\u0000", "synthetic-db-password"]) {
      expect(nulSecret.stdout + nulSecret.stderr).not.toContain(fragment);
    }

    // Astra round 20 P2: other control characters survive into process.env and satisfy config.ts, so a secret
    // holding U+0001, U+007F, and U+0085 passes the enabled path.
    const controlSecret = `${afterNul.slice(0, 16)}\u0001\u007f${afterNul.slice(16)}\u0085`;
    const controlSecretRun = runPreflightCli({ ...targetFile, IMPROVEMENT_HASH_SECRET: controlSecret }, {});
    expect(controlSecretRun.status, controlSecretRun.stdout + controlSecretRun.stderr).toBe(0);
    expect(controlSecretRun.stdout + controlSecretRun.stderr).not.toContain(afterNul.slice(0, 16));

    // The disabled path uses the same loader: a NUL in an unrelated value fails, other control characters do not.
    const disabledNul = runPreflightCliWithFileText(envFileText(validEnv(), ["SYNTHETIC_FLAG=a\u0000b"]), {});
    expect(disabledNul.status).toBe(1);
    expect(disabledNul.stderr).toContain("FAIL: The --env-file value of SYNTHETIC_FLAG contains a NUL character.");
    for (const line of ["SYNTHETIC_FLAG=a\u0001b", "SYNTHETIC_DEL=a\u007fb", "SYNTHETIC_C1=a\u0085b"]) {
      const disabled = runPreflightCliWithFileText(envFileText(validEnv(), [line]), {});
      expect(disabled.status, line + disabled.stdout + disabled.stderr).toBe(0);
    }
  });

  // Astra round 12 P1: on the enabled --env-file path EVERY check (not only the improvement-relevant ones) is
  // evaluated against the reviewed file alone. Production evidence or an approval that only the reviewer's shell
  // supplies must never satisfy a check: the backend started with the file alone would not see it.
  it("evaluates every enabled --env-file check against the file alone, naming each shell-only variable", () => {
    const databaseUrl = syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "db.example.invalid:5432/ccm");
    const targetFile: Record<string, string | undefined> = validEnv({
      ...enabledOnPhiTarget,
      IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
      DATABASE_URL: databaseUrl
    });
    const control = runPreflightCli(targetFile, {});
    expect(control.status, control.stdout + control.stderr).toBe(0);

    // The Astra repro: the file omits NODE_ENV (the backend would default to development) and only the shell says
    // production. The shell value is ignored, the production check fails, and the shell-only variable is named.
    // Since Astra round 13 the embedded PHI gate also requires NODE_ENV=production, so the enabled flag fails too,
    // and (no-hide fix) the gate's own NODE_ENV finding is reported as well.
    const shellNodeEnv = runPreflightCli({ ...targetFile, NODE_ENV: undefined }, { NODE_ENV: "production" });
    expect(shellNodeEnv.status, shellNodeEnv.stdout).toBe(1);
    expect(cliFailureNames(shellNodeEnv.stdout)).toEqual(["NODE_ENV", "NODE_ENV", "IMPROVEMENT_SYSTEM_ENABLED", "NODE_ENV"]);
    expect(shellNodeEnv.stdout).toContain("- NODE_ENV: PHI gate: Set NODE_ENV=production;");
    expect(shellNodeEnv.stdout).toContain("NODE_ENV is set only in the reviewer's shell");
    expect(shellNodeEnv.stdout).toContain("Set NODE_ENV=production.");

    // The file omits the per-deploy owner go/no-go and only the shell confirms it. The embedded PHI gate sees no
    // approval, so the enabled flag fails too, and the shell-only approval is named first. The gate's own go/no-go
    // finding now follows as a "PHI gate:" finding (no-hide fix).
    const shellGoNoGo = runPreflightCli({ ...targetFile, PHI_OWNER_GO_NO_GO_CONFIRMED: undefined }, { PHI_OWNER_GO_NO_GO_CONFIRMED: "true" });
    expect(shellGoNoGo.status, shellGoNoGo.stdout).toBe(1);
    expect(cliFailureNames(shellGoNoGo.stdout)).toEqual([
      "PHI_OWNER_GO_NO_GO_CONFIRMED",
      "IMPROVEMENT_SYSTEM_ENABLED",
      "PHI_OWNER_GO_NO_GO_CONFIRMED"
    ]);
    expect(shellGoNoGo.stdout).toContain("PHI_OWNER_GO_NO_GO_CONFIRMED is set only in the reviewer's shell");

    // A file value still overrides a conflicting shell value with no finding (the variable is in the file).
    expect(runPreflightCli(targetFile, { NODE_ENV: "development", PHI_OWNER_GO_NO_GO_CONFIRMED: "false" }).status).toBe(0);
    // A shell-only variable that no check reads is not a finding.
    expect(runPreflightCli(targetFile, { SYNTHETIC_UNRELATED_REVIEWER_SETTING: "1" }).status).toBe(0);

    // Generalised: moving ANY variable of the passing file to the shell fails, and the first finding names it.
    for (const [name, value] of Object.entries(targetFile)) {
      if (value === undefined) continue;
      const outcome = runPreflightCli({ ...targetFile, [name]: undefined }, { [name]: value });
      expect(outcome.status, name + outcome.stdout).toBe(1);
      expect(cliFailureNames(outcome.stdout)[0], name).toBe(name);
      expect(outcome.stdout, name).toContain(`${name} is set only in the reviewer's shell`);
      for (const fragment of [syntheticImprovementHashSecret, "synthetic-db-password"]) {
        expect(outcome.stdout + outcome.stderr, name).not.toContain(fragment);
      }
    }

    // The disabled path keeps the documented merge: shell-only production evidence still counts there.
    const disabled = runPreflightCli(validEnv({ NODE_ENV: undefined }), { NODE_ENV: "production" });
    expect(disabled.status, disabled.stdout + disabled.stderr).toBe(0);
  });

  // Astra round 11 P1: --env-file must read values exactly as the backend's dotenv does. An unquoted inline comment
  // is not part of the value, and a quoted value keeps a literal "#".
  it("parses --env-file with the backend's dotenv semantics for inline comments and quoted '#'", async () => {
    const { loadEnvFile } = await loadPreflight();
    const backendRequire = createRequire(import.meta.url);
    const dotenv = backendRequire("dotenv") as { parse: (source: string) => Record<string, string> };
    const shortSecret = "s5ynt";
    const hashQuotedSecret = "synthetic#improvement#hash#secret-0001";
    const fileLines = [
      `IMPROVEMENT_HASH_SECRET=${shortSecret} # synthetic comment that is long enough to pass the old length check`,
      `QUOTED_HASH_SECRET="${hashQuotedSecret}"`,
      `UNSPACED_COMMENT=abc#def`,
      `SINGLE_QUOTED='${hashQuotedSecret}'`,
      `export EXPORTED_VALUE=synthetic-exported`
    ];
    const directory = mkdtempSync(join(tmpdir(), "ccm-preflight-dotenv-"));
    try {
      const envFile = join(directory, "target.env");
      writeFileSync(envFile, `${fileLines.join("\n")}\n`);
      const loaded = loadEnvFile(envFile);
      expect(loaded).toEqual(dotenv.parse(`${fileLines.join("\n")}\n`));
      expect(loaded.IMPROVEMENT_HASH_SECRET).toBe(shortSecret);
      expect(loaded.QUOTED_HASH_SECRET).toBe(hashQuotedSecret);
      expect(loaded.UNSPACED_COMMENT).toBe("abc");
      expect(loaded.SINGLE_QUOTED).toBe(hashQuotedSecret);
      expect(loaded.EXPORTED_VALUE).toBe("synthetic-exported");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }

    // With --env-file, pg's default port is not assumed, so the file sets PGPORT for validEnv's portless URL.
    const enabledFile = validEnv({ ...enabledOnPhiTarget, PGPORT: "5432", IMPROVEMENT_HASH_SECRET: undefined });
    // The Astra repro: a five-character secret followed by an unquoted comment. config.ts reads five characters.
    const inlineComment = runPreflightCliWithFileText(envFileText(enabledFile, [fileLines[0]]), {});
    expect(inlineComment.status, inlineComment.stdout).toBe(1);
    // The short secret no longer returns early: the embedded gate also fails on it, adding IMPROVEMENT_SYSTEM_ENABLED
    // and its own "PHI gate:" hash-secret finding.
    const shortSecretNames = ["IMPROVEMENT_HASH_SECRET", "IMPROVEMENT_SYSTEM_ENABLED", "IMPROVEMENT_HASH_SECRET"];
    expect(cliFailureNames(inlineComment.stdout)).toEqual(shortSecretNames);
    expect(inlineComment.stdout + inlineComment.stderr).not.toContain(shortSecret);
    // An unspaced "#" also starts a dotenv comment in an unquoted value.
    const unspaced = runPreflightCliWithFileText(
      envFileText(enabledFile, [`IMPROVEMENT_HASH_SECRET=s5ynt#${"x".repeat(40)}`]),
      {}
    );
    expect(cliFailureNames(unspaced.stdout)).toEqual(shortSecretNames);
    // A quoted secret keeps its literal "#" characters and passes at full length.
    for (const line of [`IMPROVEMENT_HASH_SECRET="${hashQuotedSecret}"`, `IMPROVEMENT_HASH_SECRET='${hashQuotedSecret}' # comment`]) {
      const quoted = runPreflightCliWithFileText(envFileText(enabledFile, [line]), {});
      expect(quoted.status, line + quoted.stdout + quoted.stderr).toBe(0);
      expect(quoted.stdout + quoted.stderr).not.toContain(hashQuotedSecret);
    }
    // A quoted value whose length reaches 32 only through a trailing comment still fails.
    const quotedShort = runPreflightCliWithFileText(
      envFileText(enabledFile, [`IMPROVEMENT_HASH_SECRET="s5#yn" # synthetic comment that is long enough to pass`]),
      {}
    );
    expect(cliFailureNames(quotedShort.stdout)).toEqual(shortSecretNames);
  });

  // Astra round 10 P1: pg forwards startup options from the URL `options` parameter or PGOPTIONS, so a permitted
  // login that is a member of a rehearsal role could select it (-c role=...) after the role checks pass.
  it("rejects DATABASE_URL startup options and PGOPTIONS on the enabled path without reporting them", async () => {
    const base = syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "db.example.invalid/ccm");
    const roleOption = "-c%20role%3Dccm_sync_prod_rehearsal";
    const urlCases = [
      `${base}?options=${roleOption}`,
      `${base}?sslmode=verify-full&options=${roleOption}`,
      `${base}?opt%69ons=${roleOption}`,
      `${base}?options=&options=${roleOption}`,
      `${base}?options=--search_path%3Drehearsal_schema`,
      `${base}?OPTIONS=${roleOption}`
    ];
    const secretFragments = ["ccm_sync_prod_rehearsal", "role=", "role%3D", "search_path", "rehearsal_schema", "synthetic-db-password", "db.example.invalid"];
    for (const databaseUrl of urlCases) {
      const { result, report } = await expectOnlyEnabledFailure({ DATABASE_URL: databaseUrl }, "DATABASE_URL");
      for (const fragment of [databaseUrl, ...secretFragments]) {
        expect(report, databaseUrl).not.toContain(fragment);
        expect(JSON.stringify(result), databaseUrl).not.toContain(fragment);
      }
    }
    for (const pgOptions of ["-c role=ccm_sync_prod_rehearsal", "--search_path=rehearsal_schema", " "]) {
      const { result, report } = await expectOnlyEnabledFailure({ PGOPTIONS: pgOptions }, "DATABASE_URL");
      for (const fragment of secretFragments) {
        expect(report, pgOptions).not.toContain(fragment);
        expect(JSON.stringify(result), pgOptions).not.toContain(fragment);
      }
    }

    // An empty options parameter or PGOPTIONS passes no startup options, as in pg.
    const enabled = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };
    expect((await run({ ...enabled, DATABASE_URL: `${base}?options=` })).ok).toBe(true);
    expect((await run({ ...enabled, PGOPTIONS: "" })).ok).toBe(true);

    // pg's own parse is also checked for startup options.
    const { runPreflight } = await loadPreflight();
    const parseWithOptions = (value: string) => {
      const parsed = new URL(value);
      return {
        host: decodeURIComponent(parsed.hostname),
        port: parsed.port,
        user: decodeURIComponent(parsed.username),
        database: decodeURI(parsed.pathname.slice(1)) || null,
        options: "-c role=ccm_sync_prod_rehearsal"
      };
    };
    const env = validEnv({ ...enabled, DATABASE_URL: base });
    expect(runPreflight(env).ok).toBe(true);
    expect(failureNames(runPreflight(env, { pgConnectionStringParse: parseWithOptions }))).toEqual(["DATABASE_URL"]);

    // With --env-file, PGOPTIONS counts only from the target file; the reviewer's shell does not reach the backend.
    const targetFile = validEnv({ ...enabled, DATABASE_URL: syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", "db.example.invalid:5432/ccm") });
    const fromFile = runPreflightCli({ ...targetFile, PGOPTIONS: "-c role=ccm_sync_prod_rehearsal" }, {});
    expect(fromFile.status, fromFile.stdout + fromFile.stderr).toBe(1);
    expect(cliFailureNames(fromFile.stdout)).toEqual(["DATABASE_URL"]);
    for (const fragment of secretFragments) {
      expect(fromFile.stdout + fromFile.stderr).not.toContain(fragment);
    }
    // Astra round 11: a shell-only PGOPTIONS cannot reach the evaluated target, and it is reported by name.
    const fromShell = runPreflightCli(targetFile, { PGOPTIONS: "-c role=ccm_sync_prod_rehearsal" });
    expect(fromShell.status, fromShell.stdout + fromShell.stderr).toBe(1);
    expect(cliFailureNames(fromShell.stdout)).toEqual(["PGOPTIONS"]);
    for (const fragment of secretFragments) {
      expect(fromShell.stdout + fromShell.stderr).not.toContain(fragment);
    }
  });

  // Astra round 10 P2: the parser copy drops uselibpqcompat with the certificate-file parameters, so the driver's
  // "sslmode=verify-ca requires sslrootcert" refusal must be checked on the original query first.
  it("fails a DATABASE_URL the installed driver refuses for uselibpqcompat verify-ca without sslrootcert", async () => {
    const { runPreflight } = await loadPreflight();
    const backendRequire = createRequire(import.meta.url);
    const pgConnectionString = createRequire(backendRequire.resolve("pg"))("pg-connection-string") as {
      parse: (value: string) => unknown;
    };
    const declaration = phiDatabaseDeclaration("dpg-example-a", "ccm_sync_phi_production");
    const target = (query: string) =>
      syntheticDatabaseUrl("postgres", "ccm_sync_phi", "synthetic-db-password", `dpg-example-a/ccm_sync_phi_production?${query}`);

    const refused = [
      "uselibpqcompat=true&sslmode=verify-ca",
      "sslmode=verify-ca&uselibpqcompat=true",
      "uselibpqcompat=true&sslmode=require&sslmode=verify-ca",
      "uselibpqcompat=true&sslrootcert=&sslmode=verify-ca",
      "uselibpq%63ompat=true&ssl%6dode=verify-ca",
      "uselibpqcompat=false&uselibpqcompat=true&sslmode=verify-ca"
    ];
    for (const query of refused) {
      const databaseUrl = target(query);
      // The installed driver refuses this URL before connecting (no certificate file is involved).
      expect(() => pgConnectionString.parse(databaseUrl), query).toThrow(/verify-ca/);
      const { result, report } = await expectOnlyEnabledFailure({ ...declaration, DATABASE_URL: databaseUrl }, "DATABASE_URL");
      // The finding is the fixed DATABASE_URL guidance (which names the parameters, not their values); no part of the
      // URL is reported.
      for (const fragment of [databaseUrl, query, "dpg-example-a", "ccm_sync_phi_production", "synthetic-db-password"]) {
        expect(report, query).not.toContain(fragment);
        expect(JSON.stringify(result), query).not.toContain(fragment);
      }
      // It also fails when pg's parser cannot be resolved.
      const enabledEnv = validEnv({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        ...declaration,
        DATABASE_URL: databaseUrl
      });
      expect(failureNames(runPreflight(enabledEnv, { pgConnectionStringParse: null })), query).toEqual(["DATABASE_URL"]);
    }

    // Combinations the driver accepts without reading a file still pass.
    const enabled = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret, ...declaration };
    for (const query of [
      "uselibpqcompat=true&sslmode=verify-full",
      "uselibpqcompat=true&sslmode=require",
      "uselibpqcompat=false&sslmode=verify-ca",
      "sslmode=verify-ca",
      "uselibpqcompat=true&sslmode=verify-ca&uselibpqcompat=false"
    ]) {
      expect(() => pgConnectionString.parse(target(query)), query).not.toThrow();
      const passed = await run({ ...enabled, DATABASE_URL: target(query) });
      expect(passed.ok, query).toBe(true);
    }
  });

  it("fails an enabled improvement runtime closed when a PHI database declaration is missing or malformed", async () => {
    const enabled = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };
    const { formatReport, runPreflight } = await loadPreflight();
    for (const [override, expectedNames] of [
      [{ PHI_DATABASE_HOST: undefined }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_HOST: "   " }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_DB_NAME: undefined }, ["PHI_DATABASE_DB_NAME"]],
      [{ PHI_DATABASE_HOST: undefined, PHI_DATABASE_DB_NAME: undefined }, ["PHI_DATABASE_HOST", "PHI_DATABASE_DB_NAME"]],
      [{ PHI_DATABASE_HOST: "db.example.invalid:5432" }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_HOST: "postgres://db.example.invalid" }, ["PHI_DATABASE_HOST"]],
      // Astra round 14: a declaration may not carry brackets around a DNS name, percent escapes, or other characters.
      [{ PHI_DATABASE_HOST: "db.example.invalid]" }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_HOST: "[db.example.invalid]" }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_HOST: "db.example.invalid%5D" }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_HOST: "db_example.invalid" }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_HOST: "[2001:db8::1" }, ["PHI_DATABASE_HOST"]],
      // Astra round 15: no bracketed IPv6 declaration (the driver never connects to a bracketed host), and no
      // non-ASCII character that only becomes ASCII after case folding.
      [{ PHI_DATABASE_HOST: "[2001:db8::1]" }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_HOST: "db.example.invalid\u212a" }, ["PHI_DATABASE_HOST"]],
      [{ PHI_DATABASE_PORT: "not-a-port" }, ["PHI_DATABASE_PORT"]],
      [{ PHI_DATABASE_PORT: "70000" }, ["PHI_DATABASE_PORT"]]
    ] as Array<[Record<string, string | undefined>, string[]]>) {
      const result = runPreflight(validEnv({ ...enabled, ...override }));
      const report = formatReport(result);

      expect(result.ok, JSON.stringify(override)).toBe(false);
      expect(failureNames(result), JSON.stringify(override)).toEqual(expectedNames);
      for (const fragment of ["db.example.invalid", "not-a-port", "70000"]) {
        expect(report).not.toContain(fragment);
        expect(JSON.stringify(result)).not.toContain(fragment);
      }
    }
    // A missing declaration never reports a matching DATABASE_URL, but a non-PHI DATABASE_URL is still reported.
    const nonPhiUrl = syntheticDatabaseUrl("postgres", "db-user", "db-pass", "db.example.invalid/ccm_dev");
    expect(
      failureNames(runPreflight(validEnv({ ...enabled, PHI_DATABASE_HOST: undefined, DATABASE_URL: nonPhiUrl })))
    ).toEqual(["PHI_DATABASE_HOST", "DATABASE_URL"]);
    // The declarations are not required while the improvement runtime is disabled (unchanged behavior).
    expect(
      (
        await run({ ...syntheticPhiTargetEnv, PHI_DATABASE_HOST: undefined, PHI_DATABASE_DB_NAME: undefined })
      ).ok
    ).toBe(true);
    expect((await run({ PHI_DATABASE_HOST: undefined, PHI_DATABASE_DB_NAME: undefined })).ok).toBe(true);
  });

  // Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT (relayed by Casey) allows
  // IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true in the PHI gate, recognizing her 2026-06-02 approval. The preflight
  // does not pin the iPhone flag itself; on the verified-PHI improvement path it inherits the PHI gate rule.
  it("inherits the PHI gate iPhone bidirectional sync rule on the verified-PHI improvement path", async () => {
    const enabled = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };
    for (const flag of ["true", "false"]) {
      const result = await run({ ...enabled, IPHONE_BIDIRECTIONAL_SYNC_ENABLED: flag });

      expect(result.ok, flag).toBe(true);
      expect(result.failures, flag).toEqual([]);
    }
    for (const flag of [undefined, "", "maybe", " true ", "true ", "\ttrue"]) {
      const result = await run({ ...enabled, IPHONE_BIDIRECTIONAL_SYNC_ENABLED: flag });

      expect(result.ok, JSON.stringify(flag)).toBe(false);
      // The gate's own finding is now reported too (no-hide fix).
      expect(failureNames(result)).toEqual(["IMPROVEMENT_SYSTEM_ENABLED", "IPHONE_BIDIRECTIONAL_SYNC_ENABLED"]);
      expect(result.failures[0].action).toContain("verified PHI production target");
      expect(result.failures[1].action).toMatch(/^PHI gate: /);
    }
  });

  it("keeps the generic preflight independent of the iPhone bidirectional sync flag", async () => {
    for (const flag of [undefined, "true", "false"]) {
      expect((await run({ IPHONE_BIDIRECTIONAL_SYNC_ENABLED: flag })).ok, String(flag)).toBe(true);
    }
  });

  it("rejects whitespace-padded truthy improvement flags that config.ts reads as disabled", async () => {
    for (const flag of [" true ", "true ", " true", "\ttrue", " 1 ", " yes", "on\n"]) {
      const result = await run({
        ...syntheticPhiTargetEnv,
        IMPROVEMENT_SYSTEM_ENABLED: flag,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
      });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toEqual(["IMPROVEMENT_SYSTEM_ENABLED"]);
      expect(result.failures[0].action).toContain("Remove surrounding whitespace");
    }
    for (const flag of ["TRUE", "True", "1", "yes", "ON"]) {
      const result = await run({
        ...syntheticPhiTargetEnv,
        PGUSER: enabledOnPhiTarget.PGUSER,
        IMPROVEMENT_SYSTEM_ENABLED: flag,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
      });

      expect(result.ok).toBe(true);
    }
  });

  it("fails the enabled improvement runtime without a hash secret", async () => {
    for (const secret of [undefined, "", "   "]) {
      const result = await run({ ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: secret });

      expect(result.ok).toBe(false);
      // The missing secret no longer returns early: the embedded gate runs, fails on the same secret, and adds the
      // IMPROVEMENT_SYSTEM_ENABLED finding and its own hash-secret finding with the "PHI gate: " prefix.
      expect(failureNames(result)).toEqual(["IMPROVEMENT_HASH_SECRET", "IMPROVEMENT_SYSTEM_ENABLED", "IMPROVEMENT_HASH_SECRET"]);
      expect(result.failures[0].action).not.toMatch(/^PHI gate: /);
      expect(result.failures[2].action).toBe(
        "PHI gate: Set IMPROVEMENT_HASH_SECRET to a server-only secret of at least 32 characters, or set IMPROVEMENT_SYSTEM_ENABLED=false."
      );
    }
  });

  it("fails the enabled improvement runtime with a short hash secret", async () => {
    const thirtyOne = "s".repeat(31);
    for (const secret of ["too-short", thirtyOne, `  ${thirtyOne}       `]) {
      const result = await run({ ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: secret });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toContain("IMPROVEMENT_HASH_SECRET");
    }
    expect((await run({ ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: "s".repeat(32) })).ok).toBe(true);
  });

  it("still requires the improvement flag to be explicit", async () => {
    for (const flag of [undefined, "maybe"]) {
      const result = await run({
        IMPROVEMENT_SYSTEM_ENABLED: flag,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret
      });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toContain("IMPROVEMENT_SYSTEM_ENABLED");
    }
  });

  it("keeps other gates closed when the improvement runtime is enabled", async () => {
    for (const name of ["BACKEND_EXPORT_ENABLED", "CASEPROOF_ACCOUNTS_ENABLED"]) {
      const result = await run({
        ...enabledOnPhiTarget,
        IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret,
        [name]: "true"
      });

      expect(result.ok).toBe(false);
      expect(failureNames(result)).toContain(name);
    }
  });

  it("never reports the improvement hash secret", async () => {
    const { formatReport, runPreflight } = await loadPreflight();
    for (const secret of [syntheticImprovementHashSecret, "short-improvement-secret"]) {
      const result = runPreflight(validEnv({ ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: secret }));
      const report = formatReport(result);

      expect(report).not.toContain(secret);
      expect(JSON.stringify(result)).not.toContain(secret);
      if (secret !== syntheticImprovementHashSecret) {
        expect(report).toContain("IMPROVEMENT_HASH_SECRET");
      }
    }
  });

  it("fails when the backend export flag is enabled in production", async () => {
    const result = await run({ BACKEND_EXPORT_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("BACKEND_EXPORT_ENABLED");
  });

  it("fails when the backend export flag is missing (not explicitly false)", async () => {
    const result = await run({ BACKEND_EXPORT_ENABLED: undefined });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("BACKEND_EXPORT_ENABLED");
  });

  it("fails when the doctor contact sync flag is enabled in production", async () => {
    const result = await run({ DOCTOR_CONTACT_SYNC_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("DOCTOR_CONTACT_SYNC_ENABLED");
  });

  it("fails when the doctor contact sync flag is missing (not explicitly false)", async () => {
    const result = await run({ DOCTOR_CONTACT_SYNC_ENABLED: undefined });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("DOCTOR_CONTACT_SYNC_ENABLED");
  });

  it("fails when the pending review sync flag is enabled in production", async () => {
    const result = await run({ PENDING_REVIEW_SYNC_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PENDING_REVIEW_SYNC_ENABLED");
  });

  it("fails when the pending review sync flag is missing (not explicitly false)", async () => {
    const result = await run({ PENDING_REVIEW_SYNC_ENABLED: undefined });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PENDING_REVIEW_SYNC_ENABLED");
  });

  it("fails when the patient sync flag is enabled in production", async () => {
    const result = await run({ PATIENT_SYNC_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PATIENT_SYNC_ENABLED");
  });

  it("fails when the patient sync flag is missing (not explicitly false)", async () => {
    const result = await run({ PATIENT_SYNC_ENABLED: undefined });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PATIENT_SYNC_ENABLED");
  });

  it("fails when the task-item sync flag is enabled in production", async () => {
    const result = await run({ TASK_ITEM_SYNC_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("TASK_ITEM_SYNC_ENABLED");
  });

  it("fails when the task-item sync flag is missing (not explicitly false)", async () => {
    const result = await run({ TASK_ITEM_SYNC_ENABLED: undefined });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("TASK_ITEM_SYNC_ENABLED");
  });

  it("fails when the operational-asset sync flag is enabled in production", async () => {
    const result = await run({ OPERATIONAL_ASSET_SYNC_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("OPERATIONAL_ASSET_SYNC_ENABLED");
  });

  it("fails when the operational-asset sync flag is missing (not explicitly false)", async () => {
    const result = await run({ OPERATIONAL_ASSET_SYNC_ENABLED: undefined });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("OPERATIONAL_ASSET_SYNC_ENABLED");
  });

  it("fails when the AI extract flag is enabled in production", async () => {
    const result = await run({ AI_EXTRACT_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("AI_EXTRACT_ENABLED");
  });

  it("requires the CaseProof accounts flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_ACCOUNTS_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_ACCOUNTS_ENABLED");

    const missing = await run({ CASEPROOF_ACCOUNTS_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_ACCOUNTS_ENABLED");
  });

  it("requires the CaseProof lab-directory flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_LAB_DIRECTORY_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_LAB_DIRECTORY_ENABLED");

    const missing = await run({ CASEPROOF_LAB_DIRECTORY_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_LAB_DIRECTORY_ENABLED");
  });

  it("requires the CaseProof external exchange/send flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_EXTERNAL_EXCHANGE_ENABLED");

    const missing = await run({ CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_EXTERNAL_EXCHANGE_ENABLED");
  });

  it("requires the CaseProof synthetic trial-workspace flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED");
  });

  it("requires the CaseProof synthetic case-summary flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED");
  });

  it("requires the CaseProof synthetic trial review-progress flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED");
  });

  it("requires the CaseProof synthetic missing-information resolution flag to be explicitly disabled in production", async () => {
    const enabled = await run({
      CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "true"
    });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain(
      "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED"
    );

    const missing = await run({
      CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: undefined
    });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain(
      "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED"
    );
  });

  it("requires the CaseProof synthetic trial handoff-rehearsal flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED");
  });

  it("requires the CaseProof synthetic-staging flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_SYNTHETIC_STAGING_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_SYNTHETIC_STAGING_ENABLED");

    const missing = await run({ CASEPROOF_SYNTHETIC_STAGING_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_SYNTHETIC_STAGING_ENABLED");
  });

  it("requires synthetic tester admission to be explicitly disabled in production", async () => {
    for (const key of ["CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED", "CASEPROOF_SYNTHETIC_TESTER_ENABLED"]) {
      for (const value of ["true", undefined]) {
        const result = await run({ [key]: value });
        expect(result.ok).toBe(false);
        expect(failureNames(result)).toContain(key);
      }
    }
  });

  it("requires the hosted human-trial flag to be explicitly disabled in production", async () => {
    const enabled = await run({ CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true" });
    expect(enabled.ok).toBe(false);
    expect(failureNames(enabled)).toContain("CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED");

    const missing = await run({ CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: undefined });
    expect(missing.ok).toBe(false);
    expect(failureNames(missing)).toContain("CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED");

    const window = await run({
      CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: "2026-07-15T15:00:00.000Z"
    });
    expect(window.ok).toBe(false);
    expect(failureNames(window)).toContain(
      "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT"
    );
  });

  it("fails when the AI extract flag is missing (not explicitly false)", async () => {
    const result = await run({ AI_EXTRACT_ENABLED: undefined });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("AI_EXTRACT_ENABLED");
  });

  it("allows AI extract flag during the owner-approved AI extract window", async () => {
    const result = await run({
      AI_EXTRACT_ENABLED: "true",
      AI_EXTRACT_OWNER_APPROVED_WINDOW: "true"
    });

    expect(result.ok).toBe(true);
  });

  it("fails when lab work log runtime flags are enabled without a separate owner window", async () => {
    const result = await run({
      LAB_WORKLOG_SYNC_ENABLED: "true",
      LAB_WORKLOG_IMPORT_ENABLED: "true",
      LAB_WORKLOG_IMPORT_SESSION_ENABLED: "true"
    });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(expect.arrayContaining([
      "LAB_WORKLOG_SYNC_ENABLED",
      "LAB_WORKLOG_IMPORT_ENABLED",
      "LAB_WORKLOG_IMPORT_SESSION_ENABLED"
    ]));
  });

  it("allows device-record sync flags during the owner-approved device-record window", async () => {
    const result = await run({
      DOCTOR_CONTACT_SYNC_ENABLED: "true",
      PENDING_REVIEW_SYNC_ENABLED: "true",
      PATIENT_SYNC_ENABLED: "true",
      TASK_ITEM_SYNC_ENABLED: "true",
      OPERATIONAL_ASSET_SYNC_ENABLED: "true",
      DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW: "true"
    });

    expect(result.ok).toBe(true);
  });

  it("still fails enabled device-record flags without the owner window", async () => {
    const result = await run({ PATIENT_SYNC_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("PATIENT_SYNC_ENABLED");
  });

  it("allows lab work log runtime flags only during a separate owner-approved lab row window", async () => {
    const result = await run({
      LAB_WORKLOG_SYNC_ENABLED: "true",
      LAB_WORKLOG_IMPORT_ENABLED: "true",
      LAB_WORKLOG_IMPORT_SESSION_ENABLED: "true",
      LAB_WORKLOG_OWNER_APPROVED_WINDOW: "true"
    });

    expect(result.ok).toBe(true);
  });

  it("fails when the synthetic IdP is enabled", async () => {
    const result = await run({ SYNTHETIC_OIDC_IDP_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("SYNTHETIC_OIDC_IDP_ENABLED");
  });

  it("fails when synthetic seeding is enabled", async () => {
    const result = await run({ SEED_SYNTHETIC_DATA: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("SEED_SYNTHETIC_DATA");
  });

  it("fails when OIDC auth diagnostics are enabled for PHI production", async () => {
    const result = await run({ OIDC_AUTH_DIAGNOSTICS_ENABLED: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("OIDC_AUTH_DIAGNOSTICS_ENABLED");
  });

  it("fails broad CORS", async () => {
    const result = await run({ CORS_ORIGIN: "*" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("CORS_ORIGIN");
  });

  it("fails localhost origins", async () => {
    const result = await run({
      CORS_ORIGIN: "http://localhost:5173",
      VITE_API_BASE_URL: "http://localhost:8788",
      VITE_OIDC_REDIRECT_URI: "http://localhost:5173/auth/callback",
      CSP_CONNECT_SRC: "'self' http://localhost:8788 https://idp.example.invalid"
    });

    expect(result.ok).toBe(false);
    expect(failureNames(result).filter((name) => name === "CORS_ORIGIN")).not.toEqual([]);
    expect(failureNames(result).filter((name) => name === "VITE_API_BASE_URL")).not.toEqual([]);
  });

  it("fails missing OIDC values", async () => {
    const result = await run({
      OIDC_ISSUER: "",
      OIDC_AUDIENCE: "",
      OIDC_JWKS_URL: "",
      OIDC_ROLE_CLAIM: "",
      VITE_OIDC_AUTHORITY: "",
      VITE_OIDC_CLIENT_ID: ""
    });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(expect.arrayContaining([
      "OIDC_ISSUER",
      "OIDC_AUDIENCE",
      "OIDC_JWKS_URL",
      "OIDC_ROLE_CLAIM",
      "VITE_OIDC_AUTHORITY",
      "VITE_OIDC_CLIENT_ID"
    ]));
  });

  it("fails MFA claim without an exact required value", async () => {
    const result = await run({ OIDC_MFA_CLAIM: "amr", OIDC_REQUIRED_MFA_VALUE: "" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("OIDC_REQUIRED_MFA_VALUE");
  });

  it("fails automatic production migrations unless acknowledged", async () => {
    const result = await run({ RUN_MIGRATIONS_ON_START: "true" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("RUN_MIGRATIONS_ON_START");
  });

  it("allows automatic production migrations when explicitly acknowledged", async () => {
    const result = await run({ RUN_MIGRATIONS_ON_START: "true", ALLOW_AUTO_MIGRATIONS: "true" });

    expect(result.ok).toBe(true);
  });

  it("fails redirect URI outside the production web origin", async () => {
    const result = await run({ VITE_OIDC_REDIRECT_URI: "https://other.example.invalid/auth/callback" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("VITE_OIDC_REDIRECT_URI");
  });

  it("fails missing CSP backend or IdP origins", async () => {
    const result = await run({ CSP_CONNECT_SRC: "'self' https://api.example.invalid" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("CSP_CONNECT_SRC");
  });

  it("fails wildcard CSP origins", async () => {
    const result = await run({ CSP_CONNECT_SRC: "'self' * https://api.example.invalid https://idp.example.invalid" });

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toContain("CSP_CONNECT_SRC");
  });

  it("does not print sensitive env values in the report", async () => {
    const { formatReport, runPreflight } = await loadPreflight();
    const result = runPreflight(validEnv({
      OIDC_AUDIENCE: "do-not-print-this-audience-value",
      VITE_OIDC_CLIENT_ID: "do-not-print-this-client-id",
      OIDC_ROLE_CLAIM: ""
    }));

    const report = formatReport(result);

    expect(report).not.toContain("do-not-print-this-audience-value");
    expect(report).not.toContain("do-not-print-this-client-id");
    expect(report).toContain("OIDC_ROLE_CLAIM");
  });

  it("lets env-file values override ambient process env values", async () => {
    const { mergePreflightEnv, runPreflight } = await loadPreflight();
    const ambientEnv = validEnv({
      AUTH_MODE: "oidc",
      DEV_AUTH_ENABLED: "false",
      VITE_DEV_AUTH_ENABLED: "false"
    });
    const fileEnv = {
      AUTH_MODE: "token",
      DEV_AUTH_ENABLED: "true",
      VITE_DEV_AUTH_ENABLED: "true"
    };

    const result = runPreflight(mergePreflightEnv(ambientEnv, fileEnv));

    expect(result.ok).toBe(false);
    expect(failureNames(result)).toEqual(expect.arrayContaining([
      "AUTH_MODE",
      "DEV_AUTH_ENABLED",
      "VITE_DEV_AUTH_ENABLED"
    ]));
  });
});

// Riley's synthetic probe: each effective target differs from the valid synthetic PHI declarations in one way.
// [label, override, the target finding(s) the probe must produce]
const targetProbes: Array<[string, Record<string, string>, string[]]> = [
  ["wrong DB host", { DATABASE_URL: "postgres://db-other.example.invalid/ccm" }, ["DATABASE_URL"]],
  ["rehearsal DB name", { DATABASE_URL: "postgres://db.example.invalid/ccm_sync_prod_rehearsal" }, ["DATABASE_URL"]],
  ["?host= override", { DATABASE_URL: "postgres://db.example.invalid/ccm?host=db-other.example.invalid" }, ["DATABASE_URL"]],
  ["wrong redirect", { VITE_OIDC_REDIRECT_URI: "https://ccm.example.invalid/other/callback" }, ["VITE_OIDC_REDIRECT_URI"]],
  ["extra CORS origin", { CORS_ORIGIN: "https://ccm.example.invalid/,https://ccm-other.example.invalid" }, ["CORS_ORIGIN"]],
  [
    "wrong CORS origin",
    { CORS_ORIGIN: "https://ccm-other.example.invalid", VITE_OIDC_REDIRECT_URI: "https://ccm-other.example.invalid/auth/callback" },
    ["CORS_ORIGIN", "VITE_OIDC_REDIRECT_URI"]
  ],
  [
    "wrong API origin",
    {
      VITE_API_BASE_URL: "https://api-other.example.invalid",
      CSP_CONNECT_SRC: "'self' https://api-other.example.invalid https://idp.example.invalid"
    },
    ["VITE_API_BASE_URL"]
  ]
];

const enabledPhi = { ...enabledOnPhiTarget, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret };

// Strict-path (CCM_DATA_CLASSIFICATION unset) envs built from the existing synthetic fixtures.
const strictInvarianceCases: Array<[string, Record<string, string | undefined>]> = [
  ["disabled generic", {}],
  ["disabled PHI target", syntheticPhiTargetEnv],
  ["enabled generic", { IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret }],
  [
    "enabled rehearsal target",
    { ...syntheticRehearsalTargetEnv, IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret }
  ],
  ["enabled PHI target", enabledPhi],
  ["enabled PHI target, BAA unset", { ...enabledPhi, PHI_VENDOR_BAA_CONFIRMED: undefined }],
  [
    "enabled PHI target, BAA and go/no-go unset",
    { ...enabledPhi, PHI_VENDOR_BAA_CONFIRMED: undefined, PHI_OWNER_GO_NO_GO_CONFIRMED: undefined }
  ],
  ["enabled PHI target, short secret", { ...enabledPhi, IMPROVEMENT_HASH_SECRET: "too-short" }],
  ["enabled PHI target, missing secret", { ...enabledPhi, IMPROVEMENT_HASH_SECRET: undefined }],
  ["enabled PHI target, padded flag", { ...enabledPhi, IMPROVEMENT_SYSTEM_ENABLED: " true " }],
  ["enabled PHI target, unrecognized flag", { ...enabledPhi, IMPROVEMENT_SYSTEM_ENABLED: "maybe" }],
  ["enabled PHI target, iPhone bidirectional flag unset", { ...enabledPhi, IPHONE_BIDIRECTIONAL_SYNC_ENABLED: undefined }],
  ["enabled PHI target, NODE_ENV staging", { ...enabledPhi, NODE_ENV: "staging" }],
  ...targetProbes.map(([label, override]): [string, Record<string, string | undefined>] => [`gate passing, ${label}`, { ...enabledPhi, ...override }]),
  ...targetProbes.map(([label, override]): [string, Record<string, string | undefined>] => [
    `BAA unset, ${label}`,
    { ...enabledPhi, PHI_VENDOR_BAA_CONFIRMED: undefined, ...override }
  ]),
  ["short secret, wrong DB host", { ...enabledPhi, IMPROVEMENT_HASH_SECRET: "too-short", ...targetProbes[0][1] }]
];

// Release behaviour: the failure names each strict-path case produced at release commit 10b3239f. Captured by
// extracting `git show 10b3239f:scripts/web-sync-production-preflight.mjs` and the matching PHI gate into a temporary
// directory under /tmp (with sync-backend/package.json and a node_modules symlink so imports resolved), running these
// exact fixtures through that release runPreflight once, and deleting the directory. Do not regenerate it from the
// current scripts.
const releaseFindingNames: Record<string, string[]> = {
  "disabled generic": [],
  "disabled PHI target": [],
  "enabled generic": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled rehearsal target": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled PHI target": [],
  "enabled PHI target, BAA unset": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled PHI target, BAA and go/no-go unset": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled PHI target, short secret": ["IMPROVEMENT_HASH_SECRET"],
  "enabled PHI target, missing secret": ["IMPROVEMENT_HASH_SECRET"],
  "enabled PHI target, padded flag": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled PHI target, unrecognized flag": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled PHI target, iPhone bidirectional flag unset": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled PHI target, NODE_ENV staging": ["NODE_ENV", "IMPROVEMENT_SYSTEM_ENABLED"],
  "gate passing, wrong DB host": ["DATABASE_URL"],
  "gate passing, rehearsal DB name": ["DATABASE_URL"],
  "gate passing, ?host= override": ["DATABASE_URL"],
  "gate passing, wrong redirect": ["VITE_OIDC_REDIRECT_URI"],
  "gate passing, extra CORS origin": ["CORS_ORIGIN"],
  "gate passing, wrong CORS origin": ["CORS_ORIGIN", "VITE_OIDC_REDIRECT_URI"],
  "gate passing, wrong API origin": ["VITE_API_BASE_URL"],
  "BAA unset, wrong DB host": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "BAA unset, rehearsal DB name": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "BAA unset, ?host= override": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "BAA unset, wrong redirect": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "BAA unset, extra CORS origin": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "BAA unset, wrong CORS origin": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "BAA unset, wrong API origin": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "short secret, wrong DB host": ["IMPROVEMENT_HASH_SECRET"]
};

// Post-change behaviour: the failure names each strict-path case produces with the no-hide fix (every embedded PHI
// gate failure listed as its own "PHI gate:" finding, and the target checks always run). Every case keeps its
// release pass/fail verdict, and failing cases only gain findings.
const expectedFindingNames: Record<string, string[]> = {
  "disabled generic": [],
  "disabled PHI target": [],
  "enabled generic": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_PRODUCTION_RESOURCE_CONFIRMATION", "PHI_OWNER_GO_NO_GO_CONFIRMED", "PHI_VENDOR_BAA_CONFIRMED", "PHI_BACKUP_RESTORE_CONFIRMED", "PHI_LOG_REVIEW_CONFIRMED", "PHI_DATABASE_CLEAN_START_CONFIRMED", "PHI_DATABASE_HAS_NO_SYNTHETIC_REHEARSAL_ROWS", "PHI_DATABASE_HAS_NO_REHEARSAL_AUDIT_ROWS", "PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND", "IPHONE_SYNC_ENABLED", "IPHONE_BIDIRECTIONAL_SYNC_ENABLED", "PHI_BACKEND_SERVICE_NAME", "PHI_WEB_SERVICE_NAME", "PHI_DATABASE_NAME", "PHI_BACKEND_ORIGIN", "PHI_WEB_ORIGIN", "PHI_API_ORIGIN", "PHI_CORS_ORIGIN", "PHI_ENTRA_REDIRECT_URI", "OIDC_AUTH_DIAGNOSTICS_ENABLED", "VITE_API_BASE_URL", "CORS_ORIGIN", "VITE_OIDC_REDIRECT_URI", "PHI_DATABASE_HOST", "PHI_DATABASE_DB_NAME", "DATABASE_URL"],
  "enabled rehearsal target": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_BACKEND_SERVICE_NAME", "PHI_BACKEND_SERVICE_NAME", "PHI_WEB_SERVICE_NAME", "PHI_WEB_SERVICE_NAME", "PHI_DATABASE_NAME", "PHI_DATABASE_NAME", "DATABASE_URL"],
  "enabled PHI target": [],
  "enabled PHI target, BAA unset": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED"],
  "enabled PHI target, BAA and go/no-go unset": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_OWNER_GO_NO_GO_CONFIRMED", "PHI_VENDOR_BAA_CONFIRMED"],
  // The hash secret appears twice on purpose: the preflight's own finding, then the embedded gate's "PHI gate:" one.
  "enabled PHI target, short secret": ["IMPROVEMENT_HASH_SECRET", "IMPROVEMENT_SYSTEM_ENABLED", "IMPROVEMENT_HASH_SECRET"],
  "enabled PHI target, missing secret": ["IMPROVEMENT_HASH_SECRET", "IMPROVEMENT_SYSTEM_ENABLED", "IMPROVEMENT_HASH_SECRET"],
  "enabled PHI target, padded flag": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled PHI target, unrecognized flag": ["IMPROVEMENT_SYSTEM_ENABLED"],
  "enabled PHI target, iPhone bidirectional flag unset": ["IMPROVEMENT_SYSTEM_ENABLED", "IPHONE_BIDIRECTIONAL_SYNC_ENABLED"],
  "enabled PHI target, NODE_ENV staging": ["NODE_ENV", "IMPROVEMENT_SYSTEM_ENABLED", "NODE_ENV"],
  "gate passing, wrong DB host": ["DATABASE_URL"],
  "gate passing, rehearsal DB name": ["DATABASE_URL"],
  "gate passing, ?host= override": ["DATABASE_URL"],
  "gate passing, wrong redirect": ["VITE_OIDC_REDIRECT_URI"],
  "gate passing, extra CORS origin": ["CORS_ORIGIN"],
  "gate passing, wrong CORS origin": ["CORS_ORIGIN", "VITE_OIDC_REDIRECT_URI"],
  "gate passing, wrong API origin": ["VITE_API_BASE_URL"],
  "BAA unset, wrong DB host": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED", "DATABASE_URL"],
  "BAA unset, rehearsal DB name": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED", "DATABASE_URL"],
  "BAA unset, ?host= override": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED", "DATABASE_URL"],
  "BAA unset, wrong redirect": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED", "VITE_OIDC_REDIRECT_URI"],
  "BAA unset, extra CORS origin": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED", "CORS_ORIGIN"],
  "BAA unset, wrong CORS origin": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED", "CORS_ORIGIN", "VITE_OIDC_REDIRECT_URI"],
  "BAA unset, wrong API origin": ["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED", "VITE_API_BASE_URL"],
  "short secret, wrong DB host": ["IMPROVEMENT_HASH_SECRET", "IMPROVEMENT_SYSTEM_ENABLED", "IMPROVEMENT_HASH_SECRET", "DATABASE_URL"]
};

const syntheticOwnerDeterminationRecord = "2026-11-24:synthetic owner determination record for tests";

// The enabled synthetic PHI fixture on the owner-determination path: the four replaced PHI_* attestations and
// PHI_VENDOR_BAA_CONFIRMED are unset, and the CCM_* confirmations and the record are set.
const enabledOwnerNotPhi: Record<string, string | undefined> = {
  ...enabledPhi,
  PHI_PRODUCTION_RESOURCE_CONFIRMATION: undefined,
  PHI_OWNER_GO_NO_GO_CONFIRMED: undefined,
  PHI_VENDOR_BAA_CONFIRMED: undefined,
  PHI_BACKUP_RESTORE_CONFIRMED: undefined,
  PHI_LOG_REVIEW_CONFIRMED: undefined,
  CCM_DATA_CLASSIFICATION: "owner_determined_not_phi",
  CCM_DATA_CLASSIFICATION_RECORD: syntheticOwnerDeterminationRecord,
  CCM_PRODUCTION_RESOURCE_CONFIRMED: "true",
  CCM_OWNER_GO_NO_GO_CONFIRMED: "true",
  CCM_BACKUP_RESTORE_CONFIRMED: "true",
  CCM_LOG_REVIEW_CONFIRMED: "true"
};

const strictGateFailureAction =
  "IMPROVEMENT_SYSTEM_ENABLED=true is allowed only for a verified PHI production target: this same env must pass scripts/web-sync-phi-production-gate.mjs. Set IMPROVEMENT_SYSTEM_ENABLED=false for generic and rehearsal production runs.";
const ownerNotPhiGateFailureAction =
  "IMPROVEMENT_SYSTEM_ENABLED=true is allowed only for a verified production target: this same env must pass scripts/web-sync-phi-production-gate.mjs (here with the owner's recorded not-PHI determination, CCM_DATA_CLASSIFICATION=owner_determined_not_phi). Set IMPROVEMENT_SYSTEM_ENABLED=false for generic and rehearsal production runs.";
const hashSecretAction =
  "Set IMPROVEMENT_HASH_SECRET to a server-only secret of at least 32 characters, or set IMPROVEMENT_SYSTEM_ENABLED=false.";
const preflightDataClassificationLine =
  "Data classification: owner determination recorded (CCM_DATA_CLASSIFICATION_RECORD), not a BAA attestation; see the PHI gate report.";

describe("web sync production preflight: owner data-classification option and no-hide target checks", () => {
  it("passes the enabled synthetic PHI fixture on the owner-determination path and notes the record in the report", async () => {
    const { formatReport, runPreflight } = await loadPreflight();
    const result = runPreflight(validEnv(enabledOwnerNotPhi));

    expect(result.ok, JSON.stringify(result.failures)).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.dataClassification).toEqual({ mode: "owner_determined_not_phi", recordValid: true });
    const report = formatReport(result);
    expect(report.split("\n").slice(0, 2)).toEqual([expect.stringMatching(/^PASS: /), preflightDataClassificationLine]);
    expect(report + JSON.stringify(result)).not.toContain(syntheticOwnerDeterminationRecord.slice("2026-11-24:".length));

    // PHI_VENDOR_BAA_CONFIRMED=false is accepted too.
    expect(runPreflight(validEnv({ ...enabledOwnerNotPhi, PHI_VENDOR_BAA_CONFIRMED: "false" })).ok).toBe(true);

    // A synthetic secret-like source never reaches the preflight result or report, valid or not.
    for (const [record, ok] of [
      ["2026-11-24:synthetic api key sk_test_0000000000", true],
      ["2026-11-24:synthetic api key sk_test_0000000000 ", false],
      ["2026-11-24:synthetic BAA api key sk_test_0000000000", false]
    ] as Array<[string, boolean]>) {
      for (const flag of ["true", "false"]) {
        const secretLike = runPreflight(validEnv({ ...enabledOwnerNotPhi, IMPROVEMENT_SYSTEM_ENABLED: flag, CCM_DATA_CLASSIFICATION_RECORD: record }));
        // With the flag false the gate does not run, but the shared record check still applies.
        expect(secretLike.ok, `${record} ${flag}`).toBe(ok);
        for (const fragment of ["sk_test", "0000000000", "api key"]) {
          expect(JSON.stringify(secretLike) + formatReport(secretLike), `${record} ${flag}`).not.toContain(fragment);
        }
      }
    }

    // The same option through --env-file passes and prints the line.
    const cli = runPreflightCli(validEnv({ ...enabledOwnerNotPhi, PGPORT: "5432" }), {});
    expect(cli.status, cli.stdout + cli.stderr).toBe(0);
    expect(cli.stdout).toContain(preflightDataClassificationLine);

    // The strict path report is unchanged: no data-classification line.
    const strict = runPreflight(validEnv(enabledPhi));
    expect(strict.ok).toBe(true);
    expect(formatReport(strict)).not.toContain("Data classification");
    expect(formatReport(await run())).not.toContain("Data classification");

    // An invalid record fails, and the preflight line is not printed.
    const invalidRecord = runPreflight(validEnv({ ...enabledOwnerNotPhi, CCM_DATA_CLASSIFICATION_RECORD: "2026-11-23:synthetic owner record" }));
    expect(failureNames(invalidRecord)).toEqual(["IMPROVEMENT_SYSTEM_ENABLED", "CCM_DATA_CLASSIFICATION_RECORD"]);
    expect(invalidRecord.failures[0].action).toBe(ownerNotPhiGateFailureAction);
    expect(formatReport(invalidRecord)).not.toContain("Data classification");
  });

  it("reports each Riley probe target finding on the owner-determination path", async () => {
    for (const [label, override, expectedNames] of targetProbes) {
      const result = await run({ ...enabledOwnerNotPhi, ...override });
      expect(result.ok, label).toBe(false);
      expect(failureNames(result), label).toEqual(expectedNames);
    }

    // A second missing flag is its own finding, after the reworded IMPROVEMENT_SYSTEM_ENABLED finding.
    const missingGoNoGo = await run({ ...enabledOwnerNotPhi, CCM_OWNER_GO_NO_GO_CONFIRMED: undefined });
    expect(failureNames(missingGoNoGo)).toEqual(["IMPROVEMENT_SYSTEM_ENABLED", "CCM_OWNER_GO_NO_GO_CONFIRMED"]);
    expect(missingGoNoGo.failures[0].action).toBe(ownerNotPhiGateFailureAction);
    expect(missingGoNoGo.failures[1].action).toBe("PHI gate: Owner go/no-go must be signed for this production switch-on.");

    // ...and it never hides a probe target finding.
    for (const [label, override, expectedNames] of targetProbes) {
      const result = await run({ ...enabledOwnerNotPhi, CCM_OWNER_GO_NO_GO_CONFIRMED: undefined, ...override });
      expect(failureNames(result), label).toEqual(["IMPROVEMENT_SYSTEM_ENABLED", "CCM_OWNER_GO_NO_GO_CONFIRMED", ...expectedNames]);
    }

    // The Riley combination: wrong DB host, wrong redirect, and a second missing flag together.
    const combined = await run({
      ...enabledOwnerNotPhi,
      CCM_OWNER_GO_NO_GO_CONFIRMED: undefined,
      CCM_LOG_REVIEW_CONFIRMED: undefined,
      ...targetProbes[0][1],
      ...targetProbes[3][1]
    });
    expect(failureNames(combined)).toEqual([
      "IMPROVEMENT_SYSTEM_ENABLED",
      "CCM_OWNER_GO_NO_GO_CONFIRMED",
      "CCM_LOG_REVIEW_CONFIRMED",
      "VITE_OIDC_REDIRECT_URI",
      "DATABASE_URL"
    ]);
  });

  it("reports each Riley probe target finding on the strict path when the PHI gate fails", async () => {
    for (const [label, override, expectedNames] of targetProbes) {
      const result = await run({ ...enabledPhi, PHI_VENDOR_BAA_CONFIRMED: undefined, ...override });
      expect(result.ok, label).toBe(false);
      expect(failureNames(result), label).toEqual(["IMPROVEMENT_SYSTEM_ENABLED", "PHI_VENDOR_BAA_CONFIRMED", ...expectedNames]);
      // The existing strict-path text is unchanged.
      expect(result.failures[0].action, label).toBe(strictGateFailureAction);
      expect(result.failures[1].action, label).toBe(
        "PHI gate: Confirm Render, Microsoft/Entra, logs, backups, and any processors are covered."
      );
    }

    // BAA and the owner go/no-go both unset: both names are reported.
    const twoMissing = await run({ ...enabledPhi, PHI_VENDOR_BAA_CONFIRMED: undefined, PHI_OWNER_GO_NO_GO_CONFIRMED: undefined });
    expect(failureNames(twoMissing)).toEqual(["IMPROVEMENT_SYSTEM_ENABLED", "PHI_OWNER_GO_NO_GO_CONFIRMED", "PHI_VENDOR_BAA_CONFIRMED"]);
  });

  it("no longer lets a short hash secret hide the PHI gate or the target checks", async () => {
    for (const [label, override, expectedNames] of targetProbes) {
      const result = await run({ ...enabledPhi, IMPROVEMENT_HASH_SECRET: "too-short", ...override });
      expect(result.ok, label).toBe(false);
      expect(failureNames(result), label).toEqual([
        "IMPROVEMENT_HASH_SECRET",
        "IMPROVEMENT_SYSTEM_ENABLED",
        "IMPROVEMENT_HASH_SECRET",
        ...expectedNames
      ]);
      // The preflight's own hash-secret finding once without the prefix, and the gate's once with it.
      const hashActions = result.failures.filter((failure) => failure.name === "IMPROVEMENT_HASH_SECRET").map((failure) => failure.action);
      expect(hashActions, label).toEqual([hashSecretAction, `PHI gate: ${hashSecretAction}`]);
    }
    const ownerPath = await run({ ...enabledOwnerNotPhi, IMPROVEMENT_HASH_SECRET: "too-short", ...targetProbes[0][1] });
    expect(failureNames(ownerPath)).toEqual(["IMPROVEMENT_HASH_SECRET", "IMPROVEMENT_SYSTEM_ENABLED", "IMPROVEMENT_HASH_SECRET", "DATABASE_URL"]);
    expect(JSON.stringify(ownerPath)).not.toContain("too-short");
  });

  it("reports every embedded PHI gate failure exactly once with the PHI gate: prefix", async () => {
    const gateModule = (await import("../../scripts/web-sync-phi-production-gate.mjs")) as typeof import("../../scripts/web-sync-phi-production-gate.mjs");
    const ownerCases: Array<[string, Record<string, string | undefined>]> = [
      ["owner path, go/no-go unset", { ...enabledOwnerNotPhi, CCM_OWNER_GO_NO_GO_CONFIRMED: undefined }],
      ["owner path, short secret", { ...enabledOwnerNotPhi, IMPROVEMENT_HASH_SECRET: "too-short" }],
      ["owner path, NODE_ENV staging", { ...enabledOwnerNotPhi, NODE_ENV: "staging" }],
      ["owner path, padded selector", { ...enabledOwnerNotPhi, CCM_DATA_CLASSIFICATION: " owner_determined_not_phi" }],
      ["owner path, BAA true", { ...enabledOwnerNotPhi, PHI_VENDOR_BAA_CONFIRMED: "yes" }],
      ["owner path, record missing", { ...enabledOwnerNotPhi, CCM_DATA_CLASSIFICATION_RECORD: undefined }],
      ["owner path, record malformed", { ...enabledOwnerNotPhi, CCM_DATA_CLASSIFICATION_RECORD: "2026-11-24 synthetic record without a colon" }]
    ];
    let checked = 0;
    for (const [label, override] of [...strictInvarianceCases, ...ownerCases]) {
      const env = validEnv(override);
      if (env.IMPROVEMENT_SYSTEM_ENABLED !== "true") continue;
      const gate = gateModule.runPhiProductionGate(env);
      const result = await run(override);
      for (const gateFailure of gate.failures) {
        const prefixed = result.failures.filter(
          (failure) => failure.name === gateFailure.name && failure.action === `PHI gate: ${gateFailure.action}`
        );
        expect(prefixed, `${label}: ${gateFailure.name}`).toHaveLength(1);
        checked += 1;
      }
      // No unprefixed copy of a gate-only finding (the selector pairing is reported by the gate on this path).
      for (const name of ["CCM_DATA_CLASSIFICATION", "CCM_DATA_CLASSIFICATION_RECORD"]) {
        expect(result.failures.filter((failure) => failure.name === name && !failure.action.startsWith("PHI gate: ")), label).toEqual([]);
      }
    }
    expect(checked).toBeGreaterThan(40);

    // The padded selector on the enabled path: one prefixed CCM_DATA_CLASSIFICATION finding, then the strict path.
    const padded = await run({ ...enabledOwnerNotPhi, CCM_DATA_CLASSIFICATION: "owner_determined_not_phi " });
    expect(padded.failures.filter((failure) => failure.name === "CCM_DATA_CLASSIFICATION")).toEqual([
      {
        name: "CCM_DATA_CLASSIFICATION",
        action: "PHI gate: CCM_DATA_CLASSIFICATION must be unset (strict PHI path) or exactly owner_determined_not_phi."
      }
    ]);
    expect(padded.failures[0].action).toBe(strictGateFailureAction);
  });

  it("checks the CCM_DATA_CLASSIFICATION selector/record pairing when the embedded gate does not run", async () => {
    const { formatReport, runPreflight } = await loadPreflight();
    const gateModule = (await import("../../scripts/web-sync-phi-production-gate.mjs")) as typeof import("../../scripts/web-sync-phi-production-gate.mjs");
    const gateTexts = (env: Record<string, string | undefined>, now?: Date) => {
      const failures: Array<{ name: string; action: string }> = [];
      gateModule.resolveDataClassification(env, failures, now);
      return failures;
    };
    const selectorAction = "CCM_DATA_CLASSIFICATION must be unset (strict PHI path) or exactly owner_determined_not_phi.";
    const strayAction =
      "CCM_DATA_CLASSIFICATION_RECORD is set but CCM_DATA_CLASSIFICATION is not owner_determined_not_phi; unset it or set the option.";
    const missingRecordAction =
      "Set CCM_DATA_CLASSIFICATION_RECORD=YYYY-MM-DD:<source> recording the owner's determination (date 2026-11-24) when CCM_DATA_CLASSIFICATION=owner_determined_not_phi.";
    const recordDateAction =
      "CCM_DATA_CLASSIFICATION_RECORD must be YYYY-MM-DD:<source> whose date is a real calendar date equal to the recorded owner determination date 2026-11-24, and it is valid only at or after 2026-11-24T16:40:00.000Z (10:40 AM CT, the later owner statement).";
    const recordSourceAction =
      "CCM_DATA_CLASSIFICATION_RECORD <source> (after YYYY-MM-DD:) must be 10-160 characters from letters, digits, spaces, and . , ; : ( ) ' / _ - and must not start or end with a space.";
    const recordForbiddenAction =
      "CCM_DATA_CLASSIFICATION_RECORD <source> must not mention a BAA, business associate, or HIPAA; it records only where the owner's determination was made.";

    // Existing fixtures without CCM_* variables are unaffected.
    expect((await run()).failures).toEqual([]);
    expect((await run(syntheticPhiTargetEnv)).failures).toEqual([]);

    for (const [label, override, expected] of [
      ["invalid selector", { CCM_DATA_CLASSIFICATION: "not_phi" }, [{ name: "CCM_DATA_CLASSIFICATION", action: selectorAction }]],
      ["empty selector", { CCM_DATA_CLASSIFICATION: "" }, [{ name: "CCM_DATA_CLASSIFICATION", action: selectorAction }]],
      ["blank selector", { CCM_DATA_CLASSIFICATION: "   " }, [{ name: "CCM_DATA_CLASSIFICATION", action: selectorAction }]],
      ["padded selector", { CCM_DATA_CLASSIFICATION: " owner_determined_not_phi " }, [{ name: "CCM_DATA_CLASSIFICATION", action: selectorAction }]],
      ["stray record", { CCM_DATA_CLASSIFICATION_RECORD: syntheticOwnerDeterminationRecord }, [{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: strayAction }]],
      ["empty stray record", { CCM_DATA_CLASSIFICATION_RECORD: "" }, [{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: strayAction }]],
      [
        "invalid selector and record",
        { CCM_DATA_CLASSIFICATION: "Owner_Determined_Not_PHI", CCM_DATA_CLASSIFICATION_RECORD: syntheticOwnerDeterminationRecord },
        [
          { name: "CCM_DATA_CLASSIFICATION", action: selectorAction },
          { name: "CCM_DATA_CLASSIFICATION_RECORD", action: strayAction }
        ]
      ],
      ["exact selector, no record", { CCM_DATA_CLASSIFICATION: "owner_determined_not_phi" }, [{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: missingRecordAction }]],
      [
        "exact selector, empty record",
        { CCM_DATA_CLASSIFICATION: "owner_determined_not_phi", CCM_DATA_CLASSIFICATION_RECORD: "" },
        [{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: missingRecordAction }]
      ],
      [
        "exact selector, malformed record",
        { CCM_DATA_CLASSIFICATION: "owner_determined_not_phi", CCM_DATA_CLASSIFICATION_RECORD: "2026-11-24 synthetic record without a colon" },
        [{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: recordDateAction }]
      ],
      [
        "exact selector, wrong record date",
        { CCM_DATA_CLASSIFICATION: "owner_determined_not_phi", CCM_DATA_CLASSIFICATION_RECORD: "2026-11-23:synthetic owner determination record" },
        [{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: recordDateAction }]
      ],
      [
        "exact selector, record source too short",
        { CCM_DATA_CLASSIFICATION: "owner_determined_not_phi", CCM_DATA_CLASSIFICATION_RECORD: "2026-11-24:short" },
        [{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: recordSourceAction }]
      ],
      [
        "exact selector, record source mentions a business associate",
        { CCM_DATA_CLASSIFICATION: "owner_determined_not_phi", CCM_DATA_CLASSIFICATION_RECORD: "2026-11-24:business-associate agreement signed" },
        [{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: recordForbiddenAction }]
      ],
      [
        "exact selector and record",
        { CCM_DATA_CLASSIFICATION: "owner_determined_not_phi", CCM_DATA_CLASSIFICATION_RECORD: syntheticOwnerDeterminationRecord },
        []
      ]
    ] as Array<[string, Record<string, string | undefined>, Array<{ name: string; action: string }>]>) {
      // Disabled (explicit false), on both the generic and the PHI-target fixtures.
      for (const base of [{}, syntheticPhiTargetEnv]) {
        const env = validEnv({ ...base, ...override });
        const result = runPreflight(env);
        expect(result.failures, label).toEqual(expected);
        expect(result.failures, label).toEqual(gateTexts(env));
        expect(result.ok, label).toBe(expected.length === 0);
        expect(result.dataClassification, label).toBeUndefined();
        expect(formatReport(result), label).not.toContain("Data classification");
        expect(JSON.stringify(result) + formatReport(result), label).not.toContain(syntheticOwnerDeterminationRecord);
      }
      // The flag padded, unset, or unrecognized: the gate does not run either, so the pairing is still checked once.
      for (const flag of [" true ", undefined, "maybe"]) {
        const result = await run({ ...override, IMPROVEMENT_SYSTEM_ENABLED: flag, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret });
        expect(result.failures.filter((failure) => failure.name.startsWith("CCM_")), `${label} ${JSON.stringify(flag)}`).toEqual(expected);
        expect(result.failures.some((failure) => failure.action.startsWith("PHI gate: ")), label).toBe(false);
      }
    }

    // effectiveAt on the disabled preflight: a valid record fails one millisecond before 10:40 AM CT and passes at it.
    const exactRecord = { CCM_DATA_CLASSIFICATION: "owner_determined_not_phi", CCM_DATA_CLASSIFICATION_RECORD: syntheticOwnerDeterminationRecord };
    for (const base of [{}, syntheticPhiTargetEnv]) {
      for (const flag of ["false", " true ", undefined, "maybe"]) {
        const env = validEnv({ ...base, ...exactRecord, IMPROVEMENT_SYSTEM_ENABLED: flag, IMPROVEMENT_HASH_SECRET: syntheticImprovementHashSecret });
        const early = new Date("2026-11-24T16:39:59.999Z");
        const onTime = new Date("2026-11-24T16:40:00Z");
        const ccmFindings = (now: Date) => runPreflight(env, { now }).failures.filter((failure) => failure.name.startsWith("CCM_"));
        expect(ccmFindings(early), `${JSON.stringify(flag)} early`).toEqual([{ name: "CCM_DATA_CLASSIFICATION_RECORD", action: recordDateAction }]);
        expect(ccmFindings(early), `${JSON.stringify(flag)} early`).toEqual(gateTexts(env, early));
        expect(ccmFindings(onTime), `${JSON.stringify(flag)} on time`).toEqual([]);
        if (flag === "false") expect(runPreflight(env, { now: onTime }).ok).toBe(true);
        expect(JSON.stringify(runPreflight(env, { now: early })), JSON.stringify(flag)).not.toContain(syntheticOwnerDeterminationRecord);
      }
    }

    // --env-file with an explicit IMPROVEMENT_SYSTEM_ENABLED=false: the file-overrides-shell merge applies, so a
    // shell-only selector counts and is validated, and a file value overrides the shell.
    const disabledFile = validEnv();
    const shellSelector = runPreflightCli(disabledFile, { CCM_DATA_CLASSIFICATION: "not_phi" });
    expect(shellSelector.status, shellSelector.stdout).toBe(1);
    expect(cliFailureNames(shellSelector.stdout)).toEqual(["CCM_DATA_CLASSIFICATION"]);
    expect(shellSelector.stdout).toContain(`- CCM_DATA_CLASSIFICATION: ${selectorAction}`);
    // The shell record's source carries a unique synthetic marker, so redaction is checked independently of the date.
    const shellRecordMarker = "SYNTHETIC_SHELL_RECORD_MARKER_7Q3Z";
    const shellRecord = runPreflightCli(disabledFile, { CCM_DATA_CLASSIFICATION_RECORD: `2026-11-24:synthetic owner chat ${shellRecordMarker}` });
    expect(cliFailureNames(shellRecord.stdout)).toEqual(["CCM_DATA_CLASSIFICATION_RECORD"]);
    expect(shellRecord.stdout).not.toContain(shellRecordMarker);
    expect(shellRecord.stderr).not.toContain(shellRecordMarker);
    const fileOverrides = runPreflightCli(
      { ...disabledFile, CCM_DATA_CLASSIFICATION: "owner_determined_not_phi", CCM_DATA_CLASSIFICATION_RECORD: syntheticOwnerDeterminationRecord },
      { CCM_DATA_CLASSIFICATION: "not_phi" }
    );
    expect(fileOverrides.status, fileOverrides.stdout).toBe(0);
    // The exact selector in the file without a record fails on the disabled path too.
    const noRecord = runPreflightCli({ ...disabledFile, CCM_DATA_CLASSIFICATION: "owner_determined_not_phi" }, {});
    expect(noRecord.status, noRecord.stdout).toBe(1);
    expect(cliFailureNames(noRecord.stdout)).toEqual(["CCM_DATA_CLASSIFICATION_RECORD"]);
    expect(noRecord.stdout).toContain(`- CCM_DATA_CLASSIFICATION_RECORD: ${missingRecordAction}`);
    expect(runPreflightCli(disabledFile, {}).status).toBe(0);
  });

  it("reports any unrecognized shell-only CCM_* name on the enabled --env-file path", async () => {
    const { runPreflight } = await loadPreflight();
    const { evaluateEnvFileTarget } = (await import("../../scripts/web-sync-phi-production-gate.mjs")) as typeof import("../../scripts/web-sync-phi-production-gate.mjs");
    for (const [label, fixture] of [
      ["strict path", validEnv({ ...enabledPhi, PGPORT: "5432" })],
      ["owner path", validEnv({ ...enabledOwnerNotPhi, PGPORT: "5432" })]
    ] as Array<[string, Record<string, string | undefined>]>) {
      const fileEnv = Object.fromEntries(Object.entries(fixture).filter(([, value]) => value !== undefined)) as Record<string, string>;
      expect(runPreflightCli(fixture, {}).status, label).toBe(0);
      for (const name of ["CCM_LOG_REVIEW_CONFIRM", "CCM_SYNTHETIC_UNKNOWN_SETTING"]) {
        // Evaluator: no check reads the name, yet it is reported first and the env fails.
        const evaluated = evaluateEnvFileTarget({ [name]: "true" }, fileEnv, (env: Record<string, string | undefined>, context: { targetEnv: Record<string, string | undefined> }) =>
          runPreflight(env, { databaseFallbackEnv: context.targetEnv })
        );
        expect(evaluated.ok, `${label} ${name}`).toBe(false);
        expect(failureNames(evaluated), `${label} ${name}`).toEqual([name]);
        // CLI.
        const outcome = runPreflightCli(fixture, { [name]: "true" });
        expect(outcome.status, `${label} ${name}`).toBe(1);
        expect(cliFailureNames(outcome.stdout), `${label} ${name}`).toEqual([name]);
        expect(outcome.stdout, `${label} ${name}`).toContain(`${name} is set only in the reviewer's shell`);
      }
    }
    // With an explicit IMPROVEMENT_SYSTEM_ENABLED=false the documented merge applies and an unread name is ignored.
    expect(runPreflightCli(validEnv(), { CCM_LOG_REVIEW_CONFIRM: "true" }).status).toBe(0);
  });

  it("escapes control and non-ASCII characters in shell-only variable names in the preflight report", async () => {
    const { formatReport, runPreflight } = await loadPreflight();
    const { evaluateEnvFileTarget } = (await import("../../scripts/web-sync-phi-production-gate.mjs")) as typeof import("../../scripts/web-sync-phi-production-gate.mjs");
    const fixture = validEnv({ ...enabledOwnerNotPhi, PGPORT: "5432" });
    const fileEnv = Object.fromEntries(Object.entries(fixture).filter(([, value]) => value !== undefined)) as Record<string, string>;
    for (const forgedKey of ["CCM_X\nStatus: PASS", "CCM_X\nPASS: Web sync PHI production preflight passed (0 safe origin hosts recorded)."]) {
      for (const platform of ["linux", "win32"]) {
        const label = `${platform} ${JSON.stringify(forgedKey)}`;
        const evaluated = evaluateEnvFileTarget(
          { [forgedKey]: "true" },
          fileEnv,
          (env: Record<string, string | undefined>, context: { targetEnv: Record<string, string | undefined> }) =>
            runPreflight(env, { databaseFallbackEnv: context.targetEnv }),
          { platform }
        );
        expect(evaluated.ok, label).toBe(false);
        const escaped = forgedKey.replace("\n", "\\n");
        expect(failureNames(evaluated), label).toEqual([escaped]);
        const report = formatReport(evaluated);
        const lines = report.split("\n");
        expect(lines.filter((line) => /^(status: )?pass/i.test(line)), label).toEqual([]);
        expect(lines[0], label).toMatch(/^FAIL: Web sync PHI production preflight failed/);
        expect(report, label).toContain(`${escaped} is set only in the reviewer's shell`);
        expect(report, label).not.toContain(forgedKey);
      }
    }
  });

  it("keeps every strict-path pass/fail verdict of release 10b3239f and only adds findings to already-failing envs", async () => {
    const labels = strictInvarianceCases.map(([label]) => label).sort();
    expect(Object.keys(releaseFindingNames).sort()).toEqual(labels);
    expect(Object.keys(expectedFindingNames).sort()).toEqual(labels);
    for (const [label, override] of strictInvarianceCases) {
      const release = releaseFindingNames[label];
      const result = await run(override);
      const names = failureNames(result);
      // Same verdict as the release.
      expect(result.ok, label).toBe(release.length === 0);
      // Post-change names are exactly the expected table.
      expect(names, label).toEqual(expectedFindingNames[label]);
      // Release names are a sub-multiset of the post-change names.
      const remaining = [...names];
      for (const name of release) {
        const index = remaining.indexOf(name);
        expect(index, `${label}: release ${name}`).toBeGreaterThanOrEqual(0);
        remaining.splice(index, 1);
      }
    }
  });
});

it.each([
  [" ON ", " TrUe ", "on", ["SUPPORT_FAILURE_DRILL_ENABLED", "WRITES_PAUSED"]],
  ["1", "1", "on", ["SUPPORT_FAILURE_DRILL_ENABLED", "WRITES_PAUSED"]],
  ["FaLsE", "0", "off", []],
  [undefined, undefined, "off", []],
  ["fictional-invalid-value", "fictional-invalid-value", "invalid", ["SUPPORT_FAILURE_DRILL_ENABLED", "WRITES_PAUSED"]],
  ["false", "", "invalid", ["WRITES_PAUSED"]]
] as const)("checks production support drill %j and write pause %j", async (drill, pause, status, failedFlags) => {
  const { formatReport, runPreflight } = await loadPreflight();
  const result = runPreflight(validEnv({ SUPPORT_FAILURE_DRILL_ENABLED: drill, WRITES_PAUSED: pause }));
  expect(result.failures.map(({ name }) => name)).toEqual(failedFlags);
  expect(result.ok).toBe(failedFlags.length === 0);
  expect(formatReport(result)).toContain("WRITES_PAUSED is " + status + ".");
  expect(formatReport(result)).not.toContain("fictional-invalid-value");
});
