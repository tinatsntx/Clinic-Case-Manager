import { AlertTriangle, CheckCircle2, Package, Search, Stethoscope } from "lucide-react";
import { useMemo, useState } from "react";
import { CaseTable } from "../components/CaseTable";
import { StatusPill } from "../components/StatusPill";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, isOverdueAtCdl } from "../domain/cdlCaseMetrics";
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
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

function formatDate(value: string | null | undefined): string {
  if (!value) return "Not synced";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function buildDoctorQueues(cases: CDLCaseSyncEnvelope[], turnaroundSettings: CdlTurnaroundRuleSettings): DoctorQueue[] {
  const groups = new Map<string, CDLCaseSyncEnvelope[]>();
  for (const item of cases) {
    const name = item.record.providerName.trim() || "Unassigned provider";
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }

  return [...groups.entries()]
    .map(([name, items]) => {
      const sortedCases = [...items].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt));
      const open = sortedCases.filter(isOpenCdlCase);
      return {
        name,
        total: sortedCases.length,
        open: open.length,
        atCdl: open.filter(isAtCdlCase).length,
        overdue: open.filter((item) => isOverdueAtCdl(item, new Date(), turnaroundSettings)).length,
        needsReview: open.filter(hasCdlQualityIssues).length,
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

export function DoctorsPage({
  cases,
  turnaroundSettings,
  onOpenCase
}: {
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings: CdlTurnaroundRuleSettings;
  onOpenCase: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedDoctor, setSelectedDoctor] = useState<string | null>(null);
  const queues = useMemo(() => buildDoctorQueues(cases, turnaroundSettings), [cases, turnaroundSettings]);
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
          <p>Provider queues grouped from synced CDL rows. Overdue candidates use the browser&apos;s local rule.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={totals.overdue > 0 ? "danger" : "good"}>{`${totals.overdue} web overdue candidates`}</StatusPill>
          <StatusPill tone={totals.review > 0 ? "warn" : "neutral"}>{`${totals.review} review`}</StatusPill>
        </div>
      </header>

      <section className="metric-grid doctor-metrics" aria-label="Doctor metrics">
        <article className="metric-card doctor-metric-card">
          <div className="metric-card-top">
            <Stethoscope size={22} />
            <span>Doctors</span>
          </div>
          <strong>{totals.doctors}</strong>
          <small>Provider queues</small>
        </article>
        <article className="metric-card doctor-metric-card">
          <div className="metric-card-top">
            <Package size={22} />
            <span>Open cases</span>
          </div>
          <strong>{totals.open}</strong>
          <small>Active CDL work</small>
        </article>
        <article className={`metric-card doctor-metric-card metric-card--${totals.overdue ? "danger" : "good"}`}>
          <div className="metric-card-top">
            <AlertTriangle size={22} />
            <span>Web overdue candidates</span>
          </div>
          <strong>{totals.overdue}</strong>
          <small>Browser-local rule</small>
        </article>
        <article className={`metric-card doctor-metric-card metric-card--${totals.review ? "warn" : "good"}`}>
          <div className="metric-card-top">
            <CheckCircle2 size={22} />
            <span>Needs review</span>
          </div>
          <strong>{totals.review}</strong>
          <small>Quality checks</small>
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
                  <StatusPill tone={queue.overdue > 0 ? "danger" : "neutral"}>{`${queue.overdue} web candidates`}</StatusPill>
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
              <CaseTable cases={activeQueue.cases} turnaroundSettings={turnaroundSettings} onOpen={onOpenCase} />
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
