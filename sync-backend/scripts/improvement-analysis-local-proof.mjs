// DEV-ONLY end-to-end proof for the admin-triggered bounded improvement analysis run.
// SYNTHETIC DATA ONLY. Never point this at a shared, staging, or production database.
//
// Requires a DISPOSABLE PostgreSQL cluster that YOU started locally, listening on a private Unix
// socket directory (mode 700, owned by you). TCP is refused, loopback included. Example:
//
//   mkdir -m 700 /abs/path/pgsock
//   postgres -D /abs/path/pgdata -k /abs/path/pgsock -p 5544 -c listen_addresses=''
//   cd sync-backend
//   npm ci
//   IMPROVEMENT_PROOF_DISPOSABLE_DB=yes \
//   NODE_ENV=development \
//   DATABASE_URL='postgres:///ccm_improvement_proof?host=/abs/path/pgsock&port=5544&user=<user>&password=<password>' \
//   node scripts/improvement-analysis-local-proof.mjs
//
// Refuses to run unless ALL of these hold (scripts/improvement-proof-db-guard.mjs):
//   - IMPROVEMENT_PROOF_DISPOSABLE_DB=yes, and NODE_ENV is not "production";
//   - DATABASE_URL has the one socket form above: no TCP host/port/userinfo, explicit host (an
//     absolute socket directory), port, user, and database, and no other query keys or fragment
//     (so PGHOST/PGPORT/PGDATABASE/PGUSER fallbacks can never pick a different cluster);
//   - BEFORE connecting: the socket directory is not a symlink, is owned by the current uid, and is
//     not group/world-writable, and .s.PGSQL.<port> in it is a Unix socket owned by the current uid;
//   - after connecting, BEFORE any migration or write: inet_server_addr() IS NULL (Unix-socket
//     connection), the server port, current_database(), and current_user equal the URL's, and
//     pg_backend_pid() is a local "postgres" process owned by the current uid. A same-port SSH
//     forward to a remote server's loopback is therefore refused (it needs a TCP host).
//   - the database name starts with "ccm_improvement_proof" (refused before connecting), and on the
//     verified connection, BEFORE the launcher migrates anything, the database is empty or holds
//     only rows an earlier proof run wrote (proof-marked synthetic demo accounts with fixed display
//     names, "synthetic-proof-" memberships, improvement rows they own, migration bookkeeping).
//     Parent and launcher both run this check. It starts from catalog metadata alone: any foreign
//     table, foreign server, partitioned or inherited table, or row-level security is refused
//     before a single relation is read (a content probe on a parent would scan a foreign partition).
//     RESIDUAL RISK: this is a mitigation, not a
//     proof-owned cluster. A wrong database that is empty or proof-only and named
//     ccm_improvement_proof* is still accepted, and migrations would add the schema to it. Any
//     database holding a non-proof row is refused before the first migration statement.
// It passes that exact DATABASE_URL string to scripts/improvement-analysis-proof-server.ts, which
// re-runs the same guard itself (also when invoked directly), verifies a probe connection and then
// each migration connection before its first statement, requires the app to use the same URL, and
// only then builds the app and listens on 127.0.0.1 with an OS-assigned port (src/server.ts
// always binds 0.0.0.0). The parent verifies the reported bound address is 127.0.0.1 before
// seeding anything. All proof HTTP (API calls and health checks) goes through loopbackHttpRequest:
// node:http with a private per-request Agent straight to 127.0.0.1, never global fetch or the global
// agent, so an inherited HTTP_PROXY/NODE_USE_ENV_PROXY can never route the synthetic payloads or
// dev-auth headers through a proxy; any redirect is refused. Parent, migration runner, and app all
// use the same socket URL.
// It inserts synthetic demo accounts with fresh random UUIDs and per-account actor ids, so reruns
// never collide or accumulate memberships. It deletes nothing itself except in step 18c, which runs
// the server's own expired-event retention statement (the one scheduled maintenance runs) on the
// disposable DB to show receipt-anchored retention keeps a delivered 121-day-old backlog.
// No shebang: this file must stay importable by Vitest/vite-node.

import { spawn } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { Agent as HttpAgent, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  checkProofDatabaseContent,
  checkSocketDirectory,
  databaseNameFromUrl,
  guardEnvironment,
  parseProofDatabaseUrl,
  proofAccountDisplayNames,
  proofDatabaseIdentitySql,
  verifyConnectedDatabase
} from "./improvement-proof-db-guard.mjs";

export {
  ANALYSIS_RUN_LOCK_KEY,
  loopbackHttpRequest,
  proofApiRequest,
  proofHealthy,
  checkProofDatabaseContent,
  checkSocketDirectory,
  databaseNameFromUrl,
  guardEnvironment,
  parseProofDatabaseUrl,
  verifyConnectedDatabase
};

const [PROOF_ACCOUNT_NAME, PROOF_ISOLATION_ACCOUNT_NAME, PROOF_CANARY_ACCOUNT_NAME, PROOF_BACKLOG_ACCOUNT_NAME] = proofAccountDisplayNames;

const DUMMY_HASH_SECRET = "synthetic-local-proof-hash-secret-0000";
const SCHEMA_VERSION = "1.0.0";
const EVENT_SCHEMA = "ccm.improvementEvent.v1";
const BATCH_SCHEMA = "ccm.improvementEventBatch.v1";
const CANDIDATE_VERSION = "runtime.completion-guided.v1";
/** Must equal improvementAnalysisRunLockKey in src/platform/postgresImprovementStore.ts (unit-tested). */
const ANALYSIS_RUN_LOCK_KEY = "analysis-run";
const LISTENING_PREFIX = "IMPROVEMENT_PROOF_LISTENING ";
const DAY_MS = 24 * 60 * 60 * 1_000;

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
let baseUrl = null;

function pass(label, detail = "") {
  console.log(`PASS ${label}${detail ? ` - ${detail}` : ""}`);
}

function fail(label, detail = "") {
  failures += 1;
  console.log(`FAIL ${label}${detail ? ` - ${detail}` : ""}`);
}

function check(condition, label, detail = "") {
  if (condition) pass(label, detail);
  else fail(label, detail);
  return condition;
}

function refuse(message) {
  console.error(`REFUSED: ${message}`);
  process.exit(2);
}

function contributorHash(accountId, actorId) {
  return createHmac("sha256", DUMMY_HASH_SECRET)
    .update("improvement-v1\0")
    .update(accountId)
    .update("\0")
    .update(actorId)
    .digest("hex");
}

function canaryBucket(accountId, actorId) {
  return Number.parseInt(contributorHash(accountId, actorId).slice(0, 8), 16) % 100;
}

/** First synthetic actor id (embedding the account id) whose canary bucket satisfies `accept`. */
function syntheticActor(accountId, prefix, accept) {
  for (let index = 0; index < 10_000; index += 1) {
    const actorId = `${prefix}-${accountId}-${index}`;
    if (accept(canaryBucket(accountId, actorId))) return actorId;
  }
  return null;
}

