# Clinic Settings Sync Contract

The integration owner decided D6 and D7 on 2026-11-28 under Tina's delegation. Doctor contacts, the lab list, pan colors and turnaround rules are clinic-wide and server-owned. Admins edit on the web. Viewers and phones read. Sync connection, app lock, display preferences and diagnostics stay per device. The patient projection remains limited to displayKey, last 4 digits and risk only. See the [Stage 2 decisions](../lanes/stage2-decisions-2026-11-28.md) and [device-record contract](device-owned-records-sync-contracts.md#stage-2-authority-and-pull). The integration owner also decided the D6 addendum on 2026-11-28 under Tina's delegation, after the BE-04/BE-05 review.

BE-05 adds storage in migration `049_clinic_settings.sql`. BE-06 adds the routes behind `CLINIC_SETTINGS_SYNC_ENABLED=false`. While the flag is off, these routes return 404.

## Reads and writes

- `GET /v1/settings/clinic` is available to any signed-in role and returns `{ sections: [...] }` with all three independently versioned entries. Only `GET /v1/settings/clinic/:section` returns a strong `ETag` (for example, `"0"`).
- On a single-section GET or HEAD, an authenticated client may send `If-None-Match` with the saved validator. A matching strong or weak tag, or `*`, returns 304 with the current `ETag` and an empty body. A stale tag returns the current representation for GET. Both responses use `Cache-Control: private, no-cache` and expose `ETag` to permitted browser origins. A 304 is valid only for the requested section and client cache entry. Write preconditions still use the current strong version in `If-Match`.
- Each entry contains `section`, `value`, integer `version`, `updatedAt` (UTC ISO timestamp or null) and `updatedBy` (authenticated actor ID or null). A missing row returns defaults at version 0 with both update fields null.
- `PUT /v1/settings/clinic/:section` requires an admin, `If-Match` with a quoted current version, and a strict `{ value }` body. The write replaces the section, increments its version and returns the saved entry and its new `ETag`. Use `If-Match: "0"` for a first write. A missing precondition returns 428 `precondition_required`. A malformed precondition returns 400 `invalid_if_match`. An invalid body returns 400 `invalid_body` with a `fields` array of safe field paths. Paths for map entries stop at the map field.
- A stale version returns 409 `sync_conflict` with `currentVersion`. The client keeps the attempted edit and may fetch the latest section before retrying. A conflict changes neither the stored row nor audit history.
- With writes paused, PUT returns 503 `writes_paused`. Reads remain available. A successful PUT commits the setting and its `clinic_settings_update` audit event together. Audit contains the section's stable identifier, actor, timestamp, source and the field name `value`.

## Sections

| Section | Value | Version 0 default |
|---|---|---|
| `turnaround_rules` | `{ defaultWorkdays, caseTypeOverrides }`. Each workday value is an integer in 1–90. There are no per-lab turnaround rules in Stage 2. | `{ "defaultWorkdays": 11, "caseTypeOverrides": {} }` |
| `labs` | An ordered array of up to 100 lab names. Each name is trimmed, 1–120 characters and excludes control characters. Lab names are unique without regard to case. | `[]` |
| `pan_colors` | An object keyed by doctor contact UUID with up to 500 entries and one free-text pan color name per contact. Names are 1–40 characters after trimming and exclude control characters. The server returns lowercase IDs and rejects duplicate IDs that differ only by case. | `{}` |

### Turnaround override keys

**Integration-owner decisions (2026-11-28, BE-04 round-2 review).** Any case type may have an override. `caseTypeOverrides` accepts up to 200 entries with normalized keys of 1–80 characters. The server uses `normalizedCaseTypeKey` to lowercase keys, collapse runs of characters outside ASCII `a-z` and `0-9` to one space, and trim. The normalized fallback is `unspecified`. An override may use this key if the raw key is empty after trimming or is explicitly `unspecified` after trimming and lowercasing. Other keys that normalize to `unspecified` are rejected, including keys made up entirely of non-Latin letters or punctuation.

All clients use the server-normalized key with spaces removed as the comparison key. For accepted ASCII keys, the iPhone's separator-stripped key equals it, so `night guard` matches `nightguard`. The server stores the space-preserving normalized keys and rejects keys that collide under the comparison rule. The server also rejects the raw key `__proto__`. The default applies to case types without an override. BE-06 and WEB-08 apply the comparison rule and align the existing backend reporting and web caps from 60 to 90 workdays. IP-06 uses the 90-workday cap and applies the shared comparison rule, including for non-ASCII input.

### Labs and pan colors

Clients always offer the built-in default lab `CDL`, even when the list is empty. Existing cases whose lab is outside the list stay valid.

The iPhone currently stores one pan-color name per normalized doctor name in `LabDoctorPanColorMapping`. Its picker offers ten built-in families and can display locally configured aliases. Each client derives the family from the name as it does today. The doctor contact ID keeps the assignment stable across name changes. Multiple contacts may share a color. Omit a contact from the map to clear its assignment.

IP-06 pulls clinic settings and server-authoritative contacts. The Stage 2 contact feed at `GET /v1/doctor-contacts` uses the snapshot and delta rules in the [device-record contract](device-owned-records-sync-contracts.md#contact-feed-and-iphone-reconciliation). BE-10 delivers incremental reads and tombstones on that path. Older builds use the legacy envelope feed at `GET /v1/sync/doctor-contacts`. Their doctor-contact pushes are version-checked when enabled, and device-record push stays off until IP-08.
