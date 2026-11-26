import { z } from "zod";
import { offsetDatetimeStringSchema } from "../validation/offsetDatetime";
import type { AccountScope } from "./accountIsolation";

export const improvementSchemaVersion = "1.0.0" as const;
export const improvementEventSchemaVersion = "ccm.improvementEvent.v1" as const;
export const improvementEventBatchSchemaVersion = "ccm.improvementEventBatch.v1" as const;

const versionTokenSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9.:-]*$/u, "Expected a bounded version token.")
  .refine((value) => /\d/u.test(value) || value === "web.local", "Expected a versioned token.");

/**
 * Longest client timestamp literal accepted anywhere an improvement contract sends one to SQL.
 * PostgreSQL 16's datetime parser rejects literals of 150+ characters as invalid syntax (its work
 * buffer is MAXDATELEN + MAXDATEFIELDS), while the Zod datetime validator and Date.parse accept any
 * number of fractional-second digits. A canonical "YYYY-MM-DDTHH:MM:SS.ffffff+HH:MM" literal is 32
 * characters, so 64 leaves room for extra precision with a wide margin below PostgreSQL's limit.
 */
export const maxClientTimestampLength = 64;

/** PostgreSQL 16 timestamptz input accepts UTC offsets up to +/-15:59 (minutes). */
const maxPostgresUtcOffsetMinutes = 15 * 60 + 59;

/**
 * True when PostgreSQL 16 can store `value` (an ISO-8601 datetime string) as timestamptz. This is the
 * single shared bound for every client timestamp that reaches SQL (event and safety-signal
 * occurredAt, candidate and release expiresAt). The Zod validator and Date.parse accept three forms
 * PostgreSQL rejects, any of which would otherwise fail the INSERT and surface as a 500 (rolling a
 * whole event batch back):
 *   - a literal of 150+ characters (unbounded fractional-second digits);
 *   - year 0000 (PostgreSQL's input has no year zero: 1 BC precedes 1 AD);
 *   - a UTC offset beyond +/-15:59 (the validator accepts any two-digit offset hours and minutes).
 * Representability is checked down to 0001-01-01T00:00:00Z. That is a schema bound only: an EVENT
 * older than improvementMaxCaptureAgeMs passes the schema but is then rejected per item by the
 * capture-age cap below (acknowledged, never stored).
 */
export function postgresTimestamptzRepresentable(value: string): boolean {
  if (value.length > maxClientTimestampLength) return false;
  const match = /^(\d{4})-\d{2}-\d{2}T[^Zz+-]+(?:[Zz]|([+-])(\d{2}):?(\d{2}))$/u.exec(value);
  if (!match || Number(match[1]) < 1) return false;
  if (match[2] !== undefined && Number(match[3]) * 60 + Number(match[4]) > maxPostgresUtcOffsetMinutes) return false;
  return Number.isFinite(Date.parse(value));
}

/**
 * Server-side capture-age cap for improvement events (Casey, relaying Tina's standing trust, option
 * (b), 9:28 PM CT 2026-11-23): an event whose capture age (server clock now - occurredAt) is MORE
 * than 180 days is not stored, not aggregated, not analyzed, and gets no replay key. Exactly 180
 * days is still accepted. Resolution is milliseconds (Date.parse).
 *
 * This is deliberately NOT a whole-batch 400. The deployed iOS client keeps and resends the same
 * reserved batch on any non-202 and on any 202 whose accepted + duplicates differs from the batch
 * size, so a too-old event is acknowledged on the unchanged receipt by counting it in `duplicates`.
 * That count is a capture-age rejection, not a stored event or a replay-key hit: nothing about the
 * event is persisted, so a retry of it is age-rejected the same way again.
 *
 * The decision is made once per batch, inside ImprovementStore.appendEvents, on the store clock read
 * once at the start of that call: every store (PostgreSQL, and the in-memory / fake test stores)
 * applies it through partitionImprovementEventsByCaptureAge. The HTTP route does not pre-filter by
 * capture age; it forwards every schema-valid, not-in-future event, so HTTP and direct callers get
 * the same decision and a boundary event is never judged on two different clocks.
 */
export const improvementMaxCaptureAgeDays = 180;
export const improvementMaxCaptureAgeMs = improvementMaxCaptureAgeDays * 24 * 60 * 60 * 1_000;

/** True when `occurredAt` is more than improvementMaxCaptureAgeMs before `nowMs` (or unparseable). */
export function exceedsImprovementCaptureAge(occurredAt: string, nowMs: number): boolean {
  const occurredMs = Date.parse(occurredAt);
  return !Number.isFinite(occurredMs) || nowMs - occurredMs > improvementMaxCaptureAgeMs;
}

/** Splits a batch, preserving order, into events within the capture-age cap and age-rejected events. */
export function partitionImprovementEventsByCaptureAge<T extends { occurredAt: string }>(
  events: readonly T[],
  nowMs: number
): { withinCap: T[]; ageRejected: number } {
  const withinCap = events.filter((event) => !exceedsImprovementCaptureAge(event.occurredAt, nowMs));
  return { withinCap, ageRejected: events.length - withinCap.length };
}

