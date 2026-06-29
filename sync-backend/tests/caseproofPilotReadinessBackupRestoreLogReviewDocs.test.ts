import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md";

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

describe("CaseProof pilot readiness backup/restore and log-review checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration",
      "The checklist is not a runtime source of truth",
      "Standing implementation approval is not PHI owner GO",
      "A green local test, a green CI run, a backup artifact, or this checklist alone cannot approve PHI entry",
      "After this checklist, the next safe pilot-readiness slice should stay docs/static"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties backup, restore, and log review to the existing PHI go/no-go package", () => {
    const checklist = readRepoFile(checklistPath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md",
      "docs/caseproof-limited-pilot-gate.md",
      "docs/caseproof-limited-pilot-owner-review.md",
      "docs/web-sync/phi-pilot-go-no-go.md",
      "docs/web-sync/phi-production-runbook.md",
      "docs/web-sync/database-backup-restore-drill.md",
      "docs/web-sync/security-and-compliance-checklist.md",
      "scripts/web-sync-db-restore-drill.mjs",
      "scripts/web-sync-phi-production-gate.mjs"
    ]) {
      expect(checklist).toContain(reference);
    }

    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain("Backup/restore owner assigned");
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain("Complete backup/restore proof");
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "They are docs/static planning guards only and do not approve PHI entry or pilot start"
    );
    expect(readRepoFile("docs/web-sync/database-backup-restore-drill.md")).toContain(
      "Record the backup file path, retention expectation, restore target database, RPO, RTO, and Owner Signoff fields"
    );
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain(
      "PHI_BACKUP_RESTORE_CONFIRMED"
    );
  });

  it("requires explicit backup, restore, and table-count evidence", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "backup owner",
      "restore owner",
      "verification owner",
      "rollback owner",
      "evidence owner",
      "source environment label",
      "source database label",
      "isolated restore target label",
      "backup provider or tool",
      "backup or snapshot artifact label",
      "backup timestamp",
      "backup retention boundary",
      "point-in-time recovery posture",
      "target RPO",
      "actual backup frequency",
      "target RTO",
      "actual restore drill duration",
      "restore operator",
      "verification operator",
      "related deploy commit",
      "restored `cdl_cases` count",
      "restored `lab_work_logs` count",
      "restored `caseproof_accounts` count",
      "restored `caseproof_account_memberships` count",
      "restored `caseproof_lab_directory_entries` count",
      "restored `caseproof_external_exchange_drafts` count",
      "restored `audit_events` count",
      "clean database or owner-approved seed-state result",
      "final backup/restore readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires explicit log-review ownership, pattern checks, and safe evidence limits", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "log review owner",
      "log access owner",
      "retention owner",
      "escalation owner",
      "incident-support owner",
      "reviewed service or log source labels",
      "review time window",
      "query or sampling method label",
      "reviewed entry count or bounded query window",
      "token, authorization header, JWT, private-key, database URL, and credentialed URL checks",
      "patient identifier, case note, OCR text, attachment, report, prompt, response, and raw payload checks",
      "PHI-shaped pattern checks",
      "diagnostic logging posture",
      "retention period",
      "access restriction posture",
      "redaction posture",
      "remediation owner for any finding",
      "final log-review readiness status",
      "Do not copy raw log lines, request bodies, response bodies, screenshots, tokens, patient identifiers, notes, OCR text, image/file names, prompts, model responses, or PHI into this repository"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on missing owners, stale backups, bad restores, unsafe logs, and committed evidence", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "backup owner, restore owner, rollback owner, log review owner, log access owner, retention owner, escalation owner, or evidence owner is missing",
      "the backup or snapshot is stale, missing, unverified, oral-only, or outside the pilot resource boundary",
      "restore proof uses the source database, a mixed database, a synthetic rehearsal database, or an unlabeled target",
      "restored counts are missing, mismatched, or cannot prove `audit_events` were preserved",
      "RPO or RTO is missing, unrealistic, or not owner-reviewed",
      "logs are unavailable, inaccessible to the approved reviewer, or outside the reviewed time window",
      "logs contain tokens, authorization headers, JWT-looking values, private keys, database URLs, credentialed URLs, raw payloads, OCR text, notes, attachments, prompts, responses, reports, patient identifiers, or PHI-shaped content",
      "diagnostic logging is enabled in a way that could expose PHI",
      "any evidence requires committing backups, raw logs, screenshots, contracts, credentialed URLs, tokens, real identifiers, or PHI",
      "the owner cannot identify who stops entry, restores data, reviews logs, and signs off before resuming after an incident"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps the checklist from approving runtime behavior, PHI entry, jobs, exports, or vendor actions", () => {
    const checklist = readRepoFile(checklistPath);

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
      "paid/destructive/vendor actions",
      "backup job creation",
      "restore job execution",
      "log export or retention job execution"
    ]) {
      expect(checklist).toContain(forbiddenApproval);
    }
  });

  it("keeps backup/log-review planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-backup-restore-log-review|caseProofPilotReadinessBackupRestoreLogReview|pilotReadinessBackupRestoreLogReview|CASEPROOF_PILOT_BACKUP_LOG_REVIEW|BACKUP_RESTORE_LOG_REVIEW_ENABLED|pilotBackupLogReviewAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 404 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness backup/restore and log-review ownership checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 404 current local status");
    expect(status).toContain("backup/restore and log-review ownership checklist planning");
  });
});
