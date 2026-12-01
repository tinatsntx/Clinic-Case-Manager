import { GitMerge, Smartphone } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import { CLINIC_TIME_ZONE } from "../domain/clinicTime";
import type { AuditEvent, CDLCaseSyncEnvelope, PendingReviewProjection } from "../types";
import { FailureMessage, type StaffFailure } from "../components/SupportReference";

interface ConflictRow {
  event: AuditEvent;
  operation: string;
  reason: string;
  fields: string[];
}

const REASON_LABELS: Record<string, string> = {
  stale_base: "Changed on both iPhone and web",
  backend_newer: "Web copy is newer than the iPhone edit",
  backend_deleted: "Archived on web while the iPhone still had edits",
  invalid_case: "Invalid case record"
};

function parseConflict(event: AuditEvent): ConflictRow {
  let operation = "unknown";
  let reason = "unknown";
  const fields: string[] = [];
  for (const entry of event.changedFields) {
    if (entry.startsWith("operation:")) {
      operation = entry.slice("operation:".length);
    } else if (entry.startsWith("reason:")) {
      reason = entry.slice("reason:".length);
    } else {
      fields.push(entry);
    }
  }
  return { event, operation, reason, fields };
}

function reasonLabel(reason: string): string {
  return REASON_LABELS[reason] ?? reason.replace(/_/g, " ");
}

function timestampLabel(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString(undefined, { timeZone: CLINIC_TIME_ZONE });
}

export function SyncReviewPage({
  events,
  error,
  loadingOlder,
  onShowOlder,
  cases,
  pendingReviews,
  pendingReviewsError,
  onOpenCase
}: {
  events: AuditEvent[];
  error: StaffFailure | null;
  loadingOlder: boolean;
  onShowOlder?: () => void;
  cases: CDLCaseSyncEnvelope[];
  pendingReviews?: PendingReviewProjection[] | null;
  pendingReviewsError?: StaffFailure | null;
  onOpenCase: (id: string) => void;
}) {
  const rows = events.map(parseConflict);
  const caseNumberById = new Map(
    cases.map((item) => [item.record.id, item.record.doctorCaseId?.trim() || item.record.patientIdentifier])
  );

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Sync Review</h1>
          <p>iPhone/web sync conflicts recorded by the backend, newest first. Resolution still happens on the iPhone.</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={rows.length ? "warn" : "good"}>{`${rows.length} recorded ${rows.length === 1 ? "conflict" : "conflicts"}`}</StatusPill>
        </div>
      </header>

      {pendingReviews || pendingReviewsError ? (
        <section className="content-band" aria-label="Live pending on iPhone">
          <div className="section-heading">
            <div>
              <h2>Live pending on iPhone</h2>
              {pendingReviews ? <span>{pendingReviews.length} {pendingReviews.length === 1 ? "device" : "devices"} with pending reviews</span> : null}
            </div>
            <Smartphone size={20} />
          </div>
          {pendingReviewsError ? <div className="activity-warning"><FailureMessage failure={pendingReviewsError} /></div> : null}
          {pendingReviews?.length === 0 ? (
            <div className="empty-state">No pending reviews on any iPhone device.</div>
          ) : pendingReviews ? (
            <ul className="sync-review-list" aria-label="Live pending iPhone reviews">
              {pendingReviews.map((projection) => (
                <li key={projection.deviceId} className="sync-review-item">
                  <div className="sync-review-headline">
                    <strong>Device: {projection.deviceId}</strong>
                    <span className="sync-review-time">{projection.batch.items.length} {projection.batch.items.length === 1 ? "item" : "items"}</span>
                  </div>
                  {projection.batch.items.map((item) => {
                    const caseLabel = caseNumberById.get(item.stableId) ?? "Case not in current sync view";
                    return (
                      <div key={item.stableId} className="sync-review-meta">
                        <StatusPill tone="warn">{reasonLabel(item.reason)}</StatusPill>
                        <span>{caseLabel}</span>
                        {item.conflictingFields.length ? <span>Fields: {item.conflictingFields.join(", ")}</span> : null}
                        {caseNumberById.has(item.stableId) ? (
                          <button onClick={() => onOpenCase(item.stableId)}>Open case</button>
                        ) : null}
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <section className="content-band">
        <div className="section-heading">
          <h2>Recorded conflicts</h2>
          <GitMerge size={20} />
        </div>
        {error ? <div className="activity-warning"><FailureMessage failure={error} /></div> : null}
        {rows.length === 0 && !error ? (
          <div className="empty-state">No sync conflicts have been recorded by the backend.</div>
        ) : null}
        {rows.length ? (
          <ul className="sync-review-list" aria-label="Recorded sync conflicts">
            {rows.map(({ event, operation, reason, fields }) => (
              <li key={event.id} className="sync-review-item">
                <div className="sync-review-headline">
                  <strong>{caseNumberById.get(event.recordId) ?? "Case not in current sync view"}</strong>
                  <span className="sync-review-time">{timestampLabel(event.timestamp)}</span>
                </div>
                <div className="sync-review-meta">
                  <StatusPill tone="warn">{reasonLabel(reason)}</StatusPill>
                  <span>Operation: {operation}</span>
                  <span>{fields.length ? `Fields: ${fields.join(", ")}` : "No field detail recorded"}</span>
                </div>
                {caseNumberById.has(event.recordId) ? (
                  <button onClick={() => onOpenCase(event.recordId)}>Open case</button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {onShowOlder ? <button type="button" disabled={loadingOlder} onClick={onShowOlder}>Show older</button> : null}
      </section>
    </div>
  );
}
