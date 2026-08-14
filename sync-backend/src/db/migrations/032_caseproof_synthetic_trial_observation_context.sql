ALTER TABLE caseproof_synthetic_trial_observations
  ADD COLUMN IF NOT EXISTS facilitated_session_context text NOT NULL DEFAULT 'not_recorded';

ALTER TABLE caseproof_synthetic_trial_observations
  DROP CONSTRAINT IF EXISTS caseproof_synthetic_trial_observation_observation_version_check;
ALTER TABLE caseproof_synthetic_trial_observations
  DROP CONSTRAINT IF EXISTS caseproof_synthetic_trial_observations_observation_version_check;
ALTER TABLE caseproof_synthetic_trial_observations
  ADD CONSTRAINT caseproof_synthetic_trial_observations_observation_version_check
    CHECK (observation_version IN (1, 2));

ALTER TABLE caseproof_synthetic_trial_observations
  DROP CONSTRAINT IF EXISTS caseproof_synthetic_trial_observations_context_shape;
ALTER TABLE caseproof_synthetic_trial_observations
  ADD CONSTRAINT caseproof_synthetic_trial_observations_context_shape
    CHECK (
      (observation_version = 1 AND facilitated_session_context = 'not_recorded') OR
      (
        observation_version = 2 AND
        facilitated_session_context IN (
          'unfamiliar_dental_tester_observed',
          'assisted_rehearsal'
        )
      )
    );

ALTER TABLE caseproof_synthetic_trial_follow_up_retests
  ADD COLUMN IF NOT EXISTS facilitated_session_context text NOT NULL DEFAULT 'not_recorded';

ALTER TABLE caseproof_synthetic_trial_follow_up_retests
  DROP CONSTRAINT IF EXISTS caseproof_synthetic_trial_foll_source_observation_version_check;
ALTER TABLE caseproof_synthetic_trial_follow_up_retests
  DROP CONSTRAINT IF EXISTS caseproof_synthetic_trial_follow_up_retests_source_observation_version_check;
ALTER TABLE caseproof_synthetic_trial_follow_up_retests
  ADD CONSTRAINT caseproof_synthetic_trial_follow_up_retests_source_observation_version_check
    CHECK (source_observation_version IN (1, 2));

ALTER TABLE caseproof_synthetic_trial_follow_up_retests
  DROP CONSTRAINT IF EXISTS caseproof_synthetic_trial_follow_up_retests_context_shape;
ALTER TABLE caseproof_synthetic_trial_follow_up_retests
  ADD CONSTRAINT caseproof_synthetic_trial_follow_up_retests_context_shape
    CHECK (
      (source_observation_version = 1 AND facilitated_session_context = 'not_recorded') OR
      (
        source_observation_version = 2 AND
        facilitated_session_context IN (
          'unfamiliar_dental_tester_observed',
          'assisted_rehearsal'
        )
      )
    );
