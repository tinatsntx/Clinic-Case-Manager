-- Account-scoped replay keys for bounded-improvement events, so a late retry can never count the
-- same event twice in improvement_daily_aggregates.
--
-- The raw improvement_events row (and its (account_id, event_id) primary key) expires 90 days after
-- receipt, but the occurred-day aggregate it was counted into lives for 13 months. Without a key that
-- outlives the raw row, a device that missed the 202 and retried after raw expiry would be accepted
-- again and add its count to the same aggregate row a second time. A replay key holds only the
-- client event UUID and the enum-only event fingerprint (no event content), and is kept while
-- EITHER the raw row's retention (raw_expires_at, same value as improvement_events.expires_at) OR the
-- occurred-day aggregate's retention (aggregate_expires_on, same expression as
-- improvement_daily_aggregates.expires_on) is still ahead, i.e. for as long as a retry could still
-- update that aggregate. Retention deletes a key only after both have passed.
--
-- Additive on both the bd83734 schema (035..038) and main's (039..041): one new table, one index, and
-- a backfill from the existing improvement_events rows (bounded by their 90-day retention). Nothing
-- existing is rewritten, deleted, or extended. The backfill reads improvement_events under ACCESS
-- SHARE only, so ingest is not blocked; rows an older server version inserts after this migration
-- are carried over when retention deletes them (postgresImprovementStore prune statements).
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE IF NOT EXISTS improvement_event_replay_keys (
  account_id uuid NOT NULL,
  account_kind text NOT NULL,
  synthetic boolean NOT NULL,
  event_id uuid NOT NULL,
  event_fingerprint char(64) NOT NULL CHECK (event_fingerprint ~ '^[0-9a-f]{64}$'),
  raw_expires_at timestamptz NOT NULL,
  aggregate_expires_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, event_id),
  CONSTRAINT improvement_event_replay_keys_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS improvement_event_replay_keys_retention_idx
  ON improvement_event_replay_keys (aggregate_expires_on, raw_expires_at);

INSERT INTO improvement_event_replay_keys (
  account_id, account_kind, synthetic, event_id, event_fingerprint, raw_expires_at, aggregate_expires_on
)
SELECT account_id, account_kind, synthetic, event_id, event_fingerprint, expires_at,
       (occurred_at::date + INTERVAL '13 months')::date
FROM improvement_events
ON CONFLICT (account_id, event_id) DO NOTHING;
