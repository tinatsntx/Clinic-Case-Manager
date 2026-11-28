-- ccm:no-transaction
CREATE INDEX CONCURRENTLY IF NOT EXISTS audit_events_action_timestamp_id_idx ON audit_events (action, timestamp DESC, id DESC);
