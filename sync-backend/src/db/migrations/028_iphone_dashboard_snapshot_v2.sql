ALTER TABLE iphone_dashboard_snapshots
  ADD COLUMN IF NOT EXISTS overdue_details jsonb;

ALTER TABLE iphone_dashboard_snapshots
  DROP CONSTRAINT IF EXISTS iphone_dashboard_snapshots_schema_version_check;

ALTER TABLE iphone_dashboard_snapshots
  ADD CONSTRAINT iphone_dashboard_snapshots_schema_version_check
  CHECK (schema_version IN (1, 2));

ALTER TABLE iphone_dashboard_snapshots
  DROP CONSTRAINT IF EXISTS iphone_dashboard_snapshots_overdue_details_check;

ALTER TABLE iphone_dashboard_snapshots
  ADD CONSTRAINT iphone_dashboard_snapshots_overdue_details_check
  CHECK (
    CASE
      WHEN schema_version = 1 THEN true
      WHEN schema_version = 2
        AND jsonb_typeof(overdue_details) = 'object'
        AND jsonb_typeof(overdue_details -> 'policyVersion') = 'string'
        AND overdue_details ->> 'policyVersion' = 'ios_cdl_turnaround_v1'
        AND jsonb_typeof(overdue_details -> 'timeZone') = 'string'
        AND length(btrim(overdue_details ->> 'timeZone')) BETWEEN 1 AND 120
        AND jsonb_typeof(overdue_details -> 'caseStableIds') = 'array'
        AND jsonb_typeof(counts) = 'object'
        AND jsonb_typeof(counts -> 'overdueCases') = 'number'
        AND counts ->> 'overdueCases' ~ '^[0-9]+$'
      THEN jsonb_array_length(overdue_details -> 'caseStableIds') = (counts ->> 'overdueCases')::integer
      ELSE false
    END
  );
