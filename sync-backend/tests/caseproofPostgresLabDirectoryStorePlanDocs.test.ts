import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDocPath = "docs/caseproof-postgres-lab-directory-store-plan.md";
const ownerReviewDocPath = "docs/caseproof-postgres-lab-directory-store-owner-review.md";
const storePath = "sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts";

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function sourceFilesUnder(relativeDir: string): string[] {
  const root = pathFor(relativeDir);
  const files: string[] = [];

  function visit(dir: string): void {
    for (const entry of readdirSync(dir).sort()) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);
      if (stat.isDirectory()) {
        visit(fullPath);
      } else if (entry.endsWith(".ts")) {
        files.push(relative(repoRoot, fullPath).split(sep).join("/"));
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

describe("CaseProof Postgres lab directory store planning docs", () => {
  it("keeps the future Postgres lab directory store planning and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents only approved read-only store methods and mapper reuse", () => {
    const source = readRepoFile(planDocPath);
    const methodsSection = section(source, "## Implemented Read-Only Store Methods", /\n## Implemented Query/u);
    const requiredPhrases = [
      "`getLabDirectoryEntryById(createdByAccountId, entryId)`",
      "`listLabDirectoryEntriesForAccount(createdByAccountId)`",
      "`listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`",
      "read-only only",
      "It must not add create, update, delete, upsert, archive, repair, seed, route integration, UI integration, lab exchange, production enablement, auth behavior, config behavior, or write behavior.",
      "reuse the pure mappers from `sync-backend/src/platform/labDirectoryPersistenceContract.ts`",
      "selectable/manual/seamless behavior from `sync-backend/src/platform/labDirectory.ts`",
      "must not duplicate validation logic"
    ];

    for (const phrase of requiredPhrases) {
      expect(methodsSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents required query predicates and account boundaries", () => {
    const source = readRepoFile(planDocPath);
    const getByIdSection = section(
      source,
      "### `getLabDirectoryEntryById(createdByAccountId, entryId)`",
      /\n### `listLabDirectoryEntriesForAccount/u
    );
    const listSection = section(
      source,
      "### `listLabDirectoryEntriesForAccount(createdByAccountId)`",
      /\n### `listSelectableLabDirectoryEntriesForAccount/u
    );
    const selectableSection = section(
      source,
      "### `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`",
      /\n## Account Boundary/u
    );
    const boundarySection = section(source, "## Account Boundary Rules", /\n## Future Implementation Tests/u);

    for (const phrase of [
      "created_by_account_id = first parameter",
      "id = second parameter",
      "deleted_at IS NULL",
      "explicit column list",
      "must not use `SELECT *`",
      "mapCaseProofLabDirectoryRow",
      "cross-account rows must return `null`"
    ]) {
      expect(getByIdSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of [
      "created_by_account_id = first parameter",
      "deleted_at IS NULL",
      "explicit column list",
      "exclude invalid rows"
    ]) {
      expect(listSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of [
      "call or reuse `listLabDirectoryEntriesForAccount(createdByAccountId)`",
      "existing pure lab-directory selectable/manual/seamless semantics",
      "Disconnected unmanaged or in-house manual-only rows may still be selectable",
      "seamless exchange remains limited to active, verified, linked, non-deleted CaseProof lab rows"
    ]) {
      expect(selectableSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of [
      "`created_by_account_id` is the directory boundary.",
      "Global lookup by entry ID is forbidden.",
      "No future method should return another account's entries.",
      "`display_name` is required display text only and is never identity.",
      "Display-name collisions across accounts must not merge identity.",
      "In-house entries require account ownership compatibility.",
      "Verified CaseProof labs require linked account identity and active verification.",
      "Unmanaged labs remain manual-only"
    ]) {
      expect(boundarySection.includes(phrase), phrase).toBe(true);
    }
  });

  it("records implementation tests and the exact owner approval checkpoint", () => {
    const plan = readRepoFile(planDocPath);
    const ownerReview = readRepoFile(ownerReviewDocPath);
    const combined = `${plan}\n${ownerReview}`;
    const requiredPhrases = [
      "query requires `created_by_account_id`",
      "query excludes deleted rows",
      "query excludes invalid rows after mapper validation",
      "foreign account rows are not returned",
      "display-name collision across accounts does not merge identity",
      "selectable list preserves manual-only unmanaged labs",
      "selectable list preserves manual-only in-house labs when the owning account matches",
      "seamless exchange candidate only for active, verified, linked CaseProof lab rows",
      "explicit column list only",
      "no `SELECT *`",
      "no write methods",
      "no route registration",
      "no UI integration",
      "no PHI or payload fields returned",
      "Approved: implement the read-only CaseProof Postgres lab directory store."
    ];

    for (const phrase of requiredPhrases) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
    expect(ownerReview).toContain("Decision recorded: Tina approved the read-only Postgres lab directory store implementation");
    expect(ownerReview).toContain("[x] Approve read-only Postgres lab directory store implementation?");
    expect(ownerReview).toContain("[x] Confirm no global entry ID lookup?");
    expect(ownerReview).toContain("[x] Confirm pure mappers must be reused?");
    expect(ownerReview).toContain("[x] Confirm no production flag enablement?");
  });

  it("documents explicit non-enablement for SQL, runtime, UI, writes, production, and PHI", () => {
    const combined = `${readRepoFile(planDocPath)}\n${readRepoFile(ownerReviewDocPath)}`;
    const requiredPhrases = [
      "Status: approved read-only implementation complete.",
      "database schema changes",
      "runtime routes",
      "route registration",
      "service wiring",
      "UI",
      "auth or config behavior changes",
      "runtime reads or writes",
      "production flag enablement",
      "lab exchange",
      "uploads or storage",
      "AI/model calls",
      "case packet tables",
      "missing-info tables",
      "routing-decision tables",
      "PHI behavior"
    ];

    for (const phrase of requiredPhrases) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
  });

  it("records that the approved web display and smoke checks now exist", () => {
    const plan = readRepoFile(planDocPath);

    for (const phrase of [
      "The exact web-display approval phrase was later used",
      "read-only Settings web display/client now exists",
      "minimized, no-argument API client",
      "The synthetic acceptance smoke checks are now implemented as test-only proof",
      "smoke-check approval phrase"
    ]) {
      expect(plan.includes(phrase), phrase).toBe(true);
    }
    expect(plan).not.toContain("The next runtime implementation layer remains the read-only web CaseProof lab-directory display/client");
    expect(plan).not.toContain("still blocked until Tina provides the exact web-display approval phrase");
    expect(plan).not.toContain("web display remains owner-gated");
  });

  it("proves the approved store implementation exists with only the approved app and route wiring", () => {
    const migrations = readdirSync(pathFor("sync-backend/src/db/migrations")).filter((entry) => entry.endsWith(".sql"));
    const sourceFiles = sourceFilesUnder("sync-backend/src");
    const appAndRouteFiles = sourceFiles.filter((file) =>
      file === "sync-backend/src/app.ts" ||
      file === "sync-backend/src/server.ts" ||
      file.startsWith("sync-backend/src/routes/")
    );
    const storeReferences = sourceFiles.filter((file) =>
      /caseProofPostgresLabDirectoryStore|PostgresCaseProofLabDirectoryStore|LabDirectoryPostgresStore/u.test(
        readRepoFile(file)
      )
    );
    const labDirectoryRuntimeRoutes = appAndRouteFiles.filter((file) =>
      /caseProofLabDirectoryStore|registerCaseProofLabDirectoryRoutes|caseproof\/lab-directory|caseProofPostgresLabDirectoryStore|PostgresCaseProofLabDirectoryStore/iu.test(
        readRepoFile(file)
      )
    );
    const platformIndex = readRepoFile("sync-backend/src/platform/index.ts");

    expect(existsSync(pathFor(storePath))).toBe(true);
    expect(migrations).toContain("018_caseproof_accounts.sql");
    expect(migrations).toContain("019_caseproof_lab_directory.sql");
    expect(migrations.filter((entry) => /caseproof_lab_directory/iu.test(entry))).toEqual([
      "019_caseproof_lab_directory.sql"
    ]);
    expect(storeReferences).toEqual([
      "sync-backend/src/app.ts",
      storePath,
      "sync-backend/src/routes/caseProofLabDirectory.ts"
    ]);
    expect(labDirectoryRuntimeRoutes).toEqual([
      "sync-backend/src/app.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts"
    ]);
    expect(platformIndex).not.toMatch(/caseProofPostgresLabDirectoryStore|PostgresCaseProofLabDirectoryStore/u);
  });
});
