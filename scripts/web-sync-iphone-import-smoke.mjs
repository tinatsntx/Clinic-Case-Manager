import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { File } from "node:buffer";

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const FALSE_VALUES = new Set(["0", "false", "no", "off"]);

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

export function mergeImportSmokeEnv(baseEnv, fileEnv = {}) {
  return { ...baseEnv, ...fileEnv };
}

function parseUrl(name, value, failures) {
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

function normalizeBaseUrl(url) {
  return url.toString().replace(/\/+$/, "");
}

function endpoint(url, path = "") {
  return `${normalizeBaseUrl(url)}${path}`;
}

function hostOnly(url) {
  return url?.hostname || "(unknown host)";
}

function pushIf(failures, condition, name, action) {
  if (condition) {
    failures.push({ name, action });
  }
}

function readJsonFile(filePath, failures, name) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    failures.push({ name, action: `${name} must contain valid JSON.` });
    return undefined;
  }
}

function collectFiles(dir, root = dir) {
  const entries = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      entries.push(...collectFiles(fullPath, root));
    } else if (entry.isFile()) {
      entries.push({
        fullPath,
        relativePath: relative(root, fullPath).replace(/\\/g, "/")
      });
    }
  }
  return entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

function fixtureInfo(fixtureDir, failures) {
  const rawPath = trim(fixtureDir);
  if (!rawPath) {
    failures.push({ name: "fixtureDir", action: "Pass --fixture-dir <path-to-.ccmbackup-directory>." });
    return undefined;
  }

  const resolved = resolve(rawPath);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    failures.push({ name: "fixtureDir", action: "Fixture directory must exist and be a directory." });
    return undefined;
  }

  const packageName = basename(resolved);
  if (!packageName.toLowerCase().endsWith(".ccmbackup")) {
    failures.push({ name: "fixtureDir", action: "Fixture directory name must end with .ccmbackup." });
  }

  const metadataPath = join(resolved, "metadata.json");
  if (!existsSync(metadataPath)) {
    failures.push({ name: "metadata.json", action: "Fixture must include root metadata.json." });
    return {
      dir: resolved,
      packageName,
      files: collectFiles(resolved),
      metadata: undefined,
      expectedPatientIdentifiers: []
    };
  }

  const metadata = readJsonFile(metadataPath, failures, "metadata.json");
  const cdlCases = Array.isArray(metadata?.cdlCases) ? metadata.cdlCases : [];
  const expectedPatientIdentifiers = cdlCases
    .map((item) => (typeof item?.patientId === "string" ? item.patientId : ""))
    .filter(Boolean);

  return {
    dir: resolved,
    packageName,
    files: collectFiles(resolved),
    metadata,
    expectedPatientIdentifiers
  };
}

