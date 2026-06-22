import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftServerFactSourcesContract.ts";
const routePath = "sync-backend/src/routes/caseProofExternalExchange.ts";

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(
  relativeDir: string,
  extensions = [".ts", ".tsx", ".mjs", ".js", ".json", ".md", ".sql", ".swift", ".yml", ".yaml"]
): string[] {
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

function matchingFiles(files: readonly string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readRepoFile(file))).sort();
}

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(pathFor(relativePath)));
}

function runtimeFiles(): string[] {
  return [
    "render.yaml",
    "docker-compose.web-sync.yml",
    "sync-backend/Dockerfile",
    "web/Dockerfile",
    ...existingFiles([
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs"
    ]),
    ...sourceFilesUnder("sync-backend/src/routes"),
    ...sourceFilesUnder("sync-backend/src/services"),
    ...sourceFilesUnder("sync-backend/src/auth"),
    ...sourceFilesUnder("sync-backend/src/admin"),
    ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.startsWith("sync-backend/src/db/migrations/")),
    ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
    ...sourceFilesUnder("Sources", [".swift"]),
    ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
    ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
    ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"])
  ].sort();
}

describe("CaseProof external exchange draft server fact-source boundary", () => {
  it("keeps the source-derivation contract pure and consumed only by the external-exchange route", () => {
    expect(existsSync(pathFor(contractPath))).toBe(true);

    expect(
      matchingFiles(
        runtimeFiles(),
        /caseProofExternalExchangeDraftServerFactSourcesContract|evaluateCaseProofExternalExchangeDraftServerFactSourcesContract/u
      )
    ).toEqual([routePath]);
  });

  it("allows only source planning, server-facts assembly, and pure preparation route consumption, not preflight, store writes, or source helpers", () => {
    const contract = readRepoFile(contractPath);
    const route = readRepoFile(routePath);

    expect(contract).not.toMatch(
      /(?:from|require|import)\s*\(?["'][^"']*(?:routes|app|server|config|db|database|postgres|auth|services|admin|web|storage|upload|migrations)/iu
    );
    expect(contract).not.toMatch(
      /fetch\(|Fastify|express|router|app\.|DATABASE_URL|Pool|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|randomUUID|crypto|localStorage|sessionStorage|window|document/u
    );
    expect(contract).not.toMatch(
      /\b(?:decideCaseProofRouting|reviewCasePacketWithTemplate|mapCaseProofLabDirectoryRow|createPreparedDraftIfAbsent)\s*\(/u
    );
    expect(route).toMatch(/evaluateCaseProofExternalExchangeDraftServerFactSourcesContract/u);
    expect(route).toMatch(/evaluateCaseProofExternalExchangeDraftServerFactsContract/u);
    expect(route).toMatch(/evaluateCaseProofExternalExchangeDraftPreparationContract/u);
    expect(route).not.toMatch(
      /\b(?:decideCaseProofRouting|reviewCasePacketWithTemplate|mapCaseProofLabDirectoryRow|assertLabDirectoryRowTrustedIdentityRules|getLabDirectoryEntryById|listLabDirectoryEntriesForAccount|listSelectableLabDirectoryEntriesForAccount)\s*\(/u
    );
    expect(route).toMatch(
      /caseProofExternalExchangePreparedDraftPreflightContract|evaluateCaseProofExternalExchangeDraftPreflightContract/u
    );
    expect(route).toContain("createPreparedDraftIfAbsent(candidate)");
    expect(route).toContain("draftStore?: CaseProofExternalExchangeDraftWriteStore");
  });

  it("documents source derivation as backend-owned planning without runtime behavior", () => {
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");
    const plan = readRepoFile("docs/caseproof-external-exchange-draft-server-fact-source-derivation-plan.md");

    expect(index).toContain("caseProofExternalExchangeDraftServerFactSourcesContract");
    expect(plan).toContain("decideCaseProofRouting");
    expect(plan).toContain("reviewCasePacketWithTemplate");
    expect(plan).toContain("approved read-only lab-directory store");
    expect(plan).toContain("server-generated draft context");
    expect(plan).toContain("route-level source-plan adoption");
    expect(plan).toContain("one sanitized create-draft POST prepared-row persistence proof");
  });
});
