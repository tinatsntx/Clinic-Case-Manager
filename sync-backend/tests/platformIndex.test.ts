import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as platform from "../src/platform";

const expectedExportTargets = [
  "accountIsolation",
  "labRouting",
  "casePacket",
  "cdlCasePacketAdapter",
  "caseRequirementTemplates",
  "casePacketReadiness",
  "casePacketReview",
  "aiCasePacketReview",
  "labDirectory",
  "labDirectoryPersistenceContract",
  "labDirectoryApiDto",
  "labDirectoryApiPolicy",
  "caseProofRoutingDecision",
  "caseProofPublicLinkContract",
  "caseProofAttachmentPhotoContract",
  "caseProofAiRuntimeGate",
  "caseProofLimitedPilotGate",
  "caseProofExternalExchangeSendContract",
  "caseProofExternalExchangeRoutePolicy",
  "caseProofExternalExchangeRequestBodyContract",
  "caseProofExternalExchangeDraftPersistenceContract",
  "caseProofExternalExchangeDraftReadContract",
  "caseProofExternalExchangeDraftPreparationContract",
  "caseProofExternalExchangePreparedDraftPreflightContract",
  "caseProofExternalExchangeDraftWriteReadinessContract",
  "caseProofExternalExchangeDraftPreparationHandoffContract",
  "caseProofExternalExchangeDraftAssemblyContract",
  "caseProofExternalExchangeDraftServerFactsContract",
  "caseProofExternalExchangeDraftServerFactsReadinessContract",
  "caseProofExternalExchangeDraftServerFactSourcesContract",
  "caseProofExternalExchangeDraftServerFactDerivationContract",
  "caseProofExternalExchangeTerminalDraftTransitionContract",
  "caseProofExternalExchangeTerminalDraftTransitionReadinessContract",
  "accountPersistenceContract",
  "caseProofAccountStoreContract",
  "accountScopeSelection"
];

const srcRoot = fileURLToPath(new URL("../src", import.meta.url));

function sourceFilesUnder(pathname: string): string[] {
  const entries = readdirSync(pathname);
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(pathname, entry);
    const stat = statSync(fullPath);

    if (stat.isDirectory()) {
      files.push(...sourceFilesUnder(fullPath));
    } else if (entry.endsWith(".ts")) {
      files.push(fullPath);
    }
  }

  return files;
}

