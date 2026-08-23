import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const routePath = "sync-backend/src/routes/caseProofAccountScopes.ts";
const repoFileCache = new Map<string, string>();

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  const cached = repoFileCache.get(relativePath);
  if (cached !== undefined) return cached;
  if (relativePath === "web/src/pages/CaseProofPage.tsx") {
    const source = [
      "web/src/pages/CaseProofPage.tsx",
      "web/src/pages/caseproof/CaseProofModulePage.tsx",
      "web/src/pages/caseproof/CaseProofHomePage.tsx",
      "web/src/pages/caseproof/CaseProofModuleNavigation.tsx",
      "web/src/pages/caseproof/CaseProofReferencePage.tsx",
      "web/src/pages/caseproof/CaseProofStateCard.tsx",
      "web/src/pages/caseproof/CaseProofSyntheticVisionDemo.tsx",
      "web/src/pages/caseproof/CaseProofSyntheticVisionTypes.ts",
      "web/src/pages/caseproof/CaseProofTrialHome.tsx",
      "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx"
    ]
      .map((sourcePath) => readFileSync(pathFor(sourcePath), "utf8"))
      .join("\n");
    repoFileCache.set(relativePath, source);
    return source;
  }
  const source = readFileSync(pathFor(relativePath), "utf8");
  repoFileCache.set(relativePath, source);
  return source;
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx"]): string[] {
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

