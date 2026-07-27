import { FolderOpen, Play } from "lucide-react";
import type { CaseProofModuleNavigate } from "./CaseProofTypes";

interface CaseProofModuleNavigationProps {
  activeView: "trial" | "reference" | null;
  onNavigate: CaseProofModuleNavigate;
  showTrial: boolean;
}

export function CaseProofModuleNavigation({
  activeView,
  onNavigate,
  showTrial
}: CaseProofModuleNavigationProps) {
  return (
    <div className="caseproof-view-switcher" role="group" aria-label="CaseProof view">
      {showTrial ? (
        <button
          type="button"
          className={activeView === "trial" ? "is-active" : ""}
          aria-pressed={activeView === "trial"}
          onClick={() => onNavigate("trial")}
        >
          <Play size={17} />
          Trial
        </button>
      ) : null}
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
