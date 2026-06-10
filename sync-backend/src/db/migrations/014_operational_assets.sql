CREATE TABLE IF NOT EXISTS operational_assets (
  stable_id uuid PRIMARY KEY,
  contract_version integer NOT NULL DEFAULT 1,
  record_type text NOT NULL DEFAULT 'operationalAsset',
  template_key text CHECK (template_key IS NULL OR length(template_key) <= 120),
  name text NOT NULL CHECK (length(name) <= 200),
  category_key text NOT NULL CHECK (category_key IN ('scanner', 'labEquipment', 'millingPrinting', 'imaging', 'softwareLicense', 'operationalSystem', 'other')),
  status_key text NOT NULL CHECK (status_key IN ('active', 'monitorOnly', 'inactive')),
  manufacturer text CHECK (manufacturer IS NULL OR length(manufacturer) <= 200),
  model_name text CHECK (model_name IS NULL OR length(model_name) <= 200),
  serial_number text CHECK (serial_number IS NULL OR length(serial_number) <= 120),
  asset_tag text CHECK (asset_tag IS NULL OR length(asset_tag) <= 120),
  location text CHECK (location IS NULL OR length(location) <= 200),
  system_url text CHECK (system_url IS NULL OR length(system_url) <= 500),
  vendor_name text CHECK (vendor_name IS NULL OR length(vendor_name) <= 200),
  installed_at timestamptz,
  calibration_due_at timestamptz,
  preventive_maintenance_due_at timestamptz,
  service_follow_up_at timestamptz,
  warranty_expires_at timestamptz,
  license_renews_at timestamptz,
  record_review_due_at timestamptz,
  service_ticket_reference text CHECK (service_ticket_reference IS NULL OR length(service_ticket_reference) <= 120),
  repeated_issue_count integer NOT NULL DEFAULT 0 CHECK (repeated_issue_count BETWEEN 0 AND 2147483647),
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
  CONSTRAINT operational_asset_contract_version CHECK (contract_version = 1),
  CONSTRAINT operational_asset_record_type CHECK (record_type = 'operationalAsset')
);

CREATE INDEX IF NOT EXISTS operational_assets_updated_at_idx ON operational_assets (updated_at DESC, stable_id);
CREATE INDEX IF NOT EXISTS operational_assets_category_key_idx ON operational_assets (category_key);
CREATE INDEX IF NOT EXISTS operational_assets_status_key_idx ON operational_assets (status_key);
CREATE INDEX IF NOT EXISTS operational_assets_deleted_at_idx ON operational_assets (deleted_at) WHERE deleted_at IS NULL;
