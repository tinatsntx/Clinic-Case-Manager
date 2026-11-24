import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readRepoFile(path: string): string {
  return readFileSync(resolve(process.cwd(), "..", path), "utf8");
}

const ownerQuote =
  '"Build the drafts, and I approve overriding the patient-data rule so you can plan the production switch-on (each deploy still comes to me)."';

const renderBlueprints = [
  "deploy/render/web-sync-phi-production.yaml",
  "deploy/render/web-sync-prod-rehearsal.yaml",
  "deploy/render/web-sync-render.yaml",
  "deploy/render/web-sync-caseproof-synthetic-staging.yaml",
  "deploy/render/web-sync-caseproof-synthetic-tester.yaml"
];

describe("bounded improvement PHI production switch-on docs", () => {
  it("records the owner decision and its limits in the contract", () => {
    const contract = readRepoFile("docs/bounded-continuous-improvement.md");

    expect(contract).toContain("## PHI Production Switch-On Authorization");
    expect(contract).toContain("Tina Whatley, November 23, 2026, 11:43 AM CT (America/Chicago)");
    expect(contract).toContain(ownerQuote);
    expect(contract).toContain("each deploy still goes to Tina");
    expect(contract).toContain(
      "every deploy, Render environment change, and production database action still needs Tina's separate yes"
    );
    expect(contract).toContain("at least 32 characters");
    expect(contract).toContain("generic and rehearsal runs still require `IMPROVEMENT_SYSTEM_ENABLED=false`");
    expect(contract).toContain("reject a whitespace-padded truthy flag");
    expect(contract).toContain("binds the effective targets to the PHI declarations");
  });

  it("records the iPhone bidirectional sync gate conflict as resolved by the owner decision", () => {
    const decision =
      "Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT (relayed by Casey) to allow `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` in the PHI gate, recognizing her 2026-06-02 approval";
    for (const path of ["docs/bounded-continuous-improvement.md", "docs/web-sync/phi-production-runbook.md"]) {
      const doc = readRepoFile(path);

      expect(doc, path).toContain("iPhone gate conflict (resolved)");
      expect(doc, path).toContain(decision);
      expect(doc, path).toContain("`IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` or `false`");
      expect(doc, path).not.toContain("Switch-on blocker (unresolved)");
      expect(doc, path).not.toContain("Open blocker before switch-on");
      expect(doc, path).not.toMatch(/needs a separate owner decision and reconciliation/u);
    }
    const gate = readRepoFile("scripts/web-sync-phi-production-gate.mjs");
    expect(gate).not.toContain(
      "Set IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false; the backend iPhone sync API is not approved for this gate."
    );
    expect(gate).toContain("validateIphoneBidirectionalSyncRuntime(env, failures)");
    expect(gate).toContain("Remove surrounding whitespace from IPHONE_BIDIRECTIONAL_SYNC_ENABLED");
    expect(gate).toContain(
      'validateFalseFlag(env, failures, "IPHONE_SYNC_ENABLED", "Set IPHONE_SYNC_ENABLED=false; iPhone sync is not approved for this gate.");'
    );
  });

  it("documents that the standalone PHI gate requires NODE_ENV=production on the enabled path", () => {
    for (const path of ["docs/bounded-continuous-improvement.md", "docs/web-sync/phi-production-runbook.md"]) {
      expect(readRepoFile(path), path).toContain(
        "With the flag `true`, the standalone PHI gate also requires `NODE_ENV=production` (trimmed, exact)"
      );
    }
    const gate = readRepoFile("scripts/web-sync-phi-production-gate.mjs");
    expect(gate).toContain('trim(env.NODE_ENV) !== "production",\n    "NODE_ENV",');
  });

  it("points the PHI runbook at the gate rule without enabling anything", () => {
    const runbook = readRepoFile("docs/web-sync/phi-production-runbook.md");

    expect(runbook).toContain(ownerQuote);
    expect(runbook).toContain("IMPROVEMENT_SYSTEM_ENABLED=true");
    expect(runbook).toContain("IMPROVEMENT_HASH_SECRET");
    expect(runbook).toContain("Nothing has been enabled or deployed by this change.");
    expect(runbook).toContain(
      "Every deploy, Render environment change, and production database action still needs Tina's separate yes"
    );
  });

  it("documents the PHI database endpoint declarations the enabled preflight binds DATABASE_URL to", () => {
    for (const path of ["docs/bounded-continuous-improvement.md", "docs/web-sync/phi-production-runbook.md"]) {
      const doc = readRepoFile(path);

      for (const name of ["PHI_DATABASE_HOST", "PHI_DATABASE_DB_NAME", "PHI_DATABASE_PORT"]) {
        expect(doc, `${path} ${name}`).toContain(`\`${name}\``);
        expect(doc, `${path} ${name}`).toMatch(new RegExp(`^#? ?${name}=<?`, "mu"));
      }
      expect(doc, path).toContain("default `5432`");
      expect(doc, path).not.toContain("cannot be compared for equality");
      // Astra round 9: the root dot is part of the endpoint spelling pg uses, and PG* fallbacks are bound.
      expect(doc, path).not.toContain("ignores a trailing root dot");
      expect(doc, path).toContain("a trailing root dot must match too");
      for (const name of ["PGHOST", "PGPORT", "PGUSER", "PGDATABASE", "sslrootcert"]) {
        expect(doc, `${path} ${name}`).toContain(`\`${name}\``);
      }
      // Astra round 10: --env-file fallbacks come only from the file, startup options fail, and the driver's
      // uselibpqcompat verify-ca refusal is checked.
      expect(doc, path).toContain("never from the reviewer's shell");
      expect(doc, path).toContain("`PGPORT=5432` in the file");
      for (const name of ["--env-file", "options", "PGOPTIONS", "uselibpqcompat=true", "sslmode=verify-ca"]) {
        expect(doc, `${path} ${name}`).toContain(`\`${name}\``);
      }
      // Astra round 11: shell-only improvement-relevant variables fail by name, and both gates use dotenv parsing.
      expect(doc, path).toContain("a value set only in the reviewer's shell is dropped from the evaluated target");
      // Astra round 12: every check, including production and approval evidence, reads the reviewed file alone.
      expect(doc, path).toContain("both gates evaluate every check against the reviewed file alone");
      expect(doc, path).toContain("`NODE_ENV=production`, the PHI owner go/no-go and every other approval or confirmation flag");
      expect(doc, path).toContain("parse `--env-file` with `sync-backend`'s own `dotenv` package");
    }
    const runbook = readRepoFile("docs/web-sync/phi-production-runbook.md");
    // Both gates accept padded false through isExplicitFalse; only a padded truthy value is rejected.
    expect(runbook).toContain("both gates reject a whitespace-padded truthy value");
    expect(runbook).not.toContain("both gates reject a whitespace-padded flag value");
    const preflight = readRepoFile("scripts/web-sync-production-preflight.mjs");
    for (const name of ["PHI_DATABASE_HOST", "PHI_DATABASE_DB_NAME", "PHI_DATABASE_PORT"]) {
      expect(preflight, name).toContain(`env.${name}`);
    }
  });

  it("keeps every Render blueprint default-off", () => {
    for (const path of renderBlueprints) {
      expect(readRepoFile(path), path).toMatch(/- key: IMPROVEMENT_SYSTEM_ENABLED\n\s+value: "false"/u);
    }
  });

  it("lets the production gates accept a valid hash secret instead of a hard false pin", () => {
    for (const path of ["scripts/web-sync-phi-production-gate.mjs", "scripts/web-sync-production-preflight.mjs"]) {
      const script = readRepoFile(path);

      expect(script, path).toContain("IMPROVEMENT_HASH_SECRET");
      expect(script, path).not.toContain("the bounded improvement runtime is not approved for");
      expect(script, path).toContain("Remove surrounding whitespace from IMPROVEMENT_SYSTEM_ENABLED");
    }
    const preflight = readRepoFile("scripts/web-sync-production-preflight.mjs");
    // The embedded PHI gate result is kept so each gate failure is reported (no-hide fix), not only its ok flag.
    expect(preflight).toContain("const gate = runPhiProductionGate(env, { now: options.now });");
    expect(preflight).toContain("if (!gate.ok) {");
    expect(preflight).toContain("validateImprovementTargetsMatchPhiDeclarations(env, failures, options)");
    // Astra rounds 11-12: both CLIs share the dotenv-based loader and the file-only enabled-path evaluation.
    // Round 18: the preflight's PG* fallbacks come from evaluateEnvFileTarget's tracked targetEnv, not the raw file.
    expect(preflight).toMatch(
      /evaluateEnvFileTarget\(\s*baseEnv,\s*fileEnv,\s*\(env, \{ targetEnv \}\) => runPreflight\(env, \{ databaseFallbackEnv: targetEnv/u
    );
    expect(preflight).not.toContain("databaseFallbackEnv: fileEnv");
    const gate = readRepoFile("scripts/web-sync-phi-production-gate.mjs");
    expect(gate).toContain('createRequire(backendPackage)("dotenv")');
    expect(gate).toContain("evaluateEnvFileTarget(baseEnv, loadEnvFile(args.envFile), (env) => runPhiProductionGate(env)");
    // Rounds 17-18: both CLIs check the process environment in place (Windows' case-insensitive lookup survives).
    expect(preflight).toContain("result = runPreflight(baseEnv, { platform: options.platform });");
    expect(gate).toContain("result = runPhiProductionGate(baseEnv);");
    expect(gate).not.toContain("runPhiProductionGate({ ...baseEnv })");
    // Round 12: the gates read their input in place so the recording view sees every variable a check reads.
    expect(preflight).not.toMatch(/export function runPreflight\([^)]*\) \{\n  const env = \{ \.\.\.inputEnv \};/u);
    expect(gate).not.toMatch(/export function runPhiProductionGate\([^)]*\) \{\n  const env = \{ \.\.\.inputEnv \};/u);
  });

  it("keeps synthetic admission preflights pinned off", () => {
    for (const path of [
      "scripts/caseproof-hosted-admission-preflight.mjs",
      "scripts/caseproof-synthetic-tester-admission-preflight.mjs"
    ]) {
      expect(readRepoFile(path), path).toContain('IMPROVEMENT_SYSTEM_ENABLED: "false"');
    }
  });
});
