import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CaseTable } from "../components/CaseTable";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, isOverdueAtCdl } from "../domain/cdlCaseMetrics";
import type { CaseRouteFilter } from "../routes/routes";
import type { CDLCaseSyncEnvelope } from "../types";

type QuickFilter = CaseRouteFilter;
type SortMode = "updated" | "due";

const quickFilters: QuickFilter[] = ["attention", "open", "overdue", "review", "at-cdl", "due-today", "received-today", "all"];

function isSameLocalDay(value: string | null, now: Date = new Date()): boolean {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
}

function quickFilterLabel(filter: QuickFilter): string {
  const labels: Record<QuickFilter, string> = {
    attention: "Attention",
    open: "Open",
    overdue: "Overdue",
    review: "Review",
    "at-cdl": "At CDL",
    "due-today": "Due today",
    "received-today": "Received today",
    all: "All"
  };
  return labels[filter];
}

function matchesQuickFilter(item: CDLCaseSyncEnvelope, quickFilter: QuickFilter): boolean {
  if (quickFilter === "attention") return hasCdlQualityIssues(item) || isOverdueAtCdl(item);
  if (quickFilter === "open") return isOpenCdlCase(item);
  if (quickFilter === "overdue") return isOverdueAtCdl(item);
  if (quickFilter === "review") return hasCdlQualityIssues(item);
  if (quickFilter === "at-cdl") return isOpenCdlCase(item) && isAtCdlCase(item);
  if (quickFilter === "due-today") return isOpenCdlCase(item) && isSameLocalDay(item.record.requestedReturnDate);
  if (quickFilter === "received-today") return isSameLocalDay(item.record.receivedFromCdlAt);
  return true;
}

function matchesSearch(item: CDLCaseSyncEnvelope, loweredQuery: string): boolean {
  if (!loweredQuery) return true;
  return [
    item.record.patientIdentifier,
    item.record.providerName,
    item.record.caseType,
    item.record.doctorCaseId ?? "",
    item.record.product ?? "",
    item.record.labName
  ]
    .join(" ")
    .toLowerCase()
    .includes(loweredQuery);
}

export function CaseListPage({
  cases,
  initialQuickFilter,
  onOpenCase
}: {
  cases: CDLCaseSyncEnvelope[];
  initialQuickFilter?: CaseRouteFilter;
  onOpenCase: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>(initialQuickFilter ?? "attention");
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [sortMode, setSortMode] = useState<SortMode>("updated");

  useEffect(() => {
    if (initialQuickFilter) {
      setQuickFilter(initialQuickFilter);
    }
  }, [initialQuickFilter]);

  const providers = useMemo(() => [...new Set(cases.map((item) => item.record.providerName))].sort(), [cases]);
  const loweredQuery = query.trim().toLowerCase();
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
          counts[filter] = refinedCases.filter((item) => matchesQuickFilter(item, filter)).length;
          return counts;
        },
        {} as Record<QuickFilter, number>
      ),
    [refinedCases]
  );
  const filteredCases = useMemo(() => {
    return refinedCases
      .filter((item) => matchesQuickFilter(item, quickFilter))
      .sort((a, b) => {
        if (sortMode === "due") {
          return (a.record.requestedReturnDate ?? "9999").localeCompare(b.record.requestedReturnDate ?? "9999");
        }
        return b.sync.updatedAt.localeCompare(a.sync.updatedAt);
      });
  }, [quickFilter, refinedCases, sortMode]);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>CDL Cases</h1>
          <p>
            {quickFilterLabel(quickFilter)} queue - {filteredCases.length} cases in view
          </p>
        </div>
      </header>
      <section className="toolbar">
        <label className="search-box">
          <Search size={18} />
          <input placeholder="Search cases" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="segmented-control" aria-label="Case filters">
          {quickFilters.map((filter) => (
            <button
              key={filter}
              type="button"
              className={quickFilter === filter ? "active" : ""}
              onClick={() => setQuickFilter(filter)}
              aria-label={quickFilterLabel(filter)}
            >
              <span className="segment-label">{quickFilterLabel(filter)}</span>
              <span className="segment-count" aria-hidden="true">
                {queueCounts[filter]}
              </span>
            </button>
          ))}
        </div>
        <select aria-label="Status filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="all">All statuses</option>
          <option value="intake">intake</option>
          <option value="at-CDL">at-CDL</option>
          <option value="completed">completed</option>
          <option value="rework">rework</option>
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
      </section>
      {filteredCases.length ? <CaseTable cases={filteredCases} onOpen={onOpenCase} /> : <div className="empty-state">No cases match this view.</div>}
    </div>
  );
}
