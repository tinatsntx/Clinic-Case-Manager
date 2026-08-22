import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const policyFile = "sync-backend/src/platform/caseProofExternalExchangeRoutePolicy.ts";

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

describe("CaseProof external exchange route-policy boundary", () => {
  it("keeps the route policy pure and consumed only by the disabled route proof", () => {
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
        /caseProofExternalExchangeRoutePolicy|CaseProofExternalExchangeRoutePolicy|\/v1\/caseproof\/external-exchange|caseproof\/external-exchange|caseproof_exchange_drafts|caseproof_send_drafts|externalExchangeDraft|externalExchangeConfirm|externalExchangeDispatcher|sendDispatchAllowed|externalExchangeDispatchAllowed|missingInfoSendAllowed|labAcceptanceWriteAllowed/u
      )
    ).toEqual(["sync-backend/src/routes/caseProofExternalExchange.ts"]);
  });

  it("does not implement stores, writes, delivery, public links, attachments, AI, or PHI", () => {
    const policy = readRepoFile(policyFile);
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
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"])
    ];

    expect(
      matchingFiles(
        runtimeAndConfigFiles,
        /CASEPROOF_EXTERNAL_EXCHANGE_ENABLED|caseProofExternalExchangeRoutePolicy|caseproof_exchange_drafts|caseproof_external_exchange_drafts|caseproof_send_drafts|caseproof_delivery_jobs|caseproof_status_event_writes|caseproof_lab_acceptance_writes|externalExchangeDispatchAllowed|externalExchangeDeliveryAllowed/u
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
      "sync-backend/src/config.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts"
    ]);
    expect(policy).not.toMatch(/fetch\(|Fastify|express|router|app\.|DATABASE_URL|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|localStorage|sessionStorage|window|document/u);
    expect(policy).not.toMatch(/mailto|twilio|sendgrid|smtp|webhook|EDI|portal|publicUrl|signedUrl|upload|download|fileBytes|base64|OpenAI|AI_PROXY|AIProxy|model|prompt|ocr|patient|caseNote|credentialedUrl|rawPrompt|rawResponse|providerPayload/u);
  });

  it("documents the contract as pure route policy without route implementation", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-route-policy-contract.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Pure route-policy contract only");
    expect(doc).toContain("not a backend route");
    expect(doc).toContain("disabled 404 before auth and body parsing");
    expect(doc).toContain("does not register routes, parse request bodies, create API clients, create UI, write data, dispatch sends");
    expect(doc).toContain("allowed_metadata_only");
    expect(doc).toContain("routePolicyAllowed");
    expect(index).toContain("external exchange/send route-policy contract");
    expect(index).toContain("never registers routes, parses raw bodies, dispatches sends, writes lab exchange");
  });
});
