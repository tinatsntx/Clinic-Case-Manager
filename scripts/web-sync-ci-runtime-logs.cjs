#!/usr/bin/env node
// Clinic CI gate: start the BUILT backend at INFO level against the disposable
// clinic database, exercise health, an authenticated synthetic case create +
// read, a sync pull, auth/validation failures and a deliberate 500 with fictional sentinel
// values, then require the captured runtime log to be non-empty and free of
// sensitive patterns and of every exact fixture sentinel.
//
// Run from sync-backend (so ./dist resolves):
//   DATABASE_URL=postgresql://<local-role>@127.0.0.1:<port>/<db> \
//     node ../scripts/web-sync-ci-runtime-logs.cjs exercise --log "$RUNNER_TEMP/clinic-runtime.log"
//   node ../scripts/web-sync-ci-runtime-logs.cjs scan <log>...
// Findings print as labels only, never matched text.
"use strict";

const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

// Same labels/patterns as the CaseProof "Review synthetic staging logs" step.
const SENSITIVE_LOG_PATTERNS = Object.freeze([
  ["authorization header", /\bauthorization\b/iu],
  ["bearer token", /\bbearer\s+\S+/iu],
  ["OIDC token field", /\b(?:access_token|id_token|refresh_token)\b/iu],
  ["JWT-looking value", /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/u],
  ["database URL", /\bpostgres(?:ql)?:\/\//iu],
  ["claim code", /\bCPTRIAL-[A-Z2-9]{24}\b/u],
  ["synthetic actor identifier", /\bsynthetic[-_:](?:operator|viewer|admin|participant)[-_:a-z0-9]*\b/iu],
  ["dev identity header", /\bx-dev-(?:user|role)\b/iu],
  ["precondition header", /\bif-match\b/iu],
  ["workspace identity field", /"workspaceId"\s*:\s*"[0-9a-f-]{36}"/iu],
  ["email-like value", /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/iu],
  ["patient identifier field", /\bpatient_?identifier\b/iu],
  ["raw record payload", /"record"\s*:/iu],
  ["fixture sentinel marker", /logsentinel/iu],
  ["raw exception stack", /"stack"\s*:/iu]
].map(([label, pattern]) => Object.freeze([label, pattern])));

// Fictional values only. Each one is sent to the backend and must never be logged.
const FIXTURE = Object.freeze({
  caseId: "00000000-0000-4000-8000-00000c1c0137",
  patientIdentifier: "LOGSENTINEL, Z0137",
  invalidPatientIdentifier: "LOGSENTINEL-INVALID-0137",
  providerEmail: "log.sentinel@clinic-ci.invalid",
  providerName: "Synthetic Provider log.sentinel@clinic-ci.invalid",
  doctorCaseId: "SYNTH-LOGSENTINEL-0137",
  followUpSummary: "Synthetic LOGSENTINEL follow-up note 0137",
  actorId: "clinic-ci-logsentinel-actor",
  devUser: "clinic-ci-logsentinel-dev-user",
  clientId: "clinic-ci-logsentinel-client"
});

const FIXTURE_SENTINELS = Object.freeze({
  "fixture patient identifier": FIXTURE.patientIdentifier,
  "fixture invalid patient identifier": FIXTURE.invalidPatientIdentifier,
  "fixture email": FIXTURE.providerEmail,
  "fixture provider name": FIXTURE.providerName,
  "fixture doctor case id": FIXTURE.doctorCaseId,
  "fixture follow-up summary": FIXTURE.followUpSummary,
  "fixture actor id": FIXTURE.actorId,
  "fixture dev user": FIXTURE.devUser,
  "fixture sync client id": FIXTURE.clientId
});

// Pure: labels of every sensitive pattern or exact value present in text.
function scanLogText(text, exactValues = FIXTURE_SENTINELS) {
  const findings = SENSITIVE_LOG_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
  for (const [label, value] of Object.entries(exactValues)) {
    if (typeof value === "string" && value.length > 0 && text.includes(value)) findings.push(label);
  }
  return findings;
}

// Every request the exercise sends must appear in the INFO log as an
// incoming/completed pair (same reqId) with this method, route template and status.
const EXPECTED_REQUESTS = Object.freeze([
  ["GET", "/health", 200],
  ["POST", "/v1/cdl-cases", 201],
  ["GET", "/v1/cdl-cases/:id", 200],
  ["POST", "/v1/sync/cdl-cases/pull", 200],
  ["GET", "/v1/cdl-cases/:id", 401],
  ["POST", "/v1/sync/cdl-cases/pull", 401],
  ["POST", "/v1/cdl-cases", 400],
  ["POST", "/v1/support/failure-drill", 500]
].map(([method, path, status]) => Object.freeze({ method, path, status })));

// Pure: pair Fastify INFO "incoming request"/"request completed" records by reqId.
function loggedRequests(text) {
  const incoming = new Map();
  const completed = new Map();
  for (const line of String(text).split(/\r?\n/u)) {
    if (!line.startsWith("{")) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (!entry || entry.level !== 30 || entry.reqId === undefined) continue;
    if (entry.msg === "incoming request" && entry.req && typeof entry.req.url === "string") {
      incoming.set(entry.reqId, { method: entry.req.method, path: entry.req.url });
    } else if (entry.msg === "request completed" && entry.res && Number.isInteger(entry.res.statusCode)) {
      completed.set(entry.reqId, entry.res.statusCode);
    }
  }
  const pairs = [];
  for (const [reqId, request] of incoming) {
    if (completed.has(reqId)) pairs.push({ ...request, status: completed.get(reqId) });
  }
  return pairs;
}

// Pure: proof that INFO request logging covered every exercised request
// (a silent logger, or one that only logs health checks, is not "clean").
function exercisedLogProblems(text, expected = EXPECTED_REQUESTS) {
  const pairs = loggedRequests(text);
  if (pairs.length === 0) return ["no INFO incoming/completed request log pair"];
  return expected
    .filter((want) => !pairs.some((got) => got.method === want.method && got.path === want.path && got.status === want.status))
    .map((want) => `no INFO request log pair for ${want.method} ${want.path} -> ${want.status}`);
}

const drillFailureCode = "support_failure_drill";
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const drillLogKeys = ["buildCommit", "component", "failureCode", "level", "msg", "operation", "reqId", "time"];

// Pure: require one bounded error record tied to the response and the running build.
function drillLogProblems(text, requestId, buildCommit) {
  const errors = [];
  for (const line of text.split(/\r?\n/u)) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry?.failureCode === drillFailureCode || (entry?.reqId === requestId && entry?.level >= 40)) {
      errors.push(entry);
    }
  }
  if (errors.length !== 1) return ["expected exactly one failure log record for the support drill"];
  const [entry] = errors;
  if (
    entry.level !== 50 ||
    !Number.isSafeInteger(entry.time) ||
    entry.reqId !== requestId ||
    !requestIdPattern.test(requestId) ||
    entry.buildCommit !== buildCommit ||
    !/^[0-9a-f]{40}$/u.test(buildCommit) ||
    entry.failureCode !== drillFailureCode ||
    entry.msg !== drillFailureCode ||
    entry.component !== "support" ||
    entry.operation !== "failure_drill" ||
    Object.keys(entry).sort().join(",") !== drillLogKeys.join(",")
  ) return ["malformed support drill failure log record"];
  return [];
}

