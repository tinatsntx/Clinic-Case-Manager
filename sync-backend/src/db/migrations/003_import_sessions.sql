CREATE TABLE IF NOT EXISTS iphone_import_sessions (
  id uuid PRIMARY KEY,
  code_hash text NOT NULL,
  created_by_actor_id text NOT NULL,
  created_by_role text NOT NULL CHECK (created_by_role IN ('viewer', 'operator', 'admin')),
  status text NOT NULL CHECK (status IN ('pending', 'dry_run_complete', 'committed', 'expired', 'cancelled', 'failed')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  dry_run_summary jsonb,
  commit_summary jsonb,
  source_type text CHECK (source_type IS NULL OR source_type IN ('metadata_json', 'ccmbackup_package'))
);

CREATE INDEX IF NOT EXISTS iphone_import_sessions_expires_at_idx ON iphone_import_sessions (expires_at);
CREATE INDEX IF NOT EXISTS iphone_import_sessions_status_idx ON iphone_import_sessions (status);

ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_action_check;

ALTER TABLE audit_events
  ADD CONSTRAINT audit_events_action_check
  CHECK (action IN (
    'create',
    'update',
    'soft_delete',
    'batch_create',
    'batch_update',
    'iphone_backup_import',
    'iphone_import_session_created',
    'iphone_import_session_dry_run',
    'iphone_import_session_committed',
    'iphone_import_session_cancelled',
    'iphone_sync_pull',
    'iphone_sync_push',
    'iphone_sync_conflict',
    'iphone_sync_archive',
    'backend_export',
    'iphone_pending_review_push',
    'web_resolution_request',
    'ai_case_extraction'
  ));
