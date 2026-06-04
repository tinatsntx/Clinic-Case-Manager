import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  DatabaseZap,
  FileText,
  History,
  Package,
  Stethoscope,
  Users
} from "lucide-react";
import type { ReactNode } from "react";
import { StatusPill } from "../components/StatusPill";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, isOverdueAtCdl } from "../domain/cdlCaseMetrics";
import type { CaseRouteFilter } from "../routes/routes";
import type { CDLCaseSyncEnvelope, HealthResponse, IPhoneDashboardSnapshot } from "../types";

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "Not synced";
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function MetricCard({
  title,
  value,
  note,
  icon,
  disabled = false,
  onClick
}: {
  title: string;
  value: string | number;
  note: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const className = `metric-card${disabled ? " metric-card-disabled" : ""}${onClick ? " metric-card-button" : ""}`;
  const body = (
    <>
      {icon}
      <span>{title}</span>
      <strong>{value}</strong>
      <small>{note}</small>
      {onClick ? <small className="metric-action">Open queue</small> : null}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} aria-label={`Open ${title} queue`}>
        {body}
      </button>
    );
  }

  return <article className={className}>{body}</article>;
}

function QueuePreview({
  title,
  count,
  filter,
  items,
  onOpenCase,
  onOpenCaseQueue
}: {
  title: string;
  count: number;
  filter: CaseRouteFilter;
  items: CDLCaseSyncEnvelope[];
  onOpenCase: (id: string) => void;
  onOpenCaseQueue: (filter: CaseRouteFilter) => void;
}) {
  return (
    <div className="queue-panel">
      <div className="queue-panel-header">
        <span>{title}</span>
        <button type="button" className="link-button" onClick={() => onOpenCaseQueue(filter)}>
          {count} total
        </button>
      </div>
      <div className="queue-panel-list">
        {items.length ? (
          items.map((item) => (
            <button type="button" key={item.record.id} onClick={() => onOpenCase(item.record.id)}>
              <strong>{item.record.patientIdentifier}</strong>
              <small>{item.record.providerName}</small>
              <StatusPill tone={item.record.status === "completed" ? "good" : hasCdlQualityIssues(item) ? "danger" : "neutral"}>
                {item.record.status}
              </StatusPill>
            </button>
          ))
        ) : (
          <small className="queue-empty">Nothing in this queue.</small>
        )}
      </div>
    </div>
  );
}

