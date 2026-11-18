import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";

const captured = vi.hoisted(() => ({ options: [] as unknown[] }));
vi.mock("pg", () => ({ Pool: class {
  constructor(options: unknown) { captured.options.push(options); }
  async query() { return { rows: [] }; }
  async end() {}
} }));
afterEach(() => { captured.options.length = 0; vi.unstubAllEnvs(); });

describe("Postgres transport callers", () => {
  it("applies effective production configuration to every app pool even under an ambient test environment", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("PGSSLMODE", "");
    const app = buildApp({ config: testConfig({
      nodeEnv: "production", databaseUrl: "postgresql://db.example.invalid/synthetic",
      caseProofAccountsEnabled: true, caseProofLabDirectoryEnabled: true,
      caseProofExternalExchangeEnabled: true, caseProofSyntheticTrialWorkspaceEnabled: true,
      caseProofSyntheticVisionDemoEnabled: true, improvementSystemEnabled: true,
      improvementHashSecret: "synthetic-only-secret-at-least-32-characters"
    }) });
    expect(captured.options).toHaveLength(7);
    for (const options of captured.options) {
      expect(options).toMatchObject({ host: "db.example.invalid", ssl: { rejectUnauthorized: true } });
      expect(options).not.toHaveProperty("connectionString");
    }
    await app.close();
  });

  it("rejects unsafe app and migration configuration before creating a pool", async () => {
    const databaseUrl = "postgresql://db.example.invalid/synthetic?sslmode=disable";
    expect(() => buildApp({ config: testConfig({ nodeEnv: "production", databaseUrl }) })).toThrow("verified TLS");
    await expect(runMigrations(databaseUrl, { environment: { NODE_ENV: "production" } })).rejects.toThrow("verified TLS");
    expect(captured.options).toHaveLength(0);
  });

  it("applies the environment policy to direct store callers while retaining injected test stores", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PGSSLMODE", "");
    new PostgresCaseStore("postgresql://db.example.invalid/synthetic");
    expect(captured.options[0]).toMatchObject({ ssl: { rejectUnauthorized: true } });
    expect(() => new PostgresCaseStore("postgresql://db.example.invalid/synthetic?ssl=false")).toThrow("verified TLS");
    const injected = { query: async () => ({ rows: [] }), end: async () => {} };
    expect(() => new PostgresCaseStore("unused-injected-test-value", injected)).not.toThrow();
    expect(captured.options).toHaveLength(1);
  });
});
