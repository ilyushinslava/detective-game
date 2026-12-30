// src/lib/localProfileApi.ts
// Клиентский адаптер к локальному SQLite REST API автономного сервера (server-standalone.mjs)
// Без сервера доступен только гостевой режим.

import type { UserProfile } from "../types/profile";
import type { Achievement } from "../data/achievements";
import { isSupabaseConfigured } from "./supabase";
import { safeLocalStorage } from "../utils/storage";
import { isLocalOrLanHostname, isRenderHost } from "../config/gateway";
import { partyService } from "../utils/partyPeer";
import { Capacitor } from "@capacitor/core";
import { isAndroidTvDevice } from "../utils/isAndroidTvDevice";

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
  localOnly?: boolean;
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
  const hostedApi = host?.endsWith(".onrender.com") || (httpProtocol === "https:" && host?.endsWith(".amvera.tech"));
  if (!host || (!isSameOriginGateway && !isLocalOrLanHostname(host.replace(/:\d+$/, "")) && !hostedApi)) {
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

let authRevision = 0;

function isAccountRequest(path: string) {
  return ["/api/profile/register", "/api/profile/login", "/api/profile/recover"].includes(path);
}

const DEFAULT_LOCAL_API_TIMEOUT_MS = 12_000;
const RENDER_LOCAL_API_TIMEOUT_MS = 45_000;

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
  const revision = isAccountRequest(path) || path === "/api/profile/logout" ? ++authRevision : authRevision;
  const token = getStoredLocalSessionToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const defaultTimeoutMs = isRenderHost(baseUrl) ? RENDER_LOCAL_API_TIMEOUT_MS : DEFAULT_LOCAL_API_TIMEOUT_MS;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), options.timeoutMs ?? defaultTimeoutMs) : null;

  try {
    const response = await fetchFn(`${baseUrl}${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      signal: controller?.signal,
    });
    let parsed: T | null = null;
    try {
      parsed = (await response.json()) as T;
    } catch {
      parsed = null;
    }

    // Запоздалый ответ не должен вернуть прежнего владельца после выхода или входа.
    if (revision !== authRevision || token !== getStoredLocalSessionToken()) {
      return { reachable: false, data: null };
    }
    if (!parsed || (isAccountRequest(path) && parsed.ok &&
      (!response.ok || !parsed.sessionToken || !parsed.user?.id || parsed.user.is_anonymous ||
        parsed.profile?.id !== parsed.user.id))) {
      setArchiveStatus("fallback");
      return { reachable: false, data: null };
    }

    setArchiveStatus(response.status === 503 || parsed.status === 503 ? "fallback" : "connected");
    if (options.method === "DELETE") {
      return { reachable: true, data: { ...parsed, ok: response.ok && parsed.ok === true, status: response.status } };
    }
    if (response.ok && parsed.ok && parsed.sessionToken) {
      setStoredLocalSessionToken(parsed.sessionToken);
    }
    if (response.ok && parsed.ok && parsed.profile?.id) {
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
    setArchiveStatus("fallback");
    return { reachable: false, data: null };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function requireServer(res: { reachable: boolean; data: LocalProfileResponse | null }) {
  const data: LocalProfileResponse = res.data ?? {
    ok: false, status: 503, error: "Требуется подключение к серверу.",
  };
  return { reachable: res.reachable, data };
}

// От старых автономных аккаунтов оставляем только идентификаторы для удаления с устройства.
function offlineAccountIds(): string[] {
  const legacy = safeLocalStorage.getJSON<Record<string, { id?: string }>>(OFFLINE_ACCOUNTS_STORAGE_KEY, {});
  const ids = Object.values(legacy ?? {}).map(record => record?.id).filter((id): id is string => !!id && typeof id === "string");
  if (ids.length) safeLocalStorage.setJSON(OFFLINE_ACCOUNTS_STORAGE_KEY, ids.map(id => ({ id })));
  else safeLocalStorage.removeItem(OFFLINE_ACCOUNTS_STORAGE_KEY);
  return ids;
}

let pendingInit: { token: string | null; request: ReturnType<typeof requestLocalApi<LocalProfileResponse>> } | undefined;

export const localProfileApi = {
  async initProfile(params: { playerId?: string; agentName?: string; avatarId?: string } = {}) {
    // Общий путь AuthProvider и useProfile. Экран лобби не занимает место игрока.
    if (typeof window !== "undefined") {
      const query = new URLSearchParams(window.location.search);
      const role = (query.get("clientType") || query.get("role"))?.toUpperCase();
      if (role === "TV_DISPLAY" || (!role && !query.has("room") && !query.has("targetRoom") &&
          isAndroidTvDevice(Capacitor.getPlatform(), window.navigator.userAgent))) {
        return { reachable: false, data: null };
      }
    }
    offlineAccountIds();
    const playerId = getOrCreateLocalPlayerId(params.playerId);
    const token = getStoredLocalSessionToken();
    if (pendingInit?.token === token) return pendingInit.request;
    const request = requestLocalApi<LocalProfileResponse>("/api/profile/init", {
      method: "POST",
      body: {
        playerId,
        agentName: params.agentName,
        avatarId: params.avatarId,
      },
    });
    pendingInit = { token, request };
    try {
      return await request;
    } finally {
      if (pendingInit?.request === request) pendingInit = undefined;
    }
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
      },
    });
    return requireServer(res);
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
    return requireServer(res);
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
    return requireServer(res);
  },

  async logoutAccount() {
    const res = requestLocalApi<LocalProfileResponse>("/api/profile/logout", {
      method: "POST", timeoutMs: 3500,
    });
    setStoredLocalSessionToken(null);
    setStoredLocalPlayerId(null);
    return res;
  },

  async deleteAccount(playerId?: string): Promise<{ reachable: boolean; data: LocalProfileResponse | null }> {
    const resolvedId = playerId || safeLocalStorage.getItem(PLAYER_ID_STORAGE_KEY) || undefined;
    if (!getStoredLocalSessionToken() && (!playerId || offlineAccountIds().includes(playerId))) {
      safeLocalStorage.removeItem(OFFLINE_ACCOUNTS_STORAGE_KEY);
      setStoredLocalPlayerId(null);
      return { reachable: false, data: { ok: true, localOnly: true } };
    }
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
