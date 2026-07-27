import { RefreshCw, Settings, ShieldCheck } from "lucide-react";
import { StatusPill } from "../../components/StatusPill";

interface CaseProofStateCardProps {
  title: string;
  detail: string;
  actionLabel: string;
  onAction: () => void;
  loading?: boolean;
}

export function CaseProofStateCard({
  title,
  detail,
  actionLabel,
  onAction,
  loading = false
}: CaseProofStateCardProps) {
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
