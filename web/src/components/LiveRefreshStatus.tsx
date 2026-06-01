import { RefreshCcw } from "lucide-react";

export type LiveRefreshState = "idle" | "refreshing" | "failed";

function formatLastRefresh(value: string | null): string {
  if (!value) {
    return "Not refreshed yet";
  }
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export function LiveRefreshStatus({
  lastRefreshedAt,
  state,
  pollingEnabled,
  pendingUpdate,
  onRefresh
}: {
  lastRefreshedAt: string | null;
  state: LiveRefreshState;
  pollingEnabled: boolean;
  pendingUpdate: boolean;
  onRefresh: () => void;
}) {
  const statusText =
    state === "refreshing"
      ? "Refreshing..."
      : state === "failed"
        ? "Could not refresh. Showing last loaded data."
        : pendingUpdate
          ? "New updates available"
          : `Last refreshed: ${formatLastRefresh(lastRefreshedAt)}`;

  return (
    <div className="live-refresh-panel" aria-live="polite">
      <span>{statusText}</span>
      <small>{pollingEnabled ? "Live refresh on" : "Live refresh off"}</small>
      <button title="Refresh now" onClick={onRefresh} disabled={state === "refreshing"}>
        <RefreshCcw size={18} /> Refresh now
      </button>
    </div>
  );
}
