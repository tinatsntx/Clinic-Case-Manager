import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractPath =
  "sync-backend/src/platform/caseProofExternalExchangeTerminalDraftTransitionContract.ts";
const draftStorePath = "sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts";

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
      draftStorePath,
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

describe("CaseProof external exchange terminal draft transition contract boundary", () => {
  it("keeps the terminal transition contract pure with only the approved route consumer", () => {
    expect(existsSync(pathFor(contractPath))).toBe(true);

    expect(
      matchingFiles(
        runtimeFiles(),
        /caseProofExternalExchangeTerminalDraftTransitionContract|CaseProofExternalExchangeTerminalDraftTransition(?!Readiness)|evaluateCaseProofExternalExchangeTerminalDraftTransitionContract/u
      )
    ).toEqual(["sync-backend/src/routes/caseProofExternalExchange.ts"]);
  });

  it("exports the pure contract for platform discoverability only", () => {
    expect(readRepoFile("sync-backend/src/platform/index.ts")).toContain(
      'export * from "./caseProofExternalExchangeTerminalDraftTransitionContract";'
    );
  });

  it("does not implement routes, stores, SQL writes, delivery, public links, attachments, AI, or PHI", () => {
    const contract = readRepoFile(contractPath);

    expect(contract).not.toMatch(
      /(?:from|require|import)\s*\(?["'][^"']*(?:routes|app|server|config|db|database|postgres|auth|services|admin|web|storage|upload|migrations)/iu
    );
    expect(contract).not.toMatch(/fetch\(|Fastify|express|router|app\.|DATABASE_URL|Pool|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|randomUUID|crypto|localStorage|sessionStorage|window|document/u);
    expect(contract).not.toMatch(/\/v1\/|CASEPROOF_|mailto|twilio|sendgrid|smtp|webhook|EDI|portal|OpenAI|AI_PROXY|AIProxy/u);
  });

  it("keeps runtime terminal write adoption limited to the route and Postgres draft store", () => {
    expect(
      matchingFiles(
        runtimeFiles(),
        /confirmPreparedDraft|cancelPreparedDraft|transitionPreparedDraft|UPDATE\s+caseproof_external_exchange_drafts|draft_state\s*=\s*['"](?:confirmed|cancelled)|confirmed_at\s*=|cancelled_at\s*=/u
      )
    ).toEqual([
      "sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts"
    ]);
    expect(
      matchingFiles(
        runtimeFiles(),
        /terminalTransitionWriteAllowed:\s*true|draftWritePersistenceAllowed:\s*true|draftPersistenceAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|writesAllowed:\s*true|routeEnablementAllowed:\s*true|featureFlagEnablementAllowed:\s*true|publicLinkAllowed:\s*true|attachmentStorageAllowed:\s*true|aiRuntimeAllowed:\s*true|productionPhiEntryAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("documents the pure terminal transition contract with narrow route write adoption", () => {
    const doc = readRepoFile(
      "docs/caseproof-external-exchange-terminal-draft-transition-contract.md"
    );
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Pure metadata-only terminal draft transition contract with separate route-level terminal write adoption");
    expect(doc).toContain("route-consumed only by the confirm/cancel parser-proof route");
    expect(doc).toContain("terminalTransitionWriteAllowed: false");
    expect(doc).toContain("only approved terminal write path is `transitionPreparedDraftToTerminalState`");
    expect(doc).toContain("getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)");
    expect(doc).toContain("No API client, UI, config, migration, dispatch");
    expect(index).toContain("caseProofExternalExchangeTerminalDraftTransitionContract");
    expect(index).toContain("pure metadata-only terminal draft transition contract");
  });
});
