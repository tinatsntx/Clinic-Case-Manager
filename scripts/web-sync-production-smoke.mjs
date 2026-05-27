import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const FALSE_VALUES = new Set(["0", "false", "no", "off"]);
const AUTH_MODES = new Set(["token", "oidc"]);
const ROLES = new Set(["viewer", "operator", "admin"]);
const ROLE_RANK = { viewer: 1, operator: 2, admin: 3 };
const SAFE_SYNTHETIC_CONTEXT = /(?:staging|synthetic|test|dev|localhost|127\.0\.0\.1)/i;

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function boolValue(value, defaultValue = false) {
  const normalized = trim(value).toLowerCase();
  if (!normalized) return defaultValue;
  if (TRUE_VALUES.has(normalized)) return true;
  if (FALSE_VALUES.has(normalized)) return false;
  return defaultValue;
}

function parseEnvLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return undefined;

  const separator = trimmed.indexOf("=");
  if (separator === -1) return undefined;

  const key = trimmed.slice(0, separator).trim();
  let value = trimmed.slice(separator + 1).trim();
  if (!key) return undefined;

  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  return [key, value];
}

export function loadEnvFile(filePath) {
  const resolved = resolve(filePath);
  if (!existsSync(resolved)) {
    throw new Error(`Env file not found: ${resolved}`);
  }

  const values = {};
  for (const line of readFileSync(resolved, "utf8").split(/\r?\n/)) {
    const parsed = parseEnvLine(line);
    if (parsed) {
      const [key, value] = parsed;
      values[key] = value;
    }
  }
  return values;
}

export function mergeSmokeEnv(baseEnv, fileEnv = {}) {
  return { ...baseEnv, ...fileEnv };
}

function parseSmokeUrl(name, value, failures) {
  const raw = trim(value);
  if (!raw) {
    failures.push({ name, action: `${name} is required.` });
    return undefined;
  }

  try {
    const url = new URL(raw);
    if (!["https:", "http:"].includes(url.protocol)) {
      failures.push({ name, action: `${name} must use http:// or https://.` });
    }
    return url;
  } catch {
    failures.push({ name, action: `${name} must be a valid URL.` });
    return undefined;
  }
}

function hostOnly(url) {
  return url?.hostname || "(unknown host)";
}

function normalizeBaseUrl(url) {
  return url.toString().replace(/\/+$/, "");
}

function hasSafeSyntheticContext(webUrl, backendUrl, label) {
  return [webUrl?.hostname, backendUrl?.hostname, label].filter(Boolean).some((value) => SAFE_SYNTHETIC_CONTEXT.test(value));
}

function pushIf(failures, condition, name, action) {
  if (condition) {
    failures.push({ name, action });
  }
}

