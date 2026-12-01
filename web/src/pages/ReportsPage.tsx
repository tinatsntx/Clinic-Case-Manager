import { MAX_CDL_TURNAROUND_WORKDAYS } from "../domain/cdlTurnaroundPolicy";
import { Clipboard, Download, FileText, Mail, SlidersHorizontal } from "lucide-react";
import { useContext, useMemo, useState } from "react";
import { ClinicSessionOwnership } from "../auth/clinicSessionOwnership";
import { CaseTable } from "../components/CaseTable";
import { StatusPill } from "../components/StatusPill";
import { isCdlFollowUpOnHold, isOverdueAtCdl, nextCdlFollowUpEligibleDate, statusDisplayLabel } from "../domain/cdlCaseMetrics";
import {
  DEFAULT_CDL_TURNAROUND_WORKDAYS,
  caseTypeTurnaroundStats,
  type CdlTurnaroundRuleSettings
} from "../domain/cdlTurnaroundPolicy";
import { cdlLateRequestMailSubject, doctorReportMailSubject, mailtoHref } from "../domain/reportMailto";
import { doctorIdentityKey } from "../domain/doctorIdentity";
import type { CDLCaseSyncEnvelope, DoctorContactEnvelope } from "../types";
import { clinicDayKey } from "../domain/clinicTime";
import { formatDisplayDate } from "../utils/dateFormat";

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

interface CdlLateRequestReport {
  reportDate: string;
  lateCases: CDLCaseSyncEnvelope[];
  followUpHolds: CDLCaseSyncEnvelope[];
  textBody: string;
}

interface DoctorReportContactRouting {
  contact: DoctorContactEnvelope | null;
  warning: string | null;
}

function doctorNameFor(item: CDLCaseSyncEnvelope): string {
  return item.record.providerName.trim() || "Unassigned provider";
}

function resolveDoctorReportContact(
  doctorName: string,
  doctorContacts: DoctorContactEnvelope[] | null | undefined
): DoctorReportContactRouting {
  if (!doctorContacts || !doctorName) return { contact: null, warning: null };

  const doctorKey = doctorIdentityKey(doctorName);
  const matches = doctorContacts.filter(
    (item) =>
      item.sync.deletedAt === null && doctorIdentityKey(item.record.doctorDisplayName) === doctorKey
  );
  const eligible = matches.filter(
    (item) => item.record.sendDailyReport && item.record.emailTo.trim().length > 0
  );

  if (eligible.length === 0) {
    if (matches.length === 0) return { contact: null, warning: null };
    if (matches.every((item) => !item.record.sendDailyReport)) {
      return { contact: null, warning: "Daily reports are paused for this doctor. To/CC were left blank." };
    }
    return { contact: null, warning: "No enabled report email is configured for this doctor. To/CC were left blank." };
  }

  const recipientKeys = new Set(
    eligible.map((item) =>
      `${item.record.emailTo.trim().toLowerCase()}|${(item.record.emailCC ?? "").trim().toLowerCase()}`
    )
  );
  if (recipientKeys.size > 1) {
    return {
      contact: null,
      warning: "Multiple enabled doctor contacts have different recipients. To/CC were left blank; verify the correct contact on iPhone."
    };
  }

  const contact = [...eligible].sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt))[0];
  return { contact, warning: null };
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
  return isActive(item) && (item.record.status === "at-CDL" || item.record.status === "partial-return");
}

function isCdlLabCase(item: CDLCaseSyncEnvelope): boolean {
  return item.record.labName.trim().toLowerCase() === "cdl";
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
  return `${label} ${formatDate(toDateInputValue(eligibleDate))}`;
}

function caseLine(item: CDLCaseSyncEnvelope, reportDate?: string): string {
  const caseNumber = item.record.doctorCaseId?.trim() || "No doctor case ID";
  const product = item.record.product?.trim() || item.record.caseType;
  const parts = [
    item.record.patientIdentifier,
    item.record.caseType,
    product,
    caseNumber,
    `due ${formatDate(clinicDayKey(item.record.requestedReturnDate))}`,
    `status ${statusDisplayLabel(item.record.status)}`
  ];
  if (reportDate) {
    const holdText = followUpHoldText(item, reportDate);
    if (holdText) parts.push(holdText);
  }
  return parts.join(" | ");
}

