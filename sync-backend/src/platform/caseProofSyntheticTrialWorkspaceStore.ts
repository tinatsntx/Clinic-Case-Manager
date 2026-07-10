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

export interface CaseProofSyntheticTrialWorkspaceStore {
  getForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceLookupResult>;
  createForActor(actorId: string): Promise<CaseProofSyntheticTrialWorkspaceCreateResult>;
  resetForActor(
    actorId: string,
    expectedWorkspaceId: string
  ): Promise<CaseProofSyntheticTrialWorkspaceResetResult>;
}

export type ClosableCaseProofSyntheticTrialWorkspaceStore = CaseProofSyntheticTrialWorkspaceStore & {
  close?: () => Promise<void>;
};
