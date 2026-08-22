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

export interface CaseProofSyntheticVisionDemoClient {
  listFixtures: () => Promise<{ fixtures: SyntheticVisionFixture[] }>;
  reviewFixture: (fixtureId: string) => Promise<SyntheticVisionReview>;
  loadAsset: (fixtureId: string, assetId: string) => Promise<string>;
}
