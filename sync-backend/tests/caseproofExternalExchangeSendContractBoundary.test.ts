import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractFile = "sync-backend/src/platform/caseProofExternalExchangeSendContract.ts";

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

describe("CaseProof external exchange/send contract boundary", () => {
  it("keeps the non-dispatch contract pure and runtime-unwired", () => {
    const runtimeFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "sync-backend/Dockerfile",
      "web/Dockerfile",
      "web/nginx.conf",
      "web/index.html",
      "web/public/sw.js",
      "web/public/manifest.webmanifest",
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

    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofExternalExchangeSendContract|CaseProofExternalExchangeSendContract|CASEPROOF_EXTERNAL_EXCHANGE_ENABLED|caseproof_exchange_deliveries|caseproof_send_deliveries|sendDispatchAllowed|labAcceptanceWriteAllowed/u
      )
    ).toEqual([
      "deploy/render/web-sync-caseproof-synthetic-staging.yaml",
      "deploy/render/web-sync-caseproof-synthetic-tester.yaml",
      "deploy/render/web-sync-phi-production.yaml",
      "deploy/render/web-sync-prod-rehearsal.yaml",
      "deploy/render/web-sync-render.yaml",
      "scripts/caseproof-hosted-admission-preflight.mjs",
      "scripts/caseproof-synthetic-tester-admission-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "scripts/web-sync-production-preflight.mjs",
      "sync-backend/.env.example",
      "sync-backend/src/config.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts"
    ]);
  });

  it("does not implement routes, flags, writes, delivery integrations, public links, attachments, AI, or PHI", () => {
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
        /CASEPROOF_EXTERNAL_EXCHANGE_ENABLED|CASEPROOF_.*EXCHANGE|caseproof_exchange|caseproof_send|caseproof_delivery|caseproof_status_event|caseproof_lab_acceptance/u
      )
    ).toEqual([
      "deploy/render/web-sync-caseproof-synthetic-staging.yaml",
      "deploy/render/web-sync-caseproof-synthetic-tester.yaml",
      "deploy/render/web-sync-phi-production.yaml",
      "deploy/render/web-sync-prod-rehearsal.yaml",
      "deploy/render/web-sync-render.yaml",
      "scripts/web-sync-phi-production-gate.mjs",
      "scripts/web-sync-production-preflight.mjs",
      "sync-backend/.env.example",
      "sync-backend/src/config.ts"
    ]);
    for (const relativePath of [
      "deploy/render/web-sync-phi-production.yaml",
      "deploy/render/web-sync-prod-rehearsal.yaml",
      "deploy/render/web-sync-render.yaml"
    ]) {
      const source = readRepoFile(relativePath);
      expect(source).toMatch(/key:\s*CASEPROOF_EXTERNAL_EXCHANGE_ENABLED[\s\S]{0,80}value:\s*["']false["']/u);
      expect(source).toMatch(/key:\s*CASEPROOF_SYNTHETIC_STAGING_ENABLED[\s\S]{0,80}value:\s*["']false["']/u);
    }
    expect(contract).not.toMatch(/fetch\(|app\.|fastify|randomUUID|crypto|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|localStorage|sessionStorage/u);
    expect(contract).not.toMatch(/mailto|twilio|sendgrid|smtp|webhook|EDI|portal|publicUrl|signedUrl|upload|download|fileBytes|base64|OpenAI|AI_PROXY|AIProxy|model|prompt|ocr|patient|caseNote|credentialedUrl|rawPrompt|rawResponse|providerPayload/u);
  });

  it("documents the contract as non-dispatch and keeps the next runtime gate separate", () => {
    const planningDoc = readRepoFile("docs/caseproof-external-exchange-send-gate-plan.md");

    expect(planningDoc).toContain("pure external exchange/send non-dispatch contract");
    expect(planningDoc).toContain("dispatch, write, route registration, send, exchange, lab acceptance");

    const index = readRepoFile("docs/caseproof-platform-contract-index.md");
    expect(index).toContain("external exchange/send non-dispatch contract");
    expect(index).toContain("never dispatches sends, writes lab exchange, records status events, accepts/holds cases, registers routes, writes data, enables flags, issues public links, uploads/stores attachments, calls AI, or enables PHI behavior");
  });
});
