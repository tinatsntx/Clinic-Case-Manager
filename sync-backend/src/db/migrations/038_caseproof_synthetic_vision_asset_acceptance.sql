CREATE TABLE IF NOT EXISTS caseproof_synthetic_vision_asset_acceptances (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo'),
  synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  fixture_set_version text NOT NULL CHECK (fixture_set_version = 'caseproof.syntheticDentalEvidenceFixtures.v2.4'),
  asset_manifest_sha256 text NOT NULL CHECK (asset_manifest_sha256 ~ '^[a-f0-9]{64}$'),
  fixture_count integer NOT NULL DEFAULT 4 CHECK (fixture_count = 4),
  asset_count integer NOT NULL DEFAULT 20 CHECK (asset_count = 20),
  asset_acceptable_count integer NOT NULL CHECK (asset_acceptable_count >= 0),
  asset_needs_revision_count integer NOT NULL CHECK (asset_needs_revision_count >= 0),
  asset_not_assessed_count integer NOT NULL CHECK (asset_not_assessed_count >= 0),
  outcome text NOT NULL CHECK (outcome IN ('accepted', 'needs_revision', 'incomplete')),
  owner_attested_asset_assessment boolean NOT NULL CHECK (owner_attested_asset_assessment = TRUE),
  acceptance_scope text NOT NULL DEFAULT 'synthetic_assets_only' CHECK (acceptance_scope = 'synthetic_assets_only'),
  evidence_basis text NOT NULL DEFAULT 'owner_attested_aggregate_manifest_bound' CHECK (evidence_basis = 'owner_attested_aggregate_manifest_bound'),
  unfamiliar_user_validation text NOT NULL DEFAULT 'not_claimed' CHECK (unfamiliar_user_validation = 'not_claimed'),
  outside_lab_validation text NOT NULL DEFAULT 'not_claimed' CHECK (outside_lab_validation = 'not_claimed'),
  production text NOT NULL DEFAULT 'closed' CHECK (production = 'closed'),
  phi text NOT NULL DEFAULT 'excluded' CHECK (phi = 'excluded'),
  recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT caseproof_synthetic_vision_asset_acceptances_counts
    CHECK (asset_acceptable_count + asset_needs_revision_count + asset_not_assessed_count = asset_count),
  CONSTRAINT caseproof_synthetic_vision_asset_acceptances_outcome_shape
    CHECK (
      (outcome = 'accepted' AND asset_acceptable_count = 20 AND asset_needs_revision_count = 0 AND asset_not_assessed_count = 0) OR
      (outcome = 'needs_revision' AND asset_needs_revision_count > 0 AND asset_not_assessed_count = 0) OR
      (outcome = 'incomplete' AND asset_not_assessed_count > 0)
    ),
  CONSTRAINT caseproof_synthetic_vision_asset_acceptances_account_fk
    FOREIGN KEY (account_id, account_kind, synthetic)
    REFERENCES caseproof_accounts (id, kind, synthetic)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS caseproof_synthetic_vision_asset_acceptances_account_fixture_idx
  ON caseproof_synthetic_vision_asset_acceptances (account_id, fixture_set_version);
