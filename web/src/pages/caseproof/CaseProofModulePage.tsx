import { lazy, Suspense } from "react";
import { ArrowRight, BookOpen, CheckCircle2, RefreshCw, Settings, ShieldCheck } from "lucide-react";
import type { CaseProofPageProps } from "../CaseProofPage";
import { StatusPill } from "../../components/StatusPill";

const TrialWorkbench = lazy(async () => {
  const module = await import("../CaseProofPage");
  return { default: module.CaseProofPage };
});

export type CaseProofModuleRouteView = "home" | "trial" | "reference";

interface CaseProofModulePageProps extends CaseProofPageProps {
  view: CaseProofModuleRouteView;
  onNavigate: (view: CaseProofModuleRouteView) => void;
}

function StateCard({
  title,
  detail,
  actionLabel,
  onAction,
  loading = false
}: {
  title: string;
  detail: string;
  actionLabel: string;
  onAction: () => void;
  loading?: boolean;
}) {
  return (
    <div className="page-stack caseproof-module">
      <header className="page-header">
        <div>
          <span className="eyebrow-label">Packet readiness</span>
          <h1>CaseProof</h1>
          <p>Check that every lab case is complete before it ships.</p>
        </div>
        <StatusPill tone={loading ? "neutral" : "warn"}>{loading ? "Checking" : "Not available"}</StatusPill>
      </header>
      <section className="content-band caseproof-single-state" aria-label="CaseProof status">
        <ShieldCheck size={28} aria-hidden="true" />
        <div>
          <h2>{title}</h2>
          <p>{detail}</p>
        </div>
        <button type="button" onClick={onAction}>
          {loading ? <RefreshCw size={17} /> : <Settings size={17} />}
          {actionLabel}
        </button>
      </section>
    </div>
  );
}

function CaseProofHome({
  onNavigate,
  trialAvailable,
  readinessAvailable
}: {
  onNavigate: (view: CaseProofModuleRouteView) => void;
  trialAvailable: boolean;
  readinessAvailable: boolean;
}) {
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
          {trialAvailable ? (
            <button type="button" className="primary-button" onClick={() => onNavigate("trial")}>
              See a sample case <ArrowRight size={17} />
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
          <p>{readinessAvailable ? "The readiness checklist appears on each supported case." : "Packet readiness is not enabled for real cases yet."}</p>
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

const referenceCards = [
  ["What is CaseProof?", "A packet-readiness check for lab cases before the clinic hands them off."],
  ["What is in a complete packet?", "Case details, restoration-specific requirements, and the evidence the receiving lab needs."],
  ["What happens today?", "Clinic staff review the checklist and print a cover sheet. CaseProof does not send cases."],
  ["What is demo mode?", "A guided sample using fictional data only. No patient information belongs in the demo."],
  ["What is enabled here?", "The page shows only capabilities that this workspace has turned on."],
  ["Need help?", "Contact the Clinic Case Manager owner before entering data or changing workflow."]
] as const;

function CaseProofReference({ onNavigate }: { onNavigate: (view: CaseProofModuleRouteView) => void }) {
  return (
    <div className="page-stack caseproof-module">
      <header className="page-header">
        <div>
          <span className="eyebrow-label">How it works</span>
          <h1>CaseProof reference</h1>
          <p>What clinic staff need to know about packet readiness.</p>
        </div>
        <button type="button" onClick={() => onNavigate("home")}>Back to CaseProof</button>
      </header>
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

export function CaseProofModulePage({
  view,
  onNavigate,
  backendConnected,
  runtimePosture,
  onOpenSettings,
  onRefreshReadiness,
  ...trialProps
}: CaseProofModulePageProps) {
  if (!backendConnected || runtimePosture === null) {
    return (
      <StateCard
        title="CaseProof is temporarily unavailable"
        detail="The last loaded case view is unchanged. Check the connection and try again."
        actionLabel="Retry"
        onAction={() => void onRefreshReadiness?.()}
      />
    );
  }

  if (runtimePosture === undefined) {
    return (
      <StateCard
        title="Checking CaseProof availability"
        detail="This takes a moment. No case data is changed while availability is checked."
        actionLabel="Check again"
        loading
        onAction={() => void onRefreshReadiness?.()}
      />
    );
  }

  const readinessAvailable = runtimePosture.gates.packetReadinessEnabled;
  const trialAvailable = runtimePosture.gates.syntheticTrialWorkspaceEnabled;
  if (!readinessAvailable && !trialAvailable) {
    return (
      <StateCard
        title="CaseProof is not turned on in this workspace yet"
        detail="When enabled, it checks lab-case packets for missing information before handoff."
        actionLabel="Open settings"
        onAction={onOpenSettings}
      />
    );
  }

  // Existing synthetic-only installations should open directly into the
  // participant workbench. Real-case installations get the smaller,
  // benefit-first module home and six-card reference below.
  if (trialAvailable && !readinessAvailable) {
    return (
      <Suspense fallback={<div className="empty-state">Loading the sample trial…</div>}>
        <TrialWorkbench
          {...trialProps}
          backendConnected={backendConnected}
          runtimePosture={runtimePosture}
          onOpenSettings={onOpenSettings}
          onRefreshReadiness={onRefreshReadiness}
          initialView={view === "reference" ? "reference" : "guided"}
          onViewChange={(nextView) => onNavigate(nextView === "reference" ? "reference" : "trial")}
        />
      </Suspense>
    );
  }

  if (view === "reference") {
    return <CaseProofReference onNavigate={onNavigate} />;
  }

  if (view === "trial") {
    if (!trialAvailable) {
      return (
        <StateCard
          title="The sample trial is not enabled"
          detail="Real-case packet readiness can still be used from an eligible CDL case."
          actionLabel="Open settings"
          onAction={onOpenSettings}
        />
      );
    }
    return (
      <Suspense fallback={<div className="empty-state">Loading the sample trial…</div>}>
        <TrialWorkbench
          {...trialProps}
          backendConnected={backendConnected}
          runtimePosture={runtimePosture}
          onOpenSettings={onOpenSettings}
          onRefreshReadiness={onRefreshReadiness}
          initialView="guided"
          onViewChange={(nextView) => onNavigate(nextView === "reference" ? "reference" : "trial")}
        />
      </Suspense>
    );
  }

  return (
    <CaseProofHome
      onNavigate={onNavigate}
      trialAvailable={trialAvailable}
      readinessAvailable={readinessAvailable}
    />
  );
}
