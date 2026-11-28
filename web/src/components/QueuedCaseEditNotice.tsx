import { useContext, useState } from "react";
import { ApiError } from "../api/client";
import { ClinicSessionOwnership, useMountedOwnership } from "../auth/clinicSessionOwnership";
import { fieldLabel } from "../domain/caseActivityLabels";
import type { QueuedUpdate } from "../offline/caseOutbox";
import type { CDLCaseSyncEnvelope } from "../types";

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function QueuedCaseEditNotice({
  item, reviewing, onReview, onKeepEditing, loadServer, onChange
}: {
  item: QueuedUpdate;
  reviewing: boolean;
  onReview: () => void;
  onKeepEditing: () => void;
  loadServer: () => Promise<CDLCaseSyncEnvelope>;
  onChange: (action: "remove" | "deleted" | number) => Promise<boolean>;
}) {
  const ownsScope = useContext(ClinicSessionOwnership);
  const isMounted = useMountedOwnership();
  const [server, setServer] = useState<CDLCaseSyncEnvelope | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = () => isMounted() && ownsScope();

  async function apply(action: "remove" | "deleted" | number) {
    if (!current() || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!await onChange(action) && current()) {
        setServer(null);
        setError("This queued edit changed. Review it again before continuing.");
      }
    } catch {
      if (current()) setError("The queued edit could not be changed. Try again.");
    } finally {
      if (current()) setBusy(false);
    }
  }

  async function reloadLatest() {
    if (!current() || busy) return;
    setBusy(true);
    setServer(null);
    setError(null);
    try {
      const latest = await loadServer().catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      });
      if (!current()) return;
      if (!latest || latest.sync.deletedAt) {
        if (!await onChange("deleted") && current()) {
          setError("This queued edit changed. Review it again before continuing.");
        }
      } else {
        setServer(latest);
      }
    } catch {
      if (current()) setError("Review could not be completed. Your edit is still saved here.");
    } finally {
      if (current()) setBusy(false);
    }
  }

  const local = item.envelope.record;
  const latest = reviewing ? server?.record : undefined;
  const fields = new Set([...Object.keys(local), ...Object.keys(latest ?? {})] as (keyof typeof local)[]);
  const differences = latest ? [...fields].filter((key) => key !== "id" && JSON.stringify(latest[key]) !== JSON.stringify(local[key])) : [];
  const pending = item.status === "pending";
  const deleted = item.status === "deleted";

  return (
    <section className="queued-case-edit" aria-label="Queued case edit">
      <p role="status">
        {!reviewing ? <><strong>{local.patientIdentifier}</strong>{" "}</> : null}
        {pending ? "Saved on this computer, will sync when online"
          : deleted ? "The case was deleted on the server. Your queued edit is still saved here."
          : "The case changed on the server. Your queued edit needs review."}
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {latest ? (
        <section className="queued-case-edit-values" aria-label="Latest server values">
          <h3>Latest server values</h3>
          {differences.length ? (
            <table>
              <thead><tr><th scope="col">Field</th><th scope="col">Server</th><th scope="col">My edit</th></tr></thead>
              <tbody>
                {differences.map((key) => (
                  <tr key={key}><th scope="row">{fieldLabel(key)}</th><td>{displayValue(latest[key])}</td><td>{displayValue(local[key])}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p>The latest server values match your queued edit.</p>}
        </section>
      ) : null}
      {!reviewing ? <button type="button" onClick={onReview}>Review</button> : null}
      {deleted ? (
        <button type="button" disabled={busy} onClick={() => void apply("remove")}>Discard edit</button>
      ) : !pending && reviewing ? (
        <div className="queued-case-edit-actions">
          <button type="button" disabled={busy} onClick={() => void reloadLatest()}>Reload latest</button>
          <button type="button" disabled={busy} onClick={() => { setServer(null); onKeepEditing(); }}>Keep editing</button>
          <button type="button" disabled={busy || !server} onClick={() => { if (server) void apply(server.sync.syncVersion); }}>Keep my edit</button>
          <button type="button" disabled={busy} onClick={() => void apply("remove")}>Use the server version</button>
        </div>
      ) : null}
    </section>
  );
}
