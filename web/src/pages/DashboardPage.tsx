import { AlertTriangle, CheckCircle2, Clock3, DatabaseZap, FileText, History, Package, Stethoscope, Users } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, isOverdueAtCdl } from "../domain/cdlCaseMetrics";
import type { CDLCaseSyncEnvelope, HealthResponse, IPhoneDashboardSnapshot } from "../types";

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "Not synced";
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function DashboardPage({
  cases,
  health,
  iphoneDashboardSnapshot,
  lastRefreshedAt,
  stale,
  onOpenCase
}: {
  cases: CDLCaseSyncEnvelope[];
  health: HealthResponse | null;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  lastRefreshedAt: string | null;
  stale: boolean;
  onOpenCase: (id: string) => void;
}) {
  const iphoneCounts = iphoneDashboardSnapshot?.counts ?? null;
  const openCases = cases.filter(isOpenCdlCase);
  const completedOrArchived = cases.filter((item) => !isOpenCdlCase(item));
  const atCdl = openCases.filter(isAtCdlCase);
  const overdue = openCases.filter((item) => isOverdueAtCdl(item));
  const needsReview = openCases.filter(hasCdlQualityIssues);
  const recent = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt)).slice(0, 5);
  const newestCaseUpdate = recent[0]?.sync.updatedAt ?? null;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Clinic Case Manager</h1>
          <span className="eyebrow-label">CDL Dashboard</span>
          <p>
            {iphoneCounts
              ? "Web dashboard using the latest iPhone operations snapshot plus synced CDL case reconciliation."
              : "Web dashboard for synced CDL case work. iPhone-only areas are labeled until their APIs are added."}
          </p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={health?.ok ? "good" : "danger"}>{health?.ok ? "Backend online" : "Backend unavailable"}</StatusPill>
          {stale ? <StatusPill tone="warn">Stale view</StatusPill> : null}
        </div>
      </header>

      <section className="metric-grid" aria-label="Operations snapshot">
        <article className={`metric-card${iphoneCounts ? "" : " metric-card-disabled"}`}>
          <Users size={22} />
          <span>Patients</span>
          <strong>{iphoneCounts ? iphoneCounts.patients : "--"}</strong>
          <small>{iphoneCounts ? "Active records from iPhone" : "iPhone-only until patient sync API"}</small>
        </article>
        <article className={`metric-card${iphoneCounts ? "" : " metric-card-disabled"}`}>
          <CheckCircle2 size={22} />
          <span>Open Tasks</span>
          <strong>{iphoneCounts ? iphoneCounts.openTasks : "--"}</strong>
          <small>{iphoneCounts ? `${iphoneCounts.dueTodayTasks} due today` : "iPhone-only until task sync API"}</small>
        </article>
        <article className="metric-card">
          <Package size={22} />
          <span>Cases Open</span>
          <strong>{iphoneCounts ? iphoneCounts.casesOpen : openCases.length}</strong>
          <small>{iphoneCounts ? `${iphoneCounts.overdueCases} overdue` : `${overdue.length} overdue`}</small>
        </article>
        <article className="metric-card">
          <CheckCircle2 size={22} />
          <span>Review Queue</span>
          <strong>{iphoneCounts ? iphoneCounts.reviewQueue : needsReview.length}</strong>
          <small>Needs quality check</small>
        </article>
        <article className={`metric-card${iphoneCounts ? "" : " metric-card-disabled"}`}>
          <Stethoscope size={22} />
          <span>In-House Lab</span>
          <strong>{iphoneCounts ? iphoneCounts.inHouseLab : "--"}</strong>
          <small>{iphoneCounts ? `${iphoneCounts.overdueLab} overdue` : "iPhone-only until lab sync API"}</small>
        </article>
        <article className="metric-card">
          <FileText size={22} />
          <span>Reports</span>
          <strong>{iphoneCounts ? iphoneCounts.reports : overdue.length}</strong>
          <small>Open reporting + risk view</small>
        </article>
        <article className={`metric-card${iphoneCounts ? "" : " metric-card-disabled"}`}>
          <AlertTriangle size={22} />
          <span>Equipment Due</span>
          <strong>{iphoneCounts ? iphoneCounts.equipmentDue : "--"}</strong>
          <small>{iphoneCounts ? `${iphoneCounts.equipmentDueSoon} due soon` : "iPhone-only until asset sync API"}</small>
        </article>
        <article className={`metric-card${iphoneCounts ? "" : " metric-card-disabled"}`}>
          <DatabaseZap size={22} />
          <span>Asset Data</span>
          <strong>{iphoneCounts ? iphoneCounts.assetDataMissing : "--"}</strong>
          <small>{iphoneCounts ? "Missing fields" : "iPhone-only until asset sync API"}</small>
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
            {iphoneDashboardSnapshot ? <span>iPhone snapshot {formatDate(iphoneDashboardSnapshot.capturedAt)}</span> : null}
            <span>Newest case update {formatDate(newestCaseUpdate)}</span>
          </div>
        </div>
        <div className="recent-list">
          {recent.length ? (
            recent.map((item) => (
              <button key={item.record.id} onClick={() => onOpenCase(item.record.id)}>
                <span>{item.record.patientIdentifier}</span>
                <small>{item.record.providerName}</small>
                <StatusPill tone={item.record.status === "completed" ? "good" : hasCdlQualityIssues(item) ? "danger" : "neutral"}>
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
