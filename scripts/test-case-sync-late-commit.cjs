// Run on stdin in the isolated synthetic backend (or node - --local-synthetic).
// Fixed local-only databases; no credentials, production URLs, grants or models.
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PostgresCaseStore } = require('./dist/db/postgres');
const { runMigrations } = require('./dist/db/migrate');
const { CDLCaseSyncService } = require('./dist/services/cdlCaseSyncService');
const { syntheticSeedCases } = require('./dist/db/seedData');
const local = process.argv.includes('--local-synthetic');
const host = local ? '127.0.0.1:55439' : 'caseproof-synthetic-staging-postgres:5432';
const bootstrapRole = local ? 'synthetic_bootstrap' : 'caseproof_synthetic_staging';
const bootstrapDb = bootstrapRole;
const db = 'ccm_fence_synthetic';
const role = 'ccm_fence_reader';
const pool = new Pool({connectionString: `postgresql://${bootstrapRole}@${host}/${bootstrapDb}`});
const readerUrl = `postgresql://${role}@${host}/${db}`;
const writerUrl = `postgresql://${bootstrapRole}@${host}/${db}`;
const fixtureIDs = Array.from({length: 9}, (_, i) => `00000000-0000-0000-0000-00000099149${i}`);
const actor = {id: 'synthetic-fence-regression', role: 'viewer'};
function fixture(index) {
  const value = structuredClone(syntheticSeedCases[0]);
  value.record.id = value.sync.stableId = fixtureIDs[index];
  value.record.doctorCaseId = `SYNTHETIC-FENCE-${index}`;
  value.sync.updatedAt = index % 2 ? '2020-01-01T00:00:00.000Z' : '2099-01-01T00:00:00.000Z';
  return value;
}
const clientStore = client => new PostgresCaseStore(readerUrl, {
  query: (sql, values) => client.query(sql, values), end: async () => {}
});
async function run() {
  const identity = (await pool.query('SELECT current_database() AS db, current_user AS role')).rows[0];
  assert.deepEqual(identity, {db: bootstrapDb, role: bootstrapRole});
  // Fresh LOGIN owns its database/tables. The other writer is the disposable
  // bootstrap administrator. No object/role/monitoring grants are executed.
  await pool.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOINHERIT`);
  await pool.query(`CREATE DATABASE ${db} OWNER ${role}`);
  const readerPool = new Pool({connectionString: readerUrl});
  const writerPool = new Pool({connectionString: writerUrl});
  let client;
  try {
    const oldMigrations = fs.mkdtempSync(path.join(os.tmpdir(), 'ccm-fence-migrations-'));
    try {
      for (const file of fs.readdirSync('./dist/db/migrations')) {
        if (Number(file.slice(0, 3)) < 39) fs.copyFileSync(path.join('./dist/db/migrations', file), path.join(oldMigrations, file));
      }
      await runMigrations(readerUrl, {migrationsDir: oldMigrations});
      const insertLegacyShape = `INSERT INTO cdl_cases (
        stable_id, case_date, direction, status, provider_name, patient_identifier,
        case_type, priority, lab_name, created_at, updated_at, update_source
      ) SELECT stable_id, '2026-01-01', 'Outgoing', 'at-CDL', 'Synthetic Provider',
        'SYNTHETIC, S0000', 'Crown', 'routine', 'CDL', '2026-01-01', '2026-01-01', 'synthetic'
        FROM unnest($1::uuid[]) AS fixture(stable_id)`;
      const legacyIds = [fixtureIDs[0], fixtureIDs[8]];
      await readerPool.query(insertLegacyShape, [legacyIds]);
      await runMigrations(readerUrl);
      const migrated = (await readerPool.query(
        'SELECT sync_xid FROM cdl_cases WHERE stable_id = ANY($1::uuid[])', [legacyIds]
      )).rows;
      assert.deepEqual(migrated, [{sync_xid: null}, {sync_xid: null}], 'existing rows remain NULL after upgrade');
      const inserted = (await readerPool.query(insertLegacyShape + ' RETURNING sync_xid', [[fixtureIDs[7]]])).rows[0];
      assert.notEqual(inserted.sync_xid, null, 'legacy-shaped inserts get the sync_xid default');
      console.log('PASS: real038-to039 migration leaves old row NULL; new insert default is separate.');
    } finally { fs.rmSync(oldMigrations, {recursive: true}); }
    const readerIdentity = (await readerPool.query(`SELECT current_user AS role,
      pg_has_role(current_user, 'pg_read_all_stats', 'USAGE') AS monitoring,
      current_setting('server_version_num')::int AS version, pg_is_in_recovery() AS replica`)).rows[0];
    assert.equal(readerIdentity.role, role);
    assert.equal(readerIdentity.monitoring, false);
    assert.equal(readerIdentity.replica, false);
    assert.ok(readerIdentity.version >= 160000 && readerIdentity.version < 170000);
    console.log('PASS: PostgreSQL16 primary; fresh LOGIN with no monitoring membership.');
    const reader = new PostgresCaseStore(readerUrl, readerPool);
    const service = new CDLCaseSyncService(reader, 100, 1000000);
    const pull = sinceCursor => service.pull({clientId: 'synthetic-fence', ...(sinceCursor ? {sinceCursor} : {})}, actor);
    // Legacy migration rows NULL are replayed as xid 0 and tie-break by UUID.
    const legacyPage = await reader.readCaseSyncPage({limit: 1});
    assert.deepEqual(legacyPage.rows.map(row => row.position), [{xid: '0', stableId: fixtureIDs[0]}]);
    const legacyNext = await reader.readCaseSyncPage({after: legacyPage.rows[0].position, limit: 1});
    assert.equal(legacyNext.rows[0].position.stableId, fixtureIDs[8]);
    let cursor = (await pull()).nextCursor;
    client = await writerPool.connect();
    await client.query('BEGIN');
    await clientStore(client).saveCase(fixture(1));
    await reader.saveCase(fixture(2));
    // Retain the original >30s real-writer proof. A settle delay is unnecessary.
    await new Promise(resolve => setTimeout(resolve, 31000));
    const during = await pull(cursor);
    assert.equal(during.cases.length, 0);
    assert.equal(during.nextCursor, cursor);
    const highWater = await service.push({clientId: 'synthetic-fence', changes: []}, actor);
    assert.equal(highWater.nextCursor, cursor, 'push high-water uses the same fence');
    await client.query('COMMIT');
    const after = await pull(cursor);
    assert.deepEqual(after.cases.map(row => row.sync.stableId), [fixtureIDs[1], fixtureIDs[2]]);
    assert.equal((await pull(after.nextCursor)).cases.length, 0);
    cursor = after.nextCursor;
    console.log('PASS: foreign writer held 31s; committed B withheld without errors; commit A delivers A/B once; high-water fenced.');

    // A retained repeatable-read snapshot without an assigned XID need not be
    // in the new snapshot's active XID set. Verify actual PostgreSQL behavior.
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    assert.equal((await client.query('SELECT pg_current_xact_id_if_assigned() AS xid')).rows[0].xid, null);
    await reader.saveCase(fixture(3));
    const noXid = await pull(cursor);
    assert.deepEqual(noXid.cases.map(row => row.sync.stableId), [fixtureIDs[3]]);
    cursor = noXid.nextCursor;
    await client.query('COMMIT');
    console.log('PASS: long READ ONLY repeatable-read snapshot without XID does not hold a fresh pull snapshot.');

    // "Read only" is not a guarantee: even such a transaction can explicitly
    // allocate an XID. It must hold the fence until release, with no errors.
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query('SELECT pg_current_xact_id()');
    await reader.saveCase(fixture(4));
    assert.equal((await pull(cursor)).cases.length, 0);
    await client.query('COMMIT');
    const withXid = await pull(cursor);
    assert.deepEqual(withXid.cases.map(row => row.sync.stableId), [fixtureIDs[4]]);
    cursor = withXid.nextCursor;
    console.log('PASS: READ ONLY transaction with allocated XID holds fence safely until commit.');

    const preparedSupported = Number((await client.query('SHOW max_prepared_transactions')).rows[0].max_prepared_transactions) > 0;
    if (preparedSupported) {
      await client.query('BEGIN');
      await clientStore(client).saveCase(fixture(5));
      await client.query("PREPARE TRANSACTION 'ccm_fence_synthetic_prepared'");
      await reader.saveCase(fixture(6));
      assert.equal((await pull(cursor)).cases.length, 0);
      await client.query("COMMIT PREPARED 'ccm_fence_synthetic_prepared'");
      const prepared = await pull(cursor);
      assert.deepEqual(prepared.cases.map(row => row.sync.stableId), [fixtureIDs[5], fixtureIDs[6]]);
      assert.equal((await pull(prepared.nextCursor)).cases.length, 0);
      cursor = prepared.nextCursor;
      console.log('PASS: prepared writer holds fence without errors; both delivered once after commit prepared.');
    } else console.log('SKIP: prepared transaction proof (max_prepared_transactions=0).');

    // Store update and upsert must stamp new positions despite old client dates.
    const changed = fixture(4);
    changed.sync.syncVersion += 1;
    await reader.saveCase(changed, {expectedSyncVersion: 1});
    const updated = await pull(cursor);
    assert.deepEqual(updated.cases.map(row => row.sync.stableId), [fixtureIDs[4]]);
    await reader.saveCase(changed, {allowIdempotentUpsert: true});
    assert.deepEqual((await pull(updated.nextCursor)).cases.map(row => row.sync.stableId), [fixtureIDs[4]]);
    console.log('PASS: insert, guarded update and upsert advance server XID positions.');
  } finally {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
      await client.query("ROLLBACK PREPARED 'ccm_fence_synthetic_prepared'").catch(() => {});
      client.release();
    }
    await readerPool.end(); await writerPool.end();
    await pool.query(`DROP DATABASE ${db}`);
    await pool.query(`DROP ROLE ${role}`);
  }
}
run().catch(error => {console.error(error); process.exitCode = 1;}).finally(() => pool.end());
