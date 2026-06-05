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
      ? "Refreshing web data..."
      : state === "failed"
        ? "Could not refresh web data. Showing last loaded data."
        : pendingUpdate
          ? "New web updates available"
          : `Web data fetched: ${formatLastRefresh(lastRefreshedAt)}`;

  return (
    <div className="live-refresh-panel" aria-live="polite">
      <span>{statusText}</span>
      <small>{pollingEnabled ? "Live web refresh on" : "Live web refresh off"}</small>
      <button title="Refresh web data" onClick={onRefresh} disabled={state === "refreshing"}>
        <RefreshCcw size={18} /> Refresh web data
      </button>
    </div>
  );
}
