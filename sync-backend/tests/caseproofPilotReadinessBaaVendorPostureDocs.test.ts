import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const postureDocPath = "docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md";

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

describe("CaseProof pilot readiness BAA/vendor posture checklist", () => {
  it("keeps the posture checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(postureDocPath))).toBe(true);

    const posture = readRepoFile(postureDocPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration",
      "Standing implementation approval is not PHI owner GO",
      "The checklist is not a runtime source of truth",
      "A green local test, a green CI run, or this checklist alone cannot approve PHI entry",
      "After this checklist, the next safe pilot-readiness slice should stay docs/static"
    ]) {
      expect(posture).toContain(phrase);
    }
  });

  it("ties vendor posture to the existing limited-pilot and PHI go/no-go package", () => {
    const posture = readRepoFile(postureDocPath);

    for (const reference of [
      "docs/caseproof-limited-pilot-gate.md",
      "docs/caseproof-limited-pilot-owner-review.md",
      "docs/web-sync/phi-pilot-go-no-go.md",
      "docs/web-sync/phi-production-runbook.md",
      "deploy/render/web-sync-phi-production.yaml",
      "scripts/web-sync-phi-production-gate.mjs"
    ]) {
      expect(posture).toContain(reference);
    }

    expect(readRepoFile("docs/caseproof-limited-pilot-gate.md")).toContain("BAA/vendor posture confirmed");
    expect(readRepoFile("docs/caseproof-limited-pilot-owner-review.md")).toContain(
      "BAA/vendor posture owner"
    );
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(
      "BAA/HIPAA vendor posture confirmed"
    );
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "Confirm BAA/HIPAA/vendor posture"
    );
  });

  it("requires explicit vendor categories, evidence fields, and fail-closed pilot-readiness controls", () => {
    const posture = readRepoFile(postureDocPath);

    for (const required of [
      "hosting and managed database provider",
      "Microsoft Entra / Microsoft 365 identity provider",
      "logs, monitoring, alerting, diagnostics, and support-access tooling",
      "backup, restore, snapshot, retention, and disaster-recovery tooling",
      "future email, delivery, public-link, lab-exchange, attachment, file-storage, OCR, AI, or subprocess vendor",
      "vendor or service category",
      "covered service boundary",
      "BAA/HIPAA posture status",
      "allowed data classes",
      "explicitly disallowed data classes",
      "encryption at rest and in transit posture",
      "access-control and MFA posture",
      "subprocessor or connected-service review status",
      "log retention and log access boundary",
      "backup/restore retention boundary",
      "breach notification and incident-support posture",
      "review date",
      "renewal or re-review date",
      "BAA/vendor posture is unknown, expired, missing, oral-only, ambiguous, or outside the pilot service boundary",
      "PHI could enter a synthetic, rehearsal, staging, development, or mixed database",
      "future AI, attachment, delivery, public-link, or lab-exchange vendor is implied by general approval"
    ]) {
      expect(posture).toContain(required);
    }
  });

  it("keeps the posture checklist from approving pilot start, writes, sends, uploads, AI, exchange, or PHI behavior", () => {
    const posture = readRepoFile(postureDocPath);

    for (const forbiddenApproval of [
      "production flag enablement",
      "PHI entry",
      "pilot start",
      "public/no-login links",
      "lab exchange",
      "lab acceptance",
      "status-event writes",
      "write paths",
      "automatic sends",
      "uploads, downloads, previews, or attachment storage",
      "AI/model calls",
      "OCR, prompt, response, or AI-result storage",
      "account switching runtime",
      "account-scoped case filtering",
      "operational routing decisions",
      "paid/destructive/vendor actions"
    ]) {
      expect(posture).toContain(forbiddenApproval);
    }
  });

  it("keeps pilot-readiness posture planning out of runtime, config, route, client, deploy, and native surfaces", () => {
    const runtimeFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "sync-backend/Dockerfile",
      "web/Dockerfile",
      "web/nginx.conf",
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
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"])
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /caseproof-pilot-readiness-baa-vendor-posture|caseProofPilotReadiness|pilotReadinessBaaVendor|BAA_VENDOR_POSTURE_ENABLED|CASEPROOF_PILOT_READINESS|pilotReadinessAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 403 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness BAA/vendor posture checklist planning");
    expect(roadmap).toContain(postureDocPath);
    expect(status).toContain("Slice 403 previous local status");
    expect(status).toContain("BAA/vendor posture checklist planning");
  });
});
