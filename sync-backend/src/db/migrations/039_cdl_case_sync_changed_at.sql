-- Draft migration: existing rows stay NULL (replayed as xid 0), no table rewrite.
-- The later default applies only to new rows. Store updates/upserts also stamp it.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE cdl_cases ADD COLUMN IF NOT EXISTS sync_xid xid8;
ALTER TABLE cdl_cases ALTER COLUMN sync_xid SET DEFAULT pg_current_xact_id();

-- Transactional runner cannot use CONCURRENTLY. See migration-size/lock plan
-- in docs/case-sync-late-commit-validation.md before any production execution.
CREATE INDEX IF NOT EXISTS cdl_cases_sync_xid_idx ON cdl_cases (sync_xid, stable_id);
