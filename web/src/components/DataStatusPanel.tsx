import { StatusPill } from "./StatusPill";
import { hasCdlQualityIssues, isOpenCdlCase, isOverdueAtCdl } from "../domain/cdlCaseMetrics";
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseSyncEnvelope, HealthResponse, IPhoneDashboardSnapshot } from "../types";

function formatSidebarDate(value: string | null | undefined): string {
  if (!value) {
    return "Not synced";
  }
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
    new Date(value)
  );
}

function signedCountDelta(label: string, sourceValue: number, webValue: number): string | null {
  const delta = sourceValue - webValue;
  if (delta === 0) return null;
  const direction = delta > 0 ? "more" : "fewer";
  return `${Math.abs(delta)} ${direction} ${label}`;
}

export function DataStatusPanel({
  cases,
  health,
  stale,
  lastRefreshedAt,
  turnaroundSettings,
  iphoneDashboardSnapshot,
  webBuildLabel
}: {
  cases: CDLCaseSyncEnvelope[];
  health: HealthResponse | null;
  stale: boolean;
  lastRefreshedAt: string | null;
  turnaroundSettings: CdlTurnaroundRuleSettings;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  webBuildLabel: string;
}) {
  const openCases = cases.filter(isOpenCdlCase);
  const overdue = openCases.filter((item) => isOverdueAtCdl(item, new Date(), turnaroundSettings));
  const needsReview = openCases.filter(hasCdlQualityIssues);
  const newestCaseUpdate = [...cases].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))[0]?.sync.updatedAt ?? null;
  const iphoneCounts = iphoneDashboardSnapshot?.counts ?? null;
  const cdlDeltas = iphoneCounts
    ? [
        signedCountDelta("open", iphoneCounts.casesOpen, openCases.length),
        signedCountDelta("overdue", iphoneCounts.overdueCases, overdue.length),
        signedCountDelta("review", iphoneCounts.reviewQueue, needsReview.length)
      ].filter((item): item is string => item !== null)
    : [];
  const syncSummary = !iphoneCounts
    ? "Phone capture pending"
    : cdlDeltas.length
      ? cdlDeltas.slice(0, 2).join("; ")
      : "Counts aligned";
  const summaryStatus = cdlDeltas.length
    ? `Counts differ: ${syncSummary}`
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
          <small className="sidebar-data-status-note">Sync: {syncSummary}</small>
        </div>
      </details>
    </aside>
  );
}
