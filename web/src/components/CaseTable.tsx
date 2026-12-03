import { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { StatusPill } from "./StatusPill";
import { hasCdlQualityIssues, isOverdueAtCdl, normalizedStatus, statusDisplayLabel } from "../domain/cdlCaseMetrics";
import { isResolvedOverdueCase, type CurrentOverdueResolution } from "../domain/cdlOverdueSource";
import { buildTurnaroundEvaluationContext, defaultCdlTurnaroundRuleSettings, type CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseSyncEnvelope } from "../types";
import { clinicDayKey } from "../domain/clinicTime";
import { formatDisplayDate } from "../utils/dateFormat";

function formatDate(value: string | null): string {
  return formatDisplayDate(value, {
    dateOnly: { month: "short", day: "numeric" },
    dateTime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
  });
}

function statusTone(item: CDLCaseSyncEnvelope): "neutral" | "good" | "warn" | "danger" {
  const status = normalizedStatus(item);
  if (status === "completed") return "good";
  if (status === "at-cdl") return "warn";
  if (status === "rework") return "danger";
  return "neutral";
}

function workSummary(item: CDLCaseSyncEnvelope): string {
  return [
    item.record.product?.trim(),
    item.record.tooth?.trim() ? `Tooth ${item.record.tooth.trim()}` : null,
    item.record.shade?.trim() ? `Shade ${item.record.shade.trim()}` : null,
    item.record.doctorCaseId?.trim() ? `Case ${item.record.doctorCaseId.trim()}` : null
  ]
    .filter((value): value is string => Boolean(value))
    .join(" - ");
}

export function CaseTable({
  cases,
  turnaroundSettings = defaultCdlTurnaroundRuleSettings(),
  comparisonCases = cases,
  currentOverdue,
  onOpen
}: {
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings?: CdlTurnaroundRuleSettings;
  comparisonCases?: CDLCaseSyncEnvelope[];
  currentOverdue?: CurrentOverdueResolution;
  onOpen: (id: string) => void;
}) {
  const evaluationContext = useMemo(
    () => (currentOverdue ? undefined : buildTurnaroundEvaluationContext(comparisonCases, turnaroundSettings)),
    [comparisonCases, currentOverdue, turnaroundSettings]
  );
  const now = new Date();
  const nowDayKey = clinicDayKey(now);
  return (
    <div className="table-wrap">
      <table className="case-table">
        <thead>
          <tr>
            <th>Patient</th>
            <th>Provider</th>
            <th>Status</th>
            <th>Case</th>
            <th>Due</th>
            <th>Updated</th>
            <th>Sync</th>
            <th aria-label="Open case" />
          </tr>
        </thead>
        <tbody>
          {cases.map((item) => {
            const qualityIssue = hasCdlQualityIssues(item);
            const overdue = currentOverdue
              ? isResolvedOverdueCase(item, currentOverdue)
              : isOverdueAtCdl(item, now, turnaroundSettings, comparisonCases, evaluationContext, nowDayKey);
            return (
              <tr key={item.record.id} className={qualityIssue || overdue ? "case-row--attention" : undefined}>
                <td data-label="Patient">
                  <button type="button" className="link-button case-primary-link" onClick={() => onOpen(item.record.id)}>
                    {item.record.patientIdentifier}
                  </button>
                  {qualityIssue ? <StatusPill tone="danger">Review</StatusPill> : null}
                </td>
                <td data-label="Provider">{item.record.providerName}</td>
                <td data-label="Status">
                  <StatusPill tone={statusTone(item)}>{statusDisplayLabel(item.record.status)}</StatusPill>
                </td>
                <td data-label="Case">
                  <span>{item.record.caseType}</span>
                  <small>{workSummary(item) || "No work detail"}</small>
                </td>
                <td data-label="Due" className="due-cell">
                  <span>{formatDate(clinicDayKey(item.record.requestedReturnDate))}</span>
                  {overdue ? <StatusPill tone="danger">{currentOverdue?.mode === "iphone_exact" ? "Late" : "Web late estimate"}</StatusPill> : null}
                </td>
                <td data-label="Updated">{formatDate(item.sync.updatedAt)}</td>
                <td data-label="Sync">
                  <small>v{item.sync.syncVersion}</small>
                </td>
                <td data-label="Action" className="case-row-action">
                  <button type="button" className="icon-button" title="Open case" aria-label="Open case detail" onClick={() => onOpen(item.record.id)}>
                    <ChevronRight size={18} />
                    <span className="case-row-action-label">Open case</span>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
