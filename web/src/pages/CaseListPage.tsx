import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { CaseTable } from "../components/CaseTable";
import type { CDLCaseSyncEnvelope } from "../types";

type QuickFilter = "attention" | "open" | "overdue" | "all";
type SortMode = "updated" | "due";

function isOpen(item: CDLCaseSyncEnvelope): boolean {
  return item.record.status !== "completed" && !item.sync.deletedAt;
}

function isOverdue(item: CDLCaseSyncEnvelope): boolean {
  return isOpen(item) && item.record.requestedReturnDate !== null && Date.parse(item.record.requestedReturnDate) < Date.now();
}

export function CaseListPage({ cases, onOpenCase }: { cases: CDLCaseSyncEnvelope[]; onOpenCase: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("attention");
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [sortMode, setSortMode] = useState<SortMode>("updated");

  const providers = useMemo(() => [...new Set(cases.map((item) => item.record.providerName))].sort(), [cases]);
  const filteredCases = useMemo(() => {
    const lowered = query.trim().toLowerCase();
    return cases
      .filter((item) => {
        if (quickFilter === "attention") return item.record.needsReview || isOverdue(item);
        if (quickFilter === "open") return isOpen(item);
        if (quickFilter === "overdue") return isOverdue(item);
        return true;
      })
      .filter((item) => statusFilter === "all" || item.record.status === statusFilter)
      .filter((item) => providerFilter === "all" || item.record.providerName === providerFilter)
      .filter((item) => {
        if (!lowered) return true;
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
          .includes(lowered);
      })
      .sort((a, b) => {
        if (sortMode === "due") {
          return (a.record.requestedReturnDate ?? "9999").localeCompare(b.record.requestedReturnDate ?? "9999");
        }
        return b.sync.updatedAt.localeCompare(a.sync.updatedAt);
      });
  }, [cases, providerFilter, query, quickFilter, sortMode, statusFilter]);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>CDL Cases</h1>
          <p>{filteredCases.length} cases in view</p>
        </div>
      </header>
      <section className="toolbar">
        <label className="search-box">
          <Search size={18} />
          <input placeholder="Search cases" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="segmented-control" aria-label="Case filters">
          {(["attention", "open", "overdue", "all"] as QuickFilter[]).map((filter) => (
            <button key={filter} className={quickFilter === filter ? "active" : ""} onClick={() => setQuickFilter(filter)}>
              {filter === "attention" ? "Attention" : filter === "open" ? "Open" : filter === "overdue" ? "Overdue" : "All"}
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
