import { createHash, randomUUID } from "node:crypto";
import type {
  ImprovementCandidateInput,
  ImprovementConfigResponse,
  ImprovementEventInput,
  ImprovementFrictionCellFamily,
  ImprovementFrictionDigest,
  ImprovementFrictionDigestWindow,
  ImprovementFrictionRollupName,
  ImprovementReleaseInput,
  ImprovementRollbackInput,
  ImprovementSafetySignal,
  ImprovementSummary
} from "./improvementContracts";
import {
  buildImprovementFrictionDigest,
  builtinImprovementConfig,
  emptyImprovementFrictionDigestSource,
  frictionDigestBuildVersionSqlPattern,
  improvementFrictionDigestEventBounds,
  improvementFrictionDigestMinimumContributors,
  improvementSafetySignalSchema,
  improvementSchemaVersion,
  partitionImprovementEventsByCaptureAge
} from "./improvementContracts";
import {
  improvementAnalysisBaselineConfigVersion,
  improvementAnalysisCandidateIdForDataset,
  improvementAnalysisDatasetVersionPrefix,
  improvementAnalysisMaxConfigurationVersions,
  improvementAnalysisReceiptIdForDataset,
  improvementAnalysisServedReleaseStages,
  improvementAnalysisWindowDays,
  improvementStatusesReleasable,
  type ImprovementAnalysisCandidateRecord,
  type ImprovementAnalysisStoredCandidate,
  type ImprovementAnalysisWriteResult,
  type ImprovementOpportunitySnapshot
} from "./improvementAnalysisRun";
import { improvementRuntimeProposalVersions } from "./improvementCandidateAnalysis";
import {
  ImprovementAccountScope,
  ImprovementAdminWriteResult,
  ImprovementAnalysisSession,
  ImprovementEventReplayConflictError,
  ImprovementEventWriteResult,
  ImprovementStore
} from "./improvementStore";

type QueryRow = Record<string, unknown>;

export interface ImprovementQueryClient {
  query(text: string, values?: unknown[]): Promise<{ rows: QueryRow[] }>;
}

export interface ImprovementTransactionClient extends ImprovementQueryClient {
  release(): void;
}

export interface ImprovementConnectionProvider extends ImprovementQueryClient {
  connect(): Promise<ImprovementTransactionClient>;
}

// Friction digest SQL. Every data statement is a parameterized SELECT over
// improvement_events scoped by account_id = $1 and takes the same six
// parameters:
//   $1 account_id, $2 window start (inclusive, UTC midnight),
//   $3 window end (exclusive, UTC midnight), $4 snapshot timestamp read once
//   inside the read-only transaction, $5 granularity ('day' | 'week'),
//   $6 k, the minimum number of distinct contributor hashes in a released
//   base cell.
//
// Released base cells. Every data statement starts with the same CTE prefix,
// frictionDigestCellsCteSql. `base` groups the window's unexpired events by one
// UTC day and the full label tuple of every family (all 12 label columns). k is
// applied exactly once, to those finest cells: `released` keeps the cells with
// >= k distinct contributor hashes and `withheld` keeps the rest. Every number
// the digest returns (periods, rollups, bucket counts, either granularity) is a
// sum of whole released base cells. Nothing is read from `withheld` except one
// EXISTS boolean per family. So within one snapshot, the difference between any
// two digest numbers (across windows, granularities, or families) is a signed
// sum of whole released base cells, and it can never expose a withheld cell.
//
// contributor_hash is only ever read through COUNT(DISTINCT contributor_hash);
// row-level IDs, role_class, and version labels other than build/configuration
// are never selected.
const frictionDigestEventWindow =
  "account_id = $1 AND occurred_at >= $2::timestamptz AND occurred_at < $3::timestamptz AND expires_at > $4::timestamptz";

/**
 * The full label tuple of a base cell: every label column that any digest
 * family groups by. The nullable columns (field_key, disposition,
 * confidence_band) group with NULLs equal, as GROUP BY does.
 */
export const frictionDigestBaseCellLabelColumns = Object.freeze([
  "app_surface",
  "workflow",
  "stage",
  "event_type",
  "outcome_code",
  "error_code",
  "field_key",
  "disposition",
  "confidence_band",
  "duration_bucket",
  "build_version",
  "configuration_version"
] as const);

/** The event's UTC calendar day: the time dimension of a base cell. */
export const frictionDigestCellDaySql = "(occurred_at AT TIME ZONE 'UTC')::date";

/**
 * The bucket of a released base cell: its UTC day, or the Monday of its ISO
 * week. Casting to timestamp (without time zone) keeps date_trunc independent of
 * the session time zone. A week value is a sum of released day-level base cells.
 */
export const frictionDigestBucketStartSql =
  "CASE WHEN $5::text = 'week' THEN date_trunc('week', cell_day::timestamp)::date ELSE cell_day END";

export const frictionDigestSnapshotSql = `SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS snapshot_at`;

const frictionDigestSnapshotPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;

const frictionDigestBaseCellLabels = frictionDigestBaseCellLabelColumns.join(", ");

/** The shared CTE prefix of every digest data statement: base, released, and withheld cells. */
export const frictionDigestCellsCteSql = `WITH base AS (
  SELECT ${frictionDigestCellDaySql} AS cell_day,
         ${frictionDigestBaseCellLabels},
         SUM(event_count) AS cell_event_count,
         COUNT(DISTINCT contributor_hash) AS cell_contributor_count
  FROM improvement_events
  WHERE ${frictionDigestEventWindow}
  GROUP BY ${frictionDigestCellDaySql},
           ${frictionDigestBaseCellLabels}
),
released AS (
  SELECT ${frictionDigestBucketStartSql} AS bucket_start,
         ${frictionDigestBaseCellLabels},
         cell_event_count,
         cell_contributor_count
  FROM base
  WHERE cell_contributor_count >= $6::integer
),
withheld AS (
  SELECT ${frictionDigestBaseCellLabels}
  FROM base
  WHERE cell_contributor_count < $6::integer
)`;

type FrictionDigestCellSource = "released" | "withheld";

/**
 * Builds labels are limited to `web.local` or compact dotted numeric build
 * numbers, and configuration labels must name a server-owned workflow config
 * for the same account. Anything else (UUIDs, hashes, timestamps, unregistered
 * labels) never reaches a builds row. The filter is applied to whole base
 * cells, which carry both labels.
 */
function frictionDigestBuildsFilter(source: FrictionDigestCellSource): string {
  return `(build_version = 'web.local' OR build_version ~ '${frictionDigestBuildVersionSqlPattern}')
  AND EXISTS (
    SELECT 1 FROM improvement_workflow_configs cfg
    WHERE cfg.account_id = $1
      AND cfg.config_version = ${source}.configuration_version
  )`;
}

const frictionDigestCellFamilies: Readonly<
  Record<
    ImprovementFrictionCellFamily,
    Readonly<{ columns: readonly string[]; filter: ((source: FrictionDigestCellSource) => string) | null }>
  >
> = Object.freeze({
  periods: Object.freeze({
    columns: Object.freeze(["app_surface", "workflow", "stage", "event_type", "outcome_code", "error_code"]),
    filter: null
  }),
  fieldFriction: Object.freeze({
    columns: Object.freeze(["event_type", "field_key", "disposition", "confidence_band"]),
    filter: () => "field_key IS NOT NULL"
  }),
  durations: Object.freeze({
    columns: Object.freeze(["workflow", "stage", "event_type", "duration_bucket"]),
    filter: null
  }),
  builds: Object.freeze({
    columns: Object.freeze(["build_version", "configuration_version", "event_type", "outcome_code", "error_code"]),
    filter: frictionDigestBuildsFilter
  })
});

/** The family's base-cell filter as a WHERE clause over released or withheld cells ("" if none). */
function frictionDigestFamilyWhere(family: ImprovementFrictionCellFamily, source: FrictionDigestCellSource): string {
  const filter = frictionDigestCellFamilies[family].filter;
  return filter ? `\nWHERE ${filter(source)}` : "";
}

function ascending(columns: readonly string[]): string {
  return columns.map((column) => `${column} ASC`).join(", ");
}

/** Number of buckets in the window that contain at least one released base cell. */
export const frictionDigestQualifiedBucketSql = `${frictionDigestCellsCteSql}
SELECT COUNT(DISTINCT bucket_start)::text AS qualified_bucket_count
FROM released`;

const periodColumns = frictionDigestCellFamilies.periods.columns;
// One row per (bucket, period labels): the sum of the released base cells in it.
// period_start is rendered as text so no driver-side timezone conversion can shift
// the date. min_cell_contributors (always >= k here) is evidence for the mapper's
// defense-in-depth check; it is never returned.
export const frictionDigestPeriodSql = `${frictionDigestCellsCteSql}
SELECT to_char(bucket_start::timestamp, 'YYYY-MM-DD') AS period_start, ${periodColumns.join(", ")},
       SUM(cell_event_count)::text AS event_count,
       MIN(cell_contributor_count)::text AS min_cell_contributors
FROM released
GROUP BY bucket_start, ${periodColumns.join(", ")}
ORDER BY bucket_start ASC, ${ascending(periodColumns)}`;

/** One row per family label set: the sum of its released base cells across the window. */
function buildFrictionDigestRollupSql(name: ImprovementFrictionRollupName): string {
  const { columns } = frictionDigestCellFamilies[name];
  const labels = columns.join(", ");
  return `${frictionDigestCellsCteSql}
SELECT ${labels},
       SUM(cell_event_count)::text AS event_count,
       COUNT(DISTINCT bucket_start)::text AS published_buckets,
       MIN(cell_contributor_count)::text AS min_cell_contributors
FROM released${frictionDigestFamilyWhere(name, "released")}
GROUP BY ${labels}
ORDER BY SUM(cell_event_count) DESC, ${ascending(columns)}`;
}

export const frictionDigestRollupSql: Readonly<Record<ImprovementFrictionRollupName, string>> = Object.freeze({
  fieldFriction: buildFrictionDigestRollupSql("fieldFriction"),
  durations: buildFrictionDigestRollupSql("durations"),
  builds: buildFrictionDigestRollupSql("builds")
});

/** Whether any withheld base cell passes the family's filter: a boolean only, never how many. */
function buildFrictionDigestSuppressedGroupSql(family: ImprovementFrictionCellFamily): string {
  return `${frictionDigestCellsCteSql}
SELECT EXISTS (
  SELECT 1 FROM withheld${frictionDigestFamilyWhere(family, "withheld").replace(/\n/gu, "\n  ")}
) AS has_suppressed_groups`;
}

export const frictionDigestSuppressedGroupSql: Readonly<Record<ImprovementFrictionCellFamily, string>> = Object.freeze({
  periods: buildFrictionDigestSuppressedGroupSql("periods"),
  fieldFriction: buildFrictionDigestSuppressedGroupSql("fieldFriction"),
  durations: buildFrictionDigestSuppressedGroupSql("durations"),
  builds: buildFrictionDigestSuppressedGroupSql("builds")
});

const frictionDigestRollupNames: readonly ImprovementFrictionRollupName[] = ["fieldFriction", "durations", "builds"];
const frictionDigestCellFamilyNames: readonly ImprovementFrictionCellFamily[] = ["periods", ...frictionDigestRollupNames];

const adminResult = (
  status: ImprovementAdminWriteResult["status"],
  revision: number | null
): ImprovementAdminWriteResult => Object.freeze({ status, revision });

