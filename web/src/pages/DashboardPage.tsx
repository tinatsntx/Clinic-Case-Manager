import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Clock3,
  ClipboardList,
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

function formatCompactDate(value: string | null | undefined): string {
  if (!value) {
    return "No due date";
  }
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(value));
}

function isSameLocalDay(value: string | null, now: Date = new Date()): boolean {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
}

function sortByDueThenUpdated(a: CDLCaseSyncEnvelope, b: CDLCaseSyncEnvelope): number {
  const dueDelta = (a.record.requestedReturnDate ?? "9999").localeCompare(b.record.requestedReturnDate ?? "9999");
  return dueDelta === 0 ? b.sync.updatedAt.localeCompare(a.sync.updatedAt) : dueDelta;
}

function signedCountDelta(label: string, iphoneValue: number, webValue: number): string | null {
  const delta = iphoneValue - webValue;
  if (delta === 0) return null;
  const direction = delta > 0 ? "more" : "fewer";
  return `iPhone has ${Math.abs(delta)} ${direction} ${label}`;
}

function rowCountLabel(count: number): string {
  return `${count} synced web ${count === 1 ? "row" : "rows"}`;
}

function queueActionLabel(title: string): string {
  const normalized = title.toLowerCase();
  return normalized.endsWith("queue") || normalized.endsWith("cases") ? `Open all ${normalized}` : `Open all ${normalized} cases`;
}

function MetricCard({
  title,
  value,
  note,
  icon,
  tone = "default",
  actionLabel = "Open queue",
  ariaLabel,
  disabled = false,
  onClick
}: {
  title: string;
  value: string | number;
  note: string;
  icon: ReactNode;
  tone?: "default" | "good" | "warn" | "danger";
  actionLabel?: string;
  ariaLabel?: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const className = `metric-card metric-card--${tone}${disabled ? " metric-card-disabled" : ""}${onClick ? " metric-card-button" : ""}`;
  const body = (
    <>
      <div className="metric-card-top">
        {icon}
        <span>{title}</span>
      </div>
      <strong>{value}</strong>
      <div className="metric-card-footer">
        <small>{note}</small>
        {onClick ? (
          <small className="metric-action">
            {actionLabel}
            <ArrowRight size={14} />
          </small>
        ) : null}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} aria-label={ariaLabel ?? `Open ${title}`}>
        {body}
      </button>
    );
  }

  return <article className={className}>{body}</article>;
}

function QueueShortcut({
  label,
  ariaLabel,
  count,
  note,
  filter,
  icon,
  tone,
  onOpenCaseQueue
}: {
  label: string;
  ariaLabel?: string;
  count: number;
  note: string;
  filter: CaseRouteFilter;
  icon: ReactNode;
  tone: "default" | "good" | "warn" | "danger";
  onOpenCaseQueue: (filter: CaseRouteFilter) => void;
}) {
  return (
    <button
      type="button"
      className={`queue-shortcut queue-shortcut--${tone}`}
      onClick={() => onOpenCaseQueue(filter)}
      aria-label={ariaLabel ?? `Open ${label.toLowerCase()} queue`}
    >
      <span className="queue-shortcut-icon">{icon}</span>
      <strong>{count}</strong>
      <span>{label}</span>
      <small>{note}</small>
      <ChevronRight size={18} />
    </button>
  );
}

