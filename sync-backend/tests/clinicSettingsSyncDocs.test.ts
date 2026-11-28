import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function contract(name: string): string {
  return readFileSync(resolve(process.cwd(), "../docs/web-sync", name), "utf8");
}

describe("Stage 2 clinic settings and device-record contracts", () => {
  it("pins server ownership, settings preconditions and the 90-day cap", () => {
    const settings = contract("clinic-settings-sync-contract.md");
    for (const statement of [
      "The integration owner decided D6 and D7 on 2026-11-28 under Tina's delegation",
      "Admins edit on the web. Viewers and phones read.",
      "Sync connection, app lock, display preferences and diagnostics stay per device",
      "GET /v1/settings/clinic",
      "any signed-in role",
      "PUT /v1/settings/clinic/:section",
      "requires an admin",
      "If-Match",
      "409 `sync_conflict`",
      "defaults at version 0",
      "503 `writes_paused`",
      "integer in 1–90",
      "no per-lab turnaround rules in Stage 2",
      "BE-06 and WEB-08 align",
      "`turnaround_rules`",
      "`labs`",
      "`pan_colors`",
      "keyed by doctor contact UUID",
      "returns lowercase IDs and rejects duplicate IDs that differ only by case",
      "from `LabCasePanColorFamily`",
      "049_clinic_settings.sql"
    ]) {
      expect(settings).toContain(statement);
    }
    expect(contract("README.md")).toContain("(clinic-settings-sync-contract.md)");
  });

  it("pins the compatible push, redacted results and authoritative doctor pull", () => {
    const records = contract("device-owned-records-sync-contracts.md");
    for (const statement of [
      "the patient projection is limited to displayKey, last 4 digits and risk only",
      "`.strict()` v1 batch and item schemas",
      "No new request fields are accepted",
      "`baseSyncVersion` is the compare-and-set base",
      "ignores client `syncVersion`, `updatedByUserId` and `deletedAt`",
      "records the authenticated actor",
      "legacy base 0 against an existing row",
      "content at the current base returns `unchanged`",
      "{upserted, accepted[], conflicts[], rejected[]}",
      "presence of the `accepted` key",
      "Device-record push stays off until IP-08",
      "Audit events carry metadata only",
      "field names only",
      "Doctor contacts are clinic-wide and server-authoritative",
      "GET /v1/sync/doctor-contacts?since=<cursor>",
      "adds `tombstones` and `nextCursor`",
      "PUT /v1/doctor-contacts/:id"
    ]) {
      expect(records).toContain(statement);
    }
  });
});
