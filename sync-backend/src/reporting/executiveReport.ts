/**
 * Backend executive report metrics builder.
 *
 * Goal 8 engine ladder step 3: a route-free port of
 * `web/src/domain/executiveReportMetrics.ts` (plus the quality checks from
 * `cdlCaseMetrics.ts`) over backend `CDLCaseSyncEnvelope` rows and the
 * optional iPhone dashboard snapshot. All period and date math runs on
 * clinic-local day keys with an explicit IANA timezone, so a UTC server
 * produces the same report a clinic-local browser would.
 *
 * Intentional differences from the web engine, both date-level rather than
 * instant-level: quality-check date ordering compares clinic-local day keys,
 * and date labels use fixed English month abbreviations for deterministic
 * server output.
 */

import type { CDLCaseRecord, CDLCaseSyncEnvelope, IPhoneDashboardSnapshot } from "../types";
import {
  DEFAULT_CLINIC_TIME_ZONE,
  addDays,
  clinicDayKeyFromIso,
  dayKey,
  parseDayKey
} from "./businessDays";
import {
  buildTurnaroundContext,
  caseTypeDisplayLabel,
  isOpenCdlCase,
  isOverdueAtCdl,
  observedTurnaroundWorkdays,
  type TurnaroundEvaluationContext
} from "./cdlTurnaround";

export type ExecutiveReportPeriod = "week" | "month" | "quarter" | "year";

export interface ExecutiveReportOptions {
  period: ExecutiveReportPeriod;
  /** Clinic-local report day as `YYYY-MM-DD`, or an ISO instant converted via the timezone. */
  asOfDate: string;
  timeZone?: string;
}

export interface ExecutiveReportMetric {
  label: string;
  value: string;
  note: string;
  source: "synced_cdl_rows" | "iphone_snapshot" | "mixed";
  tone?: "default" | "good" | "warn" | "danger";
}

export interface ExecutiveReportSummaryRow {
  label: string;
  value: string;
  note: string;
}

export interface ExecutiveReportProviderWorkload {
  providerName: string;
  open: number;
  overdue: number;
  review: number;
}

export interface ExecutiveReport {
  period: ExecutiveReportPeriod;
  periodLabel: string;
  periodStartLabel: string;
  periodEndLabel: string;
  periodStartDayKey: string;
  periodEndDayKey: string;
  metrics: ExecutiveReportMetric[];
  cdlSummary: ExecutiveReportSummaryRow[];
  labSummary: ExecutiveReportSummaryRow[];
  caseTypeMix: ExecutiveReportSummaryRow[];
  providerWorkload: ExecutiveReportProviderWorkload[];
  actions: string[];
  textBody: string;
}

interface PeriodRange {
  startKey: string;
  endKey: string;
}

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function periodTitle(period: ExecutiveReportPeriod): string {
  const labels: Record<ExecutiveReportPeriod, string> = {
    week: "Week",
    month: "Month",
    quarter: "Quarter",
    year: "Year"
  };
  return labels[period];
}

export function toDateLabel(key: string): string {
  const parts = parseDayKey(key);
  if (!parts) return key;
  return `${MONTH_LABELS[parts.month - 1]} ${parts.day}, ${parts.year}`;
}

