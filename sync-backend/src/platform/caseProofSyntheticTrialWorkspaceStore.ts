export interface CaseProofSyntheticTrialWorkspaceRecord {
  workspaceId: string;
  accountKind: "demo";
  environment: "demo";
  synthetic: true;
  membershipRole: "owner";
}

export type CaseProofSyntheticTrialWorkspaceLookupResult =
  | { status: "not_found" }
  | { status: "ready"; workspace: CaseProofSyntheticTrialWorkspaceRecord }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialWorkspaceCreateResult =
  | { status: "created" | "existing"; workspace: CaseProofSyntheticTrialWorkspaceRecord }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialWorkspaceResetResult =
  | { status: "reset" }
  | { status: "not_found" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export const CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS = [
  "review-demo-workflow",
  "inspect-packet-readiness",
  "review-closed-actions",
  "identify-next-safe-action"
] as const;

export type CaseProofSyntheticTrialOnboardingStepId =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS)[number];

export interface CaseProofSyntheticTrialOnboardingProgress {
  workspaceId: string;
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[];
  revision: number;
}

export type CaseProofSyntheticTrialOnboardingProgressLookupResult =
  | { status: "not_found" }
  | { status: "ready"; progress: CaseProofSyntheticTrialOnboardingProgress }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export type CaseProofSyntheticTrialOnboardingProgressSaveResult =
  | { status: "saved"; progress: CaseProofSyntheticTrialOnboardingProgress }
  | { status: "not_found" }
  | { status: "stale" }
  | { status: "ambiguous" }
  | { status: "unavailable" };

export interface CaseProofSyntheticTrialWorkspaceStore {
  getForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceLookupResult>;
  createForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceCreateResult>;
  resetForActor(
    actorId: string,
    expectedWorkspaceId: string
  ): Promise<CaseProofSyntheticTrialWorkspaceResetResult>;
  getOnboardingProgressForActor(
    actorId: string
  ): Promise<CaseProofSyntheticTrialOnboardingProgressLookupResult>;
  saveOnboardingProgressForActor(
    actorId: string,
    completedStepIds: readonly string[],
    expectedWorkspaceId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticTrialOnboardingProgressSaveResult>;
}

export type ClosableCaseProofSyntheticTrialWorkspaceStore = CaseProofSyntheticTrialWorkspaceStore & {
  close?: () => Promise<void>;
};
