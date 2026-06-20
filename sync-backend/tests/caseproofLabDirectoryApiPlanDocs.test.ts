import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDocPath = "docs/caseproof-lab-directory-api-plan.md";
const policyDocPath = "docs/caseproof-lab-directory-api-policy-contract.md";
const ownerReviewDocPath = "docs/caseproof-lab-directory-api-owner-review.md";
const exactApiApprovalPhrase = "Approved: implement the read-only internal CaseProof lab directory API routes.";
const exactMigrationApprovalPhrase =
  "Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.";
const exactStoreApprovalPhrase = "Approved: implement the read-only CaseProof Postgres lab directory store.";

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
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

describe("CaseProof lab directory API planning docs", () => {
  it("keeps the future API plan and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(policyDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents future internal read-only route candidates without implementation approval", () => {
    const source = readRepoFile(planDocPath);
    const routeSection = section(source, "## Future Route Candidates", /\n## Future Policy Adoption/u);

    expect(source).toContain("Status: route/API implementation plan and static guard only.");
    expect(routeSection).toContain("GET /v1/caseproof/lab-directory");
    expect(routeSection).toContain("GET /v1/caseproof/lab-directory/:entryId");
    expect(routeSection).toContain("internal, authenticated, read-only, and gated");
    expect(routeSection).toContain("not public/no-login routes");
    expect(routeSection).toContain("must not be used for lab exchange");
    expect(source).toContain("This plan does not implement those routes.");
  });

  it("requires future routes to adopt the pure API policy before store reads", () => {
    const source = readRepoFile(planDocPath);
    const policyDoc = readRepoFile(policyDocPath);
    const policySection = section(source, "## Future Policy Adoption", /\n## Future Response Shape/u);
    const requiredPhrases = [
      "adopt `evaluateCaseProofLabDirectoryApiPolicy` before any lab-directory store read",
      "server-derived flag state, authenticated actor state, active account scope, operation, and optional entry id",
      "must not accept `accountId`, `userId`, or active-account boundary values from query params, path params, request bodies, or web client arguments",
      "preserve disabled 404 before auth",
      "`allowed` does not authorize writes, lab exchange, public links, uploads/storage, AI/model calls, case packets, missing-info, routing decisions, or PHI access",
      "static guards must keep `labDirectoryApiPolicy` and `evaluateCaseProofLabDirectoryApiPolicy` out of app, route, service, web client, and UI runtime paths",
      "must update those guards in the same owner-approved commit"
    ];

    for (const phrase of requiredPhrases) {
      expect(policySection.includes(phrase), phrase).toBe(true);
    }
    expect(policyDoc).toContain("Future route implementation must use this policy or equivalent tests");
  });

  it("restricts the future response to minimized lab-directory DTO fields", () => {
    const source = readRepoFile(planDocPath);
    const responseSection = section(source, "## Future Response Shape", /\n## Required Future Runtime Behavior/u);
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
    const deniedFields = [
      "createdByAccountId",
      "owningAccountId",
      "linkedCaseProofAccountId",
      "raw DB rows",
      "case packets",
      "missing-info drafts",
      "routing decisions",
      "patient data",
      "case data",
      "attachments",
      "OCR",
      "AI output",
      "PHI"
    ];

    for (const field of allowedFields) {
      expect(responseSection).toContain(field);
    }
    for (const field of deniedFields) {
      expect(responseSection).toContain(field);
    }
    expect(responseSection).toContain("same minimized shape");
    expect(responseSection).toContain("If internal diagnostics later need account IDs");
    expect(responseSection).toContain("separate admin-only plan");
  });

  it("documents active-account runtime requirements and disabled flag boundary", () => {
    const source = readRepoFile(planDocPath);
    const behaviorSection = section(source, "## Required Future Runtime Behavior", /\n## Explicit Non-Goals/u);
    const requiredPhrases = [
      "require an authenticated actor",
      "require an active CaseProof account scope",
      "use the active account's `accountId` as `created_by_account_id`",
      "call only read-only lab-directory store methods",
      "list only entries for the active account",
      "fetch detail by `(activeAccountId, entryId)`, never by global entry ID",
      "return minimized DTOs only",
      "fail closed if no active account is selected",
      "remain behind implemented disabled flag scaffold `CASEPROOF_LAB_DIRECTORY_ENABLED=false`",
      "remain blocked in production preflight and PHI gates until explicitly approved",
      "`CASEPROOF_LAB_DIRECTORY_ENABLED` is implemented only as disabled config/preflight/PHI-gate scaffolding",
      "does not add routes"
    ];

    for (const phrase of requiredPhrases) {
      expect(behaviorSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents future non-goals, implementation tests, and approval phrases", () => {
    const combined = `${readRepoFile(planDocPath)}\n${readRepoFile(ownerReviewDocPath)}`;
    const requiredPhrases = [
      "create labs",
      "update labs",
      "delete labs",
      "invite labs",
      "verify labs",
      "send cases",
      "create packets",
      "expose account IDs",
      "perform account switching",
      "public or no-login links",
      "lab exchange",
      "404/disabled behavior when `CASEPROOF_LAB_DIRECTORY_ENABLED=false`",
      "unauthenticated requests are rejected",
      "active account scope is required",
      "no active account returns fail-closed behavior",
      "list uses active account ID only",
      "detail uses `(activeAccountId, entryId)` only",
      "foreign account entries are not returned",
      "response fields are exact and minimized",
      "linked account IDs are not exposed",
      "raw DB rows are not exposed",
      "POST, PUT, PATCH, and DELETE methods are absent",
      "production preflight and PHI gate require `CASEPROOF_LAB_DIRECTORY_ENABLED=false`",
      exactApiApprovalPhrase,
      exactMigrationApprovalPhrase,
      exactStoreApprovalPhrase
    ];

    for (const phrase of requiredPhrases) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
  });

  it("records the owner checklist as unapproved future work", () => {
    const source = readRepoFile(ownerReviewDocPath);
    const requiredPhrases = [
      "Status: owner-review checkpoint only.",
      "No approval is recorded in this document.",
      "[ ] Approve read-only internal lab directory API routes?",
      "[ ] Confirm no create/update/delete/invite/verify behavior?",
      "[ ] Confirm routes require active account scope?",
      "[ ] Confirm list uses active account ID as directory boundary?",
      "[ ] Confirm detail lookup is by activeAccountId + entryId, not global entry ID?",
      "[ ] Confirm response excludes account IDs and raw DB rows?",
      "[ ] Confirm no lab exchange or case packets?",
      "[ ] Confirm no production flag enablement?",
      "Approval by reference to this document",
      "Separate Blockers"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("proves the future lab-directory API route, web client, and runtime wiring do not exist yet", () => {
    const routeAndAppFiles = [
      ...sourceFilesUnder("sync-backend/src/routes"),
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts"
    ].filter((relativePath) => existsSync(pathFor(relativePath)));
    const webRuntimeFiles = sourceFilesUnder("web/src").filter((relativePath) => !relativePath.startsWith("web/src/test/"));
    const backendRuntimeFiles = sourceFilesUnder("sync-backend/src");
    const backendIntegrationFiles = Array.from(
      new Set(routeAndAppFiles.concat(sourceFilesUnder("sync-backend/src/services")))
    );
    const routeMatches = routeAndAppFiles.filter((relativePath) =>
      /\/v1\/caseproof\/lab-directory|caseproof\/lab-directory|caseProofLabDirectoryApi|registerCaseProofLabDirectory/iu.test(
        readRepoFile(relativePath)
      )
    );
    const policyRuntimeMatches = backendIntegrationFiles.filter((relativePath) =>
      /labDirectoryApiPolicy|evaluateCaseProofLabDirectoryApiPolicy/u.test(readRepoFile(relativePath))
    );
    const webClientMatches = webRuntimeFiles.filter((relativePath) =>
      /\/v1\/caseproof\/lab-directory|listCaseProofLabDirectory|getCaseProofLabDirectory/iu.test(readRepoFile(relativePath))
    );
    const flagMatches = backendRuntimeFiles
      .concat(webRuntimeFiles)
      .filter((relativePath) => /CASEPROOF_LAB_DIRECTORY_ENABLED/u.test(readRepoFile(relativePath)));
    const methodMatches = routeAndAppFiles.filter((relativePath) =>
      /\bapp\.(?:post|put|patch|delete)\s*\(\s*["']\/v1\/caseproof\/lab-directory/iu.test(readRepoFile(relativePath))
    );

    expect(routeMatches).toEqual([]);
    expect(policyRuntimeMatches).toEqual([]);
    expect(webClientMatches).toEqual([]);
    expect(flagMatches).toEqual(["sync-backend/src/config.ts"]);
    expect(methodMatches).toEqual([]);
    expect(readRepoFile("web/src/routes/routes.ts")).not.toMatch(/caseproof.*lab|lab-directory/iu);
    expect(readRepoFile("sync-backend/src/config.ts")).not.toMatch(/\/v1\/caseproof\/lab-directory|registerCaseProofLabDirectory/u);
  });
});
