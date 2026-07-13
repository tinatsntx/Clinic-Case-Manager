CREATE UNIQUE INDEX IF NOT EXISTS caseproof_lab_directory_entries_id_creator_synthetic_unique
  ON caseproof_lab_directory_entries (id, created_by_account_id, synthetic);

CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_handoff_rehearsals (
  workspace_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  user_id text NOT NULL CHECK (length(user_id) BETWEEN 1 AND 160),
  summary_id uuid NOT NULL,
  lab_directory_entry_id uuid NOT NULL,
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 2),
  state text NOT NULL CHECK (state IN ('rehearsal_prepared', 'rehearsal_recorded')),
  follow_up_required boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, user_id, summary_id),
  CONSTRAINT caseproof_synthetic_trial_handoff_rehearsals_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_handoff_rehearsals_summary_fk
    FOREIGN KEY (workspace_id, summary_id)
    REFERENCES caseproof_synthetic_trial_case_summaries (workspace_id, summary_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_handoff_rehearsals_lab_fk
    FOREIGN KEY (lab_directory_entry_id, workspace_id, synthetic)
    REFERENCES caseproof_lab_directory_entries (id, created_by_account_id, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_handoff_rehearsals_state_revision CHECK (
    (state = 'rehearsal_prepared' AND revision = 1) OR
    (state = 'rehearsal_recorded' AND revision = 2)
  )
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_handoff_rehearsals_workspace_user_idx
  ON caseproof_synthetic_trial_handoff_rehearsals (workspace_id, user_id, summary_id);

CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_handoff_rehearsal_events (
  event_id bigserial PRIMARY KEY,
  workspace_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  user_id text NOT NULL CHECK (length(user_id) BETWEEN 1 AND 160),
  summary_id uuid NOT NULL,
  lab_directory_entry_id uuid NOT NULL,
  from_state text NOT NULL CHECK (from_state IN ('not_started', 'rehearsal_prepared')),
  to_state text NOT NULL CHECK (to_state IN ('rehearsal_prepared', 'rehearsal_recorded')),
  follow_up_required boolean NOT NULL,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 2),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT caseproof_synthetic_trial_handoff_rehearsal_events_workspace_fk
    FOREIGN KEY (workspace_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_handoff_rehearsal_events_summary_fk
    FOREIGN KEY (workspace_id, summary_id)
    REFERENCES caseproof_synthetic_trial_case_summaries (workspace_id, summary_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_handoff_rehearsal_events_lab_fk
    FOREIGN KEY (lab_directory_entry_id, workspace_id, synthetic)
    REFERENCES caseproof_lab_directory_entries (id, created_by_account_id, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT caseproof_synthetic_trial_handoff_rehearsal_events_transition CHECK (
    (
      from_state = 'not_started'
      AND to_state = 'rehearsal_prepared'
      AND revision = 1
    ) OR (
      from_state = 'rehearsal_prepared'
      AND to_state = 'rehearsal_recorded'
      AND revision = 2
    )
  ),
  CONSTRAINT caseproof_handoff_event_actor_packet_revision_unique
    UNIQUE (workspace_id, user_id, summary_id, revision)
);

CREATE INDEX IF NOT EXISTS caseproof_synthetic_trial_handoff_rehearsal_events_workspace_user_idx
  ON caseproof_synthetic_trial_handoff_rehearsal_events (
    workspace_id,
    user_id,
    summary_id,
    revision
  );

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

CREATE OR REPLACE FUNCTION public.caseproof_block_handoff_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $caseproof$
BEGIN
  RAISE EXCEPTION 'CaseProof handoff transition events are append-only.'
    USING ERRCODE = '55000';
END
$caseproof$;

DROP TRIGGER IF EXISTS caseproof_handoff_event_insert_guard
  ON public.caseproof_synthetic_trial_handoff_rehearsal_events;
CREATE TRIGGER caseproof_handoff_event_insert_guard
  BEFORE INSERT ON public.caseproof_synthetic_trial_handoff_rehearsal_events
  FOR EACH ROW
  EXECUTE FUNCTION public.caseproof_enforce_handoff_event_insert();

DROP TRIGGER IF EXISTS caseproof_handoff_event_append_only
  ON public.caseproof_synthetic_trial_handoff_rehearsal_events;
CREATE TRIGGER caseproof_handoff_event_append_only
  BEFORE UPDATE OR DELETE ON public.caseproof_synthetic_trial_handoff_rehearsal_events
  FOR EACH ROW
  EXECUTE FUNCTION public.caseproof_block_handoff_event_mutation();

DROP TRIGGER IF EXISTS caseproof_handoff_event_no_truncate
  ON public.caseproof_synthetic_trial_handoff_rehearsal_events;
CREATE TRIGGER caseproof_handoff_event_no_truncate
  BEFORE TRUNCATE ON public.caseproof_synthetic_trial_handoff_rehearsal_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.caseproof_block_handoff_event_mutation();
