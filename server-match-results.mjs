import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

const hash = (key) => createHash('sha256').update(key).digest('hex');

export function openMatchResultStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS match_results (
      match_id TEXT PRIMARY KEY,
      result TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS match_sync_jobs (
      match_id TEXT NOT NULL REFERENCES match_results(match_id),
      seat_no INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'awaiting_profile',
      PRIMARY KEY (match_id, seat_no)
    );
    CREATE TABLE IF NOT EXISTS match_seat_owners (
      match_id TEXT NOT NULL REFERENCES match_results(match_id),
      seat_no INTEGER NOT NULL,
      profile_id TEXT NOT NULL,
      PRIMARY KEY (match_id, seat_no)
    );
  `);
  const insert = db.prepare('INSERT INTO match_results VALUES (?, ?) ON CONFLICT DO NOTHING');
  const enqueue = db.prepare('INSERT INTO match_sync_jobs (match_id, seat_no) VALUES (?, ?)');
  const select = db.prepare('SELECT result FROM match_results WHERE match_id = ?');
  const bind = db.prepare('INSERT INTO match_seat_owners VALUES (?, ?, ?) ON CONFLICT DO NOTHING');
  const selectOwner = db.prepare('SELECT profile_id FROM match_seat_owners WHERE match_id = ? AND seat_no = ?');
  function transaction(run) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = run();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function recoverSeat(matchId, seatNo, key) {
    const row = select.get(matchId);
    if (!row) return null;
    const { seats, ...result } = JSON.parse(row.result);
    const seat = seats.find((entry) => entry.seatNo === seatNo);
    if (!seat || !timingSafeEqual(Buffer.from(seat.keyHash), Buffer.from(hash(key)))) return null;
    const { keyHash, ...publicSeat } = seat;
    return { ...result, seat: publicSeat };
  }
  return {
    createMatchId: randomUUID,
    createCredentials() {
      const key = randomBytes(32).toString('base64url');
      return { key, keyHash: hash(key) };
    },
    finalize(result) {
      transaction(() => {
        const seats = result.seats.map(({ profileId, ...seat }) => seat);
        const inserted = insert.run(result.matchId, JSON.stringify({ ...result, seats })).changes;
        if (!inserted) return;
        for (const seat of result.seats) {
          if (seat.profileId) bind.run(result.matchId, seat.seatNo, seat.profileId);
          if (result.winnerRole !== null) enqueue.run(result.matchId, seat.seatNo);
        }
      });
    },
    recover(matchId, seatNo, key) {
      const result = recoverSeat(matchId, seatNo, key);
      if (!result) return null;
      const owner = selectOwner.get(matchId, seatNo);
      if (owner) result.seat.profileId = owner.profile_id;
      return result;
    },
    claim(matchId, seatNo, key, profileId) {
      return transaction(() => {
        if (!recoverSeat(matchId, seatNo, key)) return 'not_found';
        if (bind.run(matchId, seatNo, profileId).changes) return 'bound';
        return selectOwner.get(matchId, seatNo).profile_id === profileId ? 'already_bound' : 'conflict';
      });
    },
    close: () => db.close(),
  };
}