// Three stages, each in its own schema joined by .pipe(): length, then the datetime format, then the
// PostgreSQL-representable refinement. Zod 4's pipe aborts on any input issue, so the datetime regex
// never runs on an oversized literal and the refinement never runs on an invalid one: every
// rejection reports exactly one issue (too_big, invalid_format, or custom). The format stage is
// offsetDatetimeStringSchema, the literal Zod 3.25.76 datetime({ offset: true }) regex, not Zod 4's
// datetime(), which is narrower (no "HH:MM" without seconds, no colonless offset); the zod 4 upgrade
// therefore changes no accepted or rejected timestamp.
const isoTimestampSchema = z
  .string()
  .max(maxClientTimestampLength)
  .pipe(offsetDatetimeStringSchema)
  .pipe(z.string().refine(postgresTimestamptzRepresentable, "Expected a timestamp PostgreSQL can store."));

export const improvementAppSurfaceSchema = z.enum(["iphone", "web", "caseproof", "ai_proxy"]);
export const improvementWorkflowSchema = z.enum([
  "case_import",
  "case_management",
  "lab_work",
  "sync",
  "synthetic_vision",
  "synthetic_trial"
]);
export const improvementStageSchema = z.enum([
  "capture",
  "parse",
  "ai_review",
  "human_check",
  "packet_status",
  "readout",
  "persistence",
  "transport"
]);
export const improvementEventTypeSchema = z.enum([
  "workflow_started",
  "workflow_completed",
  "workflow_abandoned",
  "parser_completed",
  "parser_missed_field",
  "ai_requested",
  "ai_succeeded",
  "ai_failed",
  "ai_suggestion_accepted",
  "ai_suggestion_rejected",
  "field_corrected",
  "identity_match_confirmed",
  "identity_match_rejected",
  "case_status_changed",
  "case_rework_recorded",
  "lab_task_started",
  "lab_task_completed",
  "sync_succeeded",
  "sync_failed",
  "sync_conflict",
  "configuration_applied",
  "configuration_rolled_back"
]);
export const improvementSafetySignalTypeSchema = z.enum([
  "configuration_safety_failed",
  "data_ambiguity_detected",
  "correction_regression_detected",
  "rework_regression_detected",
  "error_regression_detected",
  "abandonment_regression_detected"
]);
export const improvementFieldKeySchema = z.enum([
  "patient_identifier",
  "provider",
  "case_type",
  "tooth",
  "shade",
  "requested_return_date",
  "upper_arch",
  "lower_arch",
  "bite_registration",
  "prescription"
]);
export const improvementDispositionSchema = z.enum([
  "confirmed",
  "corrected",
  "missing",
  "unclear",
  "not_applicable",
  "rejected"
]);
export const improvementConfidenceBandSchema = z.enum(["low", "medium", "high", "not_provided"]);
export const improvementOutcomeCodeSchema = z.enum([
  "success",
  "partial",
  "retryable_failure",
  "terminal_failure",
  "human_override",
  "rework",
  "not_measured"
]);
export const improvementErrorCodeSchema = z.enum([
  "none",
  "timeout",
  "network",
  "authentication",
  "authorization",
  "validation",
  "provider_unavailable",
  "malformed_response",
  "conflict",
  "storage",
  "unknown"
]);
export const improvementDurationBucketSchema = z.enum([
  "under_1s",
  "1s_to_5s",
  "5s_to_15s",
  "15s_to_30s",
  "30s_to_60s",
  "over_60s",
  "not_measured"
]);

export const improvementEventInputSchema = z
  .object({
    schemaVersion: z.literal(improvementEventSchemaVersion),
    eventId: z.string().guid(),
    workflowRunId: z.string().guid(),
    occurredAt: isoTimestampSchema,
    appSurface: improvementAppSurfaceSchema,
    workflow: improvementWorkflowSchema,
    stage: improvementStageSchema,
    eventType: improvementEventTypeSchema,
    appVersion: versionTokenSchema,
    buildVersion: versionTokenSchema,
    configurationVersion: versionTokenSchema,
    fieldKey: improvementFieldKeySchema.optional(),
    disposition: improvementDispositionSchema.optional(),
    confidenceBand: improvementConfidenceBandSchema.optional(),
    outcomeCode: improvementOutcomeCodeSchema.optional(),
    errorCode: improvementErrorCodeSchema.optional(),
    count: z.number().int().min(1).max(1_000).optional(),
    durationBucket: improvementDurationBucketSchema.optional(),
    promptVersion: versionTokenSchema.optional(),
    parserVersion: versionTokenSchema.optional(),
    modelLabel: versionTokenSchema.optional(),
    evaluatorVersion: versionTokenSchema.optional()
  })
  .strict();

export const improvementEventBatchSchema = z
  .object({
    schemaVersion: z.literal(improvementEventBatchSchemaVersion),
    events: z.array(improvementEventInputSchema).min(1).max(100)
  })
  .strict();

