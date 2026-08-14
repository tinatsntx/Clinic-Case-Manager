import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function readRepoFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("CaseProof runtime monitor docs and wiring", () => {
  it("documents a read-only kill evaluator without claiming hosted ownership", () => {
    const doc = readRepoFile("docs/web-sync/caseproof-runtime-monitoring-and-kill-criteria.md");

    expect(doc).toContain("All application checks are `GET` with redirects disabled");
    expect(doc).toContain("one explicit authentication-bootstrap exception");
    expect(doc).toContain("Hosted mode has no authentication-bootstrap exception");
    expect(doc).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH");
    expect(doc).toContain("unconditional trusted finalizer removes it");
    expect(doc).toContain("CASEPROOF_MONITOR_HOSTED_APPROVED=true");
    expect(doc).toContain("deploy/caseproof-runtime-monitor-approved-targets.json");
    expect(doc).toContain("allowlist intentionally ships empty");
    expect(doc).toContain("Production custom domains are rejected");
    expect(doc).toContain("preventing DNS rebinding between validation and use");
    expect(doc).toContain(
      "lab-directory runtime posture enabled; the monitor does not independently prove route scope"
    );
    expect(doc).toContain("`target_validation_failed`");
    expect(doc).toContain("`runtime_posture_drift`");
    expect(doc).toContain("The monitor does not flip a feature flag");
    expect(doc).toContain("hosted execution and scheduling of this monitor");
    expect(doc).toContain("owner-held named support/on-call roster");
    expect(doc).toContain("1ed34820d6903e93bde220e6f2bf9e36b92e4d25");
    expect(doc).toContain("29211782666");
    expect(doc).not.toContain("hosted monitoring is complete");
    expect(JSON.parse(readRepoFile("deploy/caseproof-runtime-monitor-approved-targets.json"))).toEqual({
      contractVersion: 1,
      targets: []
    });
  });

  it("wires the exact-local monitor through the controlled-pilot rehearsal before mutating smoke", () => {
    const workflow = readRepoFile(".github/workflows/web-sync-ci.yml");
    const runbook = readRepoFile("docs/web-sync/caseproof-synthetic-staging-runbook.md");
    const controller = readRepoFile("scripts/web-sync-caseproof-controlled-pilot-rehearsal.mjs");
    const packageJson = JSON.parse(readRepoFile("sync-backend/package.json")) as {
      scripts?: Record<string, string>;
    };
    const monitor = workflow.indexOf("Rehearse CaseProof controlled-pilot safety gates");
    const smoke = workflow.indexOf("Smoke persisted CaseProof trial with OIDC and MFA");

    expect(packageJson.scripts?.["caseproof:runtime-monitor"]).toBe(
      "node ../scripts/web-sync-caseproof-runtime-monitor.mjs"
    );
    expect(monitor).toBeGreaterThanOrEqual(0);
    expect(smoke).toBeGreaterThan(monitor);
    expect(controller).toContain('from "./web-sync-caseproof-runtime-monitor.mjs"');
    expect(controller).toContain('buildCaseProofMonitorPlan(inputEnv, "exact_local")');
    expect(runbook).toContain("node scripts/web-sync-caseproof-runtime-monitor.mjs --exact-local");
    expect(runbook).toContain("authorized execution and recurring scheduling");
    expect(runbook).toContain("predates the runtime-monitor step");
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("Current M3 monitor proof");
    expect(readRepoFile("VISION.md")).toContain("M3 metadata-only runtime monitor is proven/published");
  });
});
