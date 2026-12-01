import { AlertTriangle, Archive, ArchiveRestore, ArrowLeft, RefreshCw } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { CaseActivityList } from "../components/CaseActivityList";
import { StatusPill } from "../components/StatusPill";
import { statusDisplayLabel } from "../domain/cdlCaseMetrics";
import { fieldLabel, sourceLabel } from "../domain/caseActivityLabels";
import type { AuditEvent, CDLCaseSyncEnvelope, ConflictResponse } from "../types";
import { clinicDayKey } from "../domain/clinicTime";
import { formatDisplayDate } from "../utils/dateFormat";
import { FailureMessage, SupportReference, type SupportDetails, type StaffFailure } from "../components/SupportReference";
import type { ArchivedCasesLoadStatus } from "../hooks/useArchivedCases";

function formatDate(value: string | null): string {
  return formatDisplayDate(value, {
    dateOnly: { dateStyle: "medium" },
    dateTime: { dateStyle: "medium", timeStyle: "short" }
  });
}

function Field({ label, value }: { label: string; value: string | number | null }) {
  return (
    <div className="detail-field">
      <span>{label}</span>
      <strong>{value === null ? "Not set" : String(value)}</strong>
    </div>
  );
}

function AdminOnly() {
  return <div className="empty-state">Archived cases are available to admins only.</div>;
}

/** Admin-only list of archived cases, newest archive first. Read-only. */
export function ArchivedCasesPage({
  cases,
  status,
  loadSupport,
  onOpenCase,
  onShowOlder,
  onRetry
}: {
  cases: CDLCaseSyncEnvelope[];
  status: ArchivedCasesLoadStatus;
  loadSupport?: SupportDetails;
  onOpenCase: (id: string) => void;
  onShowOlder?: () => void;
  onRetry: () => void;
}) {
  const { canArchive } = useAuth();
  if (!canArchive) return <AdminOnly />;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Archived Cases</h1>
          <p>Archived cases are hidden from queues and reports. Open one to review its history or restore it.</p>
        </div>
      </header>
      <section className="content-band" aria-label="Archived cases">
        <div className="section-heading">
          <h2><Archive size={18} /> Archived</h2>
          <span>{cases.length > 0 ? `${cases.length} ${onShowOlder ? "shown, more available" : "cases"}` : null}</span>
        </div>
        {status === "loading" && cases.length === 0 ? <div className="empty-state">Loading archived cases...</div> : null}
        {status === "unavailable" ? <div className="empty-state">Archived cases are unavailable on this backend.</div> : null}
        {status === "failed" ? (
          <div className="activity-warning" role="alert">
            {onShowOlder ? "Could not load older archived cases." : "Could not load archived cases."}
            <SupportReference details={loadSupport} />{" "}
            {!onShowOlder ? <button type="button" onClick={onRetry}><RefreshCw size={16} /> Retry</button> : null}
          </div>
        ) : null}
        {status === "loaded" && !cases.length ? <div className="empty-state">No archived cases.</div> : null}
        {cases.length > 0 ? (
          <div className="audit-list activity-list">
            {cases.map((item) => (
              <div key={item.record.id}>
                <strong>
                  <button type="button" className="link-button" onClick={() => onOpenCase(item.record.id)}>
                    {item.record.patientIdentifier}
                  </button>
                </strong>
                <span>
                  {item.record.caseType} - {item.record.providerName} - {item.record.labName}
                </span>
                <small>Archived {formatDate(item.sync.deletedAt)}</small>
              </div>
            ))}
          </div>
        ) : null}
        {onShowOlder ? (
          <button type="button" disabled={status === "loading"} onClick={onShowOlder}>Show older</button>
        ) : null}
      </section>
    </div>
  );
}

