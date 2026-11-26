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
 * - the `WITH base AS (...), released AS (...), withheld AS (...)` prefix:
 *   - `base`: `account_id = $1`, UTC `occurred_at` bounds `[$2, $3)`,
 *     `expires_at > $4` (the snapshot timestamp), the UTC day expression, the
 *     selected label columns, `SUM(event_count)` and
 *     `COUNT(DISTINCT contributor_hash)`, and a GROUP BY that must list exactly
 *     the selected non-aggregate columns (NULLs group as equal);
 *   - `released` / `withheld`: the comparison of a base column with
 *     `$6::integer`, the day / ISO-week bucket CASE expression driven by `$5`,
 *     and plain column projections;
 * - the outer statement over a CTE: plain columns, `to_char(... 'YYYY-MM-DD')`,
 *   `SUM` / `MIN` / `MAX` / `COUNT [DISTINCT]` cast to text, WHERE conjuncts
 *   (`IS NOT NULL`, the builds `build_version` regex, and the correlated
 *   same-account `improvement_workflow_configs` EXISTS), GROUP BY (with the
 *   SQLSTATE 42803 grouping rule), ORDER BY with Postgres NULL ordering, and
 *   `SELECT EXISTS (SELECT 1 FROM <cte> [WHERE ...])`.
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

function sqlError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

function requireLabel<T>(schema: z.ZodType<T>, value: unknown, column: string): void {
  if (!schema.safeParse(value).success) throw sqlError(`simulator: CHECK violation on ${column}`, "23514");
}

/** Postgres default ordering: NULLs sort last for ASC and first for DESC. */
function compareSql(left: unknown, right: unknown, direction: "ASC" | "DESC" = "ASC"): number {
  if (left === right) return 0;
  const leftNull = left === null || left === undefined;
  const rightNull = right === null || right === undefined;
  if (leftNull || rightNull) {
    const nullsLast = leftNull ? 1 : -1;
    return direction === "ASC" ? nullsLast : -nullsLast;
  }
  const ascending =
    typeof left === "number" && typeof right === "number" ? left - right : String(left) < String(right) ? -1 : 1;
  return direction === "ASC" ? ascending : -ascending;
}

const writeStatementPattern =
  /^\s*(INSERT|UPDATE|DELETE|MERGE|TRUNCATE|CREATE|ALTER|DROP|GRANT|REVOKE|COPY|CALL|LOCK|VACUUM)\b|\bFOR\s+(UPDATE|SHARE)\b|\b(nextval|setval|set_config)\s*\(/iu;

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

// ---------------------------------------------------------------------------
// Statement evaluation. Each clause is parsed from the (whitespace-normalized)
// SQL text; anything outside the modeled grammar throws.
// ---------------------------------------------------------------------------

type CellRow = Record<string, unknown>;

interface Relation {
  readonly name: string;
  readonly columns: readonly string[];
  readonly rows: readonly CellRow[];
}

interface StatementParams {
  readonly accountId: string;
  readonly start: number;
  readonly end: number;
  readonly snapshot: number;
  readonly granularity: "day" | "week";
  readonly threshold: number;
}

/** The only day expression the simulator models: the event's UTC calendar day. */
const utcDayExpression = "(occurred_at AT TIME ZONE 'UTC')::date";
/** The only bucket expression the simulator models: the base cell's UTC day, or its ISO-week Monday. */
const bucketExpression =
  "CASE WHEN $5::text = 'week' THEN date_trunc('week', cell_day::timestamp)::date ELSE cell_day END";

const statementPattern =
  /^WITH base AS \( (?<base>.+?) \), released AS \( (?<released>.+?) \), withheld AS \( (?<withheld>.+?) \) (?<outer>SELECT .+)$/u;
const basePattern = /^SELECT (?<select>.+) FROM improvement_events WHERE (?<where>.+) GROUP BY (?<groupBy>.+)$/u;
const derivedPattern = /^SELECT (?<select>.+) FROM (?<source>[a-z_]+) WHERE (?<where>.+)$/u;
const thresholdPattern = /^(?<column>[a-z_]+) (?<op>>=|<=|<>|<|>|=) \$6::integer$/u;
const existsPattern = /^SELECT EXISTS \( SELECT 1 FROM (?<source>[a-z_]+)(?: WHERE (?<where>.+))? \) AS (?<alias>[a-z_]+)$/u;
const outerPattern =
  /^SELECT (?<select>.+?) FROM (?<source>[a-z_]+)(?: WHERE (?<where>.+?))?(?: GROUP BY (?<groupBy>.+?))?(?: ORDER BY (?<orderBy>.+))?$/u;
const columnPattern = /^[a-z_]+$/u;
const dateTextPattern = /^to_char\((?<column>[a-z_]+)::timestamp, 'YYYY-MM-DD'\) AS (?<alias>[a-z_]+)$/u;
const aggregatePattern = /^(?<fn>SUM|MIN|MAX|COUNT)\((?<distinct>DISTINCT )?(?<column>[a-z_]+)\)$/u;
const aggregateItemPattern = /^(?<expr>(?:SUM|MIN|MAX|COUNT)\((?:DISTINCT )?[a-z_]+\))::text AS (?<alias>[a-z_]+)$/u;
const orderItemPattern = /^(?<expr>.+) (?<direction>ASC|DESC)$/u;
const notNullPattern = /^(?<column>[a-z_]+) IS NOT NULL$/u;
const literalOrRegexPattern = /^\((?<column>[a-z_]+) = '(?<literal>[^']*)' OR (?<regexColumn>[a-z_]+) ~ '(?<pattern>[^']+)'\)$/u;
const registeredConfigPattern =
  /^EXISTS \( SELECT 1 FROM improvement_workflow_configs cfg WHERE cfg\.account_id = \$1 AND cfg\.config_version = (?<ref>[a-z_]+)\.configuration_version \)$/u;

function unsupported(kind: string, text: string): Error {
  return new Error(`simulator: unsupported ${kind}: ${text}`);
}

/** Splits on a separator outside parentheses and single-quoted literals. */
function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      current += char;
      if (char === "'") quoted = false;
      continue;
    }
    if (char === "'") {
      quoted = true;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth < 0) throw sqlError("simulator: syntax error at or near \")\"", "42601");
    } else if (depth === 0 && text.startsWith(separator, index)) {
      parts.push(current.trim());
      current = "";
      index += separator.length - 1;
      continue;
    }
    current += char;
  }
  if (quoted || depth !== 0) throw sqlError("simulator: unterminated SQL", "42601");
  parts.push(current.trim());
  return parts;
}

