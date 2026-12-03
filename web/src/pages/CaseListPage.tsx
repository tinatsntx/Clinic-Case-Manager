import { AlertTriangle, CalendarCheck, CheckCircle2, Clock3, Package, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ApiClient } from "../api/client";
import { CaseTable } from "../components/CaseTable";
import { ScanReceiveButton } from "../components/ScanReceiveButton";
import { StatusPill } from "../components/StatusPill";
import { WalkoverBatchPanel } from "../components/WalkoverBatchPanel";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, isQueuedWalkover, statusDisplayLabel } from "../domain/cdlCaseMetrics";
import { isResolvedOverdueCase, type CurrentOverdueResolution, type CurrentOverdueSourceMode } from "../domain/cdlOverdueSource";
import { clinicDayKey } from "../domain/clinicTime";
import { doctorIdentityKey } from "../domain/doctorIdentity";
import type { CaseRouteFilter } from "../routes/routes";
import type { CDLCaseSyncEnvelope, Session } from "../types";

type QuickFilter = CaseRouteFilter;
type SortMode = "updated" | "due";
export type CaseOwnershipFilter = "my" | "all";

const quickFilters: QuickFilter[] = ["attention", "open", "overdue", "review", "at-cdl", "due-today", "received-today", "all"];

function quickFilterLabel(filter: QuickFilter, overdueMode: CurrentOverdueSourceMode): string {
  const labels: Record<QuickFilter, string> = {
    attention: "Attention",
    open: "Open",
    overdue: overdueMode === "iphone_count_only" ? "Web overdue estimates" : "Overdue",
    review: "Review",
    "at-cdl": "At CDL",
    "due-today": "Due today",
    "received-today": "Received today",
    all: "All"
  };
  return labels[filter];
}

