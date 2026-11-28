# Clinic Settings Sync Contract

The integration owner decided D6 and D7 on 2026-11-28 under Tina's delegation. Doctor contacts, the lab list, pan colors and turnaround rules are clinic-wide and server-owned. Admins edit on the web. Viewers and phones read. Sync connection, app lock, display preferences and diagnostics stay per device. The patient projection remains limited to displayKey, last 4 digits and risk only. See the [Stage 2 decisions](../lanes/stage2-decisions-2026-11-28.md) and [device-record contract](device-owned-records-sync-contracts.md#stage-2-authority-and-pull).

BE-05 adds storage in migration `049_clinic_settings.sql`. BE-06 adds the routes behind `CLINIC_SETTINGS_SYNC_ENABLED=false`. While the flag is off, these routes return 404.

## Reads and writes

- `GET /v1/settings/clinic` is available to any signed-in role and returns `{ sections: [...] }` with all three section entries. `GET /v1/settings/clinic/:section` returns one entry and its strong `ETag` (for example, `"0"`).
- Each entry contains `section`, `value`, integer `version`, `updatedAt` (UTC ISO timestamp or null) and `updatedBy` (authenticated actor ID or null). A missing row returns defaults at version 0 with both update fields null.
- `PUT /v1/settings/clinic/:section` requires an admin, `If-Match` with a quoted current version, and a strict `{ value }` body. The write replaces the section, increments its version and returns the saved entry and its new `ETag`. Use `If-Match: "0"` for a first write. A missing precondition returns 428 and an invalid one returns 400.
- A stale version returns 409 `sync_conflict`. The client keeps the attempted edit and may fetch the latest section before retrying. A conflict changes neither the stored row nor audit history.
- With writes paused, PUT returns 503 `writes_paused`. Reads remain available. A successful PUT commits the setting and its `clinic_settings_update` audit event together. Audit contains the section's stable identifier, actor, timestamp, source and the field name `value`.

## Sections

| Section | Value | Version 0 default |
|---|---|---|
| `turnaround_rules` | `{ defaultWorkdays, caseTypeOverrides }`. Each workday value is an integer in 1–90. There are no per-lab turnaround rules in Stage 2. | `{ "defaultWorkdays": 11, "caseTypeOverrides": {} }` |
| `labs` | An ordered array of up to 100 lab names. Each name is trimmed, 1–120 characters and excludes control characters. | `[]` |
| `pan_colors` | An object keyed by doctor contact UUID, with one built-in iPhone color family per contact. The server returns lowercase IDs and rejects duplicate IDs that differ only by case. | `{}` |

The allowed `caseTypeOverrides` keys are the normalized turnaround categories `bridge`, `crown`, `denture`, `denture rpd combo`, `flipper`, `implant`, `model`, `night guard`, `retainer` and `rpd`. The default applies to case types without an override. BE-06 and WEB-08 align the existing backend reporting and web caps from 60 to 90 workdays. IP-06 uses the 90-workday cap.

The iPhone currently stores one pan-color name per normalized doctor name in `LabDoctorPanColorMapping`. Its picker offers ten built-in families and can display locally configured aliases. The shared setting carries the built-in family values from `LabCasePanColorFamily`: `Metal`, `Red`, `Orange`, `Yellow`, `Green`, `Blue`, `Purple`, `Pink`, `Black` and `White`. The doctor contact ID keeps the assignment stable across name changes. Multiple contacts may share a color. Omit a contact from the map to clear its assignment. Free text is limited to lab names.

IP-06 pulls clinic settings and server-authoritative contacts. The contact feed adds incremental reads and tombstones in BE-10. Older builds' doctor-contact pushes are version-checked when enabled, and device-record push stays off until IP-08.
