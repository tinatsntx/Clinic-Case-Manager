// Run from sync-backend after building both trees. The database must be an
// empty, disposable PostgreSQL 16 database dedicated to this rehearsal.
"use strict";

const { spawn, spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { readdirSync } = require("node:fs");
const { devNull } = require("node:os");
const { join, resolve } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const {
  FIXTURE, FIXTURE_SENTINELS, loggedRequests, scannerSelfTestPasses, scanLogText, syntheticCaseEnvelope
} = require("./web-sync-ci-runtime-logs.cjs");

const RELEASE_API = "7ce4d0bd0cce769a9e9a1c8a70820f542e54b477";
const RELEASE_WEB = "63862417";
const RELEASE_RECEIPTS = 42;
const TRIGGER_MIGRATION = "048_cdl_case_sync_xid_update_trigger.sql";
const DATABASE = "ccm_clinic_version_matrix";
const ROLE = "synthetic_bootstrap";
const LOG_LIMIT = 1024 * 1024;
const CASE_ROUTE = `/v1/cdl-cases/${FIXTURE.caseId}`;
const PULL = "/v1/sync/cdl-cases/pull";
const PHONE_EDIT = "LOGSENTINEL phone edit";
const UPGRADE_EDIT = "LOGSENTINEL upgrade edit";
const CANDIDATE_PUSH_EDIT = "LOGSENTINEL candidate push edit";
const ROLLBACK_EDIT = "LOGSENTINEL rollback edit";

class MatrixFailure extends Error {}

function check(condition, label) {
  if (!condition) throw new MatrixFailure(label);
}

function sameReceipts(first, second) {
  return first.length === second.length && first.every((row, index) => {
    const other = second[index];
    return row.version === other.version &&
      row.filename === other.filename &&
      row.checksum_sha256 === other.checksum_sha256 &&
      row.applied_at === other.applied_at &&
      row.receipt_xid === other.receipt_xid;
  });
}

function upgradeMatches(before, after, migrations) {
  return before.length === RELEASE_RECEIPTS &&
    after.length > before.length &&
    after.length === migrations.length &&
    migrations.includes(TRIGGER_MIGRATION) &&
    sameReceipts(before, after.slice(0, RELEASE_RECEIPTS)) &&
    after.every((row, index) => row.filename === migrations[index] &&
      row.version === Number(migrations[index].slice(0, 3))) &&
    after.slice(RELEASE_RECEIPTS).every((row) => row.version > RELEASE_RECEIPTS);
}

function releaseRejectedMigration(result) {
  // This archived CLI predates the structured missing_from_release code.
  return !result.error && result.status === 1 && !result.signal &&
    /^Applied migration 043_cdl_case_soft_restore_audit_action\.sql is missing from this release\.$/mu
      .test(result.stderr ?? "");
}

function cursorVersion(cursor) {
  if (typeof cursor !== "string") return undefined;
  try {
    return JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"))?.v;
  } catch {
    return undefined;
  }
}

function routeTemplate(path) {
  return path.replace(FIXTURE.caseId, ":id").replace(/(\/iphone-backup\/sessions\/)[a-f0-9-]{36}(?=\/|$)/u, "$1:id");
}

// Bounded reasons only: scanner labels and request templates, never log text.
function logProblems(log, requests, token) {
  if (!scannerSelfTestPasses()) return ["scanner_self_test"];
  const problems = scanLogText(log, { ...FIXTURE_SENTINELS, token }).map((label) => `pattern:${label}`);
  if (requests.length === 0) problems.push("no_requests");
  const logged = loggedRequests(log);
  for (const { method, path, status } of requests) {
    // The release logs concrete paths. The candidate logs registered templates.
    const template = routeTemplate(path);
    const pair = logged.findIndex((entry) => entry.method === method && entry.status === status &&
      (entry.path === path || entry.path === template));
    if (pair < 0) {
      problems.push(`unlogged:${method} ${template} ${status}`);
      continue;
    }
    logged.splice(pair, 1);
  }
  return problems;
}

function logIsClean(log, requests, token) {
  return logProblems(log, requests, token).length === 0;
}

function readReceipts(pool) {
  return pool.query(`
    SELECT version, filename, checksum_sha256, applied_at::text, xmin::text AS receipt_xid
    FROM public.ccm_schema_migrations
    ORDER BY version
  `).then(({ rows }) => rows);
}

function caseXid(pool) {
  return pool.query("SELECT sync_xid::text FROM public.cdl_cases WHERE stable_id = $1", [FIXTURE.caseId])
    .then(({ rows }) => BigInt(rows[0].sync_xid));
}

function childEnv(databaseUrl, sha, token) {
  const hostEnv = {};
  for (const key of ["PATH", "Path", "SystemRoot", "TEMP", "TMP", "TMPDIR"]) {
    if (process.env[key]) hostEnv[key] = process.env[key];
  }
  return {
    ...hostEnv,
    NODE_ENV: "production",
    CI: "true",
    DOTENV_CONFIG_PATH: devNull,
    DATABASE_URL: databaseUrl,
    PGCONNECT_TIMEOUT: "5",
    PORT: "0",
    BUILD_COMMIT: sha,
    AUTH_MODE: "token",
    DEV_AUTH_ENABLED: "false",
    SYNC_API_TOKEN: token,
    SYNC_API_ROLE: "admin",
    SYNC_API_ACTOR_ID: FIXTURE.actorId,
    CORS_ORIGIN: "https://clinic-ci.invalid",
    LOG_LEVEL: "info",
    IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "true",
    PATIENT_SYNC_ENABLED: "true",
    IPHONE_BACKUP_IMPORT_ENABLED: "true",
    IPHONE_IMPORT_SESSION_ENABLED: "true",
    RUN_MIGRATIONS_ON_START: "false",
    SEED_SYNTHETIC_DATA: "false"
  };
}

function migrate(build, expectedRollback = false) {
  const result = spawnSync(process.execPath, ["dist/db/migrate.js"], {
    cwd: build.cwd, env: build.env, encoding: "utf8", timeout: 120_000, maxBuffer: LOG_LIMIT
  });
  check(scanLogText(`${result.stdout ?? ""}\n${result.stderr ?? ""}`, {
    ...FIXTURE_SENTINELS, token: build.env.SYNC_API_TOKEN
  }).length === 0, "MIGRATOR_LOG_SCAN");
  if (expectedRollback) {
    check(releaseRejectedMigration(result), "MISSING_FROM_RELEASE");
    return;
  }
  check(!result.error && result.status === 0 && !result.signal, "MIGRATOR_EXIT");
}

async function withApi(build, exercise) {
  const child = spawn(process.execPath, ["dist/server.js"], {
    cwd: build.cwd, env: build.env, stdio: ["ignore", "pipe", "pipe"]
  });
  const requests = [];
  const logs = [];
  let closed = false;
  let logBytes = 0;
  let port;
  const done = new Promise((resolve) => child.once("close", () => { closed = true; resolve(); }));
  child.on("error", () => { closed = true; });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk) => {
      logBytes += chunk.length;
      if (logBytes > LOG_LIMIT) {
        child.kill();
        return;
      }
      logs.push(chunk);
    });
  }

  const token = build.env.SYNC_API_TOKEN;
  async function call(method, path, status, label, body) {
    let response;
    let json;
    try {
      response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { "content-type": "application/json" })
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(10_000)
      });
      json = await response.json();
    } catch {
      throw new MatrixFailure(label);
    }
    check(response.status === status, label);
    requests.push({ method, path, status });
    return json;
  }

  let result;
  try {
    // Use the server's actual ephemeral port. Check the running build over HTTP.
    for (let attempt = 0; attempt < 300 && !port && !closed; attempt += 1) {
      port = /Server listening at http:\/\/127\.0\.0\.1:(\d+)/u
        .exec(Buffer.concat(logs).toString("utf8"))?.[1];
      if (!port) await delay(100);
    }
    check(port && !closed, "API_START");
    const health = await call("GET", "/health", 200, "API_HEALTH");
    check(health?.ok === true && health.buildCommit === build.env.BUILD_COMMIT, "API_BUILD");
    result = await exercise(call);
  } finally {
    // Let the last request lines reach the pipe before stopping the server.
    for (let attempt = 0; attempt < 30 && !closed &&
      logProblems(Buffer.concat(logs).toString("utf8"), requests, token).some((p) => p.startsWith("unlogged:"));
      attempt += 1) {
      await delay(100);
    }
    if (!closed) child.kill();
    if (!closed) await Promise.race([done, delay(5000, undefined, { ref: false })]);
    if (!closed) {
      child.kill("SIGKILL");
      await Promise.race([done, delay(5000, undefined, { ref: false })]);
    }
    check(closed, "API_STOP");
  }
  check(logBytes <= LOG_LIMIT, "API_LOG_SCAN log_limit");
  const problems = logProblems(Buffer.concat(logs).toString("utf8"), requests, token);
  check(problems.length === 0, `API_LOG_SCAN ${problems.join("; ")}`);
  return result;
}

