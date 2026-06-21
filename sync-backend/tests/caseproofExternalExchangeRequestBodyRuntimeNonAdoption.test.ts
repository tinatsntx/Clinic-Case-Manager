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

describe("CaseProof external exchange request-body runtime non-adoption", () => {
  it("keeps runtime files free of the pure request-body contract evaluator", () => {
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
    ).toEqual([]);
  });

  it("keeps the external exchange route as an onRequest header gate with no parser hook", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");

    expect(routeSource.match(/onRequest: routePolicyGate/gu)?.length).toBe(4);
    expect(routeSource).not.toMatch(
      /\brequest\.body\b|\breq\.body\b|bodySchema|schema:\s*\{|preValidation|preHandler|addContentTypeParser|JSON\.parse|caseProofExternalExchangeRequestBody|externalExchangeDraft(?:Request|Confirmation|Cancellation)Schema/u
    );
  });

  it("documents runtime non-adoption as proof only, not parser permission", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-request-body-runtime-non-adoption.md");
    const contractDoc = readRepoFile("docs/caseproof-external-exchange-request-body-contract.md");
    const schemaPlan = readRepoFile("docs/caseproof-external-exchange-request-body-schema-plan.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("runtime non-adoption proof only");
    expect(doc).toContain("valid contract-shaped POST bodies");
    expect(doc).toContain("rejected before account lookup");
    expect(doc).toContain("without echoing body identifiers");
    expect(doc).toContain("does not import");
    expect(doc).toContain("does not read `request.body`");
    expect(doc).toContain("does not define body schemas");
    expect(doc).toContain("does not persist drafts");
    expect(doc).toContain("does not dispatch sends");
    expect(doc).toContain("does not create PHI behavior");
    expect(contractDoc).toContain("runtime non-adoption proof is complete");
    expect(schemaPlan).toContain("valid contract-shaped POST bodies are rejected before account lookup");
    expect(index).toContain("Disabled/no-parse request-body schema runtime non-adoption guard: complete");
  });
});
