import { useEffect } from "react";
import { webConfig } from "../../config";
import { CaseProofHomePage } from "./CaseProofHomePage";
import { CaseProofReferencePage } from "./CaseProofReferencePage";
import { CaseProofStateCard } from "./CaseProofStateCard";
import { CaseProofSyntheticVisionDemo } from "./CaseProofSyntheticVisionDemo";
import { CaseProofTrialPage } from "./CaseProofTrialPage";
import type { CaseProofModulePageProps } from "./CaseProofTypes";

export type { CaseProofModuleRouteView } from "./CaseProofTypes";

export function CaseProofModulePage({
  accountScopesActorKey,
  accountScopesLoaded,
  actorRole,
  trialWorkspaceAccess,
  view,
  onNavigate,
  backendConnected,
  runtimePosture,
  onOpenSettings,
  onRefreshReadiness,
  browserDemoEnabled = webConfig.caseProofBrowserDemoEnabled,
  syntheticVisionDemoEnabled = webConfig.caseProofSyntheticVisionDemoEnabled,
  syntheticVisionClient,
  onImprovementEvent,
  ...trialProps
}: CaseProofModulePageProps) {
  const readinessAvailable = runtimePosture?.gates.packetReadinessEnabled ?? false;
  const trialAvailable = runtimePosture?.gates.syntheticTrialWorkspaceEnabled ?? false;
  const syntheticVisionAvailable = Boolean(
    syntheticVisionDemoEnabled && actorRole === "admin" && syntheticVisionClient
  );
  const browserDemoOnly =
    !syntheticVisionAvailable &&
    browserDemoEnabled &&
    (runtimePosture === null || runtimePosture?.environment === "production_closed");
  const trialEntryAvailable = trialAvailable || browserDemoOnly || syntheticVisionAvailable;
  const trialWorkspaceActorKey = trialProps.trialWorkspaceActorKey ?? null;
  const accountScopesCurrent = accountScopesActorKey === trialWorkspaceActorKey;
  const managesCaseProofAccount = Boolean(
    accountScopesCurrent &&
    trialWorkspaceActorKey &&
      trialProps.accountScopes?.some(
        (scope) =>
          scope.userId === trialWorkspaceActorKey &&
          (scope.membershipRole === "owner" || scope.membershipRole === "admin")
      )
  );
  const currentWorkspaceStatus =
    trialWorkspaceAccess.actorKey === trialWorkspaceActorKey
      ? trialWorkspaceAccess.status
      : "loading";
  const activeTrialWorkspace = currentWorkspaceStatus === "active";
  const syntheticTrialEntry =
    trialEntryAvailable &&
    actorRole === "operator" &&
    accountScopesCurrent &&
    accountScopesLoaded &&
    Array.isArray(trialProps.accountScopes) &&
    trialProps.accountScopes.length === 0 &&
    runtimePosture !== null &&
    runtimePosture !== undefined &&
    (runtimePosture.environment === "local_development" ||
      runtimePosture.environment === "test" ||
      runtimePosture.environment === "synthetic_staging");
  const trialAccess =
    actorRole === "admin" ||
    managesCaseProofAccount ||
    activeTrialWorkspace ||
    syntheticTrialEntry
      ? "allowed"
      : runtimePosture === undefined || runtimePosture === null
        ? "checking"
        : !accountScopesLoaded || currentWorkspaceStatus === "loading"
          ? "checking"
          : "denied";
  const showTrial = trialEntryAvailable && trialAccess === "allowed";
  const clinicAudience = actorRole !== "admin" && trialAccess !== "allowed";

  useEffect(() => {
    if (
      clinicAudience &&
      trialAccess === "denied" &&
      (view === "trial" || view === "internal-test" || (view === "home" && !readinessAvailable))
    ) {
      onNavigate(readinessAvailable ? "home" : "reference", { replace: true });
    }
    // CaseProof never opens the sample trial on its own. The demo sandbox is a
    // deliberate choice from Home, so clinic staff are not dropped into
    // workspace-lifecycle language they have no reason to see.
  }, [clinicAudience, onNavigate, readinessAvailable, trialAccess, view]);

  // The compact explanation is useful even when runtime capabilities are
  // offline or disabled, and must stay available at its deep link.
  if (view === "reference") {
    return <CaseProofReferencePage onNavigate={onNavigate} showTrial={showTrial} />;
  }

  if (!backendConnected || (runtimePosture === null && !browserDemoOnly && !syntheticVisionAvailable)) {
    return (
      <CaseProofStateCard
        title="CaseProof is temporarily unavailable"
        detail="The last loaded case view is unchanged. Check the connection and try again."
        actionLabel="Retry"
        onAction={() => void onRefreshReadiness?.()}
      />
    );
  }

  if (runtimePosture === undefined) {
    return (
      <CaseProofStateCard
        title="Checking CaseProof availability"
        detail="This takes a moment. No case data is changed while availability is checked."
        actionLabel="Check again"
        loading
        onAction={() => void onRefreshReadiness?.()}
      />
    );
  }

  if (clinicAudience && (view === "trial" || view === "internal-test")) {
    if (!readinessAvailable) {
      return <CaseProofReferencePage onNavigate={onNavigate} showTrial={false} />;
    }
    return (
      <CaseProofHomePage
        onNavigate={onNavigate}
        showTrial={false}
        readinessAvailable={readinessAvailable}
      />
    );
  }

  if (!readinessAvailable && !trialEntryAvailable) {
    if (clinicAudience) {
      return <CaseProofReferencePage onNavigate={onNavigate} showTrial={false} />;
    }
    return (
      <CaseProofStateCard
        title="CaseProof is not turned on in this workspace yet"
        detail="When enabled, it checks lab-case packets for missing information before handoff."
        actionLabel="Open settings"
        onAction={onOpenSettings}
      />
    );
  }

  if (clinicAudience && !readinessAvailable) {
    return <CaseProofReferencePage onNavigate={onNavigate} showTrial={false} />;
  }

  if (view === "trial" || view === "internal-test") {
    if (!trialEntryAvailable) {
      return (
        <CaseProofStateCard
          title="The sample trial is not enabled"
          detail="Real-case packet readiness can still be used from an eligible CDL case."
          actionLabel="Open settings"
          onAction={onOpenSettings}
        />
      );
    }
    // The AI evidence review owns the Trial view. The Internal Synthetic Test
    // keeps its own workspace flow whenever that runtime is on, so an admin is
    // never routed into the vision screen (and its provider dependency) from
    // the "Run Internal Synthetic Test" entry.
    const openSyntheticVision =
      syntheticVisionAvailable && (view === "trial" || !trialAvailable);
    if (openSyntheticVision && syntheticVisionClient) {
      return (
        <CaseProofSyntheticVisionDemo
          client={syntheticVisionClient}
          onImprovementEvent={onImprovementEvent}
          onExit={() => onNavigate("home")}
        />
      );
    }
    return (
      <CaseProofTrialPage
        {...trialProps}
        backendConnected={backendConnected}
        runtimePosture={runtimePosture}
        trialWorkspaceClient={browserDemoOnly ? undefined : trialProps.trialWorkspaceClient}
        browserDemoOnly={browserDemoOnly}
        onOpenSettings={onOpenSettings}
        onRefreshReadiness={onRefreshReadiness}
        onNavigate={onNavigate}
        internalSyntheticTestMode={view === "internal-test"}
      />
    );
  }

  return (
    <CaseProofHomePage
      onNavigate={onNavigate}
      showTrial={showTrial}
      readinessAvailable={readinessAvailable}
    />
  );
}
