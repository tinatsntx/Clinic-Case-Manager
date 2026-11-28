import { AlertTriangle, ArrowLeft, RefreshCw, Save, Search, Trash2, UserPlus, Users } from "lucide-react";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { ClinicSessionOwnership } from "../auth/clinicSessionOwnership";
import { ApiError, deviceWriteConflict, type ApiClient, type DeviceWriteConflict } from "../api/client";
import { RecordConflictActions } from "../components/RecordConflictActions";
import { statusDisplayLabel } from "../domain/cdlCaseMetrics";
import type { CDLCaseSyncEnvelope, PatientEnvelope, PatientRecord, TaskItemEnvelope } from "../types";
import { FailureMessage, staffFailure, SupportReference, type SupportDetails, type StaffFailure } from "../components/SupportReference";

const patientLast4Pattern = /^[0-9]{4}$/u;

type RiskFilter = "all" | "low" | "medium" | "high";
export type PatientListLoadStatus = "idle" | "ready" | "empty" | "disabled" | "error";

function buildPatientEnvelope(
  record: PatientRecord,
  existing: PatientEnvelope | null,
  userId: string | null
): PatientEnvelope {
  const now = new Date().toISOString();
  return {
    contractVersion: 1,
    recordType: "patient",
    record: {
      ...record,
      updatedAt: now
    },
    sync: {
      stableId: record.id,
      syncVersion: existing?.sync.syncVersion ?? 1,
      createdAt: existing?.sync.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
      baseSyncVersion: existing?.sync.syncVersion ?? null,
      updateSource: "web"
    }
  };
}

function isConflict409(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409;
}

function CaseFallbackUnavailableHint({
  caseFallbackCandidateCount
}: {
  caseFallbackCandidateCount: number;
}) {
  if (caseFallbackCandidateCount > 0) {
    return null;
  }

  return (
    <>
      {" "}
      No active synced CDL cases with patient identifiers were available to derive temporary patient rows.
    </>
  );
}

function NotEnabledHint({
  dashboardPatientCount,
  caseFallbackCandidateCount
}: {
  dashboardPatientCount: number | null;
  caseFallbackCandidateCount: number;
}) {
  return (
    <div className="empty-state">
      Patient sync is not enabled on this backend. Enable <code>PATIENT_SYNC_ENABLED</code> after owner approval.
      {dashboardPatientCount && dashboardPatientCount > 0 ? (
        <>
          {" "}
          The dashboard snapshot reports {dashboardPatientCount} patient records, but this page needs the patient list
          endpoint to return rows before it can show them.
          <CaseFallbackUnavailableHint caseFallbackCandidateCount={caseFallbackCandidateCount} />
        </>
      ) : null}
    </div>
  );
}

function EndpointErrorHint({
  dashboardPatientCount,
  caseFallbackCandidateCount
}: {
  dashboardPatientCount: number | null;
  caseFallbackCandidateCount: number;
}) {
  return (
    <div className="empty-state">
      Patient records could not be loaded from the backend. Try Refresh, then check the patient sync endpoint if this
      stays blank.
      {dashboardPatientCount && dashboardPatientCount > 0 ? (
        <>
          {" "}
          The dashboard snapshot reports {dashboardPatientCount} patient records, so compare Patient source status:
          this is a patient-list load issue, not proof that no patients exist.
          <CaseFallbackUnavailableHint caseFallbackCandidateCount={caseFallbackCandidateCount} />
        </>
      ) : null}
    </div>
  );
}

function EmptyPatientListHint({
  dashboardPatientCount,
  caseFallbackCandidateCount,
  patientEndpointActiveCount,
  patientEndpointArchivedCount,
  patientEndpointTotalCount
}: {
  dashboardPatientCount: number | null;
  caseFallbackCandidateCount: number;
  patientEndpointActiveCount: number | null;
  patientEndpointArchivedCount: number | null;
  patientEndpointTotalCount: number | null;
}) {
  if (dashboardPatientCount && dashboardPatientCount > 0) {
    const hasArchivedOnlyEndpoint =
      patientEndpointActiveCount === 0 &&
      patientEndpointArchivedCount !== null &&
      patientEndpointArchivedCount > 0 &&
      patientEndpointTotalCount !== null &&
      patientEndpointTotalCount > 0;

    return (
      <div className="empty-state">
        Dashboard snapshot reports {dashboardPatientCount} patient records, but this view has no active patient rows to
        render.{" "}
        {hasArchivedOnlyEndpoint ? (
          <>
            Endpoint evidence shows {patientEndpointTotalCount} total patient rows, but {patientEndpointArchivedCount}{" "}
            are archived and 0 are active.{" "}
          </>
        ) : (
          <>The patient list endpoint returned no active patient rows. </>
        )}
        The dashboard count is snapshot-only; visible rows can come only from active patient endpoint rows or active CDL
        cases with usable patient identifiers. Check <code>PATIENT_SYNC_ENABLED</code>, Endpoint Rows, Case Fallback, Web
        Build, and last refresh in Patient source status before changing patient data flow.
        <CaseFallbackUnavailableHint caseFallbackCandidateCount={caseFallbackCandidateCount} />
      </div>
    );
  }

  return (
    <div className="empty-state">
      No patient rows are visible yet. Patient source status shows Endpoint Rows, Case Fallback, Web Build, and last
      refresh evidence before assuming records are missing.
    </div>
  );
}

