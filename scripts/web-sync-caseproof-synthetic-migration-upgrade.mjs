import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SYNTHETIC_MIGRATION_REHEARSAL_CONTAINER =
  "ccm-caseproof-synthetic-staging-postgres";
export const SYNTHETIC_MIGRATION_REHEARSAL_DATABASE =
  "caseproof_synthetic_upgrade_rehearsal";
export const SYNTHETIC_MIGRATION_REHEARSAL_USER = "caseproof_synthetic_staging";
export const CASEPROOF_MIGRATION_START = 18;

const COMPOSE_PROJECT = "ccm-caseproof-synthetic-staging";
const COMPOSE_SERVICE = "caseproof-synthetic-staging-postgres";
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const COMPOSE_FILE = resolve(REPO_ROOT, "docker-compose.web-sync.synthetic-staging.yml");
const MIGRATIONS_DIR = resolve(REPO_ROOT, "sync-backend/src/db/migrations");
const MIGRATION_FILE_PATTERN = /^(\d{3})_[a-z0-9_]+\.sql$/u;
const REQUIRED_CASEPROOF_MIGRATION_NUMBERS = Object.freeze([
  18, 19, 20, 22, 23, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34, 36, 37, 38
]);
const REQUIRED_SERVICES = Object.freeze([
  "caseproof-synthetic-staging-ai-proxy",
  "caseproof-synthetic-staging-backend",
  "caseproof-synthetic-staging-postgres",
  "caseproof-synthetic-staging-web"
]);
const EXPECTED_VOLUME =
  "ccm-caseproof-synthetic-staging_ccm-caseproof-synthetic-staging-postgres-data";
const EXPECTED_POSTGRES_IMAGE =
  "postgres:16-alpine@sha256:57c72fd2a128e416c7fcc499958864df5301e940bca0a56f58fddf30ffc07777";
export const EXPECTED_SCHEMA_FINGERPRINTS = Object.freeze({
  columns: "16c98747b57a45161fe91068051aa53613db9e9db4dfd95b19ea70e0e920f2ea",
  constraints: "c9bdcdf7c473e7855c06cbff0db695c489af36988545e7a0032c712ebc8cd425",
  indexes: "47a501b8cc54903204d2504e44368c6f18de8e48205a3b2e020b252481697524",
  altered: "2e62a063910cb8b09d1ef834e84ce90c9c17063dc427021940f275ca1c12d994",
  owners: "132898209b980823165b1af29206936d69990ead547164cea72ae6af4b6e2c58"
});
const REQUIRED_TABLE_PARTS = Object.freeze([
  Object.freeze(["account", "memberships"]),
  Object.freeze(["accounts"]),
  Object.freeze(["external", "exchange", "drafts"]),
  Object.freeze(["lab", "directory", "entries"]),
  Object.freeze(["synthetic", "trial", "case", "summaries"]),
  Object.freeze(["synthetic", "trial", "evaluation", "receipts"]),
  Object.freeze(["synthetic", "trial", "observations"]),
  Object.freeze(["synthetic", "trial", "follow", "up", "retests"]),
  Object.freeze(["synthetic", "trial", "invitations"]),
  Object.freeze(["synthetic", "trial", "missing", "information", "resolutions"]),
  Object.freeze(["synthetic", "trial", "production", "hold", "choices"]),
  Object.freeze(["synthetic", "trial", "handoff", "rehearsals"]),
  Object.freeze(["synthetic", "trial", "handoff", "rehearsal", "events"]),
  Object.freeze(["synthetic", "trial", "onboarding", "progress"]),
  Object.freeze(["synthetic", "trial", "report", "back"]),
  Object.freeze(["synthetic", "trial", "review", "progress"]),
  Object.freeze(["synthetic", "vision", "asset", "acceptances"]),
  Object.freeze(["synthetic", "vision", "facilitated", "observations"])
]);
const FIXED_CHECKS = Object.freeze([
  "pre_caseproof_baseline",
  "caseproof_upgrade",
  "handoff_rehearsal_schema_catalog",
  "idempotent_replay",
  "failed_migration_rollback",
  "rehearsal_cleanup"
]);
const FORBIDDEN_HANDOFF_COLUMN_PATTERN =
  /(?:^|_)(?:recipient|delivery|approval|approved|payload|message|note|notes|free_text)(?:_|$)/u;
const MAX_CAPTURE_BYTES = 64 * 1024;
const COMMAND_TIMEOUT_MS = 120_000;
const POSTGRES_IDENTIFIER_MAX_BYTES = 63;
const SAFE_FAILURE_CODES = new Set([
  "synthetic_migration_command_failed",
  "synthetic_migration_nontransactional_statement_invalid",
  "synthetic_migration_replay_unsupported",
  "synthetic_migration_replay_index_mismatch",
  "synthetic_migration_failure_not_detected",
  "synthetic_migration_unexpected_failure",
  "unsafe_synthetic_migration_services",
  "unsafe_synthetic_migration_container_id",
  "unsafe_synthetic_migration_container",
  "unsafe_synthetic_migration_volume",
  "unsafe_synthetic_migration_image",
  "unsafe_synthetic_migration_database_identity",
  "caseproof_upgrade_table_contract_changed",
  "caseproof_upgrade_schema_contract_incomplete",
  "pre_caseproof_baseline_contaminated",
  "unsafe_schema_contract_value",
  "caseproof_upgrade_schema_mismatch",
  "caseproof_upgrade_not_empty",
  "caseproof_upgrade_column_mismatch",
  "caseproof_upgrade_constraint_mismatch",
  "caseproof_upgrade_index_mismatch",
  "caseproof_upgrade_altered_column_mismatch",
  "caseproof_upgrade_catalog_fingerprint_mismatch",
  "caseproof_active_membership_migration_adoption_mismatch",
  "caseproof_active_membership_scope_mismatch",
  "caseproof_invitation_race_mismatch",
  "caseproof_evaluation_receipt_schema_contract_changed",
  "caseproof_observation_schema_contract_changed",
  "caseproof_follow_up_retest_schema_contract_changed",
  "caseproof_synthetic_vision_asset_acceptance_schema_contract_changed",
  "caseproof_synthetic_vision_observation_schema_contract_changed",
  "caseproof_handoff_rehearsal_schema_contract_changed",
  "failed_migration_left_partial_schema"
]);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function migrationNumber(fileName) {
  const match = MIGRATION_FILE_PATTERN.exec(fileName);
  return match ? Number(match[1]) : null;
}

export function validateSyntheticMigrationUpgradeEnv(inputEnv = process.env) {
  const failures = [];
  if (trim(inputEnv.CASEPROOF_SYNTHETIC_STAGING_LABEL) !== COMPOSE_PROJECT) {
    failures.push("synthetic_staging_label");
  }
  if (trim(inputEnv.NODE_ENV).toLowerCase() === "production") {
    failures.push("production_environment");
  }
  const projectOverride = trim(inputEnv.COMPOSE_PROJECT_NAME);
  if (projectOverride && projectOverride !== COMPOSE_PROJECT) {
    failures.push("compose_project");
  }
  return Object.freeze({ ok: failures.length === 0, failures: Object.freeze(failures) });
}

export function classifySyntheticMigrationFiles(fileNames) {
  const sqlFiles = [...fileNames].filter((fileName) => fileName.endsWith(".sql"));
  const invalid = sqlFiles.filter((fileName) => !MIGRATION_FILE_PATTERN.test(fileName)).sort();
  const migrations = sqlFiles.filter((fileName) => MIGRATION_FILE_PATTERN.test(fileName)).sort();
  const baseline = migrations.filter((fileName) => migrationNumber(fileName) < CASEPROOF_MIGRATION_START);
  const upgrade = migrations.filter((fileName) => migrationNumber(fileName) >= CASEPROOF_MIGRATION_START);
  const upgradeNumbers = new Set(upgrade.map(migrationNumber));
  const missing = REQUIRED_CASEPROOF_MIGRATION_NUMBERS.filter(
    (number) => !upgradeNumbers.has(number)
  );
  return Object.freeze({
    ok: baseline.length > 0 && upgrade.length > 0 && missing.length === 0 && invalid.length === 0,
    baseline: Object.freeze(baseline),
    upgrade: Object.freeze(upgrade),
    all: Object.freeze(migrations),
    missing: Object.freeze(missing),
    invalid: Object.freeze(invalid)
  });
}

export function buildSyntheticMigrationUpgradePlan(fileNames) {
  const migrations = classifySyntheticMigrationFiles(fileNames);
  return Object.freeze({
    ok: migrations.ok,
    migrationCounts: Object.freeze({
      baseline: migrations.baseline.length,
      upgrade: migrations.upgrade.length,
      total: migrations.all.length
    }),
    checks: FIXED_CHECKS,
    migrations
  });
}

async function listMigrationFiles() {
  return (await readdir(MIGRATIONS_DIR)).filter((entry) => entry.endsWith(".sql"));
}

function composeArgs(args) {
  return ["compose", "--project-name", COMPOSE_PROJECT, "--file", COMPOSE_FILE, ...args];
}

function psqlArgs(containerId, database = "postgres") {
  return [
    "exec",
    "-i",
    containerId,
    "psql",
    "--username",
    SYNTHETIC_MIGRATION_REHEARSAL_USER,
    "--dbname",
    database,
    "--no-psqlrc",
    "--set",
    "ON_ERROR_STOP=1",
    "--tuples-only",
    "--no-align",
    "--quiet"
  ];
}

