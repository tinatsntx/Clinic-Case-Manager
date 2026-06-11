import { Smartphone } from "lucide-react";
import type { AppRoute } from "../routes/routes";
import type { OperationalAssetEnvelope, PatientEnvelope, TaskItemEnvelope } from "../types";

function NotSyncedHint({ flag }: { flag: string }) {
  return (
    <p className="empty-state">
      Not synced yet &mdash; enable <code>{flag}</code> after owner approval
    </p>
  );
}

function dateLabel(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString();
}

function nextDueDate(record: OperationalAssetEnvelope["record"]): string | null {
  const candidates = [
    record.calibrationDueAt,
    record.preventiveMaintenanceDueAt,
    record.serviceFollowUpAt,
    record.licenseRenewsAt,
    record.recordReviewDueAt
  ].filter((v): v is string => v !== null);
  if (candidates.length === 0) return null;
  return candidates.reduce((a, b) => (a < b ? a : b));
}

function categoryLabel(key: OperationalAssetEnvelope["record"]["categoryKey"]): string {
  const labels: Record<typeof key, string> = {
    scanner: "Scanner",
    labEquipment: "Lab Equipment",
    millingPrinting: "Milling / Printing",
    imaging: "Imaging",
    softwareLicense: "Software License",
    operationalSystem: "Operational System",
    other: "Other"
  };
  return labels[key];
}

function statusLabel(key: OperationalAssetEnvelope["record"]["statusKey"]): string {
  const labels: Record<typeof key, string> = {
    active: "Active",
    monitorOnly: "Monitor Only",
    inactive: "Inactive"
  };
  return labels[key];
}

export function DeviceRecordsPage({
  patients,
  taskItems,
  operationalAssets,
  onNavigate
}: {
  patients: PatientEnvelope[] | null;
  taskItems: TaskItemEnvelope[] | null;
  operationalAssets: OperationalAssetEnvelope[] | null;
  onNavigate?: (route: AppRoute) => void;
}) {
  const patientDisplayKeyById = patients
    ? new Map(patients.map((p) => [p.record.id, p.record.displayKey]))
    : null;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>iPhone Records</h1>
          <p>Read-only view of device-synced records. Data originates from the iPhone app.</p>
        </div>
        <div className="status-cluster">
          <Smartphone size={20} />
        </div>
      </header>

      <section className="content-band" aria-label="Patients">
        <div className="section-heading">
          <h2>Patients</h2>
          {onNavigate ? (
            <button type="button" onClick={() => onNavigate({ name: "patients" })}>
              Manage
            </button>
          ) : null}
        </div>
        {patients === null ? (
          <NotSyncedHint flag="SYNC_PATIENTS" />
        ) : patients.length === 0 ? (
          <div className="empty-state">No patient records synced.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Display Key</th>
                  <th>Last 4</th>
                  <th>Risk Level</th>
                </tr>
              </thead>
              <tbody>
                {patients.map((envelope) => (
                  <tr key={envelope.record.id}>
                    <td>{envelope.record.displayKey}</td>
                    <td>{envelope.record.last4}</td>
                    <td>{envelope.record.riskLevel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="content-band" aria-label="Tasks">
        <div className="section-heading">
          <h2>Tasks</h2>
          {onNavigate ? (
            <button type="button" onClick={() => onNavigate({ name: "tasks" })}>
              Manage
            </button>
          ) : null}
        </div>
        {taskItems === null ? (
          <NotSyncedHint flag="SYNC_TASK_ITEMS" />
        ) : taskItems.length === 0 ? (
          <div className="empty-state">No task records synced.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Due Date</th>
                  <th>Patient</th>
                </tr>
              </thead>
              <tbody>
                {taskItems.map((envelope) => {
                  const patientLabel =
                    patientDisplayKeyById?.get(envelope.record.patientId) ??
                    `…${envelope.record.patientId.slice(-8)}`;
                  return (
                    <tr key={envelope.record.id}>
                      <td>{envelope.record.status}</td>
                      <td>{dateLabel(envelope.record.dueDate)}</td>
                      <td>{patientLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="content-band" aria-label="Equipment">
        <div className="section-heading">
          <h2>Equipment</h2>
        </div>
        {operationalAssets === null ? (
          <NotSyncedHint flag="SYNC_OPERATIONAL_ASSETS" />
        ) : operationalAssets.length === 0 ? (
          <div className="empty-state">No equipment records synced.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Next Due</th>
                </tr>
              </thead>
              <tbody>
                {operationalAssets.map((envelope) => (
                  <tr key={envelope.record.id}>
                    <td>{envelope.record.name}</td>
                    <td>{categoryLabel(envelope.record.categoryKey)}</td>
                    <td>{statusLabel(envelope.record.statusKey)}</td>
                    <td>{dateLabel(nextDueDate(envelope.record))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