function requireColumn(relation: Relation, column: string): void {
  if (!relation.columns.includes(column)) {
    throw sqlError(`simulator: column "${column}" does not exist in ${relation.name}`, "42703");
  }
}

function requireUniqueColumns(name: string, columns: readonly string[]): void {
  if (new Set(columns).size !== columns.length) throw sqlError(`simulator: duplicate column in ${name}`, "42701");
}

function bindParams(values: readonly unknown[]): StatementParams {
  if (values.length !== 6) {
    throw sqlError(`simulator: bind message supplies ${values.length} parameters, but statement requires 6`, "08P01");
  }
  const [accountId, startInclusive, endExclusive, snapshotAt, granularity, minimum] = values;
  if (typeof accountId !== "string") throw new Error("simulator: $1 must be an account id");
  if (granularity !== "day" && granularity !== "week") throw new Error("simulator: $5 must be a granularity");
  const threshold = Number(minimum);
  if (!Number.isInteger(threshold)) throw sqlError("simulator: invalid input syntax for type integer", "22P02");
  return {
    accountId,
    start: instantMicros(startInclusive),
    end: instantMicros(endExclusive),
    snapshot: instantMicros(snapshotAt),
    granularity,
    threshold
  };
}

/** `base`: one row per (UTC day, selected labels) over the account's unexpired events in the window. */
function evaluateBase(body: string, params: StatementParams, transaction: TransactionState): Relation {
  const match = basePattern.exec(body);
  if (!match?.groups) throw unsupported("base CTE", body);
  if (match.groups.where !== eventWindowSql) throw unsupported("base filter", match.groups.where);

  type BaseItem = "day" | "sum" | "contributors" | { label: string };
  const items: BaseItem[] = [];
  const columns: string[] = [];
  for (const item of splitTopLevel(match.groups.select, ", ")) {
    if (item === `${utcDayExpression} AS cell_day`) {
      items.push("day");
      columns.push("cell_day");
    } else if (item === "SUM(event_count) AS cell_event_count") {
      items.push("sum");
      columns.push("cell_event_count");
    } else if (item === "COUNT(DISTINCT contributor_hash) AS cell_contributor_count") {
      items.push("contributors");
      columns.push("cell_contributor_count");
    } else if (columnPattern.test(item)) {
      if (!groupableColumns.has(item)) throw new Error(`simulator: column ${item} may not be grouped or selected`);
      items.push({ label: item });
      columns.push(item);
    } else {
      throw unsupported("base select item", item);
    }
  }
  requireUniqueColumns("base", columns);

  const labels = items.flatMap((item) => (typeof item === "object" ? [item.label] : []));
  const selectsDay = items.includes("day");
  const expectedGroups = [...(selectsDay ? [utcDayExpression] : []), ...labels];
  const groups = splitTopLevel(match.groups.groupBy, ", ");
  for (const selected of expectedGroups) {
    if (!groups.includes(selected)) {
      throw sqlError(`simulator: ${selected} must appear in the GROUP BY clause or be used in an aggregate`, "42803");
    }
  }
  if (groups.length !== expectedGroups.length || groups.some((group) => !expectedGroups.includes(group))) {
    throw unsupported("base GROUP BY (it must list exactly the selected non-aggregate columns)", match.groups.groupBy);
  }

  const cells = new Map<string, { day: string; labels: CellRow; events: number; contributors: Set<string> }>();
  for (const event of transaction.events) {
    const occurred = instantMicros(event.occurred_at);
    if (
      event.account_id !== params.accountId ||
      occurred < params.start ||
      occurred >= params.end ||
      !(instantMicros(event.expires_at) > params.snapshot)
    ) {
      continue;
    }
    const day = utcDateOf(occurred);
    const labelValues: CellRow = Object.fromEntries(
      labels.map((column) => [column, event[column as keyof SyntheticImprovementEventRow]])
    );
    // GROUP BY treats NULLs as equal; JSON keeps null distinct from every enum string.
    const key = JSON.stringify([selectsDay ? day : null, ...labels.map((column) => labelValues[column])]);
    let cell = cells.get(key);
    if (!cell) {
      cell = { day, labels: labelValues, events: 0, contributors: new Set() };
      cells.set(key, cell);
    }
    cell.events += event.event_count;
    cell.contributors.add(event.contributor_hash);
  }

  const rows = [...cells.values()].map((cell) => {
    const row: CellRow = {};
    for (const item of items) {
      if (item === "day") row.cell_day = cell.day;
      else if (item === "sum") row.cell_event_count = cell.events;
      else if (item === "contributors") row.cell_contributor_count = cell.contributors.size;
      else row[item.label] = cell.labels[item.label];
    }
    return row;
  });
  return { name: "base", columns, rows };
}