export function runDockerCommand(args, input = "", timeoutMs = COMMAND_TIMEOUT_MS) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("docker", args, {
      cwd: REPO_ROOT,
      shell: false,
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      child.kill();
      if (!settled) {
        settled = true;
        reject(new Error("docker_command_timeout"));
      }
    }, timeoutMs);

    const capture = (current, chunk) => `${current}${chunk.toString("utf8")}`.slice(-MAX_CAPTURE_BYTES);
    child.stdout.on("data", (chunk) => {
      stdout = capture(stdout, chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr = capture(stderr, chunk);
    });
    child.once("error", () => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(new Error("docker_command_failed"));
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolvePromise({ code: code ?? 1, stdout, stderr });
      }
    });
    child.stdin.end(input);
  });
}

async function requireSuccessful(executor, args, input = "") {
  const result = await executor(args, input);
  if (result.code !== 0) throw new Error("synthetic_migration_command_failed");
  return result.stdout.trim();
}

async function requireExpectedFailure(executor, args, input, expectedMarker) {
  const result = await executor(args, input);
  if (result.code === 0) throw new Error("synthetic_migration_failure_not_detected");
  if (!result.stderr.includes(expectedMarker)) {
    throw new Error("synthetic_migration_unexpected_failure");
  }
}

async function assertContainerIdentity(executor) {
  const services = (
    await requireSuccessful(executor, composeArgs(["ps", "--status", "running", "--services"]))
  ).split(/\r?\n/u).filter(Boolean).sort();
  if (services.join("|") !== [...REQUIRED_SERVICES].sort().join("|")) {
    throw new Error("unsafe_synthetic_migration_services");
  }

  const containerId = await requireSuccessful(
    executor,
    composeArgs(["ps", "-q", COMPOSE_SERVICE])
  );
  if (!/^[a-f0-9]{12,64}$/u.test(containerId)) {
    throw new Error("unsafe_synthetic_migration_container_id");
  }

  const format = [
    "{{ index .Config.Labels \"com.docker.compose.project\" }}",
    "{{ index .Config.Labels \"com.docker.compose.service\" }}"
  ].join("|");
  const identity = await requireSuccessful(executor, [
    "inspect",
    "--format",
    format,
    containerId
  ]);
  if (identity !== `${COMPOSE_PROJECT}|${COMPOSE_SERVICE}`) {
    throw new Error("unsafe_synthetic_migration_container");
  }

  const volume = await requireSuccessful(executor, [
    "inspect",
    "--format",
    '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}',
    containerId
  ]);
  if (volume !== EXPECTED_VOLUME) throw new Error("unsafe_synthetic_migration_volume");

  const image = await requireSuccessful(executor, [
    "inspect",
    "--format",
    "{{.Config.Image}}",
    containerId
  ]);
  if (image !== EXPECTED_POSTGRES_IMAGE) throw new Error("unsafe_synthetic_migration_image");

  const databaseIdentity = await executeSql(
    executor,
    containerId,
    "caseproof_synthetic_staging",
    "SELECT current_database() || '|' || current_user;"
  );
  if (databaseIdentity !== "caseproof_synthetic_staging|caseproof_synthetic_staging") {
    throw new Error("unsafe_synthetic_migration_database_identity");
  }
  return containerId;
}

async function executeSql(executor, containerId, database, sql) {
  return requireSuccessful(executor, psqlArgs(containerId, database), sql);
}

export function transactionalMigrationSql(sql) {
  return `BEGIN;\n${sql.trim()}\nCOMMIT;\n`;
}

// Keep this parser in parity with migrate.ts; the focused fixture tests run both.
// Count top-level statements, not semicolons inside PostgreSQL literals/comments.
// Fail closed on incomplete tokens and ambiguous legacy backslash strings.
function hasSingleStatement(sql) {
  let statements = 0;
  let hasContent = false;
  const identifier = /[\p{L}\p{N}_$]/u;
  for (let i = 0; i < sql.length;) {
    if (/\s/u.test(sql[i])) { i++; continue; }
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i + 2);
      i = end < 0 ? sql.length : end + 1;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql.startsWith("/*", i)) { depth++; i += 2; }
        else if (sql.startsWith("*/", i)) { depth--; i += 2; }
        else i++;
      }
      if (depth > 0) return false;
      continue;
    }
    if (sql[i] === ";") {
      if (hasContent) statements++;
      hasContent = false;
      i++;
      continue;
    }
    hasContent = true;
    const escapedString = /[eE]/u.test(sql[i]) && sql[i + 1] === "'" &&
      (i === 0 || !identifier.test(sql[i - 1]));
    if (escapedString) i++;
    if (sql[i] === "'" || sql[i] === '"') {
      const quote = sql[i++];
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "\\" && quote === "'") {
          if (!escapedString) return false;
          i += 2;
        } else if (sql[i] === quote) {
          i++;
          if (sql[i] === quote) i++;
          else { closed = true; break; }
        } else i++;
      }
      if (!closed) return false;
      continue;
    }
    if (sql[i] === "$" && (i === 0 || !identifier.test(sql[i - 1]))) {
      const delimiter = /^(?:\$\$|\$[\p{L}_][\p{L}\p{N}_]*\$)/u.exec(sql.slice(i))?.[0];
      if (delimiter) {
        const end = sql.indexOf(delimiter, i + delimiter.length);
        if (end < 0) return false;
        i = end + delimiter.length;
        continue;
      }
    }
    i++;
  }
  return statements + Number(hasContent) === 1;
}

const concurrentIndexReplayChecks = {
  "040_cdl_case_sync_feed_index.sql": {
    statement: "CREATE INDEX CONCURRENTLY cdl_cases_sync_feed_idx ON cdl_cases ((COALESCE(sync_xid, '0'::xid8)), stable_id);",
    table: "cdl_cases",
    index: "cdl_cases_sync_feed_idx",
    definition: "CREATE INDEX cdl_cases_sync_feed_idx ON public.cdl_cases USING btree (COALESCE(sync_xid, ''0''::xid8), stable_id)",
    alias: "sync_feed_index_verified"
  },
  "045_audit_events_action_timestamp_index.sql": {
    statement: "CREATE INDEX CONCURRENTLY IF NOT EXISTS audit_events_action_timestamp_id_idx ON audit_events (action, timestamp DESC, id DESC);",
    table: "audit_events",
    index: "audit_events_action_timestamp_id_idx",
    definition: 'CREATE INDEX audit_events_action_timestamp_id_idx ON public.audit_events USING btree (action, "timestamp" DESC, id DESC)',
    alias: "audit_paging_index_verified"
  },
  "046_cdl_cases_archived_page_index.sql": {
    statement: "CREATE INDEX CONCURRENTLY IF NOT EXISTS cdl_cases_archived_page_idx ON cdl_cases (deleted_at DESC, stable_id DESC) WHERE deleted_at IS NOT NULL;",
    table: "cdl_cases",
    index: "cdl_cases_archived_page_idx",
    definition: "CREATE INDEX cdl_cases_archived_page_idx ON public.cdl_cases USING btree (deleted_at DESC, stable_id DESC) WHERE (deleted_at IS NOT NULL)",
    alias: "archived_page_index_verified"
  },
  "047_cdl_cases_active_page_index.sql": {
    statement: "CREATE INDEX CONCURRENTLY IF NOT EXISTS cdl_cases_active_page_idx ON cdl_cases ((COALESCE(sync_xid, '0'::xid8)) DESC, stable_id DESC) WHERE deleted_at IS NULL;",
    table: "cdl_cases",
    index: "cdl_cases_active_page_idx",
    definition: "CREATE INDEX cdl_cases_active_page_idx ON public.cdl_cases USING btree (COALESCE(sync_xid, ''0''::xid8) DESC, stable_id DESC) WHERE (deleted_at IS NULL)",
    alias: "active_page_index_verified"
  }
};

function concurrentIndexReplaySql(fileName, sql) {
  const check = concurrentIndexReplayChecks[fileName];
  // A named index must be valid and match the original definition before replay can skip it.
  if (!check || sql.split("\n").slice(1).join("\n").trim() !== check.statement) {
    throw new Error(`synthetic_migration_replay_unsupported:${fileName}`);
  }
  return `SELECT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index
    WHERE indexrelid = to_regclass('public.${check.index}')
      AND indrelid = to_regclass('public.${check.table}')
      AND indisvalid AND indisready
      AND pg_catalog.pg_get_indexdef(indexrelid) = '${check.definition}'
  ) AS ${check.alias};`;
}

export async function executeMigrationFiles(executor, containerId, database, fileNames, options = {}) {
  const readMigrationFile = options.readMigrationFile ??
    ((fileName) => readFile(resolve(MIGRATIONS_DIR, fileName), "utf8"));
  for (const fileName of fileNames) {
    if (!MIGRATION_FILE_PATTERN.test(fileName)) throw new Error("migration_plan_invalid");
    const sql = (await readMigrationFile(fileName)).replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
    const noTransaction = sql.split("\n", 1)[0] === "-- ccm:no-transaction";
    if (noTransaction && !hasSingleStatement(sql)) {
      throw new Error(`synthetic_migration_nontransactional_statement_invalid:${fileName}`);
    }
    if (options.replay && noTransaction) {
      const verified = await executeSql(executor, containerId, database, concurrentIndexReplaySql(fileName, sql));
      if (verified !== "t") throw new Error(`synthetic_migration_replay_index_mismatch:${fileName}`);
    } else {
      // Transactional migrations, including the replay-safe 048 trigger, 049 clinic settings, 050 audit CHECK and 051 doctor-contact authority, run again during replay.
      await executeSql(executor, containerId, database, noTransaction ? sql : transactionalMigrationSql(sql));
    }
  }
}

