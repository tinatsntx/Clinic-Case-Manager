ALTER TABLE cdl_cases
  ADD COLUMN IF NOT EXISTS cdl_last_status_request_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS cdl_follow_up_response_summary text CHECK (
    cdl_follow_up_response_summary IS NULL OR length(cdl_follow_up_response_summary) <= 2000
  ),
  ADD COLUMN IF NOT EXISTS cdl_promised_return_date timestamptz,
  ADD COLUMN IF NOT EXISTS cdl_follow_up_after_date timestamptz,
  ADD COLUMN IF NOT EXISTS cdl_follow_up_recorded_at timestamptz;

CREATE INDEX IF NOT EXISTS cdl_cases_follow_up_after_date_idx ON cdl_cases (cdl_follow_up_after_date);
CREATE INDEX IF NOT EXISTS cdl_cases_promised_return_date_idx ON cdl_cases (cdl_promised_return_date);
