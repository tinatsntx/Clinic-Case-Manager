import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath =
  "docs/caseproof-pilot-readiness-final-owner-phi-entry-go-no-go-recertification-evidence-checklist.md";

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

describe("CaseProof pilot readiness final owner PHI-entry go/no-go recertification checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "final owner PHI-entry go/no-go recertification evidence",
      "The checklist is not a PHI-entry approval tool, pilot launcher, production gate runner, runtime source of truth, ticket queue, incident system, assignment tracker, notification system, scheduling system, closure system, archive system, go-live checklist, owner signature, backup system, restore system, log-export system, or PHI owner GO",
      "Final owner PHI-entry go/no-go recertification means the owner can review whether all prior pilot-readiness evidence remains current",
      "Standing implementation approval is not PHI owner GO",
      "A green local test, a green CI run, this checklist, a recertification label, a reconciliation label, a recertification template, a gate label, or an owner go/no-go packet template alone cannot approve PHI entry",
      "## Required Final Owner PHI-Entry Go/No-Go Recertification Fields",
      "## Required Final Owner PHI-Entry Go/No-Go Recertification Matrix Rows",
      "## Required Final Owner PHI-Entry Go/No-Go Recertification Controls",
      "## Fail-Closed Conditions",
      "## Non-Approval Boundary",
      "## Next Gate"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties final owner recertification evidence to existing pilot, PHI, and security docs", () => {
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
      "docs/caseproof-pilot-readiness-rehearsal-findings-remediation-scope-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-rehearsal-findings-remediation-verification-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-unresolved-rehearsal-findings-final-entry-blocker-reconciliation-evidence-checklist.md",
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

    expect(
      readRepoFile(
        "docs/caseproof-pilot-readiness-unresolved-rehearsal-findings-final-entry-blocker-reconciliation-evidence-checklist.md"
      )
    ).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the final owner PHI-entry go/no-go recertification evidence as metadata-only proof before any pilot entry"
    );
  });

  it("requires explicit final owner PHI-entry recertification fields", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "final owner PHI-entry go/no-go recertification label",
      "recertification coordinator",
      "owner decision authority",
      "owner recertification reviewer role",
      "clinical recertification reviewer role",
      "technical recertification reviewer role",
      "security/compliance recertification reviewer role",
      "support/on-call recertification reviewer role",
      "stop-entry authority",
      "rollback owner",
      "resume authority owner",
      "evidence owner",
      "decision recorder",
      "source owner go/no-go packet artifact label",
      "source final pre-entry packet handoff artifact label",
      "source pre-entry dry-run rehearsal artifact label",
      "source rehearsal findings triage artifact label",
      "source remediation scope artifact label",
      "source remediation verification artifact label",
      "source final entry-blocker reconciliation artifact label",
      "final entry-blocker reconciliation status label",
      "unresolved blocker zero-count label",
      "approved doctor-office account label",
      "approved lab or route target label",
      "approved route-type label",
      "approved case slot label",
      "one-case scope artifact label",
      "exact feature commit and CI evidence label",
      "latest local verification evidence label",
      "latest hosted CI verification evidence label",
      "exact PHI production gate pass label",
      "PHI backend resource label",
      "PHI web resource label",
      "PHI database resource label",
      "BAA/vendor posture artifact label",
      "backup/restore and log-review artifact label",
      "role/MFA readiness artifact label",
      "support/on-call artifact label",
      "final smoke evidence label",
      "fresh backup or snapshot label",
      "final owner review date",
      "recertification freshness window",
      "no-write/no-send attestation label",
      "no-PHI-in-repo attestation label",
      "owner-held final owner PHI-entry recertification evidence storage label",
      "recertified owner decision label: `GO`, `NO-GO`, or `DEFER`",
      "approved recertification labels: `RECERTIFIED_GO`, `RECERTIFIED_NO_GO`, or `RECERTIFIED_DEFERRED`",
      "approved recertification readiness status label: `RECERTIFICATION_READY`, `BLOCKED`, or `DEFERRED`",
      "final owner recertification readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires metadata-only final owner recertification matrix rows", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "The owner-held final owner PHI-entry go/no-go recertification matrix must include one metadata-only row for each required evidence domain",
      "evidence domain label",
      "source checklist path",
      "source artifact label",
      "owner reviewer role",
      "owner-held artifact label",
      "required freshness window",
      "review date",
      "current, stale, missing, or conflicting evidence status",
      "`PASS`, `BLOCKED`, or `DEFERRED` status",
      "decision impact",
      "recertification decision label",
      "blocker label",
      "stop-entry dependency",
      "rollback dependency",
      "resume dependency",
      "no-write/no-send proof label",
      "no-PHI-in-repo proof label",
      "owner-held storage label",
      "`RECERTIFIED_GO`, `RECERTIFIED_NO_GO`, or `RECERTIFIED_DEFERRED` recertification status",
      "final disposition",
      "must not contain the owner-held recertification packet, owner signature, real case details, patient details, lab contact details, staff roster, screenshots, raw logs, raw payloads, production gate env files, credentialed links, remediation notes with real identifiers, verification notes with real identifiers, reconciliation notes with real identifiers, recertification notes with real identifiers, exports, backups, or PHI"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires recertification controls for prior packets, exact scope, current gate labels, and no-write proof", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "every prior CaseProof pilot-readiness checklist is complete, current, owner-reviewed, and owner-held outside this repository",
      "the owner go/no-go packet artifact exists as an owner-held metadata-only artifact label",
      "the final pre-entry packet handoff artifact exists as an owner-held metadata-only artifact label",
      "the pre-entry dry-run rehearsal artifact exists as an owner-held metadata-only artifact label",
      "the rehearsal findings triage artifact exists as an owner-held metadata-only artifact label",
      "the remediation scope artifact exists as an owner-held metadata-only artifact label",
      "the remediation verification artifact exists as an owner-held metadata-only artifact label",
      "the unresolved rehearsal findings final entry-blocker reconciliation artifact exists as an owner-held metadata-only artifact label",
      "no unresolved `ENTRY_BLOCKED`, `ENTRY_DEFERRED`, `BLOCK_ENTRY`, `DEFER_ENTRY`, `BLOCKS_ENTRY`, `BLOCKED`, `DEFERRED`, `BLOCKER`, or `MAJOR` entry-blocking finding remains without separately verified remediation evidence and owner-held rationale",
      "exactly one doctor-office account, one lab or route target, one route-type label, and one case slot remain approved",
      "the latest local verification label and hosted CI evidence label match the exact feature commit labels under review",
      "the PHI production resource gate pass label is tied to the exact owner-reviewed PHI backend, web, and database labels",
      "dev, staging, synthetic, rehearsal, prod-rehearsal, and PHI production labels are not mixed",
      "backup/restore proof, backend log review, support/on-call, role/MFA, BAA/vendor, final smoke, fresh backup/snapshot, stop-entry, rollback, and resume evidence remain current",
      "the no-write/no-send attestation covers routes, stores, API clients, UI controls, jobs, scripts, migrations, exports, backups, logs, handoff notes, ticket systems, notification systems, reconciliation systems, verification systems, recertification systems, and assignment systems",
      "`RECERTIFIED_GO` is a metadata-only readiness label and is not PHI entry, pilot start, production flag enablement, or a substitute for a current owner-held GO decision and current PHI production gate `PASS`",
      "any `RECERTIFIED_NO_GO` or `RECERTIFIED_DEFERRED` label blocks PHI entry and pilot start until a later owner-held recertification packet replaces it",
      "any future PHI entry still requires a current owner-held GO decision, a current PHI production gate PASS, no unresolved entry-blocking findings, and separately verified remediation evidence"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on stale artifacts, unsafe owner recertification, scope drift, and PHI leakage", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "recertification coordinator, owner decision authority, owner recertification reviewer role, clinical recertification reviewer role, technical recertification reviewer role, security/compliance recertification reviewer role, support/on-call recertification reviewer role, stop-entry authority, rollback owner, resume authority, evidence owner, or decision recorder is missing",
      "any source owner go/no-go, final pre-entry, dry-run, findings triage, remediation scope, remediation verification, final entry-blocker reconciliation, BAA/vendor, backup/log, role/MFA, support/on-call, final smoke, fresh backup/snapshot, or PHI gate artifact is missing, stale, oral-only, ambiguous, unreviewed, broader than the approved pilot scope, or stored with real identifiers in the repository",
      "the owner decision is missing, stale, conflicting, not one of `GO`, `NO-GO`, or `DEFER`, or treated as reusable approval for unrelated work",
      "the recertification label is missing, stale, conflicting, not one of `RECERTIFIED_GO`, `RECERTIFIED_NO_GO`, or `RECERTIFIED_DEFERRED`, or treated as reusable approval for unrelated work",
      "any evidence row conflicts with the owner go/no-go packet, final pre-entry handoff packet, dry-run rehearsal packet, findings triage packet, remediation scope packet, remediation verification packet, final entry-blocker reconciliation packet, one-case scope, PHI production resource gate, backup/snapshot, role/MFA, support/on-call, BAA/vendor, stop-entry, rollback, or resume evidence",
      "any unresolved `ENTRY_BLOCKED`, `ENTRY_DEFERRED`, `BLOCK_ENTRY`, `DEFER_ENTRY`, `BLOCKS_ENTRY`, `BLOCKED`, `DEFERRED`, `BLOCKER`, or `MAJOR` finding is treated as safe for PHI pilot entry without separate verified remediation evidence",
      "more than one case, account, lab, route target, route-type label, case-intake method, active pilot window, owner decision, dry-run packet, findings packet, remediation scope packet, remediation verification packet, final reconciliation packet, recertification packet, or final owner recertification owner is approved",
      "latest local or hosted CI evidence is missing, stale, failed, tied to a different feature commit, or treated as PHI owner GO",
      "recertification would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, production env files, tokens, credentialed URLs, database URLs, signatures, remediation notes with real identifiers, verification notes with real identifiers, reconciliation notes with real identifiers, recertification notes with real identifiers, exports, backups, or PHI",
      "a future AI, attachment, delivery, public-link, live lookup, lab onboarding, lab exchange, lab acceptance, status-event write, production list, support ticket, incident record, notification, assignment, resolution, closure, archive, or operational routing action is implied by final owner recertification",
      "VA/commercial mixing is possible from the proposed account, lab, route, case, support, operator, packet, rehearsal, findings, triage, remediation scope, remediation verification, final reconciliation, recertification, or owner-held evidence scope",
      "client-supplied `accountId`, `labId`, route, packet, finding, triage, remediation scope, remediation verification, final reconciliation, recertification, or shortcut fields could override server-held scope",
      "final owner PHI-entry go/no-go recertification depends on a runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, remediation implementation, verification execution, live reconciliation run, or live recertification run that is not separately implemented and owner-reviewed"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps final owner recertification planning from approving runtime behavior, PHI entry, writes, sends, jobs, tickets, or vendor actions", () => {
    const checklist = readRepoFile(checklistPath);

    for (const forbiddenApproval of [
      "production flag enablement",
      "PHI entry",
      "pilot start",
      "final owner GO",
      "final owner recertification decision",
      "dry-run execution",
      "real PHI triage",
      "findings remediation",
      "remediation implementation",
      "live verification execution",
      "live reconciliation execution",
      "live recertification execution",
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

  it("keeps final owner recertification planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-final-owner-phi-entry-go-no-go-recertification|caseProofPilotReadinessFinalOwnerPhiEntryGoNoGoRecertification|pilotReadinessFinalOwnerPhiEntryGoNoGoRecertification|CASEPROOF_PILOT_FINAL_OWNER_PHI_ENTRY_GO_NO_GO_RECERTIFICATION|FINAL_OWNER_PHI_ENTRY_GO_NO_GO_RECERTIFICATION_ENABLED|pilotFinalOwnerPhiEntryGoNoGoRecertificationAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 415 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness final owner PHI-entry go/no-go recertification evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 415 current local status");
    expect(status).toContain("final owner PHI-entry go/no-go recertification evidence checklist planning");
  });
});
