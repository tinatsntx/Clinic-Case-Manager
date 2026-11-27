export const IMPROVEMENT_EVENT_SCHEMA_VERSION = "ccm.improvementEvent.v1" as const;
export const IMPROVEMENT_EVENT_BATCH_SCHEMA_VERSION = "ccm.improvementEventBatch.v1" as const;

export const improvementAppSurfaces = ["iphone", "web", "caseproof", "ai_proxy"] as const;
export const improvementWorkflows = ["case_import", "case_management", "lab_work", "sync", "synthetic_vision", "synthetic_trial"] as const;
export const improvementStages = ["capture", "parse", "ai_review", "human_check", "packet_status", "readout", "persistence", "transport"] as const;
export const improvementEventTypes = [
  "workflow_started", "workflow_completed", "workflow_abandoned", "parser_completed", "parser_missed_field",
  "ai_requested", "ai_succeeded", "ai_failed", "ai_suggestion_accepted", "ai_suggestion_rejected",
  "field_corrected", "identity_match_confirmed", "identity_match_rejected", "case_status_changed",
  "case_rework_recorded", "lab_task_started", "lab_task_completed", "sync_succeeded", "sync_failed",
  "sync_conflict", "configuration_applied", "configuration_rolled_back"
] as const;
// These are server-originated operational signals. They may appear in an aggregate
// readout but are deliberately excluded from the public batch event contract.
export const improvementServerSafetyEventTypes = [
  "configuration_safety_failed", "data_ambiguity_detected", "correction_regression_detected", "rework_regression_detected",
  "error_regression_detected", "abandonment_regression_detected"
] as const;
export const improvementSummaryEventTypes = [
  ...improvementEventTypes,
  ...improvementServerSafetyEventTypes
] as const;
export const improvementFieldKeys = [
  "patient_identifier", "provider", "case_type", "tooth", "shade", "requested_return_date",
  "upper_arch", "lower_arch", "bite_registration", "prescription"
] as const;
export const improvementDispositions = ["confirmed", "corrected", "missing", "unclear", "not_applicable", "rejected"] as const;
export const improvementConfidenceBands = ["low", "medium", "high", "not_provided"] as const;
export const improvementOutcomeCodes = ["success", "partial", "retryable_failure", "terminal_failure", "human_override", "rework", "not_measured"] as const;
export const improvementErrorCodes = ["none", "timeout", "network", "authentication", "authorization", "validation", "provider_unavailable", "malformed_response", "conflict", "storage", "unknown"] as const;
export const improvementDurationBuckets = ["under_1s", "1s_to_5s", "5s_to_15s", "15s_to_30s", "30s_to_60s", "over_60s", "not_measured"] as const;

type ValueOf<T extends readonly string[]> = T[number];

export interface ImprovementEventEnvelopeV1 {
  schemaVersion: typeof IMPROVEMENT_EVENT_SCHEMA_VERSION;
  eventId: string;
  workflowRunId: string;
  occurredAt: string;
  appSurface: ValueOf<typeof improvementAppSurfaces>;
  workflow: ValueOf<typeof improvementWorkflows>;
  stage: ValueOf<typeof improvementStages>;
  eventType: ValueOf<typeof improvementEventTypes>;
  appVersion: string;
  buildVersion: string;
  configurationVersion: string;
  fieldKey?: ValueOf<typeof improvementFieldKeys>;
  disposition?: ValueOf<typeof improvementDispositions>;
  confidenceBand?: ValueOf<typeof improvementConfidenceBands>;
  outcomeCode?: ValueOf<typeof improvementOutcomeCodes>;
  errorCode?: ValueOf<typeof improvementErrorCodes>;
  count?: number;
  durationBucket?: ValueOf<typeof improvementDurationBuckets>;
  promptVersion?: string;
  parserVersion?: string;
  modelLabel?: string;
  evaluatorVersion?: string;
}

export type ImprovementSummaryEventType = ValueOf<typeof improvementSummaryEventTypes>;

export interface ImprovementEventBatchV1 {
  schemaVersion: typeof IMPROVEMENT_EVENT_BATCH_SCHEMA_VERSION;
  events: readonly ImprovementEventEnvelopeV1[];
}

export interface ImprovementSummary {
  schemaVersion: "1.0.0";
  windowDays: 90;
  totalEventCount: number;
  lastEventAt: string | null;
  eventsByType: readonly { eventType: ImprovementSummaryEventType; count: number }[];
  contributorCount: number;
  roleBreakdownSuppressed: boolean;
  eventsByRole: readonly { role: string; count: number }[] | null;
}