function edit(envelope, marker, source = "web") {
  return {
    ...envelope,
    record: { ...envelope.record, cdlFollowUpResponseSummary: marker },
    sync: {
      ...envelope.sync,
      baseSyncVersion: envelope.sync.syncVersion,
      updatedAt: new Date().toISOString(),
      updateSource: source
    }
  };
}

function pull(call, sinceCursor, status = 200, label = "PHONE_PULL") {
  return call("POST", PULL, status, label, { clientId: FIXTURE.clientId, sinceCursor });
}

function findsEdit(page, marker, version) {
  return page?.hasMore === false && page.cases?.some(({ record, sync }) =>
    sync.stableId === FIXTURE.caseId && sync.deletedAt === null &&
    record.cdlFollowUpResponseSummary === marker && sync.syncVersion === version);
}

async function baselinePhone(call, fixture) {
  const created = await call("POST", "/v1/cdl-cases", 201, "RELEASE_CREATE", fixture);
  const read = await call("GET", CASE_ROUTE, 200, "RELEASE_READ");
  check(read?.sync?.stableId === FIXTURE.caseId && read.sync.syncVersion === created?.sync?.syncVersion, "RELEASE_READ");
  const first = await pull(call, null);
  check(cursorVersion(first?.nextCursor) === 1 &&
    findsEdit(first, FIXTURE.followUpSummary, read.sync.syncVersion), "RELEASE_V1_PULL");

  const changed = edit(read, PHONE_EDIT, "iphone");
  const pushed = await call("POST", "/v1/sync/cdl-cases/push", 200, "RELEASE_V1_PUSH", {
    clientId: FIXTURE.clientId,
    baseCursor: first.nextCursor,
    changes: [{
      stableId: FIXTURE.caseId,
      operation: "upsert",
      baseSyncVersion: read.sync.syncVersion,
      clientUpdatedAt: changed.sync.updatedAt,
      case: changed
    }]
  });
  const accepted = pushed?.accepted?.[0];
  check(pushed?.accepted?.length === 1 && pushed.conflicts?.length === 0 && pushed.rejected?.length === 0 &&
    accepted.stableId === FIXTURE.caseId && accepted.status === "updated" &&
    accepted.syncVersion === read.sync.syncVersion + 1 && cursorVersion(pushed.nextCursor) === 1,
  "RELEASE_V1_PUSH");
  const current = await call("GET", CASE_ROUTE, 200, "RELEASE_PHONE_EDIT_READ");
  check(current?.record?.cdlFollowUpResponseSummary === PHONE_EDIT &&
    current?.sync?.syncVersion === accepted.syncVersion, "RELEASE_PHONE_EDIT_READ");
  return { cursor: pushed.nextCursor, current };
}

