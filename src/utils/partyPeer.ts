import type { GameModeType, GameState, Role } from "../types/game";
import type { GameAction, MorseCandidate, ServerEvent } from "../types/multiplayer";
import { isLocalOrLanHostname, parseGateway, RENDER_CONNECT_TIMEOUT_MS, RENDER_WAKE_DELAY_MS } from "../config/gateway";
import { activeGateway, bindRoomGateway, forgetRoomGateway } from "../config/gatewaySession";
import { GAME_CONFIG } from "../config/gameConfig";
import { DEFAULT_BET } from "../constants/gameRules";
import { normalizeMorse } from "./morse";
import { parseServerEvent } from "./serverEvents";
import { safeSessionStorage } from "./storage";
import { recoverPendingMatches, rememberMatchSeat } from "./matchRecovery";

export type { MorseCandidate };

const CONNECT_TIMEOUT_MS = 5000;

export function gatewayErrorMessage(): string {
  const { host } = partyService.resolveEndpoints();
  return isLocalOrLanHostname(host.replace(/:\d+$/, ""))
    ? "Проверьте локальный сервер и Wi-Fi."
    : "Облачный шлюз недоступен. Проверьте VPN или играйте в локальной сети.";
}

interface RoomSession {
  roomCode: string;
  clientId: string;
  authToken: string;
  hostToken?: string;
  mode: GameModeType;
  isPrivate: boolean;
}

export function isValidRoomCode(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,128}$/.test(value.trim());
}

export function isValidGameState(candidate: unknown): candidate is GameState {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return false;
  }
  const s = candidate as Record<string, unknown>;
  if (s.board !== undefined && (!Array.isArray(s.board) || !s.board.every((row) => Array.isArray(row)))) {
    return false;
  }
  if (s.mode !== undefined && typeof s.mode !== "string") {
    return false;
  }
  if (s.currentTurn !== undefined && typeof s.currentTurn !== "string") {
    return false;
  }
  return true;
}

export function readRoomSession(): RoomSession | null {
  const session = safeSessionStorage.getJSON<RoomSession | null>("mp_session", null);
  const validId = (value: unknown) => typeof value === "string" && /^[\w-]{1,128}$/.test(value);
  if (session && validId(session.roomCode) && validId(session.clientId) &&
      validId(session.authToken) && (session.hostToken === undefined || validId(session.hostToken)) &&
      typeof session.isPrivate === "boolean" &&
      ["MANIAC_VS_OPERATIVE", "THIEF_HUNT", "SECRET_SERVICE", "LINE_UP"].includes(session.mode)) {
    return session;
  }
  return null;
}

export interface ResolveRoomResponse {
  ok: boolean;
  disambiguation?: boolean;
  candidates?: MorseCandidate[];
  roomCode?: string;
  morseCode?: string | null;
  hostName?: string;
  status?: string;
  mode?: string;
  playersCount?: number;
  maxPlayers?: number;
  error?: string;
  message?: string;
}

/**
 * Строгая проверка типов входящих сетевых пакетов и GameAction.
 * Защищает от инъекций вредоносных строк, скриптов и прототипного загрязнения (Prototype Pollution).
 */
export function isValidPacketType(type: unknown): type is string {
  return typeof type === "string" && /^[A-Z0-9_]{3,50}$/.test(type);
}

export function isSafePacketPayload(payload: unknown): boolean {
  if (payload === null || payload === undefined) return true;
  if (typeof payload === "string") {
    if (/<script|javascript:|onerror=|onload=/i.test(payload)) return false;
    return true;
  }
  if (typeof payload === "number" || typeof payload === "boolean") return true;
  if (typeof payload === "object") {
    if (Object.prototype.hasOwnProperty.call(payload, "__proto__")) return false;
    if (Object.prototype.hasOwnProperty.call(payload, "constructor")) return false;
    return true;
  }
  return false;
}

/**
 * Функция безопасного парсинга и валидации сетевого пакета (WebRTC / PartyKit).
 * Возвращает распарсенный объект или null, если пакет вредоносный/невалидный.
 */
export function parseAndValidatePacket(raw: unknown): any | null {
  try {
    if (!raw || typeof raw !== "string") return null;
    if (raw.length > 512 * 1024) return null;

    // Защита от Prototype Pollution и атак через ключи сериализации
    if (raw.includes('"__proto__"') || raw.includes('"constructor"') || raw.includes('"prototype"')) {
      return null;
    }

    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;

    // Проверка наличия и формата типа экшена
    if (!isValidPacketType(data.type)) return null;

    // Защита от XSS и инъекций в payload
    if (!isSafePacketPayload(data.payload)) return null;

    if (data.action && typeof data.action === "object") {
      if (!isValidPacketType(data.action.type) || !isSafePacketPayload(data.action.payload)) {
        return null;
      }
    }

    return data;
  } catch {
    return null;
  }
}

class PartyService {
  roomCode: string = "";
  morseCode: string | null = null;
  isPrivate: boolean = false;
  myClientId: string = "local-stub";
  authToken: string | null = null;
  private hostToken: string | null = null;
  lastSyncedStatus: string | null = null;

  private saveRoomSession(): void {
    if (this.clientType || !this.authToken || !this.roomCode) return;
    safeSessionStorage.setJSON("mp_session", {
      roomCode: this.roomCode, clientId: this.myClientId, mode: this.mode,
      isPrivate: this.isPrivate, authToken: this.authToken,
      ...(this.hostToken ? { hostToken: this.hostToken } : {}),
    });
  }

  private clearRoomSession(): void {
    forgetRoomGateway();
    if (!this.clientType) safeSessionStorage.removeItem("mp_session");
    if (this.roomCode) safeSessionStorage.removeItem(`crime_city_auth_${this.roomCode}`);
    this.authToken = null;
    this.hostToken = null;
  }

