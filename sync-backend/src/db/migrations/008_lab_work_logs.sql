CREATE TABLE IF NOT EXISTS lab_work_logs (
  stable_id uuid PRIMARY KEY,
  contract_version integer NOT NULL DEFAULT 1,
  record_type text NOT NULL DEFAULT 'labWorkLog',
  source text NOT NULL DEFAULT 'inHouseLab',
  status text NOT NULL CHECK (status IN ('received', 'inProgress', 'onHold', 'sentOut', 'completed', 'cancelled')),
  doctor_name text NOT NULL CHECK (length(doctor_name) <= 160),
  patient_display_key text NOT NULL CHECK (length(patient_display_key) <= 120),
  task_type_keys text[] NOT NULL CHECK (
    cardinality(task_type_keys) BETWEEN 1 AND 10 AND array_position(task_type_keys, NULL) IS NULL
  ),
  primary_task_type_key text CHECK (
    primary_task_type_key IS NULL OR (
      length(primary_task_type_key) <= 80 AND primary_task_type_key = ANY(task_type_keys)
    )
  ),
  work_unit_count integer CHECK (work_unit_count IS NULL OR work_unit_count BETWEEN 1 AND 999),
  batch_work_count integer CHECK (batch_work_count IS NULL OR batch_work_count BETWEEN 1 AND 999),
  received_at timestamptz NOT NULL,
  due_at timestamptz,
  started_at timestamptz,
  paused_at timestamptz,
  completed_at timestamptz,
  paused_duration_seconds double precision CHECK (
    paused_duration_seconds IS NULL OR (
      paused_duration_seconds >= 0 AND paused_duration_seconds <= 31536000
    )
  ),
  pause_intervals jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(pause_intervals) = 'array'),
  active_task_step_key text CHECK (
    active_task_step_key IS NULL OR (
      length(active_task_step_key) <= 80 AND active_task_step_key = ANY(task_type_keys)
    )
  ),
  active_task_step_started_at timestamptz,
  auto_resume_at timestamptz,
  task_step_timings jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(task_step_timings) = 'array'),
  linked_cdl_case_number text CHECK (linked_cdl_case_number IS NULL OR length(linked_cdl_case_number) <= 120),
  created_by_tech text CHECK (created_by_tech IS NULL OR length(created_by_tech) <= 120),
  completed_by_tech text CHECK (completed_by_tech IS NULL OR length(completed_by_tech) <= 120),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  is_archived boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  last_synced_at timestamptz,
  sync_version integer NOT NULL DEFAULT 1 CHECK (sync_version >= 1),
  base_sync_version integer CHECK (base_sync_version IS NULL OR base_sync_version >= 0),
  update_source text NOT NULL CHECK (update_source IN ('iphone', 'web', 'backend-import', 'admin-repair', 'backup-restore')),
  source_device_id text CHECK (source_device_id IS NULL OR length(source_device_id) <= 160),
  updated_by_user_id text CHECK (updated_by_user_id IS NULL OR length(updated_by_user_id) <= 160),
  conflict_metadata jsonb CHECK (conflict_metadata IS NULL OR jsonb_typeof(conflict_metadata) = 'object'),
  CONSTRAINT lab_work_log_contract_version CHECK (contract_version = 1),
  CONSTRAINT lab_work_log_record_type CHECK (record_type = 'labWorkLog'),
  CONSTRAINT lab_work_log_source CHECK (source = 'inHouseLab'),
  CONSTRAINT lab_work_log_active_task_pair CHECK (
    (active_task_step_key IS NULL AND active_task_step_started_at IS NULL) OR
    (active_task_step_key IS NOT NULL AND active_task_step_started_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS lab_work_logs_updated_at_idx ON lab_work_logs (updated_at DESC, stable_id);
CREATE INDEX IF NOT EXISTS lab_work_logs_status_idx ON lab_work_logs (status);
CREATE INDEX IF NOT EXISTS lab_work_logs_doctor_name_idx ON lab_work_logs (doctor_name);
CREATE INDEX IF NOT EXISTS lab_work_logs_due_at_idx ON lab_work_logs (due_at);
CREATE INDEX IF NOT EXISTS lab_work_logs_archive_idx ON lab_work_logs (is_archived, deleted_at);
