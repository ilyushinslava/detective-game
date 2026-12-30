import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { openMatchResultStore } from '../../server-match-results.mjs';
import { createMatchResultSender } from '../../server-match-delivery.mjs';
import { createSupabaseIdentityVerifier } from '../../server-supabase-identity.mjs';
import { resolveServerSupabaseConfig } from '../../server-env.mjs';
import { openProfileStore } from '../../server-profile-store.mjs';
import { sendJson } from './httpHelpers.mjs';

export function resolveDataDir(dir = '.match-data', file = 'results.sqlite') {
  const hasDatabase = root => existsSync(resolve(root, file));
  const legacy = resolve(dir, '.match-data');
  return !hasDatabase(dir) && hasDatabase(legacy) ? legacy : dir;
}

export function openStorage() {
  const supabaseConfig = resolveServerSupabaseConfig(process.env);
  const dir = process.env.MATCH_DATA_DIR || undefined;
  const matchDbPath = resolve(process.env.MATCH_RESULTS_DB_PATH || resolve(resolveDataDir(dir), 'results.sqlite'));
  const profileRoot = process.env.MATCH_RESULTS_DB_PATH && !dir ? dirname(matchDbPath) : dir;
  const profileDbPath = resolve(process.env.PROFILE_DB_PATH || resolve(resolveDataDir(profileRoot, 'dossier.sqlite'), 'dossier.sqlite'));
  const legacyMatchDir = resolve(dir || '.match-data', '.match-data');
  const legacyProfileDir = resolve(profileRoot || '.match-data', '.match-data');
  const legacyDirDetected =
    existsSync(resolve(legacyMatchDir, 'results.sqlite')) ||
    existsSync(resolve(legacyProfileDir, 'dossier.sqlite'));
  mkdirSync(dirname(matchDbPath), { recursive: true });
  mkdirSync(dirname(profileDbPath), { recursive: true });
  const matchResults = openMatchResultStore(matchDbPath);
  let profileStore;
  try {
    profileStore = openProfileStore(profileDbPath, matchResults);
  } catch (error) {
    matchResults.close();
    throw error;
  }
  if (process.env.NODE_ENV !== 'test') {
    const dbDir = dirname(matchDbPath);
    const profileDbDir = dirname(profileDbPath);
    console.log(
      JSON.stringify({
        level: 'info',
        service: 'standalone',
        event: 'STORAGE_READY',
        dbDir,
        ...(profileDbDir !== dbDir ? { profileDbDir } : {}),
        legacyDirDetected,
      })
    );
  }

  let isCloudSupabaseEnabled = false;
  let verifyIdentity;
  if (supabaseConfig.url && supabaseConfig.publicKey) {
    try {
      const cloudVerifier = createSupabaseIdentityVerifier({
        url: supabaseConfig.url,
        publicKey: supabaseConfig.publicKey,
      });
      if (cloudVerifier && createMatchResultSender(supabaseConfig)) {
        verifyIdentity = cloudVerifier;
        isCloudSupabaseEnabled = true;
      }
    } catch {
      console.warn('[Standalone Server] Supabase identity configuration is invalid. Falling back to local SQLite archive.');
    }
  }

  if (!verifyIdentity) {
    verifyIdentity = profileStore.createIdentityVerifier();
  }

  return { supabaseConfig, profileStore, matchResults, isCloudSupabaseEnabled, verifyIdentity };
}

// При TRUST_PROXY=1 (Render и др. reverse-proxy) берём крайний правый IP из X-Forwarded-For для rate-limit.
export function getNodeClientIp(req) {
  if (process.env.TRUST_PROXY === '1') {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      const parts = forwarded.split(',').map((s) => s.trim()).filter(Boolean);
      const rightMost = parts[parts.length - 1];
      if (rightMost) return rightMost;
    }
    const realIp = req.headers?.['x-real-ip'];
    if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  }
  return req.socket?.remoteAddress || 'anonymous';
}

