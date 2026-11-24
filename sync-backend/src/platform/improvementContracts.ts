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