export const improvementConfigValuesSchema = z
  .object({
    layoutDensity: z.enum(["compact", "comfortable"]),
    defaultTab: z.enum(["overview", "cases", "tasks", "caseproof"]),
    defaultSort: z.enum(["updated_desc", "due_date_asc", "priority_desc"]),
    optionalShortcuts: z
      .array(z.enum(["new_case", "scan_packet", "review_queue", "sync_status"]))
      .max(4)
      .refine((values) => new Set(values).size === values.length, "Shortcut values must be unique."),
    workflowPresentation: z.enum(["guided", "standard"])
  })
  .strict();

export const improvementCandidateInputSchema = z
  .object({
    schemaVersion: z.literal(improvementSchemaVersion),
    candidateId: z.string().guid(),
    evaluationReceiptId: z.string().guid(),
    observedProblemCode: z.enum([
      "low_completion",
      "high_correction",
      "high_rework",
      "high_abandonment",
      "high_latency",
      "reliability_failure",
      "excessive_cost"
    ]),
    hypothesisCode: z.enum([
      "simplify_layout",
      "change_default_tab",
      "change_sort",
      "add_shortcut",
      "guided_presentation",
      "prompt_revision",
      "model_selection_revision",
      "code_fix"
    ]),
    changeKind: z.enum(["runtime_configuration", "prompt", "model_selection", "code"]),
    targetMetric: z.enum([
      "completion_rate",
      "correction_rate",
      "rework_rate",
      "abandonment_rate",
      "latency",
      "reliability",
      "cost"
    ]),
    riskClass: z.enum(["nonclinical_runtime", "human_promotion_required"]),
    baselineConfigVersion: versionTokenSchema,
    candidateConfigVersion: versionTokenSchema,
    rollbackConfigVersion: versionTokenSchema,
    proposedConfig: improvementConfigValuesSchema,
    baselineMetricBasisPoints: z.number().int().min(0).max(1_000_000),
    candidateMetricBasisPoints: z.number().int().min(0).max(1_000_000),
    sampleCount: z.number().int().min(0).max(100_000_000),
    hardGateStatus: z.enum(["passed", "failed", "not_evaluated"]),
    dataQualityStatus: z.enum(["clear", "ambiguous", "not_evaluated"]),
    correctionRegressionStatus: z.enum(["clear", "regression", "not_evaluated"]),
    reworkRegressionStatus: z.enum(["clear", "regression", "not_evaluated"]),
    errorRegressionStatus: z.enum(["clear", "regression", "not_evaluated"]),
    abandonmentRegressionStatus: z.enum(["clear", "regression", "not_evaluated"]),
    expiresAt: isoTimestampSchema
  })
  .strict()
  .superRefine((candidate, context) => {
    const runtimeCandidate = candidate.changeKind === "runtime_configuration";
    if (runtimeCandidate && candidate.riskClass !== "nonclinical_runtime") {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["riskClass"], message: "Runtime configuration must be nonclinical." });
    }
    if (!runtimeCandidate && candidate.riskClass !== "human_promotion_required") {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["riskClass"], message: "Prompt, model, and code candidates require human promotion." });
    }
    const allowedHypotheses: Record<typeof candidate.changeKind, readonly typeof candidate.hypothesisCode[]> = {
      runtime_configuration: ["simplify_layout", "change_default_tab", "change_sort", "add_shortcut", "guided_presentation"],
      prompt: ["prompt_revision"],
      model_selection: ["model_selection_revision"],
      code: ["code_fix"]
    };
    if (!allowedHypotheses[candidate.changeKind].includes(candidate.hypothesisCode)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["hypothesisCode"], message: "Hypothesis code must match the candidate change kind." });
    }
  });

export const improvementReleaseInputSchema = z
  .object({
    schemaVersion: z.literal(improvementSchemaVersion),
    releaseId: z.string().guid(),
    candidateId: z.string().guid(),
    stage: z.enum(["synthetic", "percent_10", "percent_25", "percent_100"]),
    expectedCandidateRevision: z.number().int().min(1),
    expiresAt: isoTimestampSchema
  })
  .strict();

export const improvementRollbackInputSchema = z
  .object({
    schemaVersion: z.literal(improvementSchemaVersion),
    rollbackId: z.string().guid(),
    releaseId: z.string().guid(),
    expectedReleaseRevision: z.number().int().min(1),
    targetConfigVersion: versionTokenSchema,
    reasonCode: z.enum([
      "safety_gate_failed",
      "data_ambiguity",
      "correction_regression",
      "rework_regression",
      "error_regression",
      "abandonment_regression",
      "owner_stop"
    ])
  })
  .strict();

export const improvementSafetySignalSchema = z
  .object({
    schemaVersion: z.literal("ccm.improvementSafetySignal.v1"),
    signalId: z.string().guid(),
    occurredAt: isoTimestampSchema,
    configurationVersion: versionTokenSchema,
    signalType: improvementSafetySignalTypeSchema,
    evaluatorVersion: versionTokenSchema
  })
  .strict();

export const improvementAnalysisRunSchemaVersion = "ccm.improvementAnalysisRun.v1" as const;

