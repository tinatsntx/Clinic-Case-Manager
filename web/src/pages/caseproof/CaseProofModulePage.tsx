import { useEffect } from "react";
import { CaseProofHomePage } from "./CaseProofHomePage";
import { CaseProofReferencePage } from "./CaseProofReferencePage";
import { CaseProofStateCard } from "./CaseProofStateCard";
import { CaseProofTrialPage } from "./CaseProofTrialPage";
import type { CaseProofModulePageProps } from "./CaseProofTypes";

export type { CaseProofModuleRouteView } from "./CaseProofTypes";

export function CaseProofModulePage({
  view,
  onNavigate,
  backendConnected,
  runtimePosture,
  onOpenSettings,
  onRefreshReadiness,
  ...trialProps
}: CaseProofModulePageProps) {
  const readinessAvailable = runtimePosture?.gates.packetReadinessEnabled ?? false;
  const trialAvailable = runtimePosture?.gates.syntheticTrialWorkspaceEnabled ?? false;

  useEffect(() => {
    if (backendConnected && runtimePosture && view === "home" && trialAvailable && !readinessAvailable) {
      onNavigate("trial");
    }
  }, [backendConnected, onNavigate, readinessAvailable, runtimePosture, trialAvailable, view]);

  // The compact explanation is useful even when runtime capabilities are
  // offline or disabled, and must stay available at its deep link.
  if (view === "reference") {
    return <CaseProofReferencePage onNavigate={onNavigate} />;
  }

  if (!backendConnected || runtimePosture === null) {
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

  if (!readinessAvailable && !trialAvailable) {
    return (
      <CaseProofStateCard
        title="CaseProof is not turned on in this workspace yet"
        detail="When enabled, it checks lab-case packets for missing information before handoff."
        actionLabel="Open settings"
        onAction={onOpenSettings}
      />
    );
  }

  if (view === "trial" || (trialAvailable && !readinessAvailable)) {
    if (!trialAvailable) {
      return (
        <CaseProofStateCard
          title="The sample trial is not enabled"
          detail="Real-case packet readiness can still be used from an eligible CDL case."
          actionLabel="Open settings"
          onAction={onOpenSettings}
        />
      );
    }
    return (
      <CaseProofTrialPage
        {...trialProps}
        backendConnected={backendConnected}
        runtimePosture={runtimePosture}
        onOpenSettings={onOpenSettings}
        onRefreshReadiness={onRefreshReadiness}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <CaseProofHomePage
      onNavigate={onNavigate}
      trialAvailable={trialAvailable}
      readinessAvailable={readinessAvailable}
    />
  );
}
