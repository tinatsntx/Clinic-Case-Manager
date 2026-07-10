import { AlertTriangle, CalendarCheck, CheckCircle2, Clock3, Package, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ApiClient } from "../api/client";
import { CaseTable } from "../components/CaseTable";
import { ScanReceiveButton } from "../components/ScanReceiveButton";
import { StatusPill } from "../components/StatusPill";
import { WalkoverBatchPanel } from "../components/WalkoverBatchPanel";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, isOverdueAtCdl, isQueuedWalkover, statusDisplayLabel } from "../domain/cdlCaseMetrics";
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CaseRouteFilter } from "../routes/routes";
import type { CDLCaseSyncEnvelope, IPhoneDashboardSnapshot, Session } from "../types";

type QuickFilter = CaseRouteFilter;
type SortMode = "updated" | "due";

const quickFilters: QuickFilter[] = ["attention", "open", "overdue", "review", "at-cdl", "due-today", "received-today", "all"];

function isSameLocalDay(value: string | null, now: Date = new Date()): boolean {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
}

function quickFilterLabel(filter: QuickFilter, hasIphoneSnapshot = false): string {
  const labels: Record<QuickFilter, string> = {
    attention: "Attention",
    open: "Open",
    overdue: hasIphoneSnapshot ? "Web overdue candidates" : "Overdue",
    review: "Review",
    "at-cdl": "At CDL",
    "due-today": "Due today",
    "received-today": "Received today",
    all: "All"
  };
  return labels[filter];
}

function matchesQuickFilter(item: CDLCaseSyncEnvelope, quickFilter: QuickFilter, turnaroundSettings: CdlTurnaroundRuleSettings): boolean {
  if (quickFilter === "attention") return hasCdlQualityIssues(item) || isOverdueAtCdl(item, new Date(), turnaroundSettings);
  if (quickFilter === "open") return isOpenCdlCase(item);
  if (quickFilter === "overdue") return isOverdueAtCdl(item, new Date(), turnaroundSettings);
  if (quickFilter === "review") return hasCdlQualityIssues(item);
  if (quickFilter === "at-cdl") return isOpenCdlCase(item) && isAtCdlCase(item);
  if (quickFilter === "due-today") return isOpenCdlCase(item) && isSameLocalDay(item.record.requestedReturnDate);
  if (quickFilter === "received-today") return isSameLocalDay(item.record.receivedFromCdlAt);
  return true;
}

function matchesSearch(item: CDLCaseSyncEnvelope, loweredQuery: string): boolean {
  if (!loweredQuery) return true;
  const searchableText = [
    item.record.patientIdentifier,
    item.record.providerName,
    item.record.caseType,
    item.record.doctorCaseId ?? "",
    item.record.product ?? "",
    item.record.labName
  ]
    .join(" ")
    .toLowerCase();
  const normalizedQuery = normalizeSearchToken(loweredQuery);
  return searchableText.includes(loweredQuery) || (normalizedQuery.length > 0 && normalizeSearchToken(searchableText).includes(normalizedQuery));
}

function normalizeSearchToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function filterTone(count: number, filter: QuickFilter): "neutral" | "good" | "warn" | "danger" {
  if (filter === "overdue" || filter === "review") return count > 0 ? "danger" : "good";
  if (filter === "due-today" || filter === "at-cdl") return count > 0 ? "warn" : "neutral";
  return count > 0 ? "neutral" : "good";
}

