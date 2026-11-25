/**
 * In-memory behavioral simulator for the friction digest SQL.
 *
 * It holds synthetic `improvement_events` and `improvement_workflow_configs`
 * rows and evaluates the digest statements clause by clause, reading every
 * clause from the SQL text instead of trusting statement identity:
 *
 * - transaction control: digest statements must run inside a transaction;
 *   `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY` takes a row
 *   snapshot and rejects writes with SQLSTATE 25006, like Postgres;
 * - `account_id = $1`, UTC `occurred_at` bounds `[$2, $3)`, and
 *   `expires_at > $4` (the snapshot timestamp);
 * - the UTC day / ISO-week bucket expression driven by `$5`;
 * - `GROUP BY bucket_start, <labels>` and
 *   `HAVING COUNT(DISTINCT contributor_hash) >= | < $6::integer`;
 * - the `field_key IS NOT NULL` filter, the builds `build_version` regex, and
 *   the correlated `improvement_workflow_configs` EXISTS join;
 * - the four outer shapes (qualified bucket count, periods, rollups,
 *   suppressed-group EXISTS) including ORDER BY.
 *
 * Any SQL it does not recognize throws, so a changed clause fails the tests
 * instead of silently passing. Inserted rows are checked against the same
 * constraints as migration 035 (enum labels, version tokens, 64-hex hashes,
 * 1 <= event_count <= 1000, expires_at = occurred_at + 90 days), so fixtures
 * can never encode impossible data such as fewer events than contributors.
 *
 * Synthetic data only.
 */
import type { z } from "zod";
import {
  improvementAppSurfaceSchema,
  improvementConfidenceBandSchema,
  improvementDispositionSchema,
  improvementDurationBucketSchema,
  improvementErrorCodeSchema,
  improvementEventTypeSchema,
  improvementFieldKeySchema,
  improvementOutcomeCodeSchema,
  improvementStageSchema,
  improvementWorkflowSchema
} from "../../src/platform/improvementContracts";
import {
  frictionDigestBucketStartSql,
  frictionDigestSnapshotSql,
  type ImprovementConnectionProvider,
  type ImprovementTransactionClient
} from "../../src/platform/postgresImprovementStore";

const dayMs = 24 * 60 * 60 * 1_000;
const retentionMs = 90 * dayMs;
const versionTokenPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/u;
const hex64Pattern = /^[0-9a-f]{64}$/u;
const isoInstantPattern = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/u;

export const readOnlyBegin = "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY";
const eventWindowSql =
  "account_id = $1 AND occurred_at >= $2::timestamptz AND occurred_at < $3::timestamptz AND expires_at > $4::timestamptz";

export interface SyntheticImprovementEventRow {
  account_id: string;
  account_kind: string;
  synthetic: boolean;
  event_id: string;
  workflow_run_id: string;
  event_fingerprint: string;
  occurred_at: string;
  received_at: string;
  expires_at: string;
  contributor_hash: string;
  role_class: string;
  app_surface: string;
  workflow: string;
  stage: string;
  event_type: string;
  app_version: string;
  build_version: string;
  configuration_version: string;
  field_key: string | null;
  disposition: string | null;
  confidence_band: string | null;
  outcome_code: string;
  error_code: string;
  event_count: number;
  duration_bucket: string;
  prompt_version: string | null;
  parser_version: string | null;
  model_label: string | null;
  evaluator_version: string | null;
}

export type SyntheticImprovementEventInput = Partial<SyntheticImprovementEventRow> &
  Pick<SyntheticImprovementEventRow, "account_id" | "contributor_hash" | "occurred_at">;

export interface SyntheticWorkflowConfigRow {
  account_id: string;
  config_version: string;
}

/** Columns a digest statement may group or select by. Identity, row-ID, and withheld version columns are absent. */
const groupableColumns = new Set([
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
]);

/** Microseconds since the epoch for an ISO-8601 UTC instant with up to 6 fractional digits. */
export function instantMicros(value: unknown): number {
  const match = typeof value === "string" ? isoInstantPattern.exec(value) : null;
  if (!match) throw new Error(`simulator: invalid timestamptz literal ${String(value)}`);
  const wholeMs = Date.parse(`${match[1]}Z`);
  if (!Number.isFinite(wholeMs)) throw new Error(`simulator: invalid timestamptz literal ${String(value)}`);
  return wholeMs * 1_000 + Number((match[2] ?? "").padEnd(6, "0"));
}

function utcDateOf(micros: number): string {
  return new Date(Math.floor(micros / 1_000)).toISOString().slice(0, 10);
}

