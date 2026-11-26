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

  it("documents the archive role matrix, generic-write rule, unarchive endpoint, and transition audit", () => {
    const contract = readRepoFile("docs/web-sync/data-contract-v1.md");

    expect(contract).toContain("### Archive And Unarchive Authorization");
    expect(contract).toContain("| Web archive | `DELETE /v1/cdl-cases/:id` | `admin` |");
    expect(contract).toContain("| iPhone archive | `POST /v1/sync/cdl-cases/push` with `operation: \"archive\"` | `operator`, `admin` |");
    expect(contract).toContain("| Unarchive | `POST /v1/cdl-cases/:id/unarchive` | `admin` |");
    expect(contract).toContain("Generic writes cannot change archive state.");
    expect(contract).toContain("`changedFields`: `[\"deletedAt\"]`");
    for (const action of ["soft_delete", "iphone_sync_archive", "soft_restore"]) {
      expect(contract).toContain(`\`${action}\``);
    }
    expect(contract).toContain("a failed audit write rolls back the case change, and a failed version check writes no audit row");
    expect(contract).toContain("Retrying a transition that already applied writes no further history entries.");
    expect(contract).toContain("including one that overlaps the request that archived the case");
    expect(contract).toContain("records no `iphone_sync_conflict` entry");
    expect(contract).toContain("any non-negative integer that differs from the server `syncVersion`, however large");
  });
});
