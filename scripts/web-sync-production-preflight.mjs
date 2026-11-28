import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  containsBlockedResourceTerm,
  evaluateEnvFileTarget,
  isKnownNonPhiResource,
  loadEnvFile,
  mergeGateEnv,
  resolveDataClassification,
  runPhiProductionGate,
  validateSupportSafetyFlags
} from "./web-sync-phi-production-gate.mjs";

// --env-file is parsed with sync-backend's own dotenv package (shared with the PHI gate), so inline comments,
// quotes, and escapes read exactly as the backend reads them.
export { loadEnvFile };

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const FALSE_VALUES = new Set(["0", "false", "no", "off"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"]);
const LAB_WORKLOG_OWNER_WINDOW_FLAG = "LAB_WORKLOG_OWNER_APPROVED_WINDOW";
const LAB_WORKLOG_RUNTIME_FLAGS = [
  "LAB_WORKLOG_SYNC_ENABLED",
  "LAB_WORKLOG_IMPORT_ENABLED",
  "LAB_WORKLOG_IMPORT_SESSION_ENABLED"
];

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

function isExplicitFalse(value) {
  const normalized = trim(value).toLowerCase();
  return FALSE_VALUES.has(normalized);
}

function hostOnly(url) {
  return url.hostname || "(unknown host)";
}

function isLocalHost(hostname) {
  const normalized = hostname.toLowerCase();
  return (
    LOCAL_HOSTS.has(normalized) ||
    normalized.endsWith(".localhost") ||
    normalized.startsWith("127.") ||
    normalized === "0000:0000:0000:0000:0000:0000:0000:0001"
  );
}

function parseUrl(name, value, failures, { requireHttps = true, blockLocal = true } = {}) {
  const raw = trim(value);
  if (!raw) {
    failures.push({ name, action: `${name} is required.` });
    return undefined;
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    failures.push({ name, action: `${name} must be a valid URL.` });
    return undefined;
  }

  if (requireHttps && parsed.protocol !== "https:") {
    failures.push({ name, action: `${name} must use HTTPS for PHI production.` });
  }
  if (blockLocal && isLocalHost(parsed.hostname)) {
    failures.push({ name, action: `${name} must not point at localhost or loopback for PHI production.` });
  }
  return parsed;
}

function extractConnectSources(value) {
  const raw = trim(value);
  if (!raw) return [];

  const connectDirective = raw.match(/(?:^|;)\s*connect-src\s+([^;]+)/i);
  const sourceText = connectDirective ? connectDirective[1] : raw;
  return sourceText.split(/\s+/).map((part) => part.trim()).filter(Boolean);
}

function cspContainsOrigin(sources, origin) {
  return sources.includes(origin);
}

function validateCsp(env, failures, apiUrl, oidcAuthorityUrl) {
  const cspSetting = trim(env.CSP_CONNECT_SRC || env.WEB_CSP_CONNECT_SRC || env.RENDER_CSP_CONNECT_SRC);
  if (!cspSetting) {
    failures.push({
      name: "CSP_CONNECT_SRC",
      action:
        "Provide the deployed CSP connect-src origins for preflight, including the production backend and IdP origins."
    });
    return;
  }

  if (/\*/.test(cspSetting) || /unsafe-inline|unsafe-eval/i.test(cspSetting)) {
    failures.push({
      name: "CSP_CONNECT_SRC",
      action: "Remove wildcard origins, unsafe-inline, and unsafe-eval from CSP origin settings."
    });
  }

  const sources = extractConnectSources(cspSetting);
  const requiredOrigins = [
    apiUrl?.origin,
    oidcAuthorityUrl?.origin
  ].filter(Boolean);

  for (const origin of requiredOrigins) {
    if (!cspContainsOrigin(sources, origin)) {
      failures.push({
        name: "CSP_CONNECT_SRC",
        action: `CSP connect-src must include the approved origin host ${new URL(origin).hostname}.`
      });
    }
  }
}

function pushIf(failures, condition, name, action) {
  if (condition) {
    failures.push({ name, action });
  }
}

const IMPROVEMENT_HASH_SECRET_MIN_LENGTH = 32;

// config.ts boolEnv enables only an exact, unpadded (case-insensitive) 1/true/yes/on; a
// whitespace-padded value would pass trim-based parsing here yet boot the runtime disabled.
function isConfigEnabledValue(value) {
  return typeof value === "string" && TRUE_VALUES.has(value.toLowerCase());
}

// Owner decision, Tina Whatley, 2026-11-23 11:43 AM CT (docs/bounded-continuous-improvement.md):
// the bounded improvement runtime may be enabled for PHI production only, with a valid
// server-only hash secret. This preflight is shared with generic and rehearsal production runs,
// so `true` is accepted only when the same env also passes the PHI resource gate
// (scripts/web-sync-phi-production-gate.mjs, strict PHI path or the owner's recorded not-PHI determination,
// CCM_DATA_CLASSIFICATION=owner_determined_not_phi); every other run still requires an explicit false.
// Mirrors sync-backend/src/config.ts. Never report the secret value or its length.
// On the enabled path a short hash secret or a failing PHI gate never hides a later check: each is recorded, every
// gate failure is reported as its own "PHI gate:" finding, and the API, CORS, redirect, and database targets are
// always compared with the PHI declarations. Returns the embedded gate's data classification when it ran. When the
// gate does not run (IMPROVEMENT_SYSTEM_ENABLED false, padded, unset, or unrecognized), the CCM_DATA_CLASSIFICATION
// selector/record pairing and, for the exact owner_determined_not_phi selector, the record itself (presence, format,
// date, effectiveAt, and source) are still checked with the gate's own helper and texts (never both, so never
// duplicated).
const STRICT_PHI_GATE_ACTION =
  "IMPROVEMENT_SYSTEM_ENABLED=true is allowed only for a verified PHI production target: this same env must pass scripts/web-sync-phi-production-gate.mjs. Set IMPROVEMENT_SYSTEM_ENABLED=false for generic and rehearsal production runs.";
const OWNER_NOT_PHI_GATE_ACTION =
  "IMPROVEMENT_SYSTEM_ENABLED=true is allowed only for a verified production target: this same env must pass scripts/web-sync-phi-production-gate.mjs (here with the owner's recorded not-PHI determination, CCM_DATA_CLASSIFICATION=owner_determined_not_phi). Set IMPROVEMENT_SYSTEM_ENABLED=false for generic and rehearsal production runs.";

function pushUnlessDuplicate(failures, failure) {
  if (!failures.some((existing) => existing.name === failure.name && existing.action === failure.action)) {
    failures.push(failure);
  }
}

function validateImprovementRuntime(env, failures, options) {
  const gateResult = validateImprovementRuntimeWithGate(env, failures, options);
  if (!gateResult.gateRan) resolveDataClassification(env, failures, options.now ?? new Date());
  return gateResult.dataClassification;
}

function validateImprovementRuntimeWithGate(env, failures, options) {
  const notRun = { gateRan: false, dataClassification: undefined };
  if (isExplicitFalse(env.IMPROVEMENT_SYSTEM_ENABLED)) return notRun;
  if (boolValue(env.IMPROVEMENT_SYSTEM_ENABLED, false) && !isConfigEnabledValue(env.IMPROVEMENT_SYSTEM_ENABLED)) {
    failures.push({
      name: "IMPROVEMENT_SYSTEM_ENABLED",
      action:
        "Remove surrounding whitespace from IMPROVEMENT_SYSTEM_ENABLED; sync-backend/src/config.ts reads a padded value as disabled. Use exactly true or false."
    });
    return notRun;
  }
  if (!boolValue(env.IMPROVEMENT_SYSTEM_ENABLED, false)) {
    failures.push({
      name: "IMPROVEMENT_SYSTEM_ENABLED",
      action:
        "Set IMPROVEMENT_SYSTEM_ENABLED explicitly: false, or true together with a valid IMPROVEMENT_HASH_SECRET on a verified PHI production target."
    });
    return notRun;
  }
  // A short secret is reported here unprefixed and again by the embedded gate as "PHI gate: ..." below; that pair is
  // intentional attribution (both checks failed), not a duplicate.
  if (trim(env.IMPROVEMENT_HASH_SECRET).length < IMPROVEMENT_HASH_SECRET_MIN_LENGTH) {
    failures.push({
      name: "IMPROVEMENT_HASH_SECRET",
      action:
        "Set IMPROVEMENT_HASH_SECRET to a server-only secret of at least 32 characters, or set IMPROVEMENT_SYSTEM_ENABLED=false."
    });
  }
  const gate = runPhiProductionGate(env, { now: options.now });
  if (!gate.ok) {
    const ownerNotPhi = gate.dataClassification?.mode === "owner_determined_not_phi";
    failures.push({ name: "IMPROVEMENT_SYSTEM_ENABLED", action: ownerNotPhi ? OWNER_NOT_PHI_GATE_ACTION : STRICT_PHI_GATE_ACTION });
    // Every embedded gate failure appears exactly once with the "PHI gate: " prefix, even when the preflight has its
    // own unprefixed finding for the same variable (for example IMPROVEMENT_HASH_SECRET or NODE_ENV). Only an exact
    // duplicate of a prefixed entry is skipped.
    for (const gateFailure of gate.failures) {
      pushUnlessDuplicate(failures, { name: gateFailure.name, action: `PHI gate: ${gateFailure.action}` });
    }
  }
  validateImprovementTargetsMatchPhiDeclarations(env, failures, options);
  return { gateRan: true, dataClassification: gate.dataClassification };
}

// Postgres database names/users the non-PHI blueprints in deploy/render/ provision. Exact match only:
// the PHI database name (ccm_sync_phi_production) legitimately contains "ccm_sync".
const KNOWN_NON_PHI_DATABASE_IDENTIFIERS = new Set([
  "ccm_sync",
  "ccm_sync_prod_rehearsal",
  "ccm_sync_rehearsal",
  "caseproof_synthetic_staging"
]);

function parsedUrlOrUndefined(value) {
  try {
    return new URL(trim(value));
  } catch {
    return undefined;
  }
}

// The backend splits CORS_ORIGIN on commas and trims each entry (sync-backend/src/app.ts), so every entry
// is a separately allowed origin.
function corsOriginEntries(value) {
  return String(value ?? "").split(",").map((origin) => origin.trim());
}

// Reached whenever IMPROVEMENT_SYSTEM_ENABLED is exactly enabled, even when the hash secret or the PHI gate failed
// (those are reported separately and never hide these checks). The PHI gate validates the PHI_* declarations on
// their own, so the targets this env actually runs against must also be the declared PHI resources.
function validateImprovementTargetsMatchPhiDeclarations(env, failures, options) {
  const declared = {
    api: parsedUrlOrUndefined(env.PHI_API_ORIGIN),
    web: parsedUrlOrUndefined(env.PHI_WEB_ORIGIN),
    cors: parsedUrlOrUndefined(env.PHI_CORS_ORIGIN),
    redirect: parsedUrlOrUndefined(env.PHI_ENTRA_REDIRECT_URI)
  };
  const effectiveApi = parsedUrlOrUndefined(env.VITE_API_BASE_URL);
  const corsEntries = corsOriginEntries(env.CORS_ORIGIN);
  // web/src/config.ts sends VITE_OIDC_REDIRECT_URI to Entra verbatim, so the complete value (path, query,
  // and fragment) must be exactly the declared PHI_ENTRA_REDIRECT_URI.
  const effectiveRedirect = String(env.VITE_OIDC_REDIRECT_URI ?? "");
  const declaredRedirect = trim(env.PHI_ENTRA_REDIRECT_URI);

  pushIf(
    failures,
    !effectiveApi || !declared.api || effectiveApi.origin !== declared.api.origin,
    "VITE_API_BASE_URL",
    "With IMPROVEMENT_SYSTEM_ENABLED=true, VITE_API_BASE_URL must use the declared PHI_API_ORIGIN origin."
  );
  pushIf(
    failures,
    corsEntries.length !== 1 ||
      !declared.web ||
      !declared.cors ||
      corsEntries[0] !== declared.web.origin ||
      corsEntries[0] !== declared.cors.origin,
    "CORS_ORIGIN",
    "With IMPROVEMENT_SYSTEM_ENABLED=true, CORS_ORIGIN must be exactly one origin equal to the declared PHI_WEB_ORIGIN and PHI_CORS_ORIGIN origin (no comma-separated extra origins)."
  );
  pushIf(
    failures,
    !declared.redirect || !declaredRedirect || !parsedUrlOrUndefined(effectiveRedirect) || effectiveRedirect !== declaredRedirect,
    "VITE_OIDC_REDIRECT_URI",
    "With IMPROVEMENT_SYSTEM_ENABLED=true, VITE_OIDC_REDIRECT_URI must equal the complete declared PHI_ENTRA_REDIRECT_URI, including any query or fragment."
  );
  // CSP connect-src is already required to contain the VITE_API_BASE_URL origin (validateCsp), so binding
  // VITE_API_BASE_URL to PHI_API_ORIGIN also binds the CSP backend origin.

  validateImprovementDatabaseTarget(env, failures, options);
}

// Query parameters that pg-connection-string copies into the connection config and that change which
// server, port, role, or database pg actually connects to (a `host` parameter overrides the URL hostname).
const DATABASE_URL_TARGET_QUERY_PARAMETERS = new Set([
  "host",
  "hostaddr",
  "port",
  "user",
  "database",
  "dbname",
  "service",
  "servicefile"
]);

// pg-connection-string re-encodes the whole URL with encodeURI (restoring only %<digit><digit> escapes) when
// the string contains a raw space or a malformed percent escape, so %2D, %2F, and similar escapes then reach
// the database name, host, and user still encoded (ccm%2Drecords stays literally ccm%2Drecords). The backend
// passes the raw, untrimmed DATABASE_URL to pg, so any whitespace or control character anywhere, or any "%"
// not followed by two hex digits, is rejected before the target is compared.
const DATABASE_URL_RAW_WHITESPACE_OR_CONTROL = /[\s\u0000-\u001f\u007f]/;
const DATABASE_URL_MALFORMED_PERCENT_ESCAPE = /%(?![0-9a-f]{2})/i;

let cachedPgConnectionStringParse;

// Resolves the pg-connection-string parse function that the installed pg driver uses (sync-backend's pg
// dependency first, then sync-backend's own copy). Returns null when it cannot be resolved; callers then fail
// closed on any "%" in the database-name segment.
function loadPgConnectionStringParse() {
  if (cachedPgConnectionStringParse !== undefined) return cachedPgConnectionStringParse;
  cachedPgConnectionStringParse = null;
  const backendPackage = resolve(dirname(fileURLToPath(import.meta.url)), "..", "sync-backend", "package.json");
  const backendRequire = createRequire(backendPackage);
  const candidates = [
    () => createRequire(backendRequire.resolve("pg"))("pg-connection-string"),
    () => backendRequire("pg-connection-string")
  ];
  for (const load of candidates) {
    try {
      const loaded = load();
      const parse = typeof loaded?.parse === "function" ? loaded.parse : loaded?.default?.parse;
      if (typeof parse === "function") {
        cachedPgConnectionStringParse = parse;
        break;
      }
    } catch {
      // Try the next candidate; unresolved stays null (fail closed on "%" in the database name).
    }
  }
  return cachedPgConnectionStringParse;
}

// pg-connection-string synchronously reads the files named by sslcert, sslkey, and sslrootcert while parsing, so
// a valid deployment URL would fail on a review machine without the certificate mounts (and the preflight would
// read local files). uselibpqcompat is dropped with them because its sslmode=verify-ca check throws once the CA
// file content is gone. None of these parameters changes the host, port, user, or database pg selects. Because
// the stripped copy can no longer reproduce that verify-ca throw, pgParserRejectsLibpqCompatVerifyCa checks the
// original query for it first.
const DATABASE_URL_PARSER_FILE_READING_PARAMETERS = new Set(["sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]);

// pg-connection-string copies every query pair into its config (the last duplicate wins), and with
// uselibpqcompat=true and sslmode=verify-ca it throws before connecting unless sslrootcert names a CA file. The
// installed driver would therefore never connect with such a DATABASE_URL, so the enabled path rejects it without
// reading any certificate file. `url` is the WHATWG parse of the already whitespace- and escape-checked URL, which
// is what pg-connection-string parses too.
function pgParserRejectsLibpqCompatVerifyCa(url) {
  const lastValue = (key) => url.searchParams.getAll(key).at(-1);
  return lastValue("uselibpqcompat") === "true" && lastValue("sslmode") === "verify-ca" && !lastValue("sslrootcert");
}

// pg forwards startup options (`options` from the connection string, else PGOPTIONS) to the server, so a permitted
// login with membership in another role can select it (for example -c role=...) after the role checks pass. The
// enabled path accepts no startup options; this preflight has no validator for them.
function hasDatabaseStartupOptions(url, fallbackEnv) {
  const urlOptions = [...url.searchParams.entries()].some(
    ([key, value]) => key.trim().toLowerCase() === "options" && value !== ""
  );
  return urlOptions || pgEnvFallback(fallbackEnv, "PGOPTIONS") !== undefined;
}

// Returns a copy of an already validated DATABASE_URL without the file-reading TLS parameters. The query is cut
// where WHATWG URL parsing cuts it (first "?" before any "#"), and each pair's key is decoded the way
// URLSearchParams (and so pg-connection-string) decodes it; every other byte is kept unchanged.
function databaseUrlForTargetParse(rawDatabaseUrl) {
  const hashIndex = rawDatabaseUrl.indexOf("#");
  const beforeHash = hashIndex === -1 ? rawDatabaseUrl : rawDatabaseUrl.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : rawDatabaseUrl.slice(hashIndex);
  const queryIndex = beforeHash.indexOf("?");
  if (queryIndex === -1) return rawDatabaseUrl;
  const keptPairs = beforeHash
    .slice(queryIndex + 1)
    .split("&")
    .filter((pair) => {
      const [key] = new URLSearchParams(pair).keys();
      return key === undefined || !DATABASE_URL_PARSER_FILE_READING_PARAMETERS.has(key);
    });
  return `${beforeHash.slice(0, queryIndex)}${keptPairs.length ? `?${keptPairs.join("&")}` : ""}${fragment}`;
}

// Returns pg's own parse of this DATABASE_URL (without file-reading parameters): null when the parser is
// unavailable, undefined when the parser rejects the URL. Never surfaces the URL or parser error text.
function pgParsedDatabaseUrl(rawDatabaseUrl, parse) {
  if (!parse) return null;
  try {
    const parsed = parse(databaseUrlForTargetParse(rawDatabaseUrl));
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

// Expects a WHATWG-canonical IPv6 literal (lowercase, compressed, hex only, no brackets). Returns true for the
// loopback/unspecified addresses (::1, ::) and for IPv4-mapped (::ffff:a.b.c.d), IPv4-translated
// (::ffff:0:a.b.c.d), and deprecated IPv4-compatible (::a.b.c.d) forms whose embedded IPv4 is in 127.0.0.0/8 or
// is 0.0.0.0. Anything that is not a well-formed 8-group IPv6 literal is reported as loopback (fail closed).
function isCanonicalIpv6Loopback(host) {
  const halves = host.split("::");
  if (halves.length > 2) return true;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return true;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return true;
  const words = groups.map((group) => Number.parseInt(group, 16));
  const prefixIsZero = (count) => words.slice(0, count).every((word) => word === 0);
  const embeddedIsLocal = () => words[6] >> 8 === 127 || (words[6] === 0 && words[7] === 0);
  if (prefixIsZero(7) && words[7] <= 1) return true; // :: and ::1
  if (prefixIsZero(5) && (words[5] === 0xffff || words[5] === 0)) return embeddedIsLocal();
  if (prefixIsZero(4) && words[4] === 0xffff && words[5] === 0) return embeddedIsLocal();
  return false;
}

// pg (pg-connection-string + ConnectionParameters) connects to the URL port when present, otherwise PGPORT,
// otherwise 5432. The approved PHI Postgres declarations default to the same 5432.
const DEFAULT_POSTGRES_PORT = 5432;

// Characters a DNS host may contain here. pg passes a URL host (as pg-connection-string supplies it) and a PGHOST
// value to the resolver unchanged, so any other character (for example "%", "_", "[", "]", or non-ASCII) is
// rejected rather than normalized: stripping or decoding it would compare a different host than the one pg
// connects to. The check runs on the original string, before any case folding, because Unicode lowercasing maps
// some non-ASCII characters to ASCII (the Kelvin sign U+212A becomes "k") while pg keeps the original.
const DATABASE_DNS_HOST = /^[A-Za-z0-9.-]+$/;
// An unbracketed IPv6 literal (hex digits, colons, and dots for an embedded IPv4 tail; no zone ID), checked on the
// original string before case folding.
const DATABASE_IPV6_HOST = /^[0-9A-Fa-f:.]+$/;

// Returns { endpoint, name } for a database host, or undefined when the value is not a bare host. The original
// value is validated against the ASCII character sets above before it is lowercased.
// - A DNS name or IPv4 address must consist only of ASCII letters, digits, dots, and hyphens. endpoint is the value
//   lowercased and otherwise exactly as spelled, including trailing DNS root dot(s): `db.` is absolute while `db`
//   may resolve through a search suffix, so equality with the declaration is exact apart from case.
// - An IPv6 address must be a valid unbracketed literal (PGHOST or a declaration). Brackets are rejected: the
//   installed pg keeps the brackets of a URL host such as postgres://[2001:db8::1]/ and passes "[2001:db8::1]" to
//   net.connect, which treats it as a hostname to look up, not as the IPv6 address. endpoint and name are its
//   WHATWG-canonical form without brackets.
// - name drops the root dot(s) and canonicalizes with WHATWG special-scheme host parsing (numeric IPv4 shorthands
//   such as 2130706433 or 127.1 become dotted quads) and is used only for loopback and blocked-name checks.
function databaseHostForms(value) {
  const original = String(value);
  if (original.includes(":")) {
    if (!DATABASE_IPV6_HOST.test(original)) return undefined;
    try {
      const parsed = new URL(`http://[${original.toLowerCase()}]/`);
      const name = parsed.hostname.replace(/^\[|\]$/g, "");
      return name ? { endpoint: name, name } : undefined;
    } catch {
      return undefined;
    }
  }
  if (!DATABASE_DNS_HOST.test(original)) return undefined;
  const lowered = original.toLowerCase();
  const rootDots = lowered.match(/\.+$/)?.[0] ?? "";
  const bare = lowered.slice(0, lowered.length - rootDots.length);
  if (!bare) return undefined;
  try {
    const name = new URL(`http://${bare}/`).hostname;
    if (!name || name.endsWith(".")) return undefined;
    return { endpoint: lowered, name };
  } catch {
    return undefined;
  }
}

function parsePort(value) {
  if (!/^\d{1,5}$/.test(value)) return undefined;
  const port = Number.parseInt(value, 10);
  return port >= 1 && port <= 65535 ? port : undefined;
}

// Non-secret declarations of the approved PHI Postgres endpoint, set from trusted deployment configuration:
// PHI_DATABASE_HOST (effective host, for example the Render internal hostname), PHI_DATABASE_DB_NAME (the
// Postgres database name inside DATABASE_URL, unlike the Render resource name in PHI_DATABASE_NAME), and optional
// PHI_DATABASE_PORT (default 5432). A missing or malformed declaration fails closed with a finding that names
// the declaration only; values are never reported.
function declaredPhiDatabaseTarget(env, failures) {
  const rawHost = trim(env.PHI_DATABASE_HOST);
  const rawDatabaseName = trim(env.PHI_DATABASE_DB_NAME);
  const rawPort = trim(env.PHI_DATABASE_PORT);
  const host = rawHost ? databaseHostForms(rawHost)?.endpoint : undefined;
  const port = rawPort ? parsePort(rawPort) : DEFAULT_POSTGRES_PORT;
  pushIf(
    failures,
    !rawHost,
    "PHI_DATABASE_HOST",
    "With IMPROVEMENT_SYSTEM_ENABLED=true, set PHI_DATABASE_HOST to the effective host of the approved PHI Postgres database (for example its Render internal hostname)."
  );
  pushIf(
    failures,
    Boolean(rawHost) && !host,
    "PHI_DATABASE_HOST",
    "With IMPROVEMENT_SYSTEM_ENABLED=true, PHI_DATABASE_HOST must be a bare host name or IP address (only ASCII letters, digits, dots, and hyphens, or a valid unbracketed IPv6 literal; no brackets, scheme, port, credentials, path, or percent escapes)."
  );
  pushIf(
    failures,
    !rawDatabaseName,
    "PHI_DATABASE_DB_NAME",
    "With IMPROVEMENT_SYSTEM_ENABLED=true, set PHI_DATABASE_DB_NAME to the Postgres database name of the approved PHI database (not the Render resource name)."
  );
  pushIf(
    failures,
    port === undefined,
    "PHI_DATABASE_PORT",
    "With IMPROVEMENT_SYSTEM_ENABLED=true, PHI_DATABASE_PORT must be unset (5432) or a port number from 1 to 65535."
  );
  if (!host || !rawDatabaseName || port === undefined) return undefined;
  return { host, databaseName: rawDatabaseName, port };
}

// pg's ConnectionParameters takes each setting from the parsed connection string when truthy, then the PG*
// environment variable when truthy, then pg's defaults (host localhost, port 5432, user = the backend process's
// OS user, database = the user). An empty value falls through exactly as it does in pg.
function pgEnvFallback(env, name) {
  const value = env[name];
  return typeof value === "string" && value ? value : undefined;
}

// pg's default user (pg/lib/defaults.js) is process.env.USERNAME on win32 and process.env.USER on every other
// platform; pg never reads the other variable. The checked environment is this process's, so the same
// platform-specific variable is selected (options.platform overrides process.platform for tests). When it is absent
// or empty, the role is unknown and fails closed, even if the other variable is set.
function osUserVariable(platform) {
  return platform === "win32" ? "USERNAME" : "USER";
}

function osUserCandidates(env, platform) {
  const osUser = pgEnvFallback(env, osUserVariable(platform));
  return osUser ? [osUser] : [];
}

function isBlockedDatabaseRole(role) {
  const normalized = role.trim().toLowerCase();
  return !normalized || KNOWN_NON_PHI_DATABASE_IDENTIFIERS.has(normalized) || Boolean(containsBlockedResourceTerm(normalized));
}

function isBlockedDatabaseName(databaseName) {
  const normalized = databaseName.trim().toLowerCase();
  return (
    !normalized ||
    KNOWN_NON_PHI_DATABASE_IDENTIFIERS.has(normalized) ||
    Boolean(isKnownNonPhiResource(normalized)) ||
    Boolean(containsBlockedResourceTerm(normalized))
  );
}

// The effective DATABASE_URL target must be the declared PHI Postgres endpoint and must also pass the non-PHI
// resource checks the PHI gate applies to PHI_DATABASE_NAME, so a declaration that itself names a non-PHI database
// still fails. The effective host, port, user, and database are resolved the way pg resolves them: the URL value,
// then PGHOST/PGPORT/PGUSER/PGDATABASE, then pg's defaults (localhost, 5432, the OS user, the user name).
// options.databaseFallbackEnv (set by the CLI for --env-file): the reviewed target environment. The PG* fallbacks
// (and PGOPTIONS) are then read only from it, never from the reviewer's shell, and pg's defaults are not assumed:
// a host, port, user, or database omitted from DATABASE_URL and not set by the target's PG* variable fails closed,
// because the reviewing machine cannot know what the backend process would default to.
// Host equality is case-insensitive on the host as pg supplies it (no decoding) and keeps a trailing root dot; the
// database name is exact.
// Never report any part of DATABASE_URL or the PG* values (credentials, host, user, or database name): name only.
function validateImprovementDatabaseTarget(env, failures, options = {}) {
  const declared = declaredPhiDatabaseTarget(env, failures);
  const action =
    "With IMPROVEMENT_SYSTEM_ENABLED=true, DATABASE_URL must be the declared PHI production database: a postgres URL whose effective host, port, and database name (as pg selects them, including PGHOST, PGPORT, PGUSER, and PGDATABASE fallbacks when the URL omits a part; with --env-file those fallbacks come only from the env file, and a host, port, user, or database that neither the URL nor the file's PG* variable sets fails closed) equal PHI_DATABASE_HOST (case-insensitive; a trailing root dot must match too; the host as pg supplies it may contain only letters, digits, dots, and hyphens with no brackets or percent escapes; for an IPv6 database address, omit the host from DATABASE_URL and set PGHOST to the unbracketed IPv6 literal), PHI_DATABASE_PORT (default 5432), and PHI_DATABASE_DB_NAME, with an effective role that is known (URL user, PGUSER, or the OS user variable pg reads on this platform: USER, or USERNAME on Windows; with --env-file, the URL user or the file's PGUSER) and not a non-PHI role, no startup options (options query parameter or PGOPTIONS), no whitespace or control characters, no malformed percent escapes, no target-changing query parameters (host, hostaddr, port, user, database, dbname, service, servicefile), no uselibpqcompat=true with sslmode=verify-ca and no sslrootcert (pg refuses it before connecting), not a Unix socket path, not loopback, and not a known non-PHI (rehearsal, synthetic, staging, test, dev, or generic) host, user, or database.";
  const fail = () => {
    failures.push({ name: "DATABASE_URL", action });
  };
  const rawDatabaseUrl = String(env.DATABASE_URL ?? "");
  if (DATABASE_URL_RAW_WHITESPACE_OR_CONTROL.test(rawDatabaseUrl) || DATABASE_URL_MALFORMED_PERCENT_ESCAPE.test(rawDatabaseUrl)) {
    return fail();
  }
  const url = parsedUrlOrUndefined(rawDatabaseUrl);
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol)) return fail();
  const overridesTarget = [...url.searchParams.keys()].some((key) =>
    DATABASE_URL_TARGET_QUERY_PARAMETERS.has(key.trim().toLowerCase())
  );
  let urlDatabaseName = "";
  let urlDatabaseNameForBlockedChecks = "";
  let urlUser = "";
  let urlHost = "";
  try {
    // pg-connection-string sends pathname.slice(1) through decodeURI, case preserved.
    urlDatabaseName = decodeURI(url.pathname.slice(1));
    urlDatabaseNameForBlockedChecks = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    urlUser = decodeURIComponent(url.username);
    // postgres: is not a WHATWG special scheme, so the hostname is opaque: kept as spelled, percent escapes still
    // encoded (and non-ASCII percent-encoded), then decoded once by pg-connection-string. Any "%" in the host is
    // rejected, so the compared host is exactly the one pg supplies (no decoding, double-decoding, or stripping).
    if (url.hostname.includes("%")) return fail();
    urlHost = url.hostname;
  } catch {
    return fail();
  }

  const targetOnlyFallbacks = options.databaseFallbackEnv !== undefined && options.databaseFallbackEnv !== null;
  const fallbackEnv = targetOnlyFallbacks ? options.databaseFallbackEnv : env;
  const effectiveHost = urlHost || pgEnvFallback(fallbackEnv, "PGHOST") || (targetOnlyFallbacks ? "" : "localhost");
  if (!effectiveHost) return fail();
  const rawEffectivePort = url.port || pgEnvFallback(fallbackEnv, "PGPORT");
  const effectivePort = rawEffectivePort
    ? parsePort(trim(rawEffectivePort))
    : targetOnlyFallbacks
      ? undefined
      : DEFAULT_POSTGRES_PORT;
  const pgUser = pgEnvFallback(fallbackEnv, "PGUSER");
  const effectiveUsers = urlUser
    ? [urlUser]
    : pgUser
      ? [pgUser]
      : targetOnlyFallbacks
        ? []
        : osUserCandidates(env, options.platform ?? process.platform);
  const pgDatabase = pgEnvFallback(fallbackEnv, "PGDATABASE");
  const effectiveDatabases = urlDatabaseName
    ? [urlDatabaseName]
    : pgDatabase
      ? [pgDatabase]
      : targetOnlyFallbacks
        ? []
        : effectiveUsers;
  const databaseNamesForBlockedChecks = urlDatabaseName
    ? [urlDatabaseName, urlDatabaseNameForBlockedChecks]
    : effectiveDatabases;

  // pg treats a host containing a path separator (for example a PGHOST directory; an encoded %2F URL host is
  // already rejected above) as a local Unix socket directory, never a network host. A host with any character
  // outside ASCII letters, digits, dots, and hyphens (checked before case folding, other than a valid unbracketed
  // IPv6 PGHOST literal), a bracketed URL or PGHOST host (pg passes the brackets to net.connect), or one that cannot be
  // canonicalized for the loopback checks (the OS resolver accepts numeric IPv4 shorthands such as 2130706433 or
  // 127.1 as loopback without DNS), is rejected.
  const hostForms = /[/\\]/.test(effectiveHost) ? undefined : databaseHostForms(effectiveHost);
  if (!hostForms) return fail();

  const nonPhi =
    overridesTarget ||
    hasDatabaseStartupOptions(url, fallbackEnv) ||
    pgParserRejectsLibpqCompatVerifyCa(url) ||
    isLocalHost(hostForms.name) ||
    (hostForms.name.includes(":") && isCanonicalIpv6Loopback(hostForms.name)) ||
    Boolean(isKnownNonPhiResource(hostForms.name)) ||
    Boolean(containsBlockedResourceTerm(hostForms.name)) ||
    effectivePort === undefined ||
    effectiveUsers.length === 0 ||
    effectiveUsers.some(isBlockedDatabaseRole) ||
    effectiveDatabases.length === 0 ||
    databaseNamesForBlockedChecks.some(isBlockedDatabaseName);
  // Cross-check with pg's own parser so the compared URL host, port, user, and database name are the ones the
  // backend connects with. When the parser cannot be resolved, any "%" in the database-name segment fails closed.
  const parse = "pgConnectionStringParse" in options ? options.pgConnectionStringParse : loadPgConnectionStringParse();
  const pgParsed = pgParsedDatabaseUrl(rawDatabaseUrl, parse);
  const pgParseMismatch =
    pgParsed === null
      ? url.pathname.includes("%")
      : pgParsed === undefined ||
        (pgParsed.database || "") !== urlDatabaseName ||
        (pgParsed.host || "") !== urlHost ||
        (pgParsed.user || "") !== urlUser ||
        String(pgParsed.port || "") !== url.port ||
        Boolean(pgParsed.options);
  // Without valid declarations the declaration finding already fails closed; DATABASE_URL is then reported only
  // for its own non-PHI problems.
  const mismatchesDeclaration =
    Boolean(declared) &&
    (hostForms.endpoint !== declared.host ||
      effectivePort !== declared.port ||
      effectiveDatabases.some((databaseName) => databaseName !== declared.databaseName));
  pushIf(failures, nonPhi || pgParseMismatch || mismatchesDeclaration, "DATABASE_URL", action);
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

// options.pgConnectionStringParse (tests only): override the resolved pg-connection-string parse function;
// null simulates an unresolvable parser.
// options.platform (tests only): override process.platform when selecting the OS user variable pg defaults to
// (USER, or USERNAME on win32) for process-environment checks.
// options.databaseFallbackEnv: the reviewed target environment (the CLI passes the --env-file values). On the
// enabled path, DATABASE_URL's PG* fallbacks and PGOPTIONS are then read only from it and pg defaults are not
// assumed (see validateImprovementDatabaseTarget).
// options.now (tests only): the current time for the CCM_DATA_CLASSIFICATION_RECORD effectiveAt check, passed to the
// embedded PHI gate or, when that gate does not run, to the shared record check.
// Reads inputEnv in place and never mutates it (no copy), so the --env-file recording view sees every variable the
// checks look up, including those the embedded PHI gate reads.
export function runPreflight(inputEnv = process.env, options = {}) {
  const env = inputEnv;
  const failures = [];
  const safe = {};

  pushIf(failures, trim(env.NODE_ENV) !== "production", "NODE_ENV", "Set NODE_ENV=production.");
  pushIf(failures, trim(env.AUTH_MODE) !== "oidc", "AUTH_MODE", "Set AUTH_MODE=oidc for PHI staff access.");
  pushIf(failures, !isExplicitFalse(env.DEV_AUTH_ENABLED), "DEV_AUTH_ENABLED", "Set DEV_AUTH_ENABLED=false.");
  pushIf(
    failures,
    !isExplicitFalse(env.SYNTHETIC_OIDC_IDP_ENABLED),
    "SYNTHETIC_OIDC_IDP_ENABLED",
    "Set SYNTHETIC_OIDC_IDP_ENABLED=false for PHI production."
  );
  pushIf(failures, !isExplicitFalse(env.SEED_SYNTHETIC_DATA), "SEED_SYNTHETIC_DATA", "Set SEED_SYNTHETIC_DATA=false.");
  pushIf(
    failures,
    trim(env.OIDC_AUTH_DIAGNOSTICS_ENABLED).toLowerCase() === "true",
    "OIDC_AUTH_DIAGNOSTICS_ENABLED",
    "Keep OIDC_AUTH_DIAGNOSTICS_ENABLED disabled for PHI production; use it only for temporary non-PHI rehearsal troubleshooting."
  );
  const writesPauseStatus = validateSupportSafetyFlags(env, failures);
  validateLabWorkLogRuntimeFlags(env, failures);
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_ACCOUNTS_ENABLED),
    "CASEPROOF_ACCOUNTS_ENABLED",
    "Set CASEPROOF_ACCOUNTS_ENABLED=false until CaseProof account runtime behavior is separately owner-approved."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_LAB_DIRECTORY_ENABLED),
    "CASEPROOF_LAB_DIRECTORY_ENABLED",
    "Set CASEPROOF_LAB_DIRECTORY_ENABLED=false until CaseProof lab directory runtime behavior is separately owner-approved."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_EXTERNAL_EXCHANGE_ENABLED),
    "CASEPROOF_EXTERNAL_EXCHANGE_ENABLED",
    "Set CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false until CaseProof external exchange/send runtime behavior is separately owner-approved."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED),
    "CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED=false; synthetic trial workspaces are not permitted in production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED),
    "CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED",
    "Set CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED=false; synthetic case summaries are not permitted in production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED),
    "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED=false; synthetic trial review progress is not permitted in production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED),
    "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED=false; synthetic trial handoff rehearsal is not permitted in production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED),
    "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED=false; synthetic trial resolution records are not permitted in production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED),
    "CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED=false; synthetic trial production-hold choices are not permitted in production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_STAGING_ENABLED),
    "CASEPROOF_SYNTHETIC_STAGING_ENABLED",
    "Set CASEPROOF_SYNTHETIC_STAGING_ENABLED=false; synthetic staging mode is never a production runtime."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED),
    "CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED=false; the isolated fixture host must be a separate runtime."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_SYNTHETIC_TESTER_ENABLED),
    "CASEPROOF_SYNTHETIC_TESTER_ENABLED",
    "Set CASEPROOF_SYNTHETIC_TESTER_ENABLED=false; tester admission requires isolated synthetic ingress."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED),
    "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED",
    "Set CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=false; hosted synthetic human-trial sessions are never a production runtime."
  );
  pushIf(
    failures,
    trim(env.CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT) !== "",
    "CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT",
    "Unset CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT; hosted synthetic token windows are never a production runtime."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.EXECUTIVE_REPORT_API_ENABLED),
    "EXECUTIVE_REPORT_API_ENABLED",
    "Set EXECUTIVE_REPORT_API_ENABLED=false until the read-only executive report API is owner-approved for production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.BACKEND_EXPORT_ENABLED),
    "BACKEND_EXPORT_ENABLED",
    "Set BACKEND_EXPORT_ENABLED=false until the backend data export is owner-approved for production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.DOCTOR_CONTACT_SYNC_ENABLED) && !boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false),
    "DOCTOR_CONTACT_SYNC_ENABLED",
    "Set DOCTOR_CONTACT_SYNC_ENABLED=false until the doctor-contact sync API is owner-approved for production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.PENDING_REVIEW_SYNC_ENABLED) && !boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false),
    "PENDING_REVIEW_SYNC_ENABLED",
    "Set PENDING_REVIEW_SYNC_ENABLED=false until the pending-review sync API is owner-approved for production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.PATIENT_SYNC_ENABLED) && !boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false),
    "PATIENT_SYNC_ENABLED",
    "Set PATIENT_SYNC_ENABLED=false until the patient sync API is owner-approved for production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.TASK_ITEM_SYNC_ENABLED) && !boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false),
    "TASK_ITEM_SYNC_ENABLED",
    "Set TASK_ITEM_SYNC_ENABLED=false until the task-item sync API is owner-approved for production."
  );
  pushIf(
    failures,
    !isExplicitFalse(env.OPERATIONAL_ASSET_SYNC_ENABLED) && !boolValue(env.DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW, false),
    "OPERATIONAL_ASSET_SYNC_ENABLED",
    "Set OPERATIONAL_ASSET_SYNC_ENABLED=false until the operational-asset sync API is owner-approved for production."
  );
  const dataClassification = validateImprovementRuntime(env, failures, options);
  pushIf(
    failures,
    !isExplicitFalse(env.AI_EXTRACT_ENABLED) && !boolValue(env.AI_EXTRACT_OWNER_APPROVED_WINDOW, false),
    "AI_EXTRACT_ENABLED",
    "Set AI_EXTRACT_ENABLED=false until the AI case extraction relay is owner-approved for production."
  );

  const corsOrigin = parseUrl("CORS_ORIGIN", env.CORS_ORIGIN, failures);
  if (trim(env.CORS_ORIGIN) === "*") {
    failures.push({ name: "CORS_ORIGIN", action: "Set CORS_ORIGIN to the exact production web origin, never '*'." });
  }
  if (corsOrigin) {
    safe.webHost = hostOnly(corsOrigin);
  }

  pushIf(failures, !trim(env.DATABASE_URL), "DATABASE_URL", "Set DATABASE_URL from the approved production database secret.");

  const oidcIssuer = parseUrl("OIDC_ISSUER", env.OIDC_ISSUER, failures);
  pushIf(failures, !trim(env.OIDC_AUDIENCE), "OIDC_AUDIENCE", "Set OIDC_AUDIENCE to the production API audience.");
  const oidcJwks = parseUrl("OIDC_JWKS_URL", env.OIDC_JWKS_URL, failures);
  pushIf(failures, !trim(env.OIDC_ROLE_CLAIM), "OIDC_ROLE_CLAIM", "Set OIDC_ROLE_CLAIM to the verified staff role claim.");
  pushIf(
    failures,
    Boolean(trim(env.OIDC_MFA_CLAIM)) && !trim(env.OIDC_REQUIRED_MFA_VALUE),
    "OIDC_REQUIRED_MFA_VALUE",
    "Set OIDC_REQUIRED_MFA_VALUE whenever OIDC_MFA_CLAIM is configured."
  );
  if (oidcIssuer) safe.oidcIssuerHost = hostOnly(oidcIssuer);
  if (oidcJwks) safe.oidcJwksHost = hostOnly(oidcJwks);

  pushIf(
    failures,
    trim(env.SYNC_API_ROLE).toLowerCase() === "admin",
    "SYNC_API_ROLE",
    "Do not configure production token bridge settings with SYNC_API_ROLE=admin."
  );

  pushIf(
    failures,
    boolValue(env.RUN_MIGRATIONS_ON_START, false) && !boolValue(env.ALLOW_AUTO_MIGRATIONS, false),
    "RUN_MIGRATIONS_ON_START",
    "Set RUN_MIGRATIONS_ON_START=false or explicitly acknowledge with ALLOW_AUTO_MIGRATIONS=true for a gated migration window."
  );

  pushIf(failures, trim(env.VITE_AUTH_MODE) !== "oidc", "VITE_AUTH_MODE", "Set VITE_AUTH_MODE=oidc.");
  pushIf(
    failures,
    !isExplicitFalse(env.VITE_DEV_AUTH_ENABLED),
    "VITE_DEV_AUTH_ENABLED",
    "Set VITE_DEV_AUTH_ENABLED=false."
  );
  const apiUrl = parseUrl("VITE_API_BASE_URL", env.VITE_API_BASE_URL, failures);
  const oidcAuthority = parseUrl("VITE_OIDC_AUTHORITY", env.VITE_OIDC_AUTHORITY, failures);
  pushIf(failures, !trim(env.VITE_OIDC_CLIENT_ID), "VITE_OIDC_CLIENT_ID", "Set VITE_OIDC_CLIENT_ID to the production web OIDC client.");
  const redirectUrl = parseUrl("VITE_OIDC_REDIRECT_URI", env.VITE_OIDC_REDIRECT_URI, failures);

  if (apiUrl) safe.apiHost = hostOnly(apiUrl);
  if (oidcAuthority) safe.oidcAuthorityHost = hostOnly(oidcAuthority);

  if (corsOrigin && redirectUrl && redirectUrl.origin !== corsOrigin.origin) {
    failures.push({
      name: "VITE_OIDC_REDIRECT_URI",
      action: `Set VITE_OIDC_REDIRECT_URI under the production web origin host ${corsOrigin.hostname}.`
    });
  }

  validateCsp(env, failures, apiUrl, oidcAuthority);

  return {
    ok: failures.length === 0,
    failures,
    safe,
    writesPauseStatus,
    ...(dataClassification ? { dataClassification } : {}),
    checkedAt: new Date().toISOString()
  };
}

