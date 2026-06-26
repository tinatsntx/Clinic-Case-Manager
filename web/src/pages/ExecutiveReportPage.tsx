import { Building2, ChartBar, Clipboard, ClipboardCheck, Download, FileText, Layers, ListChecks, RefreshCw, ShieldCheck, Stethoscope } from "lucide-react";
import { useMemo, useState } from "react";
import { StatusPill } from "../components/StatusPill";
import {
  buildExecutiveReport,
  type ExecutiveReportMetric,
  type ExecutiveReportPeriod,
  type ExecutiveReportSummaryRow
} from "../domain/executiveReportMetrics";
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseSyncEnvelope, IPhoneDashboardSnapshot } from "../types";
import { formatDisplayDate } from "../utils/dateFormat";

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sourceBadgeLabel(source: ExecutiveReportMetric["source"]): string {
  if (source === "iphone_snapshot") return "iPhone snapshot";
  if (source === "mixed") return "Mixed source";
  return "Synced CDL rows";
}

function snapshotTime(snapshot: IPhoneDashboardSnapshot | null): string {
  if (!snapshot) return "No iPhone dashboard snapshot available";
  return `iPhone snapshot captured ${formatDisplayDate(snapshot.capturedAt, {
    dateTime: { dateStyle: "medium", timeStyle: "short" }
  })}`;
}