function isoWeekMondayOf(micros: number): string {
  const day = Math.floor(micros / 1_000 / dayMs);
  const weekday = new Date(day * dayMs).getUTCDay();
  return new Date((day - ((weekday + 6) % 7)) * dayMs).toISOString().slice(0, 10);
}

function snapshotText(now: Date): string {
  return `${now.toISOString().slice(0, 19)}.${String(now.getUTCMilliseconds()).padStart(3, "0")}000Z`;
}

function normalize(sql: string): string {
  return sql.replace(/\s+/gu, " ").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function sqlError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

function requireLabel<T>(schema: z.ZodType<T>, value: unknown, column: string): void {
  if (!schema.safeParse(value).success) throw sqlError(`simulator: CHECK violation on ${column}`, "23514");
}

function compareSql(left: unknown, right: unknown): number {
  // Postgres default: ASC sorts NULLs last.
  if (left === right) return 0;
  if (left === null || left === undefined) return 1;
  if (right === null || right === undefined) return -1;
  return String(left) < String(right) ? -1 : 1;
}

const writeStatementPattern =
  /^\s*(INSERT|UPDATE|DELETE|MERGE|TRUNCATE|CREATE|ALTER|DROP|GRANT|REVOKE|COPY|CALL|LOCK|VACUUM)\b|\bFOR\s+(UPDATE|SHARE)\b|\b(nextval|setval|set_config)\s*\(/iu;

interface PerBucketCell {
  bucket_start: string;
  labels: Record<string, unknown>;
  bucket_event_count: number;
  bucket_contributor_count: number;
}

interface TransactionState {
  readOnly: boolean;
  isolation: "repeatable read" | "read committed";
  startedAt: Date;
  events: readonly SyntheticImprovementEventRow[];
  configs: readonly SyntheticWorkflowConfigRow[];
}

export interface SimulatedStatement {
  text: string;
  values?: unknown[];
  readOnly: boolean | null;
  isolation: string | null;
}

export class FrictionDigestSqlSimulator implements ImprovementConnectionProvider {
  readonly events: SyntheticImprovementEventRow[] = [];
  readonly configs: SyntheticWorkflowConfigRow[] = [];
  readonly clients: SimulatedClient[] = [];
  readonly poolQueries: string[] = [];
  /** The database clock: CURRENT_TIMESTAMP is the start of each transaction. */
  databaseNow: Date;
  failOn: RegExp | null = null;
  /** Extra columns merged into every result row, simulating a careless `SELECT *`. */
  outputPollution: Readonly<Record<string, unknown>> | null = null;
  snapshotOverride: unknown = undefined;
  afterStatement: ((text: string) => void) | null = null;
  private sequence = 0;

  constructor(options: { now: Date }) {
    this.databaseNow = options.now;
  }

  addConfig(accountId: string, configVersion: string): void {
    if (!versionTokenPattern.test(configVersion)) throw sqlError("simulator: CHECK violation on config_version", "23514");
    if (this.configs.some((row) => row.account_id === accountId && row.config_version === configVersion)) return;
    this.configs.push({ account_id: accountId, config_version: configVersion });
  }

  addEvents(inputs: readonly SyntheticImprovementEventInput[]): void {
    for (const input of inputs) this.events.push(this.validatedEvent(input));
  }

  get lastClient(): SimulatedClient {
    const client = this.clients.at(-1);
    if (!client) throw new Error("simulator: no connection was opened");
    return client;
  }

  async connect(): Promise<SimulatedClient> {
    const client = new SimulatedClient(this);
    this.clients.push(client);
    return client;
  }

  async query(text: string): Promise<{ rows: Record<string, unknown>[] }> {
    // Only buildApp's retention maintenance uses the pool directly; the digest never does.
    this.poolQueries.push(text);
    return { rows: [] };
  }

  private validatedEvent(input: SyntheticImprovementEventInput): SyntheticImprovementEventRow {
    this.sequence += 1;
    const sequence = String(this.sequence).padStart(12, "0");
    const occurredMicros = instantMicros(input.occurred_at);
    const row: SyntheticImprovementEventRow = {
      account_kind: "demo",
      synthetic: true,
      event_id: `31000000-0000-4000-8000-${sequence}`,
      workflow_run_id: `41000000-0000-4000-8000-${sequence}`,
      event_fingerprint: sequence.padStart(64, "f"),
      received_at: input.occurred_at,
      expires_at: new Date(Math.floor(occurredMicros / 1_000) + retentionMs).toISOString(),
      role_class: "admin",
      app_surface: "iphone",
      workflow: "case_import",
      stage: "parse",
      event_type: "parser_completed",
      app_version: "624",
      build_version: "20400",
      configuration_version: "bounded.v1",
      field_key: null,
      disposition: null,
      confidence_band: null,
      outcome_code: "not_measured",
      error_code: "none",
      event_count: 1,
      duration_bucket: "not_measured",
      prompt_version: "prompt.v1",
      parser_version: "parser.v1",
      model_label: "safe-model.v1",
      evaluator_version: null,
      ...input
    };

    // Mirror migration 035 CHECK constraints.
    if (!hex64Pattern.test(row.contributor_hash)) throw sqlError("simulator: CHECK violation on contributor_hash", "23514");
    if (!Number.isInteger(row.event_count) || row.event_count < 1 || row.event_count > 1_000) {
      throw sqlError("simulator: CHECK violation on event_count", "23514");
    }
    if (instantMicros(row.expires_at) !== occurredMicros + retentionMs * 1_000) {
      throw sqlError("simulator: CHECK violation improvement_events_expiry", "23514");
    }
    for (const column of ["app_version", "build_version", "configuration_version"] as const) {
      if (!versionTokenPattern.test(row[column])) throw sqlError(`simulator: CHECK violation on ${column}`, "23514");
    }
    requireLabel(improvementAppSurfaceSchema, row.app_surface, "app_surface");
    requireLabel(improvementWorkflowSchema, row.workflow, "workflow");
    requireLabel(improvementStageSchema, row.stage, "stage");
    requireLabel(improvementEventTypeSchema, row.event_type, "event_type");
    requireLabel(improvementOutcomeCodeSchema, row.outcome_code, "outcome_code");
    requireLabel(improvementErrorCodeSchema, row.error_code, "error_code");
    requireLabel(improvementDurationBucketSchema, row.duration_bucket, "duration_bucket");
    if (row.field_key !== null) requireLabel(improvementFieldKeySchema, row.field_key, "field_key");
    if (row.disposition !== null) requireLabel(improvementDispositionSchema, row.disposition, "disposition");
    if (row.confidence_band !== null) requireLabel(improvementConfidenceBandSchema, row.confidence_band, "confidence_band");
    if (this.events.some((existing) => existing.account_id === row.account_id && existing.event_id === row.event_id)) {
      throw sqlError("simulator: duplicate key (account_id, event_id)", "23505");
    }
    return Object.freeze(row);
  }
}

export class SimulatedClient implements ImprovementTransactionClient {
  readonly statements: SimulatedStatement[] = [];
  releaseCount = 0;
  private transaction: TransactionState | null = null;
  private aborted = false;

  constructor(private readonly db: FrictionDigestSqlSimulator) {}

  release(): void {
    this.releaseCount += 1;
  }

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    if (this.releaseCount > 0) throw new Error("simulator: query on a released connection");
    this.statements.push({
      text,
      values,
      readOnly: this.transaction?.readOnly ?? null,
      isolation: this.transaction?.isolation ?? null
    });
    try {
      return { rows: this.execute(text, values) };
    } finally {
      this.db.afterStatement?.(text);
    }
  }

  private execute(text: string, values: unknown[] | undefined): Record<string, unknown>[] {
    if (text === readOnlyBegin || text === "BEGIN") {
      if (this.transaction) throw sqlError("simulator: there is already a transaction in progress", "25001");
      this.transaction = {
        readOnly: text === readOnlyBegin,
        isolation: text === readOnlyBegin ? "repeatable read" : "read committed",
        startedAt: this.db.databaseNow,
        // REPEATABLE READ: later writes by other sessions are invisible to this transaction.
        events: [...this.db.events],
        configs: [...this.db.configs]
      };
      this.aborted = false;
      return [];
    }
    if (text === "COMMIT" || text === "ROLLBACK") {
      this.transaction = null;
      this.aborted = false;
      return [];
    }

    const transaction = this.transaction;
    if (!transaction) throw new Error("simulator: digest statements must run inside a transaction");
    if (this.aborted) throw sqlError("simulator: current transaction is aborted", "25P02");
    try {
      if (this.db.failOn?.test(text)) throw new Error("synthetic query failure");
      if (writeStatementPattern.test(text)) {
        if (transaction.readOnly) {
          throw sqlError("simulator: cannot execute a write in a read-only transaction", "25006");
        }
        throw new Error("simulator: writes are not modeled");
      }
      if (text === frictionDigestSnapshotSql) {
        const snapshot = this.db.snapshotOverride === undefined ? snapshotText(transaction.startedAt) : this.db.snapshotOverride;
        return [this.polluted({ snapshot_at: snapshot })];
      }
      return evaluateCellStatement(text, values ?? [], transaction).map((row) => this.polluted(row));
    } catch (error) {
      this.aborted = true;
      throw error;
    }
  }

  private polluted(row: Record<string, unknown>): Record<string, unknown> {
    return this.db.outputPollution ? { ...this.db.outputPollution, ...row } : row;
  }
}

const bucketSql = normalize(frictionDigestBucketStartSql);
const perBucketPattern = new RegExp(
  [
    "^WITH per_bucket AS \\( ",
    `SELECT ${escapeRegExp(bucketSql)} AS bucket_start(?<labels>(?:, [a-z_]+)*), `,
    "SUM\\(event_count\\) AS bucket_event_count, ",
    "COUNT\\(DISTINCT contributor_hash\\) AS bucket_contributor_count ",
    `FROM improvement_events WHERE ${escapeRegExp(eventWindowSql)}(?<filters>.*?) `,
    "GROUP BY bucket_start(?<groups>(?:, [a-z_]+)*) ",
    "HAVING COUNT\\(DISTINCT contributor_hash\\) (?<op>>=|<) \\$6::integer \\) ",
    "(?<outer>.*)$"
  ].join(""),
  "u"
);

const fieldKeyFilter = " AND field_key IS NOT NULL";
const buildVersionFilterPattern = /^ AND \(build_version = 'web\.local' OR build_version ~ '(?<pattern>[^']+)'\)/u;
const registeredConfigFilter =
  " AND EXISTS ( SELECT 1 FROM improvement_workflow_configs cfg WHERE cfg.account_id = improvement_events.account_id AND cfg.config_version = improvement_events.configuration_version )";

