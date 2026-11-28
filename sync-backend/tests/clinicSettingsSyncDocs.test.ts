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
      "Only `GET /v1/settings/clinic/:section` returns a strong `ETag`",
      "428 `precondition_required`",
      "400 `invalid_if_match`",
      "400 `invalid_body` with a `fields` array of safe field paths",
      "409 `sync_conflict` with `currentVersion`",
      "defaults at version 0",
      "503 `writes_paused`",
      "integer in 1–90",
      "no per-lab turnaround rules in Stage 2",
      "BE-06 and WEB-08 apply the comparison rule and align the existing backend reporting and web caps from 60 to 90 workdays",
      "`turnaround_rules`",
      "`labs`",
      "`pan_colors`",
      "keyed by doctor contact UUID",
      "returns lowercase IDs and rejects duplicate IDs that differ only by case",
      "decided the D6 addendum on 2026-11-28 under Tina's delegation",
      "Any case type may have an override",
      "up to 200 entries with normalized keys of 1–80 characters",
      "normalized fallback is `unspecified`",
      "collapse runs of characters outside ASCII `a-z` and `0-9`",
      "Other keys that normalize to `unspecified` are rejected",
      "All clients use the server-normalized key with spaces removed as the comparison key.",
      "For accepted ASCII keys, the iPhone's separator-stripped key equals it",
      "rejects keys that collide under the comparison rule",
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
    const overview = contract("README.md");
    expect(overview).toContain("(clinic-settings-sync-contract.md)");
    expect(overview).toContain("2026-11-28 D6 addendum");
    expect(overview).toContain("`GET /v1/doctor-contacts` for authoritative doctor contacts and keeps `GET /v1/sync/doctor-contacts` for legacy envelope readers");
  });

  it("pins the compatible push and redacted results", () => {
    const records = contract("device-owned-records-sync-contracts.md");
    for (const statement of [
      "the patient projection is limited to displayKey, last 4 digits and risk only",
      "`.strict()` v1 batch and item schemas",
      "still accepts batches that omit `pushContract`",
      "`baseSyncVersion` is the compare-and-set base",
      "ignores client `syncVersion`, `updatedByUserId` and `deletedAt`",
      "records the authenticated actor",
      "legacy base 0 against an existing row",
      "content at the current base returns `unchanged`",
      "{upserted, accepted[], conflicts[], rejected[]}",
      '`"pushContract": "version-checked-v1"`',
      "for that record type in the same sync run before pushing that type",
      "Older servers never send this field and may upsert unconditionally.",
      "must retain queued edits and must not push that type.",
      'Clients MUST send `"pushContract": "version-checked-v1"` at the top level of every patient, task-item and operational-asset push.',
      'rejects a batch carrying the field with HTTP 400 `{ "error": "invalid_body" }` before any write.',
      "the strict batch schemas in rollback release `7ce4d0bd` reject the field as unknown.",
      "If a marked push returns HTTP 400, do not retry it. Retain queued edits and re-read the list for the marker",
      "the legacy doctor-contact request schema stays strict with no marker field.",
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
      "following the CDL push precedent in `cdlCaseSyncService.ts`",
      "clearing the record's stored base and doing a full pull",
      "Re-push at base 0 only if the server still has no row and there is nothing to review. Otherwise hold the record for review."
    ]) {
      expect(records).toContain(statement);
    }
  });

  it("pins patient and task-item web edit 404 responses", () => {
    const records = contract("device-owned-records-sync-contracts.md");
    const routes = '`/v1/sync/patients/:stableId` or `/v1/sync/task-items/:stableId`';
    expect(records).toContain(`| ${routes} | PUT or DELETE | The route's sync flag is off | 404 | \`{ "error": "not_found" }\` |`);
    expect(records).toContain(`| ${routes} | PUT or DELETE | The route's sync flag is on and the target row is absent or soft-deleted | 404 | \`{ "error": "record_deleted" }\` |`);
    expect(records).toContain(`| ${routes} | PUT | The route's sync flag is on and the path ID differs from the envelope's stable ID | 404 | \`{ "error": "not_found" }\` |`);
  });

  it("pins the legacy path, authoritative fields and admin write preconditions", () => {
    const records = contract("device-owned-records-sync-contracts.md");
    for (const statement of [
      "Integration-owner decisions (2026-11-28, BE-04 round-2 review)",
      "`GET /v1/sync/doctor-contacts` keeps returning legacy envelopes",
      "The authoritative Stage 2 feed is `GET /v1/doctor-contacts`, available to any signed-in role",
      "legacy iPhone push schema stays email-required",
      "legacy read envelope with `emailTo: \"\"`",
      "Both objects are strict and reject unknown fields",
      "| `name` | Required trimmed string, 1–160 characters | Same |",
      "| `practice` | Optional, nullable trimmed string, at most 120 characters | Same |",
      "| `phone` | Optional, nullable trimmed string, at most 40 characters | Same |",
      "| `email` | Optional, nullable trimmed string, at most 200 characters and valid under the legacy email format when present and non-null | Same |",
      "On admin create, `emailCc` is empty, `sendDailyReport` is `true` (the iPhone's local default) and `preferredTimezone` is absent.",
      "| `emailCc` | Optional list of trimmed email addresses, each 1–200 characters and valid under the legacy email format | Server-preserved |",
      "| `sendDailyReport` | Optional boolean | Server-preserved |",
      "| `preferredTimezone` | Optional trimmed IANA time zone identifier, 1–80 characters, with the legacy slash-delimited format | Server-preserved |",
      "Both `PUT /v1/doctor-contacts/:id` and `DELETE /v1/doctor-contacts/:id` require an admin",
      '| PUT or DELETE | Missing `If-Match` | 428 | `{ "error": "precondition_required" }` |',
      "| PUT or DELETE | Malformed `If-Match` | 400 |",
      '| PUT | `If-Match: "0"` on a new ID | 201 | Item and version ETag | `doctor_contact_web_create` |',
      '| PUT or DELETE | `If-Match: "0"` on an existing live ID | 409 | `{ "error": "version_conflict", "currentVersion": <version>, "deleted": false }` |',
      '| PUT or DELETE | `If-Match: "0"` on a tombstone | 409 | `{ "error": "version_conflict", "currentVersion": <version>, "deleted": true }` |',
      '| PUT or DELETE | Stale version | 409 | `{ "error": "version_conflict", "currentVersion": <version>, "deleted": <boolean> }` |',
      '| PUT or DELETE | Nonzero `If-Match` on an unknown ID | 404 | `{ "error": "not_found" }` |',
      "| PUT | Matching live version | 200 | Updated item and version ETag | `doctor_contact_web_update` |",
      "| PUT | Matching tombstone version | 200 | Restored item and new version ETag | `doctor_contact_web_update` |",
      "| DELETE | Matching live version | 200 | New tombstone with `deletedAt` | `doctor_contact_web_delete` |",
      "| DELETE | Matching tombstone version | 200 | Existing tombstone (idempotent) |",
      '| PUT or DELETE | Writes paused | 503 | `{ "error": "writes_paused" }` |',
      "| PUT or DELETE | Non-admin signed-in role | 403 |",
      "BE-08's audit superset adds `doctor_contact_web_create`, `doctor_contact_web_update` and `doctor_contact_web_delete`",
      "Restoring a deleted contact counts as an update"
    ]) {
      expect(records).toContain(statement);
    }
  });

  it("pins authoritative paging and iPhone reconciliation", () => {
    const records = contract("device-owned-records-sync-contracts.md");
    for (const statement of [
      "authoritative snapshot of live contacts",
      "every snapshot continuation cursor carries the same mark",
      "GET /v1/doctor-contacts?since=<checkpoint>",
      "Both modes return `{ doctorContacts, tombstones, hasMore, nextCursor }`",
      "Pages contain up to 200 entries total in stable order by contact ID",
      "The `tombstones` array is always present and is empty in snapshots",
      "While `hasMore` is true, pass `nextCursor` as `cursor` to continue the same snapshot or delta",
      "When `hasMore` is false, save `nextCursor` as the checkpoint for the next `since` read after applying the feed",
      "The final snapshot checkpoint is the high-water mark captured on the first page",
      "the final delta checkpoint is the upper mark captured on the first delta page",
      "Changes made while either is paging are returned on the next delta read, at their latest state.",
      "Convergence, not a frozen snapshot, is the guarantee",
      "so one delta is not assumed to be enough",
      "one entry per contact, either the live item or a tombstone, never the intermediate mutations",
      "A complete snapshot is authoritative",
      "The feed carries the same `feedEpoch` as the CDL case feed",
      "it also reads `since=0` once",
      "`cursor` and `since` are mutually exclusive. Sending both returns HTTP 400.",
      "A stale or invalid `cursor` or `since` returns",
      "HTTP 410 `{ \"error\": \"cursor_reset\" }`",
      "Server-sourced means the contact appeared in any server read or was accepted by a push",
      "it removes server-sourced contacts missing from the snapshot",
      "It also applies removals from delta tombstones. In both cases, if a contact has unsent local edits, the phone retains it and holds it for review.",
      "a contact with the same name comparison key",
      "adopting the server ID",
      "retains its local pan color only if the server has no color for that ID",
      "marks the linked contact for review if other fields differ",
      "If no name matches, the contact stays local",
      "Automatic linking requires one local contact and one server contact for the key",
      "An implicit `unspecified` fallback is ineligible for name linking"
    ]) {
      expect(records).toContain(statement);
    }
  });
});
