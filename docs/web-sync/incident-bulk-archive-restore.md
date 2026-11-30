# Recovering cases after an iPhone bulk archive

Pause sync on the affected phones. Use the backend service environment with admin database access, its existing `DATABASE_URL`, and the build containing migration 053. In a source checkout, build in `sync-backend` with `npm run build` and use `node scripts/restore-bulk-archive.cjs`. In the service image, use the command below.

1. Identify the authenticated actor and the UTC times of the first and last incident deletions from the audit history. The window applies to the tombstone's `deleted_at`, with an inclusive start and exclusive end. Both bounds require explicit time zones. Supply `--actor`, `--device`, or both to intersect the filters. **`--device` means the reported client ID.** Phones send the account identifier as `clientId`, so multiple phones and sessions can share it. Legacy audits support only the actor filter.
2. Run a dry run. This synthetic example covers 13:52:00 UTC up to 13:54:10 UTC.

   ```sh
   node dist/admin/restoreBulkArchive.js --from 2026-11-30T13:52:00Z --to 2026-11-30T13:54:10Z --actor synthetic-incident-actor
   ```

3. Review the stable case UUIDs in `candidateIds` against the incident history. `unmatchedIds` lists tombstones in the window without an archive audit matching the identity filters and three-minute audit horizon. `excludedIds` lists matches that failed the version, timestamp or activity checks. Investigate these IDs separately. Neither list is eligible for restore.
4. If `ambiguity` contains `separateBursts`, there is a gap of more than 30 seconds between consecutive deletion times for the identity. Run successive dry runs with a later `--from` or earlier `--to` around each gap. Compare the resulting ID sets with the incident and keep the smallest supported window. Even adjacent deletions can come from overlapping sessions. The audits have no session key, so `possibleOverlappingSessions` flags multiple case IDs sharing the selected identity, including activity by another actor using the same reported client ID. Version-tagged archive audits continue to count as evidence of the burst after a partial restore.
5. For an ambiguous selection, copy **only the confirmed UUIDs** from `candidateIds` into a private UTF-8 file, one ID per line. Leave out uncertain cases. Run the same dry run with `--ids-file reviewed-ids.txt`. Check that `eligible` equals the number reviewed and `unavailableIds` is empty. An ambiguous apply without the file, or a file containing an unavailable case, refuses the entire apply. A reviewed ID cannot override an eligibility check.
6. Repeat the reviewed command with `--apply` once the file and window agree with the incident.

   ```sh
   node dist/admin/restoreBulkArchive.js --from 2026-11-30T13:52:00Z --to 2026-11-30T13:54:10Z --actor synthetic-incident-actor --ids-file reviewed-ids.txt --apply
   ```

Selection and apply both require `updated_at = deleted_at` and matching archive evidence. Current archives require the atomic audit at the deletion timestamp with the tombstone's base and resulting sync versions. Legacy audits contain exactly `["deletedAt"]`. An atomic legacy audit can match at the tombstone timestamp. A later legacy audit can match up to three minutes after deletion, including after `--to`, with exactly one same-actor companion `soft_delete` between deletion and the archive audit. Additional non-pull case activity, even at the same timestamp, excludes the case.

Each successful admin unarchive advances the version and records one `soft_restore` by `admin-bulk-archive-restore`. Each candidate transaction locks the case row and fences inserts into `audit_events` during its eligibility check and write. Historical and audit-only writers do not take a common per-case advisory lock. The table lock covers those writers too. Three-second statement and idle-transaction timeouts bound a stalled query or idle connection. A timed-out candidate rolls back and increments `timedOut`. Processing continues with the next case.

Exit 0 indicates a completed dry run or apply. Exit 1 indicates a refused apply, unavailable IDs, skips, conflicts, timeouts or execution failure. Exit 2 indicates invalid arguments, an unreadable or invalid IDs file, or missing database configuration. After a partial restore, dry-run the original window again and review a fresh list of remaining IDs. Restored cases drop out. Verify counts and corrected phone sync behavior before resuming sync.

The [case sync contract](data-contract-v1.md#iphone-bulk-archive-and-delete-hold) documents the rolling breaker and its settings.
