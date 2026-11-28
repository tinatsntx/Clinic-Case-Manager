-- Version 0 is an API default for a missing row. Persisted versions start at 1.
CREATE TABLE IF NOT EXISTS clinic_settings (
  section text PRIMARY KEY CHECK (section IN ('turnaround_rules', 'labs', 'pan_colors')),
  value jsonb NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  updated_at timestamptz NOT NULL,
  updated_by text NOT NULL
);

-- Expand the 043 audit action CHECK. Raw replay skips the swap once the new
-- action is present, including on a database with a later CHECK superset.
SET LOCAL lock_timeout = '5s';

DO $clinic_settings_audit_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'audit_events'::regclass
      AND conname = 'audit_events_action_check'
      AND contype = 'c'
      AND convalidated
      AND strpos(pg_catalog.pg_get_constraintdef(oid), quote_literal('clinic_settings_update')) > 0
  ) THEN
    ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_action_check;

    ALTER TABLE audit_events
      ADD CONSTRAINT audit_events_action_check
      CHECK (action IN (
        'create',
        'update',
        'soft_delete',
        'soft_restore',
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
        'lab_work_log_import',
        'lab_work_log_sync_pull',
        'lab_work_log_sync_push',
        'lab_work_log_sync_conflict',
        'lab_work_log_sync_archive',
        'ai_case_extraction',
        'patient_web_create',
        'patient_web_update',
        'patient_web_soft_delete',
        'task_item_web_create',
        'task_item_web_update',
        'task_item_web_soft_delete',
        'clinic_settings_update'
      ));
  END IF;
END;
$clinic_settings_audit_check$;
