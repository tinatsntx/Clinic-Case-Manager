import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractPath = "sync-backend/src/platform/caseProofExternalExchangePreparedDraftPreflightContract.ts";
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

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(pathFor(relativePath)));
}

function matchingFiles(files: readonly string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readRepoFile(file))).sort();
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
    ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
    ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"]).filter(
      (file) => file !== "scripts/web-sync-db-restore-drill.mjs"
    )
  ].sort();
}

describe("CaseProof external exchange prepared draft preflight contract boundary", () => {
  it("keeps the prepared-draft preflight contract pure and consumed only by the external-exchange route", () => {
    expect(existsSync(pathFor(contractPath))).toBe(true);

    expect(
      matchingFiles(
        runtimeFiles(),
        /caseProofExternalExchangePreparedDraftPreflightContract|CaseProofExternalExchangeDraftPreflight|evaluateCaseProofExternalExchangeDraftPreflightContract/u
      )
    ).toEqual([routePath]);
  });

  it("does not implement routes, stores, writes, delivery, public links, attachments, AI, or PHI", () => {
    const contract = readRepoFile(contractPath);

    expect(contract).not.toMatch(
      /(?:from|require|import)\s*\(?["'][^"']*(?:routes|app|server|config|db|database|postgres|auth|services|admin|web|storage|upload|migrations)/iu
    );
    expect(contract).not.toMatch(/fetch\(|Fastify|express|router|app\.|DATABASE_URL|Pool|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|randomUUID|crypto|localStorage|sessionStorage|window|document/u);
    expect(contract).not.toMatch(/\/v1\/|CASEPROOF_|mailto|twilio|sendgrid|smtp|webhook|EDI|portal|OpenAI|AI_PROXY|AIProxy/u);
  });

  it("keeps runtime surfaces free of write adoption and true operational switches", () => {
    expect(
      matchingFiles(
        runtimeFiles(),
        /draftWritePersistenceAllowed:\s*true|draftPersistenceAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|writesAllowed:\s*true|routeEnablementAllowed:\s*true|featureFlagEnablementAllowed:\s*true|publicLinkAllowed:\s*true|attachmentStorageAllowed:\s*true|aiRuntimeAllowed:\s*true|productionPhiEntryAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("documents the preflight as pure metadata-only idempotency readiness before the sanitized write proof", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-prepared-draft-preflight-contract.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Pure prepared-draft preflight/idempotency contract");
    expect(doc).toContain("single sanitized `draftWrite` result");
    expect(doc).toContain("does not confirm, cancel, dispatch, or exchange a draft");
    expect(doc).toContain("distinguishes `no_active_match`, `one_active_match`, and `ambiguous_active_match`");
    expect(doc).toContain("identical retry returns the existing metadata-only prepared draft");
    expect(doc).toContain("create-draft POST route may call the Postgres create method only after this preflight allows the write");
    expect(doc).toContain("confirm/cancel routes use only the separately scoped terminal transition write method after sanitized terminal-transition metadata");
    expect(doc).toContain("draftWritePersistenceAllowed: false");
    expect(doc).toContain("productionPhiEntryAllowed: false");
    expect(index).toContain("caseProofExternalExchangePreparedDraftPreflightContract");
    expect(index).toContain("prepared-draft preflight/idempotency contract");
  });
});