async function assertActiveMembershipMigrationAdoption(
  executor,
  containerId,
  migrationFile
) {
  const accountId = "00000000-0000-4000-8000-000000000e01";
  const migrationSql = await readFile(resolve(MIGRATIONS_DIR, migrationFile), "utf8");
  await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `INSERT INTO caseproof_accounts (
       id, kind, display_name, environment, synthetic, status, created_at, updated_at
     ) VALUES (
       '${accountId}', 'demo', 'Membership migration adoption', 'test', TRUE,
       'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
     );
     INSERT INTO caseproof_account_memberships (
       id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at
     ) VALUES
       ('00000000-0000-4000-8000-000000000e11', '${accountId}', 'demo', TRUE, 'membership-migration-adoption', 'owner', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
       ('00000000-0000-4000-8000-000000000e12', '${accountId}', 'demo', TRUE, 'membership-migration-adoption', 'viewer', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);`
  );
  await requireExpectedFailure(
    executor,
    psqlArgs(containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE),
    transactionalMigrationSql(migrationSql),
    "CaseProof active membership scope is ambiguous"
  );
  const failedState = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `SELECT
       CASE WHEN to_regclass('public.caseproof_account_memberships_account_user_active_idx') IS NULL THEN 'absent' ELSE 'present' END || '|' ||
       count(*)::text
     FROM caseproof_account_memberships
     WHERE account_id = '${accountId}'
       AND user_id = 'membership-migration-adoption'
       AND status = 'active'
       AND deleted_at IS NULL;`
  );
  if (failedState !== "absent|2") {
    throw new Error("caseproof_active_membership_migration_adoption_mismatch");
  }

  await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "UPDATE caseproof_account_memberships SET status = 'revoked', updated_at = CURRENT_TIMESTAMP WHERE id = '00000000-0000-4000-8000-000000000e12';"
  );
  await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    transactionalMigrationSql(migrationSql)
  );
  const adoptedState = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `SELECT
       CASE WHEN to_regclass('public.caseproof_account_memberships_account_user_active_idx') IS NULL THEN 'absent' ELSE 'present' END || '|' ||
       count(*)::text
     FROM caseproof_account_memberships
     WHERE account_id = '${accountId}'
       AND user_id = 'membership-migration-adoption'
       AND status = 'active'
       AND deleted_at IS NULL;`
  );
  if (adoptedState !== "present|1") {
    throw new Error("caseproof_active_membership_migration_adoption_mismatch");
  }
  await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `DELETE FROM caseproof_account_memberships WHERE account_id = '${accountId}';
     DELETE FROM caseproof_accounts WHERE id = '${accountId}';`
  );
}

// Blank out `--` and nested `/* */` comments before contract scanning so prose
// such as "CHECK constraint from 035" cannot become a schema object name.
// Top-level string literals, quoted identifiers, and non-DO dollar-quoted bodies
// are copied verbatim (same lexing rules as hasSingleStatement). The body of a
// `DO [LANGUAGE x] $tag$ ... $tag$` block is executable PL/pgSQL, so it is lexed
// again as code: its comments are blanked AND its string/dollar-quoted literal
// contents are blanked (delimiters kept), while the PL/pgSQL statements that
// could carry real DDL stay scannable. Newlines are preserved so the line-based
// column parser keeps its structure. Fail closed on unterminated
// comments/literals instead of guessing.
const SQL_IDENTIFIER_CHAR = /[\p{L}\p{N}_$]/u;
const DOLLAR_QUOTE_DELIMITER = /^(?:\$\$|\$[\p{L}_][\p{L}\p{N}_]*\$)/u;
// `out` is already comment-blanked, so only whitespace can sit between DO,
// an optional LANGUAGE clause, and the opening dollar quote.
const DO_BODY_PREFIX =
  /(?:^|[^\p{L}\p{N}_$])DO(?:\s+LANGUAGE\s+(?:[\p{L}_][\p{L}\p{N}_$]*|'[^']*'|"[^"]*"))?\s*$/iu;

function blankSqlText(text) {
  return text.replace(/[^\r\n]/gu, " ");
}

function lexSqlForContract(sql, { executableBody }) {
  let out = "";
  for (let i = 0; i < sql.length;) {
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i + 2);
      const stop = end < 0 ? sql.length : end;
      out += blankSqlText(sql.slice(i, stop));
      i = stop;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      const start = i;
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql.startsWith("/*", i)) { depth++; i += 2; }
        else if (sql.startsWith("*/", i)) { depth--; i += 2; }
        else i++;
      }
      if (depth > 0) throw new Error("caseproof_upgrade_sql_unterminated_comment");
      out += blankSqlText(sql.slice(start, i));
      continue;
    }
    const escapedString = /[eE]/u.test(sql[i]) && sql[i + 1] === "'" &&
      (i === 0 || !SQL_IDENTIFIER_CHAR.test(sql[i - 1]));
    const quoteAt = escapedString ? i + 1 : i;
    if (sql[quoteAt] === "'" || sql[quoteAt] === '"') {
      const start = i;
      const quote = sql[quoteAt];
      let j = quoteAt + 1;
      let closed = false;
      while (j < sql.length) {
        if (sql[j] === "\\" && quote === "'" && escapedString) j += 2;
        else if (sql[j] === quote) {
          j++;
          if (sql[j] === quote) j++;
          else { closed = true; break; }
        } else j++;
      }
      if (!closed) throw new Error("caseproof_upgrade_sql_unterminated_literal");
      if (executableBody && quote === "'") {
        // String literal text inside a DO body (RAISE messages, catalog names,
        // EXECUTE strings) is data, not DDL the contract may trust.
        out += sql.slice(start, quoteAt + 1) + blankSqlText(sql.slice(quoteAt + 1, j - 1)) + quote;
      } else {
        out += sql.slice(start, j);
      }
      i = j;
      continue;
    }
    if (sql[i] === "$" && (i === 0 || !SQL_IDENTIFIER_CHAR.test(sql[i - 1]))) {
      const delimiter = DOLLAR_QUOTE_DELIMITER.exec(sql.slice(i))?.[0];
      if (delimiter) {
        const bodyStart = i + delimiter.length;
        const end = sql.indexOf(delimiter, bodyStart);
        if (end < 0) throw new Error("caseproof_upgrade_sql_unterminated_literal");
        const body = sql.slice(bodyStart, end);
        let scannedBody;
        if (executableBody) scannedBody = blankSqlText(body); // nested dollar quote = literal
        else if (DO_BODY_PREFIX.test(out)) scannedBody = lexSqlForContract(body, { executableBody: true });
        else scannedBody = body;
        out += delimiter + scannedBody + delimiter;
        i = end + delimiter.length;
        continue;
      }
    }
    out += sql[i];
    i++;
  }
  return out;
}

export function stripSqlComments(sql) {
  return lexSqlForContract(sql, { executableBody: false });
}

export function caseProofSchemaContractFromMigrationSql(sqlSources) {
  const tableNames = new Set();
  const columnKeys = new Set();
  const constraintNames = new Set();
  const indexNames = new Set();
  const alteredColumnKeys = new Set();
  const checkConstraintColumnKeys = new Set();
  const tablePattern = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(caseproof_[a-z0-9_]+)/giu;
  const constraintPattern = /\bCONSTRAINT\s+(?!IF\b)([a-z][a-z0-9_]+)/giu;
  const indexPattern = /CREATE\s+(?:UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\s+([a-z][a-z0-9_]+)/giu;
  const alterColumnPattern = /ALTER\s+TABLE\s+([a-z][a-z0-9_]*)\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+([a-z][a-z0-9_]*)/giu;
  const nonColumnKeywords = new Set(["constraint", "primary", "unique", "check", "foreign"]);
  for (const rawSource of sqlSources) {
    const source = stripSqlComments(rawSource);
    for (const match of source.matchAll(tablePattern)) tableNames.add(match[1].toLowerCase());
    for (const match of source.matchAll(constraintPattern)) constraintNames.add(match[1].toLowerCase());
    for (const match of source.matchAll(indexPattern)) indexNames.add(match[1].toLowerCase());
    for (const match of source.matchAll(alterColumnPattern)) {
      const columnKey = `${match[1].toLowerCase()}.${match[2].toLowerCase()}`;
      alteredColumnKeys.add(columnKey);
      if (match[1].toLowerCase().startsWith("caseproof_")) columnKeys.add(columnKey);
    }

    let currentTable = null;
    for (const line of source.split(/\r?\n/u)) {
      const tableMatch = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(caseproof_[a-z0-9_]+)/iu.exec(line);
      if (tableMatch) {
        currentTable = tableMatch[1].toLowerCase();
        continue;
      }
      if (currentTable && /^\);\s*$/u.test(line)) {
        currentTable = null;
        continue;
      }
      if (!currentTable) continue;
      const columnMatch = /^\s{2}([a-z][a-z0-9_]*)\s+([a-z][a-z0-9_]*(?:\([^)]*\))?)/iu.exec(line);
      if (columnMatch && !nonColumnKeywords.has(columnMatch[1].toLowerCase())) {
        const columnKey = `${currentTable}.${columnMatch[1].toLowerCase()}`;
        columnKeys.add(columnKey);
        if (/\bCHECK\s*\(/iu.test(line)) checkConstraintColumnKeys.add(columnKey);
      }
    }
  }
  return Object.freeze({
    tableNames: Object.freeze([...tableNames].sort()),
    columnKeys: Object.freeze([...columnKeys].sort()),
    constraintNames: Object.freeze([...constraintNames].sort()),
    indexNames: Object.freeze([...indexNames].sort()),
    alteredColumnKeys: Object.freeze([...alteredColumnKeys].sort()),
    checkConstraintColumnKeys: Object.freeze([...checkConstraintColumnKeys].sort())
  });
}

