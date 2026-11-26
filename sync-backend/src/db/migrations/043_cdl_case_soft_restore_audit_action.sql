-- Admin-only CDL case unarchive (POST /v1/cdl-cases/:id/unarchive) writes a soft_restore audit
-- row atomically with the version-checked case update. This replaces the audit action CHECK
-- from 017 with the same allowed set plus soft_restore. Nothing is dropped, so every existing
-- audit row still satisfies the new CHECK and no row is rewritten.
--
-- Lock impact: the DROP and ADD take an ACCESS EXCLUSIVE lock on audit_events for the
-- transaction, and the ADD validates with one sequential scan (no rewrite, no index build).
-- lock_timeout makes the migration fail fast instead of queueing behind audit writers.
SET LOCAL lock_timeout = '5s';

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
    'task_item_web_soft_delete'
  ));