export function validateImportSmokeEnv(inputEnv = process.env, args = {}) {
  const env = { ...inputEnv };
  const failures = [];
  const backendUrl = parseUrl("IMPORT_SMOKE_BACKEND_URL", env.IMPORT_SMOKE_BACKEND_URL, failures);
  const apiToken = trim(env.IMPORT_SMOKE_API_TOKEN);
  const sessionId = trim(env.IMPORT_SMOKE_SESSION_ID);
  const sessionCode = trim(env.IMPORT_SMOKE_SESSION_CODE);
  const uploadMode = sessionId && sessionCode ? "session" : "direct";
  const expectSyntheticOnly = boolValue(env.IMPORT_SMOKE_EXPECT_SYNTHETIC_ONLY, false);
  const expectedRecords = Number.parseInt(trim(env.IMPORT_SMOKE_EXPECTED_RECORDS), 10);
  const expectedFinalActiveCount = Number.parseInt(trim(env.IMPORT_SMOKE_EXPECTED_FINAL_ACTIVE_COUNT), 10);
  const dryRunOnly = Boolean(args.dryRunOnly);
  const skipCleanup = Boolean(args.skipCleanup);
  const fixture = fixtureInfo(args.fixtureDir, failures);

  pushIf(
    failures,
    Boolean(sessionId) !== Boolean(sessionCode),
    "IMPORT_SMOKE_SESSION_CODE",
    "Set both IMPORT_SMOKE_SESSION_ID and IMPORT_SMOKE_SESSION_CODE, or neither."
  );
  pushIf(
    failures,
    uploadMode === "direct" && !apiToken,
    "IMPORT_SMOKE_API_TOKEN",
    "Set IMPORT_SMOKE_API_TOKEN to a temporary smoke token for direct import mode."
  );
  pushIf(
    failures,
    uploadMode === "session" && !apiToken && !dryRunOnly,
    "IMPORT_SMOKE_API_TOKEN",
    "Set IMPORT_SMOKE_API_TOKEN for post-commit verification and cleanup in session mode."
  );
  pushIf(
    failures,
    !expectSyntheticOnly,
    "IMPORT_SMOKE_EXPECT_SYNTHETIC_ONLY",
    "Set IMPORT_SMOKE_EXPECT_SYNTHETIC_ONLY=true for this non-PHI synthetic import smoke."
  );
  pushIf(
    failures,
    !Number.isInteger(expectedRecords) || expectedRecords < 0,
    "IMPORT_SMOKE_EXPECTED_RECORDS",
    "Set IMPORT_SMOKE_EXPECTED_RECORDS to the expected synthetic case count."
  );
  pushIf(
    failures,
    !Number.isInteger(expectedFinalActiveCount) || expectedFinalActiveCount < 0,
    "IMPORT_SMOKE_EXPECTED_FINAL_ACTIVE_COUNT",
    "Set IMPORT_SMOKE_EXPECTED_FINAL_ACTIVE_COUNT to the expected final active case count."
  );
  if (fixture?.metadata && Array.isArray(fixture.metadata.cdlCases) && Number.isInteger(expectedRecords)) {
    pushIf(
      failures,
      fixture.metadata.cdlCases.length !== expectedRecords,
      "IMPORT_SMOKE_EXPECTED_RECORDS",
      "IMPORT_SMOKE_EXPECTED_RECORDS must match metadata.json cdlCases length."
    );
  }
  if (expectSyntheticOnly && fixture?.expectedPatientIdentifiers.length) {
    const nonSynthetic = fixture.expectedPatientIdentifiers.some((identifier) => !identifier.includes("SYNTHETIC"));
    pushIf(
      failures,
      nonSynthetic,
      "metadata.json",
      "All fixture patient identifiers must be marked SYNTHETIC for this smoke."
    );
  }

  return {
    ok: failures.length === 0,
    failures,
    env,
    backendUrl,
    authToken: apiToken,
    sessionId,
    sessionCode,
    uploadMode,
    expectSyntheticOnly,
    expectedRecords,
    expectedFinalActiveCount,
    dryRunOnly,
    skipCleanup,
    fixture,
    safe: {
      backendHost: hostOnly(backendUrl),
      fixtureName: fixture?.packageName || "(missing fixture)"
    }
  };
}

