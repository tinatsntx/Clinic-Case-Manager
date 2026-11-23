import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const FALSE_VALUES = new Set(["0", "false", "no", "off"]);
const BLOCKED_RESOURCE_TERMS = [
  "prod-rehearsal",
  "rehearsal",
  "synthetic-staging",
  "synthetic",
  "staging",
  "test",
  "dev"
];
const KNOWN_NON_PHI_RESOURCES = [
  "clinic-case-manager-web-prod-rehearsal",
  "clinic-case-manager-sync-backend-prod-rehearsal",
  "clinic-case-manager-sync-prod-rehearsal-db",
  "clinic-case-manager-web-synthetic-staging",
  "clinic-case-manager-sync-backend-synthetic-staging",
  "clinic-case-manager-sync-synthetic-staging-db"
];
const LAB_WORKLOG_OWNER_WINDOW_FLAG = "LAB_WORKLOG_OWNER_APPROVED_WINDOW";
const LAB_WORKLOG_RUNTIME_FLAGS = [
  "LAB_WORKLOG_SYNC_ENABLED",
  "LAB_WORKLOG_IMPORT_ENABLED",
  "LAB_WORKLOG_IMPORT_SESSION_ENABLED"
];
const REQUIRED_TRUE_FLAGS = [
  [
    "PHI_PRODUCTION_RESOURCE_CONFIRMATION",
    "Confirm separate clean PHI production backend, web/static service, database, and env/secrets exist."
  ],
  ["PHI_OWNER_GO_NO_GO_CONFIRMED", "Owner go/no-go must be signed before PHI entry."],
  ["PHI_VENDOR_BAA_CONFIRMED", "Confirm Render, Microsoft/Entra, logs, backups, and any processors are covered."],
  ["PHI_BACKUP_RESTORE_CONFIRMED", "Confirm the PHI production backup/restore path is approved."],
  ["PHI_LOG_REVIEW_CONFIRMED", "Confirm PHI production logs were reviewed and access/retention ownership is approved."],
  ["PHI_DATABASE_CLEAN_START_CONFIRMED", "Confirm the PHI production database starts clean or has only approved pilot seed state."],
  [
    "PHI_DATABASE_HAS_NO_SYNTHETIC_REHEARSAL_ROWS",
    "Confirm the PHI production database has no synthetic staging/rehearsal rows."
  ],
  [
    "PHI_DATABASE_HAS_NO_REHEARSAL_AUDIT_ROWS",
    "Confirm the PHI production database has no synthetic staging/rehearsal audit rows."
  ],
  [
    "PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND",
    "Confirm the configured API origin routes to the separate clean PHI production backend."
  ]
];
const REQUIRED_RESOURCE_NAMES = [
  "PHI_BACKEND_SERVICE_NAME",
  "PHI_WEB_SERVICE_NAME",
  "PHI_DATABASE_NAME"
];
const REQUIRED_URLS = [
  "PHI_BACKEND_ORIGIN",
  "PHI_WEB_ORIGIN",
  "PHI_API_ORIGIN",
  "PHI_CORS_ORIGIN",
  "PHI_ENTRA_REDIRECT_URI"
];

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalized(value) {
  return trim(value).toLowerCase();
}

function boolValue(value, defaultValue = false) {
  const valueText = normalized(value);
  if (!valueText) return defaultValue;
  if (TRUE_VALUES.has(valueText)) return true;
  if (FALSE_VALUES.has(valueText)) return false;
  return defaultValue;
}

function isExplicitFalse(value) {
  return FALSE_VALUES.has(normalized(value));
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

export function mergeGateEnv(baseEnv, fileEnv = {}) {
  return { ...baseEnv, ...fileEnv };
}

function pushIf(failures, condition, name, action) {
  if (condition) {
    failures.push({ name, action });
  }
}

function parseHttpsUrl(name, value, failures) {
  const raw = trim(value);
  if (!raw) {
    failures.push({ name, action: `${name} is required.` });
    return undefined;
  }

  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") {
      failures.push({ name, action: `${name} must use HTTPS for PHI production.` });
    }
    if (isLoopbackHost(url.hostname)) {
      failures.push({ name, action: `${name} cannot use localhost or a loopback host for PHI production.` });
    }
    return url;
  } catch {
    failures.push({ name, action: `${name} must be a valid HTTPS URL.` });
    return undefined;
  }
}