/** Read-only view of one archived case with its history and an admin-only Unarchive action. */
export function ArchivedCaseDetailPage({
  item,
  status,
  loadSupport,
  onRetry,
  auditEvents,
  auditError,
  loadingOlder,
  onShowOlder,
  conflict,
  unarchiving,
  activeCaseId,
  onUnarchive,
  onBack,
  onOpenActiveCase
}: {
  item: CDLCaseSyncEnvelope | null;
  status: ArchivedCasesLoadStatus;
  loadSupport?: SupportDetails;
  onRetry: () => void;
  auditEvents: AuditEvent[];
  auditError: StaffFailure | null;
  loadingOlder: boolean;
  onShowOlder?: () => void;
  conflict: ConflictResponse | null;
  unarchiving: boolean;
  /** Set when the case is active on the server (for example restored by someone else). */
  activeCaseId: string | null;
  onUnarchive: (item: CDLCaseSyncEnvelope) => void;
  onBack: () => void;
  onOpenActiveCase: (id: string) => void;
}) {
  const { canArchive } = useAuth();
  if (!canArchive) return <AdminOnly />;

  const conflictPanel = conflict ? (
    <section className="conflict-panel" role="alert">
      <AlertTriangle size={20} />
      <div>
        <strong>Sync conflict</strong>
        <p>
          Server version {conflict.serverSyncVersion} no longer matches base version {conflict.clientBaseSyncVersion}. Review fields:{" "}
          {conflict.conflictingFields.map(fieldLabel).join(", ") || "record metadata"}.
        </p>
        <p>
          {conflict.serverRecord?.sync.deletedAt
            ? "The case is still archived. Review its latest history, then try Unarchive again."
            : "The case is no longer archived."}
        </p>
      </div>
    </section>
  ) : null;
  const backButton = (
    <button type="button" onClick={onBack}>
      <ArrowLeft size={18} /> Archived cases
    </button>
  );

  if (!item) {
    return (
      <div className="page-stack">
        <header className="page-header">
          <div>
            <h1>Archived case</h1>
          </div>
          <div className="status-cluster">{backButton}</div>
        </header>
        {conflictPanel}
        {status === "loading" ? <div className="empty-state">Loading archived case...</div> : null}
        {status === "failed" ? (
          <div className="activity-warning" role="alert">
            Could not load archived case.<SupportReference details={loadSupport} />{" "}
            <button type="button" onClick={onRetry}><RefreshCw size={16} /> Retry</button>
          </div>
        ) : null}
        {status === "unavailable" ? <div className="empty-state">Archived cases are unavailable on this backend.</div> : null}
        {status === "loaded" ? (
          <div className="empty-state">
            This case is not in the archive.{" "}
            {activeCaseId ? (
              <button type="button" onClick={() => onOpenActiveCase(activeCaseId)}>Open active case</button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{item.record.patientIdentifier}</h1>
          <span className="eyebrow-label">Archived - read only</span>
          <p>
            {item.record.caseType} - {item.record.providerName} - {item.record.labName} - {item.record.doctorCaseId ?? "No doctor case ID"}
          </p>
        </div>
        <div className="status-cluster">
          <StatusPill tone="neutral">Archived</StatusPill>
          {backButton}
          <button type="button" disabled={unarchiving} onClick={() => onUnarchive(item)}>
            <ArchiveRestore size={18} /> {unarchiving ? "Unarchiving..." : "Unarchive"}
          </button>
        </div>
      </header>

      {conflictPanel}

      <section className="detail-section" aria-label="Archived case overview">
        <div className="detail-grid">
          <Field label="Patient ID" value={item.record.patientIdentifier} />
          <Field label="Provider" value={item.record.providerName} />
          <Field label="Lab" value={item.record.labName} />
          <Field label="Case type" value={item.record.caseType} />
          <Field label="Status" value={statusDisplayLabel(item.record.status)} />
          <Field label="Doctor case ID" value={item.record.doctorCaseId} />
          <Field label="Case date" value={formatDate(item.record.caseDate)} />
          <Field label="Requested return" value={formatDate(clinicDayKey(item.record.requestedReturnDate))} />
        </div>
      </section>

      <section className="content-band">
        <div className="section-heading">
          <h2>Sync / Activity</h2>
          <span>{onShowOlder ? `${auditEvents.length} shown, more available` : `${auditEvents.length} events`}</span>
        </div>
        <div className="sync-status-grid">
          <Field label="Sync version" value={item.sync.syncVersion} />
          <Field label="Archived" value={formatDate(item.sync.deletedAt)} />
          <Field label="Archive status" value="Archived" />
          <Field label="Last source" value={sourceLabel(item.sync.updateSource)} />
        </div>
        {auditError ? <div className="activity-warning"><FailureMessage failure={auditError} /></div> : null}
        <CaseActivityList events={auditEvents} />
        {onShowOlder ? <button type="button" disabled={loadingOlder} onClick={onShowOlder}>Show older</button> : null}
      </section>
    </div>
  );
}
