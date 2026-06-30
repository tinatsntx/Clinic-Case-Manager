import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const packagePath = "docs/web-sync/phi-pilot-go-no-go.md";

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

describe("CaseProof PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review", () => {
  it("keeps the final first-case entry no-start evidence handoff proof review section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      "## Final Owner-Held First-Case Entry No-Start Evidence Handoff Proof Review",
      "review only final owner-held first-case entry no-start evidence handoff proof",
      "This proof review is metadata-only",
      "It does not approve PHI entry, start a pilot, release first-case entry, clear a hold, open an entry window, release a case slot, create a case, enable production flags",
      "or create runtime behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("anchors no-start evidence handoff proof review to pilot evidence, PHI gate, runbook, and security docs", () => {
    const source = readRepoFile(packagePath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-audit-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-decision-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-readiness-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-freeze-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-final-owner-phi-entry-go-no-go-recertification-evidence-checklist.md",
      "docs/web-sync/phi-production-runbook.md",
      "docs/web-sync/security-and-compliance-checklist.md",
      "scripts/web-sync-phi-production-gate.mjs"
    ]) {
      expect(source).toContain(reference);
    }

    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review as metadata-only proof before any pilot entry"
    );
  });

  it("requires no-start evidence handoff proof fields and owner-held metadata-only matrix rows", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review label",
      "final first-case entry no-start evidence handoff proof coordinator",
      "owner no-start evidence handoff proof authority",
      "source final owner-held first-case entry no-start evidence handoff artifact label",
      "source final owner-held first-case entry no-start reconciliation artifact label",
      "source final owner-held first-case entry entry-window no-start hold artifact label",
      "source final owner-held first-case entry release-window observation artifact label",
      "source final owner-held first-case entry hold-and-release artifact label",
      "source final owner-held first-case entry preflight lock artifact label",
      "source final owner-held entry-readiness freeze artifact label",
      "exact feature commit/CI evidence label",
      "exact PHI production gate pass label",
      "approved doctor-office account label",
      "approved lab-or-route label",
      "current owner decision label: `GO`, `NO-GO`, or `DEFER`",
      "current final recertification label: `RECERTIFIED_GO`, `RECERTIFIED_NO_GO`, or `RECERTIFIED_DEFERRED`",
      "owner decision freshness status label: `OWNER_DECISION_FRESH`, `OWNER_DECISION_STALE`, or `OWNER_DECISION_BLOCKED`",
      "PHI pilot go/no-go reconciliation status label: `PHI_GO_NO_GO_RECONCILED`, `BLOCKED`, or `DEFERRED`",
      "current PHI production gate status: `PASS`, `FAIL`, or `DEFERRED`",
      "entry-window no-start hold status: `ENTRY_WINDOW_NO_START_HOLD_READY`, `ENTRY_WINDOW_NO_START_HOLD_STALE`, or `ENTRY_WINDOW_NO_START_HOLD_BLOCKED`",
      "no-start reconciliation status: `NO_START_RECONCILIATION_READY`, `NO_START_RECONCILIATION_STALE`, or `NO_START_RECONCILIATION_BLOCKED`",
      "no-start evidence handoff status: `NO_START_EVIDENCE_HANDOFF_READY`, `NO_START_EVIDENCE_HANDOFF_STALE`, or `NO_START_EVIDENCE_HANDOFF_BLOCKED`",
      "no-start evidence handoff proof status: `NO_START_EVIDENCE_HANDOFF_PROOF_READY`, `NO_START_EVIDENCE_HANDOFF_PROOF_STALE`, or `NO_START_EVIDENCE_HANDOFF_PROOF_BLOCKED`",
      "entry-window opening state: `ENTRY_WINDOW_NOT_OPENED`, `ENTRY_WINDOW_OPENING_STALE`, or `ENTRY_WINDOW_OPENING_BLOCKED`",
      "first-case hold clearing state: `FIRST_CASE_HOLD_NOT_CLEARED`, `FIRST_CASE_HOLD_CLEARING_STALE`, or `FIRST_CASE_HOLD_CLEARING_BLOCKED`",
      "case-slot release state: `CASE_SLOT_NOT_RELEASED`, `CASE_SLOT_RELEASE_STALE`, or `CASE_SLOT_RELEASE_BLOCKED`",
      "first-case entry observation state: `FIRST_CASE_ENTRY_NOT_STARTED`, `FIRST_CASE_ENTRY_OBSERVATION_STALE`, or `FIRST_CASE_ENTRY_OBSERVATION_BLOCKED`",
      "The owner-held final first-case entry no-start evidence handoff proof matrix must include one metadata-only row for each no-start evidence handoff proof domain needed before first-case entry",
      "first-case entry no-start evidence handoff proof domain label",
      "source no-start evidence handoff artifact label",
      "owner-held proof artifact label",
      "no-start evidence handoff proof status label",
      "no-start evidence handoff proof status: `NO_START_EVIDENCE_HANDOFF_PROOF_READY`, `NO_START_EVIDENCE_HANDOFF_PROOF_STALE`, or `NO_START_EVIDENCE_HANDOFF_PROOF_BLOCKED`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("fails closed unless no-start evidence handoff proof controls are current", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "the source final first-case entry no-start evidence handoff artifact, no-start reconciliation artifact, entry-window no-start hold artifact, release-window observation artifact, first-case entry hold-and-release artifact, first-case entry preflight lock artifact, final entry-readiness freeze artifact, post-freshness stop-entry readiness artifact, owner-decision freshness artifact, audit disposition reconciliation artifact, final owner PHI-entry go/no-go recertification artifact, owner go/no-go packet, release audit disposition review artifact, release audit artifact, release decision artifact, release-readiness artifact, and first-case entry freeze artifact are complete, current, owner-reviewed, and owner-held outside this repository",
      "the current owner decision remains `GO` and remains inside the owner decision freshness window",
      "the final owner recertification remains `RECERTIFIED_GO`",
      "the owner decision freshness status remains `OWNER_DECISION_FRESH`",
      "the PHI pilot go/no-go reconciliation status remains `PHI_GO_NO_GO_RECONCILED`",
      "the current PHI production resource gate remains `PASS` for the exact owner-reviewed backend, web, and database labels",
      "entry-window no-start hold status is `ENTRY_WINDOW_NO_START_HOLD_READY`",
      "no-start reconciliation status is `NO_START_RECONCILIATION_READY`",
      "no-start evidence handoff status is `NO_START_EVIDENCE_HANDOFF_READY`",
      "no-start evidence handoff proof status is `NO_START_EVIDENCE_HANDOFF_PROOF_READY`",
      "entry-window opening state is `ENTRY_WINDOW_NOT_OPENED`",
      "first-case hold clearing state is `FIRST_CASE_HOLD_NOT_CLEARED`",
      "case-slot release state is `CASE_SLOT_NOT_RELEASED`",
      "first-case entry observation state is `FIRST_CASE_ENTRY_NOT_STARTED`",
      "the no-start evidence handoff proof status is missing, stale, conflicting, or not `NO_START_EVIDENCE_HANDOFF_PROOF_READY`",
      "any `NO-GO`, `DEFER`, `RECERTIFIED_NO_GO`, `RECERTIFIED_DEFERRED`, `AUDIT_DISPOSITION_NO_GO`, `AUDIT_DISPOSITION_DEFERRED`, `ENTRY_RELEASE_AUDIT_FAIL`, `ENTRY_RELEASE_AUDIT_DEFERRED`, `FAIL`, `BLOCKED`, `DEFERRED`, `OWNER_DECISION_STALE`, `OWNER_DECISION_BLOCKED`, `STOP_ENTRY_STALE`, `STOP_ENTRY_BLOCKED`, `ROLLBACK_STALE`, `ROLLBACK_BLOCKED`, `RESUME_STALE`, `RESUME_BLOCKED`, `FINAL_ENTRY_READINESS_STALE`, `FINAL_ENTRY_READINESS_BLOCKED`, `FIRST_CASE_ENTRY_PREFLIGHT_STALE`, `FIRST_CASE_ENTRY_PREFLIGHT_BLOCKED`, `FIRST_CASE_ENTRY_HOLD_STALE`, `FIRST_CASE_ENTRY_HOLD_BLOCKED`, `RELEASE_CONDITIONS_STALE`, `RELEASE_CONDITIONS_BLOCKED`, `HOLD_AND_RELEASE_STALE`, `HOLD_AND_RELEASE_BLOCKED`, `RELEASE_WINDOW_OBSERVATION_STALE`, `RELEASE_WINDOW_OBSERVATION_BLOCKED`, `ENTRY_WINDOW_GUARD_STALE`, `ENTRY_WINDOW_GUARD_BLOCKED`, `ENTRY_WINDOW_NO_START_HOLD_STALE`, `ENTRY_WINDOW_NO_START_HOLD_BLOCKED`, `NO_START_RECONCILIATION_STALE`, `NO_START_RECONCILIATION_BLOCKED`, `NO_START_EVIDENCE_HANDOFF_STALE`, `NO_START_EVIDENCE_HANDOFF_BLOCKED`, `NO_START_EVIDENCE_HANDOFF_PROOF_STALE`, `NO_START_EVIDENCE_HANDOFF_PROOF_BLOCKED`, `ENTRY_WINDOW_OPENING_STALE`, `ENTRY_WINDOW_OPENING_BLOCKED`, `FIRST_CASE_HOLD_CLEARING_STALE`, `FIRST_CASE_HOLD_CLEARING_BLOCKED`, `CASE_SLOT_RELEASE_STALE`, `CASE_SLOT_RELEASE_BLOCKED`, `FIRST_CASE_ENTRY_OBSERVATION_STALE`, or `FIRST_CASE_ENTRY_OBSERVATION_BLOCKED` label is treated as safe for PHI pilot entry",
      "any `NO_START_EVIDENCE_HANDOFF_PROOF_READY`, `NO_START_EVIDENCE_HANDOFF_READY`, `NO_START_RECONCILIATION_READY`, `ENTRY_WINDOW_NO_START_HOLD_READY`, `ENTRY_WINDOW_NOT_OPENED`, `FIRST_CASE_HOLD_NOT_CLEARED`, `CASE_SLOT_NOT_RELEASED`, `FIRST_CASE_ENTRY_NOT_STARTED`, `RELEASE_WINDOW_OBSERVATION_READY`, `ENTRY_WINDOW_GUARD_READY`, `HOLD_AND_RELEASE_READY`, `RELEASE_CONDITIONS_READY`, `FIRST_CASE_ENTRY_HELD`, `FIRST_CASE_ENTRY_PREFLIGHT_LOCKED`, `FINAL_ENTRY_READINESS_FROZEN`, `STOP_ENTRY_READY`, `ROLLBACK_READY`, or `RESUME_READY` label is treated as PHI entry, pilot start, first-case entry release, entry-window opening, case-slot release, case creation, hold clearing, production flag approval, auth approval, user-provisioning approval, lab exchange approval, or a substitute for a signed owner GO, final owner recertification, owner-decision freshness, reconciliation, and current PHI production gate `PASS`",
      "client-supplied `accountId`, `labId`, route, packet, audit label, disposition label, reconciliation label, owner decision label, freshness label, stop-entry label, rollback label, resume label, final entry-readiness freeze label, first-case entry preflight lock label, hold-state label, release-condition label, hold-and-release posture label, release-window observation label, entry-window guard label, entry-window no-start hold label, no-start reconciliation label, no-start evidence handoff label, no-start evidence handoff proof label, entry-window opening label, hold-clearing label, case-slot release label, first-case entry observation label, case slot, entry window, operator, or shortcut fields could override server-held scope",
      "the final owner-held first-case entry no-start evidence handoff proof review implies any runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, live lab exchange, live lookup, operational routing action, first-case entry release, hold clearing, entry-window opening, case-slot release, case creation, pilot start, PHI entry, or PHI behavior"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("keeps no-start evidence handoff proof review out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-no-start-evidence-handoff-proof|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProof|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProof|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_ENABLED|finalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofAllowed:\s*true|firstCaseEntryNoStartEvidenceHandoffProofAllowed:\s*true|noStartEvidenceHandoffProofAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 431 no-start evidence handoff proof marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");
    const sessionStatus = readRepoFile("session-status.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    expect(roadmap).toContain("Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review");
    expect(status).toContain("Slice 431 current local status");
    expect(status).toContain("PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review");
    expect(sessionStatus).toContain("Slice 431 Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review");
    expect(handoff).toContain("Current marker after Slice 431 implementation");
  });
});
