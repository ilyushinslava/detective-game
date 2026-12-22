// src/lib/localProfileApi.ts
// Клиентский адаптер к локальному SQLite REST API автономного сервера (server-standalone.mjs)
// с автоматическим безопасным fallback на localStorage, если фронтенд открыт как чистая статика.

import type { UserProfile } from "../types/profile";
import type { Achievement } from "../data/achievements";
import { isSupabaseConfigured } from "./supabase";
import { safeLocalStorage } from "../utils/storage";
import { isLocalOrLanHostname } from "../config/gateway";
import { partyService } from "../utils/partyPeer";

export type LocalArchiveStatus = "connected" | "fallback" | "checking";

export interface LocalAuthUser {
  id: string;
  is_anonymous: boolean;
  email?: string;
  user_metadata?: {
    login?: string;
    agent_name?: string;
  };
}

export interface LocalProfileResponse {
  ok: boolean;
  status?: number;
  code?: string;
  error?: string;
  storageMode?: "local_sqlite" | "supabase";
  profile?: UserProfile;
  user?: LocalAuthUser;
  isAnonymous?: boolean;
  sessionToken?: string;
  recoveryKey?: string;
  idempotent?: boolean;
}

export interface LocalMatchResultResponse extends LocalProfileResponse {
  matchId?: string;
  isWinner?: boolean;
  mmrDelta?: number;
  cashAwarded?: number;
  newMmr?: number;
  newCash?: number;
  durationSeconds?: number;
  newlyUnlocked?: Achievement[];
}

const SESSION_TOKEN_STORAGE_KEY = "noir_local_session_token";
const PLAYER_ID_STORAGE_KEY = "noir_local_player_id";
const OFFLINE_ACCOUNTS_STORAGE_KEY = "noir_local_offline_accounts";

interface LocalApiConfig {
  baseUrl: string | null;
  enabled: boolean | null;
  fetchImpl: typeof fetch | null;
}

const runtimeConfig: LocalApiConfig = {
  baseUrl: null,
  enabled: null,
  fetchImpl: null,
};

let archiveStatus: LocalArchiveStatus = "checking";
const statusListeners = new Set<(status: LocalArchiveStatus) => void>();

function setArchiveStatus(next: LocalArchiveStatus): void {
  if (archiveStatus === next) return;
  archiveStatus = next;
  for (const listener of statusListeners) {
    try {
      listener(next);
    } catch {
      // Игнорируем ошибки слушателей UI
    }
  }
}

export function getLocalArchiveStatus(): LocalArchiveStatus {
  return archiveStatus;
}

