import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readRepoFile(path: string): string {
  return readFileSync(resolve(process.cwd(), "..", path), "utf8");
}

describe("PHI production deployment package docs", () => {
  it("defines separate clean PHI production Render resources", () => {
    const blueprint = readRepoFile("deploy/render/web-sync-phi-production.yaml");

    expect(blueprint).toContain("clinic-case-manager-sync-backend-phi-production");
    expect(blueprint).toContain("clinic-case-manager-web-phi-production");
    expect(blueprint).toContain("clinic-case-manager-sync-phi-production-db");
    expect(blueprint).toContain("AUTH_MODE");
    expect(blueprint).toContain("value: oidc");
    expect(blueprint).toContain("OIDC_AUTH_DIAGNOSTICS_ENABLED");
    expect(blueprint).toContain('value: "false"');
    expect(blueprint).toContain("https://api.cliniccasemanager.app");
    expect(blueprint).toContain("https://www.cliniccasemanager.app/auth/callback");
    expect(blueprint).not.toContain("clinic-case-manager-sync-prod-rehearsal-db");
    expect(blueprint).not.toContain("clinic-case-manager-web-prod-rehearsal");
    expect(blueprint).not.toContain("clinic-case-manager-web-synthetic-staging");
  });

  it("documents PHI resource gate and owner safety requirements", () => {
    const runbook = readRepoFile("docs/web-sync/phi-production-runbook.md");

    expect(runbook).toContain("Do not enter PHI into the non-PHI prod-rehearsal stack.");
    expect(runbook).toContain("clinic-case-manager-sync-backend-phi-production");
    expect(runbook).toContain("clinic-case-manager-web-phi-production");
    expect(runbook).toContain("clinic-case-manager-sync-phi-production-db");
    expect(runbook).toContain("PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true");
    expect(runbook).toContain("OIDC_AUTH_DIAGNOSTICS_ENABLED=false");
    expect(runbook).toContain("IPHONE_SYNC_ENABLED=false");
    expect(runbook).toContain("IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false");
    expect(runbook).toContain("LAB_WORKLOG_SYNC_ENABLED=false");
    expect(runbook).toContain("LAB_WORKLOG_IMPORT_ENABLED=false");
    expect(runbook).toContain("LAB_WORKLOG_IMPORT_SESSION_ENABLED=false");
    expect(runbook).toContain("LAB_WORKLOG_OWNER_APPROVED_WINDOW=true");
    expect(runbook).toContain("BAA/HIPAA/vendor posture");
    expect(runbook).toContain("Owner should not authorize the final gate run");
    expect(runbook).toContain("Owner cannot allow PHI entry before that pass is recorded.");
    const restoreProofStep = runbook.indexOf("Complete backup/restore proof");
    const finalGateStep = runbook.indexOf("Run the PHI production resource gate as the final `GO` record");

    expect(restoreProofStep).toBeGreaterThanOrEqual(0);
    expect(finalGateStep).toBeGreaterThanOrEqual(0);
    expect(restoreProofStep).toBeLessThan(finalGateStep);
    expect(runbook).toContain("Do not leave the Render backend service-origin fallback in CSP");
  });

  it("links existing go-live docs to the PHI production runbook", () => {
    const goNoGo = readRepoFile("docs/web-sync/phi-pilot-go-no-go.md");
    const deployment = readRepoFile("docs/web-sync/production-deployment-checklist.md");
    const readiness = readRepoFile("docs/web-sync/production-readiness-audit.md");

    expect(goNoGo).toContain("docs/web-sync/phi-production-runbook.md");
    expect(deployment).toContain("docs/web-sync/phi-production-runbook.md");
    expect(readiness).toContain("docs/web-sync/phi-production-runbook.md");
  });

  it("documents the D11 rehearsal health-check change and migrate-before-deploy order", () => {
    const rehearsal = readRepoFile("docs/web-sync/prod-rehearsal-runbook.md");
    const plan = readRepoFile("docs/lanes/stage2-plan-2026-11-27.md");
    for (const doc of [rehearsal, plan]) {
      expect(doc).toContain("D11");
      expect(doc).toContain("deploy/render/web-sync-prod-rehearsal.yaml");
      expect(doc).toContain("healthCheckPath: /ready");
      expect(doc).toContain("schema_ahead");
    }
    expect(rehearsal).toContain("Run `npm run migrate` from the incoming release before deploying its backend");
    expect(rehearsal).toContain("Leave the expanded schema in place");
    expect(rehearsal).toContain("missing_from_release");
  });

  it("keeps completed smoke evidence separate from remaining owner gates", () => {
    const runbook = readRepoFile("docs/web-sync/phi-production-runbook.md");
    const goNoGo = readRepoFile("docs/web-sync/phi-pilot-go-no-go.md");
    const readiness = readRepoFile("docs/web-sync/production-readiness-audit.md");
    const rehearsal = readRepoFile("docs/web-sync/prod-rehearsal-runbook.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    for (const doc of [runbook, readiness, handoff]) {
      expect(doc.toLowerCase()).toContain("interactive");
      expect(doc).toContain("/v1/me");
      expect(doc).toContain("admin");
    }
    expect(goNoGo).toContain("Final clean PHI production custom-domain smoke");
    expect(goNoGo).toContain("/v1/me");
    expect(goNoGo).toContain("admin");

    expect(runbook).toContain("Interactive Entra custom-domain smoke");
    expect(runbook).not.toContain("Complete an interactive Entra browser or device-code smoke");
    expect(runbook).toContain("Confirm BAA/HIPAA/vendor posture");
    expect(runbook).toContain("Run `npm run preflight:phi-production`");
    expect(goNoGo).toContain("PHI production resource gate `PASS`");
    expect(readiness).toContain("Owner go/no-go package is not signed");
    expect(rehearsal).toContain("The public custom domains were later moved to separate clean PHI production services");
    expect(rehearsal).toContain("This gate must fail for the prod-rehearsal service names");

    for (const doc of [runbook, goNoGo, readiness]) {
      expect(doc).toContain("IPHONE_SYNC_ENABLED=false");
      expect(doc).toContain("IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false");
      expect(doc).toContain("LAB_WORKLOG_SYNC_ENABLED=false");
      expect(doc).toContain("LAB_WORKLOG_IMPORT_ENABLED=false");
      expect(doc).toContain("LAB_WORKLOG_IMPORT_SESSION_ENABLED=false");
      expect(doc).toContain("LAB_WORKLOG_OWNER_APPROVED_WINDOW=true");
    }
  });
});
