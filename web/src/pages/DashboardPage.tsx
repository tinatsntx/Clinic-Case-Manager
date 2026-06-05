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
import { useState, type ReactNode } from "react";
import { StatusPill } from "../components/StatusPill";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, isOverdueAtCdl, statusDisplayLabel } from "../domain/cdlCaseMetrics";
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

function focusQueueLabel(filter: CaseRouteFilter): string {
  const labels: Record<CaseRouteFilter, string> = {
    attention: "Attention",
    open: "Active Cases",
    overdue: "Overdue Returns",
    review: "Needs Review",
    "at-cdl": "At CDL",
    "due-today": "Due Today",
    "received-today": "Received Today",
    all: "All Synced Rows"
  };
  return labels[filter];
}

function queueActionLabel(title: string): string {
  const normalized = title.toLowerCase();
  return normalized.endsWith("queue") || normalized.endsWith("cases") ? `Open all ${normalized}` : `Open all ${normalized} cases`;
}

function FreshnessStrip({
  health,
  stale,
  lastRefreshedAt,
  iphoneDashboardSnapshot,
  newestCaseUpdate
}: {
  health: HealthResponse | null;
  stale: boolean;
  lastRefreshedAt: string | null;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  newestCaseUpdate: string | null;
}) {
  return (
    <section className="freshness-strip" aria-label="Data freshness">
      <strong>Data freshness</strong>
      <span className={`freshness-chip freshness-chip--${health?.ok ? "good" : "danger"}`}>
        {health?.ok ? "Backend online" : "Backend unavailable"}
      </span>
      <span className={`freshness-chip freshness-chip--${stale ? "warn" : "neutral"}`}>
        Web data fetched {formatDate(lastRefreshedAt)}
      </span>
      <span className={`freshness-chip freshness-chip--${iphoneDashboardSnapshot ? "good" : "warn"}`}>
        {iphoneDashboardSnapshot ? `iPhone snapshot ${formatDate(iphoneDashboardSnapshot.capturedAt)}` : "No iPhone snapshot yet"}
      </span>
      <span className="freshness-chip">Newest synced CDL row {formatDate(newestCaseUpdate)}</span>
    </section>
  );
}

