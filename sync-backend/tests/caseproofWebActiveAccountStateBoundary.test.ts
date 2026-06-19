import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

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

describe("CaseProof web active-account state helper boundary", () => {
  it("keeps the active-account state helper pure, in-memory, and non-authorizing", () => {
    const source = readRepoFile("web/src/domain/caseProofActiveAccountState.ts");

    expect(source).toContain("selectCaseProofAccountScope");
    expect(source).toContain("selectCaseProofActiveAccountState");
    expect(source).toContain("clearCaseProofActiveAccountState");
    expect(source).toContain("createEmptyCaseProofActiveAccountState");
    expect(source).toContain("isCaseProofActiveAccountSelected");
    expect(source).toContain("Object.freeze");
    expect(source).not.toMatch(
      /\b(?:fetch|apiClient|listCases|listPatients|createCase|updateCase|deleteCase|Authorization|auth|setRoute|router|localStorage|sessionStorage|URLSearchParams|location\.search|history\.state|document|window)\b/u
    );
    expect(source).not.toMatch(
      /\b(?:displayName|patient|caseData|labData|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput|rawDbRow|phi)\b/iu
    );
  });

  it("keeps the helper unwired from App, Settings, API client, routes, and backend routes", () => {
    const runtimeFiles = Array.from(
      new Set(
        [
          "web/src/App.tsx",
          "web/src/api/client.ts",
          "web/src/routes/routes.ts",
          "sync-backend/src/app.ts"
        ]
          .concat(sourceFilesUnder("web/src/pages"))
          .concat(sourceFilesUnder("web/src/components"))
          .concat(sourceFilesUnder("sync-backend/src/routes"))
      )
    );
    const offenders = runtimeFiles.filter((relativePath) =>
      /caseProofActiveAccountState|selectCaseProofActiveAccountState|createEmptyCaseProofActiveAccountState|clearCaseProofActiveAccountState/u.test(
        readRepoFile(relativePath)
      )
    );

    expect(offenders).toEqual([]);
  });

  it("keeps backend and case APIs free of active-account query parameters", () => {
    const sources = [
      "web/src/api/client.ts",
      "sync-backend/src/routes/cdlCases.ts",
      "sync-backend/src/routes/sync.ts"
    ]
      .filter((relativePath) => existsSync(pathFor(relativePath)))
      .map((relativePath) => `${relativePath}\n${readRepoFile(relativePath)}`)
      .join("\n");

    expect(sources).not.toMatch(
      /\/v1\/(?:cdl-cases|sync\/cdl-cases)[^"'`\s]*\?[^"'`\s]*(?:accountId|activeAccount|selectedAccount)/iu
    );
    expect(sources).not.toMatch(/\b(?:request\.query\.accountId|searchParams\.get\(["']accountId["']\))/u);
  });
});