async function upgradeApi(call, legacy) {
  const updated = await call("PUT", CASE_ROUTE, 200, "CANDIDATE_LEGACY_EDIT", edit(legacy.current, UPGRADE_EDIT));
  check(updated?.record?.cdlFollowUpResponseSummary === UPGRADE_EDIT &&
    updated?.sync?.syncVersion === legacy.current.sync.syncVersion + 1, "CANDIDATE_LEGACY_EDIT");
  const replay = await pull(call, legacy.cursor);
  check(cursorVersion(replay?.nextCursor) === 3 &&
    findsEdit(replay, UPGRADE_EDIT, updated.sync.syncVersion), "CANDIDATE_V1_REPLAY");

  const archived = await call("DELETE", CASE_ROUTE, 200, "CANDIDATE_ARCHIVE");
  check(archived?.sync?.deletedAt && archived.sync.syncVersion === updated.sync.syncVersion + 1, "CANDIDATE_ARCHIVE");
  const archivedFeed = await pull(call, replay.nextCursor);
  check(archivedFeed?.tombstones?.some(({ stableId, syncVersion }) =>
    stableId === FIXTURE.caseId && syncVersion === archived.sync.syncVersion), "CANDIDATE_TOMBSTONE");

  const restored = await call("POST", `${CASE_ROUTE}/unarchive`, 200, "CANDIDATE_UNARCHIVE", {
    baseSyncVersion: archived.sync.syncVersion
  });
  check(restored?.sync?.deletedAt === null &&
    restored.sync.syncVersion === archived.sync.syncVersion + 1, "CANDIDATE_UNARCHIVE");
  const checkpoint = await pull(call, archivedFeed.nextCursor);
  check(cursorVersion(checkpoint?.nextCursor) === 3 &&
    findsEdit(checkpoint, UPGRADE_EDIT, restored.sync.syncVersion), "CANDIDATE_V3_PULL");

  // An installed older iPhone still sends its v1 cursor without a feed epoch.
  const changed = edit(restored, CANDIDATE_PUSH_EDIT, "iphone");
  const pushed = await call("POST", "/v1/sync/cdl-cases/push", 200, "CANDIDATE_V1_PUSH", {
    clientId: FIXTURE.clientId,
    baseCursor: legacy.cursor,
    changes: [{
      stableId: FIXTURE.caseId,
      operation: "upsert",
      baseSyncVersion: restored.sync.syncVersion,
      clientUpdatedAt: changed.sync.updatedAt,
      case: changed
    }]
  });
  const accepted = pushed?.accepted?.[0];
  check(pushed?.accepted?.length === 1 && pushed.conflicts?.length === 0 && pushed.rejected?.length === 0 &&
    accepted?.stableId === FIXTURE.caseId && accepted.status === "updated" &&
    accepted.syncVersion === restored.sync.syncVersion + 1, "CANDIDATE_V1_PUSH");

  const pushedFeed = await pull(call, checkpoint.nextCursor, 200, "CANDIDATE_PUSH_V3_PULL");
  check(cursorVersion(pushedFeed?.nextCursor) === 3 &&
    findsEdit(pushedFeed, CANDIDATE_PUSH_EDIT, accepted.syncVersion), "CANDIDATE_PUSH_V3_PULL");
  return { cursor: pushedFeed.nextCursor, version: accepted.syncVersion };
}

