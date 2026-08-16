import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function readRepoFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("CaseProof synthetic production-hold docs", () => {
  it("keeps the hold choice a constrained synthetic exercise without production enablement", () => {
    const contract = readRepoFile("docs/caseproof-synthetic-production-hold.md");

    expect(contract).toContain("hold_for_missing_information");
    expect(contract).toContain("continue_human_review");
    expect(contract).toContain("CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED");
    expect(contract).toContain("current published resolution marker");
    expect(contract).toContain("does not prove real-world identity");
    expect(contract).toContain("production enablement");
    expect(contract).not.toMatch(/access verified|identity verified|pilot GO/iu);
  });
});
