import { ChevronRight } from "lucide-react";
import { StatusPill } from "./StatusPill";
import { hasCdlQualityIssues, normalizedStatus } from "../domain/cdlCaseMetrics";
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
              <td>
                <button className="link-button" onClick={() => onOpen(item.record.id)}>
                  {item.record.patientIdentifier}
                </button>
                {hasCdlQualityIssues(item) ? <StatusPill tone="danger">Review</StatusPill> : null}
              </td>
              <td>{item.record.providerName}</td>
              <td>
                <StatusPill tone={statusTone(item)}>{item.record.status}</StatusPill>
              </td>
              <td>
                <span>{item.record.caseType}</span>
                <small>{item.record.doctorCaseId ?? "No case ID"}</small>
              </td>
              <td>{formatDate(item.record.requestedReturnDate)}</td>
              <td>{formatDate(item.sync.updatedAt)}</td>
              <td>{item.sync.syncVersion}</td>
              <td>
                <button className="icon-button" title="Open case" onClick={() => onOpen(item.record.id)}>
                  <ChevronRight size={18} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