// Fail closed if the scanner itself stops detecting a synthesized leak.
function scannerSelfTestPasses() {
  const leak = '{"msg":"x","headers":{"' + "author" + 'ization":"Bear' + 'er abc"},"' + "patient" + 'Identifier":"' +
    FIXTURE.patientIdentifier + '"}';
  const labels = scanLogText(leak);
  return ["authorization header", "bearer token", "patient identifier field", "fixture patient identifier"]
    .every((label) => labels.includes(label)) && scanLogText('{"msg":"incoming request"}').length === 0;
}

// Reads logs and returns labels; missing or empty logs are findings.
function scanLogFiles(logPaths, exactValues = FIXTURE_SENTINELS, { requireExercised = true } = {}) {
  const findings = [];
  if (logPaths.length === 0) return ["no log files given"];
  const texts = [];
  for (const logPath of logPaths) {
    if (!fs.existsSync(logPath) || !fs.statSync(logPath).isFile() || fs.statSync(logPath).size === 0) {
      findings.push(`missing or empty log: ${path.basename(logPath)}`);
      continue;
    }
    texts.push(fs.readFileSync(logPath, "utf8"));
  }
  if (findings.length > 0) return findings;
  const text = texts.join("\n");
  if (!scannerSelfTestPasses()) return ["log scanner self-test failed"];
  if (requireExercised) findings.push(...exercisedLogProblems(text));
  findings.push(...scanLogText(text, exactValues));
  return findings;
}