function compareThreshold(value: number, op: string, threshold: number): boolean {
  switch (op) {
    case ">=":
      return value >= threshold;
    case "<=":
      return value <= threshold;
    case "<>":
      return value !== threshold;
    case "<":
      return value < threshold;
    case ">":
      return value > threshold;
    default:
      return value === threshold;
  }
}

/** `released` / `withheld`: base rows filtered by a comparison with $6, projected (with the bucket expression). */
function evaluateDerived(
  name: string,
  body: string,
  relations: ReadonlyMap<string, Relation>,
  params: StatementParams
): Relation {
  const match = derivedPattern.exec(body);
  if (!match?.groups) throw unsupported(`${name} CTE`, body);
  const source = relations.get(match.groups.source);
  if (!source) throw sqlError(`simulator: relation "${match.groups.source}" does not exist`, "42P01");
  const threshold = thresholdPattern.exec(match.groups.where);
  if (!threshold?.groups) throw unsupported(`${name} filter`, match.groups.where);
  requireColumn(source, threshold.groups.column);

  type DerivedItem = { kind: "bucket" } | { kind: "column"; column: string };
  const items: DerivedItem[] = [];
  const columns: string[] = [];
  for (const item of splitTopLevel(match.groups.select, ", ")) {
    if (item === `${bucketExpression} AS bucket_start`) {
      requireColumn(source, "cell_day");
      items.push({ kind: "bucket" });
      columns.push("bucket_start");
    } else if (columnPattern.test(item)) {
      requireColumn(source, item);
      items.push({ kind: "column", column: item });
      columns.push(item);
    } else {
      throw unsupported(`${name} select item`, item);
    }
  }
  requireUniqueColumns(name, columns);

  const rows = source.rows
    .filter((row) => compareThreshold(Number(row[threshold.groups!.column]), threshold.groups!.op, params.threshold))
    .map((row) => {
      const projected: CellRow = {};
      for (const item of items) {
        if (item.kind === "bucket") {
          const day = String(row.cell_day);
          projected.bucket_start = params.granularity === "week" ? isoWeekMondayOf(instantMicros(`${day}T00:00:00Z`)) : day;
        } else {
          projected[item.column] = row[item.column];
        }
      }
      return projected;
    });
  return { name, columns, rows };
}

