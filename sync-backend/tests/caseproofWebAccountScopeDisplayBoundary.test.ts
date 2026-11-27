import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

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

function webRuntimeFiles(): string[] {
  return sourceFilesUnder("web/src").filter((relativePath) => !relativePath.startsWith("web/src/test/"));
}

function webRuntimeFilesExcept(allowedFiles: string[]): string[] {
  return webRuntimeFiles().filter((relativePath) => !allowedFiles.includes(relativePath));
}

function matchingFileTokens(files: string[], patterns: StaticPattern[]): string[] {
  return Array.from(new Set(files)).flatMap((file) => {
    const source = readRepoFile(file);
    return patterns
      .filter(({ pattern }) => pattern.test(source))
      .map(({ label }) => `${file} matched ${label}`);
  });
}

function settingsAccountScopeSection(): string {
  const source = readRepoFile("web/src/pages/SettingsPage.tsx");
  const start = source.indexOf("{caseProofAccountScopes !== null ? (");
  expect(start).toBeGreaterThanOrEqual(0);
  const end = source.indexOf(
    '<section className="content-band" aria-label="CaseProof lab directory" id="caseproof-lab-directory">',
    start
  );
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

function clientAccountScopeMethod(): string {
  const source = readRepoFile("web/src/api/client.ts");
  const start = source.indexOf("listCaseProofAccountScopes: async");
  expect(start).toBeGreaterThanOrEqual(0);
  const end = source.indexOf("listCaseProofLabDirectoryEntries: async", start);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("CaseProof web account-scope display hardening boundary", () => {
  it("keeps the CaseProof account-scope type limited to the four minimized fields", () => {
    const source = readRepoFile("web/src/types.ts");
    const start = source.indexOf("export interface CaseProofAccountScope");
    expect(start).toBeGreaterThanOrEqual(0);
    const end = source.indexOf("\nexport interface CaseProofRuntimePosture", start);
    expect(end).toBeGreaterThan(start);
    const typeSource = source.slice(start, end);

    expect(Array.from(typeSource.matchAll(/\n\s+(\w+):\s*string;/gu)).map((match) => match[1])).toEqual([
      "accountId",
      "accountKind",
      "userId",
      "membershipRole"
    ]);
    expect(typeSource).not.toMatch(
      /\b(?:displayName|synthetic|environment|status|deletedAt|patient|caseData|labData|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput|rawDbRow|phi)\b/iu
    );
  });

  it("keeps the Settings display preview-only and field-exact", () => {
    const section = settingsAccountScopeSection();

    expect(section).toContain('aria-label="CaseProof account scopes"');
    expect(section).toContain("No CaseProof account scopes returned.");
    expect(section).toContain("Preview only - this does not switch accounts or change case access.");
    expect(section).toContain('type="radio"');
    expect(section).toContain('name="caseproof-account-scope-preview"');
    expect(section).toContain("setSelectedPreviewAccountId(scope.accountId)");
    expect(section).toContain("checked={selectedPreviewScopeId === scope.accountId}");
    expect(section).toContain('accountScopePreview.status === "selected"');
    expect(section).toContain('aria-label="Selected CaseProof account scope preview"');
    expect(section).toContain("No CaseProof account scope preview selected.");
    expect(section).toContain("<th>Account ID</th>");
    expect(section).toContain("<th>Kind</th>");
    expect(section).toContain("<th>User ID</th>");
    expect(section).toContain("<th>Role</th>");
    expect(Array.from(new Set(Array.from(section.matchAll(/scope\.(\w+)/gu)).map((match) => match[1]))).sort()).toEqual([
      "accountId",
      "accountKind",
      "membershipRole",
      "userId"
    ]);
    expect(section).not.toMatch(/<(?:button|select|a)\b|href=|onClick=|type="hidden"|role="button"/iu);
    expect(section).not.toMatch(/\b(?:activeAccount|switchAccount|setActiveAccount|selectedAccount)\b/u);
    expect(section).not.toMatch(/\b(?:apiClient|listCases|listPatients|setRoute|localStorage|sessionStorage|URLSearchParams|location\.search)\b/u);
    expect(section).not.toMatch(
      /\b(?:displayName|synthetic|environment|deletedAt|patient|caseData|labData|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput|rawDbRow|phi)\b/iu
    );
    expect(section).not.toMatch(/\bscope\.status\b/u);
  });

  it("keeps the web preview selection helper accountId-only and UI-local", () => {
    const source = readRepoFile("web/src/domain/caseProofAccountScopeSelection.ts");

    expect(source).toContain("selectCaseProofAccountScope");
    expect(source).toContain("requestedAccountId");
    expect(source).toContain("seenAccountIds.has(scope.accountId)");
    expect(source).toContain("Object.freeze");
    expect(source).toContain("Object.keys(candidate).sort().join");
    expect(source).toContain('status: "no_selection_requested"');
    expect(source).toContain('status: "ambiguous_scope"');
    expect(source).toContain('status: "requested_scope_not_found"');
    expect(source).not.toMatch(/\b(?:displayName|activeAccount|switchAccount|setActiveAccount|selectedAccount)\b/u);
    expect(source).not.toMatch(/\b(?:fetch|apiClient|listCases|localStorage|sessionStorage|URLSearchParams|location\.search|history\.state)\b/u);
    expect(source).not.toMatch(/\b(?:patient|caseData|labData|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput|rawDbRow|phi)\b/iu);
  });

  it("keeps the web active-account state helper pure, non-authorizing, and unwired", () => {
    const source = readRepoFile("web/src/domain/caseProofActiveAccountState.ts");
    const runtimeImportFiles = webRuntimeFilesExcept(["web/src/domain/caseProofActiveAccountState.ts"]);
    const importOffenders = matchingFileTokens(runtimeImportFiles, [
      {
        label: "active account state helper import",
        pattern: /caseProofActiveAccountState|selectCaseProofActiveAccountState|createEmptyCaseProofActiveAccountState/u
      }
    ]);

    expect(source).toContain("selectCaseProofAccountScope");
    expect(source).toContain("selectCaseProofActiveAccountState");
    expect(source).toContain("clearCaseProofActiveAccountState");
    expect(source).toContain("createEmptyCaseProofActiveAccountState");
    expect(source).toContain("Object.freeze");
    expect(source).toContain("accountId: scope.accountId");
    expect(source).toContain("accountKind: scope.accountKind");
    expect(source).toContain("userId: scope.userId");
    expect(source).toContain("membershipRole: scope.membershipRole");
    expect(source).not.toMatch(/\b(?:fetch|apiClient|listCases|listPatients|Authorization|setRoute|router|localStorage|sessionStorage|URLSearchParams|location\.search|history\.state|document|window)\b/u);
    expect(source).not.toMatch(/\b(?:displayName|patient|caseData|labData|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput|rawDbRow|phi)\b/iu);
    expect(importOffenders).toEqual([]);
  });

  it("keeps the web client method no-argument, body-free, and query-free", () => {
    const methodSource = clientAccountScopeMethod();

    expect(methodSource).toContain('requestOptional<{ scopes: CaseProofAccountScope[] }>("/v1/caseproof/account-scopes")');
    expect(methodSource).not.toMatch(/\?|URLSearchParams|searchParams|body\s*:|method\s*:/u);
    expect(methodSource).not.toMatch(
      /\b(?:userId|accountId|displayName|activeAccount|selectedAccount|switchAccount|accountChoice|setAccount)\b/u
    );
  });

  it("keeps account-scope loading limited to Settings and the CaseProof module, without account selection", () => {
    const appSource = readRepoFile("web/src/App.tsx");

    expect(appSource).toContain('if (route.name !== "settings" && route.name !== "caseproof")');
    expect(appSource).toContain("setCaseProofAccountScopeState({");
    expect(appSource).toContain("actorKey: session?.userId ?? null");
    expect(appSource).toContain(
      "caseProofAccountScopeState.actorKey === (session?.userId ?? null)"
    );
    expect(appSource).toContain(".listCaseProofAccountScopes()");
    expect(appSource).not.toMatch(
      /\b(?:activeAccount|selectedAccount|switchAccount|setActiveAccount|accountChoice|setAccount|caseProofAccountRoute|caseProofAccountParam)\b/u
    );
    expect(readRepoFile("web/src/routes/routes.ts")).toContain(
      '{ name: "caseproof"; view?: "home" | "internal-test" | "trial" | "reference" }'
    );
    expect(readRepoFile("web/src/routes/routes.ts")).not.toMatch(/account-scopes|accountScopes/u);
    expect(readRepoFile("web/src/pages/caseproof/CaseProofTrialWorkbench.tsx")).toContain("Account scope");
    expect(readRepoFile("web/src/pages/caseproof/CaseProofTrialWorkbench.tsx")).not.toMatch(
      /\b(?:activeAccount|selectedAccount|switchAccount|setActiveAccount|accountChoice|setAccount|localStorage|sessionStorage|URLSearchParams|location\.search)\b/u
    );
  });

  it("keeps runtime web source free of account-switching, persisted account choice, and account query parameters", () => {
    const offenders = matchingFileTokens(webRuntimeFilesExcept([
      "web/src/CaseProofTesterApp.tsx",
      "web/src/domain/caseProofActiveAccountState.ts"
    ]), [
      { label: "activeAccount token", pattern: /\bactiveAccount\b/u },
      { label: "selectedAccount token", pattern: /\bselectedAccount\b/u },
      { label: "switchAccount token", pattern: /\bswitchAccount\b/u },
      { label: "setActiveAccount token", pattern: /\bsetActiveAccount\b/u },
      { label: "setAccount token", pattern: /\bsetAccount\b/u },
      { label: "accountChoice token", pattern: /\baccountChoice\b/u },
      {
        label: "localStorage account selection",
        pattern: /localStorage[\s\S]{0,180}(?:caseproof|accountScopes?|activeAccount|selectedAccount|accountChoice)/iu
      },
      {
        label: "sessionStorage account selection",
        pattern: /sessionStorage[\s\S]{0,180}(?:caseproof|accountScopes?|activeAccount|selectedAccount|accountChoice)/iu
      },
      {
        label: "account selection persisted storage",
        pattern: /(?:caseproof|accountScopes?|activeAccount|selectedAccount|accountChoice)[\s\S]{0,180}(?:localStorage|sessionStorage)/iu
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
        label: "account-scopes userId query",
        pattern: /\/v1\/caseproof\/account-scopes\?[^"'\s]*userId/iu
      },
      {
        label: "account-scopes accountId query",
        pattern: /\/v1\/caseproof\/account-scopes\?[^"'\s]*accountId/iu
      }
    ]);

    expect(offenders).toEqual([]);
  });

  it("keeps production and PHI gates requiring the backend flag to stay false", () => {
    const productionPreflightSource = readRepoFile("scripts/web-sync-production-preflight.mjs");
    const phiGateSource = readRepoFile("scripts/web-sync-phi-production-gate.mjs");

    expect(productionPreflightSource).toMatch(/!isExplicitFalse\(env\.CASEPROOF_ACCOUNTS_ENABLED\)/u);
    expect(productionPreflightSource).toContain("Set CASEPROOF_ACCOUNTS_ENABLED=false");
    expect(phiGateSource).toMatch(
      /validateFalseFlag\(\s*env,\s*failures,\s*"CASEPROOF_ACCOUNTS_ENABLED"/u
    );
    expect(phiGateSource).toContain("Set CASEPROOF_ACCOUNTS_ENABLED=false");
  });
});