function withPhoneWritesPaused(build) {
  return { ...build, env: { ...build.env,
    IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "false",
    PATIENT_SYNC_ENABLED: "false",
    TASK_ITEM_SYNC_ENABLED: "false",
    OPERATIONAL_ASSET_SYNC_ENABLED: "false",
    DOCTOR_CONTACT_SYNC_ENABLED: "false",
    PENDING_REVIEW_SYNC_ENABLED: "false",
    IPHONE_BACKUP_IMPORT_ENABLED: "false",
    IPHONE_IMPORT_SESSION_ENABLED: "false",
    IMPROVEMENT_SYSTEM_ENABLED: "false"
  } };
}

const backup = "/v1/imports/iphone-backup";

async function checkPendingSession(call, sessionId) {
  const result = await call("GET", `${backup}/sessions/${sessionId}`, 200, "SESSION_ENABLED_GET");
  check(result?.session?.id === sessionId && result.session.status === "pending", "SESSION_STILL_PENDING");
}

async function checkPausedSessions(call, sessionId) {
  const session = `${backup}/sessions/${sessionId}`;
  for (const [method, path] of [
    ["POST", `${backup}/sessions`], ["GET", session], ["POST", `${session}/cancel`],
    ["POST", `${session}/dry-run-upload`], ["POST", `${session}/commit-upload`]
  ]) {
    const label = `SESSION_PAUSED ${method} ${routeTemplate(path)}`;
    const refused = await call(method, path, 404, label, method === "POST" ? {} : undefined);
    check(refused?.error === "not_found", label);
  }
}

