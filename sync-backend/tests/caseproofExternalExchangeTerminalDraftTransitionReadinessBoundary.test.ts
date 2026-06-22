import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function filesUnder(relativePath: string): string[] {
  const absolutePath = resolve(repoRoot, relativePath);
  if (!existsSync(absolutePath)) return [];
  const stat = statSync(absolutePath);
  if (stat.isFile()) return [relativePath];
  if (!stat.isDirectory()) return [];

  return readdirSync(absolutePath).flatMap((entry) => filesUnder(`${relativePath}/${entry}`));
}

describe("CaseProof terminal draft transition readiness boundary", () => {
  it("keeps terminal transition readiness route-consumed as metadata only", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");

    expect(routeSource).toContain("evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract");
    expect(routeSource).toContain("terminalTransitionReadiness");
    expect(routeSource).toContain("shouldIncludeTerminalTransitionReadiness");
    expect(routeSource).toContain("readPreparedDraftForTerminalTransition");
    expect(routeSource).toContain("getPreparedDraftById(sourceAccountId, requestedDraftId)");
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeTerminalDraftTransitionContract(");
    expect(routeSource).toContain("sanitizeTerminalTransitionResult");
    expect(routeSource).toContain("writeTerminalTransitionFromCandidate");
    expect(routeSource).toContain("transitionPreparedDraftToTerminalState(candidate)");
    expect(routeSource).not.toContain("confirmPreparedDraft");
    expect(routeSource).not.toContain("cancelPreparedDraft");
    expect(routeSource).not.toMatch(/draft_state\s*=\s*["'](?:confirmed|cancelled)["']/u);
    expect(routeSource).not.toMatch(/confirmed_at\s*=/u);
    expect(routeSource).not.toMatch(/cancelled_at\s*=/u);
  });

  it("does not add terminal transition runtime consumers outside the parser route and Postgres draft store", () => {
    const runtimeFiles = [
      "sync-backend/src/app.ts",
      "sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts",
      "sync-backend/src/services",
      "sync-backend/src/admin",
      "web/src",
      "Sources",
      "Supporting",
      "deploy",
      "scripts",
      ".github/workflows"
    ];

    const forbiddenRuntimeSource = runtimeFiles
      .flatMap(filesUnder)
      .filter(
        (relativePath) =>
          relativePath !== "sync-backend/src/routes/caseProofExternalExchange.ts" &&
          relativePath !== "sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts"
      )
      .filter((relativePath) => /\.(ts|tsx|js|mjs|cjs|swift|ya?ml)$/u.test(relativePath))
      .map(readRepoFile)
      .join("\n");

    expect(forbiddenRuntimeSource).not.toContain("confirmPreparedDraft");
    expect(forbiddenRuntimeSource).not.toContain("cancelPreparedDraft");
    expect(forbiddenRuntimeSource).not.toContain("transitionPreparedDraft");
    expect(forbiddenRuntimeSource).not.toContain(
      "evaluateCaseProofExternalExchangeTerminalDraftTransitionReadinessContract"
    );
    expect(forbiddenRuntimeSource).not.toContain("evaluateCaseProofExternalExchangeTerminalDraftTransitionContract");
    expect(forbiddenRuntimeSource).not.toMatch(/draft_state\s*=\s*["'](?:confirmed|cancelled)["']/u);
    expect(forbiddenRuntimeSource).not.toMatch(/confirmed_at\s*=/u);
    expect(forbiddenRuntimeSource).not.toMatch(/cancelled_at\s*=/u);
  });

  it("documents the readiness boundary as metadata-only with a separate terminal write proof", () => {
    const doc = readRepoFile(
      "docs/caseproof-external-exchange-terminal-draft-transition-readiness-contract.md"
    );

    expect(doc).toContain("prepared-draft read may be available only as a sanitized boolean");
    expect(doc).toContain("terminal transition evaluator may be called only for sanitized metadata");
    expect(doc).toContain("terminal transition store write may run only through the separately sanitized `terminalTransitionWrite` metadata proof");
    expect(doc).toContain("only approved terminal write is the separate `transitionPreparedDraftToTerminalState` metadata-only store path");
    expect(doc).toContain("No dispatch, lab exchange, status-event write, public link, attachment, AI, production flag enablement, or PHI behavior");
  });
});
