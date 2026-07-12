import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractFile = "sync-backend/src/platform/caseProofExternalExchangeDraftPersistenceContract.ts";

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

describe("CaseProof external exchange draft persistence contract boundary", () => {
  it("keeps the draft persistence contract pure and runtime-unwired", () => {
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
      ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.startsWith("sync-backend/src/db/migrations/")),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"]).filter(
        (file) =>
          file !== "scripts/web-sync-db-restore-drill.mjs" &&
          file !== "scripts/web-sync-caseproof-synthetic-staging-rollback.mjs"
      )
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofExternalExchangeDraftPersistenceContract|CaseProofExternalExchangeDraftPersistence|caseproof_external_exchange_drafts|caseproof_exchange_drafts|caseproof_send_drafts/u
      )
    ).toEqual([]);
  });

  it("does not implement route-wired/write stores, delivery, public links, attachments, AI, or PHI", () => {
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
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"])
    ];

    expect(
      matchingFiles(
        runtimeAndConfigFiles,
        /caseProofExternalExchangeDraftPersistence|caseproof_external_exchange_drafts|caseproof_exchange_drafts|caseproof_send_drafts|caseproof_delivery_jobs|caseproof_status_event_writes|caseproof_lab_acceptance_writes|draftPersistenceAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|productionPhiEntryAllowed:\s*true/u
      )
    ).toEqual([]);
    expect(contract).not.toMatch(/fetch\(|Fastify|express|router|app\.|DATABASE_URL|Pool|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|localStorage|sessionStorage|window|document/u);
    expect(contract).not.toMatch(/mailto|twilio|sendgrid|smtp|webhook|EDI|portal|publicUrl|signedUrl|upload|download|fileBytes|base64|OpenAI|AI_PROXY|AIProxy|model|prompt|ocr|patient|caseNote|credentialedUrl|rawPrompt|rawResponse|providerPayload/u);
  });

  it("documents the contract as pure metadata-only persistence planning", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-draft-persistence-contract.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Pure draft persistence contract with schema-only SQL migration, read-only GET route adoption, isolated Postgres prepared-draft create proof, narrow create-draft POST route adoption proof, dedicated transaction-connection hardening, and one approved terminal draft transition update proof");
    expect(doc).toContain("schema-only SQL migration");
    expect(doc).toContain("Postgres draft store");
    expect(doc).toContain("store remains wired into app startup, the internal read-only GET draft route, the create-draft POST route after sanitized prepared-draft preflight, and confirm/cancel terminal transitions only after sanitized terminal-transition metadata");
    expect(doc).toContain("single account-scoped terminal transition update");
    expect(doc).toContain("store-level prepared-draft create method");
    expect(doc).toContain("draftPersistenceAllowed: false");
    expect(doc).toContain("no dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime, production flag enablement, or PHI behavior");
    expect(index).toContain("external exchange draft persistence contract");
    expect(index).toContain("Read-only GET draft route plus create-draft POST write proof and confirm/cancel terminal write proof");
  });
});
