import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

const hash = (key) => createHash('sha256').update(key).digest('hex');
const formats = new Set(['standalone_online', 'standalone_rematch']);
const modes = new Set(['MANIAC_VS_OPERATIVE', 'THIEF_HUNT', 'SECRET_SERVICE', 'LINE_UP']);
const roles = new Set(['DETECTIVE', 'KILLER', 'SPY']);
const reasons = new Set([
  'GAME_COMPLETED', 'TURN_TIMEOUT', 'OPPONENT_ABANDONED', 'ACCUSATION',
  'ACCUSATIONS_EXHAUSTED', 'TIE_BREAK_PENALTIES', 'TIE_BREAK_CANDIDATES', 'TIE_BREAK_DRAW',
]);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const leaseMs = 60_000;

function deliverySeats(result) {
  const { matchId, format, mode, reason, startedAt, finishedAt, durationSeconds, winnerRole, seats } = result;
  const start = Date.parse(startedAt);
  const finish = Date.parse(finishedAt);
  if (!uuid.test(matchId) || !formats.has(format) || !modes.has(mode) || !reasons.has(reason) ||
      !Number.isFinite(start) || !Number.isFinite(finish) || finish < start ||
      new Date(start).toISOString() !== startedAt || new Date(finish).toISOString() !== finishedAt ||
      durationSeconds !== Math.floor((finish - start) / 1000) || durationSeconds > 2147483647 ||
      (seats.length !== 2 && !(mode === 'SECRET_SERVICE' && seats.length >= 3 && seats.length <= 9))) return null;

  const ordered = seats.map((_, index) => seats.find(({ seatNo }) => seatNo === index));
  if (!ordered.every((seat) => seat && roles.has(seat.role))) return null;
  if (winnerRole === 'DRAW') {
    return reason !== 'OPPONENT_ABANDONED' && ordered.every(({ outcome }) => outcome === 'draw')
      ? ordered : null;
  }
  const winner = ordered.find(({ outcome }) => outcome === 'win');
  return reason !== 'TIE_BREAK_DRAW' && roles.has(winnerRole) && winner &&
    ordered.every(s => s === winner || s.outcome === 'loss' ||
      (ordered.length > 2 && reason === 'OPPONENT_ABANDONED' && s.outcome === 'win')) ? ordered : null;
}

export function openMatchResultStore(path) {
  const db = new DatabaseSync(path);
  try {
    return createMatchResultStore(db);
  } catch (error) {
    db.close();
    throw error;
  }
}

