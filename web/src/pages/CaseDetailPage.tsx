import { Archive, Edit3, PackageCheck, RotateCcw } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { StatusPill } from "../components/StatusPill";
import type { AuditEvent, CDLCaseSyncEnvelope } from "../types";

function formatDate(value: string | null): string {
  if (!value) {
    return "Not set";
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function Field({ label, value }: { label: string; value: string | number | boolean | null }) {
  return (
    <div className="detail-field">
      <span>{label}</span>
      <strong>{value === null ? "Not set" : String(value)}</strong>
    </div>
  );
}

export function CaseDetailPage({
  item,
  auditEvents,
  onEdit,
  onArchive,
  onReceive
}: {
  item: CDLCaseSyncEnvelope;
  auditEvents: AuditEvent[];
  onEdit: () => void;
  onArchive: () => void;
  onReceive: (status: "completed" | "rework") => void;
}) {
  const { canEdit, canArchive } = useAuth();
  const canReceive = canEdit && item.record.status === "at-CDL" && item.record.receivedFromCdlAt === null;
  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{item.record.patientIdentifier}</h1>
          <p>{item.record.providerName}</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={item.record.status === "completed" ? "good" : item.record.needsReview ? "danger" : "neutral"}>
            {item.record.status}
          </StatusPill>
          {canEdit ? (
            <button onClick={onEdit}>
              <Edit3 size={18} /> Edit
            </button>
          ) : null}
          {canReceive ? (
            <>
              <button onClick={() => onReceive("completed")}>
                <PackageCheck size={18} /> Receive + close
              </button>
              <button onClick={() => onReceive("rework")}>
                <RotateCcw size={18} /> Receive + rework
              </button>
            </>
          ) : null}
          {canArchive ? (
            <button className="danger-button" onClick={onArchive}>
              <Archive size={18} /> Archive
            </button>
          ) : null}
        </div>
      </header>

      <section className="detail-grid">
        <Field label="Lab" value={item.record.labName} />
        <Field label="Doctor case ID" value={item.record.doctorCaseId} />
        <Field label="Digital case" value={item.record.digitalCase === null ? null : item.record.digitalCase ? "Digital" : "Physical"} />
        <Field label="Delivery mode" value={item.record.deliveryMode} />
        <Field label="Direction" value={item.record.direction} />
        <Field label="Case type" value={item.record.caseType} />
        <Field label="Priority" value={item.record.priority} />
        <Field label="Product" value={item.record.product} />
        <Field label="Tooth" value={item.record.tooth} />
        <Field label="Shade" value={item.record.shade} />
        <Field label="Needs review" value={item.record.needsReview} />
        <Field label="Sync version" value={item.sync.syncVersion} />
      </section>

      <section className="timeline-band">
        <Field label="Ship date" value={formatDate(item.record.shipDate)} />
        <Field label="Estimated arrival at CDL" value={formatDate(item.record.estimatedArrivalAtCdl)} />
        <Field label="Requested return" value={formatDate(item.record.requestedReturnDate)} />
        <Field label="Next walkover" value={formatDate(item.record.nextWalkoverDate)} />
        <Field label="Sent to CDL" value={formatDate(item.record.sentToCdlAt)} />
        <Field label="Received from CDL" value={formatDate(item.record.receivedFromCdlAt)} />
        <Field label="Completed" value={formatDate(item.record.completedAt)} />
        <Field label="Created" value={formatDate(item.sync.createdAt)} />
        <Field label="Updated" value={formatDate(item.sync.updatedAt)} />
      </section>

      <section className="content-band">
        <div className="section-heading">
          <h2>Audit summary</h2>
          <span>{auditEvents.length} events</span>
        </div>
        {auditEvents.length ? (
          <div className="audit-list">
            {auditEvents.slice(0, 8).map((event) => (
              <div key={event.id}>
                <strong>{event.action}</strong>
                <span>{event.actorId}</span>
                <small>{formatDate(event.timestamp)}</small>
                <small>{event.changedFields.join(", ") || "No field changes"}</small>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">No audit events returned for this case.</div>
        )}
      </section>
    </div>
  );
}
