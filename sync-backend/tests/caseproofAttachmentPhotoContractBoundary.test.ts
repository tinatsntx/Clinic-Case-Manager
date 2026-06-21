import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractFile = "sync-backend/src/platform/caseProofAttachmentPhotoContract.ts";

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

describe("CaseProof attachment/photo contract boundary", () => {
  it("keeps the attachment/photo contract pure and runtime-unwired", () => {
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
    const iosRuntimeFiles = [
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"])
    ];
    const deployAndAutomationFiles = [
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"])
    ];
    const caseProofAttachmentPattern = /caseProofAttachment|AttachmentPhotoContract|attachmentPhotoContract|CASEPROOF_ATTACHMENTS_ENABLED|caseproof_attachments|caseproof_attachment|case_proof_attachment/u;

    expect(matchingFiles(backendRuntimeFiles, caseProofAttachmentPattern)).toEqual([]);
    expect(matchingFiles(webRuntimeFiles, caseProofAttachmentPattern)).toEqual([]);
    expect(matchingFiles(iosRuntimeFiles, caseProofAttachmentPattern)).toEqual([]);
    expect(matchingFiles(deployAndAutomationFiles, caseProofAttachmentPattern)).toEqual([]);
  });

  it("does not implement an attachment flag, route, migration, storage, upload, download, or UI", () => {
    const contract = readRepoFile(contractFile);
    const runtimeAndConfigFiles = [
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      "project.yml",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/db/migrations"),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"])
    ];

    expect(
      matchingFiles(
        runtimeAndConfigFiles,
        /CASEPROOF_ATTACHMENTS_ENABLED|CASEPROOF_ATTACHMENT|caseproof_attachments|caseproof_attachment|case_proof_attachment/u
      )
    ).toEqual([]);
    expect(contract).not.toMatch(/randomUUID|crypto|createHash|jwt|sign\(|verify\(|new URL|fetch\(|app\.|fastify|SELECT|INSERT|UPDATE|DELETE|localStorage|sessionStorage/u);
    expect(contract).not.toMatch(/FormData|FileReader|Blob|Buffer|readFile|writeFile|createReadStream|createWriteStream|multipart/u);
    expect(contract).not.toMatch(/rawPayload|imageBase64|photoBase64|fileBytes|attachmentBytes|photoBytes|objectKey|storageKey|credentialedUrl|publicUrl|signedUrl|ocr|aiResult|PHI/u);
  });

  it("documents the contract as non-storage and keeps the next runtime gate separate", () => {
    const doc = readRepoFile("docs/caseproof-attachment-photo-contract.md");

    expect(doc).toContain("Pure contract only");
    expect(doc).toContain("does not upload, download, persist, render, preview, transform, scan, store, or expose any attachment or photo");
    expect(doc).toContain("uploadAllowed: false");
    expect(doc).toContain("downloadAllowed: false");
    expect(doc).toContain("storageAllowed: false");
    expect(doc).toContain("previewAllowed: false");
    expect(doc).toContain("persistenceAllowed: false");
    expect(doc).toContain("publicAccessEnabled: false");
    expect(doc).toContain("aiProcessingAllowed: false");
    expect(doc).toContain("AI runtime gate after this pure contract is implemented separately");
    expect(doc).toContain("Limited pilot gate");
  });
});
