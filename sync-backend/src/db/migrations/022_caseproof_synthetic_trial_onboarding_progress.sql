CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_onboarding_progress (
  workspace_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  user_id text NOT NULL CHECK (length(user_id) BETWEEN 1 AND 160),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  review_demo_workflow boolean NOT NULL DEFAULT FALSE,
  inspect_packet_readiness boolean NOT NULL DEFAULT FALSE,
  review_closed_actions boolean NOT NULL DEFAULT FALSE,
  identify_next_safe_action boolean NOT NULL DEFAULT FALSE,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, user_id),
  CONSTRAINT caseproof_synthetic_trial_onboarding_progress_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_onboarding_progress_workspace_idx
  ON caseproof_synthetic_trial_onboarding_progress (workspace_id);
