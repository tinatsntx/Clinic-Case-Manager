CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_review_progress (
  workspace_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  user_id text NOT NULL CHECK (length(user_id) BETWEEN 1 AND 160),
  summary_id uuid NOT NULL,
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  intake_reviewed boolean NOT NULL DEFAULT FALSE,
  evidence_reviewed boolean NOT NULL DEFAULT FALSE,
  missing_information_reviewed boolean NOT NULL DEFAULT FALSE,
  route_posture_reviewed boolean NOT NULL DEFAULT FALSE,
  human_ownership_reviewed boolean NOT NULL DEFAULT FALSE,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, user_id, summary_id),
  CONSTRAINT caseproof_synthetic_trial_review_progress_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_review_progress_summary_fk
    FOREIGN KEY (workspace_id, summary_id)
    REFERENCES caseproof_synthetic_trial_case_summaries (workspace_id, summary_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_review_progress_workspace_user_idx
  ON caseproof_synthetic_trial_review_progress (workspace_id, user_id, summary_id);