export function validateSmokeEnv(inputEnv = process.env) {
  const env = { ...inputEnv };
  const failures = [];

  const webUrl = parseSmokeUrl("SMOKE_WEB_URL", env.SMOKE_WEB_URL, failures);
  const backendUrl = parseSmokeUrl("SMOKE_BACKEND_URL", env.SMOKE_BACKEND_URL, failures);
  const expectedAuthMode = trim(env.SMOKE_EXPECTED_AUTH_MODE).toLowerCase();
  const expectedRole = trim(env.SMOKE_EXPECTED_ROLE).toLowerCase();
  const apiToken = trim(env.SMOKE_API_TOKEN);
  const oidcToken = trim(env.SMOKE_OIDC_ACCESS_TOKEN);
  const skipWriteTests = boolValue(env.SMOKE_SKIP_WRITE_TESTS, false);
  const allowWriteTests = boolValue(env.SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS, false);
  const expectSyntheticOnly = boolValue(env.SMOKE_EXPECT_SYNTHETIC_ONLY, false);
  const nonPhiOverride = boolValue(env.SMOKE_NON_PHI_CONFIRMED, false);
  const environmentLabel = trim(env.SMOKE_ENVIRONMENT_LABEL);
  const writeTestsEnabled = allowWriteTests && !skipWriteTests;

  pushIf(
    failures,
    !AUTH_MODES.has(expectedAuthMode),
    "SMOKE_EXPECTED_AUTH_MODE",
    "Set SMOKE_EXPECTED_AUTH_MODE to token or oidc."
  );
  pushIf(
    failures,
    Boolean(expectedRole) && !ROLES.has(expectedRole),
    "SMOKE_EXPECTED_ROLE",
    "SMOKE_EXPECTED_ROLE must be viewer, operator, or admin when set."
  );
  pushIf(
    failures,
    expectedAuthMode === "token" && !apiToken,
    "SMOKE_API_TOKEN",
    "Set SMOKE_API_TOKEN for token-mode smoke."
  );
  pushIf(
    failures,
    expectedAuthMode === "oidc" && !oidcToken,
    "SMOKE_OIDC_ACCESS_TOKEN",
    "Set SMOKE_OIDC_ACCESS_TOKEN for OIDC-mode smoke."
  );

  if (writeTestsEnabled) {
    pushIf(
      failures,
      !expectSyntheticOnly,
      "SMOKE_EXPECT_SYNTHETIC_ONLY",
      "Set SMOKE_EXPECT_SYNTHETIC_ONLY=true before enabling write smoke tests."
    );
    pushIf(
      failures,
      !hasSafeSyntheticContext(webUrl, backendUrl, environmentLabel) && !nonPhiOverride,
      "SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS",
      "Write smoke tests require a staging/synthetic/test/dev target host or SMOKE_ENVIRONMENT_LABEL, unless SMOKE_NON_PHI_CONFIRMED=true."
    );
  }

  return {
    ok: failures.length === 0,
    failures,
    env,
    webUrl,
    backendUrl,
    expectedAuthMode,
    expectedRole: expectedRole || undefined,
    authToken: expectedAuthMode === "oidc" ? oidcToken : apiToken,
    skipWriteTests,
    allowWriteTests,
    writeTestsEnabled,
    expectSyntheticOnly,
    safe: {
      webHost: hostOnly(webUrl),
      backendHost: hostOnly(backendUrl),
      environmentLabel
    }
  };
}

function endpoint(url, path = "") {
  return `${normalizeBaseUrl(url)}${path}`;
}

export function buildSmokePlan(inputEnv = process.env) {
  const validation = validateSmokeEnv(inputEnv);
  const checks = [
    { key: "health", label: "Backend health", endpoint: "GET /health", kind: "read" },
    { key: "webRoot", label: "Web root", endpoint: "GET /", kind: "read" },
    { key: "me", label: "Authenticated actor", endpoint: "GET /v1/me", kind: "read" },
    { key: "caseList", label: "CDL case list", endpoint: "GET /v1/cdl-cases", kind: "read" },
    { key: "invalidToken", label: "Invalid token rejection", endpoint: "GET /v1/me", kind: "negative" }
  ];

  if (trim(inputEnv.SMOKE_CASE_ID)) {
    checks.push({ key: "caseDetail", label: "CDL case detail", endpoint: "GET /v1/cdl-cases/:id", kind: "read" });
  }
  if (validation.expectedAuthMode === "oidc") {
    checks.push({ key: "oidcSpoof", label: "OIDC browser role spoof rejection", endpoint: "GET /v1/me", kind: "negative" });
  }
  if (validation.writeTestsEnabled) {
    checks.push(
      { key: "createSyntheticCase", label: "Create synthetic case", endpoint: "POST /v1/cdl-cases", kind: "write" },
      { key: "updateSyntheticCase", label: "Update synthetic case", endpoint: "PUT /v1/cdl-cases/:id", kind: "write" },
      { key: "staleWriteConflict", label: "Stale write conflict", endpoint: "PUT /v1/cdl-cases/:id", kind: "write" },
      { key: "auditLookup", label: "Audit lookup", endpoint: "GET /v1/audit/cdl-cases/:id", kind: "write" },
      { key: "archiveIfAdmin", label: "Archive synthetic case if admin", endpoint: "DELETE /v1/cdl-cases/:id", kind: "write" }
    );
  }

  return { ...validation, checks };
}