function QueuePreview({
  title,
  count,
  summary,
  tone = "default",
  filter,
  icon,
  items,
  onOpenCase,
  onOpenCaseQueue
}: {
  title: string;
  count: number;
  summary: string;
  tone?: "default" | "good" | "warn" | "danger";
  filter: CaseRouteFilter;
  icon: ReactNode;
  items: CDLCaseSyncEnvelope[];
  onOpenCase: (id: string) => void;
  onOpenCaseQueue: (filter: CaseRouteFilter) => void;
}) {
  return (
    <div className={`queue-panel queue-panel--${tone}`}>
      <div className="queue-panel-header">
        <div className="queue-panel-title">
          <span className="queue-shortcut-icon">{icon}</span>
          <span>
            <strong>{title}</strong>
            <small>{summary}</small>
          </span>
        </div>
        <button type="button" className="link-button" onClick={() => onOpenCaseQueue(filter)} aria-label={queueActionLabel(title)}>
          {count} total
        </button>
      </div>
      <div className="queue-panel-list">
        {items.length ? (
          items.map((item) => (
            <button type="button" key={item.record.id} onClick={() => onOpenCase(item.record.id)} aria-label={`Open ${title.toLowerCase()} case`}>
              <span className="queue-case-main">
                <strong>{item.record.providerName}</strong>
                <small>
                  {item.record.caseType} - {item.record.doctorCaseId ?? "No case ID"}
                </small>
              </span>
              <small className="queue-case-meta">Due {formatCompactDate(item.record.requestedReturnDate)}</small>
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
  const completedSyncedRows = cases.filter((item) => !isOpenCdlCase(item));
  const atCdl = openCases.filter(isAtCdlCase);
  const overdue = openCases.filter((item) => isOverdueAtCdl(item));
  const needsReview = openCases.filter(hasCdlQualityIssues);
  const dueToday = openCases.filter((item) => isSameLocalDay(item.record.requestedReturnDate));
  const receivedToday = cases.filter((item) => isSameLocalDay(item.record.receivedFromCdlAt));
  const recent = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt)).slice(0, 5);
  const activeFocus = [...openCases].sort(sortByDueThenUpdated);
  const overdueFocus = [...overdue].sort(sortByDueThenUpdated);
  const reportFocus = [...overdue].sort((a, b) => a.record.providerName.localeCompare(b.record.providerName) || sortByDueThenUpdated(a, b));
  const newestCaseUpdate = recent[0]?.sync.updatedAt ?? null;
  const cdlSnapshotMismatch =
    iphoneCounts !== null &&
    (iphoneCounts.casesOpen !== openCases.length ||
      iphoneCounts.overdueCases !== overdue.length ||
      iphoneCounts.reviewQueue !== needsReview.length);
  const cdlCountDeltas = iphoneCounts
    ? [
        signedCountDelta("open case rows", iphoneCounts.casesOpen, openCases.length),
        signedCountDelta("overdue rows", iphoneCounts.overdueCases, overdue.length),
        signedCountDelta("review rows", iphoneCounts.reviewQueue, needsReview.length)
      ].filter((item): item is string => item !== null)
    : [];
  const operationsCasesOpen = iphoneCounts ? iphoneCounts.casesOpen : openCases.length;
  const operationsOverdueCases = iphoneCounts ? iphoneCounts.overdueCases : overdue.length;
  const operationsReviewQueue = iphoneCounts ? iphoneCounts.reviewQueue : needsReview.length;
  const operationsReports = iphoneCounts ? iphoneCounts.reports : overdue.length;
  const snapshotNote = iphoneCounts
    ? `iPhone snapshot captured ${formatDate(iphoneDashboardSnapshot?.capturedAt)}. CDL queues below use synced backend rows; iPhone-only counts stay clearly marked as reference.`
    : "No iPhone dashboard snapshot yet. The command center below shows synced backend rows only.";

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Clinic Case Manager</h1>
          <span className="eyebrow-label">CDL Dashboard</span>
          <p>
            {iphoneCounts
              ? "Executive command center for synced CDL work, with iPhone operations counts labeled for context."
              : "Executive command center for synced CDL work. iPhone operations counts appear after the iPhone uploads a dashboard snapshot."}
          </p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={health?.ok ? "good" : "danger"}>{health?.ok ? "Backend online" : "Backend unavailable"}</StatusPill>
          {stale ? <StatusPill tone="warn">Stale view</StatusPill> : null}
        </div>
      </header>

      <section className={`snapshot-banner${iphoneCounts ? " snapshot-banner-good" : ""}`} aria-live="polite">
        <strong>{iphoneCounts ? "iPhone operations snapshot connected" : "Waiting for iPhone operations snapshot"}</strong>
        <span>{snapshotNote}</span>
      </section>

      {cdlSnapshotMismatch ? (
        <section className="snapshot-banner" aria-live="polite">
          <strong>iPhone and web CDL counts differ</strong>
          <span>
            {cdlCountDeltas.join("; ")}. Web queue cards are the actionable backend rows; iPhone snapshot cards are reference counts.
          </span>
        </section>
      ) : null}

      <section className="metric-grid executive-metrics" aria-label="Executive CDL queues">
        <MetricCard
          title="Open CDL cases"
          value={openCases.length}
          note={`${atCdl.length} at CDL; ${overdue.length} overdue`}
          icon={<Package size={22} />}
          tone={overdue.length ? "warn" : "default"}
          actionLabel="Open active queue"
          ariaLabel="Open active queue"
          onClick={() => onOpenCaseQueue("open")}
        />
        <MetricCard
          title="Review"
          value={needsReview.length}
          note="Synced rows needing quality check"
          icon={<CheckCircle2 size={22} />}
          tone={needsReview.length ? "danger" : "good"}
          actionLabel="Open review queue"
          ariaLabel="Open review queue"
          onClick={() => onOpenCaseQueue("review")}
        />
        <MetricCard
          title="Daily report"
          value={overdue.length}
          note="Overdue synced rows ready for daily reporting"
          icon={<FileText size={22} />}
          tone={overdue.length ? "danger" : "good"}
          actionLabel="Open report queue"
          ariaLabel="Open daily report queue"
          onClick={() => onOpenCaseQueue("overdue")}
        />
        <MetricCard
          title="Received today"
          value={receivedToday.length}
          note="Ready to confirm, close, or rework"
          icon={<CalendarCheck size={22} />}
          tone={receivedToday.length ? "good" : "default"}
          actionLabel="Open received queue"
          ariaLabel="Open received today queue"
          onClick={() => onOpenCaseQueue("received-today")}
        />
      </section>

      <section className="queue-shortcut-grid" aria-label="CDL queue shortcuts">
        <QueueShortcut
          label="Overdue"
          count={overdue.length}
          note="Past requested return"
          filter="overdue"
          icon={<AlertTriangle size={18} />}
          tone={overdue.length ? "danger" : "good"}
          onOpenCaseQueue={onOpenCaseQueue}
        />
        <QueueShortcut
          label="Review"
          ariaLabel="Open review shortcut"
          count={needsReview.length}
          note="Missing or inconsistent fields"
          filter="review"
          icon={<CheckCircle2 size={18} />}
          tone={needsReview.length ? "warn" : "good"}
          onOpenCaseQueue={onOpenCaseQueue}
        />
        <QueueShortcut
          label="Due today"
          count={dueToday.length}
          note="Open CDL returns"
          filter="due-today"
          icon={<CalendarCheck size={18} />}
          tone={dueToday.length ? "warn" : "default"}
          onOpenCaseQueue={onOpenCaseQueue}
        />
        <QueueShortcut
          label="Received today"
          ariaLabel="Open received today shortcut"
          count={receivedToday.length}
          note="Ready to confirm or close"
          filter="received-today"
          icon={<Package size={18} />}
          tone={receivedToday.length ? "good" : "default"}
          onOpenCaseQueue={onOpenCaseQueue}
        />
        <QueueShortcut
          label="At CDL"
          count={atCdl.length}
          note="Currently out with lab"
          filter="at-cdl"
          icon={<Clock3 size={18} />}
          tone={atCdl.length ? "warn" : "default"}
          onOpenCaseQueue={onOpenCaseQueue}
        />
      </section>

      <section className="content-band attention-band operations-board" aria-label="CDL workboard">
        <div className="section-heading">
          <h2>CDL Workboard</h2>
          <div className="section-heading-meta">
            <span>{openCases.length} active cases</span>
            <span>{overdue.length} daily-report rows</span>
          </div>
        </div>
        <div className="queue-grid queue-grid--workboard">
          <QueuePreview
            title="Active cases"
            count={openCases.length}
            summary={`${atCdl.length} at CDL, ${dueToday.length} due today`}
            tone={openCases.length ? "warn" : "default"}
            filter="open"
            icon={<ClipboardList size={18} />}
            items={activeFocus.slice(0, 3)}
            onOpenCase={onOpenCase}
            onOpenCaseQueue={onOpenCaseQueue}
          />
          <QueuePreview
            title="Overdue returns"
            count={overdue.length}
            summary="Past requested return date"
            tone={overdue.length ? "danger" : "default"}
            filter="overdue"
            icon={<AlertTriangle size={18} />}
            items={overdueFocus.slice(0, 3)}
            onOpenCase={onOpenCase}
            onOpenCaseQueue={onOpenCaseQueue}
          />
          <QueuePreview
            title="Daily report queue"
            count={overdue.length}
            summary="Late rows grouped for daily reporting"
            tone={overdue.length ? "danger" : "default"}
            filter="overdue"
            icon={<FileText size={18} />}
            items={reportFocus.slice(0, 3)}
            onOpenCase={onOpenCase}
            onOpenCaseQueue={onOpenCaseQueue}
          />
        </div>
      </section>

      <section className="content-band snapshot-reference-band" aria-label="iPhone operations reference">
        <div className="section-heading">
          <h2>iPhone Operations Reference</h2>
          <div className="section-heading-meta">
            <span>{iphoneCounts ? `Snapshot ${formatDate(iphoneDashboardSnapshot?.capturedAt)}` : "No iPhone snapshot yet"}</span>
            <span>Reference counts only</span>
          </div>
        </div>
        <div className="metric-grid reference-metrics">
          <MetricCard
            title="Patients"
            value={iphoneCounts ? iphoneCounts.patients : "--"}
            note={iphoneCounts ? "Active records on iPhone" : "Waiting for snapshot"}
            icon={<Users size={22} />}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="Open Tasks"
            value={iphoneCounts ? iphoneCounts.openTasks : "--"}
            note={iphoneCounts ? `${iphoneCounts.dueTodayTasks} due today on iPhone` : "Waiting for task snapshot"}
            icon={<CheckCircle2 size={22} />}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="iPhone Cases Open"
            value={operationsCasesOpen}
            note={iphoneCounts ? `${rowCountLabel(openCases.length)} on web` : `${overdue.length} overdue - synced CDL rows`}
            icon={<Package size={22} />}
            tone={operationsOverdueCases ? "warn" : "default"}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="iPhone Reports"
            value={operationsReports}
            note={iphoneCounts ? `${overdue.length} synced overdue CDL ${overdue.length === 1 ? "row" : "rows"}` : "Daily report-ready overdue rows"}
            icon={<FileText size={22} />}
            tone={operationsReports ? "danger" : "default"}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="In-House Lab"
            value={iphoneCounts ? iphoneCounts.inHouseLab : "--"}
            note={iphoneCounts ? `${iphoneCounts.overdueLab} overdue on iPhone` : "Waiting for lab snapshot"}
            icon={<Stethoscope size={22} />}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="Equipment Due"
            value={iphoneCounts ? iphoneCounts.equipmentDue : "--"}
            note={iphoneCounts ? `${iphoneCounts.equipmentDueSoon} due soon` : "Waiting for asset snapshot"}
            icon={<AlertTriangle size={22} />}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="Asset Data"
            value={iphoneCounts ? iphoneCounts.assetDataMissing : "--"}
            note={iphoneCounts ? "Missing fields on iPhone" : "Waiting for asset snapshot"}
            icon={<DatabaseZap size={22} />}
            disabled={!iphoneCounts}
          />
        </div>
      </section>

      <section className="metric-grid compact-metrics" aria-label="CDL sync reconciliation">
        <MetricCard
          title="Synced CDL records"
          value={cases.length}
          note={`${openCases.length} open, ${completedSyncedRows.length} completed/history`}
          icon={<History size={22} />}
          actionLabel="Open all rows"
          ariaLabel="Open all synced CDL records"
          onClick={() => onOpenCaseQueue("all")}
        />
        <MetricCard
          title="At CDL"
          value={atCdl.length}
          note="Synced active CDL rows"
          icon={<Clock3 size={22} />}
          ariaLabel="Open at CDL queue"
          onClick={() => onOpenCaseQueue("at-cdl")}
        />
        <MetricCard
          title="Completed synced rows"
          value={completedSyncedRows.length}
          note="Completed rows still present in the active web list"
          icon={<CheckCircle2 size={22} />}
          ariaLabel="Open completed synced rows"
          onClick={() => onOpenCaseQueue("all")}
        />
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
              <button key={item.record.id} onClick={() => onOpenCase(item.record.id)} aria-label="Open recently updated case">
                <span>{item.record.providerName}</span>
                <small>
                  {item.record.caseType} - updated {formatCompactDate(item.sync.updatedAt)}
                </small>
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