function hostOnly(url) {
  return url?.hostname || "(unknown host)";
}

function isLoopbackHost(hostname) {
  const host = normalized(hostname).replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "0.0.0.0" ||
    host === "::" ||
    host === "::1" ||
    host.startsWith("127.") ||
    host.startsWith("::ffff:127.") ||
    host.startsWith("::ffff:7f")
  );
}

export function containsBlockedResourceTerm(value) {
  const candidate = normalized(value);
  return BLOCKED_RESOURCE_TERMS.find((term) => candidate.includes(term));
}

export function isKnownNonPhiResource(value) {
  const candidate = normalized(value);
  return KNOWN_NON_PHI_RESOURCES.find((resource) => candidate.includes(resource));
}

function validateResourceValue(env, failures, name) {
  const value = trim(env[name]);
  if (!value) {
    failures.push({ name, action: `${name} is required and must identify a separate PHI production resource.` });
    return undefined;
  }

  const knownResource = isKnownNonPhiResource(value);
  if (knownResource) {
    failures.push({
      name,
      action: `${name} cannot use known non-PHI resource ${knownResource}. Provision a separate clean PHI production resource.`
    });
  }

  const blockedTerm = containsBlockedResourceTerm(value);
  if (blockedTerm) {
    failures.push({
      name,
      action: `${name} cannot contain '${blockedTerm}' for PHI production. Use a clean production resource identifier.`
    });
  }

  return value;
}

function validateTrueFlag(env, failures, name, action) {
  pushIf(failures, !boolValue(env[name], false), name, action);
}

function validateFalseFlag(env, failures, name, action) {
  pushIf(failures, !isExplicitFalse(env[name]), name, action);
}

const IMPROVEMENT_HASH_SECRET_MIN_LENGTH = 32;

// Owner decision, Tina Whatley, 2026-11-23 11:43 AM CT (docs/bounded-continuous-improvement.md):
// the bounded improvement runtime may be enabled for PHI production only with a valid
// server-only hash secret. Mirrors sync-backend/src/config.ts. Never report the value or its length.
// config.ts boolEnv enables only an exact, unpadded (case-insensitive) 1/true/yes/on; a
// whitespace-padded value would pass trim-based parsing here yet boot the runtime disabled.
function isConfigEnabledValue(value) {
  return typeof value === "string" && TRUE_VALUES.has(value.toLowerCase());
}

function validateImprovementRuntime(env, failures) {
  if (isExplicitFalse(env.IMPROVEMENT_SYSTEM_ENABLED)) return;
  if (boolValue(env.IMPROVEMENT_SYSTEM_ENABLED, false) && !isConfigEnabledValue(env.IMPROVEMENT_SYSTEM_ENABLED)) {
    failures.push({
      name: "IMPROVEMENT_SYSTEM_ENABLED",
      action:
        "Remove surrounding whitespace from IMPROVEMENT_SYSTEM_ENABLED; sync-backend/src/config.ts reads a padded value as disabled. Use exactly true or false."
    });
    return;
  }
  if (!boolValue(env.IMPROVEMENT_SYSTEM_ENABLED, false)) {
    failures.push({
      name: "IMPROVEMENT_SYSTEM_ENABLED",
      action:
        "Set IMPROVEMENT_SYSTEM_ENABLED explicitly: false, or true together with a valid IMPROVEMENT_HASH_SECRET."
    });
    return;
  }
  pushIf(
    failures,
    trim(env.IMPROVEMENT_HASH_SECRET).length < IMPROVEMENT_HASH_SECRET_MIN_LENGTH,
    "IMPROVEMENT_HASH_SECRET",
    "Set IMPROVEMENT_HASH_SECRET to a server-only secret of at least 32 characters, or set IMPROVEMENT_SYSTEM_ENABLED=false."
  );
}

