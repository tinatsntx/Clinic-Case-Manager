CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_observations (
  workspace_id uuid PRIMARY KEY,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  observation_version integer NOT NULL DEFAULT 1 CHECK (observation_version = 1),
  status text NOT NULL DEFAULT 'recorded' CHECK (status = 'recorded'),
  source_report_back_revision integer NOT NULL CHECK (source_report_back_revision >= 1),
  trial_entry_friction boolean NOT NULL DEFAULT FALSE,
  workspace_setup_friction boolean NOT NULL DEFAULT FALSE,
  packet_review_friction boolean NOT NULL DEFAULT FALSE,
  report_back_friction boolean NOT NULL DEFAULT FALSE,
  readout_next_action_friction boolean NOT NULL DEFAULT FALSE,
  participant_controlled_browser boolean NOT NULL CHECK (participant_controlled_browser = TRUE),
  visible_guidance_only boolean NOT NULL CHECK (visible_guidance_only = TRUE),
  synthetic_data_only boolean NOT NULL CHECK (synthetic_data_only = TRUE),
  observation_scope text NOT NULL DEFAULT 'facilitated_internal_synthetic' CHECK (observation_scope = 'facilitated_internal_synthetic'),
  independent_human_identity text NOT NULL DEFAULT 'not_proven' CHECK (independent_human_identity = 'not_proven'),
  outside_lab_validation text NOT NULL DEFAULT 'not_claimed' CHECK (outside_lab_validation = 'not_claimed'),
  approval text NOT NULL DEFAULT 'not_granted' CHECK (approval = 'not_granted'),
  production text NOT NULL DEFAULT 'closed' CHECK (production = 'closed'),
  phi text NOT NULL DEFAULT 'excluded' CHECK (phi = 'excluded'),
  recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT caseproof_synthetic_trial_observations_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_observations_workspace_revision_idx
  ON caseproof_synthetic_trial_observations (workspace_id, source_report_back_revision);
