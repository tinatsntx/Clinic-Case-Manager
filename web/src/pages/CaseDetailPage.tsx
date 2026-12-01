import { AlertCircle, Archive, CalendarClock, CheckCircle2, ClipboardList, Edit3, Fingerprint, PackageCheck, Printer, RotateCcw, Truck, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";
import { CaseActivityList } from "../components/CaseActivityList";
import { StatusPill } from "../components/StatusPill";
import { sourceLabel } from "../domain/caseActivityLabels";
import {
  hasCdlQualityIssues,
  isAtCdlCase,
  isCdlFollowUpOnHold,
  nextCdlFollowUpEligibleDate,
  statusDisplayLabel
} from "../domain/cdlCaseMetrics";
import { isResolvedOverdueCase, type CurrentOverdueResolution } from "../domain/cdlOverdueSource";
import { requestedReturnFeasibility, type CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { AuditEvent, CaseProofPacketReadiness, CDLCaseSyncEnvelope } from "../types";
import type { QueuedUpdateStatus } from "../offline/caseOutbox";
import { CLINIC_TIME_ZONE, clinicDayKey } from "../domain/clinicTime";
import { formatDisplayDate } from "../utils/dateFormat";
import { FailureMessage, type StaffFailure } from "../components/SupportReference";

function formatDate(value: string | null): string {
  return formatDisplayDate(value, {
    dateOnly: { dateStyle: "medium" },
    dateTime: { dateStyle: "medium", timeStyle: "short" }
  });
}

const calculatedDayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: CLINIC_TIME_ZONE });

function compactDate(value: string | null): string {
  return formatDisplayDate(value, {
    dateOnly: { month: "short", day: "numeric" },
    dateTime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
  });
}

function Field({ label, value }: { label: string; value: string | number | boolean | null }) {
  return (
    <div className="detail-field">
      <span>{label}</span>
      <strong>{value === null ? "Not set" : String(value)}</strong>
    </div>
  );
}

function LongField({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="detail-field detail-field--wide">
      <span>{label}</span>
      <strong>{value === null ? "Not set" : value}</strong>
    </div>
  );
}

