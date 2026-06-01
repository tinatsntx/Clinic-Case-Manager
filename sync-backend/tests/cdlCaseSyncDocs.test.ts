import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readRepoFile(path: string): string {
  return readFileSync(resolve(process.cwd(), "..", path), "utf8");
}

describe("bidirectional CDL sync docs", () => {
  it("documents the disabled backend foundation without claiming live iPhone sync", () => {
    const contract = readRepoFile("docs/web-sync/data-contract-v1.md");
    const comparison = readRepoFile("docs/web-sync/manual-or-bidirectional-sync.md");
    const deployment = readRepoFile("docs/web-sync/production-deployment-checklist.md");
    const readiness = readRepoFile("docs/web-sync/production-readiness-audit.md");

    for (const doc of [contract, comparison, deployment, readiness]) {
      expect(doc).toContain("IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false");
      expect(doc).toContain("POST /v1/sync/cdl-cases/pull");
      expect(doc).toContain("POST /v1/sync/cdl-cases/push");
    }

    expect(comparison).toContain("None of these means the iPhone is automatically syncing immediately after install.");
    expect(deployment).toContain("It is not live iPhone sync");
    expect(readiness).toContain("The iPhone bidirectional sync client is available but paused by default");
    expect(readiness).toContain("web/iPhone feature parity");
  });
});
