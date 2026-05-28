ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_action_check;

ALTER TABLE audit_events
  ADD CONSTRAINT audit_events_action_check
  CHECK (action IN ('create', 'update', 'soft_delete', 'batch_create', 'batch_update', 'iphone_backup_import'));