/** Thrown inside the analysis transaction so a blocked write rolls back everything it staged. */
class ImprovementAnalysisBlockedRollback extends Error {
  constructor() {
    super("Improvement analysis write blocked; transaction rolled back.");
    this.name = "ImprovementAnalysisBlockedRollback";
  }
}

/**
 * improvement_events columns read by the analysis snapshot. Must list every column the SQL below
 * touches (a unit test parses the SQL against migration 035 to enforce that); the analysis run
 * refuses if any listed column is outside the allowlist in improvementAnalysisRun.ts.
 * contributor_hash is used ONLY inside the SQL to join improvement_canary_assignments; it is never
 * selected out of the database.
 */
export const improvementOpportunitySnapshotEventColumns: readonly string[] = Object.freeze([
  "account_id",
  "configuration_version",
  "workflow_run_id",
  "contributor_hash",
  "event_type",
  "event_count",
  "occurred_at",
  "received_at",
  "expires_at"
]);

/**
 * Per-configuration workflow counts over the account's retained events, restricted to the
 * explicit baseline ($3) and the finite proposal versions ($2 holds both; $5 holds proposals only).
 * The window is the retention predicate itself (expires_at > statement time), so analysis sees
 * exactly what retention keeps: rows written since migration 041 expire 90 days after the later of
 * occurred_at and server receipt (a backlog event delivered today with occurred_at 120 days ago is
 * analyzed for 90 days), and older 035 rows keep expires_at = occurred_at + 90 days (the previous
 * occurred_at window). The served-release checks below still compare occurred_at AND received_at,
 * so an old event can only count as baseline evidence, never as canary evidence for a release that
 * started after it occurred.
 * Runs are grouped by (configuration_version, workflow_run_id); the run UUID and contributor hash
 * never leave the database, and only aggregate counts are returned.
 *
 * A run COUNTS when it is a baseline run, or when ALL of these hold for one served release
 * ($4 = served stages) of the run's exact configuration version in this account:
 *   - the run has exactly one contributor, and improvement_canary_assignments holds an assigned=TRUE
 *     row for that contributor and that release (written only when GET /v1/improvement/config
 *     actually served the release to that contributor);
 *   - the run's earliest occurred_at AND the server's receipt of its first event are both at or
 *     after the release's stage start and the contributor's assignment (so a workflow that happened
 *     before the contributor was served the release never counts, even when uploaded afterwards;
 *     ingestion stores events up to the 180-day capture-age cap, so a delivered backlog can be old);
 *   - the run's latest occurred_at AND the server's receipt of its last event are both before the
 *     release's active window ended: its expiry, or, once no longer active, the earliest of its
 *     status transition (updated_at), any rollback receipt, and any successor stage start.
 * Uncounted runs are reported only as excluded_unverified_workflows.
 * started = runs with workflow_started; completed = started AND completed;
 * abandoned = started AND abandoned AND NOT completed; corrected/reworked = completed AND flag;
 * inconsistent = completed/abandoned without started, or completed AND abandoned.
 * This counting keeps every ccm.improvementAggregate.v1 invariant true by construction.
 * The window and retention predicates use statement_timestamp(), not CURRENT_TIMESTAMP: in an
 * analysis session this statement runs after the account analysis-run lock wait, and the
 * transaction-start time CURRENT_TIMESTAMP returns would predate that wait.
 */
export const improvementOpportunitySnapshotEventsSql = `WITH runs AS (
  SELECT configuration_version, workflow_run_id,
         bool_or(event_type = 'workflow_started') AS started,
         bool_or(event_type = 'workflow_completed') AS completed,
         bool_or(event_type = 'workflow_abandoned') AS abandoned,
         bool_or(event_type = 'field_corrected') AS corrected,
         bool_or(event_type = 'case_rework_recorded') AS reworked,
         SUM(CASE WHEN event_type IN ('ai_succeeded', 'sync_succeeded', 'parser_completed')
                  THEN event_count ELSE 0 END) AS successful_operations,
         SUM(CASE WHEN event_type IN ('ai_failed', 'sync_failed')
                  THEN event_count ELSE 0 END) AS failed_operations,
         MIN(occurred_at) AS first_event_at,
         MAX(occurred_at) AS last_event_at,
         MIN(received_at) AS first_received_at,
         MAX(received_at) AS last_received_at,
         MIN(contributor_hash) AS run_contributor,
         COUNT(DISTINCT contributor_hash) AS contributor_count
  FROM improvement_events
  WHERE account_id = $1
    AND configuration_version = ANY($2::text[])
    AND expires_at > statement_timestamp()
  GROUP BY configuration_version, workflow_run_id
),
served_windows AS (
  SELECT release.release_id, release.config_version, release.stage_started_at AS window_started_at,
         CASE WHEN release.status = 'active' THEN release.expires_at
              ELSE LEAST(
                release.expires_at,
                release.updated_at,
                (SELECT MIN(rollback.created_at) FROM improvement_rollbacks rollback
                 WHERE rollback.account_id = release.account_id AND rollback.release_id = release.release_id),
                (SELECT MIN(successor.stage_started_at) FROM improvement_releases successor
                 WHERE successor.account_id = release.account_id
                   AND successor.previous_release_id = release.release_id)
              )
         END AS window_ended_at
  FROM improvement_releases release
  WHERE release.account_id = $1 AND release.stage = ANY($4::text[]) AND release.config_version = ANY($5::text[])
),
served_versions AS (
  SELECT config_version, MIN(window_started_at) AS served_since
  FROM served_windows
  GROUP BY config_version
),
classified AS (
  SELECT runs.*, served_versions.served_since,
         (runs.configuration_version = $3 OR (
           runs.contributor_count = 1 AND EXISTS (
             SELECT 1
             FROM served_windows served
             INNER JOIN improvement_canary_assignments assignment
               ON assignment.account_id = $1
              AND assignment.release_id = served.release_id
              AND assignment.contributor_hash = runs.run_contributor
              AND assignment.assigned = TRUE
             WHERE served.config_version = runs.configuration_version
               AND runs.first_event_at >= GREATEST(served.window_started_at, assignment.assigned_at)
               AND runs.first_received_at >= GREATEST(served.window_started_at, assignment.assigned_at)
               AND runs.last_event_at < served.window_ended_at
               AND runs.last_received_at < served.window_ended_at
           ))) AS counted
  FROM runs
  LEFT JOIN served_versions ON served_versions.config_version = runs.configuration_version
)
SELECT configuration_version,
       COUNT(*) FILTER (WHERE counted AND started)::text AS started_workflows,
       COUNT(*) FILTER (WHERE counted AND started AND completed)::text AS completed_workflows,
       COUNT(*) FILTER (WHERE counted AND started AND abandoned AND NOT completed)::text AS abandoned_workflows,
       COUNT(*) FILTER (WHERE counted AND started AND completed AND corrected)::text AS corrected_workflows,
       COUNT(*) FILTER (WHERE counted AND started AND completed AND reworked)::text AS reworked_workflows,
       COALESCE(SUM(successful_operations) FILTER (WHERE counted), 0)::text AS successful_operations,
       COALESCE(SUM(failed_operations) FILTER (WHERE counted), 0)::text AS failed_operations,
       COUNT(*) FILTER (
         WHERE counted AND (((completed OR abandoned) AND NOT started) OR (completed AND abandoned))
       )::text AS inconsistent_workflows,
       COUNT(*) FILTER (WHERE NOT counted)::text AS excluded_unverified_workflows,
       MIN(served_since) AS served_release_started_at,
       MAX(last_event_at) FILTER (WHERE counted) AS last_event_at
FROM classified
GROUP BY configuration_version
ORDER BY configuration_version ASC
LIMIT $6`;

/**
 * Second advisory-lock key of the account-scoped analysis-run lock: (hashtext(account_id),
 * hashtext('analysis-run')). Only analysis transactions take it, always FIRST.
 *
 * Advisory lock order (every key is (account_id, <second key>), transaction-scoped):
 *   analysis run / recordAnalysisCandidate: analysis-run -> analysis:<version> -> <version>
 *   createRelease:                          <candidate_id> -> <version>
 *   createRollback:                         <rollback_id>
 *   recordSafetySignal:                     <version>
 * No writer other than the analysis takes analysis-run or analysis:<version>, and the analysis
 * takes them only before <version>, so no wait-for cycle can form between these writers.
 */
export const improvementAnalysisRunLockKey = "analysis-run" as const;

const improvementAdvisoryLockSql = "SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))";

/** Takes the account-scoped analysis-run lock; must be the first lock of an analysis transaction. */
async function lockAnalysisRun(client: ImprovementQueryClient, scope: ImprovementAccountScope): Promise<void> {
  await client.query(improvementAdvisoryLockSql, [scope.accountId, improvementAnalysisRunLockKey]);
}

/** Defense in depth: synthetic accounts store only "synthetic"; others only "approved_deidentified". */
function assertAnalysisPostureMatchesScope(scope: ImprovementAccountScope, record: ImprovementAnalysisCandidateRecord): void {
  if (scope.synthetic !== (record.dataset.dataPosture === "synthetic")) {
    throw new Error("Improvement analysis dataset posture does not match the account scope.");
  }
}

/** Safety-signal versions among the finite proposal set, for the analysis snapshot. */
export const improvementOpportunitySnapshotSafetySql = `SELECT DISTINCT configuration_version
FROM improvement_safety_signals
WHERE account_id = $1 AND configuration_version = ANY($2::text[])
ORDER BY configuration_version ASC`;

/** Final in-transaction safety check, run under the safety writer's (account, version) lock. */
export const improvementAnalysisFinalSafetyCheckSql = `SELECT 1
FROM improvement_safety_signals
WHERE account_id = $1 AND configuration_version = $2
LIMIT 1`;

/**
 * Analysis-generated, runtime-only open candidates for the exact versions, with their receipt dataset.
 * "Open" is judged at statement time (after the account lock wait), never at transaction start, so a
 * run that queued across a candidate's expiry cannot reuse it as an open candidate.
 */
export const improvementAnalysisOpenCandidatesSql = `SELECT candidate.candidate_id, candidate.revision, candidate.status, candidate.evaluation_receipt_id,
       candidate.observed_problem_code, candidate.hypothesis_code, candidate.change_kind,
       candidate.target_metric, candidate.risk_class, candidate.baseline_config_version,
       candidate.candidate_config_version, candidate.rollback_config_version,
       candidate.baseline_metric_basis_points, candidate.candidate_metric_basis_points,
       candidate.sample_count, candidate.hard_gate_status, candidate.data_quality_status,
       candidate.correction_regression_status, candidate.rework_regression_status,
       candidate.error_regression_status, candidate.abandonment_regression_status, candidate.expires_at,
       receipt.dataset_id, dataset.dataset_version, dataset.data_posture, dataset.fixture_count,
       dataset.status AS dataset_status
FROM improvement_candidates candidate
INNER JOIN improvement_evaluation_receipts receipt
  ON receipt.account_id = candidate.account_id AND receipt.receipt_id = candidate.evaluation_receipt_id
INNER JOIN improvement_evaluation_datasets dataset
  ON dataset.account_id = receipt.account_id AND dataset.dataset_id = receipt.dataset_id
WHERE candidate.account_id = $1 AND candidate.candidate_config_version = $2
  AND candidate.baseline_config_version = $3
  AND candidate.change_kind = 'runtime_configuration' AND candidate.risk_class = 'nonclinical_runtime'
  AND candidate.status IN ('evaluated', 'released') AND candidate.expires_at > statement_timestamp()
ORDER BY candidate.created_at DESC, candidate.candidate_id ASC`;

