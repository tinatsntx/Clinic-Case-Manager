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
  improvementSchemaVersion
} from "./improvementContracts";
import {
  ImprovementAccountScope,
  ImprovementAdminWriteResult,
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

export class PostgresImprovementStore implements ImprovementStore {
  private maintenanceTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly pool: ImprovementConnectionProvider) {}

  async runMaintenance(): Promise<void> {
    await this.pool.query("DELETE FROM improvement_events WHERE expires_at <= CURRENT_TIMESTAMP");
    await this.pool.query("DELETE FROM improvement_daily_aggregates WHERE expires_on <= CURRENT_DATE");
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
    return this.withTransaction(async (client) => {
      const expired = await client.query(
        "DELETE FROM improvement_events WHERE account_id = $1 AND expires_at <= CURRENT_TIMESTAMP RETURNING event_id",
        [scope.accountId]
      );
      await client.query(
        "DELETE FROM improvement_daily_aggregates WHERE expires_on <= CURRENT_DATE"
      );

      let accepted = 0;
      for (const event of events) {
        const eventFingerprint = improvementEventFingerprint(event);
        const inserted = await client.query(
          `INSERT INTO improvement_events (
             account_id, account_kind, synthetic, event_id, workflow_run_id, schema_version,
             occurred_at, expires_at, contributor_hash, role_class, app_surface, workflow, stage, event_type,
             app_version, build_version, configuration_version, field_key, disposition, confidence_band,
             outcome_code, error_code, event_count, duration_bucket, prompt_version,
             parser_version, model_label, evaluator_version, event_fingerprint
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $7::timestamptz + INTERVAL '90 days', $8, $9, $10, $11, $12, $13,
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
        await client.query(
          `INSERT INTO improvement_daily_aggregates (
             account_id, account_kind, synthetic, aggregate_day, app_surface, workflow, stage,
             event_type, role_class, outcome_code, error_code, event_count, last_event_at
           ) VALUES ($1, $2, $3, $4::timestamptz::date, $5, $6, $7, $8, $9, $10, $11, $12, $4)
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
        duplicates: events.length - accepted,
        expiredPruned: expired.rows.length
      });
    });
  }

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

  async getConfig(scope: ImprovementAccountScope, contributorHash: string): Promise<ImprovementConfigResponse> {
    await ensureBuiltinConfig(this.pool, scope);
    const result = await this.pool.query(
      `SELECT release.release_id, release.stage, config.config_version, config.layout_density,
              config.default_tab, config.default_sort, config.optional_shortcuts,
              config.workflow_presentation
       FROM improvement_releases release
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

    await this.pool.query(
      `INSERT INTO improvement_canary_assignments (account_id, release_id, contributor_hash, assigned)
       VALUES ($1, $2, $3, TRUE)
       ON CONFLICT (account_id, release_id, contributor_hash) DO NOTHING`,
      [scope.accountId, row.release_id, contributorHash]
    );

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
    });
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

      const candidates = await client.query(
        `SELECT revision, change_kind, risk_class, hard_gate_status, data_quality_status,
                correction_regression_status, rework_regression_status,
                error_regression_status, abandonment_regression_status,
                candidate_config_version, rollback_config_version, sample_count, expires_at, status
         FROM improvement_candidates
         WHERE account_id = $1 AND candidate_id = $2`,
        [scope.accountId, release.candidateId]
      );
      if (
        candidates.rows.length !== 1 ||
        !candidateIsRuntimeReleasable(candidates.rows[0], release.expectedCandidateRevision) ||
        Date.parse(release.expiresAt) <= Date.now()
      ) {
        return adminResult("blocked", null);
      }
      const candidate = candidates.rows[0];
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))", [
        scope.accountId,
        String(candidate.candidate_config_version)
      ]);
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
      const transitioned = await client.query(
        `UPDATE improvement_releases release
         SET status = 'rolled_back', revision = revision + 1, updated_at = CURRENT_TIMESTAMP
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
           target_config_version, reason_code
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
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

function improvementEventFingerprint(event: ImprovementEventInput): string {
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

async function runRetention(client: ImprovementQueryClient): Promise<void> {
  await client.query("DELETE FROM improvement_events WHERE expires_at <= CURRENT_TIMESTAMP");
  await client.query("DELETE FROM improvement_daily_aggregates WHERE expires_on <= CURRENT_DATE");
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

async function forceRollbackForConfiguration(
  client: ImprovementQueryClient,
  scope: ImprovementAccountScope,
  configurationVersion: string,
  reasonCode: SafetyRollbackReason,
  triggerEventId: string
): Promise<void> {
  const releases = await client.query(
    `UPDATE improvement_releases release
     SET status = 'rolled_back', revision = revision + 1, updated_at = CURRENT_TIMESTAMP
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
     SET status = 'rolled_back', revision = revision + 1, updated_at = CURRENT_TIMESTAMP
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
  await client.query(
    `INSERT INTO improvement_rollbacks (
       account_id, account_kind, synthetic, rollback_id, release_id,
       target_config_version, reason_code, automatic, trigger_event_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8)`,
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
