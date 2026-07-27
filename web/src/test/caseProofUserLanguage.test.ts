import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const userSurfaceFiles = [
  "src/pages/caseproof/CaseProofModulePage.tsx",
  "src/pages/caseproof/CaseProofHomePage.tsx",
  "src/pages/caseproof/CaseProofModuleNavigation.tsx",
  "src/pages/caseproof/CaseProofReferencePage.tsx",
  "src/pages/caseproof/CaseProofStateCard.tsx",
  "src/pages/caseproof/CaseProofTrialHome.tsx",
  "src/pages/caseproof/CaseProofTrialWorkbench.tsx",
  "src/pages/DashboardPage.tsx",
  "src/components/Shell.tsx",
  "src/pages/LoginPage.tsx"
];

function visibleStringCandidates(source: string): string {
  const quoted = Array.from(
    source.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\r\n])*)\1/gu),
    (match) => match[2]
  );
  const jsxText = Array.from(source.matchAll(/>([^<{]+)</gu), (match) => match[1]);
  return [...quoted, ...jsxText].join("\n");
}

describe("CaseProof user language", () => {
  it("keeps implementation terminology out of user-visible CaseProof strings", () => {
    const candidates = userSurfaceFiles
      .map((path) => visibleStringCandidates(readFileSync(resolve(process.cwd(), path), "utf8")))
      .join("\n");

    expect(candidates).not.toMatch(
      /\bfail closed\b|\bruntime posture\b|\bactor-scoped\b|\bworkspace lifecycle\b|\blifecycle\b|\bdefault-closed\b|\bsynthetic case-summary route\b/iu
    );
  });
});