// Owner decision, Tina Whatley, Nov 23, 2026, 12:57 PM CT (relayed by Casey): allow
// IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true in this gate, recognizing her 2026-06-02 approval of live
// production iPhone two-way sync (docs/web-sync/phi-production-runbook.md). An explicit false still passes
// unchanged. A true value must be one that config.ts boolEnv actually reads as enabled, so a whitespace-padded
// truthy value fails. Unset or unrecognized values still fail. IPHONE_SYNC_ENABLED stays pinned to false.
function validateIphoneBidirectionalSyncRuntime(env, failures) {
  const value = env.IPHONE_BIDIRECTIONAL_SYNC_ENABLED;
  if (isExplicitFalse(value)) return;
  if (isConfigEnabledValue(value)) return;
  if (boolValue(value, false)) {
    failures.push({
      name: "IPHONE_BIDIRECTIONAL_SYNC_ENABLED",
      action:
        "Remove surrounding whitespace from IPHONE_BIDIRECTIONAL_SYNC_ENABLED; sync-backend/src/config.ts reads a padded value as disabled. Use exactly true or false."
    });
    return;
  }
  failures.push({
    name: "IPHONE_BIDIRECTIONAL_SYNC_ENABLED",
    action:
      "Set IPHONE_BIDIRECTIONAL_SYNC_ENABLED explicitly: true for the owner-approved production iPhone two-way sync API, or false to keep it disabled."
  });
}

function validateLabWorkLogRuntimeFlags(env, failures) {
  const approvedWindow = boolValue(env[LAB_WORKLOG_OWNER_WINDOW_FLAG], false);
  for (const name of LAB_WORKLOG_RUNTIME_FLAGS) {
    pushIf(
      failures,
      !isExplicitFalse(env[name]) && !approvedWindow,
      name,
      `Set ${name}=false unless ${LAB_WORKLOG_OWNER_WINDOW_FLAG}=true for a separate owner-approved lab row window.`
    );
  }
}

function validateUrlResource(env, failures, name) {
  const url = parseHttpsUrl(name, env[name], failures);
  const raw = trim(env[name]);
  const knownResource = isKnownNonPhiResource(raw);
  if (knownResource) {
    failures.push({
      name,
      action: `${name} cannot point at known non-PHI resource ${knownResource}. Use a PHI production origin.`
    });
  }

  const blockedTerm = containsBlockedResourceTerm(raw);
  if (blockedTerm) {
    failures.push({
      name,
      action: `${name} cannot contain '${blockedTerm}' for PHI production. Use a clean production origin.`
    });
  }

  return url;
}

function validateDomainAlignment(failures, urls) {
  if (urls.web && urls.cors && urls.web.origin !== urls.cors.origin) {
    failures.push({
      name: "PHI_CORS_ORIGIN",
      action: `PHI_CORS_ORIGIN must match the PHI web origin host ${urls.web.hostname}.`
    });
  }

  if (urls.web && urls.redirect) {
    if (urls.web.origin !== urls.redirect.origin) {
      failures.push({
        name: "PHI_ENTRA_REDIRECT_URI",
        action: `PHI_ENTRA_REDIRECT_URI must be under the PHI web origin host ${urls.web.hostname}.`
      });
    }
    if (urls.redirect.pathname !== "/auth/callback") {
      failures.push({
        name: "PHI_ENTRA_REDIRECT_URI",
        action: "PHI_ENTRA_REDIRECT_URI must use the web app /auth/callback path."
      });
    }
  }
}

function validateApiBackendCutover(failures, urls) {
  if (!urls.backend || !urls.api) return;

  if (urls.backend.origin !== urls.api.origin) {
    failures.push({
      name: "PHI_API_ORIGIN",
      action:
        "PHI_API_ORIGIN differs from PHI_BACKEND_ORIGIN; confirm the custom/API domain cutover with PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true."
    });
  }
}

