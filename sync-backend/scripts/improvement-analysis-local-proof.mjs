// DEV-ONLY end-to-end proof for the admin-triggered bounded improvement analysis run.
// SYNTHETIC DATA ONLY. Never point this at a shared, staging, or production database.
//
// Exact invocation (from the repo root, against a DISPOSABLE local Postgres such as the AGENTS.md
// Cloud-VM cluster on port 5433):
//
//   cd sync-backend
//   npm ci
//   IMPROVEMENT_PROOF_DISPOSABLE_DB=yes \
//   NODE_ENV=development \
//   DATABASE_URL=postgres://ccm_sync:ccm_sync_dev@localhost:5433/ccm_sync \
//   node scripts/improvement-analysis-local-proof.mjs
//
// Refuses to run unless ALL of these hold:
//   - DATABASE_URL hostname is exactly "localhost" or "127.0.0.1" (no host/hostaddr query overrides)
//   - IMPROVEMENT_PROOF_DISPOSABLE_DB=yes
//   - NODE_ENV is not "production"
// It spawns `tsx src/server.ts` on 127.0.0.1:8798 with an explicit minimal env (dev auth, dummy hash
// secret, improvement flag on, migrations on start) and talks ONLY to http://127.0.0.1:8798.
// It inserts two synthetic demo accounts with fresh random UUIDs (so reruns never collide), posts
// 515 synthetic enum-only events, runs the analysis, and walks the human release ladder.
// It never deletes data. No shebang: this file must stay importable by Vitest/vite-node.

import { spawn } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const PORT = 8798;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DUMMY_HASH_SECRET = "synthetic-local-proof-hash-secret-0000";
const SCHEMA_VERSION = "1.0.0";
const EVENT_SCHEMA = "ccm.improvementEvent.v1";
const BATCH_SCHEMA = "ccm.improvementEventBatch.v1";
const CANDIDATE_VERSION = "runtime.completion-guided.v1";
const ALLOWED_DB_HOSTS = new Set(["localhost", "127.0.0.1"]);

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;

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

export function guardEnvironment(env = process.env) {
  if (env.IMPROVEMENT_PROOF_DISPOSABLE_DB !== "yes") {
    return "set IMPROVEMENT_PROOF_DISPOSABLE_DB=yes to confirm the database is disposable";
  }
  if (env.NODE_ENV === "production") return "NODE_ENV=production is not allowed";
  if (!env.DATABASE_URL) return "DATABASE_URL is required";
  let url;
  try {
    url = new URL(env.DATABASE_URL);
  } catch {
    return "DATABASE_URL is not a valid URL";
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) return "DATABASE_URL must be postgres://";
  if (!ALLOWED_DB_HOSTS.has(url.hostname)) return "DATABASE_URL host must be localhost or 127.0.0.1";
  if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) {
    return "DATABASE_URL must not override the host via query parameters";
  }
  return null;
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

