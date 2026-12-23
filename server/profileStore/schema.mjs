import { createRequire } from 'node:module';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

export function openDatabase(dbPath) {
  const db = new DatabaseSync(dbPath);

  function transaction(run) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = run();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  try {
    db.exec(`
      PRAGMA busy_timeout = 2000;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
    `);

    transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS local_profiles (
          id TEXT PRIMARY KEY,
          login TEXT UNIQUE,
          password_hash TEXT,
          recovery_key_hash TEXT,
          is_anonymous INTEGER NOT NULL DEFAULT 1,
          agent_name TEXT NOT NULL,
          avatar_id TEXT NOT NULL DEFAULT 'c1',
          mmr INTEGER NOT NULL DEFAULT 1000,
          matches_played INTEGER NOT NULL DEFAULT 0,
          wins_detective INTEGER NOT NULL DEFAULT 0,
          wins_maniac INTEGER NOT NULL DEFAULT 0,
          wins_operative INTEGER NOT NULL DEFAULT 0,
          cash INTEGER NOT NULL DEFAULT 1500,
          xp INTEGER NOT NULL DEFAULT 0,
          level INTEGER NOT NULL DEFAULT 1,
          rank TEXT NOT NULL DEFAULT 'Стажёр',
          unlocked_achievements TEXT NOT NULL DEFAULT '[]',
          achievement_progress TEXT NOT NULL DEFAULT '{}',
          detailed_stats TEXT NOT NULL DEFAULT '{}',
          tutorial_reward_claimed INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_local_profiles_mmr ON local_profiles(mmr DESC);
        CREATE INDEX IF NOT EXISTS idx_local_profiles_login ON local_profiles(login);
        CREATE INDEX IF NOT EXISTS idx_local_profiles_login_lower ON local_profiles(lower(login));
        CREATE INDEX IF NOT EXISTS idx_local_profiles_agent_name ON local_profiles(agent_name);
        CREATE INDEX IF NOT EXISTS idx_local_profiles_agent_lower ON local_profiles(lower(agent_name));

        CREATE TABLE IF NOT EXISTS local_sessions (
          token_hash TEXT PRIMARY KEY,
          profile_id TEXT NOT NULL REFERENCES local_profiles(id) ON DELETE CASCADE,
          is_anonymous INTEGER NOT NULL DEFAULT 1,
          expires_at INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_local_sessions_profile ON local_sessions(profile_id);
        CREATE INDEX IF NOT EXISTS idx_local_sessions_expires ON local_sessions(expires_at);

        CREATE TABLE IF NOT EXISTS local_matches (
          id TEXT PRIMARY KEY,
          mode TEXT NOT NULL,
          winner_role TEXT NOT NULL,
          duration_seconds INTEGER NOT NULL DEFAULT 0,
          result_source TEXT NOT NULL DEFAULT 'local_api',
          finish_reason TEXT,
          finished_at TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_local_matches_created_at ON local_matches(created_at DESC);

        CREATE TABLE IF NOT EXISTS local_match_participants (
          id TEXT PRIMARY KEY,
          match_id TEXT NOT NULL REFERENCES local_matches(id) ON DELETE CASCADE,
          profile_id TEXT NOT NULL REFERENCES local_profiles(id) ON DELETE CASCADE,
          seat_no INTEGER,
          outcome TEXT,
          role TEXT NOT NULL,
          is_winner INTEGER NOT NULL DEFAULT 0,
          mmr_delta INTEGER NOT NULL DEFAULT 0,
          cash_awarded INTEGER NOT NULL DEFAULT 0,
          xp_awarded INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          UNIQUE(match_id, profile_id)
        );

        CREATE TABLE IF NOT EXISTS local_reward_ledger (
          tx_id TEXT PRIMARY KEY,
          profile_id TEXT NOT NULL REFERENCES local_profiles(id) ON DELETE CASCADE,
          kind TEXT NOT NULL,
          amount INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );
      `);

      // Move legacy offline IDs and their participants together, including IDs
      // already beginning with the prefix. Longest first avoids collisions.
      if (db.prepare('PRAGMA user_version').get().user_version === 0) {
        db.exec('PRAGMA defer_foreign_keys = ON');
        const matches = db.prepare("SELECT id FROM local_matches WHERE result_source <> 'server' ORDER BY length(id) DESC").all();
        const moveMatch = db.prepare("UPDATE local_matches SET id = 'offline:' || id WHERE id = ?");
        const moveSeats = db.prepare("UPDATE local_match_participants SET match_id = 'offline:' || match_id WHERE match_id = ?");
        for (const { id } of matches) {
          moveMatch.run(id);
          moveSeats.run(id);
        }
        db.exec('PRAGMA user_version = 1');
      }

      const participantIdxCols = db.prepare("PRAGMA index_info('idx_local_participants_profile')").all();
      if (participantIdxCols.length > 0 && participantIdxCols.length < 3) {
        db.exec('DROP INDEX IF EXISTS idx_local_participants_profile;');
      }
      db.exec(
        'CREATE INDEX IF NOT EXISTS idx_local_participants_profile ON local_match_participants(profile_id, created_at DESC, id DESC);'
      );
      db.exec(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_local_participants_match_seat ON local_match_participants(match_id, seat_no) WHERE seat_no IS NOT NULL;'
      );
    });
  } catch (err) {
    db.close();
    throw err;
  }

  const stmts = {
    findProfileById: db.prepare('SELECT * FROM local_profiles WHERE id = ?'),
    findProfileByLogin: db.prepare('SELECT * FROM local_profiles WHERE lower(login) = lower(?)'),
    findProfileByIdentifier: db.prepare(`
      SELECT * FROM local_profiles
      WHERE lower(login) = lower(?)
         OR id = ?
         OR lower(agent_name) = lower(?)
      ORDER BY is_anonymous ASC, updated_at DESC
      LIMIT 1
    `),
    insertProfile: db.prepare(`
      INSERT INTO local_profiles (
        id, login, password_hash, recovery_key_hash, is_anonymous,
        agent_name, avatar_id, mmr, matches_played, wins_detective, wins_maniac, wins_operative,
        cash, xp, level, rank, unlocked_achievements, achievement_progress, detailed_stats,
        tutorial_reward_claimed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1000, 0, 0, 0, 0, 1500, 0, 1, 'Стажёр', '[]', '{}', ?, 0, ?, ?)
    `),
    updatePublicFields: db.prepare(`
      UPDATE local_profiles
      SET agent_name = ?, avatar_id = ?, updated_at = ?
      WHERE id = ?
    `),
    upgradeProfileAccount: db.prepare(`
      UPDATE local_profiles
      SET login = ?, password_hash = ?, recovery_key_hash = ?, is_anonymous = 0, agent_name = ?, updated_at = ?
      WHERE id = ?
    `),
    updatePasswordHash: db.prepare(`
      UPDATE local_profiles
      SET password_hash = ?, recovery_key_hash = ?, updated_at = ?
      WHERE id = ?
    `),
    updateStatsAfterMatch: db.prepare(`
      UPDATE local_profiles
      SET matches_played = ?, wins_detective = ?, wins_maniac = ?, wins_operative = ?,
          mmr = ?, cash = ?, xp = ?, level = ?, rank = ?,
          unlocked_achievements = ?, achievement_progress = ?, detailed_stats = ?,
          updated_at = ?
      WHERE id = ?
    `),
    updateCashAndTutorial: db.prepare(`
      UPDATE local_profiles
      SET cash = ?, tutorial_reward_claimed = ?, updated_at = ?
      WHERE id = ?
    `),
    deleteProfile: db.prepare('DELETE FROM local_profiles WHERE id = ?'),
    insertSession: db.prepare(`
      INSERT INTO local_sessions (token_hash, profile_id, is_anonymous, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `),
    findSession: db.prepare(`
      SELECT s.token_hash, s.profile_id, s.is_anonymous, s.expires_at
      FROM local_sessions s
      WHERE s.token_hash = ?
    `),
    deleteExpiredSessions: db.prepare('DELETE FROM local_sessions WHERE expires_at <= ?'),
    deleteSessionByHash: db.prepare('DELETE FROM local_sessions WHERE token_hash = ?'),
    deleteSessionsByProfile: db.prepare('DELETE FROM local_sessions WHERE profile_id = ?'),
    upgradeProfileSessions: db.prepare('UPDATE local_sessions SET is_anonymous = 0 WHERE profile_id = ?'),
    selectHistory: db.prepare(`
      SELECT
        mp.id,
        mp.match_id,
        mp.seat_no,
        mp.outcome,
        mp.role,
        mp.is_winner,
        mp.mmr_delta,
        mp.created_at,
        m.mode,
        m.winner_role,
        m.duration_seconds
      FROM local_match_participants mp
      JOIN local_matches m ON m.id = mp.match_id
      WHERE mp.profile_id = ?
      ORDER BY mp.created_at DESC, mp.id DESC
      LIMIT 100
    `),
    findMatchSource: db.prepare('SELECT result_source FROM local_matches WHERE id = ?'),
    findParticipant: db.prepare(`
      SELECT mp.seat_no, mp.is_winner, mp.mmr_delta, mp.cash_awarded, m.duration_seconds
      FROM local_match_participants mp
      JOIN local_matches m ON m.id = mp.match_id
      WHERE mp.match_id = ? AND mp.profile_id = ?
      LIMIT 1
    `),
    findParticipantBySeat: db.prepare(`
      SELECT mp.profile_id, mp.is_winner, mp.mmr_delta, mp.cash_awarded, m.duration_seconds
      FROM local_match_participants mp
      JOIN local_matches m ON m.id = mp.match_id
      WHERE mp.match_id = ? AND mp.seat_no = ?
      LIMIT 1
    `),
    insertMatch: db.prepare(`
      INSERT INTO local_matches (id, mode, winner_role, duration_seconds, result_source, finish_reason, finished_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO NOTHING
    `),
    insertParticipant: db.prepare(`
      INSERT INTO local_match_participants (
        id, match_id, profile_id, seat_no, outcome, role, is_winner, mmr_delta, cash_awarded, xp_awarded, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(match_id, profile_id) DO NOTHING
    `),
    findLedgerTx: db.prepare('SELECT tx_id, profile_id, kind, amount FROM local_reward_ledger WHERE tx_id = ?'),
    insertLedgerTx: db.prepare(`
      INSERT INTO local_reward_ledger (tx_id, profile_id, kind, amount, created_at)
      VALUES (?, ?, ?, ?, ?)
    `),
  };

  return { db, stmts, transaction };
}
