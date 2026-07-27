import { FolderOpen, Play } from "lucide-react";
import type { CaseProofModuleRouteView } from "./CaseProofTypes";

interface CaseProofModuleNavigationProps {
  activeView: "trial" | "reference" | null;
  onNavigate: (view: CaseProofModuleRouteView) => void;
}

export function CaseProofModuleNavigation({
  activeView,
  onNavigate
}: CaseProofModuleNavigationProps) {
  return (
    <div className="caseproof-view-switcher" role="group" aria-label="CaseProof view">
      <button
        type="button"
        className={activeView === "trial" ? "is-active" : ""}
        aria-pressed={activeView === "trial"}
        onClick={() => onNavigate("trial")}
      >
        <Play size={17} />
        Trial
      </button>
      <button
        type="button"
        className={activeView === "reference" ? "is-active" : ""}
        aria-pressed={activeView === "reference"}
        onClick={() => onNavigate("reference")}
      >
        <FolderOpen size={17} />
        Reference
      </button>
    </div>
  );
}
