import { AlertTriangle } from "lucide-react";
import type { DeviceWriteConflict } from "../api/client";

export function RecordConflictActions({
  record, conflict, busy, onReload, onKeepEditing, onRestore, onDiscard
}: {
  record: string;
  conflict: DeviceWriteConflict;
  busy: boolean;
  onReload: () => void;
  onKeepEditing: () => void;
  onRestore?: () => void;
  onDiscard?: () => void;
}) {
  return (
    <div className="conflict-panel" role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <span>{conflict.deleted
        ? `This ${record} was deleted elsewhere. Your changes are still in the form.`
        : `Sync conflict. This ${record} changed on the server. Your changes are still in the form. Reload the latest version before saving.`}</span>
      <button type="button" disabled={busy} onClick={onReload}>Reload latest</button>
      <button type="button" disabled={busy} onClick={onKeepEditing}>Keep editing</button>
      {conflict.deleted && onDiscard ? <button type="button" disabled={busy} onClick={onDiscard}>Discard edit</button> : null}
      {onRestore ? <button type="button" disabled={busy} onClick={onRestore}>Restore {record}</button> : null}
    </div>
  );
}
