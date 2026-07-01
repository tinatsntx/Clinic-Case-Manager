import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const packagePath = "docs/web-sync/phi-pilot-go-no-go.md";
const sliceTitle = "Final Owner-Held First-Case Entry No-Start Roadmap Continuation Handoff Boundary Review";
const pilotSliceTitle = `Pilot Readiness PHI pilot go/no-go ${sliceTitle.toLowerCase()}`;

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

describe("CaseProof PHI pilot go/no-go Slice 453 roadmap continuation handoff boundary review", () => {
  it("keeps the Slice 453 section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      `## ${sliceTitle}`,
      "record the owner-held roadmap continuation handoff boundary after Slice 452 and roadmap item 329",
      "whether the next work item is explicitly named, docs/static, owner-held, and non-runtime",
      "This roadmap continuation handoff boundary review is metadata-only",
      "It does not create any route, UI, write path, export, send path, upload/storage path, AI/model call",
      "or PHI behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("requires Slice 453 roadmap continuation fields and fail-closed labels", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry no-start roadmap continuation handoff boundary review label",
      "source Slice 452 owner presentation readiness freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review label",
      "source roadmap item 329 label",
      "next roadmap item 330 label",
      "roadmap continuation handoff boundary status: `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_NAMED`, `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_MISSING`, or `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_BLOCKED`",
      "roadmap continuation scope status: `DOCS_STATIC_OWNER_HELD`, `RUNTIME_SCOPE_REQUESTED`, or `AMBIGUOUS_SCOPE`",
      "roadmap continuation first-case entry state: `FIRST_CASE_ENTRY_NOT_STARTED`, `FIRST_CASE_ENTRY_OBSERVATION_STALE`, or `FIRST_CASE_ENTRY_OBSERVATION_BLOCKED`",
      "no-runtime-adoption attestation label",
      "source roadmap item 329 is recorded as complete and still docs/static",
      "next roadmap item 330 is named before follow-on work continues",
      "roadmap continuation handoff boundary status is `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_NAMED`",
      "roadmap continuation scope status is `DOCS_STATIC_OWNER_HELD`",
      "entry-window opening state is `ENTRY_WINDOW_NOT_OPENED`",
      "first-case hold clearing state is `FIRST_CASE_HOLD_NOT_CLEARED`",
      "case-slot release state is `CASE_SLOT_NOT_RELEASED`",
      "first-case entry state is `FIRST_CASE_ENTRY_NOT_STARTED`",
      "no route, UI, write, export, send, upload/storage, AI/model call, lab exchange, public link",
      "the next roadmap item is not docs/static and owner-held",
      "the continuation boundary is used as approval for owner GO, signed owner decision, PHI entry, pilot start",
      "the roadmap continuation handoff boundary status is `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_MISSING` or `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_BLOCKED`",
      "the roadmap continuation scope status is `RUNTIME_SCOPE_REQUESTED` or `AMBIGUOUS_SCOPE`",
      "any route/UI/write/export/send/upload/AI/lab-exchange/public-link flag label is `REQUESTED` or `AMBIGUOUS`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("anchors Slice 453 to runbook, checklist, roadmap, status, handoff, mastermind, and master goal docs", () => {
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "roadmap continuation handoff boundary review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry no-start roadmap continuation handoff boundary review as metadata-only proof"
    );
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(pilotSliceTitle);
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("330. Pilot Readiness PHI pilot go/no-go");
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Slice 453 current local status");
    expect(readRepoFile("session-status.md")).toContain(`Slice 453 ${pilotSliceTitle}`);
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Current marker after Slice 453 implementation");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain(`Slice 453: ${pilotSliceTitle}`);
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("CURRENT PRIORITY OVERRIDE addendum as of 2026-07-01 Slice 453");
  });

  it("keeps Slice 453 out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-no-start-roadmap-continuation-handoff-boundary|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartRoadmapContinuationHandoffBoundary|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartRoadmapContinuationHandoffBoundary|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_ROADMAP_CONTINUATION_HANDOFF_BOUNDARY|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_ENABLED|roadmapContinuationHandoffBoundaryAllowed:\s*true|firstCaseEntryNoStartRoadmapContinuationHandoffBoundaryAllowed:\s*true/u
      )
    ).toEqual([]);
  });
});
