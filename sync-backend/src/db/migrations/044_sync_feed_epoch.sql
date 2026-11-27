-- Publish new feed epochs by inserting a row in the same transaction as the case restamp.
-- Every statement is safe to run again on an already-migrated database (CaseProof rehearsal replays all files).
CREATE TABLE IF NOT EXISTS sync_feed_epochs (
  generation BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  feed_epoch UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  reason TEXT NOT NULL CHECK (
    (generation = 1 AND reason = 'initial') OR
    (generation > 1 AND reason = 'restore_rebaseline')
  )
);

INSERT INTO sync_feed_epochs (reason)
SELECT 'initial'
WHERE NOT EXISTS (SELECT 1 FROM sync_feed_epochs);

CREATE OR REPLACE FUNCTION reject_sync_feed_epoch_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $guard$
BEGIN
  RAISE EXCEPTION 'Sync feed epochs are append-only.' USING ERRCODE = '55000';
END;
$guard$;

DROP TRIGGER IF EXISTS sync_feed_epochs_append_only ON sync_feed_epochs;
CREATE TRIGGER sync_feed_epochs_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON sync_feed_epochs
FOR EACH STATEMENT EXECUTE FUNCTION reject_sync_feed_epoch_mutation();
