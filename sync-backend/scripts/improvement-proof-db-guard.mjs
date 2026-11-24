// DEV-ONLY database endpoint guard shared by scripts/improvement-analysis-local-proof.mjs (parent)
// and scripts/improvement-analysis-proof-server.ts (launcher). SYNTHETIC DATA ONLY.
//
// The proof database must be a disposable cluster YOU started locally, reached ONLY through a
// private Unix socket. TCP is refused outright, loopback included: a same-port SSH forward to a
// remote server's own loopback passes every TCP identity check, so no TCP endpoint can be trusted.
//
// Accepted DATABASE_URL shape (one form only; every endpoint part explicit, nothing from PG* env):
//
//   postgres:///<database>?host=<absolute socket dir>&port=<port>&user=<user>[&password=<password>]
//
// Before ANY connection (guardEnvironment):
//   - no authority at all (no TCP hostname, port, or userinfo), no fragment, and only the query keys
//     host, port, user, password, each at most once (host, port, user required);
//   - host is a normalized absolute directory path (no symlink) owned by the current uid and not
//     group- or world-writable, and it holds a Unix socket .s.PGSQL.<port> owned by the current uid.
// After connecting, on the exact connection about to be used (verifyConnectedDatabase):
//   - inet_server_addr() IS NULL (the server sees a Unix-socket connection, not TCP);
//   - the server's port setting, current_database(), and current_user equal the URL's;
//   - pg_backend_pid() is a local "postgres" process owned by the current uid (so a socket that is
//     really a forward to some other host's server is refused).
// The parent, the migration runner, and the app all use this same URL string.
//
// Wrong-database mitigation (a cheap stand-in for a proof-owned cluster, which the repo's dev setups
// do not provide):
//   - the database name must start with "ccm_improvement_proof" (checked before connecting);
//   - on the verified connection, BEFORE migrations and before reading any relation, catalog metadata
//     alone must show no foreign table, foreign server, partitioned/inherited table, or row-level
//     security (proofDatabaseStructureSql), so no content probe can scan a foreign partition;
//   - on the verified connection, BEFORE migrations, the database must be empty or hold only rows a
//     previous proof run wrote (checkProofDatabaseContent): rows only in the migration bookkeeping,
//     account, membership, and improvement tables; every account a proof-marked synthetic demo
//     account (fixed display names, environment 'test'); every membership a "synthetic-proof-"
//     actor of such an account; every improvement row owned by such an account.
// RESIDUAL RISK: a developer can still pick a wrong database that is empty or proof-only and is
// named ccm_improvement_proof*, or a DB whose only non-proof data sits in a table that is empty.
// Migrations would then add the schema to it. No data outside proof-marked rows is ever touched,
// because a database holding any such row is refused before the first migration statement.
// No shebang: this file must stay importable by Vitest/vite-node.

import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, statSync } from "node:fs";
import { basename, isAbsolute, join, normalize } from "node:path";

const ALLOWED_QUERY_KEYS = new Set(["host", "port", "user", "password"]);
const REQUIRED_QUERY_KEYS = ["host", "port", "user"];

export const proofDatabaseUrlShape = "postgres:///<database>?host=<absolute socket dir>&port=<port>&user=<user>";

/** Every proof database name starts with this; anything else is refused before connecting. */
export const proofDatabaseNamePrefix = "ccm_improvement_proof";

/** The only caseproof_accounts display names the proof writes (all synthetic demo, environment 'test'). */
export const proofAccountDisplayNames = Object.freeze([
  "Synthetic Improvement Proof",
  "Synthetic Improvement Proof Isolation",
  "Synthetic Improvement Proof Canary",
  "Synthetic Improvement Proof Backlog"
]);

/** Every membership actor id the proof writes starts with this. */
export const proofActorIdPrefix = "synthetic-proof-";

/** public tables that may hold rows in a proof-only database (migrations bookkeeping + proof writes). */
export const proofDataTables = Object.freeze([
  "ccm_schema_migrations",
  "caseproof_accounts",
  "caseproof_account_memberships",
  "improvement_events",
  "improvement_daily_aggregates",
  "improvement_safety_signals",
  "improvement_workflow_configs",
  "improvement_evaluation_datasets",
  "improvement_evaluation_receipts",
  "improvement_candidates",
  "improvement_releases",
  "improvement_canary_assignments",
  "improvement_rollbacks"
]);

