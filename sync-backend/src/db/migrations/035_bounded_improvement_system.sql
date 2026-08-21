CREATE TABLE IF NOT EXISTS improvement_events (
  account_id uuid NOT NULL,
  account_kind text NOT NULL CHECK (account_kind IN ('va_clinic', 'doctor_office', 'dental_lab', 'demo', 'platform_admin')),
  synthetic boolean NOT NULL,
  event_id uuid NOT NULL,
  workflow_run_id uuid NOT NULL,
  schema_version text NOT NULL DEFAULT 'ccm.improvementEvent.v1' CHECK (schema_version = 'ccm.improvementEvent.v1'),
  event_fingerprint char(64) NOT NULL CHECK (event_fingerprint ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at timestamptz NOT NULL,
  contributor_hash char(64) NOT NULL CHECK (contributor_hash ~ '^[0-9a-f]{64}$'),
  role_class text NOT NULL CHECK (role_class IN ('owner', 'admin', 'operator', 'viewer')),
  app_surface text NOT NULL CHECK (app_surface IN ('iphone', 'web', 'caseproof', 'ai_proxy')),
  workflow text NOT NULL CHECK (workflow IN ('case_import', 'case_management', 'lab_work', 'sync', 'synthetic_vision', 'synthetic_trial')),
  stage text NOT NULL CHECK (stage IN ('capture', 'parse', 'ai_review', 'human_check', 'packet_status', 'readout', 'persistence', 'transport')),
  event_type text NOT NULL CHECK (event_type IN (
    'workflow_started', 'workflow_completed', 'workflow_abandoned', 'parser_completed',
    'parser_missed_field', 'ai_requested', 'ai_succeeded', 'ai_failed',
    'ai_suggestion_accepted', 'ai_suggestion_rejected', 'field_corrected',
    'identity_match_confirmed', 'identity_match_rejected', 'case_status_changed',
    'case_rework_recorded', 'lab_task_started', 'lab_task_completed', 'sync_succeeded',
    'sync_failed', 'sync_conflict', 'configuration_applied', 'configuration_rolled_back'
  )),
  app_version text NOT NULL CHECK (app_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  build_version text NOT NULL CHECK (build_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  configuration_version text NOT NULL CHECK (configuration_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  field_key text CHECK (field_key IN ('patient_identifier', 'provider', 'case_type', 'tooth', 'shade', 'requested_return_date', 'upper_arch', 'lower_arch', 'bite_registration', 'prescription')),
  disposition text CHECK (disposition IN ('confirmed', 'corrected', 'missing', 'unclear', 'not_applicable', 'rejected')),
  confidence_band text CHECK (confidence_band IN ('low', 'medium', 'high', 'not_provided')),
  outcome_code text NOT NULL DEFAULT 'not_measured' CHECK (outcome_code IN ('success', 'partial', 'retryable_failure', 'terminal_failure', 'human_override', 'rework', 'not_measured')),
  error_code text NOT NULL DEFAULT 'none' CHECK (error_code IN ('none', 'timeout', 'network', 'authentication', 'authorization', 'validation', 'provider_unavailable', 'malformed_response', 'conflict', 'storage', 'unknown')),
  event_count integer NOT NULL DEFAULT 1 CHECK (event_count BETWEEN 1 AND 1000),
  duration_bucket text NOT NULL DEFAULT 'not_measured' CHECK (duration_bucket IN ('under_1s', '1s_to_5s', '5s_to_15s', '15s_to_30s', '30s_to_60s', 'over_60s', 'not_measured')),
  prompt_version text CHECK (prompt_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  parser_version text CHECK (parser_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  model_label text CHECK (model_label ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  evaluator_version text CHECK (evaluator_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  PRIMARY KEY (account_id, event_id),
  CONSTRAINT improvement_events_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_events_expiry CHECK (expires_at = occurred_at + INTERVAL '90 days')
);

CREATE INDEX IF NOT EXISTS improvement_events_account_occurred_idx ON improvement_events (account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS improvement_events_expiry_idx ON improvement_events (expires_at);
CREATE INDEX IF NOT EXISTS improvement_events_cohort_idx ON improvement_events (account_id, role_class, contributor_hash);

CREATE TABLE IF NOT EXISTS improvement_daily_aggregates (
  account_id uuid NOT NULL,
  account_kind text NOT NULL,
  synthetic boolean NOT NULL,
  aggregate_day date NOT NULL,
  app_surface text NOT NULL,
  workflow text NOT NULL,
  stage text NOT NULL,
  event_type text NOT NULL,
  role_class text NOT NULL,
  outcome_code text NOT NULL,
  error_code text NOT NULL,
  event_count bigint NOT NULL DEFAULT 0 CHECK (event_count >= 0),
  last_event_at timestamptz NOT NULL,
  expires_on date GENERATED ALWAYS AS ((aggregate_day + INTERVAL '13 months')::date) STORED,
  PRIMARY KEY (account_id, aggregate_day, app_surface, workflow, stage, event_type, role_class, outcome_code, error_code),
  CONSTRAINT improvement_daily_aggregates_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS improvement_daily_aggregates_retention_idx ON improvement_daily_aggregates (expires_on);

CREATE TABLE IF NOT EXISTS improvement_safety_signals (
  account_id uuid NOT NULL,
  account_kind text NOT NULL,
  synthetic boolean NOT NULL,
  signal_id uuid NOT NULL,
  schema_version text NOT NULL DEFAULT 'ccm.improvementSafetySignal.v1' CHECK (schema_version = 'ccm.improvementSafetySignal.v1'),
  occurred_at timestamptz NOT NULL,
  configuration_version text NOT NULL CHECK (configuration_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  signal_type text NOT NULL CHECK (signal_type IN (
    'configuration_safety_failed', 'data_ambiguity_detected', 'correction_regression_detected',
    'rework_regression_detected', 'error_regression_detected', 'abandonment_regression_detected'
  )),
  evaluator_version text NOT NULL CHECK (evaluator_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, signal_id),
  CONSTRAINT improvement_safety_signals_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS improvement_safety_signals_config_idx
  ON improvement_safety_signals (account_id, configuration_version, occurred_at DESC);

CREATE TABLE IF NOT EXISTS improvement_workflow_configs (
  account_id uuid NOT NULL,
  account_kind text NOT NULL,
  synthetic boolean NOT NULL,
  config_version text NOT NULL CHECK (config_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  schema_version text NOT NULL DEFAULT '1.0.0' CHECK (schema_version = '1.0.0'),
  layout_density text NOT NULL CHECK (layout_density IN ('compact', 'comfortable')),
  default_tab text NOT NULL CHECK (default_tab IN ('overview', 'cases', 'tasks', 'caseproof')),
  default_sort text NOT NULL CHECK (default_sort IN ('updated_desc', 'due_date_asc', 'priority_desc')),
  optional_shortcuts text[] NOT NULL DEFAULT '{}' CHECK (cardinality(optional_shortcuts) <= 4 AND optional_shortcuts <@ ARRAY['new_case', 'scan_packet', 'review_queue', 'sync_status']::text[]),
  workflow_presentation text NOT NULL CHECK (workflow_presentation IN ('guided', 'standard')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, config_version),
  CONSTRAINT improvement_workflow_configs_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS improvement_evaluation_datasets (
  account_id uuid NOT NULL,
  account_kind text NOT NULL CHECK (account_kind IN ('va_clinic', 'doctor_office', 'dental_lab', 'demo', 'platform_admin')),
  synthetic boolean NOT NULL,
  dataset_id uuid NOT NULL,
  dataset_version text NOT NULL CHECK (dataset_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  data_posture text NOT NULL CHECK (data_posture IN ('synthetic', 'approved_deidentified')),
  fixture_count integer NOT NULL CHECK (fixture_count >= 1),
  status text NOT NULL CHECK (status IN ('draft', 'frozen', 'retired')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, dataset_id),
  UNIQUE (account_id, dataset_version),
  CONSTRAINT improvement_evaluation_datasets_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS improvement_evaluation_receipts (
  account_id uuid NOT NULL,
  account_kind text NOT NULL CHECK (account_kind IN ('va_clinic', 'doctor_office', 'dental_lab', 'demo', 'platform_admin')),
  synthetic boolean NOT NULL,
  receipt_id uuid NOT NULL,
  dataset_id uuid NOT NULL,
  baseline_version text NOT NULL CHECK (baseline_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  candidate_version text NOT NULL CHECK (candidate_version ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
  target_metric text NOT NULL CHECK (target_metric IN ('completion_rate', 'correction_rate', 'rework_rate', 'abandonment_rate', 'latency', 'reliability', 'cost')),
  baseline_metric_basis_points integer NOT NULL CHECK (baseline_metric_basis_points BETWEEN 0 AND 1000000),
  candidate_metric_basis_points integer NOT NULL CHECK (candidate_metric_basis_points BETWEEN 0 AND 1000000),
  sample_count integer NOT NULL CHECK (sample_count >= 0),
  hard_gate_status text NOT NULL CHECK (hard_gate_status IN ('passed', 'failed', 'not_evaluated')),
  data_quality_status text NOT NULL CHECK (data_quality_status IN ('clear', 'ambiguous', 'not_evaluated')),
  correction_regression_status text NOT NULL CHECK (correction_regression_status IN ('clear', 'regression', 'not_evaluated')),
  rework_regression_status text NOT NULL CHECK (rework_regression_status IN ('clear', 'regression', 'not_evaluated')),
  error_regression_status text NOT NULL CHECK (error_regression_status IN ('clear', 'regression', 'not_evaluated')),
  abandonment_regression_status text NOT NULL CHECK (abandonment_regression_status IN ('clear', 'regression', 'not_evaluated')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, receipt_id),
  CONSTRAINT improvement_evaluation_receipts_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_evaluation_receipts_dataset_fk FOREIGN KEY (account_id, dataset_id)
    REFERENCES improvement_evaluation_datasets (account_id, dataset_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS improvement_candidates (
  account_id uuid NOT NULL,
  account_kind text NOT NULL,
  synthetic boolean NOT NULL,
  candidate_id uuid NOT NULL,
  evaluation_receipt_id uuid NOT NULL,
  schema_version text NOT NULL DEFAULT '1.0.0' CHECK (schema_version = '1.0.0'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  observed_problem_code text NOT NULL CHECK (observed_problem_code IN ('low_completion', 'high_correction', 'high_rework', 'high_abandonment', 'high_latency', 'reliability_failure', 'excessive_cost')),
  hypothesis_code text NOT NULL CHECK (hypothesis_code IN ('simplify_layout', 'change_default_tab', 'change_sort', 'add_shortcut', 'guided_presentation', 'prompt_revision', 'model_selection_revision', 'code_fix')),
  change_kind text NOT NULL CHECK (change_kind IN ('runtime_configuration', 'prompt', 'model_selection', 'code')),
  target_metric text NOT NULL CHECK (target_metric IN ('completion_rate', 'correction_rate', 'rework_rate', 'abandonment_rate', 'latency', 'reliability', 'cost')),
  risk_class text NOT NULL CHECK (risk_class IN ('nonclinical_runtime', 'human_promotion_required')),
  baseline_config_version text NOT NULL,
  candidate_config_version text NOT NULL,
  rollback_config_version text NOT NULL,
  baseline_metric_basis_points integer NOT NULL CHECK (baseline_metric_basis_points BETWEEN 0 AND 1000000),
  candidate_metric_basis_points integer NOT NULL CHECK (candidate_metric_basis_points BETWEEN 0 AND 1000000),
  sample_count integer NOT NULL CHECK (sample_count >= 0),
  hard_gate_status text NOT NULL CHECK (hard_gate_status IN ('passed', 'failed', 'not_evaluated')),
  data_quality_status text NOT NULL CHECK (data_quality_status IN ('clear', 'ambiguous', 'not_evaluated')),
  correction_regression_status text NOT NULL CHECK (correction_regression_status IN ('clear', 'regression', 'not_evaluated')),
  rework_regression_status text NOT NULL CHECK (rework_regression_status IN ('clear', 'regression', 'not_evaluated')),
  error_regression_status text NOT NULL CHECK (error_regression_status IN ('clear', 'regression', 'not_evaluated')),
  abandonment_regression_status text NOT NULL CHECK (abandonment_regression_status IN ('clear', 'regression', 'not_evaluated')),
  status text NOT NULL DEFAULT 'evaluated' CHECK (status IN ('evaluated', 'released', 'rejected', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, candidate_id),
  CONSTRAINT improvement_candidates_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_candidates_config_fk FOREIGN KEY (account_id, candidate_config_version)
    REFERENCES improvement_workflow_configs (account_id, config_version) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_candidates_baseline_config_fk FOREIGN KEY (account_id, baseline_config_version)
    REFERENCES improvement_workflow_configs (account_id, config_version) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_candidates_rollback_config_fk FOREIGN KEY (account_id, rollback_config_version)
    REFERENCES improvement_workflow_configs (account_id, config_version) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_candidates_receipt_fk FOREIGN KEY (account_id, evaluation_receipt_id)
    REFERENCES improvement_evaluation_receipts (account_id, receipt_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_candidates_change_risk CHECK (
    (change_kind = 'runtime_configuration' AND risk_class = 'nonclinical_runtime') OR
    (change_kind IN ('prompt', 'model_selection', 'code') AND risk_class = 'human_promotion_required')
  )
);

CREATE TABLE IF NOT EXISTS improvement_releases (
  account_id uuid NOT NULL,
  account_kind text NOT NULL,
  synthetic boolean NOT NULL,
  release_id uuid NOT NULL,
  candidate_id uuid NOT NULL,
  config_version text NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  stage text NOT NULL CHECK (stage IN ('synthetic', 'percent_10', 'percent_25', 'percent_100')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded', 'rolled_back', 'expired')),
  expires_at timestamptz NOT NULL,
  previous_release_id uuid,
  stage_started_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  evidence_window_started_at timestamptz,
  evidence_window_ended_at timestamptz,
  qualifying_workflow_count integer NOT NULL DEFAULT 0 CHECK (qualifying_workflow_count >= 0),
  safety_violation_count integer NOT NULL DEFAULT 0 CHECK (safety_violation_count >= 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, release_id),
  CONSTRAINT improvement_releases_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_releases_candidate_fk FOREIGN KEY (account_id, candidate_id)
    REFERENCES improvement_candidates (account_id, candidate_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_releases_config_fk FOREIGN KEY (account_id, config_version)
    REFERENCES improvement_workflow_configs (account_id, config_version) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_releases_previous_fk FOREIGN KEY (account_id, previous_release_id)
    REFERENCES improvement_releases (account_id, release_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS improvement_releases_active_idx ON improvement_releases (account_id, created_at DESC) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS improvement_canary_assignments (
  account_id uuid NOT NULL,
  release_id uuid NOT NULL,
  contributor_hash char(64) NOT NULL CHECK (contributor_hash ~ '^[0-9a-f]{64}$'),
  assigned boolean NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, release_id, contributor_hash),
  CONSTRAINT improvement_canary_assignments_release_fk FOREIGN KEY (account_id, release_id)
    REFERENCES improvement_releases (account_id, release_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS improvement_rollbacks (
  account_id uuid NOT NULL,
  account_kind text NOT NULL,
  synthetic boolean NOT NULL,
  rollback_id uuid NOT NULL,
  release_id uuid NOT NULL,
  target_config_version text NOT NULL,
  reason_code text NOT NULL CHECK (reason_code IN ('safety_gate_failed', 'data_ambiguity', 'correction_regression', 'rework_regression', 'error_regression', 'abandonment_regression', 'owner_stop')),
  automatic boolean NOT NULL DEFAULT FALSE,
  trigger_event_id uuid,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id, rollback_id),
  CONSTRAINT improvement_rollbacks_account_fk FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_rollbacks_release_fk FOREIGN KEY (account_id, release_id)
    REFERENCES improvement_releases (account_id, release_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT improvement_rollbacks_config_fk FOREIGN KEY (account_id, target_config_version)
    REFERENCES improvement_workflow_configs (account_id, config_version) ON UPDATE RESTRICT ON DELETE RESTRICT
);
