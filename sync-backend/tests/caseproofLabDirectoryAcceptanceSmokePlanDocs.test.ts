import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDocPath = "docs/caseproof-lab-directory-acceptance-smoke-plan.md";
const ownerReviewDocPath = "docs/caseproof-lab-directory-acceptance-smoke-owner-review.md";
const smokeTestPath = "sync-backend/tests/caseproofLabDirectoryAcceptanceSmoke.test.ts";
const approvedStorePath = "sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts";
const smokeApprovalPhrase = "Approved: implement the synthetic CaseProof lab directory acceptance smoke checks.";

const approvalPhrases = [
  "Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.",
  "Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.",
  "Approved: implement the read-only CaseProof Postgres lab directory store.",
  "Approved: implement the read-only internal CaseProof lab directory API routes.",
  "Approved: implement the read-only web CaseProof lab directory display."
];

const orderedStages = [
  "Stage 1 - schema proof",
  "Stage 2 - restore-drill proof",
  "Stage 3 - disabled flag proof",
  "Stage 4 - Postgres store proof",
  "Stage 5 - internal API proof",
  "Stage 6 - web client proof",
  "Stage 7 - Settings web display proof",
  "Stage 8 - hardening proof"
];

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(pathFor(relativePath)));
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx"]): string[] {
  const root = pathFor(relativeDir);
  const files: string[] = [];

  function visit(dir: string): void {
    for (const entry of readdirSync(dir).sort()) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);
      if (stat.isDirectory()) {
        visit(fullPath);
      } else if (extensions.some((extension) => entry.endsWith(extension))) {
        files.push(relativeRepoPath(fullPath));
      }
    }
  }

  if (existsSync(root)) {
    visit(root);
  }

  return files;
}

function filesContaining(files: string[], pattern: RegExp): string[] {
  return Array.from(new Set(files))
    .filter((relativePath) => pattern.test(readRepoFile(relativePath)))
    .sort();
}

