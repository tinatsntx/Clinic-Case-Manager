import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-freeze-evidence-checklist.md";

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

describe("CaseProof pilot readiness limited pilot first-case entry freeze checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "limited pilot first-case entry freeze evidence",
      "The checklist is not a PHI-entry approval tool, pilot launcher, case-entry form, case-slot release control, assignment tracker, ticket queue, incident system, notification system, scheduling system, closure system, archive system, backup system, restore system, log-export system, production gate runner, runtime source of truth, owner signature, or PHI owner GO",
      "First-case entry freeze means the owner can review whether the exact account, lab or route target, route type, case slot",
      "Standing implementation approval is not first-case entry freeze approval",
      "A green local test, a green CI run, this checklist, a freeze label, a recertification label, a reconciliation label, a gate label, or an owner go/no-go packet template alone cannot approve PHI entry",
      "## Required Limited Pilot First-Case Entry Freeze Fields",
      "## Required Limited Pilot First-Case Entry Freeze Matrix Rows",
      "## Required Limited Pilot First-Case Entry Freeze Controls",
      "## Fail-Closed Conditions",
      "## Non-Approval Boundary",
      "## Next Gate"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties first-case entry freeze evidence to existing pilot, PHI, and security docs", () => {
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
      "docs/caseproof-pilot-readiness-final-owner-phi-entry-go-no-go-recertification-evidence-checklist.md",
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

    expect(readRepoFile("docs/caseproof-pilot-readiness-final-owner-phi-entry-go-no-go-recertification-evidence-checklist.md")).toContain(
      checklistPath
    );
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the limited pilot first-case entry freeze evidence as metadata-only proof before any pilot entry"
    );
  });

  it("requires explicit first-case entry freeze fields", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "limited pilot first-case entry freeze label",
      "first-case entry freeze coordinator",
      "owner decision authority",
      "owner first-case entry freeze reviewer role",
      "clinical first-case entry freeze reviewer role",
      "technical first-case entry freeze reviewer role",
      "security/compliance first-case entry freeze reviewer role",
      "support/on-call first-case entry freeze reviewer role",
      "first-case entry operator role label",
      "stop-entry authority",
      "rollback owner",
      "resume authority owner",
      "evidence owner",
      "decision recorder",
      "source final owner PHI-entry go/no-go recertification artifact label",
      "source final entry-blocker reconciliation artifact label",
      "source owner go/no-go packet artifact label",
      "source final pre-entry packet handoff artifact label",
      "source pre-entry dry-run rehearsal artifact label",
      "source rehearsal findings triage artifact label",
      "source remediation scope artifact label",
      "source remediation verification artifact label",
      "approved doctor-office account label",
      "approved lab or route target label",
      "approved route-type label",
      "approved case slot label",
      "first-case entry window label",
      "one-case cap label",
      "one-case scope artifact label",
      "exact feature commit and CI evidence label",
      "latest local verification evidence label",
      "latest hosted CI verification evidence label",
      "exact PHI production gate pass label",
      "PHI backend resource label",
      "PHI web resource label",
      "PHI database resource label",
      "final owner decision label: `GO`, `NO-GO`, or `DEFER`",
      "final owner recertification label: `RECERTIFIED_GO`, `RECERTIFIED_NO_GO`, or `RECERTIFIED_DEFERRED`",
      "final entry-blocker status label: `ENTRY_CLEAR`, `ENTRY_BLOCKED`, or `ENTRY_DEFERRED`",
      "unresolved blocker zero-count label",
      "freeze timestamp label",
      "freeze freshness window",
      "freeze digest or packet-index label",
      "no-write/no-send attestation label",
      "no-PHI-in-repo attestation label",
      "owner-held first-case entry freeze packet storage label",
      "approved freeze labels: `ENTRY_FROZEN`, `ENTRY_BLOCKED`, or `ENTRY_DEFERRED`",
      "approved freeze readiness status label: `FREEZE_READY`, `BLOCKED`, or `DEFERRED`",
      "first-case entry freeze readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires metadata-only first-case entry freeze matrix rows", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "The owner-held limited pilot first-case entry freeze matrix must include one metadata-only row for each required evidence domain",
      "freeze evidence domain label",
      "source checklist path",
      "source artifact label",
      "owner reviewer role",
      "owner-held artifact label",
      "required freshness window",
      "freeze review date",
      "current, stale, missing, or conflicting evidence status",
      "`PASS`, `BLOCKED`, or `DEFERRED` status",
      "freeze impact",
      "first-case entry impact",
      "blocker label",
      "stop-entry dependency",
      "rollback dependency",
      "resume dependency",
      "no-write/no-send proof label",
      "no-PHI-in-repo proof label",
      "owner-held storage label",
      "`ENTRY_FROZEN`, `ENTRY_BLOCKED`, or `ENTRY_DEFERRED` freeze status",
      "final disposition",
      "must not contain the owner-held first-case entry freeze packet, owner signature, real case details, patient details, lab contact details, staff roster, screenshots, raw logs, raw payloads, production gate env files, credentialed links, remediation notes with real identifiers, verification notes with real identifiers, reconciliation notes with real identifiers, recertification notes with real identifiers, first-case entry notes with real identifiers, exports, backups, or PHI"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires freeze controls for exact scope, current evidence, no-write proof, and post-freeze drift", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "every prior CaseProof pilot-readiness checklist is complete, current, owner-reviewed, and owner-held outside this repository",
      "the final owner PHI-entry go/no-go recertification artifact exists as an owner-held metadata-only artifact label",
      "the final entry-blocker reconciliation artifact exists as an owner-held metadata-only artifact label",
      "the owner go/no-go packet artifact exists as an owner-held metadata-only artifact label",
      "the final pre-entry packet handoff artifact exists as an owner-held metadata-only artifact label",
      "the pre-entry dry-run rehearsal artifact exists as an owner-held metadata-only artifact label",
      "the rehearsal findings triage artifact exists as an owner-held metadata-only artifact label",
      "the remediation scope artifact exists as an owner-held metadata-only artifact label",
      "the remediation verification artifact exists as an owner-held metadata-only artifact label",
      "no unresolved `ENTRY_BLOCKED`, `ENTRY_DEFERRED`, `BLOCK_ENTRY`, `DEFER_ENTRY`, `BLOCKS_ENTRY`, `BLOCKED`, `DEFERRED`, `BLOCKER`, or `MAJOR` entry-blocking finding remains without separately verified remediation evidence and owner-held rationale",
      "exactly one doctor-office account, one lab or route target, one route-type label, one case slot, one entry window, and one operator role label remain approved",
      "the latest local verification label and hosted CI evidence label match the exact feature commit labels under review",
      "the PHI production resource gate pass label is tied to the exact owner-reviewed PHI backend, web, and database labels",
      "the no-write/no-send attestation covers routes, stores, API clients, UI controls, jobs, scripts, migrations, exports, backups, logs, handoff notes, ticket systems, notification systems, freeze systems, scheduling systems, assignment systems, reconciliation systems, verification systems, and recertification systems",
      "`ENTRY_FROZEN` is a metadata-only freeze label and is not PHI entry, pilot start, production flag enablement, case creation, case-slot release, or a substitute for a current owner-held GO decision and current PHI production gate `PASS`",
      "any `ENTRY_BLOCKED` or `ENTRY_DEFERRED` label blocks PHI entry and pilot start until a later owner-held freeze packet replaces it",
      "any change to account, lab or route target, route type, case slot, first-case entry window, operator role, support owner, rollback owner, resume owner, production resource label, gate label, or evidence freshness after freeze requires a new owner-held freeze packet before entry",
      "any future PHI entry still requires a current owner-held GO decision, a current PHI production gate PASS, no unresolved entry-blocking findings, a current first-case entry freeze packet, and separately verified remediation evidence"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on stale artifacts, unsafe freeze, scope drift, and PHI leakage", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "first-case entry freeze coordinator, owner decision authority, owner first-case entry freeze reviewer role, clinical first-case entry freeze reviewer role, technical first-case entry freeze reviewer role, security/compliance first-case entry freeze reviewer role, support/on-call first-case entry freeze reviewer role, first-case entry operator role label, stop-entry authority, rollback owner, resume authority, evidence owner, or decision recorder is missing",
      "any source owner go/no-go, final pre-entry, dry-run, findings triage, remediation scope, remediation verification, final entry-blocker reconciliation, final owner recertification, BAA/vendor, backup/log, role/MFA, support/on-call, final smoke, fresh backup/snapshot, or PHI gate artifact is missing, stale, oral-only, ambiguous, unreviewed, broader than the approved pilot scope, or stored with real identifiers in the repository",
      "the freeze label is missing, stale, conflicting, not one of `ENTRY_FROZEN`, `ENTRY_BLOCKED`, or `ENTRY_DEFERRED`, or treated as reusable approval for unrelated work",
      "any evidence row conflicts with the owner go/no-go packet, final pre-entry handoff packet, dry-run rehearsal packet, findings triage packet, remediation scope packet, remediation verification packet, final entry-blocker reconciliation packet, final owner recertification packet, one-case scope, PHI production resource gate, backup/snapshot, role/MFA, support/on-call, BAA/vendor, stop-entry, rollback, or resume evidence",
      "any unresolved `ENTRY_BLOCKED`, `ENTRY_DEFERRED`, `BLOCK_ENTRY`, `DEFER_ENTRY`, `BLOCKS_ENTRY`, `BLOCKED`, `DEFERRED`, `BLOCKER`, or `MAJOR` finding is treated as safe for PHI pilot entry without separate verified remediation evidence",
      "more than one case, account, lab, route target, route-type label, case-intake method, active pilot window, first-case entry window, operator role, owner decision, dry-run packet, findings packet, remediation scope packet, remediation verification packet, final reconciliation packet, recertification packet, freeze packet, or freeze owner is approved",
      "first-case entry freeze would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, production env files, tokens, credentialed URLs, database URLs, signatures, remediation notes with real identifiers, verification notes with real identifiers, reconciliation notes with real identifiers, recertification notes with real identifiers, first-case entry notes with real identifiers, exports, backups, or PHI",
      "a future AI, attachment, delivery, public-link, live lookup, lab onboarding, lab exchange, lab acceptance, status-event write, production list, support ticket, incident record, notification, assignment, resolution, closure, archive, or operational routing action is implied by first-case entry freeze",
      "VA/commercial mixing is possible from the proposed account, lab, route, case, support, operator, packet, rehearsal, findings, triage, remediation scope, remediation verification, final reconciliation, recertification, freeze, or owner-held evidence scope",
      "client-supplied `accountId`, `labId`, route, packet, finding, triage, remediation scope, remediation verification, final reconciliation, recertification, freeze, case slot, entry window, operator, or shortcut fields could override server-held scope",
      "limited pilot first-case entry freeze depends on a runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, remediation implementation, verification execution, live reconciliation run, live recertification run, or live freeze run that is not separately implemented and owner-reviewed"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps first-case entry freeze planning from approving runtime behavior, PHI entry, writes, sends, jobs, tickets, or vendor actions", () => {
    const checklist = readRepoFile(checklistPath);

    for (const forbiddenApproval of [
      "production flag enablement",
      "PHI entry",
      "pilot start",
      "final owner GO",
      "final owner recertification decision",
      "first-case entry freeze decision",
      "first-case entry release",
      "case-slot release",
      "case creation",
      "dry-run execution",
      "real PHI triage",
      "findings remediation",
      "remediation implementation",
      "live verification execution",
      "live reconciliation execution",
      "live recertification execution",
      "live freeze execution",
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

  it("keeps first-case entry freeze planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-limited-pilot-first-case-entry-freeze|caseProofPilotReadinessLimitedPilotFirstCaseEntryFreeze|pilotReadinessLimitedPilotFirstCaseEntryFreeze|CASEPROOF_PILOT_LIMITED_PILOT_FIRST_CASE_ENTRY_FREEZE|LIMITED_PILOT_FIRST_CASE_ENTRY_FREEZE_ENABLED|pilotLimitedPilotFirstCaseEntryFreezeAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 416 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness limited pilot first-case entry freeze evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 416 current local status");
    expect(status).toContain("limited pilot first-case entry freeze evidence checklist planning");
  });
});
