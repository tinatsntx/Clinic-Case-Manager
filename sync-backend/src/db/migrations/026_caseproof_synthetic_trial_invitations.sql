CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_invitations (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  claim_code_sha256 text NOT NULL CHECK (claim_code_sha256 ~ '^[0-9a-f]{64}$'),
  invitation_status text NOT NULL DEFAULT 'pending' CHECK (
    invitation_status IN ('pending', 'accepted', 'revoked')
  ),
  participant_role text NOT NULL DEFAULT 'operator' CHECK (participant_role = 'operator'),
  delivery text NOT NULL DEFAULT 'manual_code_only' CHECK (delivery = 'manual_code_only'),
  public_link text NOT NULL DEFAULT 'disabled' CHECK (public_link = 'disabled'),
  created_by_user_id text NOT NULL CHECK (length(created_by_user_id) BETWEEN 1 AND 160),
  accepted_by_user_id text CHECK (
    accepted_by_user_id IS NULL OR length(accepted_by_user_id) BETWEEN 1 AND 160
  ),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  accepted_at timestamptz,
  CONSTRAINT caseproof_synthetic_trial_invitations_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_invitations_status_shape CHECK (
    (invitation_status = 'pending' AND accepted_by_user_id IS NULL AND accepted_at IS NULL) OR
    (invitation_status = 'accepted' AND accepted_by_user_id IS NOT NULL AND accepted_at IS NOT NULL) OR
    (invitation_status = 'revoked' AND accepted_by_user_id IS NULL AND accepted_at IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS caseproof_synthetic_trial_invitations_workspace_active_idx
  ON caseproof_synthetic_trial_invitations (workspace_id)
  WHERE invitation_status <> 'revoked';

CREATE UNIQUE INDEX IF NOT EXISTS caseproof_synthetic_trial_invitations_claim_code_sha256_idx
  ON caseproof_synthetic_trial_invitations (claim_code_sha256);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_invitations_workspace_status_idx
  ON caseproof_synthetic_trial_invitations (workspace_id, invitation_status);
