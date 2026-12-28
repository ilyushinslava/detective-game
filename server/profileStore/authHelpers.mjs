import { BRAND } from "../../src/config/brand.ts";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function sha256Hex(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export function hashSecret(secret) {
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

export function normalizeRecoveryKey(key) {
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
  return `${BRAND.recoveryPrefix}${chunk(4)}-${chunk(4)}-${chunk(4)}-${chunk(4)}`;
}

export function buildAuthUser(row) {
  const isAnon = Boolean(row.is_anonymous);
  return {
    id: row.id,
    is_anonymous: isAnon,
    email: row.login ? `${row.login}@${BRAND.accountDomain}` : undefined,
    user_metadata: {
      ...(row.login ? { login: row.login } : {}),
      agent_name: row.agent_name,
    },
  };
}

export function createAuthHelpers({ stmts, transaction, rowToUserProfile }) {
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

  const sessionOps = {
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

        let replacementKey;
        if (typeof newPassword === 'string' && newPassword.length >= 6) {
          replacementKey = generateServerRecoveryKey();
          stmts.updatePasswordHash.run(
            hashSecret(newPassword), hashSecret(normalizeRecoveryKey(replacementKey)),
            new Date().toISOString(), row.id,
          );
        }

        // Инвалидируем все предыдущие сессии аккаунта при восстановлении доступа
        stmts.deleteSessionsByProfile.run(row.id);

        const refreshed = stmts.findProfileById.get(row.id);
        const session = issueSession(refreshed.id, false);
        return {
          ok: true,
          status: 200,
          sessionToken: session.token,
          recoveryKey: replacementKey,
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
  };

  const identityOps = {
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
  };

  return { issueSession, resolveAuthenticatedRow, sessionOps, identityOps };
}
