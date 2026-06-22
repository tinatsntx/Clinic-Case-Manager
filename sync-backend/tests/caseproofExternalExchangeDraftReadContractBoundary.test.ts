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
  it("keeps the read contract pure and consumed only by the narrow GET route seam", () => {
    expect(existsSync(pathFor(contractPath))).toBe(true);

    expect(
      matchingFiles(
        runtimeFiles(),
        /caseProofExternalExchangeDraftReadContract|CaseProofExternalExchangeDraftRead|evaluateCaseProofExternalExchangeDraftReadContract|caseProofExternalExchangeDraftReadDtoSchema/u
      )
    ).toEqual(["sync-backend/src/routes/caseProofExternalExchange.ts"]);
  });

  it("keeps the GET draft route adopted only as a read-only metadata response", () => {
    const routeSource = readRepoFile(routePath);
    const appSource = readRepoFile("sync-backend/src/app.ts");

    expect(routeSource).toMatch(/app\.get\(\s*"\/v1\/caseproof\/external-exchange\/drafts\/:draftId"/u);
    expect(routeSource).toContain('routePolicyGate(config, accountStore, "read_draft", "GET", "none", {');
    expect(routeSource).toContain("handoffAllowedNoBody: true");
    expect(routeSource).toContain("readDraftHandler(config, draftStore)");
    expect(routeSource).toContain("draftReadContextByRequest");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeDraftReadContract");
    expect(routeSource).toContain("CaseProofExternalExchangeDraftReadStore");
    expect(routeSource).toContain("CaseProofExternalExchangeDraftWriteStore");
    expect(routeSource).not.toMatch(/reply\.code\([^)]*\)\.send\(\s*(?:draftRecord|.*draftRecord)/u);
    expect(routeSource).toContain("getPreparedDraftById(");
    expect(routeSource).toContain("context.activeAccountScope.accountId");
    expect(routeSource).toContain("context.requestedDraftId");
    expect(routeSource).toContain("findPreparedDraftByIdempotencyDigest");
    expect(appSource).toMatch(/PostgresCaseProofExternalExchangeDraftStore|CaseProofExternalExchangeDraftWriteStore/u);
    expect(appSource).toContain("config.caseProofExternalExchangeEnabled && config.databaseUrl");
  });

  it("does not implement stores, writes, delivery, public links, attachments, AI, or PHI", () => {
    const contract = readRepoFile(contractPath);

    expect(contract).not.toMatch(/fetch\(|Fastify|express|router|app\.|DATABASE_URL|Pool|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|localStorage|sessionStorage|window|document/u);
    expect(contract).not.toMatch(/mailto|twilio|sendgrid|smtp|webhook|EDI|portal|publicUrl|signedUrl|upload|download|fileBytes|base64|OpenAI|AI_PROXY|AIProxy|model|prompt|ocr|patient|caseNote|credentialedUrl|rawPrompt|rawResponse|providerPayload/u);
    expect(contract).not.toMatch(/sourceAccountId:[^\n]*record\.sourceAccountId|createdByAccountId:[^\n]*record\.createdByAccountId|linkedCaseProofAccountId:[^\n]*record\.linkedCaseProofAccountId|idempotencyKeyDigest:[^\n]*record\.idempotencyKeyDigest|targetLabId:[^\n]*record\.targetLabId|targetLabDirectoryEntryId:[^\n]*record\.targetLabDirectoryEntryId/u);
  });

  it("documents the read contract with only the approved read-only route and readback seam", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-draft-read-contract.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Metadata-only read response contract");
    expect(doc).toContain("wires only the internal GET route to the Postgres draft store read method");
    expect(doc).toContain("separate prepared-draft create proof, and the create-draft POST route has a narrow prepared-row write proof");
    expect(doc).toContain("Slice 136 proves a written synthetic prepared row can be observed only by calling this existing read-only GET seam");
    expect(doc).toContain("no source account IDs, created-by account IDs, target lab IDs, linked CaseProof account IDs, idempotency digests, routing IDs, packet IDs, raw payloads, public URLs, attachment fields, AI fields, or PHI");
    expect(doc).toContain("draftWritePersistenceAllowed: false");
    expect(doc).toContain("sendDispatchAllowed: false");
    expect(doc).toContain("productionPhiEntryAllowed: false");
    expect(doc).toContain("broader POST draft persistence");
    expect(index).toContain("caseProofExternalExchangeDraftReadContract");
    expect(index).toContain("Read-only GET draft response");
  });
});
