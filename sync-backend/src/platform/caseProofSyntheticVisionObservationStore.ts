export const CASEPROOF_SYNTHETIC_VISION_OBSERVATION_SCHEMA_VERSION = 1 as const;
export const CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION =
  "caseproof.syntheticDentalEvidenceFixtures.v2.4" as const;

export type CaseProofSyntheticVisionObservationSessionContext =
  | "unfamiliar_dental_tester_observed"
  | "assisted_rehearsal";

export interface CaseProofSyntheticVisionObservationInput {
  schemaVersion: 1;
  fixtureSetVersion: typeof CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION;
  sessionContext: CaseProofSyntheticVisionObservationSessionContext;
  assetAssessmentCounts: {
    acceptable: number;
    needsRevision: number;
    notAssessed: number;
  };
  comprehensionAssessmentCounts: {
    demonstrated: number;
    needsReview: number;
    notAssessed: number;
  };
  sessionConditions: {
    participantControlledBrowser: true;
    visibleGuidanceOnly: true;
    syntheticDataOnly: true;
    ownerAttestedObservedSession: true;
  };
}

export interface CaseProofSyntheticVisionObservationReceipt
  extends CaseProofSyntheticVisionObservationInput {
  receiptId: string;
  fixtureCount: 4;
  assetCount: 20;
  status: "recorded" | "closed_synthetic_only";
  revision: 1 | 2;
  recordedAt: string;
  closedAt: string | null;
  observationScope: "facilitated_internal_synthetic";
  independentHumanIdentity: "not_proven";
  outsideLabValidation: "not_claimed";
  approval: "not_granted";
  production: "closed";
  phi: "excluded";
  evidenceBasis: "owner_attested_aggregate_only";
  workflowCompletionProof: "not_server_verified";
}

export type CaseProofSyntheticVisionObservationLookupResult =
  | { kind: "ready"; receipt: CaseProofSyntheticVisionObservationReceipt | null }
  | { kind: "not_found" | "ambiguous" | "unavailable" };

export type CaseProofSyntheticVisionObservationWriteResult =
  | { kind: "saved" | "existing" | "closed"; receipt: CaseProofSyntheticVisionObservationReceipt }
  | { kind: "not_found" | "ambiguous" | "stale" | "unavailable" };

export type CaseProofSyntheticVisionObservationScopePreparationResult =
  | { kind: "created" | "ready" }
  | { kind: "ambiguous" | "unavailable" };

export interface CaseProofSyntheticVisionAssetAcceptanceInput {
  schemaVersion: 1;
  fixtureSetVersion: typeof CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION;
  assetManifestSha256: string;
  assetAssessmentCounts: {
    acceptable: number;
    needsRevision: number;
    notAssessed: number;
  };
  ownerAttestedAssetAssessment: true;
}

export interface CaseProofSyntheticVisionAssetAcceptanceReceipt
  extends CaseProofSyntheticVisionAssetAcceptanceInput {
  receiptId: string;
  fixtureCount: 4;
  assetCount: 20;
  outcome: "accepted" | "needs_revision" | "incomplete";
  recordedAt: string;
  acceptanceScope: "synthetic_assets_only";
  evidenceBasis: "owner_attested_aggregate_manifest_bound";
  unfamiliarUserValidation: "not_claimed";
  outsideLabValidation: "not_claimed";
  production: "closed";
  phi: "excluded";
}

export type CaseProofSyntheticVisionAssetAcceptanceLookupResult =
  | { kind: "ready"; receipt: CaseProofSyntheticVisionAssetAcceptanceReceipt | null }
  | { kind: "not_found" | "ambiguous" | "unavailable" };

export type CaseProofSyntheticVisionAssetAcceptanceWriteResult =
  | { kind: "saved" | "existing"; receipt: CaseProofSyntheticVisionAssetAcceptanceReceipt }
  | { kind: "not_found" | "ambiguous" | "stale" | "unavailable" };

export interface CaseProofSyntheticVisionObservationStore {
  prepareForActor(actorId: string): Promise<CaseProofSyntheticVisionObservationScopePreparationResult>;
  getLatestForActor(actorId: string): Promise<CaseProofSyntheticVisionObservationLookupResult>;
  recordForActor(
    actorId: string,
    input: CaseProofSyntheticVisionObservationInput
  ): Promise<CaseProofSyntheticVisionObservationWriteResult>;
  closeForActor(
    actorId: string,
    receiptId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticVisionObservationWriteResult>;
  getAssetAcceptanceForActor?(
    actorId: string
  ): Promise<CaseProofSyntheticVisionAssetAcceptanceLookupResult>;
  recordAssetAcceptanceForActor?(
    actorId: string,
    input: CaseProofSyntheticVisionAssetAcceptanceInput
  ): Promise<CaseProofSyntheticVisionAssetAcceptanceWriteResult>;
}