function matchesQuickFilter(item: CDLCaseSyncEnvelope, quickFilter: QuickFilter, currentOverdue: CurrentOverdueResolution, today: string): boolean {
  if (quickFilter === "attention") return hasCdlQualityIssues(item) || isResolvedOverdueCase(item, currentOverdue);
  if (quickFilter === "open") return isOpenCdlCase(item);
  if (quickFilter === "overdue") return isResolvedOverdueCase(item, currentOverdue);
  if (quickFilter === "review") return hasCdlQualityIssues(item);
  if (quickFilter === "at-cdl") return isOpenCdlCase(item) && isAtCdlCase(item);
  if (quickFilter === "due-today") return isOpenCdlCase(item) && clinicDayKey(item.record.requestedReturnDate) === today;
  if (quickFilter === "received-today") return clinicDayKey(item.record.receivedFromCdlAt) === today;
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
  currentOverdue,
  initialQuickFilter,
  onOpenCase,
  canEdit,
  apiClient,
  session,
  onRefresh,
  checkCaseWrite,
  ownershipFilter = "all",
  onOwnershipFilterChange,
}: {
  cases: CDLCaseSyncEnvelope[];
  currentOverdue: CurrentOverdueResolution;
  initialQuickFilter?: CaseRouteFilter;
  onOpenCase: (id: string) => void;
  canEdit?: boolean;
  apiClient?: ApiClient;
  session?: Session | null;
  checkCaseWrite?: (id: string) => Promise<boolean>;
  onRefresh?: () => void;
  ownershipFilter?: CaseOwnershipFilter;
  onOwnershipFilterChange?: (filter: CaseOwnershipFilter) => void;
}) {
  const linkedDoctorName = session?.linkedDoctor?.name;
  const linkedDoctorKey = doctorIdentityKey(linkedDoctorName ?? "");
  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>(initialQuickFilter ?? (linkedDoctorName ? "all" : "attention"));
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [sortMode, setSortMode] = useState<SortMode>("updated");
  const phoneOverdueCount = currentOverdue.phoneCount;
  const overdueMode = currentOverdue.mode;

  useEffect(() => {
    if (initialQuickFilter) {
      setQuickFilter(initialQuickFilter);
    }
  }, [initialQuickFilter]);

  const queuedWalkoverCases = useMemo(() => cases.filter(isQueuedWalkover), [cases]);
  const scopedCases = useMemo(() => {
    if (!linkedDoctorName || ownershipFilter !== "my") return cases;
    return cases.filter(({ record }) => linkedDoctorKey
      ? doctorIdentityKey(record.providerName) === linkedDoctorKey
      : record.providerName.trim() === linkedDoctorName.trim());
  }, [cases, linkedDoctorKey, linkedDoctorName, ownershipFilter]);
  const providers = useMemo(() => [...new Set(scopedCases.map((item) => item.record.providerName))].sort(), [scopedCases]);
  const loweredQuery = query.trim().toLowerCase();
  const hasSearch = loweredQuery.length > 0;
  const refinedCases = useMemo(
    () =>
      scopedCases
        .filter((item) => statusFilter === "all" || item.record.status === statusFilter)
        .filter((item) => providerFilter === "all" || item.record.providerName === providerFilter)
        .filter((item) => matchesSearch(item, loweredQuery)),
    [scopedCases, loweredQuery, providerFilter, statusFilter]
  );
  const today = clinicDayKey(new Date());
  const queueCounts = useMemo(() => {
    const counts: Record<QuickFilter, number> = {
      attention: 0,
      open: 0,
      overdue: 0,
      review: 0,
      "at-cdl": 0,
      "due-today": 0,
      "received-today": 0,
      all: refinedCases.length
    };
    for (const item of refinedCases) {
      const open = isOpenCdlCase(item);
      const review = hasCdlQualityIssues(item);
      const overdue = isResolvedOverdueCase(item, currentOverdue);
      if (review || overdue) counts.attention += 1;
      if (open) {
        counts.open += 1;
        if (isAtCdlCase(item)) counts["at-cdl"] += 1;
        if (clinicDayKey(item.record.requestedReturnDate) === today) counts["due-today"] += 1;
      }
      if (overdue) counts.overdue += 1;
      if (review) counts.review += 1;
      if (clinicDayKey(item.record.receivedFromCdlAt) === today) counts["received-today"] += 1;
    }
    return counts;
  }, [currentOverdue, refinedCases, today]);
  const filteredCases = useMemo(() => {
    return refinedCases
      .filter((item) => hasSearch || matchesQuickFilter(item, quickFilter, currentOverdue, today))
      .sort((a, b) => {
        if (sortMode === "due") {
          return (clinicDayKey(a.record.requestedReturnDate) || "9999").localeCompare(clinicDayKey(b.record.requestedReturnDate) || "9999");
        }
        return b.sync.updatedAt.localeCompare(a.sync.updatedAt);
      });
  }, [currentOverdue, hasSearch, quickFilter, refinedCases, sortMode, today]);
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
      label: overdueMode === "iphone_exact" ? "Overdue" : overdueMode === "iphone_count_only" ? "Web estimates" : "Overdue",
      ariaLabel: overdueMode === "iphone_count_only" ? "Show web overdue estimates" : "Show overdue cases",
      filter: "overdue" as QuickFilter,
      count: overdueMode === "iphone_exact" ? currentOverdue.headlineCount : queueCounts.overdue,
      note:
        overdueMode === "iphone_exact"
          ? `${currentOverdue.rows.length} synced active ${currentOverdue.rows.length === 1 ? "row" : "rows"}`
          : phoneOverdueCount !== null
            ? `iPhone count only: ${phoneOverdueCount}`
            : "Adaptive web estimate",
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
            {hasSearch ? "Search results" : `${quickFilterLabel(quickFilter, overdueMode)} queue`} - {filteredCases.length} cases in view
          </p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={filterTone(currentOverdue.headlineCount, "overdue")}>
            {overdueMode === "iphone_exact"
              ? `${currentOverdue.headlineCount} iPhone overdue`
              : phoneOverdueCount !== null
                ? `${phoneOverdueCount} iPhone count only`
                : `${queueCounts.overdue} web overdue estimate`}
          </StatusPill>
          <StatusPill tone={filterTone(queueCounts.review, "review")}>{`${queueCounts.review} review`}</StatusPill>
          <StatusPill tone={filterTone(queueCounts.open, "open")}>{`${queueCounts.open} active`}</StatusPill>
        </div>
      </header>
      {quickFilter === "overdue" && overdueMode === "iphone_exact" && (currentOverdue.unavailableCount > 0 || !currentOverdue.countInvariantMatches) ? (
        <div className="conflict-panel" role="status">
          <AlertTriangle size={18} />
          <span>
            <strong>Overdue sync incomplete:</strong> the iPhone supplied {currentOverdue.headlineCount} exact overdue case
            {currentOverdue.headlineCount === 1 ? "" : "s"}; {currentOverdue.rows.length} {currentOverdue.rows.length === 1 ? "row remains" : "rows remain"} active in this web refresh
            {currentOverdue.missingCount ? `, ${currentOverdue.missingCount} ${currentOverdue.missingCount === 1 ? "case is" : "cases are"} missing` : ""}
            {currentOverdue.noLongerOpenCount ? `, and ${currentOverdue.noLongerOpenCount} ${currentOverdue.noLongerOpenCount === 1 ? "case is" : "cases are"} no longer open` : ""}.
            {!currentOverdue.countInvariantMatches ? " The snapshot count does not match its case list." : ""}
          </span>
        </div>
      ) : quickFilter === "overdue" && overdueMode === "iphone_count_only" ? (
        <div className="conflict-panel" role="status">
          <AlertTriangle size={18} />
          <span>
            <strong>Legacy iPhone snapshot:</strong> the phone reports {phoneOverdueCount} overdue {phoneOverdueCount === 1 ? "case" : "cases"}, but this older snapshot has no case IDs. The {queueCounts.overdue} web {queueCounts.overdue === 1 ? "estimate is" : "estimates are"} shown separately and are not claimed as the same cases.
          </span>
        </div>
      ) : null}
      {canEdit && apiClient && queuedWalkoverCases.length > 0 && (
        <WalkoverBatchPanel
          queuedCases={queuedWalkoverCases}
          apiClient={apiClient}
          session={session ?? null}
          checkCaseWrite={checkCaseWrite}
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
        {linkedDoctorName && onOwnershipFilterChange ? (
          <select aria-label="Case ownership" value={ownershipFilter} onChange={(event) => {
            setProviderFilter("all");
            onOwnershipFilterChange(event.target.value === "my" ? "my" : "all");
          }}>
            <option value="my">My cases</option>
            <option value="all">All cases</option>
          </select>
        ) : null}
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
              aria-label={quickFilterLabel(filter, overdueMode)}
            >
              <span className="segment-label">{quickFilterLabel(filter, overdueMode)}</span>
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
            {hasSearch ? "Search ignores queue tabs" : `${quickFilterLabel(quickFilter, overdueMode)} queue`},{" "}
            {sortMode === "due" ? "due date first" : "newest update first"}
          </small>
        </div>
        {filteredCases.length ? (
          <CaseTable cases={filteredCases} currentOverdue={currentOverdue} onOpen={onOpenCase} />
        ) : (
          <div className="empty-state empty-state-action">
            <strong>No cases match this view.</strong>
            <span>Clear search or show all synced rows to reset the queue.</span>
            <button type="button" onClick={() => {
              setQuery("");
              setQuickFilter("all");
              setStatusFilter("all");
              setProviderFilter("all");
              if (linkedDoctorName) onOwnershipFilterChange?.("all");
            }}>
              Show all cases
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