/**
 * Supersede an older passing analysis candidate: status 'rejected' (never releasable) and a revision
 * bump, so neither its stored gates nor its old revision can pass the release path again.
 */
export const improvementAnalysisSupersedeCandidateSql = `UPDATE improvement_candidates
SET status = 'rejected', revision = revision + 1, updated_at = CURRENT_TIMESTAMP
WHERE account_id = $1 AND candidate_id = $2 AND revision = $3 AND status IN ('evaluated', 'released')
RETURNING revision`;

/**
 * Roll back every still-active release of a candidate the analysis just superseded, in the same
 * transaction and under the same (account, version) lock, so a rejected candidate stops being served.
 * Each returned release gets an automatic improvement_rollbacks receipt.
 * updated_at uses statement_timestamp(), not CURRENT_TIMESTAMP: this runs after the advisory-lock
 * waits, and a transaction-start timestamp would backdate the served window's end (canary cutoff).
 */
export const improvementAnalysisRollbackSupersededReleasesSql = `UPDATE improvement_releases
SET status = 'rolled_back', revision = revision + 1, updated_at = statement_timestamp()
WHERE account_id = $1 AND candidate_id = $2 AND status = 'active'
RETURNING release_id, revision`;

/** The stored dataset a deterministic analysis dataset id resolves to (verified before any replay). */
export const improvementAnalysisStoredDatasetSql = `SELECT dataset_version, data_posture, fixture_count, status
FROM improvement_evaluation_datasets
WHERE account_id = $1 AND dataset_id = $2`;

/** The dataset the stored evaluation receipt points at (verified before any replay). */
export const improvementAnalysisStoredReceiptDatasetSql = `SELECT dataset_id
FROM improvement_evaluation_receipts
WHERE account_id = $1 AND receipt_id = $2`;

const storedCandidateColumns = `candidate_id, revision, status, change_kind, risk_class, baseline_config_version,
       candidate_config_version, rollback_config_version, sample_count,
       baseline_metric_basis_points, candidate_metric_basis_points, hard_gate_status,
       data_quality_status, correction_regression_status, rework_regression_status,
       error_regression_status, abandonment_regression_status, expires_at`;

/**
 * Replay keys (migration 042) outlive the raw event row so a late retry cannot count an event twice
 * in its occurred-day aggregate. The raw row (and its (account_id, event_id) key) expires 90 days
 * after receipt, but the aggregate it was counted into lives until aggregate_day + 13 months; a key
 * is kept while EITHER retention is still ahead, i.e. for as long as a retry could still update that
 * aggregate. raw_expires_at and aggregate_expires_on use exactly the expressions of
 * improvement_events.expires_at and improvement_daily_aggregates.expires_on, in the same statement
 * time and session TimeZone as the event and aggregate writes. A key holds only the client event
 * UUID and the enum-only event fingerprint.
 *
 * The key is inserted FIRST for each event: the primary key serializes concurrent retries of one
 * event (a second inserter waits for the first to commit, then conflicts), so exactly one of them
 * writes the raw row and the aggregate.
 */
export const improvementEventReplayKeyInsertSql = `INSERT INTO improvement_event_replay_keys (
  account_id, account_kind, synthetic, event_id, event_fingerprint, raw_expires_at, aggregate_expires_on
) VALUES (
  $1, $2, $3, $4, $5,
  GREATEST($6::timestamptz, CURRENT_TIMESTAMP) + INTERVAL '90 days',
  ($6::timestamptz::date + INTERVAL '13 months')::date
)
ON CONFLICT (account_id, event_id) DO NOTHING
RETURNING event_id`;

export const improvementEventReplayKeyFingerprintSql =
  "SELECT event_fingerprint FROM improvement_event_replay_keys WHERE account_id = $1 AND event_id = $2";

/** A key is deleted only once both the raw retention and the aggregate retention have passed. */
const replayKeyExpiredPredicate = "raw_expires_at <= CURRENT_TIMESTAMP AND aggregate_expires_on <= CURRENT_DATE";

/**
 * Raw-event retention that carries each deleted row's replay key over (ON CONFLICT DO NOTHING) while
 * its aggregate is still retained. Every key this server writes already exists from ingest; the
 * carry-over covers a keyless row (one inserted after migration 042's backfill) only when THIS
 * statement deletes it. A pre-042 server's own retention DELETE saves no key, so legacy ingest and
 * maintenance must be drained before 042 on a database with prior collection (docs/bounded-continuous-improvement.md, "Rolling deploys"). Returns ONE row, `expired_pruned` (bigint), the number of deleted raw rows:
 * a cleanup after downtime can delete a cross-account backlog, and no caller needs the ids, so they
 * are never shipped to the API process. The carry-over stays in this same statement.
 */
function improvementEventRetentionSql(accountScoped: boolean): string {
  const where = accountScoped ? "account_id = $1 AND expires_at <= CURRENT_TIMESTAMP" : "expires_at <= CURRENT_TIMESTAMP";
  return `WITH expired AS (
  DELETE FROM improvement_events WHERE ${where}
  RETURNING event_id, account_id, account_kind, synthetic, event_fingerprint, occurred_at, expires_at
), carried AS (
  INSERT INTO improvement_event_replay_keys (
    account_id, account_kind, synthetic, event_id, event_fingerprint, raw_expires_at, aggregate_expires_on
  )
  SELECT account_id, account_kind, synthetic, event_id, event_fingerprint, expires_at,
         (occurred_at::date + INTERVAL '13 months')::date
  FROM expired
  WHERE (occurred_at::date + INTERVAL '13 months')::date > CURRENT_DATE
  ON CONFLICT (account_id, event_id) DO NOTHING
)
SELECT COUNT(*) AS expired_pruned FROM expired`;
}

/** Global raw-event retention (scheduled maintenance and the in-transaction admin retention). */
export const improvementEventRetentionGlobalSql = improvementEventRetentionSql(false);
/** Account-scoped raw-event retention on the ingest path. */
export const improvementEventRetentionAccountSql = improvementEventRetentionSql(true);
export const improvementEventReplayKeyRetentionGlobalSql = `DELETE FROM improvement_event_replay_keys WHERE ${replayKeyExpiredPredicate}`;
export const improvementEventReplayKeyRetentionAccountSql = `DELETE FROM improvement_event_replay_keys WHERE account_id = $1 AND ${replayKeyExpiredPredicate}`;

/** The single scalar the raw-event retention statement returns (bigint: pg yields a decimal string). */
function expiredPrunedFrom(rows: readonly Record<string, unknown>[]): number {
  if (rows.length !== 1) throw new Error("Improvement event retention must return exactly one count row.");
  const raw = rows[0].expired_pruned;
  const count = typeof raw === "string" && /^\d+$/u.test(raw) ? Number(raw) : typeof raw === "number" ? raw : Number.NaN;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("Improvement event retention returned an invalid count.");
  return count;
}

export class PostgresImprovementStore implements ImprovementStore {
  private maintenanceTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * `nowMs` is the server clock the capture-age cap (improvementMaxCaptureAgeMs) is measured on.
   * Production uses the process clock, the same one the ingest route checks; tests may pin it.
   */
  constructor(
    private readonly pool: ImprovementConnectionProvider,
    private readonly nowMs: () => number = () => Date.now()
  ) {}

  async runMaintenance(): Promise<void> {
    await this.pool.query(improvementEventRetentionGlobalSql);
    await this.pool.query("DELETE FROM improvement_daily_aggregates WHERE expires_on <= CURRENT_DATE");
    await this.pool.query(improvementEventReplayKeyRetentionGlobalSql);
    await this.pool.query(
      "UPDATE improvement_releases SET status = 'expired', updated_at = CURRENT_TIMESTAMP WHERE status = 'active' AND expires_at <= CURRENT_TIMESTAMP"
    );
    await this.pool.query(
      "UPDATE improvement_candidates SET status = 'expired', updated_at = CURRENT_TIMESTAMP WHERE status IN ('evaluated', 'released') AND expires_at <= CURRENT_TIMESTAMP"
    );
  }

  startMaintenance(onError: (error: unknown) => void, intervalMs = 15 * 60 * 1_000): void {
    if (this.maintenanceTimer) return;
    const run = () => void this.runMaintenance().catch(onError);
    run();
    this.maintenanceTimer = setInterval(run, intervalMs);
    this.maintenanceTimer.unref?.();
  }

  stopMaintenance(): void {
    if (!this.maintenanceTimer) return;
    clearInterval(this.maintenanceTimer);
    this.maintenanceTimer = null;
  }

