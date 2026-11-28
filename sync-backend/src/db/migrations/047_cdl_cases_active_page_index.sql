-- ccm:no-transaction
CREATE INDEX CONCURRENTLY IF NOT EXISTS cdl_cases_active_page_idx ON cdl_cases ((COALESCE(sync_xid, '0'::xid8)) DESC, stable_id DESC) WHERE deleted_at IS NULL;