function requiredCaseProofTableNames() {
  return REQUIRED_TABLE_PARTS.map((parts) => `caseproof_${parts.join("_")}`).sort();
}

export function assertHandoffRehearsalSchemaContract(contract) {
  const stateTable = "caseproof_synthetic_trial_handoff_rehearsals";
  const eventTable = "caseproof_synthetic_trial_handoff_rehearsal_events";
  const expectedColumns = [
    ...[
      "workspace_id",
      "account_kind",
      "synthetic",
      "user_id",
      "summary_id",
      "lab_directory_entry_id",
      "schema_version",
      "revision",
      "state",
      "follow_up_required",
      "created_at",
      "updated_at"
    ].map((column) => `${stateTable}.${column}`),
    ...[
      "event_id",
      "workspace_id",
      "account_kind",
      "synthetic",
      "user_id",
      "summary_id",
      "lab_directory_entry_id",
      "from_state",
      "to_state",
      "follow_up_required",
      "attempt",
      "revision",
      "created_at"
    ].map((column) => `${eventTable}.${column}`)
  ].sort();
  const actualColumns = contract.columnKeys
    .filter((key) => key.startsWith(`${stateTable}.`) || key.startsWith(`${eventTable}.`))
    .sort();
  const forbiddenColumns = actualColumns.filter((key) =>
    FORBIDDEN_HANDOFF_COLUMN_PATTERN.test(key.slice(key.indexOf(".") + 1))
  );
  const requiredConstraints = [
    "caseproof_synthetic_trial_handoff_rehearsals_workspace_fk",
    "caseproof_synthetic_trial_handoff_rehearsals_summary_fk",
    "caseproof_synthetic_trial_handoff_rehearsals_lab_fk",
    "caseproof_synthetic_trial_handoff_rehearsals_state_revision",
    "caseproof_synthetic_trial_handoff_rehearsal_events_workspace_fk",
    "caseproof_synthetic_trial_handoff_rehearsal_events_summary_fk",
    "caseproof_synthetic_trial_handoff_rehearsal_events_lab_fk",
    "caseproof_synthetic_trial_handoff_rehearsal_events_transition",
    "caseproof_handoff_event_attempt_check",
    "caseproof_handoff_event_actor_packet_revision_unique"
  ];
  const requiredIndexes = [
    "caseproof_lab_directory_entries_id_creator_synthetic_unique",
    "caseproof_synthetic_trial_handoff_rehearsals_workspace_user_idx",
    "caseproof_synthetic_trial_handoff_rehearsal_events_workspace_user_idx"
  ];
  if (
    actualColumns.join("|") !== expectedColumns.join("|") ||
    forbiddenColumns.length > 0 ||
    requiredConstraints.some((name) => !contract.constraintNames.includes(name)) ||
    requiredIndexes.some((name) => !contract.indexNames.includes(name))
  ) {
    throw new Error("caseproof_handoff_rehearsal_schema_contract_changed");
  }
}

export function assertEvaluationReceiptSchemaContract(contract) {
  const tableName = "caseproof_synthetic_trial_evaluation_receipts";
  const expectedColumns = [
    "workspace_id",
    "account_kind",
    "synthetic",
    "user_id",
    "schema_version",
    "evaluation_version",
    "status",
    "source_report_back_revision",
    "recorded_at"
  ].map((column) => `${tableName}.${column}`).sort();
  const expectedConstraintNames = [
    "caseproof_synthetic_trial_evaluation_receipts_workspace_fk",
    "caseproof_synthetic_trial_evaluation_receipts_report_back_fk"
  ].sort();
  const expectedIndexNames = [
    "caseproof_synthetic_trial_evaluation_receipts_workspace_user_idx"
  ];
  const expectedCheckConstraintColumns = [
    "account_kind",
    "synthetic",
    "user_id",
    "schema_version",
    "evaluation_version",
    "status",
    "source_report_back_revision"
  ].map((column) => `${tableName}.${column}`).sort();
  const actualColumns = contract.columnKeys
    .filter((key) => key.startsWith(`${tableName}.`))
    .sort();
  const actualConstraintNames = contract.constraintNames
    .filter((name) => name.startsWith(`${tableName}_`))
    .sort();
  const actualIndexNames = contract.indexNames
    .filter((name) => name.startsWith(`${tableName}_`))
    .sort();
  const actualCheckConstraintColumns = (contract.checkConstraintColumnKeys ?? [])
    .filter((key) => key.startsWith(`${tableName}.`))
    .sort();
  if (
    !contract.tableNames.includes(tableName) ||
    actualColumns.join("|") !== expectedColumns.join("|") ||
    actualConstraintNames.join("|") !== expectedConstraintNames.join("|") ||
    actualIndexNames.join("|") !== expectedIndexNames.join("|") ||
    actualCheckConstraintColumns.join("|") !== expectedCheckConstraintColumns.join("|")
  ) {
    throw new Error("caseproof_evaluation_receipt_schema_contract_changed");
  }
}

export function assertObservationSchemaContract(contract) {
  const tableName = "caseproof_synthetic_trial_observations";
  const expectedColumns = [
    "workspace_id",
    "account_kind",
    "synthetic",
    "schema_version",
    "observation_version",
    "status",
    "source_report_back_revision",
    "facilitated_session_context",
    "trial_entry_friction",
    "workspace_setup_friction",
    "packet_review_friction",
    "report_back_friction",
    "readout_next_action_friction",
    "participant_controlled_browser",
    "visible_guidance_only",
    "synthetic_data_only",
    "observation_scope",
    "independent_human_identity",
    "outside_lab_validation",
    "approval",
    "production",
    "phi",
    "recorded_at"
  ].map((column) => `${tableName}.${column}`).sort();
  const expectedConstraintNames = [
    "caseproof_synthetic_trial_observations_context_shape",
    "caseproof_synthetic_trial_observations_observation_version_check",
    "caseproof_synthetic_trial_observations_workspace_fk"
  ].sort();
  const expectedIndexNames = [
    "caseproof_synthetic_trial_observations_workspace_revision_idx"
  ];
  const expectedCheckConstraintColumns = [
    "account_kind",
    "synthetic",
    "schema_version",
    "observation_version",
    "status",
    "source_report_back_revision",
    "participant_controlled_browser",
    "visible_guidance_only",
    "synthetic_data_only",
    "observation_scope",
    "independent_human_identity",
    "outside_lab_validation",
    "approval",
    "production",
    "phi"
  ].map((column) => `${tableName}.${column}`).sort();
  const actualColumns = contract.columnKeys
    .filter((key) => key.startsWith(`${tableName}.`))
    .sort();
  const actualConstraintNames = contract.constraintNames
    .filter((name) => name.startsWith(`${tableName}_`))
    .sort();
  const actualIndexNames = contract.indexNames
    .filter((name) => name.startsWith(`${tableName}_`))
    .sort();
  const actualCheckConstraintColumns = (contract.checkConstraintColumnKeys ?? [])
    .filter((key) => key.startsWith(`${tableName}.`))
    .sort();
  if (
    !contract.tableNames.includes(tableName) ||
    actualColumns.join("|") !== expectedColumns.join("|") ||
    actualConstraintNames.join("|") !== expectedConstraintNames.join("|") ||
    actualIndexNames.join("|") !== expectedIndexNames.join("|") ||
    actualCheckConstraintColumns.join("|") !== expectedCheckConstraintColumns.join("|")
  ) {
    throw new Error("caseproof_observation_schema_contract_changed");
  }
}

export function assertFollowUpRetestSchemaContract(contract) {
  const tableName = "caseproof_synthetic_trial_follow_up_retests";
  const expectedColumns = [
    "workspace_id",
    "account_kind",
    "synthetic",
    "schema_version",
    "retest_version",
    "status",
    "source_observation_version",
    "source_report_back_revision",
    "facilitated_session_context",
    "trial_entry_focus",
    "workspace_setup_focus",
    "packet_review_focus",
    "report_back_focus",
    "readout_next_action_focus",
    "attempt",
    "attempt_limit",
    "observation_scope",
    "independent_human_identity",
    "outside_lab_validation",
    "approval",
    "production",
    "phi",
    "prepared_at",
    "completed_at"
  ].map((column) => `${tableName}.${column}`).sort();
  const expectedConstraintNames = [
    "caseproof_synthetic_trial_follow_up_retests_has_focus",
    "caseproof_synthetic_trial_follow_up_retests_completion_order",
    "caseproof_synthetic_trial_follow_up_retests_context_shape",
    "caseproof_synthetic_trial_follow_up_retests_source_observation_version_check",
    "caseproof_synthetic_trial_follow_up_retests_workspace_fk"
  ].sort();
  const expectedIndexNames = [
    "caseproof_synthetic_trial_follow_up_retests_workspace_revision_idx"
  ];
  const expectedCheckConstraintColumns = [
    "account_kind",
    "synthetic",
    "schema_version",
    "retest_version",
    "status",
    "source_observation_version",
    "source_report_back_revision",
    "attempt",
    "attempt_limit",
    "observation_scope",
    "independent_human_identity",
    "outside_lab_validation",
    "approval",
    "production",
    "phi"
  ].map((column) => `${tableName}.${column}`).sort();
  const actualColumns = contract.columnKeys
    .filter((key) => key.startsWith(`${tableName}.`))
    .sort();
  const actualConstraintNames = contract.constraintNames
    .filter((name) => name.startsWith(`${tableName}_`))
    .sort();
  const actualIndexNames = contract.indexNames
    .filter((name) => name.startsWith(`${tableName}_`))
    .sort();
  const actualCheckConstraintColumns = (contract.checkConstraintColumnKeys ?? [])
    .filter((key) => key.startsWith(`${tableName}.`))
    .sort();
  if (
    !contract.tableNames.includes(tableName) ||
    actualColumns.join("|") !== expectedColumns.join("|") ||
    actualConstraintNames.join("|") !== expectedConstraintNames.join("|") ||
    actualIndexNames.join("|") !== expectedIndexNames.join("|") ||
    actualCheckConstraintColumns.join("|") !== expectedCheckConstraintColumns.join("|")
  ) {
    throw new Error("caseproof_follow_up_retest_schema_contract_changed");
  }
}

