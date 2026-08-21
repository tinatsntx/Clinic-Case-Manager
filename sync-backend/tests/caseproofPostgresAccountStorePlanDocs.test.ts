import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDocPath = "docs/caseproof-postgres-account-store-plan.md";
const ownerReviewDocPath = "docs/caseproof-postgres-account-store-owner-review.md";
const implementationBoundaryFiles = [
  "sync-backend/src/db/postgres.ts",
  "sync-backend/src/db/types.ts",
  "sync-backend/src/app.ts"
];

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function routeFiles(): string[] {
  return readdirSync(resolve(repoRoot, "sync-backend/src/routes"))
    .filter((entry) => entry.endsWith(".ts"))
    .map((entry) => `sync-backend/src/routes/${entry}`);
}

function section(source: string, heading: string, nextHeadingPattern: RegExp): string {
  const start = source.indexOf(heading);
  expect(start, `${heading} should exist`).toBeGreaterThanOrEqual(0);
  const afterStart = source.slice(start + heading.length);
  const nextHeading = afterStart.search(nextHeadingPattern);
  return nextHeading === -1 ? afterStart : afterStart.slice(0, nextHeading);
}

describe("CaseProof Postgres account store planning docs", () => {
  it("keeps the Postgres account store planning and owner-review docs present", () => {
    expect(existsSync(resolve(repoRoot, planDocPath))).toBe(true);
    expect(existsSync(resolve(repoRoot, ownerReviewDocPath))).toBe(true);
  });

  it("documents the approved read-only store methods and query predicates", () => {
    const source = readRepoFile(planDocPath);
    const getAccountByIdSection = section(
      source,
      "### `getAccountById(accountId)`",
      /\n### `listMembershipsForUser\(userId\)`/u
    );
    const listMembershipsSection = section(
      source,
      "### `listMembershipsForUser(userId)`",
      /\n### `getMembership\(accountId, userId\)`/u
    );
    const getMembershipSection = section(source, "### `getMembership(accountId, userId)`", /\n## /u);
    const requiredPhrases = [
      "Status: approved and initially implemented as an unwired read-only adapter",
      "A later owner-approved endpoint slice wires this adapter only to the disabled-by-default read-only `GET /v1/caseproof/account-scopes` endpoint.",
      "## Approved Read-Only Store Methods",
      "`getAccountById(accountId)`",
      "`listMembershipsForUser(userId)`",
      "`getMembership(accountId, userId)`",
      "read-only only",
      "It must not add create, update, delete, upsert, repair, seed, auth integration, route integration, UI, production enablement, or write behavior.",
      "The query must select an explicit column list from `caseproof_accounts`. It must not use `SELECT *`.",
      "The query must select an explicit column list from `caseproof_account_memberships` and validate each membership against its parent `caseproof_accounts` row.",
      "The query must select an explicit column list and validate the membership against its parent account before returning a result.",
      "The implementation must reuse `mapCaseProofMembershipRow` and `mapAccountRowsToAccountScope`.",
      "it must not silently choose a row"
    ];
    const getAccountByIdPhrases = [
      "id = $1",
      "deleted_at IS NULL",
      "status = 'active'",
      "`display_name`",
      "`environment`",
      "`synthetic`",
      "`created_at`",
      "`updated_at`"
    ];
    const listMembershipsPhrases = [
      "membership.user_id = $1",
      "membership.deleted_at IS NULL",
      "membership.status = 'active'",
      "account.deleted_at IS NULL",
      "account.status = 'active'",
      "membership.account_id = account.id",
      "membership.account_kind = account.kind",
      "membership.synthetic = account.synthetic"
    ];
    const getMembershipPhrases = [
      "membership.account_id = $1",
      "membership.user_id = $2",
      "membership.deleted_at IS NULL",
      "membership.status = 'active'",
      "account.deleted_at IS NULL",
      "account.status = 'active'",
      "membership.account_kind = account.kind",
      "membership.synthetic = account.synthetic",
      "exactly one mapped membership or `null`"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of getAccountByIdPhrases) {
      expect(getAccountByIdSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of listMembershipsPhrases) {
      expect(listMembershipsSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of getMembershipPhrases) {
      expect(getMembershipSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents account-boundary, duplicate, and PHI minimization safeguards", () => {
    const source = readRepoFile(planDocPath);
    const boundarySection = section(source, "## Account Boundary Safeguards", /\n## Result Mapping/u);
    const nonEnablementSection = section(source, "## Explicit Non-Enablement", /\n## /u);
    const requiredPhrases = [
      "## Migration 018 Realities",
      "## Duplicate Membership Behavior",
      "## Account Boundary Safeguards",
      "## Result Mapping",
      "## Explicit Non-Enablement",
      "Duplicate active membership rows for the same account/user/role should be impossible by database constraint.",
      "multiple active rows for the same account/user lookup as ambiguous",
      "Important implication: migration 018 prevents some duplicate active memberships, but it does not guarantee one active membership per account/user across roles.",
      "unique active index only on `(account_id, user_id, role)`",
      "Account ID is the boundary.",
      "Display name is never identity.",
      "Account kind must match membership account kind.",
      "Synthetic value must match.",
      "Tina's VA account kind must never be downgraded to doctor office.",
      "Selecting one account scope must not include other account IDs.",
      "The selected `AccountScope` must contain exactly `accountId`, `accountKind`, `userId`, and `membershipRole`.",
      "no display name in `AccountScope`",
      "no PHI/payload fields in outputs",
      "explicit SQL column lists are used",
      "`SELECT *` is not used"
    ];
    const accountScopeAllowedFields = ["accountId", "accountKind", "userId", "membershipRole"];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
    for (const field of accountScopeAllowedFields) {
      expect(boundarySection).toContain(field);
    }
    expect(boundarySection).not.toContain("displayName");
    expect(boundarySection).not.toContain("display_name");
    expect(nonEnablementSection).toMatch(/PHI behavior/u);
    expect(nonEnablementSection).toMatch(/uploads or storage/u);
    expect(nonEnablementSection).toMatch(/AI\/model calls/u);
  });

  it("records owner approval for only the narrow read-only adapter", () => {
    const source = readRepoFile(ownerReviewDocPath);
    const requiredPhrases = [
      "Decision recorded: Tina approved the read-only Postgres account store implementation",
      "[x] Approve read-only Postgres account store implementation?",
      "[x] Confirm the implementation slice may only implement the existing read-only lookup surface: `getAccountById`, `listMembershipsForUser`, `getMembership`, and the compatibility alias `getMembershipForUser`?",
      "[x] Confirm no routes or auth integration in the implementation slice?",
      "[x] Confirm no write methods?",
      "[x] Confirm no production flag enablement?",
      "[x] Confirm existing pure mappers must be reused?",
      "[x] Confirm duplicate active memberships must fail closed?",
      "[x] Confirm Tina's VA account separation remains the top invariant?",
      "[x] Confirm display name is never identity proof or permission input?",
      "[x] Confirm account ID, account kind, and synthetic value must match membership rows?",
      "[x] Confirm a selected account scope must not contain other account IDs?",
      "Approval for this adapter does not imply approval for any runtime consumer.",
      "Approved: implement the read-only CaseProof Postgres account store.",
      "Tina later approved the same narrow implementation scope directly in Codex"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents explicit non-enablement for routes, auth, UI, writes, config, PHI, and SQL", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "initially implemented as an unwired read-only adapter",
      "consumed only by the separately approved disabled account-scope endpoint",
      "route registration beyond the separately approved account-scope endpoint",
      "UI",
      "auth",
      "config",
      "preflight",
      "PHI gate",
      "write method",
      "seed",
      "SQL migration",
      "production behavior"
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("confirms only the later-approved endpoint consumes the read-only adapter", () => {
    const approvedRuntimeFiles = [
      "sync-backend/src/app.ts",
      "sync-backend/src/routes/caseProofAccountScopes.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts",
      "sync-backend/src/routes/caseProofRuntimePosture.ts",
      "sync-backend/src/routes/caseProofSyntheticTrialWorkspace.ts",
      "sync-backend/src/routes/improvement.ts"
    ];
    const targetedFiles = [...implementationBoundaryFiles, ...routeFiles()].filter(
      (relativePath) => !approvedRuntimeFiles.includes(relativePath)
    );
    const implementationPatterns = [
      /\bCaseProofAccountStore\b/u,
      /\bgetAccountById\s*\(/u,
      /\blistMembershipsForUser\s*\(/u,
      /\bgetMembershipForUser\s*\(/u,
      /\bgetMembership\s*\(\s*accountId\s*,\s*userId/u,
      /\bcaseproof_accounts\b/u,
      /\bcaseproof_account_memberships\b/u,
      /registerCaseProofAccount/i,
      /caseproof\/accounts/i,
      /case-proof\/accounts/i
    ];

    const offenders = targetedFiles.flatMap((relativePath) => {
      const source = readRepoFile(relativePath);
      return implementationPatterns
        .filter((pattern) => pattern.test(source))
        .map((pattern) => `${relativePath} matched ${pattern}`);
    });

    expect(offenders).toEqual([]);
    expect(readRepoFile("sync-backend/src/app.ts")).toContain("PostgresCaseProofAccountStore");
    expect(readRepoFile("sync-backend/src/app.ts")).toContain("registerCaseProofAccountScopeRoutes");
    expect(readRepoFile("sync-backend/src/routes/caseProofAccountScopes.ts")).toContain(
      "/v1/caseproof/account-scopes"
    );
    expect(readRepoFile("sync-backend/src/routes/caseProofAccountScopes.ts")).not.toMatch(
      /caseproof\/accounts|case-proof\/accounts/iu
    );
  });
});
