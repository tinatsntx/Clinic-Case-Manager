import { AlertTriangle, ClipboardCheck, Save, Trash2 } from "lucide-react";
import { useContext, useState } from "react";
import { ClinicSessionOwnership } from "../auth/clinicSessionOwnership";
import { ApiError, deviceWriteConflict, type ApiClient, type DeviceWriteConflict } from "../api/client";
import { RecordConflictActions } from "../components/RecordConflictActions";
import type { PatientEnvelope, TaskItemEnvelope, TaskItemRecord } from "../types";
import { FailureMessage, staffFailure, type StaffFailure } from "../components/SupportReference";

export type TaskStatus = "pending" | "inProgress" | "completed" | "canceled";
type StatusFilter = "all" | TaskStatus;
type StatusDraft = { task: TaskItemEnvelope; status: TaskStatus; conflict?: DeviceWriteConflict };

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: "Pending",
  inProgress: "In Progress",
  completed: "Completed",
  canceled: "Canceled"
};

const STATUS_FILTERS: StatusFilter[] = ["all", "pending", "inProgress", "completed", "canceled"];

function buildTaskEnvelope(
  record: TaskItemRecord,
  existing: TaskItemEnvelope | null,
  userId: string | null
): TaskItemEnvelope {
  const now = new Date().toISOString();
  return {
    contractVersion: 1,
    recordType: "taskItem",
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

function isOverdue(dueDate: string | null): boolean {
  if (!dueDate) return false;
  return new Date(dueDate).getTime() < Date.now();
}

function NotEnabledHint() {
  return (
    <div className="empty-state">
      Task sync is not enabled on this backend. Enable <code>SYNC_TASK_ITEMS</code> after owner approval.
    </div>
  );
}

export function TasksPage({
  patients,
  taskItems,
  canEdit,
  canArchive,
  apiClient,
  userId,
  onRefreshTaskItems
}: {
  patients: PatientEnvelope[] | null;
  taskItems: TaskItemEnvelope[] | null;
  canEdit: boolean;
  canArchive: boolean;
  apiClient: ApiClient;
  userId: string | null;
  onRefreshTaskItems: (preserveOnFailure?: boolean) => Promise<TaskItemEnvelope[] | null>;
}) {
  const ownsScope = useContext(ClinicSessionOwnership);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TaskItemEnvelope | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [statusDrafts, setStatusDrafts] = useState<Record<string, StatusDraft>>({});
  const [errorMsg, setErrorMsg] = useState<StaffFailure | null>(null);

  // Create form state
  const [formPatientId, setFormPatientId] = useState("");
  const [formDueDate, setFormDueDate] = useState("");
  const [formStatus, setFormStatus] = useState<TaskStatus>("pending");

  const patientDisplayKeyById = patients
    ? new Map(patients.map((p) => [p.record.id, p.record.displayKey]))
    : null;

  const liveTasks = taskItems?.filter((task) => !task.sync.deletedAt) ?? [];
  const liveIds = new Set(liveTasks.map((task) => task.sync.stableId));
  const visibleTasks = [
    ...liveTasks,
    ...Object.values(statusDrafts).filter(({ task }) => !liveIds.has(task.sync.stableId)).map(({ task }) => task)
  ].filter((task) => statusDrafts[task.sync.stableId] || statusFilter === "all" || task.record.status === statusFilter);

  const statusCounts = taskItems
    ? STATUS_FILTERS.reduce(
        (acc, f) => {
          acc[f] =
            f === "all"
              ? taskItems.filter((t) => !t.sync.deletedAt).length
              : taskItems.filter((t) => !t.sync.deletedAt && t.record.status === f).length;
          return acc;
        },
        {} as Record<StatusFilter, number>
      )
    : null;

  function openCreate() {
    setFormPatientId(patients && patients.length > 0 ? patients[0].record.id : "");
    setFormDueDate("");
    setFormStatus("pending");
    setConflictMsg(null);
    setErrorMsg(null);
    setShowCreate(true);
  }

  async function handleCreate() {
    if (!ownsScope() || saving) return;
    setSaving(true);
    setConflictMsg(null);
    setErrorMsg(null);
    const now = new Date().toISOString();
    const record: TaskItemRecord = {
      id: crypto.randomUUID(),
      patientId: formPatientId,
      dueDate: formDueDate ? new Date(formDueDate).toISOString() : now,
      status: formStatus,
      createdAt: now,
      updatedAt: now
    };
    const envelope = buildTaskEnvelope(record, null, userId);
    try {
      const result = await apiClient.createTaskItem(envelope);
      if (!ownsScope()) return;
      if (result === null) {
        setErrorMsg("Task sync is not enabled on this backend.");
        return;
      }
      setShowCreate(false);
      await onRefreshTaskItems();
    } catch (err) {
      if (!ownsScope()) return;
      if (isConflict409(err)) {
        setConflictMsg("Conflict: a task with this ID already exists on the server. Refresh and try again.");
      } else {
        setErrorMsg(staffFailure("Save failed. Check your role and backend connection.", err));
      }
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  function clearStatusDraft(id: string) {
    setStatusDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  async function handleStatusChange(task: TaskItemEnvelope, nextStatus: TaskStatus) {
    if (!ownsScope() || saving) return;
    const id = task.sync.stableId;
    const draft = statusDrafts[id];
    if (draft?.conflict) {
      setStatusDrafts((current) => ({ ...current, [id]: { ...draft, status: nextStatus } }));
      return;
    }
    setStatusDrafts((current) => ({ ...current, [id]: { task, status: nextStatus } }));
    setSaving(true);
    setConflictMsg(null);
    setErrorMsg(null);
    const now = new Date().toISOString();
    const record: TaskItemRecord = {
      ...task.record,
      status: nextStatus,
      updatedAt: now
    };
    const envelope = buildTaskEnvelope(record, task, userId);
    try {
      const result = await apiClient.updateTaskItem(id, envelope);
      if (!ownsScope()) return;
      if (result === null) {
        clearStatusDraft(id);
        setErrorMsg("Task sync is not enabled on this backend.");
        return;
      }
      await onRefreshTaskItems();
      if (ownsScope()) clearStatusDraft(id);
    } catch (err) {
      if (!ownsScope()) return;
      const conflict = deviceWriteConflict(err);
      if (conflict) {
        setStatusDrafts((current) => ({ ...current, [id]: { task, status: nextStatus, conflict } }));
      } else {
        clearStatusDraft(id);
        setErrorMsg(staffFailure("Status update failed. Check your role and backend connection.", err));
      }
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  async function reloadTask(id: string, draft: StatusDraft) {
    if (!ownsScope() || saving || !draft.conflict) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const latest = await onRefreshTaskItems(true);
      if (!ownsScope()) return;
      if (latest === null) throw new Error("Task list unavailable.");
      if (latest.some((item) => item.sync.stableId === id && !item.sync.deletedAt)) {
        clearStatusDraft(id);
      } else {
        const conflict = { ...draft.conflict, deleted: true };
        setStatusDrafts((current) => ({ ...current, [id]: { ...draft, conflict } }));
      }
    } catch (error) {
      if (ownsScope()) setErrorMsg(staffFailure("Could not reload the task.", error));
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  async function handleDelete() {
    if (!ownsScope() || saving || !deleteTarget) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const result = await apiClient.deleteTaskItem(deleteTarget.sync.stableId);
      if (!ownsScope()) return;
      if (result === null) {
        setErrorMsg("Task sync is not enabled on this backend.");
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      await onRefreshTaskItems();
    } catch (err) {
      if (!ownsScope()) return;
      if (err instanceof ApiError && err.status === 404 && deviceWriteConflict(err)?.deleted) {
        setDeleteTarget(null);
        setErrorMsg("This task was already deleted elsewhere.");
      } else {
        setErrorMsg(staffFailure("Delete failed. Check your role and backend connection.", err));
      }
    } finally {
      if (ownsScope()) setSaving(false);
    }
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Tasks</h1>
          <p>Manage synced task records from the iPhone app.</p>
        </div>
        <div className="status-cluster">
          <ClipboardCheck size={20} />
          {canEdit && patients !== null ? (
            <button className="primary-button" onClick={openCreate}>
              + New Task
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

      {taskItems === null && visibleTasks.length === 0 ? (
        <NotEnabledHint />
      ) : (
        <>
          <section className="toolbar">
            <div className="segmented-control" aria-label="Status filter">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={statusFilter === f ? "active" : ""}
                  onClick={() => setStatusFilter(f)}
                  aria-label={f === "all" ? "All statuses" : STATUS_LABELS[f as TaskStatus]}
                >
                  <span className="segment-label">
                    {f === "all" ? "All" : STATUS_LABELS[f as TaskStatus]}
                  </span>
                  {statusCounts ? (
                    <span className="segment-count" aria-hidden="true">
                      {statusCounts[f]}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </section>

          {showCreate && canEdit ? (
            <section className="content-band" aria-label="New task form">
              <div className="section-heading">
                <h2>New Task</h2>
              </div>
              <div className="form-grid">
                <label>
                  Patient
                  <select
                    value={formPatientId}
                    onChange={(e) => setFormPatientId(e.target.value)}
                    aria-label="Patient picker"
                  >
                    {patients && patients.filter((p) => !p.sync.deletedAt).map((p) => (
                      <option key={p.record.id} value={p.record.id}>
                        {p.record.displayKey}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Due Date
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    aria-label="Due date"
                  />
                </label>
                <label>
                  Status
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as TaskStatus)}
                  >
                    {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-actions">
                <button
                  onClick={() => {
                    setShowCreate(false);
                    setConflictMsg(null);
                    setErrorMsg(null);
                  }}
                >
                  Cancel
                </button>
                <button
                  className="primary-button"
                  disabled={saving || !formPatientId}
                  onClick={handleCreate}
                >
                  <Save size={16} /> {saving ? "Saving..." : "Save"}
                </button>
              </div>
            </section>
          ) : null}

          {deleteTarget ? (
            <div className="conflict-panel" role="alertdialog" aria-label="Confirm task delete">
              <AlertTriangle size={18} />
              <div>
                <strong>Delete this task?</strong>
                <p>
                  Patient: {patientDisplayKeyById?.get(deleteTarget.record.patientId) ?? deleteTarget.record.patientId}
                  {" | "}
                  Status: {deleteTarget.record.status}
                </p>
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

          {visibleTasks.length === 0 ? (
            <div className="empty-state">No tasks match this filter.</div>
          ) : null}

          {visibleTasks.length > 0 ? (
            <section className="content-band" aria-label="Task list">
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Patient</th>
                      <th>Due Date</th>
                      <th>Status</th>
                      {canEdit ? <th>Change Status</th> : null}
                      {canArchive ? <th>Delete</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTasks.map((t) => {
                      const id = t.sync.stableId;
                      const draft = statusDrafts[id];
                      const patientLabel =
                        patientDisplayKeyById?.get(t.record.patientId) ??
                        `…${t.record.patientId.slice(-8)}`;
                      const dueDate = t.record.dueDate
                        ? new Date(t.record.dueDate).toLocaleDateString()
                        : "—";
                      const overdue =
                        !["completed", "canceled"].includes(t.record.status) &&
                        isOverdue(t.record.dueDate);
                      return (
                        <tr key={t.record.id} className={overdue ? "overdue-row" : ""}>
                          <td>{patientLabel}</td>
                          <td>
                            {dueDate}
                            {overdue ? (
                              <span className="status-pill status-pill-danger" style={{ marginLeft: "6px" }}>
                                overdue
                              </span>
                            ) : null}
                          </td>
                          <td>{STATUS_LABELS[t.record.status as TaskStatus] ?? t.record.status}</td>
                          {canEdit ? (
                            <td>
                              <select
                                value={draft?.status ?? t.record.status}
                                id={"task-status-" + id}
                                aria-label={`Status for ${patientLabel} task`}
                                onChange={(e) => {
                                  void handleStatusChange(t, e.target.value as TaskStatus);
                                }}
                                disabled={saving}
                              >
                                {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((s) => (
                                  <option key={s} value={s}>
                                    {STATUS_LABELS[s]}
                                  </option>
                                ))}
                              </select>
                              {draft?.conflict ? (
                                <RecordConflictActions
                                  record="task" conflict={draft.conflict} busy={saving}
                                  onReload={() => void reloadTask(id, draft)}
                                  onKeepEditing={() => document.getElementById("task-status-" + id)?.focus()}
                                  onDiscard={() => clearStatusDraft(id)}
                                />
                              ) : null}
                            </td>
                          ) : null}
                          {canArchive ? (
                            <td>
                              <button
                                type="button"
                                aria-label={`Delete task for ${patientLabel}`}
                                disabled={saving || Boolean(draft)}
                                onClick={() => {
                                  setDeleteTarget(t);
                                  setErrorMsg(null);
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
