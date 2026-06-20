CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries (
  id uuid PRIMARY KEY,
  created_by_account_id uuid NOT NULL
    REFERENCES caseproof_accounts (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  entry_kind text NOT NULL CHECK (entry_kind IN ('caseproof_lab', 'unmanaged_lab', 'in_house_lab')),
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 160),
  connection_status text NOT NULL CHECK (connection_status IN ('active', 'inactive', 'pending_invite', 'blocked', 'not_connected')),
  caseproof_verification_status text NOT NULL CHECK (caseproof_verification_status IN ('verified', 'pending', 'revoked', 'not_applicable')),
  owning_account_id uuid
    REFERENCES caseproof_accounts (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  linked_caseproof_account_id uuid
    REFERENCES caseproof_accounts (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  synthetic boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  CONSTRAINT caseproof_lab_directory_entries_caseproof_link_check
    CHECK (
      (
        entry_kind = 'caseproof_lab'
        AND linked_caseproof_account_id IS NOT NULL
        AND caseproof_verification_status <> 'not_applicable'
      )
      OR (
        entry_kind <> 'caseproof_lab'
        AND linked_caseproof_account_id IS NULL
        AND caseproof_verification_status = 'not_applicable'
      )
    ),
  CONSTRAINT caseproof_lab_directory_entries_owning_account_check
    CHECK (
      (
        entry_kind = 'in_house_lab'
        AND owning_account_id IS NOT NULL
      )
      OR (
        entry_kind <> 'in_house_lab'
        AND owning_account_id IS NULL
      )
    )
);

CREATE INDEX IF NOT EXISTS caseproof_lab_directory_entries_created_by_account_idx
  ON caseproof_lab_directory_entries (created_by_account_id);
CREATE INDEX IF NOT EXISTS caseproof_lab_directory_entries_linked_caseproof_account_idx
  ON caseproof_lab_directory_entries (linked_caseproof_account_id)
  WHERE linked_caseproof_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS caseproof_lab_directory_entries_owning_account_idx
  ON caseproof_lab_directory_entries (owning_account_id)
  WHERE owning_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS caseproof_lab_directory_entries_kind_status_idx
  ON caseproof_lab_directory_entries (entry_kind, connection_status);
CREATE INDEX IF NOT EXISTS caseproof_lab_directory_entries_deleted_at_idx
  ON caseproof_lab_directory_entries (deleted_at)
  WHERE deleted_at IS NULL;
