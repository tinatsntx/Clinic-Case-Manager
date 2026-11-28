-- ccm:no-transaction
CREATE INDEX CONCURRENTLY IF NOT EXISTS cdl_cases_archived_page_idx ON cdl_cases (deleted_at DESC, stable_id DESC) WHERE deleted_at IS NOT NULL;
