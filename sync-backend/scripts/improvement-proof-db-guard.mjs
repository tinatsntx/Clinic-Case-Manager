// DEV-ONLY database endpoint guard shared by scripts/improvement-analysis-local-proof.mjs (parent)
// and scripts/improvement-analysis-proof-server.ts (launcher). SYNTHETIC DATA ONLY.
// Both processes accept exactly one fully specified endpoint (explicit loopback host, explicit
// port, user, and database name, no query/fragment overrides), so libpq-style PGHOST/PGPORT/
// PGDATABASE fallbacks can never make the two processes reach different clusters. Each process
// then verifies the connection it is about to use before any write.
// No shebang: this file must stay importable by Vitest/vite-node.

import { isIP } from "node:net";

const ALLOWED_DB_HOSTS = new Set(["localhost", "127.0.0.1"]);

export const proofDatabaseIdentitySql =
  "SELECT inet_server_addr()::text AS server_addr, inet_server_port() AS server_port, current_database() AS database_name";

export function databaseNameFromUrl(databaseUrl) {
  try {
    return decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//u, ""));
  } catch {
    return "";
  }
}

/** Returns a refusal reason unless env names a disposable, fully specified loopback endpoint. */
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
  if (url.search !== "" || url.hash !== "") {
    return "DATABASE_URL must not carry query parameters or a fragment (no host/port/database overrides)";
  }
  if (!/^\d+$/u.test(url.port)) return "DATABASE_URL must name an explicit port (no PGPORT or default-port fallback)";
  if (!url.username) return "DATABASE_URL must name an explicit user";
  const name = databaseNameFromUrl(env.DATABASE_URL);
  if (!name || name.includes("/")) return "DATABASE_URL must name exactly one database";
  return null;
}

/** True for a NULL server address (Unix socket) or any IPv4/IPv6 loopback address. */
export function isLoopbackServerAddress(address) {
  if (address === null || address === undefined) return true;
  const bare = String(address).replace(/\/\d+$/u, "");
  if (isIP(bare) === 4) return bare.startsWith("127.");
  if (isIP(bare) === 6) return bare === "::1" || /^::ffff:127\./iu.test(bare);
  return false;
}

/**
 * Returns a refusal reason unless THIS connection reaches a local server on the URL's port and the
 * database the URL names. Run it on the exact connection that will be used, before any write.
 */
export async function verifyConnectedDatabase(client, databaseUrl) {
  const result = await client.query(proofDatabaseIdentitySql);
  const row = result.rows[0] ?? {};
  if (!isLoopbackServerAddress(row.server_addr)) {
    return `connected server address ${row.server_addr} is not a Unix socket or loopback address (port forward?)`;
  }
  let expectedPort = "";
  try {
    expectedPort = new URL(databaseUrl).port;
  } catch {
    expectedPort = "";
  }
  if (row.server_addr !== null && row.server_addr !== undefined && String(row.server_port) !== expectedPort) {
    return `connected server port ${row.server_port} does not match the URL port ${expectedPort}`;
  }
  const expected = databaseNameFromUrl(databaseUrl);
  if (row.database_name !== expected) {
    return `connected database ${row.database_name} does not match the URL database ${expected}`;
  }
  return null;
}
