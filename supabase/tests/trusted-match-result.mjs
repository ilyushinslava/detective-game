import assert from 'node:assert/strict';

const first = '30000000-0000-0000-0000-000000000001';
const second = '30000000-0000-0000-0000-000000000002';
const matchId = (number) => `40000000-0000-0000-0000-${String(number).padStart(12, '0')}`;

export async function checkTrustedMatchResults(db) {
  const query = async (sql, params) => (await db.query(sql, params)).rows;
  const stats = () => query(`
    SELECT matches_played, wins_detective, wins_maniac, mmr, cash, xp
    FROM public.profiles WHERE id IN ($1, $2) ORDER BY id`, [first, second]);
  const seats = (number) => query(`
    SELECT seat_no, profile_id, outcome, is_winner, mmr_delta
    FROM public.match_participants WHERE match_id = $1 ORDER BY seat_no`, [matchId(number)]);
  const submit = async (number, { winner = 0, owner = second, format = 'standalone_online' } = {}) => {
    const [{ status }] = await query(`
      SELECT public.record_trusted_match_result(
        $1, $2, 'MANIAC_VS_OPERATIVE', 'GAME_COMPLETED',
        '2026-12-04T10:00:00Z', '2026-12-04T10:01:00Z', 60, $3,
        $4, 'DETECTIVE', $5, $6, 'KILLER', $7
      ) AS status`, [matchId(number), format, winner, first,
      winner === null ? 'draw' : winner === 0 ? 'win' : 'loss',
      owner, winner === null ? 'draw' : winner === 1 ? 'win' : 'loss']);
    return status;
  };
  await db.query('INSERT INTO auth.users VALUES ($1), ($2)', [first, second]);
  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${first}'`);
  assert.deepEqual(await query(`
    INSERT INTO public.profiles (id, agent_name, mmr, cash, xp, level, rank,
      matches_played, wins_detective, wins_maniac, wins_operative)
    VALUES ($1, 'First', 9999, 9999, 9999, 99, 'Fake', 99, 99, 99, 99)
    RETURNING mmr, cash, xp, level, rank, matches_played, wins_detective, wins_maniac, wins_operative
  `, [first]), [{
    mmr: 1000, cash: 1500, xp: 0, level: 1, rank: 'Новичок',
    matches_played: 0, wins_detective: 0, wins_maniac: 0, wins_operative: 0,
  }]);
  await db.exec('RESET ROLE; RESET request.jwt.claim.sub');
  await db.query("INSERT INTO public.profiles (id, agent_name) VALUES ($1, 'Second')", [second]);
  await db.exec('SET ROLE service_role');

  const attempts = await Promise.all([submit(1), submit(1)]);
  assert.deepEqual(attempts.sort(), ['already_recorded', 'recorded']);
  assert.deepEqual(await query(`
    SELECT mode, result_source, winner_role, duration_seconds, finish_reason
    FROM public.matches WHERE id = $1`, [matchId(1)]), [{
    mode: 'MANIAC_VS_OPERATIVE', result_source: 'server', winner_role: 'DETECTIVE',
    duration_seconds: 60, finish_reason: 'GAME_COMPLETED',
  }]);
  const originalSeats = [
    { seat_no: 0, profile_id: first, outcome: 'win', is_winner: true, mmr_delta: 25 },
    { seat_no: 1, profile_id: second, outcome: 'loss', is_winner: false, mmr_delta: -20 },
  ];
  assert.deepEqual(await seats(1), originalSeats);
  const earned = [
    { matches_played: 1, wins_detective: 1, wins_maniac: 0, mmr: 1025, cash: 1600, xp: 50 },
    { matches_played: 1, wins_detective: 0, wins_maniac: 0, mmr: 980, cash: 1525, xp: 15 },
  ];
  assert.deepEqual(await stats(), earned);
  console.log('PASS: regular match, both seats, winner and loser awards');

  assert.equal(await submit(1), 'already_recorded');
  await assert.rejects(submit(1, { winner: 1 }), { code: '23505', message: 'trusted_match_conflict' });
  await assert.rejects(submit(1, { owner: first }), { code: '23505', message: 'trusted_match_conflict' });
  assert.deepEqual(await stats(), earned);
  assert.deepEqual(await seats(1), originalSeats);
  console.log('PASS: identical replay, winner conflict and owner conflict');

  assert.equal(await submit(2, { winner: null }), 'recorded');
  assert.deepEqual((await seats(2)).map(({ outcome, is_winner, mmr_delta }) => [outcome, is_winner, mmr_delta]),
    [['draw', false, 0], ['draw', false, 0]]);
  const afterDraw = earned.map((profile) => ({ ...profile, matches_played: 2 }));
  assert.deepEqual(await stats(), afterDraw);
  console.log('PASS: draw increments played without awards');

  assert.equal(await submit(3, { owner: first }), 'recorded');
  assert.deepEqual(await seats(3), originalSeats.map((seat) => ({ ...seat, profile_id: first, mmr_delta: 0 })));
  const afterShared = [{ ...afterDraw[0], matches_played: 3 }, afterDraw[1]];
  assert.deepEqual(await stats(), afterShared);
  console.log('PASS: same profile, win and loss, one played, no wins or awards');

  const replays = await Promise.all(Array.from({ length: 5 }, () => submit(4, { format: 'standalone_rematch' })));
  assert.deepEqual(replays.sort(), ['already_recorded', 'already_recorded', 'already_recorded', 'already_recorded', 'recorded']);
  const afterRematch = [
    { matches_played: 4, wins_detective: 2, wins_maniac: 0, mmr: 1050, cash: 1700, xp: 100 },
    { matches_played: 3, wins_detective: 0, wins_maniac: 0, mmr: 960, cash: 1550, xp: 30 },
  ];
  assert.deepEqual(await stats(), afterRematch);
  assert.deepEqual(await seats(4), originalSeats);
  console.log('PASS: five rematch requests serialized by one PGlite connection');

  await db.exec(`
    RESET ROLE;
    CREATE FUNCTION fail_second_trusted_seat() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NEW.seat_no = 1 THEN
            IF NOT EXISTS (SELECT 1 FROM public.match_participants WHERE match_id = NEW.match_id AND seat_no = 0) THEN
                RAISE EXCEPTION 'first seat missing';
            END IF;
            RAISE EXCEPTION 'second seat fixture failure';
        END IF;
        RETURN NEW;
    END;
    $$;
    CREATE TRIGGER fail_second_trusted_seat BEFORE INSERT ON public.match_participants
    FOR EACH ROW EXECUTE FUNCTION fail_second_trusted_seat();
    SET ROLE service_role;
  `);
  await assert.rejects(submit(5), { code: 'P0001', message: 'second seat fixture failure' });
  await db.exec('RESET ROLE');
  assert.deepEqual(await query(`
    SELECT (SELECT count(*)::int FROM public.matches WHERE id = $1) AS matches,
           (SELECT count(*)::int FROM public.match_participants WHERE match_id = $1) AS participants,
           (SELECT count(*)::int FROM match_private.used_match_seats WHERE match_id = $1) AS used,
           (SELECT count(*)::int FROM match_private.trusted_match_receipts WHERE match_id = $1) AS receipts
  `, [matchId(5)]), [{ matches: 0, participants: 0, used: 0, receipts: 0 }]);
  assert.deepEqual(await stats(), afterRematch);
  await db.exec('DROP TRIGGER fail_second_trusted_seat ON public.match_participants; SET ROLE service_role');
  assert.equal(await submit(5, { winner: null }), 'recorded');
  console.log('PASS: second seat failure rolls back first seat, match, registry, receipt and stats');

  for (const role of ['anon', 'authenticated']) {
    await db.exec(`RESET ROLE; SET ROLE ${role}`);
    await assert.rejects(submit(6), { code: '42501' });
    await assert.rejects(db.query(`
      INSERT INTO public.matches (id, mode, winner_role, duration_seconds, result_source, finished_at, finish_reason)
      VALUES ($1, 'MANIAC_VS_OPERATIVE', 'DETECTIVE', 60, 'server', now(), 'GAME_COMPLETED')`,
    [matchId(6)]), { code: '42501' });
    await assert.rejects(db.query(`
      INSERT INTO public.match_participants (match_id, profile_id, role, is_winner, mmr_delta, seat_no, outcome)
      VALUES ($1, $2, 'DETECTIVE', true, 25, 0, 'win')`, [matchId(1), first]), { code: '42501' });
  }
  console.log('PASS: anon and authenticated denied RPC and direct table writes');

  await db.exec('RESET ROLE; SET ROLE service_role');
  for (const format of ['pass_and_play', 'local_duel', 'demo', 'test', 'unconfirmed']) {
    await assert.rejects(submit(6, { format }), { code: '22023', message: 'invalid_trusted_match_result' });
  }
  await assert.rejects(submit(6, { owner: matchId(99) }), { code: '23503', message: 'trusted_match_profile_missing' });
  assert.deepEqual(await seats(6), []);
  await db.exec('RESET ROLE');
  assert.deepEqual(await query('SELECT match_id FROM match_private.trusted_match_receipts WHERE match_id = $1',
    [matchId(6)]), []);
  console.log('PASS: excluded formats and missing profiles leave no new receipt or participation');
  await db.query('DELETE FROM public.profiles WHERE id = $1', [second]);
  assert.deepEqual(await seats(1), [originalSeats[0]]);
  assert.deepEqual(await query('SELECT seat_no FROM match_private.used_match_seats WHERE match_id = $1 ORDER BY seat_no',
    [matchId(1)]), [{ seat_no: 0 }, { seat_no: 1 }]);
  const survivingStats = await stats();
  await db.exec('SET ROLE service_role');
  assert.equal(await submit(1), 'already_recorded');
  await assert.rejects(submit(1, { owner: first }), { code: '23505', message: 'trusted_match_conflict' });
  assert.deepEqual(await stats(), survivingStats);
  assert.deepEqual(await seats(1), [originalSeats[0]]);
  await db.exec('RESET ROLE');
  console.log('PASS: deleted profile cannot release its seat');
}