export function CaseListPage({
  cases,
  turnaroundSettings,
  initialQuickFilter,
  onOpenCase,
  canEdit,
  apiClient,
  session,
  onRefresh,
  iphoneDashboardSnapshot = null
}: {
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings: CdlTurnaroundRuleSettings;
  initialQuickFilter?: CaseRouteFilter;
  onOpenCase: (id: string) => void;
  canEdit?: boolean;
  apiClient?: ApiClient;
  session?: Session | null;
  onRefresh?: () => void;
  iphoneDashboardSnapshot?: IPhoneDashboardSnapshot | null;
}) {
  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>(initialQuickFilter ?? "attention");
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [sortMode, setSortMode] = useState<SortMode>("updated");
  const phoneOverdueCount = iphoneDashboardSnapshot?.counts.overdueCases ?? null;
  const hasIphoneSnapshot = phoneOverdueCount !== null;

  useEffect(() => {
    if (initialQuickFilter) {
      setQuickFilter(initialQuickFilter);
    }
  }, [initialQuickFilter]);

  const queuedWalkoverCases = useMemo(() => cases.filter(isQueuedWalkover), [cases]);
  const providers = useMemo(() => [...new Set(cases.map((item) => item.record.providerName))].sort(), [cases]);
  const loweredQuery = query.trim().toLowerCase();
  const hasSearch = loweredQuery.length > 0;
  const refinedCases = useMemo(
    () =>
      cases
        .filter((item) => statusFilter === "all" || item.record.status === statusFilter)
        .filter((item) => providerFilter === "all" || item.record.providerName === providerFilter)
        .filter((item) => matchesSearch(item, loweredQuery)),
    [cases, loweredQuery, providerFilter, statusFilter]
  );
  const queueCounts = useMemo(
    () =>
      quickFilters.reduce(
        (counts, filter) => {
          counts[filter] = refinedCases.filter((item) => matchesQuickFilter(item, filter, turnaroundSettings)).length;
          return counts;
        },
        {} as Record<QuickFilter, number>
      ),
    [refinedCases, turnaroundSettings]
  );
  const filteredCases = useMemo(() => {
    return refinedCases
      .filter((item) => hasSearch || matchesQuickFilter(item, quickFilter, turnaroundSettings))
      .sort((a, b) => {
        if (sortMode === "due") {
          return (a.record.requestedReturnDate ?? "9999").localeCompare(b.record.requestedReturnDate ?? "9999");
        }
        return b.sync.updatedAt.localeCompare(a.sync.updatedAt);
      });
  }, [hasSearch, quickFilter, refinedCases, sortMode, turnaroundSettings]);
  const queueSummaryCards = [
    {
      label: "Active",
      ariaLabel: "Show active cases",
      filter: "open" as QuickFilter,
      count: queueCounts.open,
      note: `${queueCounts["at-cdl"]} at CDL`,
      icon: <Package size={18} />
    },
    {
      label: hasIphoneSnapshot ? "Web candidates" : "Overdue",
      ariaLabel: hasIphoneSnapshot ? "Show web overdue candidates" : "Show overdue cases",
      filter: "overdue" as QuickFilter,
      count: queueCounts.overdue,
      note: phoneOverdueCount !== null ? `iPhone overdue: ${phoneOverdueCount}` : "Web estimate",
      icon: <AlertTriangle size={18} />
    },
    {
      label: "Due today",
      ariaLabel: "Show cases due today",
      filter: "due-today" as QuickFilter,
      count: queueCounts["due-today"],
      note: "Requested return today",
      icon: <CalendarCheck size={18} />
    },
    {
      label: "Review",
      ariaLabel: "Show review cases",
      filter: "review" as QuickFilter,
      count: queueCounts.review,
      note: "Quality checks",
      icon: <CheckCircle2 size={18} />
    }
  ];
  const resultSummary =
    refinedCases.length === cases.length
      ? `Showing ${filteredCases.length} of ${cases.length} synced rows`
      : `Showing ${filteredCases.length} of ${refinedCases.length} matching rows`;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>CDL Cases</h1>
          <p>
            {hasSearch ? "Search results" : `${quickFilterLabel(quickFilter, hasIphoneSnapshot)} queue`} - {filteredCases.length} cases in view
          </p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={filterTone(phoneOverdueCount ?? queueCounts.overdue, "overdue")}>
            {phoneOverdueCount !== null ? `${phoneOverdueCount} iPhone overdue` : `${queueCounts.overdue} web overdue estimate`}
          </StatusPill>
          <StatusPill tone={filterTone(queueCounts.review, "review")}>{`${queueCounts.review} review`}</StatusPill>
          <StatusPill tone={filterTone(queueCounts.open, "open")}>{`${queueCounts.open} active`}</StatusPill>
        </div>
      </header>
      {quickFilter === "overdue" && phoneOverdueCount !== null && phoneOverdueCount !== queueCounts.overdue ? (
        <div className="conflict-panel" role="status">
          <AlertTriangle size={18} />
          <span>
            <strong>Overdue sources differ:</strong> the latest iPhone snapshot reports {phoneOverdueCount} overdue
            {phoneOverdueCount === 1 ? " case" : " cases"}. This table shows {queueCounts.overdue} synced-row
            {queueCounts.overdue === 1 ? " candidate" : " candidates"} under the web&apos;s local rule. The snapshot is
            count-only, so the exact iPhone cases are not available in this web list.
          </span>
        </div>
      ) : null}
      {canEdit && apiClient && queuedWalkoverCases.length > 0 && (
        <WalkoverBatchPanel
          queuedCases={queuedWalkoverCases}
          apiClient={apiClient}
          session={session ?? null}
          onBatchComplete={onRefresh ?? (() => undefined)}
        />
      )}
      <section className="case-list-summary" aria-label="Case queue summary">
        {queueSummaryCards.map((card) => (
          <button
            key={card.label}
            type="button"
            className={`case-summary-card${quickFilter === card.filter ? " active" : ""}`}
            onClick={() => setQuickFilter(card.filter)}
            aria-label={card.ariaLabel}
          >
            <span className="queue-shortcut-icon">{card.icon}</span>
            <strong>{card.count}</strong>
            <span>{card.label}</span>
            <small>{card.note}</small>
          </button>
        ))}
      </section>
      <section className="toolbar cases-toolbar">
        <label className="search-box">
          <Search size={18} />
          <input placeholder="Search cases" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <ScanReceiveButton cases={cases} onCaseFound={onOpenCase} />
        <select aria-label="Status filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="all">All statuses</option>
          <option value="intake">{statusDisplayLabel("intake")}</option>
          <option value="at-CDL">{statusDisplayLabel("at-CDL")}</option>
          <option value="completed">{statusDisplayLabel("completed")}</option>
          <option value="rework">{statusDisplayLabel("rework")}</option>
        </select>
        <select aria-label="Provider filter" value={providerFilter} onChange={(event) => setProviderFilter(event.target.value)}>
          <option value="all">All providers</option>
          {providers.map((provider) => (
            <option key={provider} value={provider}>
              {provider}
            </option>
          ))}
        </select>
        <select aria-label="Sort cases" value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
          <option value="updated">Sort by updated</option>
          <option value="due">Sort by due date</option>
        </select>
        <div className="segmented-control" aria-label="Case filters">
          {quickFilters.map((filter) => (
            <button
              key={filter}
              type="button"
              className={quickFilter === filter ? "active" : ""}
              onClick={() => setQuickFilter(filter)}
              aria-label={quickFilterLabel(filter, hasIphoneSnapshot)}
            >
              <span className="segment-label">{quickFilterLabel(filter, hasIphoneSnapshot)}</span>
              <span className="segment-count" aria-hidden="true">
                {queueCounts[filter]}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="case-list-results" aria-label="Case results">
        <div className="case-list-result-bar">
          <span>
            <Clock3 size={16} />
            {resultSummary}
          </span>
          <small>
            {hasSearch ? "Search ignores queue tabs" : `${quickFilterLabel(quickFilter, hasIphoneSnapshot)} queue`},{" "}
            {sortMode === "due" ? "due date first" : "newest update first"}
          </small>
        </div>
        {filteredCases.length ? (
          <CaseTable cases={filteredCases} turnaroundSettings={turnaroundSettings} onOpen={onOpenCase} />
        ) : (
          <div className="empty-state empty-state-action">
            <strong>No cases match this view.</strong>
            <span>Clear search or show all synced rows to reset the queue.</span>
            <button type="button" onClick={() => {
              setQuery("");
              setQuickFilter("all");
              setStatusFilter("all");
              setProviderFilter("all");
            }}>
              Show all cases
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
