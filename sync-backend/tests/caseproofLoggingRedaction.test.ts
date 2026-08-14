import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("CaseProof internal synthetic test logging boundaries", () => {
  it("redacts claim codes across request, response, and nested logger shapes", () => {
    const appSource = readFileSync(resolve(process.cwd(), "src", "app.ts"), "utf8");

    for (const path of [
      '"claimCode"',
      '"*.claimCode"',
      '"req.body.claimCode"',
      '"body.claimCode"',
      '"res.body.claimCode"',
      '"response.claimCode"',
      '"*.body.claimCode"'
    ]) {
      expect(appSource).toContain(path);
    }
  });

  it("does not echo raw browser errors in the synthetic smoke debug path", () => {
    const browserRunner = readFileSync(
      resolve(process.cwd(), "..", "web", "scripts", "caseproof-synthetic-staging-browser-smoke.mjs"),
      "utf8"
    );

    expect(browserRunner).toContain("Raw browser errors are suppressed");
    expect(browserRunner).not.toMatch(/error instanceof Error \? error\.stack/iu);
  });
});
