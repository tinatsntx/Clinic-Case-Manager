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

  it("records the unresolved iPhone bidirectional sync gate conflict as a switch-on blocker", () => {
    for (const path of ["docs/bounded-continuous-improvement.md", "docs/web-sync/phi-production-runbook.md"]) {
      const doc = readRepoFile(path);

      expect(doc, path).toContain("`IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`");
      expect(doc, path).toContain("`IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`");
      expect(doc, path).toContain("even with a valid `IMPROVEMENT_HASH_SECRET`");
      expect(doc, path).toMatch(/separate owner decision/u);
    }
    // The iPhone gate itself is unchanged.
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain(
      "Set IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false; the backend iPhone sync API is not approved for this gate."
    );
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
    expect(preflight).toContain("!runPhiProductionGate(env).ok");
    expect(preflight).toContain("validateImprovementTargetsMatchPhiDeclarations(env, failures)");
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