describe("CaseProof account-scopes endpoint static boundary", () => {
  it("keeps the backend route GET-only and path-parameter-free", () => {
    const source = readRepoFile(routePath);

    expect(source).toContain('app.get(\n    "/v1/caseproof/account-scopes"');
    expect(source).not.toMatch(/\bapp\.(?:post|put|patch|delete)\b/u);
    expect(source).not.toMatch(/\/v1\/caseproof\/account-scopes\/:/iu);
    expect(source).not.toMatch(/\brequest\.(?:query|body|params)\b/u);
    expect(source).toContain('preHandler: requireRole(config, "viewer")');
    expect(source).toContain("listMembershipsForUser(request.actor!.id)");
    expect(source).not.toMatch(/\b(?:getAccountById|getMembership|getMembershipForUser)\s*\(/u);
  });

  it("keeps the response schema minimized and free of PHI or raw-row fields", () => {
    const source = readRepoFile(routePath);
    const deniedTokens = [
      "displayName",
      "display_name",
      "synthetic",
      "environment",
      "deletedAt",
      "createdAt",
      "updatedAt",
      "membershipStatus",
      "patient",
      "casePacket",
      "raw DB",
      "rawRow",
      "attachment",
      "ocr",
      "PHI"
    ];

    expect(source).toContain("accountId: membership.accountId");
    expect(source).toContain("accountKind: membership.accountKind");
    expect(source).toContain("userId: membership.userId");
    expect(source).toContain("membershipRole: membership.role");
    for (const token of deniedTokens) {
      expect(source).not.toContain(token);
    }
  });

  it("keeps web account-scope integration limited to approved helpers and fixed synthetic report-back controls", () => {
    const caseProofPage = readRepoFile("web/src/pages/CaseProofPage.tsx");
    const webFiles = sourceFilesUnder("web/src").filter(
      (relativePath) =>
        !relativePath.startsWith("web/src/test/") &&
        !relativePath.endsWith(".test.ts") &&
        !relativePath.endsWith(".test.tsx") &&
        relativePath !== "web/src/api/syntheticTrialWorkspace.test.ts"
    );
    const offenders = webFiles.filter((relativePath) =>
      /caseproof|case-proof|account-scopes|accountScopes|CaseProofAccountScope/u.test(readRepoFile(relativePath))
    );

    expect(offenders.sort()).toEqual([
      "web/src/App.tsx",
      "web/src/CaseProofTesterApp.tsx",
      "web/src/api/caseProofTesterClient.ts",
      "web/src/api/client.ts",
      "web/src/auth/AuthContext.tsx",
      "web/src/components/CaseProofTesterShell.tsx",
      "web/src/components/Shell.tsx",
      "web/src/domain/caseProofAccountScopeSelection.ts",
      "web/src/domain/caseProofActiveAccountState.ts",
      "web/src/domain/caseProofSyntheticTrialEvaluationRun.ts",
      "web/src/domain/caseProofSyntheticTrialEvaluationRunStore.ts",
      "web/src/domain/caseProofSyntheticTrialFollowUpRecoveryStore.ts",
      "web/src/domain/caseProofSyntheticTrialFollowUpWorklist.ts",
      "web/src/domain/caseProofSyntheticTrialHandoffInspection.ts",
      "web/src/domain/caseProofSyntheticTrialInvitePreview.ts",
      "web/src/domain/caseProofSyntheticTrialReportBackInspection.ts",
      "web/src/domain/caseProofSyntheticTrialReviewInspection.ts",
      "web/src/domain/caseProofSyntheticTrialSetupInspection.ts",
      "web/src/domain/caseProofSyntheticTrialWorkspaceDraftStore.ts",
      "web/src/improvement/contracts.ts",
      "web/src/pages/CaseDetailPage.tsx",
      "web/src/pages/CaseProofPage.tsx",
      "web/src/pages/CaseProofTesterLoginPage.tsx",
      "web/src/pages/LoginPage.tsx",
      "web/src/pages/SettingsPage.tsx",
      "web/src/pages/caseproof/CaseProofHomePage.tsx",
      "web/src/pages/caseproof/CaseProofModuleNavigation.tsx",
      "web/src/pages/caseproof/CaseProofModulePage.tsx",
      "web/src/pages/caseproof/CaseProofReferencePage.tsx",
      "web/src/pages/caseproof/CaseProofStateCard.tsx",
      "web/src/pages/caseproof/CaseProofSyntheticVisionDemo.tsx",
      "web/src/pages/caseproof/CaseProofSyntheticVisionTypes.ts",
      "web/src/pages/caseproof/CaseProofTrialHome.tsx",
      "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx",
      "web/src/pages/caseproof/CaseProofTypes.ts",
      "web/src/routes/routes.ts",
      "web/src/types.ts"
    ]);
    expect(readRepoFile("web/src/routes/routes.ts")).toContain(
      '{ name: "caseproof"; view?: "home" | "internal-test" | "trial" | "reference" }'
    );
    expect(readRepoFile("web/src/routes/routes.ts")).not.toMatch(/account-scopes|accountScopes/u);
    expect(readRepoFile("web/src/api/client.ts")).toContain('"/v1/caseproof/account-scopes"');
    expect(readRepoFile("web/src/components/Shell.tsx")).toContain("ShieldCheck");
    expect(readRepoFile("web/src/components/Shell.tsx")).toContain("CaseProof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof module summary"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof module sections"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof Trial Home"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("CaseProofPrimaryTrialEntry");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("activatePrimaryTrialEntry");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Create your synthetic trial workspace");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue Getting Started");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue saved follow-up");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Open your Trial Readout");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("openDemoFromEntryCue");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Start demo");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue saved demo");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review final step");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("openTrialReadoutFromGuidedReview");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof view"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Synthetic trial terminal readout"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Open reference readout");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("openTrialReportBackFromReadout");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Open Report-Back Checklist");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      '{ label: "Trial Report-Back Checklist", phase: "review", target: "caseproof-trial-report-back" }'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      '{ label: "Trial Readiness Questions", phase: "review", target: "caseproof-trial-readiness-questions" }'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "openTrialReadinessQuestionsFromReportBack"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Open Trial Readiness Questions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("startSyntheticTrialEvaluationRun");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue report-back");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue with ${nextFollowUpItem.label}");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "loadCaseProofSyntheticTrialFollowUpRecovery"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Start self-guided evaluation");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('kind: "open_follow_up"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('kind: "resume_evaluation"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Self-guided evaluation | Step"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Self-guided evaluation complete"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("openTrialEvaluationFromReadiness");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue to Trial Evaluation");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("openTrialScorecardFromEvaluation");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue to Trial Evaluation Scorecard");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("openTrialWorksheetFromScorecard");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue to Trial Review Worksheet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("openSelfReviewFromWorksheet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue to Self-Guided Review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("openReviewHandoffFromSelfReview");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue to Review-To-Readout Handoff");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Trial Readiness Questions to evaluation handoff"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Guided demo to Trial Readout handoff"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Final checkpoint ready for readout");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof synthetic trial workbench"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Synthetic Trial Workbench");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo packet inbox");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="Synthetic packet filters"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="Selected packet journey"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Packet journey");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="Synthetic trial workspace draft"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      '"Prepared synthetic workspace entry preview"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      '"Saved synthetic trial workspace draft"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Prepare entry preview");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Save draft locally");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Open saved draft");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Remove saved draft");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "import.meta.env.DEV && syntheticDraftPersistenceEnabled"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="Guided synthetic packet review"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Begin guided demo");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Continue guided demo");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review final demo step");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Guided module navigator");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof journey stages"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      '{ label: "Trial Setup Handoff", phase: "start", target: "caseproof-trial-setup-handoff" }'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toMatch(
      /\{\s*label:\s*"Controlled Staging Prerequisites",\s*phase:\s*"staging",\s*target:\s*"caseproof-controlled-staging-prerequisites"\s*\}/u
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toMatch(
      /\{\s*label:\s*"Staging And Pilot Review",\s*phase:\s*"staging",\s*target:\s*"caseproof-staging-pilot-review"\s*\}/u
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      '{ label: "Gates/Setup", phase: "status", target: "caseproof-gates" }'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      '{ label: "Next Safe Action", phase: "status", target: "caseproof-next-safe-action" }'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      '{ label: "Workflow Boundaries", phase: "status", target: "caseproof-workflow-boundaries" }'
    );
    expect(readRepoFile("web/src/domain/caseProofSyntheticTrialWorkbench.ts")).toContain(
      "getSyntheticCaseProofTrialPackets"
    );
    expect(readRepoFile("web/src/domain/caseProofSyntheticTrialWorkbench.ts")).toContain(
      "filterSyntheticCaseProofTrialPackets"
    );
    expect(readRepoFile("web/src/domain/caseProofSyntheticTrialWorkbench.ts")).toContain(
      "getSyntheticCaseProofGuidedReviewSteps"
    );
    expect(readRepoFile("web/src/domain/caseProofSyntheticTrialWorkbench.ts")).not.toMatch(
      /\b(?:fetch|localStorage|sessionStorage|XMLHttpRequest)\b|apiClient/u
    );
    expect(readRepoFile("web/src/domain/caseProofSyntheticTrialWorkspaceDraft.ts")).toContain(
      "createSyntheticCaseProofTrialWorkspaceDraft"
    );
    expect(readRepoFile("web/src/domain/caseProofSyntheticTrialWorkspaceDraft.ts")).not.toMatch(
      /\b(?:fetch|localStorage|sessionStorage|XMLHttpRequest)\b|apiClient/u
    );
    const draftStoreSource = readRepoFile(
      "web/src/domain/caseProofSyntheticTrialWorkspaceDraftStore.ts"
    );
    expect(draftStoreSource).toContain(
      "clinic-case-manager-caseproof-synthetic-trial-workspace-draft-v1"
    );
    expect(draftStoreSource).toContain(
      "clinic-case-manager-caseproof-synthetic-trial-workspace-draft-v2"
    );
    expect(draftStoreSource).toContain("window.localStorage");
    expect(draftStoreSource).toContain("schemaVersion");
    expect(draftStoreSource).toContain("packetLabel");
    expect(draftStoreSource).toContain("savedAt");
    expect(draftStoreSource).toContain("guidedStepIndex");
    expect(draftStoreSource).not.toMatch(
      /\b(?:fetch|sessionStorage|XMLHttpRequest|WebSocket|EventSource|sendBeacon|serviceWorker)\b|apiClient/u
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).not.toMatch(
      /\b(?:localStorage|sessionStorage|XMLHttpRequest|WebSocket|EventSource|sendBeacon|serviceWorker)\b|apiClient/u
    );
    const webConfigSource = readRepoFile("web/src/config.ts");
    expect(webConfigSource).toContain("VITE_CASEPROOF_SYNTHETIC_DRAFT_PERSISTENCE_ENABLED");
    expect(webConfigSource).toContain("import.meta.env.DEV");
    expect(webConfigSource).toContain('value === "true"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial milestone map section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial milestone map surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial lab start here section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial lab start here surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial demo route map section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial demo route map surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial runway summary section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial runway summary surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial workspace setup snapshot section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial workspace setup snapshot surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof lab invite readiness section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof lab invite readiness surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof lab onboarding flow section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof lab onboarding flow surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof readiness status"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof accounts and labs"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof synthetic demo workflow section"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof synthetic demo walkthrough"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof synthetic demo journey"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial readiness questions"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof synthetic packet summary"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof case packets section"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof missing info and exchange drafts"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof missing info interpretation surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof external exchange draft interpretation surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof getting started and help"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof getting started checklist"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof static help section"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial help center section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial help center surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Quick Answers");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("What is CaseProof?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("What can I inspect?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("What stays outside the app?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Where do I learn more?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Lab handoff loop");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Read-only demo");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner follow-up");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial workspace onboarding section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial execution state section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof controlled trial execution state"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial evaluation section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial evaluation surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial evaluation scorecard section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial evaluation scorecard surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial review worksheet section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial review worksheet surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof self-guided review section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof self-guided trial review surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof review to readout handoff section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof review to readout handoff surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial readout section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial readout surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof readout to decision brief section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof readout to decision brief surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial decision brief section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial decision brief surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof controlled staging readiness section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof controlled staging readiness surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof controlled staging demo readiness section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof controlled staging demo readiness surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Controlled Staging Demo Readiness");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Browser-session walkthrough");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Start staging rehearsal");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Reset rehearsal");
    expect(readRepoFile("web/src/domain/caseProofSyntheticStagingRehearsal.ts")).toContain(
      "Confirm protected actions are closed"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "This browser-session walkthrough is not independent smoke proof, saved staging evidence, approval,"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof controlled staging demo review section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof controlled staging demo review surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Controlled Staging Demo Review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo Review Packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Lab feedback");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Support rehearsal");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot question");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Saved findings");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Execution path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof production pilot path section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof production pilot path surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof pilot evidence checklist section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof pilot evidence checklist surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof production pilot gate review section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof production pilot gate review surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Production Pilot Gate Review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Gate Review Packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Launch Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot candidate");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Production packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot launch");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof pilot gate next action section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof pilot gate next action surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot Gate Next Action");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Next Action Packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Closed Runtime Actions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Prepare outside app");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Saved next step");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot request");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runtime change");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof guided onboarding section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof gates and next safe action"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof trial setup handoff surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof controlled staging prerequisites surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof staging and pilot review surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof workflow boundaries"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Overview/Readiness"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Milestone Map"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Demo Walkthrough"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Synthetic Demo Journey"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Readiness Questions"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Case Packet Evidence Preview"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Missing Info Interpretation"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"External Exchange Draft Blockers"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"External Exchange Drafts"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Lab Start Here"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Demo Route Map"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Runway Summary"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Getting Started"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Static Help"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Help Center"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("trialHelpQuickAnswers");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Workspace"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Workspace Setup Snapshot"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Lab Invite Readiness"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Lab Onboarding Flow"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Setup Checklist Guide"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Execution State"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Evaluation"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Evaluation Scorecard"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Review Worksheet"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review Worksheet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Worksheet Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Self-Guided Review"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Readout"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Decision Brief"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Controlled Staging Scope Brief"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Controlled Staging Readiness"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Controlled Staging Demo Readiness"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Controlled Staging Demo Review"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Production Pilot Path"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Pilot Evidence Checklist"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Production Pilot Gate Review"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Pilot Gate Next Action"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Outcome Brief"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Trial Setup Handoff"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Controlled Staging Prerequisites"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Staging And Pilot Review"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Guided Onboarding"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('"Next Safe Action"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "First-visit landing guide for a lab evaluating the synthetic CaseProof demo."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Guided path for how a trial lab should enter and evaluate the synthetic workspace."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Onboarding Path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Onboarding Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner handoff");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("First landing");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Report back");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace creation");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Progress state");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Data/runtime");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof setup checklist guide section"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof setup checklist guide surface"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Setup Checklist Guide");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Checklist Path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Checklist Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Checklist path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial user view");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evidence to compare");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner follow-up");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Checklist state");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Setup actions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Help runtime");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Start Path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Closed Actions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("First visit");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evaluation path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial access");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Manual code only");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace creation");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Live data");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot execution");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Exchange Draft Interpretation");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Dispatch blocker");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Persistence blocker");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Sharing blocker");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Protected-data blocker");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("No exchange draft is saved, submitted, queued, or persisted.");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Handoff Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Handoff summary");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner evidence");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Lab trial question");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Next owner action");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace action");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Decision record");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Controlled Staging Prerequisites");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Prerequisite Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evidence packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Scope note");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Setup proof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner question");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging decision");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace prerequisite");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runtime prerequisite");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging And Pilot Review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review Inputs");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot Prerequisites");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Setup gaps");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot question");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("PHI gate");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Production flag");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Operational route");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot decision");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "One-page route for scanning the synthetic clinic-to-lab demo before evaluation."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo Route");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Route Outcomes");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("1. Open demo");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("2. Review packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("3. Check missing info");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("4. Preview exchange");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("5. Review gates");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("6. Confirm next");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runtime closed");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Plain path from synthetic demo review to owner-held staging and pilot gates."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review Runway");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runway Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging readiness");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot gate");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runtime actions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Decision state");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Data scope");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Production path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Current sample workspace availability and the actions that remain unavailable."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace Snapshot");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Closed Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Lab profile");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial contact");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo scope");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Setup handoff");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace provisioning");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Setup state");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runtime path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Production boundary");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Owner-reviewed internal synthetic claim handoff with manual-code-only delivery and no public link."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Invite Readiness");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Closed Invite Actions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Handoff mode");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review status");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace landing");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo boundary");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Delivery path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Protected runtime");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Onboarding progress for this workspace alongside the visible CaseProof readiness context."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Onboarding checklist");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "In-app guidance before any AI help assistant is enabled."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Help first");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Future help must answer from CaseProof docs/workflow guidance only."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Static trial guidance and AI-help boundaries before any assistant exists."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Help Topics");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("AI Help Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Where should I start?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Why can't I send?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("What do I report back?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Clinical questions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Out of scope");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Packet review AI");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Future gated");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Owner-reviewed internal synthetic claim handoff with manual-code-only delivery and no public link."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Internal Claim Handoff");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Prepare owner review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Mark preview reviewed");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Synthetic trial workspace");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Lab invite path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Guided onboarding");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Controlled staging demo");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('aria-label="CaseProof trial onboarding path"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial Onboarding Path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Open demo workspace");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review setup checklist");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Inspect packet readiness");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Confirm next setup action");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial Gate Checklist");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace creation");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("not enabled setup actions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Invite delivery");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Exchange actions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Closed gate");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Controlled Pilot Gates");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial scope");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo workspace only");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial account");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Internal synthetic claim-code creation and in-app acceptance are unavailable in this environment."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial user landing");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Guided only");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Execution state");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Not started");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Controlled staging");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("External exchange");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evaluation Guide");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evaluation Readout");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("What should I evaluate?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo clarity");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Synthetic proof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial fit");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Who owns the next step?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("evaluation path displays generated proof only");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Step-by-step script for reviewing the synthetic trial without Tina narrating.");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review Script");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review Prompts");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("1. Orient to workspace");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("2. Walk packet readiness");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("3. Inspect lab route posture");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("4. Confirm closed gates");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("5. Decide trial fit");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Can a lab follow the flow?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Is synthetic data obvious?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Are blockers understandable?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Is the next action clear?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("nothing is saved or submitted");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Progress snapshot for the synthetic demo before any staging decision."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Progress snapshot");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo Progress");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner Follow-Up");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review status");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Selected packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Review packet evidence");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "projectSyntheticCaseProofTrialPacketEvidence"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Route posture");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "selectedPacketEvidence?.routeDraft.statusLabel"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "selectedPacketEvidence?.humanReview.statusLabel"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("No fallback route posture is shown");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner follow-up");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Human-owned");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging ask");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial notes");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Outside app");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No sending, dispatch, lab exchange, uploads, storage, or public links."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "this readout does not start staging"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Free-text notes, outreach, and owner decisions stay outside the app; only fixed synthetic review checkpoints can be recorded."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Owner-facing summary of whether the synthetic demo is ready to scope staging."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Decision not saved");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Decision Inputs");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Decision Boundary");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo followability");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evidence posture");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Route blockers");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Gate posture");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Decision owner");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Decision state");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Allowed next");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Blocked outcomes");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No go/no-go, approval, notes, checklist state, or staging request is saved here."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "this does not start staging or production pilot"
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No sending, automatic email, upload/storage, public link, lab exchange, status event, or staging provisioning is available."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Read-only staging-scope preview before any controlled staging demo can start."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Scope Inputs");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Exclusions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Scope question");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Define only");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo candidate");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace need");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evidence owner");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging start");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("AI and PHI");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No external invite delivery, production workspace provisioning, account switching, routing, sending, lab exchange, upload/storage, or public link exists."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "AI runtime, diagnostic guidance, real case interpretation, and PHI behavior remain unavailable."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Closed-gate checklist for what must be true before a controlled staging demo."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging Readiness");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging Gates");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo review evidence");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Workspace scope");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Account/lab proof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner staging decision");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Data boundary");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runtime actions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot promotion");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("No backend staging route");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Closed production path for what must be proven after staging before any pilot."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot Path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot Gates");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging outcome");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner go/no-go");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot scope");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evidence package");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("PHI approval");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Production flag");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Operational exchange");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Rollback/support");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Read-only proof list for what an owner would review before a pilot."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evidence Checklist");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Handoff Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo proof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging proof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("PHI gate proof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Rollback/support proof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner GO");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Pilot start");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runtime path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Read-only wrap-up of what the synthetic trial demonstrates and what still blocks staging or pilot."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Outcome Signals");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Still Blocked");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo outcome");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial fit");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evidence posture");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Staging path");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Approval");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Runtime");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Production");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("AI and clinical");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No owner approval, go/no-go, trial acceptance, staging signoff, or pilot clearance is saved."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No AI runtime, diagnostic guidance, treatment planning, or real-case interpretation is available."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Static first-visit guidance");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("First screen");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo walkthrough");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Lab review posture");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Owner handoff");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("1. Start in demo workspace");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("2. Check packet readiness");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("3. Review missing info");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("4. Preview route blockers");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("5. Confirm next safe action");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Synthetic Demo Journey");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Journey Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("1. Synthetic clinic");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("2. Synthetic lab");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("3. Demo case packet");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("4. Missing-info draft");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("5. Exchange draft");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("6. Human review");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("7. Next safe action");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo data source");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Generated only");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Decision state");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Readiness and route labels are preview only");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial Report-Back Checklist");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain('id="caseproof-trial-report-back"');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Trial Readout to report-back handoff"'
    );
    const reportBackStart = caseProofPage.indexOf('id="caseproof-trial-report-back"');
    const reportBackEnd = caseProofPage.indexOf(
      'aria-label="Trial Report-Back to readiness questions handoff"',
      reportBackStart
    );
    const reportBackSource = caseProofPage.slice(reportBackStart, reportBackEnd);
    expect(reportBackStart).toBeGreaterThanOrEqual(0);
    expect(reportBackEnd).toBeGreaterThan(reportBackStart);
    expect(reportBackSource).toContain("Five fixed choices persist only for the active synthetic workspace");
    expect(reportBackSource).toContain('legend>Fixed clarity choices');
    expect(reportBackSource).toContain('type="radio"');
    expect(reportBackSource).toContain('type="submit"');
    expect(reportBackSource).toContain("Save report-back");
    expect(reportBackSource).toContain("Synthetic only. No free text, approval, decision, route, send, upload, exchange, AI, public link, production,");
    expect(reportBackSource).not.toMatch(/<textarea\b|type=["'](?:text|file)["']|contentEditable|FormData/iu);
    const reportBackPromptSource = caseProofPage.slice(
      caseProofPage.indexOf("const caseProofReportBackPrompts"),
      caseProofPage.indexOf("const caseProofReportBackChoiceLabels")
    );
    expect(reportBackPromptSource.match(/key: "[^"]+"/g)).toHaveLength(5);
    for (const field of [
      "workflowClarity",
      "packetEvidenceClarity",
      "missingInformationClarity",
      "routeOwnerClarity",
      "trialReadoutClarity"
    ]) {
      expect(reportBackPromptSource).toContain(`key: "${field}"`);
    }
    expect(caseProofPage).toContain('{ value: "unanswered", label: "Unanswered" }');
    expect(caseProofPage).toContain('{ value: "clear", label: "Clear" }');
    expect(caseProofPage).toContain('{ value: "needs_follow_up", label: "Needs follow-up" }');
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Trial Readiness Questions");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'id="caseproof-trial-readiness-questions"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Trial Report-Back to readiness questions handoff"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Question guide only. No response, note, acceptance, decision, staging scope, or approval is captured."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Viewing aid only. No response, score, note, decision, staging scope, approval, or runtime action is captured."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Trial Evaluation to scorecard handoff"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Trial Evaluation Scorecard to worksheet handoff"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Trial Review Worksheet to self-guided review handoff"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="Self-Guided Review to readout handoff"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Question Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Can the lab follow the story?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Which setup gaps remain?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Is controlled staging worth scoping?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("What should stay closed?");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Answers");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Not captured");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "This is a question guide only; it does not store responses, notes, decisions, or acceptance."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Readiness questions do not approve staging, pilot, routing, sending, exchange, AI runtime, or production."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      'aria-label="CaseProof case packet evidence preview"'
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Case Packet Evidence Preview");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Evidence Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Requirement proof");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Minimized facts");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Human review cue");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Storage and sending");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Interpretation Boundaries");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Missing information");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Route posture");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Reviewer action");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Request state");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Draft only");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Delivery");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Not saved");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "The visible cue is not saved as a task, note, message, or route update."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No email, lab exchange, automatic message, public link, upload, or download path is present."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Demo Guardrails");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("Readiness preview");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "Changes are limited to the sample workspace, bounded trial progress and feedback, and the manual join-code flow; no real-case, route, exchange, staging, or production change is available."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No sending, dispatch, lab exchange, uploads, storage, or public links."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain("No AI/model calls or diagnostic behavior.");
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).toContain(
      "No production flag enablement, account switching, or PHI behavior."
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).not.toMatch(
      /\b(?:createCase|updateCase|deleteCase|createPatient|updatePatient|deletePatient|extractCaseFields|aiExtractAvailable|commitIphoneBackup|fetch|localStorage|sessionStorage)\b/u
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).not.toMatch(
      /\b(?:createInvite|sendInvite|acceptInvite|revokeInvite|copyPublicLink|provisionWorkspace|createWorkspace|inviteLab|sendEmail)\b/u
    );
    expect(readRepoFile("web/src/pages/CaseProofPage.tsx")).not.toMatch(
      /\b(?:startStaging|launchPilot|runPilot|approvePilot|savePilot|submitPilot)\b/u
    );
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).toContain('ariaLabel="Open CaseProof module"');
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).toContain('badge="Packet check"');
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Open CaseProof readiness");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain('aria-label="CaseProof dashboard summary"');
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Account scope");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Setup overview");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Current home");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-current-home");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof setup, readiness, and synthetic proof live in Settings");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("This is not the main Dashboard");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Freshness evidence");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Last web refresh");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Patients source status");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Compare Patient source status");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Placement status");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-placement-status");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Placement");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("No CaseProof tile, shortcut, or summary band");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("read-only proof");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Operations report stays CaseProof-free");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Current setup, readiness, and synthetic proof home");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof section map");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof setup sections");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-backend-availability");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-freshness-evidence");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-external-exchange-draft-status");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain(
      "CaseProof external exchange draft interpretation surface"
    );
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("External Exchange Draft Blockers");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Exchange Draft Interpretation");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof trial setup handoff surface");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Trial Setup Handoff");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Handoff Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain(
      "CaseProof controlled staging prerequisites surface"
    );
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Owner Setup Evidence");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Controlled Staging Prerequisites");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Prerequisite Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof staging and pilot review surface");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Staging And Pilot Review");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Review Inputs");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Pilot Prerequisites");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof trial milestone map section");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Trial Milestone Map");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Milestone Path");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Milestone Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof trial runway summary section");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Trial Runway Summary");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Review Runway");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Runway Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain(
      "CaseProof trial workspace setup snapshot section"
    );
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Trial Workspace Setup Snapshot");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Workspace Snapshot");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Closed Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof lab invite readiness section");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Lab Invite Readiness");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Invite Readiness");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Closed Invite Actions");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof lab onboarding flow section");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Lab Onboarding Flow");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Onboarding Path");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Onboarding Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof setup checklist guide section");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Setup Checklist Guide");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Checklist Path");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Checklist Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Quick Answers");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("What is CaseProof?");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Where do I learn more?");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain(
      "CaseProof trial evaluation scorecard section"
    );
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Trial Evaluation Scorecard");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Evaluation Signals");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Scorecard Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Trial Review Worksheet");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Review Worksheet");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Worksheet Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Review-To-Readout Handoff");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Handoff Steps");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Closed Handoff Actions");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Readout-To-Decision Brief");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Decision Prep");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Closed Decision Actions");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Synthetic Trial Workbench");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Demo packet inbox");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Guided module navigator");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Synthetic packet filters");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Packet journey");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Trial workspace entry draft");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Entry preview ready");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Prepare entry preview");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Saved locally");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Local saving available");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Preset changed");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Save draft locally");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Open saved draft");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Remove saved draft");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Prepare new preview");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Controlled Staging Demo Readiness");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Demo Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Controlled Staging Demo Review");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Demo Review Packet");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Review Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Production Pilot Gate Review");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Gate Review Packet");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Launch Boundaries");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Pilot Gate Next Action");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Next Action Packet");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Closed Runtime Actions");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-feature-gate-status");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-disabled-safeguards");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-next-setup-action");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof readiness checklist");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-demo-workflow");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-packet-detail");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-packet-overview");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-packet-readiness-rollup");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-packet-release-readiness");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-packet-requirements");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-packet-next-steps");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("caseproof-packet-progress-timeline");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Settings setup only");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Settings table of contents only");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Settings read-only table of contents");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Grouped read-only map for setup status");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof Setup status (9) sections");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof Packet proof (10) sections");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof Connections and review (3) sections");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("readiness signal");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Dashboard tiles");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("main-screen tiles");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof synthetic proof ladder");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof human review choices");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Dashboard remains outside CaseProof");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('aria-label="CaseProof readiness overview"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('aria-label="CaseProof section map"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('aria-label="CaseProof setup sections"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Settings read-only table of contents");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Grouped read-only map for setup status");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("const groupLabel = `${group.label} (${groupItems.length})`;");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain(
      'const readinessOverviewSignalCount = countText(readinessOverviewItems.length, "readiness signal");'
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain(
      '{ label: "Readiness", status: readinessOverviewSignalCount, targetId: "caseproof-readiness", group: "Setup status" }'
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("const humanReviewSectionStatus =");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("status: humanReviewSectionStatus");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("{readinessOverviewSignalCount}");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("CaseProof ${groupLabel} sections");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Setup status");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Packet proof");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Connections and review");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain(
      "no account switches, writes, sends, uploads, or packet actions"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("no navigation shortcuts");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Settings setup only");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain(
      "CaseProof external exchange draft interpretation surface"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("External Exchange Draft Blockers");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Exchange Draft Interpretation");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("CaseProof trial setup handoff surface");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Trial Setup Handoff");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Handoff Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain(
      "CaseProof controlled staging prerequisites surface"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Owner Setup Evidence");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Controlled Staging Prerequisites");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Prerequisite Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("CaseProof staging and pilot review surface");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Staging And Pilot Review");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Review Inputs");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Pilot Prerequisites");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Trial Milestone Map");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Milestone Path");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Milestone Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("CaseProof trial runway summary section");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Trial Runway Summary");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Review Runway");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Runway Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain(
      "CaseProof trial workspace setup snapshot section"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Trial Workspace Setup Snapshot");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Workspace Snapshot");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Closed Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("CaseProof lab invite readiness section");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Lab Invite Readiness");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Invite Readiness");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Closed Invite Actions");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("CaseProof lab onboarding flow section");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Lab Onboarding Flow");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Onboarding Path");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Onboarding Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("CaseProof setup checklist guide section");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Setup Checklist Guide");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Checklist Path");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Checklist Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Quick Answers");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("What is CaseProof?");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Where do I learn more?");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain(
      "CaseProof trial evaluation scorecard section"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Trial Evaluation Scorecard");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Evaluation Signals");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Scorecard Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Trial Review Worksheet");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Review Worksheet");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Worksheet Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Review-To-Readout Handoff");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Handoff Steps");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Closed Handoff Actions");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Readout-To-Decision Brief");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Decision Prep");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Closed Decision Actions");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Synthetic Trial Workbench");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Demo packet inbox");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Guided module navigator");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Synthetic packet filters");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Packet journey");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Trial workspace entry draft");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Entry preview ready");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Prepare entry preview");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Saved locally");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Local saving available");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Preset changed");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Save draft locally");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Open saved draft");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Remove saved draft");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Prepare new preview");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("CaseProof Trial Home");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Continue saved demo");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Open Trial Readout");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Guided demo to Trial Readout handoff");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Controlled Staging Demo Readiness");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Demo Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Controlled Staging Demo Review");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Demo Review Packet");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Review Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Production Pilot Gate Review");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Gate Review Packet");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Launch Boundaries");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Pilot Gate Next Action");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Next Action Packet");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Closed Runtime Actions");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("no main-screen tiles");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("not main-screen tiles");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("not Dashboard tiles");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-readiness"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-backend-availability"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('anchorId: "caseproof-backend-availability"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-placement-status"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('anchorId: "caseproof-placement-status"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-current-home"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('anchorId: "caseproof-current-home"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-freshness-evidence"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('anchorId: "caseproof-freshness-evidence"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-external-exchange-draft-status"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('anchorId: "caseproof-external-exchange-draft-status"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-feature-gate-status"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('anchorId: "caseproof-feature-gate-status"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-disabled-safeguards"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('anchorId: "caseproof-disabled-safeguards"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-next-setup-action"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('anchorId: "caseproof-next-setup-action"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-readiness-checklist"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-demo-workflow"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-demo-workflow"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-packet-detail"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-packet-detail"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-packet-overview"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-packet-overview"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-packet-readiness-rollup"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-packet-readiness-rollup"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-packet-release-readiness"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-packet-release-readiness"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-packet-requirements"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-packet-requirements"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-packet-next-steps"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-packet-next-steps"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('targetId: "caseproof-packet-progress-timeline"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-packet-progress-timeline"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-account-scopes"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('id="caseproof-lab-directory"');
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Setup overview");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Module home");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain(
      "CaseProof now has its own primary navigation module; detailed setup proof remains available in Settings"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("This Settings setup/status panel");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("This is not the main Dashboard");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Freshness evidence");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Last web refresh");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Patients source status");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Compare Patient source status");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Visible surface");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain(
      "Primary navigation tab for overview and readiness"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain(
      "Settings retains deeper read-only setup/proof detail"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Synced clinical operations stay separate from setup proof");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Operations reporting stays separate from CaseProof setup proof");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Placement status");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("No CaseProof tile, shortcut, or summary band appears on the main Dashboard");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Operations report stays CaseProof-free");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Current setup, readiness, and synthetic proof home in Settings");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("CaseProof synthetic proof ladder");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("CaseProof human review choices");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain("Settings setup/status panel");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain(
      "CaseProof readiness is visible in its own read-only module"
    );
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("The main Dashboard and Executive Report stay focused on synced operations");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain("Dashboard remains outside CaseProof");
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).not.toContain('aria-label="CaseProof readiness dashboard"');
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toMatch(/\bCaseProof\b|caseproof|case-proof/u);
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("CaseProof Trial Home");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Continue saved demo");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Open Trial Readout");
    expect(readRepoFile("web/src/pages/DashboardPage.tsx")).not.toContain("Guided demo to Trial Readout handoff");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("CaseProof Trial Home");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Continue saved demo");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Open Trial Readout");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Guided demo to Trial Readout handoff");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Freshness evidence");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Patients source status");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Compare Patient source status");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Current home");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-current-home");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("CaseProof setup, readiness, and synthetic proof live in Settings");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("This is not the main Dashboard");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-backend-availability");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-freshness-evidence");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-external-exchange-draft-status");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof external exchange draft interpretation surface"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("External Exchange Draft Blockers");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Exchange Draft Interpretation");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("CaseProof trial setup handoff surface");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Trial Setup Handoff");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Handoff Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof controlled staging prerequisites surface"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Owner Setup Evidence");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Controlled Staging Prerequisites");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Prerequisite Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof staging and pilot review surface"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Staging And Pilot Review");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Review Inputs");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Pilot Prerequisites");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Trial Milestone Map");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Milestone Path");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Milestone Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof trial runway summary section"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Trial Runway Summary");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Review Runway");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Runway Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof trial workspace setup snapshot section"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Trial Workspace Setup Snapshot");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Workspace Snapshot");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Closed Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof lab invite readiness section"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Lab Invite Readiness");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Invite Readiness");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Closed Invite Actions");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof lab onboarding flow section"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Lab Onboarding Flow");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Onboarding Path");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Onboarding Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof setup checklist guide section"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Setup Checklist Guide");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Checklist Path");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Checklist Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Quick Answers");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("What is CaseProof?");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Where do I learn more?");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof trial evaluation scorecard section"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Trial Evaluation Scorecard");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Evaluation Signals");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Scorecard Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Trial Review Worksheet");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Review Worksheet");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Worksheet Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Review-To-Readout Handoff");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Handoff Steps");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Closed Handoff Actions");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Readout-To-Decision Brief");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Decision Prep");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Closed Decision Actions");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Synthetic Trial Workbench");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Demo packet inbox");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Guided module navigator");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Synthetic packet filters");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Packet journey");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Trial workspace entry draft");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Entry preview ready");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Prepare entry preview");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Saved locally");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Local saving available");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Preset changed");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Save draft locally");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Open saved draft");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Remove saved draft");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Prepare new preview");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Controlled Staging Demo Readiness");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Demo Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Controlled Staging Demo Review");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Demo Review Packet");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Review Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Production Pilot Gate Review");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Gate Review Packet");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Launch Boundaries");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Pilot Gate Next Action");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Next Action Packet");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Closed Runtime Actions");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-feature-gate-status");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-disabled-safeguards");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-next-setup-action");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-demo-workflow");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-packet-detail");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-packet-overview");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-packet-readiness-rollup");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-packet-release-readiness");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-packet-requirements");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-packet-next-steps");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("caseproof-packet-progress-timeline");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("Grouped read-only map for setup status");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("CaseProof Setup status (9) sections");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("CaseProof Packet proof (10) sections");
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain(
      "CaseProof Connections and review (3) sections"
    );
    expect(readRepoFile("web/src/pages/ExecutiveReportPage.tsx")).not.toContain("readiness signal");
    expect(readRepoFile("web/src/domain/executiveReportMetrics.ts")).not.toMatch(/\bCaseProof\b|caseproof|case-proof/u);
    expect(readRepoFile("web/src/pages/SettingsPage.tsx")).toContain('aria-label="CaseProof account scopes"');
  });

  it("pins the Review-To-Readout handoff action to CaseProof and keeps it off operational surfaces", () => {
    const caseProofPage = readRepoFile("web/src/pages/CaseProofPage.tsx");

    expect(caseProofPage).toContain("const openTrialReadoutFromReviewHandoff = async () => {");
    expect(caseProofPage).toContain(
      'openTrialModuleSection("caseproof-trial-readout");'
    );
    expect(caseProofPage).toContain(
      'aria-label="Review-To-Readout Handoff to Trial Readout"'
    );
    expect(caseProofPage).toContain('onClick={() => void openTrialReadoutFromReviewHandoff()}');
    expect(caseProofPage).toContain("Continue to Trial Readout");

    for (const surface of [
      "web/src/pages/DashboardPage.tsx",
      "web/src/pages/SettingsPage.tsx",
      "web/src/pages/ExecutiveReportPage.tsx"
    ]) {
      const source = readRepoFile(surface);
      expect(source).not.toContain("openTrialReadoutFromReviewHandoff");
      expect(source).not.toContain("Continue to Trial Readout");
      expect(source).not.toContain("Review-To-Readout Handoff to Trial Readout");
    }
  });

  it("pins the exact-focus CaseProof owner path and keeps its seventeen handoffs off operational surfaces", () => {
    const caseProofPage = readRepoFile("web/src/pages/CaseProofPage.tsx");
    const handoffs = [
      [
        "openReadoutDecisionBriefFromReadout",
        'openModuleSection("caseproof-decision-bridge");',
        'aria-label="Trial Readout to decision brief handoff"',
        "Continue to Readout-To-Decision Brief",
        "openReadoutDecisionBriefFromReadout"
      ],
      [
        "openTrialDecisionFromDecisionBrief",
        'openModuleSection("caseproof-trial-decision");',
        'aria-label="Readout-To-Decision Brief to Trial Decision Brief"',
        "Continue to Trial Decision Brief",
        "openTrialDecisionFromDecisionBrief"
      ],
      [
        "openStagingScopeFromTrialDecision",
        'openModuleSection("caseproof-staging-scope");',
        'aria-label="Trial Decision Brief to staging scope handoff"',
        "Continue to Controlled Staging Scope Brief",
        "openStagingScopeFromTrialDecision"
      ],
      [
        "openStagingReadinessFromScope",
        'openModuleSection("caseproof-staging-readiness");',
        'aria-label="Controlled Staging Scope Brief to staging readiness handoff"',
        "Continue to Controlled Staging Readiness",
        "openStagingReadinessFromScope"
      ],
      [
        "openStagingDemoReadinessFromStagingReadiness",
        'openModuleSection("caseproof-demo-readiness");',
        'aria-label="Controlled Staging Readiness to staging demo readiness"',
        "Continue to Controlled Staging Demo Readiness",
        "openStagingDemoReadinessFromStagingReadiness"
      ],
      [
        "openStagingDemoReviewFromDemoReadiness",
        'openModuleSection("caseproof-demo-review");',
        'aria-label="Controlled Staging Demo Readiness to demo review"',
        "Continue to Controlled Staging Demo Review",
        "openStagingDemoReviewFromDemoReadiness"
      ],
      [
        "openProductionPilotPathFromDemoReview",
        'openModuleSection("caseproof-pilot-path");',
        'aria-label="Controlled Staging Demo Review to production pilot path"',
        "Continue to Production Pilot Path",
        "openProductionPilotPathFromDemoReview"
      ],
      [
        "openPilotEvidenceFromPilotPath",
        'openModuleSection("caseproof-pilot-evidence");',
        'aria-label="Production Pilot Path to pilot evidence checklist"',
        "Continue to Pilot Evidence Checklist",
        "openPilotEvidenceFromPilotPath"
      ],
      [
        "openPilotGateReviewFromEvidence",
        'openModuleSection("caseproof-pilot-gate");',
        'aria-label="Pilot Evidence Checklist to production pilot gate review"',
        "Continue to Production Pilot Gate Review",
        "openPilotGateReviewFromEvidence"
      ],
      [
        "openPilotGateNextActionFromGateReview",
        'openModuleSection("caseproof-pilot-next");',
        'aria-label="Production Pilot Gate Review to pilot gate next action"',
        "Continue to Pilot Gate Next Action",
        "openPilotGateNextActionFromGateReview"
      ],
      [
        "openTrialOutcomeFromPilotNext",
        'openModuleSection("caseproof-trial-outcome");',
        'aria-label="Pilot Gate Next Action to trial outcome brief"',
        "Continue to Trial Outcome Brief",
        "openTrialOutcomeFromPilotNext"
      ],
      [
        "openTrialSetupHandoffFromOutcome",
        'openModuleSection("caseproof-trial-setup-handoff");',
        'aria-label="Trial Outcome Brief to trial setup handoff"',
        "Continue to Trial Setup Handoff",
        "openTrialSetupHandoffFromOutcome"
      ],
      [
        "openControlledStagingPrerequisitesFromSetupHandoff",
        'openModuleSection("caseproof-controlled-staging-prerequisites");',
        'aria-label="Trial Setup Handoff to controlled staging prerequisites"',
        "Continue to Controlled Staging Prerequisites",
        "openControlledStagingPrerequisitesFromSetupHandoff"
      ],
      [
        "openStagingPilotReviewFromPrerequisites",
        'openModuleSection("caseproof-staging-pilot-review");',
        'aria-label="Controlled Staging Prerequisites to staging and pilot review"',
        "Continue to Staging And Pilot Review",
        "openStagingPilotReviewFromPrerequisites"
      ],
      [
        "openGatesFromStagingPilotReview",
        'openModuleSection("caseproof-gates");',
        'aria-label="Staging And Pilot Review to gates and setup"',
        "Continue to Gates/Setup",
        "openGatesFromStagingPilotReview"
      ],
      [
        "openNextSafeActionFromGates",
        'openModuleSection("caseproof-next-safe-action");',
        'aria-label="CaseProof status closeout"',
        "Continue to Next Safe Action",
        "openNextSafeActionFromGates"
      ],
      [
        "openWorkflowBoundariesFromGates",
        'openModuleSection("caseproof-workflow-boundaries");',
        'aria-label="CaseProof status closeout"',
        "Continue to Workflow Boundaries",
        "openWorkflowBoundariesFromGates"
      ]
    ] as const;

    for (const [handler, target, region, button, clickHandler] of handoffs) {
      expect(caseProofPage).toContain(`const ${handler} = () => {`);
      expect(caseProofPage).toContain(target);
      expect(caseProofPage).toContain(region);
      expect(caseProofPage).toContain(`onClick={${clickHandler}}`);
      expect(caseProofPage).toContain(button);
    }

    for (const surface of [
      "web/src/pages/DashboardPage.tsx",
      "web/src/pages/SettingsPage.tsx",
      "web/src/pages/ExecutiveReportPage.tsx"
    ]) {
      const source = readRepoFile(surface);
      for (const [handler, , region, button] of handoffs) {
        expect(source).not.toContain(handler);
        expect(source).not.toContain(region);
        expect(source).not.toContain(button);
      }
    }
  });

  it("keeps the status closeout CaseProof-only and denies runtime, API, storage, and form behavior", () => {
    const source = readRepoFile("web/src/pages/CaseProofPage.tsx");

    expect(source).toContain('aria-label="CaseProof status closeout"');
    expect(source).toContain("Continue to Next Safe Action");
    expect(source).toContain("Continue to Workflow Boundaries");
    expect(source).toContain('aria-label="Staging And Pilot Review to gates and setup"');
    expect(source).toContain("Continue to Gates/Setup");
    expect(source).not.toMatch(
      /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|serviceWorker|localStorage|sessionStorage|FormData|createCase|updateCase|deleteCase|createPatient|updatePatient|deletePatient)\b/u
    );
  });

  it("keeps production preflight and PHI gate requiring CASEPROOF_ACCOUNTS_ENABLED=false", () => {
    const productionPreflightSource = readRepoFile("scripts/web-sync-production-preflight.mjs");
    const phiGateSource = readRepoFile("scripts/web-sync-phi-production-gate.mjs");
    const configSource = readRepoFile("sync-backend/src/config.ts");

    expect(configSource).toMatch(
      /const\s+caseProofAccountsEnabled\s*=\s*boolEnv\(env\.CASEPROOF_ACCOUNTS_ENABLED,\s*false\)/u
    );
    expect(configSource).toMatch(/caseProofAccountsEnabled:\s*false/u);
    expect(productionPreflightSource).toMatch(/!isExplicitFalse\(env\.CASEPROOF_ACCOUNTS_ENABLED\)/u);
    expect(productionPreflightSource).toContain("Set CASEPROOF_ACCOUNTS_ENABLED=false");
    expect(phiGateSource).toMatch(
      /validateFalseFlag\(\s*env,\s*failures,\s*"CASEPROOF_ACCOUNTS_ENABLED"/u
    );
    expect(phiGateSource).toContain("Set CASEPROOF_ACCOUNTS_ENABLED=false");
  });
});