export function assertSyntheticVisionObservationSchemaContract(contract) {
  const tableName = "caseproof_synthetic_vision_facilitated_observations";
  const expectedColumns = [
    "id", "account_id", "account_kind", "synthetic", "schema_version", "fixture_set_version",
    "fixture_count", "asset_count", "asset_acceptable_count", "asset_needs_revision_count",
    "asset_not_assessed_count", "comprehension_demonstrated_count", "comprehension_needs_review_count",
    "comprehension_not_assessed_count", "session_context", "participant_controlled_browser",
    "visible_guidance_only", "synthetic_data_only", "owner_attested_observed_session", "status",
    "revision", "observation_scope", "independent_human_identity", "outside_lab_validation",
    "approval", "production", "phi", "evidence_basis", "workflow_completion_proof", "recorded_at", "closed_at"
  ].map((column) => `${tableName}.${column}`).sort();
  const expectedConstraintNames = [
    `${tableName}_account_fk`, `${tableName}_asset_counts`, `${tableName}_comprehension_counts`, `${tableName}_status_shape`
  ].sort();
  const expectedIndexNames = [
    `${tableName}_account_recorded_idx`, `${tableName}_open_account_fixture_idx`
  ].sort();
  const uncheckedColumns = new Set(["id", "account_id", "recorded_at", "closed_at"]);
  const expectedCheckConstraintColumns = expectedColumns.filter(
    (key) => !uncheckedColumns.has(key.slice(tableName.length + 1))
  );
  const actualColumns = contract.columnKeys.filter((key) => key.startsWith(`${tableName}.`)).sort();
  const actualConstraintNames = contract.constraintNames.filter((name) => name.startsWith(`${tableName}_`)).sort();
  const actualIndexNames = contract.indexNames.filter((name) => name.startsWith(`${tableName}_`)).sort();
  const actualCheckConstraintColumns = (contract.checkConstraintColumnKeys ?? [])
    .filter((key) => key.startsWith(`${tableName}.`)).sort();
  if (
    !contract.tableNames.includes(tableName) ||
    actualColumns.join("|") !== expectedColumns.join("|") ||
    actualConstraintNames.join("|") !== expectedConstraintNames.join("|") ||
    actualIndexNames.join("|") !== expectedIndexNames.join("|") ||
    actualCheckConstraintColumns.join("|") !== expectedCheckConstraintColumns.join("|")
  ) {
    throw new Error("caseproof_synthetic_vision_observation_schema_contract_changed");
  }
}

export function assertSyntheticVisionAssetAcceptanceSchemaContract(contract) {
  const tableName = "caseproof_synthetic_vision_asset_acceptances";
  const expectedColumns = [
    "id", "account_id", "account_kind", "synthetic", "schema_version", "fixture_set_version",
    "asset_manifest_sha256", "fixture_count", "asset_count", "asset_acceptable_count",
    "asset_needs_revision_count", "asset_not_assessed_count", "outcome",
    "owner_attested_asset_assessment", "acceptance_scope", "evidence_basis",
    "unfamiliar_user_validation", "outside_lab_validation", "production", "phi", "recorded_at"
  ].map((column) => `${tableName}.${column}`).sort();
  const expectedConstraintNames = [
    `${tableName}_account_fk`, `${tableName}_counts`, `${tableName}_outcome_shape`
  ].sort();
  const expectedIndexNames = [`${tableName}_account_fixture_idx`];
  const uncheckedColumns = new Set(["id", "account_id", "recorded_at"]);
  const expectedCheckConstraintColumns = expectedColumns.filter(
    (key) => !uncheckedColumns.has(key.slice(tableName.length + 1))
  );
  const actualColumns = contract.columnKeys.filter((key) => key.startsWith(`${tableName}.`)).sort();
  const actualConstraintNames = contract.constraintNames.filter((name) => name.startsWith(`${tableName}_`)).sort();
  const actualIndexNames = contract.indexNames.filter((name) => name.startsWith(`${tableName}_`)).sort();
  const actualCheckConstraintColumns = (contract.checkConstraintColumnKeys ?? [])
    .filter((key) => key.startsWith(`${tableName}.`)).sort();
  if (
    !contract.tableNames.includes(tableName) ||
    actualColumns.join("|") !== expectedColumns.join("|") ||
    actualConstraintNames.join("|") !== expectedConstraintNames.join("|") ||
    actualIndexNames.join("|") !== expectedIndexNames.join("|") ||
    actualCheckConstraintColumns.join("|") !== expectedCheckConstraintColumns.join("|")
  ) {
    throw new Error("caseproof_synthetic_vision_asset_acceptance_schema_contract_changed");
  }
}

async function expectedCaseProofSchema(upgradeFiles) {
  const sources = await Promise.all(
    upgradeFiles.map((fileName) => readFile(resolve(MIGRATIONS_DIR, fileName), "utf8"))
  );
  const contract = caseProofSchemaContractFromMigrationSql(sources);
  if (contract.tableNames.join("|") !== requiredCaseProofTableNames().join("|")) {
    throw new Error("caseproof_upgrade_table_contract_changed");
  }
  if (
    contract.columnKeys.length === 0 ||
    contract.constraintNames.length === 0 ||
    contract.indexNames.length === 0 ||
    contract.alteredColumnKeys.length === 0
  ) {
    throw new Error("caseproof_upgrade_schema_contract_incomplete");
  }
  assertHandoffRehearsalSchemaContract(contract);
  assertEvaluationReceiptSchemaContract(contract);
  assertObservationSchemaContract(contract);
  assertFollowUpRetestSchemaContract(contract);
  assertSyntheticVisionAssetAcceptanceSchemaContract(contract);
  assertSyntheticVisionObservationSchemaContract(contract);
  return contract;
}

function recreateDatabaseSql() {
  return [
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${SYNTHETIC_MIGRATION_REHEARSAL_DATABASE}' AND pid <> pg_backend_pid();`,
    `DROP DATABASE IF EXISTS ${SYNTHETIC_MIGRATION_REHEARSAL_DATABASE};`,
    `CREATE DATABASE ${SYNTHETIC_MIGRATION_REHEARSAL_DATABASE};`
  ].join("\n");
}

function dropDatabaseSql() {
  return [
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${SYNTHETIC_MIGRATION_REHEARSAL_DATABASE}' AND pid <> pg_backend_pid();`,
    `DROP DATABASE IF EXISTS ${SYNTHETIC_MIGRATION_REHEARSAL_DATABASE};`
  ].join("\n");
}

async function assertNoCaseProofTables(executor, containerId) {
  const count = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'caseproof_%';"
  );
  if (count !== "0") throw new Error("pre_caseproof_baseline_contaminated");
}

function sqlValues(values) {
  if (!values.every((value) => /^[a-z0-9_.]+$/u.test(value))) {
    throw new Error("unsafe_schema_contract_value");
  }
  return values.map((value) => `'${value}'`).join(",");
}

function postgresCatalogIdentifier(value) {
  return value.slice(0, POSTGRES_IDENTIFIER_MAX_BYTES);
}

function schemaFingerprint(value) {
  return createHash("sha256").update(value.trim()).digest("hex");
}

function assertSchemaFingerprint(name, value, expectedFingerprints, mismatches = []) {
  const actual = schemaFingerprint(value);
  if (actual !== expectedFingerprints[name]) {
    mismatches.push(`${name}:${actual}`);
  }
}