  private endRoomSession(): void {
    this.clearRoomSession();
    this.closeConnection(false);
    this.onRoomStatus?.({ status: "EMPTY" });
  }
  private matchIdentityToken: string | null = null;
  private matchIdentityRound: number | null = null;
  isHost: boolean = true;
  myRole: Role | null = null;
  lastSyncedState: any = null;
  /** Последнее разобранное серверное событие (пауза таймера, аннулирование, отказ и т.д.). */
  lastServerEvent: ServerEvent | null = null;
  socket: WebSocket | null = null;
  private nick: string = "Агент";
  private mode: string = "MANIAC_VS_OPERATIVE";
  private clientType?: string | null;
  public bet?: number;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private lastPongAt = 0;
  private isExplicitDisconnect: boolean = false;
  /**
   * Сервер заместил эту сессию новым подключением с тем же authToken
   * (вторая вкладка). После этого автопереподключение запрещено до явного connect().
   */
  private isSessionSuperseded: boolean = false;
  private stopConnectTimer?: () => void;
  private stopTicketTimer?: () => void;
  private wakingRequests = 0;
  private healthRequest?: AbortController;

  get isGatewayWaking() {
    return this.wakingRequests > 0;
  }

  private watchGateway(host: string, timeout: number, onTimeout: () => void) {
    const render = /\.onrender\.com(?::\d+)?$/i.test(host);
    let waking = false;
    const wakeTimer = render ? setTimeout(() => {
      waking = true;
      if (++this.wakingRequests !== 1) return;
      this.healthRequest = new AbortController();
      void fetch(`https://${host}/health`, {
        signal: this.healthRequest.signal, cache: "no-store",
      }).catch(() => {});
      this.emit("gatewayWaking", true);
    }, RENDER_WAKE_DELAY_MS) : undefined;
    const deadline = setTimeout(() => {
      stop();
      onTimeout();
    }, render ? RENDER_CONNECT_TIMEOUT_MS : timeout);
    const stop = () => {
      clearTimeout(wakeTimer);
      clearTimeout(deadline);
      if (!waking) return;
      waking = false;
      if (--this.wakingRequests === 0) {
        this.healthRequest?.abort();
        this.healthRequest = undefined;
        this.emit("gatewayWaking", false);
      }
    };
    return stop;
  }

