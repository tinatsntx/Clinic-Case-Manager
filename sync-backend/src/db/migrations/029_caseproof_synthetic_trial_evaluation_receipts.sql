CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_evaluation_receipts (
  workspace_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  user_id text NOT NULL CHECK (length(user_id) BETWEEN 1 AND 160),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  evaluation_version integer NOT NULL DEFAULT 1 CHECK (evaluation_version = 1),
  status text NOT NULL DEFAULT 'recorded' CHECK (status = 'recorded'),
  source_report_back_revision integer NOT NULL CHECK (source_report_back_revision >= 1),
  recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, user_id),
  CONSTRAINT caseproof_synthetic_trial_evaluation_receipts_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_evaluation_receipts_report_back_fk
    FOREIGN KEY (workspace_id, user_id)
    REFERENCES caseproof_synthetic_trial_report_back (workspace_id, user_id)
    ON UPDATE RESTRICT
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_evaluation_receipts_workspace_user_idx
  ON caseproof_synthetic_trial_evaluation_receipts (workspace_id, user_id);
