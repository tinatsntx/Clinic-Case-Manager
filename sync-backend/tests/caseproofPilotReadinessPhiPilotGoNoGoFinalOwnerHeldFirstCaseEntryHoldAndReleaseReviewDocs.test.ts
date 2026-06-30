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

describe("CaseProof PHI pilot go/no-go final owner-held first-case entry hold-and-release review", () => {
  it("keeps the final first-case entry hold-and-release review section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      "## Final Owner-Held First-Case Entry Hold-And-Release Review",
      "Before any first-case entry, the PHI pilot go/no-go package must perform a final owner-held first-case entry hold-and-release posture review",
      "This review is metadata-only",
      "It does not approve PHI entry, start a pilot, release first-case entry, clear a hold, release a case slot, create a case, enable production flags",
      "or create runtime behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("anchors hold-and-release review to pilot evidence, PHI gate, runbook, and security docs", () => {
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
      "PHI pilot go/no-go final owner-held first-case entry hold-and-release review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry hold-and-release review as metadata-only proof before any pilot entry"
    );
  });

  it("requires first-case entry hold-and-release fields and owner-held metadata-only matrix rows", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry hold-and-release review label",
      "final first-case entry hold-and-release coordinator",
      "owner hold authority",
      "owner release authority",
      "stop-entry authority",
      "rollback owner",
      "resume authority",
      "clinical final first-case entry hold-and-release reviewer role",
      "technical final first-case entry hold-and-release reviewer role",
      "security/compliance final first-case entry hold-and-release reviewer role",
      "support/on-call final first-case entry hold-and-release reviewer role",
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
      "The owner-held final first-case entry hold-and-release matrix must include one metadata-only row for each hold-and-release evidence domain needed before first-case entry",
      "first-case entry hold-and-release evidence domain label",
      "required freshness window",
      "current, stale, missing, or conflicting evidence status",
      "first-case entry preflight lock status label",
      "first-case entry hold state label",
      "first-case entry release condition status label",
      "first-case entry impact",
      "stop-entry dependency",
      "rollback dependency",
      "resume dependency",
      "hold-and-release posture status: `HOLD_AND_RELEASE_READY`, `HOLD_AND_RELEASE_STALE`, or `HOLD_AND_RELEASE_BLOCKED`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("fails closed unless preflight lock and hold-and-release controls are current", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "the source final first-case entry preflight lock artifact, final entry-readiness freeze artifact, post-freshness stop-entry readiness artifact, owner-decision freshness artifact, audit disposition reconciliation artifact, final owner PHI-entry go/no-go recertification artifact, owner go/no-go packet, release audit disposition review artifact, release audit artifact, release decision artifact, release-readiness artifact, and first-case entry freeze artifact are complete, current, owner-reviewed, and owner-held outside this repository",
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
      "the first-case entry freeze, release-readiness, release decision, release audit, audit disposition, audit disposition reconciliation, owner-decision freshness, post-freshness stop-entry readiness, final entry-readiness freeze, first-case entry preflight lock, final recertification, and owner go/no-go packet labels all point to the same one-case scope",
      "the first-case entry hold state is missing, stale, conflicting, or not `FIRST_CASE_ENTRY_HELD`",
      "the first-case entry release condition status is missing, stale, conflicting, or not `RELEASE_CONDITIONS_READY`",
      "the hold-and-release posture status is missing, stale, conflicting, or not `HOLD_AND_RELEASE_READY`",
      "any `NO-GO`, `DEFER`, `RECERTIFIED_NO_GO`, `RECERTIFIED_DEFERRED`, `AUDIT_DISPOSITION_NO_GO`, `AUDIT_DISPOSITION_DEFERRED`, `ENTRY_RELEASE_AUDIT_FAIL`, `ENTRY_RELEASE_AUDIT_DEFERRED`, `FAIL`, `BLOCKED`, `DEFERRED`, `OWNER_DECISION_STALE`, `OWNER_DECISION_BLOCKED`, `STOP_ENTRY_STALE`, `STOP_ENTRY_BLOCKED`, `ROLLBACK_STALE`, `ROLLBACK_BLOCKED`, `RESUME_STALE`, `RESUME_BLOCKED`, `FINAL_ENTRY_READINESS_STALE`, `FINAL_ENTRY_READINESS_BLOCKED`, `FIRST_CASE_ENTRY_PREFLIGHT_STALE`, `FIRST_CASE_ENTRY_PREFLIGHT_BLOCKED`, `FIRST_CASE_ENTRY_HOLD_STALE`, `FIRST_CASE_ENTRY_HOLD_BLOCKED`, `RELEASE_CONDITIONS_STALE`, `RELEASE_CONDITIONS_BLOCKED`, `HOLD_AND_RELEASE_STALE`, or `HOLD_AND_RELEASE_BLOCKED` label is treated as safe for PHI pilot entry",
      "any `HOLD_AND_RELEASE_READY`, `RELEASE_CONDITIONS_READY`, `FIRST_CASE_ENTRY_HELD`, `FIRST_CASE_ENTRY_PREFLIGHT_LOCKED`, `FINAL_ENTRY_READINESS_FROZEN`, `STOP_ENTRY_READY`, `ROLLBACK_READY`, or `RESUME_READY` label is treated as PHI entry, pilot start, first-case entry release, case-slot release, case creation, hold clearing, production flag approval, auth approval, user-provisioning approval, lab exchange approval, or a substitute for a signed owner GO, final owner recertification, owner-decision freshness, reconciliation, and current PHI production gate `PASS`",
      "client-supplied `accountId`, `labId`, route, packet, audit label, disposition label, reconciliation label, owner decision label, freshness label, stop-entry label, rollback label, resume label, final entry-readiness freeze label, first-case entry preflight lock label, hold-state label, release-condition label, hold-and-release posture label, case slot, entry window, operator, or shortcut fields could override server-held scope",
      "the final owner-held first-case entry hold-and-release review implies any runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, live lab exchange, live lookup, operational routing action, first-case entry release, hold clearing, case-slot release, case creation, pilot start, PHI entry, or PHI behavior"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("keeps hold-and-release review out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-hold-and-release|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryHoldAndRelease|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryHoldAndRelease|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_HOLD_AND_RELEASE|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_HOLD_AND_RELEASE_ENABLED|finalOwnerHeldFirstCaseEntryHoldAndReleaseAllowed:\s*true|firstCaseEntryHoldAndReleaseAllowed:\s*true|holdAndReleaseAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 426 hold-and-release marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");
    const sessionStatus = readRepoFile("session-status.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    expect(roadmap).toContain("Pilot Readiness PHI pilot go/no-go final owner-held first-case entry hold-and-release review");
    expect(status).toContain("Slice 426 current local status");
    expect(status).toContain("PHI pilot go/no-go final owner-held first-case entry hold-and-release review");
    expect(sessionStatus).toContain("Slice 426 Pilot Readiness PHI pilot go/no-go final owner-held first-case entry hold-and-release review");
    expect(handoff).toContain("Current marker after Slice 426 implementation");
  });
});