/**
 * Catalog-only structure check, run BEFORE any relation-content query. A content probe
 * (SELECT EXISTS ... FROM parent) scans a partitioned or inheritance parent's children, and a child
 * can be a foreign table, so a genuine local server could contact a remote database. The proof's
 * own schema (migrations) has no foreign tables, foreign servers, partitioning, inheritance, or
 * row-level security (whose policies could call functions on read), so any of them is refused from
 * metadata alone, before a single user relation is read.
 */
export const proofDatabaseStructureSql = `SELECT
  (SELECT COUNT(*) FROM pg_catalog.pg_class WHERE relkind = 'f')::text AS foreign_tables,
  (SELECT COUNT(*) FROM pg_catalog.pg_foreign_server)::text AS foreign_servers,
  (SELECT COUNT(*) FROM pg_catalog.pg_class c
     INNER JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE (c.relkind = 'p' OR c.relispartition) AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_')::text AS partitioned_tables,
  (SELECT COUNT(*) FROM pg_catalog.pg_inherits)::text AS inheritance_links,
  (SELECT COUNT(*) FROM pg_catalog.pg_class c
     INNER JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p') AND (c.relrowsecurity OR c.relforcerowsecurity)
       AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_')::text AS row_security_tables`;

/** Returns a refusal reason for the first unexpected structure in a proofDatabaseStructureSql row. */
function structureRefusal(row) {
  const counts = {};
  for (const key of ["foreign_tables", "foreign_servers", "partitioned_tables", "inheritance_links", "row_security_tables"]) {
    const value = row?.[key];
    if (typeof value !== "string" || !/^\d+$/u.test(value)) return "could not verify that the database is empty or proof-only";
    counts[key] = Number(value);
  }
  if (counts.foreign_tables > 0 || counts.foreign_servers > 0) {
    return "database has a foreign table or foreign server, which the proof never creates; refusing before reading any relation (a content probe could reach a remote database)";
  }
  if (counts.partitioned_tables > 0 || counts.inheritance_links > 0) {
    return "database has partitioned or inherited tables, which the proof never creates; refusing before reading any relation (a parent scan reads its children)";
  }
  if (counts.row_security_tables > 0) {
    return "database has tables with row-level security, which the proof never creates; refusing before reading any relation";
  }
  return null;
}

/** Every ordinary or partitioned table outside the system schemas. */
export const proofDatabaseTablesSql = `SELECT n.nspname AS schema_name, c.relname AS table_name
FROM pg_class c
INNER JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p') AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
ORDER BY n.nspname, c.relname`;

const proofAccountPredicate = `kind = 'demo' AND synthetic = TRUE AND environment = 'test' AND display_name = ANY($1::text[])`;

export const proofNonProofAccountsSql = `SELECT COUNT(*)::text AS count FROM public.caseproof_accounts WHERE NOT (${proofAccountPredicate})`;

export const proofNonProofMembershipsSql = `SELECT COUNT(*)::text AS count FROM public.caseproof_account_memberships
WHERE NOT (left(user_id, length($2::text)) = $2::text
  AND account_id IN (SELECT id FROM public.caseproof_accounts WHERE ${proofAccountPredicate}))`;

/** Improvement-table rows not owned by a proof account. `%TABLE%` is replaced from proofDataTables only. */
const proofNonProofImprovementRowsSql = `SELECT COUNT(*)::text AS count FROM public.%TABLE%
WHERE account_id NOT IN (SELECT id FROM public.caseproof_accounts WHERE ${proofAccountPredicate})`;

function quoteIdentifier(name) {
  return `"${String(name).replaceAll('"', '""')}"`;
}

export const proofDatabaseIdentitySql = `SELECT inet_server_addr()::text AS server_addr,
       current_setting('port') AS server_port,
       current_database() AS database_name,
       current_user AS user_name,
       pg_backend_pid() AS backend_pid`;

/**
 * Parses the one accepted socket-URL form. Returns { socketDir, port, user, database } or
 * { reason } (never echoing the URL or its password).
 */
