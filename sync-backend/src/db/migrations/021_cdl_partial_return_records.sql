ALTER TABLE cdl_cases
  ADD COLUMN IF NOT EXISTS cdl_partial_return_records jsonb;

ALTER TABLE cdl_cases
  DROP CONSTRAINT IF EXISTS cdl_cases_status_check;

ALTER TABLE cdl_cases
  ADD CONSTRAINT cdl_cases_status_check
  CHECK (status IN ('intake', 'at-CDL', 'completed', 'rework', 'partial-return'));
