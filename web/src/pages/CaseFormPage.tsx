import { AlertTriangle, Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { CaseSlipPhotoAid } from "../components/CaseSlipPhotoAid";
import { statusDisplayLabel } from "../domain/cdlCaseMetrics";
import { requestedReturnFeasibility, type CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseRecord, CDLCaseSyncEnvelope, ConflictResponse } from "../types";

const patientPattern = /^[A-Z0-9 .'-]+, [A-Z][0-9]{4}$/u;

function emptyRecord(): CDLCaseRecord {
  return {
    id: crypto.randomUUID(),
    caseDate: new Date().toISOString(),
    direction: "Outgoing",
    status: "intake",
    providerName: "",
    patientIdentifier: "",
    caseType: "",
    priority: "routine",
    labName: "CDL",
    doctorCaseId: "",
    digitalCase: null,
    deliveryMode: "",
    product: "",
    tooth: "",
    shade: "",
    shipDate: null,
    estimatedArrivalAtCdl: null,
    requestedReturnDate: null,
    nextWalkoverDate: null,
    sentToCdlAt: null,
    receivedFromCdlAt: null,
    completedAt: null,
    cdlLastStatusRequestSentAt: null,
    cdlFollowUpResponseSummary: null,
    cdlPromisedReturnDate: null,
    cdlFollowUpAfterDate: null,
    cdlFollowUpRecordedAt: null,
    needsReview: false
  };
}

function toInputDate(value: string | null): string {
  if (!value) return "";
  return value.slice(0, 16);
}

function fromInputDate(value: string): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}

function normalizeOptional(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function formatWarningDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function followUpFieldsChanged(
  baseline: CDLCaseRecord,
  cdlFollowUpResponseSummary: string | null,
  cdlPromisedReturnDate: string | null,
  cdlFollowUpAfterDate: string | null
): boolean {
  return (
    normalizeOptional(baseline.cdlFollowUpResponseSummary ?? "") !== cdlFollowUpResponseSummary ||
    baseline.cdlPromisedReturnDate !== cdlPromisedReturnDate ||
    baseline.cdlFollowUpAfterDate !== cdlFollowUpAfterDate
  );
}

export function CaseFormPage({
  existing,
  cases,
  turnaroundSettings,
  conflict,
  onSubmit,
  onCancel,
  externalUpdateAvailable = false,
  onDirtyChange
}: {
  existing?: CDLCaseSyncEnvelope;
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings: CdlTurnaroundRuleSettings;
  conflict: ConflictResponse | null;
  onSubmit: (payload: CDLCaseSyncEnvelope) => Promise<void>;
  onCancel: () => void;
  externalUpdateAvailable?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { session } = useAuth();
  const [baselineRecord, setBaselineRecord] = useState<CDLCaseRecord>(() => existing?.record ?? emptyRecord());
  const [record, setRecord] = useState<CDLCaseRecord>(() => baselineRecord);
  const dirty = useMemo(() => JSON.stringify(record) !== JSON.stringify(baselineRecord), [baselineRecord, record]);
  const returnFeasibility = useMemo(
    () => requestedReturnFeasibility(record, turnaroundSettings, cases),
    [cases, record, turnaroundSettings]
  );

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!existing || dirty) {
      return;
    }
    setBaselineRecord(existing.record);
    setRecord(existing.record);
  }, [dirty, existing]);

  const [saving, setSaving] = useState(false);
  const [photoResetKey, setPhotoResetKey] = useState(0);
  const validation = useMemo(() => {
    if (!record.providerName.trim()) return "Provider is required.";
    if (!patientPattern.test(record.patientIdentifier)) return "Patient identifier must match LAST, I####.";
    if (!record.caseType.trim()) return "Case type is required.";
    return null;
  }, [record]);
  const showValidation = Boolean(validation && dirty);

  function update<K extends keyof CDLCaseRecord>(key: K, value: CDLCaseRecord[K]) {
    setRecord((current) => ({ ...current, [key]: value }));
  }

  async function submit() {
    if (validation || saving) return;
    setSaving(true);
    const timestamp = new Date().toISOString();
    const cdlFollowUpResponseSummary = normalizeOptional(record.cdlFollowUpResponseSummary ?? "");
    const cdlPromisedReturnDate = record.cdlPromisedReturnDate ?? null;
    const cdlFollowUpAfterDate = record.cdlFollowUpAfterDate ?? null;
    const hasFollowUpHold = Boolean(cdlFollowUpResponseSummary || cdlPromisedReturnDate || cdlFollowUpAfterDate);
    const cdlFollowUpRecordedAt = hasFollowUpHold
      ? followUpFieldsChanged(baselineRecord, cdlFollowUpResponseSummary, cdlPromisedReturnDate, cdlFollowUpAfterDate)
        ? timestamp
        : record.cdlFollowUpRecordedAt ?? timestamp
      : null;
    const payload: CDLCaseSyncEnvelope = {
      contractVersion: 1,
      recordType: "cdlCaseLog",
      record: {
        ...record,
        providerName: record.providerName.trim(),
        patientIdentifier: record.patientIdentifier.trim().toUpperCase(),
        caseType: record.caseType.trim(),
        labName: record.labName.trim() || "CDL",
        doctorCaseId: normalizeOptional(record.doctorCaseId ?? ""),
        deliveryMode: normalizeOptional(record.deliveryMode ?? ""),
        product: normalizeOptional(record.product ?? ""),
        tooth: normalizeOptional(record.tooth ?? ""),
        shade: normalizeOptional(record.shade ?? ""),
        cdlFollowUpResponseSummary,
        cdlPromisedReturnDate,
        cdlFollowUpAfterDate,
        cdlFollowUpRecordedAt
      },
      sync: {
        stableId: record.id,
        syncVersion: existing?.sync.syncVersion ?? 1,
        createdAt: existing?.sync.createdAt ?? timestamp,
        updatedAt: timestamp,
        deletedAt: existing?.sync.deletedAt ?? null,
        lastSyncedAt: existing?.sync.lastSyncedAt ?? null,
        baseSyncVersion: existing?.sync.syncVersion ?? 0,
        updateSource: "web",
        sourceDeviceId: "chrome-web-app",
        updatedByUserId: session?.userId ?? null,
        conflict: null
      }
    };
    await onSubmit(payload);
    setSaving(false);
    setPhotoResetKey((k) => k + 1);
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{existing ? "Edit CDL Case" : "New CDL Case"}</h1>
          <p>{existing ? `Base version ${existing.sync.syncVersion}` : "Enter CDL case details."}</p>
        </div>
      </header>

      {externalUpdateAvailable ? (
        <section className="update-available-panel" role="status">
          <AlertTriangle size={20} />
          <div>
            <strong>New updates available</strong>
            <p>Finish or discard your changes before refreshing this form.</p>
          </div>
        </section>
      ) : null}

      {conflict ? (
        <section className="conflict-panel" role="alert">
          <AlertTriangle size={20} />
          <div>
            <strong>Sync conflict</strong>
            <p>
              Server version {conflict.serverSyncVersion} no longer matches base version {conflict.clientBaseSyncVersion}. Review fields:{" "}
              {conflict.conflictingFields.join(", ") || "record metadata"}.
            </p>
          </div>
        </section>
      ) : null}

      <CaseSlipPhotoAid resetKey={photoResetKey} />

      <section className="form-grid">
        <label>
          Patient identifier
          <input value={record.patientIdentifier} onChange={(event) => update("patientIdentifier", event.target.value.toUpperCase())} />
        </label>
        <label>
          Provider
          <input value={record.providerName} onChange={(event) => update("providerName", event.target.value)} />
        </label>
        <label>
          Lab
          <input value={record.labName} onChange={(event) => update("labName", event.target.value)} />
        </label>
        <label>
          Doctor case ID
          <input value={record.doctorCaseId ?? ""} onChange={(event) => update("doctorCaseId", event.target.value)} />
        </label>
        <label>
          Digital case
          <select
            value={record.digitalCase === null ? "" : record.digitalCase ? "true" : "false"}
            onChange={(event) =>
              update("digitalCase", event.target.value === "" ? null : event.target.value === "true")
            }
          >
            <option value="">Not set</option>
            <option value="true">Digital</option>
            <option value="false">Physical</option>
          </select>
        </label>
        <label>
          Delivery mode
          <input value={record.deliveryMode ?? ""} onChange={(event) => update("deliveryMode", event.target.value)} />
        </label>
        <label>
          Direction
          <select value={record.direction} onChange={(event) => update("direction", event.target.value as CDLCaseRecord["direction"])}>
            <option>Outgoing</option>
            <option>Incoming</option>
          </select>
        </label>
        <label>
          Status
          <select value={record.status} onChange={(event) => update("status", event.target.value as CDLCaseRecord["status"])}>
            <option value="intake">{statusDisplayLabel("intake")}</option>
            <option value="at-CDL">{statusDisplayLabel("at-CDL")}</option>
            <option value="completed">{statusDisplayLabel("completed")}</option>
            <option value="rework">{statusDisplayLabel("rework")}</option>
          </select>
        </label>
        <label>
          Case type
          <input value={record.caseType} onChange={(event) => update("caseType", event.target.value)} />
        </label>
        <label>
          Priority
          <select value={record.priority} onChange={(event) => update("priority", event.target.value as CDLCaseRecord["priority"])}>
            <option value="routine">routine</option>
            <option value="urgent">urgent</option>
            <option value="rush">rush</option>
          </select>
        </label>
        <label>
          Product
          <input value={record.product ?? ""} onChange={(event) => update("product", event.target.value)} />
        </label>
        <label>
          Tooth
          <input value={record.tooth ?? ""} onChange={(event) => update("tooth", event.target.value)} />
        </label>
        <label>
          Shade
          <input value={record.shade ?? ""} onChange={(event) => update("shade", event.target.value)} />
        </label>
        <label>
          Ship date
          <input
            type="datetime-local"
            value={toInputDate(record.shipDate)}
            onChange={(event) => update("shipDate", fromInputDate(event.target.value))}
          />
        </label>
        <label>
          Estimated arrival at CDL
          <input
            type="datetime-local"
            value={toInputDate(record.estimatedArrivalAtCdl)}
            onChange={(event) => update("estimatedArrivalAtCdl", fromInputDate(event.target.value))}
          />
        </label>
        <label>
          Requested return
          <input
            type="datetime-local"
            value={toInputDate(record.requestedReturnDate)}
            onChange={(event) => update("requestedReturnDate", fromInputDate(event.target.value))}
          />
        </label>
        <label>
          Next walkover
          <input
            type="datetime-local"
            value={toInputDate(record.nextWalkoverDate)}
            onChange={(event) => update("nextWalkoverDate", fromInputDate(event.target.value))}
          />
        </label>
        <label>
          Sent to CDL
          <input
            type="datetime-local"
            value={toInputDate(record.sentToCdlAt)}
            onChange={(event) => update("sentToCdlAt", fromInputDate(event.target.value))}
          />
        </label>
        <label>
          Received from CDL
          <input
            type="datetime-local"
            value={toInputDate(record.receivedFromCdlAt)}
            onChange={(event) => update("receivedFromCdlAt", fromInputDate(event.target.value))}
          />
        </label>
        <label>
          Completed
          <input
            type="datetime-local"
            value={toInputDate(record.completedAt)}
            onChange={(event) => update("completedAt", fromInputDate(event.target.value))}
          />
        </label>
        <label>
          Last CDL status request
          <input
            type="datetime-local"
            value={toInputDate(record.cdlLastStatusRequestSentAt)}
            onChange={(event) => update("cdlLastStatusRequestSentAt", fromInputDate(event.target.value))}
          />
        </label>
        <label className="form-span-2">
          CDL response summary
          <textarea
            rows={3}
            value={record.cdlFollowUpResponseSummary ?? ""}
            onChange={(event) => update("cdlFollowUpResponseSummary", event.target.value)}
          />
        </label>
        <label>
          CDL promised return
          <input
            type="datetime-local"
            value={toInputDate(record.cdlPromisedReturnDate)}
            onChange={(event) => update("cdlPromisedReturnDate", fromInputDate(event.target.value))}
          />
        </label>
        <label>
          Recheck after
          <input
            type="datetime-local"
            value={toInputDate(record.cdlFollowUpAfterDate)}
            onChange={(event) => update("cdlFollowUpAfterDate", fromInputDate(event.target.value))}
          />
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={record.needsReview} onChange={(event) => update("needsReview", event.target.checked)} />
          Needs review
        </label>
      </section>
      {returnFeasibility && !returnFeasibility.feasible ? (
        <div className="form-warning">
          <strong>Requested return is earlier than the CDL timing rule.</strong>
          <span>
            {returnFeasibility.caseType} needs at least {returnFeasibility.effectiveWorkdays} workdays from the sent date or case date; earliest expected
            return is {formatWarningDate(returnFeasibility.earliestFeasibleDate)}.
          </span>
          {returnFeasibility.averageWorkdays !== null ? (
            <span>
              Completed {returnFeasibility.caseType} cases average {returnFeasibility.averageWorkdays.toFixed(1)} workdays.
            </span>
          ) : null}
        </div>
      ) : null}
      {showValidation ? <div className="form-error">{validation}</div> : null}
      <div className="form-actions">
        <button onClick={() => { setPhotoResetKey((k) => k + 1); onCancel(); }}>Cancel</button>
        <button className="primary-button" disabled={Boolean(validation) || saving} onClick={submit}>
          <Save size={18} /> {saving ? "Saving" : "Save"}
        </button>
      </div>
    </div>
  );
}
