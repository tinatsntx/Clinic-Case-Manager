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
      "decided the D6 addendum on 2026-11-28 under Tina's delegation",
      "Any case type may have an override",
      "up to 200 entries with normalized keys of 1–80 characters",
      "normalized fallback is `unspecified`",
      "rejects keys that collide after normalization",
      "Clients compare keys after normalization",
      "both the server key and the local case type key",
      "`night guard` matches `nightguard`",
      "Lab names are unique without regard to case",
      "always offer the built-in default lab `CDL`, even when the list is empty",
      "Existing cases whose lab is outside the list stay valid",
      "up to 500 entries and one free-text pan color name per contact",
      "1–40 characters after trimming and exclude control characters",
      "Each client derives the family from the name as it does today",
      "049_clinic_settings.sql"
    ]) {
      expect(settings).toContain(statement);
    }
    expect(contract("README.md")).toContain("(clinic-settings-sync-contract.md)");
    expect(contract("README.md")).toContain("2026-11-28 D6 addendum");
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
      "decided the D6 addendum on 2026-11-28 under Tina's delegation",
      "any `updateSource` other than `\"iphone\"` returns HTTP 400",
      "for the whole batch before any items are processed",
      "`duplicate_stable_id` rejects the second and later occurrences",
      "`unknown_base_version` rejects a nonzero base for a missing row",
      "legacy iPhone push schema stays email-required",
      "Both objects are strict and reject unknown fields",
      "| `name` | Required trimmed string, 1–120 characters | Same |",
      "| `practice` | Optional, nullable trimmed string, at most 120 characters | Same |",
      "| `phone` | Optional, nullable trimmed string, at most 40 characters | Same |",
      "| `email` | Optional, nullable trimmed string, at most 200 characters and a valid email address when present and non-null | Same |",
      "Create with `PUT /v1/doctor-contacts/:id` and `If-Match: \"0\"` on a new UUID",
      "Remove with `DELETE /v1/doctor-contacts/:id` and the same version precondition",
      "writes a tombstone with `deletedAt`",
      "BE-08's audit superset adds `doctor_contact_web_create`, `doctor_contact_web_update` and `doctor_contact_web_delete`",
      "authoritative snapshot of live contacts",
      "paged at up to 200 with `nextCursor`",
      "The snapshot omits tombstones",
      "GET /v1/sync/doctor-contacts?since=<cursor>",
      "returns changes in `doctorContacts` and tombstones in `tombstones`",
      "HTTP 410 `{ \"error\": \"cursor_reset\" }`",
      "clears that cursor and starts a new snapshot",
      "After applying every snapshot page, the phone removes server-sourced contacts missing from the snapshot",
      "holds missing contacts with unsent local edits for review",
      "Phone-only contacts stay local until an admin creates them on the server"
    ]) {
      expect(records).toContain(statement);
    }
  });
});
