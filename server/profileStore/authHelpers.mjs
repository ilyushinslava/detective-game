import { BRAND } from "../../src/config/brand.ts";
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_SECRET_LENGTH = 128;

function scryptAsync(secret, salt, keylen) {
  return new Promise((resolve, reject) => {
    scrypt(String(secret), salt, keylen, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

function sha256Hex(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export async function hashSecret(secret) {
  const raw = String(secret);
  if (raw.length > MAX_SECRET_LENGTH) {
    throw new Error('SECRET_TOO_LONG');
  }
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(raw, salt, 32)).toString('hex');
  return `${salt}:${derived}`;
}

async function verifySecret(secret, storedHash) {
  if (!secret || typeof secret !== 'string' || secret.length > MAX_SECRET_LENGTH ||
      typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex || expectedHex.length !== 64) return false;
  const actual = await scryptAsync(secret, salt, 32);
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
    async loginAccount({ login, password } = {}) {
      const trimmedLogin = String(login || '').trim().toLowerCase();
      if (!trimmedLogin || typeof password !== 'string') {
        return { ok: false, status: 400, error: 'Введите позывной и пароль' };
      }
      if (password.length > MAX_SECRET_LENGTH) {
        return { ok: false, status: 400, error: `Пароль не должен превышать ${MAX_SECRET_LENGTH} символов` };
      }

      const row = stmts.findProfileByLogin.get(trimmedLogin);
      if (!row || row.is_anonymous || !(await verifySecret(password, row.password_hash))) {
        return { ok: false, status: 401, error: 'Неверный позывной или пароль' };
      }

      return transaction(() => {
        const freshRow = stmts.findProfileById.get(row.id);
        if (!freshRow || freshRow.is_anonymous || freshRow.password_hash !== row.password_hash) {
          return { ok: false, status: 401, error: 'Неверный позывной или пароль' };
        }
        const session = issueSession(freshRow.id, false);
        return {
          ok: true,
          status: 200,
          sessionToken: session.token,
          isAnonymous: false,
          user: buildAuthUser(freshRow),
          profile: rowToUserProfile(freshRow),
        };
      });
    },

    async recoverAccount({ identifier, recoveryKey, newPassword } = {}) {
      const cleanId = String(identifier || '').trim();
      const cleanKey = normalizeRecoveryKey(recoveryKey);
      if (!cleanId || !cleanKey) {
        return { ok: false, status: 400, error: 'Укажите позывной или ID и резервный ключ доступа' };
      }
      if (cleanKey.length > MAX_SECRET_LENGTH) {
        return { ok: false, status: 400, error: 'Некорректный формат резервного ключа доступа' };
      }
      if (newPassword !== undefined && newPassword !== '') {
        if (typeof newPassword !== 'string' || newPassword.length < 6) {
          return { ok: false, status: 400, error: 'Новый пароль должен содержать не менее 6 символов' };
        }
        if (newPassword.length > MAX_SECRET_LENGTH) {
          return { ok: false, status: 400, error: `Новый пароль не должен превышать ${MAX_SECRET_LENGTH} символов` };
        }
      }

      const row = stmts.findProfileByIdentifier.get(cleanId, cleanId);
      if (!row || row.is_anonymous || !(await verifySecret(cleanKey, row.recovery_key_hash))) {
        return { ok: false, status: 401, error: 'Неверный идентификатор агента или резервный ключ доступа' };
      }

      let replacementKey;
      let nextPasswordHash;
      let nextRecoveryKeyHash;
      if (typeof newPassword === 'string' && newPassword.length >= 6) {
        replacementKey = generateServerRecoveryKey();
        nextPasswordHash = await hashSecret(newPassword);
        nextRecoveryKeyHash = await hashSecret(normalizeRecoveryKey(replacementKey));
      }

      return transaction(() => {
        const current = stmts.findProfileById.get(row.id);
        if (!current || current.is_anonymous || current.recovery_key_hash !== row.recovery_key_hash) {
          return { ok: false, status: 401, error: 'Неверный идентификатор агента или резервный ключ доступа' };
        }
        if (nextPasswordHash && nextRecoveryKeyHash) {
          stmts.updatePasswordHash.run(
            nextPasswordHash, nextRecoveryKeyHash,
            new Date().toISOString(), current.id,
          );
        }

        // Инвалидируем все предыдущие сессии аккаунта при восстановлении доступа
        stmts.deleteSessionsByProfile.run(current.id);

        const refreshed = stmts.findProfileById.get(current.id);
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
