import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const workflowPath = resolve(process.cwd(), "..", ".github", "workflows", "web-sync-ci.yml");

function readWorkflow(): string {
  return readFileSync(workflowPath, "utf8").replace(/\r\n/gu, "\n");
}

describe("web sync CI synthetic staging log privacy gate", () => {
  it("installs and runs the synthetic browser rehearsal before destructive rollback", () => {
    const workflow = readWorkflow();
    const start = workflow.indexOf("Start isolated CaseProof synthetic staging");
    const initialApiSmoke = workflow.indexOf("Smoke persisted CaseProof trial with OIDC and MFA");
    const initialLogs = workflow.indexOf("Capture initial synthetic staging logs");
    const controlledPilot = workflow.indexOf("Rehearse CaseProof controlled-pilot safety gates");
    const webInstall = workflow.indexOf("Install locked web dependencies");
    const browserInstall = workflow.indexOf("Install managed Chromium with OS dependencies");
    const browserRun = workflow.indexOf("Rehearse CaseProof synthetic staging in a browser");
    const rollback = workflow.indexOf("Prove isolated CaseProof backup and destructive rollback");
    const activityLogs = workflow.indexOf("Capture exercised synthetic staging logs");
    const reset = workflow.indexOf("Reset isolated CaseProof synthetic staging");
    const resetSmoke = workflow.indexOf("Smoke reset CaseProof synthetic staging");
    const reviewLogs = workflow.indexOf("Review synthetic staging logs");

    expect(start).toBeGreaterThanOrEqual(0);
    expect(initialLogs).toBeGreaterThan(start);
    expect(controlledPilot).toBeGreaterThan(initialLogs);
    expect(initialApiSmoke).toBeGreaterThan(controlledPilot);
    expect(webInstall).toBeGreaterThan(initialApiSmoke);
    expect(browserInstall).toBeGreaterThan(webInstall);
    expect(browserRun).toBeGreaterThan(browserInstall);
    expect(rollback).toBeGreaterThan(browserRun);
    expect(activityLogs).toBeGreaterThan(rollback);
    expect(reset).toBeGreaterThan(activityLogs);
    expect(resetSmoke).toBeGreaterThan(reset);
    expect(reviewLogs).toBeGreaterThan(resetSmoke);
    expect(workflow).toContain("working-directory: web\n        run: npm ci");
    expect(workflow).toContain("working-directory: web\n        run: npx playwright install --with-deps chromium");
    expect(workflow).toContain("working-directory: web\n        run: npm run smoke:caseproof-synthetic-staging");
    expect(workflow).toContain("run: node scripts/web-sync-caseproof-controlled-pilot-rehearsal.mjs");
    expect(workflow).toContain("CASEPROOF_SYNTHETIC_STAGING_LABEL: ccm-caseproof-synthetic-staging");
    expect(workflow).toContain("OPENAI_API_KEY: synthetic-provider-disabled");
    expect(workflow).toContain(
      "OPENAI_API_KEY=synthetic-provider-disabled docker compose -f docker-compose.web-sync.synthetic-staging.yml config"
    );
    expect(workflow).toContain('"deploy/**"');
    expect(workflow).toContain("- name: Capture initial synthetic staging logs\n        if: always()");
    expect(workflow).toContain("- name: Capture exercised synthetic staging logs\n        if: always()");

    const controlledPilotBlock = workflow.slice(controlledPilot, initialApiSmoke);
    const initialSmokeBlock = workflow.slice(initialApiSmoke, webInstall);
    const killGuardedSteps = [controlledPilot, initialApiSmoke, browserRun, rollback, reset, resetSmoke];
    expect(controlledPilotBlock).not.toContain("continue-on-error");
    expect(controlledPilotBlock).not.toContain("if: always()");
    expect(initialSmokeBlock).not.toContain("if: always()");
    expect(workflow).toContain(
      "run: node scripts/web-sync-caseproof-synthetic-staging.mjs concurrency"
    );
    for (const step of killGuardedSteps) {
      const nextStep = workflow.indexOf("\n      - name:", step + 1);
      const stepBlock = workflow.slice(step, nextStep === -1 ? workflow.length : nextStep);
      expect(stepBlock).not.toContain("continue-on-error");
      expect(stepBlock).not.toContain("if: always()");
    }
  });

  it("fails closed on Docker collection errors and incomplete stage logs", () => {
    const workflow = readWorkflow();

    expect(workflow).toContain(
      'docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml logs --no-color > "$RUNNER_TEMP/caseproof-synthetic-staging-activity.log"'
    );
    expect(workflow).not.toContain(
      'docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml logs --no-color > "$RUNNER_TEMP/caseproof-synthetic-staging-activity.log" || true'
    );
    expect(workflow).toContain(
      'docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml logs --no-color > "$RUNNER_TEMP/caseproof-synthetic-staging-final.log"'
    );
    expect(workflow).not.toContain(
      'docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml logs --no-color > "$RUNNER_TEMP/caseproof-synthetic-staging-final.log" || true'
    );
    expect(workflow).toContain('log_dir / "caseproof-synthetic-staging-initial.log"');
    expect(workflow).toContain('log_dir / "caseproof-synthetic-staging-activity.log"');
    expect(workflow).toContain('log_dir / "caseproof-synthetic-staging-final.log"');
    expect(workflow).toContain('if not path.is_file() or path.stat().st_size == 0');
    expect(workflow).toContain('if: always()\n        run: node scripts/web-sync-caseproof-synthetic-staging.mjs down');
  });
});