type EventPredicate = (event: SyntheticImprovementEventRow, configs: readonly SyntheticWorkflowConfigRow[]) => boolean;

function parseFilters(filters: string): EventPredicate[] {
  const predicates: EventPredicate[] = [];
  let rest = filters;
  while (rest.length > 0) {
    if (rest.startsWith(fieldKeyFilter)) {
      predicates.push((event) => event.field_key !== null);
      rest = rest.slice(fieldKeyFilter.length);
      continue;
    }
    const build = buildVersionFilterPattern.exec(rest);
    if (build?.groups) {
      // The SQL pattern is a POSIX ERE that is also a valid JavaScript RegExp.
      const pattern = new RegExp(build.groups.pattern, "u");
      predicates.push((event) => event.build_version === "web.local" || pattern.test(event.build_version));
      rest = rest.slice(build[0].length);
      continue;
    }
    if (rest.startsWith(registeredConfigFilter)) {
      predicates.push((event, configs) =>
        configs.some((cfg) => cfg.account_id === event.account_id && cfg.config_version === event.configuration_version)
      );
      rest = rest.slice(registeredConfigFilter.length);
      continue;
    }
    throw new Error(`simulator: unsupported filter: ${rest}`);
  }
  return predicates;
}

function labelList(text: string | undefined): string[] {
  return (text ?? "")
    .split(", ")
    .map((column) => column.trim())
    .filter((column) => column.length > 0);
}

