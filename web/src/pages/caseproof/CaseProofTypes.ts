import type { ApiClient } from "../../api/client";
import type { CaseProofRuntimePostureState } from "../../domain/caseProofRuntimePosture";
import type {
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CaseProofSyntheticTrialLabRoute,
  Role
} from "../../types";
import type { CaseProofSyntheticVisionDemoClient } from "./CaseProofSyntheticVisionTypes";
import type { ImprovementEventDraft } from "../../improvement/sessionImprovementOutbox";

export type CaseProofModuleView = "guided" | "reference";
export type CaseProofModuleRouteView = "home" | "internal-test" | "trial" | "reference";
export type CaseProofModuleNavigate = (
  view: CaseProofModuleRouteView,
  options?: { replace?: boolean }
) => void;
export interface CaseProofTrialWorkspaceAccess {
  actorKey: string | null;
  status: "loading" | "none" | "active" | "unavailable";
  membershipRole?: "owner" | "operator";
}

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
      | "saveCaseProofSyntheticTrialObservation"
      | "getCaseProofSyntheticTrialFollowUpRetest"
      | "prepareCaseProofSyntheticTrialFollowUpRetest"
      | "getCaseProofSyntheticTrialReviewProgress"
      | "saveCaseProofSyntheticTrialReviewProgress"
      | "getCaseProofSyntheticTrialMissingInformationResolution"
      | "saveCaseProofSyntheticTrialMissingInformationResolution"
      | "getCaseProofSyntheticTrialProductionHoldChoice"
      | "saveCaseProofSyntheticTrialProductionHoldChoice"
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
  onRefreshReadiness?: (options?: { preserveAuthorization?: boolean }) => Promise<void>;
  syntheticDraftPersistenceEnabled?: boolean;
  syntheticDraftStorage?: Storage | null;
  syntheticFollowUpRecoveryStorage?: Storage | null;
  initialView?: CaseProofModuleView;
  onViewChange?: (view: CaseProofModuleView) => void;
  onOpenReference?: () => void;
  internalSyntheticTestMode?: boolean;
  browserDemoOnly?: boolean;
}

export interface CaseProofModulePageProps extends CaseProofPageProps {
  accountScopesActorKey: string | null;
  accountScopesLoaded: boolean;
  actorRole: Role;
  trialWorkspaceAccess: CaseProofTrialWorkspaceAccess;
  view: CaseProofModuleRouteView;
  onNavigate: CaseProofModuleNavigate;
  browserDemoEnabled?: boolean;
  syntheticVisionDemoEnabled?: boolean;
  syntheticVisionClient?: CaseProofSyntheticVisionDemoClient;
  onImprovementEvent?: (event: ImprovementEventDraft) => void;
}
