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
    timeoutMs?: number;
  } = {}
): Promise<{ reachable: boolean; data: T | null }> {
  const baseUrl = resolveLocalApiBaseUrl();
  if (!baseUrl) {
    setArchiveStatus("fallback");
    return { reachable: false, data: null };
  }

  const fetchFn = runtimeConfig.fetchImpl || (typeof fetch !== "undefined" ? fetch : null);
  if (!fetchFn) {
    setArchiveStatus("fallback");
    return { reachable: false, data: null };
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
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

async function hashOfflinePassword(password: string, existingSalt?: string): Promise<string> {
  if (
    typeof crypto !== "undefined" &&
    crypto.subtle &&
    typeof crypto.subtle.digest === "function" &&
    typeof TextEncoder !== "undefined"
  ) {
    let salt = existingSalt;
    if (!salt) {
      if (typeof crypto.getRandomValues === "function") {
        const bytes = new Uint8Array(12);
        crypto.getRandomValues(bytes);
        salt = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      } else {
        salt = Math.random().toString(36).slice(2, 14);
      }
    }
    const data = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    return `sha256:${salt}:${hex}`;
  }
  return password;
}

async function verifyOfflinePassword(password: string, stored: string): Promise<boolean> {
  if (stored.startsWith("sha256:")) {
    const parts = stored.split(":");
    if (parts.length !== 3) return false;
    const computed = await hashOfflinePassword(password, parts[1]);
    return computed === stored;
  }
  return stored === password;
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
    setStoredLocalSessionToken(null);
    setStoredLocalPlayerId(null);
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
  }) {
    return requestLocalApi<LocalProfileResponse>("/api/profile/economy", {
      method: "POST",
      body: {
        playerId: params.playerId || safeLocalStorage.getItem(PLAYER_ID_STORAGE_KEY),
        action: params.action,
        amount: params.amount,
        txId: params.txId,
        ...(params.matchId !== undefined ? { matchId: params.matchId } : {}),
        ...(params.seatNo !== undefined ? { seatNo: params.seatNo } : {}),
        ...(params.recoveryKey !== undefined ? { recoveryKey: params.recoveryKey } : {}),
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
  }) {
    return requestLocalApi<LocalMatchResultResponse>("/api/match-result", {
      method: "POST",
      body: {
        ...params,
        playerId: params.playerId || getOrCreateLocalPlayerId(),
      },
    });
  },
};
