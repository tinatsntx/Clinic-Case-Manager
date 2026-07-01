import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const packagePath = "docs/web-sync/phi-pilot-go-no-go.md";
const sliceTitle =
  "Final Owner-Held First-Case Entry No-Start Evidence Handoff Proof Custody Freshness Reconciliation Discrepancy Disposition Freshness Reconciliation Discrepancy Disposition Freshness Final Attestation Freshness Reconciliation Owner Presentation Readiness Freshness Reconciliation Discrepancy Disposition Freshness Reconciliation Discrepancy Review";
const pilotSliceTitle = `Pilot Readiness PHI pilot go/no-go ${sliceTitle.toLowerCase()}`;
const clearStatus =
  "NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_OWNER_PRESENTATION_READINESS_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_CLEAR";
const discrepancyProblemStatus =
  "NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_OWNER_PRESENTATION_READINESS_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY";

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

describe("CaseProof PHI pilot go/no-go Slice 452 owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review", () => {
  it("keeps the Slice 452 section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      `## ${sliceTitle}`,
      "owner-held Slice 451 owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation artifact has any stale, missing, ambiguous, conflicting, broader-than-one-case-scope, oral-only, PHI-in-repo, unresolved, or deferred discrepancy labels",
      "without refreshing evidence, resolving discrepancies, closing findings, presenting the artifact, approving PHI entry, starting a pilot",
      "This owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review is metadata-only",
      "It does not create any route, UI, write path, export, send path, upload/storage path, AI/model call",
      "or PHI behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("requires Slice 452 owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy fields and fail-closed labels", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review label",
      "final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy reviewer",
      "owner no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy authority",
      "source final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation artifact label",
      `no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy status: \`${clearStatus}\`, \`${discrepancyProblemStatus}_OPEN\`, or \`${discrepancyProblemStatus}_BLOCKED\``,
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review window label",
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "stale owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "missing owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "ambiguous owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "conflicting owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "broader-than-one-case-scope owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "oral-only owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "PHI-in-repo owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "unresolved owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "deferred owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy zero-count label",
      "The owner-held final first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy matrix must include one metadata-only row",
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation label: `RECONCILED`, `STALE`, `BLOCKED`, or `DEFERRED`",
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy type label: `NONE`, `STALE`, `MISSING`, `AMBIGUOUS`, `CONFLICTING`, `BROADER_THAN_SCOPE`, `ORAL_ONLY`, or `PHI_IN_REPO`",
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition label: `CLEAR`, `OPEN`, `BLOCKED`, or `DEFERRED`",
      `no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy status is \`${clearStatus}\``,
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, stale owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, missing owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, ambiguous owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, conflicting owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, broader-than-one-case-scope owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, oral-only owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, PHI-in-repo owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, unresolved owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, and deferred owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy counts are zero",
      "any owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy count is not zero",
      "any owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition label is `OPEN`, `BLOCKED`, or `DEFERRED`",
      "any owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy type label is `STALE`, `MISSING`, `AMBIGUOUS`, `CONFLICTING`, `BROADER_THAN_SCOPE`, `ORAL_ONLY`, or `PHI_IN_REPO`",
      "owner GO, signed owner decision, or a substitute for a signed owner GO",
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation review, and current PHI production gate `PASS`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("anchors Slice 452 to runbook, checklist, roadmap, status, handoff, mastermind, and master goal docs", () => {
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness reconciliation owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review as metadata-only proof before any pilot entry"
    );
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(pilotSliceTitle);
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Slice 452 current local status");
    expect(readRepoFile("session-status.md")).toContain(`Slice 452 ${pilotSliceTitle}`);
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Current marker after Slice 452 implementation");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain(`Slice 452: ${pilotSliceTitle}`);
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("CURRENT PRIORITY OVERRIDE addendum as of 2026-07-01 Slice 452");
  });

  it("keeps Slice 452 out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-no-start-evidence-handoff-proof-custody-freshness-reconciliation-discrepancy-disposition-freshness-reconciliation-discrepancy-disposition-freshness-final-attestation-freshness-reconciliation-owner-presentation-readiness-freshness-reconciliation-discrepancy-disposition-freshness-reconciliation-discrepancy|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliationOwnerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancy|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliationOwnerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancy|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_OWNER_PRESENTATION_READINESS_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_EVIDENCE_HANDOFF_PROOF_CUSTODY_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_FINAL_ATTESTATION_FRESHNESS_RECONCILIATION_OWNER_PRESENTATION_READINESS_FRESHNESS_RECONCILIATION_DISCREPANCY_DISPOSITION_FRESHNESS_RECONCILIATION_DISCREPANCY_ENABLED|ownerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyAllowed:\s*true|finalAttestationFreshnessReconciliationOwnerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyAllowed:\s*true|noStartEvidenceHandoffProofCustodyFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyDispositionFreshnessFinalAttestationFreshnessReconciliationOwnerPresentationReadinessFreshnessReconciliationDiscrepancyDispositionFreshnessReconciliationDiscrepancyAllowed:\s*true/u
      )
    ).toEqual([]);
  });
});