function syntheticUuid(label) {
  const hex = createHash("sha256").update(`improvement-proof:${label}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function syntheticEvents(configurationVersion, counts) {
  const occurredAt = new Date(Date.now() - 5 * 60 * 1_000).toISOString();
  const events = [];
  const add = (eventType, runIndex, stage) =>
    events.push({
      schemaVersion: EVENT_SCHEMA,
      eventId: syntheticUuid(`${configurationVersion}:event:${events.length}`),
      workflowRunId: syntheticUuid(`${configurationVersion}:run:${runIndex}`),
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
  return events;
}

async function api(method, path, { user, role = "admin", body } = {}) {
  const headers = {};
  if (user) {
    headers["x-dev-user"] = user;
    headers["x-dev-role"] = role;
  }
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

async function healthy() {
  try {
    const response = await fetch(`${BASE_URL}/health`, { signal: AbortSignal.timeout(1_000) });
    return response.status === 200;
  } catch {
    return false;
  }
}

function startServer(databaseUrl) {
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? tmpdir(),
    // Point dotenv at a path that does not exist so a local .env cannot inject other settings.
    DOTENV_CONFIG_PATH: join(tmpdir(), `ccm-improvement-proof-no-env-${randomUUID()}`),
    DOTENV_CONFIG_QUIET: "true",
    NODE_ENV: "development",
    PORT: String(PORT),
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
  const child = spawn(join(backendRoot, "node_modules", ".bin", "tsx"), ["src/server.ts"], {
    cwd: backendRoot,
    env,
    stdio: ["ignore", "inherit", "inherit"]
  });
  return child;
}

async function waitForHealth(child, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return false;
    if (await healthy()) return true;
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  }
  return false;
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

async function main() {
  const refusal = guardEnvironment();
  if (refusal) refuse(refusal);
  const databaseUrl = process.env.DATABASE_URL;

  if (await healthy()) refuse(`something is already listening on ${BASE_URL}; stop it first`);

  console.log("Synthetic improvement analysis local proof (disposable DB only).");
  const server = startServer(databaseUrl);
  const stopServer = () => {
    if (server.exitCode === null) server.kill("SIGTERM");
  };
  process.on("exit", stopServer);
  const db = new pg.Client({ connectionString: databaseUrl });

  try {
    // 1. Server up (migrations run on start).
    if (!check(await waitForHealth(server), "1 server healthy on 127.0.0.1", BASE_URL)) return;
    await db.connect();

    // 2. Flag on: route answers (not the disabled 404).
    const probe = await api("GET", "/v1/improvement/config");
    check(probe.status !== 404, "2 improvement routes enabled", `GET /config without membership -> ${probe.status}`);

    // 3. Synthetic account + owner membership whose contributor bucket is inside the 10% canary.
    const accountId = randomUUID();
    let admin = null;
    for (let index = 0; index < 10_000 && !admin; index += 1) {
      const candidateUser = `synthetic-proof-admin-${index}`;
      if (canaryBucket(accountId, candidateUser) < 10) admin = candidateUser;
    }
    if (!check(admin !== null, "3a synthetic canary admin found")) return;
    await insertAccount(db, accountId, "Synthetic Improvement Proof", admin, "owner");
    pass("3b synthetic demo account and owner membership inserted", `bucket ${canaryBucket(accountId, admin)}`);

    const runAnalysis = () => api("POST", "/v1/improvement/admin/analysis-runs", { user: admin, body: { schemaVersion: SCHEMA_VERSION } });

    // 4. Empty account -> no_data.
    const empty = await runAnalysis();
    check(empty.status === 200 && empty.json?.status === "no_data", "4 empty analysis -> no_data", `${empty.status} ${empty.json?.status}`);

    // 5. 515 synthetic events in 6 batches.
    const events = [
      ...syntheticEvents("builtin.v1", { started: 150, completed: 110, succeeded: 20 }),
      ...syntheticEvents(CANDIDATE_VERSION, { started: 110, completed: 105, succeeded: 20 })
    ];
    const batches = [];
    for (let index = 0; index < events.length; index += 100) batches.push(events.slice(index, index + 100));
    let accepted = 0;
    let allAccepted = true;
    for (const batch of batches) {
      const response = await api("POST", "/v1/improvement/events/batch", {
        user: admin,
        body: { schemaVersion: BATCH_SCHEMA, events: batch }
      });
      allAccepted &&= response.status === 202;
      accepted += response.json?.accepted ?? 0;
    }
    check(allAccepted && accepted === 515 && batches.length === 6, "5 posted 515 events in 6 batches", `accepted ${accepted}`);

    // 6. Retry batch 1 -> all duplicates; summary still 515.
    const retry = await api("POST", "/v1/improvement/events/batch", {
      user: admin,
      body: { schemaVersion: BATCH_SCHEMA, events: batches[0] }
    });
    check(
      retry.status === 202 && retry.json?.accepted === 0 && retry.json?.duplicates === 100,
      "6a retried batch is deduplicated",
      `accepted ${retry.json?.accepted} duplicates ${retry.json?.duplicates}`
    );
    const summary = await api("GET", "/v1/improvement/summary", { user: admin });
    check(summary.json?.totalEventCount === 515, "6b summary not double counted", `totalEventCount ${summary.json?.totalEventCount}`);

    // 7. Analysis -> candidate created; rerun -> same candidate; exactly one stored.
    const created = await runAnalysis();
    const candidate = created.json?.candidate;
    check(
      created.status === 201 &&
        created.json?.status === "candidate_created" &&
        created.json?.opportunity?.selectedProblem === "low_completion" &&
        candidate?.releasable === true &&
        created.json?.released === false,
      "7a analysis created a releasable candidate without releasing",
      `${created.status} ${created.json?.status}`
    );
    console.log(JSON.stringify(created.json, null, 2));
    if (!candidate) return;
    const rerun = await runAnalysis();
    check(
      rerun.status === 200 && rerun.json?.status === "candidate_existing" && rerun.json?.candidate?.candidateId === candidate.candidateId,
      "7b rerun returns the same candidate",
      `${rerun.status} ${rerun.json?.status}`
    );
    const counts = await db.query(
      `SELECT
         (SELECT COUNT(*) FROM improvement_candidates WHERE account_id = $1)::int AS candidates,
         (SELECT COUNT(*) FROM improvement_evaluation_receipts WHERE account_id = $1)::int AS receipts,
         (SELECT COUNT(*) FROM improvement_evaluation_datasets WHERE account_id = $1 AND data_posture = 'synthetic' AND status = 'frozen')::int AS datasets,
         (SELECT COUNT(*) FROM improvement_releases WHERE account_id = $1)::int AS releases`,
      [accountId]
    );
    check(
      JSON.stringify(counts.rows[0]) === JSON.stringify({ candidates: 1, receipts: 1, datasets: 1, releases: 0 }),
      "7c one candidate, one receipt, one synthetic frozen dataset, zero releases",
      JSON.stringify(counts.rows[0])
    );

    // 8. Analysis released nothing.
    const configAfterAnalysis = await api("GET", "/v1/improvement/config", { user: admin });
    check(configAfterAnalysis.json?.configVersion === "builtin.v1", "8 config still builtin after analysis");

    // 9. Human synthetic release; synthetic is never served.
    const releaseExpiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1_000).toISOString();
    const syntheticReleaseId = randomUUID();
    const syntheticRelease = await api("POST", "/v1/improvement/admin/releases", {
      user: admin,
      body: {
        schemaVersion: SCHEMA_VERSION,
        releaseId: syntheticReleaseId,
        candidateId: candidate.candidateId,
        stage: "synthetic",
        expectedCandidateRevision: candidate.revision,
        expiresAt: releaseExpiresAt
      }
    });
    check(syntheticRelease.status === 201, "9a synthetic release created", String(syntheticRelease.status));
    const configAfterSynthetic = await api("GET", "/v1/improvement/config", { user: admin });
    check(configAfterSynthetic.json?.configVersion === "builtin.v1", "9b synthetic stage is not served");

    // 10. DEV-ONLY CLOCK SHORTCUT (disposable DB only): backdate the synthetic stage 15 days so the
    // 14-day gate can be exercised now. Never do this anywhere else.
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
      body: {
        schemaVersion: SCHEMA_VERSION,
        releaseId: canaryReleaseId,
        candidateId: candidate.candidateId,
        stage: "percent_10",
        expectedCandidateRevision: candidate.revision,
        expiresAt: releaseExpiresAt
      }
    });
    check(canaryRelease.status === 201, "11a percent_10 release created", String(canaryRelease.status));
    const served = await api("GET", "/v1/improvement/config", { user: admin });
    check(
      served.json?.source === "release" &&
        served.json?.configVersion === CANDIDATE_VERSION &&
        served.json?.workflowPresentation === "guided" &&
        served.json?.activeReleaseId === canaryReleaseId,
      "11b GET /config serves the released candidate to the canary actor",
      `${served.json?.source} ${served.json?.configVersion}`
    );

    // 12. Negative: operator in a second synthetic account cannot run analysis and sees builtin.
    const otherAccountId = randomUUID();
    const operator = "synthetic-proof-operator-1";
    await insertAccount(db, otherAccountId, "Synthetic Improvement Proof Isolation", operator, "operator");
    const denied = await api("POST", "/v1/improvement/admin/analysis-runs", {
      user: operator,
      body: { schemaVersion: SCHEMA_VERSION }
    });
    check(denied.status === 403, "12a operator cannot trigger analysis", String(denied.status));
    const isolated = await api("GET", "/v1/improvement/config", { user: operator, role: "operator" });
    check(isolated.json?.configVersion === "builtin.v1", "12b other account still builtin (isolation)");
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