export function subscribeLocalArchiveStatus(listener: (status: LocalArchiveStatus) => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function configureLocalProfileApi(options: {
  baseUrl?: string | null;
  enabled?: boolean | null;
  fetchImpl?: typeof fetch | null;
}): void {
  if (options.baseUrl !== undefined) runtimeConfig.baseUrl = options.baseUrl;
  if (options.enabled !== undefined) runtimeConfig.enabled = options.enabled;
  if (options.fetchImpl !== undefined) runtimeConfig.fetchImpl = options.fetchImpl;
}

function isVitestEnvironment(): boolean {
  return (
    (typeof process !== "undefined" && (Boolean(process.env?.VITEST) || process.env?.NODE_ENV === "test")) ||
    import.meta.env?.MODE === "test" ||
    Boolean(import.meta.env?.VITEST)
  );
}

export function resolveLocalApiBaseUrl(): string | null {
  if (isSupabaseConfigured && runtimeConfig.enabled !== true) {
    return null;
  }

  if (runtimeConfig.enabled === false) {
    return null;
  }

  if (runtimeConfig.baseUrl) {
    return runtimeConfig.baseUrl.replace(/\/+$/, "");
  }

  const explicitEnvUrl = (import.meta.env?.VITE_LOCAL_API_URL as string | undefined)?.trim();
  if (explicitEnvUrl) {
    return explicitEnvUrl.replace(/\/+$/, "");
  }

  // В изолированных unit-тестах jsdom без запущенного HTTP-сервера не делаем сетевых сокет-запросов,
  // если адаптер не включён явно через configureLocalProfileApi({ enabled: true, baseUrl }).
  if (isVitestEnvironment() && runtimeConfig.enabled !== true) {
    return null;
  }

  if (typeof window === "undefined") {
    return null;
  }

  const hostname = window.location?.hostname || "";
  const rawGateway = (import.meta.env?.VITE_WS_GATEWAY || import.meta.env?.VITE_PARTYKIT_HOST || "").trim();
  const isSameOriginGateway =
    rawGateway.toLowerCase() === "same-origin" || rawGateway.toLowerCase() === "self";

  if (!isLocalOrLanHostname(hostname) && !isSameOriginGateway && !rawGateway) {
    // Статический хостинг (например, GitHub Pages) без локального server-standalone.mjs
    return null;
  }

  const { httpProtocol, host } = partyService.resolveEndpoints();
  if (!host || (!isSameOriginGateway && !isLocalOrLanHostname(host.replace(/:\d+$/, "")) && !host.endsWith(".onrender.com"))) {
    return null;
  }

  return `${httpProtocol}//${host}`;
}

export function getStoredLocalSessionToken(): string | null {
  return safeLocalStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
}

export function setStoredLocalSessionToken(token: string | null): void {
  if (token) {
    safeLocalStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
  } else {
    safeLocalStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
  }
}

export function getOrCreateLocalPlayerId(preferredId?: string): string {
  const existing = safeLocalStorage.getItem(PLAYER_ID_STORAGE_KEY);
  if (existing && existing.length >= 6) return existing;
  const id =
    preferredId && preferredId.length >= 6
      ? preferredId
      : typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  safeLocalStorage.setItem(PLAYER_ID_STORAGE_KEY, id);
  return id;
}

export function setStoredLocalPlayerId(playerId: string | null): void {
  if (playerId) {
    safeLocalStorage.setItem(PLAYER_ID_STORAGE_KEY, playerId);
  } else {
    safeLocalStorage.removeItem(PLAYER_ID_STORAGE_KEY);
  }
}

async function requestLocalApi<T extends LocalProfileResponse>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: Record<string, unknown>;
    headers?: Record<string, string>;
    expectedOriginUrl?: string;
    timeoutMs?: number;
  } = {}
): Promise<{ reachable: boolean; data: T | null }> {
  const baseUrl = resolveLocalApiBaseUrl();
  if (!baseUrl) {
    setArchiveStatus("fallback");
    return { reachable: false, data: null };
  }

  if (options.expectedOriginUrl) {
    try {
      const targetOrigin = new URL(baseUrl).origin;
      const expectedOrigin = new URL(options.expectedOriginUrl).origin;
      if (targetOrigin !== expectedOrigin) {
        return { reachable: false, data: null };
      }
    } catch {
      return { reachable: false, data: null };
    }
  }

  const fetchFn = runtimeConfig.fetchImpl || (typeof fetch !== "undefined" ? fetch : null);
  if (!fetchFn) {
    setArchiveStatus("fallback");
    return { reachable: false, data: null };
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers || {}),
  };
  const token = getStoredLocalSessionToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), options.timeoutMs ?? 3500) : null;

  try {
    const response = await fetchFn(`${baseUrl}${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      signal: controller?.signal,
    });
    if (timeoutId) clearTimeout(timeoutId);

    let parsed: T | null = null;
    try {
      parsed = (await response.json()) as T;
    } catch {
      parsed = null;
    }

    if (!parsed) {
      setArchiveStatus("fallback");
      return { reachable: false, data: null };
    }

    setArchiveStatus("connected");
    if (options.method === "DELETE") {
      return { reachable: true, data: { ...parsed, ok: response.ok && parsed.ok === true, status: response.status } };
    }
    if (parsed.sessionToken) {
      setStoredLocalSessionToken(parsed.sessionToken);
    }
    if (parsed.profile?.id) {
      setStoredLocalPlayerId(parsed.profile.id);
    }

    return {
      reachable: true,
      data: {
        ...parsed,
        status: parsed.status ?? response.status,
      },
    };
  } catch {
    if (timeoutId) clearTimeout(timeoutId);
    setArchiveStatus("fallback");
    return { reachable: false, data: null };
  }
}

// Локальный резервный реестр аккаунтов в localStorage на случай работы чистой статики без server-standalone.mjs
interface OfflineAccountRecord {
  id: string;
  login: string;
  password: string;
  recoveryKey: string;
  agentName: string;
}

function readOfflineAccounts(): Record<string, OfflineAccountRecord> {
  return safeLocalStorage.getJSON<Record<string, OfflineAccountRecord>>(OFFLINE_ACCOUNTS_STORAGE_KEY, {});
}

function writeOfflineAccounts(accounts: Record<string, OfflineAccountRecord>): void {
  safeLocalStorage.setJSON(OFFLINE_ACCOUNTS_STORAGE_KEY, accounts);
}

function generateOfflineRecoveryKey(): string {
  const chars = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const nextChar = () => {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const maxValid = Math.floor(256 / chars.length) * chars.length;
      const buf = new Uint8Array(1);
      while (true) {
        crypto.getRandomValues(buf);
        if (buf[0] < maxValid) return chars[buf[0] % chars.length];
      }
    }
    return chars[Math.floor(Math.random() * chars.length)];
  };
  const chunk = () => `${nextChar()}${nextChar()}${nextChar()}${nextChar()}`;
  return `NOIR-${chunk()}-${chunk()}-${chunk()}-${chunk()}`;
}

function utf8EncodeFallback(input: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(input);
  }
  const encoded = unescape(encodeURIComponent(input));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    bytes[i] = encoded.charCodeAt(i);
  }
  return bytes;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256HexFallback(input: string): string {
  const bytes = utf8EncodeFallback(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return Array.from(h, (v) => v.toString(16).padStart(8, "0")).join("");
}

async function hashOfflinePassword(password: string, existingSalt?: string): Promise<string> {
  let salt = existingSalt;
  if (!salt) {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      salt = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    } else {
      salt = Math.random().toString(36).slice(2, 14);
    }
  }
  const saltedInput = `${salt}:${password}`;
  if (
    typeof crypto !== "undefined" &&
    crypto.subtle &&
    typeof crypto.subtle.digest === "function" &&
    typeof TextEncoder !== "undefined"
  ) {
    const data = new TextEncoder().encode(saltedInput);
    const digest = await crypto.subtle.digest("SHA-256", data);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    return `sha256:${salt}:${hex}`;
  }
  return `sha256:${salt}:${sha256HexFallback(saltedInput)}`;
}

async function verifyOfflinePassword(password: string, stored: string): Promise<boolean> {
  if (!stored.startsWith("sha256:")) {
    return false;
  }
  const parts = stored.split(":");
  if (parts.length !== 3) return false;
  const computed = await hashOfflinePassword(password, parts[1]);
  return computed === stored;
}

export const localProfileApi = {
  async initProfile(params: { playerId?: string; agentName?: string; avatarId?: string } = {}) {
    const playerId = getOrCreateLocalPlayerId(params.playerId);
    return requestLocalApi<LocalProfileResponse>("/api/profile/init", {
      method: "POST",
      body: {
        playerId,
        agentName: params.agentName,
        avatarId: params.avatarId,
      },
    });
  },

  async fetchProfile(playerId?: string) {
    const resolvedId = playerId || safeLocalStorage.getItem(PLAYER_ID_STORAGE_KEY) || undefined;
    const query = resolvedId ? `?playerId=${encodeURIComponent(resolvedId)}` : "";
    return requestLocalApi<LocalProfileResponse>(`/api/profile${query}`, {
      method: "GET",
    });
  },

  async updatePublicProfile(params: { playerId?: string; agentName?: string; avatarId?: string }) {
    return requestLocalApi<LocalProfileResponse>("/api/profile", {
      method: "PATCH",
      body: {
        playerId: params.playerId || safeLocalStorage.getItem(PLAYER_ID_STORAGE_KEY),
        updates: {
          ...(params.agentName !== undefined ? { agentName: params.agentName } : {}),
          ...(params.avatarId !== undefined ? { avatarId: params.avatarId } : {}),
        },
      },
    });
  },

  async registerAccount(params: {
    playerId?: string;
    login: string;
    password: string;
    agentName?: string;
  }): Promise<{ reachable: boolean; data: LocalProfileResponse }> {
    const playerId = getOrCreateLocalPlayerId(params.playerId);
    const res = await requestLocalApi<LocalProfileResponse>("/api/profile/register", {
      method: "POST",
      body: {
        playerId,
        login: params.login,
        password: params.password,
        agentName: params.agentName,
      },
    });

    if (res.reachable && res.data) {
      return { reachable: true, data: res.data };
    }

    // Fallback на localStorage, если фронтенд открыт как статика без server-standalone.mjs
    const normalized = params.login.trim().toLowerCase();
    const accounts = readOfflineAccounts();
    if (accounts[normalized] && accounts[normalized].id !== playerId) {
      return {
        reachable: false,
        data: { ok: false, status: 409, error: "Этот логин уже занят на данном устройстве" },
      };
    }
    const recoveryKey = generateOfflineRecoveryKey();
    const agentName = params.agentName || safeLocalStorage.getItem("crime_city_callsign") || params.login.trim();
    const hashedPassword = await hashOfflinePassword(params.password);
    const record: OfflineAccountRecord = {
      id: playerId,
      login: normalized,
      password: hashedPassword,
      recoveryKey,
      agentName,
    };
    accounts[normalized] = record;
    writeOfflineAccounts(accounts);

    return {
      reachable: false,
      data: {
        ok: true,
        status: 200,
        recoveryKey,
        isAnonymous: false,
        user: {
          id: record.id,
          is_anonymous: false,
          email: `${normalized}@noir.local`,
          user_metadata: { login: params.login.trim(), agent_name: agentName },
        },
      },
    };
  },

  async loginAccount(params: {
    login: string;
    password: string;
  }): Promise<{ reachable: boolean; data: LocalProfileResponse }> {
    const res = await requestLocalApi<LocalProfileResponse>("/api/profile/login", {
      method: "POST",
      body: {
        login: params.login,
        password: params.password,
      },
    });

    if (res.reachable && res.data) {
      return { reachable: true, data: res.data };
    }

    // Fallback на localStorage при работе без server-standalone.mjs
    const normalized = params.login.trim().toLowerCase();
    const accounts = readOfflineAccounts();
    const found = accounts[normalized];
    if (!found || !(await verifyOfflinePassword(params.password, found.password))) {
      return {
        reachable: false,
        data: { ok: false, status: 401, error: "Неверный логин или пароль" },
      };
    }

    const userId = found.id;
    setStoredLocalPlayerId(userId);
    return {
      reachable: false,
      data: {
        ok: true,
        status: 200,
        isAnonymous: false,
        user: {
          id: userId,
          is_anonymous: false,
          email: `${normalized}@noir.local`,
          user_metadata: { login: params.login.trim(), agent_name: found.agentName || params.login.trim() },
        },
      },
    };
  },

  async recoverAccount(params: {
    identifier: string;
    recoveryKey: string;
    newPassword?: string;
  }): Promise<{ reachable: boolean; data: LocalProfileResponse }> {
    const res = await requestLocalApi<LocalProfileResponse>("/api/profile/recover", {
      method: "POST",
      body: {
        identifier: params.identifier,
        recoveryKey: params.recoveryKey,
        newPassword: params.newPassword,
      },
    });

    if (res.reachable && res.data) {
      return { reachable: true, data: res.data };
    }

    const ident = params.identifier.trim().toLowerCase();
    const keyNorm = params.recoveryKey.trim().toUpperCase().replace(/\s+/g, "");
    const accounts = readOfflineAccounts();
    const match = Object.values(accounts).find(
      (acc) =>
        (acc.login === ident || acc.id.toLowerCase() === ident || acc.agentName.toLowerCase() === ident) &&
        acc.recoveryKey.toUpperCase() === keyNorm
    );

    if (!match) {
      return {
        reachable: false,
        data: { ok: false, status: 401, error: "Неверный идентификатор агента или резервный ключ доступа" },
      };
    }

    if (params.newPassword && params.newPassword.length >= 6) {
      match.password = await hashOfflinePassword(params.newPassword);
      accounts[match.login] = match;
      writeOfflineAccounts(accounts);
    }

    setStoredLocalPlayerId(match.id);
    return {
      reachable: false,
      data: {
        ok: true,
        status: 200,
        isAnonymous: false,
        user: {
          id: match.id,
          is_anonymous: false,
          email: `${match.login}@noir.local`,
          user_metadata: { login: match.login, agent_name: match.agentName },
        },
      },
    };
  },

  async logoutAccount() {
    const res = await requestLocalApi<LocalProfileResponse>("/api/profile/logout", {
      method: "POST",
    });
    setStoredLocalSessionToken(null);
    return res;
  },

  async deleteAccount(playerId?: string) {
    const resolvedId = playerId || safeLocalStorage.getItem(PLAYER_ID_STORAGE_KEY) || undefined;
    const res = await requestLocalApi<LocalProfileResponse>("/api/profile", {
      method: "DELETE",
      body: { playerId: resolvedId },
    });
    if (res.reachable && res.data?.ok === true) {
      setStoredLocalSessionToken(null);
      setStoredLocalPlayerId(null);
    }
    return res;
  },

  async applyEconomy(params: {
    playerId?: string;
    action: "TUTORIAL_REWARD" | "RESERVE_BET" | "REFUND_BET" | "AWARD_POT";
    amount?: number;
    txId: string;
    matchId?: string;
    seatNo?: number;
    recoveryKey?: string;
    endpoint?: string;
  }) {
    return requestLocalApi<LocalProfileResponse>("/api/profile/economy", {
      method: "POST",
      headers: params.recoveryKey ? { "X-Match-Recovery-Key": params.recoveryKey } : undefined,
      expectedOriginUrl: params.recoveryKey ? params.endpoint : undefined,
      body: {
        playerId: params.playerId || safeLocalStorage.getItem(PLAYER_ID_STORAGE_KEY),
        action: params.action,
        amount: params.amount,
        txId: params.txId,
        ...(params.matchId !== undefined ? { matchId: params.matchId } : {}),
        ...(params.seatNo !== undefined ? { seatNo: params.seatNo } : {}),
      },
    });
  },

  async recordMatch(params: {
    playerId?: string;
    agentName?: string;
    matchId: string;
    mode: string;
    role: string;
    winnerRole: string;
    isWinner: boolean;
    durationSeconds: number;
    isOnline?: boolean;
    isTvParty?: boolean;
    isFlawless?: boolean;
    shiftsCount?: number;
    seatNo?: number;
    recoveryKey?: string;
    endpoint?: string;
  }) {
    const { recoveryKey, endpoint, ...bodyParams } = params;
    return requestLocalApi<LocalMatchResultResponse>("/api/match-result", {
      method: "POST",
      headers: recoveryKey ? { "X-Match-Recovery-Key": recoveryKey } : undefined,
      expectedOriginUrl: recoveryKey ? endpoint : undefined,
      body: {
        ...bodyParams,
        playerId: params.playerId || getOrCreateLocalPlayerId(),
      },
    });
  },
};