export function createProfileHandler({
  profileStore,
  matchResults,
  resolveStakeSeat,
  readJsonBody,
  SlidingWindowRateLimiter,
}) {
  const profileInitRateLimiter = new SlidingWindowRateLimiter(15, 60_000);
  const profileUpdateRateLimiter = new SlidingWindowRateLimiter(30, 60_000);
  const profileEconomyRateLimiter = new SlidingWindowRateLimiter(30, 60_000);
  const profileDeleteRateLimiter = new SlidingWindowRateLimiter(5, 60_000);
  const authRegisterRateLimiter = new SlidingWindowRateLimiter(5, 60_000);
  const authLoginRateLimiter = new SlidingWindowRateLimiter(10, 60_000);
  const authLogoutRateLimiter = new SlidingWindowRateLimiter(10, 60_000);
  const authRecoverRateLimiter = new SlidingWindowRateLimiter(5, 60_000);
  const allowRequest = (limiter, key) =>
    typeof limiter?.allow === 'function' ? limiter.allow(key) : true;

  return async function handleProfile(req, res, { apiPath, reqUrl, sessionToken, corsHeaders, storageMode }) {
    if (req.method === 'POST' && apiPath === '/api/profile/init') {
      if (!profileInitRateLimiter.allow(getNodeClientIp(req))) {
        sendJson(res, 429, { ok: false, error: 'Слишком много запросов инициализации профиля. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      const result = profileStore.initOrLoadProfile({
        playerId: body.playerId,
        agentName: body.agentName ?? body.nickname,
        avatarId: body.avatarId ?? body.avatar,
        sessionToken,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'GET' && (apiPath === '/api/profile' || apiPath.startsWith('/api/profile/'))) {
      let subPath = '';
      if (apiPath !== '/api/profile') {
        try {
          subPath = decodeURIComponent(apiPath.slice('/api/profile/'.length));
        } catch {
          sendJson(res, 400, { ok: false, error: 'Bad Request' }, corsHeaders);
          return;
        }
      }
      if (subPath && subPath.includes('/')) {
        sendJson(res, 404, { ok: false, error: 'Not Found' }, corsHeaders);
        return;
      }
      const playerId = subPath || reqUrl.searchParams.get('playerId') || undefined;
      const result = profileStore.getProfile({ playerId, sessionToken });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (
      (req.method === 'PATCH' && apiPath === '/api/profile') ||
      (req.method === 'POST' && apiPath === '/api/profile/update')
    ) {
      if (!allowRequest(profileUpdateRateLimiter, getNodeClientIp(req))) {
        sendJson(res, 429, { ok: false, error: 'Слишком много запросов обновления профиля. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      const { playerId, updates, ...rest } = body || {};
      const result = profileStore.updateProfile({
        playerId,
        sessionToken,
        updates: updates && typeof updates === 'object' ? updates : rest,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/register') {
      if (!authRegisterRateLimiter.allow(getNodeClientIp(req))) {
        sendJson(res, 429, { ok: false, error: 'Слишком много попыток регистрации. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      const result = await profileStore.registerAccount({
        playerId: body.playerId,
        sessionToken,
        login: body.login,
        password: body.password,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/login') {
      const clientIp = getNodeClientIp(req);
      if (!authLoginRateLimiter.allow(clientIp)) {
        sendJson(res, 429, { ok: false, error: 'Слишком много попыток входа. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      const result = await profileStore.loginAccount({
        login: body.login,
        password: body.password,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/recover') {
      const clientIp = getNodeClientIp(req);
      if (!authRecoverRateLimiter.allow(clientIp)) {
        sendJson(res, 429, { ok: false, error: 'Слишком много попыток восстановления. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      const result = await profileStore.recoverAccount({
        identifier: body.identifier ?? body.login ?? body.agentName ?? body.playerId,
        recoveryKey: body.recoveryKey,
        newPassword: body.newPassword,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/logout') {
      if (!authLogoutRateLimiter.allow(getNodeClientIp(req))) {
        sendJson(res, 429, { ok: false, error: 'Слишком много запросов на выход. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const result = profileStore.logoutAccount({ sessionToken });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/economy') {
      if (!allowRequest(profileEconomyRateLimiter, getNodeClientIp(req))) {
        sendJson(res, 429, { ok: false, error: 'Слишком много экономических операций. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      let verifiedServerReceipt = false;
      let resolvedAmount = body.amount;
      let resolvedTxId = body.txId;
      const stakeSeat = body.action === 'RESERVE_BET'
        ? resolveStakeSeat?.(body.matchId, body.seatNo, req.headers['x-match-recovery-key'])
        : undefined;

      if (body.action === 'AWARD_POT') {
        sendJson(
          res,
          403,
          { ok: false, error: 'Выплата банка выполняется только атомарно при фиксации результата матча', storageMode },
          corsHeaders
        );
        return;
      }

      if (body.action === 'REFUND_BET') {
        const headerKey = req.headers['x-match-recovery-key'];
        const recoveryKey = typeof headerKey === 'string' ? headerKey.trim() : '';
        if (
          !/^[A-Za-z0-9_-]{43}$/.test(recoveryKey) ||
          !Number.isInteger(body.seatNo) ||
          typeof body.matchId !== 'string'
        ) {
          sendJson(
            res,
            403,
            { ok: false, error: 'Требуется подтверждённая серверная квитанция recoveryKey в заголовке для возврата ставки', storageMode },
            corsHeaders
          );
          return;
        }
        const authCheck = profileStore.getProfile({ sessionToken, playerId: body.playerId });
        if (!authCheck.ok || !authCheck.profile) {
          sendJson(res, authCheck.status || 401, { ok: false, error: authCheck.error || 'Требуется авторизация', storageMode }, corsHeaders);
          return;
        }
        const recovered = matchResults.recover(body.matchId, body.seatNo, recoveryKey);
        if (!recovered) {
          sendJson(
            res,
            403,
            { ok: false, error: 'Серверная квитанция матча не найдена или недействительна', storageMode },
            corsHeaders
          );
          return;
        }
        if (recovered.seat?.profileId && recovered.seat.profileId !== authCheck.profile.id) {
          sendJson(
            res,
            403,
            { ok: false, error: 'Чужое место матча не может быть использовано для возврата ставки', storageMode },
            corsHeaders
          );
          return;
        }
        const isRefundable = recovered.seat?.outcome === 'annulled' || recovered.seat?.outcome === 'draw';
        const maxRefund = profileStore.refundableStake(recovered.matchId, recovered.seat);
        if (!isRefundable || maxRefund <= 0) {
          sendJson(
            res,
            403,
            { ok: false, error: 'Возврат ставки разрешён только для отменённого или ничейного серверного матча', storageMode },
            corsHeaders
          );
          return;
        }
        resolvedAmount = maxRefund;
        resolvedTxId = `refund_${recovered.matchId}_${recovered.seat.seatNo}`;
        verifiedServerReceipt = true;
      }

      const result = profileStore.applyEconomyAction({
        sessionToken,
        playerId: body.playerId,
        action: body.action,
        amount: resolvedAmount,
        txId: resolvedTxId,
        stakeSeat,
        verifiedServerReceipt,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'DELETE' && apiPath === '/api/profile') {
      if (!allowRequest(profileDeleteRateLimiter, getNodeClientIp(req))) {
        sendJson(res, 429, { ok: false, error: 'Слишком много запросов удаления профиля. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      const playerId = body?.playerId || reqUrl.searchParams.get('playerId') || undefined;
      const result = profileStore.deleteAccount({
        sessionToken,
        playerId,
      });
      sendJson(res, result.status || 200, result, corsHeaders);
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Unknown API endpoint' }, corsHeaders);
  };
}
