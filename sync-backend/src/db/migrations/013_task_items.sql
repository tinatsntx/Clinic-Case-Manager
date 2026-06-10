CREATE TABLE IF NOT EXISTS task_items (
  stable_id uuid PRIMARY KEY,
  contract_version integer NOT NULL DEFAULT 1,
  record_type text NOT NULL DEFAULT 'taskItem',
  patient_id uuid,
  due_date timestamptz,
  status text NOT NULL CHECK (status IN ('pending', 'inProgress', 'completed', 'canceled')),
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
  CONSTRAINT task_item_contract_version CHECK (contract_version = 1),
  CONSTRAINT task_item_record_type CHECK (record_type = 'taskItem')
);

CREATE INDEX IF NOT EXISTS task_items_updated_at_idx ON task_items (updated_at DESC, stable_id);
CREATE INDEX IF NOT EXISTS task_items_status_idx ON task_items (status);
CREATE INDEX IF NOT EXISTS task_items_deleted_at_idx ON task_items (deleted_at) WHERE deleted_at IS NULL;
