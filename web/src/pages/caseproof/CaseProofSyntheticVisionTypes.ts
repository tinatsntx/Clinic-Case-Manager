export type SyntheticVisionConfidenceBand = "low" | "medium" | "high" | "not_applicable";
export type SyntheticVisionPresence = "present" | "missing" | "unclear" | "not_applicable" | "not_reviewed";
export type SyntheticVisionReviewState = SyntheticVisionPresence | "consistent" | "conflict" | "not_observed" | "observed";
export type SyntheticVisionHumanDecision = "confirm" | "missing" | "unclear" | "not_applicable";
export type SyntheticVisionCaseType = "single_crown" | "partial_denture" | "implant_crown" | "complete_denture" | "unknown";
export type SyntheticVisionSourceType = "rx_document" | "impression" | "model" | "bite_registration" | "component_evidence" | "unknown";
export type SyntheticVisionArch = "upper" | "lower" | "bite" | "not_applicable" | "unknown";
export type SyntheticVisionRole = "prescription" | "working" | "opposing" | "bite" | "component" | "unknown";

export interface SyntheticVisionRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SyntheticVisionEvidenceRegion {
  evidenceId: string;
  region: SyntheticVisionRegion;
}

export interface SyntheticVisionFixtureAsset {
  assetId: string;
  sourceLabel: string;
  evidenceId: string;
  mediaType: "image/png";
}

export interface SyntheticVisionFixture {
  fixtureId: string;
  packetLabel: string;
  assetVersion: string;
  assets: SyntheticVisionFixtureAsset[];
}

export interface SyntheticVisionRuntimeReadiness {
  schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1";
  status: "ready";
  syntheticOnly: true;
  providerCallMade: false;
}

export interface SyntheticVisionCaseClassification {
  caseType: SyntheticVisionCaseType;
  confidenceBand: SyntheticVisionConfidenceBand;
  evidenceIds: string[];
  evidenceRegions: SyntheticVisionEvidenceRegion[];
  reasonCode: string;
}

export interface SyntheticVisionSourceClassification {
  sourceId: string;
  sourceType: SyntheticVisionSourceType;
  arch: SyntheticVisionArch;
  role: SyntheticVisionRole;
  confidenceBand: SyntheticVisionConfidenceBand;
  evidenceIds: string[];
  evidenceRegions: SyntheticVisionEvidenceRegion[];
  regions: SyntheticVisionRegion[];
}

export interface SyntheticVisionFieldSuggestion {
  fieldKey: string;
  label: string;
  value: string;
  evidenceIds: string[];
  evidenceRegions: SyntheticVisionEvidenceRegion[];
  confidenceBand: SyntheticVisionConfidenceBand;
  required: boolean;
  regions: SyntheticVisionRegion[];
}

export interface SyntheticVisionReviewItem {
  itemKey: string;
  requirementKey: string;
  label: string;
  state: SyntheticVisionReviewState;
  confidenceBand: SyntheticVisionConfidenceBand;
  reasonCode: string;
  evidenceIds: string[];
  evidenceRegions: SyntheticVisionEvidenceRegion[];
  required: boolean;
  regions: SyntheticVisionRegion[];
}

export interface SyntheticVisionReview {
  schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2";
  fixtureId: string;
  assetVersion: string;
  classification: SyntheticVisionCaseClassification;
  sourceClassifications: SyntheticVisionSourceClassification[];
  fieldSuggestions: SyntheticVisionFieldSuggestion[];
  qualityFindings: SyntheticVisionReviewItem[];
  crossChecks: SyntheticVisionReviewItem[];
  requirements: SyntheticVisionReviewItem[];
  status: string;
  providerLabel: string;
  modelLabel: string;
  durationMs: number;
  evaluationBaseline: {
    schemaVersion: string;
    fixtureVersion: string;
    promptVersion: string;
    modelLabel: string;
    modelPolicyVersion: string;
    evaluatorVersion: string;
    configurationVersion: string;
  };
  humanReviewRequired: true;
  autonomousApprovalAllowed: false;
}

export type SyntheticVisionObservationSessionContext =
  | "unfamiliar_dental_tester_observed"
  | "assisted_rehearsal";

export interface SyntheticVisionObservationInput {
  schemaVersion: 1;
  fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4";
  sessionContext: SyntheticVisionObservationSessionContext;
  assetAssessmentCounts: { acceptable: number; needsRevision: number; notAssessed: number };
  comprehensionAssessmentCounts: { demonstrated: number; needsReview: number; notAssessed: number };
  sessionConditions: {
    participantControlledBrowser: true;
    visibleGuidanceOnly: true;
    syntheticDataOnly: true;
    ownerAttestedObservedSession: true;
  };
}

export interface SyntheticVisionObservationReceipt extends SyntheticVisionObservationInput {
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

export type SyntheticVisionObservationAccess =
  | { scopeStatus: "ready"; receipt: SyntheticVisionObservationReceipt | null }
  | { scopeStatus: "missing"; receipt: null };

export interface SyntheticVisionObservationScopePreparation {
  scopeStatus: "ready";
  created: boolean;
  syntheticOnly: true;
  production: "closed";
  phi: "excluded";
}

export interface SyntheticVisionAssetAcceptanceInput {
  schemaVersion: 1;
  fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4";
  assetAssessmentCounts: { acceptable: number; needsRevision: number; notAssessed: number };
  ownerAttestedAssetAssessment: true;
}

export interface SyntheticVisionAssetAcceptanceReceipt
  extends SyntheticVisionAssetAcceptanceInput {
  receiptId: string;
  assetManifestSha256: string;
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

export interface SyntheticVisionTesterAssetAcceptanceEvidence {
  status: "accepted";
  fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4";
  assetManifestSha256: string;
  receipt: {
    receiptId: string;
    recordedAt: string;
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4";
    assetManifestSha256: string;
    assetCount: 20;
    acceptableCount: 20;
    outcome: "accepted";
    ownerAttested: true;
    scope: "synthetic_assets_only";
  };
  receiptSha256: string;
  signatureHmacSha256: string;
}

export interface CaseProofSyntheticVisionDemoClient {
  checkReadiness: () => Promise<SyntheticVisionRuntimeReadiness>;
  listFixtures: () => Promise<{ fixtures: SyntheticVisionFixture[] }>;
  reviewFixture: (fixtureId: string) => Promise<SyntheticVisionReview>;
  loadAsset: (fixtureId: string, assetId: string) => Promise<string>;
  getFacilitatedObservation?: () => Promise<SyntheticVisionObservationAccess>;
  prepareFacilitatedObservationScope?: () => Promise<SyntheticVisionObservationScopePreparation>;
  getAssetAcceptance?: () => Promise<SyntheticVisionAssetAcceptanceReceipt | null>;
  getTesterAdmissionAssetEvidence?: () => Promise<SyntheticVisionTesterAssetAcceptanceEvidence>;
  recordAssetAcceptance?: (
    input: SyntheticVisionAssetAcceptanceInput
  ) => Promise<SyntheticVisionAssetAcceptanceReceipt>;
  recordFacilitatedObservation?: (
    input: SyntheticVisionObservationInput
  ) => Promise<SyntheticVisionObservationReceipt>;
  closeFacilitatedObservation?: (
    receipt: SyntheticVisionObservationReceipt
  ) => Promise<SyntheticVisionObservationReceipt>;
}
