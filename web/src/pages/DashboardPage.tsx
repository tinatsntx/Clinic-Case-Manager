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
  getSyntheticCaseProofAccountIsolationSnapshot,
  summarizeCaseProofAccountIsolationSnapshot
} from "../domain/caseProofAccountIsolationSnapshot";
import {
  getSyntheticCaseProofDraftGateSnapshot,
  summarizeCaseProofDraftGateSnapshot
} from "../domain/caseProofDraftGateSnapshot";
import {
  formatCaseProofHumanReviewDecisionSummary,
  getSyntheticCaseProofHumanReviewPreview,
  initialCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewPreview
} from "../domain/caseProofHumanReviewPreview";
import { selectCaseProofAccountScope } from "../domain/caseProofAccountScopeSelection";
import {
  getSyntheticCaseProofDemoPacketHandoffDependencies,
  getSyntheticCaseProofDemoPacketHandoffCompletions,
  getSyntheticCaseProofDemoPacketHandoffExceptions,
  getSyntheticCaseProofDemoPacketHandoffGuardrails,
  getSyntheticCaseProofDemoPacketHandoffOutcomes,
  getSyntheticCaseProofDemoPacketHandoffReadinessToRoute,
  getSyntheticCaseProofDemoPacketHandoffReviewStates,
  getSyntheticCaseProofDemoPacketHandoffRouteBlockers,
  getSyntheticCaseProofDemoPacketHandoffRouteChoices,
  getSyntheticCaseProofDemoPacketHandoffRouteConfirmations,
  getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks,
  getSyntheticCaseProofDemoPacketHandoffRoutePreflights,
  getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests,
  getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators,
  getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts,
  getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists,
  getSyntheticCaseProofDemoWorkflowChecklist,
  getSyntheticCaseProofDemoWorkflowPreview,
  summarizeCaseProofDemoPacketHandoffDependencies,
  summarizeCaseProofDemoPacketHandoffCompletions,
  summarizeCaseProofDemoPacketHandoffExceptions,
  summarizeCaseProofDemoPacketHandoffGuardrails,
  summarizeCaseProofDemoPacketHandoffOutcomes,
  summarizeCaseProofDemoPacketHandoffReadinessToRoute,
  summarizeCaseProofDemoPacketHandoffReviewStates,
  summarizeCaseProofDemoPacketHandoffRouteBlockers,
  summarizeCaseProofDemoPacketHandoffRouteChoices,
  summarizeCaseProofDemoPacketHandoffRouteConfirmations,
  summarizeCaseProofDemoPacketHandoffRouteFinalChecks,
  summarizeCaseProofDemoPacketHandoffRoutePreflights,
  summarizeCaseProofDemoPacketHandoffRouteReadinessReviews,
  summarizeCaseProofDemoPacketHandoffRouteReviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryCards,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDetails,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations,
  summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps,
  summarizeCaseProofDemoPacketHandoffRouteSummaryNotes,
  summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions,
  summarizeCaseProofDemoPacketHandoffRouteSummaryClosures,
  summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps,
  summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs,
  summarizeCaseProofDemoPacketHandoffRouteSummaryDigests,
  summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots,
  summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStates,
  summarizeCaseProofDemoPacketHandoffRouteSummaryQueues,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBoards,
  summarizeCaseProofDemoPacketHandoffRouteSummaryGrids,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLists,
  summarizeCaseProofDemoPacketHandoffRouteSummaryPanels,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStacks,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTables,
  summarizeCaseProofDemoPacketHandoffRouteSummaryRows,
  summarizeCaseProofDemoPacketHandoffRouteSummaryColumns,
  summarizeCaseProofDemoPacketHandoffRouteSummaryCells,
  summarizeCaseProofDemoPacketHandoffRouteSummaryFields,
  summarizeCaseProofDemoPacketHandoffRouteSummaryValues,
  summarizeCaseProofDemoPacketHandoffRouteSummaryMetrics,
  summarizeCaseProofDemoPacketHandoffRouteSummaryIndicators,
  summarizeCaseProofDemoPacketHandoffRouteSummarySignals,
  summarizeCaseProofDemoPacketHandoffRouteSummaryMarkers,
  summarizeCaseProofDemoPacketHandoffRouteSummaryBadges,
  summarizeCaseProofDemoPacketHandoffRouteSummaryChips,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTokens,
  summarizeCaseProofDemoPacketHandoffRouteSummaryTags,
  summarizeCaseProofDemoPacketHandoffRouteSummaryLabels,
  summarizeCaseProofDemoPacketHandoffRouteSummaryPills,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews,
  summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses,
  summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts,
  summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists,
  summarizeCaseProofDemoWorkflowChecklist,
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
  const caseProofAccountScopeVisible = caseProofAccountScopes !== null && !caseProofAccountScopeFailedClosed;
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
  const caseProofAccountIsolationSnapshot = getSyntheticCaseProofAccountIsolationSnapshot();
  const caseProofAccountIsolationSummary =
    summarizeCaseProofAccountIsolationSnapshot(caseProofAccountIsolationSnapshot);
  const caseProofDraftGateSnapshot = getSyntheticCaseProofDraftGateSnapshot();
  const caseProofDraftGateSummary = summarizeCaseProofDraftGateSnapshot(caseProofDraftGateSnapshot);
  const caseProofLabDirectoryVisible =
    !caseProofLabDirectoryError &&
    Array.isArray(caseProofLabDirectoryEntries) &&
    caseProofLabDirectoryEntries.length > 0;
  const caseProofLabDirectoryRows = caseProofLabDirectoryVisible && Array.isArray(caseProofLabDirectoryEntries)
    ? caseProofLabDirectoryEntries
    : [];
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
  const caseProofLabDirectoryCandidateSummary = Array.isArray(caseProofLabDirectoryEntries)
    ? {
        manualPacket: caseProofLabDirectoryEntries.filter((entry) => entry.manualPacketAllowed).length,
        seamless: caseProofLabDirectoryEntries.filter((entry) => entry.seamlessExchangeEligible).length,
        synthetic: caseProofLabDirectoryEntries.filter((entry) => entry.synthetic).length
      }
    : null;
  const caseProofHumanReviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const caseProofHumanReviewSummary = summarizeCaseProofHumanReviewPreview(caseProofHumanReviewPreview);
  const caseProofHumanReviewDecisionSummary = summarizeCaseProofHumanReviewDecisions(
    caseProofHumanReviewPreview,
    initialCaseProofHumanReviewDecisions(caseProofHumanReviewPreview)
  );
  const caseProofDemoWorkflowChecklist = getSyntheticCaseProofDemoWorkflowChecklist();
  const caseProofDemoWorkflowChecklistSummary =
    summarizeCaseProofDemoWorkflowChecklist(caseProofDemoWorkflowChecklist);
  const caseProofDemoWorkflowBlockers = caseProofDemoWorkflowChecklist.filter((item) => item.tone !== "good");
  const caseProofDemoWorkflowDependencies = getSyntheticCaseProofDemoPacketHandoffDependencies();
  const caseProofDemoWorkflowDependencySummary =
    summarizeCaseProofDemoPacketHandoffDependencies(caseProofDemoWorkflowDependencies);
  const caseProofDemoWorkflowReviewStates = getSyntheticCaseProofDemoPacketHandoffReviewStates();
  const caseProofDemoWorkflowReviewStateSummary =
    summarizeCaseProofDemoPacketHandoffReviewStates(caseProofDemoWorkflowReviewStates);
  const caseProofDemoWorkflowExceptions = getSyntheticCaseProofDemoPacketHandoffExceptions();
  const caseProofDemoWorkflowExceptionSummary =
    summarizeCaseProofDemoPacketHandoffExceptions(caseProofDemoWorkflowExceptions);
  const caseProofDemoWorkflowCompletions = getSyntheticCaseProofDemoPacketHandoffCompletions();
  const caseProofDemoWorkflowCompletionSummary =
    summarizeCaseProofDemoPacketHandoffCompletions(caseProofDemoWorkflowCompletions);
  const caseProofDemoWorkflowOutcomes = getSyntheticCaseProofDemoPacketHandoffOutcomes();
  const caseProofDemoWorkflowOutcomeSummary =
    summarizeCaseProofDemoPacketHandoffOutcomes(caseProofDemoWorkflowOutcomes);
  const caseProofDemoWorkflowReadinessToRoute = getSyntheticCaseProofDemoPacketHandoffReadinessToRoute();
  const caseProofDemoWorkflowReadinessToRouteSummary =
    summarizeCaseProofDemoPacketHandoffReadinessToRoute(caseProofDemoWorkflowReadinessToRoute);
  const caseProofDemoWorkflowRouteBlockers = getSyntheticCaseProofDemoPacketHandoffRouteBlockers();
  const caseProofDemoWorkflowRouteBlockerSummary =
    summarizeCaseProofDemoPacketHandoffRouteBlockers(caseProofDemoWorkflowRouteBlockers);
  const caseProofDemoWorkflowRouteChoices = getSyntheticCaseProofDemoPacketHandoffRouteChoices();
  const caseProofDemoWorkflowRouteChoiceSummary =
    summarizeCaseProofDemoPacketHandoffRouteChoices(caseProofDemoWorkflowRouteChoices);
  const caseProofDemoWorkflowRouteReviews = getSyntheticCaseProofDemoPacketHandoffRouteReviews();
  const caseProofDemoWorkflowRouteReviewSummary =
    summarizeCaseProofDemoPacketHandoffRouteReviews(caseProofDemoWorkflowRouteReviews);
  const caseProofDemoWorkflowRouteConfirmations = getSyntheticCaseProofDemoPacketHandoffRouteConfirmations();
  const caseProofDemoWorkflowRouteConfirmationSummary =
    summarizeCaseProofDemoPacketHandoffRouteConfirmations(caseProofDemoWorkflowRouteConfirmations);
  const caseProofDemoWorkflowRouteReadinessReviews = getSyntheticCaseProofDemoPacketHandoffRouteReadinessReviews();
  const caseProofDemoWorkflowRouteReadinessReviewSummary =
    summarizeCaseProofDemoPacketHandoffRouteReadinessReviews(caseProofDemoWorkflowRouteReadinessReviews);
  const caseProofDemoWorkflowRoutePreflights = getSyntheticCaseProofDemoPacketHandoffRoutePreflights();
  const caseProofDemoWorkflowRoutePreflightSummary =
    summarizeCaseProofDemoPacketHandoffRoutePreflights(caseProofDemoWorkflowRoutePreflights);
  const caseProofDemoWorkflowRouteFinalChecks = getSyntheticCaseProofDemoPacketHandoffRouteFinalChecks();
  const caseProofDemoWorkflowRouteFinalCheckSummary =
    summarizeCaseProofDemoPacketHandoffRouteFinalChecks(caseProofDemoWorkflowRouteFinalChecks);
  const caseProofDemoWorkflowRouteSummaryCards = getSyntheticCaseProofDemoPacketHandoffRouteSummaryCards();
  const caseProofDemoWorkflowRouteSummaryCardSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryCards(caseProofDemoWorkflowRouteSummaryCards);
  const caseProofDemoWorkflowRouteSummaryDetails = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDetails();
  const caseProofDemoWorkflowRouteSummaryDetailSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryDetails(caseProofDemoWorkflowRouteSummaryDetails);
  const caseProofDemoWorkflowRouteSummaryNotes = getSyntheticCaseProofDemoPacketHandoffRouteSummaryNotes();
  const caseProofDemoWorkflowRouteSummaryNoteSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryNotes(caseProofDemoWorkflowRouteSummaryNotes);
  const caseProofDemoWorkflowRouteSummaryStatuses = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStatuses();
  const caseProofDemoWorkflowRouteSummaryStatusSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryStatuses(caseProofDemoWorkflowRouteSummaryStatuses);
  const caseProofDemoWorkflowRouteSummaryVerdicts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryVerdicts();
  const caseProofDemoWorkflowRouteSummaryVerdictSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryVerdicts(caseProofDemoWorkflowRouteSummaryVerdicts);
  const caseProofDemoWorkflowRouteSummaryDecisions = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDecisions();
  const caseProofDemoWorkflowRouteSummaryDecisionSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryDecisions(caseProofDemoWorkflowRouteSummaryDecisions);
  const caseProofDemoWorkflowRouteSummaryStaffReviews =
    getSyntheticCaseProofDemoPacketHandoffRouteSummaryStaffReviews();
  const caseProofDemoWorkflowRouteSummaryStaffReviewSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryStaffReviews(caseProofDemoWorkflowRouteSummaryStaffReviews);
  const caseProofDemoWorkflowRouteSummaryFollowUps = getSyntheticCaseProofDemoPacketHandoffRouteSummaryFollowUps();
  const caseProofDemoWorkflowRouteSummaryFollowUpSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryFollowUps(caseProofDemoWorkflowRouteSummaryFollowUps);
  const caseProofDemoWorkflowRouteSummaryWatchlists =
    getSyntheticCaseProofDemoPacketHandoffRouteSummaryWatchlists();
  const caseProofDemoWorkflowRouteSummaryWatchlistSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryWatchlists(caseProofDemoWorkflowRouteSummaryWatchlists);
  const caseProofDemoWorkflowRouteSummaryAttentions =
    getSyntheticCaseProofDemoPacketHandoffRouteSummaryAttentions();
  const caseProofDemoWorkflowRouteSummaryAttentionSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryAttentions(caseProofDemoWorkflowRouteSummaryAttentions);
  const caseProofDemoWorkflowRouteSummaryEscalations =
    getSyntheticCaseProofDemoPacketHandoffRouteSummaryEscalations();
  const caseProofDemoWorkflowRouteSummaryEscalationSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryEscalations(caseProofDemoWorkflowRouteSummaryEscalations);
  const caseProofDemoWorkflowRouteSummaryResolutions =
    getSyntheticCaseProofDemoPacketHandoffRouteSummaryResolutions();
  const caseProofDemoWorkflowRouteSummaryResolutionSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryResolutions(caseProofDemoWorkflowRouteSummaryResolutions);
  const caseProofDemoWorkflowRouteSummaryClosures = getSyntheticCaseProofDemoPacketHandoffRouteSummaryClosures();
  const caseProofDemoWorkflowRouteSummaryClosureSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryClosures(caseProofDemoWorkflowRouteSummaryClosures);
  const caseProofDemoWorkflowRouteSummaryRecaps = getSyntheticCaseProofDemoPacketHandoffRouteSummaryRecaps();
  const caseProofDemoWorkflowRouteSummaryRecapSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryRecaps(caseProofDemoWorkflowRouteSummaryRecaps);
  const caseProofDemoWorkflowRouteSummaryReadouts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryReadouts();
  const caseProofDemoWorkflowRouteSummaryReadoutSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryReadouts(caseProofDemoWorkflowRouteSummaryReadouts);
  const caseProofDemoWorkflowRouteSummaryBriefs = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBriefs();
  const caseProofDemoWorkflowRouteSummaryBriefSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryBriefs(caseProofDemoWorkflowRouteSummaryBriefs);
  const caseProofDemoWorkflowRouteSummaryDigests = getSyntheticCaseProofDemoPacketHandoffRouteSummaryDigests();
  const caseProofDemoWorkflowRouteSummaryDigestSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryDigests(caseProofDemoWorkflowRouteSummaryDigests);
  const caseProofDemoWorkflowRouteSummarySnapshots = getSyntheticCaseProofDemoPacketHandoffRouteSummarySnapshots();
  const caseProofDemoWorkflowRouteSummarySnapshotSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummarySnapshots(caseProofDemoWorkflowRouteSummarySnapshots);
  const caseProofDemoWorkflowRouteSummaryOverviews = getSyntheticCaseProofDemoPacketHandoffRouteSummaryOverviews();
  const caseProofDemoWorkflowRouteSummaryOverviewSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryOverviews(caseProofDemoWorkflowRouteSummaryOverviews);
  const caseProofDemoWorkflowRouteSummaryStates = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStates();
  const caseProofDemoWorkflowRouteSummaryStateSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryStates(caseProofDemoWorkflowRouteSummaryStates);
  const caseProofDemoWorkflowRouteSummaryQueues = getSyntheticCaseProofDemoPacketHandoffRouteSummaryQueues();
  const caseProofDemoWorkflowRouteSummaryQueueSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryQueues(caseProofDemoWorkflowRouteSummaryQueues);
  const caseProofDemoWorkflowRouteSummaryBoards = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBoards();
  const caseProofDemoWorkflowRouteSummaryBoardSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryBoards(caseProofDemoWorkflowRouteSummaryBoards);
  const caseProofDemoWorkflowRouteSummaryGrids = getSyntheticCaseProofDemoPacketHandoffRouteSummaryGrids();
  const caseProofDemoWorkflowRouteSummaryGridSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryGrids(caseProofDemoWorkflowRouteSummaryGrids);
  const caseProofDemoWorkflowRouteSummaryPanels = getSyntheticCaseProofDemoPacketHandoffRouteSummaryPanels();
  const caseProofDemoWorkflowRouteSummaryPanelSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryPanels(caseProofDemoWorkflowRouteSummaryPanels);
  const caseProofDemoWorkflowRouteSummaryLayouts = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLayouts();
  const caseProofDemoWorkflowRouteSummaryLayoutSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryLayouts(caseProofDemoWorkflowRouteSummaryLayouts);
  const caseProofDemoWorkflowRouteSummaryStacks = getSyntheticCaseProofDemoPacketHandoffRouteSummaryStacks();
  const caseProofDemoWorkflowRouteSummaryStackSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryStacks(caseProofDemoWorkflowRouteSummaryStacks);
  const caseProofDemoWorkflowRouteSummaryLists = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLists();
  const caseProofDemoWorkflowRouteSummaryListSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryLists(caseProofDemoWorkflowRouteSummaryLists);
  const caseProofDemoWorkflowRouteSummaryTables = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTables();
  const caseProofDemoWorkflowRouteSummaryTableSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryTables(caseProofDemoWorkflowRouteSummaryTables);
  const caseProofDemoWorkflowRouteSummaryRows = getSyntheticCaseProofDemoPacketHandoffRouteSummaryRows();
  const caseProofDemoWorkflowRouteSummaryRowSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryRows(caseProofDemoWorkflowRouteSummaryRows);
  const caseProofDemoWorkflowRouteSummaryColumns = getSyntheticCaseProofDemoPacketHandoffRouteSummaryColumns();
  const caseProofDemoWorkflowRouteSummaryColumnSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryColumns(caseProofDemoWorkflowRouteSummaryColumns);
  const caseProofDemoWorkflowRouteSummaryCells = getSyntheticCaseProofDemoPacketHandoffRouteSummaryCells();
  const caseProofDemoWorkflowRouteSummaryCellSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryCells(caseProofDemoWorkflowRouteSummaryCells);
  const caseProofDemoWorkflowRouteSummaryFields = getSyntheticCaseProofDemoPacketHandoffRouteSummaryFields();
  const caseProofDemoWorkflowRouteSummaryFieldSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryFields(caseProofDemoWorkflowRouteSummaryFields);
  const caseProofDemoWorkflowRouteSummaryValues = getSyntheticCaseProofDemoPacketHandoffRouteSummaryValues();
  const caseProofDemoWorkflowRouteSummaryValueSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryValues(caseProofDemoWorkflowRouteSummaryValues);
  const caseProofDemoWorkflowRouteSummaryMetrics = getSyntheticCaseProofDemoPacketHandoffRouteSummaryMetrics();
  const caseProofDemoWorkflowRouteSummaryMetricSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryMetrics(caseProofDemoWorkflowRouteSummaryMetrics);
  const caseProofDemoWorkflowRouteSummaryIndicators = getSyntheticCaseProofDemoPacketHandoffRouteSummaryIndicators();
  const caseProofDemoWorkflowRouteSummaryIndicatorSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryIndicators(caseProofDemoWorkflowRouteSummaryIndicators);
  const caseProofDemoWorkflowRouteSummarySignals = getSyntheticCaseProofDemoPacketHandoffRouteSummarySignals();
  const caseProofDemoWorkflowRouteSummarySignalSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummarySignals(caseProofDemoWorkflowRouteSummarySignals);
  const caseProofDemoWorkflowRouteSummaryMarkers = getSyntheticCaseProofDemoPacketHandoffRouteSummaryMarkers();
  const caseProofDemoWorkflowRouteSummaryMarkerSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryMarkers(caseProofDemoWorkflowRouteSummaryMarkers);
  const caseProofDemoWorkflowRouteSummaryBadges = getSyntheticCaseProofDemoPacketHandoffRouteSummaryBadges();
  const caseProofDemoWorkflowRouteSummaryBadgeSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryBadges(caseProofDemoWorkflowRouteSummaryBadges);
  const caseProofDemoWorkflowRouteSummaryChips = getSyntheticCaseProofDemoPacketHandoffRouteSummaryChips();
  const caseProofDemoWorkflowRouteSummaryChipSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryChips(caseProofDemoWorkflowRouteSummaryChips);
  const caseProofDemoWorkflowRouteSummaryTokens = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTokens();
  const caseProofDemoWorkflowRouteSummaryTokenSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryTokens(caseProofDemoWorkflowRouteSummaryTokens);
  const caseProofDemoWorkflowRouteSummaryTags = getSyntheticCaseProofDemoPacketHandoffRouteSummaryTags();
  const caseProofDemoWorkflowRouteSummaryTagSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryTags(caseProofDemoWorkflowRouteSummaryTags);
  const caseProofDemoWorkflowRouteSummaryLabels = getSyntheticCaseProofDemoPacketHandoffRouteSummaryLabels();
  const caseProofDemoWorkflowRouteSummaryLabelSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryLabels(caseProofDemoWorkflowRouteSummaryLabels);
  const caseProofDemoWorkflowRouteSummaryPills = getSyntheticCaseProofDemoPacketHandoffRouteSummaryPills();
  const caseProofDemoWorkflowRouteSummaryPillSummary =
    summarizeCaseProofDemoPacketHandoffRouteSummaryPills(caseProofDemoWorkflowRouteSummaryPills);
  const caseProofDemoGuardrails = getSyntheticCaseProofDemoPacketHandoffGuardrails().filter(
    (item) => item.key !== "runtime-expansion"
  );
  const caseProofDemoGuardrailSummary = summarizeCaseProofDemoPacketHandoffGuardrails(caseProofDemoGuardrails);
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

        <div className="dashboard-cp-detail-archive" aria-label="Archived CaseProof dashboard proof details">
        <section className="content-band dashboard-cp-account-scope" aria-label="CaseProof dashboard account-scope snapshot">
          <div className="section-heading">
            <div>
              <h2>CaseProof account scope</h2>
              <span>Minimized active-scope inventory for local/dev visibility</span>
            </div>
            <StatusPill tone="neutral">Read-only</StatusPill>
          </div>
          <div className="dashboard-cp-account-scope-summary" role="group" aria-label="CaseProof account-scope dashboard status">
            <div>
              <span>Status</span>
              <strong>{caseProofAccountScopeSummary.label}</strong>
              <small>{caseProofAccountScopeSummary.detail}</small>
            </div>
            <StatusPill tone={caseProofAccountScopeSummary.tone}>
              {caseProofAccountScopeFailedClosed ? "No active scope" : "Snapshot only"}
            </StatusPill>
          </div>
          {caseProofAccountScopeVisible && caseProofAccountScopes.length > 0 ? (
            <div className="dashboard-cp-account-scope-list" role="list" aria-label="CaseProof account-scope dashboard rows">
              {caseProofAccountScopes.map((scope) => (
                <div key={`${scope.accountId}:${scope.accountKind}:${scope.userId}:${scope.membershipRole}`} role="listitem" className="dashboard-cp-account-scope-item">
                  <div>
                    <strong>{scope.accountId}</strong>
                    <small>
                      {formatAccountKind(scope.accountKind)} - {scope.membershipRole}
                    </small>
                  </div>
                  <StatusPill tone="neutral">{scope.userId}</StatusPill>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">{caseProofAccountScopeSummary.detail}</div>
          )}
          <p className="dashboard-cp-account-scope-note">
            Read-only snapshot - this does not switch accounts, authorize access, filter cases, store choices, or change routing.
          </p>
        </section>

        <section className="content-band dashboard-cp-account-isolation" aria-label="CaseProof dashboard account-isolation snapshot">
          <div className="section-heading">
            <div>
              <h2>CaseProof account isolation</h2>
              <span>Synthetic account-boundary proof for local/dev visibility</span>
            </div>
            <StatusPill tone="neutral">Synthetic</StatusPill>
          </div>
          <div className="dashboard-cp-account-isolation-summary" role="group" aria-label="CaseProof account-isolation dashboard status">
            <div>
              <span>Status</span>
              <strong>{caseProofAccountIsolationSummary.label}</strong>
              <small>{caseProofAccountIsolationSummary.detail}</small>
            </div>
            <StatusPill tone={caseProofAccountIsolationSummary.tone}>
              {caseProofAccountIsolationSummary.statusLabel}
            </StatusPill>
          </div>
          <div className="dashboard-cp-account-isolation-list" role="list" aria-label="CaseProof account-isolation dashboard rows">
            {caseProofAccountIsolationSnapshot.map((item) => (
              <div key={item.key} role="listitem" className="dashboard-cp-account-isolation-item">
                <div>
                  <strong>{item.scenario}</strong>
                  <small>{item.detail}</small>
                </div>
                <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
              </div>
            ))}
          </div>
          <p className="dashboard-cp-account-isolation-note">
            Synthetic snapshot only - this does not switch accounts, authorize access, filter cases, store choices, route work, read sensitive data, or enable production behavior.
          </p>
        </section>

        <section className="content-band dashboard-cp-external-exchange" aria-label="CaseProof dashboard external-exchange draft snapshot">
          <div className="section-heading">
            <div>
              <h2>CaseProof external exchange</h2>
              <span>Draft gate status for local/dev visibility</span>
            </div>
            <StatusPill tone="neutral">Synthetic</StatusPill>
          </div>
          <div className="dashboard-cp-external-exchange-summary" role="group" aria-label="CaseProof external-exchange draft dashboard status">
            <div>
              <span>Status</span>
              <strong>{caseProofDraftGateSummary.label}</strong>
              <small>{caseProofDraftGateSummary.detail}</small>
            </div>
            <StatusPill tone={caseProofDraftGateSummary.tone}>
              {caseProofDraftGateSummary.statusLabel}
            </StatusPill>
          </div>
          <div className="dashboard-cp-external-exchange-list" role="list" aria-label="CaseProof external-exchange draft dashboard rows">
            {caseProofDraftGateSnapshot.map((item) => (
              <div key={item.key} role="listitem" className="dashboard-cp-external-exchange-item">
                <div>
                  <strong>{item.area}</strong>
                  <small>{item.detail}</small>
                </div>
                <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
              </div>
            ))}
          </div>
          <p className="dashboard-cp-external-exchange-note">
            Dashboard snapshot only - this does not call draft APIs, create drafts, transfer cases, upload files, run AI, or enable production behavior.
          </p>
        </section>

        <section className="content-band dashboard-cp-lab-directory" aria-label="CaseProof dashboard lab-directory snapshot">
          <div className="section-heading">
            <div>
              <h2>CaseProof lab directory</h2>
              <span>Minimized lab-directory inventory for local/dev visibility</span>
            </div>
            <StatusPill tone="neutral">Read-only</StatusPill>
          </div>
          <div className="dashboard-cp-lab-directory-summary" role="group" aria-label="CaseProof lab-directory dashboard status">
            <div>
              <span>Status</span>
              <strong>{caseProofLabDirectorySummary.label}</strong>
              <small>{caseProofLabDirectorySummary.detail}</small>
            </div>
            <StatusPill tone={caseProofLabDirectorySummary.tone}>{caseProofLabDirectorySummary.pill}</StatusPill>
          </div>
          {caseProofLabDirectoryCandidateSummary ? (
            <div className="dashboard-cp-lab-directory-counts" role="group" aria-label="CaseProof lab-directory candidate counts">
              <div>
                <span>Manual packet candidates</span>
                <strong>{caseProofLabDirectoryCandidateSummary.manualPacket}</strong>
              </div>
              <div>
                <span>Seamless candidates</span>
                <strong>{caseProofLabDirectoryCandidateSummary.seamless}</strong>
              </div>
              <div>
                <span>Synthetic rows</span>
                <strong>{caseProofLabDirectoryCandidateSummary.synthetic}</strong>
              </div>
            </div>
          ) : null}
          {caseProofLabDirectoryRows.length > 0 ? (
            <div className="dashboard-cp-lab-directory-list" role="list" aria-label="CaseProof lab-directory dashboard rows">
              {caseProofLabDirectoryRows.map((entry) => (
                <div key={entry.id} role="listitem" className="dashboard-cp-lab-directory-item">
                  <div>
                    <strong>{entry.displayName}</strong>
                    <small>
                      {formatLabDirectoryValue(entry.entryKind)} - {formatLabDirectoryValue(entry.connectionStatus)} - {formatLabDirectoryValue(entry.caseProofVerificationStatus)}
                    </small>
                    <small>ID {entry.id}</small>
                  </div>
                  <div className="dashboard-cp-lab-directory-pills" aria-label={`${entry.displayName} candidate status`}>
                    {entry.manualPacketAllowed ? <StatusPill tone="neutral">Manual packet candidate</StatusPill> : null}
                    {entry.seamlessExchangeEligible ? <StatusPill tone="warn">Seamless candidate</StatusPill> : null}
                    {entry.synthetic ? <StatusPill tone="neutral">Synthetic</StatusPill> : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">{caseProofLabDirectorySummary.detail}</div>
          )}
          <p className="dashboard-cp-lab-directory-note">
            Display names are recognition only. Candidate status does not send cases, approve lab exchange, create public links, or change routing.
          </p>
        </section>

        <section className="content-band dashboard-cp-demo-detail" aria-label="CaseProof demo workflow detail">
          <div className="section-heading">
            <div>
              <h2>CaseProof demo workflow</h2>
              <span>{caseProofDemoWorkflowPreview.packetLabel}</span>
            </div>
            <StatusPill tone={caseProofDemoWorkflowPreview.readinessTone}>{caseProofDemoWorkflowPreview.readinessLabel}</StatusPill>
          </div>
          <div className="dashboard-cp-demo-summary" role="group" aria-label="CaseProof demo workflow facts">
            <div>
              <span>Clinic</span>
              <strong>{caseProofDemoWorkflowPreview.accountLabel}</strong>
            </div>
            <div>
              <span>Lab</span>
              <strong>{caseProofDemoWorkflowPreview.labLabel}</strong>
            </div>
            <div>
              <span>Route</span>
              <strong>{caseProofDemoWorkflowPreview.routeLabel}</strong>
            </div>
            <div>
              <span>Ready steps</span>
              <strong>{caseProofDemoWorkflowSummary.ready}/{caseProofDemoWorkflowSummary.total}</strong>
            </div>
          </div>
          <div className="dashboard-cp-demo-steps" role="list" aria-label="CaseProof demo workflow steps">
            {caseProofDemoWorkflowPreview.steps.map((step) => (
              <div key={step.key} role="listitem" className="dashboard-cp-demo-step">
                <div>
                  <strong>{step.label}</strong>
                  <small>{step.detail}</small>
                </div>
                <StatusPill tone={step.tone}>{step.statusLabel}</StatusPill>
              </div>
            ))}
          </div>
          <div className="dashboard-cp-demo-guardrails" role="group" aria-label="CaseProof demo workflow safeguards">
            <div className="dashboard-cp-demo-guardrail-summary">
              <div>
                <strong>Disabled safeguards</strong>
                <small>
                  {caseProofDemoGuardrailSummary.clear} clear, {caseProofDemoGuardrailSummary.blocked} parked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-guardrail-list" role="list" aria-label="CaseProof disabled safeguards">
              {caseProofDemoGuardrails.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-guardrail">
                  <div>
                    <strong>{item.guardrail}</strong>
                    <small>{item.evidence}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-next" role="group" aria-label="CaseProof demo workflow next setup">
            <div>
              <strong>Next setup cue</strong>
              <small>Review demo checklist in Settings before any send path exists.</small>
            </div>
            <StatusPill tone="neutral">Parked</StatusPill>
          </div>
          <div className="dashboard-cp-demo-checklist" role="group" aria-label="CaseProof demo workflow setup checklist status">
            <div>
              <strong>Setup checklist status</strong>
              <small>Synthetic checklist is visible in Settings; no action path is enabled.</small>
            </div>
            <StatusPill tone="good">Visible</StatusPill>
          </div>
          <div className="dashboard-cp-demo-readiness" role="group" aria-label="CaseProof demo workflow readiness mini-checklist">
            <div className="dashboard-cp-demo-readiness-summary">
              <div>
                <strong>Workflow readiness checklist</strong>
                <small>
                  {caseProofDemoWorkflowChecklistSummary.ready} ready, {caseProofDemoWorkflowChecklistSummary.attention} needs review, {caseProofDemoWorkflowChecklistSummary.locked} locked
                </small>
              </div>
              <StatusPill tone="warn">Review needed</StatusPill>
            </div>
            <div className="dashboard-cp-demo-readiness-list" role="list" aria-label="CaseProof workflow readiness checklist items">
              {caseProofDemoWorkflowChecklist.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-readiness-item">
                  <div>
                    <strong>{item.requirement}</strong>
                    <small>{item.ownerLabel} - {item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-human-review"
            role="group"
            aria-label="CaseProof demo workflow human-review checkpoint summary"
          >
            <div className="dashboard-cp-demo-human-review-summary">
              <div>
                <strong>Human-review checkpoint</strong>
                <small>
                  {caseProofHumanReviewSummary.cleared} clear, {caseProofHumanReviewSummary.attention} needs review;{" "}
                  {formatCaseProofHumanReviewDecisionSummary(caseProofHumanReviewDecisionSummary)}
                </small>
              </div>
              <StatusPill tone={caseProofHumanReviewPreview.reviewTone}>
                {caseProofHumanReviewPreview.reviewStatusLabel}
              </StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-human-review-list"
              role="list"
              aria-label="CaseProof workflow human-review checkpoint items"
            >
              <div role="listitem" className="dashboard-cp-demo-human-review-item">
                <div>
                  <strong>Packet</strong>
                  <small>{caseProofHumanReviewPreview.packetLabel}</small>
                </div>
                <StatusPill tone="neutral">{caseProofHumanReviewPreview.templateLabel}</StatusPill>
              </div>
              <div role="listitem" className="dashboard-cp-demo-human-review-item">
                <div>
                  <strong>Draft boundary</strong>
                  <small>
                    {caseProofHumanReviewPreview.draftStateLabel}; {caseProofHumanReviewPreview.manualPacketLabel}
                  </small>
                </div>
                <StatusPill tone="warn">Review first</StatusPill>
              </div>
              <div role="listitem" className="dashboard-cp-demo-human-review-item">
                <div>
                  <strong>Exchange state</strong>
                  <small>{caseProofHumanReviewPreview.exchangeLabel}</small>
                </div>
                <StatusPill tone="neutral">No action</StatusPill>
              </div>
              <div role="listitem" className="dashboard-cp-demo-human-review-item">
                <div>
                  <strong>Local-only proof</strong>
                  <small>Dashboard readout is passive and changes no packet state.</small>
                </div>
                <StatusPill tone="neutral">Read-only</StatusPill>
              </div>
            </div>
            <div
              className="dashboard-cp-demo-human-review-requirements"
              role="group"
              aria-label="CaseProof demo workflow human-review requirement snapshot"
            >
              <div className="dashboard-cp-demo-human-review-requirement-summary">
                <div>
                  <strong>Requirement snapshot</strong>
                  <small>
                    {caseProofHumanReviewSummary.total} items; {caseProofHumanReviewSummary.cleared} clear,{" "}
                    {caseProofHumanReviewSummary.attention} needs review
                  </small>
                </div>
                <StatusPill tone="neutral">Synthetic</StatusPill>
              </div>
              <div
                className="dashboard-cp-demo-human-review-requirement-list"
                role="list"
                aria-label="CaseProof human-review requirement rows"
              >
                {caseProofHumanReviewPreview.requirements.map((item) => (
                  <div key={item.key} role="listitem" className="dashboard-cp-demo-human-review-requirement">
                    <div>
                      <strong>{item.label}</strong>
                      <small>{item.evidence}</small>
                    </div>
                    <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="dashboard-cp-demo-blockers" role="group" aria-label="CaseProof demo workflow readiness blockers">
            <div className="dashboard-cp-demo-blocker-summary">
              <div>
                <strong>Readiness blockers</strong>
                <small>
                  {caseProofDemoWorkflowChecklistSummary.attention} needs review, {caseProofDemoWorkflowChecklistSummary.locked} locked
                </small>
              </div>
              <StatusPill tone="warn">Review needed</StatusPill>
            </div>
            <div className="dashboard-cp-demo-blocker-list" role="list" aria-label="CaseProof workflow readiness blocker items">
              {caseProofDemoWorkflowBlockers.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-blocker">
                  <div>
                    <strong>{item.requirement}</strong>
                    <small>{item.ownerLabel} - {item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-dependencies" role="group" aria-label="CaseProof demo workflow readiness dependencies">
            <div className="dashboard-cp-demo-dependency-summary">
              <div>
                <strong>Workflow dependencies</strong>
                <small>
                  {caseProofDemoWorkflowDependencySummary.clear} clear, {caseProofDemoWorkflowDependencySummary.review} needs review,{" "}
                  {caseProofDemoWorkflowDependencySummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-dependency-list" role="list" aria-label="CaseProof workflow readiness dependency items">
              {caseProofDemoWorkflowDependencies.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-dependency">
                  <div>
                    <strong>{item.dependency}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-review-states" role="group" aria-label="CaseProof demo workflow review-state summary">
            <div className="dashboard-cp-demo-review-state-summary">
              <div>
                <strong>Workflow review states</strong>
                <small>
                  {caseProofDemoWorkflowReviewStateSummary.clear} clear, {caseProofDemoWorkflowReviewStateSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowReviewStateSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-review-state-list" role="list" aria-label="CaseProof workflow review-state items">
              {caseProofDemoWorkflowReviewStates.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-review-state">
                  <div>
                    <strong>{item.reviewArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-exceptions" role="group" aria-label="CaseProof demo workflow exception summary">
            <div className="dashboard-cp-demo-exception-summary">
              <div>
                <strong>Workflow exceptions</strong>
                <small>
                  {caseProofDemoWorkflowExceptionSummary.clear} clear, {caseProofDemoWorkflowExceptionSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowExceptionSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-exception-list" role="list" aria-label="CaseProof workflow exception items">
              {caseProofDemoWorkflowExceptions.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-exception">
                  <div>
                    <strong>{item.exceptionArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-completions" role="group" aria-label="CaseProof demo workflow completion summary">
            <div className="dashboard-cp-demo-completion-summary">
              <div>
                <strong>Workflow completions</strong>
                <small>
                  {caseProofDemoWorkflowCompletionSummary.clear} clear, {caseProofDemoWorkflowCompletionSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowCompletionSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-completion-list" role="list" aria-label="CaseProof workflow completion items">
              {caseProofDemoWorkflowCompletions.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-completion">
                  <div>
                    <strong>{item.completionArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-outcomes" role="group" aria-label="CaseProof demo workflow outcome summary">
            <div className="dashboard-cp-demo-outcome-summary">
              <div>
                <strong>Workflow outcomes</strong>
                <small>
                  {caseProofDemoWorkflowOutcomeSummary.clear} clear, {caseProofDemoWorkflowOutcomeSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowOutcomeSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-outcome-list" role="list" aria-label="CaseProof workflow outcome items">
              {caseProofDemoWorkflowOutcomes.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-outcome">
                  <div>
                    <strong>{item.outcomeArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-readiness-to-route" role="group" aria-label="CaseProof demo workflow readiness-to-route summary">
            <div className="dashboard-cp-demo-readiness-to-route-summary">
              <div>
                <strong>Workflow readiness to route</strong>
                <small>
                  {caseProofDemoWorkflowReadinessToRouteSummary.clear} clear, {caseProofDemoWorkflowReadinessToRouteSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowReadinessToRouteSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-readiness-to-route-list" role="list" aria-label="CaseProof workflow readiness-to-route items">
              {caseProofDemoWorkflowReadinessToRoute.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-readiness-to-route-item">
                  <div>
                    <strong>{item.readinessArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-route-blockers" role="group" aria-label="CaseProof demo workflow route-blocker summary">
            <div className="dashboard-cp-demo-route-blocker-summary">
              <div>
                <strong>Workflow route blockers</strong>
                <small>
                  {caseProofDemoWorkflowRouteBlockerSummary.clear} clear, {caseProofDemoWorkflowRouteBlockerSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowRouteBlockerSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-route-blocker-list" role="list" aria-label="CaseProof workflow route-blocker items">
              {caseProofDemoWorkflowRouteBlockers.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-blocker">
                  <div>
                    <strong>{item.blockerArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-route-choices" role="group" aria-label="CaseProof demo workflow route-choice summary">
            <div className="dashboard-cp-demo-route-choice-summary">
              <div>
                <strong>Workflow route choices</strong>
                <small>
                  {caseProofDemoWorkflowRouteChoiceSummary.clear} clear, {caseProofDemoWorkflowRouteChoiceSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowRouteChoiceSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-route-choice-list" role="list" aria-label="CaseProof workflow route-choice items">
              {caseProofDemoWorkflowRouteChoices.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-choice">
                  <div>
                    <strong>{item.choiceArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-route-reviews" role="group" aria-label="CaseProof demo workflow route-review summary">
            <div className="dashboard-cp-demo-route-review-summary">
              <div>
                <strong>Workflow route reviews</strong>
                <small>
                  {caseProofDemoWorkflowRouteReviewSummary.clear} clear, {caseProofDemoWorkflowRouteReviewSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowRouteReviewSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-route-review-list" role="list" aria-label="CaseProof workflow route-review items">
              {caseProofDemoWorkflowRouteReviews.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-review">
                  <div>
                    <strong>{item.routeReviewArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-route-confirmations" role="group" aria-label="CaseProof demo workflow route-confirmation summary">
            <div className="dashboard-cp-demo-route-confirmation-summary">
              <div>
                <strong>Workflow route confirmations</strong>
                <small>
                  {caseProofDemoWorkflowRouteConfirmationSummary.clear} clear, {caseProofDemoWorkflowRouteConfirmationSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowRouteConfirmationSummary.blocked} blocked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-route-confirmation-list" role="list" aria-label="CaseProof workflow route-confirmation items">
              {caseProofDemoWorkflowRouteConfirmations.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-confirmation">
                  <div>
                    <strong>{item.routeConfirmationArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-readiness-reviews"
            role="group"
            aria-label="CaseProof demo workflow route-readiness review preview summary"
          >
            <div className="dashboard-cp-demo-route-readiness-review-summary">
              <div>
                <strong>Workflow route-readiness review preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteReadinessReviewSummary.ready} ready,{" "}
                  {caseProofDemoWorkflowRouteReadinessReviewSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowRouteReadinessReviewSummary.parked} parked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-readiness-review-list"
              role="list"
              aria-label="CaseProof workflow route-readiness review preview items"
            >
              {caseProofDemoWorkflowRouteReadinessReviews.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-readiness-review">
                  <div>
                    <strong>{item.routeReadinessReviewArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div className="dashboard-cp-demo-route-preflights" role="group" aria-label="CaseProof demo workflow route-preflight preview summary">
            <div className="dashboard-cp-demo-route-preflight-summary">
              <div>
                <strong>Workflow route-preflight preview</strong>
                <small>
                  {caseProofDemoWorkflowRoutePreflightSummary.ready} ready, {caseProofDemoWorkflowRoutePreflightSummary.review} needs review,{" "}
                  {caseProofDemoWorkflowRoutePreflightSummary.parked} parked
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div className="dashboard-cp-demo-route-preflight-list" role="list" aria-label="CaseProof workflow route-preflight preview items">
              {caseProofDemoWorkflowRoutePreflights.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-preflight">
                  <div>
                    <strong>{item.routePreflightArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-final-checks"
            role="group"
            aria-label="CaseProof demo workflow route-final-check preview summary"
          >
            <div className="dashboard-cp-demo-route-final-check-summary">
              <div>
                <strong>Workflow route-final-check preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteFinalCheckSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteFinalCheckSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteFinalCheckSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteFinalCheckSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-final-check-list"
              role="list"
              aria-label="CaseProof workflow route-final-check preview items"
            >
              {caseProofDemoWorkflowRouteFinalChecks.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-final-check">
                  <div>
                    <strong>{item.routeFinalCheckArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-cards"
            role="group"
            aria-label="CaseProof demo workflow route-summary-card preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-card-summary">
              <div>
                <strong>Workflow route-summary-card preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryCardSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryCardSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryCardSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryCardSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-card-list"
              role="list"
              aria-label="CaseProof workflow route-summary-card preview items"
            >
              {caseProofDemoWorkflowRouteSummaryCards.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-card">
                  <div>
                    <strong>{item.routeSummaryCardArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-details"
            role="group"
            aria-label="CaseProof demo workflow route-summary-detail preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-detail-summary">
              <div>
                <strong>Workflow route-summary-detail preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryDetailSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryDetailSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryDetailSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryDetailSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-detail-list"
              role="list"
              aria-label="CaseProof workflow route-summary-detail preview items"
            >
              {caseProofDemoWorkflowRouteSummaryDetails.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-detail">
                  <div>
                    <strong>{item.routeSummaryDetailArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-notes"
            role="group"
            aria-label="CaseProof demo workflow route-summary-note preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-note-summary">
              <div>
                <strong>Workflow route-summary-note preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryNoteSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryNoteSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryNoteSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryNoteSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-note-list"
              role="list"
              aria-label="CaseProof workflow route-summary-note preview items"
            >
              {caseProofDemoWorkflowRouteSummaryNotes.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-note">
                  <div>
                    <strong>{item.routeSummaryNoteArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-statuses"
            role="group"
            aria-label="CaseProof demo workflow route-summary-status preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-status-summary">
              <div>
                <strong>Workflow route-summary-status preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryStatusSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryStatusSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryStatusSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryStatusSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-status-list"
              role="list"
              aria-label="CaseProof workflow route-summary-status preview items"
            >
              {caseProofDemoWorkflowRouteSummaryStatuses.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-status">
                  <div>
                    <strong>{item.routeSummaryStatusArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-verdicts"
            role="group"
            aria-label="CaseProof demo workflow route-summary-verdict preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-verdict-summary">
              <div>
                <strong>Workflow route-summary-verdict preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryVerdictSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryVerdictSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryVerdictSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryVerdictSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-verdict-list"
              role="list"
              aria-label="CaseProof workflow route-summary-verdict preview items"
            >
              {caseProofDemoWorkflowRouteSummaryVerdicts.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-verdict">
                  <div>
                    <strong>{item.routeSummaryVerdictArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-decisions"
            role="group"
            aria-label="CaseProof demo workflow route-summary-decision preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-decision-summary">
              <div>
                <strong>Workflow route-summary-decision preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryDecisionSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryDecisionSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryDecisionSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryDecisionSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-decision-list"
              role="list"
              aria-label="CaseProof workflow route-summary-decision preview items"
            >
              {caseProofDemoWorkflowRouteSummaryDecisions.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-decision">
                  <div>
                    <strong>{item.routeSummaryDecisionArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-staff-reviews"
            role="group"
            aria-label="CaseProof demo workflow route-summary-staff-review preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-staff-review-summary">
              <div>
                <strong>Workflow route-summary-staff-review preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryStaffReviewSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryStaffReviewSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryStaffReviewSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryStaffReviewSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-staff-review-list"
              role="list"
              aria-label="CaseProof workflow route-summary-staff-review preview items"
            >
              {caseProofDemoWorkflowRouteSummaryStaffReviews.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-staff-review">
                  <div>
                    <strong>{item.routeSummaryStaffReviewArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-follow-ups"
            role="group"
            aria-label="CaseProof demo workflow route-summary-follow-up preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-follow-up-summary">
              <div>
                <strong>Workflow route-summary-follow-up preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryFollowUpSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryFollowUpSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryFollowUpSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryFollowUpSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-follow-up-list"
              role="list"
              aria-label="CaseProof workflow route-summary-follow-up preview items"
            >
              {caseProofDemoWorkflowRouteSummaryFollowUps.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-follow-up">
                  <div>
                    <strong>{item.routeSummaryFollowUpArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-watchlists"
            role="group"
            aria-label="CaseProof demo workflow route-summary-watchlist preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-watchlist-summary">
              <div>
                <strong>Workflow route-summary-watchlist preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryWatchlistSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryWatchlistSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryWatchlistSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryWatchlistSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-watchlist-list"
              role="list"
              aria-label="CaseProof workflow route-summary-watchlist preview items"
            >
              {caseProofDemoWorkflowRouteSummaryWatchlists.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-watchlist">
                  <div>
                    <strong>{item.routeSummaryWatchlistArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-attentions"
            role="group"
            aria-label="CaseProof demo workflow route-summary-attention preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-attention-summary">
              <div>
                <strong>Workflow route-summary-attention preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryAttentionSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryAttentionSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryAttentionSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryAttentionSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-attention-list"
              role="list"
              aria-label="CaseProof workflow route-summary-attention preview items"
            >
              {caseProofDemoWorkflowRouteSummaryAttentions.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-attention">
                  <div>
                    <strong>{item.routeSummaryAttentionArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-escalations"
            role="group"
            aria-label="CaseProof demo workflow route-summary-escalation preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-escalation-summary">
              <div>
                <strong>Workflow route-summary-escalation preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryEscalationSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryEscalationSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryEscalationSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryEscalationSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-escalation-list"
              role="list"
              aria-label="CaseProof workflow route-summary-escalation preview items"
            >
              {caseProofDemoWorkflowRouteSummaryEscalations.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-escalation">
                  <div>
                    <strong>{item.routeSummaryEscalationArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-resolutions"
            role="group"
            aria-label="CaseProof demo workflow route-summary-resolution preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-resolution-summary">
              <div>
                <strong>Workflow route-summary-resolution preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryResolutionSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryResolutionSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryResolutionSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryResolutionSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-resolution-list"
              role="list"
              aria-label="CaseProof workflow route-summary-resolution preview items"
            >
              {caseProofDemoWorkflowRouteSummaryResolutions.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-resolution">
                  <div>
                    <strong>{item.routeSummaryResolutionArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-closures"
            role="group"
            aria-label="CaseProof demo workflow route-summary-closure preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-closure-summary">
              <div>
                <strong>Workflow route-summary-closure preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryClosureSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryClosureSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryClosureSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryClosureSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-closure-list"
              role="list"
              aria-label="CaseProof workflow route-summary-closure preview items"
            >
              {caseProofDemoWorkflowRouteSummaryClosures.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-closure">
                  <div>
                    <strong>{item.routeSummaryClosureArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-recaps"
            role="group"
            aria-label="CaseProof demo workflow route-summary-recap preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-recap-summary">
              <div>
                <strong>Workflow route-summary-recap preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryRecapSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryRecapSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryRecapSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryRecapSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-recap-list"
              role="list"
              aria-label="CaseProof workflow route-summary-recap preview items"
            >
              {caseProofDemoWorkflowRouteSummaryRecaps.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-recap">
                  <div>
                    <strong>{item.routeSummaryRecapArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-readouts"
            role="group"
            aria-label="CaseProof demo workflow route-summary-readout preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-readout-summary">
              <div>
                <strong>Workflow route-summary-readout preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryReadoutSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryReadoutSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryReadoutSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryReadoutSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-readout-list"
              role="list"
              aria-label="CaseProof workflow route-summary-readout preview items"
            >
              {caseProofDemoWorkflowRouteSummaryReadouts.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-readout">
                  <div>
                    <strong>{item.routeSummaryReadoutArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-briefs"
            role="group"
            aria-label="CaseProof demo workflow route-summary-brief preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-brief-summary">
              <div>
                <strong>Workflow route-summary-brief preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryBriefSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryBriefSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryBriefSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryBriefSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-brief-list"
              role="list"
              aria-label="CaseProof workflow route-summary-brief preview items"
            >
              {caseProofDemoWorkflowRouteSummaryBriefs.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-brief">
                  <div>
                    <strong>{item.routeSummaryBriefArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-digests"
            role="group"
            aria-label="CaseProof demo workflow route-summary-digest preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-digest-summary">
              <div>
                <strong>Workflow route-summary-digest preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryDigestSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryDigestSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryDigestSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryDigestSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-digest-list"
              role="list"
              aria-label="CaseProof workflow route-summary-digest preview items"
            >
              {caseProofDemoWorkflowRouteSummaryDigests.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-digest">
                  <div>
                    <strong>{item.routeSummaryDigestArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-snapshots"
            role="group"
            aria-label="CaseProof demo workflow route-summary-snapshot preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-snapshot-summary">
              <div>
                <strong>Workflow route-summary-snapshot preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummarySnapshotSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummarySnapshotSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummarySnapshotSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummarySnapshotSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-snapshot-list"
              role="list"
              aria-label="CaseProof workflow route-summary-snapshot preview items"
            >
              {caseProofDemoWorkflowRouteSummarySnapshots.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-snapshot">
                  <div>
                    <strong>{item.routeSummarySnapshotArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-overviews"
            role="group"
            aria-label="CaseProof demo workflow route-summary-overview preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-overview-summary">
              <div>
                <strong>Workflow route-summary-overview preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryOverviewSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryOverviewSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryOverviewSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryOverviewSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-overview-list"
              role="list"
              aria-label="CaseProof workflow route-summary-overview preview items"
            >
              {caseProofDemoWorkflowRouteSummaryOverviews.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-overview">
                  <div>
                    <strong>{item.routeSummaryOverviewArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-states"
            role="group"
            aria-label="CaseProof demo workflow route-summary-state preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-state-summary">
              <div>
                <strong>Workflow route-summary-state preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryStateSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryStateSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryStateSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryStateSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-state-list"
              role="list"
              aria-label="CaseProof workflow route-summary-state preview items"
            >
              {caseProofDemoWorkflowRouteSummaryStates.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-state">
                  <div>
                    <strong>{item.routeSummaryStateArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-queues"
            role="group"
            aria-label="CaseProof demo workflow route-summary-queue preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-queue-summary">
              <div>
                <strong>Workflow route-summary-queue preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryQueueSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryQueueSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryQueueSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryQueueSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-queue-list"
              role="list"
              aria-label="CaseProof workflow route-summary-queue preview items"
            >
              {caseProofDemoWorkflowRouteSummaryQueues.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-queue">
                  <div>
                    <strong>{item.routeSummaryQueueArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-boards"
            role="group"
            aria-label="CaseProof demo workflow route-summary-board preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-board-summary">
              <div>
                <strong>Workflow route-summary-board preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryBoardSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryBoardSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryBoardSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryBoardSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-board-list"
              role="list"
              aria-label="CaseProof workflow route-summary-board preview items"
            >
              {caseProofDemoWorkflowRouteSummaryBoards.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-board">
                  <div>
                    <strong>{item.routeSummaryBoardArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-grids"
            role="group"
            aria-label="CaseProof demo workflow route-summary-grid preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-grid-summary">
              <div>
                <strong>Workflow route-summary-grid preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryGridSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryGridSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryGridSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryGridSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-grid-list"
              role="list"
              aria-label="CaseProof workflow route-summary-grid preview items"
            >
              {caseProofDemoWorkflowRouteSummaryGrids.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-grid">
                  <div>
                    <strong>{item.routeSummaryGridArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-panels"
            role="group"
            aria-label="CaseProof demo workflow route-summary-panel preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-panel-summary">
              <div>
                <strong>Workflow route-summary-panel preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryPanelSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryPanelSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryPanelSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryPanelSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-panel-list"
              role="list"
              aria-label="CaseProof workflow route-summary-panel preview items"
            >
              {caseProofDemoWorkflowRouteSummaryPanels.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-panel">
                  <div>
                    <strong>{item.routeSummaryPanelArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-layouts"
            role="group"
            aria-label="CaseProof demo workflow route-summary-layout preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-layout-summary">
              <div>
                <strong>Workflow route-summary-layout preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryLayoutSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryLayoutSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryLayoutSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryLayoutSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-layout-list"
              role="list"
              aria-label="CaseProof workflow route-summary-layout preview items"
            >
              {caseProofDemoWorkflowRouteSummaryLayouts.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-layout">
                  <div>
                    <strong>{item.routeSummaryLayoutArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-stacks"
            role="group"
            aria-label="CaseProof demo workflow route-summary-stack preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-stack-summary">
              <div>
                <strong>Workflow route-summary-stack preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryStackSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryStackSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryStackSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryStackSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-stack-list"
              role="list"
              aria-label="CaseProof workflow route-summary-stack preview items"
            >
              {caseProofDemoWorkflowRouteSummaryStacks.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-stack">
                  <div>
                    <strong>{item.routeSummaryStackArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-lists"
            role="group"
            aria-label="CaseProof demo workflow route-summary-list preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-list-summary">
              <div>
                <strong>Workflow route-summary-list preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryListSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryListSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryListSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryListSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-list-list"
              role="list"
              aria-label="CaseProof workflow route-summary-list preview items"
            >
              {caseProofDemoWorkflowRouteSummaryLists.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-list">
                  <div>
                    <strong>{item.routeSummaryListArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-tables"
            role="group"
            aria-label="CaseProof demo workflow route-summary-table preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-table-summary">
              <div>
                <strong>Workflow route-summary-table preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryTableSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryTableSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryTableSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryTableSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-table-list"
              role="list"
              aria-label="CaseProof workflow route-summary-table preview items"
            >
              {caseProofDemoWorkflowRouteSummaryTables.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-table">
                  <div>
                    <strong>{item.routeSummaryTableArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-rows"
            role="group"
            aria-label="CaseProof demo workflow route-summary-row preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-row-summary">
              <div>
                <strong>Workflow route-summary-row preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryRowSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryRowSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryRowSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryRowSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-row-list"
              role="list"
              aria-label="CaseProof workflow route-summary-row preview items"
            >
              {caseProofDemoWorkflowRouteSummaryRows.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-row">
                  <div>
                    <strong>{item.routeSummaryRowArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-columns"
            role="group"
            aria-label="CaseProof demo workflow route-summary-column preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-column-summary">
              <div>
                <strong>Workflow route-summary-column preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryColumnSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryColumnSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryColumnSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryColumnSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-column-list"
              role="list"
              aria-label="CaseProof workflow route-summary-column preview items"
            >
              {caseProofDemoWorkflowRouteSummaryColumns.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-column">
                  <div>
                    <strong>{item.routeSummaryColumnArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-cells"
            role="group"
            aria-label="CaseProof demo workflow route-summary-cell preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-cell-summary">
              <div>
                <strong>Workflow route-summary-cell preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryCellSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryCellSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryCellSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryCellSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-cell-list"
              role="list"
              aria-label="CaseProof workflow route-summary-cell preview items"
            >
              {caseProofDemoWorkflowRouteSummaryCells.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-cell">
                  <div>
                    <strong>{item.routeSummaryCellArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-fields"
            role="group"
            aria-label="CaseProof demo workflow route-summary-field preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-field-summary">
              <div>
                <strong>Workflow route-summary-field preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryFieldSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryFieldSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryFieldSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryFieldSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-field-list"
              role="list"
              aria-label="CaseProof workflow route-summary-field preview items"
            >
              {caseProofDemoWorkflowRouteSummaryFields.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-field">
                  <div>
                    <strong>{item.routeSummaryFieldArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-values"
            role="group"
            aria-label="CaseProof demo workflow route-summary-value preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-value-summary">
              <div>
                <strong>Workflow route-summary-value preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryValueSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryValueSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryValueSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryValueSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-value-list"
              role="list"
              aria-label="CaseProof workflow route-summary-value preview items"
            >
              {caseProofDemoWorkflowRouteSummaryValues.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-value">
                  <div>
                    <strong>{item.routeSummaryValueArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-metrics"
            role="group"
            aria-label="CaseProof demo workflow route-summary-metric preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-metric-summary">
              <div>
                <strong>Workflow route-summary-metric preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryMetricSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryMetricSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryMetricSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryMetricSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-metric-list"
              role="list"
              aria-label="CaseProof workflow route-summary-metric preview items"
            >
              {caseProofDemoWorkflowRouteSummaryMetrics.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-metric">
                  <div>
                    <strong>{item.routeSummaryMetricArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-indicators"
            role="group"
            aria-label="CaseProof demo workflow route-summary-indicator preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-indicator-summary">
              <div>
                <strong>Workflow route-summary-indicator preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryIndicatorSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryIndicatorSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryIndicatorSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryIndicatorSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-indicator-list"
              role="list"
              aria-label="CaseProof workflow route-summary-indicator preview items"
            >
              {caseProofDemoWorkflowRouteSummaryIndicators.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-indicator">
                  <div>
                    <strong>{item.routeSummaryIndicatorArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-signals"
            role="group"
            aria-label="CaseProof demo workflow route-summary-signal preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-signal-summary">
              <div>
                <strong>Workflow route-summary-signal preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummarySignalSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummarySignalSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummarySignalSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummarySignalSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-signal-list"
              role="list"
              aria-label="CaseProof workflow route-summary-signal preview items"
            >
              {caseProofDemoWorkflowRouteSummarySignals.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-signal">
                  <div>
                    <strong>{item.routeSummarySignalArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-markers"
            role="group"
            aria-label="CaseProof demo workflow route-summary-marker preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-marker-summary">
              <div>
                <strong>Workflow route-summary-marker preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryMarkerSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryMarkerSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryMarkerSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryMarkerSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-marker-list"
              role="list"
              aria-label="CaseProof workflow route-summary-marker preview items"
            >
              {caseProofDemoWorkflowRouteSummaryMarkers.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-marker">
                  <div>
                    <strong>{item.routeSummaryMarkerArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-badges"
            role="group"
            aria-label="CaseProof demo workflow route-summary-badge preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-badge-summary">
              <div>
                <strong>Workflow route-summary-badge preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryBadgeSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryBadgeSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryBadgeSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryBadgeSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-badge-list"
              role="list"
              aria-label="CaseProof workflow route-summary-badge preview items"
            >
              {caseProofDemoWorkflowRouteSummaryBadges.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-badge">
                  <div>
                    <strong>{item.routeSummaryBadgeArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-chips"
            role="group"
            aria-label="CaseProof demo workflow route-summary-chip preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-chip-summary">
              <div>
                <strong>Workflow route-summary-chip preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryChipSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryChipSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryChipSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryChipSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-chip-list"
              role="list"
              aria-label="CaseProof workflow route-summary-chip preview items"
            >
              {caseProofDemoWorkflowRouteSummaryChips.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-chip">
                  <div>
                    <strong>{item.routeSummaryChipArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-tokens"
            role="group"
            aria-label="CaseProof demo workflow route-summary-token preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-token-summary">
              <div>
                <strong>Workflow route-summary-token preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryTokenSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryTokenSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryTokenSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryTokenSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-token-list"
              role="list"
              aria-label="CaseProof workflow route-summary-token preview items"
            >
              {caseProofDemoWorkflowRouteSummaryTokens.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-token">
                  <div>
                    <strong>{item.routeSummaryTokenArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-tags"
            role="group"
            aria-label="CaseProof demo workflow route-summary-tag preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-tag-summary">
              <div>
                <strong>Workflow route-summary-tag preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryTagSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryTagSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryTagSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryTagSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-tag-list"
              role="list"
              aria-label="CaseProof workflow route-summary-tag preview items"
            >
              {caseProofDemoWorkflowRouteSummaryTags.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-tag">
                  <div>
                    <strong>{item.routeSummaryTagArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-labels"
            role="group"
            aria-label="CaseProof demo workflow route-summary-label preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-label-summary">
              <div>
                <strong>Workflow route-summary-label preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryLabelSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryLabelSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryLabelSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryLabelSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-label-list"
              role="list"
              aria-label="CaseProof workflow route-summary-label preview items"
            >
              {caseProofDemoWorkflowRouteSummaryLabels.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-label">
                  <div>
                    <strong>{item.routeSummaryLabelArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
          <div
            className="dashboard-cp-demo-route-summary-pills"
            role="group"
            aria-label="CaseProof demo workflow route-summary-pill preview summary"
          >
            <div className="dashboard-cp-demo-route-summary-pill-summary">
              <div>
                <strong>Workflow route-summary-pill preview</strong>
                <small>
                  {caseProofDemoWorkflowRouteSummaryPillSummary.visible} visible,{" "}
                  {caseProofDemoWorkflowRouteSummaryPillSummary.open} open item,{" "}
                  {caseProofDemoWorkflowRouteSummaryPillSummary.parked} parked,{" "}
                  {caseProofDemoWorkflowRouteSummaryPillSummary.outsideDemo} outside demo
                </small>
              </div>
              <StatusPill tone="neutral">Read-only</StatusPill>
            </div>
            <div
              className="dashboard-cp-demo-route-summary-pill-list"
              role="list"
              aria-label="CaseProof workflow route-summary-pill preview items"
            >
              {caseProofDemoWorkflowRouteSummaryPills.map((item) => (
                <div key={item.key} role="listitem" className="dashboard-cp-demo-route-summary-pill">
                  <div>
                    <strong>{item.routeSummaryPillArea}</strong>
                    <small>{item.detail}</small>
                  </div>
                  <StatusPill tone={item.tone}>{item.statusLabel}</StatusPill>
                </div>
              ))}
            </div>
          </div>
        </section>
        </div>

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
