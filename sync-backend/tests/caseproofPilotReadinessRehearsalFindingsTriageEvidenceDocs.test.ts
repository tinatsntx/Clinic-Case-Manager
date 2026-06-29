import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-rehearsal-findings-triage-evidence-checklist.md";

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

describe("CaseProof pilot readiness rehearsal findings triage checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "rehearsal findings triage evidence",
      "does not triage real PHI, approve PHI entry, start a pilot, run a rehearsal, enable a feature flag, create a route, create UI, change auth, change role/MFA enforcement, provision users, write data, create cases, send cases, exchange with labs, issue public links, upload/store attachments, download or preview attachments, call AI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, create support tickets, create incident records, run backup jobs, run restore jobs, export logs, export production lists, resolve findings, close findings, archive findings, or change production configuration",
      "The checklist is not a finding tracker, ticket queue, incident system, runtime triage tool, remediation plan, or pilot approval",
      "Rehearsal findings triage means the owner can review a metadata-only list",
      "Standing implementation approval is not PHI owner GO",
      "A green local test, a green CI run, this checklist, or a findings triage template alone cannot approve PHI entry",
      "After this checklist, the docs/static rehearsal findings remediation scope evidence checklist is captured"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties rehearsal findings triage evidence to existing pilot, PHI, and security docs", () => {
    const checklist = readRepoFile(checklistPath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md",
      "docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md",
      "docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-limited-pilot-one-case-scope-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-final-pre-entry-packet-handoff-evidence-checklist.md",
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

    expect(readRepoFile("docs/caseproof-pilot-readiness-pre-entry-dry-run-rehearsal-evidence-checklist.md")).toContain(
      checklistPath
    );
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the rehearsal findings triage evidence as metadata-only proof before any pilot entry"
    );
  });

  it("requires explicit rehearsal findings triage fields", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "rehearsal findings triage label",
      "triage coordinator",
      "findings recorder",
      "owner triage reviewer role",
      "clinical triage reviewer role",
      "technical triage reviewer role",
      "security/compliance triage reviewer role",
      "support/on-call triage reviewer role",
      "source dry-run rehearsal artifact label",
      "source dry-run matrix row label",
      "exact feature commit and CI evidence label",
      "exact PHI production gate pass label",
      "owner go/no-go packet artifact label",
      "final pre-entry packet handoff artifact label",
      "one-case scope artifact label",
      "pre-entry dry-run rehearsal artifact label",
      "finding category label",
      "finding severity label: `BLOCKER`, `MAJOR`, `MINOR`, or `INFO`",
      "finding disposition label: `BLOCK_ENTRY`, `DEFER_ENTRY`, `ACCEPT_FOR_LATER_SCOPED_FIX`, or `NO_ACTION_METADATA_ONLY`",
      "stop-entry impact label",
      "rollback impact label",
      "resume impact label",
      "no-write/no-send impact label",
      "no-PHI-in-repo attestation label",
      "owner-held finding evidence storage label",
      "follow-up slice required label",
      "approved triage status label: `TRIAGE_READY`, `BLOCKED`, or `DEFERRED`",
      "rehearsal findings triage readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires metadata-only rehearsal findings triage matrix rows", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "The owner-held rehearsal findings triage matrix must include one metadata-only row for each dry-run finding or explicit no-finding domain",
      "finding label",
      "source rehearsal step label",
      "source checklist path",
      "finding category",
      "finding severity",
      "finding disposition",
      "owner reviewer role",
      "evidence label",
      "required freshness window",
      "`PASS`, `BLOCKED`, or `DEFERRED` triage status",
      "blocker label",
      "dependency labels",
      "stop-entry decision label",
      "rollback decision label",
      "resume decision label",
      "follow-up slice label",
      "no-write/no-send proof label",
      "no-PHI-in-repo proof label",
      "owner-held storage label",
      "triage disposition",
      "must not contain the owner-held findings packet, raw finding evidence, real case details, patient details, lab contact details, staff roster, screenshots, raw logs, raw payloads, signatures, production gate env files, credentialed links, remediation notes with real identifiers, exports, backups, or PHI"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires triage controls for finding severity, disposition, one-case scope, and no-write proof", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "the pre-entry dry-run rehearsal artifact exists as an owner-held metadata-only artifact label",
      "the dry-run findings packet is recorded outside this repository as a metadata-only artifact label",
      "every dry-run finding has a severity label, disposition label, owner reviewer role, and source rehearsal step label",
      "every `BLOCKER` or `MAJOR` finding maps to `BLOCK_ENTRY` unless a later owner-held packet explicitly records why it is not entry-blocking",
      "any `ACCEPT_FOR_LATER_SCOPED_FIX` finding names a later follow-up slice label and explicitly states that it does not permit PHI pilot entry by itself",
      "the latest local verification label and hosted CI evidence label match the exact feature commit labels under review",
      "the PHI production resource gate pass label is tied to the exact owner-reviewed environment labels",
      "exactly one doctor-office account, one lab or route target, one route-type label, and one case slot remain approved",
      "the no-write/no-send attestation covers routes, stores, API clients, UI controls, jobs, scripts, migrations, exports, backups, logs, and handoff notes",
      "dev, staging, synthetic, rehearsal, prod-rehearsal, and PHI production labels are not mixed",
      "stop-entry, rollback, and resume labels are reviewed for every `BLOCK_ENTRY` or `DEFER_ENTRY` disposition",
      "no production list, export, send path, backup job, restore job, log export, notification, alert, follow-up, escalation, work assignment, resolution, closure, archive, or remake/rework event is created by triage",
      "any future PHI entry still requires a current owner-held GO decision, a current PHI production gate `PASS`, and no unresolved entry-blocking findings"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on stale artifacts, unsafe findings disposition, production drift, and PHI leakage", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "triage coordinator, findings recorder, owner triage reviewer role, clinical triage reviewer role, technical triage reviewer role, security/compliance triage reviewer role, support/on-call triage reviewer role, or stop-entry owner is missing",
      "the source dry-run rehearsal artifact is missing, stale, oral-only, ambiguous, unreviewed, broader than the approved pilot scope, or stored with real identifiers in the repository",
      "any finding lacks a severity, disposition, source rehearsal step, owner reviewer role, or owner-held evidence label",
      "any finding marked `BLOCKER` or `MAJOR` is treated as non-blocking without an owner-held metadata-only rationale label",
      "any `ACCEPT_FOR_LATER_SCOPED_FIX` finding is treated as resolved, closed, assigned, archived, or safe for PHI pilot entry without a separate verified remediation slice",
      "the owner decision artifact is missing, stale, conflicting, not one of `GO`, `NO-GO`, or `DEFER`, or treated as reusable approval for unrelated work",
      "the findings triage packet conflicts with the owner go/no-go packet, final pre-entry handoff packet, one-case scope, PHI production resource gate, backup/snapshot, role/MFA, support/on-call, BAA/vendor, stop-entry, rollback, resume, or dry-run rehearsal evidence",
      "the latest local or hosted CI evidence label is missing, stale, failed, tied to a different feature commit, or treated as PHI owner GO",
      "more than one case, account, lab, route target, route-type label, case-intake method, active pilot window, owner decision, dry-run packet, findings packet, or triage owner is approved",
      "the PHI production resource gate has not passed for the exact owner-reviewed environment labels",
      "owner-held artifact storage is unclear, public, credentialed through a committed link, or only available as an oral statement",
      "triage would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, production env files, tokens, credentialed URLs, database URLs, signatures, remediation notes with real identifiers, exports, backups, or PHI",
      "a future AI, attachment, delivery, public-link, live lookup, lab onboarding, lab exchange, lab acceptance, status-event write, production list, support ticket, incident record, or operational routing action is implied by triage",
      "VA/commercial mixing is possible from the proposed account, lab, route, case, support, operator, packet, rehearsal, findings, triage, or owner-held evidence scope",
      "client-supplied `accountId`, `labId`, route, packet, finding, triage, or shortcut fields could override server-held scope",
      "rehearsal findings triage depends on a runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, or production flag change that is not separately implemented and owner-reviewed"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps the checklist from approving runtime behavior, PHI entry, pilot start, findings fixes, writes, sends, jobs, or vendor actions", () => {
    const checklist = readRepoFile(checklistPath);

    for (const forbiddenApproval of [
      "production flag enablement",
      "PHI entry",
      "pilot start",
      "final owner GO",
      "dry-run execution",
      "findings remediation",
      "finding resolution",
      "finding closure",
      "finding archive",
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

  it("keeps rehearsal findings triage planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-rehearsal-findings-triage|caseProofPilotReadinessRehearsalFindingsTriage|pilotReadinessRehearsalFindingsTriage|CASEPROOF_PILOT_REHEARSAL_FINDINGS_TRIAGE|REHEARSAL_FINDINGS_TRIAGE_ENABLED|pilotRehearsalFindingsTriageAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 411 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness rehearsal findings triage evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 411 current local status");
    expect(status).toContain("rehearsal findings triage evidence checklist planning");
  });
});