export interface ImprovementConfig {
  schemaVersion: "1.0.0";
  configVersion: string;
  source: "builtin" | "release";
  activeReleaseId: string | null;
  rollbackAvailable: boolean;
  layoutDensity: "compact" | "comfortable";
  defaultTab: "overview" | "cases" | "tasks" | "caseproof";
  defaultSort: "updated_desc" | "due_date_asc" | "priority_desc";
  optionalShortcuts: readonly ("new_case" | "scan_packet" | "review_queue" | "sync_status")[];
  workflowPresentation: "guided" | "standard";
}

export interface ImprovementBatchReceipt {
  schemaVersion: typeof IMPROVEMENT_EVENT_BATCH_SCHEMA_VERSION;
  accepted: number;
  duplicates: number;
  expiredPruned: number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.:-]{0,63}$/u;
const ISO_OFFSET_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-](\d{2}):(\d{2}))$/u;
const EVENT_KEYS = new Set<keyof ImprovementEventEnvelopeV1>([
  "schemaVersion", "eventId", "workflowRunId", "occurredAt", "appSurface", "workflow", "stage", "eventType",
  "appVersion", "buildVersion", "configurationVersion", "fieldKey", "disposition", "confidenceBand", "outcomeCode",
  "errorCode", "count", "durationBucket", "promptVersion", "parserVersion", "modelLabel", "evaluatorVersion"
]);

function isOneOf<T extends readonly string[]>(value: unknown, values: T): value is ValueOf<T> {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function validVersion(value: unknown): value is string {
  return typeof value === "string" && VERSION_PATTERN.test(value) && (/\d/u.test(value) || value === "web.local");
}

/** The build version stamped on improvement events: the build commit when the event contract accepts it, else "web.local". */
export function improvementBuildVersionFrom(buildCommit: unknown): string {
  return validVersion(buildCommit) ? buildCommit : "web.local";
}

export function isStrictIsoOffsetDateTime(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = ISO_OFFSET_PATTERN.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offset, offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = offset === "Z" ? 0 : Number(offsetHourText);
  const offsetMinute = offset === "Z" ? 0 : Number(offsetMinuteText);
  const daysInMonth = month >= 1 && month <= 12 ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 0;
  return (
    year >= 0 && year <= 9999 && day >= 1 && day <= daysInMonth && hour <= 23 && minute <= 59 && second <= 59 &&
    offsetHour <= 23 && offsetMinute <= 59 && !Number.isNaN(Date.parse(value))
  );
}

/** Reject any unbounded or identity-bearing property before it enters the session queue. */
export function isImprovementEventEnvelopeV1(value: unknown): value is ImprovementEventEnvelopeV1 {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;
  if (Object.keys(event).some((key) => !EVENT_KEYS.has(key as keyof ImprovementEventEnvelopeV1))) return false;
  if (
    event.schemaVersion !== IMPROVEMENT_EVENT_SCHEMA_VERSION ||
    !UUID_PATTERN.test(String(event.eventId)) || !UUID_PATTERN.test(String(event.workflowRunId)) ||
    !isStrictIsoOffsetDateTime(event.occurredAt) ||
    !isOneOf(event.appSurface, improvementAppSurfaces) || !isOneOf(event.workflow, improvementWorkflows) ||
    !isOneOf(event.stage, improvementStages) || !isOneOf(event.eventType, improvementEventTypes) ||
    !validVersion(event.appVersion) || !validVersion(event.buildVersion) || !validVersion(event.configurationVersion)
  ) return false;
  const optionalEnums: readonly [string, readonly string[]][] = [
    ["fieldKey", improvementFieldKeys], ["disposition", improvementDispositions],
    ["confidenceBand", improvementConfidenceBands], ["outcomeCode", improvementOutcomeCodes],
    ["errorCode", improvementErrorCodes], ["durationBucket", improvementDurationBuckets]
  ];
  if (optionalEnums.some(([key, values]) => event[key] !== undefined && !isOneOf(event[key], values))) return false;
  if (event.count !== undefined && (!Number.isSafeInteger(event.count) || (event.count as number) < 1 || (event.count as number) > 1000)) return false;
  return ["promptVersion", "parserVersion", "modelLabel", "evaluatorVersion"].every((key) => event[key] === undefined || validVersion(event[key]));
}

export function durationBucketFor(durationMs: number | null | undefined): ImprovementEventEnvelopeV1["durationBucket"] {
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs < 0) return "not_measured";
  if (durationMs < 1_000) return "under_1s";
  if (durationMs < 5_000) return "1s_to_5s";
  if (durationMs < 15_000) return "5s_to_15s";
  if (durationMs < 30_000) return "15s_to_30s";
  if (durationMs < 60_000) return "30s_to_60s";
  return "over_60s";
}