function downloadTextFile(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function MetricCard({ metric }: { metric: ExecutiveReportMetric }) {
  const tone = metric.tone ?? "default";
  return (
    <article className={`metric-card metric-card--${tone}`}>
      <div className="metric-card-top">
        <ChartBar size={22} />
        <span>{metric.label}</span>
        <span className="metric-card-badge">{sourceBadgeLabel(metric.source)}</span>
      </div>
      <strong>{metric.value}</strong>
      <div className="metric-card-footer">
        <small>{metric.note}</small>
      </div>
    </article>
  );
}

function SummaryList({ rows }: { rows: ExecutiveReportSummaryRow[] }) {
  return (
    <div className="executive-summary-list">
      {rows.map((row) => (
        <div key={row.label}>
          <span>{row.label}</span>
          <strong>{row.value}</strong>
          <small>{row.note}</small>
        </div>
      ))}
    </div>
  );
}

export function ExecutiveReportPage({
  cases,
  iphoneDashboardSnapshot,
  turnaroundSettings
}: {
  cases: CDLCaseSyncEnvelope[];
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  turnaroundSettings: CdlTurnaroundRuleSettings;
}) {
  const [period, setPeriod] = useState<ExecutiveReportPeriod>("week");
  const [asOfDate, setAsOfDate] = useState(() => toDateInputValue(new Date()));
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const report = useMemo(
    () => buildExecutiveReport(cases, iphoneDashboardSnapshot, turnaroundSettings, { period, asOfDate }),
    [asOfDate, cases, iphoneDashboardSnapshot, period, turnaroundSettings]
  );

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report.textBody);
      setCopyStatus("Executive report copied.");
    } catch {
      setCopyStatus("Clipboard is unavailable.");
    }
  }

  function downloadReport() {
    downloadTextFile(`ccm-executive-report-${period}-${asOfDate}.txt`, report.textBody);
  }

  return (
    <div className="page-stack executive-report-page">
      <header className="page-header">
        <div>
          <h1>Executive Report</h1>
          <span className="eyebrow-label">Read-only leadership summary</span>
          <p>Period metrics, source labels, and recommended follow-up actions from synced operations data.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={report.metrics.some((metric) => metric.tone === "danger") ? "danger" : "good"}>
            {report.periodLabel}
          </StatusPill>
          <StatusPill tone={iphoneDashboardSnapshot ? "neutral" : "warn"}>
            {iphoneDashboardSnapshot ? "Snapshot linked" : "Snapshot missing"}
          </StatusPill>
        </div>
      </header>

      <section className="toolbar executive-report-toolbar" aria-label="Executive report controls">
        <label>
          Period
          <select value={period} onChange={(event) => setPeriod(event.target.value as ExecutiveReportPeriod)}>
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="quarter">Quarter</option>
            <option value="year">Year</option>
          </select>
        </label>
        <label>
          Ending date
          <input type="date" value={asOfDate} onChange={(event) => setAsOfDate(event.target.value)} />
        </label>
      </section>

      <section className="content-band executive-source-band" aria-label="Executive report source status">
        <div className="section-heading">
          <div>
            <h2>Source Status</h2>
            <span>
              {report.periodStartLabel} through {report.periodEndLabel}
            </span>
          </div>
          <RefreshCw size={22} />
        </div>
        <div className="executive-source-grid">
          <div>
            <strong>Synced CDL rows</strong>
            <span>{cases.filter((item) => item.sync.deletedAt === null).length} active rows available for period calculations.</span>
          </div>
          <div>
            <strong>Latest iPhone dashboard</strong>
            <span>{snapshotTime(iphoneDashboardSnapshot)}</span>
          </div>
          <div>
            <strong>Safety scope</strong>
            <span>Read-only report. No backend report history, automatic email send, or row-level lab write is performed.</span>
          </div>
        </div>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof status">
        <div className="section-heading">
          <div>
            <h2>CaseProof Status</h2>
            <span>Leadership snapshot from synthetic, already-gated readiness proof.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div className="executive-caseproof-summary" role="group" aria-label="Executive CaseProof status summary">
          <div>
            <strong>{report.caseProofStatus.summaryLabel}</strong>
            <span>{report.caseProofStatus.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofStatus.summaryValue}</StatusPill>
        </div>
        <div className="executive-caseproof-grid" role="list" aria-label="Executive CaseProof status rows">
          {report.caseProofStatus.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">{report.caseProofStatus.safetyNote}</p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof practice scorecard">
        <div className="section-heading">
          <div>
            <h2>CaseProof Practice Scorecard</h2>
            <span>Submission-quality preview from synthetic human-review proof.</span>
          </div>
          <ClipboardCheck size={22} />
        </div>
        <div className="executive-caseproof-summary" role="group" aria-label="Executive CaseProof practice scorecard summary">
          <div>
            <strong>{report.caseProofPracticeScorecard.summaryLabel}</strong>
            <span>{report.caseProofPracticeScorecard.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofPracticeScorecard.summaryValue}</StatusPill>
        </div>
        <div className="executive-caseproof-grid executive-caseproof-scorecard-grid" role="list" aria-label="Executive CaseProof practice scorecard rows">
          {report.caseProofPracticeScorecard.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">{report.caseProofPracticeScorecard.safetyNote}</p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof missing-item trend">
        <div className="section-heading">
          <div>
            <h2>CaseProof Missing-Item Trend</h2>
            <span>Synthetic reporting preview for submission gaps.</span>
          </div>
          <Layers size={22} />
        </div>
        <div className="executive-caseproof-summary" role="group" aria-label="Executive CaseProof missing-item trend summary">
          <div>
            <strong>{report.caseProofMissingItemTrend.summaryLabel}</strong>
            <span>{report.caseProofMissingItemTrend.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofMissingItemTrend.summaryValue}</StatusPill>
        </div>
        <div className="executive-caseproof-grid" role="list" aria-label="Executive CaseProof missing-item trend rows">
          {report.caseProofMissingItemTrend.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">{report.caseProofMissingItemTrend.safetyNote}</p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof lab-owner readiness scorecard">
        <div className="section-heading">
          <div>
            <h2>CaseProof Lab-Owner Readiness</h2>
            <span>Synthetic lab-side readiness preview without exchange or assignment.</span>
          </div>
          <Stethoscope size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof lab-owner readiness scorecard summary"
        >
          <div>
            <strong>{report.caseProofLabOwnerReadinessScorecard.summaryLabel}</strong>
            <span>{report.caseProofLabOwnerReadinessScorecard.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofLabOwnerReadinessScorecard.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof lab-owner readiness scorecard rows"
        >
          {report.caseProofLabOwnerReadinessScorecard.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofLabOwnerReadinessScorecard.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof remake rework readiness">
        <div className="section-heading">
          <div>
            <h2>CaseProof Remake/Rework Readiness</h2>
            <span>Synthetic office-owner hold-impact preview without events or assignments.</span>
          </div>
          <RefreshCw size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof remake rework readiness summary"
        >
          <div>
            <strong>{report.caseProofRemakeReworkReadiness.summaryLabel}</strong>
            <span>{report.caseProofRemakeReworkReadiness.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofRemakeReworkReadiness.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof remake rework readiness rows"
        >
          {report.caseProofRemakeReworkReadiness.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofRemakeReworkReadiness.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof office readiness">
        <div className="section-heading">
          <div>
            <h2>CaseProof Office Readiness</h2>
            <span>Synthetic office setup preview without account switching or operational routing.</span>
          </div>
          <Building2 size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof office readiness summary"
        >
          <div>
            <strong>{report.caseProofOfficeReadiness.summaryLabel}</strong>
            <span>{report.caseProofOfficeReadiness.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofOfficeReadiness.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof office readiness rows"
        >
          {report.caseProofOfficeReadiness.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofOfficeReadiness.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof next setup actions">
        <div className="section-heading">
          <div>
            <h2>CaseProof Next Setup Actions</h2>
            <span>Synthetic owner action preview without reminders, assignments, or sends.</span>
          </div>
          <ListChecks size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof next setup actions summary"
        >
          <div>
            <strong>{report.caseProofNextSetupActions.summaryLabel}</strong>
            <span>{report.caseProofNextSetupActions.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofNextSetupActions.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof next setup actions rows"
        >
          {report.caseProofNextSetupActions.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofNextSetupActions.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff boundary">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Boundary</h2>
            <span>Synthetic handoff boundary preview without sends, public links, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff boundary summary"
        >
          <div>
            <strong>{report.caseProofHandoffBoundary.summaryLabel}</strong>
            <span>{report.caseProofHandoffBoundary.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffBoundary.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff boundary rows"
        >
          {report.caseProofHandoffBoundary.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffBoundary.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff guardrails">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Guardrails</h2>
            <span>Synthetic guardrail preview without route creation, writes, or transfer.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff guardrails summary"
        >
          <div>
            <strong>{report.caseProofHandoffGuardrails.summaryLabel}</strong>
            <span>{report.caseProofHandoffGuardrails.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffGuardrails.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff guardrail rows"
        >
          {report.caseProofHandoffGuardrails.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffGuardrails.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff blockers">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Blockers</h2>
            <span>Synthetic blocker preview without delivery action, exchange, or production release.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff blockers summary"
        >
          <div>
            <strong>{report.caseProofHandoffBlockers.summaryLabel}</strong>
            <span>{report.caseProofHandoffBlockers.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffBlockers.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff blocker rows"
        >
          {report.caseProofHandoffBlockers.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffBlockers.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff dependencies">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Dependencies</h2>
            <span>Synthetic dependency preview without delivery action, exchange, or production release.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff dependencies summary"
        >
          <div>
            <strong>{report.caseProofHandoffDependencies.summaryLabel}</strong>
            <span>{report.caseProofHandoffDependencies.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffDependencies.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff dependency rows"
        >
          {report.caseProofHandoffDependencies.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffDependencies.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff review-state">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Review-State</h2>
            <span>Synthetic review-state preview without review action, exchange, or production review.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff review-state summary"
        >
          <div>
            <strong>{report.caseProofHandoffReviewState.summaryLabel}</strong>
            <span>{report.caseProofHandoffReviewState.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffReviewState.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff review-state rows"
        >
          {report.caseProofHandoffReviewState.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffReviewState.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff exceptions">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Exceptions</h2>
            <span>Synthetic exception preview without exception action, exchange, or production exception.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff exceptions summary"
        >
          <div>
            <strong>{report.caseProofHandoffExceptions.summaryLabel}</strong>
            <span>{report.caseProofHandoffExceptions.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffExceptions.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff exception rows"
        >
          {report.caseProofHandoffExceptions.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffExceptions.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff completion">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Completion</h2>
            <span>Synthetic completion preview without completion action, exchange, or production completion.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff completion summary"
        >
          <div>
            <strong>{report.caseProofHandoffCompletion.summaryLabel}</strong>
            <span>{report.caseProofHandoffCompletion.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffCompletion.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff completion rows"
        >
          {report.caseProofHandoffCompletion.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffCompletion.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff outcome">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Outcome</h2>
            <span>Synthetic outcome preview without outcome action, exchange, or production outcome.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff outcome summary"
        >
          <div>
            <strong>{report.caseProofHandoffOutcome.summaryLabel}</strong>
            <span>{report.caseProofHandoffOutcome.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffOutcome.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff outcome rows"
        >
          {report.caseProofHandoffOutcome.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffOutcome.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff readiness-to-route">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Readiness-to-Route</h2>
            <span>Synthetic readiness-to-route preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff readiness-to-route summary"
        >
          <div>
            <strong>{report.caseProofHandoffReadinessToRoute.summaryLabel}</strong>
            <span>{report.caseProofHandoffReadinessToRoute.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffReadinessToRoute.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff readiness-to-route rows"
        >
          {report.caseProofHandoffReadinessToRoute.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffReadinessToRoute.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff route blockers">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Blockers</h2>
            <span>Synthetic route blockers preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route blockers summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteBlocker.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteBlocker.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteBlocker.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route blockers rows"
        >
          {report.caseProofHandoffRouteBlocker.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteBlocker.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff route choices">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Choices</h2>
            <span>Synthetic route choices preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route choices summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteChoice.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteChoice.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteChoice.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route choices rows"
        >
          {report.caseProofHandoffRouteChoice.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteChoice.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff route reviews">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Reviews</h2>
            <span>Synthetic route reviews preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route reviews summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteReview.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteReview.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteReview.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route reviews rows"
        >
          {report.caseProofHandoffRouteReview.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteReview.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff route confirmations">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Confirmations</h2>
            <span>Synthetic route confirmations preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route confirmations summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteConfirmation.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteConfirmation.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteConfirmation.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route confirmations rows"
        >
          {report.caseProofHandoffRouteConfirmation.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteConfirmation.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff route readiness reviews">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Readiness Reviews</h2>
            <span>Synthetic route-readiness reviews preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route readiness reviews summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteReadinessReview.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteReadinessReview.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteReadinessReview.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route readiness reviews rows"
        >
          {report.caseProofHandoffRouteReadinessReview.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteReadinessReview.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff route preflights">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Preflights</h2>
            <span>Synthetic route-preflights preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route preflights summary"
        >
          <div>
            <strong>{report.caseProofHandoffRoutePreflight.summaryLabel}</strong>
            <span>{report.caseProofHandoffRoutePreflight.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRoutePreflight.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route preflights rows"
        >
          {report.caseProofHandoffRoutePreflight.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRoutePreflight.safetyNote}
        </p>
      </section>

      <section className="content-band executive-caseproof-band" aria-label="Executive CaseProof handoff route final checks">
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Final Checks</h2>
            <span>Synthetic route-final-checks preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route final checks summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteFinalCheck.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteFinalCheck.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteFinalCheck.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route final checks rows"
        >
          {report.caseProofHandoffRouteFinalCheck.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteFinalCheck.safetyNote}
        </p>
      </section>

      <section
        className="content-band executive-caseproof-band"
        aria-label="Executive CaseProof handoff route summary cards"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Cards</h2>
            <span>Synthetic route-summary-cards preview without public links, account switching, or exchange.</span>
          </div>
          <ShieldCheck size={22} />
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary cards summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryCard.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryCard.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryCard.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary cards rows"
        >
          {report.caseProofHandoffRouteSummaryCard.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryCard.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary details"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Details</h2>
            <span>Handoff route summary detail status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary details summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryDetail.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryDetail.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryDetail.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary details rows"
        >
          {report.caseProofHandoffRouteSummaryDetail.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryDetail.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary notes"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Notes</h2>
            <span>Handoff route summary note status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary notes summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryNote.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryNote.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryNote.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary notes rows"
        >
          {report.caseProofHandoffRouteSummaryNote.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryNote.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary statuses"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Statuses</h2>
            <span>Handoff route summary status status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary statuses summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryStatus.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryStatus.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryStatus.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary statuses rows"
        >
          {report.caseProofHandoffRouteSummaryStatus.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryStatus.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary verdicts"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Verdicts</h2>
            <span>Handoff route summary verdict status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary verdicts summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryVerdict.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryVerdict.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryVerdict.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary verdicts rows"
        >
          {report.caseProofHandoffRouteSummaryVerdict.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryVerdict.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary decisions"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Decisions</h2>
            <span>Handoff route summary decision status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary decisions summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryDecision.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryDecision.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryDecision.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary decisions rows"
        >
          {report.caseProofHandoffRouteSummaryDecision.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryDecision.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary staff reviews"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Staff Reviews</h2>
            <span>Handoff route summary staff review status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary staff reviews summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryStaffReview.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryStaffReview.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryStaffReview.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary staff reviews rows"
        >
          {report.caseProofHandoffRouteSummaryStaffReview.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryStaffReview.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary follow ups"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Follow Ups</h2>
            <span>Handoff route summary follow up status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary follow ups summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryFollowUp.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryFollowUp.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryFollowUp.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary follow ups rows"
        >
          {report.caseProofHandoffRouteSummaryFollowUp.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryFollowUp.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary watchlists"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Watchlists</h2>
            <span>Handoff route summary watchlist status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary watchlists summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryWatchlist.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryWatchlist.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryWatchlist.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary watchlists rows"
        >
          {report.caseProofHandoffRouteSummaryWatchlist.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryWatchlist.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary attentions"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Attentions</h2>
            <span>Handoff route summary attention status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary attentions summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryAttention.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryAttention.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryAttention.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary attentions rows"
        >
          {report.caseProofHandoffRouteSummaryAttention.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryAttention.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary escalations"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Escalations</h2>
            <span>Handoff route summary escalation status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary escalations summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryEscalation.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryEscalation.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryEscalation.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary escalations rows"
        >
          {report.caseProofHandoffRouteSummaryEscalation.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryEscalation.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary resolutions"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Resolutions</h2>
            <span>Handoff route summary resolution status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary resolutions summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryResolution.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryResolution.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryResolution.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary resolutions rows"
        >
          {report.caseProofHandoffRouteSummaryResolution.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryResolution.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary closures"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Closures</h2>
            <span>Handoff route summary closure status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary closures summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryClosure.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryClosure.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryClosure.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary closures rows"
        >
          {report.caseProofHandoffRouteSummaryClosure.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryClosure.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary recaps"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Recaps</h2>
            <span>Handoff route summary recap status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary recaps summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryRecap.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryRecap.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryRecap.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary recaps rows"
        >
          {report.caseProofHandoffRouteSummaryRecap.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryRecap.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary readouts"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Readouts</h2>
            <span>Handoff route summary readout status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary readouts summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryReadout.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryReadout.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryReadout.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary readouts rows"
        >
          {report.caseProofHandoffRouteSummaryReadout.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryReadout.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary briefs"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Briefs</h2>
            <span>Handoff route summary brief status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary briefs summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryBrief.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryBrief.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryBrief.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary briefs rows"
        >
          {report.caseProofHandoffRouteSummaryBrief.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryBrief.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary digests"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Digests</h2>
            <span>Handoff route summary digest status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary digests summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryDigest.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryDigest.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryDigest.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary digests rows"
        >
          {report.caseProofHandoffRouteSummaryDigest.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryDigest.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary snapshots"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Snapshots</h2>
            <span>Handoff route summary snapshot status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary snapshots summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummarySnapshot.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummarySnapshot.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummarySnapshot.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary snapshots rows"
        >
          {report.caseProofHandoffRouteSummarySnapshot.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummarySnapshot.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary overviews"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Overviews</h2>
            <span>Handoff route summary overview status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary overviews summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryOverview.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryOverview.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryOverview.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary overviews rows"
        >
          {report.caseProofHandoffRouteSummaryOverview.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryOverview.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary states"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary States</h2>
            <span>Handoff route summary state status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary states summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryState.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryState.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryState.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary states rows"
        >
          {report.caseProofHandoffRouteSummaryState.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryState.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary queues"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Queues</h2>
            <span>Handoff route summary queue status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary queues summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryQueue.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryQueue.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryQueue.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary queues rows"
        >
          {report.caseProofHandoffRouteSummaryQueue.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryQueue.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary boards"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Boards</h2>
            <span>Handoff route summary board status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary boards summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryBoard.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryBoard.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryBoard.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary boards rows"
        >
          {report.caseProofHandoffRouteSummaryBoard.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryBoard.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary grids"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Grids</h2>
            <span>Handoff route summary grid status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary grids summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryGrid.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryGrid.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryGrid.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary grids rows"
        >
          {report.caseProofHandoffRouteSummaryGrid.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryGrid.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary panels"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Panels</h2>
            <span>Handoff route summary panel status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary panels summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryPanel.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryPanel.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryPanel.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary panels rows"
        >
          {report.caseProofHandoffRouteSummaryPanel.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryPanel.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary layouts"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Layouts</h2>
            <span>Handoff route summary layout status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary layouts summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryLayout.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryLayout.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryLayout.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary layouts rows"
        >
          {report.caseProofHandoffRouteSummaryLayout.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryLayout.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary stacks"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Stacks</h2>
            <span>Handoff route summary stack status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary stacks summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryStack.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryStack.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryStack.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary stacks rows"
        >
          {report.caseProofHandoffRouteSummaryStack.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryStack.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary lists"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Lists</h2>
            <span>Handoff route summary list status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary lists summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryList.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryList.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryList.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary lists rows"
        >
          {report.caseProofHandoffRouteSummaryList.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryList.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary tables"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Tables</h2>
            <span>Handoff route summary table status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary tables summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryTable.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryTable.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryTable.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary tables rows"
        >
          {report.caseProofHandoffRouteSummaryTable.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryTable.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary rows"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Rows</h2>
            <span>Handoff route summary row status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary rows summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryRow.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryRow.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryRow.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary rows rows"
        >
          {report.caseProofHandoffRouteSummaryRow.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryRow.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary columns"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Columns</h2>
            <span>Handoff route summary column status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary columns summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryColumn.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryColumn.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryColumn.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary columns rows"
        >
          {report.caseProofHandoffRouteSummaryColumn.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryColumn.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary cells"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Cells</h2>
            <span>Handoff route summary cell status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary cells summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryCell.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryCell.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryCell.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary cells rows"
        >
          {report.caseProofHandoffRouteSummaryCell.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryCell.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary fields"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Fields</h2>
            <span>Handoff route summary field status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary fields summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryField.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryField.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryField.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary fields rows"
        >
          {report.caseProofHandoffRouteSummaryField.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryField.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary values"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Values</h2>
            <span>Handoff route summary value status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary values summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryValue.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryValue.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryValue.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary values rows"
        >
          {report.caseProofHandoffRouteSummaryValue.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryValue.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary metrics"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Metrics</h2>
            <span>Handoff route summary metric status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary metrics summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryMetric.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryMetric.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryMetric.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary metrics rows"
        >
          {report.caseProofHandoffRouteSummaryMetric.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryMetric.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary indicators"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Indicators</h2>
            <span>Handoff route summary indicator status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary indicators summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryIndicator.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryIndicator.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryIndicator.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary indicators rows"
        >
          {report.caseProofHandoffRouteSummaryIndicator.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryIndicator.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary signals"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Signals</h2>
            <span>Handoff route summary signal status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary signals summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummarySignal.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummarySignal.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummarySignal.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary signals rows"
        >
          {report.caseProofHandoffRouteSummarySignal.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummarySignal.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary markers"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Markers</h2>
            <span>Handoff route summary marker status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary markers summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryMarker.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryMarker.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryMarker.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary markers rows"
        >
          {report.caseProofHandoffRouteSummaryMarker.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryMarker.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary badges"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Badges</h2>
            <span>Handoff route summary badge status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary badges summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryBadge.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryBadge.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryBadge.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary badges rows"
        >
          {report.caseProofHandoffRouteSummaryBadge.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryBadge.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary chips"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Chips</h2>
            <span>Handoff route summary chip status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary chips summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryChip.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryChip.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryChip.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary chips rows"
        >
          {report.caseProofHandoffRouteSummaryChip.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryChip.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary tokens"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Tokens</h2>
            <span>Handoff route summary token status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary tokens summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryToken.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryToken.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryToken.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary tokens rows"
        >
          {report.caseProofHandoffRouteSummaryToken.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryToken.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary tags"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Tags</h2>
            <span>Handoff route summary tag status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary tags summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryTag.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryTag.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryTag.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary tags rows"
        >
          {report.caseProofHandoffRouteSummaryTag.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryTag.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary labels"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Labels</h2>
            <span>Handoff route summary label status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary labels summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryLabel.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryLabel.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryLabel.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary labels rows"
        >
          {report.caseProofHandoffRouteSummaryLabel.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryLabel.safetyNote}
        </p>
      </section>

      <section
        className="content-band"
        aria-label="Executive CaseProof handoff route summary pills"
      >
        <div className="section-heading">
          <div>
            <h2>CaseProof Handoff Route Summary Pills</h2>
            <span>Handoff route summary pill status review.</span>
          </div>
        </div>
        <div
          className="executive-caseproof-summary"
          role="group"
          aria-label="Executive CaseProof handoff route summary pills summary"
        >
          <div>
            <strong>{report.caseProofHandoffRouteSummaryPill.summaryLabel}</strong>
            <span>{report.caseProofHandoffRouteSummaryPill.summaryNote}</span>
          </div>
          <StatusPill tone="neutral">{report.caseProofHandoffRouteSummaryPill.summaryValue}</StatusPill>
        </div>
        <div
          className="executive-caseproof-grid executive-caseproof-scorecard-grid"
          role="list"
          aria-label="Executive CaseProof handoff route summary pills rows"
        >
          {report.caseProofHandoffRouteSummaryPill.rows.map((row) => (
            <div key={row.label} role="listitem">
              <span>{row.label}</span>
              <strong>{row.value}</strong>
              <small>{row.note}</small>
              <StatusPill tone={row.tone}>{row.statusLabel}</StatusPill>
            </div>
          ))}
        </div>
        <p className="muted-note executive-caseproof-note">
          {report.caseProofHandoffRouteSummaryPill.safetyNote}
        </p>
      </section>

      <section className="metric-grid executive-report-metrics" aria-label="Executive leadership metrics">
        {report.metrics.map((metric) => (
          <MetricCard key={metric.label} metric={metric} />
        ))}
      </section>

      <div className="report-layout executive-report-layout">
        <section className="content-band">
          <div className="section-heading">
            <div>
              <h2>Executive Brief</h2>
              <span>Copy or download this text for leadership review.</span>
            </div>
            <FileText size={22} />
          </div>
          <textarea className="report-preview executive-report-preview" aria-label="Executive report preview" readOnly value={report.textBody} />
          <div className="form-actions">
            <button onClick={copyReport}>
              <Clipboard size={18} /> Copy report
            </button>
            <button onClick={downloadReport}>
              <Download size={18} /> Download text
            </button>
            {copyStatus ? <span className="copy-status">{copyStatus}</span> : null}
          </div>
        </section>

        <section className="content-band executive-actions-panel">
          <div className="section-heading">
            <div>
              <h2>Recommended Actions</h2>
              <span>Generated from counts only.</span>
            </div>
            <ListChecks size={22} />
          </div>
          <ol className="executive-action-list">
            {report.actions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ol>
        </section>
      </div>

      <div className="report-layout executive-report-layout">
        <section className="content-band">
          <div className="section-heading">
            <div>
              <h2>CDL Operations</h2>
              <span>Period and current queue metrics from synced CDL rows.</span>
            </div>
            <Layers size={22} />
          </div>
          <SummaryList rows={report.cdlSummary} />
        </section>

        <section className="content-band">
          <div className="section-heading">
            <div>
              <h2>In-House Lab Snapshot</h2>
              <span>Latest iPhone dashboard counts only.</span>
            </div>
            <Stethoscope size={22} />
          </div>
          <SummaryList rows={report.labSummary} />
        </section>
      </div>

      <div className="report-layout executive-report-layout">
        <section className="content-band">
          <div className="section-heading">
            <h2>Workflow Mix</h2>
            <span>{report.caseTypeMix.length} case-type rows</span>
          </div>
          {report.caseTypeMix.length ? <SummaryList rows={report.caseTypeMix} /> : <div className="empty-state">No period case-type mix yet.</div>}
        </section>

        <section className="content-band">
          <div className="section-heading">
            <h2>Provider Workload</h2>
            <span>CDL-only open queue</span>
          </div>
          {report.providerWorkload.length ? (
            <div className="executive-provider-table" role="table" aria-label="Executive provider workload">
              <div role="row">
                <span role="columnheader">Provider</span>
                <span role="columnheader">Open</span>
                <span role="columnheader">Overdue</span>
                <span role="columnheader">Review</span>
              </div>
              {report.providerWorkload.map((row) => (
                <div role="row" key={row.providerName}>
                  <strong role="cell">{row.providerName}</strong>
                  <span role="cell">{row.open}</span>
                  <span role="cell">{row.overdue}</span>
                  <span role="cell">{row.review}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">No open provider workload in synced CDL rows.</div>
          )}
        </section>
      </div>
    </div>
  );
}
