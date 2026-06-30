import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const packagePath = "docs/web-sync/phi-pilot-go-no-go.md";
const sliceTitle =
  "Final Owner-Held First-Case Entry No-Start Evidence Handoff Proof Custody Freshness Reconciliation Discrepancy Disposition Freshness Reconciliation Discrepancy Disposition Freshness Final Attestation Freshness Reconciliation Owner Presentation Readiness Freshness Reconciliation Discrepancy Disposition Freshness Review";
const pilotSliceTitle = `Pilot Readiness PHI pilot go/no-go ${sliceTitle.toLowerCase()}`;
const freshnessStatus =
  "NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_OWNER_PRESENTATION_READINESS_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS";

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

describe("CaseProof PHI pilot go/no-go Slice 450 owner presentation readiness freshness reconciliation discrepancy disposition freshness review", () => {
  it("keeps the Slice 450 section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      `## ${sliceTitle}`,
      "owner-held Slice 449 owner presentation readiness freshness reconciliation discrepancy disposition artifact remains fresh",
      "without refreshing evidence, resolving discrepancies, closing findings, presenting the artifact, approving PHI entry, starting a pilot",
      "This owner presentation readiness freshness reconciliation discrepancy disposition freshness review is metadata-only",
      "It does not create any route, UI, write path, export, send path, upload/storage path, AI/model call",
      "or PHI behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("requires Slice 450 owner presentation readiness freshness reconciliation discrepancy disposition freshness fields and fail-closed labels", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness review label",
      "final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reviewer",
      "owner no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness authority",
      "source final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition artifact label",
      `no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness status: \`${freshnessStatus}_FRESH\`, \`${freshnessStatus}_STALE\`, or \`${freshnessStatus}_BLOCKED\``,
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness review window label",
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "stale owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "missing owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "ambiguous owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "conflicting owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "broader-than-one-case-scope owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "oral-only owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "PHI-in-repo owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "unresolved owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "deferred owner presentation readiness freshness reconciliation discrepancy disposition freshness zero-count label",
      "The owner-held final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness matrix must include one metadata-only row",
      "owner presentation readiness freshness reconciliation discrepancy disposition label: `CLEAR`, `OPEN`, `BLOCKED`, or `DEFERRED`",
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness label: `FRESH`, `STALE`, `BLOCKED`, or `DEFERRED`",
      `no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness status is \`${freshnessStatus}_FRESH\``,
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness, stale owner presentation readiness freshness reconciliation discrepancy disposition freshness, missing owner presentation readiness freshness reconciliation discrepancy disposition freshness, ambiguous owner presentation readiness freshness reconciliation discrepancy disposition freshness, conflicting owner presentation readiness freshness reconciliation discrepancy disposition freshness, broader-than-one-case-scope owner presentation readiness freshness reconciliation discrepancy disposition freshness, oral-only owner presentation readiness freshness reconciliation discrepancy disposition freshness, PHI-in-repo owner presentation readiness freshness reconciliation discrepancy disposition freshness, unresolved owner presentation readiness freshness reconciliation discrepancy disposition freshness, and deferred owner presentation readiness freshness reconciliation discrepancy disposition freshness counts are zero",
      "any owner presentation readiness freshness reconciliation discrepancy disposition freshness count is not zero",
      "any owner presentation readiness freshness reconciliation discrepancy disposition freshness label is `STALE`, `BLOCKED`, or `DEFERRED`",
      "owner GO, signed owner decision, or a substitute for a signed owner GO",
      "owner presentation readiness freshness reconciliation discrepancy disposition review, and current PHI production gate `PASS`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("anchors Slice 450 to runbook, checklist, roadmap, status, handoff, mastermind, and master goal docs", () => {
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness review as metadata-only proof before any pilot entry"
    );
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(pilotSliceTitle);
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Slice 450 current local status");
    expect(readRepoFile("session-status.md")).toContain(`Slice 450 ${pilotSliceTitle}`);
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Current marker after Slice 450 implementation");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain(`Slice 450: ${pilotSliceTitle}`);
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("CURRENT PRIORITY OVERRIDE addendum as of 2026-06-30 Slice 450");
  });

  it("keeps Slice 450 out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-no-start-evidence-handoff-proof-custody-freshness-reconciliation-discrepancy-disposition-freshness-reconciliation-discrepancy-disposition-freshness-final-attestation-freshness-reconciliation-owner-presentation-readiness-freshness-reconciliation-discrepancy-disposition-freshness|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliationOwnerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshness|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliationOwnerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshness|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_OWNER_PRESENTATION_READINESS_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_OWNER_PRESENTATION_READINESS_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_ENABLED|ownerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshnessAllowed:\s*true|finalAttestationFreshnessReconciliationOwnerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshnessAllowed:\s*true|noStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliationOwnerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshnessAllowed:\s*true/u
      )
    ).toEqual([]);
  });
});
