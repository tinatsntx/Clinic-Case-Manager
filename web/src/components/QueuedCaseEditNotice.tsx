import { useContext, useState } from "react";
import { ApiError } from "../api/client";
import { ClinicSessionOwnership, useMountedOwnership } from "../auth/clinicSessionOwnership";
import { fieldLabel } from "../domain/caseActivityLabels";
import type { QueuedUpdate } from "../offline/caseOutbox";
import type { CDLCaseRecord, CDLCaseSyncEnvelope } from "../types";

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function CaseEditValues({ saved, draft, source }: {
  saved: CDLCaseRecord;
  draft: CDLCaseRecord;
  source: "Server" | "Queued edit";
}) {
  const fields = new Set([...Object.keys(draft), ...Object.keys(saved)] as (keyof CDLCaseRecord)[]);
  const differences = [...fields].filter((key) => key !== "id" && JSON.stringify(saved[key]) !== JSON.stringify(draft[key]));
  const title = source === "Server" ? "Latest server values" : "Queued edit values";
  return (
    <section className="queued-case-edit-values" aria-label={title}>
      <h3>{title}</h3>
      {differences.length ? (
        <table>
          <thead><tr><th scope="col">Field</th><th scope="col">{source}</th><th scope="col">My edit</th></tr></thead>
          <tbody>
            {differences.map((key) => (
              <tr key={key}><th scope="row">{fieldLabel(key)}</th><td>{displayValue(saved[key])}</td><td>{displayValue(draft[key])}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p>{source === "Server" ? "The latest server values match your queued edit." : "The queued values match your form."}</p>}
    </section>
  );
}

export function QueuedCaseEditNotice({
  item, replayAvailable, reviewing, onReview, onKeepEditing, loadServer, onChange
}: {
  item: QueuedUpdate;
  reviewing: boolean;
  replayAvailable: boolean;
  onReview: () => void;
  onKeepEditing: () => void;
  loadServer: () => Promise<CDLCaseSyncEnvelope>;
  onChange: (action: "remove" | "deleted" | "restore" | number) => Promise<boolean>;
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
        if (item.status === "deleted" || item.status === "rejected") {
          setError("The case is still unavailable on the server. Your edit is still saved here.");
        } else if (!await onChange("deleted") && current()) {
          setError("This queued edit changed. Review it again before continuing.");
        }
        return;
      }
      if (item.status === "deleted" && !await onChange("restore")) {
        if (current()) setError("This queued edit changed. Review it again before continuing.");
        return;
      }
      if (current()) setServer(latest);
    } catch {
      if (current()) setError("Review could not be completed. Your edit is still saved here.");
    } finally {
      if (current()) setBusy(false);
    }
  }

  const local = item.envelope.record;
  const latest = reviewing ? server?.record : undefined;
  const pending = item.status === "pending";
  const deleted = item.status === "deleted";
  const rejected = item.status === "rejected";

  return (
    <section className="queued-case-edit" aria-label="Queued case edit">
      <p role="status">
        {!reviewing ? <><strong>{local.patientIdentifier}</strong>{" "}</> : null}
        {pending ? (replayAvailable ? "Saved on this computer, will sync when online"
          : "Saved in this browser. Sending requires Web Locks in this browser profile.")
          : deleted ? "The case was deleted on the server. Your queued edit is still saved here."
          : rejected ? "The server did not accept your queued edit. Your edit is still saved here."
          : "The case changed on the server. Your queued edit needs review."}
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {latest ? <CaseEditValues saved={latest} draft={local} source="Server" /> : null}
      {!reviewing ? <button type="button" onClick={onReview}>Review</button> : null}
      {deleted || rejected ? (
        <div className="queued-case-edit-actions">
          {reviewing ? <button type="button" disabled={busy} onClick={() => void reloadLatest()}>Reload latest</button> : null}
          <button type="button" disabled={busy} onClick={() => void apply("remove")}>Discard edit</button>
        </div>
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