async function assertInvitationConstraints(executor, containerId) {
  const marker = "caseproof_invitation_constraints_verified";
  const probeSql = `BEGIN;
INSERT INTO caseproof_accounts (
  id, kind, display_name, environment, synthetic, status, created_at, updated_at, deleted_at
) VALUES (
  '00000000-0000-4000-8000-000000000a01', 'demo', 'Constraint Probe', 'demo', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
);
INSERT INTO caseproof_synthetic_trial_invitations (
  id, workspace_id, claim_code_sha256, invitation_status, created_by_user_id
) VALUES (
  '00000000-0000-4000-8000-000000000a11',
  '00000000-0000-4000-8000-000000000a01',
  repeat('a', 64),
  'pending',
  'constraint_probe_owner'
);
DO $caseproof$
BEGIN
  BEGIN
    INSERT INTO caseproof_synthetic_trial_invitations (
      id, workspace_id, claim_code_sha256, invitation_status, created_by_user_id
    ) VALUES (
      '00000000-0000-4000-8000-000000000a12',
      '00000000-0000-4000-8000-000000000a01',
      repeat('b', 64),
      'pending',
      'constraint_probe_owner'
    );
    RAISE EXCEPTION 'caseproof_invitation_active_unique_not_enforced';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    UPDATE caseproof_synthetic_trial_invitations
    SET invitation_status = 'accepted'
    WHERE id = '00000000-0000-4000-8000-000000000a11';
    RAISE EXCEPTION 'caseproof_invitation_status_shape_not_enforced';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  UPDATE caseproof_synthetic_trial_invitations
  SET invitation_status = 'revoked'
  WHERE id = '00000000-0000-4000-8000-000000000a11';

  INSERT INTO caseproof_synthetic_trial_invitations (
    id, workspace_id, claim_code_sha256, invitation_status, created_by_user_id
  ) VALUES (
    '00000000-0000-4000-8000-000000000a13',
    '00000000-0000-4000-8000-000000000a01',
    repeat('b', 64),
    'pending',
    'constraint_probe_owner'
  );

  BEGIN
    INSERT INTO caseproof_synthetic_trial_invitations (
      id, workspace_id, claim_code_sha256, invitation_status, created_by_user_id
    ) VALUES (
      '00000000-0000-4000-8000-000000000a14',
      '00000000-0000-4000-8000-000000000a01',
      repeat('a', 64),
      'revoked',
      'constraint_probe_owner'
    );
    RAISE EXCEPTION 'caseproof_invitation_claim_hash_reuse_not_blocked';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO caseproof_synthetic_trial_invitations (
      id, workspace_id, claim_code_sha256, invitation_status, created_by_user_id
    ) VALUES (
      '00000000-0000-4000-8000-000000000a15',
      '00000000-0000-4000-8000-000000000aff',
      repeat('c', 64),
      'revoked',
      'constraint_probe_owner'
    );
    RAISE EXCEPTION 'caseproof_invitation_workspace_fk_not_enforced';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END
$caseproof$;
SELECT '${marker}';
ROLLBACK;`;
  const result = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    probeSql
  );
  if (result !== marker) {
    throw new Error("caseproof_upgrade_constraint_mismatch");
  }
}

async function assertActiveMembershipScope(executor, containerId) {
  const accountIds = [
    "00000000-0000-4000-8000-000000000d01",
    "00000000-0000-4000-8000-000000000d02",
    "00000000-0000-4000-8000-000000000d03"
  ];
  const cleanupSql = `
DELETE FROM caseproof_account_memberships
WHERE account_id IN ('${accountIds.join("', '")}');
DELETE FROM caseproof_accounts
WHERE id IN ('${accountIds.join("', '")}');`;
  await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `${cleanupSql}
INSERT INTO caseproof_accounts (
  id, kind, display_name, environment, synthetic, status, created_at, updated_at
) VALUES
  ('${accountIds[0]}', 'demo', 'Membership scope A', 'test', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('${accountIds[1]}', 'demo', 'Membership scope B', 'test', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('${accountIds[2]}', 'demo', 'Membership scope C', 'test', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT INTO caseproof_account_memberships (
  id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at, deleted_at
) VALUES
  ('00000000-0000-4000-8000-000000000d11', '${accountIds[0]}', 'demo', TRUE, 'membership-scope-probe', 'owner', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL),
  ('00000000-0000-4000-8000-000000000d12', '${accountIds[0]}', 'demo', TRUE, 'membership-scope-probe', 'viewer', 'inactive', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL),
  ('00000000-0000-4000-8000-000000000d13', '${accountIds[0]}', 'demo', TRUE, 'membership-scope-probe', 'admin', 'revoked', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL),
  ('00000000-0000-4000-8000-000000000d14', '${accountIds[0]}', 'demo', TRUE, 'membership-scope-probe', 'operator', 'inactive', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000d15', '${accountIds[1]}', 'demo', TRUE, 'membership-scope-probe', 'viewer', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL);`
  );

  const duplicateInsert = `
INSERT INTO caseproof_account_memberships (
  id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at
) VALUES (
  '00000000-0000-4000-8000-000000000d21', '${accountIds[0]}', 'demo', TRUE,
  'membership-scope-probe', 'viewer', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
);`;
  await requireExpectedFailure(
    executor,
    psqlArgs(containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE),
    duplicateInsert,
    "caseproof_account_memberships_account_user_active_idx"
  );
  await requireExpectedFailure(
    executor,
    psqlArgs(containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE),
    "UPDATE caseproof_account_memberships SET status = 'active' WHERE id = '00000000-0000-4000-8000-000000000d12';",
    "caseproof_account_memberships_account_user_active_idx"
  );

  const concurrent = await Promise.all([
    executor(
      psqlArgs(containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE),
      `INSERT INTO caseproof_account_memberships (id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at) VALUES ('00000000-0000-4000-8000-000000000d31', '${accountIds[2]}', 'demo', TRUE, 'membership-scope-concurrent', 'owner', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);`
    ),
    executor(
      psqlArgs(containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE),
      `INSERT INTO caseproof_account_memberships (id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at) VALUES ('00000000-0000-4000-8000-000000000d32', '${accountIds[2]}', 'demo', TRUE, 'membership-scope-concurrent', 'viewer', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);`
    )
  ]);
  if (
    concurrent.filter((result) => result.code === 0).length !== 1 ||
    concurrent.filter(
      (result) =>
        result.code !== 0 &&
        result.stderr.includes("caseproof_account_memberships_account_user_active_idx")
    ).length !== 1
  ) {
    throw new Error("caseproof_active_membership_scope_mismatch");
  }

  const shape = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `SELECT
       (SELECT count(*) FROM caseproof_account_memberships WHERE account_id = '${accountIds[0]}' AND user_id = 'membership-scope-probe' AND status = 'active' AND deleted_at IS NULL)::text || '|' ||
       (SELECT count(*) FROM caseproof_account_memberships WHERE account_id = '${accountIds[0]}' AND user_id = 'membership-scope-probe')::text || '|' ||
       (SELECT count(*) FROM caseproof_account_memberships WHERE account_id = '${accountIds[1]}' AND user_id = 'membership-scope-probe' AND status = 'active' AND deleted_at IS NULL)::text || '|' ||
       (SELECT count(*) FROM caseproof_account_memberships WHERE account_id = '${accountIds[2]}' AND user_id = 'membership-scope-concurrent' AND status = 'active' AND deleted_at IS NULL)::text;`
  );
  await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    cleanupSql
  );
  if (shape !== "1|4|1|1") {
    throw new Error("caseproof_active_membership_scope_mismatch");
  }
}

async function assertHandoffEventConstraints(executor, containerId) {
  const marker = "caseproof_handoff_event_constraints_verified";
  const probeSql = `BEGIN;
INSERT INTO caseproof_accounts (
  id, kind, display_name, environment, synthetic, status, created_at, updated_at, deleted_at
) VALUES (
  '00000000-0000-4000-8000-000000000d01', 'demo', 'Handoff Constraint Probe',
  'demo', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
);
INSERT INTO caseproof_lab_directory_entries (
  id, created_by_account_id, entry_kind, display_name, connection_status,
  caseproof_verification_status, owning_account_id, linked_caseproof_account_id,
  synthetic, created_at, updated_at, deleted_at
) VALUES (
  '00000000-0000-4000-8000-000000000d02',
  '00000000-0000-4000-8000-000000000d01',
  'unmanaged_lab', 'Synthetic Review Lab', 'active', 'not_applicable',
  NULL, NULL, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
);
INSERT INTO caseproof_synthetic_trial_case_summaries (
  workspace_id, summary_id, display_order, summary_label, case_type,
  workflow_status, priority, readiness_status
) VALUES (
  '00000000-0000-4000-8000-000000000d01',
  '00000000-0000-4000-8000-000000000d03',
  1, 'Handoff constraint packet', 'Crown', 'ready', 'routine', 'ready_for_review'
);
INSERT INTO caseproof_synthetic_trial_handoff_rehearsals (
  workspace_id, user_id, summary_id, lab_directory_entry_id,
  revision, state, follow_up_required
) VALUES (
  '00000000-0000-4000-8000-000000000d01', 'handoff_constraint_actor',
  '00000000-0000-4000-8000-000000000d03',
  '00000000-0000-4000-8000-000000000d02',
  1, 'rehearsal_prepared', FALSE
);
INSERT INTO caseproof_synthetic_trial_handoff_rehearsal_events (
  workspace_id, user_id, summary_id, lab_directory_entry_id,
  from_state, to_state, follow_up_required, revision
) VALUES (
  '00000000-0000-4000-8000-000000000d01', 'handoff_constraint_actor',
  '00000000-0000-4000-8000-000000000d03',
  '00000000-0000-4000-8000-000000000d02',
  'not_started', 'rehearsal_prepared', FALSE, 1
);
DO $caseproof$
BEGIN
  BEGIN
    UPDATE caseproof_synthetic_trial_handoff_rehearsal_events
    SET follow_up_required = TRUE
    WHERE workspace_id = '00000000-0000-4000-8000-000000000d01';
    RAISE EXCEPTION 'caseproof_handoff_event_update_guard_not_enforced';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  BEGIN
    DELETE FROM caseproof_synthetic_trial_handoff_rehearsal_events
    WHERE workspace_id = '00000000-0000-4000-8000-000000000d01';
    RAISE EXCEPTION 'caseproof_handoff_event_delete_guard_not_enforced';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  BEGIN
    TRUNCATE TABLE caseproof_synthetic_trial_handoff_rehearsal_events;
    RAISE EXCEPTION 'caseproof_handoff_event_truncate_guard_not_enforced';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
END
$caseproof$;
UPDATE caseproof_synthetic_trial_handoff_rehearsals
SET revision = 2, state = 'rehearsal_recorded', follow_up_required = TRUE
WHERE workspace_id = '00000000-0000-4000-8000-000000000d01'
  AND user_id = 'handoff_constraint_actor'
  AND summary_id = '00000000-0000-4000-8000-000000000d03';
INSERT INTO caseproof_synthetic_trial_handoff_rehearsal_events (
  workspace_id, user_id, summary_id, lab_directory_entry_id,
  from_state, to_state, follow_up_required, revision
) VALUES (
  '00000000-0000-4000-8000-000000000d01', 'handoff_constraint_actor',
  '00000000-0000-4000-8000-000000000d03',
  '00000000-0000-4000-8000-000000000d02',
  'rehearsal_prepared', 'rehearsal_recorded', TRUE, 2
);
INSERT INTO caseproof_synthetic_trial_handoff_rehearsals (
  workspace_id, user_id, summary_id, lab_directory_entry_id,
  revision, state, follow_up_required
) VALUES (
  '00000000-0000-4000-8000-000000000d01', 'handoff_constraint_missing_prior',
  '00000000-0000-4000-8000-000000000d03',
  '00000000-0000-4000-8000-000000000d02',
  2, 'rehearsal_recorded', FALSE
);
DO $caseproof$
BEGIN
  BEGIN
    INSERT INTO caseproof_synthetic_trial_handoff_rehearsal_events (
      workspace_id, user_id, summary_id, lab_directory_entry_id,
      from_state, to_state, follow_up_required, revision
    ) VALUES (
      '00000000-0000-4000-8000-000000000d01', 'handoff_constraint_missing_prior',
      '00000000-0000-4000-8000-000000000d03',
      '00000000-0000-4000-8000-000000000d02',
      'rehearsal_prepared', 'rehearsal_recorded', FALSE, 2
    );
    RAISE EXCEPTION 'caseproof_handoff_event_prior_guard_not_enforced';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END
$caseproof$;
SELECT CASE
  WHEN (SELECT count(*) FROM caseproof_synthetic_trial_handoff_rehearsal_events) = 2
  THEN '${marker}'
  ELSE 'caseproof_handoff_event_constraint_count_mismatch'
END;
ROLLBACK;`;
  const result = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    probeSql
  );
  if (result !== marker) {
    throw new Error("caseproof_handoff_rehearsal_schema_contract_changed");
  }
}

