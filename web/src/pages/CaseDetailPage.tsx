import { Archive, Edit3, PackageCheck, RotateCcw } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { StatusPill } from "../components/StatusPill";
import { hasCdlQualityIssues } from "../domain/cdlCaseMetrics";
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

function HeroStat({ label, value, note }: { label: string; value: string | number; note: string }) {
  return (
    <div className="case-hero-card">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}

function sourceLabel(value: string | null): string {
  const normalized = (value ?? "").trim().toLowerCase();
  if (!normalized) return "System";
  if (normalized.includes("iphone") && normalized.includes("import")) return "iPhone backup import";
  if (normalized.includes("import")) return "iPhone backup import";
  if (normalized.includes("iphone") || normalized === "iphone") return "iPhone sync";
  if (normalized.includes("web") || normalized === "chrome-web-app") return "Web app";
  if (normalized.includes("admin")) return "Admin cleanup";
  if (normalized.includes("backup") || normalized.includes("restore")) return "Backup restore";
  if (normalized.includes("seed")) return "Synthetic seed";
  return "System";
}

function actionLabel(event: AuditEvent): string {
  if (event.action === "create") return "Web user created case";
  if (event.action === "update" || event.action === "batch_update") return "Web user updated case";
  if (event.action === "soft_delete" || event.action === "iphone_sync_archive") return "Case archived";
  if (event.action === "iphone_backup_import") return "Case imported from iPhone backup";
  if (event.action === "iphone_sync_pull") return "iPhone sync pulled web changes";
  if (event.action === "iphone_sync_push") return "iPhone sync uploaded changes";
  if (event.action === "iphone_sync_conflict") return "iPhone sync found a conflict";
  if (event.action.startsWith("iphone_import_session")) return "iPhone backup session updated";
  return "Case activity recorded";
}

function fieldLabel(value: string): string {
  const safeLabels: Record<string, string> = {
    caseDate: "case date",
    direction: "direction",
    status: "status",
    providerName: "provider",
    caseType: "case type",
    priority: "priority",
    labName: "lab",
    doctorCaseId: "doctor case ID",
    digitalCase: "digital case",
    deliveryMode: "delivery mode",
    product: "product",
    tooth: "tooth",
    shade: "shade",
    shipDate: "ship date",
    estimatedArrivalAtCdl: "estimated arrival",
    requestedReturnDate: "requested return",
    nextWalkoverDate: "next walkover",
    sentToCdlAt: "sent to CDL",
    receivedFromCdlAt: "received from CDL",
    completedAt: "completed",
    needsReview: "review flag",
    deletedAt: "archive status",
    syncVersion: "sync version",
    pulledCases: "pulled case count",
    pulledTombstones: "pulled archive count",
    accepted: "accepted change count",
    conflicts: "conflict count",
    rejected: "rejected change count",
    dryRunSummary: "dry-run summary",
    commitSummary: "commit summary",
    expiresAt: "expiration",
    usedAt: "used time"
  };
  return safeLabels[value] ?? value.replace(/([A-Z])/g, " $1").toLowerCase();
}

function fieldSummary(fields: string[]): string {
  if (!fields.length) return "No field changes";
  return fields.slice(0, 6).map(fieldLabel).join(", ");
}

export function CaseDetailPage({
  item,
  auditEvents,
  auditError,
  onEdit,
  onArchive,
  onReceive
}: {
  item: CDLCaseSyncEnvelope;
  auditEvents: AuditEvent[];
  auditError?: string | null;
  onEdit: () => void;
  onArchive: () => void;
  onReceive: (status: "completed" | "rework") => void;
}) {
  const { canEdit, canArchive } = useAuth();
  const canReceive = canEdit && item.record.status === "at-CDL" && item.record.receivedFromCdlAt === null;
  const qualityIssue = hasCdlQualityIssues(item);
  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{item.record.patientIdentifier}</h1>
          <p>{item.record.providerName}</p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={item.record.status === "completed" ? "good" : qualityIssue ? "danger" : "neutral"}>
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

      <section className="case-hero-grid" aria-label="Case snapshot">
        <HeroStat label="Current status" value={item.record.status} note={qualityIssue ? "Needs review before routine close" : "No quality flags"} />
        <HeroStat label="Requested return" value={formatDate(item.record.requestedReturnDate)} note="Target delivery date" />
        <HeroStat label="Last source" value={sourceLabel(item.sync.updateSource)} note={`Version ${item.sync.syncVersion}`} />
      </section>

      <section className="detail-section" aria-label="Case overview">
        <div className="section-heading">
          <h2>Case Overview</h2>
        </div>
        <div className="detail-grid">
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
          <Field label="Needs review" value={item.record.needsReview ? "Yes" : "No"} />
          <Field label="Quality review" value={qualityIssue ? "Needs review" : "Clear"} />
        </div>
      </section>

      <section className="detail-section" aria-label="Case dates">
        <div className="section-heading">
          <h2>Dates</h2>
        </div>
        <div className="timeline-band">
          <Field label="Ship date" value={formatDate(item.record.shipDate)} />
          <Field label="Estimated arrival at CDL" value={formatDate(item.record.estimatedArrivalAtCdl)} />
          <Field label="Requested return" value={formatDate(item.record.requestedReturnDate)} />
          <Field label="Next walkover" value={formatDate(item.record.nextWalkoverDate)} />
          <Field label="Sent to CDL" value={formatDate(item.record.sentToCdlAt)} />
          <Field label="Received from CDL" value={formatDate(item.record.receivedFromCdlAt)} />
          <Field label="Completed" value={formatDate(item.record.completedAt)} />
          <Field label="Created" value={formatDate(item.sync.createdAt)} />
          <Field label="Updated" value={formatDate(item.sync.updatedAt)} />
        </div>
      </section>

      <section className="content-band">
        <div className="section-heading">
          <h2>Sync / Activity</h2>
          <span>{auditEvents.length} events</span>
        </div>
        <div className="sync-status-grid">
          <Field label="Sync version" value={item.sync.syncVersion} />
          <Field label="Last updated" value={formatDate(item.sync.updatedAt)} />
          <Field label="Archive status" value={item.sync.deletedAt ? "Archived" : "Active"} />
          <Field label="Last source" value={sourceLabel(item.sync.updateSource)} />
          <Field label="Conflict review" value={item.sync.conflict ? "Needs review" : "No"} />
        </div>
        {auditError ? <div className="activity-warning">{auditError}</div> : null}
        {auditEvents.length ? (
          <div className="audit-list activity-list">
            {auditEvents.slice(0, 10).map((event) => (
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
        ) : (
          <div className="empty-state">No sync activity recorded yet.</div>
        )}
      </section>
    </div>
  );
}