function evaluateCellStatement(
  text: string,
  values: readonly unknown[],
  transaction: TransactionState
): Record<string, unknown>[] {
  const match = perBucketPattern.exec(normalize(text));
  if (!match?.groups) throw new Error(`simulator: unsupported statement: ${text}`);
  if (values.length !== 6) throw sqlError(`simulator: bind message supplies ${values.length} parameters, but statement requires 6`, "08P01");

  const labels = labelList(match.groups.labels);
  const groups = labelList(match.groups.groups);
  if (labels.join(",") !== groups.join(",")) {
    throw sqlError("simulator: selected label columns must appear in GROUP BY", "42803");
  }
  for (const column of labels) {
    if (!groupableColumns.has(column)) throw new Error(`simulator: column ${column} may not be grouped or selected`);
  }

  const [accountId, startInclusive, endExclusive, snapshotAt, granularity, minimum] = values;
  if (typeof accountId !== "string") throw new Error("simulator: $1 must be an account id");
  if (granularity !== "day" && granularity !== "week") throw new Error("simulator: $5 must be a granularity");
  const threshold = Number(minimum);
  if (!Number.isInteger(threshold)) throw sqlError("simulator: invalid input syntax for type integer", "22P02");
  const start = instantMicros(startInclusive);
  const end = instantMicros(endExclusive);
  const snapshot = instantMicros(snapshotAt);
  const predicates = parseFilters(match.groups.filters);

  const cells = new Map<string, PerBucketCell & { contributors: Set<string> }>();
  for (const event of transaction.events) {
    const occurred = instantMicros(event.occurred_at);
    if (
      event.account_id !== accountId ||
      occurred < start ||
      occurred >= end ||
      !(instantMicros(event.expires_at) > snapshot) ||
      !predicates.every((predicate) => predicate(event, transaction.configs))
    ) {
      continue;
    }
    const bucketStart = granularity === "week" ? isoWeekMondayOf(occurred) : utcDateOf(occurred);
    const labelValues = Object.fromEntries(labels.map((column) => [column, event[column as keyof SyntheticImprovementEventRow]]));
    const key = JSON.stringify([bucketStart, ...labels.map((column) => labelValues[column])]);
    let cell = cells.get(key);
    if (!cell) {
      cell = { bucket_start: bucketStart, labels: labelValues, bucket_event_count: 0, bucket_contributor_count: 0, contributors: new Set() };
      cells.set(key, cell);
    }
    cell.bucket_event_count += event.event_count;
    cell.contributors.add(event.contributor_hash);
    cell.bucket_contributor_count = cell.contributors.size;
  }
  const perBucket: PerBucketCell[] = [...cells.values()]
    .filter((cell) =>
      match.groups!.op === ">=" ? cell.bucket_contributor_count >= threshold : cell.bucket_contributor_count < threshold
    )
    .map(({ bucket_start, labels: cellLabels, bucket_event_count, bucket_contributor_count }) => ({
      bucket_start,
      labels: cellLabels,
      bucket_event_count,
      bucket_contributor_count
    }));

  return evaluateOuter(match.groups.outer, labels, perBucket);
}

