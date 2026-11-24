// DEV-ONLY database endpoint guard shared by scripts/improvement-analysis-local-proof.mjs (parent)
// and scripts/improvement-analysis-proof-server.ts (launcher). SYNTHETIC DATA ONLY.
//
// The proof database is a disposable cluster the proof itself starts
// (scripts/improvement-proof-cluster.mjs): a fresh mkdtemp directory (mode 700) holding the data
// directory "data/" and, as the ONLY unix_socket_directories entry, the cluster's socket, with
// listen_addresses='' (no TCP at all). The parent never accepts an operator-supplied DATABASE_URL.
// This guard is the launcher's own defence when it is invoked directly, and defence in depth for
// the parent.
//
// Accepted DATABASE_URL shape (one form only; every endpoint part explicit, nothing from PG* env):
//
//   postgres:///<database>?host=<absolute socket dir>&port=<port>&user=<user>[&password=<password>]
//
// Before ANY connection (guardEnvironment), so nothing ever authenticates to an unverified socket:
//   - no authority at all (no TCP hostname, port, or userinfo), no fragment, and only the query keys
//     host, port, user, password, each at most once (host, port, user required);
//   - host is a normalized absolute directory path (no symlink) owned by the current uid and not
//     group- or world-writable, and it holds a Unix socket .s.PGSQL.<port> owned by the current uid;
//   - IMPROVEMENT_PROOF_POSTMASTER_PID names the proof cluster's postmaster, and (Linux procfs):
//     that pid is a local "postgres" process owned by the current uid, its working directory is
//     <socket dir>/data (the proof cluster's layout), the socket lock file .s.PGSQL.<port>.lock names
//     it, and it holds the ONLY listening Unix socket bound at <socket dir>/.s.PGSQL.<port>. A
//     pre-existing forwarding socket (socat, ssh -L, any relay) is held by the relay, not by the
//     postmaster, so it is refused before a single byte is sent to it.
// After connecting, on the exact connection about to be used (verifyConnectedDatabase):
//   - inet_server_addr() IS NULL (the server sees a Unix-socket connection, not TCP);
//   - the server's port setting, current_database(), and current_user equal the URL's;
//   - pg_backend_pid() is a local "postgres" process owned by the current uid whose PARENT is the
//     proof cluster's postmaster (an unrelated local postgres that merely shares a remote backend's
//     pid number is refused).
// The parent, the migration runner, and the app all use this same URL string.
//
// Wrong-database mitigation (defence in depth; the proof's own cluster is created empty):
//   - the database name must start with "ccm_improvement_proof" (checked before connecting);
//   - on the verified connection, BEFORE migrations and before reading any relation, catalog metadata
//     alone must show no foreign table, foreign server, partitioned/inherited table, or row-level
//     security (proofDatabaseStructureSql), so no content probe can scan a foreign partition;
//   - every content probe reads with FROM ONLY, so a child attached between the catalog check and the
//     probe is never scanned, and the catalog check runs again after the probes;
//   - on the verified connection, BEFORE migrations, the database must be empty or hold only rows a
//     previous proof run wrote (checkProofDatabaseContent): rows only in the migration bookkeeping,
//     account, membership, and improvement tables; every account a proof-marked synthetic demo
//     account (fixed display names, environment 'test'); every membership a "synthetic-proof-"
//     actor of such an account; every improvement row owned by such an account.
// No shebang: this file must stay importable by Vitest/vite-node.

import { execFileSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, statSync } from "node:fs";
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
  "Synthetic Improvement Proof Backlog",
  "Synthetic Improvement Proof Aggregate Retention"
]);

/** Every membership actor id the proof writes starts with this. */
export const proofActorIdPrefix = "synthetic-proof-";

