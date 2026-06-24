CREATE TABLE IF NOT EXISTS cdl_cases (
  stable_id uuid PRIMARY KEY,
  contract_version integer NOT NULL DEFAULT 1,
  record_type text NOT NULL DEFAULT 'cdlCaseLog',
  case_date timestamptz NOT NULL,
  direction text NOT NULL CHECK (direction IN ('Incoming', 'Outgoing')),
  status text NOT NULL CHECK (status IN ('intake', 'at-CDL', 'completed', 'rework', 'partial-return')),
  provider_name text NOT NULL CHECK (length(provider_name) <= 160),
  patient_identifier text NOT NULL CHECK (length(patient_identifier) <= 80),
  case_type text NOT NULL CHECK (length(case_type) <= 120),
  priority text NOT NULL CHECK (priority IN ('routine', 'urgent', 'rush')),
  lab_name text NOT NULL CHECK (length(lab_name) <= 120),
  doctor_case_id text CHECK (doctor_case_id IS NULL OR length(doctor_case_id) <= 120),
  product text CHECK (product IS NULL OR length(product) <= 160),
  tooth text CHECK (tooth IS NULL OR length(tooth) <= 40),
  shade text CHECK (shade IS NULL OR length(shade) <= 40),
  requested_return_date timestamptz,
  sent_to_cdl_at timestamptz,
  received_from_cdl_at timestamptz,
  completed_at timestamptz,
  cdl_partial_return_records jsonb,
  needs_review boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  last_synced_at timestamptz,
  sync_version integer NOT NULL DEFAULT 1 CHECK (sync_version >= 1),
  base_sync_version integer CHECK (base_sync_version IS NULL OR base_sync_version >= 0),
  update_source text NOT NULL,
  source_device_id text,
  updated_by_user_id text,
  conflict_metadata jsonb,
  CONSTRAINT cdl_case_contract_version CHECK (contract_version = 1),
  CONSTRAINT cdl_case_record_type CHECK (record_type = 'cdlCaseLog')
);

CREATE INDEX IF NOT EXISTS cdl_cases_updated_at_idx ON cdl_cases (updated_at DESC);
CREATE INDEX IF NOT EXISTS cdl_cases_status_idx ON cdl_cases (status);
CREATE INDEX IF NOT EXISTS cdl_cases_provider_name_idx ON cdl_cases (provider_name);
CREATE INDEX IF NOT EXISTS cdl_cases_requested_return_date_idx ON cdl_cases (requested_return_date);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY,
  actor_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('viewer', 'operator', 'admin')),
  action text NOT NULL CHECK (action IN ('create', 'update', 'soft_delete', 'batch_create', 'batch_update')),
  record_id uuid NOT NULL,
  source_client text NOT NULL,
  timestamp timestamptz NOT NULL,
  changed_fields text[] NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS audit_events_record_id_idx ON audit_events (record_id, timestamp DESC);
