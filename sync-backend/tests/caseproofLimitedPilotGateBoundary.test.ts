import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const gateFile = "sync-backend/src/platform/caseProofLimitedPilotGate.ts";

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

describe("CaseProof limited pilot gate boundary", () => {
  it("keeps the limited pilot gate pure and runtime-unwired", () => {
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
        /caseProofLimitedPilotGate|CaseProofLimitedPilotGate|CASEPROOF_LIMITED_PILOT|caseproof_limited_pilot|caseproof_pilot_runs|pilotStartAllowed|productionPhiEntryAllowed:\s*true|CASEPROOF_.*PILOT/u
      )
    ).toEqual([]);
  });

  it("does not implement pilot start, routes, flags, writes, UI, sends, storage, or AI", () => {
    const gate = readRepoFile(gateFile);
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
        /CASEPROOF_LIMITED_PILOT_ENABLED|CASEPROOF_CASE_PACKETS_ENABLED|CASEPROOF_ROUTING_ENABLED|CASEPROOF_PUBLIC_LINKS_ENABLED|CASEPROOF_ATTACHMENTS_ENABLED|CASEPROOF_AI_REVIEW_ENABLED|CASEPROOF_.*PILOT|caseproof_limited_pilot|caseproof_pilot_runs/u
      )
    ).toEqual([]);
    expect(gate).not.toMatch(/fetch\(|OpenAI|OPENAI|AI_PROXY|AIProxy|app\.|fastify|randomUUID|crypto|SELECT|INSERT|UPDATE|DELETE|localStorage|sessionStorage/u);
    expect(gate).not.toMatch(/patient|caseNote|ocrText|imageBase64|base64|fileBytes|storageRef|credentialedUrl|publicUrl|signedUrl|rawPrompt|rawResponse|providerPayload/u);
  });

  it("keeps approved CaseProof routes scoped and does not add pilot route surfaces", () => {
    const routeRuntimeFiles = [
      "sync-backend/src/app.ts",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      ...sourceFilesUnder("sync-backend/src/routes", [".ts"])
    ];

    expect(matchingFiles(routeRuntimeFiles, /\/v1\/caseproof/u)).toEqual([
      "sync-backend/src/routes/caseProofAccountScopes.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts",
      "sync-backend/src/routes/caseProofPacketReadiness.ts",
      "sync-backend/src/routes/caseProofSyntheticTrialWorkspace.ts",
      "sync-backend/src/routes/caseProofSyntheticVision.ts",
      "web/src/api/client.ts"
    ]);
    const nonExternalExchangeRouteRuntimeFiles = routeRuntimeFiles.filter(
      (relativePath) => relativePath !== "sync-backend/src/routes/caseProofExternalExchange.ts"
    );
    expect(
      matchingFiles(
        nonExternalExchangeRouteRuntimeFiles,
        /(?:post|put|patch|delete)\s*\(\s*["']\/v1\/caseproof|\/v1\/caseproof\/[^"']*pilot/u
      )
    ).toEqual([]);
  });

  it("keeps web and native clients free of pilot-start UI, sends, uploads, public links, storage, and AI calls", () => {
    const clientFiles = [
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"])
    ];

    expect(
      matchingFiles(
        clientFiles,
        /caseProofLimitedPilot|CASEPROOF_LIMITED_PILOT|pilotStart|startPilot|start pilot|enablePilot|enable pilot|uploadAttachment|attachmentStorage|sendCase|labExchange|localStorage\.setItem\(["'][^"']*pilot|sessionStorage\.setItem\(["'][^"']*pilot/iu
      )
    ).toEqual([]);

    const allowedDisabledPublicLinkLines = new Map<string, ReadonlySet<string>>([
      [
        "web/src/api/client.ts",
        new Set(['"publicLink",', 'source.publicLink !== "disabled" ||', 'publicLink: "disabled",'])
      ],
      ["web/src/api/syntheticTrialWorkspace.test.ts", new Set(['publicLink: "disabled",'])],
      ["web/src/types.ts", new Set(['publicLink: "disabled";'])]
    ]);
    const unexpectedPublicLinkLines = clientFiles.flatMap((relativePath) =>
      readRepoFile(relativePath)
        .split(/\r?\n/u)
        .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
        .filter(({ line }) => line.includes("publicLink"))
        .filter(({ line }) => !allowedDisabledPublicLinkLines.get(relativePath)?.has(line))
        .map(({ lineNumber }) => `${relativePath}:${lineNumber}`)
    );
    expect(unexpectedPublicLinkLines).toEqual([]);

    const allowedAiRuntimeLines = new Map<string, ReadonlySet<string>>([
      [
        "web/src/api/client.ts",
        new Set(['"aiRuntime"', 'source.aiRuntime !== "excluded"', 'aiRuntime: "excluded"'])
      ],
      ["web/src/api/syntheticTrialWorkspace.test.ts", new Set(['aiRuntime: "excluded"'])],
      ["web/src/domain/caseProofSyntheticTrialInvitePreview.ts", new Set(['aiRuntime: "excluded"'])],
      ["web/src/types.ts", new Set(['aiRuntime: "excluded";'])]
    ]);
    const unexpectedAiRuntimeLines = clientFiles.flatMap((relativePath) =>
      readRepoFile(relativePath)
        .split(/\r?\n/u)
        .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
        .filter(({ line }) => line.includes("aiRuntime"))
        .filter(({ line }) => !allowedAiRuntimeLines.get(relativePath)?.has(line))
        .map(({ lineNumber }) => `${relativePath}:${lineNumber}`)
    );
    expect(unexpectedAiRuntimeLines).toEqual([]);
  });

  it("documents the gate as non-runtime and keeps real pilot start blocked", () => {
    const doc = readRepoFile("docs/caseproof-limited-pilot-gate.md");

    expect(doc).toContain("Pure gate only");
    expect(doc).toContain("does not start a pilot, permit PHI entry, enable a production flag, register a route, create UI, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration");
    expect(doc).toContain("pilotStartAllowed: false");
    expect(doc).toContain("productionPhiEntryAllowed: false");
    expect(doc).toContain("writesAllowed: false");
    expect(doc).toContain("routeEnablementAllowed: false");
    expect(doc).toContain("featureFlagEnablementAllowed: false");
    expect(doc).toContain("labExchangeAllowed: false");
    expect(doc).toContain("publicLinkAllowed: false");
    expect(doc).toContain("attachmentStorageAllowed: false");
    expect(doc).toContain("aiRuntimeAllowed: false");
    expect(doc).toContain("sendAllowed: false");
    expect(doc).toContain("any real pilot remains blocked");
    expect(doc).toContain("verified-lab onboarding and live-lookup planning");

    const ownerReview = readRepoFile("docs/caseproof-limited-pilot-owner-review.md");
    expect(ownerReview).toContain("Review checklist only");
    expect(ownerReview).toContain("Standing implementation approval keeps the engineering loop moving, but it is not PHI owner GO");
    expect(ownerReview).toContain("one verified active CaseProof lab");
    expect(ownerReview).toContain("one-case cap");
  });
});
