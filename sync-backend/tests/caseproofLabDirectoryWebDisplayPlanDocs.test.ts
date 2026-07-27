import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDocPath = "docs/caseproof-lab-directory-web-display-plan.md";
const ownerReviewDocPath = "docs/caseproof-lab-directory-web-display-owner-review.md";
const exactWebApprovalPhrase = "Approved: implement the read-only web CaseProof lab directory display.";
const exactMigrationApprovalPhrase =
  "Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.";
const exactStoreApprovalPhrase = "Approved: implement the read-only CaseProof Postgres lab directory store.";
const exactApiApprovalPhrase = "Approved: implement the read-only internal CaseProof lab directory API routes.";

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

function section(source: string, heading: string, nextHeadingPattern: RegExp): string {
  const start = source.indexOf(heading);
  expect(start, `${heading} should exist`).toBeGreaterThanOrEqual(0);
  const afterStart = source.slice(start + heading.length);
  const nextHeading = afterStart.search(nextHeadingPattern);
  return nextHeading === -1 ? afterStart : afterStart.slice(0, nextHeading);
}

describe("CaseProof lab directory web display planning docs", () => {
  it("keeps the approved web display plan and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents the approved Settings display and compact Dashboard shortcut boundary", () => {
    const source = readRepoFile(planDocPath);
    const purposeSection = section(source, "## Purpose", /\n## Allowed Display Fields/u);

    expect(source).toContain("Status: approved read-only web display implemented.");
    expect(source).toContain("The implemented display is read-only");
    expect(purposeSection).toContain("Settings -> CaseProof lab directory");
    expect(purposeSection).not.toContain("Dashboard -> CaseProof readiness shortcut");
    expect(purposeSection).toContain("after the SQL migration, read-only Postgres store, and internal API routes were separately approved and implemented");
    expect(purposeSection).toContain("The web display/client is implemented narrowly as a Settings display. The Dashboard may expose only the compact CaseProof module shortcut and does not summarize lab-directory probe results.");
  });

  it("restricts approved display rendering to the minimized DTO fields", () => {
    const source = readRepoFile(planDocPath);
    const allowedSection = section(source, "## Allowed Display Fields", /\n## Forbidden Display Fields/u);
    const allowedFields = [
      "id",
      "entryKind",
      "displayName",
      "connectionStatus",
      "caseProofVerificationStatus",
      "manualPacketAllowed",
      "seamlessExchangeEligible",
      "synthetic"
    ];

    for (const field of allowedFields) {
      expect(allowedSection).toContain(field);
    }
    expect(allowedSection).toContain("displayName` is for human recognition only and is not trusted identity");
    expect(allowedSection).toContain("seamlessExchangeEligible` is a candidate/diagnostic state, not permission to send");
    expect(allowedSection).toContain("manualPacketAllowed` means a manual packet may be allowed by future policy; it does not mean automatic sending");
    expect(allowedSection).toContain("synthetic` must be visible enough");
  });

  it("documents forbidden display fields and active-account fail-closed behavior", () => {
    const combined = `${readRepoFile(planDocPath)}\n${readRepoFile(ownerReviewDocPath)}`;
    const forbiddenSection = section(readRepoFile(planDocPath), "## Forbidden Display Fields", /\n## Implemented UX States/u);
    const activeAccountSection = section(readRepoFile(planDocPath), "## Active Account Boundary", /\n## Implemented Client Contract/u);
    const deniedFields = [
      "createdByAccountId",
      "owningAccountId",
      "linkedCaseProofAccountId",
      "accountId",
      "raw DB rows",
      "case packets",
      "missing-info drafts",
      "routing decisions",
      "patient data",
      "case data",
      "attachments",
      "OCR",
      "AI output",
      "notes",
      "payloads",
      "credentialed URLs",
      "PHI"
    ];
    const activeAccountPhrases = [
      "Web active-account runtime behavior for this display is backend-derived only",
      "approved backend route's server-derived account scope",
      "does not invent client-side account selection",
      "infer active account",
      "pick the first account",
      "pass account ID query params",
      "pass user ID query params",
      "store selected account",
      "filter labs by Settings preview selection",
      "expose labs across account boundaries",
      "backend must determine account scope from authenticated server-side context"
    ];

    for (const field of deniedFields) {
      expect(forbiddenSection.includes(field), field).toBe(true);
    }
    for (const phrase of activeAccountPhrases) {
      expect(activeAccountSection.includes(phrase), phrase).toBe(true);
    }
    expect(combined).toContain("no active-account inference, first-account default, query-param account selection, or stored selected account");
  });

  it("documents implemented UX states, client contract, implementation tests, and approval gates", () => {
    const combined = `${readRepoFile(planDocPath)}\n${readRepoFile(ownerReviewDocPath)}`;
    const requiredPhrases = [
      "disabled or endpoint 404",
      "loading",
      "empty list",
      "entries available",
      "error without raw payload",
      "CaseProof lab directory is not enabled in this environment.",
      "No CaseProof lab directory entries are available for this account.",
      "listCaseProofLabDirectoryEntries",
      "no `accountId` argument",
      "no `userId` argument",
      "no query params",
      "no request body",
      "no POST, PUT, PATCH, or DELETE",
      "403 and 404 are handled as disabled or unavailable",
      "entries render with exact allowed fields",
      "no account IDs or raw rows render",
      "no send, create, update, delete, invite, or verify buttons",
      "active-account absence fails closed",
      "production preflight and PHI gates still require the lab-directory flag false in production until separately approved",
      exactWebApprovalPhrase,
      exactMigrationApprovalPhrase,
      exactStoreApprovalPhrase,
      exactApiApprovalPhrase
    ];

    for (const phrase of requiredPhrases) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
    expect(combined).not.toContain("## Future UX States");
    expect(combined).not.toContain("## Future Client Contract");
  });

  it("records the owner checklist as approved for this slice only", () => {
    const source = readRepoFile(ownerReviewDocPath);
    const requiredPhrases = [
      "Status: owner-approved read-only web display checkpoint.",
      "Tina provided the exact approval phrase",
      "[x] Approve read-only web lab directory display?",
      "[x] Confirm no create/update/delete/invite/verify behavior?",
      "[x] Confirm no send-to-lab or lab exchange behavior?",
      "[x] Confirm no case packets, missing-info drafts, routing decisions, or PHI?",
      "[x] Confirm no account IDs or raw DB rows in the UI?",
      "[x] Confirm display name is not identity?",
      "[x] Confirm seamlessExchangeEligible is not approval to send?",
      "[x] Confirm no active-account inference, first-account default, query-param account selection, or stored selected account?",
      "[x] Confirm no production flag enablement?",
      "Approval by reference to this document",
      "Separate Blockers"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("proves the approved web display and web client stay limited to read-only web files", () => {
    const webFiles = existingFiles(["web/src/App.tsx", "web/src/api/client.ts", "web/src/routes/routes.ts"])
      .concat(sourceFilesUnder("web/src/pages"))
      .concat(sourceFilesUnder("web/src/components"))
      .filter((relativePath) => !relativePath.startsWith("web/src/test/"));
    const backendRouteFiles = sourceFilesUnder("sync-backend/src/routes")
      .concat(existingFiles(["sync-backend/src/app.ts", "sync-backend/src/server.ts"]));
    const backendSourceFiles = sourceFilesUnder("sync-backend/src");
    const migrationFiles = sourceFilesUnder("sync-backend/src/db/migrations", [".sql"]);
    const webDisplayMatches = webFiles.filter((relativePath) =>
      /CaseProof lab directory|caseProofLabDirectory|labDirectoryEntries|listCaseProofLabDirectoryEntries|seamlessExchangeEligible|manualPacketAllowed/iu.test(
        readRepoFile(relativePath)
      )
    );
    const webClientMatches = webFiles.filter((relativePath) =>
      /\/v1\/caseproof\/lab-directory|listCaseProofLabDirectory|getCaseProofLabDirectory|caseproof\/lab-directory/iu.test(
        readRepoFile(relativePath)
      )
    );
    const backendRouteMatches = backendRouteFiles.filter((relativePath) =>
      /\/v1\/caseproof\/lab-directory|caseproof\/lab-directory|registerCaseProofLabDirectory|caseProofLabDirectoryApi/iu.test(
        readRepoFile(relativePath)
      )
    );
    const flagMatches = backendSourceFiles.concat(webFiles).filter((relativePath) =>
      /CASEPROOF_LAB_DIRECTORY_ENABLED|caseProofLabDirectoryEnabled/u.test(readRepoFile(relativePath))
    );
    const migrationMatches = migrationFiles.filter((relativePath) =>
      /019_caseproof_lab_directory|caseproof_lab_directory_entries/iu.test(relativePath) ||
      /CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries/iu.test(readRepoFile(relativePath))
    );

    expect(webDisplayMatches).toEqual([
      "web/src/App.tsx",
      "web/src/api/client.ts",
      "web/src/pages/SettingsPage.tsx",
      "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx",
      "web/src/pages/caseproof/CaseProofTypes.ts"
    ]);
    expect(webClientMatches).toEqual([
      "web/src/App.tsx",
      "web/src/api/client.ts"
    ]);
    expect(backendRouteMatches).toEqual([
      "sync-backend/src/routes/caseProofLabDirectory.ts",
      "sync-backend/src/app.ts"
    ]);
    expect(flagMatches).toEqual([
      "sync-backend/src/app.ts",
      "sync-backend/src/config.ts",
      "sync-backend/src/rehearsal/caseProofSyntheticStagingRehearsal.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts",
      "sync-backend/src/routes/caseProofRuntimePosture.ts",
      "sync-backend/src/routes/caseProofSyntheticTrialWorkspace.ts"
    ]);
    expect(migrationMatches).toEqual(["sync-backend/src/db/migrations/019_caseproof_lab_directory.sql"]);
  });

  it("keeps this planning guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofLabDirectoryWebDisplayPlanDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
