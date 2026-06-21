CREATE TABLE IF NOT EXISTS caseproof_external_exchange_drafts (
  id uuid PRIMARY KEY,
  created_by_account_id uuid NOT NULL
    REFERENCES caseproof_accounts (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  source_account_id uuid NOT NULL
    REFERENCES caseproof_accounts (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  target_lab_id text NOT NULL CHECK (length(btrim(target_lab_id)) BETWEEN 1 AND 160),
  target_lab_directory_entry_id uuid NOT NULL
    REFERENCES caseproof_lab_directory_entries (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  linked_caseproof_account_id uuid
    REFERENCES caseproof_accounts (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  reviewed_packet_id text NOT NULL CHECK (length(btrim(reviewed_packet_id)) BETWEEN 1 AND 160),
  routing_decision_id text NOT NULL CHECK (length(btrim(routing_decision_id)) BETWEEN 1 AND 160),
  routing_decision_version text NOT NULL CHECK (length(btrim(routing_decision_version)) BETWEEN 1 AND 80),
  packet_review_version text NOT NULL CHECK (length(btrim(packet_review_version)) BETWEEN 1 AND 80),
  action_class text NOT NULL CHECK (
    action_class IN (
      'caseproof_packet_submission',
      'caseproof_missing_info_request',
      'unmanaged_manual_packet_handoff',
      'unmanaged_missing_info_request',
      'in_house_status_handoff'
    )
  ),
  delivery_channel text NOT NULL CHECK (
    delivery_channel IN ('caseproof_internal', 'manual_staff_handoff', 'in_house_internal')
  ),
  draft_state text NOT NULL CHECK (draft_state IN ('prepared', 'confirmed', 'cancelled')),
  idempotency_key_digest text NOT NULL CHECK (length(btrim(idempotency_key_digest)) BETWEEN 1 AND 160),
  synthetic boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  deleted_at timestamptz,
  CONSTRAINT caseproof_external_exchange_drafts_source_creator_check
    CHECK (created_by_account_id = source_account_id),
  CONSTRAINT caseproof_external_exchange_drafts_action_channel_check
    CHECK (
      (
        action_class IN ('caseproof_packet_submission', 'caseproof_missing_info_request')
        AND delivery_channel = 'caseproof_internal'
        AND linked_caseproof_account_id IS NOT NULL
      )
      OR (
        action_class IN ('unmanaged_manual_packet_handoff', 'unmanaged_missing_info_request')
        AND delivery_channel = 'manual_staff_handoff'
        AND linked_caseproof_account_id IS NULL
      )
      OR (
        action_class = 'in_house_status_handoff'
        AND delivery_channel = 'in_house_internal'
        AND linked_caseproof_account_id IS NULL
      )
    ),
  CONSTRAINT caseproof_external_exchange_drafts_terminal_state_check
    CHECK (
      (
        draft_state = 'prepared'
        AND confirmed_at IS NULL
        AND cancelled_at IS NULL
      )
      OR (
        draft_state = 'confirmed'
        AND confirmed_at IS NOT NULL
        AND cancelled_at IS NULL
      )
      OR (
        draft_state = 'cancelled'
        AND confirmed_at IS NULL
        AND cancelled_at IS NOT NULL
      )
    )
);

CREATE INDEX IF NOT EXISTS caseproof_external_exchange_drafts_source_account_idx
  ON caseproof_external_exchange_drafts (source_account_id);
CREATE INDEX IF NOT EXISTS caseproof_external_exchange_drafts_target_lab_directory_idx
  ON caseproof_external_exchange_drafts (target_lab_directory_entry_id);
CREATE INDEX IF NOT EXISTS caseproof_external_exchange_drafts_linked_caseproof_account_idx
  ON caseproof_external_exchange_drafts (linked_caseproof_account_id)
  WHERE linked_caseproof_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS caseproof_external_exchange_drafts_state_deleted_idx
  ON caseproof_external_exchange_drafts (draft_state, deleted_at);
CREATE INDEX IF NOT EXISTS caseproof_external_exchange_drafts_source_idempotency_idx
  ON caseproof_external_exchange_drafts (source_account_id, idempotency_key_digest);