  async appendEvents(
    scope: ImprovementAccountScope,
    contributorHash: string,
    events: readonly ImprovementEventInput[]
  ): Promise<ImprovementEventWriteResult> {
    // Retention is anchored on server receipt (migration 041): expires_at = GREATEST(occurredAt,
    // received_at) + 90 days, with received_at and expires_at taken from the same transaction
    // timestamp, so an event that waited in a device outbox for 90+ days is kept for 90 days after it
    // arrives instead of arriving already expired. The analysis snapshot selects by that same
    // expiry, so every event retention keeps is also analyzed. The pre-insert prune below only
    // removes rows whose expiry has already passed; it can never remove an event of this batch.
    //
    // Capture-age cap (improvementContracts): this is the ONE authoritative capture-age decision for
    // both the HTTP route (which forwards every schema-valid, not-in-future event and never
    // pre-filters by age) and direct callers. The clock is read exactly once, here, as the receipt
    // time, so a boundary event cannot be judged on two different clocks. An event more than 180 days
    // old at that instant gets no replay key, no raw row and no aggregate, and is counted in
    // `duplicates` only so the receipt still sums to the batch size (a capture-age rejection, not a
    // stored duplicate). An all-too-old batch still runs the transaction below, retention included.
    const receiptNowMs = this.nowMs();
    const { withinCap } = partitionImprovementEventsByCaptureAge(events, receiptNowMs);
    return this.withTransaction(async (client) => {
      const expired = await client.query(improvementEventRetentionAccountSql, [scope.accountId]);
      await client.query(
        "DELETE FROM improvement_daily_aggregates WHERE expires_on <= CURRENT_DATE"
      );
      await client.query(improvementEventReplayKeyRetentionAccountSql, [scope.accountId]);

      let accepted = 0;
      for (const event of withinCap) {
        const eventFingerprint = improvementEventFingerprint(event);
        // Replay key first (migration 042). It outlives the raw row for as long as the occurred-day
        // aggregate is retained, so a retry that arrives after the raw row expired (a device that
        // missed the 202) is still acknowledged as a duplicate and never adds its count again.
        const keyed = await client.query(improvementEventReplayKeyInsertSql, [
          scope.accountId,
          scope.accountKind,
          scope.synthetic,
          event.eventId,
          eventFingerprint,
          event.occurredAt
        ]);
        if (keyed.rows.length !== 1) {
          const existingKey = await client.query(improvementEventReplayKeyFingerprintSql, [scope.accountId, event.eventId]);
          if (existingKey.rows.length !== 1 || existingKey.rows[0].event_fingerprint !== eventFingerprint) {
            throw new ImprovementEventReplayConflictError();
          }
          continue;
        }
        const inserted = await client.query(
          `INSERT INTO improvement_events (
             account_id, account_kind, synthetic, event_id, workflow_run_id, schema_version,
             occurred_at, received_at, expires_at, contributor_hash, role_class, app_surface, workflow, stage, event_type,
             app_version, build_version, configuration_version, field_key, disposition, confidence_band,
             outcome_code, error_code, event_count, duration_bucket, prompt_version,
             parser_version, model_label, evaluator_version, event_fingerprint
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP,
             GREATEST($7::timestamptz, CURRENT_TIMESTAMP) + INTERVAL '90 days', $8, $9, $10, $11, $12, $13,
             $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28
           )
           ON CONFLICT (account_id, event_id) DO NOTHING
           RETURNING event_id`,
          [
            scope.accountId,
            scope.accountKind,
            scope.synthetic,
            event.eventId,
            event.workflowRunId,
            event.schemaVersion,
            event.occurredAt,
            contributorHash,
            scope.membershipRole,
            event.appSurface,
            event.workflow,
            event.stage,
            event.eventType,
            event.appVersion,
            event.buildVersion,
            event.configurationVersion,
            event.fieldKey ?? null,
            event.disposition ?? null,
            event.confidenceBand ?? null,
            event.outcomeCode ?? "not_measured",
            event.errorCode ?? "none",
            event.count ?? 1,
            event.durationBucket ?? "not_measured",
            event.promptVersion ?? null,
            event.parserVersion ?? null,
            event.modelLabel ?? null,
            event.evaluatorVersion ?? null,
            eventFingerprint
          ]
        );
        if (inserted.rows.length !== 1) {
          // A raw row without a replay key: written by an older server version before this key
          // existed. The key just inserted now covers it; the fingerprint decides duplicate vs conflict.
          const existing = await client.query(
            "SELECT event_fingerprint FROM improvement_events WHERE account_id = $1 AND event_id = $2",
            [scope.accountId, event.eventId]
          );
          if (existing.rows.length !== 1 || existing.rows[0].event_fingerprint !== eventFingerprint) {
            throw new ImprovementEventReplayConflictError();
          }
          continue;
        }

        accepted += 1;
        // The raw event above is kept (receipt-anchored expiry) for analysis, and its occurred-day
        // aggregate is written only while that day is inside the 13-month aggregate retention. With
        // the 180-day capture-age cap no stored event can be that old, so this WHERE is now a
        // defensive guard: for an older event the row's generated expires_on (aggregate_day + 13
        // months) would already have passed, and the prune above ran before this insert, so writing
        // it would leave an expired aggregate until a later cleanup. The WHERE is that same expiry,
        // evaluated in the same statement against the same CURRENT_DATE the prune uses.
        await client.query(
          `INSERT INTO improvement_daily_aggregates (
             account_id, account_kind, synthetic, aggregate_day, app_surface, workflow, stage,
             event_type, role_class, outcome_code, error_code, event_count, last_event_at
           )
           SELECT $1::uuid, $2::text, $3::boolean, $4::timestamptz::date, $5::text, $6::text, $7::text,
                  $8::text, $9::text, $10::text, $11::text, $12::bigint, $4::timestamptz
           WHERE ($4::timestamptz::date + INTERVAL '13 months')::date > CURRENT_DATE
           ON CONFLICT (
             account_id, aggregate_day, app_surface, workflow, stage, event_type,
             role_class, outcome_code, error_code
           ) DO UPDATE SET
             event_count = improvement_daily_aggregates.event_count + EXCLUDED.event_count,
             last_event_at = GREATEST(improvement_daily_aggregates.last_event_at, EXCLUDED.last_event_at)`,
          [
            scope.accountId,
            scope.accountKind,
            scope.synthetic,
            event.occurredAt,
            event.appSurface,
            event.workflow,
            event.stage,
            event.eventType,
            scope.membershipRole,
            event.outcomeCode ?? "not_measured",
            event.errorCode ?? "none",
            event.count ?? 1
          ]
        );
      }

      return Object.freeze({
        accepted,
        // Replay-key / stored duplicates plus capture-age rejections (never stored).
        duplicates: events.length - accepted,
        expiredPruned: expiredPrunedFrom(expired.rows)
      });
    });
  }

  // The summary stays an occurred_at view ("what happened in the last 90 days"): the daily aggregates
  // are keyed by occurred day and carry no receipt time. Analysis uses the receipt-anchored retention
  // window instead (improvementOpportunitySnapshotEventsSql).
  async getSummary(scope: ImprovementAccountScope): Promise<ImprovementSummary> {
    const [totals, byType, cohort, byRole] = await Promise.all([
      this.pool.query(
        `SELECT COALESCE(SUM(event_count), 0)::text AS event_count, MAX(last_event_at) AS last_event_at
         FROM improvement_daily_aggregates
         WHERE account_id = $1 AND aggregate_day >= CURRENT_DATE - INTERVAL '90 days'`,
        [scope.accountId]
      ),
      this.pool.query(
        `SELECT event_type, SUM(event_count)::text AS event_count
         FROM improvement_daily_aggregates
         WHERE account_id = $1 AND aggregate_day >= CURRENT_DATE - INTERVAL '90 days'
         GROUP BY event_type ORDER BY event_type ASC`,
        [scope.accountId]
      ),
      this.pool.query(
        `SELECT COUNT(DISTINCT contributor_hash)::text AS contributor_count
         FROM improvement_events
         WHERE account_id = $1 AND occurred_at >= CURRENT_TIMESTAMP - INTERVAL '90 days'`,
        [scope.accountId]
      ),
      this.pool.query(
        `SELECT role_class, SUM(event_count)::text AS event_count,
                COUNT(DISTINCT contributor_hash)::text AS contributor_count
         FROM improvement_events
         WHERE account_id = $1 AND occurred_at >= CURRENT_TIMESTAMP - INTERVAL '90 days'
           AND expires_at > CURRENT_TIMESTAMP
         GROUP BY role_class ORDER BY role_class ASC`,
        [scope.accountId]
      )
    ]);

    const contributorCount = integerFrom(cohort.rows[0]?.contributor_count);
    const roleBreakdownSuppressed =
      contributorCount < 5 || byRole.rows.some((row) => integerFrom(row.contributor_count) < 5);
    return Object.freeze({
      schemaVersion: improvementSchemaVersion,
      windowDays: 90,
      totalEventCount: integerFrom(totals.rows[0]?.event_count),
      lastEventAt: timestampFrom(totals.rows[0]?.last_event_at),
      eventsByType: byType.rows.map((row) => ({
        eventType: String(row.event_type) as ImprovementEventInput["eventType"],
        count: integerFrom(row.event_count)
      })),
      contributorCount,
      roleBreakdownSuppressed,
      eventsByRole: roleBreakdownSuppressed
        ? null
        : byRole.rows.map((row) => ({
            role: String(row.role_class) as ImprovementAccountScope["membershipRole"],
            count: integerFrom(row.event_count)
          }))
    });
  }

  async getFrictionDigest(
    scope: ImprovementAccountScope,
    window: ImprovementFrictionDigestWindow
  ): Promise<ImprovementFrictionDigest> {
    const bounds = improvementFrictionDigestEventBounds(window);
    return this.withReadOnlySnapshot(async (client) => {
      const snapshot = await client.query(frictionDigestSnapshotSql);
      const snapshotAt = snapshot.rows[0]?.snapshot_at;
      if (typeof snapshotAt !== "string" || !frictionDigestSnapshotPattern.test(snapshotAt)) {
        throw new Error("Friction digest snapshot timestamp is invalid.");
      }
      const values = [
        scope.accountId,
        bounds.startInclusive,
        bounds.endExclusive,
        snapshotAt,
        window.granularity,
        improvementFrictionDigestMinimumContributors
      ];

      const qualified = await client.query(frictionDigestQualifiedBucketSql, values);
      const qualifiedBucketCount = qualified.rows[0]?.qualified_bucket_count ?? 0;
      if (integerFrom(qualifiedBucketCount) < 1) {
        // No released base cell in the window: nothing else is queried or returned.
        return buildImprovementFrictionDigest(window, emptyImprovementFrictionDigestSource);
      }

      const periods = await client.query(frictionDigestPeriodSql, values);
      const rollups: Record<ImprovementFrictionRollupName, QueryRow[]> = {
        fieldFriction: [],
        durations: [],
        builds: []
      };
      for (const name of frictionDigestRollupNames) {
        rollups[name] = (await client.query(frictionDigestRollupSql[name], values)).rows;
      }
      const suppressedGroupFlags: Record<ImprovementFrictionCellFamily, unknown> = {
        periods: true,
        fieldFriction: true,
        durations: true,
        builds: true
      };
      for (const family of frictionDigestCellFamilyNames) {
        const flag = await client.query(frictionDigestSuppressedGroupSql[family], values);
        suppressedGroupFlags[family] = flag.rows[0]?.has_suppressed_groups;
      }

      return buildImprovementFrictionDigest(window, {
        qualifiedBucketCount,
        periods: periods.rows,
        rollups,
        suppressedGroupFlags
      });
    });
  }

  async getConfig(
    scope: ImprovementAccountScope,
    contributorHash: string,
    readOnly = false
  ): Promise<ImprovementConfigResponse> {
    if (!readOnly) await ensureBuiltinConfig(this.pool, scope);
    const result = await this.pool.query(
      `SELECT release.release_id, release.stage, config.config_version, config.layout_density,
              config.default_tab, config.default_sort, config.optional_shortcuts,
              config.workflow_presentation
       FROM improvement_releases release
       INNER JOIN improvement_candidates candidate
         ON candidate.account_id = release.account_id AND candidate.candidate_id = release.candidate_id
        AND candidate.status <> 'rejected'
       INNER JOIN improvement_workflow_configs config
         ON config.account_id = release.account_id AND config.config_version = release.config_version
       WHERE release.account_id = $1 AND release.status = 'active' AND release.expires_at > CURRENT_TIMESTAMP
       ORDER BY release.created_at DESC, release.release_id ASC`,
      [scope.accountId]
    );
    const row = result.rows.find((candidate) => isCanaryEligible(String(candidate.stage), contributorHash));
    if (!row) {
      return builtinImprovementConfig;
    }

    if (!readOnly) {
      await this.pool.query(
        `INSERT INTO improvement_canary_assignments (account_id, release_id, contributor_hash, assigned)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT (account_id, release_id, contributor_hash) DO NOTHING`,
        [scope.accountId, row.release_id, contributorHash]
      );
    }

    return Object.freeze({
      schemaVersion: improvementSchemaVersion,
      configVersion: String(row.config_version),
      source: "release",
      activeReleaseId: String(row.release_id),
      rollbackAvailable: true,
      layoutDensity: String(row.layout_density) as ImprovementConfigResponse["layoutDensity"],
      defaultTab: String(row.default_tab) as ImprovementConfigResponse["defaultTab"],
      defaultSort: String(row.default_sort) as ImprovementConfigResponse["defaultSort"],
      optionalShortcuts: Array.isArray(row.optional_shortcuts)
        ? (row.optional_shortcuts.map(String) as ImprovementConfigResponse["optionalShortcuts"])
        : [],
      workflowPresentation: String(row.workflow_presentation) as ImprovementConfigResponse["workflowPresentation"]
    });
  }

  async createCandidate(
    scope: ImprovementAccountScope,
    candidate: ImprovementCandidateInput
  ): Promise<ImprovementAdminWriteResult> {
    return this.withTransaction(async (client) => {
      await runRetention(client);
      await ensureBuiltinConfig(client, scope);
      return this.createCandidateWithClient(client, scope, candidate);
    });
  }

  /** Read-only snapshot outside any analysis session (the analysis run uses its session instead). */
  async getOpportunitySnapshot(scope: ImprovementAccountScope): Promise<ImprovementOpportunitySnapshot> {
    return readOpportunitySnapshot(this.pool, scope);
  }

