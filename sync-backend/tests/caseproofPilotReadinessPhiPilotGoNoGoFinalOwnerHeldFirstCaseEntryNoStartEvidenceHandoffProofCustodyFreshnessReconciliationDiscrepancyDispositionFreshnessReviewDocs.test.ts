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

describe("CaseProof PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review", () => {
  it("keeps the final discrepancy disposition freshness section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      "## Final Owner-Held First-Case Entry No-Start Evidence Handoff Proof Custody Freshness Reconciliation Discrepancy Disposition Freshness Review",
      "record whether the final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition review remains fresh enough to rely on",
      "This freshness review is metadata-only",
      "It does not refresh evidence, resolve discrepancies, close findings, approve PHI entry, start a pilot, release first-case entry, clear a hold, open an entry window",
      "or create runtime behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("anchors discrepancy disposition freshness review to pilot evidence, PHI gate, runbook, and security docs", () => {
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
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review as metadata-only proof before any pilot entry"
    );
  });

  it("requires discrepancy disposition freshness fields, matrix rows, and fail-closed labels", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review label",
      "final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness coordinator",
      "owner no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness authority",
      "source final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition artifact label",
      "no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness status: `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESH`, `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_STALE`, or `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_BLOCKED`",
      "discrepancy disposition freshness review window label",
      "discrepancy disposition freshness review timestamp label",
      "discrepancy disposition freshness reviewer label",
      "discrepancy disposition freshness zero-count label",
      "stale disposition artifact zero-count label",
      "missing disposition artifact zero-count label",
      "ambiguous disposition artifact zero-count label",
      "conflicting disposition artifact zero-count label",
      "broader-than-one-case-scope disposition freshness zero-count label",
      "oral-only disposition freshness zero-count label",
      "PHI-in-repo disposition freshness zero-count label",
      "unresolved discrepancy disposition freshness zero-count label",
      "deferred discrepancy disposition freshness zero-count label",
      "no-refresh/no-resolution/no-closure attestation label",
      "The owner-held final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness matrix must include one metadata-only row for each disposition freshness domain needed before first-case entry",
      "first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness domain label",
      "discrepancy disposition freshness label: `FRESH`, `STALE`, `BLOCKED`, or `DEFERRED`",
      "no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness status label",
      "no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness status is `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESH`",
      "discrepancy disposition freshness, stale disposition artifact, missing disposition artifact, ambiguous disposition artifact, conflicting disposition artifact, broader-than-one-case-scope disposition freshness, oral-only disposition freshness, PHI-in-repo disposition freshness, unresolved discrepancy disposition freshness, and deferred discrepancy disposition freshness counts are zero",
      "the no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness status is missing, stale, conflicting, outside the recorded freshness window, or not `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESH`",
      "any discrepancy disposition freshness count is not zero",
      "any discrepancy disposition freshness label is `STALE`, `BLOCKED`, or `DEFERRED`",
      "evidence refresh, discrepancy resolution, finding closure",
      "the final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review implies any runtime route, UI control, write path"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("keeps discrepancy disposition freshness review out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-no-start-evidence-handoff-proof-custody-freshness-reconciliation-discrepancy-disposition-freshness|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshness|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshness|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_ENABLED|discrepancyDispositionFreshnessAllowed:\s*true|proofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessAllowed:\s*true|noStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 437 discrepancy disposition freshness marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");
    const sessionStatus = readRepoFile("session-status.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    expect(roadmap).toContain("Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review");
    expect(status).toContain("Slice 437 current local status");
    expect(status).toContain("PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review");
    expect(sessionStatus).toContain("Slice 437 Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review");
    expect(handoff).toContain("Current marker after Slice 437 implementation");
  });
});