function syntheticCaseEnvelope(seedCase, patientIdentifier) {
  const envelope = structuredClone(seedCase);
  envelope.record.id = FIXTURE.caseId;
  envelope.record.patientIdentifier = patientIdentifier;
  envelope.record.providerName = FIXTURE.providerName;
  envelope.record.doctorCaseId = FIXTURE.doctorCaseId;
  envelope.record.cdlFollowUpResponseSummary = FIXTURE.followUpSummary;
  envelope.sync.stableId = FIXTURE.caseId;
  envelope.sync.syncVersion = 0;
  envelope.sync.baseSyncVersion = null;
  envelope.sync.lastSyncedAt = null;
  envelope.sync.updateSource = "web";
  envelope.sync.sourceDeviceId = FIXTURE.clientId;
  envelope.sync.updatedByUserId = null;
  envelope.sync.conflict = null;
  return envelope;
}

function parseArgs(argv) {
  const options = { log: undefined, port: 18788, logs: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--log") options.log = argv[++index];
    else if (arg === "--port") options.port = Number(argv[++index]);
    else if (arg.startsWith("--")) throw new Error(`Unknown argument: ${arg}`);
    else options.logs.push(arg);
  }
  return options;
}

function hermeticBaseEnv() {
  const base = {};
  for (const key of ["PATH", "Path", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "TMPDIR"]) {
    if (process.env[key]) base[key] = process.env[key];
  }
  return base;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function exercise(options) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required.");
  const url = new URL(databaseUrl);
  if (url.hostname !== "127.0.0.1" || url.password !== "") {
    throw new Error("Clinic runtime log gate only runs against a password-less 127.0.0.1 disposable database.");
  }
  if (!options.log) throw new Error("--log <path> is required.");
  if (!Number.isInteger(options.port) || options.port < 1024) throw new Error("--port must be an unprivileged port.");

  const { syntheticSeedCases } = require(path.resolve(process.cwd(), "dist", "db", "seedData"));
  const apiToken = `clinic-ci-${randomBytes(24).toString("hex")}`;
  const wrongToken = `clinic-ci-wrong-${randomBytes(24).toString("hex")}`;
  const buildCommit = process.env.GITHUB_SHA || "0".repeat(40);
  const baseUrl = `http://127.0.0.1:${options.port}`;

  fs.mkdirSync(path.dirname(path.resolve(options.log)), { recursive: true });
  const logFd = fs.openSync(options.log, "w");
  const server = spawn(process.execPath, ["dist/server.js"], {
    cwd: process.cwd(),
    env: {
      ...hermeticBaseEnv(),
      NODE_ENV: "production",
      PORT: String(options.port),
      DATABASE_URL: databaseUrl,
      AUTH_MODE: "token",
      DEV_AUTH_ENABLED: "false",
      SYNC_API_TOKEN: apiToken,
      SYNC_API_ROLE: "admin",
      CI: "true",
      SUPPORT_FAILURE_DRILL_ENABLED: "true",
      BUILD_COMMIT: buildCommit,
      SYNC_API_ACTOR_ID: FIXTURE.actorId,
      CORS_ORIGIN: "https://clinic-ci.invalid",
      LOG_LEVEL: "info",
      IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "true",
      RUN_MIGRATIONS_ON_START: "false",
      SEED_SYNTHETIC_DATA: "false"
    },
    stdio: ["ignore", logFd, logFd]
  });
  let exited = false;
  const exitedPromise = new Promise((resolve) => server.once("exit", () => { exited = true; resolve(); }));

  async function call(method, pathname, { token, body, headers = {} } = {}) {
    const response = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000)
    });
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: response.status, json, requestId: response.headers.get("x-request-id") };
  }

  function expectStatus(label, result, status, predicate = () => true) {
    if (result.status !== status || !predicate(result.json)) {
      throw new Error(`${label}: expected HTTP ${status}, received ${result.status}${result.status === status ? " with an unexpected body" : ""}.`);
    }
    console.log(`PASS: ${label} (HTTP ${status}).`);
  }

  let drillRequestId;
  try {
    let healthy = false;
    for (let attempt = 0; attempt < 120 && !exited; attempt += 1) {
      try {
        const health = await call("GET", "/health");
        if (health.status === 200 && health.json && health.json.ok === true) { healthy = true; break; }
      } catch { /* not listening yet */ }
      await sleep(500);
    }
    if (!healthy) throw new Error(exited ? "Built backend exited before becoming healthy." : "Built backend never became healthy.");
    console.log("PASS: health (HTTP 200).");

    const envelope = syntheticCaseEnvelope(syntheticSeedCases[0], FIXTURE.patientIdentifier);
    expectStatus("authenticated synthetic case create", await call("POST", "/v1/cdl-cases", { token: apiToken, body: envelope }), 201,
      (json) => json && json.sync && json.sync.stableId === FIXTURE.caseId);
    expectStatus("authenticated synthetic case read", await call("GET", `/v1/cdl-cases/${FIXTURE.caseId}?trace=logsentinel-query`, {
      token: apiToken,
      headers: { "x-request-id": "logsentinel-invalid-request-id" }
    }), 200,
      (json) => json && json.record && json.record.patientIdentifier === FIXTURE.patientIdentifier);
    expectStatus("sync pull", await call("POST", "/v1/sync/cdl-cases/pull", { token: apiToken, body: { clientId: FIXTURE.clientId } }), 200,
      (json) => json && Array.isArray(json.cases) && json.cases.some((item) => item.sync && item.sync.stableId === FIXTURE.caseId));
    expectStatus("wrong bearer token with dev identity headers is rejected", await call("GET", `/v1/cdl-cases/${FIXTURE.caseId}`, {
      token: wrongToken,
      headers: { "x-dev-user": FIXTURE.devUser, "x-dev-role": "admin", "if-match": "\"1\"" }
    }), 401);
    expectStatus("unauthenticated sync pull is rejected", await call("POST", "/v1/sync/cdl-cases/pull", { body: { clientId: FIXTURE.clientId } }), 401);
    expectStatus("invalid synthetic case is rejected by validation", await call("POST", "/v1/cdl-cases", {
      token: apiToken,
      body: syntheticCaseEnvelope(syntheticSeedCases[0], FIXTURE.invalidPatientIdentifier)
    }), 400, (json) => json && json.error === "validation_failed");

    const drill = await call("POST", "/v1/support/failure-drill", {
      token: apiToken,
      body: { patientIdentifier: FIXTURE.patientIdentifier, credential: wrongToken }
    });
    expectStatus("admin synthetic failure drill", drill, 500, (json) =>
      json?.error === "internal_server_error" && json.failureCode === drillFailureCode &&
      requestIdPattern.test(drill.requestId) && json.requestId === drill.requestId &&
      Object.keys(json).length === 3
    );
    drillRequestId = drill.requestId;

    // Pino writes asynchronously: give the server up to 10 s to flush the
    // last request records before stopping it. The scan below still fails
    // if any expected pair never appears.
    for (let attempt = 0; attempt < 40 && !exited; attempt += 1) {
      const text = fs.readFileSync(options.log, "utf8");
      if (exercisedLogProblems(text).length === 0 && drillLogProblems(text, drillRequestId, buildCommit).length === 0) break;
      await sleep(250);
    }
  } finally {
    if (!exited) {
      server.kill("SIGTERM");
      const timer = setTimeout(() => { if (!exited) server.kill("SIGKILL"); }, 10_000);
      await exitedPromise;
      clearTimeout(timer);
    }
    fs.closeSync(logFd);
  }

  const findings = scanLogFiles([options.log], {
    ...FIXTURE_SENTINELS,
    "API token value": apiToken,
    "rejected token value": wrongToken
  });
  findings.push(...drillLogProblems(fs.readFileSync(options.log, "utf8"), drillRequestId, buildCommit));
  if (findings.length === 0) console.log("PASS: exactly one bounded support drill failure record matched the response.");
  report(findings);
}

function report(findings) {
  if (findings.length > 0) {
    console.error(`Clinic runtime log gate failed: ${findings.join(", ")}`);
    process.exitCode = 1;
    return;
  }
  console.log("PASS: clinic runtime logs are non-empty, show INFO request logging, and contain no token, header, " +
    "database URL, email, patient identifier, raw record, or fixture sentinel values.");
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const options = parseArgs(rest);
  if (command === "exercise") return exercise(options);
  if (command === "scan") return report(scanLogFiles(options.logs));
  throw new Error("Usage: web-sync-ci-runtime-logs.cjs exercise --log <path> [--port <n>] | scan <log>...");
}

module.exports = {
  EXPECTED_REQUESTS,
  FIXTURE,
  FIXTURE_SENTINELS,
  SENSITIVE_LOG_PATTERNS,
  drillLogProblems,
  exercisedLogProblems,
  loggedRequests,
  scanLogFiles,
  scanLogText,
  scannerSelfTestPasses,
  syntheticCaseEnvelope
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Clinic runtime log gate failed.");
    process.exitCode = 1;
  });
}