export function formatReport(result) {
  const lines = [];
  if (result.ok) {
    lines.push(`PASS: Web sync PHI production preflight passed (${Object.keys(result.safe).length} safe origin hosts recorded).`);
  } else {
    lines.push(`FAIL: Web sync PHI production preflight failed (${result.failures.length} check${result.failures.length === 1 ? "" : "s"}).`);
  }
  if (result.dataClassification?.mode === "owner_determined_not_phi" && result.dataClassification.recordValid === true) {
    lines.push(
      "Data classification: owner determination recorded (CCM_DATA_CLASSIFICATION_RECORD), not a BAA attestation; see the PHI gate report."
    );
  }

  lines.push("WRITES_PAUSED is " + result.writesPauseStatus + ".");

  const safeEntries = [
    ["web", result.safe.webHost],
    ["backend", result.safe.apiHost],
    ["OIDC authority", result.safe.oidcAuthorityHost],
    ["OIDC issuer", result.safe.oidcIssuerHost],
    ["OIDC JWKS", result.safe.oidcJwksHost]
  ].filter(([, value]) => value);

  if (safeEntries.length) {
    lines.push("");
    lines.push("Safe hostnames:");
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

  return `${lines.join("\n")}\n`;
}

// The shared "file overrides shell" merge, under the platform's env-name rule (case-insensitive on Windows).
export function mergePreflightEnv(baseEnv, fileEnv = {}, options = {}) {
  return mergeGateEnv(baseEnv, fileEnv, options);
}

function usage() {
  return [
    "Usage: node scripts/web-sync-production-preflight.mjs [--env-file <path>]",
    "",
    "The script reads process environment variables plus an optional local .env file.",
    "When --env-file is supplied, it is parsed with sync-backend's dotenv package and file values override",
    "same-named process environment values. Unless IMPROVEMENT_SYSTEM_ENABLED=false, every check is evaluated",
    "against the env file alone: a variable a check reads (or any IMPROVEMENT_*, DATABASE_URL, PG*, PHI_DATABASE_*,",
    "or API/web/CORS/redirect/CSP target) that is set only in the shell never satisfies a check, fails, and is",
    "reported by name.",
    "On Windows, variable names match case-insensitively, as process.env does (a shell pgoptions is PGOPTIONS).",
    "With IMPROVEMENT_SYSTEM_ENABLED=true and --env-file, DATABASE_URL's PGHOST/PGPORT/PGUSER/PGDATABASE fallbacks",
    "and PGOPTIONS are read only from the env file; a part neither the URL nor the file sets fails closed.",
    "Values are validated but secret values are never printed."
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
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

// options.platform (tests only): override process.platform for the env-name rule and the OS user variable.
export function main(argv = process.argv.slice(2), baseEnv = process.env, options = {}) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  let result;
  if (args.envFile) {
    // With --env-file the file is the reviewed target environment. The reviewer's shell never supplies the PG*
    // fallbacks pg would use for parts DATABASE_URL omits, and on the enabled path evaluateEnvFileTarget runs every
    // check (including NODE_ENV, the embedded PHI gate's approval flags, targets, and secrets) against the file
    // alone, reporting by name each variable a check read that only the shell sets. The PG* fallbacks are read from
    // evaluateEnvFileTarget's targetEnv (the file alone, under the shared env-name rule; on the enabled path the
    // recording view itself), so a PGOPTIONS lookup is tracked like every other read.
    const fileEnv = loadEnvFile(args.envFile);
    result = evaluateEnvFileTarget(
      baseEnv,
      fileEnv,
      (env, { targetEnv }) => runPreflight(env, { databaseFallbackEnv: targetEnv, platform: options.platform }),
      { platform: options.platform }
    );
  } else {
    // Pass the process environment itself, never a copy: on Windows process.env is case-insensitive (pg's
    // process.env.PGUSER also finds a "pguser" entry), and spreading it into a plain object would lose that lookup,
    // so a lowercase PG* variable pg honors would be missed. runPreflight never mutates its input.
    result = runPreflight(baseEnv, { platform: options.platform });
  }
  process.stdout.write(formatReport(result));
  return result.ok ? 0 : 1;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`FAIL: ${error instanceof Error ? error.message : "Unexpected preflight error"}\n`);
    process.exitCode = 1;
  }
}
