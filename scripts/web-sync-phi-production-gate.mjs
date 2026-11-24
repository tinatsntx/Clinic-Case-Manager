import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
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

let cachedBackendDotenvParse;

// The backend loads .env files with its own installed dotenv package (sync-backend/src/server.ts imports
// "dotenv/config"), so --env-file is parsed with that same package: an unquoted value ends at "#" (an inline
// comment), a quoted value keeps a literal "#", and quotes, escapes, `export`, and multiline values follow dotenv.
// A hand-rolled parser would count an inline comment toward IMPROVEMENT_HASH_SECRET's length and approve a value
// config.ts rejects at boot. When the package cannot be resolved the CLI fails closed instead of guessing.
function loadBackendDotenvParse() {
  if (cachedBackendDotenvParse) return cachedBackendDotenvParse;
  const backendPackage = resolve(dirname(fileURLToPath(import.meta.url)), "..", "sync-backend", "package.json");
  let dotenv;
  try {
    dotenv = createRequire(backendPackage)("dotenv");
  } catch {
    dotenv = undefined;
  }
  const parse = typeof dotenv?.parse === "function" ? dotenv.parse : dotenv?.default?.parse;
  if (typeof parse !== "function") {
    throw new Error(
      "Cannot load sync-backend's dotenv package to parse --env-file the way the backend does. Run npm ci in sync-backend first."
    );
  }
  cachedBackendDotenvParse = parse;
  return parse;
}

// dotenv.parse keeps an embedded NUL, but the backend's dotenv.populate(process.env, ...) truncates the value at that
// byte, so the gates would measure a different value than config.ts reads (a secret approved at 36 characters boots
// as 3). Every --env-file value is therefore rejected when it contains NUL or any other control character, except
// tab and the line breaks a quoted multiline dotenv value carries intact: C0 controls, DEL, and C1 controls.
// eslint-disable-next-line no-control-regex
const ENV_FILE_VALUE_CONTROL_CHARACTER = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u;

export function loadEnvFile(filePath) {
  const resolved = resolve(filePath);
  if (!existsSync(resolved)) {
    throw new Error(`Env file not found: ${resolved}`);
  }

  const parse = loadBackendDotenvParse();
  const values = {};
  const rejected = [];
  for (const [key, value] of Object.entries(parse(readFileSync(resolved)))) {
    if (typeof value !== "string") continue;
    if (ENV_FILE_VALUE_CONTROL_CHARACTER.test(value)) {
      rejected.push(key);
      continue;
    }
    values[key] = value;
  }
  if (rejected.length > 0) {
    // Only the variable names are reported; no part of any value is printed.
    throw new Error(
      `The --env-file value of ${rejected.join(", ")} contains a NUL or other control character. The backend's ` +
        "process environment would not hold the value the gates check (a NUL truncates it), so the file is rejected: " +
        "remove the control character from the value."
    );
  }
  return values;
}

// Environment-variable names are case-insensitive on Windows: process.env.PGOPTIONS also finds a "pgoptions" entry,
// and pg, dotenv, and sync-backend/src/config.ts all read through that lookup. Every other platform matches names
// exactly. This is the one rule both CLIs use for the --env-file merge, the file-only view, and shell-only
// detection (options.platform overrides process.platform, for tests).
export function envNamesIgnoreCase(platform = process.platform) {
  return platform === "win32";
}

// The name an environment variable is identified by under the platform's name rule.
export function envNameKey(name, ignoreCase) {
  return ignoreCase ? name.toUpperCase() : name;
}

// Returns an environment object over `layers` (a later layer overrides an earlier one) that follows the platform's
// name rule. With exact names it is a plain merged object, as before. With case-insensitive names it is a read-only
// view in which any spelling finds an entry, a later layer replaces an earlier entry spelled differently, and,
// within one layer, the first spelling wins (dotenv never overwrites a variable that already exists).
export function envView(layers, ignoreCase) {
  if (!ignoreCase) return Object.assign({}, ...layers);
  const entries = new Map();
  for (const layer of layers) {
    const layerKeys = new Set();
    for (const name of Object.keys(layer)) {
      const value = layer[name];
      const key = envNameKey(name, true);
      if (typeof value !== "string" || layerKeys.has(key)) continue;
      layerKeys.add(key);
      entries.set(key, [name, value]);
    }
  }
  const lookup = (property) => (typeof property === "string" ? entries.get(envNameKey(property, true)) : undefined);
  return new Proxy(
    {},
    {
      get: (_target, property) => lookup(property)?.[1],
      has: (_target, property) => lookup(property) !== undefined,
      ownKeys: () => [...entries.values()].map(([name]) => name),
      getOwnPropertyDescriptor: (_target, property) => {
        const entry = lookup(property);
        return entry ? { value: entry[1], writable: false, enumerable: true, configurable: true } : undefined;
      },
      set: () => false,
      deleteProperty: () => false,
      defineProperty: () => false
    }
  );
}

