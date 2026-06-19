import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDocPath = "docs/caseproof-web-account-scope-display-plan.md";
const ownerReviewDocPath = "docs/caseproof-web-account-scope-display-owner-review.md";
const exactApprovalPhrase = "Approved: implement the read-only web CaseProof account-scope display.";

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

function webClientFiles(): string[] {
  return existingFiles(["web/src/api/client.ts"]);
}

function webSurfaceFiles(): string[] {
  return Array.from(
    new Set(
      existingFiles(["web/src/App.tsx", "web/src/routes/routes.ts"])
        .concat(sourceFilesUnder("web/src/pages"))
        .concat(sourceFilesUnder("web/src/components"))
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

describe("CaseProof web account-scope display planning docs", () => {
  it("keeps the web account-scope display planning and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents a future read-only display that is not account switching", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "Status: owner-review planning only.",
      "future read-only web display",
      "This future display is not account switching; it is a read-only view of backend-returned account scopes.",
      "no active-account state or persistence",
      "The web client method is not implemented in this slice.",
      "must rely on the backend-authenticated actor only",
      "Implementation must not start until Tina provides this exact phrase",
      exactApprovalPhrase
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("restricts the planned display fields and blocks display, payload, and PHI data", () => {
    const source = readRepoFile(planDocPath);
    const allowedFieldsSection = section(source, "It may show only:", /\nIt must not show or infer:/u);
    const deniedFieldsSection = section(source, "It must not show or infer:", /\nThe display must/u);
    const allowedFields = ["accountId", "accountKind", "userId", "membershipRole"];
    const deniedTokens = [
      "displayName",
      "patient data",
      "case data",
      "lab data",
      "case packets",
      "missing-info drafts",
      "routing decisions",
      "attachments",
      "OCR",
      "AI results",
      "raw DB rows"
    ];

    for (const field of allowedFields) {
      expect(allowedFieldsSection).toContain(field);
    }
    expect(allowedFieldsSection).not.toMatch(/displayName|patient|case data|lab data|packet|attachment|OCR|AI|PHI/u);
    for (const token of deniedTokens) {
      expect(deniedFieldsSection.includes(token), token).toBe(true);
    }
    expect(source).toContain("no case, lab, packet, attachment, OCR, AI, raw-row, or PHI data is rendered");
    expect(source).toContain("Tina's VA account scope must remain separate");
  });

  it("records the owner checklist before any future web implementation", () => {
    const source = readRepoFile(ownerReviewDocPath);
    const requiredPhrases = [
      "- [ ] Approve adding a read-only web account-scope display?",
      "- [ ] Confirm this is not account switching?",
      "- [ ] Confirm no active-account state or persistence?",
      "- [ ] Confirm no case/lab/packet/PHI data?",
      "- [ ] Confirm no writes or account creation?",
      "- [ ] Confirm no production flag enablement?",
      "- [ ] Confirm Tina's VA account separation remains the top invariant?",
      "No implementation approval is recorded yet for the future web display."
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("keeps web API client source free of account-scope client methods", () => {
    const offenders = matchingFileTokens(webClientFiles(), [
      { label: "/v1/caseproof/account-scopes", pattern: /\/v1\/caseproof\/account-scopes/iu },
      { label: "/v1/case-proof/account-scopes", pattern: /\/v1\/case-proof\/account-scopes/iu },
      { label: "listCaseProofAccountScopes", pattern: /\blistCaseProofAccountScopes\b/u },
      { label: "caseProofAccountScopes", pattern: /\bcaseProofAccountScopes\b/u },
      { label: "CaseProofAccountScope", pattern: /\bCaseProofAccountScopes?\b/u },
      { label: "account-scopes", pattern: /account-scopes/iu },
      { label: "accountScopes", pattern: /accountScopes/u }
    ]);

    expect(offenders).toEqual([]);
  });

  it("keeps web routes, pages, and components free of account-scope UI", () => {
    const offenders = matchingFileTokens(webSurfaceFiles(), [
      { label: "CaseProof UI token", pattern: /\bCaseProof\b/u },
      { label: "caseproof route token", pattern: /caseproof|case-proof/iu },
      { label: "account-scopes route token", pattern: /account-scopes/iu },
      { label: "accountScope state token", pattern: /\baccountScopes?\b/u },
      { label: "CaseProofAccountScope symbol", pattern: /\bCaseProofAccountScopes?\b/u },
      { label: "active account token", pattern: /\bactiveAccount\b/u },
      { label: "selected account token", pattern: /\bselectedAccount\b/u },
      { label: "account switcher token", pattern: /\baccountSwitcher\b/u },
      { label: "switch account token", pattern: /\bswitchAccount\b/u },
      { label: "account choice token", pattern: /\baccountChoice\b/u }
    ]);

    expect(offenders).toEqual([]);
  });

  it("keeps web source free of local or session account-scope persistence", () => {
    const offenders = matchingFileTokens(webSurfaceFiles().concat(webClientFiles()), [
      {
        label: "localStorage account-scope persistence",
        pattern: /localStorage[\s\S]{0,160}(?:caseproof|accountScopes?|activeAccount|selectedAccount|accountChoice)/iu
      },
      {
        label: "sessionStorage account-scope persistence",
        pattern: /sessionStorage[\s\S]{0,160}(?:caseproof|accountScopes?|activeAccount|selectedAccount|accountChoice)/iu
      },
      {
        label: "account-scope persisted storage token",
        pattern: /(?:caseproof|accountScopes?|activeAccount|selectedAccount|accountChoice)[\s\S]{0,160}(?:localStorage|sessionStorage)/iu
      },
      {
        label: "URL parameter account-scope selection",
        pattern: /(?:URLSearchParams|searchParams|location\.search)[\s\S]{0,200}(?:caseproof|accountScopes?|accountId|activeAccount|selectedAccount|accountChoice)/iu
      },
      {
        label: "route-state account-scope selection",
        pattern: /(?:setRoute|AppRoute|route\.state|history\.state)[\s\S]{0,200}(?:caseproof|accountScopes?|accountId|activeAccount|selectedAccount|accountChoice)/iu
      }
    ]);

    expect(offenders).toEqual([]);
  });

  it("keeps this planning guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofWebAccountScopeDisplayPlanDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
