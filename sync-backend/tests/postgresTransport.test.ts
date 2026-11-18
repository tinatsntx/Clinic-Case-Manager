import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import type { ConnectionOptions, PeerCertificate } from "node:tls";
import { describe, expect, it } from "vitest";
import { postgresPoolOptions } from "../src/db/transport";

const production = { NODE_ENV: "production" };
const syntheticDatabase = new URL("postgresql://db.example.invalid:5432/synthetic");
syntheticDatabase.username = "synthetic";
syntheticDatabase.password = ["synthetic", "test", "password"].join("-");
const database = syntheticDatabase.toString();

describe("Postgres transport", () => {
  it.each([undefined, "require", "verify-ca", "verify-full"])("requires verified TLS without a URL mode (%s)", (mode) => {
    const options = postgresPoolOptions(database, { ...production, PGSSLMODE: mode });
    expect(options).toMatchObject({ host: "db.example.invalid", port: 5432, database: "synthetic", ssl: { rejectUnauthorized: true } });
    expect(options.connectionString).toBeUndefined();
    // Check the driver's final interpretation as well as the helper's output.
    const client = new Client(options) as Client & { connectionParameters: { ssl: unknown; host: string } };
    expect(client.connectionParameters.ssl).toMatchObject({ rejectUnauthorized: true, checkServerIdentity: expect.any(Function) });
    expect(client.connectionParameters.host).toBe("db.example.invalid");
  });

  it.each([
    "sslmode=disable", "sslmode=no-verify", "sslmode=prefer", "ssl=false", "ssl=0",
    "uselibpqcompat=true&sslmode=require", "sslmode=disable&sslmode=verify-full",
    "sslmode=verify-full&sslmode=no-verify", "SSLMode=disable", "ssl=%30",
    "connectionString=postgresql%3A%2F%2Fother.invalid%2Fother"
  ])("rejects verification opt-outs before driver parsing: %s", (query) => {
    expect(() => postgresPoolOptions(`${database}?${query}`, production)).toThrow("verified TLS");
  });

  it.each(["disable", "no-verify", "prefer", "false"])("rejects conflicting PGSSLMODE=%s", (mode) => {
    expect(() => postgresPoolOptions(`${database}?sslmode=verify-full`, { ...production, PGSSLMODE: mode })).toThrow("verified TLS");
  });

  it.each([
    "postgresql:///synthetic", "postgresql://%2Ftmp/synthetic", "socket:/tmp?db=synthetic",
    `${database}?host=%2Ftmp`, `${database}?host=%00tmp`
  ])("rejects socket and implicit-host TLS bypasses: %s", (url) => {
    expect(() => postgresPoolOptions(url, production)).toThrow("verified TLS");
  });

  it("preserves CA/client material, credentials and non-TLS parameters without reparsing", () => {
    const directory = mkdtempSync(join(tmpdir(), "ccm-tls-options-"));
    try {
      for (const name of ["ca", "cert", "key"]) writeFileSync(join(directory, name), `synthetic ${name}`);
      const url = new URL(database);
      for (const [name, file] of [["sslrootcert", "ca"], ["sslcert", "cert"], ["sslkey", "key"]]) {
        url.searchParams.set(name, join(directory, file));
      }
      url.searchParams.set("sslmode", "verify-full");
      url.searchParams.set("application_name", "synthetic-migration");
      const options = postgresPoolOptions(url.toString(), production);
      expect(options).toMatchObject({ user: "synthetic", password: syntheticDatabase.password, application_name: "synthetic-migration" });
      expect(options.ssl).toMatchObject({ ca: "synthetic ca", cert: "synthetic cert", key: "synthetic key", rejectUnauthorized: true, checkServerIdentity: expect.any(Function) });
      expect(options.connectionString).toBeUndefined();
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });

  it.each(["192.0.2.15", "db.example.invalid"])("binds certificate identity to the configured host, including %s", (host) => {
    const options = postgresPoolOptions(`postgresql://${host}/synthetic`, production);
    const ssl = options.ssl as ConnectionOptions;
    const localhost = { subjectaltname: "DNS:localhost" } as PeerCertificate;
    expect(ssl.checkServerIdentity!("localhost", localhost)).toBeInstanceOf(Error);
    const matching = { subjectaltname: host === "192.0.2.15" ? `IP Address:${host}` : `DNS:${host}` } as PeerCertificate;
    expect(ssl.checkServerIdentity!("localhost", matching)).toBeUndefined();
    expect(ssl.rejectUnauthorized).toBe(true);
  });

  it("keeps invalid configuration errors free of URL credentials and certificate paths", () => {
    for (const url of [`${database}?sslrootcert=/missing/sensitive-path`, database.replace(":5432", ":bad-port")]) {
      try { postgresPoolOptions(url, production); throw new Error("Expected rejection"); }
      catch (error) {
        expect(String(error)).toBe("Error: Production DATABASE_URL must use TCP with verified TLS and no verification opt-outs.");
        expect((error as Error).cause).toBeUndefined();
      }
    }
  });

  it.each(["development", "test", "staging"])("preserves existing isolated %s transport", (nodeEnv) => {
    expect(postgresPoolOptions(database, { NODE_ENV: nodeEnv })).toEqual({ connectionString: database, ssl: undefined });
    expect(postgresPoolOptions(database, { NODE_ENV: nodeEnv, PGSSLMODE: "require" })).toEqual({ connectionString: database, ssl: { rejectUnauthorized: true } });
  });
});
