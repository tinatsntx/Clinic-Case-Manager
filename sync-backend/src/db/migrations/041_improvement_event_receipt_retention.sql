-- Bounded-improvement event retention is anchored on server receipt instead of the client's
-- occurredAt. New rows store expires_at = GREATEST(occurred_at, received_at) + 90 days, so a
-- behavior-only event that waited in a device outbox is kept (and analyzed) for 90 days after it
-- reaches the server instead of arriving already expired. Rows written under 035
-- (expires_at = occurred_at + 90 days) stay valid and keep their original expiry: nothing is
-- rewritten, deleted, or extended here.
--
-- Additive on both the bd83734 schema (035..038) and main's (039/040 present): it touches only the
-- improvement_events_expiry CHECK constraint from 035. Lock impact: DROP + ADD CONSTRAINT take an
-- ACCESS EXCLUSIVE lock on improvement_events for the transaction, and ADD CONSTRAINT ... CHECK
-- validates with one sequential scan (milliseconds for the small, 90-day-bounded table; no rewrite,
-- no index build). lock_timeout makes the migration fail fast instead of queueing behind ingest.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE improvement_events DROP CONSTRAINT IF EXISTS improvement_events_expiry;

ALTER TABLE improvement_events ADD CONSTRAINT improvement_events_expiry CHECK (
  expires_at = occurred_at + INTERVAL '90 days'
  OR expires_at = GREATEST(occurred_at, received_at) + INTERVAL '90 days'
);
