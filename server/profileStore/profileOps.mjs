import { randomUUID } from 'node:crypto';
import { buildAuthUser, generateServerRecoveryKey, hashSecret, MAX_SECRET_LENGTH, normalizeRecoveryKey } from './authHelpers.mjs';

const LOGIN_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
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

export function createProfileOps({
  stmts, matchResults, transaction, rowToUserProfile, issueSession, resolveAuthenticatedRow, sessionOps,
  createDefaultDetailedStats, sanitizePlayerName, validatePlayerName,
}) {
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
          resolved.row.is_anonymous && rawName !== undefined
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

    async registerAccount({ playerId, sessionToken, login, password } = {}) {
      const trimmedLogin = String(login || '').trim();
      if (!trimmedLogin || !LOGIN_REGEX.test(trimmedLogin)) {
        return {
          ok: false,
          status: 400,
          error: 'Позывной может содержать только латинские буквы, цифры и знак подчеркивания (от 3 до 20 символов)',
        };
      }
      const check = validatePlayerName(trimmedLogin);
      if (!check.isValid) return { ok: false, status: 400, error: check.error };
      if (typeof password !== 'string' || password.length < 6) {
        return { ok: false, status: 400, error: 'Пароль должен содержать не менее 6 символов' };
      }
      if (password.length > MAX_SECRET_LENGTH) {
        return { ok: false, status: 400, error: `Пароль не должен превышать ${MAX_SECRET_LENGTH} символов` };
      }

      const recoveryKey = generateServerRecoveryKey();
      const passwordHash = await hashSecret(password);
      const recoveryKeyHash = await hashSecret(normalizeRecoveryKey(recoveryKey));

      return transaction(() => {
        const normalizedLogin = trimmedLogin.toLowerCase();
        const existingByLogin = stmts.findProfileByLogin.get(normalizedLogin);

        const resolved = resolveAuthenticatedRow({
          sessionToken,
          playerId,
          allowAnonymousPlayerId: false,
        });

        if (existingByLogin) {
          return { ok: false, status: 409, error: 'Этот позывной уже занят' };
        }

        if (resolved.row && !resolved.row.is_anonymous) {
          return { ok: false, status: 409, error: 'Сначала выйдите из текущего аккаунта' };
        }
        const nowIso = new Date().toISOString();

        let targetId;
        if (resolved.row && resolved.row.is_anonymous) {
          targetId = resolved.row.id;
          stmts.upgradeProfileAccount.run(
            normalizedLogin,
            passwordHash,
            recoveryKeyHash,
            trimmedLogin,
            nowIso,
            targetId
          );
          stmts.upgradeProfileSessions.run(targetId);
        } else {
          targetId = randomUUID();
          stmts.insertProfile.run(
            targetId,
            normalizedLogin,
            passwordHash,
            recoveryKeyHash,
            0,
            trimmedLogin,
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
    ...sessionOps,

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
        matchResults?.removeProfile(resolved.row.id);
        return { ok: true, status: 200 };
      });
    },
  };
}
