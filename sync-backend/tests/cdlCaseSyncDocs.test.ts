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

  it("documents the bounded hold on both push contracts and its server defaults", () => {
    const contract = readRepoFile("docs/web-sync/data-contract-v1.md");
    const device = readRepoFile("docs/web-sync/device-owned-records-sync-contracts.md");
    for (const text of [contract, device]) {
      expect(text).toContain('error: "bulk_archive_held"');
      expect(text).toContain("`rejected`");
    }
    for (const name of ["MAX_ITEMS", "PERCENT", "WINDOW_MINUTES"]) expect(contract).toContain("IPHONE_BULK_ARCHIVE_" + name);
  });

  it("keeps the bulk-archive restore runbook on reviewed IDs and away from legacy tombstones", () => {
    const runbook = readRepoFile("docs/web-sync/incident-bulk-archive-restore.md");
    const applyLines = runbook.split("\n").filter((line) => line.includes("--apply"));
    expect(applyLines.length).toBeGreaterThan(0);
    for (const line of applyLines) expect(line).toContain("--ids-file");
    expect(runbook).toContain("Every apply requires an explicit reviewed IDs file.");
    expect(runbook).toContain("`legacy_no_version_evidence`");
    expect(runbook).toContain("These cases require manual handling.");
    expect(runbook).toContain("Supplying a reviewed ID cannot make a legacy tombstone eligible for this CLI.");
    expect(runbook).toContain("Exit 1 means at least one skip, timeout, conflict, or execution failure.");
  });

  it("documents the v3 xid feed and bounded cursor reset", () => {
    const contract = readRepoFile("docs/web-sync/data-contract-v1.md");

    expect(contract).toContain("transaction ID (`sync_xid`, with legacy nulls treated as xid 0), then by `stableId`");
    expect(contract).toContain("The cursor stays at v3 because `cursorSchema` is `.strict()`");
    expect(contract).toContain("**BE-11 server validation and BE-12 restore operations are implemented. IP-02 client recovery is specified here.**");
    expect(contract).toContain("Successful pull and push responses add an opaque string field `feedEpoch`");
    expect(contract).toContain("Clients decode it as optional because older servers omit it.");
    expect(contract).toContain("The epoch belongs in the response body.");
    expect(contract).toContain("IP-02 must remove that advance and save a cursor only after a verified, safely applied untargeted pull.");
    expect(contract).toContain("On first seeing an epoch with a saved cursor and no stored epoch, the phone treats it as an epoch change and does a full pull.");
    expect(contract).toContain("It marks the epoch confirmed only after all pages for that epoch are safely applied.");
    expect(contract).toContain("Before building any push, including Use iPhone Version, IP-02 pulls from the target backend and checks its epoch.");
    expect(contract).toContain("a mismatched `baseFeedEpoch` or a missing `baseFeedEpoch` after a restore rebaseline returns HTTP 410 `cursor_reset` with the current `feedEpoch` before applying any push items.");
    expect(contract).toContain("A future xid at or above the server snapshot's xmax will return HTTP 410 `cursor_reset` on pull or when validating a push's base cursor, before applying push items.");
    expect(contract).toContain("A missing epoch leaves the last known epoch intact.");
    expect(contract).toContain("Install and verify IP-02 on every connected clinic iPhone before any restore.");
    expect(contract).toContain("Pre-IP-02 builds treat this 410 as retryable and require the IP-02 upgrade to resume sync.");
    expect(contract).toContain("cdl_sync_epochless_push_rejections_total");
    expect(contract).toContain("410 `cursor_reset` or HTTP 400 `invalid_cursor` or `unknown_cursor`");
    expect(contract).toContain("one full pull without `sinceCursor`");
    expect(contract).toContain("A second reset in the same recovery attempt stops with a bounded error.");
    expect(contract).toContain("Pending items survive until reconciled");
    expect(contract).toContain("even when restored record versions are lower");
    expect(contract).toContain("Release `7ce4d0bd` accepts only v1 and returns 400 `invalid_cursor` for v3.");
    expect(contract).toContain("Rolling back to that release requires IP-02 on every clinic phone.");
    expect(contract).toContain("Install migration 048 before the first promotion");
    expect(contract).toContain("An UPDATE of the whole table therefore makes phones with earlier cursors re-pull every case and tombstone.");
  });

  it("documents the admin status contract and the restore verification order", () => {
    const contract = readRepoFile("docs/web-sync/data-contract-v1.md");
    const drill = readRepoFile("docs/web-sync/database-backup-restore-drill.md");

    expect(contract).toContain("`GET /v1/sync/cdl-cases/feed-status` requires an admin");
    expect(contract).toContain("`Cache-Control: private, no-store`");
    expect(contract).toContain("Counts are capped independently at 1,000,000.");
    const restoreSection = drill.split("### Case Sync After Restore")[1].split("\n## ")[0];
    const steps = restoreSection.split(/\r?\n/u).filter(line => /^[1-9]\. /u.test(line));
    expect(steps).toEqual([
      expect.stringContaining("Pause writes"),
      expect.stringContaining("fresh iPhone `.ccmbackup` on every phone"),
      expect.stringContaining("`pg_dump`"),
      expect.stringContaining("fresh isolated database"),
      expect.stringContaining("source fingerprints"),
      expect.stringContaining("node dist/admin/rebaselineSyncFeedAfterRestore.js --confirm-writes-paused"),
      expect.stringContaining("GET /v1/sync/cdl-cases/feed-status"),
      expect.stringContaining("`cdl_sync_epochless_push_rejections_total`"),
      expect.stringContaining("Reopen only after every check passes")
    ]);
    expect(drill).toContain("`cdl_sync_feed_future_rows`");
  });

  it("documents shipped audit and case paging with legacy row compatibility", () => {
    const contract = readRepoFile("docs/web-sync/data-contract-v1.md");

    expect(contract).toContain("**Audit paging is implemented (BE-21). Case-list and archived-case paging are implemented (BE-22).**");
    expect(contract).toContain("`limit` and an opaque `cursor` query parameter");
    expect(contract).toContain("Responses keep `data` and add `nextCursor`, a string when another page exists and `null` at the end.");
    expect(contract).toContain("A malformed cursor or a cursor for a different endpoint, case, filter, or authorization scope returns 400.");
    expect(contract).toContain("Apply authorization and archive filters before selecting a page.");
    for (const row of [
      "| `GET /v1/audit/cdl-cases/:id` | Opt in with `limit` or `cursor`. Default and maximum page size 500. Without either parameter, preserve the full existing history response. | `timestamp DESC, id DESC` |",
      "| `GET /v1/audit/cdl-cases` | Default 50, range 1–100 as today. Add `cursor` to continue the conflict list. | `timestamp DESC, id DESC` |",
      "| `GET /v1/cdl-cases` | Opt in with `limit` or `cursor`. Default 50, range 1–100. Without either parameter, preserve the full active case list. | `COALESCE(sync_xid, '0'::xid8) DESC, stable_id DESC` |",
      "| `GET /v1/archived-cdl-cases` | Admin only. Always paged, default 50, range 1–100. Return archived cases only. | `deleted_at DESC, stable_id DESC` |"
    ]) {
      expect(contract.split(/\r?\n/u)).toContain(row);
    }
    expect(contract).toContain('`GET /v1/archived-cdl-cases/:id` is admin-only and returns HTTP 404 with `{ "error": "archived_case_not_found" }` for an unknown or active case.');
    expect(contract).toContain("A write can move an unseen case ahead of the cursor");
    expect(contract).toContain("A database restore rebaseline restamps the xids and invalidates active-list cursors.");
    expect(contract).toContain("HTTP 400 `paging_cursor_expired`");
    expect(contract).toContain("Use a separate snapshot or aggregate endpoint for complete exports and counts.");
    expect(contract).toContain('returns HTTP 404 with `{ "error": "not_found" }` on both `/v1/archived-cdl-cases` paths.');
    expect(contract).toContain("Only that status and code trigger the existing authorized legacy archived-case read path, including on a direct detail request.");
    const plan = readRepoFile("docs/lanes/stage2-plan-2026-11-27.md");
    expect(plan).toContain("Add admin-only `GET /v1/archived-cdl-cases` and `GET /v1/archived-cdl-cases/:id`.");
    expect(plan).toContain("((COALESCE(sync_xid, '0'::xid8)) DESC, stable_id DESC) WHERE deleted_at IS NULL");
    expect(contract).toContain("reject the paging parameters with HTTP 400 `validation_failed`");
    expect(contract).toContain("For conflict audit, keep the supported `limit` and omit `cursor`.");
  });

  it("documents the restore sync gate and dedicated read-only ledger check", () => {
    const drill = readRepoFile("docs/web-sync/database-backup-restore-drill.md");

    expect(drill).toContain("### Case Sync After Restore");
    expect(drill).toContain("every connected phone is running a build with IP-02 and IP-09");
    expect(drill).toContain("A missing backup or unverified build blocks the restore.");
    expect(drill).toContain("an increment of one in `cdl_sync_epochless_push_rejections_total`");
    expect(drill).toContain("a stale-epoch push returns 410 `cursor_reset` before applying items");
    expect(drill).toContain("Reconfirm IP-02 and IP-09 on every connected phone before reopening");
    expect(drill).toContain("a safe full pull before incremental sync or queued changes resume");
    expect(drill).toContain("### Read-Only Migration Ledger Check");
    expect(drill).toContain("[TINA YES: prod DB read]");
    expect(drill).toContain("npm run migrate:verify");
    expect(drill).toContain("skips the project `.env`");
    expect(drill).toContain("Use a dedicated read-only role with `default_transaction_read_only=on`, SELECT-only grants");
    expect(drill).toContain("Compare `target=sha256:…` with the approved endpoint's fingerprint");
    expect(drill).toContain("`matched=42 pending=1`");
    expect(drill).toContain("`missing_from_release`");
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
