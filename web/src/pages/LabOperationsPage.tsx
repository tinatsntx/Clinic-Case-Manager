import { AlertTriangle, Clock3, FileText, Microscope, Stethoscope } from "lucide-react";
import type { ReactNode } from "react";
import { StatusPill } from "../components/StatusPill";
import type { IPhoneDashboardSnapshot } from "../types";

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "Pending";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Pending";
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function countValue(value: number | null): string | number {
  return value === null ? "--" : value;
}

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

function Metric({
  title,
  value,
  note,
  icon,
  tone = "default"
}: {
  title: string;
  value: string | number;
  note: string;
  icon: ReactNode;
  tone?: "default" | "good" | "warn" | "danger";
}) {
  return (
    <article className={`metric-card metric-card--${tone}`}>
      <div className="metric-card-top">
        {icon}
        <span>{title}</span>
      </div>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

export function LabOperationsPage({
  iphoneDashboardSnapshot,
  lastRefreshedAt,
  stale,
  onOpenReports
}: {
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  lastRefreshedAt: string | null;
  stale: boolean;
  onOpenReports: () => void;
}) {
  const counts = iphoneDashboardSnapshot?.counts ?? null;
  const openLab = counts?.inHouseLab ?? null;
  const overdueLab = counts?.overdueLab ?? null;
  const hasSnapshot = Boolean(iphoneDashboardSnapshot);
  const overdueTone = overdueLab === null ? "default" : overdueLab > 0 ? "danger" : "good";
  const openTone = openLab === null ? "default" : openLab > 0 ? "warn" : "good";
  const openSummary =
    openLab === null
      ? "Waiting for phone snapshot"
      : `${openLab} ${pluralize(openLab, "open lab row", "open lab rows")}`;
  const overdueSummary =
    overdueLab === null
      ? "Waiting for phone snapshot"
      : `${overdueLab} ${pluralize(overdueLab, "overdue lab row", "overdue lab rows")}`;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>In-House Lab</h1>
          <span className="eyebrow-label">Lab Operations</span>
          <p>Open lab workload, overdue lab risk, and report readiness from the current operations snapshot.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={hasSnapshot ? "good" : "warn"}>{hasSnapshot ? "Phone snapshot" : "Snapshot pending"}</StatusPill>
          {stale ? <StatusPill tone="warn">Stale view</StatusPill> : null}
        </div>
      </header>

      <section className="metric-grid" aria-label="In-House Lab snapshot">
        <Metric
          title="Open Lab Work"
          value={countValue(openLab)}
          note={openSummary}
          icon={<Microscope size={22} />}
          tone={openTone}
        />
        <Metric
          title="Overdue Lab"
          value={countValue(overdueLab)}
          note={overdueSummary}
          icon={<AlertTriangle size={22} />}
          tone={overdueTone}
        />
        <Metric
          title="Snapshot Captured"
          value={hasSnapshot ? "Ready" : "--"}
          note={formatDate(iphoneDashboardSnapshot?.capturedAt)}
          icon={<Clock3 size={22} />}
        />
        <Metric
          title="Web Refresh"
          value={stale ? "Stale" : "Current"}
          note={formatDate(lastRefreshedAt)}
          icon={<Stethoscope size={22} />}
          tone={stale ? "warn" : "default"}
        />
      </section>

      <section className="content-band attention-band" aria-label="In-House Lab workboard">
        <div className="section-heading">
          <h2>Lab Workboard</h2>
          <div className="section-heading-meta">
            <span>{hasSnapshot ? "Snapshot-backed counts" : "No snapshot available"}</span>
            <span>Row-level lab sync pending</span>
          </div>
        </div>
        <div className="queue-grid">
          <div className={`queue-panel queue-panel--${openLab && openLab > 0 ? "warn" : "default"}`}>
            <div className="queue-panel-header">
              <div className="queue-panel-title">
                <span className="queue-shortcut-icon"><Microscope size={18} /></span>
                <span>
                  <strong>Open lab queue</strong>
                  <small>{openSummary}</small>
                </span>
              </div>
              <StatusPill tone={openLab === null ? "warn" : openLab > 0 ? "warn" : "good"}>{`${countValue(openLab)}`}</StatusPill>
            </div>
            <small className="queue-empty">
              {hasSnapshot ? "Counts are available for daily workload review." : "Waiting for the next phone operations snapshot."}
            </small>
          </div>
          <div className={`queue-panel queue-panel--${overdueLab && overdueLab > 0 ? "danger" : "default"}`}>
            <div className="queue-panel-header">
              <div className="queue-panel-title">
                <span className="queue-shortcut-icon"><AlertTriangle size={18} /></span>
                <span>
                  <strong>Overdue lab queue</strong>
                  <small>{overdueSummary}</small>
                </span>
              </div>
              <StatusPill tone={overdueLab === null ? "warn" : overdueLab > 0 ? "danger" : "good"}>{`${countValue(overdueLab)}`}</StatusPill>
            </div>
            <small className="queue-empty">
              {overdueLab && overdueLab > 0 ? "Overdue lab work needs same-day review." : "No overdue lab work in the current snapshot."}
            </small>
          </div>
        </div>
      </section>

      <section className="content-band attention-band" aria-label="In-House Lab reporting">
        <div className="section-heading">
          <h2>Report Placement</h2>
          <button type="button" className="link-button" onClick={onOpenReports}>
            <FileText size={16} />
            Open reports
          </button>
        </div>
        <div className="detail-grid">
          <div className="detail-field">
            <span>Dashboard</span>
            <strong>Open and overdue lab counts</strong>
          </div>
          <div className="detail-field">
            <span>Doctor reports</span>
            <strong>Owner placement pending</strong>
          </div>
          <div className="detail-field">
            <span>Executive reports</span>
            <strong>Backlog and overdue counts ready</strong>
          </div>
        </div>
      </section>
    </div>
  );
}
