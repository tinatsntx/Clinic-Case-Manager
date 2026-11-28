import { AlertTriangle, CheckCircle2, Package, Search, Stethoscope } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { CaseTable } from "../components/CaseTable";
import {
  DoctorCaseTransferDialog,
  type DoctorCaseTransferAssignment,
  type DoctorCaseTransferResult
} from "../components/DoctorCaseTransferDialog";
import { StatusPill } from "../components/StatusPill";
import { hasCdlQualityIssues, isAtCdlCase, isOpenCdlCase, normalizedStatus } from "../domain/cdlCaseMetrics";
import { isResolvedOverdueCase, type CurrentOverdueResolution } from "../domain/cdlOverdueSource";
import { doctorIdentityKey } from "../domain/doctorIdentity";
import type { CDLCaseSyncEnvelope, DoctorContactEnvelope } from "../types";

interface DoctorQueue {
  identityKey: string;
  name: string;
  aliases: string[];
  total: number;
  open: number;
  atCdl: number;
  overdue: number;
  needsReview: number;
  latestUpdatedAt: string;
  cases: CDLCaseSyncEnvelope[];
}

interface DoctorCaseTransferSelection {
  sourceDoctorName: string;
  sourceDoctorKey: string;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "Not synced";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function buildDoctorQueues(cases: CDLCaseSyncEnvelope[], currentOverdue: CurrentOverdueResolution): DoctorQueue[] {
  const groups = new Map<
    string,
    { displayName: string; aliases: Set<string>; cases: CDLCaseSyncEnvelope[] }
  >();
  for (const item of cases) {
    const name = item.record.providerName.trim() || "Unassigned provider";
    const identityKey = doctorIdentityKey(name);
    const existing = groups.get(identityKey);
    if (existing) {
      existing.aliases.add(name);
      existing.cases.push(item);
    } else {
      groups.set(identityKey, { displayName: name, aliases: new Set([name]), cases: [item] });
    }
  }

  return [...groups.entries()]
    .map(([identityKey, group]) => {
      const sortedCases = [...group.cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt));
      const open = sortedCases.filter(isOpenCdlCase);
      return {
        identityKey,
        name: group.displayName,
        aliases: [...group.aliases],
        total: sortedCases.length,
        open: open.length,
        atCdl: open.filter(isAtCdlCase).length,
        overdue: open.filter((item) => isResolvedOverdueCase(item, currentOverdue)).length,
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
  currentOverdue,
  doctorContacts,
  canEdit,
  contactEditor,
  staffLinksEditor,
  onOpenCase,
  onTransferCases
}: {
  cases: CDLCaseSyncEnvelope[];
  currentOverdue: CurrentOverdueResolution;
  doctorContacts: DoctorContactEnvelope[] | null;
  canEdit: boolean;
  contactEditor?: ReactNode;
  staffLinksEditor?: ReactNode;
  onOpenCase: (id: string) => void;
  onTransferCases: (assignments: DoctorCaseTransferAssignment[]) => Promise<DoctorCaseTransferResult>;
}) {
  const [query, setQuery] = useState("");
  const [selectedDoctorKey, setSelectedDoctorKey] = useState<string | null>(null);
  const [transferSelection, setTransferSelection] = useState<DoctorCaseTransferSelection | null>(null);
  const queues = useMemo(() => buildDoctorQueues(cases, currentOverdue), [cases, currentOverdue]);
  const transferTargetNames = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const contact of doctorContacts ?? []) {
      if (contact.sync.deletedAt) continue;
      const name = contact.record.doctorDisplayName.trim();
      const key = doctorIdentityKey(name);
      if (key && !byKey.has(key)) byKey.set(key, name);
    }
    for (const queue of queues) {
      const name = queue.name.trim();
      if (name && !byKey.has(queue.identityKey)) byKey.set(queue.identityKey, name);
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b));
  }, [doctorContacts, queues]);
  const filteredQueues = useMemo(() => {
    const lowered = query.trim().toLowerCase();
    return lowered
      ? queues.filter((queue) => queue.aliases.some((name) => name.toLowerCase().includes(lowered)))
      : queues;
  }, [query, queues]);
  const activeQueue = filteredQueues.find((queue) => queue.identityKey === selectedDoctorKey) ?? filteredQueues[0] ?? null;
  const transferQueue = transferSelection
    ? queues.find((queue) => queue.identityKey === transferSelection.sourceDoctorKey) ?? null
    : null;
  const transferActiveCases = transferQueue?.cases.filter(isOpenCdlCase) ?? [];
  const transferCompletedHistoryCount = transferQueue
    ? transferQueue.cases.filter(
        (item) => item.sync.deletedAt === null && normalizedStatus(item) === "completed"
      ).length
    : 0;
  const totals = useMemo(
    () => ({
      doctors: queues.length,
      open: queues.reduce((sum, queue) => sum + queue.open, 0),
      overdue: queues.reduce((sum, queue) => sum + queue.overdue, 0),
      review: queues.reduce((sum, queue) => sum + queue.needsReview, 0)
    }),
    [queues]
  );
  const exactIphoneOverdue = currentOverdue.mode === "iphone_exact";
  const countOnlyIphoneOverdue = currentOverdue.mode === "iphone_count_only";
  const displayedOverdueTotal = exactIphoneOverdue ? currentOverdue.headlineCount : totals.overdue;

  function openDoctorCaseTransfer(queue: DoctorQueue) {
    setTransferSelection({
      sourceDoctorName: queue.name,
      sourceDoctorKey: queue.identityKey
    });
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Doctors</h1>
          <p>
            Provider queues grouped from synced CDL rows. {exactIphoneOverdue ? "Overdue rows come from the latest iPhone case list." : "Overdue rows are adaptive web estimates."}
          </p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={displayedOverdueTotal > 0 ? "danger" : "good"}>
            {exactIphoneOverdue
              ? `${displayedOverdueTotal} iPhone overdue`
              : countOnlyIphoneOverdue
                ? `${totals.overdue} web estimates; ${currentOverdue.phoneCount} phone count only`
                : `${totals.overdue} web overdue estimates`}
          </StatusPill>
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
        <article className={`metric-card doctor-metric-card metric-card--${displayedOverdueTotal ? "danger" : "good"}`}>
          <div className="metric-card-top">
            <AlertTriangle size={22} />
            <span>{exactIphoneOverdue ? "iPhone overdue" : "Web overdue estimates"}</span>
          </div>
          <strong>{displayedOverdueTotal}</strong>
          <small>
            {exactIphoneOverdue
              ? `${totals.overdue} assigned synced active ${totals.overdue === 1 ? "row" : "rows"}${currentOverdue.unavailableCount ? `; ${currentOverdue.unavailableCount} unavailable` : ""}`
              : countOnlyIphoneOverdue
                ? "Legacy phone count kept separate"
                : "Adaptive product-aware calculation"}
          </small>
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
                key={queue.identityKey}
                className={queue.identityKey === activeQueue.identityKey ? "doctor-card active" : "doctor-card"}
                onClick={() => setSelectedDoctorKey(queue.identityKey)}
              >
                <span>{queue.name}</span>
                <small>Updated {formatDate(queue.latestUpdatedAt)}</small>
                <span className="doctor-card-stats">
                  <StatusPill tone={queue.open > 0 ? "neutral" : "good"}>{`${queue.open} open`}</StatusPill>
                  <StatusPill tone={queue.overdue > 0 ? "danger" : "neutral"}>{`${queue.overdue} ${exactIphoneOverdue ? "overdue" : "web estimates"}`}</StatusPill>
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
                  {activeQueue.aliases.length > 1 ? ` · ${activeQueue.aliases.length} provider-name aliases grouped` : ""}
                </span>
              </div>
              {canEdit && activeQueue.open > 0 ? (
                <button
                  type="button"
                  className="doctor-transition-button"
                  onClick={() => openDoctorCaseTransfer(activeQueue)}
                >
                  Transfer active cases
                </button>
              ) : null}
            </div>
            {activeQueue.cases.length ? (
              <CaseTable cases={activeQueue.cases} currentOverdue={currentOverdue} onOpen={onOpenCase} />
            ) : (
              <div className="empty-state">No cases are assigned to this doctor.</div>
            )}
          </section>
        </div>
      ) : (
        <div className="empty-state">No doctors match this view.</div>
      )}

      {contactEditor}
      {staffLinksEditor}
      {transferSelection ? (
        <DoctorCaseTransferDialog
          sourceDoctorName={transferSelection.sourceDoctorName}
          activeCases={transferActiveCases}
          completedHistoryCount={transferCompletedHistoryCount}
          targetNames={transferTargetNames}
          doctorContacts={doctorContacts}
          onClose={() => setTransferSelection(null)}
          onTransfer={onTransferCases}
        />
      ) : null}
    </div>
  );
}