export function runPhiProductionGate(inputEnv = process.env) {
  const env = { ...inputEnv };
  const failures = [];
  const safe = {};

  for (const [name, action] of REQUIRED_TRUE_FLAGS) {
    validateTrueFlag(env, failures, name, action);
  }
  validateFalseFlag(env, failures, "IPHONE_SYNC_ENABLED", "Set IPHONE_SYNC_ENABLED=false; iPhone sync is not approved for this gate.");
  validateIphoneBidirectionalSyncRuntime(env, failures);
  validateLabWorkLogRuntimeFlags(env, failures);
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_ACCOUNTS_ENABLED",
    "Set CASEPROOF_ACCOUNTS_ENABLED=false until CaseProof account runtime behavior is separately owner-approved."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_LAB_DIRECTORY_ENABLED",
    "Set CASEPROOF_LAB_DIRECTORY_ENABLED=false until CaseProof lab directory runtime behavior is separately owner-approved."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_EXTERNAL_EXCHANGE_ENABLED",
    "Set CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false until CaseProof external exchange/send runtime behavior is separately owner-approved."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED=false; synthetic trial workspaces are not permitted in PHI production."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED",
    "Set CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED=false; synthetic case summaries are not permitted in PHI production."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED=false; synthetic trial review progress is not permitted in PHI production."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED=false; synthetic trial handoff rehearsal is not permitted in PHI production."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED=false; synthetic trial resolution records are not permitted in PHI production."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED=false; synthetic trial production-hold choices are not permitted in PHI production."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_STAGING_ENABLED",
    "Set CASEPROOF_SYNTHETIC_STAGING_ENABLED=false; synthetic staging mode is never a PHI production runtime."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED=false; the isolated fixture host is not a PHI production runtime."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_SYNTHETIC_TESTER_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TESTER_ENABLED=false; synthetic tester admission is not permitted in PHI production."
  );
  validateFalseFlag(
    env,
    failures,
    "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED",
    "Set CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=false; hosted synthetic human-trial sessions are never a PHI production runtime."
  );
  pushIf(
    failures,
    trim(env.CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT) !== "",
    "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT",
    "Unset CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT; hosted synthetic token windows are never a PHI production runtime."
  );
  validateFalseFlag(
    env,
    failures,
    "EXECUTIVE_REPORT_API_ENABLED",
    "Set EXECUTIVE_REPORT_API_ENABLED=false until the read-only executive report API is owner-approved for production."
  );
  validateFalseFlag(
    env,
    failures,
    "BACKEND_EXPORT_ENABLED",
    "Set BACKEND_EXPORT_ENABLED=false until the backend data export is owner-approved for production."
  );
  if (!boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false)) validateFalseFlag(
    env,
    failures,
    "DOCTOR_CONTACT_SYNC_ENABLED",
    "Set DOCTOR_CONTACT_SYNC_ENABLED=false until the doctor-contact sync API is owner-approved for production."
  );
  if (!boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false)) validateFalseFlag(
    env,
    failures,
    "PENDING_REVIEW_SYNC_ENABLED",
    "Set PENDING_REVIEW_SYNC_ENABLED=false until the pending-review sync API is owner-approved for production."
  );
  if (!boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false)) validateFalseFlag(
    env,
    failures,
    "PATIENT_SYNC_ENABLED",
    "Set PATIENT_SYNC_ENABLED=false until the patient sync API is owner-approved for production."
  );
  if (!boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false)) validateFalseFlag(
    env,
    failures,
    "TASK_ITEM_SYNC_ENABLED",
    "Set TASK_ITEM_SYNC_ENABLED=false until the task-item sync API is owner-approved for production."
  );
  if (!boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false)) validateFalseFlag(
    env,
    failures,
    "OPERATIONAL_ASSET_SYNC_ENABLED",
    "Set OPERATIONAL_ASSET_SYNC_ENABLED=false until the operational-asset sync API is owner-approved for production."
  );
  validateImprovementRuntime(env, failures);
  if (!boolValue(env.AI_EXTRACT_OWNER_APPROVED_WINDOW, false)) validateFalseFlag(
    env,
    failures,
    "AI_EXTRACT_ENABLED",
    "Set AI_EXTRACT_ENABLED=false until the AI case extraction relay is owner-approved for production."
  );

  for (const name of REQUIRED_RESOURCE_NAMES) {
    const value = validateResourceValue(env, failures, name);
    if (value) safe[name] = value;
  }

  const urls = {
    backend: validateUrlResource(env, failures, "PHI_BACKEND_ORIGIN"),
    web: validateUrlResource(env, failures, "PHI_WEB_ORIGIN"),
    api: validateUrlResource(env, failures, "PHI_API_ORIGIN"),
    cors: validateUrlResource(env, failures, "PHI_CORS_ORIGIN"),
    redirect: validateUrlResource(env, failures, "PHI_ENTRA_REDIRECT_URI")
  };
  validateDomainAlignment(failures, urls);
  if (!boolValue(env.PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND, false)) {
    validateApiBackendCutover(failures, urls);
  }

  pushIf(failures, trim(env.AUTH_MODE) !== "oidc", "AUTH_MODE", "Set AUTH_MODE=oidc for PHI staff access.");
  validateFalseFlag(env, failures, "DEV_AUTH_ENABLED", "Set DEV_AUTH_ENABLED=false.");
  validateFalseFlag(env, failures, "SYNTHETIC_OIDC_IDP_ENABLED", "Set SYNTHETIC_OIDC_IDP_ENABLED=false.");
  validateFalseFlag(env, failures, "OIDC_AUTH_DIAGNOSTICS_ENABLED", "Set OIDC_AUTH_DIAGNOSTICS_ENABLED=false.");
  validateFalseFlag(env, failures, "SEED_SYNTHETIC_DATA", "Set SEED_SYNTHETIC_DATA=false.");
  pushIf(
    failures,
    boolValue(env.RUN_MIGRATIONS_ON_START, false) && !boolValue(env.PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY, false),
    "RUN_MIGRATIONS_ON_START",
    "Set RUN_MIGRATIONS_ON_START=false or explicitly approve this deploy with PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY=true."
  );

  for (const [key, url] of Object.entries(urls)) {
    if (url) safe[`${key}Host`] = hostOnly(url);
  }

  return {
    ok: failures.length === 0,
    failures,
    safe,
    checkedAt: new Date().toISOString()
  };
}

