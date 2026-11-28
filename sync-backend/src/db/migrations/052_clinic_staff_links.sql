-- Store explicit clinic login state and optional doctor assignments.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.clinic_staff_links (
  id uuid PRIMARY KEY,
  auth_mode text NOT NULL CHECK (auth_mode IN ('oidc', 'token', 'dev')),
  issuer text NOT NULL CHECK ((auth_mode = 'oidc') = (issuer <> '')),
  login_key text NOT NULL CHECK (length(login_key) BETWEEN 1 AND 160),
  doctor_contact_id uuid REFERENCES public.doctor_contacts(stable_id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL CHECK (length(updated_by) BETWEEN 1 AND 160)
);

CREATE UNIQUE INDEX IF NOT EXISTS clinic_staff_links_login_idx
  ON public.clinic_staff_links (auth_mode, issuer, login_key);

-- Retain the 050 audit actions, which remain current through migration 051.
DO $staff_link_audit_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'audit_events'::regclass
      AND conname = 'audit_events_action_check'
      AND contype = 'c'
      AND convalidated
      AND strpos(pg_catalog.pg_get_constraintdef(oid), quote_literal('staff_link_deactivate')) > 0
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
        'clinic_settings_update',
        'patient_iphone_push',
        'patient_iphone_conflict',
        'task_item_iphone_push',
        'task_item_iphone_conflict',
        'doctor_contact_iphone_push',
        'doctor_contact_iphone_conflict',
        'operational_asset_iphone_push',
        'operational_asset_iphone_conflict',
        'doctor_contact_web_create',
        'doctor_contact_web_update',
        'doctor_contact_web_delete',
        'staff_link_create',
        'staff_link_update',
        'staff_link_deactivate'
      ));
  END IF;
END;
$staff_link_audit_check$;
