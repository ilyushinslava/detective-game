import { createClient } from '@supabase/supabase-js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export function createSupabaseIdentityVerifier({ url, publicKey, fetch: fetchAuth = globalThis.fetch, timeoutMs = 1500 }) {
  if (!url || !publicKey) return undefined;
  const project = new URL(url);
  if ((project.protocol !== 'https:' && !(project.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(project.hostname))) ||
      project.username || project.password || project.search || project.hash) {
    throw new Error('Invalid Standalone Supabase Auth URL');
  }
  // Configuration accepts only a publishable key or the legacy anon API key.
  const isLegacyAnonKey = () => {
    try {
      return jwt.test(publicKey) && JSON.parse(Buffer.from(publicKey.split('.')[1], 'base64url')).role === 'anon';
    } catch {
      return false;
    }
  };
  if (!publicKey.startsWith('sb_publishable_') && !isLegacyAnonKey()) {
    throw new Error('Standalone Supabase Auth requires a public API key');
  }
  const projectUrl = project.href.replace(/\/$/, '');
  const issuer = `${projectUrl}/auth/v1`;

  return async (token, signal) => {
    if (typeof token !== 'string' || token.length > 8192 || !jwt.test(token)) return { status: 'invalid' };
    const deadline = AbortSignal.timeout(timeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
    const client = createClient(projectUrl, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetchAuth(input, { ...init, signal: requestSignal, redirect: 'error' }) },
    });
    let onAbort;
    try {
      const { data, error } = await Promise.race([
        client.auth.getClaims(token),
        new Promise((resolve) => {
          onAbort = () => resolve({ error: { name: 'AuthRetryableFetchError' } });
          if (requestSignal.aborted) onAbort();
          else requestSignal.addEventListener('abort', onAbort, { once: true });
        }),
      ]);
      if (requestSignal.aborted || error?.name === 'AuthRetryableFetchError' || error?.status >= 500) {
        return { status: 'unavailable' };
      }
      const claims = data?.claims;
      if (error || !claims || claims.iss !== issuer ||
          !(claims.aud === 'authenticated' || (Array.isArray(claims.aud) && claims.aud.includes('authenticated'))) ||
          claims.role !== 'authenticated' || typeof claims.sub !== 'string' || !uuid.test(claims.sub) ||
          !Number.isSafeInteger(claims.exp) || claims.exp * 1000 <= Date.now() ||
          (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf * 1000 > Date.now()))) {
        return { status: 'invalid' };
      }
      if (claims.is_anonymous !== false) return { status: 'guest' };
      return { status: 'verified', profileId: claims.sub.toLowerCase(), expiresAt: claims.exp * 1000 };
    } catch {
      return { status: 'unavailable' };
    } finally {
      requestSignal.removeEventListener('abort', onAbort);
    }
  };
}
