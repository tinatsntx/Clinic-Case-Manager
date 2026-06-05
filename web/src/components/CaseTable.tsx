import { ChevronRight } from "lucide-react";
import { StatusPill } from "./StatusPill";
import { hasCdlQualityIssues, normalizedStatus, statusDisplayLabel } from "../domain/cdlCaseMetrics";
import type { CDLCaseSyncEnvelope } from "../types";

function formatDate(value: string | null): string {
  if (!value) {
    return "Not set";
  }
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
    new Date(value)
  );
}

function statusTone(item: CDLCaseSyncEnvelope): "neutral" | "good" | "warn" | "danger" {
  const status = normalizedStatus(item);
  if (status === "completed") return "good";
  if (status === "at-cdl") return "warn";
  if (status === "rework") return "danger";
  return "neutral";
}

export function CaseTable({ cases, onOpen }: { cases: CDLCaseSyncEnvelope[]; onOpen: (id: string) => void }) {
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
            <th>Version</th>
            <th aria-label="Open case" />
          </tr>
        </thead>
        <tbody>
          {cases.map((item) => (
            <tr key={item.record.id}>
              <td data-label="Patient">
                <button type="button" className="link-button case-primary-link" onClick={() => onOpen(item.record.id)}>
                  {item.record.patientIdentifier}
                </button>
                {hasCdlQualityIssues(item) ? <StatusPill tone="danger">Review</StatusPill> : null}
              </td>
              <td data-label="Provider">{item.record.providerName}</td>
              <td data-label="Status">
                <StatusPill tone={statusTone(item)}>{statusDisplayLabel(item.record.status)}</StatusPill>
              </td>
              <td data-label="Case">
                <span>{item.record.caseType}</span>
                <small>{item.record.doctorCaseId ?? "No case ID"}</small>
              </td>
              <td data-label="Due">{formatDate(item.record.requestedReturnDate)}</td>
              <td data-label="Updated">{formatDate(item.sync.updatedAt)}</td>
              <td data-label="Version">{item.sync.syncVersion}</td>
              <td data-label="Action" className="case-row-action">
                <button type="button" className="icon-button" title="Open case" aria-label="Open case detail" onClick={() => onOpen(item.record.id)}>
                  <ChevronRight size={18} />
                  <span className="case-row-action-label">Open case</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
