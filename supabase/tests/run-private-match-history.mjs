// Pass the absolute path to the PGlite ESM entry point as the first argument.
// Each run uses in-memory PostgreSQL with synthetic roles and no network connection.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { checkTrustedMatchResults } from './trusted-match-result.mjs';

const pgliteEntry = process.argv[2];
assert.ok(pgliteEntry, 'Pass the path to @electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(pgliteEntry).href);

const sql = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [fixture, init, feedback, antiCheat, legacy, migration, checks] = await Promise.all([
  sql('./private_match_history_fixture.sql'),
  sql('../migrations/20261117_init_agent_dossier.sql'),
  sql('../migrations/20261120_feedback.sql'),
  sql('../migrations/20261127_record_match_anticheat.sql'),
  sql('./private_match_history_legacy.sql'),
  sql('../migrations/20261203_private_match_history.sql'),
  sql('./private_match_history.sql'),
]);

const rpc = 'public.record_match_result(text,text,integer,text,boolean,integer,uuid)';
const trustedRpc = 'public.record_trusted_match_result(uuid,text,text,text,timestamptz,timestamptz,integer,integer,uuid,text,text,uuid,text,text)';
const oldCall = "SELECT public.record_match_result('MANIAC_VS_OPERATIVE', 'DETECTIVE', 60, 'DETECTIVE')";

async function readLegacyData(db) {
  const { rows } = await db.query(`
    SELECT to_jsonb(p) AS profile,
        to_jsonb(mp) - 'seat_no' - 'outcome' AS participant,
        to_jsonb(m) - 'result_source' - 'finished_at' - 'finish_reason' AS match
    FROM public.profiles p
    JOIN public.match_participants mp ON mp.profile_id = p.id
    JOIN public.matches m ON m.id = mp.match_id
    WHERE p.agent_name = 'Legacy'
  `);
  assert.equal(rows.length, 1);
  return rows;
}

async function withDatabase(run) {
  const db = new PGlite();
  try {
    for (const script of [fixture, init, feedback, antiCheat]) {
      await db.exec(script);
    }
    await run(db);
  } finally {
    await db.close();
  }
}

await withDatabase(async (db) => {
  await db.exec(migration);
  await db.exec(await sql('../migrations/20261204_trusted_match_result.sql'));
  await db.exec(await sql('../migrations/20261208_security_hardening.sql'));
  await db.exec(await sql('../migrations/20261214_profile_stats_invoker.sql'));
  await db.exec(checks);
  await db.exec('CREATE ROLE unprivileged NOLOGIN');
  for (const role of ['anon', 'authenticated', 'service_role', 'unprivileged']) {
    const { rows } = await db.query(`
      SELECT has_function_privilege($1, $2, 'EXECUTE') AS old_execute,
             has_function_privilege($1, $3, 'EXECUTE') AS trusted_execute
    `, [role, rpc, trustedRpc]);
    assert.deepEqual(rows, [{ old_execute: false, trusted_execute: role === 'service_role' }]);
    await db.exec(`SET ROLE ${role}`);
    await assert.rejects(db.exec(oldCall), { code: '42501' });
    await db.exec('RESET ROLE');
  }
  console.log('PASS: full clean migration chain, private history and RPC permissions');
});

await withDatabase(async (db) => {
  await db.exec(legacy);
  const legacyData = await readLegacyData(db);
  await db.exec(`ALTER FUNCTION ${rpc} RENAME TO record_match_result_rollback_fixture`);
  await assert.rejects(db.exec(migration), { code: '42883' });
  await db.exec('ROLLBACK');

  const { rows } = await db.query(`
    SELECT to_regnamespace('match_private') IS NULL AS registry_absent,
        NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND (
                (table_name = 'matches' AND column_name IN ('result_source', 'finished_at', 'finish_reason'))
                OR (table_name = 'match_participants' AND column_name IN ('seat_no', 'outcome'))
            )
        ) AS columns_absent,
        to_regclass('public.uq_match_participant_profile') IS NOT NULL AS legacy_index_restored,
        to_regclass('public.uq_match_participant_legacy_profile') IS NULL
            AND to_regclass('public.uq_match_participant_server_seat') IS NULL AS new_indexes_absent,
        (SELECT count(*) = 2 FROM pg_policies
            WHERE schemaname = 'public'
              AND policyname IN ('Matches viewable by everyone', 'Match participants viewable by everyone')
        ) AS legacy_policies_restored,
        has_table_privilege('anon', 'public.matches', 'SELECT')
            AND has_table_privilege('authenticated', 'public.match_participants', 'INSERT') AS grants_restored
  `);
  assert.deepEqual(rows, [{
    registry_absent: true,
    columns_absent: true,
    legacy_index_restored: true,
    new_indexes_absent: true,
    legacy_policies_restored: true,
    grants_restored: true,
  }]);
  assert.deepEqual(await readLegacyData(db), legacyData);

  await db.exec(`ALTER FUNCTION ${rpc.replace('record_match_result', 'record_match_result_rollback_fixture')}
    RENAME TO record_match_result`);
  console.log('PASS: late migration error rolls back schema, policies, indexes and grants');

  await db.exec(migration);
  assert.deepEqual(await readLegacyData(db), legacyData);
  await db.exec(checks);
  console.log('PASS: migration retry, legacy history and awards preserved');
});

await withDatabase(async (db) => {
  await db.exec(legacy);
  const legacyData = await readLegacyData(db);
  await db.exec(migration);
  await db.exec(await sql('../migrations/20261204_trusted_match_result.sql'));
  await db.exec(await sql('../migrations/20261208_security_hardening.sql'));
  await db.exec(await sql('../migrations/20261214_profile_stats_invoker.sql'));
  await checkTrustedMatchResults(db);
  assert.deepEqual(await readLegacyData(db), [{
    ...legacyData[0], profile: { ...legacyData[0].profile, wins_operative: 0 },
  }]);
  console.log('PASS: legacy match, participation and profile awards preserved');
});