// The admin-triggered analysis run accepts no client-chosen account, window, thresholds, or configuration.
// Account scope comes from verified membership; everything else is fixed server-side.
export const improvementAnalysisRunInputSchema = z
  .object({
    schemaVersion: z.literal(improvementSchemaVersion)
  })
  .strict();

export type ImprovementEventInput = z.infer<typeof improvementEventInputSchema>;
export type ImprovementEventBatch = z.infer<typeof improvementEventBatchSchema>;
export type ImprovementConfigValues = z.infer<typeof improvementConfigValuesSchema>;
export type ImprovementCandidateInput = z.infer<typeof improvementCandidateInputSchema>;
export type ImprovementReleaseInput = z.infer<typeof improvementReleaseInputSchema>;
export type ImprovementRollbackInput = z.infer<typeof improvementRollbackInputSchema>;
export type ImprovementSafetySignal = z.infer<typeof improvementSafetySignalSchema>;
export type ImprovementAnalysisRunInput = z.infer<typeof improvementAnalysisRunInputSchema>;

export interface ImprovementStoredEvent extends ImprovementEventInput {
  accountId: string;
  accountKind: AccountScope["accountKind"];
  roleClass: AccountScope["membershipRole"];
  contributorHash: string;
}

export interface ImprovementSummary {
  schemaVersion: typeof improvementSchemaVersion;
  windowDays: 90;
  totalEventCount: number;
  lastEventAt: string | null;
  eventsByType: ReadonlyArray<{ eventType: ImprovementEventInput["eventType"]; count: number }>;
  contributorCount: number;
  roleBreakdownSuppressed: boolean;
  eventsByRole: ReadonlyArray<{ role: AccountScope["membershipRole"]; count: number }> | null;
}

export interface ImprovementConfigResponse extends ImprovementConfigValues {
  schemaVersion: typeof improvementSchemaVersion;
  configVersion: string;
  source: "builtin" | "release";
  activeReleaseId: string | null;
  rollbackAvailable: boolean;
}

export const builtinImprovementConfig: ImprovementConfigResponse = Object.freeze({
  schemaVersion: improvementSchemaVersion,
  configVersion: "builtin.v1",
  source: "builtin",
  activeReleaseId: null,
  rollbackAvailable: false,
  layoutDensity: "comfortable",
  defaultTab: "overview",
  defaultSort: "updated_desc",
  optionalShortcuts: [],
  workflowPresentation: "standard"
});


// ---------------------------------------------------------------------------
// Friction digest: aggregate-only, account-scoped, read-only admin readout.
// ---------------------------------------------------------------------------

export const improvementFrictionDigestSchemaVersion = "ccm.improvementFrictionDigest.v1" as const;
export const improvementFrictionDigestMinimumContributors = 5 as const;
/** Events are retained for 90 days, so the earliest fully retained UTC day is today - 89. */
export const improvementFrictionDigestRetentionDays = 90;
export const improvementFrictionDigestMaxSpanDays = 90;
export const improvementFrictionDigestDefaultSpanDays = 28;

/**
 * Keys that must never appear anywhere in a friction digest response body.
 * Covers row-level identifiers, identity/cohort columns, exact contributor
 * counts, sub-day timestamps, and version labels the digest deliberately
 * withholds.
 */
export const frictionDigestForbiddenKeys = Object.freeze([
  "event_id",
  "eventId",
  "workflow_run_id",
  "workflowRunId",
  "contributor_hash",
  "contributorHash",
  "contributor_count",
  "contributorCount",
  "bucket_contributor_count",
  "bucketContributorCount",
  "min_bucket_contributors",
  "minBucketContributors",
  "cell_contributor_count",
  "cellContributorCount",
  "min_cell_contributors",
  "minCellContributors",
  "event_fingerprint",
  "eventFingerprint",
  "role_class",
  "roleClass",
  "role",
  "membershipRole",
  "membershipId",
  "account_id",
  "accountId",
  "account_kind",
  "accountKind",
  "user_id",
  "userId",
  "actor_id",
  "actorId",
  "actor",
  "email",
  "occurred_at",
  "occurredAt",
  "received_at",
  "receivedAt",
  "expires_at",
  "expiresAt",
  "snapshot_at",
  "snapshotAt",
  "last_event_at",
  "lastEventAt",
  "prompt_version",
  "promptVersion",
  "parser_version",
  "parserVersion",
  "model_label",
  "modelLabel",
  "evaluator_version",
  "evaluatorVersion",
  "app_version",
  "appVersion"
] as const);

const dayMs = 24 * 60 * 60 * 1_000;
const calendarDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/u;

function epochDayFromCalendarDate(value: string): number | null {
  const match = calendarDatePattern.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const date = new Date(ms);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return ms / dayMs;
}

