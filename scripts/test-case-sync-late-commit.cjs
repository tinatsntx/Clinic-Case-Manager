// Executed on stdin inside the EXISTING isolated synthetic-staging backend.
// No environment credentials, production URL, HTTP, AI, or external service.
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { PostgresCaseStore } = require('./dist/db/postgres');
const { CDLCaseSyncService } = require('./dist/services/cdlCaseSyncService');
const { syntheticSeedCases } = require('./dist/db/seedData');
const connectionString = 'postgresql://caseproof_synthetic_staging@caseproof-synthetic-staging-postgres:5432/caseproof_synthetic_staging';
const pool = new Pool({ connectionString });
const fixtureIDs = ['00000000-0000-0000-0000-000000991491', '00000000-0000-0000-0000-000000991492'];
const actor = { id: 'synthetic-late-commit-regression', role: 'viewer' };
function fixture(index) {
  const value = structuredClone(syntheticSeedCases[0]);
  value.record.id = value.sync.stableId = fixtureIDs[index];
  value.record.doctorCaseId = `SYNTHETIC-LATE-COMMIT-${index}`;
  value.sync.updatedAt = index === 0 ? '2099-01-01T00:00:00.000Z' : '2020-01-01T00:00:00.000Z';
  return value;
}
async function restrictedVisibilityProof() {
  // Temporary NOLOGIN roles and grants exist ONLY in this fixed synthetic DB.
  const reader = await pool.connect();
  const writer = await pool.connect();
  try {
    await pool.query('CREATE ROLE ccm_sync_regression_reader NOLOGIN');
    await pool.query('CREATE ROLE ccm_sync_regression_writer NOLOGIN');
    await pool.query('GRANT SELECT, UPDATE ON cdl_cases TO ccm_sync_regression_writer');
    await reader.query('SET ROLE ccm_sync_regression_reader');
    await writer.query('SET ROLE ccm_sync_regression_writer');
    await writer.query('BEGIN');
    await writer.query('UPDATE cdl_cases SET sync_changed_at = clock_timestamp() WHERE stable_id = $1', [fixtureIDs[0]]);
    const began = (await writer.query('SELECT transaction_timestamp() AS began')).rows[0].began;
    const restricted = new PostgresCaseStore(connectionString, {
      query: (sql, values) => reader.query(sql, values), end: async () => {}
    });
    await assert.rejects(restricted.caseSyncSafeBefore(0), /requires visible database transactions/);
    await pool.query('GRANT pg_read_all_stats TO ccm_sync_regression_reader');
    const cutoff = await restricted.caseSyncSafeBefore(0);
    assert.ok(Date.parse(cutoff) < new Date(began).getTime(), 'visible foreign writer fences restricted reader');
    await writer.query('ROLLBACK');
    await writer.query('BEGIN');
    const readOnlyStart = (await writer.query('SELECT transaction_timestamp() AS began')).rows[0].began;
    await pool.query('SELECT pg_sleep(0.02)');
    assert.ok(Date.parse(await restricted.caseSyncSafeBefore(0)) >= new Date(readOnlyStart).getTime(),
      'read-only client transaction with no XID does not stall pulls');
    console.log('PASS: restricted role refuses invisible writers; synthetic monitoring grant exposes foreign writer; read-only sessions do not hold pulls.');
  } finally {
    try { await writer.query('ROLLBACK'); await writer.query('RESET ROLE'); } finally { writer.release(); }
    try { await reader.query('RESET ROLE'); } finally { reader.release(); }
    await pool.query('DROP OWNED BY ccm_sync_regression_reader, ccm_sync_regression_writer');
    await pool.query('DROP ROLE ccm_sync_regression_reader, ccm_sync_regression_writer');
  }
}
async function run() {
  const identity = (await pool.query('SELECT current_database() AS db, current_user AS role')).rows[0];
  assert.equal(identity.db, 'caseproof_synthetic_staging');
  assert.equal(identity.role, 'caseproof_synthetic_staging');
  const store = new PostgresCaseStore(connectionString, pool);
  const instant = new CDLCaseSyncService(store, 100, 1000000, 0);
  const settled = new CDLCaseSyncService(store, 100, 1000000, 30000);
  const initial = await instant.pull({ clientId: 'synthetic-late-commit' }, actor);
  assert.equal(initial.hasMore, false);
  assert.ok(initial.nextCursor, 'staging seed provides an initial cursor');
  const client = await pool.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    const transactionStore = new PostgresCaseStore(connectionString, {
      query: (sql, values) => client.query(sql, values), end: async () => {}
    });
    await transactionStore.saveCase(fixture(0));
    await pool.query('SELECT pg_sleep(0.02)');
    await store.saveCase(fixture(1));
    // Hold an actual writer open LONGER than the default settle window. Both
    // write positions will be old enough, but the earlier one is uncommitted.
    await new Promise(resolve => setTimeout(resolve, 31000));
    const during = await settled.pull({ clientId: 'synthetic-late-commit', sinceCursor: initial.nextCursor }, actor);
    assert.equal(during.cases.length, 0, 'must not move past the uncommitted older write');
    assert.equal(during.nextCursor, initial.nextCursor);
    await client.query('COMMIT');
    committed = true;
    const after = await settled.pull({ clientId: 'synthetic-late-commit', sinceCursor: during.nextCursor }, actor);
    assert.deepEqual(after.cases.map(row => row.sync.stableId), fixtureIDs);
    assert.equal(after.hasMore, false);
    const again = await settled.pull({ clientId: 'synthetic-late-commit', sinceCursor: after.nextCursor }, actor);
    assert.equal(again.cases.length, 0);
    // The synthetic staging role owns this disposable DB and can disable its
    // own activity tracking. An unobservable writer must fail closed.
    await client.query('SET track_activities = off');
    await client.query('SELECT 1');
    await assert.rejects(store.caseSyncSafeBefore(30000), /requires visible database transactions/);
    await client.query('SET track_activities = on');
    await client.query('SELECT 1');
    await restrictedVisibilityProof();
    console.log('PASS: disabled activity tracking refuses cursor advancement.');
    console.log('PASS: real PostgreSQL writer held over 30s; cursor withheld; both out-of-order commits delivered once despite future/historical client times.');
  } finally {
    try {
      if (!committed) await client.query('ROLLBACK');
      await client.query('SET track_activities = on');
    } finally {
      client.release();
    }
    await pool.query('DELETE FROM cdl_cases WHERE stable_id = ANY($1::uuid[])', [fixtureIDs]);
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