export function DashboardPage({
  cases,
  health,
  iphoneDashboardSnapshot,
  lastRefreshedAt,
  stale,
  onOpenCase,
  onOpenCaseQueue
}: {
  cases: CDLCaseSyncEnvelope[];
  health: HealthResponse | null;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  lastRefreshedAt: string | null;
  stale: boolean;
  onOpenCase: (id: string) => void;
  onOpenCaseQueue: (filter: CaseRouteFilter) => void;
}) {
  const iphoneCounts = iphoneDashboardSnapshot?.counts ?? null;
  const openCases = cases.filter(isOpenCdlCase);
  const completedOrArchived = cases.filter((item) => !isOpenCdlCase(item));
  const atCdl = openCases.filter(isAtCdlCase);
  const overdue = openCases.filter((item) => isOverdueAtCdl(item));
  const needsReview = openCases.filter(hasCdlQualityIssues);
  const recent = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt)).slice(0, 5);
  const newestCaseUpdate = recent[0]?.sync.updatedAt ?? null;
  const snapshotNote = iphoneCounts
    ? `iPhone snapshot captured ${formatDate(iphoneDashboardSnapshot?.capturedAt)}`
    : "No iPhone dashboard snapshot yet. CDL cards below show synced backend rows only.";

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Clinic Case Manager</h1>
          <span className="eyebrow-label">CDL Dashboard</span>
          <p>
            {iphoneCounts
              ? "Live operations snapshot from the iPhone plus synced CDL case queues."
              : "Synced CDL case queues are live. iPhone-only operations counts appear after the iPhone uploads a dashboard snapshot."}
          </p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={health?.ok ? "good" : "danger"}>{health?.ok ? "Backend online" : "Backend unavailable"}</StatusPill>
          {stale ? <StatusPill tone="warn">Stale view</StatusPill> : null}
        </div>
      </header>

      <section className={`snapshot-banner${iphoneCounts ? " snapshot-banner-good" : ""}`} aria-live="polite">
        <strong>{iphoneCounts ? "Using iPhone operations snapshot" : "Waiting for iPhone operations snapshot"}</strong>
        <span>{snapshotNote}</span>
      </section>

      <section className="metric-grid" aria-label="Operations snapshot">
        <MetricCard
          title="Patients"
          value={iphoneCounts ? iphoneCounts.patients : "--"}
          note={iphoneCounts ? "Active records from iPhone" : "iPhone-only until snapshot uploads"}
          icon={<Users size={22} />}
          disabled={!iphoneCounts}
        />
        <MetricCard
          title="Open Tasks"
          value={iphoneCounts ? iphoneCounts.openTasks : "--"}
          note={iphoneCounts ? `${iphoneCounts.dueTodayTasks} due today` : "iPhone-only until task sync API"}
          icon={<CheckCircle2 size={22} />}
          disabled={!iphoneCounts}
        />
        <MetricCard
          title="Cases Open"
          value={iphoneCounts ? iphoneCounts.casesOpen : openCases.length}
          note={iphoneCounts ? `${iphoneCounts.overdueCases} overdue` : `${overdue.length} overdue - synced CDL only`}
          icon={<Package size={22} />}
          onClick={() => onOpenCaseQueue("open")}
        />
        <MetricCard
          title="Review Queue"
          value={iphoneCounts ? iphoneCounts.reviewQueue : needsReview.length}
          note={iphoneCounts ? "Needs quality check" : "Synced CDL only"}
          icon={<CheckCircle2 size={22} />}
          onClick={() => onOpenCaseQueue("review")}
        />
        <MetricCard
          title="In-House Lab"
          value={iphoneCounts ? iphoneCounts.inHouseLab : "--"}
          note={iphoneCounts ? `${iphoneCounts.overdueLab} overdue` : "iPhone-only until lab sync API"}
          icon={<Stethoscope size={22} />}
          disabled={!iphoneCounts}
        />
        <MetricCard
          title="Reports"
          value={iphoneCounts ? iphoneCounts.reports : overdue.length}
          note={iphoneCounts ? "Open reporting + risk view" : "Overdue synced CDL only"}
          icon={<FileText size={22} />}
          onClick={() => onOpenCaseQueue("overdue")}
        />
        <MetricCard
          title="Equipment Due"
          value={iphoneCounts ? iphoneCounts.equipmentDue : "--"}
          note={iphoneCounts ? `${iphoneCounts.equipmentDueSoon} due soon` : "iPhone-only until asset sync API"}
          icon={<AlertTriangle size={22} />}
          disabled={!iphoneCounts}
        />
        <MetricCard
          title="Asset Data"
          value={iphoneCounts ? iphoneCounts.assetDataMissing : "--"}
          note={iphoneCounts ? "Missing fields" : "iPhone-only until asset sync API"}
          icon={<DatabaseZap size={22} />}
          disabled={!iphoneCounts}
        />
      </section>

      <section className="content-band attention-band">
        <div className="section-heading">
          <h2>Attention Needed</h2>
          <span>Tap a queue or case to work it.</span>
        </div>
        <div className="queue-grid">
          <QueuePreview
            title="Overdue at CDL"
            count={overdue.length}
            filter="overdue"
            items={overdue.slice(0, 3)}
            onOpenCase={onOpenCase}
            onOpenCaseQueue={onOpenCaseQueue}
          />
          <QueuePreview
            title="Needs review"
            count={needsReview.length}
            filter="review"
            items={needsReview.slice(0, 3)}
            onOpenCase={onOpenCase}
            onOpenCaseQueue={onOpenCaseQueue}
          />
          <QueuePreview
            title="At CDL"
            count={atCdl.length}
            filter="at-cdl"
            items={atCdl.slice(0, 3)}
            onOpenCase={onOpenCase}
            onOpenCaseQueue={onOpenCaseQueue}
          />
        </div>
      </section>

      <section className="metric-grid compact-metrics" aria-label="CDL sync reconciliation">
        <MetricCard title="Synced CDL records" value={cases.length} note="Rows currently in the web backend" icon={<History size={22} />} />
        <MetricCard title="At CDL" value={atCdl.length} note="Synced active CDL rows" icon={<Clock3 size={22} />} onClick={() => onOpenCaseQueue("at-cdl")} />
        <MetricCard title="Completed/history" value={completedOrArchived.length} note="Completed or archived web rows" icon={<CheckCircle2 size={22} />} onClick={() => onOpenCaseQueue("all")} />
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