// The documented "file overrides shell" merge, under the platform's name rule (options.platform, for tests).
export function mergeGateEnv(baseEnv, fileEnv = {}, options = {}) {
  return envView([baseEnv, fileEnv], envNamesIgnoreCase(options.platform ?? process.platform));
}

// Variables that decide whether and where the bounded improvement runtime runs: the IMPROVEMENT_* settings, the
// database target (DATABASE_URL, pg's PG* fallbacks, and the PHI_DATABASE_* declarations), and the API, web, CORS,
// redirect, and CSP targets the preflight binds to the PHI declarations. On the enabled --env-file path a shell-only
// value of one of these is reported even when no check happens to read it (for example DATABASE_URL in the PHI
// gate), because the backend reads them at runtime.
const IMPROVEMENT_REVIEWED_TARGET_PREFIXES = ["IMPROVEMENT_", "PG", "PHI_DATABASE_"];
const IMPROVEMENT_REVIEWED_TARGET_NAMES = new Set([
  "DATABASE_URL",
  "VITE_API_BASE_URL",
  "CORS_ORIGIN",
  "VITE_OIDC_REDIRECT_URI",
  "CSP_CONNECT_SRC",
  "WEB_CSP_CONNECT_SRC",
  "RENDER_CSP_CONNECT_SRC",
  "PHI_BACKEND_ORIGIN",
  "PHI_WEB_ORIGIN",
  "PHI_API_ORIGIN",
  "PHI_CORS_ORIGIN",
  "PHI_ENTRA_REDIRECT_URI",
  "PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND"
]);

export function isImprovementReviewedTargetVariable(name) {
  return (
    IMPROVEMENT_REVIEWED_TARGET_NAMES.has(name) ||
    IMPROVEMENT_REVIEWED_TARGET_PREFIXES.some((prefix) => name.startsWith(prefix))
  );
}

// Returns a read-only view of `target` that records every variable name a check looks up (property reads, `in`,
// and own-property checks), so evaluateEnvFileTarget can tell which shell variables a check would have consumed.
function recordingEnv(target, readNames) {
  const record = (property) => {
    if (typeof property === "string") readNames.add(property);
  };
  return new Proxy(target, {
    get(object, property, receiver) {
      record(property);
      return Reflect.get(object, property, receiver);
    },
    has(object, property) {
      record(property);
      return Reflect.has(object, property);
    },
    getOwnPropertyDescriptor(object, property) {
      record(property);
      return Reflect.getOwnPropertyDescriptor(object, property);
    },
    set() {
      return false;
    },
    deleteProperty() {
      return false;
    },
    defineProperty() {
      return false;
    }
  });
}

function shellOnlyAction(name, key) {
  const spelling =
    name === key
      ? ""
      : ` Windows environment names ignore case, so the shell's ${name} is ${key} to pg, dotenv, and the backend.`;
  return `${name} is set only in the reviewer's shell, not in the --env-file under review.${spelling} Unless IMPROVEMENT_SYSTEM_ENABLED=false, every variable the gates check (including NODE_ENV, the PHI owner go/no-go and other approval or confirmation flags, the targets, and the secrets) is read only from the reviewed env file, and the shell value is ignored: add ${key} to the file or unset ${name} in the shell.`;
}

