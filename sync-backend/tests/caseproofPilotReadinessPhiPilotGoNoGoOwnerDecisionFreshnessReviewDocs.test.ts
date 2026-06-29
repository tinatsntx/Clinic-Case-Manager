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

describe("CaseProof PHI pilot go/no-go owner-decision freshness review", () => {
  it("keeps the freshness review section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      "## Owner-Decision Freshness Review",
      "Before any first-case entry, the PHI pilot go/no-go package must review whether the already-recorded owner decision remains fresh after the audit disposition reconciliation",
      "This review is metadata-only",
      "It does not approve PHI entry, start a pilot, release first-case entry, release a case slot, create a case, enable production flags",
      "or create runtime behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("anchors freshness review to owner go/no-go, final recertification, audit disposition, PHI gate, and security docs", () => {
    const source = readRepoFile(packagePath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-audit-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-decision-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-final-owner-phi-entry-go-no-go-recertification-evidence-checklist.md",
      "docs/web-sync/phi-production-runbook.md",
      "scripts/web-sync-phi-production-gate.mjs"
    ]) {
      expect(source).toContain(reference);
    }

    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "PHI pilot go/no-go owner-decision freshness review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go owner-decision freshness review as metadata-only proof before any pilot entry"
    );
  });

  it("requires freshness fields and owner-held metadata-only matrix rows", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go owner-decision freshness review label",
      "freshness review coordinator",
      "owner decision authority",
      "clinical freshness reviewer role",
      "technical freshness reviewer role",
      "security/compliance freshness reviewer role",
      "support/on-call freshness reviewer role",
      "source owner go/no-go packet artifact label",
      "source final owner PHI-entry go/no-go recertification artifact label",
      "source PHI pilot go/no-go audit disposition reconciliation artifact label",
      "owner decision freshness window",
      "owner decision timestamp label",
      "freshness review timestamp label",
      "current owner decision label: `GO`, `NO-GO`, or `DEFER`",
      "current final recertification label: `RECERTIFIED_GO`, `RECERTIFIED_NO_GO`, or `RECERTIFIED_DEFERRED`",
      "current PHI production gate status: `PASS`, `FAIL`, or `DEFERRED`",
      "owner decision freshness status label: `OWNER_DECISION_FRESH`, `OWNER_DECISION_STALE`, or `OWNER_DECISION_BLOCKED`",
      "The owner-held freshness matrix must include one metadata-only row for each owner-decision evidence domain needed before first-case entry",
      "freshness evidence domain label",
      "current, stale, missing, or conflicting evidence status",
      "first-case entry impact",
      "owner decision freshness status: `OWNER_DECISION_FRESH`, `OWNER_DECISION_STALE`, or `OWNER_DECISION_BLOCKED`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("fails closed unless owner decision, final recertification, PHI gate, audit disposition, and one-case scope are fresh", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "the source owner go/no-go packet, final owner PHI-entry go/no-go recertification artifact, PHI pilot go/no-go audit disposition reconciliation artifact, release audit disposition review artifact, release audit artifact, and release decision artifact are complete, current, owner-reviewed, and owner-held outside this repository",
      "the current owner decision remains `GO` and remains inside the owner decision freshness window",
      "the final owner recertification remains `RECERTIFIED_GO`",
      "the source audit disposition label is `AUDIT_DISPOSITION_GO` and the source disposition status is `AUDIT_DISPOSITION_RECORDED`",
      "the source release audit label is `ENTRY_RELEASE_AUDIT_PASS` and the source release audit status is `RELEASE_AUDIT_RECORDED`",
      "the PHI pilot go/no-go reconciliation status remains `PHI_GO_NO_GO_RECONCILED`",
      "the current PHI production resource gate remains `PASS` for the exact owner-reviewed backend, web, and database labels",
      "the first-case entry freeze, release-readiness, release decision, release audit, audit disposition, audit disposition reconciliation, final recertification, and owner go/no-go packet labels all point to the same one-case scope",
      "the owner decision label is missing, stale, conflicting, outside the owner decision freshness window, not `GO`, or not owner-held with the rest of the PHI pilot go/no-go package",
      "the final owner recertification label is missing, stale, conflicting, or not `RECERTIFIED_GO`",
      "the current PHI production gate status is missing, stale, conflicting, or not `PASS`",
      "any `NO-GO`, `DEFER`, `RECERTIFIED_NO_GO`, `RECERTIFIED_DEFERRED`, `AUDIT_DISPOSITION_NO_GO`, `AUDIT_DISPOSITION_DEFERRED`, `ENTRY_RELEASE_AUDIT_FAIL`, `ENTRY_RELEASE_AUDIT_DEFERRED`, `FAIL`, `BLOCKED`, `DEFERRED`, `OWNER_DECISION_STALE`, or `OWNER_DECISION_BLOCKED` label is treated as safe for PHI pilot entry",
      "any `OWNER_DECISION_FRESH` label is treated as PHI entry, pilot start, first-case entry release, case-slot release, case creation, production flag approval, auth approval, user-provisioning approval, lab exchange approval, or a substitute for a signed owner GO, final owner recertification, and current PHI production gate `PASS`",
      "client-supplied `accountId`, `labId`, route, packet, audit label, disposition label, reconciliation label, owner decision label, freshness label, case slot, entry window, operator, or shortcut fields could override server-held scope",
      "the freshness review implies any runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, live lab exchange, live lookup, or operational routing action"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("keeps freshness review out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-owner-decision-freshness|caseProofPhiPilotGoNoGoOwnerDecisionFreshness|pilotReadinessPhiPilotGoNoGoOwnerDecisionFreshness|CASEPROOF_PHI_PILOT_GO_NO_GO_OWNER_DECISION_FRESHNESS|PHI_PILOT_GO_NO_GO_OWNER_DECISION_FRESHNESS_ENABLED|ownerDecisionFreshnessAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 422 freshness marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");
    const sessionStatus = readRepoFile("session-status.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    expect(roadmap).toContain("Pilot Readiness PHI pilot go/no-go owner-decision freshness review");
    expect(status).toContain("Slice 422 current local status");
    expect(status).toContain("PHI pilot go/no-go owner-decision freshness review");
    expect(sessionStatus).toContain("Slice 422 Pilot Readiness PHI pilot go/no-go owner-decision freshness review");
    expect(handoff).toContain("Current marker after Slice 422 implementation");
  });
});
