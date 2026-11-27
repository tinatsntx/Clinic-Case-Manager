import { actionLabel, fieldSummary, sourceLabel } from "../domain/caseActivityLabels";
import type { AuditEvent } from "../types";
import { formatDisplayDate } from "../utils/dateFormat";

function formatDate(value: string | null): string {
  return formatDisplayDate(value, {
    dateOnly: { dateStyle: "medium" },
    dateTime: { dateStyle: "medium", timeStyle: "short" }
  });
}

/** Metadata-only case history: safe action, source, role, time and changed-field labels. */
export function CaseActivityList({ events }: { events: AuditEvent[] }) {
  if (!events.length) return <div className="empty-state">No sync activity recorded yet.</div>;
  return (
    <div className="audit-list activity-list">
      {events.slice(0, 10).map((event) => (
        <div key={event.id}>
          <strong>{actionLabel(event)}</strong>
          <span>
            {sourceLabel(event.sourceClient)} - {event.role}
          </span>
          <small>{formatDate(event.timestamp)}</small>
          <small>{fieldSummary(event.changedFields)}</small>
        </div>
      ))}
    </div>
  );
}