function invitationAcceptRaceSql({ membershipId, workspaceId, invitationId, actorId }) {
  return `BEGIN;
DO $caseproof$
DECLARE
  changed integer;
BEGIN
  INSERT INTO caseproof_account_memberships (
    id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at, deleted_at
  ) VALUES (
    '${membershipId}', '${workspaceId}', 'demo', TRUE, '${actorId}', 'operator', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL
  );
  PERFORM pg_sleep(0.2);
  UPDATE caseproof_synthetic_trial_invitations
  SET invitation_status = 'accepted',
      accepted_by_user_id = '${actorId}',
      accepted_at = CURRENT_TIMESTAMP,
      updated_at = CURRENT_TIMESTAMP
  WHERE id = '${invitationId}'
    AND workspace_id = '${workspaceId}'
    AND account_kind = 'demo'
    AND synthetic = TRUE
    AND invitation_status = 'pending'
    AND participant_role = 'operator'
    AND delivery = 'manual_code_only'
    AND public_link = 'disabled'
    AND accepted_by_user_id IS NULL
    AND accepted_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN
    RAISE EXCEPTION 'caseproof_invitation_accept_lost';
  END IF;
END
$caseproof$;
COMMIT;`;
}

function invitationRevokeRaceSql({ workspaceId, invitationId }) {
  return `BEGIN;
DO $caseproof$
DECLARE
  changed integer;
BEGIN
  PERFORM pg_sleep(0.2);
  UPDATE caseproof_synthetic_trial_invitations
  SET invitation_status = 'revoked',
      updated_at = CURRENT_TIMESTAMP
  WHERE id = '${invitationId}'
    AND workspace_id = '${workspaceId}'
    AND account_kind = 'demo'
    AND synthetic = TRUE
    AND invitation_status = 'pending'
    AND accepted_by_user_id IS NULL
    AND accepted_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN
    RAISE EXCEPTION 'caseproof_invitation_revoke_lost';
  END IF;
END
$caseproof$;
COMMIT;`;
}

async function runExpectedSingleWinnerRace(executor, containerId, sqlSources) {
  const results = await Promise.all(
    sqlSources.map((sql) =>
      executor(psqlArgs(containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE), sql)
    )
  );
  if (results.filter((result) => result.code === 0).length !== 1) {
    throw new Error("caseproof_invitation_race_mismatch");
  }
  for (const result of results.filter((candidate) => candidate.code !== 0)) {
    if (
      !result.stderr.includes("caseproof_invitation_accept_lost") &&
      !result.stderr.includes("caseproof_invitation_revoke_lost")
    ) {
      throw new Error("caseproof_invitation_race_mismatch");
    }
  }
}

async function assertInvitationConcurrency(executor, containerId) {
  const acceptWorkspaceId = "00000000-0000-4000-8000-000000000b01";
  const acceptInvitationId = "00000000-0000-4000-8000-000000000b11";
  const transitionWorkspaceId = "00000000-0000-4000-8000-000000000c01";
  const transitionInvitationId = "00000000-0000-4000-8000-000000000c11";
  await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `INSERT INTO caseproof_accounts (
       id, kind, display_name, environment, synthetic, status, created_at, updated_at, deleted_at
     ) VALUES
       ('${acceptWorkspaceId}', 'demo', 'Concurrent Claim Probe', 'demo', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL),
       ('${transitionWorkspaceId}', 'demo', 'Accept Revoke Probe', 'demo', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL);
     INSERT INTO caseproof_account_memberships (
       id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at, deleted_at
     ) VALUES
       ('00000000-0000-4000-8000-000000000b21', '${acceptWorkspaceId}', 'demo', TRUE, 'race_owner_a', 'owner', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL),
       ('00000000-0000-4000-8000-000000000c21', '${transitionWorkspaceId}', 'demo', TRUE, 'race_owner_b', 'owner', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL);
     INSERT INTO caseproof_synthetic_trial_invitations (
       id, workspace_id, claim_code_sha256, invitation_status, created_by_user_id
     ) VALUES
       ('${acceptInvitationId}', '${acceptWorkspaceId}', repeat('d', 64), 'pending', 'race_owner_a'),
       ('${transitionInvitationId}', '${transitionWorkspaceId}', repeat('e', 64), 'pending', 'race_owner_b');`
  );

  try {
    await runExpectedSingleWinnerRace(executor, containerId, [
      invitationAcceptRaceSql({
        membershipId: "00000000-0000-4000-8000-000000000b31",
        workspaceId: acceptWorkspaceId,
        invitationId: acceptInvitationId,
        actorId: "race_participant_a"
      }),
      invitationAcceptRaceSql({
        membershipId: "00000000-0000-4000-8000-000000000b32",
        workspaceId: acceptWorkspaceId,
        invitationId: acceptInvitationId,
        actorId: "race_participant_b"
      })
    ]);
    const acceptOutcome = await executeSql(
      executor,
      containerId,
      SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
      `SELECT invitation_status || '|' || (accepted_by_user_id IS NOT NULL)::text || '|' || (
         SELECT count(*) FROM caseproof_account_memberships
         WHERE account_id = '${acceptWorkspaceId}'
           AND role = 'operator'
           AND status = 'active'
           AND deleted_at IS NULL
       )
       FROM caseproof_synthetic_trial_invitations
       WHERE id = '${acceptInvitationId}';`
    );
    if (acceptOutcome !== "accepted|true|1") {
      throw new Error("caseproof_invitation_race_mismatch");
    }

    await runExpectedSingleWinnerRace(executor, containerId, [
      invitationAcceptRaceSql({
        membershipId: "00000000-0000-4000-8000-000000000c31",
        workspaceId: transitionWorkspaceId,
        invitationId: transitionInvitationId,
        actorId: "race_participant_c"
      }),
      invitationRevokeRaceSql({
        workspaceId: transitionWorkspaceId,
        invitationId: transitionInvitationId
      })
    ]);
    const transitionOutcome = await executeSql(
      executor,
      containerId,
      SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
      `SELECT invitation_status || '|' || (accepted_by_user_id IS NOT NULL)::text || '|' || (
         SELECT count(*) FROM caseproof_account_memberships
         WHERE account_id = '${transitionWorkspaceId}'
           AND role = 'operator'
           AND status = 'active'
           AND deleted_at IS NULL
       )
       FROM caseproof_synthetic_trial_invitations
       WHERE id = '${transitionInvitationId}';`
    );
    if (!["accepted|true|1", "revoked|false|0"].includes(transitionOutcome)) {
      throw new Error("caseproof_invitation_race_mismatch");
    }
  } finally {
    await executeSql(
      executor,
      containerId,
      SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
      `DELETE FROM caseproof_account_memberships
       WHERE account_id IN ('${acceptWorkspaceId}', '${transitionWorkspaceId}');
       DELETE FROM caseproof_synthetic_trial_invitations
       WHERE workspace_id IN ('${acceptWorkspaceId}', '${transitionWorkspaceId}');
       DELETE FROM caseproof_accounts
       WHERE id IN ('${acceptWorkspaceId}', '${transitionWorkspaceId}');`
    );
  }
}

