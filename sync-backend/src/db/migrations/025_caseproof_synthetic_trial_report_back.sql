CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_report_back (
  workspace_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  user_id text NOT NULL CHECK (length(user_id) BETWEEN 1 AND 160),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  workflow_clarity text NOT NULL CHECK (workflow_clarity IN ('unanswered', 'clear', 'needs_follow_up')),
  packet_evidence_clarity text NOT NULL CHECK (packet_evidence_clarity IN ('unanswered', 'clear', 'needs_follow_up')),
  missing_information_clarity text NOT NULL CHECK (missing_information_clarity IN ('unanswered', 'clear', 'needs_follow_up')),
  route_owner_clarity text NOT NULL CHECK (route_owner_clarity IN ('unanswered', 'clear', 'needs_follow_up')),
  trial_readout_clarity text NOT NULL CHECK (trial_readout_clarity IN ('unanswered', 'clear', 'needs_follow_up')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, user_id),
  CONSTRAINT caseproof_synthetic_trial_report_back_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_report_back_workspace_user_idx
  ON caseproof_synthetic_trial_report_back (workspace_id, user_id);
