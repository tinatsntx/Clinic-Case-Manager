import { AlertTriangle, CheckCircle2, Clock3, DatabaseZap } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import type { CDLCaseSyncEnvelope, HealthResponse } from "../types";

function isOpen(item: CDLCaseSyncEnvelope): boolean {
  return item.record.status !== "completed" && !item.sync.deletedAt;
}

function isOverdue(item: CDLCaseSyncEnvelope): boolean {
  return isOpen(item) && item.record.requestedReturnDate !== null && Date.parse(item.record.requestedReturnDate) < Date.now();
}

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "Not synced";
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function DashboardPage({
  cases,
  health,
  stale,
  onOpenCase
}: {
  cases: CDLCaseSyncEnvelope[];
  health: HealthResponse | null;
  stale: boolean;
  onOpenCase: (id: string) => void;
}) {
  const openCases = cases.filter(isOpen);
  const atCdl = openCases.filter((item) => item.record.status === "at-CDL");
  const overdue = openCases.filter(isOverdue);
  const needsReview = openCases.filter((item) => item.record.needsReview);
  const recent = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt)).slice(0, 5);
  const lastUpdated = recent[0]?.sync.updatedAt ?? null;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>CDL Dashboard</h1>
          <p>Operational case visibility for the Chrome web workflow.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={health?.ok ? "good" : "danger"}>{health?.ok ? "Backend online" : "Backend unavailable"}</StatusPill>
          {stale ? <StatusPill tone="warn">Stale view</StatusPill> : null}
        </div>
      </header>

      <section className="metric-grid" aria-label="CDL metrics">
        <article className="metric-card">
          <DatabaseZap size={22} />
          <span>Total open</span>
          <strong>{openCases.length}</strong>
        </article>
        <article className="metric-card">
          <Clock3 size={22} />
          <span>At CDL</span>
          <strong>{atCdl.length}</strong>
        </article>
        <article className="metric-card">
          <AlertTriangle size={22} />
          <span>Overdue</span>
          <strong>{overdue.length}</strong>
        </article>
        <article className="metric-card">
          <CheckCircle2 size={22} />
          <span>Needs review</span>
          <strong>{needsReview.length}</strong>
        </article>
      </section>

      <section className="content-band">
        <div className="section-heading">
          <h2>Recently updated</h2>
          <span>Last updated {formatDate(lastUpdated)}</span>
        </div>
        <div className="recent-list">
          {recent.length ? (
            recent.map((item) => (
              <button key={item.record.id} onClick={() => onOpenCase(item.record.id)}>
                <span>{item.record.patientIdentifier}</span>
                <small>{item.record.providerName}</small>
                <StatusPill tone={item.record.status === "completed" ? "good" : item.record.needsReview ? "danger" : "neutral"}>
                  {item.record.status}
                </StatusPill>
              </button>
            ))
          ) : (
            <div className="empty-state">No CDL cases returned from the backend.</div>
          )}
        </div>
      </section>
    </div>
  );
}