type RowPredicate = (row: CellRow) => boolean;

function parseWhere(where: string | undefined, source: Relation, configs: readonly SyntheticWorkflowConfigRow[], accountId: string): RowPredicate[] {
  if (where === undefined) return [];
  return splitTopLevel(where, " AND ").map((conjunct): RowPredicate => {
    const notNull = notNullPattern.exec(conjunct);
    if (notNull?.groups) {
      const column = notNull.groups.column;
      requireColumn(source, column);
      return (row) => row[column] !== null && row[column] !== undefined;
    }
    const literalOrRegex = literalOrRegexPattern.exec(conjunct);
    if (literalOrRegex?.groups && literalOrRegex.groups.column === literalOrRegex.groups.regexColumn) {
      const { column, literal } = literalOrRegex.groups;
      requireColumn(source, column);
      // The SQL pattern is a POSIX ERE that is also a valid JavaScript RegExp.
      const pattern = new RegExp(literalOrRegex.groups.pattern, "u");
      return (row) => typeof row[column] === "string" && (row[column] === literal || pattern.test(row[column] as string));
    }
    const registered = registeredConfigPattern.exec(conjunct);
    if (registered?.groups) {
      if (registered.groups.ref !== source.name) {
        throw sqlError(`simulator: missing FROM-clause entry for table "${registered.groups.ref}"`, "42P01");
      }
      requireColumn(source, "configuration_version");
      return (row) =>
        configs.some((cfg) => cfg.account_id === accountId && cfg.config_version === row.configuration_version);
    }
    throw unsupported("filter", conjunct);
  });
}

type OuterItem =
  | { kind: "column"; column: string; alias: string }
  | { kind: "dateText"; column: string; alias: string }
  | { kind: "aggregate"; expr: string; alias: string };

function parseAggregate(expr: string, source: Relation): { fn: string; distinct: boolean; column: string } {
  const match = aggregatePattern.exec(expr);
  if (!match?.groups) throw unsupported("aggregate", expr);
  requireColumn(source, match.groups.column);
  return { fn: match.groups.fn, distinct: match.groups.distinct !== undefined, column: match.groups.column };
}

function evaluateAggregate(expr: string, source: Relation, rows: readonly CellRow[]): number | string | null {
  const { fn, distinct, column } = parseAggregate(expr, source);
  const present = rows.map((row) => row[column]).filter((value) => value !== null && value !== undefined);
  const values = distinct ? [...new Set(present)] : present;
  if (fn === "COUNT") return values.length;
  if (values.length === 0) return null;
  if (fn === "SUM") return values.reduce<number>((total, value) => total + Number(value), 0);
  const sorted = [...values].sort((left, right) => compareSql(left, right));
  return (fn === "MIN" ? sorted[0] : sorted.at(-1)) as number | string;
}

function asText(value: unknown): unknown {
  return value === null || value === undefined ? null : String(value);
}

