CREATE TABLE IF NOT EXISTS caseproof_accounts (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('va_clinic', 'doctor_office', 'dental_lab', 'demo', 'platform_admin')),
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 160),
  environment text NOT NULL CHECK (environment IN ('production', 'demo', 'test')),
  synthetic boolean NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'inactive', 'disabled')),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  CONSTRAINT caseproof_accounts_id_kind_synthetic_unique UNIQUE (id, kind, synthetic),
  CONSTRAINT caseproof_accounts_demo_synthetic CHECK (kind <> 'demo' OR synthetic = true),
  CONSTRAINT caseproof_accounts_demo_environment CHECK (kind <> 'demo' OR environment IN ('demo', 'test')),
  CONSTRAINT caseproof_accounts_synthetic_environment CHECK (synthetic = false OR environment IN ('demo', 'test')),
  CONSTRAINT caseproof_accounts_active_deleted CHECK ((status = 'active' AND deleted_at IS NULL) OR status <> 'active')
);

CREATE TABLE IF NOT EXISTS caseproof_account_memberships (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  account_kind text NOT NULL CHECK (account_kind IN ('va_clinic', 'doctor_office', 'dental_lab', 'demo', 'platform_admin')),
  synthetic boolean NOT NULL,
  user_id text NOT NULL CHECK (length(user_id) BETWEEN 1 AND 160),
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'operator', 'viewer')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'revoked')),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  CONSTRAINT caseproof_account_memberships_account_fk
    FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_account_memberships_active_deleted CHECK ((status = 'active' AND deleted_at IS NULL) OR status <> 'active')
);

CREATE INDEX IF NOT EXISTS caseproof_accounts_kind_idx ON caseproof_accounts (kind);
CREATE INDEX IF NOT EXISTS caseproof_accounts_environment_synthetic_idx ON caseproof_accounts (environment, synthetic);
CREATE INDEX IF NOT EXISTS caseproof_accounts_status_idx ON caseproof_accounts (status);
CREATE INDEX IF NOT EXISTS caseproof_accounts_deleted_at_idx ON caseproof_accounts (deleted_at) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS caseproof_account_memberships_account_user_role_active_idx
  ON caseproof_account_memberships (account_id, user_id, role)
  WHERE deleted_at IS NULL AND status = 'active';
CREATE INDEX IF NOT EXISTS caseproof_account_memberships_account_id_idx ON caseproof_account_memberships (account_id);
CREATE INDEX IF NOT EXISTS caseproof_account_memberships_user_id_idx ON caseproof_account_memberships (user_id);
CREATE INDEX IF NOT EXISTS caseproof_account_memberships_role_status_idx ON caseproof_account_memberships (role, status);
CREATE INDEX IF NOT EXISTS caseproof_account_memberships_deleted_at_idx
  ON caseproof_account_memberships (deleted_at)
  WHERE deleted_at IS NULL;