function createMatchResultStore(db) {
  let closed = false;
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
  db.exec(`
    PRAGMA busy_timeout = 2000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
  `);
  transaction(() => {
    // Keep old jobs for inspection. They lack trusted start and format metadata.
    if (db.prepare("SELECT 1 FROM pragma_table_info('match_sync_jobs') WHERE name = 'seat_no'").get()) {
      db.exec('ALTER TABLE match_sync_jobs RENAME TO match_sync_jobs_legacy');
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS match_results (
        match_id TEXT PRIMARY KEY,
        result TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS match_seat_owners (
        match_id TEXT NOT NULL REFERENCES match_results(match_id),
        seat_no INTEGER NOT NULL,
        profile_id TEXT NOT NULL,
        PRIMARY KEY (match_id, seat_no)
      );
      CREATE TABLE IF NOT EXISTS pending_profile_writes (
        match_id TEXT PRIMARY KEY REFERENCES match_results(match_id)
      );
      CREATE TABLE IF NOT EXISTS match_sync_jobs (
        match_id TEXT NOT NULL PRIMARY KEY REFERENCES match_results(match_id),
        status TEXT NOT NULL CHECK (status IN (
          'awaiting_profiles', 'pending', 'processing', 'delivered', 'retryable_error', 'permanent_error'
        )),
        payload TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at INTEGER,
        last_attempt_at INTEGER,
        last_error_code TEXT,
        last_error_message TEXT,
        delivered_at INTEGER,
        lease_token TEXT,
        lease_expires_at INTEGER,
        CHECK ((status = 'awaiting_profiles') = (payload IS NULL)),
        CHECK ((status = 'processing') = (lease_token IS NOT NULL AND lease_expires_at IS NOT NULL))
      );
      CREATE INDEX IF NOT EXISTS match_sync_jobs_due ON match_sync_jobs (status, next_attempt_at);
      CREATE INDEX IF NOT EXISTS match_sync_jobs_leases ON match_sync_jobs (status, lease_expires_at);
      CREATE TRIGGER IF NOT EXISTS match_sync_jobs_immutable
      BEFORE UPDATE OF payload, match_id ON match_sync_jobs
      WHEN NEW.match_id IS NOT OLD.match_id OR (OLD.payload IS NOT NULL AND NEW.payload IS NOT OLD.payload)
      BEGIN
        SELECT RAISE(ABORT, 'match delivery payload is immutable');
      END;
      CREATE TRIGGER IF NOT EXISTS match_sync_jobs_no_replace
      BEFORE INSERT ON match_sync_jobs
      WHEN EXISTS (SELECT 1 FROM match_sync_jobs WHERE match_id = NEW.match_id AND payload IS NOT NULL)
      BEGIN
        SELECT RAISE(ABORT, 'match delivery payload is immutable');
      END;
    `);
  });
  const insert = db.prepare('INSERT INTO match_results VALUES (?, ?) ON CONFLICT DO NOTHING');
  const queueProfiles = db.prepare('INSERT INTO pending_profile_writes VALUES (?) ON CONFLICT DO NOTHING');
  const pendingProfiles = db.prepare('SELECT match_id FROM pending_profile_writes');
  const pendingResult = db.prepare(`SELECT result FROM match_results JOIN pending_profile_writes USING (match_id)
    WHERE match_id = ?`);
  const finishProfiles = db.prepare('DELETE FROM pending_profile_writes WHERE match_id = ?');
  const setPaidPot = db.prepare("UPDATE match_results SET result = json_set(result, '$.matchPot', ?) WHERE match_id = ?");
  const enqueue = db.prepare("INSERT INTO match_sync_jobs (match_id, status) VALUES (?, 'awaiting_profiles')");
  const awaiting = db.prepare("SELECT 1 FROM match_sync_jobs WHERE match_id = ? AND status = 'awaiting_profiles'");
  const freeze = db.prepare(`
    UPDATE match_sync_jobs SET status = 'pending', payload = ?, next_attempt_at = ?
    WHERE match_id = ? AND status = 'awaiting_profiles'
  `);
  const acquire = db.prepare(`
    UPDATE match_sync_jobs
    SET status = 'processing', attempts = attempts + 1, last_attempt_at = ?,
        next_attempt_at = NULL, lease_token = ?, lease_expires_at = ?
    WHERE match_id = (
      SELECT match_id FROM match_sync_jobs
      WHERE (status IN ('pending', 'retryable_error') AND next_attempt_at <= ?)
         OR (status = 'processing' AND lease_expires_at <= ?)
      ORDER BY coalesce(next_attempt_at, lease_expires_at), match_id LIMIT 1
    )
    RETURNING match_id, payload, attempts, lease_token, lease_expires_at
  `);
  const complete = db.prepare(`
    UPDATE match_sync_jobs
    SET status = ?, next_attempt_at = ?, last_error_code = ?, last_error_message = ?,
        delivered_at = ?, lease_token = NULL, lease_expires_at = NULL
    WHERE match_id = ? AND status = 'processing' AND lease_token = ? AND lease_expires_at > ?
  `);
  const select = db.prepare('SELECT result FROM match_results WHERE match_id = ?');
  const bind = db.prepare('INSERT INTO match_seat_owners VALUES (?, ?, ?) ON CONFLICT DO NOTHING');
  const selectOwner = db.prepare('SELECT profile_id FROM match_seat_owners WHERE match_id = ? AND seat_no = ?');
  function prepareDelivery(result, seats) {
    const profiles = seats.map(({ seatNo }) => selectOwner.get(result.matchId, seatNo)?.profile_id);
    if (!profiles.every(id => uuid.test(id))) return;
    const [first, second] = profiles;
    const [seat0, seat1] = seats;
    const payload = {
      p_match_id: result.matchId, p_format: result.format, p_mode: result.mode,
      p_finish_reason: result.reason, p_started_at: result.startedAt, p_finished_at: result.finishedAt,
      p_duration_seconds: result.durationSeconds,
    };
    if (seats.length > 2) {
      payload.p_profiles = profiles;
      payload.p_roles = seats.map(s => s.role);
      payload.p_outcomes = seats.map(s => s.outcome);
    } else Object.assign(payload, {
      p_winning_seat: result.winnerRole === 'DRAW' ? null : seat0.outcome === 'win' ? 0 : 1,
      p_profile_0: first, p_role_0: seat0.role, p_outcome_0: seat0.outcome,
      p_profile_1: second, p_role_1: seat1.role, p_outcome_1: seat1.outcome,
    });
    freeze.run(JSON.stringify(payload), Date.now(), result.matchId);
  }
  function recoverSeat(matchId, seatNo, key, includeFormat = false) {
    const row = select.get(matchId);
    if (!row) return null;
    const { seats, startedAt, format, ...result } = JSON.parse(row.result);
    const seat = seats.find((entry) => entry.seatNo === seatNo);
    if (!seat || !timingSafeEqual(Buffer.from(seat.keyHash), Buffer.from(hash(key)))) return null;
    const { keyHash, ...publicSeat } = seat;
    return { ...result, ...(includeFormat && { format }), seatCount: seats.length, seat: publicSeat };
  }
  return {
    removeProfile(profileId) {
      transaction(() => {
        // Frozen jobs contain profile IDs. Drop them before removing the lookup rows.
        db.prepare(`DELETE FROM match_sync_jobs WHERE match_id IN (
          SELECT match_id FROM match_seat_owners WHERE profile_id = ?
        )`).run(profileId);
        db.prepare('DELETE FROM match_seat_owners WHERE profile_id = ?').run(profileId);
      });
    },
    createMatchId: randomUUID,
    createCredentials() {
      const key = randomBytes(32).toString('base64url');
      return { key, keyHash: hash(key) };
    },
    pendingProfileIds: () => pendingProfiles.all().map(row => row.match_id),
    pendingProfileResult(matchId) {
      const row = pendingResult.get(matchId);
      if (!row) return null;
      const result = JSON.parse(row.result);
      for (const seat of result.seats) {
        seat.profileId = selectOwner.get(matchId, seat.seatNo)?.profile_id;
      }
      return result;
    },
    completeProfiles(matchId, paidPot) {
      transaction(() => {
        if (finishProfiles.run(matchId).changes) setPaidPot.run(paidPot, matchId);
      });
    },
    finalize(result, syncProfiles = false) {
      transaction(() => {
        const seats = result.seats.map(({ profileId, ...seat }) => seat);
        const inserted = insert.run(result.matchId, JSON.stringify({ ...result, seats })).changes;
        if (!inserted) return;
        if (syncProfiles) queueProfiles.run(result.matchId);
        for (const seat of result.seats) {
          if (seat.profileId) bind.run(result.matchId, seat.seatNo, seat.profileId);
        }
        const eligible = deliverySeats(result);
        if (eligible) {
          enqueue.run(result.matchId);
          prepareDelivery(result, eligible);
        }
      });
    },
    recover(matchId, seatNo, key, { includeFormat = false } = {}) {
      const result = recoverSeat(matchId, seatNo, key, includeFormat);
      if (!result) return null;
      const owner = selectOwner.get(matchId, seatNo);
      if (owner) result.seat.profileId = owner.profile_id;
      if (pendingResult.get(matchId)) result.profileSync = 'pending';
      return result;
    },
    claim(matchId, seatNo, key, profileId, syncProfiles = false) {
      return transaction(() => {
        if (!recoverSeat(matchId, seatNo, key)) return 'not_found';
        if (bind.run(matchId, seatNo, profileId).changes) {
          if (syncProfiles) queueProfiles.run(matchId);
          if (awaiting.get(matchId)) {
            const result = JSON.parse(select.get(matchId).result);
            prepareDelivery(result, deliverySeats(result));
          }
          return 'bound';
        }
        return selectOwner.get(matchId, seatNo).profile_id === profileId ? 'already_bound' : 'conflict';
      });
    },
    acquireDelivery(now = Date.now()) {
      const job = acquire.get(now, randomUUID(), now + leaseMs, now, now);
      if (!job) return null;
      return {
        matchId: job.match_id, payload: JSON.parse(job.payload), attempts: job.attempts,
        leaseToken: job.lease_token, leaseExpiresAt: job.lease_expires_at,
      };
    },
    completeDelivery(matchId, leaseToken, { status, errorCode, nextAttemptAt }, now = Date.now()) {
      const delivered = status === 'delivered';
      const retry = status === 'retryable_error';
      if (!delivered && !retry && status !== 'permanent_error') throw new TypeError('Invalid delivery status');
      if (retry && (!Number.isSafeInteger(nextAttemptAt) || nextAttemptAt < now)) {
        throw new TypeError('Invalid delivery retry time');
      }
      // Codes only, with fixed descriptions. Remote response bodies and credentials stay out of SQLite.
      const code = delivered ? null : /^[A-Z0-9_]{1,32}$/.test(errorCode ?? '') ? errorCode : 'DELIVERY_ERROR';
      const message = delivered ? null : retry ? 'Temporary delivery failure' : 'Permanent delivery failure';
      return complete.run(status, retry ? nextAttemptAt : null, code, message,
        delivered ? now : null, matchId, leaseToken, now).changes === 1;
    },
    checkStorage: () => db.prepare('SELECT 1 FROM match_results LIMIT 1').get(),
    close() {
      if (closed) return;
      db.close();
      closed = true;
    },
  };
}
