CREATE TABLE IF NOT EXISTS patients (
  stable_id uuid PRIMARY KEY,
  contract_version integer NOT NULL DEFAULT 1,
  record_type text NOT NULL DEFAULT 'patient',
  last4 text NOT NULL CHECK (length(last4) <= 10),
  risk_level text NOT NULL CHECK (risk_level IN ('low', 'medium', 'high')),
  display_key text NOT NULL CHECK (length(display_key) <= 120),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  last_synced_at timestamptz,
  sync_version integer NOT NULL DEFAULT 1 CHECK (sync_version >= 1),
  base_sync_version integer CHECK (base_sync_version IS NULL OR base_sync_version >= 0),
  update_source text NOT NULL CHECK (update_source IN ('iphone', 'web', 'backend-import', 'admin-repair', 'backup-restore')),
  source_device_id text CHECK (source_device_id IS NULL OR length(source_device_id) <= 160),
  updated_by_user_id text CHECK (updated_by_user_id IS NULL OR length(updated_by_user_id) <= 160),
  conflict_metadata jsonb CHECK (conflict_metadata IS NULL OR jsonb_typeof(conflict_metadata) = 'object'),
  CONSTRAINT patient_contract_version CHECK (contract_version = 1),
  CONSTRAINT patient_record_type CHECK (record_type = 'patient')
);

CREATE INDEX IF NOT EXISTS patients_updated_at_idx ON patients (updated_at DESC, stable_id);
CREATE INDEX IF NOT EXISTS patients_risk_level_idx ON patients (risk_level);
CREATE INDEX IF NOT EXISTS patients_deleted_at_idx ON patients (deleted_at) WHERE deleted_at IS NULL;
