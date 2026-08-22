CREATE TABLE IF NOT EXISTS caseproof_synthetic_vision_facilitated_observations (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  fixture_set_version text NOT NULL CHECK (fixture_set_version = 'caseproof.syntheticDentalEvidenceFixtures.v2.4'),
  fixture_count integer NOT NULL DEFAULT 4 CHECK (fixture_count = 4),
  asset_count integer NOT NULL DEFAULT 20 CHECK (asset_count = 20),
  asset_acceptable_count integer NOT NULL CHECK (asset_acceptable_count >= 0),
  asset_needs_revision_count integer NOT NULL CHECK (asset_needs_revision_count >= 0),
  asset_not_assessed_count integer NOT NULL CHECK (asset_not_assessed_count >= 0),
  comprehension_demonstrated_count integer NOT NULL CHECK (comprehension_demonstrated_count >= 0),
  comprehension_needs_review_count integer NOT NULL CHECK (comprehension_needs_review_count >= 0),
  comprehension_not_assessed_count integer NOT NULL CHECK (comprehension_not_assessed_count >= 0),
  session_context text NOT NULL CHECK (session_context IN ('unfamiliar_dental_tester_observed', 'assisted_rehearsal')),
  participant_controlled_browser boolean NOT NULL CHECK (participant_controlled_browser = TRUE),
  visible_guidance_only boolean NOT NULL CHECK (visible_guidance_only = TRUE),
  synthetic_data_only boolean NOT NULL CHECK (synthetic_data_only = TRUE),
  owner_attested_observed_session boolean NOT NULL CHECK (owner_attested_observed_session = TRUE),
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'closed_synthetic_only')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision IN (1, 2)),
  observation_scope text NOT NULL DEFAULT 'facilitated_internal_synthetic' CHECK (observation_scope = 'facilitated_internal_synthetic'),
  independent_human_identity text NOT NULL DEFAULT 'not_proven' CHECK (independent_human_identity = 'not_proven'),
  outside_lab_validation text NOT NULL DEFAULT 'not_claimed' CHECK (outside_lab_validation = 'not_claimed'),
  approval text NOT NULL DEFAULT 'not_granted' CHECK (approval = 'not_granted'),
  production text NOT NULL DEFAULT 'closed' CHECK (production = 'closed'),
  phi text NOT NULL DEFAULT 'excluded' CHECK (phi = 'excluded'),
  evidence_basis text NOT NULL DEFAULT 'owner_attested_aggregate_only' CHECK (evidence_basis = 'owner_attested_aggregate_only'),
  workflow_completion_proof text NOT NULL DEFAULT 'not_server_verified' CHECK (workflow_completion_proof = 'not_server_verified'),
  recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at timestamptz NULL,
  CONSTRAINT caseproof_synthetic_vision_facilitated_observations_asset_counts
    CHECK (asset_acceptable_count + asset_needs_revision_count + asset_not_assessed_count = asset_count),
  CONSTRAINT caseproof_synthetic_vision_facilitated_observations_comprehension_counts
    CHECK (comprehension_demonstrated_count + comprehension_needs_review_count + comprehension_not_assessed_count = 6),
  CONSTRAINT caseproof_synthetic_vision_facilitated_observations_status_shape
    CHECK (
      (status = 'recorded' AND revision = 1 AND closed_at IS NULL) OR
      (status = 'closed_synthetic_only' AND revision = 2 AND closed_at IS NOT NULL AND closed_at >= recorded_at)
    ),
  CONSTRAINT caseproof_synthetic_vision_facilitated_observations_account_fk
    FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS caseproof_synthetic_vision_facilitated_observations_open_account_fixture_idx
  ON caseproof_synthetic_vision_facilitated_observations (account_id, fixture_set_version)
  WHERE status = 'recorded';

CREATE INDEX IF NOT EXISTS caseproof_synthetic_vision_facilitated_observations_account_recorded_idx
  ON caseproof_synthetic_vision_facilitated_observations (account_id, recorded_at DESC, id DESC);