function weekdayOf(key: string): number {
  const parts = parseDayKey(key);
  if (!parts) throw new RangeError(`Invalid day key: ${key}`);
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

export function periodRange(period: ExecutiveReportPeriod, asOfDayKey: string): PeriodRange {
  const parts = parseDayKey(asOfDayKey);
  if (!parts) throw new RangeError(`Invalid as-of day key: ${asOfDayKey}`);
  if (period === "week") {
    const day = weekdayOf(asOfDayKey);
    const mondayOffset = day === 0 ? -6 : 1 - day;
    return { startKey: addDays(asOfDayKey, mondayOffset), endKey: asOfDayKey };
  }
  if (period === "month") {
    return { startKey: dayKey({ year: parts.year, month: parts.month, day: 1 }), endKey: asOfDayKey };
  }
  if (period === "quarter") {
    const quarterStartMonth = Math.floor((parts.month - 1) / 3) * 3 + 1;
    return { startKey: dayKey({ year: parts.year, month: quarterStartMonth, day: 1 }), endKey: asOfDayKey };
  }
  return { startKey: dayKey({ year: parts.year, month: 1, day: 1 }), endKey: asOfDayKey };
}

function isInRange(value: string | null | undefined, range: PeriodRange, timeZone: string): boolean {
  const key = clinicDayKeyFromIso(value, timeZone);
  if (!key) return false;
  return key >= range.startKey && key <= range.endKey;
}

function isOnOrBefore(value: string | null | undefined, endKey: string, timeZone: string): boolean {
  const key = clinicDayKeyFromIso(value, timeZone);
  return Boolean(key && key <= endKey);
}

function returnedAt(item: CDLCaseSyncEnvelope): string | null {
  return item.record.receivedFromCdlAt ?? item.record.completedAt;
}

function percent(numerator: number, denominator: number): string {
  if (!denominator) return "--";
  return `${Math.round((numerator / denominator) * 100)}%`;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function averageLabel(value: number | null): string {
  return value === null ? "--" : `${value.toFixed(1)} workdays`;
}

function sourceLabel(source: ExecutiveReportMetric["source"]): string {
  if (source === "iphone_snapshot") return "latest iPhone snapshot";
  if (source === "mixed") return "synced CDL rows + latest iPhone snapshot";
  return "synced CDL rows";
}

function normalizedText(value: string | null): string {
  return (value ?? "").trim();
}

function isWalkoverDeliveryMode(value: string | null): boolean {
  const normalizedMode = normalizedText(value).toLowerCase();
  return (
    normalizedMode === "walk-over" ||
    normalizedMode === "walkover" ||
    normalizedMode === "walk over" ||
    normalizedMode === "hand-carry" ||
    normalizedMode === "hand carry"
  );
}

function isQueuedWalkover(record: CDLCaseRecord): boolean {
  return (
    isWalkoverDeliveryMode(record.deliveryMode) &&
    record.nextWalkoverDate !== null &&
    record.sentToCdlAt === null &&
    record.receivedFromCdlAt === null
  );
}

/**
 * Port of the web `hasCdlQualityIssues` checks. Date-ordering checks compare
 * clinic-local day keys instead of raw instants.
 */
export function hasCdlQualityIssues(
  item: CDLCaseSyncEnvelope,
  timeZone: string = DEFAULT_CLINIC_TIME_ZONE
): boolean {
  if (item.record.needsReview) {
    return true;
  }

  const record = item.record;
  const patientIdentifier = normalizedText(record.patientIdentifier);
  const providerName = normalizedText(record.providerName);
  const doctorCaseId = normalizedText(record.doctorCaseId);
  const product = normalizedText(record.product);
  const caseType = normalizedText(record.caseType);
  const direction = normalizedText(record.direction).toLowerCase();

  if (!patientIdentifier) return true;
  if (patientIdentifier.toUpperCase().startsWith("LAST,") || patientIdentifier.toUpperCase().includes("UNKNOWN")) return true;
  if (!providerName || providerName.toUpperCase() === "DR") return true;
  if (!doctorCaseId) return true;
  if (!product && !caseType) return true;
  if (record.requestedReturnDate === null) return true;

  if (direction === "outgoing" && record.sentToCdlAt === null && !isQueuedWalkover(record)) return true;
  if (direction === "incoming" && record.receivedFromCdlAt === null) return true;

  const sentKey = clinicDayKeyFromIso(record.sentToCdlAt, timeZone);
  const requestedKey = clinicDayKeyFromIso(record.requestedReturnDate, timeZone);
  const receivedKey = clinicDayKeyFromIso(record.receivedFromCdlAt, timeZone);

  if (sentKey && requestedKey && requestedKey < sentKey) return true;
  if (sentKey && receivedKey && receivedKey < sentKey) return true;

  return false;
}

function topCaseTypeMix(rows: CDLCaseSyncEnvelope[]): ExecutiveReportSummaryRow[] {
  const counts = new Map<string, number>();
  for (const item of rows) {
    const label = caseTypeDisplayLabel(item.record.caseType);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([label, value]) => ({
      label,
      value: String(value),
      note: "Created during the selected period"
    }));
}

function providerWorkload(
  rows: CDLCaseSyncEnvelope[],
  overdue: CDLCaseSyncEnvelope[],
  reviewIds: ReadonlySet<string>
): ExecutiveReportProviderWorkload[] {
  const overdueIds = new Set(overdue.map((item) => item.record.id));
  const providers = new Map<string, ExecutiveReportProviderWorkload>();
  for (const item of rows) {
    const providerName = item.record.providerName.trim() || "Unassigned provider";
    const current = providers.get(providerName) ?? { providerName, open: 0, overdue: 0, review: 0 };
    current.open += 1;
    if (overdueIds.has(item.record.id)) current.overdue += 1;
    if (reviewIds.has(item.record.id)) current.review += 1;
    providers.set(providerName, current);
  }
  return [...providers.values()]
    .sort(
      (a, b) =>
        b.overdue - a.overdue || b.review - a.review || b.open - a.open || a.providerName.localeCompare(b.providerName)
    )
    .slice(0, 5);
}

function actionList({
  overdueCount,
  reviewCount,
  onTimeRate,
  snapshot
}: {
  overdueCount: number;
  reviewCount: number;
  onTimeRate: string;
  snapshot: IPhoneDashboardSnapshot | null;
}): string[] {
  const actions: string[] = [];
  if (overdueCount) {
    actions.push(
      `Follow up on ${overdueCount} overdue CDL ${overdueCount === 1 ? "case" : "cases"} before the next patient-facing visit.`
    );
  }
  if (reviewCount) {
    actions.push(
      `Clear ${reviewCount} quality-review ${reviewCount === 1 ? "row" : "rows"} so doctor reports and CDL requests do not carry stale gaps.`
    );
  }
  if (onTimeRate !== "--") {
    actions.push(`Use the on-time return rate (${onTimeRate}) when setting expectations for requested return dates.`);
  }
  if (snapshot) {
    actions.push(`Treat in-house lab counts as latest iPhone snapshot only until row-level lab sync is approved.`);
  }
  if (!actions.length) {
    actions.push("No immediate executive action is indicated by the synced CDL rows for this period.");
  }
  return actions;
}

export function buildExecutiveReport(
  cases: CDLCaseSyncEnvelope[],
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null,
  turnaroundSettings: unknown,
  options: ExecutiveReportOptions
): ExecutiveReport {
  const timeZone = options.timeZone ?? DEFAULT_CLINIC_TIME_ZONE;
  const asOfKey = clinicDayKeyFromIso(options.asOfDate, timeZone);
  if (!asOfKey) throw new RangeError(`Invalid asOfDate: ${options.asOfDate}`);
  const range = periodRange(options.period, asOfKey);
  const turnaroundContext: TurnaroundEvaluationContext = buildTurnaroundContext(cases, turnaroundSettings, timeZone);

  const activeRows = cases.filter((item) => item.sync.deletedAt === null);
  const createdRows = activeRows.filter((item) => isInRange(item.record.caseDate, range, timeZone));
  const receivedRows = activeRows.filter((item) => isInRange(item.record.receivedFromCdlAt, range, timeZone));
  const completedRows = activeRows.filter(
    (item) => item.record.status === "completed" && isInRange(returnedAt(item), range, timeZone)
  );
  const openRows = activeRows.filter((item) => isOpenCdlCase(item) && isOnOrBefore(item.record.caseDate, range.endKey, timeZone));
  const overdueRows = openRows.filter((item) => isOverdueAtCdl(item, range.endKey, turnaroundContext));
  const reviewRows = openRows.filter((item) => hasCdlQualityIssues(item, timeZone));
  const reviewRowIds = new Set(reviewRows.map((item) => item.record.id));
  const returnSamples: CDLCaseSyncEnvelope[] = [];
  const onTimeRows: CDLCaseSyncEnvelope[] = [];
  const lateRows: CDLCaseSyncEnvelope[] = [];
  for (const item of activeRows) {
    const returnedKey = clinicDayKeyFromIso(returnedAt(item), timeZone);
    if (!returnedKey || returnedKey < range.startKey || returnedKey > range.endKey) continue;
    const requestedKey = clinicDayKeyFromIso(item.record.requestedReturnDate, timeZone);
    if (!requestedKey) continue;
    returnSamples.push(item);
    if (returnedKey <= requestedKey) {
      onTimeRows.push(item);
    } else {
      lateRows.push(item);
    }
  }
  const turnaroundValues = completedRows
    .map((item) => observedTurnaroundWorkdays(item.record, timeZone))
    .filter((value): value is number => value !== null);
  const averageTurnaround = average(turnaroundValues);
  const digitalRows = createdRows.filter((item) => item.record.digitalCase === true);
  const completionRate = percent(completedRows.length, createdRows.length);
  const onTimeRate = percent(onTimeRows.length, returnSamples.length);
  const digitalRate = percent(digitalRows.length, createdRows.length);
  const labOpen = iphoneDashboardSnapshot?.counts.inHouseLab ?? null;
  const labOverdue = iphoneDashboardSnapshot?.counts.overdueLab ?? null;

  const metrics: ExecutiveReportMetric[] = [
    {
      label: "Created",
      value: String(createdRows.length),
      note: `${periodTitle(options.period)} CDL rows`,
      source: "synced_cdl_rows"
    },
    {
      label: "Completed",
      value: String(completedRows.length),
      note: "Returned or closed in period",
      source: "synced_cdl_rows",
      tone: completedRows.length ? "good" : "default"
    },
    {
      label: "Completion Rate",
      value: completionRate,
      note: "Completed / created in period",
      source: "synced_cdl_rows",
      tone: completionRate === "--" ? "default" : "good"
    },
    {
      label: "Open Backlog",
      value: String(openRows.length),
      note: "Current open synced rows",
      source: "synced_cdl_rows",
      tone: openRows.length ? "warn" : "good"
    },
    {
      label: "Overdue Work",
      value: String(overdueRows.length),
      note: "Past configured CDL rule",
      source: "synced_cdl_rows",
      tone: overdueRows.length ? "danger" : "good"
    },
    {
      label: "Review Load",
      value: String(reviewRows.length),
      note: "Quality-review rows",
      source: "synced_cdl_rows",
      tone: reviewRows.length ? "warn" : "good"
    },
    {
      label: "On-Time Returns",
      value: onTimeRate,
      note: `${onTimeRows.length} on time, ${lateRows.length} late`,
      source: "synced_cdl_rows",
      tone: lateRows.length ? "warn" : returnSamples.length ? "good" : "default"
    },
    {
      label: "Avg Turnaround",
      value: averageLabel(averageTurnaround),
      note: `${turnaroundValues.length} completed sample ${turnaroundValues.length === 1 ? "row" : "rows"}`,
      source: "synced_cdl_rows"
    },
    {
      label: "Digital Mix",
      value: digitalRate,
      note: `${digitalRows.length} digital period ${digitalRows.length === 1 ? "row" : "rows"}`,
      source: "synced_cdl_rows"
    },
    {
      label: "In-House Lab",
      value: labOpen === null ? "--" : String(labOpen),
      note: labOverdue === null ? "No iPhone snapshot" : `${labOverdue} overdue snapshot ${labOverdue === 1 ? "row" : "rows"}`,
      source: "iphone_snapshot",
      tone: labOverdue ? "danger" : labOpen ? "warn" : "default"
    }
  ];

  const cdlSummary: ExecutiveReportSummaryRow[] = [
    { label: "Received From CDL", value: String(receivedRows.length), note: "Synced returned rows in period" },
    { label: "Late Returns", value: String(lateRows.length), note: "Returned after requested return target" },
    { label: "Average Turnaround", value: averageLabel(averageTurnaround), note: "Business days from sent to returned" },
    { label: "Current At-Risk Rows", value: String(overdueRows.length + reviewRows.length), note: "Overdue plus review load" }
  ];
  const labSummary: ExecutiveReportSummaryRow[] = [
    {
      label: "Open Lab Work",
      value: labOpen === null ? "--" : String(labOpen),
      note: "Latest iPhone dashboard snapshot only"
    },
    {
      label: "Overdue Lab Work",
      value: labOverdue === null ? "--" : String(labOverdue),
      note: "Snapshot count; no row-level web history yet"
    }
  ];
  const providerRows = providerWorkload(openRows, overdueRows, reviewRowIds);
  const caseTypeRows = topCaseTypeMix(createdRows);
  const actions = actionList({
    overdueCount: overdueRows.length,
    reviewCount: reviewRows.length,
    onTimeRate,
    snapshot: iphoneDashboardSnapshot
  });
  const periodLabel = `${periodTitle(options.period)} ending ${toDateLabel(range.endKey)}`;
  const lines = [
    `CCM Executive Report - ${periodLabel}`,
    `Period: ${toDateLabel(range.startKey)} through ${toDateLabel(range.endKey)}`,
    "",
    "Source Labels",
    `- CDL metrics: synced CDL rows (${activeRows.length} active rows)`,
    `- Lab metrics: ${iphoneDashboardSnapshot ? "latest iPhone dashboard snapshot" : "no iPhone dashboard snapshot available"}`,
    "",
    "Leadership Metrics",
    ...metrics.map((metric) => `- ${metric.label}: ${metric.value} (${metric.note}; ${sourceLabel(metric.source)})`),
    "",
    "Recommended Actions",
    ...actions.map((action) => `- ${action}`),
    "",
    "Provider Workload",
    ...(providerRows.length
      ? providerRows.map((row) => `- ${row.providerName}: ${row.open} open, ${row.overdue} overdue, ${row.review} review`)
      : ["- No open provider workload in synced CDL rows."]),
    "",
    "Generated by Clinic Case Manager."
  ];

  return {
    period: options.period,
    periodLabel,
    periodStartLabel: toDateLabel(range.startKey),
    periodEndLabel: toDateLabel(range.endKey),
    periodStartDayKey: range.startKey,
    periodEndDayKey: range.endKey,
    metrics,
    cdlSummary,
    labSummary,
    caseTypeMix: caseTypeRows,
    providerWorkload: providerRows,
    actions,
    textBody: lines.join("\n")
  };
}
