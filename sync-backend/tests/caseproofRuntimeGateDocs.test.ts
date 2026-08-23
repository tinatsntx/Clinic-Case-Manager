import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const requiredDocs = [
  "docs/caseproof-runtime-gate-plan.md",
  "docs/caseproof-account-persistence-plan.md",
  "docs/caseproof-schema-migration-plan.md",
  "docs/caseproof-production-migration-execution-plan.md",
  "docs/caseproof-production-gates-plan.md",
  "docs/caseproof-runtime-risk-register.md",
  "docs/caseproof-verified-lab-onboarding-live-lookup-plan.md",
  "docs/caseproof-verified-lab-onboarding-live-lookup-owner-review.md",
  "docs/caseproof-external-exchange-send-gate-plan.md",
  "docs/caseproof-external-exchange-send-gate-owner-review.md",
  "docs/caseproof-external-exchange-send-contract.md",
  "docs/caseproof-external-exchange-send-route-manifest-plan.md",
  "docs/caseproof-external-exchange-send-route-manifest-owner-review.md",
  "docs/caseproof-external-exchange-route-policy-contract.md",
  "docs/caseproof-external-exchange-disabled-route-proof.md",
  "docs/caseproof-external-exchange-enabled-route-policy-adoption.md",
  "docs/caseproof-external-exchange-request-body-contract.md",
  "docs/caseproof-external-exchange-request-body-runtime-non-adoption.md",
  "docs/caseproof-external-exchange-request-body-parser-readiness.md",
  "docs/caseproof-external-exchange-request-body-parser-readiness-owner-review.md",
  "docs/caseproof-external-exchange-request-body-parser-proof.md",
  "docs/caseproof-external-exchange-draft-preparation-contract.md",
  "docs/caseproof-external-exchange-prepared-draft-preflight-contract.md",
  "docs/caseproof-external-exchange-draft-write-readiness-contract.md",
  "docs/caseproof-external-exchange-draft-server-facts-readiness-contract.md"
];

const implementedFlags = [
  "CASEPROOF_ACCOUNTS_ENABLED",
  "CASEPROOF_LAB_DIRECTORY_ENABLED",
  "CASEPROOF_EXTERNAL_EXCHANGE_ENABLED",
  "CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED",
  "CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED",
  "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED",
  "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED",
  "CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED",
  "CASEPROOF_SYNTHETIC_STAGING_ENABLED",
  "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED"
];

const runtimeOnlyFlags = [
  "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED"
];

const productionAllowedFlags = [
  "CASEPROOF_PACKET_READINESS_ENABLED"
];

const hostedSyntheticStagingControls = [
  "CASEPROOF_SYNTHETIC_STAGING_PROFILE",
  "CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED",
  "CASEPROOF_SYNTHETIC_STAGING_DATABASE_ISOLATION_CONFIRMED"
];

const hostedHumanTrialControls = [
  "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT"
];

const syntheticVisionDemoControls = [
  "CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED",
  "CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN"
];

const syntheticTesterControls = [
  "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED",
  "CASEPROOF_SYNTHETIC_TESTER_ENABLED"
];

const syntheticTesterAcceptanceControls = [
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON",
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256",
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256",
  "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID",
  "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256",
  "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256"
];

const syntheticTesterAcceptanceSigningControls = [
  "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY"
];

const syntheticVisionProxyControls = [
  "CASEPROOF_PROVIDER_EVALUATION_ENABLED",
  "CASEPROOF_SYNTHETIC_VISION_REQUEST_DEADLINE_MS"
];

const webCaseProofRuntimeControls = [
  "CASEPROOF_BROWSER_DEMO_ENABLED",
  "CASEPROOF_SYNTHETIC_DRAFT_PERSISTENCE_ENABLED",
  "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED",
  "CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED"
];

const plannedFlags = [
  "CASEPROOF_CASE_PACKETS_ENABLED",
  "CASEPROOF_ROUTING_ENABLED",
  "CASEPROOF_PUBLIC_LINKS_ENABLED",
  "CASEPROOF_ATTACHMENTS_ENABLED",
  "CASEPROOF_AI_REVIEW_ENABLED"
];

const productionGateApprovalClasses = [
  "account persistence",
  "lab directory persistence",
  "case packet persistence",
  "routing decision persistence",
  "missing-info drafts",
  "public/no-login links",
  "attachments/photos",
  "AI review",
  "external CaseProof lab exchange"
];

const runtimeFlagFiles = [
  "sync-backend/src/config.ts",
  "sync-backend/src/app.ts",
  "sync-backend/src/server.ts",
  "sync-backend/.env.example",
  "web/src/config.ts",
  "web/.env.example",
  "render.yaml",
  "docker-compose.web-sync.yml",
  "scripts/web-sync-production-preflight.mjs",
  "scripts/web-sync-phi-production-gate.mjs",
  ".github/workflows/web-sync-ci.yml"
];

const implementedCaseProofRuntimeFlagFiles = [
  "sync-backend/src/config.ts",
  "sync-backend/.env.example",
  "web/src/config.ts",
  "web/.env.example",
  "docker-compose.web-sync.yml",
  "scripts/web-sync-production-preflight.mjs",
  "scripts/web-sync-phi-production-gate.mjs",
  "deploy/render/web-sync-caseproof-synthetic-staging.yaml",
  "deploy/render/web-sync-caseproof-synthetic-tester.yaml",
  "deploy/render/web-sync-phi-production.yaml",
  "deploy/render/web-sync-prod-rehearsal.yaml",
  "deploy/render/web-sync-render.yaml"
];

const webRuntimeBoundaryFiles = [
  "web/src/App.tsx",
  "web/src/routes/routes.ts",
  "web/src/api/client.ts"
];

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(resolve(repoRoot, relativePath)));
}

function filesInDirectory(relativeDirectory: string, suffix: string): string[] {
  const directory = resolve(repoRoot, relativeDirectory);
  if (!existsSync(directory)) return [];

  return readdirSync(directory)
    .filter((entry) => entry.endsWith(suffix))
    .map((entry) => `${relativeDirectory}/${entry}`);
}