export function parseProofDatabaseUrl(databaseUrl) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    return { reason: `DATABASE_URL is not a valid URL (expected ${proofDatabaseUrlShape})` };
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) return { reason: "DATABASE_URL must be postgres://" };
  if (url.hostname !== "" || url.port !== "" || url.username !== "" || url.password !== "") {
    return {
      reason: `DATABASE_URL must not name a TCP host, port, or userinfo; TCP (loopback included) is refused. Use ${proofDatabaseUrlShape}`
    };
  }
  if (url.hash !== "") return { reason: "DATABASE_URL must not carry a fragment" };
  const seen = new Set();
  for (const key of url.searchParams.keys()) {
    if (!ALLOWED_QUERY_KEYS.has(key)) return { reason: `DATABASE_URL query parameter "${key}" is not allowed (only host, port, user, password)` };
    if (seen.has(key)) return { reason: `DATABASE_URL query parameter "${key}" must appear once` };
    seen.add(key);
  }
  for (const key of REQUIRED_QUERY_KEYS) {
    if (!url.searchParams.get(key)) return { reason: `DATABASE_URL must name an explicit ${key} query parameter (${proofDatabaseUrlShape})` };
  }
  const socketDir = url.searchParams.get("host");
  if (!isAbsolute(socketDir) || normalize(socketDir) !== socketDir || socketDir.length < 2 || socketDir.endsWith("/") || /[\s,]/u.test(socketDir)) {
    return { reason: "DATABASE_URL host must be one normalized absolute Unix-socket directory path (no TCP host, no list)" };
  }
  const port = url.searchParams.get("port");
  if (!/^\d{1,5}$/u.test(port) || Number(port) < 1 || Number(port) > 65_535) {
    return { reason: "DATABASE_URL port must be an explicit port number (it names the socket file)" };
  }
  let database = "";
  try {
    database = decodeURIComponent(url.pathname.replace(/^\//u, ""));
  } catch {
    database = "";
  }
  if (!database || database.includes("/")) return { reason: "DATABASE_URL must name exactly one database in its path" };
  if (!database.startsWith(proofDatabaseNamePrefix) || !/^[a-z0-9_]+$/u.test(database)) {
    return { reason: `DATABASE_URL database name must start with ${proofDatabaseNamePrefix} (lowercase letters, digits, underscores)` };
  }
  return { socketDir, port, user: url.searchParams.get("user"), database };
}

export function databaseNameFromUrl(databaseUrl) {
  return parseProofDatabaseUrl(databaseUrl).database ?? "";
}

const defaultFs = {
  lstat: (path) => lstatSync(path),
  getuid: () => (typeof process.getuid === "function" ? process.getuid() : undefined)
};

/** Returns a refusal reason unless `socketDir` is a private directory holding our server's socket. */
export function checkSocketDirectory(socketDir, port, fsOps = defaultFs) {
  const uid = fsOps.getuid();
  if (uid === undefined) return "the proof requires a POSIX uid to check socket ownership";
  let dir;
  try {
    dir = fsOps.lstat(socketDir);
  } catch {
    return `socket directory ${socketDir} does not exist`;
  }
  if (dir.isSymbolicLink()) return `socket directory ${socketDir} is a symlink`;
  if (!dir.isDirectory()) return `socket directory ${socketDir} is not a directory`;
  if (dir.uid !== uid) return `socket directory ${socketDir} is owned by uid ${dir.uid}, not the current uid ${uid}`;
  if ((dir.mode & 0o022) !== 0) {
    return `socket directory ${socketDir} is group- or world-writable (mode ${(dir.mode & 0o777).toString(8)}); use mode 700`;
  }
  const socketPath = join(socketDir, `.s.PGSQL.${port}`);
  let socket;
  try {
    socket = fsOps.lstat(socketPath);
  } catch {
    return `no PostgreSQL socket ${socketPath} (start the disposable cluster with -k ${socketDir} -p ${port})`;
  }
  if (!socket.isSocket()) return `${socketPath} is not a Unix socket`;
  if (socket.uid !== uid) return `socket ${socketPath} is owned by uid ${socket.uid}, not the current uid ${uid}`;
  return null;
}

/** Returns a refusal reason unless env names a disposable database behind a private local Unix socket. */
export function guardEnvironment(env = process.env, fsOps = defaultFs) {
  if (env.IMPROVEMENT_PROOF_DISPOSABLE_DB !== "yes") {
    return "set IMPROVEMENT_PROOF_DISPOSABLE_DB=yes to confirm the database is disposable";
  }
  if (env.NODE_ENV === "production") return "NODE_ENV=production is not allowed";
  if (!env.DATABASE_URL) return "DATABASE_URL is required";
  const parsed = parseProofDatabaseUrl(env.DATABASE_URL);
  if (parsed.reason) return parsed.reason;
  return checkSocketDirectory(parsed.socketDir, parsed.port, fsOps);
}

/** { uid, command } of a local process, or null when no such local process exists. */
export function localProcessOwner(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  try {
    const uid = statSync(`/proc/${pid}`).uid;
    const command = readFileSync(`/proc/${pid}/comm`, "utf8").trim();
    return { uid, command };
  } catch {
    // No procfs (macOS): fall back to ps.
  }
  try {
    const [uid, ...command] = execFileSync("ps", ["-o", "uid=", "-o", "comm=", "-p", String(pid)], { encoding: "utf8" })
      .trim()
      .split(/\s+/u);
    if (!uid) return null;
    return { uid: Number(uid), command: basename(command.join(" ")) };
  } catch {
    return null;
  }
}

const defaultConnectionDeps = {
  processOwner: localProcessOwner,
  getuid: defaultFs.getuid
};

/**
 * Returns a refusal reason unless THIS connection is a Unix-socket connection to a local server
 * process we own, on the URL's port, database, and user. Run it on the exact connection that will
 * be used, before any write.
 */
export async function verifyConnectedDatabase(client, databaseUrl, deps = defaultConnectionDeps) {
  const parsed = parseProofDatabaseUrl(databaseUrl);
  if (parsed.reason) return parsed.reason;
  const result = await client.query(proofDatabaseIdentitySql);
  const row = result.rows?.[0] ?? {};
  if (row.server_addr !== null && row.server_addr !== undefined) {
    return `connection reached the server over TCP (server address ${row.server_addr}), not a Unix socket`;
  }
  if (String(row.server_port) !== parsed.port) {
    return `connected server port ${row.server_port} does not match the URL port ${parsed.port}`;
  }
  if (row.database_name !== parsed.database) {
    return `connected database ${row.database_name} does not match the URL database ${parsed.database}`;
  }
  if (row.user_name !== parsed.user) {
    return `connected user ${row.user_name} does not match the URL user ${parsed.user}`;
  }
  const pid = Number(row.backend_pid);
  const owner = deps.processOwner(pid);
  const uid = deps.getuid();
  if (!owner || owner.uid !== uid || owner.command !== "postgres") {
    return `server backend pid ${row.backend_pid} is not a local postgres process owned by the current uid (forwarded socket?)`;
  }
  return null;
}

/**
 * Returns a refusal reason unless the connected database is empty or holds only rows an earlier
 * proof run wrote. Run it on a verified connection BEFORE any migration or write. Read-only.
 */
export async function checkProofDatabaseContent(client) {
  try {
    const structure = structureRefusal((await client.query(proofDatabaseStructureSql)).rows?.[0]);
    if (structure) return structure;
    const tables = (await client.query(proofDatabaseTablesSql)).rows ?? [];
    const populated = new Set();
    for (const row of tables) {
      const qualified = `${quoteIdentifier(row.schema_name)}.${quoteIdentifier(row.table_name)}`;
      const result = await client.query(`SELECT EXISTS (SELECT 1 FROM ${qualified}) AS has_rows`);
      if (result.rows?.[0]?.has_rows !== true) continue;
      if (row.schema_name !== "public" || !proofDataTables.includes(row.table_name)) {
        return `database holds rows in ${row.schema_name}.${row.table_name}, which the proof never writes; use an empty or proof-only ${proofDatabaseNamePrefix}* database`;
      }
      populated.add(row.table_name);
    }
    const count = async (sql, values) => Number((await client.query(sql, values)).rows?.[0]?.count ?? Number.NaN);
    const names = [...proofAccountDisplayNames];
    if (populated.has("caseproof_accounts") && (await count(proofNonProofAccountsSql, [names])) !== 0) {
      return "database holds caseproof_accounts rows that a proof run did not create";
    }
    if (populated.has("caseproof_account_memberships") && (await count(proofNonProofMembershipsSql, [names, proofActorIdPrefix])) !== 0) {
      return "database holds memberships that a proof run did not create";
    }
    for (const table of proofDataTables.filter((name) => name.startsWith("improvement_") && populated.has(name))) {
      if ((await count(proofNonProofImprovementRowsSql.replace("%TABLE%", table), [names])) !== 0) {
        return `database holds ${table} rows not owned by a proof account`;
      }
    }
    return null;
  } catch {
    return "could not verify that the database is empty or proof-only";
  }
}
