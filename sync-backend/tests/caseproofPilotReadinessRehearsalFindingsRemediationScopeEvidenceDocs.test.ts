import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-rehearsal-findings-remediation-scope-evidence-checklist.md";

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

describe("CaseProof pilot readiness rehearsal findings remediation scope checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "rehearsal findings remediation scope evidence",
      "does not remediate findings, fix findings, resolve findings, close findings, archive findings, assign work, create tickets, create incident records, approve PHI entry, start a pilot, run a rehearsal, triage real PHI, enable a feature flag, create a route, create UI, change auth, change role/MFA enforcement, provision users, write data, create cases, send cases, exchange with labs, issue public links, upload/store attachments, download or preview attachments, call AI, create alerts, send notifications, schedule follow-ups, trigger escalation action, run backup jobs, run restore jobs, export logs, export production lists, or change production configuration",
      "The checklist is not a remediation plan, remediation implementation, ticket queue, incident system, assignment tracker, notification system, scheduling system, closure system, archive system, runtime scope tool, pilot approval, or PHI owner GO",
      "Rehearsal findings remediation scope means the owner can review whether a triaged finding has a narrow follow-up slice label",
      "Standing implementation approval is not remediation scope approval",
      "A green local test, a green CI run, this checklist, a scope label, or a findings triage template alone cannot approve PHI entry",
      "After this checklist, the docs/static rehearsal findings remediation verification evidence checklist is captured"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties remediation scope evidence to existing pilot, PHI, and security docs", () => {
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
      "docs/caseproof-pilot-readiness-rehearsal-findings-triage-evidence-checklist.md",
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

    expect(readRepoFile("docs/caseproof-pilot-readiness-rehearsal-findings-triage-evidence-checklist.md")).toContain(
      checklistPath
    );
    expect(readRepoFile("docs/caseproof-pilot-readiness-rehearsal-findings-remediation-scope-evidence-checklist.md")).toContain(
      "docs/caseproof-pilot-readiness-rehearsal-findings-remediation-verification-evidence-checklist.md"
    );
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the rehearsal findings remediation scope evidence as metadata-only proof before any pilot entry"
    );
  });

  it("requires explicit rehearsal findings remediation scope fields", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "rehearsal findings remediation scope label",
      "remediation scope coordinator",
      "findings recorder",
      "owner remediation scope reviewer role",
      "clinical remediation scope reviewer role",
      "technical remediation scope reviewer role",
      "security/compliance remediation scope reviewer role",
      "support/on-call remediation scope reviewer role",
      "source rehearsal findings triage artifact label",
      "source finding label",
      "source triage matrix row label",
      "source dry-run rehearsal artifact label",
      "exact feature commit and CI evidence label",
      "exact PHI production gate pass label",
      "owner go/no-go packet artifact label",
      "final pre-entry packet handoff artifact label",
      "one-case scope artifact label",
      "pre-entry dry-run rehearsal artifact label",
      "finding category label",
      "finding severity label: `BLOCKER`, `MAJOR`, `MINOR`, or `INFO`",
      "triage disposition label: `BLOCK_ENTRY`, `DEFER_ENTRY`, `ACCEPT_FOR_LATER_SCOPED_FIX`, or `NO_ACTION_METADATA_ONLY`",
      "proposed remediation slice label",
      "remediation surface class label: `DOCS_ONLY`, `TEST_ONLY`, `RUNTIME_DISABLED`, `RUNTIME_GATED`, `OPERATIONAL_OWNER_HELD`, or `DEFERRED_NO_CODE`",
      "remediation risk class label: `BLOCKS_ENTRY`, `DEFERRED_POST_PILOT`, `LOW_RISK_PREP`, or `NO_REMEDIATION`",
      "required verification label",
      "required rollback/backout label",
      "stop-entry impact label",
      "rollback impact label",
      "resume impact label",
      "no-write/no-send impact label",
      "no-PHI-in-repo attestation label",
      "owner-held remediation scope evidence storage label",
      "follow-up slice label",
      "approved remediation scope status label: `SCOPE_READY`, `BLOCKED`, or `DEFERRED`",
      "remediation scope readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires metadata-only remediation scope matrix rows", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "The owner-held rehearsal findings remediation scope matrix must include one metadata-only row for each triaged dry-run finding or explicit no-remediation domain",
      "finding label",
      "source triage row",
      "source rehearsal step label",
      "source checklist path",
      "finding category",
      "finding severity",
      "triage disposition",
      "proposed remediation slice",
      "remediation surface class",
      "remediation risk class",
      "owner reviewer role",
      "required tests",
      "required verification proof label",
      "rollback/backout label",
      "stop-entry decision label",
      "rollback decision label",
      "resume decision label",
      "follow-up slice label",
      "no-write/no-send proof label",
      "no-PHI-in-repo proof label",
      "owner-held storage label",
      "`SCOPE_READY`, `BLOCKED`, or `DEFERRED` remediation scope status",
      "scope disposition",
      "must not contain the owner-held findings packet, raw finding evidence, real case details, patient details, lab contact details, staff roster, screenshots, raw logs, raw payloads, signatures, production gate env files, credentialed links, remediation notes with real identifiers, exports, backups, or PHI"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires remediation scope controls for finding disposition, exactly-one scope, and no-write proof", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "the rehearsal findings triage artifact exists as an owner-held metadata-only artifact label",
      "the dry-run findings packet is recorded outside this repository as a metadata-only artifact label",
      "every triaged dry-run finding has a severity label, disposition label, source triage row, proposed remediation slice label, surface class, risk class, owner reviewer role, and required verification label",
      "every `BLOCKER` or `MAJOR` finding with `BLOCK_ENTRY` either maps to a separate future remediation slice or continues to block PHI entry",
      "any `ACCEPT_FOR_LATER_SCOPED_FIX` finding names a later follow-up slice label and explicitly states that it does not permit PHI pilot entry by itself",
      "any `NO_ACTION_METADATA_ONLY` finding names the owner-held rationale label and keeps the no-remediation boundary explicit",
      "the latest local verification label and hosted CI evidence label match the exact feature commit labels under review",
      "the PHI production resource gate pass label is tied to the exact owner-reviewed environment labels",
      "exactly one doctor-office account, one lab or route target, one route-type label, and one case slot remain approved",
      "the no-write/no-send attestation covers routes, stores, API clients, UI controls, jobs, scripts, migrations, exports, backups, logs, handoff notes, ticket systems, notification systems, and assignment systems",
      "dev, staging, synthetic, rehearsal, prod-rehearsal, and PHI production labels are not mixed",
      "stop-entry, rollback, and resume labels are reviewed for every `BLOCK_ENTRY`, `DEFER_ENTRY`, or `BLOCKS_ENTRY` remediation-scope row",
      "no production list, export, send path, backup job, restore job, log export, notification, alert, follow-up, escalation, work assignment, resolution, closure, archive, finding closure, finding archive, ticket, incident record, or remake/rework event is created by remediation scope",
      "any future PHI entry still requires a current owner-held GO decision, a current PHI production gate `PASS`, no unresolved entry-blocking findings, and separately verified remediation slices for any required fixes"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on stale artifacts, unsafe scope, production drift, and PHI leakage", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "remediation scope coordinator, findings recorder, owner remediation scope reviewer role, clinical remediation scope reviewer role, technical remediation scope reviewer role, security/compliance remediation scope reviewer role, support/on-call remediation scope reviewer role, or stop-entry owner is missing",
      "the source rehearsal findings triage artifact is missing, stale, oral-only, ambiguous, unreviewed, broader than the approved pilot scope, or stored with real identifiers in the repository",
      "any finding lacks a severity, disposition, source triage row, proposed remediation slice, surface class, risk class, owner reviewer role, required verification label, or owner-held evidence label",
      "any finding marked `BLOCKER` or `MAJOR` with `BLOCK_ENTRY` is treated as non-blocking without an owner-held metadata-only rationale label and a later verified remediation slice",
      "any `ACCEPT_FOR_LATER_SCOPED_FIX` finding is treated as resolved, closed, assigned, archived, or safe for PHI pilot entry without a separate verified remediation slice",
      "any remediation scope row is treated as implementation approval, ticket approval, work assignment, notification approval, operational routing approval, production enablement, PHI entry, pilot start, or final owner GO",
      "the owner decision artifact is missing, stale, conflicting, not one of `GO`, `NO-GO`, or `DEFER`, or treated as reusable approval for unrelated work",
      "the remediation scope packet conflicts with the findings triage packet, owner go/no-go packet, final pre-entry handoff packet, one-case scope, PHI production resource gate, backup/snapshot, role/MFA, support/on-call, BAA/vendor, stop-entry, rollback, resume, or dry-run rehearsal evidence",
      "the latest local or hosted CI evidence label is missing, stale, failed, tied to a different feature commit, or treated as PHI owner GO",
      "more than one case, account, lab, route target, route-type label, case-intake method, active pilot window, owner decision, dry-run packet, findings packet, remediation scope packet, or remediation scope owner is approved",
      "the PHI production resource gate has not passed for the exact owner-reviewed environment labels",
      "owner-held artifact storage is unclear, public, credentialed through a committed link, or only available as an oral statement",
      "remediation scope would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, production env files, tokens, credentialed URLs, database URLs, signatures, remediation notes with real identifiers, exports, backups, or PHI",
      "a future AI, attachment, delivery, public-link, live lookup, lab onboarding, lab exchange, lab acceptance, status-event write, production list, support ticket, incident record, notification, assignment, resolution, closure, archive, or operational routing action is implied by remediation scope",
      "VA/commercial mixing is possible from the proposed account, lab, route, case, support, operator, packet, rehearsal, findings, triage, remediation scope, or owner-held evidence scope",
      "client-supplied `accountId`, `labId`, route, packet, finding, triage, remediation scope, or shortcut fields could override server-held scope",
      "rehearsal findings remediation scope depends on a runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, or remediation implementation that is not separately implemented and owner-reviewed"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps remediation scope planning from approving runtime behavior, PHI entry, writes, sends, jobs, tickets, or vendor actions", () => {
    const checklist = readRepoFile(checklistPath);

    for (const forbiddenApproval of [
      "production flag enablement",
      "PHI entry",
      "pilot start",
      "final owner GO",
      "dry-run execution",
      "real PHI triage",
      "findings remediation",
      "remediation implementation",
      "finding resolution",
      "finding closure",
      "finding archive",
      "ticket creation",
      "incident record creation",
      "notification sends",
      "work assignment",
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
      "follow-up scheduling",
      "escalation action",
      "resolution action",
      "closure action",
      "archive action",
      "remake/rework event writes",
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

  it("keeps remediation scope planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-rehearsal-findings-remediation-scope|caseProofPilotReadinessRehearsalFindingsRemediationScope|pilotReadinessRehearsalFindingsRemediationScope|CASEPROOF_PILOT_REHEARSAL_FINDINGS_REMEDIATION_SCOPE|REHEARSAL_FINDINGS_REMEDIATION_SCOPE_ENABLED|pilotRehearsalFindingsRemediationScopeAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 412 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness rehearsal findings remediation scope evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 412 current local status");
    expect(status).toContain("rehearsal findings remediation scope evidence checklist planning");
  });
});
