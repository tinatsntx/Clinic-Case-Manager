CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_case_summaries (
  workspace_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  summary_id uuid NOT NULL,
  display_order smallint NOT NULL CHECK (display_order BETWEEN 1 AND 3),
  summary_label text NOT NULL CHECK (length(btrim(summary_label)) BETWEEN 1 AND 120),
  case_type text NOT NULL CHECK (length(btrim(case_type)) BETWEEN 1 AND 80),
  workflow_status text NOT NULL CHECK (workflow_status IN ('needs_review', 'ready', 'completed')),
  priority text NOT NULL CHECK (priority IN ('routine', 'urgent', 'rush')),
  readiness_status text NOT NULL CHECK (
    readiness_status IN ('missing_information', 'ready_for_review', 'reference_complete')
  ),
  summary_status text NOT NULL DEFAULT 'active' CHECK (summary_status IN ('active', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at timestamptz,
  PRIMARY KEY (workspace_id, summary_id),
  CONSTRAINT caseproof_synthetic_trial_case_summaries_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_case_summaries_active_deleted CHECK (
    (summary_status = 'active' AND deleted_at IS NULL) OR summary_status <> 'active'
  ),
  CONSTRAINT caseproof_synthetic_trial_case_summaries_workspace_order_unique
    UNIQUE (workspace_id, display_order)
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_case_summaries_active_workspace_idx
  ON caseproof_synthetic_trial_case_summaries (workspace_id, display_order, summary_id)
  WHERE summary_status = 'active' AND deleted_at IS NULL;
