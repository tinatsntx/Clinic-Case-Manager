-- Server-assigned write time for the iPhone pull feed.
-- sync.updatedAt can carry a client- or backup-supplied timestamp that is
-- older than a device's pull cursor, which hid those cases from pull.
-- Existing rows get the migration time so every device re-pulls them once;
-- already-seen sync versions are no-ops on the iPhone apply planner.
ALTER TABLE cdl_cases
  ADD COLUMN IF NOT EXISTS sync_changed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp();

CREATE INDEX IF NOT EXISTS cdl_cases_sync_changed_at_idx ON cdl_cases (sync_changed_at, stable_id);
