import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDoc = "docs/caseproof-external-exchange-draft-server-fact-source-derivation-plan.md";
const contractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftServerFactSourcesContract.ts";
const routePath = "sync-backend/src/routes/caseProofExternalExchange.ts";

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx", ".mjs", ".js"]): string[] {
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

describe("CaseProof external exchange draft server fact-source derivation plan", () => {
  it("documents only backend-owned metadata source families", () => {
    expect(existsSync(pathFor(planDoc))).toBe(true);
    expect(existsSync(pathFor(contractPath))).toBe(true);

    const plan = readRepoFile(planDoc);

    expect(plan).toContain("route-level metadata-only source-plan adoption");
    expect(plan).toContain("draftServerFactSources");
    expect(plan).toContain("server_routing_decision");
    expect(plan).toContain("packet_review");
    expect(plan).toContain("verified_lab_lookup");
    expect(plan).toContain("server_draft_context");
    expect(plan).toContain("decideCaseProofRouting");
    expect(plan).toContain("reviewCasePacketWithTemplate");
    expect(plan).toContain("approved read-only lab-directory store");
    expect(plan).toContain("server-generated draft context");
    expect(plan).toContain("Client-supplied routing decisions");
    expect(plan).toContain("PHI-shaped");
  });

  it("pins current output as unavailable facts and no operational behavior", () => {
    const plan = readRepoFile(planDoc);

    for (const required of [
      'status: "server_fact_sources_planned"',
      "backendOwned: true",
      "clientProvided: false",
      "current-route availability, route-consumer, runtime-lookup, write, and PHI fields false",
      "serverFactsContractCallAllowed: false",
      "routeConsumerAllowed: false",
      "preparationInputReady: false",
      "every draft persistence, dispatch, lab exchange, status-event write, lab-acceptance write",
      "The result does not include account IDs, user IDs, raw idempotency keys",
      "idempotency digests, packet IDs, routing IDs, lab-directory IDs, draft IDs"
    ]) {
      expect(plan).toContain(required);
    }
  });

  it("keeps actual source derivation and operational behavior out of scope", () => {
    const plan = readRepoFile(planDoc);

    for (const forbiddenScope of [
      "direct route source-helper calls",
      "live lookup",
      "lab onboarding",
      "draft ID generation",
      "idempotency digest generation",
      "timestamp creation",
      "pure server-facts route call",
      "pure preparation route call",
      "prepared-draft preflight route call",
      "store write call",
      "dispatch",
      "lab exchange",
      "public link",
      "attachment storage",
      "AI runtime",
      "production flag enablement",
      "POST route draft persistence",
      "PHI behavior"
    ]) {
      expect(plan).toContain(forbiddenScope);
    }
    expect(plan).toContain("draftServerFactDerivation");
    expect(plan).toContain("serverFactsInputReady: true");
  });

  it("keeps source-plan adoption limited to the external-exchange route", () => {
    const runtimeFiles = [
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/src/config.ts",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.startsWith("sync-backend/src/db/migrations/")),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/"))
    ].sort();

    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofExternalExchangeDraftServerFactSourcesContract|evaluateCaseProofExternalExchangeDraftServerFactSourcesContract/u
      )
    ).toEqual([routePath]);
    const route = readRepoFile(routePath);
    expect(route).toMatch(/evaluateCaseProofExternalExchangeDraftServerFactsContract/u);
    expect(route).toContain("createPreparedDraftIfAbsent(candidate)");
    expect(route).toContain("draftServerFactsResult?.exchangeSendContractResult ?? null");
    expect(route).toContain("draftServerFactsResult?.serverDraftContext ?? null");
  });
});
