import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const matrixDocPath = "docs/caseproof-lab-directory-implementation-dependency-matrix.md";
const ownerReviewDocPath = "docs/caseproof-lab-directory-gate-order-owner-review.md";
const approvedStorePath = "sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts";

const approvalPhrases = [
  "Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.",
  "Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.",
  "Approved: implement the read-only CaseProof Postgres lab directory store.",
  "Approved: implement the read-only internal CaseProof lab directory API routes.",
  "Approved: implement the read-only web CaseProof lab directory display."
];

const orderedSteps = [
  "Schema-only migration",
  "Restore drill count update",
  "Disabled runtime flag scaffolding",
  "Read-only Postgres lab-directory store",
  "Internal read-only backend API routes",
  "Read-only web API client",
  "Read-only web display",
  "Hardening after each runtime slice"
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

describe("CaseProof lab directory dependency matrix docs", () => {
  it("keeps the dependency matrix and owner-review docs present", () => {
    expect(existsSync(pathFor(matrixDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("lists all dependency steps in the required order", () => {
    const source = readRepoFile(matrixDocPath);
    let previousIndex = -1;

    expect(source).toContain("Steps are not interchangeable. Later steps depend on earlier ones.");
    expect(source).toContain(
      "Historical implementation steps used the exact approval phrases listed below, and ordered substeps must be explicitly verified in their adjacent slice."
    );
    for (const step of orderedSteps) {
      const index = source.indexOf(step);
      expect(index, `${step} should exist`).toBeGreaterThan(previousIndex);
      previousIndex = index;
    }
  });

  it("records all exact approval phrases in the matrix and owner-review docs", () => {
    const combined = `${readRepoFile(matrixDocPath)}\n${readRepoFile(ownerReviewDocPath)}`;

    for (const phrase of approvalPhrases) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
    expect(combined).toContain("The five phrases below are historical phrase boundaries from completed implementation layers");
    expect(combined).toContain(
      "Restore-drill count updates and read-only web API client work are ordered dependency steps"
    );
    expect(combined).toContain("Standing approval keeps future layers moving");
    expect(combined).toContain("each layer still needs its own scope, tests, and boundary proof");
  });

  it("documents the gate-order rules and non-approval boundaries", () => {
    const combined = `${readRepoFile(matrixDocPath)}\n${readRepoFile(ownerReviewDocPath)}`;
    const requiredPhrases = [
      "No API before schema and store.",
      "No web display before API and DTO.",
      "No runtime route before flag scaffold exists.",
      "No production enablement before production preflight and PHI gates explicitly allow it.",
      "No lab exchange in any lab-directory display or API slice.",
      "No writes until a separate write-path plan exists.",
      "No public or no-login links in lab-directory slices.",
      "No active-account bypass: backend must determine account scope, not client query params.",
      "Display name is never identity.",
      "`seamlessExchangeEligible` is diagnostic/candidate state, not approval to send.",
      "config parsing or `.env.example` changes",
      "production preflight or PHI gate code changes",
      "runtime reads or writes",
      "PHI behavior"
    ];

    for (const phrase of requiredPhrases) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
    expect(combined).toContain("read-only web API client method, Settings display is implemented");
    expect(combined).toContain("additional web lab-directory client method beyond the approved no-argument read-only method");
    expect(combined).toContain("additional web lab-directory display beyond the approved Settings display");
    expect(combined).not.toContain("still lacking any web API client method or web display");
  });

  it("proves current runtime paths allow only the approved store, API route, and web display artifacts", () => {
    const configAndGateFiles = existingFiles([
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs"
    ]);
    const migrationFiles = sourceFilesUnder("sync-backend/src/db/migrations", [".sql"]);
    const dbFiles = existingFiles([
      "sync-backend/src/db/postgres.ts",
      "sync-backend/src/db/types.ts"
    ]);
    const platformFiles = sourceFilesUnder("sync-backend/src/platform");
    const backendRouteFiles = sourceFilesUnder("sync-backend/src/routes")
      .concat(existingFiles(["sync-backend/src/app.ts", "sync-backend/src/server.ts"]));
    const backendRuntimeEscapeFiles = sourceFilesUnder("sync-backend/src/admin")
      .concat(sourceFilesUnder("sync-backend/src/auth"))
      .concat(sourceFilesUnder("sync-backend/src/reporting"))
      .concat(sourceFilesUnder("sync-backend/src/services"))
      .concat(sourceFilesUnder("sync-backend/src/validation"));
    const webRuntimeFiles = existingFiles(["web/src/App.tsx"])
      .concat(sourceFilesUnder("web/src/api"))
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

    expect(filesContaining(configAndGateFiles, /CASEPROOF_LAB_DIRECTORY_ENABLED|caseProofLabDirectoryEnabled/u)).toEqual([
      "scripts/web-sync-phi-production-gate.mjs",
      "scripts/web-sync-production-preflight.mjs",
      "sync-backend/.env.example",
      "sync-backend/src/config.ts"
    ]);
    expect(filesContaining(migrationFiles, /019_caseproof_lab_directory|CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries/iu)).toEqual([
      "sync-backend/src/db/migrations/019_caseproof_lab_directory.sql"
    ]);
    expect(filesContaining(dbFiles, /caseproof_lab_directory_entries|LabDirectoryStore|labDirectoryStore/iu)).toEqual([]);
    expect(
      filesContaining(platformFiles, /caseProofPostgresLabDirectoryStore|PostgresCaseProofLabDirectoryStore/iu)
    ).toEqual([approvedStorePath]);
    expect(filesContaining(backendRouteFiles, /\/v1\/caseproof\/lab-directory|caseProofLabDirectoryApi|registerCaseProofLabDirectory/iu)).toEqual([
      "sync-backend/src/app.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts"
    ]);
    expect(filesContaining(backendRuntimeEscapeFiles, /\/v1\/caseproof\/lab-directory|caseproof_lab_directory_entries|caseProofLabDirectoryApi|caseProofPostgresLabDirectoryStore|postgresLabDirectory|PostgresLabDirectory|LabDirectoryStore|labDirectoryStore/iu)).toEqual([]);
    expect(filesContaining(webRuntimeFiles, /\/v1\/caseproof\/lab-directory|listCaseProofLabDirectory|getCaseProofLabDirectory|CaseProof lab directory|labDirectoryEntries|seamlessExchangeEligible|manualPacketAllowed/iu)).toEqual([
      "web/src/App.tsx",
      "web/src/api/client.ts",
      "web/src/domain/caseProofSyntheticTrialHandoffRehearsal.ts",
      "web/src/domain/caseProofSyntheticTrialLabRoute.ts",
      "web/src/pages/SettingsPage.tsx",
      "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx",
      "web/src/pages/caseproof/CaseProofTypes.ts"
    ]);
  });

  it("keeps this dependency guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofLabDirectoryDependencyMatrixDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