  /**
   * Standalone write (tests, tooling). Takes the same account analysis-run lock first, so lock order
   * matches the session path; the analysis run itself writes only through withExclusiveAnalysisRun.
   */
  async recordAnalysisCandidate(
    scope: ImprovementAccountScope,
    record: ImprovementAnalysisCandidateRecord
  ): Promise<ImprovementAnalysisWriteResult> {
    assertAnalysisPostureMatchesScope(scope, record);
    try {
      return await this.withTransaction(async (client) => {
        await lockAnalysisRun(client, scope);
        return this.recordAnalysisCandidateWithClient(client, scope, record);
      });
    } catch (error) {
      // The transaction was rolled back: no dataset, receipt, configuration, or candidate survives.
      if (error instanceof ImprovementAnalysisBlockedRollback) return Object.freeze({ status: "blocked" as const });
      throw error;
    }
  }

  /**
   * One transaction per analysis run: BEGIN, the account analysis-run lock, then the operation's
   * snapshot read and candidate write on that same client, then COMMIT (or ROLLBACK when the write
   * was blocked or anything threw). Overlapping runs for one account therefore serialize before
   * either reads: a later run waits, then reads (READ COMMITTED, per statement) everything the
   * earlier run committed, including its candidate, which adverse evidence supersedes.
   */
  async withExclusiveAnalysisRun<T>(
    scope: ImprovementAccountScope,
    operation: (session: ImprovementAnalysisSession) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    let active = true;
    let recorded = false;
    let blocked = false;
    const usable = () => {
      if (!active) throw new Error("Improvement analysis session used outside its transaction.");
      if (recorded) throw new Error("Improvement analysis session already recorded its candidate.");
    };
    const session: ImprovementAnalysisSession = Object.freeze({
      getOpportunitySnapshot: async () => {
        usable();
        return readOpportunitySnapshot(client, scope);
      },
      recordAnalysisCandidate: async (record: ImprovementAnalysisCandidateRecord) => {
        usable();
        recorded = true;
        assertAnalysisPostureMatchesScope(scope, record);
        try {
          return await this.recordAnalysisCandidateWithClient(client, scope, record);
        } catch (error) {
          if (!(error instanceof ImprovementAnalysisBlockedRollback)) throw error;
          // Nothing staged by this write may survive: the transaction ends in ROLLBACK below.
          blocked = true;
          return Object.freeze({ status: "blocked" as const });
        }
      }
    });
    try {
      await client.query("BEGIN");
      await lockAnalysisRun(client, scope);
      const result = await operation(session);
      active = false;
      await client.query(blocked ? "ROLLBACK" : "COMMIT");
      return result;
    } catch (error) {
      active = false;
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async recordAnalysisCandidateWithClient(
    client: ImprovementTransactionClient,
    scope: ImprovementAccountScope,
    record: ImprovementAnalysisCandidateRecord
  ): Promise<ImprovementAnalysisWriteResult> {
    const { candidate, dataset } = record;
    // No retention here: global retention belongs to scheduled maintenance, and this job must
    // only touch the caller account's rows. The caller already holds the account analysis-run lock.
    await client.query(improvementAdvisoryLockSql, [
      scope.accountId,
      `analysis:${candidate.candidateConfigVersion}`
    ]);
    // Final safety check under the SAME (account, configuration version) lock recordSafetySignal
    // takes, held until this transaction ends: a signal committed after the snapshot is seen here,
    // and a signal arriving now waits until this write commits or rolls back. Lock order is always
    // analysis-run -> analysis:<version> -> <version> (see improvementAnalysisRunLockKey).
    await client.query(improvementAdvisoryLockSql, [
      scope.accountId,
      candidate.candidateConfigVersion
    ]);
    const safetyNow = await client.query(improvementAnalysisFinalSafetyCheckSql, [
      scope.accountId,
      candidate.candidateConfigVersion
    ]);
    if (safetyNow.rows.length > 0 && candidate.hardGateStatus !== "failed") {
      // The plan was made without this signal; never persist or reuse a passing-class candidate.
      throw new ImprovementAnalysisBlockedRollback();
    }

    // Logical dedupe: an unexpired open candidate is reused only when it is an EQUIVALENT
    // analysis-generated runtime candidate (ids derived from its own frozen analysis dataset, same
    // problem/hypothesis/metric/rollback/posture and six-status class) and the immutable stored
    // configuration matches the proposal. Manually created candidates are never reused.
    const open = await client.query(improvementAnalysisOpenCandidatesSql, [
      scope.accountId,
      candidate.candidateConfigVersion,
      candidate.baselineConfigVersion
    ]);

    // Adverse evidence supersedes older passing analysis candidates for the same account and
    // configuration, under the same (account, version) lock createRelease re-checks under. Adverse
    // means this rerun actually evaluated the configuration (or saw a safety signal) and the result
    // is not releasable-class. A not_evaluated rerun (too little verified evidence) is not adverse.
    // Done before the dedupe return so an equivalent adverse rerun still invalidates them.
    if (analysisEvidenceAdverse(candidate)) {
      let builtinEnsured = false;
      for (const row of open.rows) {
        if (row.candidate_id === candidate.candidateId) continue;
        if (!analysisGenerated(row) || !storedStatusesReleasable(row)) continue;
        const superseded = await client.query(improvementAnalysisSupersedeCandidateSql, [
          scope.accountId,
          row.candidate_id,
          integerFrom(row.revision)
        ]);
        if (superseded.rows.length !== 1) throw new ImprovementAnalysisBlockedRollback();
        // A superseded candidate that was already released must stop being served: roll back its
        // active release(s) here, before COMMIT. Run for every superseded candidate (not only
        // status 'released'), so any active release of a now-rejected candidate is caught.
        const rolledBack = await client.query(improvementAnalysisRollbackSupersededReleasesSql, [
          scope.accountId,
          row.candidate_id
        ]);
        if (rolledBack.rows.length === 0) continue;
        if (!builtinEnsured) {
          // The fast path below returns before the insert path's ensureBuiltinConfig; the rollback
          // receipt's config FK needs builtin.v1 to exist either way.
          await ensureBuiltinConfig(client, scope);
          builtinEnsured = true;
        }
        for (const release of rolledBack.rows) {
          await recordAutomaticRollback(
            client,
            scope,
            String(release.release_id),
            String(row.rollback_config_version),
            adverseAnalysisRollbackReason(candidate),
            null
          );
        }
      }
    }

    const equivalent = open.rows.find((row) => analysisCandidateEquivalent(row, record));
    if (equivalent) {
      // Same deterministic replay check as the insert path below: when the open candidate's frozen
      // dataset IS the planned dataset id, its full tuple (status, analysis version, posture, fixture
      // count) must match, or the whole write rolls back (409) instead of returning the candidate.
      if (String(equivalent.dataset_id) === dataset.datasetId && !analysisDatasetMatches(
        {
          status: equivalent.dataset_status,
          dataset_version: equivalent.dataset_version,
          data_posture: equivalent.data_posture,
          fixture_count: equivalent.fixture_count
        },
        record
      )) {
        throw new ImprovementAnalysisBlockedRollback();
      }
      const storedConfig = await client.query(
        `SELECT layout_density, default_tab, default_sort, optional_shortcuts, workflow_presentation
         FROM improvement_workflow_configs WHERE account_id = $1 AND config_version = $2`,
        [scope.accountId, candidate.candidateConfigVersion]
      );
      if (storedConfig.rows.length !== 1 || !configMatches(storedConfig.rows[0], candidate)) {
        throw new ImprovementAnalysisBlockedRollback();
      }
      return Object.freeze({ status: "existing_open_candidate" as const, candidate: storedCandidateFrom(equivalent) });
    }

    await ensureBuiltinConfig(client, scope);
    await client.query(
      `INSERT INTO improvement_evaluation_datasets (
         account_id, account_kind, synthetic, dataset_id, dataset_version, data_posture, fixture_count, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'frozen')
       ON CONFLICT DO NOTHING`,
      [
        scope.accountId,
        scope.accountKind,
        scope.synthetic,
        dataset.datasetId,
        dataset.datasetVersion,
        dataset.dataPosture,
        dataset.fixtureCount
      ]
    );
    // ON CONFLICT DO NOTHING covers BOTH unique keys of migration 035: (account_id, dataset_id) and
    // (account_id, dataset_version). A deterministic dataset id may already exist (replay): accept it
    // only when the stored row is the same frozen dataset. If the planned version already belongs to
    // a DIFFERENT dataset id, nothing was inserted and no row has the planned id, so the lookup below
    // finds nothing and the whole write rolls back as blocked (409), not a unique-violation 500.
    // A retired, draft, or different row rolls the whole write back the same way.
    const storedDataset = await client.query(improvementAnalysisStoredDatasetSql, [scope.accountId, dataset.datasetId]);
    if (storedDataset.rows.length !== 1 || !analysisDatasetMatches(storedDataset.rows[0], record)) {
      throw new ImprovementAnalysisBlockedRollback();
    }
    await client.query(
      `INSERT INTO improvement_evaluation_receipts (
         account_id, account_kind, synthetic, receipt_id, dataset_id, baseline_version, candidate_version,
         target_metric, baseline_metric_basis_points, candidate_metric_basis_points, sample_count,
         hard_gate_status, data_quality_status, correction_regression_status, rework_regression_status,
         error_regression_status, abandonment_regression_status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       ON CONFLICT (account_id, receipt_id) DO NOTHING`,
      [
        scope.accountId,
        scope.accountKind,
        scope.synthetic,
        candidate.evaluationReceiptId,
        dataset.datasetId,
        candidate.baselineConfigVersion,
        candidate.candidateConfigVersion,
        candidate.targetMetric,
        candidate.baselineMetricBasisPoints,
        candidate.candidateMetricBasisPoints,
        candidate.sampleCount,
        candidate.hardGateStatus,
        candidate.dataQualityStatus,
        candidate.correctionRegressionStatus,
        candidate.reworkRegressionStatus,
        candidate.errorRegressionStatus,
        candidate.abandonmentRegressionStatus
      ]
    );
    // The receipt must belong to exactly this dataset, whether just inserted or replayed.
    const storedReceipt = await client.query(improvementAnalysisStoredReceiptDatasetSql, [
      scope.accountId,
      candidate.evaluationReceiptId
    ]);
    if (storedReceipt.rows.length !== 1 || String(storedReceipt.rows[0].dataset_id) !== dataset.datasetId) {
      throw new ImprovementAnalysisBlockedRollback();
    }

    const written = await this.createCandidateWithClient(client, scope, candidate);
    if (written.status === "blocked" || written.revision === null) {
      throw new ImprovementAnalysisBlockedRollback();
    }
    const stored = await client.query(
      `SELECT ${storedCandidateColumns}
       FROM improvement_candidates WHERE account_id = $1 AND candidate_id = $2`,
      [scope.accountId, candidate.candidateId]
    );
    if (stored.rows.length !== 1) throw new ImprovementAnalysisBlockedRollback();
    return Object.freeze({
      status: written.status === "created" ? ("created" as const) : ("idempotent_existing" as const),
      candidate: storedCandidateFrom(stored.rows[0])
    });
  }

  private async createCandidateWithClient(
    client: ImprovementQueryClient,
    scope: ImprovementAccountScope,
    candidate: ImprovementCandidateInput
  ): Promise<ImprovementAdminWriteResult> {
    const receipts = await client.query(
      `SELECT baseline_version, candidate_version, target_metric,
              baseline_metric_basis_points, candidate_metric_basis_points,
              sample_count, hard_gate_status, data_quality_status,
              correction_regression_status, rework_regression_status,
              error_regression_status, abandonment_regression_status
       FROM improvement_evaluation_receipts
       WHERE account_id = $1 AND receipt_id = $2`,
      [scope.accountId, candidate.evaluationReceiptId]
    );
    if (receipts.rows.length !== 1 || !evaluationReceiptMatches(receipts.rows[0], candidate)) {
      return adminResult("blocked", null);
    }
    await client.query(
      `INSERT INTO improvement_workflow_configs (
         account_id, account_kind, synthetic, config_version, schema_version, layout_density,
         default_tab, default_sort, optional_shortcuts, workflow_presentation
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (account_id, config_version) DO NOTHING`,
      [
        scope.accountId,
        scope.accountKind,
        scope.synthetic,
        candidate.candidateConfigVersion,
        candidate.schemaVersion,
        candidate.proposedConfig.layoutDensity,
        candidate.proposedConfig.defaultTab,
        candidate.proposedConfig.defaultSort,
        candidate.proposedConfig.optionalShortcuts,
        candidate.proposedConfig.workflowPresentation
      ]
    );
    const storedConfig = await client.query(
      `SELECT layout_density, default_tab, default_sort, optional_shortcuts, workflow_presentation
       FROM improvement_workflow_configs WHERE account_id = $1 AND config_version = $2`,
      [scope.accountId, candidate.candidateConfigVersion]
    );
    if (storedConfig.rows.length !== 1 || !configMatches(storedConfig.rows[0], candidate)) {
      return adminResult("blocked", null);
    }
    const rollbackConfig = await client.query(
      "SELECT 1 FROM improvement_workflow_configs WHERE account_id = $1 AND config_version = $2",
      [scope.accountId, candidate.rollbackConfigVersion]
    );
    if (rollbackConfig.rows.length !== 1) {
      return adminResult("blocked", null);
    }
    const inserted = await client.query(
      `INSERT INTO improvement_candidates (
         account_id, account_kind, synthetic, candidate_id, evaluation_receipt_id, schema_version,
         observed_problem_code, hypothesis_code, change_kind,
         target_metric, risk_class, baseline_config_version, candidate_config_version,
         rollback_config_version, baseline_metric_basis_points, candidate_metric_basis_points,
         sample_count, hard_gate_status, data_quality_status, correction_regression_status,
         rework_regression_status, error_regression_status, abandonment_regression_status, expires_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
         $15, $16, $17, $18, $19, $20, $21, $22, $23, $24
       )
       ON CONFLICT (account_id, candidate_id) DO NOTHING RETURNING revision`,
      [
        scope.accountId,
        scope.accountKind,
        scope.synthetic,
        candidate.candidateId,
        candidate.evaluationReceiptId,
        candidate.schemaVersion,
        candidate.observedProblemCode,
        candidate.hypothesisCode,
        candidate.changeKind,
        candidate.targetMetric,
        candidate.riskClass,
        candidate.baselineConfigVersion,
        candidate.candidateConfigVersion,
        candidate.rollbackConfigVersion,
        candidate.baselineMetricBasisPoints,
        candidate.candidateMetricBasisPoints,
        candidate.sampleCount,
        candidate.hardGateStatus,
        candidate.dataQualityStatus,
        candidate.correctionRegressionStatus,
        candidate.reworkRegressionStatus,
        candidate.errorRegressionStatus,
        candidate.abandonmentRegressionStatus,
        candidate.expiresAt
      ]
    );
    if (inserted.rows.length === 1) {
      return adminResult("created", integerFrom(inserted.rows[0].revision));
    }
    const existing = await client.query(
      `SELECT revision, evaluation_receipt_id, observed_problem_code, hypothesis_code, change_kind, target_metric,
              risk_class, baseline_config_version, candidate_config_version,
              rollback_config_version, baseline_metric_basis_points,
              candidate_metric_basis_points, sample_count, hard_gate_status,
              data_quality_status, correction_regression_status, rework_regression_status,
              error_regression_status, abandonment_regression_status, expires_at
       FROM improvement_candidates WHERE account_id = $1 AND candidate_id = $2`,
      [scope.accountId, candidate.candidateId]
    );
    return existing.rows.length === 1 && candidateMatches(existing.rows[0], candidate)
      ? adminResult("idempotent_existing", integerFrom(existing.rows[0].revision))
      : adminResult("blocked", null);
  }

  async createRelease(
    scope: ImprovementAccountScope,
    release: ImprovementReleaseInput
  ): Promise<ImprovementAdminWriteResult> {
    return this.withTransaction(async (client) => {
      await runRetention(client);
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))", [
        scope.accountId,
        release.candidateId
      ]);

      const existing = await client.query(
        `SELECT revision, candidate_id, stage, expires_at
         FROM improvement_releases WHERE account_id = $1 AND release_id = $2`,
        [scope.accountId, release.releaseId]
      );
      if (existing.rows.length > 0) {
        return existing.rows.length === 1 && releaseMatches(existing.rows[0], release)
          ? adminResult("idempotent_existing", integerFrom(existing.rows[0].revision))
          : adminResult("blocked", null);
      }

      const readCandidate = () =>
        client.query(
          `SELECT revision, change_kind, risk_class, hard_gate_status, data_quality_status,
                  correction_regression_status, rework_regression_status,
                  error_regression_status, abandonment_regression_status,
                  candidate_config_version, rollback_config_version, sample_count, expires_at, status
           FROM improvement_candidates
           WHERE account_id = $1 AND candidate_id = $2`,
          [scope.accountId, release.candidateId]
        );
      const candidates = await readCandidate();
      if (
        candidates.rows.length !== 1 ||
        !candidateIsRuntimeReleasable(candidates.rows[0], release.expectedCandidateRevision) ||
        Date.parse(release.expiresAt) <= Date.now() ||
        releaseOutlivesCandidate(release, candidates.rows[0])
      ) {
        return adminResult("blocked", null);
      }
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))", [
        scope.accountId,
        String(candidates.rows[0].candidate_config_version)
      ]);
      // Re-read under the configuration lock: an analysis rerun holding this lock may have just
      // superseded (rejected) the candidate after the first read.
      const locked = await readCandidate();
      if (
        locked.rows.length !== 1 ||
        locked.rows[0].candidate_config_version !== candidates.rows[0].candidate_config_version ||
        !candidateIsRuntimeReleasable(locked.rows[0], release.expectedCandidateRevision) ||
        releaseOutlivesCandidate(release, locked.rows[0])
      ) {
        return adminResult("blocked", null);
      }
      const candidate = locked.rows[0];
      const history = await client.query(
        `SELECT release_id, stage, status, stage_started_at, expires_at
         FROM improvement_releases
         WHERE account_id = $1 AND candidate_id = $2
         ORDER BY stage_started_at ASC, release_id ASC`,
        [scope.accountId, release.candidateId]
      );
      const safety = await client.query(
        `SELECT signal_type
         FROM improvement_safety_signals
         WHERE account_id = $1 AND configuration_version = $2
         ORDER BY occurred_at ASC, signal_id ASC
         LIMIT 1`,
        [scope.accountId, candidate.candidate_config_version]
      );
      if (safety.rows.length > 0) {
        const active = history.rows.find((row) => row.status === "active");
        if (active) {
          await forceRollbackForRelease(
            client,
            scope,
            String(active.release_id),
            String(candidate.rollback_config_version),
            safetyRollbackReason(String(safety.rows[0].signal_type)) ?? "safety_gate_failed",
            null
          );
        }
        return adminResult("blocked", null);
      }

      let previousReleaseId: string | null = null;
      let evidenceWindowStartedAt: string | null = null;
      let evidenceWindowEndedAt: string | null = null;
      let qualifyingWorkflowCount = 0;
      let safetyViolationCount = 0;

      if (release.stage === "synthetic") {
        if (history.rows.length !== 0) return adminResult("blocked", null);
      } else {
        const previousStage = precedingStage(release.stage);
        const requiredHistory = requiredReleaseHistory(release.stage);
        const priorRows = history.rows.filter((row) => row.stage === previousStage);
        const targetRows = history.rows.filter((row) => row.stage === release.stage);
        const exactHistory =
          history.rows.length === requiredHistory.length &&
          requiredHistory.every((stage, index) => history.rows[index]?.stage === stage) &&
          history.rows.every((row, index) =>
            index === history.rows.length - 1 ? row.status === "active" : row.status === "superseded"
          );
        if (!exactHistory || priorRows.length !== 1 || targetRows.length !== 0) {
          return adminResult("blocked", null);
        }

        const prior = priorRows[0];
        const startedAt = timestampFrom(prior.stage_started_at);
        const priorExpiresAt = timestampFrom(prior.expires_at);
        if (
          !startedAt ||
          !priorExpiresAt ||
          Date.parse(priorExpiresAt) <= Date.now() ||
          prior.status !== "active" ||
          Date.parse(startedAt) > Date.now() - 14 * 24 * 60 * 60 * 1_000
        ) {
          return adminResult("blocked", null);
        }

        previousReleaseId = String(prior.release_id);
        evidenceWindowStartedAt = startedAt;

        if (release.stage === "percent_10") {
          qualifyingWorkflowCount = integerFrom(candidate.sample_count);
          evidenceWindowEndedAt = new Date().toISOString();
          if (qualifyingWorkflowCount < 100) return adminResult("blocked", null);
        } else {
          const evidence = await client.query(
            `SELECT COUNT(DISTINCT event.workflow_run_id)::text AS workflow_count,
                    MIN(event.occurred_at) AS window_started_at, MAX(event.occurred_at) AS window_ended_at
             FROM improvement_events event
             INNER JOIN improvement_canary_assignments assignment
               ON assignment.account_id = event.account_id
              AND assignment.release_id = $4
              AND assignment.contributor_hash = event.contributor_hash
              AND assignment.assigned = TRUE
             WHERE event.account_id = $1 AND event.configuration_version = $2
               AND event.event_type = 'workflow_completed' AND event.occurred_at >= $3
               AND event.occurred_at <= CURRENT_TIMESTAMP AND event.expires_at > CURRENT_TIMESTAMP`,
            [scope.accountId, candidate.candidate_config_version, startedAt, previousReleaseId]
          );
          qualifyingWorkflowCount = integerFrom(evidence.rows[0]?.workflow_count);
          if (qualifyingWorkflowCount < 100) return adminResult("blocked", null);
          evidenceWindowStartedAt = timestampFrom(evidence.rows[0]?.window_started_at) ?? startedAt;
          evidenceWindowEndedAt = timestampFrom(evidence.rows[0]?.window_ended_at) ?? new Date().toISOString();
        }
      }

      const inserted = await client.query(
        `INSERT INTO improvement_releases (
           account_id, account_kind, synthetic, release_id, candidate_id, config_version,
           stage, expires_at, previous_release_id, evidence_window_started_at,
           evidence_window_ended_at, qualifying_workflow_count, safety_violation_count
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (account_id, release_id) DO NOTHING RETURNING revision`,
        [
          scope.accountId,
          scope.accountKind,
          scope.synthetic,
          release.releaseId,
          release.candidateId,
          candidate.candidate_config_version,
          release.stage,
          release.expiresAt,
          previousReleaseId,
          evidenceWindowStartedAt,
          evidenceWindowEndedAt,
          qualifyingWorkflowCount,
          safetyViolationCount
        ]
      );
      if (inserted.rows.length !== 1) {
        return adminResult("blocked", null);
      }
      if (previousReleaseId) {
        await client.query(
          `UPDATE improvement_releases SET status = 'superseded', updated_at = CURRENT_TIMESTAMP
           WHERE account_id = $1 AND release_id = $2 AND status = 'active'`,
          [scope.accountId, previousReleaseId]
        );
      }
      await client.query(
        `UPDATE improvement_candidates SET status = 'released', updated_at = CURRENT_TIMESTAMP
         WHERE account_id = $1 AND candidate_id = $2`,
        [scope.accountId, release.candidateId]
      );
      return adminResult("created", integerFrom(inserted.rows[0].revision));
    });
  }

  async createRollback(
    scope: ImprovementAccountScope,
    rollback: ImprovementRollbackInput
  ): Promise<ImprovementAdminWriteResult> {
    return this.withTransaction(async (client) => {
      await runRetention(client);
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))", [
        scope.accountId,
        rollback.rollbackId
      ]);
      const existing = await client.query(
        `SELECT release_id, target_config_version, reason_code
         FROM improvement_rollbacks WHERE account_id = $1 AND rollback_id = $2`,
        [scope.accountId, rollback.rollbackId]
      );
      if (existing.rows.length > 0) {
        return existing.rows.length === 1 && rollbackMatches(existing.rows[0], rollback)
          ? adminResult("idempotent_existing", null)
          : adminResult("blocked", null);
      }
      // Statement time (after the advisory-lock wait), not transaction start, for both the release's
      // updated_at and the receipt's created_at, as in recordAutomaticRollback.
      const transitioned = await client.query(
        `UPDATE improvement_releases release
         SET status = 'rolled_back', revision = revision + 1, updated_at = statement_timestamp()
         WHERE release.account_id = $1 AND release.release_id = $2
           AND release.revision = $3 AND release.status = 'active'
           AND EXISTS (
             SELECT 1 FROM improvement_workflow_configs config
             WHERE config.account_id = release.account_id AND config.config_version = $4
           )
         RETURNING revision`,
        [scope.accountId, rollback.releaseId, rollback.expectedReleaseRevision, rollback.targetConfigVersion]
      );
      if (transitioned.rows.length !== 1) {
        return adminResult("blocked", null);
      }
      const inserted = await client.query(
        `INSERT INTO improvement_rollbacks (
           account_id, account_kind, synthetic, rollback_id, release_id,
           target_config_version, reason_code, created_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, statement_timestamp())
         RETURNING rollback_id`,
        [
          scope.accountId,
          scope.accountKind,
          scope.synthetic,
          rollback.rollbackId,
          rollback.releaseId,
          rollback.targetConfigVersion,
          rollback.reasonCode
        ]
      );
      if (inserted.rows.length !== 1) {
        throw new Error("Rollback receipt insertion failed after release transition.");
      }
      return adminResult("created", integerFrom(transitioned.rows[0].revision));
    });
  }

  async recordSafetySignal(
    scope: ImprovementAccountScope,
    signal: ImprovementSafetySignal
  ): Promise<ImprovementAdminWriteResult> {
    const parsed = improvementSafetySignalSchema.safeParse(signal);
    if (!parsed.success) return adminResult("blocked", null);

    return this.withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))", [
        scope.accountId,
        parsed.data.configurationVersion
      ]);
      const inserted = await client.query(
        `INSERT INTO improvement_safety_signals (
           account_id, account_kind, synthetic, signal_id, schema_version, occurred_at,
           configuration_version, signal_type, evaluator_version
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (account_id, signal_id) DO NOTHING RETURNING signal_id`,
        [
          scope.accountId,
          scope.accountKind,
          scope.synthetic,
          parsed.data.signalId,
          parsed.data.schemaVersion,
          parsed.data.occurredAt,
          parsed.data.configurationVersion,
          parsed.data.signalType,
          parsed.data.evaluatorVersion
        ]
      );
      if (inserted.rows.length !== 1) {
        const existing = await client.query(
          `SELECT occurred_at, configuration_version, signal_type, evaluator_version
           FROM improvement_safety_signals WHERE account_id = $1 AND signal_id = $2`,
          [scope.accountId, parsed.data.signalId]
        );
        return existing.rows.length === 1 && safetySignalMatches(existing.rows[0], parsed.data)
          ? adminResult("idempotent_existing", null)
          : adminResult("blocked", null);
      }
      await forceRollbackForConfiguration(
        client,
        scope,
        parsed.data.configurationVersion,
        safetyRollbackReason(parsed.data.signalType) ?? "safety_gate_failed",
        parsed.data.signalId
      );
      return adminResult("created", 1);
    });
  }

  /**
   * Runs digest reads in one REPEATABLE READ, READ ONLY transaction so every
   * count comes from the same snapshot and the database rejects any write.
   */
  private async withReadOnlySnapshot<T>(
    operation: (client: ImprovementTransactionClient) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async withTransaction<T>(operation: (client: ImprovementTransactionClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

/** SHA-256 of one event's client fields (no account or contributor); exported for the live migration tests. */
export function improvementEventFingerprint(event: ImprovementEventInput): string {
  return createHash("sha256")
    .update(JSON.stringify([
      event.schemaVersion,
      event.eventId,
      event.workflowRunId,
      event.occurredAt,
      event.appSurface,
      event.workflow,
      event.stage,
      event.eventType,
      event.appVersion,
      event.buildVersion,
      event.configurationVersion,
      event.fieldKey ?? null,
      event.disposition ?? null,
      event.confidenceBand ?? null,
      event.outcomeCode ?? "not_measured",
      event.errorCode ?? "none",
      event.count ?? 1,
      event.durationBucket ?? "not_measured",
      event.promptVersion ?? null,
      event.parserVersion ?? null,
      event.modelLabel ?? null,
      event.evaluatorVersion ?? null
    ]))
    .digest("hex");
}

/**
 * The analysis snapshot. Queries run sequentially on ONE client, so inside an analysis session both
 * reads happen in the transaction that already holds the account's analysis-run lock.
 */
async function readOpportunitySnapshot(
  client: ImprovementQueryClient,
  scope: ImprovementAccountScope
): Promise<ImprovementOpportunitySnapshot> {
  const proposalVersions = [...improvementRuntimeProposalVersions];
  const analysisVersions = [improvementAnalysisBaselineConfigVersion, ...proposalVersions];
  const workflows = await client.query(improvementOpportunitySnapshotEventsSql, [
    scope.accountId,
    analysisVersions,
    improvementAnalysisBaselineConfigVersion,
    [...improvementAnalysisServedReleaseStages],
    proposalVersions,
    improvementAnalysisMaxConfigurationVersions + 1
  ]);
  // The finite proposal set is queried directly, so no cap can hide a matching safety signal.
  const safety = await client.query(improvementOpportunitySnapshotSafetySql, [scope.accountId, proposalVersions]);
  return Object.freeze({
    windowDays: improvementAnalysisWindowDays,
    eventColumnsRead: improvementOpportunitySnapshotEventColumns,
    rows: workflows.rows.map((row) =>
      Object.freeze({
        configurationVersion: String(row.configuration_version),
        startedWorkflows: integerFrom(row.started_workflows),
        completedWorkflows: integerFrom(row.completed_workflows),
        abandonedWorkflows: integerFrom(row.abandoned_workflows),
        correctedWorkflows: integerFrom(row.corrected_workflows),
        reworkedWorkflows: integerFrom(row.reworked_workflows),
        successfulOperations: integerFrom(row.successful_operations),
        failedOperations: integerFrom(row.failed_operations),
        inconsistentWorkflows: integerFrom(row.inconsistent_workflows),
        lastEventAt: timestampFrom(row.last_event_at),
        servedReleaseStartedAt: timestampFrom(row.served_release_started_at),
        excludedUnverifiedWorkflows: integerFrom(row.excluded_unverified_workflows)
      })
    ),
    safetySignalConfigVersions: safety.rows.map((row) => String(row.configuration_version))
  });
}

async function runRetention(client: ImprovementQueryClient): Promise<void> {
  await client.query(improvementEventRetentionGlobalSql);
  await client.query("DELETE FROM improvement_daily_aggregates WHERE expires_on <= CURRENT_DATE");
  await client.query(improvementEventReplayKeyRetentionGlobalSql);
}

async function ensureBuiltinConfig(client: ImprovementQueryClient, scope: ImprovementAccountScope): Promise<void> {
  await client.query(
    `INSERT INTO improvement_workflow_configs (
       account_id, account_kind, synthetic, config_version, schema_version, layout_density,
       default_tab, default_sort, optional_shortcuts, workflow_presentation
     ) VALUES ($1, $2, $3, 'builtin.v1', '1.0.0', 'comfortable', 'overview',
               'updated_desc', '{}', 'standard')
     ON CONFLICT (account_id, config_version) DO NOTHING`,
    [scope.accountId, scope.accountKind, scope.synthetic]
  );
}

function isCanaryEligible(stage: string, contributorHash: string): boolean {
  if (stage === "percent_100") return true;
  if (stage === "synthetic") return false;
  const bucket = Number.parseInt(contributorHash.slice(0, 8), 16) % 100;
  if (stage === "percent_25") return bucket < 25;
  if (stage === "percent_10") return bucket < 10;
  return false;
}

function integerFrom(value: unknown): number {
  const parsed = Number.parseInt(String(value ?? "0"), 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function timestampFrom(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) return new Date(value).toISOString();
  return null;
}

function configMatches(row: QueryRow, candidate: ImprovementCandidateInput): boolean {
  const shortcuts = Array.isArray(row.optional_shortcuts) ? row.optional_shortcuts.map(String) : [];
  return (
    row.layout_density === candidate.proposedConfig.layoutDensity &&
    row.default_tab === candidate.proposedConfig.defaultTab &&
    row.default_sort === candidate.proposedConfig.defaultSort &&
    JSON.stringify(shortcuts) === JSON.stringify(candidate.proposedConfig.optionalShortcuts) &&
    row.workflow_presentation === candidate.proposedConfig.workflowPresentation
  );
}

function candidateMatches(row: QueryRow, candidate: ImprovementCandidateInput): boolean {
  return (
    row.evaluation_receipt_id === candidate.evaluationReceiptId &&
    row.observed_problem_code === candidate.observedProblemCode &&
    row.hypothesis_code === candidate.hypothesisCode &&
    row.change_kind === candidate.changeKind &&
    row.target_metric === candidate.targetMetric &&
    row.risk_class === candidate.riskClass &&
    row.baseline_config_version === candidate.baselineConfigVersion &&
    row.candidate_config_version === candidate.candidateConfigVersion &&
    row.rollback_config_version === candidate.rollbackConfigVersion &&
    integerFrom(row.baseline_metric_basis_points) === candidate.baselineMetricBasisPoints &&
    integerFrom(row.candidate_metric_basis_points) === candidate.candidateMetricBasisPoints &&
    integerFrom(row.sample_count) === candidate.sampleCount &&
    row.hard_gate_status === candidate.hardGateStatus &&
    row.data_quality_status === candidate.dataQualityStatus &&
    row.correction_regression_status === candidate.correctionRegressionStatus &&
    row.rework_regression_status === candidate.reworkRegressionStatus &&
    row.error_regression_status === candidate.errorRegressionStatus &&
    row.abandonment_regression_status === candidate.abandonmentRegressionStatus &&
    timestampFrom(row.expires_at) === new Date(candidate.expiresAt).toISOString()
  );
}

/** An open-candidate row whose ids derive from its own analysis dataset (never a manual candidate). */
function analysisGenerated(row: QueryRow): boolean {
  const datasetId = String(row.dataset_id ?? "");
  return (
    row.candidate_id === improvementAnalysisCandidateIdForDataset(datasetId) &&
    row.evaluation_receipt_id === improvementAnalysisReceiptIdForDataset(datasetId) &&
    typeof row.dataset_version === "string" &&
    row.dataset_version.startsWith(improvementAnalysisDatasetVersionPrefix)
  );
}

function analysisEvidenceAdverse(candidate: ImprovementCandidateInput): boolean {
  return candidate.hardGateStatus !== "not_evaluated" && !improvementStatusesReleasable(candidate);
}

type ImprovementAnalysisStatusTuple = Parameters<typeof improvementStatusesReleasable>[0];

function storedStatusesReleasable(row: QueryRow): boolean {
  return improvementStatusesReleasable({
    hardGateStatus: String(row.hard_gate_status),
    dataQualityStatus: String(row.data_quality_status),
    correctionRegressionStatus: String(row.correction_regression_status),
    reworkRegressionStatus: String(row.rework_regression_status),
    errorRegressionStatus: String(row.error_regression_status),
    abandonmentRegressionStatus: String(row.abandonment_regression_status)
  } as ImprovementAnalysisStatusTuple);
}

function analysisDatasetMatches(row: QueryRow, record: ImprovementAnalysisCandidateRecord): boolean {
  const { dataset } = record;
  return (
    row.status === "frozen" &&
    row.dataset_version === dataset.datasetVersion &&
    row.data_posture === dataset.dataPosture &&
    integerFrom(row.fixture_count) === dataset.fixtureCount
  );
}

function analysisCandidateEquivalent(row: QueryRow, record: ImprovementAnalysisCandidateRecord): boolean {
  const { candidate, dataset } = record;
  return (
    analysisGenerated(row) &&
    row.dataset_status === "frozen" &&
    row.data_posture === dataset.dataPosture &&
    row.change_kind === candidate.changeKind &&
    row.risk_class === candidate.riskClass &&
    row.observed_problem_code === candidate.observedProblemCode &&
    row.hypothesis_code === candidate.hypothesisCode &&
    row.target_metric === candidate.targetMetric &&
    row.baseline_config_version === candidate.baselineConfigVersion &&
    row.candidate_config_version === candidate.candidateConfigVersion &&
    row.rollback_config_version === candidate.rollbackConfigVersion &&
    statusTupleMatches(row, candidate)
  );
}

function storedCandidateFrom(row: QueryRow): ImprovementAnalysisStoredCandidate {
  return Object.freeze({
    candidateId: String(row.candidate_id),
    revision: integerFrom(row.revision),
    status: String(row.status),
    changeKind: String(row.change_kind),
    riskClass: String(row.risk_class),
    baselineConfigVersion: String(row.baseline_config_version),
    candidateConfigVersion: String(row.candidate_config_version),
    rollbackConfigVersion: String(row.rollback_config_version),
    sampleCount: integerFrom(row.sample_count),
    baselineMetricBasisPoints: integerFrom(row.baseline_metric_basis_points),
    candidateMetricBasisPoints: integerFrom(row.candidate_metric_basis_points),
    hardGateStatus: String(row.hard_gate_status),
    dataQualityStatus: String(row.data_quality_status),
    correctionRegressionStatus: String(row.correction_regression_status),
    reworkRegressionStatus: String(row.rework_regression_status),
    errorRegressionStatus: String(row.error_regression_status),
    abandonmentRegressionStatus: String(row.abandonment_regression_status),
    expiresAt: timestampFrom(row.expires_at)
  });
}

function statusTupleMatches(row: QueryRow, candidate: ImprovementCandidateInput): boolean {
  return (
    row.hard_gate_status === candidate.hardGateStatus &&
    row.data_quality_status === candidate.dataQualityStatus &&
    row.correction_regression_status === candidate.correctionRegressionStatus &&
    row.rework_regression_status === candidate.reworkRegressionStatus &&
    row.error_regression_status === candidate.errorRegressionStatus &&
    row.abandonment_regression_status === candidate.abandonmentRegressionStatus
  );
}

function evaluationReceiptMatches(row: QueryRow, candidate: ImprovementCandidateInput): boolean {
  return (
    row.baseline_version === candidate.baselineConfigVersion &&
    row.candidate_version === candidate.candidateConfigVersion &&
    row.target_metric === candidate.targetMetric &&
    integerFrom(row.baseline_metric_basis_points) === candidate.baselineMetricBasisPoints &&
    integerFrom(row.candidate_metric_basis_points) === candidate.candidateMetricBasisPoints &&
    integerFrom(row.sample_count) === candidate.sampleCount &&
    row.hard_gate_status === candidate.hardGateStatus &&
    row.data_quality_status === candidate.dataQualityStatus &&
    row.correction_regression_status === candidate.correctionRegressionStatus &&
    row.rework_regression_status === candidate.reworkRegressionStatus &&
    row.error_regression_status === candidate.errorRegressionStatus &&
    row.abandonment_regression_status === candidate.abandonmentRegressionStatus
  );
}

function candidateIsRuntimeReleasable(row: QueryRow, expectedRevision: number): boolean {
  return (
    integerFrom(row.revision) === expectedRevision &&
    row.change_kind === "runtime_configuration" &&
    row.risk_class === "nonclinical_runtime" &&
    row.hard_gate_status === "passed" &&
    row.data_quality_status === "clear" &&
    row.correction_regression_status === "clear" &&
    row.rework_regression_status === "clear" &&
    row.error_regression_status === "clear" &&
    row.abandonment_regression_status === "clear" &&
    (row.status === "evaluated" || row.status === "released") &&
    (timestampFrom(row.expires_at) ? Date.parse(timestampFrom(row.expires_at)!) > Date.now() : false)
  );
}

/** A release may not outlive its candidate: refuse any expiresAt later than the candidate's expires_at. */
function releaseOutlivesCandidate(release: ImprovementReleaseInput, row: QueryRow): boolean {
  const candidateExpiresAt = timestampFrom(row.expires_at);
  return !candidateExpiresAt || Date.parse(release.expiresAt) > Date.parse(candidateExpiresAt);
}

function precedingStage(stage: ImprovementReleaseInput["stage"]): ImprovementReleaseInput["stage"] | null {
  if (stage === "percent_10") return "synthetic";
  if (stage === "percent_25") return "percent_10";
  if (stage === "percent_100") return "percent_25";
  return null;
}

function requiredReleaseHistory(stage: ImprovementReleaseInput["stage"]): ImprovementReleaseInput["stage"][] {
  if (stage === "percent_10") return ["synthetic"];
  if (stage === "percent_25") return ["synthetic", "percent_10"];
  if (stage === "percent_100") return ["synthetic", "percent_10", "percent_25"];
  return [];
}

type SafetyRollbackReason = ImprovementRollbackInput["reasonCode"];

function safetyRollbackReason(eventType: string): SafetyRollbackReason | null {
  const reasons: Record<string, SafetyRollbackReason> = {
    configuration_safety_failed: "safety_gate_failed",
    data_ambiguity_detected: "data_ambiguity",
    correction_regression_detected: "correction_regression",
    rework_regression_detected: "rework_regression",
    error_regression_detected: "error_regression",
    abandonment_regression_detected: "abandonment_regression"
  };
  return reasons[eventType] ?? null;
}

/** Rollback reason (migration 035 reason_code) for the first failing gate of adverse analysis evidence. */
function adverseAnalysisRollbackReason(candidate: ImprovementCandidateInput): SafetyRollbackReason {
  if (candidate.hardGateStatus === "failed") return "safety_gate_failed";
  if (candidate.dataQualityStatus === "ambiguous") return "data_ambiguity";
  if (candidate.correctionRegressionStatus === "regression") return "correction_regression";
  if (candidate.reworkRegressionStatus === "regression") return "rework_regression";
  if (candidate.errorRegressionStatus === "regression") return "error_regression";
  if (candidate.abandonmentRegressionStatus === "regression") return "abandonment_regression";
  return "safety_gate_failed";
}

async function forceRollbackForConfiguration(
  client: ImprovementQueryClient,
  scope: ImprovementAccountScope,
  configurationVersion: string,
  reasonCode: SafetyRollbackReason,
  triggerEventId: string
): Promise<void> {
  // release.revision is qualified: improvement_candidates (joined via FROM) also has a revision
  // column, and an unqualified reference fails at parse time (42702) even when no release matches.
  // updated_at is statement time (after the advisory-lock wait), as in recordAutomaticRollback.
  const releases = await client.query(
    `UPDATE improvement_releases release
     SET status = 'rolled_back', revision = release.revision + 1, updated_at = statement_timestamp()
     FROM improvement_candidates candidate
     WHERE release.account_id = $1 AND release.config_version = $2 AND release.status = 'active'
       AND candidate.account_id = release.account_id AND candidate.candidate_id = release.candidate_id
     RETURNING release.release_id, candidate.rollback_config_version`,
    [scope.accountId, configurationVersion]
  );
  for (const release of releases.rows) {
    await recordAutomaticRollback(
      client,
      scope,
      String(release.release_id),
      String(release.rollback_config_version),
      reasonCode,
      triggerEventId
    );
  }
}

async function forceRollbackForRelease(
  client: ImprovementQueryClient,
  scope: ImprovementAccountScope,
  releaseId: string,
  rollbackConfigVersion: string,
  reasonCode: SafetyRollbackReason,
  triggerEventId: string | null
): Promise<void> {
  const transitioned = await client.query(
    `UPDATE improvement_releases
     SET status = 'rolled_back', revision = revision + 1, updated_at = statement_timestamp()
     WHERE account_id = $1 AND release_id = $2 AND status = 'active'
     RETURNING release_id`,
    [scope.accountId, releaseId]
  );
  if (transitioned.rows.length === 1) {
    await recordAutomaticRollback(
      client,
      scope,
      releaseId,
      rollbackConfigVersion,
      reasonCode,
      triggerEventId
    );
  }
}

async function recordAutomaticRollback(
  client: ImprovementQueryClient,
  scope: ImprovementAccountScope,
  releaseId: string,
  rollbackConfigVersion: string,
  reasonCode: SafetyRollbackReason,
  triggerEventId: string | null
): Promise<void> {
  // created_at is statement time (after any lock wait), not transaction start, so the receipt never
  // backdates the served window's end.
  await client.query(
    `INSERT INTO improvement_rollbacks (
       account_id, account_kind, synthetic, rollback_id, release_id,
       target_config_version, reason_code, automatic, trigger_event_id, created_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, statement_timestamp())`,
    [
      scope.accountId,
      scope.accountKind,
      scope.synthetic,
      randomUUID(),
      releaseId,
      rollbackConfigVersion,
      reasonCode,
      triggerEventId
    ]
  );
}

function releaseMatches(row: QueryRow, release: ImprovementReleaseInput): boolean {
  return (
    row.candidate_id === release.candidateId &&
    row.stage === release.stage &&
    timestampFrom(row.expires_at) === new Date(release.expiresAt).toISOString()
  );
}

function rollbackMatches(row: QueryRow, rollback: ImprovementRollbackInput): boolean {
  return (
    row.release_id === rollback.releaseId &&
    row.target_config_version === rollback.targetConfigVersion &&
    row.reason_code === rollback.reasonCode
  );
}

function safetySignalMatches(row: QueryRow, signal: ImprovementSafetySignal): boolean {
  return (
    timestampFrom(row.occurred_at) === new Date(signal.occurredAt).toISOString() &&
    row.configuration_version === signal.configurationVersion &&
    row.signal_type === signal.signalType &&
    row.evaluator_version === signal.evaluatorVersion
  );
}
