import { ArrowRight, BookOpen, CheckCircle2 } from "lucide-react";
import { StatusPill } from "../../components/StatusPill";
import { CaseProofModuleNavigation } from "./CaseProofModuleNavigation";
import type { CaseProofModuleNavigate } from "./CaseProofTypes";

interface CaseProofHomePageProps {
  onNavigate: CaseProofModuleNavigate;
  showTrial: boolean;
  readinessAvailable: boolean;
}

export function CaseProofHomePage({
  onNavigate,
  showTrial,
  readinessAvailable
}: CaseProofHomePageProps) {
  return (
    <div className="page-stack caseproof-module">
      <header className="page-header">
        <div>
          <span className="eyebrow-label">Clinic-to-lab packet readiness</span>
          <h1>CaseProof</h1>
          <p>Check that every lab case is complete before it ships.</p>
        </div>
        <StatusPill tone="good">Available</StatusPill>
      </header>

      <CaseProofModuleNavigation activeView={null} onNavigate={onNavigate} showTrial={showTrial} />

      <section className="content-band caseproof-value-card" aria-labelledby="caseproof-value-heading">
        <div>
          <span className="eyebrow-label">The job</span>
          <h2 id="caseproof-value-heading">Catch missing lab-case information before handoff</h2>
          <p>
            Open a CDL case to see its required packet items, what is present, and what still needs attention.
            CaseProof does not send or upload anything.
          </p>
        </div>
        <div className="caseproof-value-actions">
          {showTrial ? (
            <button type="button" className="primary-button" onClick={() => onNavigate("internal-test")}>
              Run Internal Synthetic Test <ArrowRight size={17} />
            </button>
          ) : null}
          <button type="button" onClick={() => onNavigate("reference")}>
            <BookOpen size={17} /> How it works
          </button>
        </div>
      </section>

      <section className="caseproof-simple-grid" aria-label="CaseProof capabilities">
        <article>
          <CheckCircle2 size={21} aria-hidden="true" />
          <h2>Open a CDL case</h2>
          <p>
            {readinessAvailable
              ? "The readiness checklist appears on each supported case."
              : "Packet readiness is not enabled for real cases yet."}
          </p>
        </article>
        <article>
          <CheckCircle2 size={21} aria-hidden="true" />
          <h2>Fix the gaps</h2>
          <p>Missing items are named in plain language so staff know what to review.</p>
        </article>
        <article>
          <CheckCircle2 size={21} aria-hidden="true" />
          <h2>Print the cover sheet</h2>
          <p>Print a one-page readiness summary and keep using the clinic's current handoff process.</p>
        </article>
      </section>
    </div>
  );
}
