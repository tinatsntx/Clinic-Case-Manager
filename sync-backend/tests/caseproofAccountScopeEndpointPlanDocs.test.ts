import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDocPath = "docs/caseproof-account-scope-endpoint-plan.md";
const ownerReviewDocPath = "docs/caseproof-account-scope-endpoint-owner-review.md";
const exactApprovalPhrase = "Approved: implement the read-only internal CaseProof account-scope endpoint.";

type StaticPattern = {
  label: string;
  pattern: RegExp;
};

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts"]): string[] {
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

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(pathFor(relativePath)));
}

function section(source: string, heading: string, nextHeadingPattern: RegExp): string {
  const start = source.indexOf(heading);
  expect(start, `${heading} should exist`).toBeGreaterThanOrEqual(0);
  const afterStart = source.slice(start + heading.length);
  const nextHeading = afterStart.search(nextHeadingPattern);
  return nextHeading === -1 ? afterStart : afterStart.slice(0, nextHeading);
}

function runtimeEndpointBoundaryFiles(): string[] {
  return existingFiles(["sync-backend/src/app.ts", "sync-backend/src/server.ts"])
    .concat(sourceFilesUnder("sync-backend/src/routes"))
    .concat(existingFiles(["web/src/App.tsx", "web/src/api/client.ts", "web/src/config.ts", "web/src/routes/routes.ts"]))
    .concat(sourceFilesUnder("web/src/api", [".ts", ".tsx"]));
}

function matchingFileTokens(files: string[], patterns: StaticPattern[]): string[] {
  return Array.from(new Set(files)).flatMap((file) => {
    const source = readRepoFile(file);
    return patterns
      .filter(({ pattern }) => pattern.test(source))
      .map(({ label }) => `${file} matched ${label}`);
  });
}