function compactText(value: string | null, maxLength = 220): string | null {
  const trimmed = (value ?? "").replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 1)}...` : trimmed;
}

function cdlRequestLine(item: CDLCaseSyncEnvelope, reportDate: string): string {
  const caseNumber = item.record.doctorCaseId?.trim() || "No doctor case ID";
  const parts = [
    item.record.patientIdentifier,
    `doctor ${doctorNameFor(item)}`,
    item.record.caseType,
    caseNumber,
    `sent ${formatDate(item.record.sentToCdlAt)}`,
    `due ${formatDate(clinicDayKey(item.record.requestedReturnDate))}`
  ];
  const eligibleDate = nextCdlFollowUpEligibleDate(item);
  if (eligibleDate && !isCdlFollowUpOnHold(item, endOfLocalDay(reportDate))) {
    parts.push(`ready to recheck since ${formatDate(toDateInputValue(eligibleDate))}`);
  }
  const priorResponse = compactText(item.record.cdlFollowUpResponseSummary);
  if (priorResponse) {
    parts.push(`prior CDL response: ${priorResponse}`);
  }
  return parts.join(" | ");
}

function buildReport(
  cases: CDLCaseSyncEnvelope[],
  doctorName: string,
  reportDate: string,
  turnaroundSettings: CdlTurnaroundRuleSettings
): DoctorReport {
  const asOf = endOfLocalDay(reportDate);
  const activeDoctorKey = doctorIdentityKey(doctorName);
  const doctorCases = cases.filter(
    (item) => doctorIdentityKey(doctorNameFor(item)) === activeDoctorKey && item.sync.deletedAt === null
  );
  const receivedToday = doctorCases
    .filter((item) => sameLocalDay(item.record.receivedFromCdlAt, reportDate))
    .sort((a, b) => (b.record.receivedFromCdlAt ?? "").localeCompare(a.record.receivedFromCdlAt ?? ""));
  const completedToday = doctorCases.filter((item) => completedOnReportDate(item, reportDate));
  const reworkReceivedToday = receivedToday.filter((item) => item.record.status === "rework" && !completedOnReportDate(item, reportDate));
  const atCdl = doctorCases.filter(isAtCdl).sort(sortByDueThenUpdated);
  const lateCandidates = atCdl.filter((item) => isOverdueAtCdl(item, asOf, turnaroundSettings, cases));
  const followUpHolds = lateCandidates.filter((item) => isCdlFollowUpOnHold(item, asOf));
  const lateCases = lateCandidates.filter((item) => !isCdlFollowUpOnHold(item, asOf));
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

function buildCdlLateRequestReport(
  cases: CDLCaseSyncEnvelope[],
  reportDate: string,
  turnaroundSettings: CdlTurnaroundRuleSettings
): CdlLateRequestReport {
  const asOf = endOfLocalDay(reportDate);
  const lateCandidates = cases
    .filter((item) => item.sync.deletedAt === null && isCdlLabCase(item) && isOverdueAtCdl(item, asOf, turnaroundSettings, cases))
    .sort(sortByDueThenUpdated);
  const followUpHolds = lateCandidates.filter((item) => isCdlFollowUpOnHold(item, asOf));
  const lateCases = lateCandidates.filter((item) => !isCdlFollowUpOnHold(item, asOf));
  const lines = [
    `CDL Late Cases Status Request (${reportDate})`,
    "",
    "Please research the late cases listed below and reply with each case's current status, ETA for return, and the next date we should follow up if it is still not back.",
    "",
    "Summary",
    `- Late cases to research: ${lateCases.length}`,
    `- Follow-up holds not included in CDL request: ${followUpHolds.length}`,
    ""
  ];

  if (lateCases.length) {
    lines.push("Late Cases", ...lateCases.map((item) => `- ${cdlRequestLine(item, reportDate)}`), "");
  } else {
    lines.push("No recheck-eligible late cases for CDL on this date.", "");
  }

  lines.push("Generated by Clinic Case Manager.");

  return {
    reportDate,
    lateCases,
    followUpHolds,
    textBody: lines.join("\n")
  };
}

function workdayText(value: number): string {
  return `${value} ${value === 1 ? "workday" : "workdays"}`;
}

function averageText(value: number | null, completedCases: number): string {
  if (value === null) return "No completed history";
  return `${value.toFixed(1)} workdays avg from ${completedCases} ${completedCases === 1 ? "case" : "cases"}`;
}

function downloadTextFile(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage({
  cases,
  turnaroundSettings,
  onTurnaroundSettingsChange,
  onOpenCase,
  doctorContacts
}: {
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings: CdlTurnaroundRuleSettings;
  onTurnaroundSettingsChange?: (settings: CdlTurnaroundRuleSettings) => void;
  onOpenCase: (id: string) => void;
  doctorContacts?: DoctorContactEnvelope[] | null;
}) {
  const ownsScope = useContext(ClinicSessionOwnership);
  const [reportDate, setReportDate] = useState(() => toDateInputValue(new Date()));
  const doctorNames = useMemo(() => {
    const byIdentity = new Map<string, string>();
    for (const item of cases) {
      const name = doctorNameFor(item);
      const key = doctorIdentityKey(name);
      if (!byIdentity.has(key)) byIdentity.set(key, name);
    }
    return [...byIdentity.values()].sort((a, b) => a.localeCompare(b));
  }, [cases]);
  const [selectedDoctor, setSelectedDoctor] = useState<string>("");
  const activeDoctor = selectedDoctor || doctorNames[0] || "";
  const activeDoctorContactRouting = useMemo(
    () => resolveDoctorReportContact(activeDoctor, doctorContacts),
    [doctorContacts, activeDoctor]
  );
  const activeDoctorContact = activeDoctorContactRouting.contact;
  const report = useMemo(
    () => buildReport(cases, activeDoctor, reportDate, turnaroundSettings),
    [activeDoctor, cases, reportDate, turnaroundSettings]
  );
  const cdlLateRequestReport = useMemo(
    () => buildCdlLateRequestReport(cases, reportDate, turnaroundSettings),
    [cases, reportDate, turnaroundSettings]
  );
  const turnaroundStats = useMemo(() => caseTypeTurnaroundStats(cases, turnaroundSettings), [cases, turnaroundSettings]);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [cdlCopyStatus, setCdlCopyStatus] = useState<string | null>(null);
  const reportMailHref = useMemo(
    () =>
      mailtoHref({
        subject: doctorReportMailSubject(report.doctorName, report.reportDate),
        body: report.textBody,
        to: activeDoctorContact?.record.emailTo ?? "",
        cc: activeDoctorContact?.record.emailCC ?? ""
      }),
    [report, activeDoctorContact]
  );
  const cdlLateRequestMailHref = useMemo(
    () =>
      mailtoHref({
        subject: cdlLateRequestMailSubject(cdlLateRequestReport.reportDate),
        body: cdlLateRequestReport.textBody
      }),
    [cdlLateRequestReport]
  );

  function updateDefaultWorkdays(value: string) {
    onTurnaroundSettingsChange?.({
      ...turnaroundSettings,
      defaultWorkdays: Number(value || DEFAULT_CDL_TURNAROUND_WORKDAYS)
    });
  }

  function updateCaseTypeOverride(caseTypeKey: string, caseType: string, value: string) {
    const caseTypeOverrides = { ...turnaroundSettings.caseTypeOverrides };
    const caseTypeLabels = { ...turnaroundSettings.caseTypeLabels, [caseTypeKey]: caseType };
    if (value === "") {
      delete caseTypeOverrides[caseTypeKey];
    } else {
      caseTypeOverrides[caseTypeKey] = Number(value);
    }
    onTurnaroundSettingsChange?.({
      ...turnaroundSettings,
      caseTypeOverrides,
      caseTypeLabels
    });
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report.textBody);
      if (ownsScope()) setCopyStatus("Report copied.");
    } catch {
      if (ownsScope()) setCopyStatus("Clipboard is unavailable.");
    }
  }

  function downloadReport() {
    const safeDoctor = report.doctorName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "doctor";
    downloadTextFile(`ccm-daily-report-${safeDoctor}-${report.reportDate}.txt`, report.textBody);
  }

  async function copyCdlLateRequest() {
    try {
      await navigator.clipboard.writeText(cdlLateRequestReport.textBody);
      if (ownsScope()) setCdlCopyStatus("CDL request copied.");
    } catch {
      if (ownsScope()) setCdlCopyStatus("Clipboard is unavailable.");
    }
  }

  function downloadCdlLateRequest() {
    downloadTextFile(`ccm-cdl-late-request-${cdlLateRequestReport.reportDate}.txt`, cdlLateRequestReport.textBody);
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Reports</h1>
          <p>Daily doctor case status reports from synced CDL rows. Report-date overdue values use the adaptive web calculation.</p>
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

      <section className="content-band turnaround-policy-panel" aria-label="CDL turnaround rules">
        <div className="section-heading">
          <div>
            <h2>CDL Turnaround Rules</h2>
            <span>Global rule: {workdayText(turnaroundSettings.defaultWorkdays)}</span>
          </div>
          <SlidersHorizontal size={22} />
        </div>
        <div className="turnaround-global-row">
          <label>
            Global overdue rule
            <input
              type="number"
              min={1}
              max={MAX_CDL_TURNAROUND_WORKDAYS}
              value={turnaroundSettings.defaultWorkdays}
              readOnly={!onTurnaroundSettingsChange}
              onChange={(event) => updateDefaultWorkdays(event.target.value)}
            />
          </label>
          <p className="muted-note">Historical report calculations use the longer of this rule or completed-case average for the product-aware case type.</p>
        </div>
        <div className="turnaround-rule-list" aria-label="Case type turnaround rules">
          {turnaroundStats.map((stat) => (
            <div className="turnaround-rule-row" key={stat.caseTypeKey}>
              <div>
                <strong>{stat.caseType}</strong>
                <span>
                  {averageText(stat.averageWorkdays, stat.completedCases)}; effective rule {workdayText(stat.effectiveWorkdays)}
                </span>
              </div>
              <label>
                Override
                <input
                  type="number"
                  min={1}
                  max={MAX_CDL_TURNAROUND_WORKDAYS}
                  placeholder={String(turnaroundSettings.defaultWorkdays)}
                  value={stat.hasOverride ? stat.configuredWorkdays : ""}
                  readOnly={!onTurnaroundSettingsChange}
                  onChange={(event) => updateCaseTypeOverride(stat.caseTypeKey, stat.caseType, event.target.value)}
                />
              </label>
              {stat.hasOverride && onTurnaroundSettingsChange ? (
                <button type="button" onClick={() => updateCaseTypeOverride(stat.caseTypeKey, stat.caseType, "")}>
                  Use global
                </button>
              ) : null}
            </div>
          ))}
        </div>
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
              <a className="mailto-button" href={reportMailHref} aria-label="Email report draft">
                <Mail size={18} /> Email report
              </a>
              {activeDoctorContact ? (
                <span className="muted-note">
                  To: {activeDoctorContact.record.emailTo} (from iPhone sync)
                </span>
              ) : null}
              {activeDoctorContactRouting.warning ? (
                <span className="muted-note">{activeDoctorContactRouting.warning}</span>
              ) : null}
              {copyStatus ? <span className="copy-status">{copyStatus}</span> : null}
            </div>
          </section>

          <section className="content-band report-cases">
            <div className="section-heading">
              <h2>Open CDL cases</h2>
              <span>{report.atCdl.length} cases</span>
            </div>
            {report.atCdl.length ? (
              <CaseTable cases={report.atCdl} comparisonCases={cases} turnaroundSettings={turnaroundSettings} onOpen={onOpenCase} />
            ) : (
              <div className="empty-state">No open CDL cases.</div>
            )}
          </section>
        </div>
      ) : (
        <div className="empty-state">No doctor case history is available yet.</div>
      )}

      <div className="report-layout">
        <section className="content-band">
          <div className="section-heading">
            <div>
              <h2>CDL Late Request</h2>
              <span>
                {cdlLateRequestReport.lateCases.length} request now, {cdlLateRequestReport.followUpHolds.length} held internally
              </span>
            </div>
            <StatusPill tone={cdlLateRequestReport.lateCases.length ? "danger" : "good"}>
              {`${cdlLateRequestReport.lateCases.length} to send`}
            </StatusPill>
          </div>
          <textarea
            className="report-preview"
            aria-label="CDL late request preview"
            readOnly
            value={cdlLateRequestReport.textBody}
          />
          <div className="form-actions">
            <button onClick={copyCdlLateRequest}>
              <Clipboard size={18} /> Copy CDL request
            </button>
            <button onClick={downloadCdlLateRequest}>
              <Download size={18} /> Download CDL request
            </button>
            <a className="mailto-button" href={cdlLateRequestMailHref} aria-label="Email CDL request draft">
              <Mail size={18} /> Email CDL request
            </a>
            {cdlCopyStatus ? <span className="copy-status">{cdlCopyStatus}</span> : null}
          </div>
        </section>

        <section className="content-band report-cases">
          <div className="section-heading">
            <h2>CDL request queue</h2>
            <span>{cdlLateRequestReport.lateCases.length} cases</span>
          </div>
          {cdlLateRequestReport.lateCases.length ? (
            <CaseTable cases={cdlLateRequestReport.lateCases} comparisonCases={cases} turnaroundSettings={turnaroundSettings} onOpen={onOpenCase} />
          ) : (
            <div className="empty-state">No late cases are eligible to send to CDL.</div>
          )}
        </section>
      </div>

      <section className="content-band report-cases">
        <div className="section-heading">
          <h2>Follow-up holds</h2>
          <span>{cdlLateRequestReport.followUpHolds.length} held internally</span>
        </div>
        {cdlLateRequestReport.followUpHolds.length ? (
          <CaseTable cases={cdlLateRequestReport.followUpHolds} comparisonCases={cases} turnaroundSettings={turnaroundSettings} onOpen={onOpenCase} />
        ) : (
          <div className="empty-state">No CDL follow-up holds are active for this date.</div>
        )}
      </section>
    </div>
  );
}