async function checkIndependentSessionGate(build, sessionId) {
  const env = { ...build.env, IPHONE_BACKUP_IMPORT_ENABLED: "true", IPHONE_IMPORT_SESSION_ENABLED: "false" };
  await withApi({ ...build, env }, async call => {
    const dryRun = await call("POST", `${backup}/dry-run`, 200, "BACKUP_IMPORT_ENABLED",
      { schemaVersion: 1, cdlCases: [] });
    check(dryRun?.source === "iphone_backup" && dryRun.recordsFound === 0 && dryRun.committed === false,
      "BACKUP_IMPORT_ENABLED");
    await checkPausedSessions(call, sessionId);
  });
}

async function checkPausedPhoneWrites(call, checkpoint, sessionId) {
  const archive = {
    clientId: FIXTURE.clientId,
    changes: [{ stableId: FIXTURE.caseId, operation: "archive", baseSyncVersion: checkpoint.version,
      clientUpdatedAt: new Date().toISOString() }]
  };
  for (const [method, path, body] of [
    ["POST", "/v1/sync/cdl-cases/push", archive],
    ["POST", PULL], ["PUT", "/v1/sync/iphone-dashboard"],
    ["POST", "/v1/sync/patients/push"], ["POST", "/v1/sync/task-items/push"],
    ["POST", "/v1/sync/operational-assets/push"], ["POST", "/v1/sync/doctor-contacts/push"],
    ["POST", "/v1/sync/pending-reviews/push"], ["POST", "/v1/sync/pending-reviews/resolution-requests"],
    ["POST", "/v1/sync/pending-reviews/resolution-requests/acknowledge"],
    ["POST", `${backup}/dry-run`], ["POST", `${backup}/commit`],
    ["POST", "/v1/improvement/events/batch"], ["POST", "/v1/sync/lab-work-logs/push"],
    ["POST", "/v1/imports/lab-work-logs/sessions"]
  ]) {
    const label = `PAUSED ${method} ${path.replace(FIXTURE.caseId, ":id")}`;
    const refused = await call(method, path, 404, label, body ?? {});
    check(refused?.error === "not_found", label);
  }
  await checkPausedSessions(call, sessionId);
  const preserved = await call("GET", CASE_ROUTE, 200, "ROLLBACK_PAUSED_CASE");
  check(preserved?.sync?.deletedAt === null && preserved.sync.syncVersion === checkpoint.version,
    "ROLLBACK_PAUSED_ARCHIVE_NO_WRITE");
}

async function rollbackApi(call, checkpoint, sessionId) {
  const current = await call("GET", CASE_ROUTE, 200, "ROLLBACK_READ");
  check(current?.record?.cdlFollowUpResponseSummary === CANDIDATE_PUSH_EDIT &&
    current?.sync?.syncVersion === checkpoint.version, "ROLLBACK_READ");
  const history = await call("GET", `/v1/audit/cdl-cases/${FIXTURE.caseId}`, 200, "ROLLBACK_AUDIT");
  check(history?.data?.some((event) => event.action === "soft_restore"), "ROLLBACK_SOFT_RESTORE_AUDIT");

  await checkPausedPhoneWrites(call, checkpoint, sessionId);

  const written = await call("PUT", CASE_ROUTE, 200, "ROLLBACK_EDIT", edit(current, ROLLBACK_EDIT));
  const version = checkpoint.version + 1;
  check(written?.record?.cdlFollowUpResponseSummary === ROLLBACK_EDIT &&
    written?.sync?.syncVersion === version, "ROLLBACK_EDIT");
  return version;
}

async function checkRollbackCursor(call, checkpoint, version) {
  const rejected = await pull(call, checkpoint.cursor, 400, "ROLLBACK_V3_REJECTION");
  check(rejected?.error === "invalid_cursor", "ROLLBACK_INVALID_CURSOR");
  // Replay the IP-02 wire behavior for a phone that connected during rollback.
  const recovered = await pull(call, null);
  check(cursorVersion(recovered?.nextCursor) === 1 &&
    findsEdit(recovered, ROLLBACK_EDIT, version), "ROLLBACK_FRESH_V1_PULL");
}