async function assertCaseProofSchema(
  executor,
  containerId,
  expectedSchema,
  expectedFingerprints
) {
  const names = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT COALESCE(string_agg(table_name, ',' ORDER BY table_name), '') FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'caseproof_%';"
  );
  if (names !== expectedSchema.tableNames.join(",")) {
    throw new Error("caseproof_upgrade_schema_mismatch");
  }

  const rowCounts = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    expectedSchema.tableNames.map(
      (tableName) => `SELECT '${tableName}:' || count(*) FROM ${tableName};`
    ).join("\n")
  );
  const expectedCounts = expectedSchema.tableNames.map((tableName) => `${tableName}:0`).join("\n");
  if (rowCounts !== expectedCounts) throw new Error("caseproof_upgrade_not_empty");

  const columns = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT table_name || '.' || column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'caseproof_%' ORDER BY table_name, ordinal_position;"
  );
  if (columns.split(/\r?\n/u).filter(Boolean).sort().join("|") !== expectedSchema.columnKeys.join("|")) {
    throw new Error("caseproof_upgrade_column_mismatch");
  }
  const fingerprintMismatches = [];
  const columnDefinitions = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT table_name || '|' || column_name || '|' || data_type || '|' || is_nullable || '|' || COALESCE(column_default, '') FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'caseproof_%' ORDER BY table_name, ordinal_position;"
  );
  assertSchemaFingerprint("columns", columnDefinitions, expectedFingerprints, fingerprintMismatches);

  const constraints = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `SELECT conname FROM pg_constraint WHERE conname IN (${sqlValues(expectedSchema.constraintNames.map(postgresCatalogIdentifier))}) ORDER BY conname;`
  );
  const expectedConstraintNames = expectedSchema.constraintNames
    .map(postgresCatalogIdentifier)
    .sort();
  if (constraints.split(/\r?\n/u).filter(Boolean).join("|") !== expectedConstraintNames.join("|")) {
    throw new Error("caseproof_upgrade_constraint_mismatch");
  }
  const constraintDefinitions = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT c.relname || '|' || p.conname || '|' || p.contype::text || '|' || pg_get_constraintdef(p.oid, true) FROM pg_constraint p JOIN pg_class c ON c.oid = p.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND (c.relname LIKE 'caseproof_%' OR (c.relname = 'cdl_cases' AND p.conname = 'cdl_cases_status_check')) ORDER BY c.relname, p.conname;"
  );
  assertSchemaFingerprint("constraints", constraintDefinitions, expectedFingerprints, fingerprintMismatches);

  const indexes = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN (${sqlValues(expectedSchema.indexNames.map(postgresCatalogIdentifier))}) ORDER BY indexname;`
  );
  const expectedIndexNames = expectedSchema.indexNames
    .map(postgresCatalogIdentifier)
    .sort();
  if (indexes.split(/\r?\n/u).filter(Boolean).join("|") !== expectedIndexNames.join("|")) {
    throw new Error("caseproof_upgrade_index_mismatch");
  }
  const indexDefinitions = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT tablename || '|' || indexname || '|' || indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename LIKE 'caseproof_%' ORDER BY tablename, indexname;"
  );
  assertSchemaFingerprint("indexes", indexDefinitions, expectedFingerprints, fingerprintMismatches);

  const alteredColumns = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    `SELECT table_name || '.' || column_name FROM information_schema.columns WHERE table_schema = 'public' AND (table_name || '.' || column_name) IN (${sqlValues(expectedSchema.alteredColumnKeys)}) ORDER BY table_name, column_name;`
  );
  if (alteredColumns.split(/\r?\n/u).filter(Boolean).join("|") !== expectedSchema.alteredColumnKeys.join("|")) {
    throw new Error("caseproof_upgrade_altered_column_mismatch");
  }
  const alteredDefinition = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT table_name || '|' || column_name || '|' || data_type || '|' || is_nullable || '|' || COALESCE(column_default, '') FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cdl_cases' AND column_name = 'cdl_partial_return_records';"
  );
  assertSchemaFingerprint("altered", alteredDefinition, expectedFingerprints, fingerprintMismatches);

  const owners = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT c.relname || '|' || pg_get_userbyid(c.relowner) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'caseproof_%' ORDER BY c.relname;"
  );
  assertSchemaFingerprint("owners", owners, expectedFingerprints, fingerprintMismatches);
  if (fingerprintMismatches.length > 0) {
    throw new Error(`caseproof_upgrade_catalog_fingerprint_mismatch:${fingerprintMismatches.join(",")}`);
  }
  await assertActiveMembershipScope(executor, containerId);
  await assertInvitationConstraints(executor, containerId);
  await assertHandoffEventConstraints(executor, containerId);
  await assertInvitationConcurrency(executor, containerId);
}

async function assertFailedMigrationRollsBack(
  executor,
  containerId,
  expectedSchema,
  expectedFingerprints,
  invitationMigrationSql,
  handoffRehearsalMigrationSql
) {
  const expectedMarker = "caseproof_rehearsal_expected_failure";
  const failedSql = transactionalMigrationSql([
    "DROP TABLE caseproof_synthetic_trial_handoff_rehearsal_events;",
    "DROP TABLE caseproof_synthetic_trial_handoff_rehearsals;",
    "DROP TABLE caseproof_synthetic_trial_invitations;",
    invitationMigrationSql,
    handoffRehearsalMigrationSql,
    "CREATE TABLE caseproof_rehearsal_partial_marker (id integer PRIMARY KEY);",
    `DO $$ BEGIN RAISE EXCEPTION '${expectedMarker}'; END $$;`
  ].join("\n"));
  await requireExpectedFailure(
    executor,
    psqlArgs(containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE),
    failedSql,
    expectedMarker
  );
  const marker = await executeSql(
    executor,
    containerId,
    SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
    "SELECT COALESCE(to_regclass('public.caseproof_rehearsal_partial_marker')::text, 'absent');"
  );
  if (marker !== "absent") throw new Error("failed_migration_left_partial_schema");
  await assertCaseProofSchema(
    executor,
    containerId,
    expectedSchema,
    expectedFingerprints
  );
}

export async function runSyntheticMigrationUpgradeRehearsal(options = {}) {
  const executor = options.executor ?? runDockerCommand;
  const fileNames = options.fileNames ?? (await listMigrationFiles());
  const expectedFingerprints = options.schemaFingerprints ?? EXPECTED_SCHEMA_FINGERPRINTS;
  const plan = buildSyntheticMigrationUpgradePlan(fileNames);
  if (!plan.ok) {
    return Object.freeze({ ok: false, checks: Object.freeze([]), failure: "migration_plan_invalid" });
  }

  const checks = [];
  let cleanupRequired = false;
  let containerId = null;
  let failure = null;
  try {
    const expectedSchema = await expectedCaseProofSchema(plan.migrations.upgrade);
    const invitationMigrationFile = plan.migrations.upgrade.find((fileName) => fileName.startsWith("026_"));
    const handoffRehearsalMigrationFile = plan.migrations.upgrade.find((fileName) => fileName.startsWith("027_"));
    const activeMembershipMigrationFile = plan.migrations.upgrade.find((fileName) => fileName.startsWith("037_"));
    if (!invitationMigrationFile || !handoffRehearsalMigrationFile || !activeMembershipMigrationFile) {
      throw new Error("caseproof_upgrade_schema_contract_incomplete");
    }
    const invitationMigrationSql = await readFile(
      resolve(MIGRATIONS_DIR, invitationMigrationFile),
      "utf8"
    );
    const handoffRehearsalMigrationSql = await readFile(
      resolve(MIGRATIONS_DIR, handoffRehearsalMigrationFile),
      "utf8"
    );
    containerId = await assertContainerIdentity(executor);
    cleanupRequired = true;
    await executeSql(executor, containerId, "postgres", recreateDatabaseSql());

    await executeMigrationFiles(executor, containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE, plan.migrations.baseline);
    await assertNoCaseProofTables(executor, containerId);
    checks.push("pre_caseproof_baseline");

    await executeMigrationFiles(
      executor,
      containerId,
      SYNTHETIC_MIGRATION_REHEARSAL_DATABASE,
      plan.migrations.upgrade.filter((fileName) => fileName !== activeMembershipMigrationFile)
    );
    await assertActiveMembershipMigrationAdoption(
      executor,
      containerId,
      activeMembershipMigrationFile
    );
    await assertCaseProofSchema(executor, containerId, expectedSchema, expectedFingerprints);
    checks.push("caseproof_upgrade");
    checks.push("handoff_rehearsal_schema_catalog");

    await executeMigrationFiles(executor, containerId, SYNTHETIC_MIGRATION_REHEARSAL_DATABASE, plan.migrations.all, { replay: true });
    await assertCaseProofSchema(executor, containerId, expectedSchema, expectedFingerprints);
    checks.push("idempotent_replay");

    await assertFailedMigrationRollsBack(
      executor,
      containerId,
      expectedSchema,
      expectedFingerprints,
      invitationMigrationSql,
      handoffRehearsalMigrationSql
    );
    checks.push("failed_migration_rollback");
  } catch (error) {
    failure =
      error instanceof Error &&
      (SAFE_FAILURE_CODES.has(error.message) ||
        [...SAFE_FAILURE_CODES].some((code) => error.message.startsWith(`${code}:`)))
        ? error.message
        : "migration_rehearsal_failed";
  } finally {
    if (cleanupRequired && containerId) {
      const cleanup = await executor(psqlArgs(containerId, "postgres"), dropDatabaseSql()).catch(() => ({ code: 1 }));
      if (cleanup.code === 0) checks.push("rehearsal_cleanup");
    }
  }

  const ok = failure === null && FIXED_CHECKS.every((check) => checks.includes(check));
  return Object.freeze({
    ok,
    checks: Object.freeze([...checks]),
    failure: ok ? null : (failure ?? "migration_cleanup_failed")
  });
}