function PatientListMismatchNotice({
  dashboardPatientCount,
  caseFallbackCandidateCount,
  patientListStatus,
  patientEndpointActiveCount,
  patientEndpointArchivedCount,
  patientEndpointTotalCount,
  lastRefreshedAt,
  webBuildLabel
}: {
  dashboardPatientCount: number;
  caseFallbackCandidateCount: number;
  patientListStatus: PatientListLoadStatus;
  patientEndpointActiveCount: number | null;
  patientEndpointArchivedCount: number | null;
  patientEndpointTotalCount: number | null;
  lastRefreshedAt: string | null;
  webBuildLabel: string;
}) {
  return (
    <div className="conflict-panel" role="status">
      <AlertTriangle size={18} />
      <span>
        <strong>Patient list mismatch:</strong> Dashboard reports {dashboardPatientCount} patient records, but this view
        has 0 visible rows. The dashboard count is snapshot-only; the current Patients data sources need active endpoint
        rows or active CDL identifiers before rows can render. Endpoint: {patientListStatusLabel(patientListStatus)};
        endpoint rows:{" "}
        {patientEndpointMismatchSummary(
          patientEndpointActiveCount,
          patientEndpointArchivedCount,
          patientEndpointTotalCount
        )}
        {"; "}
        case fallback candidates: {caseFallbackCandidateCount}; web build: {webBuildLabel}; last refresh:{" "}
        {compactDateTime(lastRefreshedAt)}.
      </span>
    </div>
  );
}

function riskTone(level: string): string {
  if (level === "high") return "danger";
  if (level === "medium") return "warn";
  return "neutral";
}

function normalizePatientLinkKey(value: string): string {
  return value.trim().toUpperCase();
}

function compactDate(value: string | null): string {
  if (!value) return "-";
  return new Date(value).toLocaleDateString();
}

