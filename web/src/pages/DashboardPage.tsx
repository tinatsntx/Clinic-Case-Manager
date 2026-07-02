import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  ChartBar,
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
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import {
  getSyntheticCaseProofDraftGateSnapshot,
  summarizeCaseProofDraftGateSnapshot
} from "../domain/caseProofDraftGateSnapshot";
import { selectCaseProofAccountScope } from "../domain/caseProofAccountScopeSelection";
import {
  getSyntheticCaseProofDemoWorkflowPreview,
  summarizeCaseProofDemoWorkflowPreview
} from "../domain/caseProofDemoWorkflowPreview";
import type { CaseRouteFilter } from "../routes/routes";
import type {
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CDLCaseSyncEnvelope,
  HealthResponse,
  IPhoneDashboardSnapshot
} from "../types";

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

function formatAccountKind(value: string): string {
  const labels: Record<string, string> = {
    dental_lab: "Dental lab",
    doctor_office: "Doctor office",
    platform_admin: "Platform admin",
    va_clinic: "VA clinic"
  };
  if (labels[value]) {
    return labels[value];
  }
  return value
    .split(/[_-]+/u)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function summarizeAccountScopeKinds(scopes: readonly CaseProofAccountScope[]): string {
  const kinds = scopes.map((scope) => formatAccountKind(scope.accountKind));
  return Array.from(new Set(kinds)).join(", ");
}

function formatLabDirectoryValue(value: string): string {
  const labels: Record<string, string> = {
    caseproof_lab: "CaseProof lab",
    in_house_lab: "In-house lab",
    unmanaged_lab: "Unmanaged lab"
  };
  if (labels[value]) {
    return labels[value];
  }
  return value
    .split(/[_-]+/u)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function summarizeLabDirectoryKinds(entries: readonly CaseProofLabDirectoryEntry[]): string {
  const kinds = entries.map((entry) => formatLabDirectoryValue(entry.entryKind));
  return Array.from(new Set(kinds)).join(", ");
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
  turnaroundSettings,
  health,
  iphoneDashboardSnapshot,
  caseProofAccountScopes,
  caseProofLabDirectoryEntries,
  caseProofLabDirectoryError,
  lastRefreshedAt,
  stale,
  onOpenCase,
  onOpenCaseQueue,
  onOpenLab,
  onOpenPatients,
  onOpenExecutiveReport,
  onOpenReports,
  onOpenSettings
}: {
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings: CdlTurnaroundRuleSettings;
  health: HealthResponse | null;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  caseProofAccountScopes: CaseProofAccountScope[] | null;
  caseProofLabDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  caseProofLabDirectoryError: boolean;
  lastRefreshedAt: string | null;
  stale: boolean;
  onOpenCase: (id: string) => void;
  onOpenCaseQueue: (filter: CaseRouteFilter) => void;
  onOpenLab: () => void;
  onOpenPatients: () => void;
  onOpenExecutiveReport: () => void;
  onOpenReports: () => void;
  onOpenSettings: () => void;
}) {
  const [selectedFocus, setSelectedFocus] = useState<CaseRouteFilter>("overdue");
  const iphoneCounts = iphoneDashboardSnapshot?.counts ?? null;
  const openCases = cases.filter(isOpenCdlCase);
  const completedSyncedRows = cases.filter((item) => !isOpenCdlCase(item));
  const atCdl = openCases.filter(isAtCdlCase);
  const overdue = openCases.filter((item) => isOverdueAtCdl(item, new Date(), turnaroundSettings));
  const needsReview = openCases.filter(hasCdlQualityIssues);
  const attention = openCases.filter((item) => hasCdlQualityIssues(item) || isOverdueAtCdl(item, new Date(), turnaroundSettings));
  const dueToday = openCases.filter((item) => isSameLocalDay(item.record.requestedReturnDate));
  const receivedToday = cases.filter((item) => isSameLocalDay(item.record.receivedFromCdlAt));
  const caseProofDemoWorkflowPreview = getSyntheticCaseProofDemoWorkflowPreview();
  const caseProofDemoWorkflowSummary = summarizeCaseProofDemoWorkflowPreview(caseProofDemoWorkflowPreview);
  const caseProofAccountScopeGuard = selectCaseProofAccountScope(caseProofAccountScopes ?? [], null);
  const caseProofAccountScopeFailedClosed =
    caseProofAccountScopes !== null &&
    (caseProofAccountScopeGuard.status === "ambiguous_scope" || caseProofAccountScopeGuard.status === "invalid_scope_list");
  const caseProofAccountScopeSummary =
    caseProofAccountScopes === null
      ? {
          label: "Not loaded",
          detail: "No account-scope probe data is loaded on the Dashboard yet.",
          tone: "neutral" as const
        }
      : caseProofAccountScopeFailedClosed
        ? {
            label: "Fail closed",
            detail: "The account-scope list is duplicate or invalid, so Dashboard does not show an active scope.",
            tone: "danger" as const
          }
        : caseProofAccountScopes.length === 0
          ? {
              label: "No scopes",
              detail: "The read-only account-scope route responded, but no active memberships were returned.",
              tone: "warn" as const
            }
          : {
              label: "Available",
              detail: `${caseProofAccountScopes.length} active scope${caseProofAccountScopes.length === 1 ? "" : "s"} visible: ${summarizeAccountScopeKinds(caseProofAccountScopes)}.`,
              tone: "good" as const
            };
  const caseProofDraftGateSnapshot = getSyntheticCaseProofDraftGateSnapshot();
  const caseProofDraftGateSummary = summarizeCaseProofDraftGateSnapshot(caseProofDraftGateSnapshot);
  const caseProofLabDirectorySummary = caseProofLabDirectoryError
    ? {
        label: "Error",
        detail: "The read-only lab-directory probe failed; raw backend details stay hidden.",
        tone: "danger" as const,
        pill: "Unavailable"
      }
    : caseProofLabDirectoryEntries === undefined
      ? {
          label: "Not loaded",
          detail: "No lab-directory probe data is loaded on the Dashboard yet.",
          tone: "neutral" as const,
          pill: "Snapshot only"
        }
      : caseProofLabDirectoryEntries === null
        ? {
            label: "Unavailable",
            detail: "The read-only lab-directory route is disabled or inaccessible.",
            tone: "neutral" as const,
            pill: "Route off"
          }
        : caseProofLabDirectoryEntries.length === 0
          ? {
              label: "No entries",
              detail: "The read-only lab-directory route responded, but no account-bound entries were returned.",
              tone: "warn" as const,
              pill: "Snapshot only"
            }
          : {
              label: "Available",
              detail: `${caseProofLabDirectoryEntries.length} directory entr${caseProofLabDirectoryEntries.length === 1 ? "y" : "ies"} visible: ${summarizeLabDirectoryKinds(caseProofLabDirectoryEntries)}.`,
              tone: "good" as const,
              pill: "Snapshot only"
            };
  const caseProofDemoTone =
    caseProofDemoWorkflowPreview.readinessTone === "neutral" ? "default" : caseProofDemoWorkflowPreview.readinessTone;
  const recent = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt)).slice(0, 5);
  const activeFocus = [...openCases].sort(sortByDueThenUpdated);
  const overdueFocus = [...overdue].sort(sortByDueThenUpdated);
  const reportFocus = [...overdue].sort((a, b) => a.record.providerName.localeCompare(b.record.providerName) || sortByDueThenUpdated(a, b));
  const newestCaseUpdate = recent[0]?.sync.updatedAt ?? null;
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
  const focusedQueueItems = [...focusedQueue].sort(sortByDueThenUpdated).slice(0, 4);
  const focusedQueueTone: "default" | "good" | "warn" | "danger" =
    selectedFocus === "overdue" || selectedFocus === "review" ? (focusedQueue.length ? "danger" : "good") :
    selectedFocus === "due-today" || selectedFocus === "at-cdl" ? (focusedQueue.length ? "warn" : "default") :
    focusedQueue.length ? "default" : "good";
  const topCasesOpen = iphoneCounts ? iphoneCounts.casesOpen : openCases.length;
  const topCasesOpenNote = iphoneCounts
    ? `${iphoneCounts.overdueCases} overdue`
    : `${atCdl.length} at CDL; ${overdue.length} overdue`;
  const topCasesOpenTone = (iphoneCounts ? iphoneCounts.overdueCases : overdue.length) ? "warn" : "default";
  return (
    <div className="page-stack dashboard-page-stack">
      <header className="page-header">
        <div>
          <h1>Clinic Case Manager</h1>
          <span className="eyebrow-label">CDL Dashboard</span>
          <p>Case queues, risk, and daily work in one view.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={health?.ok ? "good" : "danger"}>{health?.ok ? "Backend online" : "Backend unavailable"}</StatusPill>
          {stale ? <StatusPill tone="warn">Stale view</StatusPill> : null}
        </div>
      </header>

      <section className="dashboard-command-main" aria-label="Dashboard command center">
        <section className="metric-grid executive-metrics" aria-label="Operations snapshot">
          <MetricCard
            title="Patients"
            value={iphoneCounts ? iphoneCounts.patients : "--"}
            note={iphoneCounts ? "Active records" : "Pending"}
            icon={<Users size={22} />}
            tone="default"
            actionLabel="Open patients"
            ariaLabel="Open synced patients"
            onClick={onOpenPatients}
          />
          <MetricCard
            title="Open Tasks"
            value={iphoneCounts ? iphoneCounts.openTasks : "--"}
            note={iphoneCounts ? `${iphoneCounts.dueTodayTasks} due today` : "Pending"}
            icon={<CheckCircle2 size={22} />}
            tone={iphoneCounts && iphoneCounts.openTasks ? "warn" : "default"}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="Cases Open"
            value={topCasesOpen}
            note={topCasesOpenNote}
            icon={<Package size={22} />}
            tone={topCasesOpenTone}
            actionLabel="Open active queue"
            ariaLabel="Open active queue"
            onClick={() => onOpenCaseQueue("open")}
          />
          <MetricCard
            title="Review Queue"
            value={iphoneCounts ? iphoneCounts.reviewQueue : needsReview.length}
            note="Needs quality check"
            icon={<AlertTriangle size={22} />}
            tone={(iphoneCounts ? iphoneCounts.reviewQueue : needsReview.length) ? "danger" : "good"}
            actionLabel="Open review queue"
            ariaLabel="Open review queue"
            onClick={() => onOpenCaseQueue("review")}
          />
          <MetricCard
            title="In-House Lab"
            value={iphoneCounts ? iphoneCounts.inHouseLab : "--"}
            note={iphoneCounts ? `${iphoneCounts.overdueLab} overdue` : "Pending"}
            icon={<Stethoscope size={22} />}
            tone={iphoneCounts && iphoneCounts.overdueLab ? "danger" : iphoneCounts && iphoneCounts.inHouseLab ? "warn" : "default"}
            actionLabel="Open lab view"
            ariaLabel="Open In-House Lab operations"
            onClick={onOpenLab}
          />
          <MetricCard
            title="Reports"
            value={iphoneCounts ? iphoneCounts.reports : overdue.length}
            note="Reports + risk"
            icon={<FileText size={22} />}
            tone={(iphoneCounts ? iphoneCounts.reports : overdue.length) ? "danger" : "good"}
            actionLabel="Open reports"
            ariaLabel="Open reports"
            onClick={onOpenReports}
          />
          <MetricCard
            title="Executive Report"
            value={attention.length}
            note="Risk actions"
            icon={<ChartBar size={22} />}
            tone={overdue.length || needsReview.length ? "warn" : "good"}
            actionLabel="Open executive report"
            ariaLabel="Open executive report"
            onClick={onOpenExecutiveReport}
          />
          <MetricCard
            title="CaseProof"
            value="Preview"
            note="Readiness panel"
            icon={<CheckCircle2 size={22} />}
            badge="Read-only"
            badgeTone="neutral"
            tone="default"
            actionLabel="Open readiness"
            ariaLabel="Open CaseProof readiness"
            onClick={onOpenSettings}
          />
          <MetricCard
            title="CaseProof Demo"
            value={`${caseProofDemoWorkflowSummary.ready}/${caseProofDemoWorkflowSummary.total}`}
            note={`${caseProofDemoWorkflowPreview.packetLabel} - ${caseProofDemoWorkflowPreview.readinessLabel}`}
            icon={<ClipboardList size={22} />}
            badge="Synthetic"
            badgeTone="warn"
            tone={caseProofDemoTone}
            actionLabel="Open demo workflow"
            ariaLabel="Open CaseProof demo workflow"
            onClick={onOpenSettings}
          />
          <MetricCard
            title="Equipment Due"
            value={iphoneCounts ? iphoneCounts.equipmentDue : "--"}
            note={iphoneCounts ? `${iphoneCounts.equipmentDueSoon} due soon` : "Pending"}
            icon={<AlertTriangle size={22} />}
            tone={iphoneCounts && iphoneCounts.equipmentDue ? "warn" : "default"}
            disabled={!iphoneCounts}
          />
          <MetricCard
            title="Asset Data"
            value={iphoneCounts ? iphoneCounts.assetDataMissing : "--"}
            note="Missing fields"
            icon={<DatabaseZap size={22} />}
            tone={iphoneCounts && iphoneCounts.assetDataMissing ? "warn" : "default"}
            disabled={!iphoneCounts}
          />
        </section>

        <section className="queue-shortcut-grid dashboard-shortcut-grid" aria-label="CDL queue shortcuts">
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
            note="Past CDL rule"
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

        <section className="content-band dashboard-cp-summary" aria-label="CaseProof dashboard summary">
          <div className="section-heading">
            <div>
              <h2>CaseProof summary</h2>
              <span>Compact local/dev status; detailed proof lives in Settings</span>
            </div>
            <StatusPill tone="neutral">Read-only</StatusPill>
          </div>
          <div className="dashboard-cp-summary-grid" role="list" aria-label="CaseProof dashboard summary rows">
            <div role="listitem" className="dashboard-cp-summary-item">
              <span>Workflow preview</span>
              <strong>{caseProofDemoWorkflowPreview.readinessLabel}</strong>
              <small>
                {caseProofDemoWorkflowSummary.ready}/{caseProofDemoWorkflowSummary.total} synthetic steps ready; open Settings for the checklist and packet proof.
              </small>
            </div>
            <div role="listitem" className="dashboard-cp-summary-item">
              <span>Account scope</span>
              <strong>{caseProofAccountScopeSummary.label}</strong>
              <small>{caseProofAccountScopeSummary.detail}</small>
            </div>
            <div role="listitem" className="dashboard-cp-summary-item">
              <span>Lab directory</span>
              <strong>{caseProofLabDirectorySummary.label}</strong>
              <small>{caseProofLabDirectorySummary.detail}</small>
            </div>
            <div role="listitem" className="dashboard-cp-summary-item">
              <span>External exchange</span>
              <strong>{caseProofDraftGateSummary.label}</strong>
              <small>{caseProofDraftGateSummary.detail}</small>
            </div>
          </div>
          <p className="dashboard-cp-summary-note">
            Dashboard now keeps CaseProof to this compact overview. Settings remains the detailed read-only home for readiness, account scopes, lab directory, human review proof, and synthetic workflow details.
          </p>
          <p className="dashboard-cp-summary-note">
            No writes, sending, uploads, AI review, public links, production flags, account switching, routing changes, or PHI behavior are enabled here.
          </p>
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
            summary="Past CDL turnaround rule"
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