describe("CaseProof platform index", () => {
  it("imports the pure platform contract helpers through one discoverability barrel", () => {
    expect(typeof platform.validateAccountScope).toBe("function");
    expect(typeof platform.evaluateLabRouting).toBe("function");
    expect(typeof platform.validateCasePacket).toBe("function");
    expect(typeof platform.buildCasePacketFromCDLCase).toBe("function");
    expect(typeof platform.listRequirementTemplates).toBe("function");
    expect(typeof platform.evaluateCasePacketReadiness).toBe("function");
    expect(typeof platform.reviewCasePacketWithTemplate).toBe("function");
    expect(typeof platform.buildAiCaseReviewNotRunResult).toBe("function");
    expect(typeof platform.validateLabDirectoryEntry).toBe("function");
    expect(typeof platform.mapCaseProofLabDirectoryRow).toBe("function");
    expect(typeof platform.assertLabDirectoryRowTrustedIdentityRules).toBe("function");
    expect(typeof platform.mapLabDirectoryEntryToApiDto).toBe("function");
    expect(typeof platform.isSafeLabDirectoryApiDto).toBe("function");
    expect(typeof platform.evaluateCaseProofLabDirectoryApiPolicy).toBe("function");
    expect(typeof platform.isSafeCaseProofLabDirectoryApiPolicyResult).toBe("function");
    expect(typeof platform.decideCaseProofRouting).toBe("function");
    expect(typeof platform.evaluateCaseProofPublicLinkContract).toBe("function");
    expect(typeof platform.isSafeCaseProofPublicLinkContractResult).toBe("function");
    expect(typeof platform.evaluateCaseProofAttachmentPhotoContract).toBe("function");
    expect(typeof platform.isSafeCaseProofAttachmentPhotoContractResult).toBe("function");
    expect(typeof platform.evaluateCaseProofAiRuntimeGate).toBe("function");
    expect(typeof platform.isSafeCaseProofAiRuntimeGateResult).toBe("function");
    expect(typeof platform.evaluateCaseProofLimitedPilotGate).toBe("function");
    expect(typeof platform.isSafeCaseProofLimitedPilotGateResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeSendContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeSendContractResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeRoutePolicy).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeRoutePolicyResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeRequestBodySchema).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeRequestBodyResult).toBe("function");
    expect(typeof platform.mapCaseProofExternalExchangeDraftRow).toBe("function");
    expect(typeof platform.isActiveCaseProofExternalExchangeDraftRow).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftReadContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftReadResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftPreparationContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftPreparationResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftPreflightContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftPreflightResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftWriteReadinessContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftWriteReadinessResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftPreparationHandoffContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftPreparationHandoffResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftAssemblyContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftAssemblyResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftServerFactsContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftServerFactsResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftServerFactsReadinessContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftServerFactsReadinessResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftServerFactSourcesContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftServerFactSourcesResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeDraftServerFactDerivationContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeDraftServerFactDerivationResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeTerminalDraftTransitionContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeTerminalDraftTransitionResult).toBe("function");
    expect(typeof platform.evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract).toBe("function");
    expect(typeof platform.isSafeCaseProofExternalExchangeTerminalDraftTransitionReadinessResult).toBe("function");
    expect(typeof platform.listCaseProofPersistenceContractNames).toBe("function");
    expect(typeof platform.validateCaseProofAccountKindTransition).toBe("function");
    expect(typeof platform.mapCaseProofAccountRow).toBe("function");
    expect(typeof platform.mapAccountRowsToAccountScope).toBe("function");
    expect(typeof platform.selectAccountScope).toBe("function");
    expect(typeof platform.listSelectableAccountScopes).toBe("function");
    expect(platform.caseProofRoutingDecisionStatusSchema.options).toContain("human_review_required");
    expect(platform.caseProofPublicLinkStatusSchema.options).toContain("eligible_draft");
    expect(platform.caseProofAttachmentPhotoStatusSchema.options).toContain("eligible_draft");
    expect(platform.caseProofAiRuntimeGateStatusSchema.options).toContain("eligible_draft");
    expect(platform.caseProofLimitedPilotGateStatusSchema.options).toContain("eligible_draft");
    expect(platform.caseProofExternalExchangeSendContractStatusSchema.options).toContain("eligible_draft");
    expect(platform.caseProofExternalExchangeRoutePolicyStatusSchema.options).toContain("allowed_metadata_only");
    expect(platform.caseProofExternalExchangeRequestBodyStatusSchema.options).toContain("schema_allowed_metadata_only");
    expect(platform.caseProofExternalExchangeDraftStateSchema.options).toContain("prepared");
    expect(platform.caseProofExternalExchangeDraftReadStatusSchema.options).toContain("metadata_only_draft");
    expect(platform.caseProofExternalExchangeDraftPreparationStatusSchema.options)
      .toContain("eligible_prepared_draft_candidate");
    expect(platform.caseProofExternalExchangeDraftPreflightStatusSchema.options)
      .toContain("idempotent_existing_prepared_draft");
    expect(platform.caseProofExternalExchangeDraftWriteReadinessStatusSchema.options)
      .toContain("server_context_required");
    expect(platform.caseProofExternalExchangeDraftPreparationHandoffStatusSchema.options)
      .toContain("server_handoff_ready");
    expect(platform.caseProofExternalExchangeDraftAssemblyStatusSchema.options)
      .toContain("server_assembly_required");
    expect(platform.caseProofExternalExchangeDraftServerFactsStatusSchema.options)
      .toContain("server_facts_ready");
    expect(platform.caseProofExternalExchangeDraftServerFactsReadinessStatusSchema.options)
      .toContain("server_facts_sources_required");
    expect(platform.caseProofExternalExchangeDraftServerFactSourcesStatusSchema.options)
      .toContain("server_fact_sources_planned");
    expect(platform.caseProofExternalExchangeDraftServerFactDerivationStatusSchema.options)
      .toContain("server_fact_sources_derived");
    expect(platform.caseProofExternalExchangeTerminalDraftTransitionStatusSchema.options)
      .toContain("eligible_metadata_only_terminal_transition");
    expect(platform.caseProofExternalExchangeTerminalDraftTransitionReadinessStatusSchema.options)
      .toContain("prepared_draft_read_required");
  });

  it("exports only pure platform modules and does not reference runtime surfaces", () => {
    const source = readFileSync(new URL("../src/platform/index.ts", import.meta.url), "utf8");
    const exportTargets = Array.from(source.matchAll(/export \* from "\.\/([^"]+)";/g)).map((match) => match[1]);

    expect(exportTargets).toEqual(expectedExportTargets);
    expect(source).not.toMatch(/\.\./);
    expect(source).not.toMatch(/\b(route|routes|server|app|config|db|database|migration|auth|email|sms|upload|storage)\b/i);
  });

  it("keeps the platform barrel out of runtime source files", () => {
    const runtimeFiles = sourceFilesUnder(srcRoot).filter((file) => {
      const relativePath = relative(srcRoot, file);
      return !relativePath.startsWith(`platform${sep}`);
    });
    const runtimePlatformImports = runtimeFiles
      .map((file) => {
        const source = readFileSync(file, "utf8");
        const relativePath = relative(srcRoot, file).split(sep).join("/");
        return { relativePath, source };
      })
      .filter(({ source }) => /(?:from|require|import)\s*\(?["'][^"']*platform(?:\/index)?["']/.test(source));

    expect(runtimePlatformImports.map(({ relativePath }) => relativePath)).toEqual([]);

    const runtimePlatformSubmoduleImports = runtimeFiles
      .map((file) => {
        const source = readFileSync(file, "utf8");
        const relativePath = relative(srcRoot, file).split(sep).join("/");
        return { relativePath, source };
      })
      .filter(({ source }) => /(?:from|require|import)\s*\(?["'][^"']*platform\//.test(source));

    expect(runtimePlatformSubmoduleImports.map(({ relativePath }) => relativePath).sort()).toEqual([
      "app.ts",
      "rehearsal/caseProofSyntheticStagingRehearsal.ts",
      "rehearsal/runCaseProofSyntheticTrialConcurrency.ts",
      "routes/caseProofAccountScopes.ts",
      "routes/caseProofExternalExchange.ts",
      "routes/caseProofLabDirectory.ts",
      "routes/caseProofPacketReadiness.ts",
      "routes/caseProofSyntheticTrialWorkspace.ts",
      "routes/caseProofSyntheticVision.ts",
      "routes/improvement.ts"
    ]);
  });

  it("documents approved lab-directory runtime consumers without widening the platform barrel", () => {
    const doc = readFileSync(new URL("../../docs/caseproof-platform-contract-index.md", import.meta.url), "utf8");

    expect(doc).toContain("Approved lab-directory store/route only");
    expect(doc).toContain("Approved lab-directory route only");
    expect(doc).toContain("approved disabled lab-directory routes");
    expect(doc).toContain("approved read-only lab-directory display");
    expect(doc).toContain("public-link contract");
    expect(doc).toContain("attachment/photo contract");
    expect(doc).toContain("AI runtime gate");
    expect(doc).toContain("limited pilot gate");
    expect(doc).toContain("external exchange/send non-dispatch contract");
    expect(doc).toContain("external exchange/send route-policy contract");
    expect(doc).toContain("external exchange request-body schema contract");
    expect(doc).toContain("external exchange draft persistence contract");
    expect(doc).toContain("caseProofExternalExchangeDraftReadContract");
    expect(doc).toContain("caseProofExternalExchangeDraftPreparationContract");
    expect(doc).toContain("caseProofExternalExchangePreparedDraftPreflightContract");
    expect(doc).toContain("caseProofExternalExchangeDraftWriteReadinessContract");
    expect(doc).toContain("caseProofExternalExchangeDraftPreparationHandoffContract");
    expect(doc).toContain("caseProofExternalExchangeDraftAssemblyContract");
    expect(doc).toContain("caseProofExternalExchangeDraftServerFactsContract");
    expect(doc).toContain("caseProofExternalExchangeDraftServerFactsReadinessContract");
    expect(doc).toContain("caseProofExternalExchangeDraftServerFactSourcesContract");
    expect(doc).toContain("caseProofExternalExchangeDraftServerFactDerivationContract");
    expect(doc).toContain("caseProofExternalExchangeTerminalDraftTransitionContract");
    expect(doc).toContain("caseProofExternalExchangeTerminalDraftTransitionReadinessContract");
    expect(doc).toContain("Disabled/no-parse request-body schema runtime non-adoption guard: complete");
    expect(doc).toContain("Approved Settings display guardrails");
    expect(doc).toContain("no direct platform-module import by web");
    expect(doc).not.toContain("019_caseproof_lab_directory.sql` uncreated");
    expect(doc).not.toContain("route-free, web-client-free, and runtime-unwired");
    expect(doc).not.toContain("Web display planning.");
    expect(doc).not.toContain("No writes, UI, web client, exchange, or PHI behavior");
  });
});
