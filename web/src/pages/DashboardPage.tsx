import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Clock3,
  ClipboardList,
  FileText,
  Package,
  ShieldCheck,
  Stethoscope,
  Users
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { StatusPill } from "../components/StatusPill";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, statusDisplayLabel } from "../domain/cdlCaseMetrics";
import { isResolvedOverdueCase, resolveCurrentOverdueCases, type CurrentOverdueResolution } from "../domain/cdlOverdueSource";
import { defaultCdlTurnaroundRuleSettings, type CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import { clinicDayKey } from "../domain/clinicTime";
import type { CaseRouteFilter } from "../routes/routes";
import type {
  CDLCaseSyncEnvelope,
  HealthResponse,
  IPhoneDashboardSnapshot
} from "../types";
import { formatDisplayDate } from "../utils/dateFormat";

const dashboardDateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "Not synced";
  }
  return dashboardDateFormatter.format(new Date(value));
}

function formatCompactDate(value: string | null | undefined): string {
  const format = { month: "short", day: "numeric" } as const;
  return formatDisplayDate(value, { fallback: "No due date", dateOnly: format, dateTime: format });
}

function sortByDueThenUpdated(a: CDLCaseSyncEnvelope, b: CDLCaseSyncEnvelope): number {
  const dueDelta = (clinicDayKey(a.record.requestedReturnDate) || "9999").localeCompare(clinicDayKey(b.record.requestedReturnDate) || "9999");
  return dueDelta === 0 ? b.sync.updatedAt.localeCompare(a.sync.updatedAt) : dueDelta;
}

