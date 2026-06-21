import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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

function sourceFilesUnder(
  relativeDir: string,
  extensions = [".ts", ".tsx", ".mjs", ".js", ".json", ".md", ".yml", ".yaml"]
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

describe("CaseProof external exchange request-body parser-proof boundary", () => {
  it("keeps the route-local parser proof as the only runtime request-body contract evaluator consumer", () => {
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
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db"),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"])
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofExternalExchangeRequestBodyContract|evaluateCaseProofExternalExchangeRequestBodySchema|caseProofExternalExchangeRequestBodySchema|caseProofExternalExchangeDraftRequestBodySchema|caseProofExternalExchangeDraftConfirmationBodySchema|caseProofExternalExchangeDraftCancellationBodySchema|CaseProofExternalExchangeRequestBody/u
      )
    ).toEqual(["sync-backend/src/routes/caseProofExternalExchange.ts"]);
  });

  it("keeps the external exchange parser proof behind the onRequest gate with no parser hook", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");

    expect(routeSource.match(/onRequest: routePolicyGate/gu)?.length).toBe(4);
    expect(routeSource.match(/requestBodyParserProofHandler/gu)?.length).toBe(4);
    expect(routeSource.match(/\brequest\.body\b/gu)?.length).toBe(1);
    expect(routeSource).toContain("requestBodyPolicyByRequest");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeRequestBodySchema");
    expect(routeSource).not.toMatch(
      /\breq\.body\b|bodySchema|schema:\s*\{|preValidation|preHandler|addContentTypeParser|JSON\.parse|externalExchangeDraft(?:Request|Confirmation|Cancellation)Schema/u
    );
  });

  it("documents the former non-adoption guard as superseded by the narrow parser proof", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-request-body-runtime-non-adoption.md");
    const contractDoc = readRepoFile("docs/caseproof-external-exchange-request-body-contract.md");
    const schemaPlan = readRepoFile("docs/caseproof-external-exchange-request-body-schema-plan.md");
    const parserProof = readRepoFile("docs/caseproof-external-exchange-request-body-parser-proof.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Historical runtime non-adoption proof");
    expect(doc).toContain("Slice 104 supersedes this no-parser posture");
    expect(doc).toContain("valid contract-shaped POST bodies");
    expect(doc).toContain("without echoing body identifiers");
    expect(doc).toContain("single route-local parser-proof consumer");
    expect(doc).toContain("does not persist drafts");
    expect(doc).toContain("does not dispatch sends");
    expect(doc).toContain("does not create PHI behavior");
    expect(parserProof).toContain("single route-local parser proof");
    expect(parserProof).toContain("valid contract-shaped POST bodies are parsed only after auth, operator-or-stricter role, no query metadata, exactly one active membership, and an allowed route policy");
    expect(parserProof).toContain("sanitized parser summary");
    expect(contractDoc).toContain("runtime non-adoption proof is complete");
    expect(schemaPlan).toContain("valid contract-shaped POST bodies return sanitized parser summaries");
    expect(index).toContain("Request-body parser proof: complete for the three enabled synthetic POST candidates");
  });
});
