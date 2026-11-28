import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { auditPagingContract } from "./helpers/auditPaging";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const auditIndex = "audit_events_action_timestamp_id_idx";
const migration = "045_audit_events_action_timestamp_index.sql";

describe.skipIf(!databaseUrl)("PostgreSQL audit paging", () => {
  const database = "ccm_audit_paging_test_" + randomUUID().replace(/-/gu, "");
  let bootstrap: Client | undefined;
  let created = false;
  let pool: Pool | undefined;
  let store: PostgresCaseStore;
  let app: ReturnType<typeof buildApp> | undefined;
  let testUrl: string;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    bootstrap = new Client({ connectionString: url.href, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    await bootstrap.connect();
    await bootstrap.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    created = true;
    url.pathname = `/${database}`;
    testUrl = url.href;
    await runMigrations(testUrl);

    pool = new Pool({ connectionString: testUrl, connectionTimeoutMillis: 5_000, statement_timeout: 15_000 });
    pool.on("error", () => {});
    store = new PostgresCaseStore(testUrl, pool);
    app = buildApp({ config: testConfig(), store });
  }, 60_000);

  afterAll(async () => {
    try {
      if (app) await app.close();
      else await pool?.end();
    } finally {
      try {
        if (created) {
          try {
            await bootstrap!.query(`DROP DATABASE ${database}`);
          } catch (error) {
            if ((error as { code?: string }).code !== "55006") throw error;
            await bootstrap!.query(`DROP DATABASE ${database} WITH (FORCE)`);
          }
        }
      } finally {
        await bootstrap?.end();
      }
    }
  });

  auditPagingContract(() => ({ app: app!, store }));

  it("preserves cursor microseconds even when the two response timestamps serialize identically", async () => {
    const recordId = randomUUID();
    const later = "00000000-0000-4000-8000-000000001001";
    const earlier = "00000000-0000-4000-8000-000000001002";
    for (const [id, timestamp] of [[later, "2026-06-08T10:00:00.123999Z"], [earlier, "2026-06-08T10:00:00.123001Z"]]) {
      await store.addAuditEvent({
        id, recordId, timestamp, actorId: "synthetic-audit-writer", role: "operator",
        action: "update", sourceClient: "synthetic-phone", changedFields: ["status"]
      });
    }
    const headers = { "x-dev-user": "synthetic-audit-reader", "x-dev-role": "admin" };
    const url = `/v1/audit/cdl-cases/${recordId}?limit=1`;
    const first = await app!.inject({ method: "GET", url, headers });
    expect(first.statusCode).toBe(200);
    expect(first.json().data).toMatchObject([{ id: later, timestamp: "2026-06-08T10:00:00.123Z" }]);
    expect(first.json().nextCursor).toEqual(expect.any(String));
    const second = await app!.inject({ method: "GET", url: `${url}&cursor=${first.json().nextCursor}`, headers });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({
      data: [{ id: earlier, timestamp: "2026-06-08T10:00:00.123Z" }],
      nextCursor: null
    });
  });

  it("replays 045 and verifies the index can serve a conflict keyset query", async () => {
    const currentIndex = async () => (await pool!.query(
      `SELECT indexrelid::oid::text AS oid, indisvalid, indisready
       FROM pg_catalog.pg_index WHERE indexrelid = to_regclass($1)`,
      [`public.${auditIndex}`]
    )).rows;
    const before = await currentIndex();
    expect(before).toEqual([{ oid: expect.any(String), indisvalid: true, indisready: true }]);
    const sql = await readFile(new URL(`../src/db/migrations/${migration}`, import.meta.url), "utf8");
    await pool!.query(sql);
    expect(await currentIndex()).toEqual(before);

    const client = await pool!.connect();
    try {
      await client.query("BEGIN");
      // The small fixture can favor a sequential scan. Prove the index access path is available.
      await client.query("SET LOCAL enable_seqscan = off");
      const explainStore = new PostgresCaseStore(testUrl, {
        query: async (text, values) => {
          const result = await client.query(`EXPLAIN (FORMAT JSON) ${text}`, values);
          expect(JSON.stringify(result.rows)).toContain(auditIndex);
          expect(JSON.stringify(result.rows)).toContain("Index Cond");
          return { rows: [] };
        },
        end: async () => {}
      });
      await explainStore.listAuditEventPage(undefined, {
        action: "iphone_sync_conflict", limit: 2, activeCasesOnly: true,
        after: { timestamp: "2026-06-10T09:00:00.000000Z", id: "00000000-0000-4000-8000-000000000001" }
      });
    } finally {
      await client.query("ROLLBACK").finally(() => client.release());
    }
  });
});
