import { useContext, useEffect, useId, useMemo, useState } from "react";
import { ClinicSessionOwnership } from "../auth/clinicSessionOwnership";
import { doctorIdentityKey } from "../domain/doctorIdentity";
import type { CDLCaseSyncEnvelope, DoctorContactEnvelope } from "../types";
import { SupportReference, type SupportDetails } from "./SupportReference";

export interface DoctorCaseTransferAssignment {
  caseId: string;
  sourceProviderName: string;
  targetProviderName: string;
}

export interface DoctorCaseTransferResult {
  moved: number;
  conflicted: number;
  failed: number;
  support?: SupportDetails;
  refreshStatus?: "complete" | "pending" | "failed";
}

type AssignmentMode = "all-to-one" | "per-case";

function caseLabel(item: CDLCaseSyncEnvelope): string {
  return item.record.doctorCaseId?.trim() || item.record.patientIdentifier;
}

function contactRoutingText(
  targetName: string,
  doctorContacts: DoctorContactEnvelope[] | null
): { tone: "good" | "warn"; text: string } | null {
  const key = doctorIdentityKey(targetName);
  if (!key) return null;

  if (doctorContacts === null) {
    return {
      tone: "warn",
      text: "Doctor-contact sync is unavailable. The assignment will still sync, but report routing cannot be verified here."
    };
  }

  const matches = doctorContacts.filter(
    (contact) =>
      contact.sync.deletedAt === null && doctorIdentityKey(contact.record.doctorDisplayName) === key
  );
  if (matches.length === 0) {
    return {
      tone: "warn",
      text: "No synced doctor contact matches this name. The assignment will sync, but no report recipient is verified."
    };
  }
  if (matches.length > 1) {
    return {
      tone: "warn",
      text: "Multiple synced doctor contacts match this name. Verify the report recipient on the iPhone."
    };
  }

  const contact = matches[0].record;
  const emailTo = contact.emailTo.trim();
  if (!emailTo) {
    return {
      tone: "warn",
      text: `${contact.doctorDisplayName} has no report email configured.`
    };
  }
  if (!contact.sendDailyReport) {
    return {
      tone: "warn",
      text: `Daily reports are paused for ${contact.doctorDisplayName}.`
    };
  }

  const cc = contact.emailCC?.trim();
  return {
    tone: "good",
    text: `Daily report recipient: ${emailTo}${cc ? `; CC: ${cc}` : ""}.`
  };
}

