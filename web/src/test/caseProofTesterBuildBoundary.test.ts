import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function source(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("dedicated CaseProof tester build boundary", () => {
  it("uses a separate entry without the CCM application or PWA registration", () => {
    const html = source("caseproof-tester.html");
    const entry = source("src/tester-main.tsx");
    const app = source("src/CaseProofTesterApp.tsx");

    expect(html).toContain("/src/tester-main.tsx");
    expect(html).not.toContain("/src/main.tsx");
    expect(html).not.toContain("manifest.webmanifest");
    expect(entry).toContain('import CaseProofTesterApp from "./CaseProofTesterApp"');
    expect(entry).not.toMatch(/\.\/App|registerPWA|serviceWorker/iu);
    expect(app).not.toMatch(/\.\/App|\.\/api\/client|Dashboard|Patients|Imports|Improvement/iu);
  });

  it("keeps the tester network client on the fixture-only route allowlist", () => {
    const client = source("src/api/caseProofTesterClient.ts");
    for (const route of [
      "/v1/me",
      "/v1/internal/caseproof/synthetic-vision/readiness",
      "/v1/internal/caseproof/synthetic-vision/fixtures",
      "/v1/internal/caseproof/synthetic-vision/reviews"
    ]) expect(client).toContain(route);
    expect(client).not.toMatch(/\/v1\/(?:cdl-cases|sync|imports|improvement|exports|reports)|account-scopes|lab-directory/iu);
    expect(client).toContain("requirements: review.requirements");
    expect(client).not.toContain("return source as unknown as SyntheticVisionReview");
  });

  it("keeps the admitted vision surface compatible with strict style CSP", () => {
    const demo = source("src/pages/caseproof/CaseProofSyntheticVisionDemo.tsx");
    expect(demo).not.toMatch(/style=|\.style\./u);
    expect(demo).toContain("<svg className={className}");
  });
});
