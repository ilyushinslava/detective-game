import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import jiti from 'jiti';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const _load = jiti(__dirname, { interopDefault: true, esmResolve: true });

const {
  createDefaultDetailedStats,
  evaluateAchievements,
  migrateProfileStats,
} = _load('./src/utils/achievementEngine.ts');

const {
  calculateMatchCashReward,
  calculateMmrDelta,
  clampMatchDuration,
  getLocalMatchRank,
  isKnownMode,
  normalizeMode,
  normalizeRole,
  resolveMatchOutcome,
} = _load('./src/utils/matchRewards.ts');

const { sanitizePlayerName, validatePlayerName } = _load('./src/utils/nameFilter.ts');

const LOGIN_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const KNOWN_ROLES = new Set(['DETECTIVE', 'KILLER', 'SPY', 'THIEF']);
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const FORBIDDEN_UPDATE_FIELDS = new Set([
  'mmr',
  'cash',
  'xp',
  'level',
  'rank',
  'matches_played',
  'matchesPlayed',
  'wins_detective',
  'winsDetective',
  'wins_maniac',
  'winsManiac',
  'wins_operative',
  'winsOperative',
  'stats',
  'unlockedAchievements',
  'unlocked_achievements',
  'achievementProgress',
  'achievement_progress',
  'detailedStats',
  'detailed_stats',
]);

