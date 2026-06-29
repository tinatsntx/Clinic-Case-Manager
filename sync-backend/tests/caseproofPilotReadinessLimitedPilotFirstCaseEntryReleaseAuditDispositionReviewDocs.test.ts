import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath =
  "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-audit-evidence-checklist.md";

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

describe("CaseProof pilot readiness release audit disposition review", () => {
  it("keeps the owner-held go/no-go disposition review present and non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "## Owner-Held Go/No-Go Disposition Review",
      "owner-held go/no-go disposition review",
      "metadata-only review of the limited pilot first-case entry release audit result",
      "It does not approve PHI entry, pilot start, case-slot release, case creation, first-case entry release",
      "Standing implementation approval is not audit disposition approval",
      "`AUDIT_DISPOSITION_GO` is only an owner-held metadata label"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("anchors disposition review to release audit, owner go/no-go, PHI, and security docs", () => {
    const checklist = readRepoFile(checklistPath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-audit-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-decision-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-final-owner-phi-entry-go-no-go-recertification-evidence-checklist.md",
      "docs/web-sync/phi-pilot-go-no-go.md",
      "docs/web-sync/phi-production-runbook.md",
      "docs/web-sync/security-and-compliance-checklist.md"
    ]) {
      expect(checklist).toContain(reference);
    }

    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(
      "Limited pilot first-case entry release audit owner-held go/no-go disposition review recorded as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "Limited pilot first-case entry release audit owner-held go/no-go disposition review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the limited pilot first-case entry release audit owner-held go/no-go disposition review as metadata-only proof before any pilot entry"
    );
  });

  it("requires disposition fields and metadata-only matrix rows", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "owner-held go/no-go disposition review label",
      "disposition review coordinator",
      "owner disposition authority",
      "source limited pilot first-case entry release audit checklist path",
      "source limited pilot first-case entry release audit artifact label",
      "source limited pilot first-case entry release decision artifact label",
      "source owner go/no-go packet artifact label",
      "source final owner PHI-entry go/no-go recertification artifact label",
      "release audit label: `ENTRY_RELEASE_AUDIT_PASS`, `ENTRY_RELEASE_AUDIT_FAIL`, or `ENTRY_RELEASE_AUDIT_DEFERRED`",
      "release audit status label: `RELEASE_AUDIT_RECORDED`, `BLOCKED`, or `DEFERRED`",
      "audit disposition decision label: `AUDIT_DISPOSITION_GO`, `AUDIT_DISPOSITION_NO_GO`, or `AUDIT_DISPOSITION_DEFERRED`",
      "audit disposition status label: `AUDIT_DISPOSITION_RECORDED`, `BLOCKED`, or `DEFERRED`",
      "The owner-held audit disposition matrix must include one metadata-only row for each release audit result under review",
      "source release audit artifact label",
      "source release audit label",
      "source release audit status label",
      "`AUDIT_DISPOSITION_GO`, `AUDIT_DISPOSITION_NO_GO`, or `AUDIT_DISPOSITION_DEFERRED` disposition label",
      "`AUDIT_DISPOSITION_RECORDED`, `BLOCKED`, or `DEFERRED` disposition status",
      "first-case entry release impact",
      "PHI-entry impact",
      "owner-held storage label"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed unless disposition evidence is current, one-case scoped, and non-approving", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "the source release audit artifact is complete, current, owner-reviewed, and owner-held outside this repository",
      "the release audit label is `ENTRY_RELEASE_AUDIT_PASS` and the release audit status is `RELEASE_AUDIT_RECORDED`",
      "the current owner decision remains `GO` and the final owner recertification remains `RECERTIFIED_GO`",
      "the current PHI production gate remains `PASS` for the exact owner-reviewed backend, web, and database labels",
      "exactly one doctor-office account, one lab or route target, one route-type label, one case slot, one entry window, and one operator role label remain approved",
      "no unresolved entry-blocking finding remains without separately verified remediation evidence and owner-held rationale",
      "the release audit label is missing, stale, conflicting, not `ENTRY_RELEASE_AUDIT_PASS`, or not paired with `RELEASE_AUDIT_RECORDED`",
      "any `AUDIT_DISPOSITION_NO_GO`, `AUDIT_DISPOSITION_DEFERRED`, `ENTRY_RELEASE_AUDIT_FAIL`, `ENTRY_RELEASE_AUDIT_DEFERRED`, `BLOCKED`, or `DEFERRED` label is treated as safe for PHI pilot entry",
      "any `AUDIT_DISPOSITION_GO` label is treated as PHI entry, pilot start, first-case entry release, case-slot release, case creation, production flag approval, auth approval, user-provisioning approval, lab exchange approval, or a substitute for a current owner-held GO decision and current PHI production gate `PASS`",
      "more than one case, account, lab, route target, route-type label, case slot, first-case entry window, operator role, release audit artifact, audit disposition, or disposition owner is approved",
      "client-supplied `accountId`, `labId`, route, packet, audit label, disposition label, case slot, entry window, operator, or shortcut fields could override server-held scope",
      "the review implies any runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, live lab exchange, live lookup, or operational routing action"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("keeps disposition review planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-limited-pilot-first-case-entry-release-audit-disposition-review|caseProofPilotReadinessLimitedPilotFirstCaseEntryReleaseAuditDispositionReview|pilotReadinessLimitedPilotFirstCaseEntryReleaseAuditDispositionReview|CASEPROOF_PILOT_LIMITED_PILOT_FIRST_CASE_ENTRY_RELEASE_AUDIT_DISPOSITION_REVIEW|LIMITED_PILOT_FIRST_CASE_ENTRY_RELEASE_AUDIT_DISPOSITION_REVIEW_ENABLED|pilotLimitedPilotFirstCaseEntryReleaseAuditDispositionReviewAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 420 disposition-review marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");
    const sessionStatus = readRepoFile("session-status.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    expect(roadmap).toContain("Pilot Readiness limited pilot first-case entry release audit owner-held go/no-go disposition review");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 420 current local status");
    expect(status).toContain("release audit owner-held go/no-go disposition review");
    expect(sessionStatus).toContain("Slice 420 Pilot Readiness limited pilot first-case entry release audit owner-held go/no-go disposition review");
    expect(handoff).toContain("Current marker after Slice 420 implementation");
  });
});