describe("CaseProof runtime gate planning docs", () => {
  it("keeps every required runtime-gate planning document present", () => {
    for (const relativePath of requiredDocs) {
      expect(existsSync(resolve(repoRoot, relativePath)), `${relativePath} should exist`).toBe(true);
    }
  });

  it("documents the implemented required-false flags and later CaseProof flags as placeholders only", () => {
    const source = readRepoFile("docs/caseproof-production-gates-plan.md");

    expect(source).toMatch(/`CASEPROOF_ACCOUNTS_ENABLED`, `CASEPROOF_LAB_DIRECTORY_ENABLED`, `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED`, `CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED`, `CASEPROOF_SYNTHETIC_STAGING_ENABLED`, and `CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED` are implemented/i);
    expect(source).toMatch(/required-false/i);
    expect(source).toMatch(/feature flags/i);
    expect(source).toMatch(/production preflight/i);
    expect(source).toMatch(/PHI gate/i);
    for (const flag of implementedFlags) {
      expect(source).toContain(flag);
    }
    for (const flag of plannedFlags) {
      expect(source).toContain(flag);
    }
    for (const approvalClass of productionGateApprovalClasses) {
      expect(source).toContain(approvalClass);
    }
    expect(source).toMatch(/remaining CaseProof feature flags are planning placeholders/i);
    expect(source).toMatch(/not implemented/i);
    expect(source).toMatch(/required-false/i);
    expect(source).toMatch(/owner-approved window/i);
    expect(source).toMatch(/preflight/i);
    expect(source).toMatch(/PHI gate/i);
    expect(source).toMatch(/config policy docs/i);
    expect(source).toMatch(/\.env\.example/i);
    expect(source).toMatch(/Render\/environment docs/i);
    expect(source).toMatch(/restore-drill impact/i);
    expect(source).toMatch(/rollback command or procedure/i);
  });

  it("keeps the supporting gate docs anchored to stable policy tokens", () => {
    const runtimePlan = readRepoFile("docs/caseproof-runtime-gate-plan.md");
    expect(runtimePlan).toContain(
      "Status: Phase 1 account schema, disabled account runtime gate, schema-only lab-directory migration, disabled lab-directory runtime flag, one approved disabled read-only account-scope route, one approved read-only Settings account-scope display, one approved read-only Postgres account store, one approved read-only Postgres lab-directory store, one approved disabled internal lab-directory route pair, one approved read-only Settings lab-directory display, test-only synthetic lab-directory acceptance smoke proof, Settings-only synthetic human-review UI proof, pure public-link contract, pure attachment/photo contract, pure AI runtime gate, pure limited pilot gate, docs-only verified-lab onboarding/live-lookup planning, docs-only external exchange/send planning, pure external exchange/send non-dispatch contract, disabled external exchange/send runtime flag scaffold, docs-only external exchange/send route-manifest and disabled-route planning, pure external exchange/send route-policy contract, disabled external exchange/send route implementation proof, enabled synthetic metadata-only route policy adoption, docs-only external exchange request-body schema planning, pure external exchange request-body schema contract, historical disabled/no-parse request-body schema runtime non-adoption proof, docs-only request-body parser-readiness guard, route-local request-body parser proof for enabled synthetic POST candidates, request-body schema class mismatch guard, read-draft GET body fail-closed guard, POST query-before-parser guard, POST active-account-before-parser guard, parser response and unsupported-route surface-minimization guard, pure external exchange draft persistence contract, schema-only external exchange draft migration, external exchange draft Postgres store with store-level prepared-draft create proof, pure external exchange draft read contract, read-only internal external exchange draft GET route, pure external exchange draft preparation candidate contract, docs-only external exchange draft-write scope planning, pure prepared-draft preflight/idempotency contract, store-level prepared-draft create proof, route-level server-derived draft-write context/readiness, route-level draft-preparation handoff proof, route-level draft assembly proof, pure draft server-facts proof, route-level draft server-facts readiness proof, route-level draft server fact-source plan adoption, route-level sanitized draft server fact-derivation proof, route-level sanitized draft server-facts assembly proof, route-level sanitized draft-preparation proof, route-level sanitized prepared-draft preflight proof, docs-only terminal draft transition scope plan, pure metadata-only terminal draft transition contract, route-level terminal transition readiness proof, read-only confirm/cancel prepared-draft read readiness, docs-only account-scoped authorization design, docs-only future schema migration design, and docs-only production migration execution design."
    );
    expect(runtimePlan).toContain(
      "Later runtime gates below remain **not started** except for the explicitly approved read-only account-scope endpoint and Settings display, schema-only lab-directory migration, disabled lab-directory runtime flag, read-only Postgres lab-directory store, disabled internal lab-directory routes, read-only Settings lab-directory display, test-only synthetic lab-directory acceptance smoke proof, Settings-only synthetic human-review UI proof, pure public-link contract, pure attachment/photo contract, pure AI runtime gate, pure limited pilot gate, docs-only verified-lab onboarding/live-lookup planning, docs-only external exchange/send planning, pure external exchange/send non-dispatch contract, disabled external exchange/send runtime flag scaffold, docs-only external exchange/send route-manifest and disabled-route planning, pure external exchange/send route-policy contract, disabled external exchange/send route implementation proof, enabled synthetic metadata-only route policy adoption, docs-only external exchange request-body schema planning, pure external exchange request-body schema contract, historical disabled/no-parse request-body schema runtime non-adoption proof, docs-only request-body parser-readiness guard, route-local request-body parser proof for enabled synthetic POST candidates, request-body schema class mismatch guard, read-draft GET body fail-closed guard, POST query-before-parser guard, POST active-account-before-parser guard, parser response and unsupported-route surface-minimization guard, pure external exchange draft persistence contract, schema-only external exchange draft migration, external exchange draft Postgres store with store-level prepared-draft create proof, pure external exchange draft read contract, read-only internal external exchange draft GET route, pure external exchange draft preparation candidate contract, docs-only external exchange draft-write scope planning, pure prepared-draft preflight/idempotency contract, store-level prepared-draft create proof, route-level server-derived draft-write context/readiness, route-level draft-preparation handoff proof, route-level draft assembly proof, pure draft server-facts proof, route-level draft server-facts readiness proof, route-level draft server fact-source plan adoption, route-level sanitized draft server fact-derivation proof, route-level sanitized draft server-facts assembly proof, route-level sanitized draft-preparation proof, route-level sanitized prepared-draft preflight proof, docs-only terminal draft transition scope plan, pure metadata-only terminal draft transition contract, route-level terminal transition readiness proof, read-only confirm/cancel prepared-draft read readiness, docs/static-only authorization, future schema migration, and production migration execution design."
    );
    expect(runtimePlan).toContain("Route manifest and disabled-route proof");
    expect(runtimePlan).toContain("External exchange and send gate");
    expect(runtimePlan).toContain("CaseProof lab-directory synthetic smoke checks are implemented as test-only proof");
    expect(runtimePlan).toContain("404-before-parse");
    expect(runtimePlan).toContain("seamless_exchange_candidate");
    expect(runtimePlan).toContain("parser response exact-shape guard");
    expect(runtimePlan).toContain("unsupported path/method absence guard");
    expect(runtimePlan).toContain("pure draft persistence row-shape contract");
    expect(runtimePlan).toContain("schema-only external exchange draft migration");
    expect(runtimePlan).toContain("read-only GET draft response");
    expect(runtimePlan).toContain("pure draft preparation candidate validation");
    expect(runtimePlan).toContain("draft-write scope planning");
    expect(runtimePlan).toContain("pure prepared-draft preflight/idempotency contract");
    expect(runtimePlan).toContain("store-level prepared-draft create proof");
    expect(runtimePlan).toContain("route-level server-derived draft-write context/readiness");
    expect(runtimePlan).toContain("route-level draft-preparation handoff proof");
    expect(runtimePlan).toContain("route-level draft assembly proof");
    expect(runtimePlan).toContain("route-level draft server-facts readiness proof");
    expect(runtimePlan).toContain("route-level draft server fact-source plan adoption");
    expect(runtimePlan).toContain("route-level sanitized draft server fact-derivation proof");
    expect(runtimePlan).toContain("route-level sanitized draft server-facts assembly proof");
    expect(runtimePlan).toContain("route-level sanitized draft-preparation proof");
    expect(runtimePlan).toContain("route-level sanitized prepared-draft preflight proof");
    expect(runtimePlan).toContain("draft server fact-derivation proof");
    expect(runtimePlan).toContain("draftServerFacts");
    expect(runtimePlan).toContain("draftPreparation");
    expect(runtimePlan).toContain("draftPreflight");
    expect(runtimePlan).toContain("draftServerFactsReadiness");
    expect(runtimePlan).toContain("server routing decision, packet review, verified-lab lookup, and server draft-context sources");
    expect(runtimePlan).toContain("server-facts contract is route-consumed only for sanitized metadata assembly");
    expect(runtimePlan).toContain("direct route source-helper calls");
    expect(runtimePlan).toContain("exactly one create-draft POST route store call after sanitized preflight");
    expect(runtimePlan).toContain("post-write readback through the read-only GET seam");
    expect(runtimePlan).toContain("terminalTransitionReadiness");
    expect(runtimePlan).toContain("confirm and cancel POST routes return terminal transition readiness metadata");
    expect(runtimePlan).toContain("prepared-draft read result is reduced to `preparedDraftReadAvailable`");
    expect(runtimePlan).toContain("terminalTransition");
    expect(runtimePlan).toContain("call the pure terminal transition evaluator only for sanitized metadata");
    expect(runtimePlan).toContain("No send, exchange, lab acceptance, status event, confirm/cancel store write");
    expect(runtimePlan).toContain("Explicit Non-Enablement");
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    expect(roadmap).toContain("approved Settings read-only lab directory web display/client");
    expect(roadmap).toContain("exactly one compact CaseProof pointer card");
    expect(roadmap).toContain("Dashboard source may contain only the compact `Open CaseProof module` pointer card");
    expect(roadmap).toContain("No additional Dashboard CaseProof UI beyond the compact `Open CaseProof module` pointer is enabled");
    expect(roadmap).toContain("The Dashboard still exposes no CaseProof readiness detail, lab-directory probe summary, CaseProof demo surface");
    expect(roadmap).toContain("Historical/superseded placement note");
    expect(roadmap).toContain("roadmap items 173-279 below are retained as completed provenance");
    expect(roadmap).toContain("The active boundary permits exactly one compact Dashboard pointer to the CaseProof module");
    expect(roadmap).toContain("keeps rich CaseProof workflow/readiness/proof detail inside CaseProof or Settings");
    expect(roadmap).toContain("keeps Executive Report CaseProof-free");
    expect(roadmap).not.toContain("docs-only read-only lab directory web display plan");
    expect(roadmap).not.toContain("absent runtime/web surfaces");
    expect(roadmap).not.toContain("web-unwired");
    expect(roadmap).not.toContain("web-free");
    expect(roadmap).not.toContain("No web client, UI");

    const masterGoalPrompt = readRepoFile("MASTER_GOAL_PROMPT.md");
    expect(masterGoalPrompt).toContain("HISTORICAL CURRENT PRIORITY SNAPSHOT");
    expect(masterGoalPrompt).toContain("compact Dashboard CaseProof module pointer");
    expect(masterGoalPrompt).toContain("exactly one compact CaseProof pointer card");
    expect(masterGoalPrompt).toContain("This pointer is a navigation doorway only");
    expect(masterGoalPrompt).toContain("The CaseProof primary tab remains the visible product module and Settings remains the deeper setup/proof surface; Executive Report remains CaseProof-free");
    expect(masterGoalPrompt).toContain("superseded for Dashboard placement by the 2026-07-07 compact Dashboard pointer addendum above");
    expect(masterGoalPrompt).toContain("Current Dashboard placement has no CaseProof tile, readiness shortcut, demo tile, or summary band");
    expect(masterGoalPrompt).toContain("aa24027c6f3f8425567f3b04493f8de9b61dc38a");
    expect(masterGoalPrompt).toContain("Web Sync CI run `28561639588` passed");
    expect(masterGoalPrompt).toContain("Settings CaseProof readiness overview naming correction and CI evidence refresh");
    expect(masterGoalPrompt).toContain("235669e6d7549c08908546bfb2b7627c7af334e0");
    expect(masterGoalPrompt).toContain("Web Sync CI run `28562801468`");
    expect(masterGoalPrompt).toContain("Settings CaseProof setup overview card");
    expect(masterGoalPrompt).toContain("Dashboard remains outside CaseProof");
    expect(masterGoalPrompt).toContain("PREVIOUS PRIORITY OVERRIDE addendum as of 2026-07-02 Executive Report CaseProof visibility cleanup");
    expect(masterGoalPrompt).toContain("This visible cleanup is superseded as the current cleanup by the Executive Report domain CaseProof payload cleanup below.");
    expect(masterGoalPrompt).toContain("Executive Report CaseProof visibility cleanup");
    expect(masterGoalPrompt).toContain("Dashboard remains outside CaseProof and the operations-style Executive Report also remains outside CaseProof");
    expect(masterGoalPrompt).toContain("`web/src/pages/DashboardPage.tsx` and `web/src/pages/ExecutiveReportPage.tsx` CaseProof-free");
    expect(masterGoalPrompt).toContain("Executive Report domain CaseProof payload cleanup");
    expect(masterGoalPrompt).toContain("`buildExecutiveReport` no longer imports CaseProof preview modules");
    expect(masterGoalPrompt).toContain("Hosted verification for the prior visible Executive Report cleanup passed with Web Sync CI run `28583483800`");
    expect(masterGoalPrompt).toContain("Web build freshness header hardening");
    expect(masterGoalPrompt).toContain("this slice makes that freshness file explicitly non-cacheable");
    expect(masterGoalPrompt).toContain("Hosted verification passed with Web Sync CI run `28688513239`");
    expect(masterGoalPrompt).toContain("`fe6d8a02ec7350bcc526f074ce371fbc55cc1de4`");
    expect(masterGoalPrompt).toContain("GitHub deployment records still do not prove hosted bundle freshness");
    expect(masterGoalPrompt).toContain("Patients stale app-shell refresh hardening");
    expect(masterGoalPrompt).toContain("Hosted verification passed with Web Sync CI run `28866843996`");
    expect(masterGoalPrompt).toContain("`ccb6df304a27816c668847a008048d1bf27f99a6`");
    expect(masterGoalPrompt).toContain("treat deployment/cache freshness as unproved");
    expect(masterGoalPrompt).toContain("Web update refresh-status signal");
    expect(masterGoalPrompt).toContain("pendingUpdate={Boolean(availableUpdate) || pendingFormUpdate}");
    expect(masterGoalPrompt).toContain("footer update status");
    expect(masterGoalPrompt).toContain("Web Sync CI run `28867997475` for `aeaa4837077d381af0867da2359ade561d269f8f`");
    expect(masterGoalPrompt).toContain("Settings CaseProof counted section-map groups");
    expect(masterGoalPrompt).toContain("`Setup status (9)`, `Packet proof (10)`, and `Connections and review (3)`");
    expect(masterGoalPrompt).toContain("Web Sync CI run `28870157842` for `2da67895b13e82e55948f65a12cc5d42dbf09a10`");
    expect(masterGoalPrompt).not.toContain("CURRENT PRIORITY: the CaseProof account");
    const visionLoopStatus = readRepoFile("docs/vision-goal-loop-status.md");
    expect(visionLoopStatus).toContain("CaseProof Dashboard module pointer current locally verified status");
    expect(visionLoopStatus).toContain("exactly one compact Dashboard CaseProof card");
    expect(visionLoopStatus).toContain("Open CaseProof module");
    expect(visionLoopStatus).toContain("Detailed CaseProof sections remain in the CaseProof module or Settings");
    expect(visionLoopStatus).toContain("Executive Report remains CaseProof-free");
    expect(visionLoopStatus).toContain("Settings CaseProof section-map signal statuses current pushed and hosted-CI status");
    expect(visionLoopStatus).toContain("Readiness` now shows `14 readiness signals`");
    expect(visionLoopStatus).toContain("Human review` now shows `1 needs review`");
    expect(visionLoopStatus).toContain("Web Sync CI run `28872777568` for `f0ab4bb77b0c473ee70656ce6009a9c9649759b8`");
    expect(visionLoopStatus).toContain("Settings CaseProof counted section-map groups current pushed and hosted-CI status");
    expect(visionLoopStatus).toContain("Setup status (9)");
    expect(visionLoopStatus).toContain("Packet proof (10)");
    expect(visionLoopStatus).toContain("Connections and review (3)");
    expect(visionLoopStatus).toContain("Web Sync CI run `28870157842` for `2da67895b13e82e55948f65a12cc5d42dbf09a10`");
    expect(visionLoopStatus).toContain("Web update refresh-status signal current pushed and hosted-CI status");
    expect(visionLoopStatus).toContain("New web updates available");
    expect(visionLoopStatus).toContain("focused App freshness/dirty-form/Patients tests");
    expect(visionLoopStatus).toContain("Web Sync CI run `28867997475` for `aeaa4837077d381af0867da2359ade561d269f8f`");
    expect(visionLoopStatus).toContain("Patients stale app-shell refresh hardening current pushed and hosted-CI status");
    expect(visionLoopStatus).toContain("`ccm-app-shell-v3`");
    expect(visionLoopStatus).toContain("Web Sync CI run `28866843996`");
    expect(visionLoopStatus).toContain("`ccb6df304a27816c668847a008048d1bf27f99a6`");
    expect(visionLoopStatus).toContain('`cache: "no-store"`');
    expect(visionLoopStatus).toContain("if those labels are still absent, treat deployment/cache freshness as unproved before changing patient data flow");
    expect(visionLoopStatus).toContain("Settings CaseProof grouped section map current pushed and hosted-CI status");
    expect(visionLoopStatus).toContain("Setup status");
    expect(visionLoopStatus).toContain("Packet proof");
    expect(visionLoopStatus).toContain("Connections and review");
    expect(visionLoopStatus).toContain("Readiness checkpoints");
    expect(visionLoopStatus).toContain("without moving CaseProof to Dashboard or Executive Report");
    expect(visionLoopStatus).toContain("Web Sync CI run `28869081926` for `a668dfed1e4eb218babf88a3d067907a000b489c`");
    expect(visionLoopStatus).toContain("Web build freshness header hardening current local and hosted-CI status");
    expect(visionLoopStatus).toContain("the live Patients blocker is now deployment freshness evidence rather than another repo-side patient UI gap");
    expect(visionLoopStatus).toContain("`web/nginx.conf` serves `/version.json` with strict security headers and `Cache-Control: no-store`");
    expect(visionLoopStatus).toContain("Web Sync CI run `28688513239`");
    expect(visionLoopStatus).toContain("`fe6d8a02ec7350bcc526f074ce371fbc55cc1de4`");
    expect(visionLoopStatus).toContain("Settings CaseProof freshness evidence current local/status-marker hosted-CI status");
    expect(visionLoopStatus).toContain("the latest product-visible CaseProof progress is Settings-owned, not Dashboard or Executive Report");
    expect(visionLoopStatus).toContain("Settings CaseProof section map setup clarification current local and hosted-CI status");
    expect(visionLoopStatus).toContain("Dashboard/Executive source scan showing no CaseProof or setup-map wording in those pages");
    expect(visionLoopStatus).toContain("Web Sync CI run `28691489156` passed for `1e893e68340eaa1a7f912caaceb43d25e88665f1`");
    expect(visionLoopStatus).toContain("Settings CaseProof freshness evidence scanability current local and hosted-CI status");
    expect(visionLoopStatus).toContain("Last web refresh");
    expect(visionLoopStatus).toContain("Web Sync CI run `28690555754` passed for `4976d65dee3190ce49e59246a5314e796379233c`");
    expect(visionLoopStatus).toContain("Web Sync CI run `28601473327` passed for feature commit `2fc47a66207b6c6bdd90eb0ad785c677c56750cb`");
    expect(visionLoopStatus).toContain("`6a3cc448b22c8b52327ee3ffc132c2c79d869330` also passed Web Sync CI run `28601771517`");
    expect(visionLoopStatus).toContain("Patients dashboard/list mismatch notice current local and hosted-CI status");
    expect(visionLoopStatus).toContain("Patient list mismatch");
    expect(visionLoopStatus).toContain("zero visible rows with neutral filters");
    expect(visionLoopStatus).toContain("Web Sync CI run `28691900169` passed for `75d8200b44ed98f4db19e4cd734bfd78f5a8b360`");
    expect(visionLoopStatus).toContain("coordination currency cleanup previous hosted-CI status");
    expect(visionLoopStatus).toContain("top-level coordination was cleaned up to distinguish the CaseProof pilot-readiness feature marker from the runtime cleanup and prior status marker");
    expect(visionLoopStatus).toContain("`3e508cd8e4a8a92d167ddfd30e6c7afca91a220f` as the latest prior pushed coordination/status marker");
    expect(visionLoopStatus).toContain("`c8f3b671019bad51c66bafebb6e56f7a1b86ca41` / Web Sync CI run `28558296838` as the latest Patients-facing visibility/refresh fix");
    expect(visionLoopStatus).toContain("Patients case-fallback hydration hosted-CI status");
    expect(visionLoopStatus).toContain("the patient endpoint has no active rows and no synced cases are already loaded in app state");
    expect(visionLoopStatus).toContain("Web Sync CI run `28606086643`");
    expect(visionLoopStatus).toContain("`636da1ad372e8b3bd6fcb2dcb307f8cc3f373796`");
    expect(visionLoopStatus).toContain("Patients source-status diagnostic hosted-CI status");
    expect(visionLoopStatus).toContain("Patient source status");
    expect(visionLoopStatus).toContain("Web Sync CI run `28604994876`");
    expect(visionLoopStatus).toContain("Patients response-shape/load-status diagnostic hosted-CI status");
    expect(visionLoopStatus).toContain("Web Sync CI run `28604133643`");
    expect(visionLoopStatus).toContain("active no-Dashboard CaseProof placement state");
    expect(visionLoopStatus).toContain("Executive Report domain CaseProof payload cleanup current local status");
    expect(visionLoopStatus).toContain("the pure `buildExecutiveReport` model still carried hidden synthetic CaseProof report fields");
    expect(visionLoopStatus).toContain("Executive Report CaseProof visibility cleanup previous local status");
    expect(visionLoopStatus).toContain("This visible cleanup is superseded as the current cleanup by the Executive Report domain CaseProof payload cleanup above.");
    expect(visionLoopStatus).toContain("Backend static guards reject CaseProof tokens from both `DashboardPage.tsx` and `ExecutiveReportPage.tsx`");
    expect(visionLoopStatus).not.toContain("current Dashboard CaseProof boundary is one small Settings-opening shortcut");
    expect(visionLoopStatus).not.toContain("active Dashboard boundary is one small Settings-opening shortcut");
    expect(visionLoopStatus).not.toContain("active CaseProof Dashboard boundary");
    expect(visionLoopStatus).not.toContain("active Dashboard CaseProof boundary");
    expect(masterGoalPrompt).toContain("the approved Settings-only read-only lab-directory web display/client");
    expect(masterGoalPrompt).toContain("additional web lab-directory UI beyond the approved Settings-only display/client");
    expect(masterGoalPrompt).toContain("implemented test-only lab-directory synthetic acceptance smoke checks");
    expect(masterGoalPrompt).toContain("Settings-only synthetic local-state human-review proof");
    expect(masterGoalPrompt).toContain("pure no-login/public-link contract");
    expect(masterGoalPrompt).toContain("pure attachment/photo contract");
    expect(masterGoalPrompt).toContain("pure AI runtime gate");
    expect(masterGoalPrompt).toContain("pure limited pilot gate");
    expect(masterGoalPrompt).toContain("docs/static verified-lab onboarding/live-lookup plan");
    expect(masterGoalPrompt).toContain("docs/static external exchange/send gate plan");
    expect(masterGoalPrompt).toContain("pure external exchange/send non-dispatch contract");
    expect(masterGoalPrompt).toContain("disabled `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` config/preflight/PHI gates");
    expect(masterGoalPrompt).toContain("docs/static external exchange/send route-manifest and disabled-route planning");
    expect(masterGoalPrompt).toContain("pure external exchange/send route-policy contract");
    expect(masterGoalPrompt).toContain("disabled external exchange/send route implementation proof");
    expect(masterGoalPrompt).toContain("pure request-body schema contract");
    expect(masterGoalPrompt).toContain("historical disabled/no-parse request-body schema runtime non-adoption proof");
    expect(masterGoalPrompt).toContain("docs/static request-body parser-readiness guard");
    expect(masterGoalPrompt).toContain("route-local request-body parser proof");
    expect(masterGoalPrompt).toContain("pure external exchange draft persistence contract");
    expect(masterGoalPrompt).toContain("pure external exchange draft preparation candidate contract");
    expect(masterGoalPrompt).toContain("pure prepared-draft preflight/idempotency contract");
    expect(masterGoalPrompt).toContain("Slice 125 update");
    expect(masterGoalPrompt).toContain("Slice 127 update");
    expect(masterGoalPrompt).toContain("Slice 128 update");
    expect(masterGoalPrompt).toContain("Slice 129 update");
    expect(masterGoalPrompt).toContain("docs/static external exchange draft-write scope planning");
    expect(masterGoalPrompt).not.toContain("absent lab-directory web surfaces");
    expect(masterGoalPrompt).not.toContain("web lab-directory client/display, additional SQL migrations");
    expect(masterGoalPrompt).not.toContain("Read-only web CaseProof lab-directory display/client, but only after the exact owner approval phrase.");

    const schemaPlan = readRepoFile("docs/caseproof-schema-migration-plan.md");
    expect(schemaPlan).toContain("Route gates still 404");
    expect(schemaPlan).toContain("404 before parsing sensitive body data");
    expect(schemaPlan).toMatch(/route manifest/i);
    expect(schemaPlan).toContain("No packet generation route");
    expect(schemaPlan).toContain("No automatic draft send");

    const accountPlan = readRepoFile("docs/caseproof-account-persistence-plan.md");
    expect(accountPlan).toContain("exactly one active account context");
    expect(accountPlan).toContain("missing account scope means no access");
    expect(accountPlan).toContain("VA external exchange must default to blocked");
    expect(accountPlan).toContain("metadata-only");
    expect(accountPlan).toContain("must not store");
  });

  it("keeps the root handoff aligned with the current browser rehearsal and historical loop", () => {
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");

    const currentHandoffHeader = handoff.match(/^## \d{4}-\d{2}-\d{2} Active Goal V2 Handoff$/mu)?.[0];
    const historicalNoteHeader = "## Historical 2026-07-10 Continuation Note";
    expect(currentHandoffHeader).toBeDefined();
    expect(handoff).toContain("direct Playwright browser rehearsal");
    expect(handoff).toContain(historicalNoteHeader);
    expect(handoff).toContain("Do not use Chrome or browser control for this loop.");
    expect(handoff).toContain("Current pushed and hosted-CI Web update refresh-status signal slice:");
    expect(handoff).toContain("pendingUpdate={Boolean(availableUpdate) || pendingFormUpdate}");
    expect(handoff).toContain("Web Sync CI run `28867997475` passed for `aeaa4837077d381af0867da2359ade561d269f8f`");
    expect(handoff).toContain("Current pushed and hosted-CI Patients stale app-shell refresh hardening slice:");
    expect(handoff).toContain("`web/public/sw.js` bumps the app-shell cache to `ccm-app-shell-v3`");
    expect(handoff).toContain("Web Sync CI run `28866843996` passed for `ccb6df304a27816c668847a008048d1bf27f99a6`");
    expect(handoff).toContain("Current pushed and hosted-CI Settings CaseProof counted section-map groups slice:");
    expect(handoff).toContain("`Setup status (9)`, `Packet proof (10)`, and `Connections and review (3)`");
    expect(handoff).toContain("Web Sync CI run `28870157842` passed for `2da67895b13e82e55948f65a12cc5d42dbf09a10`");
    expect(handoff).toContain("Current pushed and hosted-CI Settings CaseProof section-map signal statuses slice:");
    expect(handoff).toContain("`Readiness` now shows `14 readiness signals`");
    expect(handoff).toContain("`Human review` now shows `1 needs review`");
    expect(handoff).toContain("Web Sync CI run `28872777568` passed for `f0ab4bb77b0c473ee70656ce6009a9c9649759b8`");
    expect(handoff).toContain("Current pushed and hosted-CI Settings CaseProof readiness signal-count slice:");
    expect(handoff).toContain("`14 readiness signals`");
    expect(handoff).toContain("Web Sync CI run `28871563840` passed for `575e9908d943d90134de489821d714f9bbe08a3a`");
    expect(handoff).toContain("Current pushed and hosted-CI Settings CaseProof grouped section map slice:");
    expect(handoff).toContain("grouping the existing `CaseProof section map` into `Setup status`, `Packet proof`, and `Connections and review`");
    expect(handoff).toContain("The packet group now exposes `Readiness checkpoints` instead of the vague `Rollup` map label");
    expect(handoff).toContain("Hosted verification passed: Web Sync CI run `28869081926` passed for `a668dfed1e4eb218babf88a3d067907a000b489c`");
    expect(readRepoFile("session-status.md")).toContain("Current pushed and hosted-CI Settings CaseProof grouped section map slice:");
    expect(readRepoFile("session-status.md")).toContain("Current pushed and hosted-CI Settings CaseProof counted section-map groups slice:");
    expect(readRepoFile("session-status.md")).toContain("Current pushed and hosted-CI Settings CaseProof section-map signal statuses slice:");
    expect(readRepoFile("session-status.md")).toContain("Current pushed and hosted-CI Settings CaseProof readiness signal-count slice:");
    expect(readRepoFile("session-status.md")).toContain("`Human review` now shows `1 needs review`");
    expect(readRepoFile("session-status.md")).toContain("Web Sync CI run `28872777568` passed for `f0ab4bb77b0c473ee70656ce6009a9c9649759b8`");
    expect(readRepoFile("session-status.md")).toContain("`14 readiness signals`");
    expect(readRepoFile("session-status.md")).toContain("`Setup status (9)`, `Packet proof (10)`, and `Connections and review (3)`");
    expect(readRepoFile("session-status.md")).toContain("Readiness checkpoints");
    expect(readRepoFile("session-status.md")).toContain("Web Sync CI run `28869081926` passed for `a668dfed1e4eb218babf88a3d067907a000b489c`");
    expect(readRepoFile("session-status.md")).toContain("Current pushed and hosted-CI Web update refresh-status signal slice:");
    expect(readRepoFile("session-status.md")).toContain("New web updates available");
    expect(readRepoFile("session-status.md")).toContain(
      "Web Sync CI run `28867997475` passed for `aeaa4837077d381af0867da2359ade561d269f8f`"
    );
    expect(readRepoFile("session-status.md")).toContain("Current pushed and hosted-CI Patients stale app-shell refresh hardening slice:");
    expect(readRepoFile("session-status.md")).toContain("Web Sync CI run `28866843996` passed for `ccb6df304a27816c668847a008048d1bf27f99a6`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain(
      "Current pushed and hosted-CI Web update refresh-status signal slice:"
    );
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("current pushed and hosted-CI Settings CaseProof section-map signal statuses slice");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current pushed and hosted-CI Settings CaseProof section-map signal statuses slice:");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("`Human review` now shows `1 needs review`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Web Sync CI run `28872777568` passed for `f0ab4bb77b0c473ee70656ce6009a9c9649759b8`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("current pushed and hosted-CI Settings CaseProof readiness signal-count slice");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current pushed and hosted-CI Settings CaseProof readiness signal-count slice:");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("current pushed and hosted-CI Settings CaseProof counted section-map groups slice");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current pushed and hosted-CI Settings CaseProof counted section-map groups slice:");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("current pushed and hosted-CI Settings CaseProof grouped section map slice");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current pushed and hosted-CI Settings CaseProof grouped section map slice:");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Dashboard/Executive source scan with no CaseProof strings in those pages/domains");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Web Sync CI run `28869081926` passed for `a668dfed1e4eb218babf88a3d067907a000b489c`");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("Current Phase 2 placement update");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("exactly one compact CaseProof pointer card");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("rich CaseProof surfaces in the CaseProof module and Settings");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("Historical Settings-owned scanability continuation");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("Readiness 14 readiness signals");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("Human review 1 needs review");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("Web Sync CI run `28872777568` for `f0ab4bb77b0c473ee70656ce6009a9c9649759b8`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain(
      "Web Sync CI run `28867997475` passed for `aeaa4837077d381af0867da2359ade561d269f8f`"
    );
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("current pushed and hosted-CI Patients stale app-shell refresh hardening slice");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Patients Stale App-Shell Refresh Hardening");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Web Sync CI run `28866843996` passed for `ccb6df304a27816c668847a008048d1bf27f99a6`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain('fetch(request, { cache: "no-store" })');
    expect(handoff).toContain("Latest CI-verified Patients implementation slice: Patients dashboard/list mismatch notice at `75d8200b44ed98f4db19e4cd734bfd78f5a8b360`");
    expect(handoff).toContain("Web Sync CI run `28691900169` passed");
    expect(handoff).toContain("Previous CI-verified implementation slice before the Patients mismatch notice: Settings CaseProof section map setup clarification at `1e893e68340eaa1a7f912caaceb43d25e88665f1`");
    expect(handoff).toContain("Latest pushed and CI-verified Settings slice before this Patients visibility slice: Settings CaseProof human-review choices disclosure at `cf2886462c4ec601444c5c773abd2d4c11fe433a`");
    expect(handoff).toContain("Latest CI-verified implementation slice before this Settings disclosure: Settings CaseProof synthetic proof ladder disclosure at `bb7e2e81b49078ea49abe09c500888c5bb590d5f`, with Web Sync CI run `28689140874` passed.");
    expect(handoff).toContain("Current pushed and hosted-CI Settings CaseProof human-review attention summary slice:");
    expect(handoff).toContain("Shade - Scalar field");
    expect(handoff).toContain("Collapsed by default; requirement evidence and local-only decisions");
    expect(handoff).toContain("Hosted verification passed: Web Sync CI run `28710321481` passed for `890f86103a5241afa8b1440111f97003692ffe5d`");
    expect(handoff).toContain("Current pushed and hosted-CI Settings CaseProof synthetic proof ladder summary slice:");
    expect(handoff).toContain("workflow, checklist, packet, handoff, and route-summary proof");
    expect(handoff).toContain("Latest pushed status-only slice before this local work: proof-ladder CI evidence refresh at `f1bf0e2636f73345098feb2702dcdc2327559d33`.");
    expect(handoff).toContain("Previous status-only slice before that: checklist-map CI evidence refresh at `97a992b8d8e34dcd708a4afa7a6a6978fe94a9eb`.");
    expect(handoff).toContain("Latest coordination/status marker before this Web build freshness header CI evidence refresh: `6a3cc448b22c8b52327ee3ffc132c2c79d869330`");
    expect(handoff).toContain("Current Patients dashboard/list mismatch notice:");
    expect(handoff).toContain("case-fallback candidate count, and web build label");
    expect(handoff).toContain("Patient list mismatch");
    expect(handoff).toContain("Current Settings CaseProof section map setup clarification:");
    expect(handoff).toContain("CaseProof section map");
    expect(handoff).toContain("open the collapsed `CaseProof synthetic proof ladder`");
    expect(handoff).toContain("Dashboard/Executive source scan showing no CaseProof or setup-map wording in those pages");
    expect(handoff).toContain("Web Sync CI run `28691489156` passed for `1e893e68340eaa1a7f912caaceb43d25e88665f1`");
    expect(handoff).toContain("Current Settings CaseProof freshness evidence scanability:");
    expect(handoff).toContain("Last web refresh");
    expect(handoff).toContain("Web Sync CI run `28690555754` passed for `4976d65dee3190ce49e59246a5314e796379233c`");
    expect(handoff).not.toMatch(/broader verification is still pending for this local slice/iu);
    expect(handoff).toContain("Current Patients loading source-status visibility:");
    expect(handoff).toContain("Patient source status");
    expect(handoff).toContain("Waiting");
    expect(handoff).toContain("Hosted verification passed: Web Sync CI run `28689940210` passed for `8bffe3e5be4b794860179871806831029cb4184d`");
    expect(handoff).toContain("Current Settings CaseProof human-review choices disclosure:");
    expect(handoff).toContain("CaseProof human review choices");
    expect(handoff).toContain("Previous Settings CaseProof synthetic proof ladder disclosure:");
    expect(handoff).toContain("CaseProof synthetic proof ladder");
    expect(handoff).toContain("Dashboard CaseProof surface, Executive Report CaseProof surface");
    expect(handoff).toContain("Current web build freshness header hardening:");
    expect(handoff).toContain("Hosted verification passed: Web Sync CI run `28688513239` passed for `fe6d8a02ec7350bcc526f074ce371fbc55cc1de4`");
    expect(handoff).toContain("this proves repo configuration only, not that `cliniccasemanager.app` is serving the newest bundle");
    expect(handoff).toContain("Current Patients case-fallback hydration CI evidence refresh:");
    expect(handoff).toContain("Current handoff/status pointer cleanup:");
    expect(handoff).toContain("rejects the stale Phase 9 current-action wording and pins the current Settings-owned action");
    expect(handoff).toContain("Current Settings CaseProof freshness evidence card:");
    expect(handoff).toContain("Hosted verification passed with Web Sync CI run `28601473327` for `2fc47a66207b6c6bdd90eb0ad785c677c56750cb`");
    expect(handoff).toContain("the follow-up status marker at `6a3cc448b22c8b52327ee3ffc132c2c79d869330` also has Web Sync CI run `28601771517` passed");
    expect(handoff).toContain("Latest current coordination cleanup: `837738c25fd207f4741a3844a863984557a9d91a`");
    expect(handoff).toContain("Latest current CaseProof runtime cleanup: Executive Report domain CaseProof payload cleanup at `5b6dd022bf9949ac5d7c34e31e704ec8af43a94b`, with Web Sync CI run `28584154750` passed.");
    expect(handoff).toContain("Previous pushed coordination/status marker before the coordination cleanup: `3e508cd8e4a8a92d167ddfd30e6c7afca91a220f`");
    expect(handoff).toContain("Previous CI-verified Patients implementation slice before the mismatch notice: Patients case-fallback hydration fix at `636da1ad372e8b3bd6fcb2dcb307f8cc3f373796`, with Web Sync CI run `28606086643` passed.");
    expect(handoff).toContain("Latest CI-verified Patients source-status diagnostic: `eb62d7daa60dbb16afb67024189419f9a60c58d8`, with Web Sync CI run `28604994876` passed.");
    expect(handoff).toContain("Current CI-verified Patients case-fallback hydration fix:");
    expect(handoff).toContain("Hosted verification passed: Web Sync CI run `28606086643` passed for `636da1ad372e8b3bd6fcb2dcb307f8cc3f373796`");
    expect(handoff).toContain("Current CI-verified Patients source-status diagnostic:");
    expect(handoff).toContain("Latest verified patient visibility fix before the response-shape diagnostic: `c8f3b671019bad51c66bafebb6e56f7a1b86ca41`");
    expect(handoff).toContain("Current CI-verified Patients response-shape/load-status diagnostic:");
    expect(handoff).toContain("Web Sync CI run `28604133643` passed for `d224c27da4114ba326bb157a784df5c0f73f1854`");
    expect(readRepoFile("session-status.md")).toContain("Current pushed and hosted-CI Settings CaseProof synthetic proof ladder summary slice:");
    expect(readRepoFile("session-status.md")).toContain("Current pushed and hosted-CI Settings CaseProof human-review attention summary slice:");
    expect(readRepoFile("session-status.md")).toContain("Shade - Scalar field");
    expect(readRepoFile("session-status.md")).toContain("Hosted verification passed: Web Sync CI run `28710321481` passed for `890f86103a5241afa8b1440111f97003692ffe5d`");
    expect(readRepoFile("session-status.md")).toContain("workflow, checklist, packet, handoff, and route-summary proof");
    expect(readRepoFile("session-status.md")).toContain("Latest pushed status-only slice before this local work: proof-ladder CI evidence refresh at `f1bf0e2636f73345098feb2702dcdc2327559d33`.");
    expect(readRepoFile("session-status.md")).toContain("Previous status-only slice before that: checklist-map CI evidence refresh at `97a992b8d8e34dcd708a4afa7a6a6978fe94a9eb`.");
    expect(readRepoFile("session-status.md")).toContain("Latest CI-verified Patients implementation slice: Patients dashboard/list mismatch notice at `75d8200b44ed98f4db19e4cd734bfd78f5a8b360`");
    expect(readRepoFile("session-status.md")).toContain("Current Patients dashboard/list mismatch notice:");
    expect(readRepoFile("session-status.md")).toContain("Current Settings CaseProof section map setup clarification:");
    expect(readRepoFile("session-status.md")).toContain("Dashboard/Executive source scan showing no CaseProof or setup-map wording in those pages");
    expect(readRepoFile("session-status.md")).toContain("Web Sync CI run `28691489156` passed for `1e893e68340eaa1a7f912caaceb43d25e88665f1`");
    expect(readRepoFile("session-status.md")).toContain("Current Settings CaseProof freshness evidence scanability:");
    expect(readRepoFile("session-status.md")).toContain("Last web refresh");
    expect(readRepoFile("session-status.md")).toContain("Web Sync CI run `28690555754` passed for `4976d65dee3190ce49e59246a5314e796379233c`");
    expect(readRepoFile("session-status.md")).not.toMatch(/broader verification is still pending for this local slice/iu);
    expect(readRepoFile("session-status.md")).toContain("Current Patients loading source-status visibility:");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Patients Loading Source-Status Visibility");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Settings CaseProof Section Map Setup Clarification");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Settings CaseProof Freshness Evidence Scanability");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Last web refresh");
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Patients loading source-status visibility current local and hosted-CI status");
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Patients dashboard/list mismatch notice current local and hosted-CI status");
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Settings CaseProof section map setup clarification current local and hosted-CI status");
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Settings CaseProof freshness evidence scanability current local and hosted-CI status");
    expect(readRepoFile("session-status.md")).toContain("Previous CI-verified implementation slice before the Patients mismatch notice: Settings CaseProof section map setup clarification at `1e893e68340eaa1a7f912caaceb43d25e88665f1`");
    expect(readRepoFile("session-status.md")).toContain("Latest CI-verified implementation slice before this Settings disclosure: Settings CaseProof synthetic proof ladder disclosure.");
    expect(readRepoFile("session-status.md")).toContain("Current Settings CaseProof human-review choices disclosure:");
    expect(readRepoFile("session-status.md")).toContain("CaseProof human review choices");
    expect(readRepoFile("session-status.md")).toContain("Current web build freshness header hardening:");
    expect(readRepoFile("session-status.md")).toContain("Hosted verification passed: Web Sync CI run `28688513239` passed for `fe6d8a02ec7350bcc526f074ce371fbc55cc1de4`");
    expect(readRepoFile("session-status.md")).toContain("Web Sync CI has no deploy job and GitHub deployment records do not prove web deploy freshness");
    expect(readRepoFile("session-status.md")).toContain("Previous CI-verified Patients implementation slice before the mismatch notice: Patients case-fallback hydration fix");
    expect(readRepoFile("session-status.md")).toContain("Latest pushed and CI-verified slice before this Settings disclosure: Settings CaseProof synthetic proof ladder disclosure");
    expect(readRepoFile("session-status.md")).toContain("Current Patients case-fallback hydration CI evidence refresh:");
    expect(readRepoFile("session-status.md")).toContain("Known risk: repo/GitHub evidence still does not prove the deployed `cliniccasemanager.app` bundle is serving this Patients fix.");
    expect(readRepoFile("session-status.md")).toContain("Recommended next slice: use allowed deployment/build freshness or backend response-shape evidence for the live Patients blank-list report");
    expect(readRepoFile("session-status.md")).toContain("Current CI-verified Patients case-fallback hydration fix:");
    expect(readRepoFile("session-status.md")).toContain("latest Patients case-fallback hydration fix run `28606086643` passed for `636da1ad372e8b3bd6fcb2dcb307f8cc3f373796`");
    expect(readRepoFile("session-status.md")).toContain("Latest pushed coordination/status marker before this Web build freshness header CI evidence refresh: `6a3cc448b22c8b52327ee3ffc132c2c79d869330`");
    expect(readRepoFile("session-status.md")).toContain("Current handoff/status pointer cleanup:");
    expect(readRepoFile("session-status.md")).toContain("latest Settings CaseProof freshness evidence CI record run `28601771517` passed for `6a3cc448b22c8b52327ee3ffc132c2c79d869330`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Historical Coordination Currency Marker");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Patients Dashboard/List Mismatch Notice");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Latest CI-verified Patients implementation slice: Patients dashboard/list mismatch notice at `75d8200b44ed98f4db19e4cd734bfd78f5a8b360`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Hosted verification passed: Web Sync CI run `28691900169` passed for `75d8200b44ed98f4db19e4cd734bfd78f5a8b360`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Settings CaseProof Human-Review Choices Disclosure");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Previous Settings CaseProof Synthetic Proof Ladder Disclosure");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Web Build Freshness Header Hardening");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Previous CI-verified implementation slice before the Patients mismatch notice: Settings CaseProof section map setup clarification at `1e893e68340eaa1a7f912caaceb43d25e88665f1`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Latest CI-verified implementation slice before this Settings disclosure: Settings CaseProof synthetic proof ladder disclosure at `bb7e2e81b49078ea49abe09c500888c5bb590d5f`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Hosted verification passed: Web Sync CI run `28688513239` passed for `fe6d8a02ec7350bcc526f074ce371fbc55cc1de4`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Handoff/Status Pointer Cleanup");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Latest current product-visible Settings slice: Settings CaseProof synthetic proof ladder summary");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current pushed and hosted-CI Settings CaseProof human-review attention summary slice:");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Shade - Scalar field");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current pushed and hosted-CI Settings CaseProof synthetic proof ladder summary slice:");
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Latest current product-visible Settings slice: Settings CaseProof synthetic proof ladder summary");
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Current pushed and hosted-CI Settings CaseProof human-review attention summary slice:");
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Current pushed and hosted-CI Settings CaseProof synthetic proof ladder summary slice:");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Previous CI-verified Patients implementation slice before the mismatch notice: Patients case-fallback hydration fix at `636da1ad372e8b3bd6fcb2dcb307f8cc3f373796`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current Patients Case-Fallback Hydration CI Evidence Refresh");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("stale active/local Patients case-fallback wording scan with no matches");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Current CI-Verified Patients Case-Fallback Hydration Fix");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Latest pushed status-only slice before this local work: proof-ladder CI evidence refresh at `f1bf0e2636f73345098feb2702dcdc2327559d33`.");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Previous status-only slice before that: checklist-map CI evidence refresh at `97a992b8d8e34dcd708a4afa7a6a6978fe94a9eb`.");
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("CURRENT PRIORITY OVERRIDE addendum as of 2026-07-04 Settings CaseProof human-review attention summary scanability");
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("CURRENT PRIORITY OVERRIDE addendum as of 2026-07-04 Settings CaseProof synthetic proof ladder summary scanability");
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("workflow, checklist, packet, handoff, and route-summary proof");
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("2026-07-04 Settings CaseProof human-review attention summary current pushed and hosted-CI status");
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("2026-07-04 Settings CaseProof synthetic proof ladder summary current pushed and hosted-CI status");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("Historical Settings-owned scanability continuation");
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain("Shade - Scalar field");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Latest coordination/status marker before this Web build freshness header CI evidence refresh: `6a3cc448b22c8b52327ee3ffc132c2c79d869330`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Latest current coordination cleanup: `837738c25fd207f4741a3844a863984557a9d91a`");
    expect(readRepoFile(".codex/mastermind-packet.md")).toContain("Latest CaseProof pilot-readiness feature marker remains Slice 454");
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("CaseProof handoff/status pointer cleanup current local status");
    const currentNoteStart = handoff.indexOf(historicalNoteHeader);
    const nextNoteStart = handoff.indexOf("\n## ", currentNoteStart + historicalNoteHeader.length);
    const currentNote = handoff.slice(currentNoteStart, nextNoteStart === -1 ? undefined : nextNoteStart);
    const latestCiMatch = currentNote.match(
      /Latest CI-verified CaseProof (?:feature )?slice: Slice \d+ at `[0-9a-f]{40}`, with Web Sync CI run `\d+` passed\./u
    );
    expect(latestCiMatch).not.toBeNull();

    const latestCiParts = latestCiMatch?.[0].match(
      /Slice (?<slice>\d+) at `(?<sha>[0-9a-f]{40})`, with Web Sync CI run `(?<run>\d+)` passed/u
    )?.groups;
    expect(latestCiParts).toBeDefined();
    expect(readRepoFile("session-status.md")).toContain(
      `Latest GitHub CI evidence: Web Sync CI run \`${latestCiParts?.run}\` passed for \`${latestCiParts?.sha}\``
    );
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain(
      `Web Sync CI run \`${latestCiParts?.run}\` passed for \`${latestCiParts?.sha}\``
    );
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain(
      "Settings CaseProof readiness signal-count current pushed and hosted-CI status"
    );
    const packet = readRepoFile(".codex/mastermind-packet.md");
    expect(packet).toContain(`Slice ${latestCiParts?.slice}`);
    expect(packet).toContain(latestCiParts?.sha);
    expect(packet).toContain(`Web Sync CI run \`${latestCiParts?.run}\``);
    expect(packet).not.toContain("will be recorded after push");
    expect(packet).not.toContain("Slice 118 remains the latest CI-verified");
    expect(readRepoFile("session-status.md")).not.toContain("commit identity will be recorded after push");
    expect(readRepoFile("session-status.md")).not.toContain("Latest GitHub CI-verified CaseProof slice commit: `de34e5365021cc5837c1423ba7b56fe51f745f18`");
    expect(currentNote).toContain(
      "Current action: keep CaseProof visibility Settings-owned after the human-review choices disclosure"
    );
    expect(currentNote).toContain("use allowed deployment/build evidence to investigate the live Patients blank-list report before adding more patient UI");
    expect(currentNote).not.toContain("Current action: continue Phase 9 pilot-readiness planning after Slice 454");
    expect(handoff).toContain("Slice 64 is owner-independent coordination cleanup.");
    expect(handoff).toContain("Approved: implement the read-only web CaseProof lab directory display.");
    expect(handoff).toContain("test-only synthetic lab-directory acceptance smoke checks are complete");
    expect(handoff).toContain("Settings-only synthetic human-review UI proof is complete");
    expect(handoff).toContain("Pure no-login/public-link contract is complete");
    expect(handoff).toContain("Pure attachment/photo contract is complete");
    expect(handoff).toContain("Pure AI runtime gate is complete");
    expect(handoff).toContain("Pure limited pilot gate is complete");
    expect(handoff).toContain("Verified-lab onboarding/live-lookup planning is complete");
    expect(handoff).toContain("External exchange/send planning is complete");
    expect(handoff).toContain("Pure external exchange/send non-dispatch contract is complete");
    expect(handoff).toContain("the disabled external exchange/send runtime flag scaffold");
    expect(handoff).toContain("External exchange/send route-manifest and disabled-route planning is complete");
    expect(handoff).toContain("pure external exchange/send route-policy contract");
    expect(handoff).toContain("enabled synthetic metadata-only route policy adoption is complete");
    expect(handoff).toContain("Settings-only read-only CaseProof readiness panel");
    expect(handoff).toContain("backend connectivity, account-scope route status, lab-directory route status, feature-flag availability, synthetic demo-data readiness, and the next setup action");
    expect(handoff).toContain("synthetic demo workflow view showing a case packet moving toward lab readiness");
    expect(handoff).toContain("Slice 122 Prepared Draft Store Write Proof");
    expect(handoff).toContain("Slice 123 Draft Write Readiness Proof");
    expect(handoff).toContain("Slice 124 Draft Preparation Handoff Proof");
    expect(handoff).toContain("Slice 125 Draft Assembly Proof");
    expect(handoff).toContain("Slice 126 Draft Server-Facts Proof");
    expect(handoff).toContain("Slice 127 Draft Server-Facts Readiness Proof");
    expect(handoff).toContain("Current action: keep CaseProof visibility Settings-owned after the human-review choices disclosure");
    expect(handoff).not.toContain("continue Phase 9 pilot-readiness planning");
    expect(handoff).not.toContain("Chrome coordination status: prefer Browser/Chrome control");
    expect(handoff).not.toContain("Current action: continue the CaseProof lab-directory gate ladder after Slice 61.");
    expect(handoff).not.toContain("Current action: continue the CaseProof lab-directory gate ladder after Slice 63.");
  });

  it("defines only the approved CaseProof runtime flags and hosted synthetic controls", () => {
    const flagFiles = [
      ...runtimeFlagFiles,
      ...filesInDirectory("deploy/render", ".yaml"),
      ...filesInDirectory("deploy/render", ".yml")
    ];
    const filesDefiningCaseProofFlags = existingFiles(flagFiles).filter((relativePath) => {
      const source = readRepoFile(relativePath);
      return [...implementedFlags, ...runtimeOnlyFlags, ...productionAllowedFlags, ...syntheticTesterControls]
        .some((flag) => source.includes(flag));
    });

    expect(filesDefiningCaseProofFlags.sort()).toEqual([...implementedCaseProofRuntimeFlagFiles].sort());

    for (const relativePath of filesDefiningCaseProofFlags) {
      const source = readRepoFile(relativePath);
      const isWebRuntimeFile = ["web/src/config.ts", "web/.env.example"].includes(relativePath);
      const flags = Array.from(new Set(isWebRuntimeFile
        ? [...source.matchAll(/VITE_(CASEPROOF_[A-Z0-9_]+)/gu)].map((match) => match[1])
        : source.match(/\bCASEPROOF_[A-Z0-9_]+\b/gu) ?? []));
      const hasHostedSyntheticControls = [
        "sync-backend/src/config.ts",
        "sync-backend/.env.example",
        "deploy/render/web-sync-caseproof-synthetic-staging.yaml"
      ].includes(relativePath);
      const hasProductionAllowedFlags =
        relativePath === "sync-backend/src/config.ts" ||
        relativePath === "sync-backend/.env.example" ||
        relativePath.startsWith("deploy/render/");
      if (isWebRuntimeFile) {
        expect(flags.sort(), relativePath).toEqual([...webCaseProofRuntimeControls].sort());
        continue;
      }
      const expectedFlags = relativePath === "docker-compose.web-sync.yml"
        ? runtimeOnlyFlags
        : hasHostedSyntheticControls
        ? [...implementedFlags, ...runtimeOnlyFlags, ...productionAllowedFlags, ...hostedSyntheticStagingControls]
        : [
            ...implementedFlags,
            ...runtimeOnlyFlags,
            ...(hasProductionAllowedFlags ? productionAllowedFlags : [])
          ];
      const hostedExpected = source.includes(hostedHumanTrialControls[0])
        ? [...expectedFlags, ...hostedHumanTrialControls]
        : expectedFlags;
      const expected = source.includes(syntheticVisionDemoControls[0])
        ? [...hostedExpected, ...syntheticVisionDemoControls]
        : hostedExpected;
      const testerExpected = source.includes(syntheticTesterControls[0])
        ? [...expected, ...syntheticTesterControls]
        : expected;
      const testerSigningExpected = source.includes(syntheticTesterAcceptanceSigningControls[0])
        ? [...testerExpected, ...syntheticTesterAcceptanceSigningControls]
        : testerExpected;
      const testerAcceptanceExpected = source.includes(syntheticTesterAcceptanceControls[0])
        ? [...testerSigningExpected, ...syntheticTesterAcceptanceControls]
        : testerSigningExpected;
      const proxyExpected = source.includes(syntheticVisionProxyControls[0])
        ? [...testerAcceptanceExpected, ...syntheticVisionProxyControls]
        : testerAcceptanceExpected;
      expect(flags.sort(), relativePath).toEqual([...proxyExpected].sort());
    }

    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_ACCOUNTS_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_LAB_DIRECTORY_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_SYNTHETIC_STAGING_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Set CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-production-preflight.mjs")).toContain("Unset CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_ACCOUNTS_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_LAB_DIRECTORY_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_SYNTHETIC_STAGING_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Set CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=false");
    expect(readRepoFile("scripts/web-sync-phi-production-gate.mjs")).toContain("Unset CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT");
    expect(readRepoFile("web/.env.example")).toContain(
      "VITE_CASEPROOF_SYNTHETIC_DRAFT_PERSISTENCE_ENABLED=true"
    );
    expect(readRepoFile("web/src/config.ts")).toContain(
      "VITE_CASEPROOF_SYNTHETIC_DRAFT_PERSISTENCE_ENABLED"
    );
    expect(readRepoFile("web/src/config.ts")).toContain("import.meta.env.DEV");
    for (const relativePath of [
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      ...filesInDirectory("deploy/render", ".yaml"),
      ...filesInDirectory("deploy/render", ".yml")
    ]) {
      expect(readRepoFile(relativePath), relativePath).not.toContain(
        "VITE_CASEPROOF_SYNTHETIC_DRAFT_PERSISTENCE_ENABLED"
      );
    }
  });

  it("registers only the approved backend routes and approved web CaseProof tab route", () => {
    const routePattern = /caseproof|case-proof|caseProof|CASEPROOF_|lab-exchange/i;
    const runtimeRouteFiles = [
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      ...filesInDirectory("sync-backend/src/routes", ".ts"),
      ...existingFiles(webRuntimeBoundaryFiles)
    ];
    const filesRegisteringCaseProofRoutes = runtimeRouteFiles.filter((relativePath) =>
      routePattern.test(readRepoFile(relativePath))
    );

    expect(filesRegisteringCaseProofRoutes.sort()).toEqual([
      "sync-backend/src/app.ts",
      "sync-backend/src/routes/caseProofAccountScopes.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts",
      "sync-backend/src/routes/caseProofLabDirectory.ts",
      "sync-backend/src/routes/caseProofPacketReadiness.ts",
      "sync-backend/src/routes/caseProofRuntimePosture.ts",
      "sync-backend/src/routes/caseProofSyntheticTrialWorkspace.ts",
      "sync-backend/src/routes/caseProofSyntheticVision.ts",
      "sync-backend/src/routes/identity.ts",
      "sync-backend/src/routes/improvement.ts",
      "sync-backend/src/routes/syntheticOidcIdp.ts",
      "web/src/App.tsx",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts"
    ]);
    expect(readRepoFile("sync-backend/src/routes/caseProofAccountScopes.ts")).toContain(
      "/v1/caseproof/account-scopes"
    );
    expect(readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts")).toContain(
      "/v1/caseproof/external-exchange/drafts"
    );
    expect(readRepoFile("sync-backend/src/routes/caseProofRuntimePosture.ts")).toContain(
      "/v1/internal/caseproof/runtime-posture"
    );
    expect(readRepoFile("web/src/routes/routes.ts")).toContain(
      '| { name: "caseproof"; view?: "home" | "internal-test" | "trial" | "reference" }'
    );
    expect(readRepoFile("web/src/routes/routes.ts")).not.toMatch(/account-scopes|accountScopes/u);
  });

  it("keeps the risk register anchored on the future runtime risk categories", () => {
    const source = readRepoFile("docs/caseproof-runtime-risk-register.md");
    const requiredRiskPatterns = [
      /VA data mixed with commercial workflows/i,
      /Demo\/synthetic rows become production routeable/i,
      /Route gate bypass/i,
      /Public\/no-login link exposure/i,
      /Attachments\/photos introduce PHI exposure/i,
      /AI review leaks PHI/i,
      /Missing-info draft sent accidentally/i,
      /Audit logs capture raw PHI/i,
      /Restore drill gaps/i,
      /Feature flag drift/i,
      /Seamless candidate treated as send permission/i,
      /External exchange before lab verification/i,
      /Request-body parser adoption drift/i
    ];

    for (const pattern of requiredRiskPatterns) {
      expect(source).toMatch(pattern);
    }
    expect(source).toContain("Slice 90 adds a pure non-dispatch contract");
    expect(source).toContain("requires a minimized verified-lab lookup posture for CaseProof exchange actions");
    expect(source).toContain("Slice 104 implements only a route-local parser proof");
  });
});