async function checkRollbackPatientPush(call, pool) {
  const route = "/v1/sync/patients/push";
  const stableId = "00000000-0000-4000-8000-00000c1c0138";
  const createdAt = "2026-11-28T00:00:00.000Z";
  const updatedAt = "2026-11-28T00:01:00.000Z";
  const patient = {
    contractVersion: 1,
    recordType: "patient",
    record: { id: stableId, last4: "0137", riskLevel: "low", displayKey: FIXTURE.patientIdentifier, createdAt, updatedAt: createdAt },
    sync: {
      stableId, syncVersion: 1, baseSyncVersion: 0, createdAt, updatedAt: createdAt,
      updateSource: "iphone", sourceDeviceId: null, deletedAt: null, lastSyncedAt: null,
      updatedByUserId: null, conflict: null
    }
  };
  const seeded = await call("POST", route, 200, "ROLLBACK_PATIENT_SEED", { patients: [patient] });
  check(seeded?.upserted === 1, "ROLLBACK_PATIENT_SEED");

  const readState = async () => {
    const { rows: [state] } = await pool.query(`
      SELECT (SELECT count(*)::int FROM public.patients) AS row_count, sync_version, risk_level
      FROM public.patients WHERE stable_id = $1
    `, [stableId]);
    return state;
  };
  const before = await readState();
  check(before?.row_count > 0 && before.sync_version === 1 && before.risk_level === "low",
    "ROLLBACK_PATIENT_INITIAL_STATE");

  const rejected = await call("POST", route, 400, "ROLLBACK_PATIENT_PUSH_REJECTION", {
    pushContract: "version-checked-v1",
    patients: [{
      ...patient,
      record: { ...patient.record, riskLevel: "high", updatedAt },
      sync: { ...patient.sync, updatedAt }
    }]
  });
  check(rejected?.error === "invalid_body", "ROLLBACK_PATIENT_INVALID_BODY");
  const after = await readState();
  check(after?.row_count === before.row_count && after.sync_version === before.sync_version &&
    after.risk_level === before.risk_level, "ROLLBACK_PATIENT_STATE_UNCHANGED");
}

async function run(candidate, release, pool) {
  let phase = "DATABASE";
  try {
    const { rows: [database] } = await pool.query(`
      SELECT current_setting('server_version_num')::int AS version,
        NOT EXISTS (SELECT 1 FROM pg_class WHERE relnamespace = 'public'::regnamespace) AS empty
    `);
    check(database.version >= 160000 && database.version < 170000 && database.empty, "EMPTY_POSTGRES_16");

    phase = "PHASE_1_RELEASE_BASELINE";
    migrate(release);
    const before = await readReceipts(pool);
    check(before.length === RELEASE_RECEIPTS && before.every((row, index) => row.version === index + 1),
      "RELEASE_LEDGER");
    const { syntheticSeedCases } = require(join(release.cwd, "dist/db/seedData.js"));
    const fixture = syntheticCaseEnvelope(syntheticSeedCases[0], FIXTURE.patientIdentifier);
    const { legacy, sessionId } = await withApi(release, async call => {
      const created = await call("POST", `${backup}/sessions`, 201, "RELEASE_CREATE_SESSION", {});
      check(typeof created?.id === "string" && created.session?.id === created.id, "RELEASE_CREATE_SESSION");
      await checkPendingSession(call, created.id);
      return { legacy: await baselinePhone(call, fixture), sessionId: created.id };
    });
    console.log(`PASS ${phase} ledger=${before.length}`);

    phase = "PHASE_2_UPGRADE";
    migrate(candidate);
    const upgraded = await readReceipts(pool);
    const migrations = readdirSync(join(candidate.cwd, "dist/db/migrations")).filter((name) => name.endsWith(".sql")).sort();
    check(upgradeMatches(before, upgraded, migrations), "UPGRADE_LEDGER");
    const checkpoint = await withApi(candidate, async call => {
      await checkPendingSession(call, sessionId);
      return upgradeApi(call, legacy);
    });
    const beforeRollbackXid = await caseXid(pool);
    console.log(`PASS ${phase} ledger=${upgraded.length}`);

    phase = "PHASE_3_ROLLBACK";
    migrate(release, true);
    const afterRejection = await readReceipts(pool);
    check(sameReceipts(upgraded, afterRejection), "ROLLBACK_REJECTED_LEDGER");
    await withApi(withPhoneWritesPaused(candidate), call => checkPausedPhoneWrites(call, checkpoint, sessionId));
    const rollbackVersion = await withApi(withPhoneWritesPaused(release), call => rollbackApi(call, checkpoint, sessionId));
    console.log("PASS CANDIDATE_AND_ROLLBACK_PHONE_WRITE_GATES");
    await checkIndependentSessionGate(candidate, sessionId);
    await checkIndependentSessionGate(release, sessionId);
    console.log("PASS CANDIDATE_AND_ROLLBACK_INDEPENDENT_SESSION_GATE");
    // A separate synthetic process exercises older wire contracts with routes enabled.
    await withApi(release, async (call) => {
      await checkRollbackCursor(call, checkpoint, rollbackVersion);
      await checkRollbackPatientPush(call, pool);
    });
    check(await caseXid(pool) > beforeRollbackXid, "ROLLBACK_UPDATE_XID");
    const rolledBack = await readReceipts(pool);
    check(sameReceipts(upgraded, rolledBack), "ROLLBACK_API_LEDGER");
    console.log("PASS MISSING_FROM_RELEASE");
    console.log("PASS ROLLBACK_INVALID_CURSOR_RECOVERED");
    console.log("PASS ROLLBACK_PATIENT_PUSH_REJECTED_NO_WRITE");
    console.log(`PASS ${phase} ledger=${rolledBack.length}`);

    phase = "PHASE_4_ROLL_FORWARD";
    migrate(candidate);
    const rolledForward = await readReceipts(pool);
    check(sameReceipts(rolledBack, rolledForward), "ROLL_FORWARD_LEDGER");
    await withApi(candidate, async (call) => {
      await checkPendingSession(call, sessionId);
      // Simulate a different phone that kept its pre-rollback v3 checkpoint.
      const page = await pull(call, checkpoint.cursor, 200, "ROLL_FORWARD_V3_PULL");
      check(cursorVersion(page?.nextCursor) === 3 && page.nextCursor !== checkpoint.cursor &&
        findsEdit(page, ROLLBACK_EDIT, rollbackVersion), "ROLL_FORWARD_V3_EDIT");
    });
    console.log(`PASS ${phase} ledger=${rolledForward.length}`);
    console.log("PASS RUNTIME_LOG_SCAN");
  } catch (error) {
    console.error(`FAIL ${phase} ${error instanceof MatrixFailure ? error.message : "UNEXPECTED_FAILURE"}`);
    process.exitCode = 1;
  }
}

