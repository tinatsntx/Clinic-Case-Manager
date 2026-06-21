import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractPath = "sync-backend/src/platform/caseProofExternalExchangeDraftReadContract.ts";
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
    ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"])
  ].sort();
}

describe("CaseProof external exchange draft read contract boundary", () => {
  it("keeps the read contract pure and runtime-unwired", () => {
    expect(existsSync(pathFor(contractPath))).toBe(true);

    expect(
      matchingFiles(
        runtimeFiles(),
        /caseProofExternalExchangeDraftReadContract|CaseProofExternalExchangeDraftRead|evaluateCaseProofExternalExchangeDraftReadContract|caseProofExternalExchangeDraftReadDtoSchema/u
      )
    ).toEqual([]);
  });

  it("keeps the existing GET draft route policy-only and not route-adopted", () => {
    const routeSource = readRepoFile(routePath);
    const appSource = readRepoFile("sync-backend/src/app.ts");

    expect(routeSource).toMatch(/app\.get\(\s*"\/v1\/caseproof\/external-exchange\/drafts\/:draftId"/u);
    expect(routeSource).toContain('onRequest: routePolicyGate(config, accountStore, "read_draft", "GET", "none")');
    expect(routeSource).toContain("notImplemented");
    expect(routeSource).not.toMatch(/evaluateCaseProofExternalExchangeDraftReadContract|caseProofExternalExchangeDraftReadDto|draftReadResponseAllowed/u);
    expect(routeSource).not.toMatch(/PostgresCaseProofExternalExchangeDraftStore|CaseProofExternalExchangeDraftReadStore|caseProofPostgresExternalExchangeDraftStore/u);
    expect(appSource).not.toMatch(/PostgresCaseProofExternalExchangeDraftStore|CaseProofExternalExchangeDraftReadStore|caseProofPostgresExternalExchangeDraftStore/u);
  });

  it("does not implement stores, writes, delivery, public links, attachments, AI, or PHI", () => {
    const contract = readRepoFile(contractPath);

    expect(contract).not.toMatch(/fetch\(|Fastify|express|router|app\.|DATABASE_URL|Pool|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|localStorage|sessionStorage|window|document/u);
    expect(contract).not.toMatch(/mailto|twilio|sendgrid|smtp|webhook|EDI|portal|publicUrl|signedUrl|upload|download|fileBytes|base64|OpenAI|AI_PROXY|AIProxy|model|prompt|ocr|patient|caseNote|credentialedUrl|rawPrompt|rawResponse|providerPayload/u);
    expect(contract).not.toMatch(/sourceAccountId:[^\n]*record\.sourceAccountId|createdByAccountId:[^\n]*record\.createdByAccountId|linkedCaseProofAccountId:[^\n]*record\.linkedCaseProofAccountId|idempotencyKeyDigest:[^\n]*record\.idempotencyKeyDigest|targetLabId:[^\n]*record\.targetLabId|targetLabDirectoryEntryId:[^\n]*record\.targetLabDirectoryEntryId/u);
  });

  it("documents the read contract without approving route adoption or draft writes", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-draft-read-contract.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Pure metadata-only read response contract");
    expect(doc).toContain("does not wire the GET route to the read-only Postgres draft store");
    expect(doc).toContain("no source account IDs, created-by account IDs, target lab IDs, linked CaseProof account IDs, idempotency digests, routing IDs, packet IDs, raw payloads, public URLs, attachment fields, AI fields, or PHI");
    expect(doc).toContain("draftWritePersistenceAllowed: false");
    expect(doc).toContain("sendDispatchAllowed: false");
    expect(doc).toContain("productionPhiEntryAllowed: false");
    expect(index).toContain("external exchange draft read contract");
    expect(index).toContain("GET draft response contract only");
  });
});
