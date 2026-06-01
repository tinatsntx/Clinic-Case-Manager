import { Search, Stethoscope } from "lucide-react";
import { useMemo, useState } from "react";
import { CaseTable } from "../components/CaseTable";
import { StatusPill } from "../components/StatusPill";
import type { CDLCaseSyncEnvelope } from "../types";

interface DoctorQueue {
  name: string;
  total: number;
  open: number;
  atCdl: number;
  overdue: number;
  needsReview: number;
  latestUpdatedAt: string;
  cases: CDLCaseSyncEnvelope[];
}

function isOpen(item: CDLCaseSyncEnvelope): boolean {
  return item.record.status !== "completed" && !item.sync.deletedAt;
}

function isOverdue(item: CDLCaseSyncEnvelope): boolean {
  return isOpen(item) && item.record.requestedReturnDate !== null && Date.parse(item.record.requestedReturnDate) < Date.now();
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "Not synced";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function buildDoctorQueues(cases: CDLCaseSyncEnvelope[]): DoctorQueue[] {
  const groups = new Map<string, CDLCaseSyncEnvelope[]>();
  for (const item of cases) {
    const name = item.record.providerName.trim() || "Unassigned provider";
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }

  return [...groups.entries()]
    .map(([name, items]) => {
      const sortedCases = [...items].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt));
      const open = sortedCases.filter(isOpen);
      return {
        name,
        total: sortedCases.length,
        open: open.length,
        atCdl: open.filter((item) => item.record.status === "at-CDL").length,
        overdue: open.filter(isOverdue).length,
        needsReview: sortedCases.filter((item) => item.record.needsReview).length,
        latestUpdatedAt: sortedCases[0]?.sync.updatedAt ?? "",
        cases: sortedCases
      };
    })
    .sort((a, b) => {
      const attentionDelta = b.overdue + b.needsReview - (a.overdue + a.needsReview);
      if (attentionDelta !== 0) return attentionDelta;
      if (b.open !== a.open) return b.open - a.open;
      return a.name.localeCompare(b.name);
    });
}

export function DoctorsPage({ cases, onOpenCase }: { cases: CDLCaseSyncEnvelope[]; onOpenCase: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [selectedDoctor, setSelectedDoctor] = useState<string | null>(null);
  const queues = useMemo(() => buildDoctorQueues(cases), [cases]);
  const filteredQueues = useMemo(() => {
    const lowered = query.trim().toLowerCase();
    return lowered ? queues.filter((queue) => queue.name.toLowerCase().includes(lowered)) : queues;
  }, [query, queues]);
  const activeQueue = filteredQueues.find((queue) => queue.name === selectedDoctor) ?? filteredQueues[0] ?? null;
  const totals = useMemo(
    () => ({
      doctors: queues.length,
      open: queues.reduce((sum, queue) => sum + queue.open, 0),
      overdue: queues.reduce((sum, queue) => sum + queue.overdue, 0),
      review: queues.reduce((sum, queue) => sum + queue.needsReview, 0)
    }),
    [queues]
  );

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Doctors</h1>
          <p>Provider queues grouped from the synced CDL case list.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={totals.overdue > 0 ? "danger" : "good"}>{`${totals.overdue} overdue`}</StatusPill>
          <StatusPill tone={totals.review > 0 ? "warn" : "neutral"}>{`${totals.review} review`}</StatusPill>
        </div>
      </header>

      <section className="metric-grid" aria-label="Doctor metrics">
        <article className="metric-card">
          <Stethoscope size={22} />
          <span>Doctors</span>
          <strong>{totals.doctors}</strong>
        </article>
        <article className="metric-card">
          <span>Open cases</span>
          <strong>{totals.open}</strong>
        </article>
        <article className="metric-card">
          <span>Overdue</span>
          <strong>{totals.overdue}</strong>
        </article>
        <article className="metric-card">
          <span>Needs review</span>
          <strong>{totals.review}</strong>
        </article>
      </section>

      <section className="toolbar doctors-toolbar">
        <label className="search-box">
          <Search size={18} />
          <input placeholder="Search doctors" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </section>

      {activeQueue ? (
        <div className="doctor-layout">
          <section className="doctor-list" aria-label="Doctors">
            {filteredQueues.map((queue) => (
              <button
                key={queue.name}
                className={queue.name === activeQueue.name ? "doctor-card active" : "doctor-card"}
                onClick={() => setSelectedDoctor(queue.name)}
              >
                <span>{queue.name}</span>
                <small>Updated {formatDate(queue.latestUpdatedAt)}</small>
                <span className="doctor-card-stats">
                  <StatusPill tone={queue.open > 0 ? "neutral" : "good"}>{`${queue.open} open`}</StatusPill>
                  <StatusPill tone={queue.overdue > 0 ? "danger" : "neutral"}>{`${queue.overdue} overdue`}</StatusPill>
                  <StatusPill tone={queue.needsReview > 0 ? "warn" : "neutral"}>{`${queue.needsReview} review`}</StatusPill>
                </span>
              </button>
            ))}
          </section>

          <section className="content-band doctor-detail">
            <div className="section-heading">
              <div>
                <h2>{activeQueue.name}</h2>
                <span>
                  {activeQueue.total} total, {activeQueue.open} open, {activeQueue.atCdl} at CDL
                </span>
              </div>
            </div>
            {activeQueue.cases.length ? (
              <CaseTable cases={activeQueue.cases} onOpen={onOpenCase} />
            ) : (
              <div className="empty-state">No cases are assigned to this doctor.</div>
            )}
          </section>
        </div>
      ) : (
        <div className="empty-state">No doctors match this view.</div>
      )}
    </div>
  );
}
