import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftServerFactsReadinessContract.ts";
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

describe("CaseProof external exchange draft server-facts readiness boundary", () => {
  it("keeps the readiness contract pure and consumed only by the external-exchange route", () => {
    expect(existsSync(pathFor(contractPath))).toBe(true);

    expect(
      matchingFiles(
        runtimeFiles(),
        /caseProofExternalExchangeDraftServerFactsReadinessContract|evaluateCaseProofExternalExchangeDraftServerFactsReadinessContract/u
      )
    ).toEqual([routePath]);
  });

  it("route-consumes the server-facts assembler, pure preparation, and preflight, not store write contracts", () => {
    const route = readRepoFile(routePath);

    expect(route).toMatch(
      /caseProofExternalExchangeDraftServerFactsContract|evaluateCaseProofExternalExchangeDraftServerFactsContract/u
    );
    expect(route).toMatch(
      /caseProofExternalExchangeDraftPreparationContract|evaluateCaseProofExternalExchangeDraftPreparationContract/u
    );
    expect(route).toMatch(
      /caseProofExternalExchangePreparedDraftPreflightContract|evaluateCaseProofExternalExchangeDraftPreflightContract/u
    );
    expect(route).toContain("createPreparedDraftIfAbsent(candidate)");
    expect(route).toContain("draftStore?: CaseProofExternalExchangeDraftWriteStore");
  });

  it("does not add SQL, delivery, public links, attachments, AI, or PHI surfaces", () => {
    const contract = readRepoFile(contractPath);
    const route = readRepoFile(routePath);

    expect(contract).not.toMatch(
      /(?:from|require|import)\s*\(?["'][^"']*(?:routes|app|server|config|db|database|postgres|auth|services|admin|web|storage|upload|migrations)/iu
    );
    expect(contract).not.toMatch(
      /fetch\(|Fastify|express|router|app\.|DATABASE_URL|Pool|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|randomUUID|crypto|localStorage|sessionStorage|window|document/u
    );
    expect(route).not.toMatch(/\b(?:SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\s+/iu);
    expect(route).not.toMatch(
      /sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|writesAllowed:\s*true|productionPhiEntryAllowed:\s*true/u
    );
  });

  it("documents readiness as route-level source identification before server-facts-only consumption", () => {
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");
    const plan = readRepoFile("docs/caseproof-external-exchange-draft-write-scope-plan.md");

    expect(index).toContain("caseProofExternalExchangeDraftServerFactsReadinessContract");
    expect(plan).toContain("route-level draft server-facts readiness proof");
    expect(plan).toContain("The server-facts assembler contract is route-consumed only for metadata assembly");
    expect(plan).toContain("one sanitized create-draft POST prepared-row persistence proof");
  });
});