function focusQueueLabel(filter: CaseRouteFilter): string {
  const labels: Record<CaseRouteFilter, string> = {
    attention: "Web Attention",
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
      <button
        type="button"
        className={className}
        onClick={onClick}
        aria-label={ariaLabel ?? `Open ${title}`}
        disabled={disabled}
      >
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
  onOpenCaseQueue,
  actionLabel,
  actionAriaLabel,
  emptyMessage = "Nothing in this queue."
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
  actionLabel?: string;
  actionAriaLabel?: string;
  emptyMessage?: string;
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
        <button
          type="button"
          className="link-button"
          onClick={() => onOpenCaseQueue(filter)}
          aria-label={actionAriaLabel ?? queueActionLabel(title)}
        >
          {actionLabel ?? `${count} total`}
        </button>
      </div>
      <div className="queue-panel-list">
        {items.length ? (
          items.map((item) => (
            <button
              type="button"
              key={item.record.id}
              onClick={() => onOpenCase(item.record.id)}
              aria-label={`Open ${title.toLowerCase()} case for ${item.record.patientIdentifier}, ${item.record.providerName}`}
            >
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
          <small className="queue-empty">{emptyMessage}</small>
        )}
      </div>
    </div>
  );
}

function WorkspaceLink({
  title,
  detail,
  value,
  icon,
  ariaLabel,
  badge,
  module = false,
  onClick
}: {
  title: string;
  detail: string;
  value: string | number;
  icon: ReactNode;
  ariaLabel: string;
  badge?: string;
  module?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`dashboard-workspace-link${module ? " dashboard-workspace-link--module" : ""}`}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      <span className="dashboard-workspace-icon">{icon}</span>
      <span className="dashboard-workspace-copy">
        <strong>{title}</strong>
        <small>{detail}</small>
        {badge ? <small className="dashboard-workspace-badge">{badge}</small> : null}
      </span>
      <span className="dashboard-workspace-value">{value}</span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

export function DashboardPage({
  cases,
  turnaroundSettings = defaultCdlTurnaroundRuleSettings(),
  health,
  iphoneDashboardSnapshot,
  currentOverdue: providedCurrentOverdue,
  patientDirectory,
  lastRefreshedAt,
  stale,
  onOpenCase,
  onOpenCaseQueue,
  onOpenLab,
  onOpenPatients,
  onOpenCaseProof,
  caseProofEnabled = false,
  onOpenExecutiveReport,
  onOpenReports
}: {
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings?: CdlTurnaroundRuleSettings;
  health: HealthResponse | null;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  currentOverdue?: CurrentOverdueResolution;
  patientDirectory: { count: number; source: "patient_endpoint" | "case_derived" } | null;
  lastRefreshedAt: string | null;
  stale: boolean;
  onOpenCase: (id: string) => void;
  onOpenCaseQueue: (filter: CaseRouteFilter) => void;
  onOpenLab: () => void;
  onOpenPatients: () => void;
  onOpenCaseProof: () => void;
  caseProofEnabled?: boolean;
  onOpenExecutiveReport: () => void;
  onOpenReports: () => void;
}) {
  const [selectedFocus, setSelectedFocus] = useState<CaseRouteFilter>("overdue");
  const currentOverdue = useMemo(
    () => providedCurrentOverdue ?? resolveCurrentOverdueCases(cases, iphoneDashboardSnapshot, turnaroundSettings),
    [cases, iphoneDashboardSnapshot, providedCurrentOverdue, turnaroundSettings]
  );
  const iphoneCounts = iphoneDashboardSnapshot?.counts ?? null;
  const today = clinicDayKey(new Date());
  const {
    openCases,
    completedSyncedRows,
    atCdl,
    needsReview,
    attention,
    dueToday,
    receivedToday,
    recent
  } = useMemo(() => {
    const open: CDLCaseSyncEnvelope[] = [];
    const completed: CDLCaseSyncEnvelope[] = [];
    const atCdlList: CDLCaseSyncEnvelope[] = [];
    const reviewList: CDLCaseSyncEnvelope[] = [];
    const attentionList: CDLCaseSyncEnvelope[] = [];
    const dueTodayList: CDLCaseSyncEnvelope[] = [];
    const receivedTodayList: CDLCaseSyncEnvelope[] = [];
    for (const item of cases) {
      if (clinicDayKey(item.record.receivedFromCdlAt) === today) {
        receivedTodayList.push(item);
      }
      if (isOpenCdlCase(item)) {
        open.push(item);
        if (isAtCdlCase(item)) atCdlList.push(item);
        const hasReview = hasCdlQualityIssues(item);
        if (hasReview) reviewList.push(item);
        if (hasReview || isResolvedOverdueCase(item, currentOverdue)) attentionList.push(item);
        if (clinicDayKey(item.record.requestedReturnDate) === today) dueTodayList.push(item);
      } else {
        completed.push(item);
      }
    }
    const recentList = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt)).slice(0, 5);
    return {
      openCases: open,
      completedSyncedRows: completed,
      atCdl: atCdlList,
      needsReview: reviewList,
      attention: attentionList,
      dueToday: dueTodayList,
      receivedToday: receivedTodayList,
      recent: recentList
    };
  }, [cases, currentOverdue, today]);
  const overdue = currentOverdue.rows;
  const newestCaseUpdate = recent[0]?.sync.updatedAt ?? null;
  const overdueHeadlineCount = currentOverdue.headlineCount;
  const overdueUsesExactIds = currentOverdue.mode === "iphone_exact";
  const overdueUsesCountOnlySnapshot = currentOverdue.mode === "iphone_count_only";
  const webOverdueCandidateLabel = `${currentOverdue.webEstimateRows.length} web ${currentOverdue.webEstimateRows.length === 1 ? "estimate" : "estimates"}`;
  const focusQueues: Record<CaseRouteFilter, CDLCaseSyncEnvelope[]> = {
    attention,
    open: openCases,
    overdue,
    review: needsReview,
    "at-cdl": atCdl,
    "due-today": dueToday,
    "received-today": receivedToday,
    all: cases
  };
  const focusedQueue = focusQueues[selectedFocus] ?? overdue;
  const focusedQueueUsesCountOnlySnapshot = selectedFocus === "overdue" && overdueUsesCountOnlySnapshot;
  const focusedQueueCount = selectedFocus === "overdue" ? overdueHeadlineCount : focusedQueue.length;
  const focusedQueueItems = useMemo(
    () => (focusedQueueUsesCountOnlySnapshot ? [] : [...focusedQueue].sort(sortByDueThenUpdated).slice(0, 4)),
    [focusedQueue, focusedQueueUsesCountOnlySnapshot]
  );
  const focusedQueueTone: "default" | "good" | "warn" | "danger" =
    selectedFocus === "attention" || selectedFocus === "overdue" || selectedFocus === "review" ? (focusedQueueCount ? "danger" : "good") :
    selectedFocus === "due-today" || selectedFocus === "at-cdl" ? (focusedQueueCount ? "warn" : "default") :
    focusedQueueCount ? "default" : "good";
  return (
    <div className="page-stack dashboard-page-stack">
      <header className="page-header">
        <div>
          <span className="sr-only" aria-hidden="true">CDL Dashboard</span>
          <span className="eyebrow-label">Clinic operations</span>
          <h1>Dashboard</h1>
          <p>Start with what needs attention, then open the right workspace.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={health?.ok ? "good" : "danger"}>{health?.ok ? "Backend online" : "Backend unavailable"}</StatusPill>
          {stale ? <StatusPill tone="warn">Stale view</StatusPill> : null}
        </div>
      </header>

      <section className="content-band dashboard-priority-band" aria-labelledby="dashboard-priorities-heading">
        <div className="section-heading">
          <div>
            <span className="eyebrow-label">Web case queues</span>
            <h2 id="dashboard-priorities-heading">Today's priorities</h2>
          </div>
          <div className="section-heading-meta">
            <span>{openCases.length} open cases</span>
            <span>Updated {formatDate(lastRefreshedAt)}</span>
          </div>
        </div>
        <div className="metric-grid dashboard-priority-grid" aria-label="Today's priorities">
          <MetricCard
            title="Active cases"
            value={openCases.length}
            note={`${atCdl.length} currently at CDL`}
            icon={<Package size={22} />}
            tone={openCases.length ? "warn" : "good"}
            actionLabel="Open active queue"
            ariaLabel="Open active queue"
            onClick={() => onOpenCaseQueue("open")}
          />
          <MetricCard
            title="Overdue returns"
            value={overdueHeadlineCount}
            note={
              overdueUsesExactIds
                ? `${overdue.length} synced active ${overdue.length === 1 ? "row" : "rows"}${currentOverdue.missingCount ? `; ${currentOverdue.missingCount} still missing` : ""}${currentOverdue.noLongerOpenCount ? `; ${currentOverdue.noLongerOpenCount} no longer open` : ""}`
                : overdueUsesCountOnlySnapshot
                  ? "Latest iPhone count; exact rows unavailable"
                  : "Adaptive web estimate from synced rows"
            }
            icon={<AlertTriangle size={22} />}
            badge={overdueUsesExactIds ? "iPhone exact" : overdueUsesCountOnlySnapshot ? "Count only" : "Web estimate"}
            badgeTone={overdueUsesExactIds ? "good" : "warn"}
            tone={overdueHeadlineCount ? "danger" : "good"}
            actionLabel={overdueUsesCountOnlySnapshot ? undefined : "Open overdue queue"}
            ariaLabel={overdueUsesCountOnlySnapshot ? undefined : "Open overdue queue"}
            onClick={overdueUsesCountOnlySnapshot ? undefined : () => onOpenCaseQueue("overdue")}
          />
          <MetricCard
            title="Needs review"
            value={needsReview.length}
            note="Missing or inconsistent fields"
            icon={<CheckCircle2 size={22} />}
            tone={needsReview.length ? "danger" : "good"}
            actionLabel="Open review queue"
            ariaLabel="Open review queue"
            onClick={() => onOpenCaseQueue("review")}
          />
          <MetricCard
            title="Due today"
            value={dueToday.length}
            note="Requested CDL returns"
            icon={<CalendarCheck size={22} />}
            tone={dueToday.length ? "warn" : "good"}
            actionLabel="Open due today queue"
            ariaLabel="Open due today queue"
            onClick={() => onOpenCaseQueue("due-today")}
          />
        </div>
      </section>

      <section className="dashboard-primary-layout" aria-label="Dashboard work areas">
        <section className="content-band dashboard-focus-panel" aria-label="Priority work queue">
          <div className="section-heading">
            <div>
              <span className="eyebrow-label">Daily work</span>
              <h2>Priority queue</h2>
            </div>
            <div className="section-heading-meta">
              <span>{focusedQueueCount} {focusQueueLabel(selectedFocus).toLowerCase()}</span>
              {focusedQueueUsesCountOnlySnapshot ? null : (
                <button type="button" className="link-button" onClick={() => onOpenCaseQueue(selectedFocus)}>
                  Open full queue
                </button>
              )}
            </div>
          </div>
          <div className="queue-shortcut-grid dashboard-shortcut-grid" aria-label="CDL queue filters">
            <QueueShortcut
              label={overdueUsesExactIds ? "Attention" : "Web attention"}
              count={attention.length}
              note={overdueUsesExactIds ? "Review + iPhone overdue" : "Review + web estimates"}
              filter="attention"
              icon={<AlertTriangle size={18} />}
              tone={attention.length ? "danger" : "good"}
              selected={selectedFocus === "attention"}
              onSelect={setSelectedFocus}
            />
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
              count={overdueHeadlineCount}
              note={overdueUsesExactIds ? "iPhone case list" : overdueUsesCountOnlySnapshot ? "iPhone count only" : "Web estimate"}
              filter="overdue"
              icon={<AlertTriangle size={18} />}
              tone={overdueHeadlineCount ? "danger" : "good"}
              selected={selectedFocus === "overdue"}
              onSelect={setSelectedFocus}
            />
            <QueueShortcut
              label="Review"
              ariaLabel="Focus review queue"
              count={needsReview.length}
              note="Quality check"
              filter="review"
              icon={<CheckCircle2 size={18} />}
              tone={needsReview.length ? "warn" : "good"}
              selected={selectedFocus === "review"}
              onSelect={setSelectedFocus}
            />
            <QueueShortcut
              label="Due today"
              count={dueToday.length}
              note="Requested returns"
              filter="due-today"
              icon={<CalendarCheck size={18} />}
              tone={dueToday.length ? "warn" : "default"}
              selected={selectedFocus === "due-today"}
              onSelect={setSelectedFocus}
            />
            <QueueShortcut
              label="Received"
              ariaLabel="Focus received today queue"
              count={receivedToday.length}
              note="Received today"
              filter="received-today"
              icon={<Package size={18} />}
              tone={receivedToday.length ? "good" : "default"}
              selected={selectedFocus === "received-today"}
              onSelect={setSelectedFocus}
            />
            <QueueShortcut
              label="At CDL"
              count={atCdl.length}
              note="Currently with lab"
              filter="at-cdl"
              icon={<Clock3 size={18} />}
              tone={atCdl.length ? "warn" : "default"}
              selected={selectedFocus === "at-cdl"}
              onSelect={setSelectedFocus}
            />
          </div>
          <QueuePreview
            title={focusQueueLabel(selectedFocus)}
            count={focusedQueueCount}
            summary={
              focusedQueueUsesCountOnlySnapshot
                ? `Latest count-only phone snapshot captured ${formatDate(iphoneDashboardSnapshot?.capturedAt)}`
                : selectedFocus === "overdue" && overdueUsesExactIds
                  ? `${overdue.length} of ${overdueHeadlineCount} exact iPhone ${overdueHeadlineCount === 1 ? "case remains" : "cases remain"} active in this web refresh`
                : focusedQueueCount
                  ? "Open a row to inspect the case"
                  : "No rows need attention in this queue"
            }
            tone={focusedQueueTone}
            filter={selectedFocus}
            icon={<ClipboardList size={18} />}
            items={focusedQueueItems}
            onOpenCase={onOpenCase}
            onOpenCaseQueue={onOpenCaseQueue}
            actionLabel={focusedQueueUsesCountOnlySnapshot ? `Review ${webOverdueCandidateLabel}` : undefined}
            actionAriaLabel={focusedQueueUsesCountOnlySnapshot ? `Review ${webOverdueCandidateLabel} for overdue status` : undefined}
            emptyMessage={
              focusedQueueUsesCountOnlySnapshot
                ? "This legacy iPhone snapshot has a count but no case IDs. Web estimates stay separate and are not presented as the exact iPhone cases."
                : selectedFocus === "overdue" && overdueUsesExactIds && currentOverdue.unavailableCount
                  ? `${currentOverdue.unavailableCount} exact iPhone ${currentOverdue.unavailableCount === 1 ? "case is" : "cases are"} unavailable: ${currentOverdue.missingCount} missing from this refresh and ${currentOverdue.noLongerOpenCount} no longer open.`
                : undefined
            }
          />
        </section>

        <aside className="content-band dashboard-workspaces" aria-labelledby="dashboard-workspaces-heading">
          <div className="section-heading">
            <div>
              <span className="eyebrow-label">Navigation</span>
              <h2 id="dashboard-workspaces-heading">Workspaces</h2>
            </div>
          </div>
          <div className="dashboard-workspace-list">
            <WorkspaceLink
              title="Patients"
              value={iphoneCounts ? iphoneCounts.patients : patientDirectory?.count ?? "--"}
              detail={
                iphoneCounts
                  ? "iPhone snapshot records"
                  : patientDirectory?.source === "patient_endpoint"
                    ? "Patient endpoint rows"
                    : patientDirectory?.source === "case_derived"
                      ? "From synced CDL cases"
                      : "Patient records and linked cases"
              }
              icon={<Users size={19} />}
              ariaLabel="Open synced patients"
              onClick={onOpenPatients}
            />
            <WorkspaceLink
              title="In-House Lab"
              value={iphoneCounts ? iphoneCounts.inHouseLab : atCdl.length}
              detail={iphoneCounts ? `${iphoneCounts.overdueLab} overdue in phone snapshot` : "Lab queue"}
              icon={<Stethoscope size={19} />}
              ariaLabel="Open In-House Lab operations"
              onClick={onOpenLab}
            />
            <WorkspaceLink
              title="Reports"
              value="View"
              detail="Daily and operational reporting"
              icon={<FileText size={19} />}
              ariaLabel="Open reports"
              onClick={onOpenReports}
            />
            <WorkspaceLink
              title="Executive"
              value="View"
              detail="Risk and provider overview"
              icon={<CheckCircle2 size={19} />}
              ariaLabel="Open executive report"
              onClick={onOpenExecutiveReport}
            />
            {caseProofEnabled ? <WorkspaceLink
              title="CaseProof"
              value="Open"
              detail="Check lab-case packet readiness"
              icon={<ShieldCheck size={19} />}
              ariaLabel="Open CaseProof module"
              badge="Packet check"
              module
              onClick={onOpenCaseProof}
            /> : null}
          </div>
          <div className="dashboard-sync-note" role="note">
            <strong>{cases.length} synced CDL rows</strong>
            <span>{openCases.length} open · {completedSyncedRows.length} completed/history</span>
          </div>
        </aside>
      </section>

      <section className="content-band dashboard-recent-band">
        <div className="section-heading">
          <div>
            <span className="eyebrow-label">Activity</span>
            <h2>Recently updated</h2>
          </div>
          <div className="section-heading-meta">
            <span>Web fetched {formatDate(lastRefreshedAt)}</span>
            <span>Newest row {formatDate(newestCaseUpdate)}</span>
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
