import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDocPath = "docs/caseproof-active-account-selection-plan.md";
const ownerReviewDocPath = "docs/caseproof-active-account-selection-owner-review.md";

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

function runtimeBoundaryFiles(): string[] {
  return Array.from(
    new Set(
      existingFiles(["web/src/App.tsx", "web/src/api/client.ts", "web/src/routes/routes.ts", "sync-backend/src/app.ts"])
        .concat(sourceFilesUnder("web/src/pages"))
        .concat(sourceFilesUnder("web/src/components"))
        .concat(sourceFilesUnder("sync-backend/src/routes"))
    )
  );
}

function matchingFileTokens(files: string[], patterns: StaticPattern[]): string[] {
  return Array.from(new Set(files)).flatMap((file) => {
    const source = readRepoFile(file);
    return patterns
      .filter(({ pattern }) => pattern.test(source))
      .map(({ label }) => `${file} matched ${label}`);
  });
}

describe("CaseProof active-account selection planning docs", () => {
  it("keeps the active-account selection plan and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents planning-only scope and the difference between preview and real switching", () => {
    const source = readRepoFile(planDocPath);
    const comparisonSection = section(source, "## Preview Selection Versus Real Switching", /\n## /u);
    const requiredPhrases = [
      "Status: planning and static guards plus Slice 32 pure web helper only.",
      "This plan documents the future contract and the static guards that must stay in place until a separate owner-approved implementation slice begins.",
      "Preview selection:",
      "Settings-only",
      "in-memory only",
      "no app-wide effect",
      "no authorization effect",
      "no case filtering",
      "Real active-account selection:",
      "future app-wide account boundary",
      "will eventually affect case visibility and write scope",
      "must be treated as authorization-sensitive",
      "The current preview selector remains read-only and local to Settings."
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase) || comparisonSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents the exact minimal active-account shape and excludes display, payload, and PHI fields", () => {
    const source = readRepoFile(planDocPath);
    const shapeSection = section(source, "## Future Minimal Active-Account Shape", /\n## /u);
    const requiredFields = ["accountId", "accountKind", "userId", "membershipRole"];
    const accountKinds = ["va_clinic", "doctor_office", "dental_lab", "demo", "platform_admin"];
    const membershipRoles = ["owner", "admin", "operator", "viewer"];

    for (const field of requiredFields) {
      expect(shapeSection).toContain(field);
    }
    for (const accountKind of accountKinds) {
      expect(shapeSection).toContain(accountKind);
    }
    for (const role of membershipRoles) {
      expect(shapeSection).toContain(role);
    }
    expect(shapeSection).toContain("No display name.");
    expect(shapeSection).toContain("No patient data.");
    expect(shapeSection).toContain("No case data.");
    expect(shapeSection).toContain("No lab data.");
    expect(shapeSection).toContain("No PHI or payload fields.");
    expect(shapeSection).not.toMatch(/\b(?:displayName|display_name|patientId|caseId|labId|casePacketId|rawRow)\b/u);
  });

  it("documents future selection rules, storage limits, and runtime gate ladder", () => {
    const source = readRepoFile(planDocPath);
    const selectionSection = section(source, "## Future Selection Rules", /\n## /u);
    const storageSection = section(source, "## Future Storage Decision", /\n## /u);
    const ladderSection = section(source, "## Runtime Gate Ladder", /\n## /u);
    const requiredSelectionPhrases = [
      "select by `accountId` only",
      "use the existing account-scope selection contract",
      "never select by display name",
      "never auto-select the first account",
      "fail closed on duplicate account IDs",
      "fail closed on invalid scopes",
      "preserve Tina's VA account as `va_clinic`",
      "not authorize case access by itself",
      "not expose PHI or case/lab/packet data"
    ];
    const requiredStoragePhrases = [
      "No active-account persistence is approved yet.",
      "Option A: in-memory only",
      "Option B: session-only, cleared on browser close",
      "Option C: server-side preference",
      "starting with in-memory only",
      "Do not use localStorage or URL query params for active account selection in the first implementation.",
      "Session storage is also not approved by this planning slice."
    ];
    const requiredLadderPhrases = [
      "Pure web active-account state helper.",
      "Web tests for in-memory selection only.",
      "Settings-only selector UI.",
      "No case filtering yet.",
      "Explicit active-account banner.",
      "Backend account-scoped read contract.",
      "Account-scoped case query plan.",
      "Account-scoped authorization tests.",
      "Limited synthetic pilot.",
      "Production/PHI gate review."
    ];

    for (const phrase of requiredSelectionPhrases) {
      expect(selectionSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of requiredStoragePhrases) {
      expect(storageSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of requiredLadderPhrases) {
      expect(ladderSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents the Slice 32 helper as pure, in-memory, non-authorizing, and unwired", () => {
    const plan = readRepoFile(planDocPath);
    const ownerReview = readRepoFile(ownerReviewDocPath);
    const helperSection = section(plan, "## Slice 32 Non-Authorizing Web State Helper", /\n## /u);
    const requiredHelperPhrases = [
      "pure TypeScript helper",
      "is in-memory only",
      "reuses the existing account-scope selection helper",
      "selects by `accountId` only",
      "never auto-selects the first account",
      "fails closed on missing, unknown, duplicate, or invalid scopes",
      "frozen exact-field selected-scope copies",
      "only `accountId`, `accountKind`, `userId`, and `membershipRole`",
      "supports explicit safe clear states",
      "does not include display name, patient, case, lab, packet, routing, attachment, OCR, AI, raw-row, PHI, payload, or database-row fields",
      "The helper remains unwired.",
      "not imported by `App`, Settings, routes, the API client, backend route files",
      "does not read or write localStorage, sessionStorage, URL/query state, route state, browser history, backend storage, cookies, auth/session state, or production flags",
      "not account switching, not authorization, not case filtering, not backend request scoping, not UI"
    ];
    const requiredOwnerPhrases = [
      "Slice 32 adds an unwired, in-memory, non-authorizing web helper.",
      "It is not a runtime switcher.",
      "App-level active-account state",
      "routeable selected-account state",
      "Settings switcher UI",
      "account-scoped case filtering",
      "backend account-scoped requests",
      "authorization decisions",
      "persistence, storage, URL/query state, or browser history state",
      "backend changes, writes, production flags, or PHI behavior"
    ];

    for (const phrase of requiredHelperPhrases) {
      expect(helperSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of requiredOwnerPhrases) {
      expect(ownerReview.includes(phrase), phrase).toBe(true);
    }
  });

  it("lists required future tests and hard non-goals", () => {
    const source = readRepoFile(planDocPath);
    const testsSection = section(source, "## Required Future Tests", /\n## /u);
    const nonGoalsSection = section(source, "## Explicit Non-Goals", /\n## /u);
    const requiredTests = [
      "no default first-account selection",
      "valid account ID selection works",
      "invalid account ID fails closed",
      "duplicate account ID fails closed",
      "VA account remains `va_clinic`",
      "display name is not used",
      "no localStorage/sessionStorage/URL persistence",
      "no case filtering from selected account until a separate case-scope slice",
      "no backend request adds account ID until explicitly planned",
      "selected account object has exact four fields",
      "no PHI/payload fields",
      "switching clears safely on logout/session expiration",
      "disabled backend endpoint leaves no active account selected"
    ];
    const hardBoundaries = [
      "active-account runtime state",
      "account switcher behavior",
      "account-scoped case filtering",
      "account-scoped backend requests",
      "account-scoped authorization",
      "persisted selected account",
      "localStorage/sessionStorage selected account",
      "URL/query selected account",
      "route-state selected account",
      "backend changes",
      "new routes",
      "auth changes",
      "writes",
      "seeds",
      "production flag enablement",
      "public/no-login links",
      "lab exchange",
      "case packet access",
      "lab directory access",
      "uploads/storage",
      "AI/model calls",
      "migrations",
      "PHI behavior"
    ];

    for (const phrase of requiredTests) {
      expect(testsSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of hardBoundaries) {
      expect(nonGoalsSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("records owner-review safety language without approving implementation", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "Status: planning safety record plus Slice 32 pure helper record only.",
      "No owner approval is recorded here",
      "Actual account-switching implementation is authorization-sensitive",
      "Slice 32 is helper-only and does not approve UI.",
      "Any future UI slice requires separate explicit owner approval and must remain non-authorizing and in-memory only.",
      "Any slice that makes active account affect authorization, case visibility, case filtering, backend requests, routes, writes, storage, production flags, or PHI behavior requires a separate explicit owner approval.",
      "This owner-review record does not approve implementation.",
      "[ ] Confirm any future UI implementation has separate exact approval and remains non-authorizing and in-memory only?",
      "[ ] Confirm no account-scoped case filtering?",
      "[ ] Confirm no backend account-scoped requests?",
      "[ ] Confirm no account-scoped authorization?",
      "[ ] Confirm Tina's VA account remains `va_clinic`"
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("keeps likely runtime files free of real active-account switching implementation", () => {
    const offenders = matchingFileTokens(runtimeBoundaryFiles(), [
      { label: "activeAccount token", pattern: /\bactiveAccount\b/u },
      { label: "setActiveAccount token", pattern: /\bsetActiveAccount\b/u },
      { label: "switchAccount token", pattern: /\bswitchAccount\b/u },
      { label: "accountSwitcher token", pattern: /\baccountSwitcher\b/u },
      { label: "selected account persisted token", pattern: /\bselectedAccount(?:Id)?Persisted\b/u },
      {
        label: "localStorage account selection",
        pattern: /localStorage[\s\S]{0,180}(?:caseproof|accountScopes?|activeAccount|selectedAccount|accountChoice|accountId)/iu
      },
      {
        label: "sessionStorage account selection",
        pattern: /sessionStorage[\s\S]{0,180}(?:caseproof|accountScopes?|activeAccount|selectedAccount|accountChoice|accountId)/iu
      },
      {
        label: "URL account selection",
        pattern: /(?:URLSearchParams|searchParams|location\.search)[\s\S]{0,220}(?:caseproof|accountScopes?|accountId|activeAccount|selectedAccount|accountChoice)/iu
      },
      {
        label: "route-state account selection",
        pattern: /(?:route\.state|history\.state)[\s\S]{0,220}(?:caseproof|accountScopes?|accountId|activeAccount|selectedAccount|accountChoice)/iu
      },
      {
        label: "case accountId query parameter",
        pattern: /\/v1\/(?:cdl-cases|sync\/cdl-cases)[^"'`\s]*\?[^"'`\s]*(?:accountId|activeAccount|selectedAccount)/iu
      }
    ]);

    expect(offenders).toEqual([]);
  });

  it("keeps this planning guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofActiveAccountSelectionPlanDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