  private async gatewayJson(url: string, requireOk = false) {
    const controller = new AbortController();
    const stop = this.watchGateway(new URL(url).host, 3000, () => controller.abort());
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (requireOk && !response.ok) throw new Error(`Room list HTTP ${response.status}`);
      return await response.json();
    } finally {
      stop();
    }
  }
  private reconnectAttempts: number = 0;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private queuedActions: GameAction[] = [];
  private lastCommand?: { body: string; at: number; id: string };
  private failedAttempts: number = 0;

  resolveEndpoints(): { wsProtocol: string; httpProtocol: string; host: string } {
    const fallbackHost = GAME_CONFIG.NETWORK.FALLBACK_GATEWAYS[0];
    const rawHost = activeGateway() || (import.meta.env?.VITE_WS_GATEWAY || import.meta.env?.VITE_PARTYKIT_HOST)?.trim();
    const page = typeof window !== "undefined" ? window.location : undefined;
    const sameOrigin = rawHost && /^(same-origin|self)$/i.test(rawHost);
    const gateway = rawHost && !sameOrigin ? parseGateway(rawHost) : null;
    const fallback = { wsProtocol: "wss:", httpProtocol: "https:", host: fallbackHost };

    if (sameOrigin && page?.hostname.endsWith(".github.io")) return fallback;
    if (page && (sameOrigin || isLocalOrLanHostname(page.hostname))) {
      const dev = ["5173", "4173"].includes(page.port) || !page.host;
      const webView = page.hostname === "localhost" && !page.port && page.protocol !== "http:";
      // Локальная раздача production не требует внешнего шлюза.
      // Явный LAN-бэкенд на другом порту и WebView сохраняют свой адрес.
      if (!gateway || (!gateway.local && !webView && page.host)) {
        const secure = page.protocol === "https:";
        return {
          wsProtocol: secure ? "wss:" : "ws:",
          httpProtocol: secure ? "https:" : "http:",
          host: dev && !sameOrigin ? `${page.hostname}:${GAME_CONFIG.NETWORK.DEFAULT_DEV_PORT}` : page.host,
        };
      }
    }
    if (!gateway) return fallback;
    const { wsProtocol, httpProtocol, host } = gateway;
    return { wsProtocol, httpProtocol, host };
  }

  async resolveRoom(query: { morse?: string; pin?: string; clientType?: "CONTROLLER" }): Promise<ResolveRoomResponse> {
    // В тестовом окружении без запущенного сетевого сервера PartyKit обращаемся к реестру напрямую
    const isTestEnv =
      (typeof process !== "undefined" && (Boolean(process.env?.VITEST) || process.env?.NODE_ENV === "test")) ||
      import.meta.env?.MODE === "test" ||
      Boolean(import.meta.env?.VITEST);

    if (!import.meta.env.PROD && isTestEnv) {
      try {
        const {
          resolveRoomsByMorse,
          resolveRoomByPin,
          roomToMorseRegistry,
          morseToRoomRegistry,
          morseToRoomsRegistry,
          publicRoomsRegistry,
        } = await import("../server/index");
        if (query.morse) {
          const candidates = resolveRoomsByMorse(query.morse);
          if (candidates.length === 1) {
            const single = candidates[0];
            return {
              ok: true,
              disambiguation: false,
              roomCode: single.roomCode,
              morseCode: query.morse,
              hostName: single.hostName,
              status: single.status,
              mode: single.mode,
              playersCount: single.playersCount,
              maxPlayers: single.maxPlayers,
            };
          }
          if (candidates.length > 1) {
            return {
              ok: true,
              disambiguation: true,
              morseCode: query.morse,
              candidates,
            };
          }
        }

        if (query.pin) {
          const found = resolveRoomByPin(query.pin);
          if (found) {
            const roomMeta = publicRoomsRegistry.get(found);
            const morseCode = roomToMorseRegistry.get(found);
            return {
              ok: true,
              disambiguation: false,
              roomCode: found,
              morseCode: morseCode || null,
              hostName: roomMeta?.hostName || "Хост",
              status: roomMeta?.status || "WAITING",
              mode: roomMeta?.mode || "MANIAC_VS_OPERATIVE",
              playersCount: roomMeta?.playersCount || 0,
              maxPlayers: roomMeta?.maxPlayers || 2,
            };
          }
          if (query.pin.length >= 4) {
            return {
              ok: true,
              disambiguation: false,
              roomCode: query.pin,
              morseCode: null,
              status: "WAITING",
              mode: "MANIAC_VS_OPERATIVE",
            };
          }
        }
      } catch (err) {
        console.error("CATCH IN partyService.resolveRoom:", err);
      }
    }

    const { httpProtocol, host } = this.resolveEndpoints();
    const params = new URLSearchParams({ action: "resolve" });
    if (query.morse) params.set("morse", query.morse);
    if (query.pin) params.set("pin", query.pin);
    if (query.clientType) params.set("clientType", query.clientType);

    const url = `${httpProtocol}//${host}/parties/main/main?${params.toString()}`;
    try {
      return await this.gatewayJson(url);
    } catch {
      return { ok: false, error: "GATEWAY_UNAVAILABLE" };
    }
  }

  // --- Типизированный Event Bus (P0 Security & Memory Leak Fix) ---
  private listeners: { [key: string]: Set<Function> } = {};
  private legacyHandlers: { [key: string]: Function | null } = {};

  subscribe(event: string, listener: Function): () => void {
    if (!this.listeners[event]) {
      this.listeners[event] = new Set();
    }
    this.listeners[event].add(listener);

    return () => {
      this.listeners[event]?.delete(listener);
    };
  }

  on(event: string, listener: Function): () => void {
    return this.subscribe(event, listener);
  }

  off(event: string, listener: Function): void {
    this.listeners[event]?.delete(listener);
  }

  emit(event: string, ...args: any[]): void {
    const set = this.listeners[event];
    if (set && set.size > 0) {
      for (const listener of Array.from(set)) {
        try {
          listener(...args);
        } catch (err) {
          console.error(`[PartyService] Error in listener for "${event}":`, err);
        }
      }
    }
  }

  getListenerCount(event?: string): number {
    if (event) {
      return this.listeners[event]?.size || 0;
    }
    return Object.values(this.listeners).reduce((acc, set) => acc + (set?.size || 0), 0);
  }

  clearAllListeners(): void {
    this.listeners = {};
    this.legacyHandlers = {};
  }

  get role(): Role | null {
    return this.myRole;
  }
  set role(r: Role | null) {
    this.myRole = r;
  }

  // Legacy геттеры и сеттеры для 100% обратной совместимости
  get onSyncState() {
    return ((...args: any[]) => this.emit("syncState", ...args)) as any;
  }
  set onSyncState(fn: ((state: any, role?: Role, status?: string) => void) | null) {
    if (this.legacyHandlers.syncState) {
      this.off("syncState", this.legacyHandlers.syncState);
      this.legacyHandlers.syncState = null;
    }
    if (fn) {
      this.legacyHandlers.syncState = fn;
      this.on("syncState", fn);
    }
  }

  get onStateUpdate() {
    return ((...args: any[]) => this.emit("stateUpdate", ...args)) as any;
  }
  set onStateUpdate(fn: ((state: any, role?: Role, status?: string) => void) | null) {
    if (this.legacyHandlers.stateUpdate) {
      this.off("stateUpdate", this.legacyHandlers.stateUpdate);
      this.legacyHandlers.stateUpdate = null;
    }
    if (fn) {
      this.legacyHandlers.stateUpdate = fn;
      this.on("stateUpdate", fn);
    }
  }

  get onRoomStatus() {
    return ((...args: any[]) => this.emit("roomStatus", ...args)) as any;
  }
  set onRoomStatus(fn: ((status: any) => void) | null) {
    if (this.legacyHandlers.roomStatus) {
      this.off("roomStatus", this.legacyHandlers.roomStatus);
      this.legacyHandlers.roomStatus = null;
    }
    if (fn) {
      this.legacyHandlers.roomStatus = fn;
      this.on("roomStatus", fn);
    }
  }

  get onAllPlayersReady() {
    return ((...args: any[]) => this.emit("allPlayersReady", ...args)) as any;
  }
  set onAllPlayersReady(fn: (() => void) | null) {
    if (this.legacyHandlers.allPlayersReady) {
      this.off("allPlayersReady", this.legacyHandlers.allPlayersReady);
      this.legacyHandlers.allPlayersReady = null;
    }
    if (fn) {
      this.legacyHandlers.allPlayersReady = fn;
      this.on("allPlayersReady", fn);
    }
  }

  get onAction() {
    return ((...args: any[]) => this.emit("action", ...args)) as any;
  }
  set onAction(fn: ((action: any) => void) | null) {
    if (this.legacyHandlers.action) {
      this.off("action", this.legacyHandlers.action);
      this.legacyHandlers.action = null;
    }
    if (fn) {
      this.legacyHandlers.action = fn;
      this.on("action", fn);
    }
  }

  get onPresenceChanged() {
    return ((...args: any[]) => this.emit("presenceChanged", ...args)) as any;
  }
  set onPresenceChanged(fn: ((connected: boolean) => void) | null) {
    if (this.legacyHandlers.presenceChanged) {
      this.off("presenceChanged", this.legacyHandlers.presenceChanged);
      this.legacyHandlers.presenceChanged = null;
    }
    if (fn) {
      this.legacyHandlers.presenceChanged = fn;
      this.on("presenceChanged", fn);
    }
  }

  get onPlayerDisconnected() {
    return ((...args: any[]) => this.emit("playerDisconnected", ...args)) as any;
  }
  set onPlayerDisconnected(fn: ((info: { clientId: string; nickname?: string; graceTimeoutSec: number }) => void) | null) {
    if (this.legacyHandlers.playerDisconnected) {
      this.off("playerDisconnected", this.legacyHandlers.playerDisconnected);
      this.legacyHandlers.playerDisconnected = null;
    }
    if (fn) {
      this.legacyHandlers.playerDisconnected = fn;
      this.on("playerDisconnected", fn);
    }
  }

  get onPlayerReconnected() {
    return ((...args: any[]) => this.emit("playerReconnected", ...args)) as any;
  }
  set onPlayerReconnected(fn: ((info: { clientId: string }) => void) | null) {
    if (this.legacyHandlers.playerReconnected) {
      this.off("playerReconnected", this.legacyHandlers.playerReconnected);
      this.legacyHandlers.playerReconnected = null;
    }
    if (fn) {
      this.legacyHandlers.playerReconnected = fn;
      this.on("playerReconnected", fn);
    }
  }

  get onSessionRestored() {
    return ((...args: any[]) => this.emit("sessionRestored", ...args)) as any;
  }
  set onSessionRestored(fn: ((data: any) => void) | null) {
    if (this.legacyHandlers.sessionRestored) {
      this.off("sessionRestored", this.legacyHandlers.sessionRestored);
      this.legacyHandlers.sessionRestored = null;
    }
    if (fn) {
      this.legacyHandlers.sessionRestored = fn;
      this.on("sessionRestored", fn);
    }
  }

  get onConnectionStateChange() {
    return ((...args: any[]) => this.emit("connectionStateChange", ...args)) as any;
  }
  set onConnectionStateChange(fn: ((state: { isConnected: boolean; isReconnecting: boolean; attempt: number; maxAttempts: number }) => void) | null) {
    if (this.legacyHandlers.connectionStateChange) {
      this.off("connectionStateChange", this.legacyHandlers.connectionStateChange);
      this.legacyHandlers.connectionStateChange = null;
    }
    if (fn) {
      this.legacyHandlers.connectionStateChange = fn;
      this.on("connectionStateChange", fn);
    }
  }

  get onError() {
    return ((...args: any[]) => this.emit("error", ...args)) as any;
  }
  set onError(fn: ((errorData: { type: string; message: string; reason?: string }) => void) | null) {
    if (this.legacyHandlers.error) {
      this.off("error", this.legacyHandlers.error);
      this.legacyHandlers.error = null;
    }
    if (fn) {
      this.legacyHandlers.error = fn;
      this.on("error", fn);
    }
  }

  get onServerEvent() {
    return ((...args: any[]) => this.emit("serverEvent", ...args)) as any;
  }
  set onServerEvent(fn: ((event: ServerEvent) => void) | null) {
    if (this.legacyHandlers.serverEvent) {
      this.off("serverEvent", this.legacyHandlers.serverEvent);
      this.legacyHandlers.serverEvent = null;
    }
    if (fn) {
      this.legacyHandlers.serverEvent = fn;
      this.on("serverEvent", fn);
    }
  }

  /** Legacy-совместимость: канал замещения сессии (SESSION_SUPERSEDED). */
  get onSessionSuperseded() {
    return ((...args: any[]) => this.emit("sessionSuperseded", ...args)) as any;
  }
  set onSessionSuperseded(fn: ((info: { reason: string }) => void) | null) {
    if (this.legacyHandlers.sessionSuperseded) {
      this.off("sessionSuperseded", this.legacyHandlers.sessionSuperseded);
      this.legacyHandlers.sessionSuperseded = null;
    }
    if (fn) {
      this.legacyHandlers.sessionSuperseded = fn;
      this.on("sessionSuperseded", fn);
    }
  }

  /** true, если сервер заместил сессию и автопереподключение остановлено. */
  get sessionSuperseded(): boolean {
    return this.isSessionSuperseded;
  }

  private visibilityChangeHandler: (() => void) | null = null;

  constructor() {
    this.setupVisibilityListener();
  }

  private setupVisibilityListener(): void {
    if (typeof document !== "undefined" && !this.visibilityChangeHandler) {
      this.visibilityChangeHandler = () => {
        if (document.visibilityState === "hidden") {
          this.notifyBackground(true);
        } else if (document.visibilityState === "visible") {
          this.notifyBackground(false);
          this.ensureConnection();
        }
      };
      document.addEventListener("visibilitychange", this.visibilityChangeHandler);
    }
  }

  private teardownVisibilityListener(): void {
    if (typeof document !== "undefined" && this.visibilityChangeHandler) {
      document.removeEventListener("visibilitychange", this.visibilityChangeHandler);
      this.visibilityChangeHandler = null;
    }
  }

  notifyBackground(isBackground: boolean): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(
          JSON.stringify({
            type: "CLIENT_BACKGROUNDED",
            senderClientId: this.myClientId,
            payload: { isBackground },
          })
        );
      } catch (_) {}
    }
  }

  connect(
    roomCode: string,
    nickname: string,
    isHost: boolean,
    mode: string,
    clientId?: string,
    clientType?: string,
    isPrivate?: boolean,
    morseCode?: string,
    bet?: number
  ): void {
    if (!roomCode || !roomCode.trim()) {
      console.warn("[PartyService] Attempted to connect with empty roomCode, aborting.");
      return;
    }
    if (!isValidRoomCode(roomCode)) {
      console.warn("[PartyService] Attempted to connect with invalid roomCode, aborting.");
      return;
    }
    roomCode = roomCode.trim();

    if (this.socket && this.socket.readyState === WebSocket.CONNECTING && this.roomCode === roomCode) {
      return;
    }

    this.stopConnectTimer?.();
    const savedClientType = clientType || this.clientType;
    const saved = !savedClientType && clientId ? readRoomSession() : null;
    const restore = saved && saved.roomCode === roomCode && saved.clientId === clientId ? saved : null;
    const sameSlot = this.roomCode === roomCode && this.myClientId === clientId;
    if (!sameSlot || this.isSessionSuperseded) this.reconnectAttempts = 0;
    const previousAuthToken = (sameSlot && this.authToken) || restore?.authToken ||
      (savedClientType ? safeSessionStorage.getItem(`crime_city_auth_${roomCode}`) : null);
    const previousHostToken = (sameSlot && this.hostToken) || restore?.hostToken || null;

    if (this.socket) {
      this.closeConnection(!sameSlot);
    }
    this.setupVisibilityListener();

    this.activeMatchSeat = null;
    this.roomCode = roomCode;
    this.isHost = isHost;
    this.nick = nickname || "Агент";
    this.mode = mode || "MANIAC_VS_OPERATIVE";
    this.isPrivate = isPrivate ?? restore?.isPrivate ?? false;
    if (bet !== undefined) {
      this.bet = bet;
    }
    if (morseCode !== undefined) {
      this.morseCode = morseCode ? normalizeMorse(morseCode) : null;
    }
    if (savedClientType) this.clientType = savedClientType;
    this.myClientId = clientId || `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.authToken = previousAuthToken;
    this.hostToken = previousHostToken;
    if (this.authToken && savedClientType) {
      safeSessionStorage.setItem(`crime_city_auth_${roomCode}`, this.authToken);
    }
    this.isExplicitDisconnect = false;
    // Явное подключение открывает новую сессию — снимаем блокировку замещения.
    this.isSessionSuperseded = false;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (typeof window === "undefined" || typeof WebSocket === "undefined") {
      return;
    }

    bindRoomGateway(roomCode);
    const { wsProtocol, host } = this.resolveEndpoints();

    const wsUrl = new URL(`${wsProtocol}//${host}`);
    wsUrl.pathname = `/parties/main/${encodeURIComponent(roomCode)}`;
    const params = new URLSearchParams({
      clientId: this.myClientId,
      nickname: this.nick,
      isHost: String(this.isHost),
      mode: this.mode,
      randomRoles: "true",
    });
    if (this.clientType) params.set("clientType", this.clientType);
    if (this.isPrivate) params.set("isPrivate", "true");
    if (this.morseCode) params.set("morse", this.morseCode);
    if (this.bet) params.set("bet", String(this.bet));
    if (this.authToken) {
      params.set("authToken", this.authToken);
      if (!this.clientType) params.set("restoreOnly", "true");
    }
    if (this.hostToken) params.set("hostToken", this.hostToken);
    wsUrl.search = params.toString();
    const url = wsUrl.toString();

    try {
      const ws = new WebSocket(url);
      this.socket = ws;
      let opened = false;
      this.stopConnectTimer = this.watchGateway(this.reconnectAttempts === 0 ? host : "", CONNECT_TIMEOUT_MS, () => {
        if (this.socket !== ws || opened) return;
        if (this.reconnectAttempts === 0) this.failGateway();
        else ws.close();
      });
      this.matchIdentityRound = null;
      const waitsForRoomStatus = this.clientType === "TV_DISPLAY" || this.clientType === "CONTROLLER";
      let receivedRoomStatus = false;
      const reportConnected = () => {
        this.reconnectAttempts = 0;
        this.onPresenceChanged?.(true);
        this.onConnectionStateChange?.({
          isConnected: true,
          isReconnecting: false,
          attempt: 0,
          maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
        });
      };

      ws.onopen = () => {
        if (this.socket === ws) {
          opened = true;
          this.stopConnectTimer?.();
          void recoverPendingMatches().catch(() => {});
          this.failedAttempts = 0;
          if (!waitsForRoomStatus) reportConnected();
          this.stopHeartbeat();
          const heartbeatIntervalMs = GAME_CONFIG.NETWORK.RECONNECT.HEARTBEAT_INTERVAL_MS;
          this.lastPongAt = Date.now();
          this.pingInterval = setInterval(() => {
            if (this.socket === ws && ws.readyState === WebSocket.OPEN) {
              if (this.heartbeatExpired()) {
                this.stopHeartbeat();
                try {
                  ws.close();
                } catch (_) {}
                return;
              }
              ws.send(JSON.stringify({ type: "PING" }));
            }
          }, heartbeatIntervalMs);

          const actionsToProcess = [...this.queuedActions];
          this.queuedActions = [];
          for (const queuedAction of actionsToProcess) {
            if (queuedAction) {
              this.sendAction(queuedAction);
            }
          }
        }
      };

      ws.onmessage = (event: MessageEvent) => {
        try {
          if (this.socket !== ws || this.isSessionSuperseded || !event?.data) return;
          const raw = typeof event.data === "string" ? event.data : event.data.toString();
          const data = parseAndValidatePacket(raw);
          if (!data) return;

          if (!this.clientType) {
            if (data.type === "ROOM_CLOSED" || data.status === "EMPTY" || data.status === "CLOSED") {
              this.endRoomSession();
              return;
            }
            if (data.status === "FINISHED" || data.state?.winner || data.type === "MATCH_OVER" ||
                data.type === "MATCH_ANNULLED" || data.type === "OPPONENT_LEFT") {
              // Сокет остаётся доступен для реванша, но F5 больше не возвращает на итоги.
              safeSessionStorage.removeItem("mp_session");
            } else if (data.type === "ROOM_STATUS" &&
                (data.status === "WAITING" || data.status === "READY_TO_START" || data.status === "PLAYING")) {
              if (data.mode) this.mode = data.mode;
              this.saveRoomSession();
            }
          }

          // Типизированные серверные события (пауза таймера, дисконнект, отказы и т.д.)
          // пробрасываются отдельным каналом, не ломая общий поток синхронизации состояния.
          const serverEvent = parseServerEvent(data);
          if (serverEvent) {
            this.lastServerEvent = serverEvent;
            this.emit("serverEvent", serverEvent);

            // Сессия замещена новой вкладкой: останавливаем автопереподключение,
            // иначе две вкладки будут бесконечно выбивать друг друга.
            if (serverEvent.type === "SESSION_SUPERSEDED") {
              this.clearRoomSession();
              this.isSessionSuperseded = true;
              this.reconnectAttempts = 0;
              if (this.reconnectTimeout) {
                clearTimeout(this.reconnectTimeout);
                this.reconnectTimeout = null;
              }
              this.stopHeartbeat();
              this.teardownVisibilityListener();
              this.emit("sessionSuperseded", { reason: serverEvent.reason });
              return;
            }
          }

          if (data.type === "PONG") {
            if (this.socket === ws) {
              this.lastPongAt = Date.now();
            }
            return;
          }

          if (data.type === "ERROR") {
            this.onError?.(data);
            this.onAction?.(data);
            if (this.socket === ws && (data.message === "MORSE_POOL_EXHAUSTED" ||
                (!this.clientType && ["ROOM_NOT_FOUND", "ROOM_CLOSED", "UNAUTHORIZED_SESSION",
                  "SESSION_CONFLICT", "SESSION_SUPERSEDED", "INVALID_MORSE_CODE", "ROOM_FULL",
                  "ROOM_IN_PROGRESS"].includes(data.message)))) {
              this.endRoomSession();
            }
            return;
          }

          if (data.type === "AUTH_TOKEN" && data.authToken) {
            this.authToken = data.authToken;
            if (!this.clientType) {
              if (data.hostToken) this.hostToken = data.hostToken;
              this.saveRoomSession();
            } else if (this.roomCode) {
              safeSessionStorage.setItem(`crime_city_auth_${this.roomCode}`, data.authToken);
            }
            return;
          }

          if (data.type === "MATCH_IDENTITY_REQUEST" && Number.isSafeInteger(data.round) && data.round >= 0) {
            if (this.socket === ws) {
              this.matchIdentityRound = data.round;
              this.sendMatchIdentity();
            }
            return;
          }

          if (data.type === "MATCH_RECOVERY") {
            if (this.socket === ws && typeof data.matchId === "string" &&
                /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.matchId) &&
                Number.isInteger(data.seatNo) && data.seatNo >= 0 && data.seatNo <= 99 &&
                typeof data.key === "string" && /^[A-Za-z0-9_-]{43}$/.test(data.key)) {
              this.activeMatchSeat = { matchId: data.matchId, seatNo: data.seatNo };
              const endpoint = new URL(ws.url);
              endpoint.protocol = endpoint.protocol === "wss:" ? "https:" : "http:";
              void rememberMatchSeat({
                endpoint: endpoint.origin,
                matchId: data.matchId,
                seatNo: data.seatNo,
                key: data.key,
                guest: typeof data.guest === "boolean" ? data.guest : this.recoveryGuest,
              }).catch(() => {});
            }
            return;
          }

          if (data.type === "PLAYER_DISCONNECTED") {
            this.onPlayerDisconnected?.(data);
            this.onAction?.(data);
            return;
          }

          if (data.type === "PLAYER_RECONNECTED") {
            this.onPlayerReconnected?.(data);
            this.onAction?.(data);
            return;
          }

          if (data.type === "SESSION_RESTORED") {
            this.lastSyncedState = data.gameState;
            this.lastSyncedStatus = data.status;
            if (data.role && data.role !== "SPECTATOR") {
              this.myRole = data.role;
            }
            this.onSessionRestored?.(data);
            if (data.gameState && isValidGameState(data.gameState)) {
              this.onSyncState?.(data.gameState, data.role, data.status);
            }
            this.onAction?.(data);
            return;
          }

          if (data.type === "STATE_UPDATE" || data.type === "STATE_SNAPSHOT" || data.type === "SYNC_STATE") {
            if (data.role && data.role !== "SPECTATOR") {
              this.myRole = data.role;
            }
            const nextState = data.state || data.gameState;
            if (nextState !== undefined && !isValidGameState(nextState)) {
              console.warn("[PartyService] Ignored malformed GameState payload");
              return;
            }
            this.lastSyncedState = nextState;
            this.lastSyncedStatus = data.status;
            if (data.status === "FINISHED" || nextState?.winner) {
              void recoverPendingMatches().catch(() => {});
            }
            if (data.morseCode) {
              this.morseCode = data.morseCode;
            }
            this.onSyncState?.(nextState, data.role, data.status);
            this.onStateUpdate?.(nextState, data.role, data.status);
            this.onAction?.(data);
            return;
          }

          if (data.type === "ROOM_STATUS") {
            if (waitsForRoomStatus && !receivedRoomStatus) {
              receivedRoomStatus = true;
              reportConnected();
            }
            if (data.morseCode) {
              this.morseCode = data.morseCode;
            }
            if (data.players && this.myClientId && data.players[this.myClientId]) {
              this.isHost = Boolean(data.players[this.myClientId].isHost);
              const assignedRole = data.players[this.myClientId].role;
              if (assignedRole && assignedRole !== "SPECTATOR") {
                this.myRole = assignedRole;
              }
            }
            this.onRoomStatus?.(data);
            return;
          }

          if (data.type === "ALL_PLAYERS_READY") {
            this.onAllPlayersReady?.();
            this.onAction?.(data);
            return;
          }

          if (data.type === "MATCH_OVER" || data.type === "MATCH_ANNULLED" || data.type === "OPPONENT_LEFT") {
            void recoverPendingMatches().catch(() => {});
          }

          if (data.type === "OPPONENT_LEFT") {
            this.onPresenceChanged?.(false);
            this.onAction?.(data);
            return;
          }

          this.onAction?.(data);
        } catch (err) {
          console.warn("[PartyService] Failed to parse message:", err);
        }
      };

      ws.onclose = (event) => {
        if (this.socket === ws) {
          this.stopConnectTimer?.();
          if (!opened && this.reconnectAttempts === 0) return this.failGateway();
          this.stopHeartbeat();
          this.socket = null;
          this.onPresenceChanged?.(false);
          if (!this.clientType && (event?.reason === "ROOM_CLOSED" || event?.reason === "ROOM_NOT_FOUND")) {
            this.endRoomSession();
            return;
          }
          if (!this.clientType && event?.reason === "SESSION_SUPERSEDED" && !this.isSessionSuperseded) {
            this.clearRoomSession();
            this.isSessionSuperseded = true;
            this.emit("sessionSuperseded", { reason: event.reason });
          }
          if (this.clientType === "TV_DISPLAY" && event?.code === 4001 && event.reason === "SESSION_SUPERSEDED") {
            this.isSessionSuperseded = true;
            this.onAction?.({ type: "ERROR", message: "SESSION_SUPERSEDED" });
          }

          if (
            !this.isExplicitDisconnect &&
            !this.isSessionSuperseded &&
            this.roomCode &&
            this.reconnectAttempts < GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS
          ) {
            this.reconnectAttempts++;
            this.onConnectionStateChange?.({
              isConnected: false,
              isReconnecting: true,
              attempt: this.reconnectAttempts,
              maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
            });
            const baseDelay = Math.max(1000, GAME_CONFIG.NETWORK.RECONNECT.INITIAL_DELAY_MS || 1000);
            const delay = Math.min(
              baseDelay * Math.pow(1.5, this.reconnectAttempts - 1),
              GAME_CONFIG.NETWORK.RECONNECT.MAX_DELAY_MS || 10000
            );
            this.reconnectTimeout = setTimeout(() => this.reconnectRoom(), delay);
          } else if (this.isSessionSuperseded) {
            // Замещённая сессия: сообщаем «не подключены» без попыток реконнекта.
            this.onConnectionStateChange?.({
              isConnected: false,
              isReconnecting: false,
              attempt: 0,
              maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
            });
          } else if (!this.isExplicitDisconnect) {
            this.onError?.({ type: "ERROR", message: "GATEWAY_UNAVAILABLE" });
            this.onConnectionStateChange?.({
              isConnected: false,
              isReconnecting: false,
              attempt: this.reconnectAttempts,
              maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
            });
          }
        }
      };

      ws.onerror = (err) => {
        if (this.socket !== ws) return;
        if (!opened && this.reconnectAttempts === 0) return this.failGateway();
        this.failedAttempts++;
        console.warn("[PartyService] WebSocket error:", err);
        if (this.roomCode && !this.isExplicitDisconnect) {
          this.onConnectionStateChange?.({
            isConnected: false,
            isReconnecting: true,
            attempt: Math.min(this.reconnectAttempts + 1, GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS),
            maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
          });
        }
      };
    } catch (err) {
      console.error("[PartyService] Connection failed:", err);
      this.failGateway();
    }
  }

  private failGateway(): void {
    this.closeConnection(false);
    this.onError?.({ type: "ERROR", message: "GATEWAY_UNAVAILABLE" });
  }

  private heartbeatExpired(): boolean {
    return Date.now() - this.lastPongAt >= GAME_CONFIG.NETWORK.RECONNECT.HEARTBEAT_INTERVAL_MS * 2;
  }

  private reconnectRoom(): void {
    if (!this.roomCode || this.isExplicitDisconnect || this.isSessionSuperseded ||
        this.socket?.readyState === WebSocket.CONNECTING) return;

    // Меняем только транспорт, сохраняя сессию, очередь и счётчик повторов.
    this.stopHeartbeat();
    this.closeSocket();
    this.reconnectAttempts = Math.max(1, this.reconnectAttempts);
    this.connect(this.roomCode, this.nick, this.isHost, this.mode, this.myClientId,
      this.clientType || undefined, this.isPrivate, this.morseCode || undefined);
  }

  ensureConnection(): void {
    if (!this.roomCode || this.isExplicitDisconnect || this.isSessionSuperseded) return;
    if ((this.clientType === "TV_DISPLAY" || this.clientType === "CONTROLLER") &&
        this.reconnectTimeout) return;

    if (this.socket?.readyState === WebSocket.OPEN && !this.heartbeatExpired()) {
      try {
        this.socket.send(JSON.stringify({ type: "PING" }));
        return;
      } catch (err) {
        console.warn("[PartyService] Ping failed on ensureConnection, reconnecting...", err);
      }
    }
    this.reconnectRoom();
  }

  private stopHeartbeat(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  disconnect(): void {
    this.closeConnection(true);
  }

  private closeConnection(leaveRoom: boolean): void {
    this.stopConnectTimer?.();
    this.isExplicitDisconnect = true;
    this.isSessionSuperseded = false;
    this.reconnectAttempts = 0;
    this.failedAttempts = 0;
    this.myRole = null;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.queuedActions = [];
    this.stopHeartbeat();
    this.lastPongAt = 0;
    this.teardownVisibilityListener();
    if (leaveRoom && this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        if (this.clientType !== "TV_DISPLAY") {
          this.socket.send(JSON.stringify({ type: "PLAYER_LEFT_EXPLICIT", senderClientId: this.myClientId }));
        }
      } catch (_) {}
    }
    this.closeSocket();
    if (leaveRoom) this.clearRoomSession();
    this.roomCode = "";
    this.morseCode = null;
    this.clientType = null;
    this.lastSyncedState = null;
    this.lastCommand = undefined;
    this.lastSyncedStatus = null;
    this.onPresenceChanged?.(false);
    this.onConnectionStateChange?.({
      isConnected: false,
      isReconnecting: false,
      attempt: 0,
      maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
    });
  }

  private closeSocket(): void {
    const ws = this.socket;
    if (!ws) return;
    this.socket = null;
    ws.onclose = ws.onerror = ws.onmessage = ws.onopen = null;
    try {
      ws.close();
    } catch (err) {
      console.warn("[PartyService] Error closing socket:", err);
    }
  }

  private recoveryGuest = false;
  activeMatchSeat: { matchId: string; seatNo: number } | null = null;

  setMatchIdentityToken(token: string | null, guest = !token): void {
    this.recoveryGuest = guest;
    if (this.matchIdentityToken === token) return;
    this.matchIdentityToken = token;
    this.sendMatchIdentity();
  }

  private sendMatchIdentity(): void {
    const socket = this.socket;
    if (this.matchIdentityRound === null || !socket || socket.readyState !== WebSocket.OPEN) return;
    const url = new URL(socket.url);
    const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const isPrivateLan = isLocalOrLanHostname(url.hostname);
    const isLocalStandaloneToken =
      this.matchIdentityToken === null || this.matchIdentityToken.startsWith("local_tok_");
    if (url.protocol !== "wss:" && !isLoopback && !(isPrivateLan && isLocalStandaloneToken)) return;
    try {
      socket.send(JSON.stringify({
        type: "MATCH_IDENTITY",
        round: this.matchIdentityRound,
        token: this.matchIdentityToken,
      }));
    } catch {
      // The next connection will receive a new identity request.
    }
  }

  sendAction(action: GameAction): void {
    // Stamp before buffering so a reconnect cannot silently move an action to another turn.
    if (!("actionId" in action || "requestId" in action || "idempotencyKey" in action)) {
      const expectedTurn = action.expectedTurn ?? (this.lastSyncedState ? this.lastSyncedState.turnCount ?? 0 : undefined);
      const body = JSON.stringify([action, expectedTurn]);
      const now = Date.now();
      if (!this.lastCommand || this.lastCommand.body !== body || now - this.lastCommand.at > 250) {
        this.lastCommand = { body, at: now, id: crypto.randomUUID?.() ?? now + "-" + Math.random() };
      }
      action = { ...action, actionId: this.lastCommand.id, expectedTurn };
    }
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        const payload = {
          action,
          ...action,
          senderClientId: this.myClientId,
        };
        this.socket.send(JSON.stringify(payload));
      } catch (err) {
        console.error("[PartyService] Failed to send action:", err);
      }
      return;
    }

    if (this.roomCode || (this.socket && (this.socket.readyState === WebSocket.CONNECTING || this.socket.readyState === WebSocket.CLOSING))) {
      if (this.queuedActions.length >= 20) {
        this.queuedActions.shift();
      }
      this.queuedActions.push(action);
      return;
    }

    if (this.socket && this.socket.readyState === WebSocket.CONNECTING) {
      console.warn("[PartyService] Socket is still connecting, action dropped:", action?.type);
    }
  }

  async verifyRoomMorse(roomCode: string, morse: string, targetParam: "roomCode" | "privateJoinId" = "roomCode"): Promise<{ ok: boolean; roomCode?: string; error?: string }> {
    const cleanMorse = morse.replace(/[•\.]/g, ".").replace(/[—–\-]/g, "-").replace(/[^.\-]/g, "");
    const isTestEnv =
      (typeof process !== "undefined" && (Boolean(process.env?.VITEST) || process.env?.NODE_ENV === "test")) ||
      import.meta.env?.MODE === "test" ||
      Boolean(import.meta.env?.VITEST);
    if (!import.meta.env.PROD && isTestEnv && targetParam === "roomCode") {
      try {
        const { publicRoomsRegistry, roomToMorseRegistry } = await import("../server/index");
        const meta = publicRoomsRegistry.get(roomCode);
        const expected = roomToMorseRegistry.get(roomCode) || meta?.morseCode;
        if (expected && expected === cleanMorse) {
          return { ok: true, roomCode };
        }
        const { MOCK_PRIVATE_ROOM_PASSWORDS } = await import("./mockRooms");
        if (MOCK_PRIVATE_ROOM_PASSWORDS[roomCode] && MOCK_PRIVATE_ROOM_PASSWORDS[roomCode] === cleanMorse) {
          return { ok: true, roomCode };
        }
        return { ok: false, error: "INVALID_MORSE_CODE" };
      } catch (_) {}
    }

    if (import.meta.env.DEV && targetParam === "roomCode") {
      try {
        const { MOCK_PRIVATE_ROOM_PASSWORDS } = await import("./mockRooms");
        if (MOCK_PRIVATE_ROOM_PASSWORDS[roomCode] && MOCK_PRIVATE_ROOM_PASSWORDS[roomCode] === cleanMorse) {
          return { ok: true, roomCode };
        }
      } catch (_) {}
    }

    const { httpProtocol, host } = this.resolveEndpoints();
    try {
      const query = new URLSearchParams({ action: "verify_morse", [targetParam]: roomCode, morse: cleanMorse });
      const url = `${httpProtocol}//${host}/parties/main/main?${query}`;
      return await this.gatewayJson(url);
    } catch {
      return { ok: false, error: "GATEWAY_UNAVAILABLE" };
    }
  }

  async fetchPublicRooms(): Promise<any[]> {
    const { httpProtocol, host } = this.resolveEndpoints();
    try {
      const rooms: unknown = await this.gatewayJson(`${httpProtocol}//${host}/parties/lobby/main?action=list`, true);
      if (!Array.isArray(rooms)) throw new Error("Invalid room list response");
      return rooms;
    } catch (cause) {
      throw new Error("Room list unavailable", { cause });
    }
  }

  private matchmakingSocket: WebSocket | null = null;
  private matchmakingTicketId: string | null = null;

  startMatchmaking(
    options: {
      mode: string;
      nickname: string;
      rank?: string;
      mmr?: number;
      bet?: number;
    },
    onEvent: (event: {
      type: "QUEUE_TICKET" | "MATCH_FOUND" | "QUEUE_LEFT" | "ERROR";
      payload?: any;
    }) => void
  ): () => void {
    if (this.matchmakingSocket) {
      this.stopTicketTimer?.();
      try {
        const previous = this.matchmakingSocket;
        this.matchmakingSocket = null;
        previous.close();
      } catch (_) {}
      this.matchmakingSocket = null;
    }

    const { wsProtocol, host } = this.resolveEndpoints();
    const wsUrl = new URL(`${wsProtocol}//${host}`);
    wsUrl.pathname = "/parties/matchmaker/default";
    const url = wsUrl.toString();

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      onEvent({ type: "ERROR", payload: err });
      return () => {};
    }
    this.matchmakingSocket = ws;
    const finish = () => {
      stopTimer();
      if (this.matchmakingSocket !== ws) return false;
      this.matchmakingSocket = null;
      this.matchmakingTicketId = null;
      return true;
    };
    const fail = () => {
      if (!finish()) return;
      ws.close();
      onEvent({ type: "ERROR", payload: { message: "GATEWAY_UNAVAILABLE" } });
    };
    // После выдачи билета ожидание соперника не ограничено таймаутом подключения.
    const stopTimer = this.watchGateway(host, CONNECT_TIMEOUT_MS, fail);
    this.stopTicketTimer = stopTimer;

    const clientId = this.myClientId || `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    ws.onopen = () => {
      if (this.matchmakingSocket !== ws) return;
      try {
        ws.send(
          JSON.stringify({
            type: "JOIN_QUEUE",
            payload: {
              clientId,
              nickname: options.nickname || "Агент",
              rank: options.rank || "СТАЖЁР",
              mmr: options.mmr,
              mode: options.mode,
              bet: options.bet || DEFAULT_BET,
            },
          })
        );
      } catch { fail(); }
    };

    ws.onmessage = (event) => {
      if (this.matchmakingSocket !== ws) return;
      try {
        if (!event || !event.data) return;
        const raw = typeof event.data === "string" ? event.data : event.data.toString();
        if (raw.length > 512 * 1024) return;
        const msg = JSON.parse(raw);
        if (!msg || typeof msg !== "object" || Array.isArray(msg) || !isValidPacketType(msg.type)) {
          return;
        }
        if (msg.type === "QUEUE_TICKET") {
          stopTimer();
          this.matchmakingTicketId = msg.payload?.ticketId || null;
          onEvent({ type: "QUEUE_TICKET", payload: msg.payload });
        } else if (msg.type === "MATCH_FOUND") {
          finish();
          ws.close();
          onEvent({ type: "MATCH_FOUND", payload: msg.payload });
        } else if (msg.type === "QUEUE_LEFT" || msg.type === "ERROR") {
          finish();
          ws.close();
          onEvent({ type: msg.type, payload: msg.payload });
        }
      } catch (e) {
        console.warn("[PartyService] Matchmaker parse error:", e);
      }
    };

    ws.onerror = fail;
    ws.onclose = fail;

    return () => {
      const ticketId = this.matchmakingTicketId;
      if (!finish()) return;
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "LEAVE_QUEUE", payload: { ticketId } }));
        } catch { /* Сокет уже закрывается. */ }
      }
      ws.close();
    };
  }
}

export const partyService = new PartyService();
