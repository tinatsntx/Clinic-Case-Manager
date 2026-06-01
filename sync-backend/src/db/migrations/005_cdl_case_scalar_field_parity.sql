ALTER TABLE cdl_cases
  ADD COLUMN IF NOT EXISTS digital_case boolean,
  ADD COLUMN IF NOT EXISTS delivery_mode text CHECK (delivery_mode IS NULL OR length(delivery_mode) <= 80),
  ADD COLUMN IF NOT EXISTS ship_date timestamptz,
  ADD COLUMN IF NOT EXISTS estimated_arrival_at_cdl timestamptz,
  ADD COLUMN IF NOT EXISTS next_walkover_date timestamptz;

CREATE INDEX IF NOT EXISTS cdl_cases_next_walkover_date_idx ON cdl_cases (next_walkover_date);
