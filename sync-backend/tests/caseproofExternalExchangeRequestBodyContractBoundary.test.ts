import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractFile = "sync-backend/src/platform/caseProofExternalExchangeRequestBodyContract.ts";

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

describe("CaseProof external exchange request-body contract boundary", () => {
  it("keeps the route-local parser proof as the only runtime request-body contract consumer", () => {
    const runtimeFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "sync-backend/Dockerfile",
      "web/Dockerfile",
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      "project.yml",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db"),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"])
    ];

    expect(matchingFiles(runtimeFiles, /caseProofExternalExchangeRequestBodyContract/u)).toEqual([
      "sync-backend/src/routes/caseProofExternalExchange.ts"
    ]);
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeRequestBodySchema");
    expect(routeSource.match(/\brequest\.body\b/gu)?.length).toBe(1);
    expect(routeSource).not.toMatch(
      /bodySchema|externalExchangeDraft(?:Request|Confirmation|Cancellation)Schema|preValidation|preHandler|addContentTypeParser|JSON\.parse/u
    );
  });

  it("does not implement stores, writes, delivery, public links, attachments, AI, route parsing, or PHI", () => {
    const contract = readRepoFile(contractFile);
    const runtimeAndConfigFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/db/migrations"),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"])
    ];

    expect(
      matchingFiles(
        runtimeAndConfigFiles,
        /caseProofExternalExchangeRequestBodySchema|caseproof_external_exchange_drafts|caseproof_exchange_drafts|caseproof_send_drafts|requestBodySchemaAllowed:\s*true|draftPersistenceAllowed:\s*true|routeBodyParsingAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|publicLinkToken|signedUrl|storageRef|storageUri|attachmentBytes|rawAiResponse|modelOutput/u
      )
    ).toEqual([]);
    expect(contract).not.toMatch(/fetch\(|Fastify|express|router|app\.|DATABASE_URL|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|localStorage|sessionStorage|window|document/u);
    expect(contract).not.toMatch(/mailto|twilio|sendgrid|smtp|webhook|EDI|portal|OpenAI|AI_PROXY|AIProxy|rawPrompt/u);
  });

  it("documents the pure contract as limited to a single route-local parser proof", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-request-body-contract.md");
    const plan = readRepoFile("docs/caseproof-external-exchange-request-body-schema-plan.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Pure request-body schema contract with one route-local parser-proof consumer");
    expect(doc).toContain("not a backend route parser");
    expect(doc).toContain("routeBodyParsingAllowed: false");
    expect(doc).toContain("draftPersistenceAllowed: false");
    expect(doc).toContain("client-supplied boundary fields fail closed");
    expect(plan).toContain(
      "pure metadata-only request-body schema contract, historical runtime non-adoption proof, parser-readiness guard, and route-local parser proof now exist"
    );
    expect(index).toContain("external exchange request-body schema contract");
    expect(index).toContain("the external-exchange route is the only runtime consumer");
  });
});