function evaluateOuter(outer: string, relations: ReadonlyMap<string, Relation>, transaction: TransactionState, params: StatementParams): CellRow[] {
  const exists = existsPattern.exec(outer);
  if (exists?.groups) {
    const source = relations.get(exists.groups.source);
    if (!source) throw sqlError(`simulator: relation "${exists.groups.source}" does not exist`, "42P01");
    const predicates = parseWhere(exists.groups.where, source, transaction.configs, params.accountId);
    return [{ [exists.groups.alias]: source.rows.some((row) => predicates.every((predicate) => predicate(row))) }];
  }

  const match = outerPattern.exec(outer);
  if (!match?.groups) throw unsupported("outer query", outer);
  const source = relations.get(match.groups.source);
  if (!source) throw unsupported("outer source (only the digest CTEs are modeled)", match.groups.source);
  const predicates = parseWhere(match.groups.where, source, transaction.configs, params.accountId);

  const items: OuterItem[] = splitTopLevel(match.groups.select, ", ").map((item): OuterItem => {
    if (columnPattern.test(item)) {
      requireColumn(source, item);
      return { kind: "column", column: item, alias: item };
    }
    const dateText = dateTextPattern.exec(item);
    if (dateText?.groups) {
      requireColumn(source, dateText.groups.column);
      return { kind: "dateText", column: dateText.groups.column, alias: dateText.groups.alias };
    }
    const aggregate = aggregateItemPattern.exec(item);
    if (aggregate?.groups) {
      parseAggregate(aggregate.groups.expr, source);
      return { kind: "aggregate", expr: aggregate.groups.expr, alias: aggregate.groups.alias };
    }
    throw unsupported("select item", item);
  });
  requireUniqueColumns("result", items.map((item) => item.alias));

  const groupColumns = match.groups.groupBy === undefined ? [] : splitTopLevel(match.groups.groupBy, ", ");
  for (const column of groupColumns) {
    if (!columnPattern.test(column)) throw unsupported("GROUP BY item", column);
    requireColumn(source, column);
  }
  const hasAggregate = items.some((item) => item.kind === "aggregate");
  const grouped = groupColumns.length > 0 || hasAggregate;
  for (const item of items) {
    if (item.kind !== "aggregate" && grouped && !groupColumns.includes(item.column)) {
      throw sqlError(`simulator: column "${item.column}" must appear in the GROUP BY clause or be used in an aggregate`, "42803");
    }
  }

  const filtered = source.rows.filter((row) => predicates.every((predicate) => predicate(row)));
  // Each group is (representative row, member rows); without grouping, every row is its own group.
  let groups: Array<{ first: CellRow; rows: CellRow[] }>;
  if (!grouped) {
    groups = filtered.map((row) => ({ first: row, rows: [row] }));
  } else if (groupColumns.length === 0) {
    groups = [{ first: {}, rows: filtered }];
  } else {
    const byKey = new Map<string, { first: CellRow; rows: CellRow[] }>();
    for (const row of filtered) {
      const key = JSON.stringify(groupColumns.map((column) => row[column] ?? null));
      const group = byKey.get(key) ?? { first: row, rows: [] };
      group.rows.push(row);
      byKey.set(key, group);
    }
    groups = [...byKey.values()];
  }

  const orderBy = match.groups.orderBy === undefined ? [] : splitTopLevel(match.groups.orderBy, ", ");
  const sortKeys = orderBy.map((entry) => {
    const order = orderItemPattern.exec(entry);
    if (!order?.groups) throw unsupported("ORDER BY item", entry);
    const { expr } = order.groups;
    const direction = order.groups.direction as "ASC" | "DESC";
    if (columnPattern.test(expr)) {
      requireColumn(source, expr);
      if (grouped && !groupColumns.includes(expr)) {
        throw sqlError(`simulator: column "${expr}" must appear in the GROUP BY clause or be used in an aggregate`, "42803");
      }
      return { direction, value: (group: { first: CellRow }) => group.first[expr] ?? null };
    }
    if (!grouped) throw unsupported("aggregate ORDER BY without grouping", entry);
    parseAggregate(expr, source);
    return { direction, value: (group: { rows: CellRow[] }) => evaluateAggregate(expr, source, group.rows) };
  });
  const ordered = [...groups].sort((left, right) => {
    for (const key of sortKeys) {
      const order = compareSql(key.value(left), key.value(right), key.direction);
      if (order !== 0) return order;
    }
    return 0;
  });

  return ordered.map((group) => {
    const row: CellRow = {};
    for (const item of items) {
      if (item.kind === "column") row[item.alias] = group.first[item.column] ?? null;
      else if (item.kind === "dateText") row[item.alias] = asText(group.first[item.column]);
      else row[item.alias] = asText(evaluateAggregate(item.expr, source, group.rows));
    }
    return row;
  });
}

function evaluateCellStatement(
  text: string,
  values: readonly unknown[],
  transaction: TransactionState
): Record<string, unknown>[] {
  const match = statementPattern.exec(normalize(text));
  if (!match?.groups) throw new Error(`simulator: unsupported statement: ${text}`);
  const params = bindParams(values);
  const relations = new Map<string, Relation>();
  relations.set("base", evaluateBase(match.groups.base, params, transaction));
  relations.set("released", evaluateDerived("released", match.groups.released, relations, params));
  relations.set("withheld", evaluateDerived("withheld", match.groups.withheld, relations, params));
  return evaluateOuter(match.groups.outer, relations, transaction, params);
}
