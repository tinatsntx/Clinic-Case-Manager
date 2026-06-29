import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-final-pre-entry-packet-handoff-evidence-checklist.md";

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

describe("CaseProof pilot readiness final pre-entry packet handoff checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "final pre-entry packet handoff evidence",
      "does not hand off PHI, approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, change auth, change role/MFA enforcement, provision users, write data, create cases, send cases, exchange with labs, issue public links, upload/store attachments, download or preview attachments, call AI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, create support tickets, create incident records, run backup jobs, run restore jobs, export logs, export production lists, or change production configuration",
      "The checklist is not a runtime source of truth",
      "Final pre-entry handoff means the owner-held packet can be found, reviewed, and blocked if stale",
      "Standing implementation approval is not PHI owner GO",
      "A green local test, a green CI run, this checklist, or a final pre-entry handoff packet template alone cannot approve PHI entry",
      "After this checklist, the pre-entry dry-run rehearsal evidence checklist is now complete as a docs/static planning guard"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties final pre-entry handoff evidence to existing pilot, PHI, and security docs", () => {
    const checklist = readRepoFile(checklistPath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md",
      "docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md",
      "docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-limited-pilot-one-case-scope-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-pre-entry-dry-run-rehearsal-evidence-checklist.md",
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

    expect(readRepoFile("docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md")).toContain(
      checklistPath
    );
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the final pre-entry packet handoff evidence as metadata-only proof before any pilot entry"
    );
    expect(readRepoFile("docs/caseproof-pilot-readiness-pre-entry-dry-run-rehearsal-evidence-checklist.md")).toContain(
      checklistPath
    );
  });

  it("requires explicit final pre-entry handoff fields", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "final pre-entry packet handoff label",
      "handoff coordinator",
      "final packet owner",
      "owner decision artifact label",
      "clinical evidence owner",
      "technical evidence owner",
      "security/compliance evidence owner",
      "support/on-call evidence owner",
      "final pre-entry review date",
      "handoff window",
      "exact feature commit and CI evidence label",
      "exact PHI production gate pass label",
      "owner go/no-go packet artifact label",
      "one-case scope artifact label",
      "BAA/vendor posture artifact label",
      "backup/restore and log-review artifact label",
      "role/MFA readiness artifact label",
      "support/on-call artifact label",
      "final smoke evidence label",
      "fresh backup or snapshot label",
      "rollback, stop-entry, and resume evidence label",
      "evidence freshness window",
      "artifact storage location label",
      "no-PHI-in-repo attestation label",
      "approved handoff status label: `HANDOFF_READY`, `BLOCKED`, or `DEFERRED`",
      "final pre-entry handoff readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires metadata-only final pre-entry handoff matrix rows", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "The owner-held final pre-entry handoff packet matrix must include one metadata-only row for each required evidence domain",
      "evidence artifact label",
      "source checklist",
      "owner role",
      "receiving owner role",
      "required freshness window",
      "review date",
      "`PASS`, `BLOCKED`, or `DEFERRED` status",
      "blocker label",
      "dependency labels",
      "allowed next action label",
      "disallowed next action label",
      "owner-held storage label",
      "final handoff disposition",
      "must not contain the owner-held packet, real case details, patient details, lab contact details, staff roster, screenshots, raw logs, raw payloads, signatures, production gate env files, credentialed links, or PHI"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires prior checklist completion, owner packet, exact evidence labels, one-case scope, and no-PHI controls", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "every prior CaseProof pilot-readiness checklist is complete and owner-reviewed",
      "the owner go/no-go packet exists as an owner-held metadata-only artifact label",
      "the final pre-entry handoff packet is recorded outside this repository as a metadata-only artifact label",
      "the final pre-entry packet index includes all source checklist labels and no raw evidence payloads",
      "the latest local verification label and hosted CI evidence label match the exact feature commit labels under review",
      "the PHI production resource gate pass label is tied to the exact owner-reviewed environment labels",
      "exactly one doctor-office account, one lab or route target, one route-type label, and one case slot remain approved",
      "the one-case cap is explicit and owner-reviewed",
      "final smoke, fresh backup/snapshot, backup/restore, log-review, role/MFA, support/on-call, BAA/vendor, one-case scope, owner go/no-go, stop-entry, rollback, and resume evidence are complete",
      "owner-held artifact locations are named as labels only and kept outside git",
      "the no-PHI-in-repo attestation covers this repository, docs, tests, logs, screenshots, exports, backups, env files, and handoff notes",
      "dev, staging, synthetic, rehearsal, prod-rehearsal, and PHI production labels are not mixed",
      "final pre-entry handoff readiness does not override the owner decision label `GO`, `NO-GO`, or `DEFER`",
      "any future PHI entry still requires a current owner-held GO decision and a current PHI production gate `PASS`"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on stale artifacts, conflicting packets, unsafe scope, production drift, and PHI leakage", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "handoff coordinator, final packet owner, clinical evidence owner, technical evidence owner, security/compliance evidence owner, support/on-call evidence owner, or receiving owner role is missing",
      "any required evidence artifact is missing, stale, oral-only, ambiguous, unreviewed, broader than the approved pilot scope, or stored with real identifiers in the repository",
      "the owner decision artifact is missing, stale, conflicting, not one of `GO`, `NO-GO`, or `DEFER`, or treated as reusable approval for unrelated work",
      "the final pre-entry packet index conflicts with the owner go/no-go packet, one-case scope, PHI production resource gate, final smoke, backup/snapshot, role/MFA, support/on-call, BAA/vendor, stop-entry, rollback, or resume evidence",
      "the latest local or hosted CI evidence label is missing, stale, failed, tied to a different feature commit, or treated as PHI owner GO",
      "more than one case, account, lab, route target, route-type label, case-intake method, active pilot window, owner decision, or final packet owner is approved",
      "the PHI production resource gate has not passed for the exact owner-reviewed environment labels",
      "the target environment labels reference dev, staging, test, synthetic, rehearsal, prod-rehearsal, or any non-PHI production resource",
      "owner-held artifact storage is unclear, public, credentialed through a committed link, or only available as an oral statement",
      "the handoff would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, production env files, tokens, credentialed URLs, database URLs, signatures, exports, backups, or PHI",
      "a future AI, attachment, delivery, public-link, live lookup, lab onboarding, lab exchange, lab acceptance, status-event write, production list, or operational routing action is implied by the handoff",
      "support cannot stop entry, rollback, resume, or identify the on-call owner within the approved window",
      "VA/commercial mixing is possible from the proposed account, lab, route, case, support, operator, packet, or owner-held evidence scope",
      "client-supplied `accountId`, `labId`, route, packet, or shortcut fields could override server-held scope",
      "final pre-entry handoff depends on a runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, or production flag change that is not separately implemented and owner-reviewed"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps the checklist from approving runtime behavior, PHI entry, pilot start, writes, sends, exports, jobs, or vendor actions", () => {
    const checklist = readRepoFile(checklistPath);

    for (const forbiddenApproval of [
      "production flag enablement",
      "PHI entry",
      "pilot start",
      "final owner GO",
      "auth integration changes",
      "role/MFA enforcement changes",
      "user provisioning",
      "Entra app assignment changes",
      "emergency access activation",
      "public/no-login links",
      "live lab lookup",
      "lab onboarding",
      "lab exchange",
      "lab acceptance",
      "status-event writes",
      "write paths",
      "case creation",
      "automatic sends",
      "missing-info draft sends",
      "exports or production list generation",
      "uploads, downloads, previews, or attachment storage",
      "AI/model calls",
      "OCR, prompt, response, or AI-result storage",
      "runtime alert creation",
      "notification sends",
      "follow-up scheduling",
      "escalation action",
      "work assignment",
      "resolution action",
      "closure action",
      "archive action",
      "remake/rework event writes",
      "support ticket creation",
      "incident record creation",
      "backup job creation",
      "restore job execution",
      "log export or retention job execution",
      "account switching runtime",
      "account-scoped case filtering",
      "operational routing decisions",
      "paid/destructive/vendor actions"
    ]) {
      expect(checklist).toContain(forbiddenApproval);
    }
  });

  it("keeps final pre-entry handoff planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-final-pre-entry-packet-handoff|caseProofPilotReadinessFinalPreEntryPacketHandoff|pilotReadinessFinalPreEntryPacketHandoff|CASEPROOF_PILOT_FINAL_PRE_ENTRY_HANDOFF|FINAL_PRE_ENTRY_HANDOFF_ENABLED|pilotFinalPreEntryHandoffAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 409 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness final pre-entry packet handoff evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 409 current local status");
    expect(status).toContain("final pre-entry packet handoff evidence checklist planning");
  });
});
