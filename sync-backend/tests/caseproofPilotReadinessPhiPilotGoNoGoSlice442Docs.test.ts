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

describe("CaseProof PHI pilot go/no-go Slice 442 final attestation review", () => {
  it("keeps the Slice 442 section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      "## Final Owner-Held First-Case Entry No-Start Evidence Handoff Proof Custody Freshness Reconciliation Discrepancy Disposition Freshness Reconciliation Discrepancy Disposition Freshness Final Attestation Review",
      "has a final owner-held attestation that remains aligned to the current owner decision, final owner recertification, PHI gate, one-case scope",
      "without refreshing evidence, resolving discrepancies, closing findings, approving PHI entry, starting a pilot",
      "This final attestation review is metadata-only",
      "It does not create any route, UI, write path, export, send path, upload/storage path, AI/model call",
      "or PHI behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("requires Slice 442 final attestation fields, matrix rows, and fail-closed labels", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation review label",
      "final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation reviewer",
      "owner no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation authority",
      "source final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness artifact label",
      "no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation status: `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTED`, `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_STALE`, or `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_BLOCKED`",
      "disposition freshness reconciliation discrepancy disposition freshness final attestation review window label",
      "final attestation discrepancy zero-count label",
      "stale final attestation discrepancy zero-count label",
      "missing final attestation discrepancy zero-count label",
      "ambiguous final attestation discrepancy zero-count label",
      "conflicting final attestation discrepancy zero-count label",
      "broader-than-one-case-scope final attestation discrepancy zero-count label",
      "oral-only final attestation discrepancy zero-count label",
      "PHI-in-repo final attestation discrepancy zero-count label",
      "unresolved final attestation discrepancy zero-count label",
      "deferred final attestation discrepancy zero-count label",
      "The owner-held final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation matrix must include one metadata-only row",
      "final attestation label: `ATTESTED`, `STALE`, `BLOCKED`, or `DEFERRED`",
      "no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation status is `NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTED`",
      "final attestation discrepancy, stale final attestation discrepancy, missing final attestation discrepancy, ambiguous final attestation discrepancy, conflicting final attestation discrepancy, broader-than-one-case-scope final attestation discrepancy, oral-only final attestation discrepancy, PHI-in-repo final attestation discrepancy, unresolved final attestation discrepancy, and deferred final attestation discrepancy counts are zero",
      "any final attestation discrepancy count is not zero",
      "any final attestation label is `STALE`, `BLOCKED`, or `DEFERRED`",
      "evidence refresh, discrepancy resolution, finding closure",
      "discrepancy disposition freshness reconciliation discrepancy disposition freshness review, and current PHI production gate `PASS`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("anchors Slice 442 to runbook, checklist, roadmap, status, handoff, and mastermind docs", () => {
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation review as metadata-only proof before any pilot entry"
    );
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(
      "Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation review"
    );
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Slice 442 current local status");
    expect(readRepoFile("session-status.md")).toContain("Slice 442 Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation review");
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Current marker after Slice 442 implementation");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Slice 442: Pilot Readiness PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation review");
  });

  it("keeps Slice 442 out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-no-start-evidence-handoff-proof-custody-freshness-reconciliation-discrepancy-disposition-freshness-reconciliation-discrepancy-disposition-freshness-final-attestation|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestation|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestation|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_ENABLED|finalAttestationAllowed:\s*true|dispositionFreshnessFinalAttestationAllowed:\s*true|noStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationAllowed:\s*true/u
      )
    ).toEqual([]);
  });
});