function compactDateTime(value: string | null): string {
  if (!value) return "Not refreshed yet";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function patientListStatusLabel(status: PatientListLoadStatus): string {
  const labels: Record<PatientListLoadStatus, string> = {
    idle: "Waiting",
    ready: "Rows loaded",
    empty: "No rows",
    disabled: "Unavailable",
    error: "Load error"
  };
  return labels[status];
}

function patientEndpointRowSummary(active: number | null, archived: number | null, total: number | null): string {
  if (active === null || archived === null || total === null) {
    return "Endpoint rows unavailable";
  }
  return `${active} active; ${archived} archived`;
}

function patientEndpointMismatchSummary(active: number | null, archived: number | null, total: number | null): string {
  if (active === null || archived === null || total === null) {
    return "unavailable";
  }
  return `${active} active / ${archived} archived / ${total} total`;
}

function patientMatchesSelection(patient: PatientEnvelope, selectedPatientId: string): boolean {
  return patient.record.id === selectedPatientId || patient.sync.stableId === selectedPatientId;
}

function patientSourceNextCheck({
  loading,
  caseDerived,
  patientListStatus,
  dashboardPatientCount,
  caseFallbackCandidateCount,
  activePatientCount,
  archivedPatientCount,
  visiblePatientCount,
  hasActiveFilters
}: {
  loading: boolean;
  caseDerived: boolean;
  patientListStatus: PatientListLoadStatus;
  dashboardPatientCount: number | null;
  caseFallbackCandidateCount: number;
  activePatientCount: number | null;
  archivedPatientCount: number | null;
  visiblePatientCount: number;
  hasActiveFilters: boolean;
}): { label: string; detail: string } {
  if (loading) {
    return { label: "Refreshing", detail: "Waiting for patient endpoint" };
  }
  if (caseDerived && visiblePatientCount > 0) {
    return { label: "Case fallback active", detail: "Rows came from active CDL identifiers" };
  }
  if (visiblePatientCount > 0) {
    return { label: "Rows visible", detail: "Patient list is rendering" };
  }
  if (hasActiveFilters) {
    return { label: "Clear filters", detail: "Search or risk filter hides rows" };
  }
  if (patientListStatus === "error") {
    return { label: "Retry refresh", detail: "Patient endpoint load failed" };
  }
  if (patientListStatus === "disabled") {
    return { label: "Enable patient sync", detail: "Patient endpoint unavailable" };
  }
  if (activePatientCount === 0 && archivedPatientCount !== null && archivedPatientCount > 0) {
    return { label: "Archived only", detail: "Endpoint has no active patient rows" };
  }
  if (patientListStatus === "empty" && dashboardPatientCount !== null && dashboardPatientCount > 0) {
    return {
      label: "Endpoint has no rows",
      detail:
        caseFallbackCandidateCount > 0
          ? "Check active CDL identifier fallback"
          : "No patient endpoint rows or CDL identifiers"
    };
  }
  if (patientListStatus === "idle") {
    return { label: "Waiting", detail: "Patient endpoint has not reported yet" };
  }
  return { label: "No active rows", detail: "No patient rows render for this view" };
}

function uniqueLinkedCaseCount(patients: PatientEnvelope[] | null, cases: CDLCaseSyncEnvelope[]): number {
  if (!patients) return 0;
  const patientKeys = new Set(
    patients
      .filter((item) => !item.sync.deletedAt)
      .map((item) => normalizePatientLinkKey(item.record.displayKey))
      .filter(Boolean)
  );
  return cases.filter(
    (item) => !item.sync.deletedAt && patientKeys.has(normalizePatientLinkKey(item.record.patientIdentifier))
  ).length;
}

export function PatientsPage({
  patients,
  taskItems,
  cases,
  canEdit,
  canArchive,
  apiClient,
  userId,
  onRefreshPatients,
  onOpenCase,
  selectedPatientId = null,
  onSelectPatient,
  loading = false,
  dashboardPatientCount = null,
  caseDerived = false,
  patientListStatus = "idle",
  patientListSupport,
  lastRefreshedAt = null,
  webBuildLabel = "local build"
}: {
  patients: PatientEnvelope[] | null;
  taskItems: TaskItemEnvelope[] | null;
  cases: CDLCaseSyncEnvelope[];
  canEdit: boolean;
  canArchive: boolean;
  apiClient: ApiClient;
  userId: string | null;
  onRefreshPatients: () => Promise<void>;
  onOpenCase: (id: string) => void;
  selectedPatientId?: string | null;
  onSelectPatient?: (id: string | null) => void;
  loading?: boolean;
  dashboardPatientCount?: number | null;
  caseDerived?: boolean;
  patientListStatus?: PatientListLoadStatus;
  patientListSupport?: SupportDetails;
  lastRefreshedAt?: string | null;
  webBuildLabel?: string;
}) {
  const ownsScope = useContext(ClinicSessionOwnership);
  const [query, setQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");
  const [localSelected, setLocalSelected] = useState<PatientEnvelope | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editBase, setEditBase] = useState<PatientEnvelope | null>(null);
  const showEdit = editBase !== null;
  const displayKeyInput = useRef<HTMLInputElement>(null);
  const [editConflict, setEditConflict] = useState<DeviceWriteConflict | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PatientEnvelope | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<StaffFailure | null>(null);
  const [detailFocusRequest, setDetailFocusRequest] = useState(0);
  const detailPanelRef = useRef<HTMLElement | null>(null);
  const patientRowRefs = useRef(new Map<string, HTMLTableRowElement>());

  // Create / edit form state
  const [formDisplayKey, setFormDisplayKey] = useState("");
  const [formLast4, setFormLast4] = useState("");
  const last4ErrorId = useId();
  const validLast4 = patientLast4Pattern.test(formLast4);
  const [formRiskLevel, setFormRiskLevel] = useState("low");
  const canManagePatientRows = canEdit && !caseDerived;
  const canArchivePatientRows = canArchive && !caseDerived;

  const lowerQuery = query.trim().toLowerCase();
  const caseFallbackCandidateCount = cases.filter(
    (item) => !item.sync.deletedAt && item.record.patientIdentifier.trim()
  ).length;
  const visiblePatients = patients
    ? patients
        .filter((p) => !p.sync.deletedAt)
        .filter((p) => riskFilter === "all" || p.record.riskLevel === riskFilter)
        .filter((p) => {
          if (!lowerQuery) return true;
          return (
            p.record.displayKey.toLowerCase().includes(lowerQuery) ||
            p.record.last4.includes(lowerQuery)
          );
        })
    : null;
  const routedSelected =
    patients && selectedPatientId
      ? patients.find((p) => !p.sync.deletedAt && patientMatchesSelection(p, selectedPatientId)) ?? null
      : null;
  const locallySelected =
    localSelected && selectedPatientId && patientMatchesSelection(localSelected, selectedPatientId) && !localSelected.sync.deletedAt
      ? localSelected
      : null;
  const selected = selectedPatientId
    ? routedSelected ?? locallySelected
    : localSelected;

  function taskCountFor(patientId: string): number {
    if (!taskItems) return 0;
    return taskItems.filter((t) => t.record.patientId === patientId && !t.sync.deletedAt).length;
  }

  function linkedTasksFor(patientId: string): TaskItemEnvelope[] {
    if (!taskItems) return [];
    return taskItems.filter((t) => t.record.patientId === patientId && !t.sync.deletedAt);
  }

  function linkedCasesFor(displayKey: string): CDLCaseSyncEnvelope[] {
    const patientKey = normalizePatientLinkKey(displayKey);
    if (!patientKey) return [];
    return cases
      .filter((item) => !item.sync.deletedAt)
      .filter((item) => normalizePatientLinkKey(item.record.patientIdentifier) === patientKey)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt));
  }

  function caseCountFor(displayKey: string): number {
    return linkedCasesFor(displayKey).length;
  }

  function clearSelectedPatient() {
    setLocalSelected(null);
    onSelectPatient?.(null);
  }

  function returnToPatientList() {
    const selectedPatientId = selected?.record.id ?? null;
    clearSelectedPatient();
    if (selectedPatientId) {
      requestAnimationFrame(() => patientRowRefs.current.get(selectedPatientId)?.focus());
    }
  }

  function openCreate() {
    setFormDisplayKey("");
    setFormLast4("");
    setFormRiskLevel("low");
    setConflictMsg(null);
    setErrorMsg(null);
    setShowCreate(true);
    setEditBase(null);
    setEditConflict(null);
    clearSelectedPatient();
  }

  function openEdit(patient: PatientEnvelope) {
    setFormDisplayKey(patient.record.displayKey);
    setFormLast4(patientLast4Pattern.test(patient.record.last4) ? patient.record.last4 : "");
    setFormRiskLevel(patient.record.riskLevel);
    setConflictMsg(null);
    setErrorMsg(null);
    setEditBase(patient);
    setEditConflict(null);
    setShowCreate(false);
    setLocalSelected(patient);
    onSelectPatient?.(patient.record.id);
  }

  function openPatient(patient: PatientEnvelope) {
    if (saving) return;
    setLocalSelected(patient);
    onSelectPatient?.(patient.record.id);
    setShowCreate(false);
    setEditBase(null);
    setEditConflict(null);
    setConflictMsg(null);
    setDetailFocusRequest((value) => value + 1);
  }

  async function handleCreate() {
    if (!ownsScope() || saving) return;
    const dk = formDisplayKey.trim();
    if (!dk || !validLast4) return;
    setSaving(true);
    setConflictMsg(null);
    setErrorMsg(null);
    const now = new Date().toISOString();
    const record: PatientRecord = {
      id: crypto.randomUUID(),
      displayKey: dk,
      last4: formLast4,
      riskLevel: formRiskLevel,
      createdAt: now,
      updatedAt: now
    };
    const envelope = buildPatientEnvelope(record, null, userId);
    try {
      const result = await apiClient.createPatient(envelope);
      if (!ownsScope()) return;
      if (result === null) {
        setErrorMsg("Patient sync is not enabled on this backend.");
        return;
      }
      setShowCreate(false);
      await onRefreshPatients();
    } catch (err) {
      if (!ownsScope()) return;
      if (isConflict409(err)) {
        setConflictMsg("Conflict: a patient with this ID already exists on the server. Refresh and try again.");
      } else {
        setErrorMsg(staffFailure("Save failed. Check your role and backend connection.", err));
      }
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  async function handleEdit() {
    if (!ownsScope() || saving || !editBase || editConflict) return;
    const dk = formDisplayKey.trim();
    if (!dk || !validLast4) return;
    setSaving(true);
    setConflictMsg(null);
    setErrorMsg(null);
    const now = new Date().toISOString();
    const record: PatientRecord = {
      ...editBase.record,
      displayKey: dk,
      last4: formLast4,
      riskLevel: formRiskLevel,
      updatedAt: now
    };
    const envelope = buildPatientEnvelope(record, editBase, userId);
    try {
      const result = await apiClient.updatePatient(editBase.sync.stableId, envelope);
      if (!ownsScope()) return;
      if (result === null) {
        setErrorMsg("Patient sync is not enabled on this backend.");
        return;
      }
      setEditBase(null);
      setEditConflict(null);
      clearSelectedPatient();
      await onRefreshPatients();
    } catch (err) {
      if (!ownsScope()) return;
      const conflict = deviceWriteConflict(err);
      if (conflict) {
        setEditConflict(conflict);
      } else {
        setErrorMsg(staffFailure("Save failed. Check your role and backend connection.", err));
      }
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  async function reloadPatient() {
    if (!ownsScope() || saving || !editBase || !editConflict) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const latest = await apiClient.listPatients();
      if (!ownsScope()) return;
      if (latest === null) throw new Error("Patient list unavailable.");
      const patient = latest.find((item) => item.sync.stableId === editBase.sync.stableId && !item.sync.deletedAt);
      if (patient) openEdit(patient);
      else setEditConflict({ ...editConflict, deleted: true });
    } catch (error) {
      if (ownsScope()) setErrorMsg(staffFailure("Could not reload the patient.", error));
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  async function handleDelete() {
    if (!ownsScope() || saving || !deleteTarget) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const result = await apiClient.deletePatient(deleteTarget.sync.stableId);
      if (!ownsScope()) return;
      if (result === null) {
        setErrorMsg("Patient sync is not enabled on this backend.");
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      if (selected?.sync.stableId === deleteTarget.sync.stableId) {
        clearSelectedPatient();
        setEditBase(null);
        setEditConflict(null);
      }
      await onRefreshPatients();
    } catch (err) {
      if (!ownsScope()) return;
      const conflict = deviceWriteConflict(err);
      if (err instanceof ApiError && err.status === 404 && conflict?.deleted) {
        setDeleteTarget(null);
        if (editBase?.sync.stableId === deleteTarget.sync.stableId) setEditConflict(conflict);
        else setErrorMsg("This patient was already deleted elsewhere.");
      } else {
        setErrorMsg(staffFailure("Delete failed. Check your role and backend connection.", err));
      }
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  const riskFilters: RiskFilter[] = ["all", "low", "medium", "high"];
  const activePatientCount = patients ? patients.filter((p) => !p.sync.deletedAt).length : null;
  const archivedPatientCount = patients ? patients.filter((p) => p.sync.deletedAt).length : null;
  const patientEndpointTotalCount = patients ? patients.length : null;
  const activeTaskCount = taskItems ? taskItems.filter((item) => !item.sync.deletedAt).length : null;
  const linkedCaseCount = uniqueLinkedCaseCount(patients, cases);
  const visiblePatientCount = visiblePatients?.length ?? 0;
  const riskCounts = patients
    ? riskFilters.reduce(
        (acc, f) => {
          acc[f] =
            f === "all"
              ? patients.filter((p) => !p.sync.deletedAt).length
              : patients.filter((p) => !p.sync.deletedAt && p.record.riskLevel === f).length;
          return acc;
        },
        {} as Record<RiskFilter, number>
      )
    : null;
  const selectedLinkedTasks = selected ? linkedTasksFor(selected.record.id) : [];
  const selectedLinkedCases = selected ? linkedCasesFor(selected.record.displayKey) : [];
  const hasActivePatientFilters = Boolean(lowerQuery) || riskFilter !== "all";
  const nextSourceCheck = patientSourceNextCheck({
    loading,
    caseDerived,
    patientListStatus,
    dashboardPatientCount,
    caseFallbackCandidateCount,
    activePatientCount,
    archivedPatientCount,
    visiblePatientCount,
    hasActiveFilters: hasActivePatientFilters
  });
  const shouldShowPatientListMismatch =
    !loading &&
    !caseDerived &&
    patientListStatus !== "idle" &&
    !lowerQuery &&
    riskFilter === "all" &&
    visiblePatientCount === 0 &&
    Boolean(dashboardPatientCount && dashboardPatientCount > 0);

  useEffect(() => {
    if (!selected || showEdit) {
      return;
    }
    const panel = detailPanelRef.current;
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [detailFocusRequest, selected?.record.id, showEdit]);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Patients</h1>
          <p>Manage synced patient records from the iPhone app.</p>
        </div>
        <div className="status-cluster">
          <Users size={20} />
          <button type="button" onClick={onRefreshPatients}>
            <RefreshCw size={16} /> Refresh
          </button>
          {canManagePatientRows ? (
            <button className="primary-button" disabled={saving} onClick={openCreate}>
              <UserPlus size={16} /> New Patient
            </button>
          ) : null}
        </div>
      </header>

      {errorMsg ? (
        <div className="error-banner" role="alert">
          <FailureMessage failure={errorMsg} />
        </div>
      ) : null}
      {conflictMsg ? (
        <div className="conflict-panel" role="alert">
          <AlertTriangle size={18} />
          <span>{conflictMsg}</span>
        </div>
      ) : null}

      <section className="patient-source-status" aria-labelledby="patient-source-status-heading">
        <div className="section-heading">
          <div>
            <h2 id="patient-source-status-heading">Patient source status</h2>
            <span>
              Freshness: web build {webBuildLabel}; last web refresh {compactDateTime(lastRefreshedAt)}.
            </span>
          </div>
        </div>
        <div className="metric-grid">
          <article className="metric-card">
            <span>Dashboard Snapshot</span>
            <strong>{dashboardPatientCount ?? "--"}</strong>
            <small>iPhone patient count</small>
          </article>
          <article className="metric-card">
            <span>Patient Endpoint</span>
            <strong>{patientListStatusLabel(patientListStatus)}</strong>
            <small>{caseDerived ? "Showing case-derived rows" : "Primary patient rows"}</small>
          </article>
          <article className="metric-card">
            <span>Endpoint Rows</span>
            <strong>{patientEndpointTotalCount ?? "--"}</strong>
            <small>{patientEndpointRowSummary(activePatientCount, archivedPatientCount, patientEndpointTotalCount)}</small>
          </article>
          <article className="metric-card">
            <span>Case Fallback</span>
            <strong>{caseFallbackCandidateCount}</strong>
            <small>Active CDL identifiers</small>
          </article>
          <article className="metric-card">
            <span>Visible Rows</span>
            <strong>{visiblePatientCount}</strong>
            <small>{visiblePatientCount === 0 ? "No rendered rows" : caseDerived ? "Case-derived rows" : "Patient rows"}</small>
          </article>
          <article className="metric-card">
            <span>Next Check</span>
            <strong>{nextSourceCheck.label}</strong>
            <small>{nextSourceCheck.detail}</small>
          </article>
          <article className="metric-card">
            <span>Web Build</span>
            <strong>{webBuildLabel}</strong>
            <small>Refreshed {compactDateTime(lastRefreshedAt)}</small>
          </article>
        </div>
        <SupportReference details={patientListStatus === "error" ? patientListSupport : undefined} />
      </section>

      {shouldShowPatientListMismatch && dashboardPatientCount ? (
        <PatientListMismatchNotice
          dashboardPatientCount={dashboardPatientCount}
          caseFallbackCandidateCount={caseFallbackCandidateCount}
          patientListStatus={patientListStatus}
          patientEndpointActiveCount={activePatientCount}
          patientEndpointArchivedCount={archivedPatientCount}
          patientEndpointTotalCount={patientEndpointTotalCount}
          lastRefreshedAt={lastRefreshedAt}
          webBuildLabel={webBuildLabel}
        />
      ) : null}

      {((showCreate && canManagePatientRows) || (showEdit && canEdit)) ? (
        <section className="content-band" aria-label={showCreate ? "New patient form" : "Edit patient form"}>
          <div className="section-heading">
            <h2>{showCreate ? "New Patient" : "Edit Patient"}</h2>
          </div>
          {editConflict ? (
            <RecordConflictActions
              record="patient" conflict={editConflict} busy={saving}
              onReload={() => void reloadPatient()} onKeepEditing={() => displayKeyInput.current?.focus()}
            />
          ) : null}
          <fieldset className="form-grid" disabled={saving}>
            <label>
              Display Key
              <input
                ref={displayKeyInput}
                value={formDisplayKey}
                onChange={(e) => setFormDisplayKey(e.target.value)}
                placeholder="LAST, I0000"
              />
            </label>
            <div>
              <label>
                Last 4
                <input
                  value={formLast4}
                  onChange={(e) => setFormLast4(e.target.value)}
                  placeholder="0000"
                  inputMode="numeric"
                  maxLength={4}
                  aria-invalid={!validLast4}
                  aria-describedby={validLast4 ? undefined : last4ErrorId}
                />
              </label>
              {!validLast4 ? <small id={last4ErrorId}>Enter exactly four digits.</small> : null}
            </div>
            <label>
              Risk Level
              <select value={formRiskLevel} onChange={(e) => setFormRiskLevel(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
          </fieldset>
          <div className="form-actions">
            <button disabled={saving}
              onClick={() => {
                setShowCreate(false);
                setEditBase(null);
                setEditConflict(null);
                setConflictMsg(null);
                setErrorMsg(null);
              }}
            >
              {editConflict?.deleted ? "Discard edit" : "Cancel"}
            </button>
            <button
              className="primary-button"
              disabled={saving || editConflict !== null || !formDisplayKey.trim() || !validLast4}
              onClick={showCreate ? handleCreate : handleEdit}
            >
              <Save size={16} /> {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </section>
      ) : null}

      {loading ? (
        <div className="empty-state">Loading patient records...</div>
      ) : patients === null ? (
        patientListStatus === "error" ? (
          <EndpointErrorHint
            dashboardPatientCount={dashboardPatientCount}
            caseFallbackCandidateCount={caseFallbackCandidateCount}
          />
        ) : (
          <NotEnabledHint
            dashboardPatientCount={dashboardPatientCount}
            caseFallbackCandidateCount={caseFallbackCandidateCount}
          />
        )
      ) : (
        <>
          <section className="metric-grid" aria-label="Patients overview">
            <article className="metric-card">
              <span>Active Patients</span>
              <strong>{activePatientCount ?? "--"}</strong>
              <small>{caseDerived ? "Derived from synced CDL cases" : "Patient sync rows"}</small>
            </article>
            <article className="metric-card">
              <span>Linked CDL Cases</span>
              <strong>{linkedCaseCount}</strong>
              <small>Matched by patient display key</small>
            </article>
            <article className="metric-card">
              <span>Linked Tasks</span>
              <strong>{activeTaskCount ?? "--"}</strong>
              <small>{taskItems ? "Open device-task rows" : "Task sync unavailable"}</small>
            </article>
          </section>

          {caseDerived ? (
            <div className="conflict-panel" role="status">
              <Users size={18} />
              <span>
                Showing patient rows derived from synced CDL cases because{" "}
                {patientListStatus === "error"
                  ? "the patient record endpoint could not be loaded."
                  : patientListStatus === "disabled"
                    ? "the patient record endpoint is unavailable in this environment."
                    : patientListStatus === "idle"
                      ? "the patient record endpoint is still loading."
                      : "the patient record endpoint did not return patient rows."}
              </span>
            </div>
          ) : null}

          <section className="toolbar">
            <label className="search-box">
              <Search size={18} />
              <input
                placeholder="Search patients"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="segmented-control" aria-label="Risk filter">
              {riskFilters.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={riskFilter === f ? "active" : ""}
                  onClick={() => setRiskFilter(f)}
                  aria-label={f === "all" ? "All risks" : `${f} risk`}
                >
                  <span className="segment-label">{f === "all" ? "All" : f.charAt(0).toUpperCase() + f.slice(1)}</span>
                  {riskCounts ? (
                    <span className="segment-count" aria-hidden="true">
                      {riskCounts[f]}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </section>

          {deleteTarget ? (
            <div className="conflict-panel" role="alertdialog" aria-label="Confirm delete">
              <AlertTriangle size={18} />
              <div>
                <strong>Delete patient {deleteTarget.record.displayKey}?</strong>
                <p>This is a soft delete. The record will be archived on the backend.</p>
                <div className="form-actions">
                  <button onClick={() => setDeleteTarget(null)}>Cancel</button>
                  <button className="primary-button" disabled={saving} onClick={handleDelete}>
                    {saving ? "Deleting..." : "Confirm Delete"}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {visiblePatients && visiblePatients.length === 0 ? (
            activePatientCount === 0 && !lowerQuery && riskFilter === "all" ? (
              patientListStatus === "error" ? (
                <EndpointErrorHint
                  dashboardPatientCount={dashboardPatientCount}
                  caseFallbackCandidateCount={caseFallbackCandidateCount}
                />
              ) : (
                <EmptyPatientListHint
                  dashboardPatientCount={dashboardPatientCount}
                  caseFallbackCandidateCount={caseFallbackCandidateCount}
                  patientEndpointActiveCount={activePatientCount}
                  patientEndpointArchivedCount={archivedPatientCount}
                  patientEndpointTotalCount={patientEndpointTotalCount}
                />
              )
            ) : (
              <div className="empty-state">No patients match this filter.</div>
            )
          ) : null}

          <div className="page-two-col">
            <section className="content-band" aria-label="Patient list">
              {visiblePatients && visiblePatients.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Display Key</th>
                        <th>Last 4</th>
                        <th>Risk</th>
                        <th>Cases</th>
                        <th>Tasks</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visiblePatients.map((p) => (
                        <tr
                          key={p.record.id}
                          ref={(node) => {
                            if (node) {
                              patientRowRefs.current.set(p.record.id, node);
                            } else {
                              patientRowRefs.current.delete(p.record.id);
                            }
                          }}
                          className={`patient-table-row${selected?.record.id === p.record.id ? " selected-row" : ""}`}
                          onClick={() => openPatient(p)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openPatient(p);
                            }
                          }}
                          tabIndex={0}
                          aria-label={`Patient row ${p.record.displayKey}`}
                          aria-selected={selected?.record.id === p.record.id}
                        >
                          <td>
                            <button
                              type="button"
                              className="link-button case-primary-link"
                              aria-label={`Open patient ${p.record.displayKey}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openPatient(p);
                              }}
                            >
                              {p.record.displayKey}
                            </button>
                          </td>
                          <td>{p.record.last4}</td>
                          <td>
                            <span className={`status-pill status-pill-${riskTone(p.record.riskLevel)}`}>
                              {p.record.riskLevel}
                            </span>
                          </td>
                          <td>{caseCountFor(p.record.displayKey)}</td>
                          <td>{taskCountFor(p.record.id)}</td>
                          <td>
                            <div style={{ display: "flex", gap: "4px" }}>
                              <button
                                type="button"
                                aria-label={`Open details for ${p.record.displayKey}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPatient(p);
                                }}
                              >
                                Open details
                              </button>
                              {canManagePatientRows ? (
                                <button
                                  type="button"
                                  aria-label={`Edit ${p.record.displayKey}`}
                                  disabled={saving}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEdit(p);
                                  }}
                                >
                                  Edit
                                </button>
                              ) : null}
                              {canArchivePatientRows ? (
                                <button
                                  type="button"
                                  aria-label={`Delete ${p.record.displayKey}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteTarget(p);
                                    setErrorMsg(null);
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>

            {selected && !showEdit ? (
              <section
                ref={detailPanelRef}
                className="content-band patient-detail-panel"
                aria-label={`Patient detail: ${selected.record.displayKey}`}
                tabIndex={-1}
              >
                <div className="section-heading">
                  <div>
                    <span className="eyebrow-label">Patient record</span>
                    <h2>{selected.record.displayKey}</h2>
                  </div>
                  <button type="button" onClick={returnToPatientList} aria-label="Back to patient list">
                    <ArrowLeft size={16} /> Back to list
                  </button>
                </div>
                <dl className="detail-list">
                  <dt>Display Key</dt>
                  <dd>{selected.record.displayKey}</dd>
                  <dt>Last 4</dt>
                  <dd>{selected.record.last4}</dd>
                  <dt>Risk Level</dt>
                  <dd>
                    <span className={`status-pill status-pill-${riskTone(selected.record.riskLevel)}`}>
                      {selected.record.riskLevel}
                    </span>
                  </dd>
                  <dt>Source</dt>
                  <dd>{caseDerived ? "Synced CDL case fallback" : "Patient sync record"}</dd>
                </dl>
                <h3>Linked CDL Cases ({selectedLinkedCases.length})</h3>
                {selectedLinkedCases.length === 0 ? (
                  <div className="empty-state">No CDL cases match this patient display key.</div>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Case</th>
                          <th>Status</th>
                          <th>Provider</th>
                          <th>Lab</th>
                          <th>Requested Return</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedLinkedCases.map((item) => (
                          <tr key={item.record.id}>
                            <td>
                              <button
                                type="button"
                                className="link-button case-primary-link"
                                aria-label={`Open case ${item.record.doctorCaseId ?? item.record.patientIdentifier}`}
                                onClick={() => onOpenCase(item.record.id)}
                              >
                                {item.record.doctorCaseId ?? item.record.caseType}
                              </button>
                            </td>
                            <td>{statusDisplayLabel(item.record.status)}</td>
                            <td>{item.record.providerName}</td>
                            <td>{item.record.labName}</td>
                            <td>{compactDate(item.record.requestedReturnDate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <h3>Linked Tasks ({selectedLinkedTasks.length})</h3>
                {selectedLinkedTasks.length === 0 ? (
                  <div className="empty-state">No tasks linked to this patient.</div>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Status</th>
                          <th>Due Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedLinkedTasks.map((t) => {
                          const dueDate = t.record.dueDate
                            ? new Date(t.record.dueDate).toLocaleDateString()
                            : "-";
                          return (
                            <tr key={t.record.id}>
                              <td>{t.record.status}</td>
                              <td>{dueDate}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : !selected ? (
              <aside className="content-band patient-detail-placeholder" aria-label="Patient detail placeholder">
                <span className="patient-detail-placeholder-icon" aria-hidden="true">
                  <Users size={24} />
                </span>
                <div>
                  <h2>Select a patient</h2>
                  <p>Choose a row or use Open details to see the patient record, linked CDL cases, and tasks here.</p>
                </div>
                {caseDerived ? <small>These rows were recovered from synced CDL case identifiers.</small> : null}
              </aside>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
