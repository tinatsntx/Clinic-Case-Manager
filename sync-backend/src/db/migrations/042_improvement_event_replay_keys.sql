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
-- SHARE only, so ingest is not blocked. A keyless row inserted after this migration gets its key
-- only when a 042-aware server's retention deletes it (postgresImprovementStore prune statements).
--
-- ROLLING DEPLOYS. The check below cannot see what a pre-042 server does after its snapshot. On a
-- database with prior collection, an old instance can accept an event just inside its 90-day window
-- after the backfill, then prune that raw row with its own DELETE, which saves no key; a retry
-- through the new server would then add to the retained aggregate again. So for a database with prior
-- collection: drain legacy ingest and maintenance (IMPROVEMENT_SYSTEM_ENABLED=false on, or stop,
-- every pre-042 instance) BEFORE running 042, and keep them stopped until every writer uses replay
-- keys (docs/bounded-continuous-improvement.md, "Rolling deploys"). The flag-off, empty-table first
-- switch-on avoids this race: no legacy writer runs and there is no raw row to prune.
--
-- CUTOVER GUARD (refuse, not a new aggregate generation). The backfill can recover a key only for an
-- event whose raw row still exists. If a raw row was pruned BEFORE this migration while the daily
-- aggregate it was counted into is still retained, no key can be recovered for it, and a late retry
-- would add its count to that aggregate a second time. So the backfill and a coverage check run as
-- ONE statement (one snapshot): for every still-retained aggregate row (expires_on > CURRENT_DATE;
-- an expired one can never be written again), the summed event_count of the raw rows with the same
-- account, occurred day and dimensions must be at least the aggregate's count. Any uncovered row
-- makes the migration RAISE (non-identifying message: a row count only), which rolls the whole
-- migration back, so no table, key, or ledger row is left behind.
--   * First switch-on (production has never run with IMPROVEMENT_SYSTEM_ENABLED=true): both tables
--     are empty, the check passes trivially, and the backfill inserts nothing.
--   * A database with prior collection whose raw rows are all retained: passes; every key is backfilled.
--   * A database with prior collection and already-pruned raw rows: refused. An operator decides how
--     to retire those aggregate rows (docs/bounded-continuous-improvement.md, "Migration 042 cutover"),
--     then reruns the migration. A separately identified aggregate generation was not chosen: it would
--     add a generation dimension to every aggregate read and write for a case production cannot reach.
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

DO $replay_key_cutover$
DECLARE
  uncovered_aggregate_rows bigint;
BEGIN
  WITH backfill AS (
    INSERT INTO improvement_event_replay_keys (
      account_id, account_kind, synthetic, event_id, event_fingerprint, raw_expires_at, aggregate_expires_on
    )
    SELECT account_id, account_kind, synthetic, event_id, event_fingerprint, expires_at,
           (occurred_at::date + INTERVAL '13 months')::date
    FROM improvement_events
    ON CONFLICT (account_id, event_id) DO NOTHING
    RETURNING event_id
  ), raw_coverage AS (
    SELECT account_id, occurred_at::date AS aggregate_day, app_surface, workflow, stage, event_type,
           role_class, outcome_code, error_code, SUM(event_count) AS raw_event_count
    FROM improvement_events
    GROUP BY account_id, occurred_at::date, app_surface, workflow, stage, event_type,
             role_class, outcome_code, error_code
  )
  SELECT COUNT(*) INTO uncovered_aggregate_rows
  FROM improvement_daily_aggregates aggregate
  LEFT JOIN raw_coverage raw
    ON raw.account_id = aggregate.account_id
   AND raw.aggregate_day = aggregate.aggregate_day
   AND raw.app_surface = aggregate.app_surface
   AND raw.workflow = aggregate.workflow
   AND raw.stage = aggregate.stage
   AND raw.event_type = aggregate.event_type
   AND raw.role_class = aggregate.role_class
   AND raw.outcome_code = aggregate.outcome_code
   AND raw.error_code = aggregate.error_code
  WHERE aggregate.expires_on > CURRENT_DATE
    AND aggregate.event_count > COALESCE(raw.raw_event_count, 0);

  IF uncovered_aggregate_rows > 0 THEN
    RAISE EXCEPTION 'migration 042 refused: % retained improvement daily aggregate row(s) count events whose raw rows were already pruned, so their replay keys cannot be recovered', uncovered_aggregate_rows
      USING ERRCODE = 'check_violation',
            HINT = 'See docs/bounded-continuous-improvement.md, "Migration 042 cutover".';
  END IF;
END
$replay_key_cutover$;