function HeroStat({
  label,
  value,
  note,
  icon,
  tone = "default"
}: {
  label: string;
  value: string | number;
  note: string;
  icon: ReactNode;
  tone?: "default" | "good" | "warn" | "danger";
}) {
  return (
    <div className={`case-hero-card case-hero-card--${tone}`}>
      <div className="case-hero-label">
        {icon}
        <span>{label}</span>
      </div>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}

function DetailHeading({ title, icon, meta }: { title: string; icon: ReactNode; meta?: string }) {
  return (
    <div className="section-heading detail-heading">
      <h2>
        {icon}
        {title}
      </h2>
      {meta ? <span>{meta}</span> : null}
    </div>
  );
}

function TimelineStep({
  label,
  value,
  state
}: {
  label: string;
  value: string | null;
  state: "done" | "current" | "missing";
}) {
  return (
    <div className={`timeline-step timeline-step--${state}`}>
      <span className="timeline-step-marker" aria-hidden="true" />
      <span>{label}</span>
      <strong>{compactDate(value)}</strong>
    </div>
  );
}

function PacketReadinessPanel({
  readiness,
  onEdit
}: {
  readiness: CaseProofPacketReadiness;
  onEdit: () => void;
}) {
  const unverifiedCount = readiness.counts.unverified;
  const headline =
    readiness.status === "complete"
      ? "Packet complete"
      : readiness.status === "unsupported"
        ? "Choose a supported restoration type"
        : readiness.status === "needs_confirmation"
          ? `${unverifiedCount} ${unverifiedCount === 1 ? "item" : "items"} to confirm outside the app`
          : `${readiness.counts.missing} required ${readiness.counts.missing === 1 ? "item" : "items"} missing`;
  const tone =
    readiness.status === "complete"
      ? "good"
      : readiness.status === "incomplete"
        ? "warn"
        : "neutral";
  const pillLabel =
    readiness.status === "complete"
      ? "Complete"
      : readiness.status === "unsupported"
        ? "Needs template"
        : readiness.status === "needs_confirmation"
          ? "Confirm items"
          : "Incomplete";
  const summaryDetail =
    readiness.status === "complete"
      ? "All required items recorded in Clinic Case Manager are ready for staff review."
      : readiness.status === "unsupported"
        ? "Update the case type to Single Crown, Bridge, or Implant Crown to use the checklist."
        : readiness.status === "needs_confirmation"
          ? "Everything this app tracks is filled in. Confirm the items below with your usual process before handoff."
          : "Review the missing items before using the clinic's normal lab handoff.";

  return (
    <section
      className="detail-section caseproof-packet-readiness"
      aria-label="CaseProof packet readiness"
      data-print-section="caseproof-cover-sheet"
    >
      <div className="section-heading detail-heading">
        <h2><CheckCircle2 size={18} /> Packet Readiness</h2>
        <StatusPill tone={tone}>{pillLabel}</StatusPill>
      </div>
      <div className="caseproof-readiness-summary">
        <div>
          <span>{readiness.templateLabel}</span>
          <strong>{headline}</strong>
          <p>{summaryDetail}</p>
        </div>
        <div className="caseproof-readiness-actions">
          {readiness.status === "incomplete" || readiness.status === "unsupported" ? <button type="button" onClick={onEdit}><Edit3 size={17} /> Edit case</button> : null}
          <button type="button" onClick={() => window.print()}><Printer size={17} /> Print cover sheet</button>
        </div>
      </div>
      {readiness.items.length ? (
        <div className="caseproof-readiness-checklist" role="list" aria-label="Packet requirements">
          {readiness.items.map((item) => (
            <div
              key={item.key}
              role="listitem"
              className={`caseproof-readiness-item caseproof-readiness-item--${item.status}`}
            >
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>
                <strong>{item.label}</strong>
                <small>{item.importance === "required" ? "Required" : item.importance === "recommended" ? "Recommended" : "When applicable"}</small>
              </span>
              <StatusPill tone={item.status === "present" ? "good" : item.blocking ? "warn" : "neutral"}>
                {item.status === "present"
                  ? "Present"
                  : item.status === "not_applicable"
                    ? "Not needed"
                    : item.status === "unverified"
                      ? "Not tracked"
                      : "Missing"}
              </StatusPill>
            </div>
          ))}
        </div>
      ) : null}
      {unverifiedCount > 0 ? (
        <small className="caseproof-readiness-untracked">
          "Not tracked" items are not stored in Clinic Case Manager, so it cannot check them.
          Confirm them the way the clinic does today.
        </small>
      ) : null}
      <small className="caseproof-readiness-boundary">
        Checklist metadata only. This does not send, approve, upload, or release the case.
      </small>
    </section>
  );
}

export function CaseDetailPage({
  item,
  cases,
  turnaroundSettings,
  currentOverdue,
  auditEvents,
  auditError,
  loadingOlder,
  onShowOlder,
  packetReadiness,
  queuedEdit,
  onEdit,
  onArchive,
  onReceive
}: {
  item: CDLCaseSyncEnvelope;
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings: CdlTurnaroundRuleSettings;
  currentOverdue: CurrentOverdueResolution;
  auditEvents: AuditEvent[];
  auditError?: StaffFailure | null;
  loadingOlder?: boolean;
  onShowOlder?: () => void;
  packetReadiness?: CaseProofPacketReadiness | null;
  queuedEdit?: QueuedUpdateStatus;
  onEdit: () => void;
  onArchive: () => void;
  onReceive: (status: "completed" | "rework") => void;
}) {
  const { canEdit, canArchive } = useAuth();
  const canReceive = !queuedEdit && canEdit && isAtCdlCase(item) && item.record.receivedFromCdlAt === null;
  const qualityIssue = hasCdlQualityIssues(item);
  const returnFeasibility = requestedReturnFeasibility(item.record, turnaroundSettings, cases);
  const overdueByRule = isResolvedOverdueCase(item, currentOverdue);
  const dueTone = item.record.status === "completed" ? "good" : overdueByRule ? "danger" : returnFeasibility && !returnFeasibility.feasible ? "warn" : "default";
  const followUpEligibleDate = nextCdlFollowUpEligibleDate(item);
  const followUpOnHold = isCdlFollowUpOnHold(item);
  const followUpStatus = followUpEligibleDate
    ? followUpOnHold
      ? {
          value: "Follow-up hold",
          note: `Recheck CDL on ${calculatedDayFormat.format(followUpEligibleDate)}`,
          tone: "warn" as const
        }
      : {
          value: "Ready to recheck",
          note: `Follow-up reopened ${calculatedDayFormat.format(followUpEligibleDate)}`,
          tone: "danger" as const
        }
    : null;
  const nextAction = canReceive
    ? {
        value: "Receive from CDL",
        note: "Close the case or send it back for rework",
        icon: <PackageCheck size={18} />,
        tone: "warn" as const
      }
      : qualityIssue
        ? {
            value: "Review case",
            note: "Check identity, dates, or required fields before closing",
            icon: <AlertCircle size={18} />,
            tone: "danger" as const
          }
      : overdueByRule && followUpOnHold && followUpStatus
        ? {
            value: followUpStatus.value,
            note: followUpStatus.note,
            icon: <CalendarClock size={18} />,
            tone: followUpStatus.tone
          }
      : overdueByRule
        ? {
            value: "Escalate late case",
            note: followUpStatus
              ? followUpStatus.note
              : currentOverdue.mode === "iphone_exact"
                ? "Included in the latest iPhone overdue case list"
                : "Adaptive web turnaround estimate is past due",
            icon: <CalendarClock size={18} />,
            tone: "danger" as const
          }
        : {
            value: "Monitor",
            note: "No immediate action flagged",
            icon: <CheckCircle2 size={18} />,
            tone: "good" as const
          };
  const timelineSteps: Array<{ label: string; value: string | null; state: "done" | "current" | "missing" }> = [
    { label: "Ship date", value: clinicDayKey(item.record.shipDate), state: item.record.shipDate ? "done" : "missing" },
    { label: "Estimated arrival at CDL", value: clinicDayKey(item.record.estimatedArrivalAtCdl), state: item.record.estimatedArrivalAtCdl ? "done" : "missing" },
    {
      label: "Sent to CDL",
      value: item.record.sentToCdlAt,
      state: item.record.sentToCdlAt ? (item.record.receivedFromCdlAt ? "done" : "current") : "missing"
    },
    {
      label: "Requested return",
      value: clinicDayKey(item.record.requestedReturnDate),
      state: item.record.receivedFromCdlAt ? "done" : item.record.requestedReturnDate ? "current" : "missing"
    },
    {
      label: "Received from CDL",
      value: item.record.receivedFromCdlAt,
      state: item.record.receivedFromCdlAt ? (item.record.completedAt ? "done" : "current") : "missing"
    },
    { label: "Completed", value: item.record.completedAt, state: item.record.completedAt ? "done" : "missing" }
  ];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{item.record.patientIdentifier}</h1>
          <span className="eyebrow-label">
            {statusDisplayLabel(item.record.status)} - {item.record.priority}
          </span>
          <p>
            {item.record.caseType} - {item.record.providerName} - {item.record.labName} - {item.record.doctorCaseId ?? "No doctor case ID"}
          </p>
        </div>
        <div className="status-cluster">
          <StatusPill tone={item.record.status === "completed" ? "good" : qualityIssue ? "danger" : "neutral"}>
            {statusDisplayLabel(item.record.status)}
          </StatusPill>
          {canEdit && !queuedEdit ? (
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
          {canArchive && !queuedEdit ? (
            <button className="danger-button" onClick={onArchive}>
              <Archive size={18} /> Archive
            </button>
          ) : null}
        </div>
      </header>

      <section className="case-hero-grid" aria-label="Case snapshot">
        <HeroStat
          label="Next action"
          value={nextAction.value}
          note={nextAction.note}
          icon={nextAction.icon}
          tone={nextAction.tone}
        />
        <HeroStat
          label="Requested return"
          value={formatDate(clinicDayKey(item.record.requestedReturnDate))}
          note={
            overdueByRule
              ? currentOverdue.mode === "iphone_exact"
                ? "Overdue in the latest iPhone case list"
                : "Overdue by adaptive web estimate"
              : returnFeasibility && !returnFeasibility.feasible
                ? `Earliest expected ${calculatedDayFormat.format(returnFeasibility.earliestFeasibleDate)}`
                : "Target delivery date"
          }
          icon={<CalendarClock size={18} />}
          tone={dueTone}
        />
        <HeroStat
          label="Web sync"
          value={`v${item.sync.syncVersion}`}
          note={`Last source: ${sourceLabel(item.sync.updateSource)}`}
          icon={<Fingerprint size={18} />}
        />
      </section>

      <section className="detail-section" aria-label="Case overview">
        <DetailHeading title="Case Overview" icon={<UserRound size={18} />} meta={item.record.direction} />
        <div className="detail-grid">
          <Field label="Patient ID" value={item.record.patientIdentifier} />
          <Field label="Provider" value={item.record.providerName} />
          <Field label="Lab" value={item.record.labName} />
          <Field label="Doctor case ID" value={item.record.doctorCaseId} />
          <Field label="Digital case" value={item.record.digitalCase === null ? null : item.record.digitalCase ? "Digital" : "Physical"} />
          <Field label="Delivery mode" value={item.record.deliveryMode} />
          <Field label="Direction" value={item.record.direction} />
          <Field label="Case date" value={formatDate(item.record.caseDate)} />
        </div>
      </section>

      <section className="detail-section" aria-label="Work order">
        <DetailHeading title="Work Order" icon={<ClipboardList size={18} />} meta={item.record.priority} />
        <div className="detail-grid">
          <Field label="Case type" value={item.record.caseType} />
          <Field label="Priority" value={item.record.priority} />
          <Field label="Product" value={item.record.product} />
          <Field label="Tooth" value={item.record.tooth} />
          <Field label="Shade" value={item.record.shade} />
          <Field label="Needs review" value={item.record.needsReview ? "Yes" : "No"} />
          <Field label="Quality review" value={qualityIssue ? "Needs review" : "Clear"} />
        </div>
      </section>

      {packetReadiness ? <PacketReadinessPanel readiness={packetReadiness} onEdit={onEdit} /> : null}

      <section className="detail-section" aria-label="Case dates">
        <DetailHeading title="CDL Timeline" icon={<Truck size={18} />} meta={statusDisplayLabel(item.record.status)} />
        <div className="case-timeline" aria-label="CDL milestones">
          {timelineSteps.map((step) => (
            <TimelineStep key={step.label} label={step.label} value={step.value} state={step.state} />
          ))}
        </div>
        <div className="timeline-band">
          <Field label="Next walkover" value={formatDate(clinicDayKey(item.record.nextWalkoverDate))} />
          <Field label="Created" value={formatDate(item.sync.createdAt)} />
          <Field label="Updated" value={formatDate(item.sync.updatedAt)} />
        </div>
      </section>

      <section className="detail-section" aria-label="CDL follow-up">
        <DetailHeading
          title="CDL Follow-Up"
          icon={<CalendarClock size={18} />}
          meta={followUpStatus ? followUpStatus.value : "No active hold"}
        />
        <div className="detail-grid">
          <Field label="Hold status" value={followUpStatus ? followUpStatus.note : "No hold recorded"} />
          <Field label="Last request sent" value={formatDate(item.record.cdlLastStatusRequestSentAt)} />
          <Field label="Promised return" value={formatDate(item.record.cdlPromisedReturnDate)} />
          <Field label="Recheck after" value={formatDate(item.record.cdlFollowUpAfterDate)} />
          <Field label="Response recorded" value={formatDate(item.record.cdlFollowUpRecordedAt)} />
          <LongField label="Prior CDL response" value={item.record.cdlFollowUpResponseSummary} />
        </div>
      </section>

      <section className="content-band">
        <div className="section-heading">
          <h2>Sync / Activity</h2>
          <span>{onShowOlder ? `${auditEvents.length} shown, more available` : `${auditEvents.length} events`}</span>
        </div>
        <div className="sync-status-grid">
          <Field label="Sync version" value={item.sync.syncVersion} />
          <Field label="Last updated" value={formatDate(item.sync.updatedAt)} />
          <Field label="Archive status" value={item.sync.deletedAt ? "Archived" : "Active"} />
          <Field label="Last source" value={sourceLabel(item.sync.updateSource)} />
          <Field label="Conflict review" value={item.sync.conflict ? "Needs review" : "No"} />
        </div>
        {auditError ? <div className="activity-warning"><FailureMessage failure={auditError} /></div> : null}
        <CaseActivityList events={auditEvents} />
        {onShowOlder ? <button type="button" disabled={loadingOlder} onClick={onShowOlder}>Show older</button> : null}
      </section>
    </div>
  );
}
