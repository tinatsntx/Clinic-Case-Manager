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

describe("CaseProof web account-scope display boundary", () => {
  it("keeps the web account-scope display planning and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents an approved read-only display that is not account switching", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "Status: approved implementation complete.",
      "Status: approved implementation recorded.",
      "This display is not account switching; it is a read-only view of backend-returned account scopes.",
      "no active-account state or persistence",
      "Settings -> CaseProof account scopes",
      "The client does not accept `userId`, `accountId`, account-kind, role, or display-name parameters.",
      "must rely on the backend-authenticated actor only",
      "Slice 26: implement the read-only web CaseProof account-scope display",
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

  it("documents Slice 30 preview hardening as proof-only and side-effect-free", () => {
    const source = readRepoFile(planDocPath);
    const hardeningSection = section(source, "## Slice 30 Preview Boundary Hardening", /\n## /u);
    const requiredPhrases = [
      "Slice 30 adds test and documentation hardening only.",
      "does not change the runtime display, backend endpoint, account-scope client, auth behavior, or persistence behavior",
      "selecting a preview radio does not call account-scope, case, patient, task, doctor-contact, pending-review, operational-asset, audit, export, or AI APIs",
      "selecting a preview radio does not write or remove local/session storage account choices",
      "selecting a preview radio does not change URL, browser history state, routes, auth/session, case filtering, or app-wide behavior",
      "polluted or duplicate scope inputs remain visually fail-closed",
      "selected preview remains gated by a successful selection result",
      "static guards continue to block active-account naming, account switching controls, storage-backed account choice, URL or route-state account selection, backend route changes, case/lab/packet visibility coupling, and PHI/payload fields"
    ];

    for (const phrase of requiredPhrases) {
      expect(hardeningSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("records the owner checklist for the approved web implementation", () => {
    const source = readRepoFile(ownerReviewDocPath);
    const requiredPhrases = [
      "- [x] Approve adding a read-only web account-scope display?",
      "- [x] Confirm this is not account switching?",
      "- [x] Confirm no active-account state or persistence?",
      "- [x] Confirm no case/lab/packet/PHI data?",
      "- [x] Confirm no writes or account creation?",
      "- [x] Confirm no production flag enablement?",
      "- [x] Confirm Tina's VA account separation remains the top invariant?",
      "Implementation approval is recorded for the narrow Slice 26 display only."
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("keeps the web API client method read-only, parameter-free, and path-exact", () => {
    const source = readRepoFile("web/src/api/client.ts");
    const start = source.indexOf("listCaseProofAccountScopes: async");
    expect(start).toBeGreaterThanOrEqual(0);
    const end = source.indexOf("listCaseProofLabDirectoryEntries: async", start);
    expect(end).toBeGreaterThan(start);
    const methodSource = source.slice(start, end);

    expect(methodSource).toContain('requestOptional<{ scopes: CaseProofAccountScope[] }>("/v1/caseproof/account-scopes")');
    expect(methodSource).not.toContain("/v1/case-proof/account-scopes");
    expect(methodSource).not.toMatch(/\?/u);
    expect(methodSource).not.toMatch(/\b(?:userId|accountId|displayName|activeAccount|selectedAccount|accountChoice)\b/u);
    expect(methodSource).not.toMatch(/\b(?:POST|PUT|PATCH|DELETE)\b/u);
    expect(matchingFileTokens(webClientFiles(), [
      { label: "/v1/caseproof/account-scopes", pattern: /\/v1\/caseproof\/account-scopes/iu },
      { label: "listCaseProofAccountScopes", pattern: /\blistCaseProofAccountScopes\b/u }
    ])).toEqual([
      "web/src/api/client.ts matched /v1/caseproof/account-scopes",
      "web/src/api/client.ts matched listCaseProofAccountScopes"
    ]);
  });

  it("keeps the web display limited to App state, Settings, and the CaseProof module", () => {
    const matches = matchingFileTokens(webSurfaceFiles(), [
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
    const files = Array.from(new Set(matches.map((entry) => entry.split(" matched ")[0]))).sort();

    expect(files).toEqual([
      "web/src/App.tsx",
      "web/src/components/CaseProofTesterShell.tsx",
      "web/src/components/Shell.tsx",
      "web/src/pages/CaseDetailPage.tsx",
      "web/src/pages/CaseProofPage.tsx",
      "web/src/pages/CaseProofTesterLoginPage.tsx",
      "web/src/pages/DashboardPage.tsx",
      "web/src/pages/LoginPage.tsx",
      "web/src/pages/PublicPolicyPage.tsx",
      "web/src/pages/SettingsPage.tsx",
      "web/src/pages/caseproof/CaseProofHomePage.tsx",
      "web/src/pages/caseproof/CaseProofModuleNavigation.tsx",
      "web/src/pages/caseproof/CaseProofModulePage.tsx",
      "web/src/pages/caseproof/CaseProofReferencePage.tsx",
      "web/src/pages/caseproof/CaseProofStateCard.tsx",
      "web/src/pages/caseproof/CaseProofSyntheticVisionDemo.test.tsx",
      "web/src/pages/caseproof/CaseProofSyntheticVisionDemo.tsx",
      "web/src/pages/caseproof/CaseProofSyntheticVisionTypes.ts",
      "web/src/pages/caseproof/CaseProofTrialHome.tsx",
      "web/src/pages/caseproof/CaseProofTrialPage.tsx",
      "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx",
      "web/src/pages/caseproof/CaseProofTypes.ts",
      "web/src/routes/routes.ts"
    ]);
    expect(readRepoFile("web/src/routes/routes.ts")).toContain(
      '| { name: "caseproof"; view?: "home" | "internal-test" | "trial" | "reference" }'
    );
    expect(readRepoFile("web/src/routes/routes.ts")).not.toMatch(/account-scopes|accountScopes/u);
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).toContain('ariaLabel="Open CaseProof module"');
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).toContain('badge="Packet check"');
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Open CaseProof readiness");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toMatch(/\b(?:accountScopes?|CaseProofAccountScope|activeAccount|selectedAccount|accountSwitcher|switchAccount|accountChoice)\b/u);
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toMatch(/\bCaseProof\b|caseproof|case-proof/u);
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('aria-label="CaseProof account scopes"');
    expect(readRepoFile("web/src/pages/caseproof/CaseProofTrialWorkbench.tsx")).toContain('aria-label="CaseProof readiness status"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toMatch(/\b(?:activeAccount|selectedAccount|accountSwitcher|switchAccount|accountChoice)\b/u);
    expect(readRepoFile("web/src/pages/caseproof/CaseProofTrialWorkbench.tsx")).not.toMatch(/\b(?:activeAccount|selectedAccount|accountSwitcher|switchAccount|accountChoice)\b/u);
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
        pattern: /(?:route\.state|history\.state)[\s\S]{0,200}(?:caseproof|accountScopes?|accountId|activeAccount|selectedAccount|accountChoice)/iu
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
