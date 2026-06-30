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

describe("CaseProof PHI pilot go/no-go Slice 444 final attestation freshness reconciliation review", () => {
  it("keeps the Slice 444 section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      "## Final Owner-Held First-Case Entry No-Start Evidence Handoff Proof Custody Freshness Reconciliation Discrepancy Disposition Freshness Reconciliation Discrepancy Disposition Freshness Final Attestation Freshness Reconciliation Review",
      "final attestation freshness artifact remains reconciled to the current owner decision, final owner recertification, PHI gate, one-case scope",
      "without refreshing evidence, resolving discrepancies, closing findings, approving PHI entry, starting a pilot",
      "This final attestation freshness reconciliation review is metadata-only",
      "It does not create any route, UI, write path, export, send path, upload/storage path, AI/model call",
      "or PHI behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("requires Slice 444 final attestation freshness reconciliation fields, matrix rows, and fail-closed labels", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation review label",
      "final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation reviewer",
      "owner no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation authority",
      "source final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness artifact label",
      "no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation status: `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILED`, `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_STALE`, or `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_BLOCKED`",
      "final attestation freshness reconciliation review window label",
      "final attestation freshness reconciliation discrepancy zero-count label",
      "stale final attestation freshness reconciliation discrepancy zero-count label",
      "missing final attestation freshness reconciliation discrepancy zero-count label",
      "ambiguous final attestation freshness reconciliation discrepancy zero-count label",
      "conflicting final attestation freshness reconciliation discrepancy zero-count label",
      "broader-than-one-case-scope final attestation freshness reconciliation discrepancy zero-count label",
      "oral-only final attestation freshness reconciliation discrepancy zero-count label",
      "PHI-in-repo final attestation freshness reconciliation discrepancy zero-count label",
      "unresolved final attestation freshness reconciliation discrepancy zero-count label",
      "deferred final attestation freshness reconciliation discrepancy zero-count label",
      "The owner-held final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation matrix must include one metadata-only row",
      "final attestation freshness reconciliation label: `RECONCILED`, `STALE`, `BLOCKED`, or `DEFERRED`",
      "no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation status is `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILED`",
      "final attestation freshness reconciliation discrepancy, stale final attestation freshness reconciliation discrepancy, missing final attestation freshness reconciliation discrepancy, ambiguous final attestation freshness reconciliation discrepancy, conflicting final attestation freshness reconciliation discrepancy, broader-than-one-case-scope final attestation freshness reconciliation discrepancy, oral-only final attestation freshness reconciliation discrepancy, PHI-in-repo final attestation freshness reconciliation discrepancy, unresolved final attestation freshness reconciliation discrepancy, and deferred final attestation freshness reconciliation discrepancy counts are zero",
      "any final attestation freshness reconciliation discrepancy count is not zero",
      "any final attestation freshness reconciliation label is `STALE`, `BLOCKED`, or `DEFERRED`",
      "owner GO, or a substitute for a signed owner GO",
      "final attestation freshness review, and current PHI production gate `PASS`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("anchors Slice 444 to runbook, checklist, roadmap, status, handoff, and mastermind docs", () => {
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation review as metadata-only proof before any pilot entry"
    );
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(
      "Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation review"
    );
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Slice 444 current local status");
    expect(readRepoFile("session-status.md")).toContain("Slice 444 Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation review");
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Current marker after Slice 444 implementation");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Slice 444: Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation review");
  });

  it("keeps Slice 444 out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-no-start-evidence-handoff-proof-custody-freshness-reconciliation-discrepancy-disposition-freshness-reconciliation-discrepancy-disposition-freshness-final-attestation-freshness-reconciliation|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliation|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliation|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_ENABLED|finalAttestationFreshnessReconciliationAllowed:\s*true|dispositionFreshnessFinalAttestationFreshnessReconciliationAllowed:\s*true|noStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliationAllowed:\s*true/u
      )
    ).toEqual([]);
  });
});
