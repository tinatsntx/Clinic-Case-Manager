import type { Pool } from "pg";

// Model stored legacy or restored xids without leaving the UPDATE trigger disabled.
export async function setFixtureSyncXid(pool: Pool, stableIds: string[], xid: string | null): Promise<void> {
  const client = await pool.connect();
  const ignoreError = () => {};
  client.on("error", ignoreError);
  let destroy = false;
  try {
    await client.query("BEGIN");
    await client.query("ALTER TABLE cdl_cases DISABLE TRIGGER cdl_cases_stamp_sync_xid");
    await client.query("UPDATE cdl_cases SET sync_xid = $1::xid8 WHERE stable_id = ANY($2::uuid[])", [xid, stableIds]);
    await client.query("ALTER TABLE cdl_cases ENABLE TRIGGER cdl_cases_stamp_sync_xid");
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      destroy = true;
    }
    throw error;
  } finally {
    client.removeListener("error", ignoreError);
    client.release(destroy);
  }
}
