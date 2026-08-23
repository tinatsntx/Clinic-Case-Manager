import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const gateFile = "sync-backend/src/platform/caseProofAiRuntimeGate.ts";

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

describe("CaseProof AI runtime gate boundary", () => {
  it("keeps the legacy AI runtime gate unwired outside the approved fixture-only vision path", () => {
    const rootRuntimeAndDeployFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "ai-proxy/.env.example",
      "ai-proxy/package.json",
      "ai-proxy/README.md",
      "sync-backend/Dockerfile",
      "web/Dockerfile",
      "web/nginx.conf",
      "web/index.html",
      "web/public/sw.js",
      "web/public/manifest.webmanifest"
    ];
    const runtimeFiles = [
      ...rootRuntimeAndDeployFiles,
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

    const legacyGateRuntimeMatches = matchingFiles(
      runtimeFiles,
      /caseProofAiRuntime|CaseProofAiRuntimeGate|AI_RUNTIME_GATE|CASEPROOF_AI_RUNTIME|caseproof_ai_runtime|caseproof_ai_results|CASEPROOF_.*(?:OPENAI|AI_PROXY|MODEL|PROMPT|RESPONSE|RESULT|ROUTE)|caseproof_ai_(?:runtime|results?|prompts?|responses?|jobs?|retention)|CaseProof.*(?:OpenAI|AIProxy|AIExtractionService|extractFieldsViaOpenAI)/u
    ).filter((relativePath) => relativePath !== "sync-backend/src/config.ts");
    expect(legacyGateRuntimeMatches).toEqual([
      ".github/workflows/caseproof-holdout-provider-evaluation.yml",
      "ai-proxy/src/caseproof-synthetic-vision-provider-evaluation.js",
      "ai-proxy/src/caseproof-synthetic-vision.js",
      "ai-proxy/src/server.js",
      "ai-proxy/test/caseproof-synthetic-vision.test.js",
      "sync-backend/src/routes/caseProofSyntheticVision.ts"
    ]);
    expect(readRepoFile("sync-backend/src/config.ts")).not.toMatch(/CASEPROOF_AI_RUNTIME_ENABLED/u);
  });

  it("does not implement model calls, route registration, config flags, storage, or UI", () => {
    const gate = readRepoFile(gateFile);
    const runtimeAndConfigFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "ai-proxy/.env.example",
      "ai-proxy/package.json",
      "ai-proxy/README.md",
      "sync-backend/Dockerfile",
      "web/Dockerfile",
      "web/nginx.conf",
      "web/index.html",
      "web/public/sw.js",
      "web/public/manifest.webmanifest",
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/db/migrations"),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"])
    ];

    expect(matchingFiles(runtimeAndConfigFiles, /CASEPROOF_AI_RUNTIME_ENABLED|caseproof_ai_runtime|caseproof_ai_results/u))
      .toEqual([]);
    expect(gate).not.toMatch(/fetch\(|OpenAI|OPENAI|AI_PROXY|AIProxy|extractFieldsViaOpenAI|app\.|fastify|randomUUID|crypto|SELECT|INSERT|UPDATE|DELETE|localStorage|sessionStorage/u);
    expect(gate).not.toMatch(/rawPrompt|promptText|rawResponse|providerPayload|imageBase64|ocrText|base64|fileBytes|storageRef|credentialedUrl|publicUrl|signedUrl|diagnosis|treatment|clinical|PHI/u);
  });

  it("leaves existing CDL AI extraction surfaces outside CaseProof AI runtime scope", () => {
    const existingAiSurfaces = [
      "sync-backend/src/routes/aiExtract.ts",
      "web/src/api/client.ts",
      "Sources/Services/AIProxyClient.swift",
      "ai-proxy/src/openai-client.js",
      "ai-proxy/src/server.js"
    ];

    for (const file of existingAiSurfaces) {
      const source = readRepoFile(file);
      expect(source, file).not.toMatch(
        /caseProofAiRuntime|CaseProofAiRuntimeGate|CASEPROOF_AI_RUNTIME|caseproof_ai_runtime|caseproof_ai_results/u
      );
    }
  });

  it("documents the gate as non-runtime and keeps the limited pilot gate separate", () => {
    const doc = readRepoFile("docs/caseproof-ai-runtime-gate.md");

    expect(doc).toContain("Pure gate only");
    expect(doc).toContain("does not call a model, relay a prompt, persist an AI result, store a prompt or response, register a route, render UI, or accept sensitive payloads");
    expect(doc).toContain("modelInvocationAllowed: false");
    expect(doc).toContain("routeAllowed: false");
    expect(doc).toContain("promptStorageAllowed: false");
    expect(doc).toContain("responseStorageAllowed: false");
    expect(doc).toContain("resultPersistenceAllowed: false");
    expect(doc).toContain("caseDecisionAllowed: false");
    expect(doc).toContain("sensitivePayloadAccepted: false");
    expect(doc).toContain("Limited pilot gate");
  });
});