/** Spawns the launcher directly with `databaseUrl` and resolves with its exit code (or null on timeout). */
function launcherExitCode(databaseUrl, timeoutMs = 60_000) {
  return new Promise((resolveExit) => {
    const child = startServer(databaseUrl);
    let listened = false;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      if (String(chunk).includes(LISTENING_PREFIX)) listened = true;
    });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      resolveExit({ code: null, listened });
    }, timeoutMs);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolveExit({ code, listened });
    });
  });
}

function syntheticUuid(label) {
  const hex = createHash("sha256").update(`improvement-proof:${label}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Synthetic events for `counts` runs. `occurredAt` defaults to five minutes ago; evidence that must
 * count for a served release is generated only AFTER the contributor's assignment and passes an
 * explicit later timestamp (a counted run must occur inside the assignment + release window).
 */
function syntheticEvents(accountId, cohort, configurationVersion, counts, occurredAt = new Date(Date.now() - 5 * 60 * 1_000).toISOString()) {
  const events = [];
  const add = (eventType, runIndex, stage) =>
    events.push({
      schemaVersion: EVENT_SCHEMA,
      eventId: syntheticUuid(`${accountId}:${cohort}:${configurationVersion}:event:${events.length}`),
      workflowRunId: syntheticUuid(`${accountId}:${cohort}:${configurationVersion}:run:${runIndex}`),
      occurredAt,
      appSurface: "web",
      workflow: "case_management",
      stage,
      eventType,
      appVersion: "0.1.0",
      buildVersion: "1",
      configurationVersion
    });
  for (let index = 0; index < counts.started; index += 1) add("workflow_started", index, "capture");
  for (let index = 0; index < counts.completed; index += 1) add("workflow_completed", index, "human_check");
  for (let index = 0; index < counts.succeeded; index += 1) add("sync_succeeded", index, "transport");
  for (let index = 0; index < (counts.abandoned ?? 0); index += 1) add("workflow_abandoned", index, "human_check");
  return events;
}

/**
 * Direct loopback HTTP transport for every proof request. Accepts only a 127.0.0.1 target with an
 * explicit port (no userinfo), connects with node:http and a fresh Agent that has no proxyEnv, so no
 * proxy setting (HTTP_PROXY, NO_PROXY, NODE_USE_ENV_PROXY, --use-env-proxy) can apply: unlike global
 * fetch and http.globalAgent, which honor them when environment-proxy support is enabled. Never
 * follows redirects; a 3xx rejects, like fetch's redirect: "error".
 * Resolves with { status, text }.
 */
function loopbackHttpRequest(url, { method = "GET", headers = {}, body, timeoutMs = 30_000 } = {}) {
  const target = new URL(url);
  if (
    target.protocol !== "http:" ||
    target.hostname !== "127.0.0.1" ||
    target.port === "" ||
    target.username !== "" ||
    target.password !== "" ||
    target.hash !== ""
  ) {
    return Promise.reject(new Error("proof HTTP refused: target must be 127.0.0.1 with an explicit port"));
  }
  const port = Number(target.port);
  const payload = body === undefined ? undefined : Buffer.from(body, "utf8");
  return new Promise((resolveResponse, rejectResponse) => {
    const agent = new HttpAgent({ keepAlive: false, maxSockets: 1 });
    const request = httpRequest(
      {
        agent,
        host: "127.0.0.1",
        family: 4,
        port,
        method,
        path: `${target.pathname}${target.search}`,
        headers: {
          ...headers,
          host: `127.0.0.1:${port}`,
          ...(payload === undefined ? {} : { "content-length": String(payload.length) })
        }
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("error", rejectResponse);
        response.on("end", () => {
          agent.destroy();
          const status = response.statusCode ?? 0;
          if (status >= 300 && status < 400) {
            rejectResponse(new Error(`proof HTTP refused a redirect (${status})`));
            return;
          }
          resolveResponse({ status, text: Buffer.concat(chunks).toString("utf8") });
        });
      }
    );
    request.setTimeout(timeoutMs, () => request.destroy(new Error("proof HTTP request timed out")));
    request.on("error", (error) => {
      agent.destroy();
      rejectResponse(error);
    });
    request.end(payload);
  });
}

async function proofApiRequest(base, method, path, { user, role = "admin", body } = {}) {
  const headers = {};
  if (user) {
    headers["x-dev-user"] = user;
    headers["x-dev-role"] = role;
  }
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await loopbackHttpRequest(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let json = null;
  try {
    json = JSON.parse(response.text);
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

async function proofHealthy(base) {
  try {
    const response = await loopbackHttpRequest(`${base}/health`, { timeoutMs: 1_000 });
    return response.status === 200;
  } catch {
    return false;
  }
}

function api(method, path, options = {}) {
  return proofApiRequest(baseUrl, method, path, options);
}

function healthy() {
  return proofHealthy(baseUrl);
}

function startServer(databaseUrl) {
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? tmpdir(),
    // Nothing the launcher imports loads dotenv (tests/improvementAnalysisLocalProof.test.ts proves a
    // cwd .env is ignored); this is belt-and-braces for anything that might in future.
    DOTENV_CONFIG_PATH: join(tmpdir(), `ccm-improvement-proof-no-env-${randomUUID()}`),
    DOTENV_CONFIG_QUIET: "true",
    IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes",
    NODE_ENV: "development",
    PORT: "0",
    DATABASE_URL: databaseUrl,
    DEV_AUTH_ENABLED: "true",
    AUTH_MODE: "token",
    SYNC_API_TOKEN: "",
    RUN_MIGRATIONS_ON_START: "true",
    SEED_SYNTHETIC_DATA: "false",
    IMPROVEMENT_SYSTEM_ENABLED: "true",
    IMPROVEMENT_HASH_SECRET: DUMMY_HASH_SECRET,
    CORS_ORIGIN: "http://localhost:5173",
    LOG_LEVEL: "warn"
  };
  return spawn(join(backendRoot, "node_modules", ".bin", "tsx"), ["scripts/improvement-analysis-proof-server.ts"], {
    cwd: backendRoot,
    env,
    stdio: ["ignore", "pipe", "inherit"]
  });
}

/** Resolves with the launcher's reported bound address, or null on exit/timeout. */
function waitForListening(child, timeoutMs = 90_000) {
  return new Promise((resolveListening) => {
    let buffer = "";
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveListening(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.startsWith(LISTENING_PREFIX)) {
          try {
            finish(JSON.parse(line.slice(LISTENING_PREFIX.length)));
          } catch {
            finish(null);
          }
        } else if (line.trim()) {
          console.log(`[proof-server] ${line}`);
        }
      }
    });
    child.once("exit", () => finish(null));
  });
}

async function insertAccount(client, accountId, displayName, userId, role) {
  await client.query(
    `INSERT INTO caseproof_accounts (id, kind, display_name, environment, synthetic, status, created_at, updated_at)
     VALUES ($1, 'demo', $2, 'test', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
    [accountId, displayName]
  );
  await client.query(
    `INSERT INTO caseproof_account_memberships (
       id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at
     ) VALUES ($1, $2, 'demo', TRUE, $3, $4, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
    [randomUUID(), accountId, userId, role]
  );
}

/** One already-expired synthetic event row (occurred 100 days ago) in the given account. */
async function insertExpiredEvent(client, accountId) {
  const eventId = randomUUID();
  const occurredAt = new Date(Date.now() - 100 * DAY_MS).toISOString();
  await client.query(
    `INSERT INTO improvement_events (
       account_id, account_kind, synthetic, event_id, workflow_run_id, event_fingerprint,
       occurred_at, expires_at, contributor_hash, role_class, app_surface, workflow, stage, event_type,
       app_version, build_version, configuration_version
     ) VALUES ($1, 'demo', TRUE, $2, $3, $4, $5::timestamptz, $5::timestamptz + INTERVAL '90 days', $6,
               'operator', 'web', 'case_management', 'capture', 'workflow_started', '0.1.0', '1', 'builtin.v1')`,
    [accountId, eventId, randomUUID(), "0".repeat(64), occurredAt, "1".repeat(64)]
  );
  return eventId;
}

async function postEvents(user, events) {
  let accepted = 0;
  let allAccepted = true;
  let batches = 0;
  for (let index = 0; index < events.length; index += 100) {
    const response = await api("POST", "/v1/improvement/events/batch", {
      user,
      body: { schemaVersion: BATCH_SCHEMA, events: events.slice(index, index + 100) }
    });
    batches += 1;
    allAccepted &&= response.status === 202;
    accepted += response.json?.accepted ?? 0;
  }
  return { accepted, allAccepted, batches };
}

function releaseBody(candidateId, revision, stage, releaseId) {
  return {
    schemaVersion: SCHEMA_VERSION,
    releaseId,
    candidateId,
    stage,
    expectedCandidateRevision: revision,
    expiresAt: new Date(Date.now() + 60 * DAY_MS).toISOString()
  };
}

/**
 * DEV-ONLY BOOTSTRAP (disposable DB only): inserts a synthetic-evaluation dataset/receipt/candidate
 * for CANDIDATE_VERSION. The candidate configuration row must already exist (an analysis run writes it).
 */
async function seedSyntheticEvaluationCandidate(db, accountId) {
  const seedDatasetId = randomUUID();
  const seedReceiptId = randomUUID();
  const seedCandidateId = randomUUID();
  const seedExpiresAt = new Date(Date.now() + 80 * DAY_MS).toISOString();
  await db.query("BEGIN");
  try {
    await db.query(
      `INSERT INTO improvement_evaluation_datasets (account_id, account_kind, synthetic, dataset_id, dataset_version, data_posture, fixture_count, status)
       VALUES ($1, 'demo', TRUE, $2, 'proof-synthetic-evaluation.v1', 'synthetic', 120, 'frozen')`,
      [accountId, seedDatasetId]
    );
    await db.query(
      `INSERT INTO improvement_evaluation_receipts (
         account_id, account_kind, synthetic, receipt_id, dataset_id, baseline_version, candidate_version, target_metric,
         baseline_metric_basis_points, candidate_metric_basis_points, sample_count, hard_gate_status, data_quality_status,
         correction_regression_status, rework_regression_status, error_regression_status, abandonment_regression_status
       ) VALUES ($1, 'demo', TRUE, $2, $3, 'builtin.v1', $4, 'completion_rate', 7333, 9545, 120,
                 'passed', 'clear', 'clear', 'clear', 'clear', 'clear')`,
      [accountId, seedReceiptId, seedDatasetId, CANDIDATE_VERSION]
    );
    // The candidate configuration row already exists (an earlier analysis run in this account wrote it).
    await db.query(
      `INSERT INTO improvement_candidates (
         account_id, account_kind, synthetic, candidate_id, evaluation_receipt_id, observed_problem_code, hypothesis_code,
         change_kind, target_metric, risk_class, baseline_config_version, candidate_config_version, rollback_config_version,
         baseline_metric_basis_points, candidate_metric_basis_points, sample_count, hard_gate_status, data_quality_status,
         correction_regression_status, rework_regression_status, error_regression_status, abandonment_regression_status, expires_at
       ) VALUES ($1, 'demo', TRUE, $2, $3, 'low_completion', 'guided_presentation', 'runtime_configuration', 'completion_rate',
                 'nonclinical_runtime', 'builtin.v1', $4, 'builtin.v1', 7333, 9545, 120, 'passed', 'clear', 'clear', 'clear',
                 'clear', 'clear', $5)`,
      [accountId, seedCandidateId, seedReceiptId, CANDIDATE_VERSION, seedExpiresAt]
    );
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
  return seedCandidateId;
}

async function main() {
  const refusal = guardEnvironment();
  if (refusal) refuse(refusal);
  const databaseUrl = process.env.DATABASE_URL;

  console.log("Synthetic improvement analysis local proof (disposable DB only).");

  // 0. Verify the database BEFORE the server child runs migrations or anything is written.
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const dbRefusal = await verifyConnectedDatabase(db, databaseUrl);
  if (dbRefusal) {
    await db.end().catch(() => undefined);
    refuse(dbRefusal);
  }
  const where = await db.query(proofDatabaseIdentitySql);
  pass("0 database is local and matches the URL", JSON.stringify(where.rows[0]));
  const contentRefusal = await checkProofDatabaseContent(db);
  if (contentRefusal) {
    await db.end().catch(() => undefined);
    refuse(contentRefusal);
  }
  pass("0a database is empty or holds only rows from earlier proof runs (checked before any migration)");

  // 0b. The launcher guards itself when invoked directly: a socket URL without an explicit port is
  //     refused (exit 2) before it opens any connection, migrates, or listens.
  const noPortUrl = new URL(databaseUrl);
  noPortUrl.searchParams.delete("port");
  const direct = await launcherExitCode(noPortUrl.toString());
  check(
    direct.code === 2 && !direct.listened,
    "0b launcher invoked directly refuses a socket URL without an explicit port (no migration, no listener)",
    `exit ${direct.code}`
  );

  // 0c. A TCP loopback endpoint (what a same-port SSH forward looks like) for the same port, user,
  //     and database is refused by the launcher before any connection or write. Built field by
  //     field so no credentialed URL literal appears in source.
  const parts = parseProofDatabaseUrl(databaseUrl);
  const tcpUrl = new URL("postgres://127.0.0.1");
  tcpUrl.port = parts.port;
  tcpUrl.username = parts.user;
  tcpUrl.password = new URL(databaseUrl).searchParams.get("password") ?? "";
  tcpUrl.pathname = `/${encodeURIComponent(parts.database)}`;
  const tcpRefusal = guardEnvironment({ ...process.env, DATABASE_URL: tcpUrl.toString() });
  const tcpDirect = await launcherExitCode(tcpUrl.toString());
  check(
    /TCP/u.test(tcpRefusal ?? "") && tcpDirect.code === 2 && !tcpDirect.listened,
    "0c TCP loopback URL for the same port/user/db refused by parent guard and by the launcher (no connection, no listener)",
    `parent: ${tcpRefusal}; launcher exit ${tcpDirect.code}`
  );

  // 0d. Another database on the same private socket (the wrong-database mistake) is refused by
  //     name before any connection, by the parent guard and by the launcher invoked directly.
  const otherDbUrl = new URL(databaseUrl);
  otherDbUrl.pathname = "/postgres";
  const otherDbRefusal = guardEnvironment({ ...process.env, DATABASE_URL: otherDbUrl.toString() });
  const otherDbDirect = await launcherExitCode(otherDbUrl.toString());
  check(
    /must start with ccm_improvement_proof/u.test(otherDbRefusal ?? "") && otherDbDirect.code === 2 && !otherDbDirect.listened,
    "0d a non-proof database name on the same socket refused by parent guard and by the launcher (no connection, no listener)",
    `parent: ${otherDbRefusal}; launcher exit ${otherDbDirect.code}`
  );

  const server = startServer(databaseUrl);
  const stopServer = () => {
    if (server.exitCode === null) server.kill("SIGTERM");
  };
  process.on("exit", stopServer);

  try {
    // 1. Proof listener bound to 127.0.0.1 only (verified before any seeding).
    const bound = await waitForListening(server);
    if (
      !check(
        bound !== null && bound.address === "127.0.0.1" && bound.family === "IPv4" && Number.isInteger(bound.port) && bound.port > 0,
        "1a proof listener bound to 127.0.0.1 on an OS-assigned port",
        JSON.stringify(bound)
      )
    ) {
      return;
    }
    baseUrl = `http://127.0.0.1:${bound.port}`;
    if (!check(await healthy(), "1b server healthy", baseUrl)) return;

    // 2. Flag on: route answers (not the disabled 404).
    const probe = await api("GET", "/v1/improvement/config");
    check(probe.status !== 404, "2 improvement routes enabled", `GET /config without membership -> ${probe.status}`);

    // 3. Synthetic account + owner whose contributor bucket is inside the 10% canary. Actor ids
    //    embed the fresh account id so a rerun never gives one actor a second membership.
    const accountId = randomUUID();
    let admin = null;
    for (let index = 0; index < 10_000 && !admin; index += 1) {
      const candidateUser = `synthetic-proof-admin-${accountId}-${index}`;
      if (canaryBucket(accountId, candidateUser) < 10) admin = candidateUser;
    }
    if (!check(admin !== null, "3a synthetic canary admin found")) return;
    await insertAccount(db, accountId, PROOF_ACCOUNT_NAME, admin, "owner");
    pass("3b synthetic demo account and owner membership inserted", `bucket ${canaryBucket(accountId, admin)}`);

    // Second synthetic account: operator (for role denial + isolation) and one EXPIRED event row
    // that the analysis must not delete.
    const otherAccountId = randomUUID();
    const operator = `synthetic-proof-operator-${otherAccountId}`;
    await insertAccount(db, otherAccountId, PROOF_ISOLATION_ACCOUNT_NAME, operator, "operator");
    const expiredEventId = await insertExpiredEvent(db, otherAccountId);
    pass("3c second synthetic account with operator and one expired event row inserted");

    const runAnalysis = () => api("POST", "/v1/improvement/admin/analysis-runs", { user: admin, body: { schemaVersion: SCHEMA_VERSION } });

    // 4. Empty account -> no_data.
    const empty = await runAnalysis();
    check(empty.status === 200 && empty.json?.status === "no_data", "4 empty analysis -> no_data", `${empty.status} ${empty.json?.status}`);

    // 5. 515 synthetic events in 6 batches; the 235 candidate-version events are UNASSIGNED client
    //    claims (no release of that configuration exists yet).
    const firstEvents = [
      ...syntheticEvents(accountId, "pre", "builtin.v1", { started: 150, completed: 110, succeeded: 20 }),
      ...syntheticEvents(accountId, "pre", CANDIDATE_VERSION, { started: 110, completed: 105, succeeded: 20 })
    ];
    const posted = await postEvents(admin, firstEvents);
    check(
      posted.allAccepted && posted.accepted === 515 && posted.batches === 6,
      "5 posted 515 events in 6 batches (candidate-version events unassigned)",
      `accepted ${posted.accepted}`
    );

    // 6. Retry batch 1 -> all duplicates; summary still 515.
    const retry = await api("POST", "/v1/improvement/events/batch", {
      user: admin,
      body: { schemaVersion: BATCH_SCHEMA, events: firstEvents.slice(0, 100) }
    });
    check(
      retry.status === 202 && retry.json?.accepted === 0 && retry.json?.duplicates === 100,
      "6a retried batch is deduplicated",
      `accepted ${retry.json?.accepted} duplicates ${retry.json?.duplicates}`
    );
    const summary = await api("GET", "/v1/improvement/summary", { user: admin });
    check(summary.json?.totalEventCount === 515, "6b summary not double counted", `totalEventCount ${summary.json?.totalEventCount}`);

    // 7. Analysis over unassigned candidate-version events -> candidate recorded but NOT releasable.
    const unverified = await runAnalysis();
    const unverifiedCandidate = unverified.json?.candidate;
    check(
      unverified.status === 201 &&
        unverified.json?.status === "candidate_created" &&
        unverified.json?.opportunity?.selectedProblem === "low_completion" &&
        unverified.json?.candidateEvidence?.verification === "unverified" &&
        unverified.json?.candidateEvidence?.excludedUnverifiedWorkflows === 110 &&
        unverifiedCandidate?.hardGateStatus === "not_evaluated" &&
        unverifiedCandidate?.releasable === false &&
        unverifiedCandidate?.notReleasableReason === "candidate_evidence_unverified" &&
        unverified.json?.released === false,
      "7a unassigned candidate-version events -> unreleasable candidate (hard gate not_evaluated)",
      `${unverified.status} ${unverified.json?.status} ${unverifiedCandidate?.notReleasableReason}`
    );
    console.log(JSON.stringify(unverified.json, null, 2));
    if (!unverifiedCandidate) return;
    const rerunUnverified = await runAnalysis();
    check(
      rerunUnverified.status === 200 &&
        rerunUnverified.json?.status === "candidate_existing" &&
        rerunUnverified.json?.candidate?.candidateId === unverifiedCandidate.candidateId,
      "7b rerun returns the same candidate",
      `${rerunUnverified.status} ${rerunUnverified.json?.status}`
    );
    const expiredStillThere = await db.query(
      "SELECT COUNT(*)::int AS rows FROM improvement_events WHERE account_id = $1 AND event_id = $2",
      [otherAccountId, expiredEventId]
    );
    check(expiredStillThere.rows[0].rows === 1, "7c analysis did not delete the other account's expired event row");
    const unverifiedRelease = await api("POST", "/v1/improvement/admin/releases", {
      user: admin,
      body: releaseBody(unverifiedCandidate.candidateId, unverifiedCandidate.revision, "synthetic", randomUUID())
    });
    check(unverifiedRelease.status === 409, "7d release route rejects the unverified candidate", String(unverifiedRelease.status));
    console.log("NOTE: createRelease still runs the pre-existing global retention; the expired row above may be pruned from here on.");

    // 8. DEV-ONLY BOOTSTRAP (disposable DB only): no code path produces a trusted synthetic fixture
    //    evaluation receipt today, so the proof inserts one directly to start the human ladder.
    console.log("!!! DEV-ONLY SHORTCUT: inserting a synthetic-evaluation dataset/receipt/candidate on the disposable DB !!!");
    const seedCandidateId = await seedSyntheticEvaluationCandidate(db, accountId);
    pass("8 synthetic-evaluation candidate seeded (dev-only shortcut)", seedCandidateId);

    // 9. Human synthetic release; synthetic is never served.
    const syntheticReleaseId = randomUUID();
    const syntheticRelease = await api("POST", "/v1/improvement/admin/releases", {
      user: admin,
      body: releaseBody(seedCandidateId, 1, "synthetic", syntheticReleaseId)
    });
    check(syntheticRelease.status === 201, "9a synthetic release created", String(syntheticRelease.status));
    const configAfterSynthetic = await api("GET", "/v1/improvement/config", { user: admin });
    check(configAfterSynthetic.json?.configVersion === "builtin.v1", "9b synthetic stage is not served");

    // 10. DEV-ONLY CLOCK SHORTCUT (disposable DB only): backdate the synthetic stage 15 days so the
    //     14-day gate can be exercised now. Never do this anywhere else.
    console.log("!!! DEV-ONLY SHORTCUT: backdating the synthetic release stage_started_at by 15 days on the disposable DB !!!");
    const backdated = await db.query(
      `UPDATE improvement_releases SET stage_started_at = stage_started_at - INTERVAL '15 days'
       WHERE account_id = $1 AND release_id = $2 RETURNING release_id`,
      [accountId, syntheticReleaseId]
    );
    check(backdated.rows.length === 1, "10 synthetic stage backdated (dev-only shortcut)");

    // 11. Human 10% canary release; the canary admin now gets the released config.
    const canaryReleaseId = randomUUID();
    const canaryRelease = await api("POST", "/v1/improvement/admin/releases", {
      user: admin,
      body: releaseBody(seedCandidateId, 1, "percent_10", canaryReleaseId)
    });
    check(canaryRelease.status === 201, "11a percent_10 release created", String(canaryRelease.status));
    // DEV-ONLY CLOCK SHORTCUT (disposable DB only): start the canary stage 10 minutes earlier so a
    // workflow can fall INSIDE the release window yet BEFORE the contributor's assignment (12a).
    console.log("!!! DEV-ONLY SHORTCUT: backdating the percent_10 release stage_started_at by 10 minutes on the disposable DB !!!");
    const canaryBackdated = await db.query(
      `UPDATE improvement_releases SET stage_started_at = stage_started_at - INTERVAL '10 minutes'
       WHERE account_id = $1 AND release_id = $2 RETURNING release_id`,
      [accountId, canaryReleaseId]
    );
    check(canaryBackdated.rows.length === 1, "11a' percent_10 stage backdated 10 minutes (dev-only shortcut)");
    const served = await api("GET", "/v1/improvement/config", { user: admin });
    check(
      served.json?.source === "release" &&
        served.json?.configVersion === CANDIDATE_VERSION &&
        served.json?.workflowPresentation === "guided" &&
        served.json?.activeReleaseId === canaryReleaseId,
      "11b GET /config serves the released candidate to the canary actor",
      `${served.json?.source} ${served.json?.configVersion}`
    );

    const assignmentA = await db.query(
      `SELECT assigned_at, (SELECT stage_started_at FROM improvement_releases WHERE account_id = $1 AND release_id = $2) AS stage_started_at
       FROM improvement_canary_assignments
       WHERE account_id = $1 AND release_id = $2 AND contributor_hash = $3 AND assigned = TRUE`,
      [accountId, canaryReleaseId, contributorHash(accountId, admin)]
    );
    const assignedAtA = assignmentA.rows[0]?.assigned_at ?? null;
    if (!check(assignedAtA instanceof Date, "11c canary admin assignment recorded when the release was served", String(assignedAtA))) return;

    // 12a. PRE-ASSIGNMENT workflows uploaded AFTER the assignment: they occurred five minutes before
    //      the assignment (inside the backdated release window), are received now, and must not count.
    const preAssignedAt = new Date(assignedAtA.getTime() - 5 * 60 * 1_000);
    const preAssignmentEvents = syntheticEvents(accountId, "pre-assignment", CANDIDATE_VERSION, { started: 110, completed: 105, succeeded: 20 }, preAssignedAt.toISOString());
    const postedPre = await postEvents(admin, preAssignmentEvents);
    const preAssigned = await runAnalysis();
    check(
      postedPre.allAccepted &&
        postedPre.accepted === 235 &&
        preAssignedAt.getTime() > assignmentA.rows[0].stage_started_at.getTime() &&
        // Zero counted candidate evidence plans the same unreleasable candidate as 7a, so the run
        // reuses it (candidate_existing); either way it must stay unreleasable.
        [200, 201].includes(preAssigned.status) &&
        preAssigned.json?.candidateEvidence?.verification === "served_release" &&
        preAssigned.json?.candidateEvidence?.verifiedCompletedWorkflows === 0 &&
        preAssigned.json?.candidateEvidence?.excludedUnverifiedWorkflows === 220 &&
        preAssigned.json?.candidate?.hardGateStatus === "not_evaluated" &&
        preAssigned.json?.candidate?.releasable === false &&
        preAssigned.json?.released === false,
      "12a pre-assignment workflows (inside the release window, before assignment) uploaded after assignment: excluded, candidate NOT releasable",
      `${preAssigned.status} ${preAssigned.json?.status} ${preAssigned.json?.candidate?.notReleasableReason}`
    );
    console.log(JSON.stringify(preAssigned.json?.candidateEvidence));
    const preAssignedRelease = await api("POST", "/v1/improvement/admin/releases", {
      user: admin,
      body: releaseBody(preAssigned.json?.candidate?.candidateId, preAssigned.json?.candidate?.revision, "synthetic", randomUUID())
    });
    check(preAssignedRelease.status === 409, "12b release route rejects the pre-assignment-evidence candidate", String(preAssignedRelease.status));

    // 12c. The positive fixture is generated only AFTER the assignment: these runs occur after it
    //      (and inside the release window) and are received after it.
    const afterAssignment = new Date(Math.max(Date.now(), assignedAtA.getTime() + 1));
    const servedEvents = syntheticEvents(accountId, "served", CANDIDATE_VERSION, { started: 110, completed: 105, succeeded: 20 }, afterAssignment.toISOString());
    const postedServed = await postEvents(admin, servedEvents);
    check(
      postedServed.allAccepted && postedServed.accepted === 235,
      "12c posted 235 candidate-version events generated after the assignment",
      `accepted ${postedServed.accepted}, occurredAt ${afterAssignment.toISOString()} > assigned_at ${assignedAtA.toISOString()}`
    );

    // 13. Analysis -> server-verified, releasable candidate; never released by the analysis.
    const verified = await runAnalysis();
    const verifiedCandidate = verified.json?.candidate;
    check(
      verified.status === 201 &&
        verified.json?.status === "candidate_created" &&
        verified.json?.comparison?.status === "passed" &&
        verified.json?.candidateEvidence?.verification === "served_release" &&
        verified.json?.candidateEvidence?.verifiedCompletedWorkflows === 105 &&
        verified.json?.candidateEvidence?.excludedUnverifiedWorkflows === 220 &&
        verifiedCandidate?.hardGateStatus === "passed" &&
        verifiedCandidate?.releasable === true &&
        verifiedCandidate?.candidateId !== seedCandidateId &&
        verified.json?.released === false,
      "13a served-release-verified evidence -> releasable candidate, seeded candidate not reused, nothing released",
      `${verified.status} ${verified.json?.status}`
    );
    console.log(JSON.stringify(verified.json, null, 2));
    const rerunVerified = await runAnalysis();
    check(
      rerunVerified.status === 200 &&
        rerunVerified.json?.status === "candidate_existing" &&
        rerunVerified.json?.candidate?.candidateId === verifiedCandidate?.candidateId,
      "13b rerun returns the same verified candidate",
      `${rerunVerified.status} ${rerunVerified.json?.status}`
    );
    const counts = await db.query(
      `SELECT
         (SELECT COUNT(*) FROM improvement_candidates WHERE account_id = $1)::int AS candidates,
         (SELECT COUNT(*) FROM improvement_evaluation_receipts WHERE account_id = $1)::int AS receipts,
         (SELECT COUNT(*) FROM improvement_evaluation_datasets WHERE account_id = $1 AND data_posture = 'synthetic' AND status = 'frozen')::int AS datasets,
         (SELECT COUNT(*) FROM improvement_releases WHERE account_id = $1)::int AS releases,
         (SELECT COUNT(*) FROM improvement_releases WHERE account_id = $1 AND candidate_id <> $2)::int AS analysis_releases`,
      [accountId, seedCandidateId]
    );
    check(
      JSON.stringify(counts.rows[0]) === JSON.stringify({ candidates: 3, receipts: 3, datasets: 3, releases: 2, analysis_releases: 0 }),
      "13c 3 candidates (unverified/pre-assignment, seeded, verified), 3 synthetic frozen datasets, 2 human releases, 0 by analysis",
      JSON.stringify(counts.rows[0])
    );

    // 14. Negative: operator in the second account is denied for its ROLE and sees builtin.
    const denied = await api("POST", "/v1/improvement/admin/analysis-runs", {
      user: operator,
      body: { schemaVersion: SCHEMA_VERSION }
    });
    check(
      denied.status === 403 && denied.json?.error === "account_admin_required",
      "14a operator cannot trigger analysis (account_admin_required)",
      `${denied.status} ${denied.json?.error}`
    );
    const isolated = await api("GET", "/v1/improvement/config", { user: operator, role: "operator" });
    check(isolated.json?.configVersion === "builtin.v1", "14b other account still builtin (isolation)");
    const otherCandidates = await db.query("SELECT COUNT(*)::int AS rows FROM improvement_candidates WHERE account_id = $1", [otherAccountId]);
    check(otherCandidates.rows[0].rows === 0, "14c other account has no candidates");

    // 15. Evidence trust, account B (real SQL): during an ACTIVE 10% canary, an UNASSIGNED
    //     contributor's candidate-version runs are not counted; then, after a ROLLBACK, even the
    //     ASSIGNED canary contributor's newly received runs are not counted. Both leave the analysis
    //     candidate unreleasable.
    const canaryAccountId = randomUUID();
    const canaryOwner = syntheticActor(canaryAccountId, "synthetic-proof-canary-owner", (bucket) => bucket < 10);
    const outsider = syntheticActor(canaryAccountId, "synthetic-proof-outsider", (bucket) => bucket >= 25);
    if (!check(canaryOwner !== null && outsider !== null, "15a account B canary owner and non-canary operator found")) return;
    await insertAccount(db, canaryAccountId, PROOF_CANARY_ACCOUNT_NAME, canaryOwner, "owner");
    await db.query(
      `INSERT INTO caseproof_account_memberships (
         id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at
       ) VALUES ($1, $2, 'demo', TRUE, $3, 'operator', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [randomUUID(), canaryAccountId, outsider]
    );
    const runAnalysisB = () =>
      api("POST", "/v1/improvement/admin/analysis-runs", { user: canaryOwner, body: { schemaVersion: SCHEMA_VERSION } });
    const baselineB = await postEvents(canaryOwner, syntheticEvents(canaryAccountId, "baseline", "builtin.v1", { started: 150, completed: 110, succeeded: 20 }));
    const firstB = await runAnalysisB();
    check(
      baselineB.allAccepted && baselineB.accepted === 280 && firstB.json?.opportunity?.proposedConfigVersion === CANDIDATE_VERSION,
      "15b account B baseline posted; analysis proposes the candidate version (writes its configuration row)",
      `${firstB.status} ${firstB.json?.status}`
    );
    console.log("!!! DEV-ONLY SHORTCUT (account B): seeding a synthetic-evaluation candidate and backdating its synthetic stage !!!");
    const seedB = await seedSyntheticEvaluationCandidate(db, canaryAccountId);
    const syntheticB = randomUUID();
    const syntheticBRelease = await api("POST", "/v1/improvement/admin/releases", {
      user: canaryOwner,
      body: releaseBody(seedB, 1, "synthetic", syntheticB)
    });
    await db.query(
      `UPDATE improvement_releases SET stage_started_at = stage_started_at - INTERVAL '15 days'
       WHERE account_id = $1 AND release_id = $2`,
      [canaryAccountId, syntheticB]
    );
    const canaryB = randomUUID();
    const canaryBRelease = await api("POST", "/v1/improvement/admin/releases", {
      user: canaryOwner,
      body: releaseBody(seedB, 1, "percent_10", canaryB)
    });
    check(
      syntheticBRelease.status === 201 && canaryBRelease.status === 201,
      "15c account B human ladder: synthetic then percent_10 release active",
      `${syntheticBRelease.status} ${canaryBRelease.status}`
    );
    const ownerConfig = await api("GET", "/v1/improvement/config", { user: canaryOwner });
    const outsiderConfig = await api("GET", "/v1/improvement/config", { user: outsider, role: "operator" });
    const assignments = await db.query(
      `SELECT contributor_hash FROM improvement_canary_assignments WHERE account_id = $1 AND release_id = $2 AND assigned = TRUE`,
      [canaryAccountId, canaryB]
    );
    const assignedHashes = assignments.rows.map((row) => String(row.contributor_hash).trim());
    check(
      ownerConfig.json?.activeReleaseId === canaryB &&
        outsiderConfig.json?.configVersion === "builtin.v1" &&
        assignedHashes.length === 1 &&
        assignedHashes[0] === contributorHash(canaryAccountId, canaryOwner) &&
        !assignedHashes.includes(contributorHash(canaryAccountId, outsider)),
      "15d canary owner served + assigned; outsider served builtin.v1 and NOT assigned",
      `${ownerConfig.json?.configVersion} / ${outsiderConfig.json?.configVersion}, ${assignedHashes.length} assignment(s)`
    );

    const outsiderPosted = await postEvents(
      outsider,
      syntheticEvents(canaryAccountId, "outsider", CANDIDATE_VERSION, { started: 110, completed: 105, succeeded: 20 })
    );
    const duringCanary = await runAnalysisB();
    check(
      outsiderPosted.allAccepted &&
        outsiderPosted.accepted === 235 &&
        [200, 201].includes(duringCanary.status) &&
        duringCanary.json?.candidateEvidence?.verification === "served_release" &&
        duringCanary.json?.candidateEvidence?.verifiedCompletedWorkflows === 0 &&
        duringCanary.json?.candidateEvidence?.excludedUnverifiedWorkflows === 110 &&
        duringCanary.json?.candidate?.hardGateStatus === "not_evaluated" &&
        duringCanary.json?.candidate?.releasable === false &&
        duringCanary.json?.released === false,
      "15e unassigned contributor during the active canary: 110 runs excluded, candidate NOT releasable",
      `${duringCanary.status} ${duringCanary.json?.status} ${duringCanary.json?.candidate?.notReleasableReason}`
    );
    console.log(JSON.stringify(duringCanary.json?.candidateEvidence));

    // 16. Roll the canary back, then the ASSIGNED owner's client keeps labeling runs with the
    //     rolled-back version. Received after the rollback, they must not count.
    const rollbackB = await api("POST", "/v1/improvement/admin/rollbacks", {
      user: canaryOwner,
      body: {
        schemaVersion: SCHEMA_VERSION,
        rollbackId: randomUUID(),
        releaseId: canaryB,
        expectedReleaseRevision: 1,
        targetConfigVersion: "builtin.v1",
        reasonCode: "owner_stop"
      }
    });
    const afterRollbackConfig = await api("GET", "/v1/improvement/config", { user: canaryOwner });
    check(
      rollbackB.status === 201 && afterRollbackConfig.json?.configVersion === "builtin.v1",
      "16a percent_10 release rolled back; owner now served builtin.v1",
      `${rollbackB.status} ${afterRollbackConfig.json?.configVersion}`
    );
    // Generated after the rollback, so they occur after the assignment: only the window end excludes them.
    const ownerPosted = await postEvents(
      canaryOwner,
      syntheticEvents(canaryAccountId, "after-rollback", CANDIDATE_VERSION, { started: 110, completed: 105, succeeded: 20 }, new Date().toISOString())
    );
    const afterRollback = await runAnalysisB();
    check(
      ownerPosted.allAccepted &&
        ownerPosted.accepted === 235 &&
        [200, 201].includes(afterRollback.status) &&
        afterRollback.json?.candidateEvidence?.verifiedCompletedWorkflows === 0 &&
        afterRollback.json?.candidateEvidence?.excludedUnverifiedWorkflows === 220 &&
        afterRollback.json?.candidate?.hardGateStatus === "not_evaluated" &&
        afterRollback.json?.candidate?.releasable === false &&
        afterRollback.json?.released === false,
      "16b assigned contributor's runs received after the rollback: excluded (220 total), candidate NOT releasable",
      `${afterRollback.status} ${afterRollback.json?.status} ${afterRollback.json?.candidate?.notReleasableReason}`
    );
    console.log(JSON.stringify(afterRollback.json?.candidateEvidence));
    const releasedB = await db.query(
      `SELECT COUNT(*)::int AS rows FROM improvement_releases WHERE account_id = $1 AND candidate_id <> $2`,
      [canaryAccountId, seedB]
    );
    check(releasedB.rows[0].rows === 0, "16c account B: no analysis candidate was ever released");

    // 17. Overlapping-run serialization on real PostgreSQL (account A). The proof's own session holds
    //     the account analysis-run advisory lock, standing in for a run paused between its snapshot
    //     and its write. A concurrent HTTP analysis run must WAIT on that lock before reading; the
    //     regression events posted meanwhile must be in its snapshot once the lock is released; and
    //     the earlier passing candidate (13a) must then be superseded and refused by the release route.
    await db.query("BEGIN");
    let lockReleased = false;
    const releaseProofLock = async () => {
      if (lockReleased) return;
      lockReleased = true;
      await db.query("COMMIT");
    };
    try {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1::text), hashtext($2::text))", [accountId, ANALYSIS_RUN_LOCK_KEY]);
      let overlappingSettled = false;
      const overlapping = runAnalysis().finally(() => {
        overlappingSettled = true;
      });
      let waiting = 0;
      for (let attempt = 0; attempt < 100 && waiting === 0 && !overlappingSettled; attempt += 1) {
        const locks = await db.query(
          `SELECT COUNT(*)::int AS waiting FROM pg_locks
           WHERE locktype = 'advisory' AND NOT granted AND objsubid = 2 AND pid <> pg_backend_pid()
             AND classid = hashtext($1::text)::oid AND objid = hashtext($2::text)::oid`,
          [accountId, ANALYSIS_RUN_LOCK_KEY]
        );
        waiting = locks.rows[0].waiting;
        if (waiting === 0) await new Promise((resolveWait) => setTimeout(resolveWait, 100));
      }
      check(
        waiting === 1 && !overlappingSettled,
        "17a overlapping analysis run waits on the account analysis-run lock before reading its snapshot",
        `${waiting} waiter(s), settled ${overlappingSettled}`
      );
      const regression = await postEvents(
        admin,
        syntheticEvents(accountId, "regression", CANDIDATE_VERSION, { started: 60, completed: 0, succeeded: 0, abandoned: 60 }, new Date().toISOString())
      );
      check(regression.allAccepted && regression.accepted === 120, "17b regression events posted while the run waits", `accepted ${regression.accepted}`);
      await releaseProofLock();
      const adverse = await overlapping;
      check(
        adverse.status === 201 &&
          adverse.json?.status === "candidate_created" &&
          adverse.json?.candidate?.abandonmentRegressionStatus === "regression" &&
          adverse.json?.candidate?.releasable === false &&
          adverse.json?.candidate?.candidateId !== verifiedCandidate?.candidateId &&
          adverse.json?.released === false,
        "17c after the lock is released the run reads the regression events and records an unreleasable candidate",
        `${adverse.status} ${adverse.json?.status} ${adverse.json?.candidate?.abandonmentRegressionStatus}`
      );
      const staleRelease = await api("POST", "/v1/improvement/admin/releases", {
        user: admin,
        body: releaseBody(verifiedCandidate?.candidateId, verifiedCandidate?.revision, "synthetic", randomUUID())
      });
      const staleRow = await db.query(
        "SELECT status, revision FROM improvement_candidates WHERE account_id = $1 AND candidate_id = $2",
        [accountId, verifiedCandidate?.candidateId]
      );
      check(
        staleRelease.status === 409 &&
          staleRow.rows[0]?.status === "rejected" &&
          staleRow.rows[0]?.revision === 2,
        "17d release route refuses the earlier passing candidate (superseded: rejected, revision 2)",
        `${staleRelease.status} ${staleRow.rows[0]?.status} r${staleRow.rows[0]?.revision}`
      );
    } finally {
      await releaseProofLock().catch(() => undefined);
    }

    // 18. Delivered backlog (migration 041, account D, real SQL): a mixed batch of 121-day-old and
    //     fresh synthetic events is accepted whole, stored with receipt-anchored expiry, KEPT by the
    //     server's own retention statement, and COUNTED by analysis (the fresh runs alone, 8
    //     completed, are far below the 100-workflow minimum, so a candidate proves the old runs counted).
    const backlogAccountId = randomUUID();
    const backlogOwner = `synthetic-proof-backlog-owner-${backlogAccountId}`;
    await insertAccount(db, backlogAccountId, PROOF_BACKLOG_ACCOUNT_NAME, backlogOwner, "owner");
    const oldOccurredAt = new Date(Date.now() - 121 * DAY_MS).toISOString();
    const oldBacklog = syntheticEvents(backlogAccountId, "backlog-old", "builtin.v1", { started: 130, completed: 110, succeeded: 20 }, oldOccurredAt);
    const freshBacklog = syntheticEvents(backlogAccountId, "backlog-fresh", "builtin.v1", { started: 10, completed: 8, succeeded: 2 });
    const mixedBacklog = [...oldBacklog.slice(0, 50), ...freshBacklog, ...oldBacklog.slice(50, 80), ...oldBacklog.slice(80)];
    const mixedFirst = await api("POST", "/v1/improvement/events/batch", {
      user: backlogOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: mixedBacklog.slice(0, 100) }
    });
    const backlogRest = await postEvents(backlogOwner, mixedBacklog.slice(100));
    check(
      mixedFirst.status === 202 &&
        mixedFirst.json?.accepted === 100 &&
        mixedFirst.json?.duplicates === 0 &&
        backlogRest.allAccepted &&
        backlogRest.accepted === 180,
      "18a mixed 121-day-old + fresh batch accepted whole (202, no batch 400 for age); remaining old backlog accepted",
      `first ${mixedFirst.status} accepted ${mixedFirst.json?.accepted}; rest accepted ${backlogRest.accepted}`
    );
    const storedBacklog = await db.query(
      `SELECT
         COUNT(*)::int AS stored,
         COUNT(*) FILTER (WHERE occurred_at = $2::timestamptz)::int AS old_rows,
         COUNT(*) FILTER (
           WHERE occurred_at = $2::timestamptz
             AND expires_at = received_at + INTERVAL '90 days'
             AND occurred_at + INTERVAL '90 days' < CURRENT_TIMESTAMP
         )::int AS old_receipt_anchored,
         COUNT(*) FILTER (WHERE expires_at = GREATEST(occurred_at, received_at) + INTERVAL '90 days')::int AS receipt_anchored
       FROM improvement_events WHERE account_id = $1`,
      [backlogAccountId, oldOccurredAt]
    );
    check(
      JSON.stringify(storedBacklog.rows[0]) === JSON.stringify({ stored: 280, old_rows: 260, old_receipt_anchored: 260, receipt_anchored: 280 }),
      "18b all 280 rows stored; the 260 old rows expire at received_at + 90 days (their occurred_at + 90 days is already past)",
      JSON.stringify(storedBacklog.rows[0])
    );
    // The exact event-retention statement runMaintenance runs (global, as on any server; disposable DB).
    const retention = await db.query("DELETE FROM improvement_events WHERE expires_at <= CURRENT_TIMESTAMP");
    const keptBacklog = await db.query("SELECT COUNT(*)::int AS rows FROM improvement_events WHERE account_id = $1", [backlogAccountId]);
    check(
      keptBacklog.rows[0].rows === 280,
      "18c retention run now keeps every backlog row (receipt-anchored expiry)",
      `retention deleted ${retention.rowCount} expired row(s) elsewhere; account D keeps ${keptBacklog.rows[0].rows}`
    );
    const backlogRun = await api("POST", "/v1/improvement/admin/analysis-runs", {
      user: backlogOwner,
      body: { schemaVersion: SCHEMA_VERSION }
    });
    check(
      backlogRun.status === 201 &&
        backlogRun.json?.status === "candidate_created" &&
        backlogRun.json?.opportunity?.selectedProblem === "low_completion" &&
        backlogRun.json?.comparison?.baselineMetricBasisPoints === Math.round((118 / 140) * 10_000) &&
        backlogRun.json?.released === false,
      "18d analysis counts the old backlog: 140 started / 118 completed baseline runs -> candidate created, nothing released",
      `${backlogRun.status} ${backlogRun.json?.status} baseline ${backlogRun.json?.comparison?.baselineMetricBasisPoints}bp`
    );
    const skewed = await api("POST", "/v1/improvement/events/batch", {
      user: backlogOwner,
      body: {
        schemaVersion: BATCH_SCHEMA,
        events: [
          ...syntheticEvents(backlogAccountId, "skew-ok", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }),
          ...syntheticEvents(backlogAccountId, "skew-future", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }, new Date(Date.now() + 10 * 60 * 1_000).toISOString())
        ]
      }
    });
    const afterSkew = await db.query("SELECT COUNT(*)::int AS rows FROM improvement_events WHERE account_id = $1", [backlogAccountId]);
    check(
      skewed.status === 400 && skewed.json?.error === "invalid_improvement_event_batch" && afterSkew.rows[0].rows === 280,
      "18e an event beyond the +5 minute future skew still rejects its batch (nothing stored)",
      `${skewed.status} ${skewed.json?.error}; rows ${afterSkew.rows[0].rows}`
    );
    // Migration 041's CHECK on real PostgreSQL, inside a rolled-back transaction: the 035 form and the
    // receipt-anchored form are admitted; any other expiry is refused (check_violation 23514).
    const constraintProbe = async (expiresSql) => {
      await db.query("SAVEPOINT expiry_probe");
      try {
        await db.query(
          `INSERT INTO improvement_events (
             account_id, account_kind, synthetic, event_id, workflow_run_id, event_fingerprint,
             occurred_at, received_at, expires_at, contributor_hash, role_class, app_surface, workflow, stage, event_type,
             app_version, build_version, configuration_version
           ) VALUES ($1, 'demo', TRUE, $2, $3, $4, $5::timestamptz, $5::timestamptz + INTERVAL '120 days', ${expiresSql}, $6,
                     'operator', 'web', 'case_management', 'capture', 'workflow_started', '0.1.0', '1', 'builtin.v1')`,
          [backlogAccountId, randomUUID(), randomUUID(), "0".repeat(64), oldOccurredAt, "1".repeat(64)]
        );
        await db.query("RELEASE SAVEPOINT expiry_probe");
        return "admitted";
      } catch (error) {
        await db.query("ROLLBACK TO SAVEPOINT expiry_probe");
        return error?.code ?? "error";
      }
    };
    await db.query("BEGIN");
    let probes;
    try {
      probes = {
        legacy: await constraintProbe("$5::timestamptz + INTERVAL '90 days'"),
        receiptAnchored: await constraintProbe("$5::timestamptz + INTERVAL '210 days'"),
        other: await constraintProbe("$5::timestamptz + INTERVAL '211 days'")
      };
    } finally {
      await db.query("ROLLBACK");
    }
    const ledger041 = await db.query(
      "SELECT COUNT(*)::int AS rows FROM public.ccm_schema_migrations WHERE version = 41 AND filename = '041_improvement_event_receipt_retention.sql'"
    );
    check(
      JSON.stringify(probes) === JSON.stringify({ legacy: "admitted", receiptAnchored: "admitted", other: "23514" }) && ledger041.rows[0].rows === 1,
      "18f migration 041 applied: CHECK admits the 035 and receipt-anchored expiry forms and refuses any other (rolled back)",
      JSON.stringify(probes)
    );
  } catch (error) {
    fail("unexpected error", error instanceof Error ? error.message : String(error));
  } finally {
    await db.end().catch(() => undefined);
    stopServer();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
  console.log(failures === 0 ? "RESULT: PASS" : `RESULT: FAIL (${failures} failing step(s))`);
  process.exit(failures === 0 ? 0 : 1);
}