function MetricCard({
  title,
  value,
  note,
  icon,
  badge,
  badgeTone = "neutral",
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
  badge?: string;
  badgeTone?: "neutral" | "good" | "warn" | "danger";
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
        {badge ? <span className={`metric-card-badge metric-card-badge--${badgeTone}`}>{badge}</span> : null}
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
  selected = false,
  onSelect
}: {
  label: string;
  ariaLabel?: string;
  count: number;
  note: string;
  filter: CaseRouteFilter;
  icon: ReactNode;
  tone: "default" | "good" | "warn" | "danger";
  selected?: boolean;
  onSelect: (filter: CaseRouteFilter) => void;
}) {
  return (
    <button
      type="button"
      className={`queue-shortcut queue-shortcut--${tone}${selected ? " queue-shortcut-selected" : ""}`}
      onClick={() => onSelect(filter)}
      aria-label={ariaLabel ?? `Focus ${label.toLowerCase()} queue`}
      aria-pressed={selected}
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
                  {item.record.patientIdentifier} - {item.record.caseType} - {item.record.doctorCaseId ?? "No case ID"}
                </small>
              </span>
              <small className="queue-case-meta">Due {formatCompactDate(item.record.requestedReturnDate)}</small>
              <StatusPill tone={item.record.status === "completed" ? "good" : hasCdlQualityIssues(item) ? "danger" : "neutral"}>
                {statusDisplayLabel(item.record.status)}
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
  const [selectedFocus, setSelectedFocus] = useState<CaseRouteFilter>("overdue");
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
  const focusQueues: Record<CaseRouteFilter, CDLCaseSyncEnvelope[]> = {
    attention: openCases.filter((item) => hasCdlQualityIssues(item) || isOverdueAtCdl(item)),
    open: openCases,
    overdue,
    review: needsReview,
    "at-cdl": atCdl,
    "due-today": dueToday,
    "received-today": receivedToday,
    all: cases
  };
  const focusedQueue = focusQueues[selectedFocus] ?? overdue;
  const focusedQueueItems = [...focusedQueue].sort(sortByDueThenUpdated).slice(0, 4);
  const focusedQueueTone: "default" | "good" | "warn" | "danger" =
    selectedFocus === "overdue" || selectedFocus === "review" ? (focusedQueue.length ? "danger" : "good") :
    selectedFocus === "due-today" || selectedFocus === "at-cdl" ? (focusedQueue.length ? "warn" : "default") :
    focusedQueue.length ? "default" : "good";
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
  const operationsCasesOpen = iphoneCounts ? iphoneCounts.casesOpen : "--";
  const operationsOverdueCases = iphoneCounts ? iphoneCounts.overdueCases : 0;
  const operationsReports = iphoneCounts ? iphoneCounts.reports : "--";
  const topCasesOpen = iphoneCounts ? iphoneCounts.casesOpen : openCases.length;
  const topCasesOpenNote = iphoneCounts
    ? `${openCases.length} synced web rows; ${iphoneCounts.overdueCases} overdue on iPhone`
    : `${atCdl.length} at CDL; ${overdue.length} overdue`;
  const topCasesOpenTone = (iphoneCounts ? iphoneCounts.overdueCases : overdue.length) ? "warn" : "default";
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

      <FreshnessStrip
        health={health}
        stale={stale}
        lastRefreshedAt={lastRefreshedAt}
        iphoneDashboardSnapshot={iphoneDashboardSnapshot}
        newestCaseUpdate={newestCaseUpdate}
      />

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
          title="Cases Open"
          value={topCasesOpen}
          note={topCasesOpenNote}
          icon={<Package size={22} />}
          badge={iphoneCounts ? "iPhone snapshot" : "Synced web"}
          badgeTone={iphoneCounts ? "warn" : "neutral"}
          tone={topCasesOpenTone}
          actionLabel="Open active queue"
          ariaLabel="Open active queue"
          onClick={() => onOpenCaseQueue("open")}
        />
        <MetricCard
          title="Needs Review"
          value={needsReview.length}
          note="Synced rows needing quality check"
          icon={<CheckCircle2 size={22} />}
          badge="Synced web"
          badgeTone={needsReview.length ? "danger" : "good"}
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
          badge="Synced web"
          badgeTone={overdue.length ? "danger" : "good"}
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
          badge="Synced web"
          tone={receivedToday.length ? "good" : "default"}
          actionLabel="Open received queue"
          ariaLabel="Open received today queue"
          onClick={() => onOpenCaseQueue("received-today")}
        />
      </section>

      <section className="queue-shortcut-grid" aria-label="CDL queue shortcuts">
        <QueueShortcut
          label="Active"
          count={openCases.length}
          note={`${atCdl.length} at CDL`}
          filter="open"
          icon={<ClipboardList size={18} />}
          tone={openCases.length ? "warn" : "good"}
          selected={selectedFocus === "open"}
          onSelect={setSelectedFocus}
        />
        <QueueShortcut
          label="Overdue"
          count={overdue.length}
          note="Past requested return"
          filter="overdue"
          icon={<AlertTriangle size={18} />}
          tone={overdue.length ? "danger" : "good"}
          selected={selectedFocus === "overdue"}
          onSelect={setSelectedFocus}
        />
        <QueueShortcut
          label="Review"
          ariaLabel="Open review shortcut"
          count={needsReview.length}
          note="Missing or inconsistent fields"
          filter="review"
          icon={<CheckCircle2 size={18} />}
          tone={needsReview.length ? "warn" : "good"}
          selected={selectedFocus === "review"}
          onSelect={setSelectedFocus}
        />
        <QueueShortcut
          label="Due today"
          count={dueToday.length}
          note="Open CDL returns"
          filter="due-today"
          icon={<CalendarCheck size={18} />}
          tone={dueToday.length ? "warn" : "default"}
          selected={selectedFocus === "due-today"}
          onSelect={setSelectedFocus}
        />
        <QueueShortcut
          label="Received today"
          ariaLabel="Open received today shortcut"
          count={receivedToday.length}
          note="Ready to confirm or close"
          filter="received-today"
          icon={<Package size={18} />}
          tone={receivedToday.length ? "good" : "default"}
          selected={selectedFocus === "received-today"}
          onSelect={setSelectedFocus}
        />
        <QueueShortcut
          label="At CDL"
          count={atCdl.length}
          note="Currently out with lab"
          filter="at-cdl"
          icon={<Clock3 size={18} />}
          tone={atCdl.length ? "warn" : "default"}
          selected={selectedFocus === "at-cdl"}
          onSelect={setSelectedFocus}
        />
      </section>

      <section className="content-band dashboard-focus-panel" aria-label="Focused queue preview">
        <div className="section-heading">
          <h2>Focused Queue: {focusQueueLabel(selectedFocus)}</h2>
          <div className="section-heading-meta">
            <span>{focusedQueue.length} synced rows</span>
            <button type="button" className="link-button" onClick={() => onOpenCaseQueue(selectedFocus)}>
              Open full queue
            </button>
          </div>
        </div>
        <QueuePreview
          title={focusQueueLabel(selectedFocus)}
          count={focusedQueue.length}
          summary={focusedQueue.length ? "Tap any row to inspect the case" : "No rows need attention in this queue"}
          tone={focusedQueueTone}
          filter={selectedFocus}
          icon={<ClipboardList size={18} />}
          items={focusedQueueItems}
          onOpenCase={onOpenCase}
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
            note={iphoneCounts ? "Active records on iPhone" : "Waiting for iPhone snapshot"}
            icon={<Users size={22} />}
            badge="iPhone reference"
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="Open Tasks"
            value={iphoneCounts ? iphoneCounts.openTasks : "--"}
            note={iphoneCounts ? `${iphoneCounts.dueTodayTasks} due today on iPhone` : "Waiting for iPhone snapshot"}
            icon={<CheckCircle2 size={22} />}
            badge="iPhone reference"
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="iPhone Cases Open"
            value={operationsCasesOpen}
            note={iphoneCounts ? `${rowCountLabel(openCases.length)} on web` : "Waiting for iPhone snapshot"}
            icon={<Package size={22} />}
            badge="iPhone reference"
            tone={operationsOverdueCases ? "warn" : "default"}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="iPhone Reports"
            value={operationsReports}
            note={iphoneCounts ? `${overdue.length} synced overdue CDL ${overdue.length === 1 ? "row" : "rows"}` : "Waiting for iPhone snapshot"}
            icon={<FileText size={22} />}
            badge="iPhone reference"
            tone={iphoneCounts && iphoneCounts.reports ? "danger" : "default"}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="In-House Lab"
            value={iphoneCounts ? iphoneCounts.inHouseLab : "--"}
            note={iphoneCounts ? `${iphoneCounts.overdueLab} overdue on iPhone` : "Waiting for lab snapshot"}
            icon={<Stethoscope size={22} />}
            badge="iPhone reference"
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="Equipment Due"
            value={iphoneCounts ? iphoneCounts.equipmentDue : "--"}
            note={iphoneCounts ? `${iphoneCounts.equipmentDueSoon} due soon` : "Waiting for asset snapshot"}
            icon={<AlertTriangle size={22} />}
            badge="iPhone reference"
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="Asset Data"
            value={iphoneCounts ? iphoneCounts.assetDataMissing : "--"}
            note={iphoneCounts ? "Missing fields on iPhone" : "Waiting for asset snapshot"}
            icon={<DatabaseZap size={22} />}
            badge="iPhone reference"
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
          badge="Reconciliation"
          actionLabel="Open all rows"
          ariaLabel="Open all synced CDL records"
          onClick={() => onOpenCaseQueue("all")}
        />
        <MetricCard
          title="At CDL"
          value={atCdl.length}
          note="Synced active CDL rows"
          icon={<Clock3 size={22} />}
          badge="Synced web"
          ariaLabel="Open at CDL queue"
          onClick={() => onOpenCaseQueue("at-cdl")}
        />
        <MetricCard
          title="Completed synced rows"
          value={completedSyncedRows.length}
          note="Completed rows still present in the active web list"
          icon={<CheckCircle2 size={22} />}
          badge="Reconciliation"
          ariaLabel="Open completed synced rows"
          onClick={() => onOpenCaseQueue("all")}
        />
      </section>

      <section className="content-band">
        <div className="section-heading">
          <h2>Recently updated</h2>
          <div className="section-heading-meta">
            <span>Web data fetched {formatDate(lastRefreshedAt)}</span>
            {iphoneDashboardSnapshot ? <span>iPhone snapshot captured {formatDate(iphoneDashboardSnapshot.capturedAt)}</span> : null}
            <span>Newest synced CDL row update {formatDate(newestCaseUpdate)}</span>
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
                  {statusDisplayLabel(item.record.status)}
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
