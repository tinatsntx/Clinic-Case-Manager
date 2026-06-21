import { useEffect, useMemo, useState } from "react";
import { Settings } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import { webConfig } from "../config";
import { selectCaseProofAccountScope } from "../domain/caseProofAccountScopeSelection";
import {
  caseProofHumanReviewDecisionOptions,
  formatCaseProofHumanReviewDecisionSummary,
  getSyntheticCaseProofHumanReviewPreview,
  initialCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewDecisions,
  summarizeCaseProofHumanReviewPreview,
  type CaseProofHumanReviewDecision
} from "../domain/caseProofHumanReviewPreview";
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CaseProofAccountScope, CaseProofLabDirectoryEntry } from "../types";

function workdayText(value: number): string {
  return `${value} ${value === 1 ? "workday" : "workdays"}`;
}

function sentenceCase(value: string): string {
  return value
    .split(/[_-]+/u)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

export function SettingsPage({
  turnaroundSettings,
  onOpenReports,
  doctorContactsAvailable,
  pendingReviewsAvailable,
  patientsAvailable,
  taskItemsAvailable,
  operationalAssetsAvailable,
  caseProofAccountScopes,
  caseProofLabDirectoryEntries,
  caseProofLabDirectoryError
}: {
  turnaroundSettings: CdlTurnaroundRuleSettings;
  onOpenReports: () => void;
  doctorContactsAvailable: boolean;
  pendingReviewsAvailable: boolean;
  patientsAvailable: boolean;
  taskItemsAvailable: boolean;
  operationalAssetsAvailable: boolean;
  caseProofAccountScopes: CaseProofAccountScope[] | null;
  caseProofLabDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  caseProofLabDirectoryError: boolean;
}) {
  const apiBaseHost = new URL(webConfig.apiBaseUrl).host;
  const authModeLabel = webConfig.authMode === "oidc" ? "OIDC" : "Token";
  const overrideCount = Object.keys(turnaroundSettings.caseTypeOverrides).length;
  const humanReviewPreview = useMemo(() => getSyntheticCaseProofHumanReviewPreview(), []);
  const humanReviewSummary = useMemo(
    () => summarizeCaseProofHumanReviewPreview(humanReviewPreview),
    [humanReviewPreview]
  );
  const [humanReviewDecisions, setHumanReviewDecisions] = useState(() =>
    initialCaseProofHumanReviewDecisions(humanReviewPreview)
  );
  const humanReviewDecisionSummary = useMemo(
    () => summarizeCaseProofHumanReviewDecisions(humanReviewPreview, humanReviewDecisions),
    [humanReviewPreview, humanReviewDecisions]
  );
  const [selectedPreviewAccountId, setSelectedPreviewAccountId] = useState<string | null>(null);
  const accountScopePreview = useMemo(
    () => selectCaseProofAccountScope(caseProofAccountScopes ?? [], selectedPreviewAccountId),
    [caseProofAccountScopes, selectedPreviewAccountId]
  );
  const selectedPreviewScopeId =
    accountScopePreview.status === "selected" ? accountScopePreview.selectedScope?.accountId ?? null : null;

  useEffect(() => {
    setSelectedPreviewAccountId(null);
  }, [caseProofAccountScopes]);

  function setHumanReviewDecision(requirementKey: string, decision: CaseProofHumanReviewDecision): void {
    setHumanReviewDecisions((current) => ({ ...current, [requirementKey]: decision }));
  }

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
            <div className="settings-account-scope-preview">
              <p className="settings-account-scope-note">
                Preview only - this does not switch accounts or change case access.
              </p>
              <div className="table-scroll">
                <table className="data-table settings-account-scope-table">
                  <thead>
                    <tr>
                      <th>Preview</th>
                      <th>Account ID</th>
                      <th>Kind</th>
                      <th>User ID</th>
                      <th>Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {caseProofAccountScopes.map((scope) => (
                      <tr key={`${scope.accountId}:${scope.accountKind}:${scope.userId}:${scope.membershipRole}`}>
                        <td>
                          <input
                            aria-label={`Preview CaseProof account scope ${scope.accountId}`}
                            checked={selectedPreviewScopeId === scope.accountId}
                            name="caseproof-account-scope-preview"
                            onChange={() => setSelectedPreviewAccountId(scope.accountId)}
                            type="radio"
                          />
                        </td>
                        <td><code>{scope.accountId}</code></td>
                        <td>{scope.accountKind}</td>
                        <td><code>{scope.userId}</code></td>
                        <td>{scope.membershipRole}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {accountScopePreview.status === "selected" && accountScopePreview.selectedScope ? (
                <div
                  className="settings-account-scope-selected-preview"
                  aria-label="Selected CaseProof account scope preview"
                  role="region"
                >
                  <div className="settings-info-row">
                    <span className="settings-label">Account ID:</span>
                    <code>{accountScopePreview.selectedScope.accountId}</code>
                  </div>
                  <div className="settings-info-row">
                    <span className="settings-label">Kind:</span>
                    <span>{accountScopePreview.selectedScope.accountKind}</span>
                  </div>
                  <div className="settings-info-row">
                    <span className="settings-label">User ID:</span>
                    <code>{accountScopePreview.selectedScope.userId}</code>
                  </div>
                  <div className="settings-info-row">
                    <span className="settings-label">Role:</span>
                    <span>{accountScopePreview.selectedScope.membershipRole}</span>
                  </div>
                </div>
              ) : (
                <div className="empty-state">No CaseProof account scope preview selected.</div>
              )}
            </div>
          )}
        </section>
      ) : null}

      <section className="content-band" aria-label="CaseProof lab directory">
        <div className="section-heading">
          <div>
            <h2>CaseProof lab directory</h2>
            <span>Read-only directory from the backend account scope</span>
          </div>
        </div>
        {caseProofLabDirectoryError ? (
          <div className="empty-state">CaseProof lab directory could not be loaded.</div>
        ) : caseProofLabDirectoryEntries === undefined ? (
          <div className="empty-state">Loading CaseProof lab directory...</div>
        ) : caseProofLabDirectoryEntries === null ? (
          <div className="empty-state">CaseProof lab directory is not enabled in this environment.</div>
        ) : caseProofLabDirectoryEntries.length === 0 ? (
          <div className="empty-state">No CaseProof lab directory entries are available for this account.</div>
        ) : (
          <div className="settings-lab-directory-preview">
            <p className="settings-account-scope-note">
              Display names are recognition only. Seamless candidate status does not send cases or approve lab exchange.
            </p>
            <div className="table-scroll">
              <table className="data-table settings-lab-directory-table">
                <thead>
                  <tr>
                    <th>Lab</th>
                    <th>Kind</th>
                    <th>Connection</th>
                    <th>CaseProof status</th>
                    <th>Manual packet</th>
                    <th>Seamless candidate</th>
                    <th>Synthetic</th>
                    <th>ID</th>
                  </tr>
                </thead>
                <tbody>
                  {caseProofLabDirectoryEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.displayName}</td>
                      <td>{sentenceCase(entry.entryKind)}</td>
                      <td>{sentenceCase(entry.connectionStatus)}</td>
                      <td>{sentenceCase(entry.caseProofVerificationStatus)}</td>
                      <td>{entry.manualPacketAllowed ? "Allowed candidate" : "Not indicated"}</td>
                      <td>{entry.seamlessExchangeEligible ? "Candidate only" : "Not eligible"}</td>
                      <td>{entry.synthetic ? "Synthetic" : "No"}</td>
                      <td><code>{entry.id}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="content-band" aria-label="CaseProof human review proof">
        <div className="section-heading">
          <div>
            <h2>CaseProof human review</h2>
            <span>{humanReviewPreview.workflowLabel}</span>
          </div>
          <StatusPill tone={humanReviewPreview.reviewTone}>{humanReviewPreview.reviewStatusLabel}</StatusPill>
        </div>
        <div className="settings-human-review-preview">
          <div className="settings-human-review-summary" role="group" aria-label="CaseProof human review summary">
            <div className="settings-info-row">
              <span className="settings-label">Packet:</span>
              <code>{humanReviewPreview.packetLabel}</code>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Template:</span>
              <span>{humanReviewPreview.templateLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Draft:</span>
              <span>{humanReviewPreview.draftStateLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Manual packet:</span>
              <span>{humanReviewPreview.manualPacketLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Exchange:</span>
              <span>{humanReviewPreview.exchangeLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Checklist:</span>
              <span>{humanReviewSummary.cleared} clear, {humanReviewSummary.attention} needs review</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-label">Local decisions:</span>
              <span>{formatCaseProofHumanReviewDecisionSummary(humanReviewDecisionSummary)}</span>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table settings-human-review-table">
              <thead>
                <tr>
                  <th>Requirement</th>
                  <th>Evidence</th>
                  <th>Suggested status</th>
                  <th>Human review</th>
                </tr>
              </thead>
              <tbody>
                {humanReviewPreview.requirements.map((requirement) => (
                  <tr key={requirement.key}>
                    <td>{requirement.label}</td>
                    <td>{requirement.evidence}</td>
                    <td><StatusPill tone={requirement.tone}>{requirement.statusLabel}</StatusPill></td>
                    <td>
                      <div
                        className="settings-human-review-decision-group"
                        role="radiogroup"
                        aria-label={`Human review choice for ${requirement.label}`}
                      >
                        {caseProofHumanReviewDecisionOptions.map((option) => (
                          <label
                            className={`settings-human-review-decision settings-human-review-decision--${option.value}`}
                            key={option.value}
                          >
                            <input
                              checked={humanReviewDecisions[requirement.key] === option.value}
                              name={`caseproof-review-${requirement.key}`}
                              onChange={() => setHumanReviewDecision(requirement.key, option.value)}
                              type="radio"
                            />
                            <span>{option.label}</span>
                          </label>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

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
