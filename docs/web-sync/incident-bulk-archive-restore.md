# Recovering cases after an iPhone bulk archive

Pause sync on the affected phones. Use the backend service environment with its existing `DATABASE_URL` and the build containing migration 053. The examples use the service image entry point. In a source checkout, run `npm run build` in `sync-backend` and substitute `node scripts/restore-bulk-archive.cjs` for `node dist/admin/restoreBulkArchive.js`.

## Discover

Identify the authenticated actor and the incident window from the audit history. The window applies to the current tombstone's `deleted_at`, with an inclusive start and exclusive end. Both bounds require explicit time zones. Supply `--actor`, `--device`, or both. When both are supplied, the iPhone archive audit must match both. The reported `clientId` used by `--device` can be shared by several phones on the same account. Older archives without a client tag require the actor filter for identification.

Run discovery with a new output path. It only reads the database. This example uses a synthetic actor.

```sh
node dist/admin/restoreBulkArchive.js --from 2026-11-30T13:52:00Z --to 2026-11-30T13:54:10Z --actor synthetic-incident-actor --out ids.json
```

The JSON report groups stable case UUIDs under `ids` and gives a count for each group under `counts`. It contains no case contents or actor details.

| Classification | Evidence |
|---|---|
| `version_evidence_ok` | The matching atomic iPhone audit carries the tombstone's base and resulting sync versions and client tag. Its actor and timestamp match the unchanged tombstone. No competing transition or later non-pull activity was found. |
| `legacy_no_version_evidence` | The matching iPhone audit lacks a resulting version tag. These cases require manual handling. |
| `ambiguous` | Another iPhone archive, soft delete, or soft restore exists for that case in the lookback, under any actor or client. This includes legacy companion deletes. |
| `edited_after_archive` | The tagged audit's resulting version, actor, or update time disagrees with the tombstone, or another non-pull event occurred at or after the audit timestamp. |
| `unmatched_tombstone` | The tombstone has no iPhone archive audit matching the selected identity in the audit horizon, or the tagged evidence fails the atomic archive format. |

Discovery can identify a delayed phone audit up to three minutes after deletion, including across `--to`. Only a tagged audit at the deletion timestamp can qualify. The competing-transition lookback starts at the earlier of `--from` and three minutes before that tombstone. It includes all subsequent transitions through the check, including after `--to`. An additional transition takes precedence over a matching legacy or edited classification. Other non-pull events tied with the archive timestamp also preclude restore because their order is uncertain.

## Review

`--out ids.json` writes a JSON array containing only `version_evidence_ok` IDs. Omit `--out` to inspect the report alone. Discovery requires a new filename to protect an existing reviewed list.

Compare the eligible UUIDs with the incident history. Confirm which archives were unintended. Copy the array into a private `reviewed-ids.json` and remove all unconfirmed IDs. An empty array is valid. Previously reviewed UTF-8 files with one UUID per line are also accepted. Identical actor or client IDs alone cannot distinguish sessions.

## Apply

Use the original filters and window. Every apply requires an explicit reviewed IDs file.

```sh
node dist/admin/restoreBulkArchive.js --from 2026-11-30T13:52:00Z --to 2026-11-30T13:54:10Z --actor synthetic-incident-actor --ids-file reviewed-ids.json --apply
```

Each listed ID gets its own transaction. The transaction locks the case row and fences changes to the audit table, then repeats the evidence, identity, and time-window checks. A successful restore increments the case version and records one `soft_restore` by `admin-bulk-archive-restore`. A failed check skips that ID and processing continues. Avoid holding manual SQL locks on `audit_events` while phone sync is enabled. Ordinary case and device-record edits wait for their required audit writes, so one waiting edit can delay a mixed batch's response even when its destructive items are held. The restore CLI bounds its own audit-table lock holds with three-second statement and idle-in-transaction timeouts, which roll back a stalled restore.

The apply report gives `requested`, `restored`, and `skipped` counts and a reason for every skipped ID in `skippedIds`. The `timedOut` and `conflicts` counts are subsets of `skipped`. Exit 0 means discovery completed or every listed ID passed. Exit 1 means at least one skip, timeout, conflict, or execution failure. Exit 2 means invalid arguments, an unreadable or invalid IDs file, or missing database configuration.

After a partial apply, repeat discovery and review the remaining IDs. Reapplying the same file skips already active rows as `not_tombstoned` without another version increment or restore audit. Investigate skips before resuming phone sync.

## Pre-version-tag incident on November 30, 2026

The cases affected by this incident were restored by hand. Their archive audits predate version tags. Handle any such legacy tombstones manually using the incident history. Supplying a reviewed ID cannot make a legacy tombstone eligible for this CLI.

See the [case sync contract](data-contract-v1.md#iphone-bulk-archive-and-delete-hold) for the rolling breaker and its settings.