/** public tables that may hold rows in a proof-only database (migrations bookkeeping + proof writes). */
export const proofDataTables = Object.freeze([
  "ccm_schema_migrations",
  "caseproof_accounts",
  "caseproof_account_memberships",
  "improvement_events",
  "improvement_event_replay_keys",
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

// Every content probe reads FROM ONLY the named relation: a child (inheritance or partition, possibly
// a foreign table) attached after the catalog check is never scanned through its parent.
export const proofNonProofAccountsSql = `SELECT COUNT(*)::text AS count FROM ONLY public.caseproof_accounts WHERE NOT (${proofAccountPredicate})`;

export const proofNonProofMembershipsSql = `SELECT COUNT(*)::text AS count FROM ONLY public.caseproof_account_memberships
WHERE NOT (left(user_id, length($2::text)) = $2::text
  AND account_id IN (SELECT id FROM ONLY public.caseproof_accounts WHERE ${proofAccountPredicate}))`;

/** Improvement-table rows not owned by a proof account. `%TABLE%` is replaced from proofDataTables only. */
const proofNonProofImprovementRowsSql = `SELECT COUNT(*)::text AS count FROM ONLY public.%TABLE%
WHERE account_id NOT IN (SELECT id FROM ONLY public.caseproof_accounts WHERE ${proofAccountPredicate})`;

/** Relation-content probe for one table; FROM ONLY so it never reads a child of `qualified`. */
export function proofTableHasRowsSql(qualified) {
  return `SELECT EXISTS (SELECT 1 FROM ONLY ${qualified}) AS has_rows`;
}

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

/** Parent pid of a local process, or null. */
export function localProcessParent(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  try {
    // /proc/<pid>/stat: "<pid> (<comm>) <state> <ppid> ..."; comm may contain spaces or ")".
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const ppid = Number(stat.slice(stat.lastIndexOf(")") + 1).trim().split(/\s+/u)[1]);
    return Number.isSafeInteger(ppid) && ppid > 0 ? ppid : null;
  } catch {
    // No procfs (macOS): fall back to ps.
  }
  try {
    const ppid = Number(execFileSync("ps", ["-o", "ppid=", "-p", String(pid)], { encoding: "utf8" }).trim());
    return Number.isSafeInteger(ppid) && ppid > 0 ? ppid : null;
  } catch {
    return null;
  }
}

/** Working directory of a local process (procfs only), or null. */
export function localProcessCwd(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  try {
    return readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    return null;
  }
}

/**
 * Pids of the local processes holding a LISTENING Unix socket bound at `socketPath`, from Linux
 * procfs (/proc/net/unix gives each bound socket's path and sockfs inode; /proc/<pid>/fd links name
 * the inodes a process holds). Only processes we may inspect (our own uid) are reported. Returns
 * { listeners, holders } or null when procfs is unavailable (the guard then refuses: socket
 * ownership cannot be verified without connecting).
 */
export function localUnixSocketListeners(socketPath) {
  let table;
  try {
    table = readFileSync("/proc/net/unix", "utf8");
  } catch {
    return null;
  }
  const inodes = new Set();
  for (const line of table.split("\n").slice(1)) {
    // Num RefCount Protocol Flags Type St Inode Path
    const fields = line.trim().split(/\s+/u);
    if (fields.length < 8) continue;
    const acceptConnections = (Number.parseInt(fields[3], 16) & 0x10000) !== 0;
    if (acceptConnections && fields.slice(7).join(" ") === socketPath) inodes.add(fields[6]);
  }
  const holders = new Set();
  if (inodes.size > 0) {
    let pids = [];
    try {
      pids = readdirSync("/proc").filter((name) => /^\d+$/u.test(name));
    } catch {
      return null;
    }
    for (const pid of pids) {
      let fds = [];
      try {
        fds = readdirSync(`/proc/${pid}/fd`);
      } catch {
        continue;
      }
      for (const fd of fds) {
        let target = "";
        try {
          target = readlinkSync(`/proc/${pid}/fd/${fd}`);
        } catch {
          continue;
        }
        const match = /^socket:\[(\d+)\]$/u.exec(target);
        if (match && inodes.has(match[1])) holders.add(Number(pid));
      }
    }
  }
  return { listeners: inodes.size, holders: [...holders].sort((a, b) => a - b) };
}

const defaultFs = {
  lstat: (path) => lstatSync(path),
  readFile: (path) => readFileSync(path, "utf8"),
  getuid: () => (typeof process.getuid === "function" ? process.getuid() : undefined),
  processOwner: localProcessOwner,
  processCwd: localProcessCwd,
  realpath: (path) => realpathSync(path),
  unixSocketListeners: localUnixSocketListeners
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
    return `no PostgreSQL socket ${socketPath} (the proof starts its own cluster; see scripts/improvement-proof-cluster.mjs)`;
  }
  if (!socket.isSocket()) return `${socketPath} is not a Unix socket`;
  if (socket.uid !== uid) return `socket ${socketPath} is owned by uid ${socket.uid}, not the current uid ${uid}`;
  return null;
}

/**
 * Returns a refusal reason unless the socket at <socketDir>/.s.PGSQL.<port> is the listening socket
 * of the proof cluster's postmaster `postmasterPid`. Runs BEFORE any connection: nothing is sent to
 * the socket. Refuses a forwarding socket (held by a relay process), a socket shared with or
 * replaced by another listener, a postmaster that is not ours or not laid out as the proof cluster
 * (cwd <socketDir>/data), and a lock file naming another process.
 */
export function checkSocketHeldByPostmaster(socketDir, port, postmasterPid, fsOps = defaultFs) {
  if (!Number.isSafeInteger(postmasterPid) || postmasterPid <= 0) {
    return "IMPROVEMENT_PROOF_POSTMASTER_PID must name the proof cluster's postmaster (the proof starts its own cluster)";
  }
  const uid = fsOps.getuid();
  const owner = fsOps.processOwner(postmasterPid);
  if (!owner || owner.uid !== uid || owner.command !== "postgres") {
    return `postmaster pid ${postmasterPid} is not a local postgres process owned by the current uid`;
  }
  const dataDir = join(socketDir, "data");
  let expectedCwd = null;
  try {
    expectedCwd = fsOps.realpath(dataDir);
  } catch {
    expectedCwd = null;
  }
  const cwd = fsOps.processCwd(postmasterPid);
  if (expectedCwd === null || cwd !== expectedCwd) {
    return `postmaster pid ${postmasterPid} does not serve the proof cluster's data directory ${dataDir}`;
  }
  let lockPid = Number.NaN;
  try {
    lockPid = Number(fsOps.readFile(join(socketDir, `.s.PGSQL.${port}.lock`)).split("\n")[0].trim());
  } catch {
    lockPid = Number.NaN;
  }
  if (lockPid !== postmasterPid) {
    return `socket lock file in ${socketDir} does not name postmaster pid ${postmasterPid}`;
  }
  const socketPath = join(socketDir, `.s.PGSQL.${port}`);
  const sockets = fsOps.unixSocketListeners(socketPath);
  if (!sockets) {
    return "cannot verify which process holds the proof socket (needs Linux /proc); refusing before connecting";
  }
  if (sockets.listeners !== 1 || sockets.holders.length !== 1 || sockets.holders[0] !== postmasterPid) {
    return `socket ${socketPath} is not held by the proof cluster's postmaster pid ${postmasterPid} alone (listeners ${sockets.listeners}, holders ${sockets.holders.join(",") || "none"}); a forwarding or replaced socket is refused before connecting`;
  }
  return null;
}

/** Returns a refusal reason unless env names a disposable database behind the proof cluster's own socket. */
export function guardEnvironment(env = process.env, fsOps = defaultFs) {
  if (env.IMPROVEMENT_PROOF_DISPOSABLE_DB !== "yes") {
    return "set IMPROVEMENT_PROOF_DISPOSABLE_DB=yes to confirm the database is disposable";
  }
  if (env.NODE_ENV === "production") return "NODE_ENV=production is not allowed";
  if (!env.DATABASE_URL) return "DATABASE_URL is required";
  const parsed = parseProofDatabaseUrl(env.DATABASE_URL);
  if (parsed.reason) return parsed.reason;
  const directory = checkSocketDirectory(parsed.socketDir, parsed.port, fsOps);
  if (directory) return directory;
  const rawPid = env.IMPROVEMENT_PROOF_POSTMASTER_PID ?? "";
  const postmasterPid = /^\d{1,10}$/u.test(rawPid) ? Number(rawPid) : Number.NaN;
  return checkSocketHeldByPostmaster(parsed.socketDir, parsed.port, postmasterPid, fsOps);
}

const defaultConnectionDeps = {
  processOwner: localProcessOwner,
  processParent: localProcessParent,
  getuid: defaultFs.getuid,
  postmasterPid: undefined
};

/**
 * Returns a refusal reason unless THIS connection is a Unix-socket connection to a backend of the
 * proof cluster's postmaster (deps.postmasterPid), on the URL's port, database, and user. Run it on
 * the exact connection that will be used, before any write.
 */
export async function verifyConnectedDatabase(client, databaseUrl, deps = defaultConnectionDeps) {
  const parsed = parseProofDatabaseUrl(databaseUrl);
  if (parsed.reason) return parsed.reason;
  const postmasterPid = deps.postmasterPid;
  if (!Number.isSafeInteger(postmasterPid) || postmasterPid <= 0) {
    return "the proof cluster's postmaster pid is required to verify the connection";
  }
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
  const parent = (deps.processParent ?? localProcessParent)(pid);
  if (parent !== postmasterPid) {
    return `server backend pid ${row.backend_pid} is not a child of the proof cluster's postmaster pid ${postmasterPid} (parent ${parent ?? "unknown"})`;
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
      const result = await client.query(proofTableHasRowsSql(qualified));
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
    // Defence in depth: the catalog must still show no foreign/partitioned/inherited/RLS structure
    // after the probes (a child attached meanwhile was not scanned, thanks to FROM ONLY, and is
    // refused here).
    const after = structureRefusal((await client.query(proofDatabaseStructureSql)).rows?.[0]);
    if (after) return `${after} (appeared during the content check)`;
    return null;
  } catch {
    return "could not verify that the database is empty or proof-only";
  }
}