export function DoctorCaseTransferDialog({
  sourceDoctorName,
  activeCases,
  completedHistoryCount,
  targetNames,
  doctorContacts,
  onClose,
  onTransfer
}: {
  sourceDoctorName: string;
  activeCases: CDLCaseSyncEnvelope[];
  completedHistoryCount: number;
  targetNames: string[];
  doctorContacts: DoctorContactEnvelope[] | null;
  onClose: () => void;
  onTransfer: (assignments: DoctorCaseTransferAssignment[]) => Promise<DoctorCaseTransferResult>;
}) {
  const targetListId = useId();
  const ownsScope = useContext(ClinicSessionOwnership);
  const [mode, setMode] = useState<AssignmentMode>("all-to-one");
  const [allTarget, setAllTarget] = useState("");
  const [caseTargets, setCaseTargets] = useState<Record<string, string>>(() =>
    Object.fromEntries(activeCases.map((item) => [item.record.id, ""]))
  );
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<DoctorCaseTransferResult | null>(null);
  const sourceKey = doctorIdentityKey(sourceDoctorName);
  const availableTargets = useMemo(
    () => targetNames.filter((name) => doctorIdentityKey(name) !== sourceKey),
    [sourceKey, targetNames]
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const assignments = useMemo<DoctorCaseTransferAssignment[]>(() => {
    if (mode === "all-to-one") {
      const targetProviderName = allTarget.trim();
      return activeCases.map((item) => ({
        caseId: item.record.id,
        sourceProviderName: sourceDoctorName,
        targetProviderName
      }));
    }
    return activeCases.map((item) => ({
      caseId: item.record.id,
      sourceProviderName: sourceDoctorName,
      targetProviderName: (caseTargets[item.record.id] ?? "").trim()
    }));
  }, [activeCases, allTarget, caseTargets, mode, sourceDoctorName]);

  const invalidAssignments = assignments.filter(
    (assignment) =>
      !assignment.targetProviderName || doctorIdentityKey(assignment.targetProviderName) === sourceKey
  );
  const canSubmit = activeCases.length > 0 && invalidAssignments.length === 0 && !submitting && result === null;
  const allTargetRouting = contactRoutingText(allTarget, doctorContacts);

  function selectMode(nextMode: AssignmentMode) {
    setMode(nextMode);
    if (nextMode === "per-case" && allTarget.trim()) {
      setCaseTargets((current) =>
        Object.fromEntries(
          activeCases.map((item) => [item.record.id, current[item.record.id]?.trim() || allTarget.trim()])
        )
      );
    }
  }

  async function submit() {
    if (!ownsScope() || !canSubmit) return;
    setSubmitting(true);
    try {
      const outcome = await onTransfer(assignments);
      if (ownsScope()) setResult(outcome);
    } finally {
      if (ownsScope()) setSubmitting(false);
    }
  }

  return (
    <div className="resident-transition-backdrop" role="dialog" aria-modal="true" aria-labelledby="doctor-case-transfer-title">
      <section className="resident-transition-panel">
        <header className="resident-transition-header">
          <div>
            <span className="resident-transition-eyebrow">Doctor case transfer</span>
            <h2 id="doctor-case-transfer-title">Transfer active cases from {sourceDoctorName}</h2>
          </div>
          <button type="button" onClick={onClose} disabled={submitting} aria-label="Close doctor case transfer">
            Close
          </button>
        </header>

        <div className="resident-transition-body">
          <div className="resident-transition-scope" role="note">
            <strong>{activeCases.length} active synced {activeCases.length === 1 ? "case" : "cases"} included</strong>
            <span>
              Completed and archived cases are history and will not move
              {completedHistoryCount > 0
                ? ` (${completedHistoryCount} completed case${completedHistoryCount === 1 ? " stays" : "s stay"} with ${sourceDoctorName})`
                : ""}.
            </span>
          </div>

          <p className="resident-transition-routing-note">
            Ownership changes sync to the iPhone and web. Daily report routing follows the new provider when a matching synced doctor contact is available. The web app does not send notifications automatically.
          </p>

          {!result ? (
            <>
              <fieldset className="resident-transition-modes">
                <legend>How should these cases move?</legend>
                <label>
                  <input
                    type="radio"
                    name="doctor-case-transfer-mode"
                    value="all-to-one"
                    checked={mode === "all-to-one"}
                    onChange={() => selectMode("all-to-one")}
                  />
                  <span>
                    <strong>One doctor for all</strong>
                    <small>Send every active case to the same doctor.</small>
                  </span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="doctor-case-transfer-mode"
                    value="per-case"
                    checked={mode === "per-case"}
                    onChange={() => selectMode("per-case")}
                  />
                  <span>
                    <strong>Choose per case</strong>
                    <small>Assign a responsible doctor for each active case.</small>
                  </span>
                </label>
              </fieldset>

              <datalist id={targetListId}>
                {availableTargets.map((name) => <option key={name} value={name} />)}
              </datalist>

              {mode === "all-to-one" ? (
                <div className="resident-transition-target-block">
                  <label>
                    New doctor for all active cases
                    <input
                      autoFocus
                      autoComplete="off"
                      list={targetListId}
                      value={allTarget}
                      onChange={(event) => setAllTarget(event.target.value)}
                      placeholder="Select or type a doctor name"
                    />
                  </label>
                  {allTargetRouting ? (
                    <p className={`resident-transition-contact resident-transition-contact--${allTargetRouting.tone}`}>
                      {allTargetRouting.text}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="resident-transition-case-list" aria-label="Active cases to reassign">
                  {activeCases.map((item) => {
                    const target = caseTargets[item.record.id] ?? "";
                    const routing = contactRoutingText(target, doctorContacts);
                    return (
                      <article className="resident-transition-case" key={item.record.id}>
                        <div className="resident-transition-case-copy">
                          <strong>{caseLabel(item)}</strong>
                          <span>
                            {item.record.patientIdentifier} · {item.record.caseType} · {item.record.status} · Assigned as {item.record.providerName}
                          </span>
                        </div>
                        <label>
                          New doctor for {caseLabel(item)}
                          <input
                            autoComplete="off"
                            list={targetListId}
                            value={target}
                            onChange={(event) =>
                              setCaseTargets((current) => ({ ...current, [item.record.id]: event.target.value }))
                            }
                            placeholder="Select or type a doctor name"
                          />
                        </label>
                        {routing ? (
                          <p className={`resident-transition-contact resident-transition-contact--${routing.tone}`}>
                            {routing.text}
                          </p>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              )}

              {invalidAssignments.length > 0 ? (
                <p className="resident-transition-validation" role="status">
                  Choose a new doctor for every active case. The departing doctor cannot remain the assignee.
                </p>
              ) : null}
            </>
          ) : (
            <div className="resident-transition-result" role="status" aria-live="polite">
              <strong>Transfer processed</strong>
              <span>{result.moved} {result.moved === 1 ? "case" : "cases"} moved.</span>
              {result.conflicted > 0 ? (
                <span>{result.conflicted} {result.conflicted === 1 ? "case changed" : "cases changed"} elsewhere and did not move. Reopen the transfer after the case list refreshes to retry.</span>
              ) : null}
              {result.failed > 0 ? (
                <span>{result.failed} {result.failed === 1 ? "case failed" : "cases failed"} to update. Reopen the transfer after the case list refreshes to retry.</span>
              ) : null}
              <SupportReference details={result.support} />
              {result.refreshStatus === "pending" ? (
                <span>A newer case-list refresh is still finishing. Use Refresh before retrying any case.</span>
              ) : null}
              {result.refreshStatus === "failed" ? (
                <span>The updates were processed, but the case list could not refresh. Close this window and use Refresh before retrying.</span>
              ) : null}
            </div>
          )}
        </div>

        <footer className="resident-transition-actions">
          {result ? (
            <button type="button" className="primary-button" onClick={onClose}>Done</button>
          ) : (
            <>
              <button type="button" onClick={onClose} disabled={submitting}>Cancel</button>
              <button type="button" className="primary-button" disabled={!canSubmit} onClick={submit}>
                {submitting ? "Transferring…" : `Transfer ${activeCases.length} active ${activeCases.length === 1 ? "case" : "cases"}`}
              </button>
            </>
          )}
        </footer>
      </section>
    </div>
  );
}
