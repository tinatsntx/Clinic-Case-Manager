import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const packagePath = "docs/web-sync/phi-pilot-go-no-go.md";
const sliceTitle = "Final Owner-Held First-Case Entry No-Start Roadmap Continuation Handoff Boundary Freshness Review";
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

describe("CaseProof PHI pilot go/no-go Slice 454 roadmap continuation boundary freshness review", () => {
  it("keeps the Slice 454 section present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(packagePath))).toBe(true);

    const source = readRepoFile(packagePath);

    for (const phrase of [
      `## ${sliceTitle}`,
      "record the owner-held roadmap continuation handoff boundary freshness review after Slice 453 and roadmap item 330",
      "whether the Slice 453 continuation boundary remains current",
      "whether the next roadmap item is explicitly named",
      "no further numbered roadmap item is implied",
      "This roadmap continuation handoff boundary freshness review is metadata-only",
      "It does not create any route, UI, write path, export, send path, upload/storage path, AI/model call",
      "or PHI behavior"
    ]) {
      expect(source).toContain(phrase);
    }
  });

  it("requires Slice 454 roadmap continuation freshness fields and fail-closed labels", () => {
    const source = readRepoFile(packagePath);

    for (const required of [
      "PHI pilot go/no-go final owner-held first-case entry no-start roadmap continuation handoff boundary freshness review label",
      "source Slice 453 roadmap continuation handoff boundary review label",
      "source roadmap item 330 label",
      "current named roadmap item 330 label",
      "no further numbered roadmap item implied label",
      "roadmap continuation handoff boundary freshness status: `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_FRESH`, `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_STALE`, or `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_BLOCKED`",
      "roadmap continuation next item status: `ROADMAP_CONTINUATION_NEXT_ITEM_STILL_NAMED`, `ROADMAP_CONTINUATION_NEXT_ITEM_MISSING`, or `ROADMAP_CONTINUATION_NEXT_ITEM_AMBIGUOUS`",
      "roadmap continuation new numbered item status: `NO_NEW_NUMBERED_ROADMAP_ITEM_IMPLIED`, `NEW_NUMBERED_ROADMAP_ITEM_REQUESTED`, or `NEW_NUMBERED_ROADMAP_ITEM_AMBIGUOUS`",
      "roadmap continuation scope status: `DOCS_STATIC_OWNER_HELD`, `RUNTIME_SCOPE_REQUESTED`, or `AMBIGUOUS_SCOPE`",
      "roadmap continuation first-case entry state: `FIRST_CASE_ENTRY_NOT_STARTED`, `FIRST_CASE_ENTRY_OBSERVATION_STALE`, or `FIRST_CASE_ENTRY_OBSERVATION_BLOCKED`",
      "no-runtime-adoption attestation label",
      "source roadmap item 330 is recorded as complete and still docs/static",
      "current named roadmap item 330 remains the recorded next item from Slice 453 before follow-on work continues",
      "no further numbered roadmap item is implied by this freshness boundary",
      "roadmap continuation handoff boundary freshness status is `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_FRESH`",
      "roadmap continuation next item status is `ROADMAP_CONTINUATION_NEXT_ITEM_STILL_NAMED`",
      "roadmap continuation new numbered item status is `NO_NEW_NUMBERED_ROADMAP_ITEM_IMPLIED`",
      "roadmap continuation scope status is `DOCS_STATIC_OWNER_HELD`",
      "entry-window opening state is `ENTRY_WINDOW_NOT_OPENED`",
      "first-case hold clearing state is `FIRST_CASE_HOLD_NOT_CLEARED`",
      "case-slot release state is `CASE_SLOT_NOT_RELEASED`",
      "first-case entry state is `FIRST_CASE_ENTRY_NOT_STARTED`",
      "no route, UI, write, export, send, upload/storage, AI/model call, lab exchange, public link",
      "the next roadmap item is not docs/static and owner-held",
      "the continuation freshness boundary is used as approval for owner GO, signed owner decision, PHI entry, pilot start",
      "the roadmap continuation handoff boundary freshness status is `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_STALE` or `ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_BLOCKED`",
      "the roadmap continuation next item status is `ROADMAP_CONTINUATION_NEXT_ITEM_MISSING` or `ROADMAP_CONTINUATION_NEXT_ITEM_AMBIGUOUS`",
      "the roadmap continuation new numbered item status is `NEW_NUMBERED_ROADMAP_ITEM_REQUESTED` or `NEW_NUMBERED_ROADMAP_ITEM_AMBIGUOUS`",
      "the roadmap continuation scope status is `RUNTIME_SCOPE_REQUESTED` or `AMBIGUOUS_SCOPE`",
      "any route/UI/write/export/send/upload/AI/lab-exchange/public-link flag label is `REQUESTED` or `AMBIGUOUS`"
    ]) {
      expect(source).toContain(required);
    }
  });

  it("anchors Slice 454 to runbook, checklist, roadmap, status, handoff, mastermind, and master goal docs", () => {
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(
      "roadmap continuation handoff boundary freshness review is reviewed as metadata-only proof"
    );
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the PHI pilot go/no-go final owner-held first-case entry no-start roadmap continuation handoff boundary freshness review as metadata-only proof"
    );
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(pilotSliceTitle);
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(
      "no further numbered roadmap item is implied"
    );
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Slice 454 current local status");
    expect(readRepoFile("session-status.md")).toContain(`Slice 454 ${pilotSliceTitle}`);
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Current marker after Slice 454 implementation");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain(`Slice 454: ${pilotSliceTitle}`);
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("CURRENT PRIORITY OVERRIDE addendum as of 2026-07-01 Slice 454");
  });

  it("keeps Slice 454 out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /phi-pilot-go-no-go-final-owner-held-first-case-entry-no-start-roadmap-continuation-handoff-boundary-freshness|caseProofPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartRoadmapContinuationHandoffBoundaryFreshness|pilotReadinessPhiPilotGoNoGoFinalOwnerHeldFirstCaseEntryNoStartRoadmapContinuationHandoffBoundaryFreshness|CASEPROOF_PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_FRESHNESS|PHI_PILOT_GO_NO_GO_FINAL_OWNER_HELD_FIRST_CASE_ENTRY_NO_START_ROADMAP_CONTINUATION_HANDOFF_BOUNDARY_FRESHNESS_ENABLED|roadmapContinuationHandoffBoundaryFreshnessAllowed:\s*true|firstCaseEntryNoStartRoadmapContinuationHandoffBoundaryFreshnessAllowed:\s*true/u
      )
    ).toEqual([]);
  });
});
