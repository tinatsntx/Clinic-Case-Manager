import { StatusPill } from "./StatusPill";
import { hasCdlQualityIssues, isOpenCdlCase } from "../domain/cdlCaseMetrics";
import type { CurrentOverdueResolution } from "../domain/cdlOverdueSource";
import type { CDLCaseSyncEnvelope, HealthResponse, IPhoneDashboardSnapshot } from "../types";

function formatSidebarDate(value: string | null | undefined): string {
  if (!value) {
    return "Not synced";
  }
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
    new Date(value)
  );
}

function countSourceComparison(label: string, phoneValue: number, webValue: number): string | null {
  if (phoneValue === webValue) return null;
  return `${label} ${phoneValue} phone / ${webValue} web`;
}

export function DataStatusPanel({
  cases,
  health,
  stale,
  lastRefreshedAt,
  iphoneDashboardSnapshot,
  currentOverdue,
  webBuildLabel
}: {
  cases: CDLCaseSyncEnvelope[];
  health: HealthResponse | null;
  stale: boolean;
  lastRefreshedAt: string | null;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  currentOverdue: CurrentOverdueResolution;
  webBuildLabel: string;
}) {
  const openCases = cases.filter(isOpenCdlCase);
  const needsReview = openCases.filter(hasCdlQualityIssues);
  const newestCaseUpdate = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))[0]?.sync.updatedAt ?? null;
  const iphoneCounts = iphoneDashboardSnapshot?.counts ?? null;
  const overdueComparison =
    currentOverdue.mode === "iphone_exact"
      ? !currentOverdue.countInvariantMatches
        ? "overdue snapshot count is inconsistent"
        : currentOverdue.unavailableCount
          ? `overdue ${currentOverdue.rows.length} of ${currentOverdue.headlineCount} rows still active${currentOverdue.missingCount ? `; ${currentOverdue.missingCount} missing` : ""}${currentOverdue.noLongerOpenCount ? `; ${currentOverdue.noLongerOpenCount} no longer open` : ""}`
          : null
      : currentOverdue.mode === "iphone_count_only"
        ? `overdue ${currentOverdue.phoneCount} phone count only / ${currentOverdue.webEstimateRows.length} web estimate`
        : null;
  const countComparisons = iphoneCounts
    ? [
        countSourceComparison("open", iphoneCounts.casesOpen, openCases.length),
        overdueComparison,
        countSourceComparison("review", iphoneCounts.reviewQueue, needsReview.length)
      ].filter((item): item is string => item !== null)
    : [];
  const syncSummary = !iphoneCounts
    ? "Phone capture pending"
    : countComparisons.length
      ? countComparisons.slice(0, 2).join("; ")
      : currentOverdue.mode === "iphone_exact"
        ? "Exact overdue rows aligned"
        : "Counts aligned";
  const summaryStatus = countComparisons.length
    ? "Phone and web are out of sync"
    : stale
      ? "Refresh recommended"
      : "Current view";

  return (
    <aside className="sidebar-data-status" aria-label="Data status">
      <details className="sidebar-data-status-disclosure">
        <summary>
          <span>
            <strong>Data status</strong>
            <small>{summaryStatus}</small>
          </span>
          <StatusPill tone={health?.ok ? "good" : "danger"}>{health?.ok ? "Online" : "Unavailable"}</StatusPill>
        </summary>
        <div className="sidebar-data-status-details">
          <dl className="sidebar-data-status-list">
            <div>
              <dt>Web</dt>
              <dd>{formatSidebarDate(lastRefreshedAt)}</dd>
            </div>
            <div>
              <dt>Web build</dt>
              <dd>{webBuildLabel}</dd>
            </div>
            <div>
              <dt>Phone capture</dt>
              <dd>{formatSidebarDate(iphoneDashboardSnapshot?.capturedAt)}</dd>
            </div>
            <div>
              <dt>CDL row</dt>
              <dd>{formatSidebarDate(newestCaseUpdate)}</dd>
            </div>
          </dl>
          <small className="sidebar-data-status-note">
            {countComparisons.length
              ? "Phone and web are out of sync — review the differences in Sync Review."
              : `Sync: ${syncSummary}`}
          </small>
        </div>
      </details>
    </aside>
  );
}