function calendarDateFromEpochDay(epochDay: number): string {
  return new Date(epochDay * dayMs).toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday, for a UTC epoch day. */
function utcWeekday(epochDay: number): number {
  return new Date(epochDay * dayMs).getUTCDay();
}

/** The Monday that starts the ISO week containing a UTC epoch day. */
function isoWeekMonday(epochDay: number): number {
  return epochDay - ((utcWeekday(epochDay) + 6) % 7);
}

/** The most recent Sunday strictly before today (UTC): the end of the last complete ISO week. */
function lastCompletedSundayUtc(today: number): number {
  const weekday = utcWeekday(today);
  return weekday === 0 ? today - 7 : today - weekday;
}

const frictionDigestDateSchema = z
  .string()
  .regex(calendarDatePattern, "Expected a YYYY-MM-DD UTC calendar date.")
  .refine((value) => epochDayFromCalendarDate(value) !== null, "Expected a real calendar date.");

export const improvementFrictionDigestGranularitySchema = z.enum(["day", "week"]);

export const improvementFrictionDigestQuerySchema = z
  .object({
    from: frictionDigestDateSchema.optional(),
    to: frictionDigestDateSchema.optional(),
    granularity: improvementFrictionDigestGranularitySchema.optional()
  })
  .strict();

export type ImprovementFrictionDigestGranularity = z.infer<typeof improvementFrictionDigestGranularitySchema>;

export interface ImprovementFrictionDigestWindow {
  readonly from: string;
  readonly to: string;
  readonly granularity: ImprovementFrictionDigestGranularity;
  /** Inclusive count of UTC calendar days in the window. */
  readonly days: number;
}

/**
 * Validates the digest query against a single clock reading and returns a
 * window made only of finalized, non-overlapping buckets. Returns null for any
 * invalid query.
 *
 * - `day`: `to` must be yesterday (UTC) or earlier. Default `to` = yesterday.
 * - `week` (default): `from` must be a UTC Monday and `to` a UTC Sunday no later
 *   than the last completed Sunday. Default `to` = last completed Sunday.
 * - Both: default `from` = `to` - 27; `from` <= `to`; `from` >= today - 89
 *   (inside the 90-day event retention); span <= 90 days.
 */
export function resolveImprovementFrictionDigestWindow(
  query: unknown,
  now: Date
): ImprovementFrictionDigestWindow | null {
  const parsed = improvementFrictionDigestQuerySchema.safeParse(query);
  const nowMs = now.getTime();
  if (!parsed.success || !Number.isFinite(nowMs)) return null;

  const today = Math.floor(nowMs / dayMs);
  const granularity = parsed.data.granularity ?? "week";
  const latestTo = granularity === "day" ? today - 1 : lastCompletedSundayUtc(today);
  const to = parsed.data.to === undefined ? latestTo : epochDayFromCalendarDate(parsed.data.to);
  if (to === null) return null;
  const from =
    parsed.data.from === undefined
      ? to - (improvementFrictionDigestDefaultSpanDays - 1)
      : epochDayFromCalendarDate(parsed.data.from);
  if (from === null) return null;

  const days = to - from + 1;
  if (
    from > to ||
    to > latestTo ||
    from < today - (improvementFrictionDigestRetentionDays - 1) ||
    days > improvementFrictionDigestMaxSpanDays
  ) {
    return null;
  }
  if (granularity === "week" && (utcWeekday(from) !== 1 || utcWeekday(to) !== 0)) {
    return null;
  }

  return Object.freeze({
    from: calendarDateFromEpochDay(from),
    to: calendarDateFromEpochDay(to),
    granularity,
    days
  });
}

function resolvedWindowDays(window: ImprovementFrictionDigestWindow): Readonly<{ from: number; to: number }> {
  const from = epochDayFromCalendarDate(window.from);
  const to = epochDayFromCalendarDate(window.to);
  if (
    from === null ||
    to === null ||
    from > to ||
    !improvementFrictionDigestGranularitySchema.safeParse(window.granularity).success
  ) {
    throw new Error("Friction digest window must be resolved before querying.");
  }
  return Object.freeze({ from, to });
}

/** UTC instant bounds for event-table filtering: [startInclusive, endExclusive). */
export function improvementFrictionDigestEventBounds(
  window: ImprovementFrictionDigestWindow
): Readonly<{ startInclusive: string; endExclusive: string }> {
  const { from, to } = resolvedWindowDays(window);
  return Object.freeze({
    startInclusive: `${calendarDateFromEpochDay(from)}T00:00:00.000Z`,
    endExclusive: `${calendarDateFromEpochDay(to + 1)}T00:00:00.000Z`
  });
}

/** Upper bound on the number of distinct buckets (UTC days or ISO weeks) a window can touch. */
export function improvementFrictionDigestBucketCapacity(window: ImprovementFrictionDigestWindow): number {
  const { from, to } = resolvedWindowDays(window);
  return window.granularity === "day" ? to - from + 1 : (isoWeekMonday(to) - isoWeekMonday(from)) / 7 + 1;
}

/**
 * Build labels the digest may return: the web build label, or a compact dotted
 * numeric build number such as `624`, `20400`, or `2.4.0`. UUIDs, hashes, and
 * timestamps never match.
 */
export const frictionDigestBuildVersionSqlPattern = "^[0-9]{1,6}([.][0-9]{1,4}){0,2}$";
const frictionDigestBuildVersionPattern = /^\d{1,6}(?:\.\d{1,4}){0,2}$/u;
export const digestBuildVersionSchema = z.union([
  z.literal("web.local"),
  z.string().regex(frictionDigestBuildVersionPattern, "Expected a compact numeric build version.")
]);

/** Defense in depth: identifier- or timestamp-shaped substrings are never echoed as version labels. */
const identifierLikeVersionPatterns: readonly RegExp[] = Object.freeze([
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu,
  /[0-9a-f]{32,}/iu,
  /\d{4}-\d{2}-\d{2}T\d{2}/iu,
  /\d{8}T\d{4}/iu,
  /\d{10,}/u
]);

function looksLikeIdentifierOrTimestamp(value: string): boolean {
  return identifierLikeVersionPatterns.some((pattern) => pattern.test(value));
}

type AppSurface = z.infer<typeof improvementAppSurfaceSchema>;
type Workflow = z.infer<typeof improvementWorkflowSchema>;
type Stage = z.infer<typeof improvementStageSchema>;
type EventType = z.infer<typeof improvementEventTypeSchema>;
type FieldKey = z.infer<typeof improvementFieldKeySchema>;
type Disposition = z.infer<typeof improvementDispositionSchema>;
type ConfidenceBand = z.infer<typeof improvementConfidenceBandSchema>;
type OutcomeCode = z.infer<typeof improvementOutcomeCodeSchema>;
type ErrorCode = z.infer<typeof improvementErrorCodeSchema>;
type DurationBucket = z.infer<typeof improvementDurationBucketSchema>;

/**
 * One (bucket, period labels) row: the sum of the released base cells in that
 * bucket with these labels. A released base cell is one UTC day x one full
 * label tuple with >= 5 distinct contributor hashes.
 */
export interface ImprovementFrictionDigestPeriod {
  periodStart: string;
  appSurface: AppSurface;
  workflow: Workflow;
  stage: Stage;
  eventType: EventType;
  outcomeCode: OutcomeCode;
  errorCode: ErrorCode;
  eventCount: number;
}

/**
 * Rollups are sums of released base cells only. `publishedBuckets` is how many
 * buckets contain at least one released base cell that was added to the row.
 */
export interface ImprovementFrictionFieldRollup {
  eventType: EventType;
  fieldKey: FieldKey;
  disposition: Disposition | null;
  confidenceBand: ConfidenceBand | null;
  eventCount: number;
  publishedBuckets: number;
}

export interface ImprovementFrictionDurationRollup {
  workflow: Workflow;
  stage: Stage;
  eventType: EventType;
  durationBucket: DurationBucket;
  eventCount: number;
  publishedBuckets: number;
}

export interface ImprovementFrictionBuildRollup {
  buildVersion: string;
  configurationVersion: string;
  eventType: EventType;
  outcomeCode: OutcomeCode;
  errorCode: ErrorCode;
  eventCount: number;
  publishedBuckets: number;
}

export type ImprovementFrictionRollupName = "fieldFriction" | "durations" | "builds";
export type ImprovementFrictionCellFamily = "periods" | ImprovementFrictionRollupName;

export interface ImprovementFrictionSuppressedGroupFlags {
  periods: boolean;
  fieldFriction: boolean;
  durations: boolean;
  builds: boolean;
}

export interface ImprovementFrictionDigest {
  schemaVersion: typeof improvementFrictionDigestSchemaVersion;
  window: ImprovementFrictionDigestWindow;
  minimumContributors: typeof improvementFrictionDigestMinimumContributors;
  suppressed: boolean;
  /** Finalized buckets in the window that contain at least one released base cell; 0 when suppressed. */
  publishedBucketCount: number;
  totalEventCount: number | null;
  periods: ReadonlyArray<ImprovementFrictionDigestPeriod>;
  rollups: {
    fieldFriction: ReadonlyArray<ImprovementFrictionFieldRollup>;
    durations: ReadonlyArray<ImprovementFrictionDurationRollup>;
    builds: ReadonlyArray<ImprovementFrictionBuildRollup>;
  };
  /** Whether any base cell that passes the family's filter was withheld below k; null when the whole window is suppressed. */
  hasSuppressedGroups: ImprovementFrictionSuppressedGroupFlags | null;
}

type DigestSourceRow = Readonly<Record<string, unknown>>;

/** Raw, snake_case SQL output handed to the allow-list mapper. */
export interface ImprovementFrictionDigestSource {
  qualifiedBucketCount: unknown;
  periods: readonly DigestSourceRow[];
  rollups: Readonly<Record<ImprovementFrictionRollupName, readonly DigestSourceRow[]>>;
  suppressedGroupFlags: Readonly<Record<ImprovementFrictionCellFamily, unknown>>;
}

export const emptyImprovementFrictionDigestSource: ImprovementFrictionDigestSource = Object.freeze({
  qualifiedBucketCount: 0,
  periods: [],
  rollups: Object.freeze({ fieldFriction: [], durations: [], builds: [] }),
  suppressedGroupFlags: Object.freeze({ periods: false, fieldFriction: false, durations: false, builds: false })
});

function digestCount(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^\d{1,16}$/u.test(text)) return null;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function enumValue<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function nullableEnumValue<T>(schema: z.ZodType<T>, value: unknown): T | null | undefined {
  if (value === null || value === undefined) return null;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function digestVersionLabel(schema: z.ZodType<string>, value: unknown): string | null {
  const parsed = schema.safeParse(value);
  return parsed.success && !looksLikeIdentifierOrTimestamp(parsed.data) ? parsed.data : null;
}

/** Result of mapping one SQL row: kept, withheld below k (sets hasSuppressedGroups), or dropped as malformed. */
type CellResult<T> = { kind: "kept"; value: T } | { kind: "below_k" } | { kind: "invalid" };

const invalidCell = Object.freeze({ kind: "invalid" as const });
const belowKCell = Object.freeze({ kind: "below_k" as const });

interface DigestMappingContext {
  readonly fromDay: number;
  readonly toDay: number;
  readonly granularity: ImprovementFrictionDigestGranularity;
  readonly bucketCapacity: number;
}

function digestPeriodStart(value: unknown, context: DigestMappingContext): string | null {
  if (typeof value !== "string") return null;
  const epochDay = epochDayFromCalendarDate(value);
  if (epochDay === null || epochDay > context.toDay) return null;
  if (context.granularity === "week") {
    return utcWeekday(epochDay) === 1 && epochDay >= isoWeekMonday(context.fromDay) ? value : null;
  }
  return epochDay >= context.fromDay ? value : null;
}

function mapPeriod(row: DigestSourceRow, context: DigestMappingContext): CellResult<ImprovementFrictionDigestPeriod> {
  const periodStart = digestPeriodStart(row.period_start, context);
  const appSurface = enumValue(improvementAppSurfaceSchema, row.app_surface);
  const workflow = enumValue(improvementWorkflowSchema, row.workflow);
  const stage = enumValue(improvementStageSchema, row.stage);
  const eventType = enumValue(improvementEventTypeSchema, row.event_type);
  const outcomeCode = enumValue(improvementOutcomeCodeSchema, row.outcome_code);
  const errorCode = enumValue(improvementErrorCodeSchema, row.error_code);
  const eventCount = digestCount(row.event_count);
  const minCellContributors = digestCount(row.min_cell_contributors);
  if (
    periodStart === null ||
    appSurface === null ||
    workflow === null ||
    stage === null ||
    eventType === null ||
    outcomeCode === null ||
    errorCode === null ||
    eventCount === null ||
    minCellContributors === null
  ) {
    return invalidCell;
  }
  // Defense in depth: SQL only sums released base cells, so this evidence is always >= k.
  if (minCellContributors < improvementFrictionDigestMinimumContributors) return belowKCell;
  // Every event row carries event_count >= 1, so a row can never have fewer events than
  // its smallest base cell has contributors.
  if (eventCount < minCellContributors) return invalidCell;
  return {
    kind: "kept",
    value: { periodStart, appSurface, workflow, stage, eventType, outcomeCode, errorCode, eventCount }
  };
}

/**
 * Shared count checks for a rollup row: every published bucket contributed at
 * least one released base cell with at least min_cell_contributors (>= 5)
 * distinct contributors, so the row has at least publishedBuckets * 5 events.
 */
function rollupCounts(
  row: DigestSourceRow,
  context: DigestMappingContext
): CellResult<{ eventCount: number; publishedBuckets: number }> {
  const eventCount = digestCount(row.event_count);
  const publishedBuckets = digestCount(row.published_buckets);
  const minCellContributors = digestCount(row.min_cell_contributors);
  if (eventCount === null || publishedBuckets === null || minCellContributors === null) return invalidCell;
  if (minCellContributors < improvementFrictionDigestMinimumContributors) return belowKCell;
  if (
    publishedBuckets < 1 ||
    publishedBuckets > context.bucketCapacity ||
    eventCount < publishedBuckets * minCellContributors
  ) {
    return invalidCell;
  }
  return { kind: "kept", value: { eventCount, publishedBuckets } };
}

function mapFieldRollup(row: DigestSourceRow, context: DigestMappingContext): CellResult<ImprovementFrictionFieldRollup> {
  const eventType = enumValue(improvementEventTypeSchema, row.event_type);
  const fieldKey = enumValue(improvementFieldKeySchema, row.field_key);
  const disposition = nullableEnumValue(improvementDispositionSchema, row.disposition);
  const confidenceBand = nullableEnumValue(improvementConfidenceBandSchema, row.confidence_band);
  if (eventType === null || fieldKey === null || disposition === undefined || confidenceBand === undefined) {
    return invalidCell;
  }
  const counts = rollupCounts(row, context);
  if (counts.kind !== "kept") return counts;
  return { kind: "kept", value: { eventType, fieldKey, disposition, confidenceBand, ...counts.value } };
}

function mapDurationRollup(
  row: DigestSourceRow,
  context: DigestMappingContext
): CellResult<ImprovementFrictionDurationRollup> {
  const workflow = enumValue(improvementWorkflowSchema, row.workflow);
  const stage = enumValue(improvementStageSchema, row.stage);
  const eventType = enumValue(improvementEventTypeSchema, row.event_type);
  const durationBucket = enumValue(improvementDurationBucketSchema, row.duration_bucket);
  if (workflow === null || stage === null || eventType === null || durationBucket === null) return invalidCell;
  const counts = rollupCounts(row, context);
  if (counts.kind !== "kept") return counts;
  return { kind: "kept", value: { workflow, stage, eventType, durationBucket, ...counts.value } };
}

function mapBuildRollup(row: DigestSourceRow, context: DigestMappingContext): CellResult<ImprovementFrictionBuildRollup> {
  const buildVersion = digestVersionLabel(digestBuildVersionSchema, row.build_version);
  const configurationVersion = digestVersionLabel(versionTokenSchema, row.configuration_version);
  const eventType = enumValue(improvementEventTypeSchema, row.event_type);
  const outcomeCode = enumValue(improvementOutcomeCodeSchema, row.outcome_code);
  const errorCode = enumValue(improvementErrorCodeSchema, row.error_code);
  if (
    buildVersion === null ||
    configurationVersion === null ||
    eventType === null ||
    outcomeCode === null ||
    errorCode === null
  ) {
    return invalidCell;
  }
  const counts = rollupCounts(row, context);
  if (counts.kind !== "kept") return counts;
  return { kind: "kept", value: { buildVersion, configurationVersion, eventType, outcomeCode, errorCode, ...counts.value } };
}

/**
 * Maps one cell family. Rows below k are withheld and flip the family's
 * hasSuppressedGroups flag (defense in depth on top of the SQL released-cell
 * filter);
 * rows with unrecognized labels or impossible counts are dropped rather than
 * echoed. A non-boolean SQL flag fails closed to true.
 */
function mapCellFamily<T>(
  rows: readonly DigestSourceRow[],
  sqlFlag: unknown,
  context: DigestMappingContext,
  mapRow: (row: DigestSourceRow, context: DigestMappingContext) => CellResult<T>
): { kept: T[]; hasSuppressed: boolean } {
  const kept: T[] = [];
  let hasSuppressed = sqlFlag !== false;
  for (const row of rows) {
    const mapped = mapRow(row, context);
    if (mapped.kind === "kept") kept.push(mapped.value);
    else if (mapped.kind === "below_k") hasSuppressed = true;
  }
  return { kept, hasSuppressed };
}

/**
 * Builds the digest field-by-field from raw SQL rows. Nothing from a source
 * row is copied unless it is named here and passes enum/count validation.
 * Exact contributor counts are validated and then dropped; they are never
 * returned.
 */
export function buildImprovementFrictionDigest(
  window: ImprovementFrictionDigestWindow,
  source: ImprovementFrictionDigestSource
): ImprovementFrictionDigest {
  const { from, to } = resolvedWindowDays(window);
  const context: DigestMappingContext = Object.freeze({
    fromDay: from,
    toDay: to,
    granularity: window.granularity,
    bucketCapacity: improvementFrictionDigestBucketCapacity(window)
  });
  const resolvedWindow = Object.freeze({
    from: window.from,
    to: window.to,
    granularity: window.granularity,
    days: window.days
  });

  const qualified = digestCount(source.qualifiedBucketCount);
  // Fail closed: a missing, malformed, or impossible bucket count suppresses the whole window.
  if (qualified === null || qualified < 1 || qualified > context.bucketCapacity) {
    return Object.freeze({
      schemaVersion: improvementFrictionDigestSchemaVersion,
      window: resolvedWindow,
      minimumContributors: improvementFrictionDigestMinimumContributors,
      suppressed: true,
      publishedBucketCount: 0,
      totalEventCount: null,
      periods: [],
      rollups: { fieldFriction: [], durations: [], builds: [] },
      hasSuppressedGroups: null
    });
  }

  const flags = source.suppressedGroupFlags;
  const periods = mapCellFamily(source.periods, flags.periods, context, mapPeriod);
  const fieldFriction = mapCellFamily(source.rollups.fieldFriction, flags.fieldFriction, context, mapFieldRollup);
  const durations = mapCellFamily(source.rollups.durations, flags.durations, context, mapDurationRollup);
  const builds = mapCellFamily(source.rollups.builds, flags.builds, context, mapBuildRollup);

  return Object.freeze({
    schemaVersion: improvementFrictionDigestSchemaVersion,
    window: resolvedWindow,
    minimumContributors: improvementFrictionDigestMinimumContributors,
    suppressed: false,
    publishedBucketCount: qualified,
    totalEventCount: periods.kept.reduce((total, period) => total + period.eventCount, 0),
    periods: periods.kept,
    rollups: {
      fieldFriction: fieldFriction.kept,
      durations: durations.kept,
      builds: builds.kept
    },
    hasSuppressedGroups: {
      periods: periods.hasSuppressed,
      fieldFriction: fieldFriction.hasSuppressed,
      durations: durations.hasSuppressed,
      builds: builds.hasSuppressed
    }
  });
}
