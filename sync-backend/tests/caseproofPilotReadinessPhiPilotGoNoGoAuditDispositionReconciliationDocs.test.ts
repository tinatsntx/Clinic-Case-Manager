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

describe("CaseProof PHI pilot go/no-go audit disposition reconciliation", () => {
  it("keeps the reconciliation section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      "## Audit Disposition Reconciliation",
      "Before the owner can sign `GO`, the PHI pilot go/no-go package must reconcile the limited pilot first-case entry release audit disposition review against this package",
      "This reconciliation is metadata-only",
      "It does not approve PHI entry, start a pilot, release first-case entry, release a case slot, create a case, enable production flags",
      "or create runtime behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("anchors reconciliation to audit disposition, owner go/no-go, PHI gate, and security docs", () => {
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
      "PHI pilot go/no-go audit disposition reconciliation is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go audit disposition reconciliation as metadata-only proof before any pilot entry"
    );
  });

  it("requires reconciliation fields and owner-held metadata-only matrix rows", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go audit disposition reconciliation label",
      "reconciliation coordinator",
      "owner decision authority",
      "clinical reconciliation reviewer role",
      "technical reconciliation reviewer role",
      "security/compliance reconciliation reviewer role",
      "support/on-call reconciliation reviewer role",
      "source release audit disposition review artifact label",
      "source release audit artifact label",
      "source release decision artifact label",
      "source owner go/no-go packet artifact label",
      "source final owner PHI-entry go/no-go recertification artifact label",
      "release audit label: `ENTRY_RELEASE_AUDIT_PASS`, `ENTRY_RELEASE_AUDIT_FAIL`, or `ENTRY_RELEASE_AUDIT_DEFERRED`",
      "audit disposition label: `AUDIT_DISPOSITION_GO`, `AUDIT_DISPOSITION_NO_GO`, or `AUDIT_DISPOSITION_DEFERRED`",
      "owner go/no-go package decision label: `GO`, `NO-GO`, or `DEFER`",
      "PHI pilot go/no-go reconciliation status label: `PHI_GO_NO_GO_RECONCILED`, `BLOCKED`, or `DEFERRED`",
      "The owner-held reconciliation matrix must include one metadata-only row for each PHI pilot go/no-go evidence domain affected by the audit disposition review",
      "source audit disposition label",
      "source audit disposition status label",
      "PHI pilot go/no-go impact",
      "first-case entry release impact",
      "reconciliation status: `PHI_GO_NO_GO_RECONCILED`, `BLOCKED`, or `DEFERRED`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("fails closed unless audit disposition, owner GO, PHI gate, and one-case scope are current", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "the source audit disposition review artifact is complete, current, owner-reviewed, and owner-held outside this repository",
      "the source audit disposition label is `AUDIT_DISPOSITION_GO` and the source disposition status is `AUDIT_DISPOSITION_RECORDED`",
      "the source release audit label is `ENTRY_RELEASE_AUDIT_PASS` and the source release audit status is `RELEASE_AUDIT_RECORDED`",
      "the current owner decision remains `GO` and the final owner recertification remains `RECERTIFIED_GO`",
      "the current PHI production resource gate remains `PASS` for the exact owner-reviewed backend, web, and database labels",
      "the first-case entry freeze, release-readiness, release decision, release audit, audit disposition, final reconciliation, final recertification, and owner go/no-go packet labels all point to the same one-case scope",
      "exactly one doctor-office account, one lab or route target, one route-type label, one case slot, one entry window, and one operator role label remain approved",
      "no unresolved entry-blocking finding remains without separately verified remediation evidence and owner-held rationale",
      "the audit disposition label is missing, stale, conflicting, not `AUDIT_DISPOSITION_GO`, or not paired with `AUDIT_DISPOSITION_RECORDED`",
      "any `AUDIT_DISPOSITION_NO_GO`, `AUDIT_DISPOSITION_DEFERRED`, `ENTRY_RELEASE_AUDIT_FAIL`, `ENTRY_RELEASE_AUDIT_DEFERRED`, `NO-GO`, `DEFER`, `BLOCKED`, or `DEFERRED` label is treated as safe for PHI pilot entry",
      "any `PHI_GO_NO_GO_RECONCILED` label is treated as PHI entry, pilot start, first-case entry release, case-slot release, case creation, production flag approval, auth approval, user-provisioning approval, lab exchange approval, or a substitute for a signed owner GO and current PHI production gate `PASS`",
      "client-supplied `accountId`, `labId`, route, packet, audit label, disposition label, reconciliation label, case slot, entry window, operator, or shortcut fields could override server-held scope",
      "the reconciliation implies any runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, support ticket, incident record, production flag change, live lab exchange, live lookup, or operational routing action"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("keeps reconciliation out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-audit-disposition-reconciliation|caseProofPhiPilotGoNoGoAuditDispositionReconciliation|pilotReadinessPhiPilotGoNoGoAuditDispositionReconciliation|CASEPROOF_PHI_PILOT_GO_NO_GO_AUDIT_DISPOSITION_RECONCILIATION|PHI_PILOT_GO_NO_GO_AUDIT_DISPOSITION_RECONCILIATION_ENABLED|phiPilotGoNoGoAuditDispositionReconciliationAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 421 reconciliation marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");
    const sessionStatus = readRepoFile("session-status.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    expect(roadmap).toContain("Pilot Readiness PHI pilot go/no-go audit disposition reconciliation");
    expect(status).toContain("Slice 421 current local status");
    expect(status).toContain("PHI pilot go/no-go audit disposition reconciliation");
    expect(sessionStatus).toContain("Slice 421 Pilot Readiness PHI pilot go/no-go audit disposition reconciliation");
    expect(handoff).toContain("Current marker after Slice 421 implementation");
  });
});
