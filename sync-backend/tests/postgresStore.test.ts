import { describe, expect, it } from "vitest";
import { PostgresCaseStore, type QueryablePool } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";

class CapturingPool implements QueryablePool {
  readonly queries: { text: string; values?: unknown[] }[] = [];

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    return { rows: [] };
  }

  async end(): Promise<void> {}
}

describe("PostgresCaseStore compare-and-swap writes", () => {
  it("uses sync_version in the update predicate and reports no row when stale", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    const result = await store.saveCase(syntheticSeedCases[0], { expectedSyncVersion: 1 });

    expect(result).toBeNull();
    expect(pool.queries).toHaveLength(1);
    expect(pool.queries[0].text).toContain("UPDATE cdl_cases SET");
    expect(pool.queries[0].text).toContain("WHERE stable_id = $1 AND sync_version = $39");
    expect(pool.queries[0].values?.[38]).toBe(1);
  });

  it("does not overwrite an existing row on create unless an idempotent seed upsert is explicit", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.saveCase(syntheticSeedCases[0]);
    await store.saveCase(syntheticSeedCases[0], { allowIdempotentUpsert: true });

    expect(pool.queries[0].text).toContain("ON CONFLICT (stable_id) DO NOTHING");
    expect(pool.queries[1].text).toContain("ON CONFLICT (stable_id) DO UPDATE SET");
  });
});