function evaluateOuter(outer: string, labels: readonly string[], perBucket: readonly PerBucketCell[]): Record<string, unknown>[] {
  if (outer === "SELECT COUNT(*)::text AS qualified_bucket_count FROM per_bucket") {
    if (labels.length !== 0) throw new Error("simulator: bucket qualification must group by bucket only");
    return [{ qualified_bucket_count: String(perBucket.length) }];
  }
  if (outer === "SELECT EXISTS (SELECT 1 FROM per_bucket) AS has_suppressed_groups") {
    return [{ has_suppressed_groups: perBucket.length > 0 }];
  }

  const labelText = labels.join(", ");
  const ascending = labels.map((column) => `${column} ASC`).join(", ");
  const periodsOuter =
    `SELECT to_char(bucket_start::timestamp, 'YYYY-MM-DD') AS period_start, ${labelText}, ` +
    "bucket_event_count::text AS event_count, bucket_contributor_count::text AS contributor_count " +
    `FROM per_bucket ORDER BY bucket_start ASC, ${ascending}`;
  if (labels.length > 0 && outer === periodsOuter) {
    return [...perBucket]
      .sort(
        (left, right) =>
          compareSql(left.bucket_start, right.bucket_start) ||
          labels.reduce((order, column) => order || compareSql(left.labels[column], right.labels[column]), 0)
      )
      .map((cell) => ({
        period_start: cell.bucket_start,
        ...cell.labels,
        event_count: String(cell.bucket_event_count),
        contributor_count: String(cell.bucket_contributor_count)
      }));
  }

  const rollupOuter =
    `SELECT ${labelText}, SUM(bucket_event_count)::text AS event_count, COUNT(*)::text AS published_buckets, ` +
    "MIN(bucket_contributor_count)::text AS min_bucket_contributors " +
    `FROM per_bucket GROUP BY ${labelText} ORDER BY SUM(bucket_event_count) DESC, ${ascending}`;
  if (labels.length > 0 && outer === rollupOuter) {
    const rollups = new Map<string, { labels: Record<string, unknown>; events: number; buckets: number; minContributors: number }>();
    for (const cell of perBucket) {
      const key = JSON.stringify(labels.map((column) => cell.labels[column]));
      const rollup = rollups.get(key) ?? { labels: cell.labels, events: 0, buckets: 0, minContributors: Number.POSITIVE_INFINITY };
      rollup.events += cell.bucket_event_count;
      rollup.buckets += 1;
      rollup.minContributors = Math.min(rollup.minContributors, cell.bucket_contributor_count);
      rollups.set(key, rollup);
    }
    return [...rollups.values()]
      .sort(
        (left, right) =>
          right.events - left.events ||
          labels.reduce((order, column) => order || compareSql(left.labels[column], right.labels[column]), 0)
      )
      .map((rollup) => ({
        ...rollup.labels,
        event_count: String(rollup.events),
        published_buckets: String(rollup.buckets),
        min_bucket_contributors: String(rollup.minContributors)
      }));
  }

  throw new Error(`simulator: unsupported outer query: ${outer}`);
}
