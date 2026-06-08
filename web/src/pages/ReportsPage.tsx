import { Clipboard, Download, FileText } from "lucide-react";
import { useMemo, useState } from "react";
import { CaseTable } from "../components/CaseTable";
import { StatusPill } from "../components/StatusPill";
import { isCdlFollowUpOnHold, nextCdlFollowUpEligibleDate, statusDisplayLabel } from "../domain/cdlCaseMetrics";
import type { CDLCaseSyncEnvelope } from "../types";
import { dueComparisonTime, formatDisplayDate } from "../utils/dateFormat";

interface DoctorReport {
  doctorName: string;
  reportDate: string;
  receivedToday: CDLCaseSyncEnvelope[];
  completedToday: CDLCaseSyncEnvelope[];
  reworkReceivedToday: CDLCaseSyncEnvelope[];
  atCdl: CDLCaseSyncEnvelope[];
  followUpHolds: CDLCaseSyncEnvelope[];
  lateCases: CDLCaseSyncEnvelope[];
  textBody: string;
}

function doctorNameFor(item: CDLCaseSyncEnvelope): string {
  return item.record.providerName.trim() || "Unassigned provider";
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sameLocalDay(value: string | null, dateValue: string): boolean {
  if (!value) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value === dateValue;
  return toDateInputValue(new Date(value)) === dateValue;
}

function endOfLocalDay(dateValue: string): Date {
  return new Date(`${dateValue}T23:59:59.999`);
}

function formatDate(value: string | null): string {
  return formatDisplayDate(value, {
    dateOnly: { dateStyle: "medium" },
    dateTime: { dateStyle: "medium", timeStyle: "short" }
  });
}

function isActive(item: CDLCaseSyncEnvelope): boolean {
  return item.sync.deletedAt === null && item.record.status !== "completed";
}

function isAtCdl(item: CDLCaseSyncEnvelope): boolean {
  return isActive(item) && item.record.status === "at-CDL";
}

function isLateByDueDate(item: CDLCaseSyncEnvelope, reportDate: string): boolean {
  const dueTime = dueComparisonTime(item.record.requestedReturnDate);
  return isAtCdl(item) && dueTime !== null && dueTime < endOfLocalDay(reportDate).getTime();
}

function completedOnReportDate(item: CDLCaseSyncEnvelope, reportDate: string): boolean {
  if (item.record.status !== "completed") return false;
  return sameLocalDay(item.record.completedAt ?? item.record.receivedFromCdlAt, reportDate);
}

function sortByDueThenUpdated(a: CDLCaseSyncEnvelope, b: CDLCaseSyncEnvelope): number {
  const dueA = a.record.requestedReturnDate ?? "9999-12-31T00:00:00.000Z";
  const dueB = b.record.requestedReturnDate ?? "9999-12-31T00:00:00.000Z";
  if (dueA !== dueB) return dueA.localeCompare(dueB);
  return b.sync.updatedAt.localeCompare(a.sync.updatedAt);
}

function followUpHoldText(item: CDLCaseSyncEnvelope, reportDate: string): string | null {
  const eligibleDate = nextCdlFollowUpEligibleDate(item);
  if (!eligibleDate) return null;
  const label = isCdlFollowUpOnHold(item, endOfLocalDay(reportDate)) ? "follow-up held until" : "ready to recheck since";
  return `${label} ${formatDate(eligibleDate.toISOString())}`;
}

function caseLine(item: CDLCaseSyncEnvelope, reportDate?: string): string {
  const caseNumber = item.record.doctorCaseId?.trim() || "No doctor case ID";
  const product = item.record.product?.trim() || item.record.caseType;
  const parts = [
    item.record.patientIdentifier,
    item.record.caseType,
    product,
    caseNumber,
    `due ${formatDate(item.record.requestedReturnDate)}`,
    `status ${statusDisplayLabel(item.record.status)}`
  ];
  if (reportDate) {
    const holdText = followUpHoldText(item, reportDate);
    if (holdText) parts.push(holdText);
  }
  return parts.join(" | ");
}

function buildReport(cases: CDLCaseSyncEnvelope[], doctorName: string, reportDate: string): DoctorReport {
  const doctorCases = cases.filter((item) => doctorNameFor(item) === doctorName && item.sync.deletedAt === null);
  const receivedToday = doctorCases
    .filter((item) => sameLocalDay(item.record.receivedFromCdlAt, reportDate))
    .sort((a, b) => (b.record.receivedFromCdlAt ?? "").localeCompare(a.record.receivedFromCdlAt ?? ""));
  const completedToday = doctorCases.filter((item) => completedOnReportDate(item, reportDate));
  const reworkReceivedToday = receivedToday.filter((item) => item.record.status === "rework" && !completedOnReportDate(item, reportDate));
  const atCdl = doctorCases.filter(isAtCdl).sort(sortByDueThenUpdated);
  const lateCandidates = atCdl.filter((item) => isLateByDueDate(item, reportDate));
  const followUpHolds = lateCandidates.filter((item) => isCdlFollowUpOnHold(item, endOfLocalDay(reportDate)));
  const lateCases = lateCandidates.filter((item) => !isCdlFollowUpOnHold(item, endOfLocalDay(reportDate)));
  const lines = [
    `CCM Daily Case Status Report (${reportDate})`,
    `Doctor: ${doctorName}`,
    "",
    "Summary",
    `- CDL requests: ${receivedToday.length + atCdl.length}`,
    `- Received from CDL today: ${receivedToday.length}`,
    `- Completed today: ${completedToday.length}`,
    `- Rework returned today: ${reworkReceivedToday.length}`,
    `- Open at CDL: ${atCdl.length}`,
    `- Follow-up holds: ${followUpHolds.length}`,
    `- Late cases: ${lateCases.length}`,
    ""
  ];

  if (receivedToday.length) {
    lines.push("Received Today", ...receivedToday.map((item) => `- ${caseLine(item)}`), "");
  }
  if (atCdl.length) {
    lines.push("Currently at CDL", ...atCdl.map((item) => `- ${caseLine(item, reportDate)}`), "");
  }
  if (followUpHolds.length) {
    lines.push("Follow-Up Holds", ...followUpHolds.map((item) => `- ${caseLine(item, reportDate)}`), "");
  }
  if (lateCases.length) {
    lines.push("Late Cases", ...lateCases.map((item) => `- ${caseLine(item, reportDate)}`), "");
  }
  if (!receivedToday.length && !atCdl.length) {
    lines.push("No CDL cases to report for this date.", "");
  }
  lines.push("Generated by Clinic Case Manager.");

  return {
    doctorName,
    reportDate,
    receivedToday,
    completedToday,
    reworkReceivedToday,
    atCdl,
    followUpHolds,
    lateCases,
    textBody: lines.join("\n")
  };
}

function downloadTextFile(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage({ cases, onOpenCase }: { cases: CDLCaseSyncEnvelope[]; onOpenCase: (id: string) => void }) {
  const [reportDate, setReportDate] = useState(() => toDateInputValue(new Date()));
  const doctorNames = useMemo(() => [...new Set(cases.map(doctorNameFor))].sort((a, b) => a.localeCompare(b)), [cases]);
  const [selectedDoctor, setSelectedDoctor] = useState<string>("");
  const activeDoctor = selectedDoctor || doctorNames[0] || "";
  const report = useMemo(() => buildReport(cases, activeDoctor, reportDate), [activeDoctor, cases, reportDate]);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report.textBody);
      setCopyStatus("Report copied.");
    } catch {
      setCopyStatus("Clipboard is unavailable.");
    }
  }

  function downloadReport() {
    const safeDoctor = report.doctorName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "doctor";
    downloadTextFile(`ccm-daily-report-${safeDoctor}-${report.reportDate}.txt`, report.textBody);
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Reports</h1>
          <p>Daily doctor case status reports from the synced CDL case list.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={report.lateCases.length ? "danger" : "good"}>{`${report.lateCases.length} late`}</StatusPill>
          <StatusPill tone={report.followUpHolds.length ? "warn" : "good"}>{`${report.followUpHolds.length} held`}</StatusPill>
          <StatusPill tone={report.atCdl.length ? "neutral" : "good"}>{`${report.atCdl.length} at CDL`}</StatusPill>
        </div>
      </header>

      <section className="toolbar reports-toolbar">
        <label>
          Doctor
          <select value={activeDoctor} onChange={(event) => setSelectedDoctor(event.target.value)}>
            {doctorNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Report date
          <input type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} />
        </label>
      </section>

      {activeDoctor ? (
        <div className="report-layout">
          <section className="content-band">
            <div className="section-heading">
              <div>
                <h2>{report.doctorName}</h2>
                <span>
                  {report.receivedToday.length} received today, {report.completedToday.length} completed,{" "}
                  {report.reworkReceivedToday.length} rework, {report.atCdl.length} open at CDL, {report.followUpHolds.length} held,{" "}
                  {report.lateCases.length} late
                </span>
              </div>
              <FileText size={22} />
            </div>
            <textarea className="report-preview" aria-label="Report preview" readOnly value={report.textBody} />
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

          <section className="content-band report-cases">
            <div className="section-heading">
              <h2>Open CDL cases</h2>
              <span>{report.atCdl.length} cases</span>
            </div>
            {report.atCdl.length ? <CaseTable cases={report.atCdl} onOpen={onOpenCase} /> : <div className="empty-state">No open CDL cases.</div>}
          </section>
        </div>
      ) : (
        <div className="empty-state">No doctor case history is available yet.</div>
      )}
    </div>
  );
}
