import { CaseProofModuleNavigation } from "./CaseProofModuleNavigation";
import type { CaseProofModuleNavigate } from "./CaseProofTypes";

const referenceCards = [
  [
    "What CaseProof does",
    "Checks a lab-case packet for missing information before handoff. CaseProof does not send the case."
  ],
  [
    "What makes a packet complete",
    "The checklist shows the case details, restoration requirements, and supporting evidence the receiving lab needs."
  ],
  [
    "Route types",
    "Clinic staff can review and print a cover sheet for the clinic's current handoff process. Connected exchange appears only when enabled."
  ],
  [
    "Is CaseProof on here?",
    "This page shows only the packet-readiness and sample-trial capabilities enabled for the signed-in account."
  ],
  [
    "FAQ",
    "Demo mode uses fictional sample data only. Do not enter patient information in the sample trial."
  ],
  [
    "Support",
    "Contact the Clinic Case Manager owner before entering data, changing workflow, or relying on a route that is not shown."
  ]
] as const;

export function CaseProofReferencePage({
  onNavigate,
  showTrial
}: {
  onNavigate: CaseProofModuleNavigate;
  showTrial: boolean;
}) {
  return (
    <div className="page-stack caseproof-module">
      <header className="page-header">
        <div>
          <span className="eyebrow-label">How it works</span>
          <h1>CaseProof reference</h1>
          <p>What clinic staff need to know about packet readiness.</p>
        </div>
        <button type="button" onClick={() => onNavigate("home")}>
          Back to CaseProof
        </button>
      </header>
      <CaseProofModuleNavigation activeView="reference" onNavigate={onNavigate} showTrial={showTrial} />
      <section className="caseproof-reference-cards" aria-label="CaseProof reference">
        {referenceCards.map(([title, detail]) => (
          <article key={title}>
            <h2>{title}</h2>
            <p>{detail}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
