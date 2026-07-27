import type { ApiClient } from "../../api/client";
import type { CaseProofRuntimePostureState } from "../../domain/caseProofRuntimePosture";
import type {
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CaseProofSyntheticTrialLabRoute
} from "../../types";

export type CaseProofModuleView = "guided" | "reference";
export type CaseProofModuleRouteView = "home" | "trial" | "reference";

export type CaseProofTrialWorkspaceClient = Pick<
  ApiClient,
  | "getCaseProofSyntheticTrialWorkspace"
  | "acceptCaseProofSyntheticTrialInvitation"
  | "createCaseProofSyntheticTrialWorkspace"
  | "resetCaseProofSyntheticTrialWorkspace"
> &
  Partial<
    Pick<
      ApiClient,
      | "getCaseProofSyntheticTrialInvitation"
      | "getCaseProofSyntheticTrialWorkspaceSnapshot"
      | "getCaseProofSyntheticTrialOnboardingProgress"
      | "getCaseProofSyntheticTrialParticipantReportBack"
      | "getCaseProofSyntheticTrialReportBack"
      | "getCaseProofSyntheticTrialInvitePreview"
      | "getCaseProofSyntheticTrialCaseSummaries"
      | "createCaseProofSyntheticTrialInvitation"
      | "revokeCaseProofSyntheticTrialInvitation"
      | "replaceCaseProofSyntheticTrialInvitation"
      | "saveCaseProofSyntheticTrialOnboardingProgress"
      | "saveCaseProofSyntheticTrialReportBack"
      | "saveCaseProofSyntheticTrialEvaluationReceipt"
      | "getCaseProofSyntheticTrialReviewProgress"
      | "saveCaseProofSyntheticTrialReviewProgress"
      | "getCaseProofSyntheticTrialHandoffRehearsals"
      | "saveCaseProofSyntheticTrialHandoffRehearsal"
    >
  >;

export interface CaseProofPageProps {
  backendConnected: boolean;
  backendService: string | null;
  accountScopes: CaseProofAccountScope[] | null;
  labDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  labDirectoryError: boolean;
  syntheticTrialLabRoute?: CaseProofSyntheticTrialLabRoute | null;
  syntheticTrialLabRouteError?: boolean;
  runtimePosture?: CaseProofRuntimePostureState;
  lastRefreshedAt: string | null;
  webBuildLabel: string;
  onOpenSettings: () => void;
  trialWorkspaceClient?: CaseProofTrialWorkspaceClient;
  trialWorkspaceActorKey?: string | null;
  canManageTrialWorkspace?: boolean;
  onRefreshReadiness?: () => Promise<void>;
  syntheticDraftPersistenceEnabled?: boolean;
  syntheticDraftStorage?: Storage | null;
  syntheticFollowUpRecoveryStorage?: Storage | null;
  initialView?: CaseProofModuleView;
  onViewChange?: (view: CaseProofModuleView) => void;
  onOpenReference?: () => void;
}

export interface CaseProofModulePageProps extends CaseProofPageProps {
  view: CaseProofModuleRouteView;
  onNavigate: (view: CaseProofModuleRouteView) => void;
}
