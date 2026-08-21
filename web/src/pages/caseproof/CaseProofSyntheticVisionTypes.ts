export type SyntheticVisionConfidenceBand = "low" | "medium" | "high" | "not_applicable";
export type SyntheticVisionPresence = "present" | "missing" | "unclear" | "not_applicable" | "not_reviewed";
export type SyntheticVisionHumanDecision = "confirm" | "missing" | "unclear" | "not_applicable";

export interface SyntheticVisionFixtureAsset {
  assetId: string;
  evidenceId: string;
  mediaType: "image/png";
}

export interface SyntheticVisionFixture {
  fixtureId: string;
  packetLabel: string;
  caseTypeLabel: string;
  assetVersion: string;
  assets: SyntheticVisionFixtureAsset[];
}

export interface SyntheticVisionFieldSuggestion {
  fieldKey: string;
  label: string;
  value: string;
  evidenceId: string;
  evidenceIds?: string[];
  confidenceBand: SyntheticVisionConfidenceBand;
  required: boolean;
}

export interface SyntheticVisionObservation {
  observationKey: string;
  requirementKey: string;
  label: string;
  evidenceCategory: string;
  evidenceId: string;
  evidenceIds?: string[];
  presence: SyntheticVisionPresence;
  confidenceBand: SyntheticVisionConfidenceBand;
  reasonCode: string;
  required: boolean;
}

export interface SyntheticVisionReview {
  schemaVersion: "caseproof.syntheticVisionReview.v1";
  fixtureId: string;
  assetVersion: string;
  fieldSuggestions: SyntheticVisionFieldSuggestion[];
  observations: SyntheticVisionObservation[];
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
