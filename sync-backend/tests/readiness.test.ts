import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { createPostgresPool } from "../src/db/pool";
import { releaseMigrationsDir } from "./helpers/migrationSubsetDirectory";

vi.mock("../src/db/pool", { spy: true });

const ledger = readdirSync(releaseMigrationsDir).filter((filename) => filename.endsWith(".sql")).sort().map((filename) => ({
  version: Number(filename.slice(0, 3)),
  filename,
  checksum_sha256: createHash("sha256")
    .update(readFileSync(join(releaseMigrationsDir, filename), "utf8").replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n"))
    .digest("hex")
}));

function fixture(rows = ledger) {
  const client = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes("information_schema")) {
        return { rows: [{
          columns_valid: true, constraints_valid: true, mutation_trigger_valid: true, truncate_trigger_valid: true
        }] };
      }
      if (sql.includes("ORDER BY version")) return { rows };
      return { rows: [] };
    }),
    release: vi.fn()
  };
  const pool = { connect: vi.fn(async () => client), end: vi.fn(async () => {}) };
  vi.mocked(createPostgresPool).mockReturnValueOnce(pool as unknown as ReturnType<typeof createPostgresPool>);
  const app = buildApp({
    config: testConfig({ databaseUrl: "postgresql://127.0.0.1/ccm_readiness_test" }),
    store: new MemoryCaseStore()
  });
  return { app, pool, client };
}

afterEach(() => vi.restoreAllMocks());

it("returns 200 and shares one probe for concurrent and recent requests", async () => {
  const { app, pool, client } = fixture();
  try {
    const responses = await Promise.all(Array.from({ length: 4 }, () => app.inject("/ready")));
    for (const response of [...responses, await app.inject("/ready")]) {
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ok: true });
      expect(response.headers["cache-control"]).toBe("no-store");
    }
    expect(pool.connect).toHaveBeenCalledTimes(1);
    expect(client.query).toHaveBeenNthCalledWith(1, "SELECT 1");
    expect(client.query).toHaveBeenNthCalledWith(2, "BEGIN READ ONLY");
    expect(client.release).toHaveBeenCalledWith(false);
  } finally {
    await app.close();
  }
  expect(pool.end).toHaveBeenCalledTimes(1);
});

it("returns bounded 503 on a database failure without changing liveness", async () => {
  const { app, pool } = fixture();
  pool.connect.mockRejectedValueOnce(new Error("LOGSENTINEL-CONNECTION-DETAIL"));
  try {
    const response = await app.inject("/ready");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ ok: false, failureCode: "database_unavailable" });
    expect((await app.inject("/health")).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});

it.each([
  ["a missing release migration", ledger.slice(0, -1)],
  ["an interior ledger gap", ledger.filter((entry) => entry.version !== 2)]
])("returns bounded 503 for %s", async (_description, rows) => {
  const { app } = fixture(rows);
  try {
    const response = await app.inject("/ready");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ ok: false, failureCode: "schema_behind" });
  } finally {
    await app.close();
  }
});

it("returns 503 within the probe deadline while the database query is outstanding", async () => {
  const { app, client, pool } = fixture();
  let releaseProbe!: () => void;
  client.query.mockImplementationOnce(() => new Promise((resolve) => {
    releaseProbe = () => resolve({ rows: [] });
  }));
  try {
    const started = performance.now();
    const response = await app.inject("/ready");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ ok: false, failureCode: "database_unavailable" });
    expect(performance.now() - started).toBeLessThan(3_000);
    expect((await app.inject("/ready")).statusCode).toBe(503);
    expect(pool.connect).toHaveBeenCalledTimes(1);
  } finally {
    releaseProbe?.();
    await app.close();
  }
});

it("reports readiness for the in-memory backend", async () => {
  const app = buildApp({ config: testConfig() });
  try {
    expect((await app.inject("/ready")).json()).toEqual({ ok: true });
  } finally {
    await app.close();
  }
});
