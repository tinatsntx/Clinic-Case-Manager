// DEV-ONLY end-to-end proof for the admin-triggered bounded improvement analysis run.
// SYNTHETIC DATA ONLY. It never connects to a database it did not create.
//
// The proof starts its OWN disposable PostgreSQL cluster (scripts/improvement-proof-cluster.mjs) and
// removes it at the end, also on failure or refusal. Point IMPROVEMENT_PROOF_PG_BIN at a directory
// holding initdb, pg_ctl, and postgres:
//
//   cd sync-backend
//   npm ci
//   IMPROVEMENT_PROOF_PG_BIN=/abs/path/to/postgres/bin NODE_ENV=development \
//     node scripts/improvement-analysis-local-proof.mjs
//
// The cluster lives in a fresh mkdtemp directory (mode 700): initdb with trust auth (no password
// anywhere), the proof database created in single-user mode, and a postmaster started with
// listen_addresses='' (no TCP) and unix_socket_directories set to that fresh directory ONLY.
// Before any connection the proof verifies that the postmaster it spawned alone holds the listening
// socket there. Parent, migration runner, and app all use that one socket URL.
//
// Refuses to run when:
//   - DATABASE_URL is set at all: an operator-supplied database is never used or connected to (a
//     user-owned socket can forward to another host's server, which would receive the login);
//   - NODE_ENV is "production", or IMPROVEMENT_PROOF_PG_BIN is missing or incomplete.
// Defence in depth (scripts/improvement-proof-db-guard.mjs, run by the parent and by the launcher
// scripts/improvement-analysis-proof-server.ts, also when the launcher is invoked directly):
//   - BEFORE connecting: Unix-socket-only URL with every endpoint part explicit; private socket
//     directory and socket owned by the current uid; the postmaster (IMPROVEMENT_PROOF_POSTMASTER_PID)
//     is our local postgres, serves <socket dir>/data, is named by the socket lock file, and alone
//     holds the listening socket (a pre-existing forwarding socket is refused unconnected, step 0e);
//   - after connecting, BEFORE any migration or write: inet_server_addr() IS NULL, the port,
//     current_database(), and current_user equal the URL's, and pg_backend_pid() is a local postgres
//     process whose parent is that postmaster;
//   - the database name starts with "ccm_improvement_proof", and it is empty or holds only rows an
//     earlier proof run wrote, checked from catalog metadata first (no foreign table/server,
//     partitioning, inheritance, or row-level security) and then with FROM ONLY content probes.
// The launcher builds the app and listens on 127.0.0.1 with an OS-assigned port (src/server.ts
// always binds 0.0.0.0); the parent verifies the reported bound address before seeding anything.
// All proof HTTP (API calls and health checks) goes through loopbackHttpRequest: node:http with a
// private per-request Agent straight to 127.0.0.1, never global fetch or the global agent, so an
// inherited HTTP_PROXY/NODE_USE_ENV_PROXY can never route the synthetic payloads or dev-auth headers
// through a proxy; any redirect is refused.
// It inserts synthetic demo accounts with fresh random UUIDs and per-account actor ids. It deletes
// nothing itself except in step 18c, which runs the server's own expired-event retention statement
// (the one scheduled maintenance runs) to show receipt-anchored retention keeps a delivered
// 121-day-old backlog, and the whole disposable cluster at the end.
// No shebang: this file must stay importable by Vitest/vite-node.

