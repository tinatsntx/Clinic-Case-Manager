import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md";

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

describe("CaseProof pilot readiness support/on-call ownership checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration",
      "The checklist is not a runtime source of truth",
      "owner-reviewed support evidence",
      "Standing implementation approval is not PHI owner GO",
      "A green local test, a green CI run, a named support owner, a support window, or this checklist alone cannot approve PHI entry",
      "After this checklist, the limited-pilot one-case scope evidence checkpoint is now complete as a docs/static planning guard"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties support/on-call ownership to existing pilot, PHI, and security docs", () => {
    const checklist = readRepoFile(checklistPath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md",
      "docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md",
      "docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md",
      "docs/caseproof-limited-pilot-gate.md",
      "docs/caseproof-limited-pilot-owner-review.md",
      "docs/web-sync/phi-pilot-go-no-go.md",
      "docs/web-sync/phi-production-runbook.md",
      "docs/web-sync/security-and-compliance-checklist.md",
      "docs/web-sync/risk-register.md",
      "scripts/web-sync-phi-production-gate.mjs"
    ]) {
      expect(checklist).toContain(reference);
    }

    expect(readRepoFile("docs/caseproof-limited-pilot-gate.md")).toContain("support owner assigned");
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Make support/on-call, escalation, and evidence review responsibilities explicit before pilot entry"
    );
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain("Support/on-call owner assigned");
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain("support/on-call ownership");
  });

  it("requires explicit support, on-call, escalation, rollback, resume, and evidence fields", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "pilot support owner",
      "primary on-call owner",
      "backup on-call owner",
      "escalation owner",
      "incident commander or incident-response owner",
      "rollback owner",
      "resume authority owner",
      "clinical owner",
      "technical owner",
      "access and log-review owner",
      "communications owner",
      "evidence owner",
      "stop-entry authority",
      "rollback authority",
      "approved support coverage window",
      "approved time zone",
      "after-hours boundary",
      "expected first-response window",
      "expected escalation window",
      "contact channel label, without committing phone numbers, emails, chat URLs, or credentialed links",
      "escalation path label",
      "emergency access and revocation path label",
      "support runbook location label",
      "decision log location label",
      "incident severity labels",
      "kill-criteria mapping to `docs/caseproof-limited-pilot-gate.md`",
      "owner-held evidence artifact label",
      "final support/on-call readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires metadata-only pilot support matrix rows without committing the support roster", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "scenario label",
      "severity label",
      "detection source label, such as owner report, smoke result, health check, audit review, or log review",
      "first responder role",
      "escalation owner",
      "stop condition",
      "stop-entry owner",
      "rollback path label",
      "resume authority",
      "communication boundary",
      "approved communication audience label",
      "evidence to collect, limited to metadata-only proof",
      "response window",
      "after-hours handling label",
      "fallback workflow label",
      "final readiness result",
      "The committed repository may record only scenario labels, owner-role labels, PASS/FAIL summaries, counts, dates, support windows, and owner-held artifact labels",
      "must not contain the support roster itself"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on missing owners, stale coverage, unresolved authority, unsafe communications, and runtime-dependent support", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "pilot support owner, primary on-call owner, backup on-call owner, escalation owner, incident-response owner, rollback owner, resume authority, communications owner, access/log-review owner, or evidence owner is missing",
      "support coverage is missing, stale, oral-only, ambiguous, not reachable, broader than the approved pilot scope, or stored as a roster in the repository",
      "the owner cannot identify who pauses pilot entry, investigates, communicates, rolls back, collects evidence, and approves resume",
      "stop-entry authority, rollback authority, or resume authority is missing or conflicts with the approved owner GO package",
      "after-hours handling is unresolved for the approved pilot window",
      "escalation depends on runtime alerts, notifications, scheduling, work assignment, or dispatch behavior that is not implemented and owner-reviewed",
      "contact details, calendar invites, chat links, staff names, customer names, screenshots, raw logs, support transcripts, tokens, credentialed URLs, real identifiers, or PHI would need to be committed",
      "support evidence is not tied to the BAA/vendor, backup/log, role/MFA, PHI production gate, and limited-pilot kill criteria",
      "communications would include raw PHI, patient identifiers, case notes, OCR text, attachments, prompts, model responses, or raw request/response payloads",
      "a support, platform, admin, or break-glass path could bypass owner GO, account isolation, role/MFA, backup/log review, or production gates"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps the checklist from approving support runtime, notifications, escalation action, writes, jobs, exports, or PHI entry", () => {
    const checklist = readRepoFile(checklistPath);

    for (const forbiddenApproval of [
      "production flag enablement",
      "PHI entry",
      "pilot start",
      "auth integration changes",
      "role/MFA enforcement changes",
      "user provisioning",
      "Entra app assignment changes",
      "emergency access activation",
      "runtime alert creation",
      "notification sends",
      "follow-up scheduling",
      "escalation action",
      "work assignment",
      "support ticket creation",
      "incident record creation",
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
      "paid/destructive/vendor actions",
      "backup job creation",
      "restore job execution",
      "log export or retention job execution"
    ]) {
      expect(checklist).toContain(forbiddenApproval);
    }
  });

  it("keeps support/on-call planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-support-on-call-ownership|caseProofPilotReadinessSupportOnCall|pilotReadinessSupportOnCall|CASEPROOF_PILOT_SUPPORT_ON_CALL|SUPPORT_ON_CALL_ENABLED|pilotSupportOnCallAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 406 historical planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness support/on-call ownership evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 406 previous local status");
    expect(status).toContain("support/on-call ownership evidence checklist planning");
  });
});
