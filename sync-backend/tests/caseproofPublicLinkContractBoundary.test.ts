import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractFile = "sync-backend/src/platform/caseProofPublicLinkContract.ts";

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx", ".mjs", ".js", ".sql"]): string[] {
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

describe("CaseProof public-link contract boundary", () => {
  it("keeps the public-link contract pure and runtime-unwired", () => {
    const backendRuntimeFiles = [
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db")
    ];
    const webRuntimeFiles = sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/"));

    expect(matchingFiles(backendRuntimeFiles, /caseProofPublicLink|PublicLinkContract|publicLinkContract/u)).toEqual([]);
    expect(matchingFiles(webRuntimeFiles, /caseProofPublicLink|PublicLinkContract|publicLinkContract/u)).toEqual([]);
  });

  it("does not implement a public-link flag, route, migration, storage, token generation, or UI", () => {
    const contract = readRepoFile(contractFile);
    const runtimeAndConfigFiles = [
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/db/migrations")
    ];

    expect(matchingFiles(runtimeAndConfigFiles, /CASEPROOF_PUBLIC_LINKS_ENABLED|caseproof_public_links|publicLinkToken|public_link_token/u)).toEqual([]);
    expect(contract).not.toMatch(/randomUUID|crypto|createHash|jwt|sign\(|verify\(|new URL|fetch\(|app\.|fastify|SELECT|INSERT|UPDATE|DELETE|localStorage|sessionStorage/u);
    expect(contract).not.toMatch(/tokenIncluded|payloadIncluded|credentialedUrl|storageRef|base64|modelCall|ocr|aiResult|PHI/u);
  });

  it("documents the contract as non-issuance and keeps the next runtime gate separate", () => {
    const doc = readRepoFile("docs/caseproof-public-link-contract.md");

    expect(doc).toContain("Pure contract only");
    expect(doc).toContain("does not issue, redeem, persist, render, email, text, or expose any link");
    expect(doc).toContain("linkIssuanceAllowed: false");
    expect(doc).toContain("publicAccessEnabled: false");
    expect(doc).toContain("urlGenerated: false");
    expect(doc).toContain("persistenceAllowed: false");
    expect(doc).toContain("sendAllowed: false");
    expect(doc).toContain("Attachment/photo contract");
  });
});
