import type { CDLCaseSyncEnvelope, IPhoneDashboardSnapshot } from "../types";
import { addDays } from "./businessDays";
import { clinicDayKey, endOfClinicDay } from "./clinicTime";
import { formatDisplayDate } from "../utils/dateFormat";
import { hasCdlQualityIssues, isOpenCdlCase, isOverdueAtCdl } from "./cdlCaseMetrics";
import { observedTurnaroundForCase, type CdlTurnaroundRuleSettings } from "./cdlTurnaroundPolicy";

export type ExecutiveReportPeriod = "week" | "month" | "quarter" | "year";

export interface ExecutiveReportOptions {
  period: ExecutiveReportPeriod;
  asOfDate: string;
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
  metrics: ExecutiveReportMetric[];
  cdlSummary: ExecutiveReportSummaryRow[];
  labSummary: ExecutiveReportSummaryRow[];
  caseTypeMix: ExecutiveReportSummaryRow[];
  providerWorkload: ExecutiveReportProviderWorkload[];
  actions: string[];
  textBody: string;
}

interface PeriodRange {
  start: string;
  end: string;
}

function periodTitle(period: ExecutiveReportPeriod): string {
  const labels: Record<ExecutiveReportPeriod, string> = {
    week: "Week",
    month: "Month",
    quarter: "Quarter",
    year: "Year"
  };
  return labels[period];
}

function toDateLabel(day: string): string {
  return formatDisplayDate(day, { dateOnly: { month: "short", day: "numeric", year: "numeric" } });
}

function periodRange(period: ExecutiveReportPeriod, asOfDate: string): PeriodRange {
  const end = clinicDayKey(asOfDate) || clinicDayKey(new Date());
  if (period === "week") {
    const weekday = new Date(end).getUTCDay();
    return { start: addDays(end, -((weekday + 6) % 7)), end };
  }
  if (period === "month") return { start: end.slice(0, 7) + "-01", end };
  const year = end.slice(0, 4);
  if (period === "quarter") {
    const month = Number(end.slice(5, 7));
    const quarterStart = ["01", "04", "07", "10"][Math.floor((month - 1) / 3)];
    return { start: year + "-" + quarterStart + "-01", end };
  }
  return { start: year + "-01-01", end };
}

function isInRange(value: string | null | undefined, range: PeriodRange): boolean {
  const day = clinicDayKey(value);
  return day >= range.start && day <= range.end;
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

function caseTypeLabel(value: string): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned || "Unspecified";
}

function topCaseTypeMix(rows: CDLCaseSyncEnvelope[]): ExecutiveReportSummaryRow[] {
  const counts = new Map<string, number>();
  for (const item of rows) {
    const label = caseTypeLabel(item.record.caseType);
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

function providerWorkload(rows: CDLCaseSyncEnvelope[], overdue: CDLCaseSyncEnvelope[]): ExecutiveReportProviderWorkload[] {
  const overdueIds = new Set(overdue.map((item) => item.record.id));
  const providers = new Map<string, ExecutiveReportProviderWorkload>();
  for (const item of rows) {
    const providerName = item.record.providerName.trim() || "Unassigned provider";
    const current = providers.get(providerName) ?? { providerName, open: 0, overdue: 0, review: 0 };
    current.open += 1;
    if (overdueIds.has(item.record.id)) current.overdue += 1;
    if (hasCdlQualityIssues(item)) current.review += 1;
    providers.set(providerName, current);
  }
  return [...providers.values()]
    .sort((a, b) => b.overdue - a.overdue || b.review - a.review || b.open - a.open || a.providerName.localeCompare(b.providerName))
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
    actions.push(`Follow up on ${overdueCount} overdue CDL ${overdueCount === 1 ? "case" : "cases"} before the next patient-facing visit.`);
  }
  if (reviewCount) {
    actions.push(`Clear ${reviewCount} quality-review ${reviewCount === 1 ? "row" : "rows"} so doctor reports and CDL requests do not carry stale gaps.`);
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
  turnaroundSettings: CdlTurnaroundRuleSettings,
  options: ExecutiveReportOptions
): ExecutiveReport {
  const range = periodRange(options.period, options.asOfDate);
  const activeRows = cases.filter((item) => item.sync.deletedAt === null);
  const createdRows = activeRows.filter((item) => isInRange(item.record.caseDate, range));
  const receivedRows = activeRows.filter((item) => isInRange(item.record.receivedFromCdlAt, range));
  const completedRows = activeRows.filter((item) => item.record.status === "completed" && isInRange(returnedAt(item), range));
  const openRows = activeRows.filter((item) => {
    const createdDay = clinicDayKey(item.record.caseDate);
    return isOpenCdlCase(item) && createdDay && createdDay <= range.end;
  });
  const asOf = endOfClinicDay(range.end);
  const overdueRows = openRows.filter((item) => isOverdueAtCdl(item, asOf, turnaroundSettings, activeRows));
  const reviewRows = openRows.filter(hasCdlQualityIssues);
  const returnSamples = activeRows.filter((item) => isInRange(returnedAt(item), range) && clinicDayKey(item.record.requestedReturnDate));
  const onTimeRows = returnSamples.filter((item) => {
    return clinicDayKey(returnedAt(item)) <= clinicDayKey(item.record.requestedReturnDate);
  });
  const lateRows = returnSamples.filter((item) => !onTimeRows.some((onTime) => onTime.record.id === item.record.id));
  const turnaroundValues = completedRows
    .map(observedTurnaroundForCase)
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
      note: "Adaptive product-aware web calculation",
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
  const providerRows = providerWorkload(openRows, overdueRows);
  const caseTypeRows = topCaseTypeMix(createdRows);
  const actions = actionList({ overdueCount: overdueRows.length, reviewCount: reviewRows.length, onTimeRate, snapshot: iphoneDashboardSnapshot });
  const periodLabel = `${periodTitle(options.period)} ending ${toDateLabel(range.end)}`;
  const lines = [
    `CCM Executive Report - ${periodLabel}`,
    `Period: ${toDateLabel(range.start)} through ${toDateLabel(range.end)}`,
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
    periodStartLabel: toDateLabel(range.start),
    periodEndLabel: toDateLabel(range.end),
    metrics,
    cdlSummary,
    labSummary,
    caseTypeMix: caseTypeRows,
    providerWorkload: providerRows,
    actions,
    textBody: lines.join("\n")
  };
}
