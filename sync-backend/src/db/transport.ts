import type { PoolConfig } from "pg";
import { parseIntoClientConfig } from "pg-connection-string";
import { checkServerIdentity } from "node:tls";

export interface PostgresTransportEnvironment {
  NODE_ENV?: string;
  PGSSLMODE?: string;
}

const verifiedModes = new Set(["require", "verify-ca", "verify-full"]);
const invalidTransport = () => new Error("Production DATABASE_URL must use TCP with verified TLS and no verification opt-outs.");

/** Apply policy to parsed fields so pg cannot reparse a URL over the TLS object. */
export function postgresPoolOptions(
  databaseUrl: string,
  env: PostgresTransportEnvironment = process.env
): PoolConfig {
  if ((env.NODE_ENV ?? "development").trim().toLowerCase() !== "production") {
    // Preserve existing development and explicitly admitted synthetic staging.
    return {
      connectionString: databaseUrl,
      ssl: env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
    };
  }

  if (env.PGSSLMODE && !verifiedModes.has(env.PGSSLMODE.trim().toLowerCase())) {
    throw invalidTransport();
  }
  let url: URL;
  try { url = new URL(databaseUrl); } catch { throw invalidTransport(); }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw invalidTransport();
  // Inspect every representation before the driver parser reads certificate
  // options. Duplicate parameters must not hide an earlier verification opt-out.
  for (const [rawName, rawValue] of url.searchParams) {
    const name = rawName.toLowerCase();
    const value = rawValue.trim().toLowerCase();
    if (name === "connectionstring" ||
        (name === "sslmode" && !verifiedModes.has(value)) ||
        (name === "ssl" && !["true", "1"].includes(value)) ||
        (name === "uselibpqcompat" && !["false", "0"].includes(value))) {
      throw invalidTransport();
    }
  }

  let options: PoolConfig;
  try { options = parseIntoClientConfig(databaseUrl); } catch { throw invalidTransport(); }
  // A Unix socket skips pg's TLS negotiation even when ssl is true. Require an
  // explicit TCP host; do not fall back to an ambient PGHOST Unix socket.
  if (!options.host || options.host.startsWith("/") || options.host.includes("\0")) {
    throw invalidTransport();
  }
  delete options.connectionString;
  const ssl = options.ssl && typeof options.ssl === "object" ? { ...options.ssl } : {};
  // pg omits SNI for IP hosts; Node's socket-based TLS connection can then
  // default identity verification to localhost. Bind verification explicitly to
  // the configured host/IP and replace any parser-installed no-op checker.
  const expectedHost = options.host.replace(/^\[|\]$/gu, "");
  return {
    ...options,
    ssl: {
      ...ssl,
      rejectUnauthorized: true,
      checkServerIdentity: (_hostname, certificate) => checkServerIdentity(expectedHost, certificate)
    }
  };
}
