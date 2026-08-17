import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function readRepoFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("CaseProof synthetic report-back-inspection docs", () => {
  it("keeps Report-Back inspection a session-only IST exercise without a new write contract", () => {
    const contract = readRepoFile("docs/caseproof-synthetic-report-back-inspection.md");
    const internalTest = readRepoFile("docs/caseproof-internal-synthetic-test.md");

    expect(contract).toContain("Status: published");
    expect(contract).toContain("32046536981");
    expect(contract).toContain("session-only");
    expect(contract).toContain("Internal Synthetic Test");
    expect(contract).toContain("ordinary Trial path is unchanged");
    expect(contract).toContain("continue_human_review");
    expect(contract).toContain("does not prove identity");
    expect(contract).not.toMatch(/access verified|identity verified|pilot GO/iu);
    expect(internalTest).toContain("docs/caseproof-synthetic-report-back-inspection.md");
  });
});
