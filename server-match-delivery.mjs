import { setTimeout as sleep } from 'node:timers/promises';

const rpcPath = '/rest/v1/rpc/record_trusted_match_result';
const permanentCodes = new Set(['22023', '23503', '23505', '42501']);
const transientCodes = new Set(['40001', '40P01']);
const maxRetryMs = 5 * 60_000;

function isServiceRoleKey(key) {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return false;
  try {
    return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'service_role';
  } catch {
    return false;
  }
}

export function createMatchResultSender({ url, serviceRoleKey, timeoutMs = 10_000 }) {
  if (!serviceRoleKey) return undefined;
  const project = URL.parse(url);
  if (!project || !isServiceRoleKey(serviceRoleKey) ||
      (project.protocol !== 'https:' && !(project.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(project.hostname))) ||
      project.username || project.password || project.search || project.hash || project.pathname !== '/') {
    throw new Error('Invalid Standalone match delivery configuration');
  }
  const endpoint = new URL(rpcPath, project);
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  return async (job) => {
    // Keep the entire request, including reading the body, inside the lease.
    const remaining = job.leaseExpiresAt - Date.now() - 250;
    if (remaining <= 0) return { status: 'retryable_error', errorCode: 'LEASE_DEADLINE' };
    const deadline = AbortSignal.timeout(Math.min(timeoutMs, remaining));
    try {
      const target = job.payload.p_profiles ? new URL('/rest/v1/rpc/record_trusted_agent_result', project) : endpoint;
      const response = await fetch(target, {
        method: 'POST', headers, body: JSON.stringify(job.payload), signal: deadline, redirect: 'manual',
      });
      if (response.status >= 500 || [408, 425, 429].includes(response.status)) {
        await response.body?.cancel();
        return { status: 'retryable_error', errorCode: `HTTP_${response.status}` };
      }
      const body = await response.text();
      let data;
      try {
        data = JSON.parse(body);
      } catch {
        // The HTTP body completed, but it does not contain a valid RPC response.
      }
      if (response.ok && (data === 'recorded' || data === 'already_recorded')) {
        return { status: 'delivered' };
      }
      if (!response.ok && (transientCodes.has(data?.code) ||
          (data?.code === '23503' && data.message === 'trusted_match_profile_missing'))) {
        return { status: 'retryable_error', errorCode: data.code };
      }
      return {
        status: 'permanent_error',
        errorCode: response.ok ? 'RPC_CONTRACT' :
          permanentCodes.has(data?.code) ? data.code : `HTTP_${response.status}`,
      };
    } catch {
      return { status: 'retryable_error', errorCode: deadline.aborted ? 'RPC_TIMEOUT' : 'RPC_NETWORK' };
    }
  };
}

export function startMatchResultDelivery(store, send, { pollMs = 1000, onStoreError = () => {} } = {}) {
  const idle = new AbortController();
  const run = async () => {
    while (!idle.signal.aborted) {
      try {
        const job = store.acquireDelivery();
        if (job) {
          const outcome = await send(job);
          const now = Date.now();
          if (outcome.status === 'retryable_error') {
            outcome.nextAttemptAt = now + Math.min(maxRetryMs, 1000 * 2 ** (job.attempts - 1));
          }
          store.completeDelivery(job.matchId, job.leaseToken, outcome, now);
          continue;
        }
      } catch {
        onStoreError();
      }
      await sleep(pollMs, undefined, { signal: idle.signal }).catch(() => {});
    }
  };
  const done = run();
  return () => {
    idle.abort();
    return done;
  };
}
