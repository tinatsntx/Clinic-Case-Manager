CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_follow_up_retests (
  workspace_id uuid PRIMARY KEY,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  retest_version integer NOT NULL DEFAULT 1 CHECK (retest_version = 1),
  status text NOT NULL DEFAULT 'prepared' CHECK (status = 'prepared'),
  source_observation_version integer NOT NULL DEFAULT 1 CHECK (source_observation_version = 1),
  source_report_back_revision integer NOT NULL CHECK (source_report_back_revision >= 1),
  trial_entry_focus boolean NOT NULL DEFAULT FALSE,
  workspace_setup_focus boolean NOT NULL DEFAULT FALSE,
  packet_review_focus boolean NOT NULL DEFAULT FALSE,
  report_back_focus boolean NOT NULL DEFAULT FALSE,
  readout_next_action_focus boolean NOT NULL DEFAULT FALSE,
  attempt integer NOT NULL DEFAULT 2 CHECK (attempt = 2),
  attempt_limit integer NOT NULL DEFAULT 2 CHECK (attempt_limit = 2),
  observation_scope text NOT NULL DEFAULT 'facilitated_internal_synthetic' CHECK (observation_scope = 'facilitated_internal_synthetic'),
  independent_human_identity text NOT NULL DEFAULT 'not_proven' CHECK (independent_human_identity = 'not_proven'),
  outside_lab_validation text NOT NULL DEFAULT 'not_claimed' CHECK (outside_lab_validation = 'not_claimed'),
  approval text NOT NULL DEFAULT 'not_granted' CHECK (approval = 'not_granted'),
  production text NOT NULL DEFAULT 'closed' CHECK (production = 'closed'),
  phi text NOT NULL DEFAULT 'excluded' CHECK (phi = 'excluded'),
  prepared_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at timestamptz,
  CONSTRAINT caseproof_synthetic_trial_follow_up_retests_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_follow_up_retests_has_focus
    CHECK (
      trial_entry_focus OR
      workspace_setup_focus OR
      packet_review_focus OR
      report_back_focus OR
      readout_next_action_focus
    ),
  CONSTRAINT caseproof_synthetic_trial_follow_up_retests_completion_order
    CHECK (completed_at IS NULL OR completed_at >= prepared_at)
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_follow_up_retests_workspace_revision_idx
  ON caseproof_synthetic_trial_follow_up_retests (
    workspace_id,
    source_report_back_revision,
    retest_version
  );

ALTER TABLE caseproof_synthetic_trial_handoff_rehearsal_events
  ADD COLUMN IF NOT EXISTS attempt integer NOT NULL DEFAULT 1;

ALTER TABLE caseproof_synthetic_trial_handoff_rehearsal_events
  DROP CONSTRAINT IF EXISTS caseproof_handoff_event_attempt_check;
ALTER TABLE caseproof_synthetic_trial_handoff_rehearsal_events
  ADD CONSTRAINT caseproof_handoff_event_attempt_check CHECK (attempt BETWEEN 1 AND 2);

ALTER TABLE caseproof_synthetic_trial_handoff_rehearsal_events
  DROP CONSTRAINT IF EXISTS caseproof_handoff_event_actor_packet_revision_unique;
ALTER TABLE caseproof_synthetic_trial_handoff_rehearsal_events
  ADD CONSTRAINT caseproof_handoff_event_actor_packet_revision_unique
    UNIQUE (workspace_id, user_id, summary_id, attempt, revision);

CREATE OR REPLACE FUNCTION public.caseproof_enforce_handoff_event_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $caseproof$
DECLARE
  current_rehearsal public.caseproof_synthetic_trial_handoff_rehearsals%ROWTYPE;
BEGIN
  SELECT rehearsal.*
  INTO current_rehearsal
  FROM public.caseproof_synthetic_trial_handoff_rehearsals rehearsal
  WHERE rehearsal.workspace_id = NEW.workspace_id
    AND rehearsal.user_id = NEW.user_id
    AND rehearsal.summary_id = NEW.summary_id
  FOR UPDATE;

  IF NOT FOUND
    OR current_rehearsal.account_kind IS DISTINCT FROM NEW.account_kind
    OR current_rehearsal.synthetic IS DISTINCT FROM NEW.synthetic
    OR current_rehearsal.lab_directory_entry_id IS DISTINCT FROM NEW.lab_directory_entry_id
    OR current_rehearsal.schema_version IS DISTINCT FROM 1
    OR current_rehearsal.state IS DISTINCT FROM NEW.to_state
    OR current_rehearsal.follow_up_required IS DISTINCT FROM NEW.follow_up_required
    OR current_rehearsal.revision IS DISTINCT FROM NEW.revision
    OR (
      NEW.attempt = 1
      AND EXISTS (
        SELECT 1
        FROM public.caseproof_synthetic_trial_follow_up_retests retest
        WHERE retest.workspace_id = NEW.workspace_id
      )
    )
    OR (
      NEW.attempt = 2
      AND NOT EXISTS (
        SELECT 1
        FROM public.caseproof_synthetic_trial_follow_up_retests retest
        WHERE retest.workspace_id = NEW.workspace_id
          AND retest.account_kind = NEW.account_kind
          AND retest.synthetic = NEW.synthetic
          AND retest.attempt = 2
          AND retest.attempt_limit = 2
          AND retest.completed_at IS NULL
      )
    )
    OR (
      NEW.revision = 1
      AND (NEW.from_state <> 'not_started' OR NEW.to_state <> 'rehearsal_prepared')
    )
    OR (
      NEW.revision = 2
      AND (NEW.from_state <> 'rehearsal_prepared' OR NEW.to_state <> 'rehearsal_recorded')
    )
  THEN
    RAISE EXCEPTION 'CaseProof handoff event does not match current rehearsal state.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.revision = 2 AND NOT EXISTS (
    SELECT 1
    FROM public.caseproof_synthetic_trial_handoff_rehearsal_events previous_event
    WHERE previous_event.workspace_id = NEW.workspace_id
      AND previous_event.user_id = NEW.user_id
      AND previous_event.summary_id = NEW.summary_id
      AND previous_event.lab_directory_entry_id = NEW.lab_directory_entry_id
      AND previous_event.account_kind = NEW.account_kind
      AND previous_event.synthetic = NEW.synthetic
      AND previous_event.attempt = NEW.attempt
      AND previous_event.from_state = 'not_started'
      AND previous_event.to_state = 'rehearsal_prepared'
      AND previous_event.revision = 1
  ) THEN
    RAISE EXCEPTION 'CaseProof handoff event is missing its prior transition.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END
$caseproof$;