export function redactSensitive(value) {
  return String(value ?? "")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]{8,}={0,2}\b/g, "Bearer REDACTED")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "REDACTED_JWT")
    .replace(/\bpostgres(?:ql)?:\/\/[^\s'"`]+:[^\s'"`]+@[^\s'"`]+/g, "postgres://REDACTED@REDACTED")
    .replace(/(access_token|id_token|refresh_token|client_secret|authorization)=([^&\s]+)/gi, "$1=REDACTED");
}

export function formatReport(result) {
  const lines = ["PHI Production Resource Gate"];
  lines.push(`Status: ${result.ok ? "PASS" : "FAIL"}`);

  const safeEntries = [
    ["backend service", result.safe.PHI_BACKEND_SERVICE_NAME],
    ["web service", result.safe.PHI_WEB_SERVICE_NAME],
    ["database", result.safe.PHI_DATABASE_NAME],
    ["backend host", result.safe.backendHost],
    ["web host", result.safe.webHost],
    ["API host", result.safe.apiHost],
    ["CORS host", result.safe.corsHost],
    ["Entra callback host", result.safe.redirectHost]
  ].filter(([, value]) => value);

  if (safeEntries.length) {
    lines.push("");
    lines.push(result.ok ? "Verified:" : "Safe values inspected:");
    for (const [label, value] of safeEntries) {
      lines.push(`- ${label}: ${value}`);
    }
  }

  if (result.failures.length) {
    lines.push("");
    lines.push("Failed checks:");
    for (const failure of result.failures) {
      lines.push(`- ${failure.name}: ${failure.action}`);
    }
  }

  lines.push("");
  lines.push("No secrets were printed.");
  return `${redactSensitive(lines.join("\n"))}\n`;
}

function usage() {
  return [
    "Usage: node scripts/web-sync-phi-production-gate.mjs [--env-file <path>]",
    "",
    "Validates that the target PHI production environment uses separate clean resources.",
    "When --env-file is supplied, file values override same-named process environment values.",
    "The script prints only variable names, safe service names, safe hostnames, and actions."
  ].join("\n");
}

function parseArgs(argv) {
  const args = { envFile: undefined, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--env-file") {
      args.envFile = argv[index + 1];
      if (!args.envFile) {
        throw new Error("--env-file requires a path.");
      }
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

export function main(argv = process.argv.slice(2), baseEnv = process.env) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  const fileEnv = args.envFile ? loadEnvFile(args.envFile) : {};
  const result = runPhiProductionGate(args.envFile ? mergeGateEnv(baseEnv, fileEnv) : { ...baseEnv });
  process.stdout.write(formatReport(result));
  return result.ok ? 0 : 1;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`FAIL: ${redactSensitive(error instanceof Error ? error.message : "Unexpected PHI production gate error")}\n`);
    process.exitCode = 1;
  }
}