describe("CaseProof account-scope endpoint planning docs", () => {
  it("keeps the account-scope endpoint plan and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents the approved internal route implementation", () => {
    const source = readRepoFile(planDocPath);
    const shapeSection = section(source, "## Implemented Endpoint Shape", /\n## Required Runtime Behavior/u);

    expect(source).toContain("Status: approved and implemented as a disabled-by-default read-only internal endpoint.");
    expect(source).toContain("GET /v1/caseproof/account-scopes");
    expect(source).toContain("This slice adds exactly one backend endpoint");
    expect(shapeSection).toContain("GET /v1/caseproof/account-scopes");
    expect(shapeSection).toContain("The response contains only minimized account-scope fields");
  });

  it("restricts the future response to minimized account-scope fields", () => {
    const source = readRepoFile(planDocPath);
    const purposeSection = section(source, "## Endpoint Purpose", /\n## Implemented Endpoint Shape/u);
    const shapeSection = section(source, "## Implemented Endpoint Shape", /\n## Required Runtime Behavior/u);
    const allowedFields = ["accountId", "accountKind", "userId", "membershipRole"];

    for (const field of allowedFields) {
      expect(purposeSection).toContain(field);
      expect(shapeSection).toContain(field);
    }
    expect(shapeSection).toMatch(/only minimized account-scope fields/u);
    expect(source).toContain("Account ID is the boundary.");
    expect(source).toContain("Display name is never identity.");
    expect(shapeSection).not.toMatch(/\b(?:displayName|display_name|patientId|caseId|labDirectory|casePacket|rawRow)\b/u);
  });

  it("documents required read-only behavior and disabled-flag gates", () => {
    const source = readRepoFile(planDocPath);
    const behaviorSection = section(source, "## Required Runtime Behavior", /\n## Explicit Non-Goals/u);
    const requiredPhrases = [
      "require an authenticated actor",
      "use the existing actor/user ID",
      "call only read-only account store methods",
      "return only active non-deleted account memberships",
      "fail closed on duplicate or ambiguous memberships",
      "preserve VA, doctor-office, dental-lab, demo, and platform-admin separation",
      "never infer identity or permission from display name",
      "remain behind `CASEPROOF_ACCOUNTS_ENABLED`",
      "remain blocked in production preflight and PHI gates until a separate owner-approved production window exists"
    ];

    for (const phrase of requiredPhrases) {
      expect(behaviorSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents explicit non-goals for writes, UI, PHI, lab routing, packets, attachments, and AI", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "additional runtime routes beyond `GET /v1/caseproof/account-scopes`",
      "route registration beyond this disabled internal endpoint",
      "endpoint handlers beyond this read-only scope list",
      "auth integration changes beyond the existing actor gate",
      "UI or account switching UI",
      "account writes, creates, updates, deletes, or seeds",
      "lab directory exposure",
      "lab routing",
      "case packet exposure",
      "PHI",
      "photos, attachments",
      "AI/model calls",
      "production flag enablement",
      "additional SQL migrations",
      "production PHI"
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("lists the implementation tests and owner approval phrase", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "404 or disabled behavior when `CASEPROOF_ACCOUNTS_ENABLED=false`",
      "unauthenticated requests are rejected",
      "responses return only scopes for the actor user ID",
      "deleted accounts are excluded",
      "deleted memberships are excluded",
      "inactive accounts are excluded",
      "account-kind mismatches are excluded",
      "synthetic mismatches are excluded",
      "duplicate or ambiguous memberships fail closed",
      "a user with VA, doctor-office, and dental-lab memberships receives separate scopes",
      "no display names are returned",
      "no PHI or payload fields are returned",
      "no writes occur",
      "production preflight and PHI gates still require the flag to remain false until an owner window exists",
      exactApprovalPhrase
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("records the owner checklist after endpoint approval", () => {
    const source = readRepoFile(ownerReviewDocPath);
    const requiredPhrases = [
      "[x] Approve implementing a read-only internal account-scope endpoint?",
      "[x] Confirm endpoint returns only `accountId`, `accountKind`, `userId`, and `membershipRole`?",
      "[x] Confirm no account switching UI in the implementation slice?",
      "[x] Confirm no writes, creates, updates, deletes, or seeds?",
      "[x] Confirm no lab directory, case packet, PHI, attachment, AI, or routing data?",
      "[x] Confirm `CASEPROOF_ACCOUNTS_ENABLED` stays false in production/PHI gates?",
      "[x] Confirm Tina's VA account separation remains the top invariant?",
      "Tina provided this exact phrase before implementation"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("confirms the approved runtime account-scope endpoint is exposed only through backend route and read-only web handoff", () => {
    const matches = matchingFileTokens(runtimeEndpointBoundaryFiles(), [
      { label: "/v1/caseproof/account-scopes", pattern: /\/v1\/caseproof\/account-scopes/iu },
      { label: "/v1/case-proof/account-scopes", pattern: /\/v1\/case-proof\/account-scopes/iu },
      { label: "account-scope route token", pattern: /account[-_]scopes?/iu },
      { label: "CaseProofAccountScope symbol", pattern: /CaseProofAccountScopes?|caseProofAccountScopes?/u }
    ]);

    expect(matches).toContain(
      "sync-backend/src/routes/caseProofAccountScopes.ts matched /v1/caseproof/account-scopes"
    );
    expect(matches.filter((entry) => entry.includes("/v1/case-proof/account-scopes"))).toEqual([]);
    expect(
      matches
        .filter((entry) => entry.includes("/v1/caseproof/account-scopes"))
        .map((entry) => entry.split(" matched ")[0])
        .sort()
    ).toEqual(["sync-backend/src/routes/caseProofAccountScopes.ts", "web/src/api/client.ts"]);
    expect(
      Array.from(new Set(matches.filter((entry) => entry.startsWith("web/")).map((entry) => entry.split(" matched ")[0]))).sort()
    ).toEqual(["web/src/App.tsx", "web/src/api/client.ts"]);
    expect(readRepoFile("web/src/routes/routes.ts")).toContain(
      '| { name: "caseproof"; view?: "home" | "internal-test" | "trial" | "reference" }'
    );
    expect(readRepoFile("web/src/routes/routes.ts")).not.toMatch(/account-scopes|accountScopes/u);
  });

  it("keeps this planning guard static and side-effect-free", () => {
    const testSource = readRepoFile("sync-backend/tests/caseproofAccountScopeEndpointPlanDocs.test.ts");

    expect(testSource).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(testSource).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