export function redactSensitive(value, secrets = []) {
  let redacted = String(value ?? "");
  for (const secret of secrets.filter(Boolean)) {
    redacted = redacted.split(secret).join("REDACTED");
  }
  return redacted
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]{8,}={0,2}\b/g, "Bearer REDACTED")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "REDACTED_JWT")
    .replace(/\bpostgres(?:ql)?:\/\/[^\s'"`]+:[^\s'"`]+@[^\s'"`]+/g, "postgres://REDACTED@REDACTED");
}

export function formatPlan(plan) {
  const lines = [];
  if (!plan.ok) {
    lines.push(`FAIL: Web sync smoke safety checks failed (${plan.failures.length} check${plan.failures.length === 1 ? "" : "s"}).`);
    lines.push("");
    lines.push("Failed checks:");
    for (const failure of plan.failures) {
      lines.push(`- ${failure.name}: ${failure.action}`);
    }
    return `${lines.join("\n")}\n`;
  }

  lines.push("PASS: Web sync smoke safety checks passed.");
  lines.push("");
  lines.push("Safe targets:");
  lines.push(`- web host: ${plan.safe.webHost}`);
  lines.push(`- backend host: ${plan.safe.backendHost}`);
  if (plan.safe.environmentLabel) {
    lines.push(`- environment label: ${plan.safe.environmentLabel}`);
  }
  lines.push(`- expected auth mode: ${plan.expectedAuthMode}`);
  if (plan.expectedRole) {
    lines.push(`- expected role: ${plan.expectedRole}`);
  }
  lines.push(`- write tests: ${plan.writeTestsEnabled ? "enabled for synthetic-only target" : "skipped"}`);
  lines.push("");
  lines.push("Planned checks:");
  for (const check of plan.checks) {
    lines.push(`- ${check.label}: ${check.endpoint}`);
  }
  return `${lines.join("\n")}\n`;
}

function authHeaders(token, extra = {}) {
  return {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
    ...extra
  };
}

async function fetchText(fetchImpl, url, init = {}) {
  const response = await fetchImpl(url, init);
  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { response, text, json };
}

async function requestJson(fetchImpl, plan, path, init = {}) {
  return fetchText(fetchImpl, endpoint(plan.backendUrl, path), {
    ...init,
    headers: {
      ...authHeaders(plan.authToken),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {})
    }
  });
}

function requireStatus(result, expectedStatus, label) {
  if (result.response.status !== expectedStatus) {
    throw new Error(`${label} returned HTTP ${result.response.status}; expected ${expectedStatus}.`);
  }
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function syntheticSmokeCase(id = randomUUID()) {
  const now = new Date().toISOString();
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: now,
      direction: "Outgoing",
      status: "intake",
      providerName: "Synthetic Smoke Provider",
      patientIdentifier: "SYNTHETIC, SMOKE",
      caseType: "Smoke Test",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: `SYN-SMOKE-${id.slice(0, 8)}`,
      product: "Synthetic Smoke Product",
      tooth: null,
      shade: null,
      requestedReturnDate: null,
      sentToCdlAt: null,
      receivedFromCdlAt: null,
      completedAt: null,
      needsReview: true
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "web",
      sourceDeviceId: "synthetic-smoke-runner",
      updatedByUserId: null,
      conflict: null
    }
  };
}

function assertNoPatientIdentifierOutput(json, label) {
  if (JSON.stringify(json).includes("SYNTHETIC, SMOKE")) {
    throw new Error(`${label} included a synthetic patient identifier in response metadata.`);
  }
}

export async function runSmokePlan(plan, fetchImpl = globalThis.fetch) {
  const results = [];
  const failures = [];
  const warnings = [];

  async function check(label, fn) {
    try {
      const fact = await fn();
      results.push({ label, fact });
    } catch (error) {
      failures.push({ label, message: error instanceof Error ? error.message : "Unexpected smoke check failure." });
    }
  }

  await check("Backend health", async () => {
    const result = await fetchText(fetchImpl, endpoint(plan.backendUrl, "/health"), { headers: { Accept: "application/json" } });
    requireStatus(result, 200, "Backend health");
    if (!result.json?.ok) {
      throw new Error("Backend health did not return ok.");
    }
    return "ok";
  });

  await check("Web root", async () => {
    const result = await fetchText(fetchImpl, plan.webUrl.toString(), { headers: { Accept: "text/html,application/xhtml+xml" } });
    requireStatus(result, 200, "Web root");
    return "http 200";
  });

  let actor = null;
  await check("Authenticated actor", async () => {
    const result = await requestJson(fetchImpl, plan, "/v1/me");
    requireStatus(result, 200, "Authenticated actor");
    actor = result.json;
    if (actor.authMode !== plan.expectedAuthMode) {
      throw new Error(`/v1/me authMode was ${actor.authMode}; expected ${plan.expectedAuthMode}.`);
    }
    if (plan.expectedRole && actor.role !== plan.expectedRole) {
      throw new Error(`/v1/me role did not match SMOKE_EXPECTED_ROLE.`);
    }
    return `authMode=${actor.authMode}, role=${actor.role}`;
  });

  let caseCount = 0;
  await check("CDL case list", async () => {
    const result = await requestJson(fetchImpl, plan, "/v1/cdl-cases");
    requireStatus(result, 200, "CDL case list");
    if (!Array.isArray(result.json?.data)) {
      throw new Error("CDL case list did not return a data array.");
    }
    caseCount = result.json.data.length;
    if (plan.expectSyntheticOnly) {
      const nonSynthetic = result.json.data.some((item) => !String(item?.record?.patientIdentifier ?? "").includes("SYNTHETIC"));
      if (nonSynthetic) {
        throw new Error("CDL case list contained records that were not marked synthetic.");
      }
    }
    return `${caseCount} case${caseCount === 1 ? "" : "s"}`;
  });

  if (trim(plan.env.SMOKE_CASE_ID)) {
    await check("CDL case detail", async () => {
      const result = await requestJson(fetchImpl, plan, `/v1/cdl-cases/${encodeURIComponent(trim(plan.env.SMOKE_CASE_ID))}`);
      requireStatus(result, 200, "CDL case detail");
      return "case detail readable";
    });
  }

  await check("Invalid token rejection", async () => {
    const result = await fetchText(fetchImpl, endpoint(plan.backendUrl, "/v1/me"), {
      headers: authHeaders("invalid-smoke-token-value")
    });
    requireStatus(result, 401, "Invalid token rejection");
    return "http 401";
  });

  if (plan.expectedAuthMode === "oidc" && actor) {
    await check("OIDC browser role spoof rejection", async () => {
      const result = await requestJson(fetchImpl, plan, "/v1/me", {
        headers: {
          "X-User-Role": "admin",
          "X-User-Id": "forged-admin"
        }
      });
      requireStatus(result, 200, "OIDC browser role spoof rejection");
      if (result.json?.role !== actor.role || result.json?.id !== actor.id) {
        throw new Error("Browser-supplied X-User-Role or X-User-Id changed /v1/me identity.");
      }
      return "headers ignored";
    });
  }

  if (plan.writeTestsEnabled) {
    await check("Synthetic write smoke", async () => {
      if (!actor || ROLE_RANK[actor.role] < ROLE_RANK.operator) {
        throw new Error("Write smoke requires an operator or admin role.");
      }

      const createdPayload = syntheticSmokeCase();
      const createdResult = await requestJson(fetchImpl, plan, "/v1/cdl-cases", {
        method: "POST",
        body: JSON.stringify(createdPayload)
      });
      requireStatus(createdResult, 201, "Create synthetic case");
      const created = createdResult.json;

      const updatePayload = cloneJson(created);
      updatePayload.record.needsReview = !updatePayload.record.needsReview;
      updatePayload.sync.baseSyncVersion = created.sync.syncVersion;
      updatePayload.sync.updatedAt = new Date().toISOString();
      const updatedResult = await requestJson(fetchImpl, plan, `/v1/cdl-cases/${created.sync.stableId}`, {
        method: "PUT",
        body: JSON.stringify(updatePayload)
      });
      requireStatus(updatedResult, 200, "Update synthetic case");

      const stalePayload = cloneJson(created);
      stalePayload.record.priority = "urgent";
      stalePayload.sync.baseSyncVersion = created.sync.syncVersion;
      stalePayload.sync.updatedAt = new Date().toISOString();
      const staleResult = await requestJson(fetchImpl, plan, `/v1/cdl-cases/${created.sync.stableId}`, {
        method: "PUT",
        body: JSON.stringify(stalePayload)
      });
      requireStatus(staleResult, 409, "Stale write conflict");
      if (staleResult.json?.code !== "sync_conflict") {
        throw new Error("Stale write did not return sync_conflict.");
      }

      const auditResult = await requestJson(fetchImpl, plan, `/v1/audit/cdl-cases/${created.sync.stableId}`);
      requireStatus(auditResult, 200, "Audit lookup");
      if (!Array.isArray(auditResult.json?.data) || auditResult.json.data.length === 0) {
        throw new Error("Audit lookup did not return audit metadata.");
      }
      assertNoPatientIdentifierOutput(auditResult.json, "Audit lookup");

      if (actor.role === "admin") {
        const deleteResult = await requestJson(fetchImpl, plan, `/v1/cdl-cases/${created.sync.stableId}`, { method: "DELETE" });
        requireStatus(deleteResult, 200, "Archive synthetic case");
      } else {
        warnings.push("Synthetic case was not archived because the smoke actor is not admin.");
      }

      return "create/update/conflict/audit complete";
    });
  }

  return {
    ok: failures.length === 0,
    results,
    failures,
    warnings,
    safe: plan.safe,
    checkedAt: new Date().toISOString()
  };
}

export function formatSmokeResult(result, secrets = []) {
  const lines = [];
  lines.push(result.ok ? "PASS: Web sync smoke checks passed." : `FAIL: Web sync smoke checks failed (${result.failures.length} check${result.failures.length === 1 ? "" : "s"}).`);
  lines.push("");
  lines.push("Safe hostnames:");
  lines.push(`- web: ${result.safe.webHost}`);
  lines.push(`- backend: ${result.safe.backendHost}`);
  if (result.results.length) {
    lines.push("");
    lines.push("Checks:");
    for (const item of result.results) {
      lines.push(`- ${item.label}: ${item.fact}`);
    }
  }
  if (result.warnings.length) {
    lines.push("");
    lines.push("Warnings:");
    for (const warning of result.warnings) {
      lines.push(`- ${warning}`);
    }
  }
  if (result.failures.length) {
    lines.push("");
    lines.push("Failures:");
    for (const failure of result.failures) {
      lines.push(`- ${failure.label}: ${failure.message}`);
    }
  }
  return `${redactSensitive(lines.join("\n"), secrets)}\n`;
}

function usage() {
  return [
    "Usage: node scripts/web-sync-production-smoke.mjs [--env-file <path>] [--plan-only]",
    "",
    "Runs no-secret deployed web sync smoke checks.",
    "Use an untracked env file for staging or production-like synthetic targets.",
    "Env-file values override same-named ambient environment values.",
    "Secrets are never printed."
  ].join("\n");
}

function parseArgs(argv) {
  const args = { envFile: undefined, planOnly: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--env-file") {
      args.envFile = argv[index + 1];
      index += 1;
    } else if (arg === "--plan-only") {
      args.planOnly = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

export async function main(argv = process.argv.slice(2), baseEnv = process.env, fetchImpl = globalThis.fetch) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  const fileEnv = args.envFile ? loadEnvFile(args.envFile) : {};
  const env = args.envFile ? mergeSmokeEnv(baseEnv, fileEnv) : { ...baseEnv };
  const plan = buildSmokePlan(env);
  const secrets = [env.SMOKE_API_TOKEN, env.SMOKE_OIDC_ACCESS_TOKEN];
  process.stdout.write(redactSensitive(formatPlan(plan), secrets));

  if (!plan.ok) {
    return 1;
  }
  if (args.planOnly) {
    return 0;
  }

  const result = await runSmokePlan(plan, fetchImpl);
  process.stdout.write(formatSmokeResult(result, secrets));
  return result.ok ? 0 : 1;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  try {
    process.exitCode = await main();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected smoke runner error";
    process.stderr.write(`${redactSensitive(`FAIL: ${message}`, [process.env.SMOKE_API_TOKEN, process.env.SMOKE_OIDC_ACCESS_TOKEN])}\n`);
    process.exitCode = 1;
  }
}
