import { z } from "zod";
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

const isoTimestampSchema = z.string().datetime({ offset: true });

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

export type ImprovementEventInput = z.infer<typeof improvementEventInputSchema>;
export type ImprovementEventBatch = z.infer<typeof improvementEventBatchSchema>;
export type ImprovementConfigValues = z.infer<typeof improvementConfigValuesSchema>;
export type ImprovementCandidateInput = z.infer<typeof improvementCandidateInputSchema>;
export type ImprovementReleaseInput = z.infer<typeof improvementReleaseInputSchema>;
export type ImprovementRollbackInput = z.infer<typeof improvementRollbackInputSchema>;
export type ImprovementSafetySignal = z.infer<typeof improvementSafetySignalSchema>;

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
 * Covers row-level identifiers, identity/cohort columns, sub-day timestamps,
 * and version labels the digest deliberately withholds.
 */
export const frictionDigestForbiddenKeys = Object.freeze([
  "event_id",
  "eventId",
  "workflow_run_id",
  "workflowRunId",
  "contributor_hash",
  "contributorHash",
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
 * Validates the digest query against a single clock reading. Returns null for
 * any invalid query: unknown keys, malformed or impossible dates, from > to,
 * to in the future, from before the 90-day event retention window, or a span
 * longer than 90 days.
 */
export function resolveImprovementFrictionDigestWindow(
  query: unknown,
  now: Date
): ImprovementFrictionDigestWindow | null {
  const parsed = improvementFrictionDigestQuerySchema.safeParse(query);
  const nowMs = now.getTime();
  if (!parsed.success || !Number.isFinite(nowMs)) return null;

  const today = Math.floor(nowMs / dayMs);
  const to = parsed.data.to === undefined ? today : epochDayFromCalendarDate(parsed.data.to);
  if (to === null) return null;
  const from =
    parsed.data.from === undefined
      ? to - (improvementFrictionDigestDefaultSpanDays - 1)
      : epochDayFromCalendarDate(parsed.data.from);
  if (from === null) return null;

  const days = to - from + 1;
  if (
    from > to ||
    to > today ||
    from < today - (improvementFrictionDigestRetentionDays - 1) ||
    days > improvementFrictionDigestMaxSpanDays
  ) {
    return null;
  }

  return Object.freeze({
    from: calendarDateFromEpochDay(from),
    to: calendarDateFromEpochDay(to),
    granularity: parsed.data.granularity ?? "week",
    days
  });
}

/** UTC instant bounds for event-table filtering: [startInclusive, endExclusive). */
export function improvementFrictionDigestEventBounds(
  window: ImprovementFrictionDigestWindow
): Readonly<{ startInclusive: string; endExclusive: string }> {
  const from = epochDayFromCalendarDate(window.from);
  const to = epochDayFromCalendarDate(window.to);
  if (from === null || to === null || from > to) {
    throw new Error("Friction digest window must be resolved before querying.");
  }
  return Object.freeze({
    startInclusive: `${calendarDateFromEpochDay(from)}T00:00:00.000Z`,
    endExclusive: `${calendarDateFromEpochDay(to + 1)}T00:00:00.000Z`
  });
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

export interface ImprovementFrictionFieldRollup {
  eventType: EventType;
  fieldKey: FieldKey;
  disposition: Disposition | null;
  confidenceBand: ConfidenceBand | null;
  eventCount: number;
  contributorCount: number;
}

export interface ImprovementFrictionDurationRollup {
  workflow: Workflow;
  stage: Stage;
  eventType: EventType;
  durationBucket: DurationBucket;
  eventCount: number;
  contributorCount: number;
}

export interface ImprovementFrictionBuildRollup {
  buildVersion: string;
  configurationVersion: string;
  eventType: EventType;
  outcomeCode: OutcomeCode;
  errorCode: ErrorCode;
  eventCount: number;
  contributorCount: number;
}

export interface ImprovementFrictionDigest {
  schemaVersion: typeof improvementFrictionDigestSchemaVersion;
  window: ImprovementFrictionDigestWindow;
  minimumContributors: typeof improvementFrictionDigestMinimumContributors;
  contributorCount: number;
  suppressed: boolean;
  totalEventCount: number | null;
  periods: ReadonlyArray<ImprovementFrictionDigestPeriod>;
  rollups: {
    fieldFriction: ReadonlyArray<ImprovementFrictionFieldRollup>;
    durations: ReadonlyArray<ImprovementFrictionDurationRollup>;
    builds: ReadonlyArray<ImprovementFrictionBuildRollup>;
  };
  suppressedGroups: { fieldFriction: number; durations: number; builds: number };
}

type DigestSourceRow = Readonly<Record<string, unknown>>;
export type ImprovementFrictionRollupName = "fieldFriction" | "durations" | "builds";

/** Raw, snake_case SQL output handed to the allow-list mapper. */
export interface ImprovementFrictionDigestSource {
  contributorCount: unknown;
  periods: readonly DigestSourceRow[];
  rollups: Readonly<Record<ImprovementFrictionRollupName, readonly DigestSourceRow[]>>;
  suppressedGroupCounts: Readonly<Record<ImprovementFrictionRollupName, unknown>>;
}

export const emptyImprovementFrictionDigestSource: ImprovementFrictionDigestSource = Object.freeze({
  contributorCount: 0,
  periods: [],
  rollups: Object.freeze({ fieldFriction: [], durations: [], builds: [] }),
  suppressedGroupCounts: Object.freeze({ fieldFriction: 0, durations: 0, builds: 0 })
});

function digestCount(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^\d{1,16}$/u.test(text)) return null;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function enumValue<T extends string>(schema: z.ZodType<T>, value: unknown): T | null {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function nullableEnumValue<T extends string>(schema: z.ZodType<T>, value: unknown): T | null | undefined {
  if (value === null || value === undefined) return null;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function digestPeriodStart(value: unknown): string | null {
  return typeof value === "string" && epochDayFromCalendarDate(value) !== null ? value : null;
}

function mapPeriod(row: DigestSourceRow): ImprovementFrictionDigestPeriod | null {
  const periodStart = digestPeriodStart(row.period_start);
  const appSurface = enumValue(improvementAppSurfaceSchema, row.app_surface);
  const workflow = enumValue(improvementWorkflowSchema, row.workflow);
  const stage = enumValue(improvementStageSchema, row.stage);
  const eventType = enumValue(improvementEventTypeSchema, row.event_type);
  const outcomeCode = enumValue(improvementOutcomeCodeSchema, row.outcome_code);
  const errorCode = enumValue(improvementErrorCodeSchema, row.error_code);
  const eventCount = digestCount(row.event_count);
  if (
    periodStart === null ||
    appSurface === null ||
    workflow === null ||
    stage === null ||
    eventType === null ||
    outcomeCode === null ||
    errorCode === null ||
    eventCount === null
  ) {
    return null;
  }
  return { periodStart, appSurface, workflow, stage, eventType, outcomeCode, errorCode, eventCount };
}

function mapFieldRollup(row: DigestSourceRow): ImprovementFrictionFieldRollup | null {
  const eventType = enumValue(improvementEventTypeSchema, row.event_type);
  const fieldKey = enumValue(improvementFieldKeySchema, row.field_key);
  const disposition = nullableEnumValue(improvementDispositionSchema, row.disposition);
  const confidenceBand = nullableEnumValue(improvementConfidenceBandSchema, row.confidence_band);
  const eventCount = digestCount(row.event_count);
  const contributorCount = digestCount(row.contributor_count);
  if (
    eventType === null ||
    fieldKey === null ||
    disposition === undefined ||
    confidenceBand === undefined ||
    eventCount === null ||
    contributorCount === null
  ) {
    return null;
  }
  return { eventType, fieldKey, disposition, confidenceBand, eventCount, contributorCount };
}

function mapDurationRollup(row: DigestSourceRow): ImprovementFrictionDurationRollup | null {
  const workflow = enumValue(improvementWorkflowSchema, row.workflow);
  const stage = enumValue(improvementStageSchema, row.stage);
  const eventType = enumValue(improvementEventTypeSchema, row.event_type);
  const durationBucket = enumValue(improvementDurationBucketSchema, row.duration_bucket);
  const eventCount = digestCount(row.event_count);
  const contributorCount = digestCount(row.contributor_count);
  if (
    workflow === null ||
    stage === null ||
    eventType === null ||
    durationBucket === null ||
    eventCount === null ||
    contributorCount === null
  ) {
    return null;
  }
  return { workflow, stage, eventType, durationBucket, eventCount, contributorCount };
}

function mapBuildRollup(row: DigestSourceRow): ImprovementFrictionBuildRollup | null {
  const buildVersion = enumValue(versionTokenSchema, row.build_version);
  const configurationVersion = enumValue(versionTokenSchema, row.configuration_version);
  const eventType = enumValue(improvementEventTypeSchema, row.event_type);
  const outcomeCode = enumValue(improvementOutcomeCodeSchema, row.outcome_code);
  const errorCode = enumValue(improvementErrorCodeSchema, row.error_code);
  const eventCount = digestCount(row.event_count);
  const contributorCount = digestCount(row.contributor_count);
  if (
    buildVersion === null ||
    configurationVersion === null ||
    eventType === null ||
    outcomeCode === null ||
    errorCode === null ||
    eventCount === null ||
    contributorCount === null
  ) {
    return null;
  }
  return { buildVersion, configurationVersion, eventType, outcomeCode, errorCode, eventCount, contributorCount };
}

/**
 * Applies k-anonymity to one rollup: rows below the minimum contributor count
 * are dropped and counted as suppressed (defense in depth on top of the SQL
 * HAVING clause); rows with unrecognized labels or counts are dropped silently
 * rather than echoed.
 */
function applyRollupSuppression<T extends { contributorCount: number }>(
  rows: readonly DigestSourceRow[],
  sqlSuppressedCount: unknown,
  mapRow: (row: DigestSourceRow) => T | null
): { kept: T[]; suppressed: number } {
  const kept: T[] = [];
  let suppressed = digestCount(sqlSuppressedCount) ?? 0;
  for (const row of rows) {
    const mapped = mapRow(row);
    if (!mapped) continue;
    if (mapped.contributorCount < improvementFrictionDigestMinimumContributors) {
      suppressed += 1;
      continue;
    }
    kept.push(mapped);
  }
  return { kept, suppressed };
}

/**
 * Builds the digest field-by-field from raw SQL rows. Nothing from a source
 * row is copied unless it is named here and passes enum/count validation.
 */
export function buildImprovementFrictionDigest(
  window: ImprovementFrictionDigestWindow,
  source: ImprovementFrictionDigestSource
): ImprovementFrictionDigest {
  const contributorCount = digestCount(source.contributorCount) ?? 0;
  const resolvedWindow = Object.freeze({
    from: window.from,
    to: window.to,
    granularity: window.granularity,
    days: window.days
  });

  if (contributorCount < improvementFrictionDigestMinimumContributors) {
    return Object.freeze({
      schemaVersion: improvementFrictionDigestSchemaVersion,
      window: resolvedWindow,
      minimumContributors: improvementFrictionDigestMinimumContributors,
      contributorCount,
      suppressed: true,
      totalEventCount: null,
      periods: [],
      rollups: { fieldFriction: [], durations: [], builds: [] },
      suppressedGroups: { fieldFriction: 0, durations: 0, builds: 0 }
    });
  }

  const periods = source.periods.map(mapPeriod).filter((row): row is ImprovementFrictionDigestPeriod => row !== null);
  const fieldFriction = applyRollupSuppression(
    source.rollups.fieldFriction,
    source.suppressedGroupCounts.fieldFriction,
    mapFieldRollup
  );
  const durations = applyRollupSuppression(
    source.rollups.durations,
    source.suppressedGroupCounts.durations,
    mapDurationRollup
  );
  const builds = applyRollupSuppression(source.rollups.builds, source.suppressedGroupCounts.builds, mapBuildRollup);

  return Object.freeze({
    schemaVersion: improvementFrictionDigestSchemaVersion,
    window: resolvedWindow,
    minimumContributors: improvementFrictionDigestMinimumContributors,
    contributorCount,
    suppressed: false,
    totalEventCount: periods.reduce((total, period) => total + period.eventCount, 0),
    periods,
    rollups: {
      fieldFriction: fieldFriction.kept,
      durations: durations.kept,
      builds: builds.kept
    },
    suppressedGroups: {
      fieldFriction: fieldFriction.suppressed,
      durations: durations.suppressed,
      builds: builds.suppressed
    }
  });
}