import { spawn } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { chmodSync, copyFileSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { Agent as HttpAgent, request as httpRequest } from "node:http";
import { connect as netConnect, createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { checkPgBin, createProofClusterCleanup, proofClusterDatabaseUrl, startProofCluster } from "./improvement-proof-cluster.mjs";
import {
  checkProofDatabaseContent,
  checkSocketDirectory,
  checkSocketHeldByPostmaster,
  databaseNameFromUrl,
  guardEnvironment,
  localProcessOwner,
  localProcessParent,
  parseProofDatabaseUrl,
  proofAccountDisplayNames,
  proofDatabaseIdentitySql,
  verifyConnectedDatabase
} from "./improvement-proof-db-guard.mjs";

export {
  ANALYSIS_RUN_LOCK_KEY,
  EVENT_RETENTION_SQL,
  guardProofParentEnvironment,
  loopbackHttpRequest,
  proofApiRequest,
  proofHealthy,
  checkProofDatabaseContent,
  checkSocketDirectory,
  checkSocketHeldByPostmaster,
  databaseNameFromUrl,
  guardEnvironment,
  parseProofDatabaseUrl,
  verifyConnectedDatabase
};

const [PROOF_ACCOUNT_NAME, PROOF_ISOLATION_ACCOUNT_NAME, PROOF_CANARY_ACCOUNT_NAME, PROOF_BACKLOG_ACCOUNT_NAME, PROOF_AGGREGATE_ACCOUNT_NAME] =
  proofAccountDisplayNames;

const DUMMY_HASH_SECRET = "synthetic-local-proof-hash-secret-0000";
const SCHEMA_VERSION = "1.0.0";
const EVENT_SCHEMA = "ccm.improvementEvent.v1";
const BATCH_SCHEMA = "ccm.improvementEventBatch.v1";
const CANDIDATE_VERSION = "runtime.completion-guided.v1";
/** Must equal improvementAnalysisRunLockKey in src/platform/postgresImprovementStore.ts (unit-tested). */
const ANALYSIS_RUN_LOCK_KEY = "analysis-run";
/**
 * Must equal improvementEventRetentionGlobalSql in src/platform/postgresImprovementStore.ts
 * (unit-tested): the raw-event retention runMaintenance runs, which carries each deleted row's
 * replay key (migration 042) over while its daily aggregate is still retained.
 */
const EVENT_RETENTION_SQL = `WITH expired AS (
  DELETE FROM improvement_events WHERE expires_at <= CURRENT_TIMESTAMP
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

class ProofRefusal extends Error {
  constructor(reason) {
    super(reason);
    this.name = "ProofRefusal";
  }
}

/** Throws; main's caller prints REFUSED, stops and removes the cluster, and exits 2. */
function refuse(message) {
  throw new ProofRefusal(message);
}

/**
 * Parent-side refusal, checked before anything is started or connected: the proof only ever uses the
 * cluster it starts itself, so ANY operator-supplied DATABASE_URL is refused (never parsed, never
 * connected to), as is production, or a missing/incomplete IMPROVEMENT_PROOF_PG_BIN.
 */
function guardProofParentEnvironment(env = process.env) {
  if (env.DATABASE_URL !== undefined) {
    return "DATABASE_URL is set; the proof never uses an operator-supplied database (it starts its own disposable cluster from IMPROVEMENT_PROOF_PG_BIN). Unset DATABASE_URL.";
  }
  if (env.NODE_ENV === "production") return "NODE_ENV=production is not allowed";
  return checkPgBin(env.IMPROVEMENT_PROOF_PG_BIN);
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
function launcherExitCode(databaseUrl, postmasterPid, timeoutMs = 60_000) {
  return new Promise((resolveExit) => {
    const child = startServer(databaseUrl, postmasterPid);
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

function startServer(databaseUrl, postmasterPid) {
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
    IMPROVEMENT_PROOF_POSTMASTER_PID: String(postmasterPid),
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

/**
 * A forwarding Unix socket at <fresh private dir>/.s.PGSQL.<port> that relays every connection to
 * `targetSocketPath` (what socat or ssh -L to another host's PostgreSQL socket looks like). Counts
 * the connections it receives. Resolves with { dir, url, connections(), close() }.
 */
async function startForwardingSocket(targetSocketPath, port, database, user) {
  const dir = mkdtempSync(join(tmpdir(), "ccm-improvement-proof-forward-"));
  chmodSync(dir, 0o700);
  let connections = 0;
  const server = createNetServer((inbound) => {
    connections += 1;
    const outbound = netConnect(targetSocketPath);
    inbound.pipe(outbound).pipe(inbound);
    inbound.on("error", () => outbound.destroy());
    outbound.on("error", () => inbound.destroy());
  });
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(join(dir, `.s.PGSQL.${port}`), resolveListen);
  });
  return {
    dir,
    url: proofClusterDatabaseUrl(dir, database, port, user),
    connections: () => connections,
    close: async () => {
      await new Promise((resolveClose) => server.close(() => resolveClose()));
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

/** Spawns this proof script itself with `env` and resolves with its exit code. */
function proofScriptExitCode(env, timeoutMs = 30_000) {
  return new Promise((resolveExit) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], { cwd: backendRoot, env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolveExit({ code, output });
    });
  });
}

async function main() {
  const parentRefusal = guardProofParentEnvironment(process.env);
  if (parentRefusal) refuse(parentRefusal);

  console.log("Synthetic improvement analysis local proof (its own disposable cluster only).");
  // Cleanup is installed BEFORE startup: startProofCluster registers the directory right after
  // mkdtemp and the postmaster right after spawn, so a signal while the cluster is still starting
  // (initdb, readiness wait, socket verification) stops the postmaster and removes the directory.
  const cleanup = createProofClusterCleanup();
  const stopClusterSync = () => cleanup.stopSync();
  const signalHandlers = new Map();
  for (const [signal, exitCode] of [["SIGINT", 130], ["SIGTERM", 143]]) {
    const handler = () => {
      cleanup.stopSync();
      process.exit(exitCode);
    };
    signalHandlers.set(signal, handler);
    process.once(signal, handler);
  }
  process.once("exit", stopClusterSync);
  try {
    const cluster = await startProofCluster({ pgBin: process.env.IMPROVEMENT_PROOF_PG_BIN, cleanup });
    try {
      await runProof(cluster);
    } finally {
      await cluster.stop();
      console.log(`Disposable cluster stopped and removed (${cluster.root}).`);
    }
  } finally {
    cleanup.stopSync();
    process.removeListener("exit", stopClusterSync);
    for (const [signal, handler] of signalHandlers) process.removeListener(signal, handler);
  }
}

/** The guard-relevant part of the launcher's environment for `url` on the proof cluster. */
function launcherGuardEnv(url, postmasterPid) {
  return {
    IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes",
    NODE_ENV: "development",
    DATABASE_URL: url,
    IMPROVEMENT_PROOF_POSTMASTER_PID: String(postmasterPid)
  };
}

async function runProof(cluster) {
  const databaseUrl = cluster.databaseUrl;
  const postmasterPid = cluster.postmasterPid;
  pass(
    "00 started the proof's own disposable cluster",
    `fresh private dir (700), listen_addresses='', socket dir = that dir only, postmaster pid ${postmasterPid}`
  );
  const launcherEnv = (url) => launcherGuardEnv(url, postmasterPid);

  // 0. Verify the endpoint BEFORE connecting (socket held by our postmaster alone), then the
  //    connection itself, then the database content, all before any migration or write.
  const preConnect = guardEnvironment(launcherEnv(databaseUrl));
  if (preConnect) refuse(preConnect);
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    const dbRefusal = await verifyConnectedDatabase(db, databaseUrl, {
      processOwner: localProcessOwner,
      processParent: localProcessParent,
      getuid: () => process.getuid(),
      postmasterPid
    });
    if (dbRefusal) refuse(dbRefusal);
    const where = await db.query(proofDatabaseIdentitySql);
    pass("0 socket verified as our postmaster's before connecting; connection is local and matches the URL", JSON.stringify(where.rows[0]));
    const contentRefusal = await checkProofDatabaseContent(db);
    if (contentRefusal) refuse(contentRefusal);
    pass("0a database is empty or holds only rows from earlier proof runs (checked before any migration)");
    await runProofSteps(db, databaseUrl, postmasterPid, cluster);
  } finally {
    await db.end().catch(() => undefined);
  }
}

async function runProofSteps(db, databaseUrl, postmasterPid, cluster) {
  const launcherEnv = (url) => launcherGuardEnv(url, postmasterPid);
  // 0b. The launcher guards itself when invoked directly: a socket URL without an explicit port is
  //     refused (exit 2) before it opens any connection, migrates, or listens.
  const noPortUrl = new URL(databaseUrl);
  noPortUrl.searchParams.delete("port");
  const direct = await launcherExitCode(noPortUrl.toString(), postmasterPid);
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
  tcpUrl.pathname = `/${encodeURIComponent(parts.database)}`;
  const tcpRefusal = guardEnvironment({ IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes", DATABASE_URL: tcpUrl.toString() });
  const tcpDirect = await launcherExitCode(tcpUrl.toString(), postmasterPid);
  check(
    /TCP/u.test(tcpRefusal ?? "") && tcpDirect.code === 2 && !tcpDirect.listened,
    "0c TCP loopback URL for the same port/user/db refused by parent guard and by the launcher (no connection, no listener)",
    `parent: ${tcpRefusal}; launcher exit ${tcpDirect.code}`
  );

  // 0d. Another database on the same private socket (the wrong-database mistake) is refused by
  //     name before any connection, by the parent guard and by the launcher invoked directly.
  const otherDbUrl = new URL(databaseUrl);
  otherDbUrl.pathname = "/postgres";
  const otherDbRefusal = guardEnvironment({ IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes", DATABASE_URL: otherDbUrl.toString() });
  const otherDbDirect = await launcherExitCode(otherDbUrl.toString(), postmasterPid);
  check(
    /must start with ccm_improvement_proof/u.test(otherDbRefusal ?? "") && otherDbDirect.code === 2 && !otherDbDirect.listened,
    "0d a non-proof database name on the same socket refused by parent guard and by the launcher (no connection, no listener)",
    `parent: ${otherDbRefusal}; launcher exit ${otherDbDirect.code}`
  );

  // 0e. A pre-existing FORWARDING socket (a relay to a genuine PostgreSQL socket, as socat or
  //     ssh -L to another host would be) in its own private directory owned by us, dressed up as the
  //     proof cluster: a data/ symlink to the real data directory (so the postmaster-cwd check
  //     matches) and a copy of the real lock file naming the real postmaster. It is refused before
  //     connecting, by the guard and by the launcher invoked directly: the relay, not the
  //     postmaster, holds that socket. The relay receives ZERO connections, so no login ever leaves.
  const forward = await startForwardingSocket(join(cluster.socketDir, `.s.PGSQL.${cluster.port}`), cluster.port, cluster.database, cluster.user);
  try {
    symlinkSync(cluster.dataDir, join(forward.dir, "data"));
    copyFileSync(join(cluster.socketDir, `.s.PGSQL.${cluster.port}.lock`), join(forward.dir, `.s.PGSQL.${cluster.port}.lock`));
    const forwardRefusal = guardEnvironment(launcherEnv(forward.url));
    const forwardDirect = await launcherExitCode(forward.url, postmasterPid);
    const refusedUnconnected = forward.connections();
    // 0f. The parent proof script itself refuses ANY operator-supplied DATABASE_URL, here the relay's.
    const parentDirect = await proofScriptExitCode({
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? tmpdir(),
      NODE_ENV: "development",
      IMPROVEMENT_PROOF_PG_BIN: process.env.IMPROVEMENT_PROOF_PG_BIN ?? "",
      DATABASE_URL: forward.url
    });
    const afterParent = forward.connections();
    check(
      /not held by the proof cluster's postmaster/u.test(forwardRefusal ?? "") &&
        forwardDirect.code === 2 &&
        !forwardDirect.listened &&
        refusedUnconnected === 0,
      "0e pre-existing forwarding socket (relay to a real PostgreSQL socket) refused before connecting by guard and launcher: relay received 0 connections",
      `guard: ${forwardRefusal}; launcher exit ${forwardDirect.code}; relay connections ${refusedUnconnected}`
    );
    check(
      parentDirect.code === 2 && /REFUSED: DATABASE_URL is set/u.test(parentDirect.output) && afterParent === 0,
      "0f proof script with an operator-supplied DATABASE_URL (the relay) refuses before starting anything: relay received 0 connections",
      `exit ${parentDirect.code}; relay connections ${afterParent}`
    );
    // Positive control: the relay really forwards. A client that skipped the pre-connection check
    // would have reached (and authenticated to) whatever server the relay points at.
    const control = new pg.Client({ connectionString: forward.url });
    await control.connect();
    const reached = await control.query("SELECT current_database() AS database_name");
    await control.end();
    check(
      reached.rows[0]?.database_name === cluster.database && forward.connections() === 1,
      "0g control: a client that skips the check DOES reach a server through the relay (1 relay connection)",
      `reached ${reached.rows[0]?.database_name}`
    );
  } finally {
    await forward.close();
  }

  const server = startServer(databaseUrl, postmasterPid);
  const stopServer = () => {
    if (server.exitCode === null) server.kill("SIGTERM");
  };
  process.on("exit", stopServer);
  // The app must be gone before the cluster is stopped (a fast shutdown waits for no client, but
  // this keeps the app from logging connection errors into the proof log).
  const stopServerAndWait = async () => {
    if (server.exitCode !== null || server.signalCode !== null) return;
    const exited = new Promise((resolveExit) => server.once("exit", resolveExit));
    server.kill("SIGTERM");
    await Promise.race([exited, new Promise((resolveWait) => setTimeout(resolveWait, 10_000))]);
  };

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
    const retention = await db.query(EVENT_RETENTION_SQL);
    const keptBacklog = await db.query("SELECT COUNT(*)::int AS rows FROM improvement_events WHERE account_id = $1", [backlogAccountId]);
    check(
      keptBacklog.rows[0].rows === 280,
      "18c retention run now keeps every backlog row (receipt-anchored expiry)",
      `retention deleted ${retention.rows[0]?.expired_pruned} expired row(s) elsewhere; account D keeps ${keptBacklog.rows[0].rows}`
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

    // 18g. 180-day capture-age cap: an event older than the cap (400 days) and one at the earliest
    //      timestamp PostgreSQL represents in this form (year 0001) are acknowledged PER ITEM with
    //      their batch (202, counted in duplicates so accepted + duplicates = the batch size, which
    //      the deployed iOS client requires to clear them) but are NOT stored: no raw row, no replay
    //      key, no daily aggregate. The fresh event of the same batch is stored and aggregated.
    const aggregateAccountId = randomUUID();
    const aggregateOwner = `synthetic-proof-aggregate-owner-${aggregateAccountId}`;
    await insertAccount(db, aggregateAccountId, PROOF_AGGREGATE_ACCOUNT_NAME, aggregateOwner, "owner");
    const fourteenMonthsAgo = new Date(Date.now() - 400 * DAY_MS).toISOString();
    const veryOld = syntheticEvents(aggregateAccountId, "aggregate-old", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }, fourteenMonthsAgo);
    const yearOne = syntheticEvents(aggregateAccountId, "aggregate-year-one", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }, "0001-01-01T00:00:00Z");
    const fresh = syntheticEvents(aggregateAccountId, "aggregate-fresh", "builtin.v1", { started: 1, completed: 0, succeeded: 0 });
    const oldBatch = await api("POST", "/v1/improvement/events/batch", {
      user: aggregateOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: [...veryOld, ...yearOne, ...fresh] }
    });
    const aggregateRows = await db.query(
      `SELECT
         (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1)::int AS raw_events,
         (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1 AND expires_at > CURRENT_TIMESTAMP)::int AS raw_retained,
         (SELECT COUNT(*) FROM improvement_event_replay_keys WHERE account_id = $1)::int AS replay_keys,
         (SELECT COUNT(*) FROM improvement_daily_aggregates WHERE account_id = $1)::int AS aggregates,
         (SELECT COUNT(*) FROM improvement_daily_aggregates WHERE account_id = $1 AND expires_on <= CURRENT_DATE)::int AS expired_aggregates`,
      [aggregateAccountId]
    );
    check(
      oldBatch.status === 202 &&
        oldBatch.json?.accepted === 1 &&
        oldBatch.json?.duplicates === 2 &&
        JSON.stringify(aggregateRows.rows[0]) === JSON.stringify({ raw_events: 1, raw_retained: 1, replay_keys: 1, aggregates: 1, expired_aggregates: 0 }),
      "18g 400-day-old and year-0001 events age-rejected per item (202, accepted 1 + duplicates 2 = 3): only the fresh event stored, keyed, and aggregated",
      `${oldBatch.status} accepted ${oldBatch.json?.accepted} duplicates ${oldBatch.json?.duplicates}; ${JSON.stringify(aggregateRows.rows[0])}`
    );

    // 18h. A timestamp the contract's validator accepts but PostgreSQL cannot represent (year 0000,
    //      or a UTC offset beyond +/-15:59) rejects its batch with 400 BEFORE the store runs, never a
    //      500 rollback; a valid old event sent alongside it is not stored, and the same old event in
    //      its own batch is accepted.
    // The valid old event is inside the 180-day capture-age cap, so it is stored when sent alone.
    const validOld = syntheticEvents(aggregateAccountId, "unrepresentable-valid-old", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }, new Date(Date.now() - 120 * DAY_MS).toISOString());
    const yearZero = syntheticEvents(aggregateAccountId, "unrepresentable-year-zero", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }, "0000-01-01T00:00:00Z");
    const farOffset = syntheticEvents(aggregateAccountId, "unrepresentable-offset", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }, "2026-01-01T00:00:00+16:00");
    const withYearZero = await api("POST", "/v1/improvement/events/batch", {
      user: aggregateOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: [...validOld, ...yearZero] }
    });
    const withFarOffset = await api("POST", "/v1/improvement/events/batch", {
      user: aggregateOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: [...validOld, ...farOffset] }
    });
    const afterUnrepresentable = await db.query("SELECT COUNT(*)::int AS rows FROM improvement_events WHERE account_id = $1", [aggregateAccountId]);
    const validOldAlone = await api("POST", "/v1/improvement/events/batch", {
      user: aggregateOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: validOld }
    });
    const afterValidOld = await db.query("SELECT COUNT(*)::int AS rows FROM improvement_events WHERE account_id = $1", [aggregateAccountId]);
    check(
      withYearZero.status === 400 &&
        withYearZero.json?.error === "invalid_improvement_event_batch" &&
        withFarOffset.status === 400 &&
        withFarOffset.json?.error === "invalid_improvement_event_batch" &&
        afterUnrepresentable.rows[0].rows === 1 &&
        validOldAlone.status === 202 &&
        validOldAlone.json?.accepted === 1 &&
        afterValidOld.rows[0].rows === 2,
      "18h year-0000 / +16:00-offset event -> 400 before the store (nothing stored); the valid 120-day-old event alone -> 202, stored",
      `${withYearZero.status}/${withFarOffset.status}, rows ${afterUnrepresentable.rows[0].rows}; alone ${validOldAlone.status}, rows ${afterValidOld.rows[0].rows}`
    );

    // 18i. A timestamp literal longer than PostgreSQL's datetime parser buffer (Zod and Date.parse
    //      accept 200 fractional-second zeroes) rejects its mixed batch with 400 and zero writes; the
    //      same shared bound covers admin candidate and release expiresAt (400 before any write).
    const overlongTimestamp = `2000-01-01T00:00:00.${"0".repeat(200)}Z`;
    const overlongValid = syntheticEvents(aggregateAccountId, "overlong-valid", "builtin.v1", { started: 1, completed: 0, succeeded: 0 });
    const overlongEvent = syntheticEvents(aggregateAccountId, "overlong-literal", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }, overlongTimestamp);
    const writeCounts = async () =>
      (
        await db.query(
          `SELECT
             (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1)::int AS events,
             (SELECT COUNT(*) FROM improvement_candidates WHERE account_id = $1)::int AS candidates,
             (SELECT COUNT(*) FROM improvement_releases WHERE account_id = $1)::int AS releases`,
          [aggregateAccountId]
        )
      ).rows[0];
    const beforeOverlong = await writeCounts();
    const overlongBatch = await api("POST", "/v1/improvement/events/batch", {
      user: aggregateOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: [...overlongValid, ...overlongEvent] }
    });
    const overlongCandidate = await api("POST", "/v1/improvement/admin/candidates", {
      user: aggregateOwner,
      body: {
        schemaVersion: SCHEMA_VERSION,
        candidateId: randomUUID(),
        evaluationReceiptId: randomUUID(),
        observedProblemCode: "low_completion",
        hypothesisCode: "simplify_layout",
        changeKind: "runtime_configuration",
        targetMetric: "completion_rate",
        riskClass: "nonclinical_runtime",
        baselineConfigVersion: "builtin.v1",
        candidateConfigVersion: "candidate.v1",
        rollbackConfigVersion: "builtin.v1",
        proposedConfig: {
          layoutDensity: "compact",
          defaultTab: "cases",
          defaultSort: "updated_desc",
          optionalShortcuts: ["new_case"],
          workflowPresentation: "guided"
        },
        baselineMetricBasisPoints: 8000,
        candidateMetricBasisPoints: 8500,
        sampleCount: 100,
        hardGateStatus: "passed",
        dataQualityStatus: "clear",
        correctionRegressionStatus: "clear",
        reworkRegressionStatus: "clear",
        errorRegressionStatus: "clear",
        abandonmentRegressionStatus: "clear",
        expiresAt: overlongTimestamp
      }
    });
    const farOffsetRelease = await api("POST", "/v1/improvement/admin/releases", {
      user: aggregateOwner,
      body: { ...releaseBody(randomUUID(), 1, "synthetic", randomUUID()), expiresAt: "2026-09-20T00:00:00+16:00" }
    });
    const afterOverlong = await writeCounts();
    check(
      overlongBatch.status === 400 &&
        overlongBatch.json?.error === "invalid_improvement_event_batch" &&
        overlongCandidate.status === 400 &&
        overlongCandidate.json?.error === "invalid_improvement_candidate" &&
        farOffsetRelease.status === 400 &&
        farOffsetRelease.json?.error === "invalid_improvement_release" &&
        JSON.stringify(afterOverlong) === JSON.stringify(beforeOverlong),
      "18i 200-zero fractional literal in a mixed batch -> 400, zero writes; overlong candidate / +16:00 release expiresAt -> 400, zero writes",
      `${overlongBatch.status}/${overlongCandidate.status}/${farOffsetRelease.status}; before ${JSON.stringify(beforeOverlong)} after ${JSON.stringify(afterOverlong)}`
    );

    // 18j. Late retry after raw expiry (migration 042, real SQL through the route): the server
    //      committed a batch, the device missed the 202 and retried after raw retention removed the
    //      event row. DEV-ONLY CLOCK SHORTCUT (disposable DB only): the event's receipt is backdated
    //      100 days (raw row and replay key, together, within the 041 CHECK), then the exact
    //      maintenance retention statement deletes the raw row. The retry is acknowledged (202,
    //      duplicate) and the occurred-day aggregate count is unchanged; a different payload under
    //      the same event id is still a 409 replay conflict.
    const lateOccurredAt = new Date(Date.now() - 100 * DAY_MS).toISOString();
    const lateEvents = syntheticEvents(aggregateAccountId, "late-retry", "builtin.v1", { started: 1, completed: 0, succeeded: 0 }, lateOccurredAt);
    const lateEventId = lateEvents[0].eventId;
    const lateState = async () =>
      (
        await db.query(
          `SELECT
             (SELECT COUNT(*) FROM improvement_events WHERE account_id = $1 AND event_id = $2)::int AS raw_rows,
             (SELECT COUNT(*) FROM improvement_event_replay_keys WHERE account_id = $1 AND event_id = $2)::int AS replay_keys,
             (SELECT COALESCE(SUM(event_count), 0) FROM improvement_daily_aggregates
                WHERE account_id = $1 AND aggregate_day = $3::timestamptz::date)::int AS day_count`,
          [aggregateAccountId, lateEventId, lateOccurredAt]
        )
      ).rows[0];
    const lateFirst = await api("POST", "/v1/improvement/events/batch", {
      user: aggregateOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: lateEvents }
    });
    const afterLateFirst = await lateState();
    await db.query(
      "UPDATE improvement_events SET received_at = occurred_at, expires_at = occurred_at + INTERVAL '90 days' WHERE account_id = $1 AND event_id = $2",
      [aggregateAccountId, lateEventId]
    );
    await db.query(
      "UPDATE improvement_event_replay_keys SET raw_expires_at = $3::timestamptz + INTERVAL '90 days' WHERE account_id = $1 AND event_id = $2",
      [aggregateAccountId, lateEventId, lateOccurredAt]
    );
    await db.query(EVENT_RETENTION_SQL);
    const afterLateExpiry = await lateState();
    const lateRetry = await api("POST", "/v1/improvement/events/batch", {
      user: aggregateOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: lateEvents }
    });
    const afterLateRetry = await lateState();
    const lateConflict = await api("POST", "/v1/improvement/events/batch", {
      user: aggregateOwner,
      body: { schemaVersion: BATCH_SCHEMA, events: [{ ...lateEvents[0], eventType: "workflow_abandoned", stage: "human_check" }] }
    });
    const afterLateConflict = await lateState();
    check(
      lateFirst.status === 202 &&
        lateFirst.json?.accepted === 1 &&
        JSON.stringify(afterLateFirst) === JSON.stringify({ raw_rows: 1, replay_keys: 1, day_count: 1 }) &&
        JSON.stringify(afterLateExpiry) === JSON.stringify({ raw_rows: 0, replay_keys: 1, day_count: 1 }) &&
        lateRetry.status === 202 &&
        lateRetry.json?.accepted === 0 &&
        lateRetry.json?.duplicates === 1 &&
        JSON.stringify(afterLateRetry) === JSON.stringify({ raw_rows: 0, replay_keys: 1, day_count: 1 }) &&
        lateConflict.status === 409 &&
        lateConflict.json?.error === "improvement_event_replay_conflict" &&
        JSON.stringify(afterLateConflict) === JSON.stringify(afterLateRetry),
      "18j retry after raw expiry -> 202 duplicate, daily count unchanged (replay key outlives the raw row); changed payload -> 409",
      `first ${lateFirst.status} ${JSON.stringify(afterLateFirst)}; expired ${JSON.stringify(afterLateExpiry)}; retry ${lateRetry.status} ${JSON.stringify(lateRetry.json)} ${JSON.stringify(afterLateRetry)}; conflict ${lateConflict.status}`
    );
  } catch (error) {
    fail("unexpected error", error instanceof Error ? error.message : String(error));
  } finally {
    await stopServerAndWait();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    if (error instanceof ProofRefusal) {
      console.error(`REFUSED: ${error.message}`);
      process.exit(2);
    }
    console.log(`FAIL unexpected error - ${error instanceof Error ? error.message : String(error)}`);
    console.log("RESULT: FAIL (proof aborted)");
    process.exit(1);
  }
  console.log(failures === 0 ? "RESULT: PASS" : `RESULT: FAIL (${failures} failing step(s))`);
  process.exit(failures === 0 ? 0 : 1);
}
