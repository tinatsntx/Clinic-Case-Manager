import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const docPath = "docs/caseproof-external-exchange-draft-server-fact-derivation-contract.md";
const contractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftServerFactDerivationContract.ts";

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

describe("CaseProof external exchange draft server fact-derivation docs", () => {
  it("documents the pure source-derivation proof with sanitized route adoption", () => {
    expect(existsSync(pathFor(docPath))).toBe(true);
    expect(existsSync(pathFor(contractPath))).toBe(true);

    const doc = readRepoFile(docPath);

    expect(doc).toContain("pure metadata-only server-owned source-derivation proof");
    expect(doc).toMatch(/after the Slice 128\s+source-planning contract/u);
    expect(doc).toContain("single route consumer");
    expect(doc).toContain("sanitized `draftServerFactDerivation`");
    expect(doc).toContain("does not call `evaluateCaseProofExternalExchangeDraftServerFactsContract`");
    expect(doc).toMatch(/does not call[\s\S]*`createPreparedDraftIfAbsent`/u);
    expect(doc).toContain("no new route, no writes, no UI");
    expect(doc).toMatch(/no POST route\s+draft persistence/u);
    expect(doc).toContain("no new route");
    expect(doc).toContain("no writes");
    expect(doc).toContain("UI");
    expect(doc).toContain("PHI behavior");
  });

  it("pins the derived source facts and the uncalled next gates", () => {
    const doc = readRepoFile(docPath);

    for (const required of [
      "routingDecision",
      "decideCaseProofRouting",
      "packetReview",
      "reviewCasePacketWithTemplate",
      "verifiedLabLookup",
      "mapCaseProofLabDirectoryRow",
      "mapLabDirectoryRowToEntry",
      "assertLabDirectoryRowTrustedIdentityRules",
      "serverDraftContext",
      "serverFactsInputReady: true",
      "serverFactsContractCallAllowed: false",
      "routeConsumerAllowed: false",
      "preparationInputReady: false",
      "purePreparationContractCallAllowed: false",
      "preparedDraftPreflightAvailable: false",
      "preparedDraftStoreCallAllowed: false"
    ]) {
      expect(doc).toContain(required);
    }
  });

  it("records fail-closed client-source-fact and idempotency boundaries", () => {
    const doc = readRepoFile(docPath);

    expect(doc).toContain("Client-supplied source facts are forbidden");
    expect(doc).toContain("raw idempotency-key echo");
    expect(doc).toContain("source account");
    expect(doc).toContain("reviewed packet");
    expect(doc).toContain("target lab-directory");
    expect(doc).toContain("linked CaseProof account");
    expect(doc).toContain("server draft context");
    expect(doc).toContain("Future route adoption must separately prove server-facts assembler adoption");
  });
});
