# Recovering cases after an iPhone bulk archive

Stop sync on the affected phone and identify the UTC incident window and archiving actor or device from the audit history. Run the command in the backend service environment with admin database access and its existing `DATABASE_URL`. Use the backend build that contains migration 053 and the restore command.

From a source checkout, run `npm run build` in `sync-backend` and use `node scripts/restore-bulk-archive.cjs`. The service image contains the same command in `dist/admin/restoreBulkArchive.js`. The following synthetic example selects the half-open interval from 13:52:00 UTC up to 13:54:10 UTC.

```sh
node dist/admin/restoreBulkArchive.js --from 2026-11-30T13:52:00Z --to 2026-11-30T13:54:10Z --actor synthetic-incident-actor
```

Both time bounds must include a time zone. Supply `--actor`, `--device`, or both for their intersection. The selector requires an unchanged tombstone (`updated_at = deleted_at`), a matching `iphone_sync_archive` audit inside the window, and no subsequent non-pull activity. An ambiguous same-time event also excludes the case. The legacy two-event archive can include the same actor's companion `soft_delete` before its phone audit. For that release use the authenticated actor filter. Only newer archive audits identify the phone with a `clientId:` field.

The default dry run prints only counts. Compare `eligible` with the incident audit count. After verifying the scope, repeat the command with `--apply`. For each candidate it rechecks the audit history, tombstone and original version, then uses the admin unarchive service. Each successful restore advances the case version and records one `soft_restore` by `admin-bulk-archive-restore`. A case that changed since selection counts as skipped or conflicted. Each restore briefly fences audit writes while checking that case. Lock contention times out after two seconds and counts as a conflict. Exit 0 indicates completion, 1 signals skips, conflicts or execution failure, and 2 indicates invalid invocation. After a partial run, repeat the dry run to see the remaining eligible count. Restored cases drop out of subsequent runs. Verify the counts and the phone's corrected sync behavior before resuming sync.

The rolling breaker and its environment settings are documented in the [case sync contract](data-contract-v1.md#iphone-bulk-archive-and-delete-hold).
