import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function readRepoFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("CaseProof synthetic setup inspection docs", () => {
  it("keeps Internal Synthetic Test Setup an inspect-then-record exercise without a new write surface", () => {
    const contract = readRepoFile("docs/caseproof-synthetic-setup-inspection.md");
    const internalTest = readRepoFile("docs/caseproof-internal-synthetic-test.md");

    expect(contract).toContain("current onboarding GET/PUT and ETag");
    expect(contract).toContain("Inspection state: in-memory");
    expect(contract).toContain("Box-only clicks");
    expect(contract).toContain("does not prove identity");
    expect(contract).toContain("without exposing `/v1/me` identity fields");
    expect(internalTest).toContain("docs/caseproof-synthetic-setup-inspection.md");
    expect(internalTest).toContain("Open demo workflow");
  });

  it("does not treat Verify tester access as a built capability", () => {
    const contract = readRepoFile("docs/caseproof-synthetic-setup-inspection.md");
    expect(contract).toContain("Verify tester access was inspected and not built");
    expect(contract).not.toMatch(/access verified|identity verified/iu);
  });
});