async function main() {
  const releaseDir = process.argv[2];
  const sha = process.env.CLINIC_MATRIX_CANDIDATE_SHA;
  const port = Number(process.env.CLINIC_MATRIX_DATABASE_PORT);
  check(process.argv.length === 3 && releaseDir && /^[a-f0-9]{40}$/u.test(sha ?? "") &&
    sha !== RELEASE_API && Number.isInteger(port) && port > 0 && port <= 65535, "MATRIX_INPUTS");
  const candidateDir = process.cwd();
  const archivedDir = resolve(releaseDir);
  check(archivedDir !== candidateDir, "RELEASE_BUILD_DIRECTORY");

  const databaseUrl = new URL(`postgresql://${ROLE}@127.0.0.1:${port}/${DATABASE}`);
  databaseUrl.searchParams.set("connect_timeout", "5");
  databaseUrl.searchParams.set("options", "-c statement_timeout=30000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=30000");
  const token = randomBytes(24).toString("hex");
  const candidate = { cwd: candidateDir, env: childEnv(databaseUrl.href, sha, token) };
  const release = { cwd: archivedDir, env: childEnv(databaseUrl.href, RELEASE_API, token) };
  const { Pool } = require(join(candidateDir, "node_modules/pg"));
  const pool = new Pool({
    connectionString: databaseUrl.href, max: 1, connectionTimeoutMillis: 5000, query_timeout: 10_000
  });
  pool.on("error", () => {});
  try {
    console.log(`RELEASE_API=${RELEASE_API} RELEASE_WEB=${RELEASE_WEB} CANDIDATE_API=${sha}`);
    await run(candidate, release, pool);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`FAIL ${error instanceof MatrixFailure ? error.message : "MATRIX_SETUP_OR_CLEANUP"}`);
    process.exitCode = 1;
  });
}

module.exports = { cursorVersion, logIsClean, logProblems, releaseRejectedMigration, sameReceipts, upgradeMatches };