// With --env-file, the file is the reviewed target environment. When the merged IMPROVEMENT_SYSTEM_ENABLED is an
// explicit false (the disabled path), the documented "file overrides shell" merge applies unchanged, so a shell-only
// false also selects it. Otherwise (the enabled path) EVERY check of the calling gate (NODE_ENV/production, the PHI
// owner go/no-go and every other approval or confirmation flag, the resource and URL targets, the auth settings,
// the secrets, and the database target) is evaluated against the file's values alone: the reviewer's shell is not
// merged in, so a shell-only value can never satisfy an enabled-path check. Every variable a check reads that is
// set only in the shell, plus any shell-only improvement-relevant variable (isImprovementReviewedTargetVariable),
// is reported as its own failure naming the variable, never its value. Names follow envNamesIgnoreCase: on Windows
// a shell "pgoptions" is PGOPTIONS (so it is a PG* target, and a file entry spelled either way covers it), and the
// file is read case-insensitively too. `evaluate(env, { fileOnly, targetEnv })` runs the gate; fileOnly is true on
// the enabled path, and targetEnv is the reviewed file alone (on the enabled path, the same recording view as env,
// so a check that reads the file directly, such as the preflight's PG* fallbacks, is tracked too). Shared by both
// CLIs; options.platform overrides process.platform (tests only).
export function evaluateEnvFileTarget(baseEnv, fileEnv, evaluate, options = {}) {
  const platform = options.platform ?? process.platform;
  const ignoreCase = envNamesIgnoreCase(platform);
  const merged = mergeGateEnv(baseEnv, fileEnv, { platform });
  if (isExplicitFalse(merged.IMPROVEMENT_SYSTEM_ENABLED)) {
    return evaluate(merged, { fileOnly: false, targetEnv: envView([fileEnv], ignoreCase) });
  }

  const readNames = new Set();
  const fileView = recordingEnv(envView([fileEnv], ignoreCase), readNames);
  const result = evaluate(fileView, { fileOnly: true, targetEnv: fileView });
  const keyOf = (name) => envNameKey(name, ignoreCase);
  const fileKeys = new Set(Object.keys(fileEnv).map(keyOf));
  const readKeys = new Set([...readNames].map(keyOf));
  const reported = Object.keys(baseEnv)
    .filter((name) => typeof baseEnv[name] === "string" && !fileKeys.has(keyOf(name)))
    .filter((name) => isImprovementReviewedTargetVariable(keyOf(name)) || readKeys.has(keyOf(name)))
    .sort();
  const reviewFailures = reported.map((name) => ({ name, action: shellOnlyAction(name, keyOf(name)) }));
  return withReviewFailures(result, reviewFailures);
}

// Prepends evaluateEnvFileTarget's shell-only findings to a gate result.
export function withReviewFailures(result, reviewFailures) {
  if (!reviewFailures.length) return result;
  return { ...result, ok: false, failures: [...reviewFailures, ...result.failures] };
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
  // Astra round 13: the enabled runtime is PHI production only. config.ts defaults an unset NODE_ENV to
  // development, so the standalone gate requires NODE_ENV=production here, the same rule the shared preflight
  // applies (trimmed, exact). With --env-file this is read from the reviewed file alone.
  pushIf(
    failures,
    trim(env.NODE_ENV) !== "production",
    "NODE_ENV",
    "Set NODE_ENV=production; the bounded improvement runtime may be enabled only in PHI production (an unset NODE_ENV boots as development)."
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

// Reads inputEnv in place and never mutates it (no copy), so evaluateEnvFileTarget's recording view sees every
// variable the checks look up.
export function runPhiProductionGate(inputEnv = process.env) {
  const env = inputEnv;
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
    "When --env-file is supplied, it is parsed with sync-backend's dotenv package and file values override",
    "same-named process environment values. Unless IMPROVEMENT_SYSTEM_ENABLED=false, every check is evaluated",
    "against the env file alone: a variable a check reads (or any IMPROVEMENT_*, DATABASE_URL, PG*, PHI_DATABASE_*,",
    "or API/web/CORS/redirect/CSP target) that is set only in the shell never satisfies a check, fails, and is",
    "reported by name.",
    "On Windows, variable names match case-insensitively, as process.env does (a shell pgoptions is PGOPTIONS).",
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

// options.platform (tests only): override process.platform for the --env-file name rule (envNamesIgnoreCase).
export function main(argv = process.argv.slice(2), baseEnv = process.env, options = {}) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  let result;
  if (args.envFile) {
    result = evaluateEnvFileTarget(baseEnv, loadEnvFile(args.envFile), (env) => runPhiProductionGate(env), {
      platform: options.platform
    });
  } else {
    // Pass the process environment itself, never a copy: on Windows process.env is case-insensitive (config.ts's
    // process.env.IMPROVEMENT_HASH_SECRET also finds an "improvement_hash_secret" entry), and spreading it into a
    // plain object would lose that lookup. runPhiProductionGate never mutates its input.
    result = runPhiProductionGate(baseEnv);
  }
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
