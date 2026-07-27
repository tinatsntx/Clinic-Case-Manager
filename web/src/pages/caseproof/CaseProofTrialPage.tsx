import { lazy, Suspense } from "react";
import type { CaseProofModuleRouteView, CaseProofPageProps } from "./CaseProofTypes";

const CaseProofTrialWorkbench = lazy(async () => {
  const module = await import("./CaseProofTrialWorkbench");
  return { default: module.CaseProofPage };
});

interface CaseProofTrialPageProps extends CaseProofPageProps {
  onNavigate: (view: CaseProofModuleRouteView) => void;
}

export function CaseProofTrialPage({ onNavigate, ...props }: CaseProofTrialPageProps) {
  return (
    <Suspense fallback={<div className="empty-state">Loading the sample trial…</div>}>
      <CaseProofTrialWorkbench
        {...props}
        initialView="guided"
        onOpenReference={() => onNavigate("reference")}
      />
    </Suspense>
  );
}
