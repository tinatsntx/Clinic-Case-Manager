import { useContext, useState } from "react";
import { ClinicSessionOwnership, useMountedOwnership } from "../auth/clinicSessionOwnership";
import { fieldLabel } from "../domain/caseActivityLabels";
import type { QueuedUpdate } from "../offline/caseOutbox";
import type { CDLCaseRecord } from "../types";

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function QueuedCaseEditNotice({ item, pendingReplay, replayAvailable, reviewing, server, onReview, onDiscard }: {
  item: QueuedUpdate;
  pendingReplay: boolean;
  replayAvailable: boolean;
  reviewing: boolean;
  server?: CDLCaseRecord;
  onReview: () => void;
  onDiscard: () => Promise<boolean>;
}) {
  const ownsScope = useContext(ClinicSessionOwnership);
  const isMounted = useMountedOwnership();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = () => isMounted() && ownsScope();

  async function discard() {
    if (!current() || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!await onDiscard() && current()) setError("This queued edit changed. Review it again before discarding.");
    } catch {
      if (current()) setError("The queued edit could not be discarded. Try again.");
    } finally {
      if (current()) setBusy(false);
    }
  }

  const local = item.envelope.record;
  const fields = new Set([...(server ? Object.keys(server) : []), ...Object.keys(local)] as (keyof CDLCaseRecord)[]);
  const differences = [...fields].filter((key) => key !== "id" &&
    (!server || JSON.stringify(server[key]) !== JSON.stringify(local[key])));

  return (
    <section className="queued-case-edit" aria-label="Queued case edit">
      <p role="status">
        <strong>{local.patientIdentifier}</strong>{" "}
        {pendingReplay ? (replayAvailable ? "Saved on this computer, will sync when online"
          : "Saved in this browser. Sending requires Web Locks in this browser profile.")
          : "This saved edit is held on this computer and will not be sent. Discard it before changing the case."}
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {reviewing ? (
        <section className="queued-case-edit-values" aria-label="Queued edit values">
          <h3>Queued edit values</h3>
          {differences.length > 0 ? (
            <table>
              <thead><tr><th scope="col">Field</th>{server ? <th scope="col">Server</th> : null}<th scope="col">Saved edit</th></tr></thead>
              <tbody>
                {differences.map((key) => (
                  <tr key={key}><th scope="row">{fieldLabel(key)}</th>{server ? <td>{displayValue(server[key])}</td> : null}<td>{displayValue(local[key])}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p>The server values match the saved edit.</p>}
        </section>
      ) : <button type="button" onClick={onReview}>Review</button>}
      {!pendingReplay ? (
        <div className="queued-case-edit-actions">
          <button type="button" disabled={busy} onClick={() => void discard()}>Discard edit</button>
        </div>
      ) : null}
    </section>
  );
}
