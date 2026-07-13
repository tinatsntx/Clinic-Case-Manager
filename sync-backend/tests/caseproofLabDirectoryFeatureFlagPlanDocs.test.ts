import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDocPath = "docs/caseproof-lab-directory-feature-flag-plan.md";
const ownerReviewDocPath = "docs/caseproof-lab-directory-feature-flag-owner-review.md";
const exactFlagApprovalPhrase =
  "Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.";
const exactMigrationApprovalPhrase =
  "Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.";
const exactStoreApprovalPhrase = "Approved: implement the read-only CaseProof Postgres lab directory store.";
const exactApiApprovalPhrase = "Approved: implement the read-only internal CaseProof lab directory API routes.";
const exactWebApprovalPhrase = "Approved: implement the read-only web CaseProof lab directory display.";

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

describe("CaseProof lab directory feature-flag planning docs", () => {
  it("keeps the future feature-flag plan and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents the flag as implemented default-false scaffolding with route behavior limited to the approved API gate", () => {
    const source = readRepoFile(planDocPath);
    const requiredPhrases = [
      "Status: disabled feature-flag scaffold implemented.",
      "CASEPROOF_LAB_DIRECTORY_ENABLED=false",
      "parsed by backend config",
      "present in `.env.example`",
      "required false by production preflight",
      "required false by the PHI production gate",
      "consumed only by the approved app bootstrap and read-only lab-directory route boundary",
      "not read by services, unrelated routes, stores, or web code",
      "defaults false",
      "Production preflight and PHI gates require it to be explicitly false"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents approved route gating and separates it from the existing account flag", () => {
    const source = readRepoFile(planDocPath);
    const requiredPhrases = [
      "GET /v1/caseproof/lab-directory",
      "GET /v1/caseproof/lab-directory/:entryId",
      "must not gate unrelated account-scope behavior",
      "disabled route returns 404 before auth",
      "enabled route still requires authenticated actor",
      "enabled route still requires active CaseProof account scope",
      "enabled route uses only read-only store methods",
      "enabled route returns minimized DTOs only",
      "no lab exchange or write behavior",
      "CASEPROOF_ACCOUNTS_ENABLED",
      "the account scopes flag exists already",
      "the lab-directory flag is separate",
      "approved lab-directory routes require account support and lab-directory support",
      "the lab-directory flag must not be treated as account authorization",
      "the account flag must not automatically enable lab-directory routes"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents future preflight, PHI gate, tests, and approval boundaries", () => {
    const combined = `${readRepoFile(planDocPath)}\n${readRepoFile(ownerReviewDocPath)}`;
    const requiredPhrases = [
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "This approved slice modifies those scripts only for required-false checks.",
      "config default false",
      "true/false parsing",
      "production preflight fails when true",
      "production preflight fails when missing",
      "PHI gate fails when true",
      "PHI gate fails when missing",
      "account flag alone does not enable lab-directory routes",
      "lab-directory flag without account-scope prerequisites fails closed",
      "no POST, PUT, PATCH, or DELETE lab-directory routes",
      "no production enablement",
      exactFlagApprovalPhrase,
      exactMigrationApprovalPhrase,
      exactStoreApprovalPhrase,
      exactApiApprovalPhrase,
      exactWebApprovalPhrase
    ];

    for (const phrase of requiredPhrases) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
  });

  it("records the owner checklist as approved for the flag scaffold only", () => {
    const source = readRepoFile(ownerReviewDocPath);
    const requiredPhrases = [
      "Status: approved flag scaffold recorded.",
      "[x] Approve adding `CASEPROOF_LAB_DIRECTORY_ENABLED` to backend config?",
      "[x] Confirm default false?",
      "[x] Confirm production preflight and PHI gate require false?",
      "[x] Confirm no route implementation in the flag slice?",
      "[x] Confirm no web client or UI implementation in the flag slice?",
      "[x] Confirm no Postgres store implementation in the flag slice?",
      "[x] Confirm no production flag enablement?",
      "[x] Confirm no lab exchange, writes, uploads/storage, AI/model calls, or PHI behavior?",
      "Approval by reference to this document",
      "Separate Blockers"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("proves the lab-directory runtime flag is implemented only in config and required-false gates", () => {
    const runtimeFiles = [
      "sync-backend/src/config.ts",
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/.env.example",
      "web/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "docker-compose.web-sync.yml",
      ".github/workflows/web-sync-ci.yml"
    ].filter((relativePath) => existsSync(pathFor(relativePath)));
    const webFiles = existingFiles(["web/src/App.tsx", "web/src/api/client.ts", "web/src/routes/routes.ts"])
      .concat(sourceFilesUnder("web/src/pages"))
      .concat(sourceFilesUnder("web/src/components"))
      .filter((relativePath) => !relativePath.startsWith("web/src/test/"));
    const backendRouteFiles = sourceFilesUnder("sync-backend/src/routes")
      .concat(existingFiles(["sync-backend/src/app.ts", "sync-backend/src/server.ts"]));
    const migrationFiles = sourceFilesUnder("sync-backend/src/db/migrations", [".sql"]);

    expect(filesContaining(runtimeFiles, /CASEPROOF_LAB_DIRECTORY_ENABLED|caseProofLabDirectoryEnabled/u)).toEqual([
      "scripts/web-sync-phi-production-gate.mjs",
      "scripts/web-sync-production-preflight.mjs",
      "sync-backend/.env.example",
      "sync-backend/src/app.ts",
      "sync-backend/src/config.ts"
    ]);
    expect(filesContaining(webFiles, /CASEPROOF_LAB_DIRECTORY_ENABLED|caseProofLabDirectoryEnabled/iu)).toEqual([]);
    expect(filesContaining(webFiles, /listCaseProofLabDirectory/iu)).toEqual([
      "web/src/App.tsx",
      "web/src/api/client.ts"
    ]);
    expect(filesContaining(backendRouteFiles, /\/v1\/caseproof\/lab-directory|CASEPROOF_LAB_DIRECTORY_ENABLED|caseProofLabDirectory/iu)).toEqual([
      "sync-backend/src/app.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts",
      "sync-backend/src/routes/caseProofRuntimePosture.ts",
      "sync-backend/src/routes/caseProofSyntheticTrialWorkspace.ts"
    ]);
    expect(filesContaining(migrationFiles, /019_caseproof_lab_directory|CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries/iu)).toEqual([
      "sync-backend/src/db/migrations/019_caseproof_lab_directory.sql"
    ]);
    expect(readRepoFile("sync-backend/src/config.ts")).toMatch(/caseProofLabDirectoryEnabled|CASEPROOF_LAB_DIRECTORY_ENABLED/u);
    expect(readRepoFile("sync-backend/.env.example")).toMatch(/CASEPROOF_LAB_DIRECTORY_ENABLED=false/u);
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toMatch(/CASEPROOF_LAB_DIRECTORY_ENABLED/u);
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toMatch(/CASEPROOF_LAB_DIRECTORY_ENABLED/u);
  });

  it("keeps this planning guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofLabDirectoryFeatureFlagPlanDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
