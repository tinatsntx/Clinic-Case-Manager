CREATE TABLE IF NOT EXISTS doctor_contacts (
  stable_id uuid PRIMARY KEY,
  contract_version integer NOT NULL DEFAULT 1,
  record_type text NOT NULL DEFAULT 'doctorContact',
  email_to text NOT NULL CHECK (length(email_to) <= 200),
  email_cc text CHECK (email_cc IS NULL OR length(email_cc) <= 200),
  send_daily_report boolean NOT NULL,
  preferred_timezone text CHECK (preferred_timezone IS NULL OR length(preferred_timezone) <= 80),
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
  CONSTRAINT doctor_contact_contract_version CHECK (contract_version = 1),
  CONSTRAINT doctor_contact_record_type CHECK (record_type = 'doctorContact')
);

CREATE INDEX IF NOT EXISTS doctor_contacts_updated_at_idx ON doctor_contacts (updated_at DESC, stable_id);
CREATE INDEX IF NOT EXISTS doctor_contacts_send_daily_report_idx ON doctor_contacts (send_daily_report);
CREATE INDEX IF NOT EXISTS doctor_contacts_deleted_at_idx ON doctor_contacts (deleted_at) WHERE deleted_at IS NULL;
