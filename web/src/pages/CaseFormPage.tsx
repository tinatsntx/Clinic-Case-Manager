import { AlertTriangle, Save } from "lucide-react";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ClinicSessionOwnership } from "../auth/clinicSessionOwnership";
import { useAuth } from "../auth/AuthContext";
import { CaseSlipPhotoAid, EXTRACTABLE_FIELDS } from "../components/CaseSlipPhotoAid";
import { statusDisplayLabel } from "../domain/cdlCaseMetrics";
import { requestedReturnFeasibility, type CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { ApiClient } from "../api/client";
import { caseDraftKey, type CaseDraft, type CaseDraftStore } from "../offline/caseDraftStore";
import type { QueuedUpdate } from "../offline/caseOutbox";
import { CaseEditValues } from "../components/QueuedCaseEditNotice";
import type { CDLCaseRecord, CDLCaseSyncEnvelope, ConflictResponse, ExtractCasePayload, ExtractResponse, ExtractableField } from "../types";

const patientPattern = /^[A-Z0-9 .'-]+, [A-Z][0-9]{4}$/u;
const DRAFT_DEBOUNCE_MS = 350;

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

function normalizedFormRecord(record: CDLCaseRecord): CDLCaseRecord {
  return {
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
    cdlFollowUpResponseSummary: normalizeOptional(record.cdlFollowUpResponseSummary ?? ""),
    cdlPromisedReturnDate: record.cdlPromisedReturnDate ?? null,
    cdlFollowUpAfterDate: record.cdlFollowUpAfterDate ?? null
  };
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

/**
 * Map from ExtractableField raw value to CDLCaseRecord key.
 * Only includes fields that can be filled as plain strings.
 */
const EXTRACT_FIELD_TO_RECORD_KEY: Partial<Record<ExtractableField, keyof CDLCaseRecord>> = {
  patient_id: "patientIdentifier",
  doctor: "providerName",
  product: "product",
  case_type: "caseType",
  tooth: "tooth",
  shade: "shade"
};

/** Track which record keys were filled by the AI scan so they can be reverted. */
type AiFillMap = Partial<Record<keyof CDLCaseRecord, string | null>>;

export function CaseFormPage({
  existing,
  cases,
  turnaroundSettings,
  labOptions,
  labOptionsLoading = false,
  conflict,
  onSubmit,
  onCancel,
  externalUpdateAvailable = false,
  onDirtyChange,
  initialDraft,
  initialDraftBaseVersion,
  initialDraftQueuedRevision,
  initialDraftOriginalRecord,
  existingQueuedRevision = null,
  queuedEditMismatch,
  onRebaseQueuedEdit,
  onDraftChange,
  draftStore,
  canFlushDraft,
  extractAvailable = false,
  apiClient
}: {
  existing?: CDLCaseSyncEnvelope;
  cases: CDLCaseSyncEnvelope[];
  turnaroundSettings: CdlTurnaroundRuleSettings;
  /** Undefined allows the legacy free-text field. Null limits entry to the default and existing lab. */
  labOptions?: string[] | null;
  labOptionsLoading?: boolean;
  conflict: ConflictResponse | null;
  onSubmit: (payload: CDLCaseSyncEnvelope, expectedQueuedRevision?: string | null) => Promise<boolean | void>;
  onCancel: () => void;
  externalUpdateAvailable?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  initialDraft?: CDLCaseRecord;
  initialDraftBaseVersion?: number;
  initialDraftQueuedRevision?: string | null;
  initialDraftOriginalRecord?: CDLCaseRecord;
  existingQueuedRevision?: string | null;
  queuedEditMismatch?: QueuedUpdate;
  onRebaseQueuedEdit?: () => void;
  onDraftChange?: (draft: CDLCaseRecord | null, baseVersion: number, queuedRevision: string | null,
    existing?: CDLCaseSyncEnvelope, originalRecord?: CDLCaseRecord) => void;
  draftStore?: CaseDraftStore;
  canFlushDraft?: (record: CDLCaseRecord) => boolean;
  /** Set to true when the AI extract endpoint is available for this session. */
  extractAvailable?: boolean;
  /** API client used for the extract call (only needed when extractAvailable is true). */
  apiClient?: ApiClient;
}) {
  const ownsScope = useContext(ClinicSessionOwnership);
  const { session } = useAuth();
  const [baseline, setBaseline] = useState(() => ({
    record: existing?.record ?? emptyRecord(), existing, queuedRevision: existingQueuedRevision
  }));
  const baselineRecord = baseline.record;
  const [record, setRecord] = useState<CDLCaseRecord>(() => initialDraft ?? baselineRecord);
  const [restoredDraft, setRestoredDraft] = useState<Omit<CaseDraft, "record"> | undefined>(
    initialDraftBaseVersion === undefined ? undefined : {
      baseVersion: initialDraftBaseVersion, queuedRevision: initialDraftQueuedRevision, originalRecord: initialDraftOriginalRecord
    }
  );
  const baseVersion = restoredDraft?.baseVersion ?? baseline.existing?.sync.syncVersion ?? 0;
  const queuedRevision = restoredDraft ? restoredDraft.queuedRevision ?? null : baseline.queuedRevision;
  const originalRecord = restoredDraft ? restoredDraft.originalRecord : baseline.existing?.record;
  const draftKey = caseDraftKey(existing?.record.id);
  const resumeInMemory = useRef(Boolean(initialDraft));
  const [storedDraft, setStoredDraft] = useState<Awaited<ReturnType<CaseDraftStore["load"]>> | undefined>(
    initialDraft || !draftStore ? null : undefined
  );
  const draftChoiceRequired = Boolean(draftStore && storedDraft !== null);
  const pendingDraftWrite = useRef<(() => void) | null>(null);
  const lastWrittenRecord = useRef<CDLCaseRecord | null>(null);
  // Fields the operator edited since the current scan started, including
  // fields cleared back to blank; a scan result never fills them.
  const editedDuringScanRef = useRef<Set<keyof CDLCaseRecord> | null>(null);
  const dirty = useMemo(() => JSON.stringify(record) !== JSON.stringify(baselineRecord), [baselineRecord, record]);
  const returnFeasibility = useMemo(
    () => requestedReturnFeasibility(record, turnaroundSettings, cases),
    [cases, record, turnaroundSettings]
  );

  // Track which fields were AI-filled (key => value before fill, so we can revert).
  const [aiFillMap, setAiFillMap] = useState<AiFillMap>({});
  const hasAiFills = Object.keys(aiFillMap).length > 0;

  // Confidence map for AI-filled fields (record key => confidence 0-1).
  const [aiConfidenceMap, setAiConfidenceMap] = useState<Partial<Record<keyof CDLCaseRecord, number>>>({});

  useLayoutEffect(() => {
    onDraftChange?.(dirty ? record : null, baseVersion, queuedRevision, baseline.existing, originalRecord);
  }, [baseVersion, baseline.existing, dirty, onDraftChange, originalRecord, queuedRevision, record]);

  useEffect(() => {
    if (!draftStore || resumeInMemory.current) return;
    let current = true;
    void draftStore.load(draftKey).then((draft) => {
      if (current && ownsScope()) setStoredDraft(draft);
    });
    return () => { current = false; };
  }, [draftKey, draftStore, ownsScope]);

  useLayoutEffect(() => {
    pendingDraftWrite.current = null;
    if (!draftStore || storedDraft !== null) return;
    if (!dirty) {
      if (lastWrittenRecord.current) void draftStore.discard(draftKey);
      lastWrittenRecord.current = null;
      return;
    }
    if (lastWrittenRecord.current === record) return;
    const write = () => {
      pendingDraftWrite.current = null;
      if (canFlushDraft && !canFlushDraft(record)) return;
      lastWrittenRecord.current = record;
      void draftStore.save(draftKey, { record, baseVersion, originalRecord, ...(queuedRevision !== null && { queuedRevision }) });
    };
    pendingDraftWrite.current = write;
    const timer = window.setTimeout(() => pendingDraftWrite.current?.(), DRAFT_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [baseVersion, canFlushDraft, dirty, draftKey, draftStore, originalRecord, queuedRevision, record, storedDraft]);

  useLayoutEffect(() => {
    if (!draftStore) return;
    const flush = () => pendingDraftWrite.current?.();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [draftKey, draftStore]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) {
      setRestoredDraft(undefined);
      if (existing) {
        setBaseline({ record: existing.record, existing, queuedRevision: existingQueuedRevision });
        setRecord(existing.record);
      }
    }
  }, [dirty, existing, existingQueuedRevision, restoredDraft]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [photoResetKey, setPhotoResetKey] = useState(0);
  const [discardScanKey, setDiscardScanKey] = useState(0);
  const selectableLabs = labOptions === undefined ? undefined : (labOptions ?? ["CDL"]);
  const existingLab = existing ? baselineRecord.labName : undefined;
  const labAllowed = !selectableLabs || selectableLabs.includes(record.labName) || record.labName === existingLab;
  const validation = useMemo(() => {
    if (!record.providerName.trim()) return "Provider is required.";
    if (!patientPattern.test(record.patientIdentifier)) return "Patient identifier must match LAST, I####.";
    if (!record.caseType.trim()) return "Case type is required.";
    if (!labAllowed) return "Choose a lab from the list.";
    return null;
  }, [labAllowed, record]);
  const showValidation = Boolean(validation && dirty);

  function update<K extends keyof CDLCaseRecord>(key: K, value: CDLCaseRecord[K]) {
    editedDuringScanRef.current?.add(key);
    // If the user edits an AI-filled field, remove it from the AI fill map.
    setAiFillMap((prev) => {
      if (key in prev) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return prev;
    });
    setAiConfidenceMap((prev) => {
      if (key in prev) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return prev;
    });
    setRecord((current) => ({ ...current, [key]: value }));
  }

  /** Build the draft_fields payload from the current non-empty form values. */
  function buildDraftFields(): ExtractCasePayload["draft_fields"] {
    const draft: Partial<Record<ExtractableField, string>> = {};
    for (const field of EXTRACTABLE_FIELDS) {
      const recordKey = EXTRACT_FIELD_TO_RECORD_KEY[field];
      if (!recordKey) continue;
      const val = record[recordKey];
      if (typeof val === "string" && val.trim()) {
        draft[field] = val.trim();
      }
    }
    return Object.keys(draft).length > 0 ? draft : undefined;
  }

  async function handleExtract(payload: ExtractCasePayload): Promise<ExtractResponse | null> {
    if (!apiClient) return null;
    return apiClient.extractCaseFields(payload);
  }

  function handleExtracted(
    values: ExtractResponse["values"],
    confidenceByField: ExtractResponse["confidence_by_field"]
  ) {
    const editedDuringScan = editedDuringScanRef.current ?? new Set<keyof CDLCaseRecord>();
    editedDuringScanRef.current = null;
    const nextRecord = { ...record };
    const newFillMap: AiFillMap = { ...aiFillMap };
    const newConfMap: Partial<Record<keyof CDLCaseRecord, number>> = { ...aiConfidenceMap };

    for (const extractField of EXTRACTABLE_FIELDS) {
      const extracted = values[extractField];
      if (!extracted || !extracted.trim()) continue;

      const recordKey = EXTRACT_FIELD_TO_RECORD_KEY[extractField];
      if (!recordKey) continue;
      // The operator touched this field while the scan ran, even if they left it blank.
      if (editedDuringScan.has(recordKey)) continue;

      const currentVal = nextRecord[recordKey];
      const isCurrentlyEmpty =
        currentVal === null ||
        currentVal === undefined ||
        (typeof currentVal === "string" && !currentVal.trim());

      if (!isCurrentlyEmpty) {
        // Never overwrite user-typed values.
        continue;
      }

      // Store the "before" value so we can revert.
      if (!(recordKey in newFillMap)) {
        newFillMap[recordKey] = (currentVal as string | null) ?? null;
      }

      // patient_id maps to patientIdentifier which must be uppercased.
      const fillValue = extractField === "patient_id"
        ? extracted.trim().toUpperCase()
        : extracted.trim();

      (nextRecord as Record<string, unknown>)[recordKey] = fillValue;

      const conf = confidenceByField?.[extractField];
      if (conf !== undefined) {
        newConfMap[recordKey] = conf;
      }
    }

    setRecord(nextRecord);
    setAiFillMap(newFillMap);
    setAiConfidenceMap(newConfMap);
  }

  function clearScanFills() {
    // Clearing wins over a scan still in flight: its result is discarded.
    setDiscardScanKey((key) => key + 1);
    setRecord((current) => {
      const next = { ...current };
      for (const [key, beforeValue] of Object.entries(aiFillMap) as [keyof CDLCaseRecord, string | null][]) {
        (next as Record<string, unknown>)[key] = beforeValue ?? "";
      }
      return next;
    });
    setAiFillMap({});
    setAiConfidenceMap({});
  }

  async function submit() {
    if (validation || saving || draftChoiceRequired) return;
    setSaving(true);
    setSaveError(null);
    const timestamp = new Date().toISOString();
    const normalized = normalizedFormRecord(record);
    const { cdlFollowUpResponseSummary, cdlPromisedReturnDate, cdlFollowUpAfterDate } = normalized;
    const hasFollowUpHold = Boolean(cdlFollowUpResponseSummary || cdlPromisedReturnDate || cdlFollowUpAfterDate);
    const cdlFollowUpRecordedAt = hasFollowUpHold
      ? followUpFieldsChanged(baselineRecord, cdlFollowUpResponseSummary, cdlPromisedReturnDate, cdlFollowUpAfterDate)
        ? timestamp
        : record.cdlFollowUpRecordedAt ?? timestamp
      : null;
    const payload: CDLCaseSyncEnvelope = {
      contractVersion: 1,
      recordType: "cdlCaseLog",
      record: { ...normalized, cdlFollowUpRecordedAt },
      sync: {
        stableId: record.id,
        syncVersion: existing ? baseVersion : 1,
        createdAt: baseline.existing?.sync.createdAt ?? timestamp,
        updatedAt: timestamp,
        deletedAt: baseline.existing?.sync.deletedAt ?? null,
        lastSyncedAt: baseline.existing?.sync.lastSyncedAt ?? null,
        baseSyncVersion: baseVersion,
        updateSource: "web",
        sourceDeviceId: "chrome-web-app",
        updatedByUserId: session?.userId ?? null,
        conflict: null
      }
    };
    try {
      const saved = existing ? await onSubmit(payload, queuedRevision) : await onSubmit(payload);
      if (saved === false || !ownsScope()) return;
      setPhotoResetKey((k) => k + 1);
      setAiFillMap({});
      setAiConfidenceMap({});
    } catch {
      if (ownsScope()) setSaveError("Save failed. Your entries are still here. Keep this page open and retry.");
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  function applyToQueuedEdit(peer: QueuedUpdate, original: CDLCaseRecord) {
    const normalizedOriginal = normalizedFormRecord(original);
    const changedFields = Object.entries(normalizedFormRecord(record)).filter(([field, value]) =>
      field !== "id" && JSON.stringify(value) !== JSON.stringify(normalizedOriginal[field as keyof CDLCaseRecord])
    );
    const queued = peer.envelope;
    setBaseline({ record: queued.record, existing: queued, queuedRevision: peer.revision });
    setRestoredDraft(undefined);
    setRecord({ ...queued.record, ...Object.fromEntries(changedFields) });
    setDiscardScanKey((key) => key + 1);
    setAiFillMap({});
    setAiConfidenceMap({});
    onRebaseQueuedEdit?.();
  }

  /** Return true if a record key currently holds an AI-filled value. */
  function isAiFilled(key: keyof CDLCaseRecord): boolean {
    return key in aiFillMap;
  }

  /** Return the AI confidence for a record key (undefined if not AI-filled). */
  function aiConfidence(key: keyof CDLCaseRecord): number | undefined {
    return aiConfidenceMap[key];
  }

  /** Render a small "from scan" tag next to AI-filled fields. */
  function AiTag({ recordKey }: { recordKey: keyof CDLCaseRecord }) {
    if (!isAiFilled(recordKey)) return null;
    const conf = aiConfidence(recordKey);
    const lowConf = conf !== undefined && conf < 0.85;
    return (
      <span className={`ai-fill-tag${lowConf ? " ai-fill-tag-low" : ""}`} aria-label="Filled from scan">
        from scan{lowConf ? " — please review" : ""}
      </span>
    );
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{existing ? "Edit CDL Case" : "New CDL Case"}</h1>
          <p>{existing ? `Base version ${baseVersion}` : "Enter CDL case details."}</p>
        </div>
      </header>

      {draftStore && storedDraft ? (
        <section className="update-available-panel" aria-label="Saved case draft">
          <p>A saved draft is available for this case.</p>
          <button type="button" onClick={() => {
            if (storedDraft.expiresAt > Date.now()) {
              lastWrittenRecord.current = storedDraft.record;
              setRestoredDraft(storedDraft);
              setRecord(storedDraft.record);
              setDiscardScanKey((key) => key + 1);
              setAiFillMap({});
              setAiConfidenceMap({});
            }
            setStoredDraft(null);
          }}>Restore saved draft</button>
          <button type="button" onClick={() => {
            void draftStore?.discard(draftKey);
            setRestoredDraft(undefined);
            setStoredDraft(null);
          }}>Discard saved draft</button>
        </section>
      ) : null}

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

      {queuedEditMismatch ? (
        <>
          <p role="alert">Another tab saved a queued change to this case. Your entries are still here. Review the queued values below.</p>
          <CaseEditValues saved={queuedEditMismatch.envelope.record} draft={record} source="Queued edit" />
          {originalRecord?.id === record.id ? (
            <>
              <p>Your changes will replace any edits to the same fields. Review the combined form before saving.</p>
              <button type="button" onClick={() => applyToQueuedEdit(queuedEditMismatch, originalRecord)}>
                Apply my changes on top of the queued edit
              </button>
            </>
          ) : (
            <p>This draft lacks its original field values. To combine the edits, cancel, reopen the queued case and re-enter your changes.</p>
          )}
        </>
      ) : null}

      {!draftChoiceRequired && <CaseSlipPhotoAid
        resetKey={photoResetKey}
        extractAvailable={extractAvailable}
        currentDraftFields={buildDraftFields()}
        onExtracted={handleExtracted}
        onExtract={handleExtract}
        onScanStart={() => { editedDuringScanRef.current = new Set(); }}
        discardScanKey={discardScanKey}
      />}

      {hasAiFills ? (
        <div className="ai-fill-banner" role="status">
          <span>Some fields were filled from the scan.</span>
          <button type="button" className="ai-fill-clear-link" onClick={clearScanFills}>
            Clear scan fills
          </button>
        </div>
      ) : null}

      <fieldset className="form-grid" disabled={draftChoiceRequired}
        style={{ border: 0, margin: 0, minWidth: 0, padding: 0 }}>
        <label className={isAiFilled("patientIdentifier") ? "ai-filled" : undefined}>
          Patient identifier
          <AiTag recordKey="patientIdentifier" />
          <input value={record.patientIdentifier} onChange={(event) => update("patientIdentifier", event.target.value.toUpperCase())} />
        </label>
        <label className={isAiFilled("providerName") ? "ai-filled" : undefined}>
          Provider
          <AiTag recordKey="providerName" />
          <input value={record.providerName} onChange={(event) => update("providerName", event.target.value)} />
        </label>
        <label>
          Lab
          {selectableLabs ? (
            <select disabled={labOptionsLoading} value={labAllowed ? record.labName : ""}
              onChange={(event) => update("labName", event.target.value)}>
              {!labAllowed && <option value="" disabled>Choose a lab</option>}
              {selectableLabs.map((lab) => <option key={lab} value={lab}>{lab}</option>)}
              {existingLab !== undefined && !selectableLabs.includes(existingLab) &&
                <option value={existingLab}>{existingLab}</option>}
            </select>
          ) : <input value={record.labName} onChange={(event) => update("labName", event.target.value)} />}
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
        <label className={isAiFilled("caseType") ? "ai-filled" : undefined}>
          Case type
          <AiTag recordKey="caseType" />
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
        <label className={isAiFilled("product") ? "ai-filled" : undefined}>
          Product
          <AiTag recordKey="product" />
          <input value={record.product ?? ""} onChange={(event) => update("product", event.target.value)} />
        </label>
        <label className={isAiFilled("tooth") ? "ai-filled" : undefined}>
          Tooth
          <AiTag recordKey="tooth" />
          <input value={record.tooth ?? ""} onChange={(event) => update("tooth", event.target.value)} />
        </label>
        <label className={isAiFilled("shade") ? "ai-filled" : undefined}>
          Shade
          <AiTag recordKey="shade" />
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
      </fieldset>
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
      {saveError ? <div className="form-error" role="alert">{saveError}</div> : null}
      <div className="form-actions">
        <button onClick={() => {
          pendingDraftWrite.current = null;
          if (!draftChoiceRequired) void draftStore?.discard(draftKey);
          setPhotoResetKey((k) => k + 1);
          onCancel();
        }}>Cancel</button>
        <button className="primary-button" disabled={Boolean(validation) || saving || draftChoiceRequired} onClick={submit}>
          <Save size={18} /> {saving ? "Saving" : "Save"}
        </button>
      </div>
    </div>
  );
}
