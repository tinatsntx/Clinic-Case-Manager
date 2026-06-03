import { AlertTriangle, CheckCircle2, Clock3, DatabaseZap, FileText, History, Package, Stethoscope, Users } from "lucide-react";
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
  lastRefreshedAt,
  stale,
  onOpenCase
}: {
  cases: CDLCaseSyncEnvelope[];
  health: HealthResponse | null;
  lastRefreshedAt: string | null;
  stale: boolean;
  onOpenCase: (id: string) => void;
}) {
  const openCases = cases.filter(isOpen);
  const completedOrArchived = cases.filter((item) => item.record.status === "completed" || item.sync.deletedAt);
  const atCdl = openCases.filter((item) => item.record.status === "at-CDL");
  const overdue = openCases.filter(isOverdue);
  const needsReview = openCases.filter((item) => item.record.needsReview);
  const recent = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt)).slice(0, 5);
  const newestCaseUpdate = recent[0]?.sync.updatedAt ?? null;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Clinic Case Manager</h1>
          <span className="eyebrow-label">CDL Dashboard</span>
          <p>Web dashboard for synced CDL case work. iPhone-only areas are labeled until their APIs are added.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={health?.ok ? "good" : "danger"}>{health?.ok ? "Backend online" : "Backend unavailable"}</StatusPill>
          {stale ? <StatusPill tone="warn">Stale view</StatusPill> : null}
        </div>
      </header>

      <section className="metric-grid" aria-label="Operations snapshot">
        <article className="metric-card metric-card-disabled">
          <Users size={22} />
          <span>Patients</span>
          <strong>--</strong>
          <small>iPhone-only until patient sync API</small>
        </article>
        <article className="metric-card metric-card-disabled">
          <CheckCircle2 size={22} />
          <span>Open Tasks</span>
          <strong>--</strong>
          <small>iPhone-only until task sync API</small>
        </article>
        <article className="metric-card">
          <Package size={22} />
          <span>Cases Open</span>
          <strong>{openCases.length}</strong>
          <small>{overdue.length} overdue</small>
        </article>
        <article className="metric-card">
          <CheckCircle2 size={22} />
          <span>Review Queue</span>
          <strong>{needsReview.length}</strong>
          <small>Needs quality check</small>
        </article>
        <article className="metric-card metric-card-disabled">
          <Stethoscope size={22} />
          <span>In-House Lab</span>
          <strong>--</strong>
          <small>iPhone-only until lab sync API</small>
        </article>
        <article className="metric-card">
          <FileText size={22} />
          <span>Reports</span>
          <strong>{overdue.length}</strong>
          <small>Open reporting + risk view</small>
        </article>
        <article className="metric-card metric-card-disabled">
          <AlertTriangle size={22} />
          <span>Equipment Due</span>
          <strong>--</strong>
          <small>iPhone-only until asset sync API</small>
        </article>
        <article className="metric-card metric-card-disabled">
          <DatabaseZap size={22} />
          <span>Asset Data</span>
          <strong>--</strong>
          <small>iPhone-only until asset sync API</small>
        </article>
      </section>

      <section className="metric-grid compact-metrics" aria-label="CDL sync reconciliation">
        <article className="metric-card">
          <History size={22} />
          <span>Synced CDL records</span>
          <strong>{cases.length}</strong>
        </article>
        <article className="metric-card">
          <Clock3 size={22} />
          <span>At CDL</span>
          <strong>{atCdl.length}</strong>
        </article>
        <article className="metric-card">
          <CheckCircle2 size={22} />
          <span>Completed/history</span>
          <strong>{completedOrArchived.length}</strong>
        </article>
      </section>

      <section className="content-band">
        <div className="section-heading">
          <h2>Recently updated</h2>
          <div className="section-heading-meta">
            <span>Last refreshed {formatDate(lastRefreshedAt)}</span>
            <span>Newest case update {formatDate(newestCaseUpdate)}</span>
          </div>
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
