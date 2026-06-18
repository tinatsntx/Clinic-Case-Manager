import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const requiredDocs = [
  "docs/caseproof-runtime-gate-plan.md",
  "docs/caseproof-account-persistence-plan.md",
  "docs/caseproof-schema-migration-plan.md",
  "docs/caseproof-production-gates-plan.md",
  "docs/caseproof-runtime-risk-register.md"
];

const plannedFlags = [
  "CASEPROOF_ACCOUNTS_ENABLED",
  "CASEPROOF_LAB_DIRECTORY_ENABLED",
  "CASEPROOF_CASE_PACKETS_ENABLED",
  "CASEPROOF_ROUTING_ENABLED",
  "CASEPROOF_PUBLIC_LINKS_ENABLED",
  "CASEPROOF_ATTACHMENTS_ENABLED",
  "CASEPROOF_AI_REVIEW_ENABLED",
  "CASEPROOF_EXTERNAL_EXCHANGE_ENABLED"
];

const productionGateApprovalClasses = [
  "account persistence",
  "lab directory persistence",
  "case packet persistence",
  "routing decision persistence",
  "missing-info drafts",
  "public/no-login links",
  "attachments/photos",
  "AI review",
  "external CaseProof lab exchange"
];

const runtimeFlagFiles = [
  "sync-backend/src/config.ts",
  "sync-backend/src/app.ts",
  "sync-backend/src/server.ts",
  "sync-backend/.env.example",
  "web/src/config.ts",
  "web/.env.example",
  "render.yaml",
  "docker-compose.web-sync.yml",
  "scripts/web-sync-production-preflight.mjs",
  "scripts/web-sync-phi-production-gate.mjs",
  ".github/workflows/web-sync-ci.yml"
];

const webRuntimeBoundaryFiles = [
  "web/src/config.ts",
  "web/src/App.tsx",
  "web/src/routes/routes.ts",
  "web/src/api/client.ts"
];

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(resolve(repoRoot, relativePath)));
}

function filesInDirectory(relativeDirectory: string, suffix: string): string[] {
  const directory = resolve(repoRoot, relativeDirectory);
  if (!existsSync(directory)) return [];

  return readdirSync(directory)
    .filter((entry) => entry.endsWith(suffix))
    .map((entry) => `${relativeDirectory}/${entry}`);
}

describe("CaseProof runtime gate planning docs", () => {
  it("keeps every required runtime-gate planning document present", () => {
    for (const relativePath of requiredDocs) {
      expect(existsSync(resolve(repoRoot, relativePath)), `${relativePath} should exist`).toBe(true);
    }
  });

  it("documents future CaseProof flags as placeholders only", () => {
    const source = readRepoFile("docs/caseproof-production-gates-plan.md");

    expect(source).toMatch(/production-gate planning only/i);
    expect(source).toMatch(/no config parsing/i);
    expect(source).toMatch(/feature flags/i);
    expect(source).toMatch(/production preflight code/i);
    expect(source).toMatch(/PHI gate code/i);
    for (const flag of plannedFlags) {
      expect(source).toContain(flag);
    }
    for (const approvalClass of productionGateApprovalClasses) {
      expect(source).toContain(approvalClass);
    }
    expect(source).toMatch(/planning placeholders/i);
    expect(source).toMatch(/not implemented/i);
    expect(source).toMatch(/required-false/i);
    expect(source).toMatch(/owner-approved window/i);
    expect(source).toMatch(/preflight/i);
    expect(source).toMatch(/PHI gate/i);
    expect(source).toMatch(/config policy docs/i);
    expect(source).toMatch(/\.env\.example/i);
    expect(source).toMatch(/Render\/environment docs/i);
    expect(source).toMatch(/restore-drill impact/i);
    expect(source).toMatch(/rollback command or procedure/i);
  });

  it("keeps the supporting gate docs anchored to stable policy tokens", () => {
    const runtimePlan = readRepoFile("docs/caseproof-runtime-gate-plan.md");
    expect(runtimePlan).toContain("Status: planning only");
    expect(runtimePlan).toContain("Every item below is **not started**");
    expect(runtimePlan).toContain("Route manifest and disabled-route proof");
    expect(runtimePlan).toContain("External exchange and send gate");
    expect(runtimePlan).toContain("404-before-parse");
    expect(runtimePlan).toContain("seamless_exchange_candidate");
    expect(runtimePlan).toContain("Explicit Non-Enablement");

    const schemaPlan = readRepoFile("docs/caseproof-schema-migration-plan.md");
    expect(schemaPlan).toContain("Route gates still 404");
    expect(schemaPlan).toContain("404 before parsing sensitive body data");
    expect(schemaPlan).toMatch(/route manifest/i);
    expect(schemaPlan).toContain("No packet generation route");
    expect(schemaPlan).toContain("No automatic draft send");

    const accountPlan = readRepoFile("docs/caseproof-account-persistence-plan.md");
    expect(accountPlan).toContain("exactly one active account context");
    expect(accountPlan).toContain("missing account scope means no access");
    expect(accountPlan).toContain("VA external exchange must default to blocked");
    expect(accountPlan).toContain("metadata-only");
    expect(accountPlan).toContain("must not store");
  });

  it("does not define CaseProof runtime env parsing or production gates yet", () => {
    const flagFiles = [
      ...runtimeFlagFiles,
      ...filesInDirectory("deploy/render", ".yaml"),
      ...filesInDirectory("deploy/render", ".yml")
    ];

    for (const relativePath of existingFiles(flagFiles)) {
      expect(readRepoFile(relativePath), `${relativePath} should not parse CASEPROOF_ flags yet`).not.toMatch(
        /CASEPROOF_/
      );
    }
  });

  it("does not register CaseProof runtime routes yet", () => {
    const routePattern = /caseproof|case-proof|caseProof|CASEPROOF_|lab-exchange/i;
    const runtimeRouteFiles = [
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      ...filesInDirectory("sync-backend/src/routes", ".ts"),
      ...existingFiles(webRuntimeBoundaryFiles)
    ];

    for (const relativePath of runtimeRouteFiles) {
      expect(readRepoFile(relativePath), `${relativePath} should not register CaseProof routes yet`).not.toMatch(
        routePattern
      );
    }
  });

  it("keeps the risk register anchored on the future runtime risk categories", () => {
    const source = readRepoFile("docs/caseproof-runtime-risk-register.md");
    const requiredRiskPatterns = [
      /VA data mixed with commercial workflows/i,
      /Demo\/synthetic rows become production routeable/i,
      /Route gate bypass/i,
      /Public\/no-login link exposure/i,
      /Attachments\/photos introduce PHI exposure/i,
      /AI review leaks PHI/i,
      /Missing-info draft sent accidentally/i,
      /Audit logs capture raw PHI/i,
      /Restore drill gaps/i,
      /Feature flag drift/i,
      /Seamless candidate treated as send permission/i,
      /External exchange before lab verification/i
    ];

    for (const pattern of requiredRiskPatterns) {
      expect(source).toMatch(pattern);
    }
  });
});
