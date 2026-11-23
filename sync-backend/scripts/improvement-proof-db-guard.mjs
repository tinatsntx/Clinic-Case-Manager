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
// No shebang: this file must stay importable by Vitest/vite-node.

import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, statSync } from "node:fs";
import { basename, isAbsolute, join, normalize } from "node:path";

const ALLOWED_QUERY_KEYS = new Set(["host", "port", "user", "password"]);
const REQUIRED_QUERY_KEYS = ["host", "port", "user"];

export const proofDatabaseUrlShape = "postgres:///<database>?host=<absolute socket dir>&port=<port>&user=<user>";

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