function sha256Hex(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

function hashSecret(secret) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(String(secret), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(secret, storedHash) {
  if (!secret || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex || expectedHex.length !== 64) return false;
  const actual = scryptSync(String(secret), salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function normalizeRecoveryKey(key) {
  return String(key || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function generateServerRecoveryKey() {
  const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const maxValidByte = Math.floor(256 / chars.length) * chars.length;
  const nextChar = () => {
    while (true) {
      const byte = randomBytes(1)[0];
      if (byte < maxValidByte) return chars[byte % chars.length];
    }
  };
  const chunk = (len) => Array.from({ length: len }, nextChar).join('');
  return `NOIR-${chunk(4)}-${chunk(4)}-${chunk(4)}-${chunk(4)}`;
}

function generateDefaultCallsign() {
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `Агент #${suffix}`;
}

function sanitizeCallsign(raw, fallback) {
  const cleaned = String(raw || '')
    .replace(/[<>'"&]/g, '')
    .trim()
    .slice(0, 20);
  if (!cleaned) return fallback || generateDefaultCallsign();
  const check = validatePlayerName(cleaned);
  if (!check.isValid) {
    return sanitizePlayerName(cleaned, fallback || generateDefaultCallsign());
  }
  return cleaned;
}

function sanitizeAvatarId(raw) {
  const val = String(raw || 'c1').trim();
  if (/^[a-zA-Z0-9_-]{1,32}$/.test(val)) return val;
  return 'c1';
}

function sanitizePlayerId(raw) {
  const val = String(raw || '').trim();
  if (/^[a-zA-Z0-9_:-]{6,64}$/.test(val)) return val;
  return randomUUID();
}

function safeJsonParse(raw, fallback) {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function buildAuthUser(row) {
  const isAnon = Boolean(row.is_anonymous);
  return {
    id: row.id,
    is_anonymous: isAnon,
    email: row.login ? `${row.login}@noir.local` : undefined,
    user_metadata: {
      ...(row.login ? { login: row.login } : {}),
      agent_name: row.agent_name,
    },
  };
}

export function openProfileStore(dbPath) {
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
      SET password_hash = ?, updated_at = ?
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
    findParticipant: db.prepare(`
      SELECT mp.is_winner, mp.mmr_delta, mp.cash_awarded, m.duration_seconds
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

  function issueSession(profileId, isAnonymous) {
    const now = Date.now();
    stmts.deleteExpiredSessions.run(now);
    const rawToken = `local_tok_${randomBytes(32).toString('base64url')}`;
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = now + SESSION_TTL_MS;
    stmts.insertSession.run(
      tokenHash,
      profileId,
      isAnonymous ? 1 : 0,
      expiresAt,
      new Date(now).toISOString()
    );
    return { token: rawToken, expiresAt };
  }

  function resolveAuthenticatedRow({ sessionToken, playerId, allowAnonymousPlayerId = false }) {
    if (typeof sessionToken === 'string' && sessionToken.startsWith('local_tok_')) {
      const session = stmts.findSession.get(sha256Hex(sessionToken));
      if (session && session.expires_at > Date.now()) {
        const row = stmts.findProfileById.get(session.profile_id);
        if (row) return { row, viaToken: true, session };
      }
    }

    if (allowAnonymousPlayerId && typeof playerId === 'string' && playerId.trim()) {
      const row = stmts.findProfileById.get(playerId.trim());
      if (row) {
        if (!row.is_anonymous) {
          return { row: null, protectedConflict: true };
        }
        return { row, viaToken: false, session: null };
      }
    }

    return { row: null, viaToken: false, session: null };
  }

  function rowToUserProfile(row) {
    const historyRows = stmts.selectHistory.all(row.id);
    const recentMatches = historyRows.map((h) => ({
      id: h.id,
      matchId: h.match_id,
      ...(h.seat_no !== null && h.seat_no !== undefined ? { seatNo: h.seat_no } : {}),
      ...(h.outcome ? { outcome: h.outcome } : {}),
      mode: h.mode,
      winnerRole: h.winner_role,
      role: h.role,
      isWinner: Boolean(h.is_winner),
      mmrDelta: h.mmr_delta,
      durationSeconds: h.duration_seconds,
      createdAt: h.created_at,
    }));

    const drawsCount = historyRows.filter((h) => h.outcome === 'draw').length;
    const totalWins = (row.wins_detective || 0) + (row.wins_maniac || 0) + (row.wins_operative || 0);
    const totalLosses = Math.max(0, (row.matches_played || 0) - totalWins - drawsCount);

    return migrateProfileStats({
      id: row.id,
      nickname: row.agent_name,
      agentName: row.agent_name,
      avatar: row.avatar_id || 'c1',
      avatarId: row.avatar_id || 'c1',
      level: row.level || 1,
      xp: row.xp || 0,
      cash: row.cash ?? 1500,
      chips: 10,
      rank: row.rank || getLocalMatchRank(row.mmr ?? 1000),
      mmr: row.mmr ?? 1000,
      matchesPlayed: row.matches_played || 0,
      winsDetective: (row.wins_detective || 0) + (row.wins_operative || 0),
      winsManiac: row.wins_maniac || 0,
      stats: {
        wins: totalWins,
        losses: totalLosses,
      },
      recentMatches,
      unlockedAchievements: safeJsonParse(row.unlocked_achievements, []),
      achievementProgress: safeJsonParse(row.achievement_progress, {}),
      detailedStats: safeJsonParse(row.detailed_stats, null) || createDefaultDetailedStats(),
    });
  }

  function applyMatchToProfileRow(row, params) {
    const nowIso = params.finishedAt || new Date().toISOString();
    const mode = normalizeMode(params.mode);
    const rawRole = normalizeRole(params.role) || 'DETECTIVE';
    const role = rawRole === 'THIEF' ? 'KILLER' : rawRole;
    const winnerRole = normalizeRole(params.winnerRole) || (params.isWinner ? role : 'DRAW');
    const matchId = String(params.matchId || '').trim();

    const hasSeatNo = params.seatNo !== undefined && params.seatNo !== null && Number.isInteger(Number(params.seatNo));
    const seatNoInt = hasSeatNo ? Number(params.seatNo) : null;

    if (hasSeatNo) {
      const existingSeat = stmts.findParticipantBySeat.get(matchId, seatNoInt);
      if (existingSeat) {
        if (existingSeat.profile_id !== row.id) {
          return {
            ok: false,
            status: 409,
            code: '23505',
            error: 'Место матча уже использовано другим профилем',
          };
        }
        return {
          ok: true,
          idempotent: true,
          matchId,
          isWinner: Boolean(existingSeat.is_winner),
          mmrDelta: 0,
          cashAwarded: 0,
          newMmr: row.mmr,
          newCash: row.cash,
          durationSeconds: existingSeat.duration_seconds,
          newlyUnlocked: [],
          profile: rowToUserProfile(row),
        };
      }
    }

    const existing = stmts.findParticipant.get(matchId, row.id);
    if (existing) {
      return {
        ok: true,
        idempotent: true,
        matchId,
        isWinner: Boolean(existing.is_winner),
        mmrDelta: 0,
        cashAwarded: 0,
        newMmr: row.mmr,
        newCash: row.cash,
        durationSeconds: existing.duration_seconds,
        newlyUnlocked: [],
        profile: rowToUserProfile(row),
      };
    }

    const durationSeconds =
      params.resultSource === 'server'
        ? Math.max(0, Math.round(Number(params.durationSeconds) || 0))
        : clampMatchDuration(mode, params.durationSeconds);

    const isDraw = params.outcome === 'draw' || winnerRole === 'DRAW';
    const isServerVerified = params.resultSource === 'server';
    const isNonCompetitive = params.competitive === false || !isServerVerified;
    const isWinner = isDraw
      ? false
      : params.outcome === 'win'
        ? true
        : params.outcome === 'loss'
          ? false
          : resolveMatchOutcome({
              mode,
              role,
              winnerRole,
              fallbackIsWinner: params.isWinner,
            });

    const resolvedOutcome = isDraw ? 'draw' : isWinner ? 'win' : 'loss';
    const mmrDelta = isDraw || isNonCompetitive ? 0 : calculateMmrDelta(isWinner);
    const potTxId = hasSeatNo ? `pot_${matchId}_${seatNoInt}` : `pot_${matchId}`;
    const rawPotBonus =
      !isNonCompetitive && isWinner
        ? Math.max(0, Math.min(10_000, Math.round(Number(params.matchPot) || 0)))
        : 0;
    const potBonus = rawPotBonus > 0 && !stmts.findLedgerTx.get(potTxId) ? rawPotBonus : 0;
    const baseCashReward = isDraw || isNonCompetitive ? 0 : calculateMatchCashReward(isWinner);
    const xpAwarded = isNonCompetitive ? 0 : isDraw ? 15 : isWinner ? 50 : 15;

    const currentProfile = rowToUserProfile(row);
    const newMmr = Math.max(100, currentProfile.mmr + mmrDelta);
    const newXp = currentProfile.xp + xpAwarded;
    const newLevel = Math.floor(newXp / 100) + 1;
    const newRank = getLocalMatchRank(newMmr);
    const winsDetInc = !isNonCompetitive && isWinner && (role === 'DETECTIVE' || role === 'SPY') ? 1 : 0;
    const winsManInc = !isNonCompetitive && isWinner && role === 'KILLER' ? 1 : 0;

    const preEvalProfile = {
      ...currentProfile,
      cash: Math.max(0, currentProfile.cash + baseCashReward + potBonus),
      xp: newXp,
      level: newLevel,
      rank: newRank,
      mmr: newMmr,
      matchesPlayed: currentProfile.matchesPlayed + 1,
      winsDetective: (row.wins_detective || 0) + winsDetInc,
      winsManiac: (row.wins_maniac || 0) + winsManInc,
    };

    let evaluatedProfile = preEvalProfile;
    let newlyUnlocked = [];
    if (!isDraw && !isNonCompetitive) {
      const evalRes = evaluateAchievements(preEvalProfile, {
        mode,
        role,
        isWin: isWinner,
        durationSeconds,
        isOnline: Boolean(params.isOnline),
        isTvParty: Boolean(params.isTvParty),
        isFlawless: Boolean(params.isFlawless),
        shiftsCount: Number(params.shiftsCount) || 0,
      });
      evaluatedProfile = evalRes.updatedProfile;
      newlyUnlocked = evalRes.newlyUnlocked;
    }

    const totalCashAwarded = evaluatedProfile.cash - currentProfile.cash;

    stmts.insertMatch.run(
      matchId,
      mode,
      winnerRole,
      durationSeconds,
      params.resultSource || 'local_api',
      params.finishReason || 'GAME_COMPLETED',
      nowIso,
      nowIso
    );

    const participantInserted = stmts.insertParticipant.run(
      randomUUID(),
      matchId,
      row.id,
      params.seatNo ?? null,
      resolvedOutcome,
      role,
      isWinner ? 1 : 0,
      mmrDelta,
      totalCashAwarded,
      xpAwarded,
      nowIso
    ).changes;

    if (participantInserted === 0) {
      const fresh = stmts.findProfileById.get(row.id);
      return {
        ok: true,
        idempotent: true,
        matchId,
        isWinner,
        mmrDelta: 0,
        cashAwarded: 0,
        newMmr: fresh.mmr,
        newCash: fresh.cash,
        durationSeconds,
        newlyUnlocked: [],
        profile: rowToUserProfile(fresh),
      };
    }

    if (potBonus > 0) {
      stmts.insertLedgerTx.run(potTxId, row.id, 'AWARD_POT', potBonus, nowIso);
    }

    stmts.updateStatsAfterMatch.run(
      evaluatedProfile.matchesPlayed,
      evaluatedProfile.winsDetective,
      evaluatedProfile.winsManiac,
      row.wins_operative || 0,
      evaluatedProfile.mmr,
      evaluatedProfile.cash,
      evaluatedProfile.xp,
      evaluatedProfile.level,
      evaluatedProfile.rank,
      JSON.stringify(evaluatedProfile.unlockedAchievements || []),
      JSON.stringify(evaluatedProfile.achievementProgress || {}),
      JSON.stringify(evaluatedProfile.detailedStats || createDefaultDetailedStats()),
      nowIso,
      row.id
    );

    const updatedRow = stmts.findProfileById.get(row.id);
    return {
      ok: true,
      idempotent: false,
      matchId,
      isWinner,
      mmrDelta,
      cashAwarded: totalCashAwarded,
      newMmr: updatedRow.mmr,
      newCash: updatedRow.cash,
      durationSeconds,
      newlyUnlocked,
      profile: rowToUserProfile(updatedRow),
    };
  }

  return {
    initOrLoadProfile({ playerId, agentName, avatarId, sessionToken } = {}) {
      return transaction(() => {
        const resolved = resolveAuthenticatedRow({
          sessionToken,
          playerId,
          allowAnonymousPlayerId: false,
        });

        if (resolved.row) {
          return {
            ok: true,
            status: 200,
            profile: rowToUserProfile(resolved.row),
            user: buildAuthUser(resolved.row),
            isAnonymous: Boolean(resolved.row.is_anonymous),
            sessionToken,
          };
        }

        // Токен выдаётся только при первичном создании нового профиля на сервере.
        // Если переданный playerId уже занят существующим профилем — выдаём новый гостевой ID.
        const candidateId = sanitizePlayerId(playerId);
        const existingById = stmts.findProfileById.get(candidateId);
        const targetId = existingById ? randomUUID() : candidateId;
        const nowIso = new Date().toISOString();
        const callsign = sanitizeCallsign(agentName, generateDefaultCallsign());
        const avatar = sanitizeAvatarId(avatarId);

        stmts.insertProfile.run(
          targetId,
          null,
          null,
          null,
          1,
          callsign,
          avatar,
          JSON.stringify(createDefaultDetailedStats()),
          nowIso,
          nowIso
        );

        const created = stmts.findProfileById.get(targetId);
        const session = issueSession(targetId, true);
        return {
          ok: true,
          status: 201,
          profile: rowToUserProfile(created),
          user: buildAuthUser(created),
          isAnonymous: true,
          sessionToken: session.token,
        };
      });
    },

    getProfile({ playerId, sessionToken } = {}) {
      const resolved = resolveAuthenticatedRow({
        sessionToken,
        playerId,
        allowAnonymousPlayerId: false,
      });
      if (resolved.protectedConflict || !resolved.row) {
        return { ok: false, status: 401, error: 'Требуется авторизация для доступа к досье' };
      }
      return {
        ok: true,
        status: 200,
        profile: rowToUserProfile(resolved.row),
        user: buildAuthUser(resolved.row),
        isAnonymous: Boolean(resolved.row.is_anonymous),
      };
    },

    updateProfile({ playerId, sessionToken, updates } = {}) {
      if (!updates || typeof updates !== 'object') {
        return { ok: false, status: 400, error: 'Некорректные данные обновления профиля' };
      }

      const attemptedForbidden = Object.keys(updates).some((k) => FORBIDDEN_UPDATE_FIELDS.has(k));
      if (attemptedForbidden) {
        return {
          ok: false,
          status: 403,
          code: '42501',
          error: 'Прямое изменение характеристик профиля запрещено (permission denied)',
        };
      }

      return transaction(() => {
        const resolved = resolveAuthenticatedRow({
          sessionToken,
          playerId,
          allowAnonymousPlayerId: false,
        });
        if (resolved.protectedConflict || !resolved.row) {
          return { ok: false, status: 401, error: 'Профиль не авторизован' };
        }

        const rawName = updates.agentName ?? updates.agent_name ?? updates.nickname;
        const nextName =
          rawName !== undefined
            ? sanitizeCallsign(rawName, resolved.row.agent_name)
            : resolved.row.agent_name;
        const rawAvatar = updates.avatarId ?? updates.avatar_id ?? updates.avatar;
        const nextAvatar =
          rawAvatar !== undefined ? sanitizeAvatarId(rawAvatar) : resolved.row.avatar_id;

        const nowIso = new Date().toISOString();
        stmts.updatePublicFields.run(nextName, nextAvatar, nowIso, resolved.row.id);
        const updated = stmts.findProfileById.get(resolved.row.id);

        return {
          ok: true,
          status: 200,
          profile: rowToUserProfile(updated),
          user: buildAuthUser(updated),
        };
      });
    },

    registerAccount({ playerId, sessionToken, login, password, agentName } = {}) {
      const trimmedLogin = String(login || '').trim();
      if (!trimmedLogin || !LOGIN_REGEX.test(trimmedLogin)) {
        return {
          ok: false,
          status: 400,
          error: 'Логин может содержать только латинские буквы, цифры и знак подчеркивания (от 3 до 20 символов)',
        };
      }
      if (typeof password !== 'string' || password.length < 6) {
        return { ok: false, status: 400, error: 'Пароль должен содержать не менее 6 символов' };
      }

      return transaction(() => {
        const normalizedLogin = trimmedLogin.toLowerCase();
        const existingByLogin = stmts.findProfileByLogin.get(normalizedLogin);

        const resolved = resolveAuthenticatedRow({
          sessionToken,
          playerId,
          allowAnonymousPlayerId: false,
        });

        if (existingByLogin && (!resolved.row || existingByLogin.id !== resolved.row.id)) {
          return { ok: false, status: 409, error: 'Этот логин уже занят другим агентом' };
        }

        const recoveryKey = generateServerRecoveryKey();
        const passwordHash = hashSecret(password);
        const recoveryKeyHash = hashSecret(normalizeRecoveryKey(recoveryKey));
        const nowIso = new Date().toISOString();

        let targetId;
        if (resolved.row && resolved.row.is_anonymous) {
          targetId = resolved.row.id;
          const nextName = agentName
            ? sanitizeCallsign(agentName, resolved.row.agent_name)
            : resolved.row.agent_name;
          stmts.upgradeProfileAccount.run(
            normalizedLogin,
            passwordHash,
            recoveryKeyHash,
            nextName,
            nowIso,
            targetId
          );
          stmts.upgradeProfileSessions.run(targetId);
        } else {
          targetId = randomUUID();
          const callsign = sanitizeCallsign(agentName || trimmedLogin, generateDefaultCallsign());
          stmts.insertProfile.run(
            targetId,
            normalizedLogin,
            passwordHash,
            recoveryKeyHash,
            0,
            callsign,
            'c1',
            JSON.stringify(createDefaultDetailedStats()),
            nowIso,
            nowIso
          );
        }

        const updatedRow = stmts.findProfileById.get(targetId);
        const session = issueSession(targetId, false);
        return {
          ok: true,
          status: 200,
          recoveryKey,
          sessionToken: session.token,
          isAnonymous: false,
          user: buildAuthUser(updatedRow),
          profile: rowToUserProfile(updatedRow),
        };
      });
    },

    loginAccount({ login, password } = {}) {
      const trimmedLogin = String(login || '').trim().toLowerCase();
      if (!trimmedLogin || typeof password !== 'string') {
        return { ok: false, status: 400, error: 'Введите логин и пароль' };
      }

      return transaction(() => {
        const row = stmts.findProfileByLogin.get(trimmedLogin);
        if (!row || row.is_anonymous || !verifySecret(password, row.password_hash)) {
          return { ok: false, status: 401, error: 'Неверный логин или пароль' };
        }

        const session = issueSession(row.id, false);
        return {
          ok: true,
          status: 200,
          sessionToken: session.token,
          isAnonymous: false,
          user: buildAuthUser(row),
          profile: rowToUserProfile(row),
        };
      });
    },

    recoverAccount({ identifier, recoveryKey, newPassword } = {}) {
      const cleanId = String(identifier || '').trim();
      const cleanKey = normalizeRecoveryKey(recoveryKey);
      if (!cleanId || !cleanKey) {
        return { ok: false, status: 400, error: 'Укажите логин (или позывной / ID) и резервный ключ доступа' };
      }
      if (newPassword !== undefined && newPassword !== '' && String(newPassword).length < 6) {
        return { ok: false, status: 400, error: 'Новый пароль должен содержать не менее 6 символов' };
      }

      return transaction(() => {
        const row = stmts.findProfileByIdentifier.get(cleanId, cleanId, cleanId);
        if (!row || row.is_anonymous || !verifySecret(cleanKey, row.recovery_key_hash)) {
          return { ok: false, status: 401, error: 'Неверный идентификатор агента или резервный ключ доступа' };
        }

        if (typeof newPassword === 'string' && newPassword.length >= 6) {
          stmts.updatePasswordHash.run(hashSecret(newPassword), new Date().toISOString(), row.id);
        }

        // Инвалидируем все предыдущие сессии аккаунта при восстановлении доступа
        stmts.deleteSessionsByProfile.run(row.id);

        const refreshed = stmts.findProfileById.get(row.id);
        const session = issueSession(refreshed.id, false);
        return {
          ok: true,
          status: 200,
          sessionToken: session.token,
          isAnonymous: false,
          user: buildAuthUser(refreshed),
          profile: rowToUserProfile(refreshed),
        };
      });
    },

    logoutAccount({ sessionToken } = {}) {
      if (typeof sessionToken === 'string' && sessionToken.startsWith('local_tok_')) {
        stmts.deleteSessionByHash.run(sha256Hex(sessionToken));
      }
      return { ok: true, status: 200 };
    },

    deleteAccount({ sessionToken, playerId } = {}) {
      return transaction(() => {
        const resolved = resolveAuthenticatedRow({
          sessionToken,
          playerId,
          allowAnonymousPlayerId: false,
        });
        if (resolved.protectedConflict || !resolved.row) {
          return { ok: false, status: 401, error: 'Недостаточно прав для удаления профиля' };
        }
        stmts.deleteProfile.run(resolved.row.id);
        return { ok: true, status: 200 };
      });
    },

    applyEconomyAction({ sessionToken, playerId, action, amount, txId, verifiedServerReceipt = false } = {}) {
      const cleanTxId = String(txId || '').trim();
      if (!cleanTxId || cleanTxId.length > 128) {
        return { ok: false, status: 400, error: 'txId обязателен для идемпотентности транзакции' };
      }

      return transaction(() => {
        const resolved = resolveAuthenticatedRow({
          sessionToken,
          playerId,
          allowAnonymousPlayerId: false,
        });
        if (resolved.protectedConflict || !resolved.row) {
          return { ok: false, status: 401, error: 'Профиль не авторизован' };
        }

        const row = resolved.row;
        const existingTx = stmts.findLedgerTx.get(cleanTxId);
        if (existingTx) {
          return {
            ok: true,
            status: 200,
            idempotent: true,
            profile: rowToUserProfile(row),
          };
        }

        const nowIso = new Date().toISOString();
        let nextCash = row.cash;
        let nextTutorialClaimed = row.tutorial_reward_claimed;
        let ledgerDelta = 0;

        if (action === 'TUTORIAL_REWARD') {
          if (row.tutorial_reward_claimed) {
            return {
              ok: true,
              status: 200,
              idempotent: true,
              profile: rowToUserProfile(row),
            };
          }
          ledgerDelta = 500;
          nextCash = row.cash + ledgerDelta;
          nextTutorialClaimed = 1;
        } else if (action === 'RESERVE_BET') {
          const bet = Math.round(Number(amount) || 0);
          if (bet <= 0 || bet > 10_000) {
            return { ok: false, status: 400, error: 'Некорректная сумма ставки' };
          }
          if (row.cash < bet) {
            return { ok: false, status: 409, error: 'Недостаточно монет для ставки' };
          }
          ledgerDelta = -bet;
          nextCash = row.cash - bet;
        } else if (action === 'AWARD_POT') {
          return {
            ok: false,
            status: 403,
            error: 'Выплата банка выполняется только атомарно при фиксации результата матча',
          };
        } else if (action === 'REFUND_BET') {
          if (!verifiedServerReceipt) {
            return {
              ok: false,
              status: 403,
              error: 'Начисление без подтверждённой серверной квитанции запрещено',
            };
          }
          const val = Math.round(Number(amount) || 0);
          if (val <= 0 || val > 10_000) {
            return { ok: false, status: 400, error: 'Некорректная сумма начисления' };
          }
          ledgerDelta = val;
          nextCash = row.cash + val;
        } else {
          return { ok: false, status: 400, error: 'Неизвестный тип операции' };
        }

        stmts.insertLedgerTx.run(cleanTxId, row.id, action, ledgerDelta, nowIso);
        stmts.updateCashAndTutorial.run(nextCash, nextTutorialClaimed, nowIso, row.id);
        const updated = stmts.findProfileById.get(row.id);

        return {
          ok: true,
          status: 200,
          idempotent: false,
          profile: rowToUserProfile(updated),
        };
      });
    },

    recordMatchResult(params = {}) {
      const matchId = String(params.matchId || '').trim();
      if (!matchId) {
        return {
          ok: false,
          status: 400,
          code: '22023',
          error: 'Античит: matchId обязателен для фиксации результата матча',
        };
      }

      if (!isKnownMode(params.mode)) {
        return {
          ok: false,
          status: 400,
          code: '22023',
          error: `Античит: неизвестный режим матча (${params.mode})`,
        };
      }

      const rawRole = normalizeRole(params.role);
      if (!KNOWN_ROLES.has(rawRole)) {
        return {
          ok: false,
          status: 400,
          code: '22023',
          error: `Античит: неизвестная роль игрока (${params.role})`,
        };
      }

      if (
        params.resultSource !== 'server' &&
        (params.durationSeconds === undefined ||
          params.durationSeconds === null ||
          Number(params.durationSeconds) <= 10)
      ) {
        return {
          ok: false,
          status: 400,
          code: 'P0001',
          error: 'Античит: подозрительная длительность матча. Матч не может завершиться быстрее 11 секунд.',
        };
      }

      return transaction(() => {
        let targetRow = null;
        if (params.internalServerCall === true && params.resultSource === 'server' && params.playerId) {
          targetRow = stmts.findProfileById.get(String(params.playerId).trim());
        } else {
          const resolved = resolveAuthenticatedRow({
            sessionToken: params.sessionToken,
            playerId: params.playerId,
            allowAnonymousPlayerId: false,
          });
          if (resolved.protectedConflict || !resolved.row) {
            return { ok: false, status: 401, error: 'Требуется токен сессии для записи результата матча' };
          }
          targetRow = resolved.row;
        }

        if (!targetRow) {
          return { ok: false, status: 404, code: 'P0002', error: 'Профиль агента не найден' };
        }

        if (params.requireSeatProfileMatch) {
          if (!params.seatProfileId) {
            return { ok: false, status: 403, error: 'Гостевое место не привязано к профилю' };
          }
          if (params.seatProfileId !== targetRow.id) {
            return { ok: false, status: 403, error: 'Чужое место матча не может быть записано в этот профиль' };
          }
        }

        const applied = applyMatchToProfileRow(targetRow, params);
        return { ...applied, status: applied.status || 200 };
      });
    },

    recordFinalizedServerMatch(matchResult, { isTvParty = false } = {}) {
      if (!matchResult || !Array.isArray(matchResult.seats) || !matchResult.winnerRole) {
        return [];
      }

      return transaction(() => {
        const boundProfileIds = matchResult.seats
          .map((s) => s.profileId)
          .filter(Boolean);
        const uniqueProfiles = new Set(boundProfileIds);
        const isSelfPlay = boundProfileIds.length >= 2 && uniqueProfiles.size === 1;

        const outcomes = [];
        for (const seat of matchResult.seats) {
          if (!seat.profileId || seat.outcome === 'annulled') continue;
          const row = stmts.findProfileById.get(seat.profileId);
          if (!row) continue;

          const applied = applyMatchToProfileRow(row, {
            matchId: matchResult.matchId,
            mode: matchResult.mode,
            role: seat.role,
            winnerRole: matchResult.winnerRole,
            outcome: seat.outcome,
            isWinner: seat.outcome === 'win',
            durationSeconds: matchResult.durationSeconds,
            finishedAt: matchResult.finishedAt,
            finishReason: matchResult.reason,
            seatNo: seat.seatNo,
            matchPot: matchResult.matchPot || 0,
            isOnline: !isTvParty,
            isTvParty: Boolean(isTvParty),
            isFlawless: Boolean(seat.isFlawless),
            resultSource: 'server',
            competitive: !isSelfPlay,
          });
          outcomes.push({ seatNo: seat.seatNo, profileId: seat.profileId, ...applied });
        }
        return outcomes;
      });
    },

    createIdentityVerifier() {
      return async (token) => {
        if (typeof token !== 'string' || !token.startsWith('local_tok_') || token.length > 256) {
          return { status: 'invalid' };
        }
        try {
          const session = stmts.findSession.get(sha256Hex(token));
          if (!session || session.expires_at <= Date.now()) {
            return { status: 'invalid' };
          }
          const row = stmts.findProfileById.get(session.profile_id);
          if (!row) {
            return { status: 'invalid' };
          }
          return {
            status: 'verified',
            profileId: row.id,
            expiresAt: session.expires_at,
          };
        } catch {
          return { status: 'unavailable' };
        }
      };
    },

    close: () => db.close(),
  };
}
