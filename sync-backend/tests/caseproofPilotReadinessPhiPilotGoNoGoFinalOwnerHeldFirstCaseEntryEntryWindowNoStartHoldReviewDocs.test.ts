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

describe("CaseProof PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review", () => {
  it("keeps the final first-case entry entry-window no-start hold review section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      "## Final Owner-Held First-Case Entry Entry-Window No-Start Hold Review",
      "Before any first-case entry, the PHI pilot go/no-go package must perform a final owner-held first-case entry entry-window no-start hold posture review",
      "This review is metadata-only",
      "It does not approve PHI entry, start a pilot, release first-case entry, clear a hold, open an entry window, release a case slot, create a case, enable production flags",
      "or create runtime behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("anchors entry-window no-start hold review to pilot evidence, PHI gate, runbook, and security docs", () => {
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
      "PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review as metadata-only proof before any pilot entry"
    );
  });

  it("requires first-case entry entry-window no-start hold fields and owner-held metadata-only matrix rows", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review label",
      "final first-case entry entry-window no-start hold coordinator",
      "owner no-start hold authority",
      "owner hold authority",
      "owner release authority",
      "stop-entry authority",
      "rollback owner",
      "resume authority",
      "clinical final first-case entry entry-window no-start hold reviewer role",
      "technical final first-case entry entry-window no-start hold reviewer role",
      "security/compliance final first-case entry entry-window no-start hold reviewer role",
      "support/on-call final first-case entry entry-window no-start hold reviewer role",
      "source final owner-held first-case entry release-window observation artifact label",
      "source final owner-held first-case entry hold-and-release artifact label",
      "source final owner-held first-case entry preflight lock artifact label",
      "source final owner-held entry-readiness freeze artifact label",
      "source PHI pilot go/no-go post-freshness stop-entry readiness artifact label",
      "source PHI pilot go/no-go owner-decision freshness artifact label",
      "source audit disposition reconciliation artifact label",
      "source final owner PHI-entry go/no-go recertification artifact label",
      "source owner go/no-go packet artifact label",
      "source release audit disposition review artifact label",
      "source release audit artifact label",
      "source release decision artifact label",
      "source first-case entry release-readiness artifact label",
      "source first-case entry freeze artifact label",
      "exact feature commit/CI evidence label",
      "exact PHI production gate pass label",
      "approved doctor-office account label",
      "approved lab-or-route label",
      "current owner decision label: `GO`, `NO-GO`, or `DEFER`",
      "current final recertification label: `RECERTIFIED_GO`, `RECERTIFIED_NO_GO`, or `RECERTIFIED_DEFERRED`",
      "owner decision freshness status label: `OWNER_DECISION_FRESH`, `OWNER_DECISION_STALE`, or `OWNER_DECISION_BLOCKED`",
      "PHI pilot go/no-go reconciliation status label: `PHI_GO_NO_GO_RECONCILED`, `BLOCKED`, or `DEFERRED`",
      "current PHI production gate status: `PASS`, `FAIL`, or `DEFERRED`",
      "stop-entry readiness status label: `STOP_ENTRY_READY`, `STOP_ENTRY_STALE`, or `STOP_ENTRY_BLOCKED`",
      "rollback readiness status label: `ROLLBACK_READY`, `ROLLBACK_STALE`, or `ROLLBACK_BLOCKED`",
      "resume readiness status label: `RESUME_READY`, `RESUME_STALE`, or `RESUME_BLOCKED`",
      "final entry-readiness freeze status: `FINAL_ENTRY_READINESS_FROZEN`, `FINAL_ENTRY_READINESS_STALE`, or `FINAL_ENTRY_READINESS_BLOCKED`",
      "first-case entry preflight lock status: `FIRST_CASE_ENTRY_PREFLIGHT_LOCKED`, `FIRST_CASE_ENTRY_PREFLIGHT_STALE`, or `FIRST_CASE_ENTRY_PREFLIGHT_BLOCKED`",
      "first-case entry hold state: `FIRST_CASE_ENTRY_HELD`, `FIRST_CASE_ENTRY_HOLD_STALE`, or `FIRST_CASE_ENTRY_HOLD_BLOCKED`",
      "first-case entry release condition status: `RELEASE_CONDITIONS_READY`, `RELEASE_CONDITIONS_STALE`, or `RELEASE_CONDITIONS_BLOCKED`",
      "hold-and-release posture status: `HOLD_AND_RELEASE_READY`, `HOLD_AND_RELEASE_STALE`, or `HOLD_AND_RELEASE_BLOCKED`",
      "release-window observation status: `RELEASE_WINDOW_OBSERVATION_READY`, `RELEASE_WINDOW_OBSERVATION_STALE`, or `RELEASE_WINDOW_OBSERVATION_BLOCKED`",
      "entry-window guard status: `ENTRY_WINDOW_GUARD_READY`, `ENTRY_WINDOW_GUARD_STALE`, or `ENTRY_WINDOW_GUARD_BLOCKED`",
      "entry-window no-start hold status: `ENTRY_WINDOW_NO_START_HOLD_READY`, `ENTRY_WINDOW_NO_START_HOLD_STALE`, or `ENTRY_WINDOW_NO_START_HOLD_BLOCKED`",
      "entry-window opening state: `ENTRY_WINDOW_NOT_OPENED`, `ENTRY_WINDOW_OPENING_STALE`, or `ENTRY_WINDOW_OPENING_BLOCKED`",
      "first-case hold clearing state: `FIRST_CASE_HOLD_NOT_CLEARED`, `FIRST_CASE_HOLD_CLEARING_STALE`, or `FIRST_CASE_HOLD_CLEARING_BLOCKED`",
      "case-slot release state: `CASE_SLOT_NOT_RELEASED`, `CASE_SLOT_RELEASE_STALE`, or `CASE_SLOT_RELEASE_BLOCKED`",
      "first-case entry observation state: `FIRST_CASE_ENTRY_NOT_STARTED`, `FIRST_CASE_ENTRY_OBSERVATION_STALE`, or `FIRST_CASE_ENTRY_OBSERVATION_BLOCKED`",
      "The owner-held final first-case entry entry-window no-start hold matrix must include one metadata-only row for each no-start hold evidence domain needed before first-case entry",
      "first-case entry entry-window no-start hold evidence domain label",
      "required freshness window",
      "current, stale, missing, or conflicting evidence status",
      "entry-window no-start hold status label",
      "entry-window opening state label",
      "first-case hold clearing state label",
      "case-slot release state label",
      "first-case entry observation state label",
      "stop-entry dependency",
      "rollback dependency",
      "resume dependency",
      "entry-window no-start hold status: `ENTRY_WINDOW_NO_START_HOLD_READY`, `ENTRY_WINDOW_NO_START_HOLD_STALE`, or `ENTRY_WINDOW_NO_START_HOLD_BLOCKED`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("fails closed unless release-window observation and no-start hold controls are current", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "the source final first-case entry release-window observation artifact, first-case entry hold-and-release artifact, first-case entry preflight lock artifact, final entry-readiness freeze artifact, post-freshness stop-entry readiness artifact, owner-decision freshness artifact, audit disposition reconciliation artifact, final owner PHI-entry go/no-go recertification artifact, owner go/no-go packet, release audit disposition review artifact, release audit artifact, release decision artifact, release-readiness artifact, and first-case entry freeze artifact are complete, current, owner-reviewed, and owner-held outside this repository",
      "the current owner decision remains `GO` and remains inside the owner decision freshness window",
      "the final owner recertification remains `RECERTIFIED_GO`",
      "the owner decision freshness status remains `OWNER_DECISION_FRESH`",
      "the PHI pilot go/no-go reconciliation status remains `PHI_GO_NO_GO_RECONCILED`",
      "the current PHI production resource gate remains `PASS` for the exact owner-reviewed backend, web, and database labels",
      "stop-entry readiness status is `STOP_ENTRY_READY`",
      "rollback readiness status is `ROLLBACK_READY`",
      "resume readiness status is `RESUME_READY`",
      "final entry-readiness freeze status is `FINAL_ENTRY_READINESS_FROZEN`",
      "first-case entry preflight lock status is `FIRST_CASE_ENTRY_PREFLIGHT_LOCKED`",
      "first-case entry hold state is `FIRST_CASE_ENTRY_HELD`",
      "first-case entry release condition status is `RELEASE_CONDITIONS_READY`",
      "hold-and-release posture status is `HOLD_AND_RELEASE_READY`",
      "release-window observation status is `RELEASE_WINDOW_OBSERVATION_READY`",
      "entry-window guard status is `ENTRY_WINDOW_GUARD_READY`",
      "entry-window no-start hold status is `ENTRY_WINDOW_NO_START_HOLD_READY`",
      "entry-window opening state is `ENTRY_WINDOW_NOT_OPENED`",
      "first-case hold clearing state is `FIRST_CASE_HOLD_NOT_CLEARED`",
      "case-slot release state is `CASE_SLOT_NOT_RELEASED`",
      "first-case entry observation state is `FIRST_CASE_ENTRY_NOT_STARTED`",
      "the first-case entry freeze, release-readiness, release decision, release audit, audit disposition, audit disposition reconciliation, owner-decision freshness, post-freshness stop-entry readiness, final entry-readiness freeze, first-case entry preflight lock, first-case entry hold-and-release, release-window observation, final recertification, and owner go/no-go packet labels all point to the same one-case scope",
      "the entry-window no-start hold status is missing, stale, conflicting, or not `ENTRY_WINDOW_NO_START_HOLD_READY`",
      "the entry-window opening state is missing, stale, conflicting, or not `ENTRY_WINDOW_NOT_OPENED`",
      "the first-case hold clearing state is missing, stale, conflicting, or not `FIRST_CASE_HOLD_NOT_CLEARED`",
      "the case-slot release state is missing, stale, conflicting, or not `CASE_SLOT_NOT_RELEASED`",
      "the first-case entry observation state is missing, stale, conflicting, or not `FIRST_CASE_ENTRY_NOT_STARTED`",
      "any `NO-GO`, `DEFER`, `RECERTIFIED_NO_GO`, `RECERTIFIED_DEFERRED`, `AUDIT_DISPOSITION_NO_GO`, `AUDIT_DISPOSITION_DEFERRED`, `ENTRY_RELEASE_AUDIT_FAIL`, `ENTRY_RELEASE_AUDIT_DEFERRED`, `FAIL`, `BLOCKED`, `DEFERRED`, `OWNER_DECISION_STALE`, `OWNER_DECISION_BLOCKED`, `STOP_ENTRY_STALE`, `STOP_ENTRY_BLOCKED`, `ROLLBACK_STALE`, `ROLLBACK_BLOCKED`, `RESUME_STALE`, `RESUME_BLOCKED`, `FINAL_ENTRY_READINESS_STALE`, `FINAL_ENTRY_READINESS_BLOCKED`, `FIRST_CASE_ENTRY_PREFLIGHT_STALE`, `FIRST_CASE_ENTRY_PREFLIGHT_BLOCKED`, `FIRST_CASE_ENTRY_HOLD_STALE`, `FIRST_CASE_ENTRY_HOLD_BLOCKED`, `RELEASE_CONDITIONS_STALE`, `RELEASE_CONDITIONS_BLOCKED`, `HOLD_AND_RELEASE_STALE`, `HOLD_AND_RELEASE_BLOCKED`, `RELEASE_WINDOW_OBSERVATION_STALE`, `RELEASE_WINDOW_OBSERVATION_BLOCKED`, `ENTRY_WINDOW_GUARD_STALE`, `ENTRY_WINDOW_GUARD_BLOCKED`, `ENTRY_WINDOW_NO_START_HOLD_STALE`, `ENTRY_WINDOW_NO_START_HOLD_BLOCKED`, `ENTRY_WINDOW_OPENING_STALE`, `ENTRY_WINDOW_OPENING_BLOCKED`, `FIRST_CASE_HOLD_CLEARING_STALE`, `FIRST_CASE_HOLD_CLEARING_BLOCKED`, `CASE_SLOT_RELEASE_STALE`, `CASE_SLOT_RELEASE_BLOCKED`, `FIRST_CASE_ENTRY_OBSERVATION_STALE`, or `FIRST_CASE_ENTRY_OBSERVATION_BLOCKED` label is treated as safe for PHI pilot entry",
      "any `ENTRY_WINDOW_NO_START_HOLD_READY`, `ENTRY_WINDOW_NOT_OPENED`, `FIRST_CASE_HOLD_NOT_CLEARED`, `CASE_SLOT_NOT_RELEASED`, `FIRST_CASE_ENTRY_NOT_STARTED`, `RELEASE_WINDOW_OBSERVATION_READY`, `ENTRY_WINDOW_GUARD_READY`, `HOLD_AND_RELEASE_READY`, `RELEASE_CONDITIONS_READY`, `FIRST_CASE_ENTRY_HELD`, `FIRST_CASE_ENTRY_PREFLIGHT_LOCKED`, `FINAL_ENTRY_READINESS_FROZEN`, `STOP_ENTRY_READY`, `ROLLBACK_READY`, or `RESUME_READY` label is treated as PHI entry, pilot start, first-case entry release, entry-window opening, case-slot release, case creation, hold clearing, production flag approval, auth approval, user-provisioning approval, lab exchange approval, or a substitute for a signed owner GO, final owner recertification, owner-decision freshness, reconciliation, and current PHI production gate `PASS`",
      "client-supplied `accountId`, `labId`, route, packet, audit label, disposition label, reconciliation label, owner decision label, freshness label, stop-entry label, rollback label, resume label, final entry-readiness freeze label, first-case entry preflight lock label, hold-state label, release-condition label, hold-and-release posture label, release-window observation label, entry-window guard label, entry-window no-start hold label, entry-window opening label, hold-clearing label, case-slot release label, first-case entry observation label, case slot, entry window, operator, or shortcut fields could override server-held scope",
      "the final owner-held first-case entry entry-window no-start hold review implies any runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, live lab exchange, live lookup, operational routing action, first-case entry release, hold clearing, entry-window opening, case-slot release, case creation, pilot start, PHI entry, or PHI behavior"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("keeps entry-window no-start hold review out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-entry-window-no-start-hold|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryEntryWindowNoStartHold|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryEntryWindowNoStartHold|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_ENTRY_WINDOW_NO_START_HOLD|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_ENTRY_WINDOW_NO_START_HOLD_ENABLED|finalOwnerHeldFirstCaseEntryEntryWindowNoStartHoldAllowed:\s*true|firstCaseEntryEntryWindowNoStartHoldAllowed:\s*true|entryWindowNoStartHoldAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 428 entry-window no-start hold marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");
    const sessionStatus = readRepoFile("session-status.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    expect(roadmap).toContain("Pilot Readiness PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review");
    expect(status).toContain("Slice 428 current local status");
    expect(status).toContain("PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review");
    expect(sessionStatus).toContain("Slice 428 Pilot Readiness PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review");
    expect(handoff).toContain("Current marker after Slice 428 implementation");
  });
});