export function buildImportSmokePlan(inputEnv = process.env, args = {}) {
  const validation = validateImportSmokeEnv(inputEnv, args);
  const checks = [
    { key: "health", label: "Backend health", endpoint: "GET /health", kind: "read" },
    { key: "dryRun", label: "Import dry-run", endpoint: "POST /v1/imports/iphone-backup/dry-run", kind: "import" }
  ];

  if (!validation.dryRunOnly) {
    checks.push(
      { key: "commit", label: "Import commit", endpoint: "POST /v1/imports/iphone-backup/commit", kind: "import" },
      { key: "caseList", label: "Case list verification", endpoint: "GET /v1/cdl-cases", kind: "read" },
      { key: "idempotency", label: "Idempotency re-import", endpoint: "POST /v1/imports/iphone-backup/commit", kind: "import" },
      { key: "audit", label: "Audit metadata", endpoint: "GET /v1/audit/cdl-cases/:id", kind: "read" }
    );
    if (!validation.skipCleanup) {
      checks.push(
        { key: "cleanup", label: "Cleanup archive", endpoint: "DELETE /v1/cdl-cases/:id", kind: "write" },
        { key: "finalActiveCount", label: "Final active case count", endpoint: "GET /v1/cdl-cases", kind: "read" }
      );
    }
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

function readHeaders(plan) {
  return plan.authToken
    ? {
        Authorization: `Bearer ${plan.authToken}`
      }
    : {};
}

function uploadHeaders(plan) {
  if (plan.uploadMode === "session") {
    return {
      "X-Import-Session-Code": plan.sessionCode
    };
  }
  return readHeaders(plan);
}

function importPath(plan, action) {
  if (plan.uploadMode === "session") {
    return `/v1/imports/iphone-backup/sessions/${encodeURIComponent(plan.sessionId)}/${action}-upload`;
  }
  return `/v1/imports/iphone-backup/${action}`;
}

function fileMime(filename) {
  return filename.toLowerCase().endsWith(".json") ? "application/json" : "application/octet-stream";
}

export function fixtureFormData(fixture) {
  const formData = new FormData();
  for (const file of fixture.files) {
    const bytes = readFileSync(file.fullPath);
    const uploadPath = `${fixture.packageName}/${file.relativePath}`.replace(/\\/g, "/");
    formData.append("backup", new File([bytes], basename(file.relativePath), { type: fileMime(file.relativePath) }), uploadPath);
  }
  return formData;
}

async function responseBody(response) {
  const text = await response.text();
  if (!text) return { text: "", json: undefined };
  try {
    return { text, json: JSON.parse(text) };
  } catch {
    return { text, json: undefined };
  }
}

async function requestJson(fetchImpl, plan, path, options = {}) {
  const headers = {
    ...(options.auth === "upload" ? uploadHeaders(plan) : readHeaders(plan)),
    ...(options.headers || {})
  };
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetchImpl(endpoint(plan.backendUrl, path), {
    method: options.method || "GET",
    headers,
    body: options.body
  });
  const body = await responseBody(response);
  return {
    status: response.status,
    ok: response.ok,
    json: body.json,
    error: typeof body.json?.error === "string" ? body.json.error : undefined
  };
}

function requireStatus(result, status, label) {
  if (result.status !== status) {
    const errorSuffix = result.error ? ` error=${result.error}` : "";
    throw new Error(`${label} returned HTTP ${result.status}; expected ${status}.${errorSuffix}`);
  }
}

function assertImportSummary(summary, expectedRecords, label) {
  if (!summary || typeof summary !== "object") {
    throw new Error(`${label} did not return an import summary.`);
  }
  if (summary.source !== "iphone_backup") {
    throw new Error(`${label} source was not iphone_backup.`);
  }
  if (summary.sourceType !== "ccmbackup_package") {
    throw new Error(`${label} sourceType was ${summary.sourceType}; expected ccmbackup_package.`);
  }
  if (summary.recordsFound !== expectedRecords) {
    throw new Error(`${label} recordsFound was ${summary.recordsFound}; expected ${expectedRecords}.`);
  }
}

function activeCases(response) {
  if (!Array.isArray(response?.data)) {
    throw new Error("Case list did not return a data array.");
  }
  return response.data;
}

function importedActiveCases(cases, fixture) {
  const expected = new Set(fixture.expectedPatientIdentifiers);
  return cases.filter((item) => expected.has(String(item?.record?.patientIdentifier ?? "")));
}

function assertSyntheticOnly(cases) {
  const nonSynthetic = cases.some((item) => !String(item?.record?.patientIdentifier ?? "").includes("SYNTHETIC"));
  if (nonSynthetic) {
    throw new Error("Case list contained records that were not marked synthetic.");
  }
}

function stableIdFor(item) {
  return String(item?.sync?.stableId ?? "");
}

async function runCheck(results, failures, label, fn) {
  try {
    const fact = await fn();
    results.push({ label, fact });
    return fact;
  } catch (error) {
    failures.push({ label, message: error instanceof Error ? error.message : String(error) });
    return undefined;
  }
}

export async function runImportSmokePlan(plan, fetchImpl = globalThis.fetch) {
  const results = [];
  const failures = [];
  const warnings = [];
  const importedStableIds = new Set();
  let previewToken;

  await runCheck(results, failures, "Backend health", async () => {
    const response = await fetchImpl(endpoint(plan.backendUrl, "/health"));
    const body = await responseBody(response);
    if (response.status !== 200 || body.json?.ok !== true) {
      throw new Error(`Backend health returned HTTP ${response.status}.`);
    }
    return "ok";
  });

  await runCheck(results, failures, "Import dry-run", async () => {
    const result = await requestJson(fetchImpl, plan, importPath(plan, "dry-run"), {
      method: "POST",
      body: fixtureFormData(plan.fixture),
      auth: "upload"
    });
    requireStatus(result, 200, "Import dry-run");
    assertImportSummary(result.json, plan.expectedRecords, "Import dry-run");
    if (result.json.committed !== false) {
      throw new Error("Import dry-run reported committed=true.");
    }
    if (result.json.newCases + result.json.updates + result.json.unchanged + result.json.conflicts + result.json.skipped < plan.expectedRecords) {
      throw new Error("Import dry-run summary did not account for all expected records.");
    }
    if (plan.uploadMode !== "session" && !plan.dryRunOnly) {
      if (typeof result.json.previewToken !== "string" || !result.json.previewToken) {
        throw new Error("Import dry-run did not return a preview token.");
      }
      previewToken = result.json.previewToken;
    }
    return `recordsFound=${result.json.recordsFound}, newCases=${result.json.newCases}, unchanged=${result.json.unchanged}`;
  });

  if (!plan.dryRunOnly) {
    await runCheck(results, failures, "Import commit", async () => {
      if (plan.uploadMode !== "session" && !previewToken) {
        throw new Error("Import commit requires a successful dry-run.");
      }
      const result = await requestJson(fetchImpl, plan, importPath(plan, "commit"), {
        method: "POST",
        body: fixtureFormData(plan.fixture),
        headers: previewToken ? { "X-Import-Preview-Token": previewToken } : undefined,
        auth: "upload"
      });
      requireStatus(result, 200, "Import commit");
      assertImportSummary(result.json, plan.expectedRecords, "Import commit");
      if (result.json.committed !== true) {
        throw new Error("Import commit reported committed=false.");
      }
      if (result.json.newCases + result.json.updates + result.json.unchanged < plan.expectedRecords) {
        throw new Error("Import commit summary did not account for all expected records.");
      }
      return `recordsFound=${result.json.recordsFound}, newCases=${result.json.newCases}, updates=${result.json.updates}, unchanged=${result.json.unchanged}`;
    });

    await runCheck(results, failures, "Case list verification", async () => {
      const result = await requestJson(fetchImpl, plan, "/v1/cdl-cases");
      requireStatus(result, 200, "Case list verification");
      const cases = activeCases(result.json);
      if (plan.expectSyntheticOnly) {
        assertSyntheticOnly(cases);
      }
      const imported = importedActiveCases(cases, plan.fixture);
      if (imported.length !== plan.expectedRecords) {
        throw new Error(`Expected ${plan.expectedRecords} imported active cases, found ${imported.length}.`);
      }
      for (const item of imported) {
        const stableId = stableIdFor(item);
        if (stableId) importedStableIds.add(stableId);
      }
      return `importedActive=${imported.length}`;
    });

    await runCheck(results, failures, "Idempotency re-import", async () => {
      if (plan.uploadMode !== "session" && !previewToken) {
        throw new Error("Idempotency re-import requires a successful dry-run.");
      }
      const result = await requestJson(fetchImpl, plan, importPath(plan, "commit"), {
        method: "POST",
        body: fixtureFormData(plan.fixture),
        headers: previewToken ? { "X-Import-Preview-Token": previewToken } : undefined,
        auth: "upload"
      });
      if (plan.uploadMode === "session") {
        requireStatus(result, 409, "Idempotency re-import");
        if (result.error !== "session_not_available") {
          throw new Error(`Session re-import returned unexpected error=${result.error ?? "unknown"}.`);
        }
        return "reuseRejected=409";
      }
      requireStatus(result, 200, "Idempotency re-import");
      assertImportSummary(result.json, plan.expectedRecords, "Idempotency re-import");
      if (result.json.newCases !== 0 || result.json.updates !== 0) {
        throw new Error("Idempotency re-import created or updated records.");
      }
      return `newCases=0, updates=0, unchanged=${result.json.unchanged}`;
    });

    await runCheck(results, failures, "Audit metadata", async () => {
      if (importedStableIds.size === 0) {
        throw new Error("No imported stable IDs were available for audit lookup.");
      }
      let checked = 0;
      for (const stableId of importedStableIds) {
        const result = await requestJson(fetchImpl, plan, `/v1/audit/cdl-cases/${encodeURIComponent(stableId)}`);
        requireStatus(result, 200, "Audit metadata");
        const events = result.json?.data;
        if (!Array.isArray(events) || !events.some((event) => event?.action === "iphone_backup_import")) {
          throw new Error("Audit metadata did not include an iphone_backup_import event.");
        }
        checked += 1;
      }
      return `auditCases=${checked}`;
    });

    if (!plan.skipCleanup) {
      await runCheck(results, failures, "Cleanup archive", async () => {
        if (importedStableIds.size === 0) {
          throw new Error("No imported stable IDs were available for cleanup.");
        }
        let archived = 0;
        for (const stableId of importedStableIds) {
          const result = await requestJson(fetchImpl, plan, `/v1/cdl-cases/${encodeURIComponent(stableId)}`, { method: "DELETE" });
          requireStatus(result, 200, "Cleanup archive");
          archived += 1;
        }
        return `archived=${archived}`;
      });

      await runCheck(results, failures, "Final active case count", async () => {
        const result = await requestJson(fetchImpl, plan, "/v1/cdl-cases");
        requireStatus(result, 200, "Final active case count");
        const cases = activeCases(result.json);
        if (plan.expectSyntheticOnly) {
          assertSyntheticOnly(cases);
        }
        if (cases.length !== plan.expectedFinalActiveCount) {
          throw new Error(`Final active case count was ${cases.length}; expected ${plan.expectedFinalActiveCount}.`);
        }
        return `activeCases=${cases.length}`;
      });
    } else {
      warnings.push("Cleanup was skipped by --skip-cleanup; active imported cases may remain.");
    }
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

export function formatPlan(plan) {
  const lines = [];
  lines.push("iPhone Import Smoke");
  lines.push("");
  lines.push(`Backend: ${plan.safe.backendHost}`);
  lines.push(`Fixture: ${plan.safe.fixtureName}`);
  lines.push(`Upload mode: ${plan.uploadMode === "session" ? "one-time import session" : "direct admin token"}`);
  lines.push(`Records expected: ${Number.isInteger(plan.expectedRecords) ? plan.expectedRecords : "(invalid)"}`);
  lines.push(`Dry-run only: ${plan.dryRunOnly ? "yes" : "no"}`);
  lines.push(`Cleanup: ${plan.skipCleanup ? "skip" : "archive imported synthetic cases"}`);
  lines.push("");
  lines.push("Checks:");
  for (const check of plan.checks) {
    lines.push(`- ${check.label}: ${check.endpoint}`);
  }
  if (!plan.ok) {
    lines.push("");
    lines.push("Configuration failures:");
    for (const failure of plan.failures) {
      lines.push(`- ${failure.name}: ${failure.action}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

export function formatImportSmokeResult(result, secrets = []) {
  const lines = [];
  lines.push(result.ok ? "PASS: iPhone import smoke passed." : `FAIL: iPhone import smoke failed (${result.failures.length} check${result.failures.length === 1 ? "" : "s"}).`);
  lines.push("");
  lines.push("Safe context:");
  lines.push(`- backend: ${result.safe.backendHost}`);
  lines.push(`- fixture: ${result.safe.fixtureName}`);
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
    "Usage: node scripts/web-sync-iphone-import-smoke.mjs --env-file <path> --fixture-dir <path-to-.ccmbackup> [--dry-run-only] [--skip-cleanup]",
    "",
    "Runs a no-secret synthetic iPhone .ccmbackup import smoke against a deployed web sync backend.",
    "Env-file values override same-named ambient environment values.",
    "Set IMPORT_SMOKE_SESSION_ID and IMPORT_SMOKE_SESSION_CODE to upload through a one-time import session.",
    "Secrets and raw backup payloads are never printed."
  ].join("\n");
}

function parseArgs(argv) {
  const args = { envFile: undefined, fixtureDir: undefined, dryRunOnly: false, skipCleanup: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--env-file") {
      args.envFile = argv[index + 1];
      index += 1;
    } else if (arg === "--fixture-dir") {
      args.fixtureDir = argv[index + 1];
      index += 1;
    } else if (arg === "--dry-run-only") {
      args.dryRunOnly = true;
    } else if (arg === "--skip-cleanup") {
      args.skipCleanup = true;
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
  if (!args.envFile) {
    throw new Error("Pass --env-file <path> with local smoke settings.");
  }

  const fileEnv = loadEnvFile(args.envFile);
  const env = mergeImportSmokeEnv(baseEnv, fileEnv);
  const plan = buildImportSmokePlan(env, args);
  const secrets = [env.IMPORT_SMOKE_API_TOKEN];
  if (env.IMPORT_SMOKE_SESSION_CODE) {
    secrets.push(env.IMPORT_SMOKE_SESSION_CODE);
  }
  process.stdout.write(redactSensitive(formatPlan(plan), secrets));

  if (!plan.ok) {
    return 1;
  }

  const result = await runImportSmokePlan(plan, fetchImpl);
  process.stdout.write(formatImportSmokeResult(result, secrets));
  return result.ok ? 0 : 1;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  try {
    process.exitCode = await main();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected iPhone import smoke runner error";
    process.stderr.write(`${redactSensitive(`FAIL: ${message}`, [process.env.IMPORT_SMOKE_API_TOKEN])}\n`);
    process.exitCode = 1;
  }
}
