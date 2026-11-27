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
    expect(contract).toContain("| iPhone archive | `POST /v1/sync/cdl-cases/push` with `operation: \"archive\"` | `admin` |");
    expect(contract).toContain("| Unarchive | `POST /v1/cdl-cases/:id/unarchive` | `admin` |");
    expect(contract).toContain("Generic writes ignore the supplied `sync.deletedAt`.");
    expect(contract).toContain("`changedFields`: `[\"deletedAt\"]`");
    for (const action of ["soft_delete", "iphone_sync_archive", "soft_restore"]) {
      expect(contract).toContain(`\`${action}\``);
    }
    expect(contract).toContain("a failed audit write rolls back the case change, and a failed version check writes no audit row");
    expect(contract).toContain("Retrying a transition that already applied writes no further history entries.");
    expect(contract).toContain("including one that overlaps the request that archived the case");
    expect(contract).toContain("records no `iphone_sync_conflict` entry");
    expect(contract).not.toContain("however large");
    expect(contract).toContain("must be a non-negative safe integer (`0` through `9007199254740991`, `Number.MAX_SAFE_INTEGER`)");
    expect(contract).toContain("any non-negative integer up to `9007199254740991` that differs from the server `syncVersion`; larger values are validation errors, not conflicts");
    expect(contract).toContain("including any value above `9007199254740991`, such as `9007199254740992`");
    expect(contract).toContain("is likewise rejected as `invalid_change`");
    expect(contract).toContain("a repeated iPhone archive from the same push client and actor");
    expect(contract).not.toContain("The iPhone retry match uses the tombstone's sync fields");
    expect(contract).toContain("The iPhone retry decision uses server-owned history, never the case's sync fields");
    expect(contract).toContain("`baseSyncVersion:<base>`, `syncVersion:<base + 1>`, and `clientId:<push clientId>`");
    expect(contract).not.toContain("ties broken by audit `id` descending");
    expect(contract).toContain("the case's history has an `iphone_sync_archive` entry by the same actor that recorded `baseSyncVersion:B`, `syncVersion:B+1`, and this push's `clientId`");
    expect(contract).toContain("The decision does not depend on the order of history entries");
    expect(contract).toContain("They are sync details, not field names, so a history display should label or omit them.");
    expect(contract).toContain("a later `batch_update`, `update`, or `soft_restore`");
    expect(contract).toContain("an `iphone_sync_archive` entry missing any of these details, such as a legacy entry written before this release");
    expect(contract).toContain("A phone whose identical archive retry spans the upgrade therefore gets a `backend_deleted` conflict");
  });

  it("documents redacted archived reads, tombstones, and admin-only iPhone archive", () => {
    const contract = readRepoFile("docs/web-sync/data-contract-v1.md");
    const comparison = readRepoFile("docs/web-sync/manual-or-bidirectional-sync.md");
    const deployment = readRepoFile("docs/web-sync/production-deployment-checklist.md");

    expect(contract).toContain("Viewers and operators receive a redacted archived marker with the same envelope shape.");
    expect(contract).toContain("`POST /v1/sync/cdl-cases/pull` sends an archived row in the existing `tombstones` array for all roles, including targeted pulls.");
    expect(contract).toContain("`GET /v1/audit/cdl-cases/:id` returns archived history to admins. For viewers and operators, the endpoint returns an empty list for an archived or unknown case.");
    expect(contract).toContain("`GET /v1/audit/cdl-cases` filters out conflicts for archived or unknown cases for viewers and operators before applying the limit.");
    expect(contract).toContain("Only admins can submit an archive that applies, and an operator's archive item returns `insufficient_role`.");
    expect(contract).not.toContain("still returns history for an archived case");

    for (const doc of [comparison, deployment]) {
      expect(doc).toContain("Only admins can push an archive. An operator's archive push returns `insufficient_role`.");
    }
  });
});
