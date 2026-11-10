-- ccm:no-transaction
CREATE INDEX CONCURRENTLY cdl_cases_sync_feed_idx ON cdl_cases ((COALESCE(sync_xid, '0'::xid8)), stable_id);