describe("CaseProof lab directory acceptance smoke planning docs", () => {
  it("keeps the acceptance smoke plan and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
    expect(existsSync(pathFor(smokeTestPath))).toBe(true);
  });

  it("lists all eight acceptance stages in order", () => {
    const source = readRepoFile(planDocPath);
    let previousIndex = -1;

    expect(source).toContain(
      "schema -> restore-drill count -> disabled runtime flag -> read-only Postgres store -> internal API routes -> read-only web client -> Settings web display -> hardening proof"
    );
    for (const stage of orderedStages) {
      const index = source.indexOf(stage);
      expect(index, `${stage} should exist`).toBeGreaterThan(previousIndex);
      previousIndex = index;
    }
  });

  it("documents the future synthetic-only scenario", () => {
    const source = readRepoFile(planDocPath);
    const requiredPhrases = [
      "synthetic-doctor-office-alpha",
      "synthetic-dental-lab-alpha",
      "synthetic-unmanaged-lab-alpha",
      "synthetic-verified-caseproof-lab-alpha",
      "synthetic-in-house-lab-alpha",
      "real lab names",
      "real patient names",
      "real doctor names",
      "PHI"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("records pass criteria for the future end-to-end proof", () => {
    const source = readRepoFile(planDocPath);
    const requiredPhrases = [
      "schema tests",
      "restore-drill tests",
      "feature-flag tests",
      "production preflight tests",
      "PHI gate tests",
      "Postgres store tests",
      "API route tests",
      "web client tests",
      "web display tests",
      "static boundary tests",
      "full backend tests",
      "full web tests",
      "backend and web builds",
      "docker compose config",
      "secret and PHI-shaped scans"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("records failure and abort criteria for unsafe scope expansion", () => {
    const source = readRepoFile(planDocPath);
    const requiredPhrases = [
      "any real PHI",
      "any production enablement",
      "any write path added",
      "any lab exchange action added",
      "any global lookup",
      "any accountId/userId supplied by web client",
      "any accountId/userId query params",
      "any `SELECT *`",
      "any unreviewed later-phase table added"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("references existing implementation approval phrases and records standing smoke-check approval", () => {
    const combined = `${readRepoFile(planDocPath)}\n${readRepoFile(ownerReviewDocPath)}`;

    for (const phrase of approvalPhrases) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
    expect(combined).toContain(smokeApprovalPhrase);
    expect(combined).toContain(smokeTestPath);
    expect(combined).toContain("standing approval supersedes exact-phrase waiting");
    expect(combined).toContain("This approval covers only synthetic test/smoke checks");
    expect(combined).toContain("does not approve production enablement, writes, lab exchange");
  });

  it("proves current runtime paths allow only the approved store, API route, and web display artifacts", () => {
    const migrationFiles = sourceFilesUnder("sync-backend/src/db/migrations", [".sql"]);
    const configAndGateFiles = existingFiles([
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs"
    ]);
    const restoreDrillFiles = existingFiles(["scripts/web-sync-db-restore-drill.mjs"]).concat(
      sourceFilesUnder("sync-backend/tests").filter(
        (relativePath) => /(?:restore|drill|backup)/iu.test(relativePath) && !/caseproofLabDirectory.*Docs\.test\.ts/u.test(relativePath)
      )
    );
    const dbFiles = existingFiles([
      "sync-backend/src/db/postgres.ts",
      "sync-backend/src/db/types.ts"
    ]);
    const backendImplementationFiles = sourceFilesUnder("sync-backend/src/platform")
      .concat(sourceFilesUnder("sync-backend/src/services"))
      .concat(sourceFilesUnder("sync-backend/src/admin"))
      .concat(sourceFilesUnder("sync-backend/src/auth"))
      .concat(sourceFilesUnder("sync-backend/src/reporting"))
      .concat(sourceFilesUnder("sync-backend/src/validation"))
      .filter(
        (relativePath) =>
          relativePath !== "sync-backend/src/platform/labDirectoryApiDto.ts" &&
          relativePath !== "sync-backend/src/platform/labDirectoryApiPolicy.ts" &&
          relativePath !== approvedStorePath
      );
    const backendRouteFiles = sourceFilesUnder("sync-backend/src/routes")
      .concat(existingFiles(["sync-backend/src/app.ts", "sync-backend/src/server.ts"]));
    const webRuntimeFiles = existingFiles(["web/src/App.tsx", "web/src/api/client.ts", "web/src/config.ts", "web/src/routes/routes.ts"])
      .concat(sourceFilesUnder("web/src/api"))
      .concat(sourceFilesUnder("web/src/auth"))
      .concat(sourceFilesUnder("web/src/domain"))
      .concat(sourceFilesUnder("web/src/hooks"))
      .concat(sourceFilesUnder("web/src/offline"))
      .concat(sourceFilesUnder("web/src/pages"))
      .concat(sourceFilesUnder("web/src/components"))
      .concat(sourceFilesUnder("web/src/routes"))
      .concat(sourceFilesUnder("web/src/utils"))
      .filter(
        (relativePath) =>
          !relativePath.startsWith("web/src/test/") && !relativePath.includes(".test.")
      );

    expect(filesContaining(migrationFiles, /019_caseproof_lab_directory|CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries/iu)).toEqual([
      "sync-backend/src/db/migrations/019_caseproof_lab_directory.sql"
    ]);
    expect(filesContaining(configAndGateFiles, /CASEPROOF_LAB_DIRECTORY_ENABLED|caseProofLabDirectoryEnabled/u)).toEqual([
      "scripts/web-sync-phi-production-gate.mjs",
      "scripts/web-sync-production-preflight.mjs",
      "sync-backend/.env.example",
      "sync-backend/src/config.ts"
    ]);
    expect(filesContaining(restoreDrillFiles, /caseproof_lab_directory_entries/iu)).toEqual([
      "scripts/web-sync-db-restore-drill.mjs",
      "sync-backend/tests/caseproofPilotReadinessBackupRestoreLogReviewDocs.test.ts",
      "sync-backend/tests/dbRestoreDrill.test.ts"
    ]);
    expect(filesContaining(dbFiles, /caseproof_lab_directory_entries|LabDirectoryStore|labDirectoryStore|caseProofPostgresLabDirectoryStore|postgresLabDirectory|PostgresLabDirectory/iu)).toEqual([]);
    expect(
      filesContaining([approvedStorePath], /caseproof_lab_directory_entries|PostgresCaseProofLabDirectoryStore/iu)
    ).toEqual([approvedStorePath]);
    expect(filesContaining(backendImplementationFiles, /\/v1\/caseproof\/lab-directory|caseproof\/lab-directory|caseProofLabDirectoryApi|registerCaseProofLabDirectory|caseProofPostgresLabDirectoryStore|postgresLabDirectory|PostgresLabDirectory|LabDirectoryStore|labDirectoryStore/iu)).toEqual([]);
    expect(filesContaining(backendRouteFiles, /\/v1\/caseproof\/lab-directory|caseproof\/lab-directory|caseProofLabDirectoryApi|registerCaseProofLabDirectory|labDirectoryApiPolicy|evaluateCaseProofLabDirectoryApiPolicy/iu)).toEqual([
      "sync-backend/src/app.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts"
    ]);
    expect(filesContaining(webRuntimeFiles, /\/v1\/caseproof\/lab-directory|listCaseProofLabDirectoryEntries|listCaseProofLabDirectory|getCaseProofLabDirectory|CaseProof lab directory|labDirectoryEntries|seamlessExchangeEligible|manualPacketAllowed/iu)).toEqual([
      "web/src/App.tsx",
      "web/src/api/client.ts",
      "web/src/domain/caseProofSyntheticTrialHandoffRehearsal.ts",
      "web/src/domain/caseProofSyntheticTrialLabRoute.ts",
      "web/src/pages/SettingsPage.tsx",
      "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx",
      "web/src/pages/caseproof/CaseProofTypes.ts"
    ]);
  });

  it("documents the approved web display/client while blocking further web expansion", () => {
    const source = readRepoFile(planDocPath);

    expect(source).toContain("approved no-argument web client method");
    expect(source).toContain("Settings read-only display");
    expect(source).toContain("additional web lab-directory client method beyond the approved no-argument read-only method");
    expect(source).toContain("additional web lab-directory display beyond the approved Settings display");
    expect(source).toContain("approved Settings web display/client path");
    expect(source).not.toContain("web lab-directory client method;\n- web lab-directory display");
    expect(source).not.toContain("wired only through `sync-backend/src/app.ts` and `sync-backend/src/routes/caseProofLabDirectory.ts`");
  });

  it("keeps this acceptance smoke guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofLabDirectoryAcceptanceSmokePlanDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
