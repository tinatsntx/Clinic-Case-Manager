import { Settings } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import { webConfig } from "../config";
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CaseProofAccountScope } from "../types";

function workdayText(value: number): string {
  return `${value} ${value === 1 ? "workday" : "workdays"}`;
}

export function SettingsPage({
  turnaroundSettings,
  onOpenReports,
  doctorContactsAvailable,
  pendingReviewsAvailable,
  patientsAvailable,
  taskItemsAvailable,
  operationalAssetsAvailable,
  caseProofAccountScopes
}: {
  turnaroundSettings: CdlTurnaroundRuleSettings;
  onOpenReports: () => void;
  doctorContactsAvailable: boolean;
  pendingReviewsAvailable: boolean;
  patientsAvailable: boolean;
  taskItemsAvailable: boolean;
  operationalAssetsAvailable: boolean;
  caseProofAccountScopes: CaseProofAccountScope[] | null;
}) {
  const apiBaseHost = new URL(webConfig.apiBaseUrl).host;
  const authModeLabel = webConfig.authMode === "oidc" ? "OIDC" : "Token";
  const overrideCount = Object.keys(turnaroundSettings.caseTypeOverrides).length;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>Settings</h1>
          <p>Configuration and system status for the web app.</p>
        </div>
        <div className="status-cluster">
          <Settings size={20} />
        </div>
      </header>

      <section className="content-band" aria-label="CDL Turnaround Rules">
        <div className="section-heading">
          <div>
            <h2>CDL Turnaround Rules</h2>
            <span>{workdayText(turnaroundSettings.defaultWorkdays)} global, {overrideCount} case-type overrides</span>
          </div>
        </div>
        <div className="settings-cdl-summary">
          <p>Edit the global turnaround rule and case-type overrides in the Reports page.</p>
          <button onClick={onOpenReports}>Edit in Reports</button>
        </div>
      </section>

      <section className="content-band" aria-label="Connection">
        <div className="section-heading">
          <h2>Connection</h2>
        </div>
        <div className="settings-connection-info">
          <div className="settings-info-row">
            <span className="settings-label">API base:</span>
            <code>{apiBaseHost}</code>
          </div>
          <div className="settings-info-row">
            <span className="settings-label">Auth mode:</span>
            <span>{authModeLabel}</span>
          </div>
        </div>
      </section>

      <section className="content-band" aria-label="Sync surfaces">
        <div className="section-heading">
          <h2>Sync surfaces</h2>
        </div>
        <div className="settings-sync-list">
          <div className="settings-sync-item">
            <div className="settings-sync-label">Doctor Contacts</div>
            <StatusPill tone={doctorContactsAvailable ? "good" : "neutral"}>
              {doctorContactsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
          <div className="settings-sync-item">
            <div className="settings-sync-label">Pending Reviews</div>
            <StatusPill tone={pendingReviewsAvailable ? "good" : "neutral"}>
              {pendingReviewsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
          <div className="settings-sync-item">
            <div className="settings-sync-label">Patients</div>
            <StatusPill tone={patientsAvailable ? "good" : "neutral"}>
              {patientsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
          <div className="settings-sync-item">
            <div className="settings-sync-label">Tasks</div>
            <StatusPill tone={taskItemsAvailable ? "good" : "neutral"}>
              {taskItemsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
          <div className="settings-sync-item">
            <div className="settings-sync-label">Equipment & Systems</div>
            <StatusPill tone={operationalAssetsAvailable ? "good" : "neutral"}>
              {operationalAssetsAvailable ? "Synced" : "Dark (owner gate)"}
            </StatusPill>
          </div>
        </div>
      </section>

      {caseProofAccountScopes !== null ? (
        <section className="content-band" aria-label="CaseProof account scopes">
          <div className="section-heading">
            <h2>CaseProof account scopes</h2>
          </div>
          {caseProofAccountScopes.length === 0 ? (
            <div className="empty-state">No CaseProof account scopes returned.</div>
          ) : (
            <div className="table-scroll">
              <table className="data-table settings-account-scope-table">
                <thead>
                  <tr>
                    <th>Account ID</th>
                    <th>Kind</th>
                    <th>User ID</th>
                    <th>Role</th>
                  </tr>
                </thead>
                <tbody>
                  {caseProofAccountScopes.map((scope) => (
                    <tr key={`${scope.accountId}:${scope.accountKind}:${scope.userId}:${scope.membershipRole}`}>
                      <td><code>{scope.accountId}</code></td>
                      <td>{scope.accountKind}</td>
                      <td><code>{scope.userId}</code></td>
                      <td>{scope.membershipRole}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <section className="content-band" aria-label="About">
        <div className="section-heading">
          <h2>About</h2>
        </div>
        <div className="settings-about-info">
          <div className="settings-info-row">
            <span className="settings-label">App:</span>
            <span>Clinic Case Manager</span>
          </div>
          <p className="settings-about-note">
            Photo and OCR retention settings are iPhone-only by design. Web app configuration focuses on CDL sync and case management.
          </p>
        </div>
      </section>
    </div>
  );
}
