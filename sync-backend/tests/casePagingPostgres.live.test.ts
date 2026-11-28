import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runRebaselineSyncFeedAfterRestore } from "../src/admin/rebaselineSyncFeedAfterRestore";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { activeCasesPath, caseId, casePagingContract, pagingCase } from "./helpers/casePaging";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;
const indexes = [
  ["cdl_cases_archived_page_idx", "046_cdl_cases_archived_page_index.sql"],
  ["cdl_cases_active_page_idx", "047_cdl_cases_active_page_index.sql"]
] as const;

describe.skipIf(!databaseUrl)("PostgreSQL case paging", () => {
  const database = "ccm_case_paging_test_" + randomUUID().replace(/-/gu, "");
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

  casePagingContract(() => ({
    app: app!,
    store,
    async advanceEpoch() {
      await expect(runRebaselineSyncFeedAfterRestore(
        ["--confirm-writes-paused"], { DATABASE_URL: testUrl }
      )).resolves.toBe(0);
    }
  }));

  it("continues across shared xids and legacy null xids using descending stable IDs", async () => {
    for (const index of [300, 303, 301, 302]) await store.saveCase(pagingCase(index));
    await pool!.query("UPDATE cdl_cases SET sync_xid = NULL WHERE stable_id = ANY($1::uuid[])", [
      [caseId(301), caseId(302)]
    ]);
    await pool!.query("UPDATE cdl_cases SET sync_xid = pg_current_xact_id() WHERE stable_id = ANY($1::uuid[])", [
      [caseId(300), caseId(303)]
    ]);

    const headers = { "x-dev-user": "synthetic-active-reader", "x-dev-role": "viewer" };
    const expected = [caseId(303), caseId(300),
      ...Array.from({ length: 53 }, (_, index) => caseId(53 - index)), caseId(302), caseId(301)];
    let cursor: string | null = null;
    const seen: string[] = [];
    for (const limit of [1, 54, 1, 1]) {
      const url = `${activeCasesPath}?limit=${limit}${cursor ? "&cursor=" + cursor : ""}`;
      const response = await app!.inject({ method: "GET", url, headers });
      expect(response.statusCode).toBe(200);
      seen.push(...response.json().data.map((row: ReturnType<typeof pagingCase>) => row.sync.stableId));
      cursor = response.json().nextCursor;
    }
    expect(seen).toEqual(expected);
    expect(cursor).toBeNull();
  });

  it.each(indexes)("replays %s without replacing its valid partial index", async (index, migration) => {
    const currentIndex = async () => (await pool!.query(
      `SELECT indexrelid::oid::text AS oid, indisvalid, indisready, indpred IS NOT NULL AS partial
       FROM pg_catalog.pg_index WHERE indexrelid = to_regclass($1)`,
      [`public.${index}`]
    )).rows;
    const before = await currentIndex();
    expect(before).toEqual([{ oid: expect.any(String), indisvalid: true, indisready: true, partial: true }]);
    const sql = await readFile(new URL(`../src/db/migrations/${migration}`, import.meta.url), "utf8");
    await pool!.query(sql);
    await runMigrations(testUrl);
    expect(await currentIndex()).toEqual(before);
  });
});
