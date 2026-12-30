import { DEFAULT_BET, MAX_ONLINE_AGENTS, TURN_TIME_LIMIT_MS } from "../constants/gameRules";
import { GAME_MODES } from "../constants/gameMeta";
import type { GameModeType, GameState, Role } from "../types/game";
import type { ClientDeviceType } from "../types/multiplayer";
import { createInitialState, didAdvanceTurn } from "../utils/gameLogic";
import { gameReducer } from "../utils/gameReducer";
import { guestRegistry } from "../utils/guestManager";
import { normalizeMorse } from "../utils/morse";
import { sanitizePlayerName, validatePlayerName } from "../utils/nameFilter";
import { PROHIBITED_ACTIONS, validateAction } from "./actionValidation";
import { buildCorsHeaders, buildPreflightResponse, resolveAllowedOrigins } from "./cors";
import {
  generateUniqueMorseCode,
  listNetworkRooms,
  maskPrivateMorseCandidate,
  morseToRoomRegistry,
  morseToRoomsRegistry,
  publicRoomsRegistry,
  resolveRoomByPin,
  resolveRoomsByMorse,
  roomToMorseRegistry,
  refreshHostListing,
  unregisterRoom,
} from "./lobby";
import {
  beginMatch as beginMatchImpl,
  claimMatch as claimMatchImpl,
  finishMatch as finishMatchImpl,
  logFailure,
  handleChangeSettings,
  handleInitRoom,
  handlePlayerLeftExplicit,
  handlePlayerReady,
  startReadyOnlineMatch,
  handleRestartFlow,
  handleStartMatch,
  pickRandomSpyIdentity,
  prepareIdentity as prepareIdentityImpl,
  recoverMatch as recoverMatchImpl,
  requestIdentity as requestIdentityImpl,
  sendRecovery as sendRecoveryImpl,
} from "./matchLifecycle";
import type { MatchIdentity, MatchResult, MatchResultStore, VerifyMatchIdentity } from "./matchResults";
import { createPartykitSupabaseAdapters } from "./partykitSupabase";
import { getClientIpFromRequest, SlidingWindowRateLimiter } from "./rateLimit";
import {
  broadcastRaw as broadcastRawImpl,
  broadcastState as broadcastStateImpl,
  broadcastStatus as broadcastStatusImpl,
  getRoomConnections,
  maskRoomStateForPlayer,
  maskRoomStateForTv,
  notifyTvDisplaysOfRejection as notifyTvDisplaysOfRejectionImpl,
  remainingTurnMs as remainingTurnMsImpl,
  type RoomContext,
  type TurnTimerState,
} from "./roomBroadcast";
import {
  applyTurnAction,
  duelRemainingMs,
  clearTurnTimer as clearTurnTimerImpl,
  closeRoomResources,
  DISCONNECT_GRACE_PERIOD_MS,
  EMPTY_ROOM_MS,
  handleDualDisconnectTimeout as handleDualDisconnectTimeoutImpl,
  handleIndividualGraceTimeout as handleIndividualGraceTimeoutImpl,
  pauseTurnTimer as pauseTurnTimerImpl,
  resumeTurnTimer as resumeTurnTimerImpl,
  scheduleDisconnectGrace,
  startDualDisconnect,
  startTurnTimer as startTurnTimerImpl,
  touchHeartbeat,
} from "./roomTimers";
import { safeJsonParse } from "./safeJsonParse";
import {
  closeTvLobby as closeTvLobbyImpl,
  handleLinePreview,
  handleTvControlAction,
  handleTvDisplayConnect,
  TV_CONTROL_ACTIONS,
} from "./tvHandlers";

export { PROHIBITED_ACTIONS, isActionAllowedForMode } from "./actionValidation";
export { maskStateForPlayer } from "./stateMasking";
export { safeJsonParse } from "./safeJsonParse";
export type { ClientDeviceType };
export {
  publicRoomsRegistry,
  morseToRoomRegistry,
  morseToRoomsRegistry,
  roomToMorseRegistry,
  generateUniqueMorseCode,
  resolveRoomsByMorse,
  resolveRoomByMorse,
  resolveRoomByPin,
  unregisterRoom,
  maskPrivateRoomMeta,
  maskPrivateMorseCandidate,
} from "./lobby";
export type { MorseCandidate, PublicRoomMeta } from "./lobby";
export { normalizeMorse };
export { EMPTY_ROOM_MS, DISCONNECT_GRACE_PERIOD_MS };
export { pickRandomSpyIdentity };

const CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const FORBIDDEN_CLIENT_IDS = new Set(["__proto__", "constructor", "prototype"]);

function isValidClientId(value: unknown): value is string {
  return typeof value === "string" && CLIENT_ID_PATTERN.test(value) && !FORBIDDEN_CLIENT_IDS.has(value);
}

const TV_ALLOWED_ACTIONS = [
  "START_MATCH",
  "CHANGE_SETTINGS",
  "TV_CONFIRM_RESTART",
  "TV_EXIT_TO_LOBBY",
  "TV_CLOSE_LOBBY",
  "TV_TOGGLE_PAUSE",
  "TV_TOGGLE_MUTE",
];

const SYSTEM_ACTIONS = [
  "PING",
  "INIT",
  "INIT_ROOM",
  "CREATE_ROOM",
  "PLAYER_LEFT_EXPLICIT",
  "PLAYER_READY",
  "PLAYER_UNREADY",
  "REQUEST_RESTART",
  "REJECT_RESTART",
  "CONFIRM_RESTART",
  "CHANGE_SETTINGS",
  "START_MATCH",
  "TV_TOGGLE_PAUSE",
  "TV_TOGGLE_MUTE",
  "TV_CONFIRM_RESTART",
  "TV_EXIT_TO_LOBBY",
  "TV_CLOSE_LOBBY",
];

export interface PlayerInfo {
  clientId: string;
  nickname: string;
  isHost: boolean;
  role: Role;
  connectionId: string;
  clientType: ClientDeviceType;
  authToken?: string;
  /**
   * Кластер 3: предыдущий authToken, который ещё принимается в течение
   * окна совместимости после ротации (см. AUTH_TOKEN_ROTATION_GRACE_MS).
   */
  previousAuthToken?: string;
  /** Метка (Date.now()) истечения окна совместимости предыдущего токена. */
  previousAuthTokenExpiresAt?: number;
  matchIndex?: number;
  isDisconnected?: boolean;
  isBackground?: boolean;
  /**
   * SEC-NET-06: монотонно растущий номер привязки сессии к сокету.
   * Инкрементируется при каждом (re)bind соединения, чтобы отсечь
   * устаревшие события onClose от замещённых сокетов.
   */
  sessionEpoch?: number;
}

export interface ServerRoomState {
  status: "EMPTY" | "WAITING" | "READY_TO_START" | "PLAYING" | "FINISHED";
  players: Record<string, PlayerInfo>;
  tvDisplays: Record<string, { clientId: string; connectionId: string }>;
  gameState: GameState | null;
  mode: GameModeType;
  readyClients: Set<string>;
  roleDistribution?: "RANDOM" | "HOST_KILLER" | "HOST_DETECTIVE";
  isPassAndPlay?: boolean;
  isPrivate?: boolean;
  hostToken?: string | null;
  /**
   * E-4: предыдущий hostToken, который ещё принимается в течение окна
   * совместимости после ротации (см. HOST_TOKEN_ROTATION_GRACE_MS).
   */
  previousHostToken?: string | null;
  /** Метка (Date.now()) истечения окна совместимости предыдущего hostToken. */
  previousHostTokenExpiresAt?: number;
  restartRequestedBy?: string | null;
  pendingRematchMode?: string | null;
  bet?: number;
}

// Мгновенная диспетчеризация без искусственных задержек (устранение defer(50ms))
const defer = (fn: () => void) => {
  try {
    fn();
  } catch (error) {
    logFailure("DEFERRED_TASK_FAILED", { error });
  }
};

/**
 * Кластер 3: окно совместимости, в течение которого после ротации authToken
 * сервер продолжает принимать предыдущий токен (защита от гонок при реконнекте).
 */
export const AUTH_TOKEN_ROTATION_GRACE_MS = 60_000;

/**
 * E-4: окно совместимости, в течение которого после ротации hostToken
 * сервер продолжает принимать предыдущий hostToken при восстановлении хоста.
 */
export const HOST_TOKEN_ROTATION_GRACE_MS = 60_000;

/** Генерация криптостойкого токена сессии с fallback для окружений без crypto.randomUUID. */
const generateAuthToken = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `auth_${Date.now()}_${Math.random().toString(36).substring(2)}${Math.random().toString(36).substring(2)}`;

export default class GameRoomServer implements RoomContext {
  room: any;
  state: ServerRoomState;
  isTvParty = false;
  tvSessionToken?: string;
  tvLobbyDisconnectTimer?: ReturnType<typeof setTimeout>;
  tvLobbyClosed = false;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  dualDisconnectTimer: ReturnType<typeof setTimeout> | null = null;
  dualDisconnectStartedAt: number | null = null;
  matchStartedAt: number | null = null;
  matchFormat?: MatchResult["format"];
  rematchReady = false;
  matchId?: string;
  seats = new Map<PlayerInfo, { seatNo: number; key: string; keyHash: string; role: Role; profileId?: string; guest?: boolean }>();
  identityRound = 0;
  readonly identities = new WeakMap<PlayerInfo, {
    round: number;
    epoch: number | undefined;
    controller: AbortController;
    identity?: MatchIdentity;
  }>();
  readonly resultRetryDelays = [1000, 2000, 4000] as const;
  finalizing = false;
  get hasPendingResult(): boolean {
    return this.finalizing && !this.disposed;
  }
  disposed = false;
  commitTimer?: ReturnType<typeof setTimeout>;
  private wsRateLimiter = new SlidingWindowRateLimiter(30, 1000);
  private resolveRateLimiter = new SlidingWindowRateLimiter(10, 10_000);
  private matchRecoveryRateLimiter = new SlidingWindowRateLimiter(30, 10_000);
  turnTimerState: TurnTimerState = {
    role: null,
    remainingMs: 0,
    timer: null,
    startedAt: 0,
    totalDurationMs: TURN_TIME_LIMIT_MS,
    isPaused: false,
  };

  /** Ручная пауза ТВ-хоста (отдельно от технической паузы при отключении игрока). */
  pausedByTv = false;
  private processedActionIds: string[] = [];
  private readonly actorIds = new WeakMap<PlayerInfo, number>();
  private nextActorId = 0;
  readonly singleStateConnections = new Set<string>();
  readonly heartbeats = new Map<string, ReturnType<typeof setTimeout>>();
  readonly resultStore?: MatchResultStore;
  readonly verifyIdentity?: VerifyMatchIdentity;

  constructor(room: any, resultStore?: MatchResultStore, verifyIdentity?: VerifyMatchIdentity) {
    this.room = room;
    // В PartyKit Cloud конструктор вызывается с одним аргументом `room`:
    // автоматически подхватываем Supabase из `room.env` без node:sqlite.
    const partykitAdapters =
      resultStore === undefined || verifyIdentity === undefined
        ? createPartykitSupabaseAdapters(
            (room?.env ?? null) as Record<string, unknown> | null,
            room?.storage
          )
        : {};
    this.resultStore = resultStore ?? partykitAdapters.resultStore;
    this.verifyIdentity = verifyIdentity ?? partykitAdapters.verifyIdentity;
    this.state = {
      status: "EMPTY",
      players: {},
      tvDisplays: {},
      gameState: null,
      mode: "MANIAC_VS_OPERATIVE",
      readyClients: new Set(),
      isPassAndPlay: false,
      bet: DEFAULT_BET,
    };
  }

  getMaxPlayersForMode(mode: GameModeType): number {
    if (mode === "SECRET_SERVICE") return MAX_ONLINE_AGENTS;
    return 2;
  }

  startTurnTimer(role: Role, durationMs: number = TURN_TIME_LIMIT_MS): void {
    startTurnTimerImpl(this, role, durationMs);
  }

  pauseTurnTimer(): void {
    pauseTurnTimerImpl(this);
  }

  resumeTurnTimer(): void {
    resumeTurnTimerImpl(this);
  }

  clearTurnTimer(): void {
    clearTurnTimerImpl(this);
  }

  getRoomCode(): string {
    const raw = String(this.room?.id || "room");
    return (
      raw
        .replace(/^.*(?:\/party\/|\/parties\/[^\/]+\/)/, "")
        .replace(/^\/+|\/+$/g, "")
        .split("/")
        .pop() || "room"
    );
  }

  getMorseCode(): string {
    const roomCode = this.getRoomCode();
    if (!this.isTvParty && (this.state.status === "PLAYING" || this.state.status === "FINISHED")) return "";
    let code = roomToMorseRegistry.get(roomCode);
    if (!code) {
      code = generateUniqueMorseCode(morseToRoomRegistry);
      if (!code) return "";
      roomToMorseRegistry.set(roomCode, code);
      morseToRoomRegistry.set(code, roomCode);
      let set = morseToRoomsRegistry.get(code);
      if (!set) {
        set = new Set<string>();
        morseToRoomsRegistry.set(code, set);
      }
      set.add(roomCode);
    }
    return code;
  }

  reserveMorseCode(conn: any): string {
    const code = this.getMorseCode();
    if (!code) {
      try {
        conn.send(JSON.stringify({ type: "ERROR", message: "MORSE_POOL_EXHAUSTED" }));
      } finally {
        conn.close();
      }
    }
    return code;
  }

  beginMatch(online = false): void {
    beginMatchImpl(this, online);
  }

  requestIdentity(conn: { send(message: string): void }): void {
    requestIdentityImpl(this, conn);
  }

  sendRecovery(conn: { send(message: string): void }, player: PlayerInfo): void {
    sendRecoveryImpl(this, conn, player);
  }

  playerIndex(clientId: string): number {
    const player = Object.prototype.hasOwnProperty.call(this.state.players, clientId) ? this.state.players[clientId] : undefined;
    return player?.matchIndex ?? (player ? this.seats.get(player)?.seatNo : undefined) ?? Object.keys(this.state.players).indexOf(clientId);
  }

  ownsTurn(clientId: string): boolean {
    const game = this.state.gameState;
    if (!game || !Object.prototype.hasOwnProperty.call(this.state.players, clientId)) return false;
    if (this.isTvParty && this.state.isPassAndPlay) return true;
    return game.mode === "SECRET_SERVICE"
      ? this.playerIndex(clientId) === (game.activeSpyIndex ?? 0)
      : game.currentTurn === this.state.players[clientId].role;
  }

  finishMatch(nextState: GameState | null, reason: string, publish: () => void, abandoned?: PlayerInfo): void {
    finishMatchImpl(this, nextState, reason, publish, abandoned);
  }

  async onRequest(req: Request, nodeClientIp?: string): Promise<Response> {
    // SEC-ENV-02: cross-origin разрешён только доверенным origins (ALLOWED_ORIGINS).
    const allowedOrigins = resolveAllowedOrigins(
      ((this as any).env ?? this.room?.env ?? null) as Record<string, unknown> | null
    );
    const preflightResponse = buildPreflightResponse(req, allowedOrigins);
    if (preflightResponse) return preflightResponse;

    const corsHeaders = buildCorsHeaders(req.headers.get("origin"), allowedOrigins);
    const url = new URL(req.url);
    if (url.pathname === "/parties/main/match-result" || url.pathname === "/parties/main/match-result/claim") {
      const clientIp = getClientIpFromRequest(req, nodeClientIp);
      if (!this.matchRecoveryRateLimiter.allow(clientIp)) {
        return new Response(JSON.stringify({ ok: false, error: "RATE_LIMITED" }), {
          status: 429,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      return url.pathname === "/parties/main/match-result"
        ? recoverMatchImpl(this, req, url, corsHeaders)
        : claimMatchImpl(this, req, url, corsHeaders);
    }

    if (url.searchParams.get("action") === "verify_morse") {
      const clientIp = getClientIpFromRequest(req);
      if (!this.resolveRateLimiter.allow(clientIp)) {
        return new Response(JSON.stringify({ ok: false, error: "RATE_LIMITED" }), {
          status: 429,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      const privateJoinId = url.searchParams.get("privateJoinId");
      const roomCode = url.searchParams.get("roomCode");
      const targetMeta = privateJoinId
        ? Array.from(publicRoomsRegistry.values()).find(
            (room) => room.isPrivate && room.status === "WAITING" && room.privateJoinId === privateJoinId
          )
        : roomCode ? publicRoomsRegistry.get(roomCode) : undefined;
      const targetRoomCode = targetMeta && resolveRoomByPin(targetMeta.roomCode);
      const submittedMorse = normalizeMorse(url.searchParams.get("morse") || "");
      const expectedMorse = targetRoomCode
        ? roomToMorseRegistry.get(targetRoomCode) || targetMeta?.morseCode
        : null;

      if (targetMeta && expectedMorse && normalizeMorse(expectedMorse) === submittedMorse) {
        return new Response(JSON.stringify({ ok: true, roomCode: targetRoomCode }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      return new Response(JSON.stringify({ ok: false, error: "INVALID_MORSE_CODE" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Резолв комнат по короткому Морзе-позывному или цифровому PIN-коду (TASK-NET-002)
    const isResolveRequest =
      url.pathname.endsWith("/resolve") ||
      url.pathname.includes("/resolve") ||
      url.searchParams.get("action") === "resolve" ||
      url.searchParams.has("morse") ||
      url.searchParams.has("code") ||
      url.searchParams.has("pin");

    if (isResolveRequest) {
      const clientIp = getClientIpFromRequest(req);
      if (!this.resolveRateLimiter.allow(clientIp)) {
        return new Response(JSON.stringify({ ok: false, error: "RATE_LIMITED" }), {
          status: 429,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      const rawMorse = url.searchParams.get("morse") || url.searchParams.get("code") || "";
      const rawPin = url.searchParams.get("pin") || url.searchParams.get("room") || "";

      if (rawMorse) {
        const candidates = resolveRoomsByMorse(rawMorse);
        if (candidates.length === 1) {
          const single = candidates[0];
          const base = {
            ok: true,
            disambiguation: false,
            hostName: single.hostName,
            mode: single.mode,
            status: single.status,
            playersCount: single.playersCount,
            maxPlayers: single.maxPlayers,
          };
          const isTvController = url.searchParams.get("clientType") === "CONTROLLER" &&
            publicRoomsRegistry.get(single.roomCode)?.isTvParty;
          const payload = single.isPrivate && !isTvController
            ? { ...base, isPrivate: true }
            : { ...base, roomCode: single.roomCode, morseCode: normalizeMorse(rawMorse) };
          return new Response(JSON.stringify(payload), {
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        }

        if (candidates.length > 1) {
          return new Response(
            JSON.stringify({
              ok: true,
              disambiguation: true,
              morseCode: candidates.some((c) => c.isPrivate)
                ? undefined
                : normalizeMorse(rawMorse),
              candidates: candidates.map(maskPrivateMorseCandidate),
            }),
            { headers: { "Content-Type": "application/json", ...corsHeaders } }
          );
        }
      }

      if (rawPin) {
        const foundRoomCode = resolveRoomByPin(rawPin);
        if (foundRoomCode) {
          const roomMeta = publicRoomsRegistry.get(foundRoomCode)!;
          const morseCode = roomToMorseRegistry.get(foundRoomCode);
          const base = {
            ok: true,
            disambiguation: false,
            hostName: roomMeta?.hostName || "Хост",
            mode: roomMeta?.mode || "MANIAC_VS_OPERATIVE",
            status: roomMeta?.status || "WAITING",
            playersCount: roomMeta?.playersCount || 0,
            maxPlayers: roomMeta.maxPlayers,
          };
          const payload = roomMeta?.isPrivate
            ? { ...base, isPrivate: true }
            : { ...base, roomCode: foundRoomCode, morseCode: morseCode || null };
          return new Response(JSON.stringify(payload), {
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        }
      }

      return new Response(
        JSON.stringify({
          ok: false,
          error: "ROOM_NOT_FOUND",
          message: "Комната с данным позывным или кодом не найдена.",
        }),
        { status: 404, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const isRoomsListRequest =
      url.pathname.endsWith("/rooms") ||
      url.pathname.endsWith("/rooms/") ||
      url.pathname.includes("/lobby") ||
      url.searchParams.get("action") === "list";

    const rooms = listNetworkRooms(isRoomsListRequest);
    return new Response(JSON.stringify(rooms), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  onConnect(conn: any, ctx: { request: Request }): void {
    if (this.disposed) {
      conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_NOT_FOUND" }));
      conn.close();
      return;
    }
    touchHeartbeat(this, conn);
    try {
      const url = new URL(ctx.request?.url || "", "http://localhost");
      if (url.searchParams.get("stateFormat") === "single") this.singleStateConnections.add(conn.id);
      const rawClientId = url.searchParams.get("clientId") || conn.id;
      if (!isValidClientId(rawClientId)) {
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "INVALID_CLIENT_ID" }));
          conn.close(1008, "INVALID_CLIENT_ID");
        } catch (_err) {}
        return;
      }
      const clientId = rawClientId;
      const incomingNickname = url.searchParams.get("nickname") || "Игрок";
      const isHost = url.searchParams.get("isHost") === "true";
      const isPrivate = url.searchParams.get("isPrivate") === "true";
      const requestedMode = url.searchParams.get("mode") as GameModeType;
      const mode = Object.values(GAME_MODES).includes(requestedMode) ? requestedMode : "MANIAC_VS_OPERATIVE";
      const randomRoles = url.searchParams.get("randomRoles") === "true";
      const clientType = (url.searchParams.get("clientType") as ClientDeviceType) || "PLAYER";
      // Настройка стола задаёт цену места. Выплата рассчитывается отдельно по журналу списаний.
      const rawBet = Number(url.searchParams.get("bet"));
      const incomingBet = Number.isSafeInteger(rawBet) && rawBet > 0 && rawBet <= Math.floor(10_000 / this.getMaxPlayersForMode(mode)) ? rawBet : DEFAULT_BET;
      const roomCode = this.getRoomCode();

      let incomingAuthToken = url.searchParams.get("authToken");
      if (url.searchParams.get("restoreOnly") === "true" &&
          (!Object.prototype.hasOwnProperty.call(this.state.players, clientId) || !incomingAuthToken || this.state.status === "FINISHED")) {
        conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_NOT_FOUND" }));
        conn.close();
        return;
      }
      if (this.state.isPrivate && !this.isTvParty) {
        const expectedMorse = normalizeMorse(
          roomToMorseRegistry.get(roomCode) || this.getMorseCode() || ""
        );
        const incomingMorse = normalizeMorse(url.searchParams.get("morse") || "");
        const hasValidMorse = Boolean(expectedMorse) && incomingMorse === expectedMorse;
        const hasValidParticipantToken = Boolean(
          incomingAuthToken &&
            (this.isValidHostToken(incomingAuthToken) ||
              Object.values(this.state.players).some((p) =>
                this.isValidAuthToken(p, incomingAuthToken)
              ))
        );
        const hasValidTvToken = clientType === "TV_DISPLAY" && this.tvSessionToken &&
          incomingAuthToken === this.tvSessionToken;
        if (!hasValidMorse && !hasValidParticipantToken && !hasValidTvToken) {
          try {
            conn.send(JSON.stringify({ type: "ERROR", message: "INVALID_MORSE_CODE" }));
            conn.close();
          } catch (_err) {}
          console.warn(
            `[GameRoomServer] Access denied to private room ${roomCode}: missing or invalid morse code / auth token.`
          );
          return;
        }
      }

      const chooseNickname = () => {
        const busyNames = Object.values(this.state.players).map(p => p.nickname);
        const name = validatePlayerName(incomingNickname).isValid ? sanitizePlayerName(incomingNickname) : "";
        return name && !busyNames.includes(name) ? name : guestRegistry.generateCallsign(busyNames);
      };

      const returningTvWithoutRoom = clientType === "TV_DISPLAY" && incomingAuthToken &&
        !this.tvSessionToken && Object.keys(this.state.players).length === 0;
      if (this.tvLobbyClosed || returningTvWithoutRoom) {
        conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_NOT_FOUND" }));
        conn.close();
        return;
      }

      if (clientType === "TV_DISPLAY") {
        handleTvDisplayConnect(this, conn, {
          clientId,
          roomCode,
          incomingAuthToken,
          mode,
          nickname: chooseNickname(),
          incomingBet,
          generateAuthToken,
          defer,
        });
        return;
      }

      // Повторное подключение игрока: поиск по clientId или по authToken
      let existingPlayerId: string | null = null;
      if (Object.prototype.hasOwnProperty.call(this.state.players, clientId)) {
        existingPlayerId = clientId;
      } else if (incomingAuthToken) {
        const matchByToken = Object.values(this.state.players).find((p) =>
          this.isValidAuthToken(p, incomingAuthToken)
        );
        if (matchByToken) {
          existingPlayerId = matchByToken.clientId;
        }
      }

      const incomingHostTokenParam = url.searchParams.get("hostToken") || "";
      if (!existingPlayerId && incomingHostTokenParam) {
        if (this.isValidHostToken(incomingHostTokenParam)) {
          const hostEntry = Object.values(this.state.players).find((p) => p.isHost);
          if (hostEntry) {
            existingPlayerId = hostEntry.clientId;
            incomingAuthToken = incomingAuthToken || hostEntry.authToken || null;
          }
        } else if (Object.values(this.state.players).some((p) => p.isHost)) {
          try {
            conn.send(JSON.stringify({ type: "ERROR", message: "UNAUTHORIZED_SESSION" }));
            conn.close();
          } catch (_err) {}
          return;
        }
      }

      if (incomingAuthToken && Object.prototype.hasOwnProperty.call(this.state.players, clientId)) {
        const tokenOwner = Object.values(this.state.players).find((p) =>
          this.isValidAuthToken(p, incomingAuthToken)
        );
        if (tokenOwner && tokenOwner.clientId !== clientId) {
          try {
            conn.send(JSON.stringify({ type: "ERROR", message: "SESSION_CONFLICT" }));
            conn.close();
          } catch (_err) {}
          console.warn(
            `[GameRoomServer] SESSION_CONFLICT in room ${roomCode}: token owner ${tokenOwner.clientId} != requested clientId ${clientId}.`
          );
          return;
        }
      }

      if (existingPlayerId) {
        this.reconnectExistingPlayer(
          conn,
          existingPlayerId,
          clientId,
          clientType,
          roomCode,
          incomingAuthToken,
          incomingHostTokenParam
        );
        return;
      }

      if (this.tvLobbyDisconnectTimer) {
        conn.send(JSON.stringify({ type: "ERROR", message: "TV_LOBBY_UNAVAILABLE" }));
        conn.close();
        return;
      }

      if (this.state.status === "PLAYING" || this.state.status === "FINISHED") {
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_IN_PROGRESS" }));
          conn.close();
        } catch (_err) {}
        console.warn(
          `[GameRoomServer] Connection rejected during ${this.state.status}: no active player session for room ${roomCode}.`
        );
        return;
      }

      const activePlayersCount = Object.keys(this.state.players).length;
      if (!isHost && activePlayersCount === 0 && Object.keys(this.state.tvDisplays).length === 0) {
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_NOT_FOUND" }));
          conn.close();
        } catch (_err) {}
        return;
      }

      const maxPlayersForMode = this.getMaxPlayersForMode(this.state.mode);
      if (activePlayersCount >= maxPlayersForMode) {
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_FULL" }));
          conn.close();
        } catch (_err) {}
        console.warn(`[GameRoomServer] Connection rejected: room ${roomCode} is full (${activePlayersCount}/${maxPlayersForMode}).`);
        return;
      }

      const nickname = chooseNickname();
      const hostTokenFromQuery = url.searchParams.get("hostToken") || incomingAuthToken || "";
      const hasValidHostToken = this.isValidHostToken(hostTokenFromQuery);
      const isAuthorizedHost = !this.isTvParty && (activePlayersCount === 0 || hasValidHostToken);

      if (isAuthorizedHost) {
        const morseCode = this.reserveMorseCode(conn);
        if (!morseCode) return;
        const authToken = generateAuthToken();
        const hostToken = hasValidHostToken
          ? this.rotateHostToken()
          : (this.state.hostToken = authToken);
        this.state.mode = mode;
        this.state.status = "WAITING";
        this.state.players[clientId] = {
          clientId,
          nickname,
          isHost: true,
          role: "KILLER",
          connectionId: conn.id,
          clientType,
          authToken,
          sessionEpoch: 1,
        };
        try {
          conn.send(JSON.stringify({ type: "AUTH_TOKEN", authToken, hostToken, clientId }));
        } catch (_err) {}
        this.requestIdentity(conn);
        if (!this.isTvParty) this.state.isPrivate = isPrivate;
        this.state.bet = incomingBet;
        if (!this.isTvParty) publicRoomsRegistry.set(roomCode, {
          roomCode,
          morseCode,
          mode,
          hostName: nickname,
          status: "WAITING",
          playersCount: activePlayersCount + 1,
          maxPlayers: this.getMaxPlayersForMode(mode),
          bet: incomingBet,
          isPrivate,
          privateJoinId: isPrivate ? (publicRoomsRegistry.get(roomCode)?.privateJoinId ?? generateAuthToken()) : undefined,
          updatedAt: Date.now(),
        });
        defer(() => {
          this.broadcastStatus();
        });
      } else {
        const players = Object.values(this.state.players);
        const hostPlayer = players.find((player) => player.isHost) ?? players[0];
        const distribution = this.state.roleDistribution ?? (randomRoles ? "RANDOM" : "HOST_KILLER");
        const hostIsKiller = distribution === "RANDOM" ? Math.random() < 0.5 : distribution === "HOST_KILLER";
        if (hostPlayer) {
          hostPlayer.role = hostIsKiller ? "KILLER" : "DETECTIVE";
        }
        const authToken = generateAuthToken();
        this.state.players[clientId] = {
          clientId,
          nickname,
          isHost: false,
          role: hostIsKiller && hostPlayer ? "DETECTIVE" : "KILLER",
          connectionId: conn.id,
          clientType,
          authToken,
          sessionEpoch: 1,
        };
        try {
          conn.send(JSON.stringify({ type: "AUTH_TOKEN", authToken, clientId }));
        } catch (_err) {}
        this.requestIdentity(conn);
        if (this.isTvParty && activePlayersCount === 0) {
          defer(() => this.broadcastStatus());
          return;
        }
        this.state.readyClients.clear();
        this.state.gameState = createInitialState(
          this.state.mode,
          "ONLINE",
          "KILLER",
          activePlayersCount + 1,
          undefined,
          undefined,
          nickname
        );
        const existingRoom = publicRoomsRegistry.get(roomCode);
        const roomBet = existingRoom?.bet || this.state.bet || incomingBet || DEFAULT_BET;
        this.state.bet = roomBet;
        this.state.gameState.matchBet = roomBet;
        this.state.gameState.matchPot = roomBet * (activePlayersCount + 1);
        this.state.status = this.isTvParty ? "WAITING" : "READY_TO_START";
        if (existingRoom) {
          existingRoom.status = this.state.status;
          existingRoom.playersCount = activePlayersCount + 1;
          existingRoom.maxPlayers = maxPlayersForMode;
          existingRoom.updatedAt = Date.now();
        } else {
          publicRoomsRegistry.set(roomCode, {
            roomCode,
            morseCode: this.getMorseCode(),
            mode: this.state.mode,
            hostName: hostPlayer?.nickname || "Хост",
            status: "READY_TO_START",
            playersCount: activePlayersCount + 1,
            maxPlayers: maxPlayersForMode,
            bet: roomBet,
            isPrivate: this.state.isPrivate || false,
            updatedAt: Date.now(),
          });
        }
        defer(() => {
          this.broadcastStatus();
          this.broadcastState();
        });
      }
    } catch (error) {
      logFailure("CONNECT_FAILED", { error, roomId: this.getRoomCode(), matchId: this.matchId });
      conn.close(1011, "CONNECT_FAILED");
    }
  }

  private reconnectExistingPlayer(
    conn: any,
    existingPlayerId: string,
    clientId: string,
    clientType: ClientDeviceType,
    roomCode: string,
    incomingAuthToken: string | null,
    incomingHostTokenParam: string
  ): void {
    const existingPlayer = Object.prototype.hasOwnProperty.call(this.state.players, existingPlayerId)
      ? this.state.players[existingPlayerId]
      : undefined;
    const expectedToken = existingPlayer?.authToken;

    if (!existingPlayer || !expectedToken || !this.isValidAuthToken(existingPlayer, incomingAuthToken)) {
      try {
        conn.send(JSON.stringify({ type: "ERROR", message: "UNAUTHORIZED_SESSION" }));
        conn.close();
      } catch (_err) {}
      return;
    }

    if (!this.isTvParty && this.state.status === "WAITING") {
      const players = Object.values(this.state.players);
      if (players.length >= 2 && players.every((p) => p === existingPlayer || !p.isDisconnected)) {
        this.state.status = "READY_TO_START";
      }
      if (existingPlayer.isHost && !publicRoomsRegistry.has(roomCode)) {
        const morseCode = this.reserveMorseCode(conn);
        if (!morseCode) return;
        publicRoomsRegistry.set(roomCode, {
          roomCode,
          morseCode,
          mode: this.state.mode,
          hostName: existingPlayer.nickname,
          status: this.state.status,
          playersCount: players.length,
          maxPlayers: this.getMaxPlayersForMode(this.state.mode),
          bet: this.state.bet,
          isPrivate: Boolean(this.state.isPrivate),
          privateJoinId: this.state.isPrivate ? generateAuthToken() : undefined,
          updatedAt: Date.now(),
        });
      }
    }

    const previousConnectionId = existingPlayer.connectionId;
    const pendingTimer = this.disconnectTimers.get(existingPlayerId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.disconnectTimers.delete(existingPlayerId);
    }

    if (this.dualDisconnectTimer) {
      clearTimeout(this.dualDisconnectTimer);
      this.dualDisconnectTimer = null;
      const elapsed = this.dualDisconnectStartedAt != null ? Date.now() - this.dualDisconnectStartedAt : 0;
      const remainingGrace = Math.max(1000, DISCONNECT_GRACE_PERIOD_MS - elapsed);
      this.dualDisconnectStartedAt = null;
      for (const [otherId, other] of Object.entries(this.state.players)) {
        if (otherId !== existingPlayerId && other.isDisconnected) {
          const timer = setTimeout(() => {
            if (this.disconnectTimers.get(otherId) === timer) this.handleIndividualGraceTimeout(otherId);
          }, remainingGrace);
          this.disconnectTimers.set(otherId, timer);
        }
      }
    }

    if (existingPlayerId !== clientId) {
      delete this.state.players[existingPlayerId];
      existingPlayer.clientId = clientId;
      this.state.players[clientId] = existingPlayer;
      if (this.state.restartRequestedBy === existingPlayerId) this.state.restartRequestedBy = clientId;
      if (this.state.readyClients.has(existingPlayerId)) {
        this.state.readyClients.delete(existingPlayerId);
        this.state.readyClients.add(clientId);
      }
    }

    this.identities.get(existingPlayer)?.controller.abort();
    this.identities.delete(existingPlayer);
    this.state.players[clientId].connectionId = conn.id;
    this.state.players[clientId].clientType = clientType;
    this.state.players[clientId].isDisconnected = false;
    this.state.players[clientId].sessionEpoch =
      (this.state.players[clientId].sessionEpoch ?? 0) + 1;

    const rotatedAuthToken = this.rotateAuthToken(this.state.players[clientId]);
    const rotatedHostToken =
      existingPlayer.isHost && this.isValidHostToken(incomingHostTokenParam)
        ? this.rotateHostToken()
        : null;

    if (previousConnectionId && previousConnectionId !== conn.id) {
      const previousConn = getRoomConnections(this.room).find((c) => c && c.id === previousConnectionId);
      if (previousConn) {
        try {
          previousConn.send?.(JSON.stringify({ type: "SESSION_SUPERSEDED", reason: "NEW_SESSION" }));
        } catch (_err) {}
        try {
          previousConn.close?.(4001, "SESSION_SUPERSEDED");
        } catch (_err) {}
      }
    }

    if (this.state.status === "PLAYING" && this.ownsTurn(clientId) && !this.pausedByTv) {
      this.resumeTurnTimer();
    }

    startReadyOnlineMatch(this);
    try {
      const playerIndex = this.playerIndex(clientId);
      const maskedSnapshot = this.state.gameState
        ? this.maskStateForPlayer(
            this.state.gameState,
            existingPlayer.role,
            existingPlayer.isHost,
            this.state.isPassAndPlay,
            playerIndex
          )
        : null;
      conn.send(
        JSON.stringify({
          type: "AUTH_TOKEN",
          authToken: rotatedAuthToken,
          ...(rotatedHostToken ? { hostToken: rotatedHostToken } : {}),
          clientId,
        })
      );
      const turnTimerFields =
        this.state.status === "PLAYING"
          ? {
              turnRemainingMs: remainingTurnMsImpl(this.turnTimerState),
              turnTimerPaused: this.turnTimerState.isPaused,
            }
          : {};
      for (const type of ["SESSION_RESTORED", "STATE_SNAPSHOT"] as const) {
        conn.send(
          JSON.stringify({
            type,
            role: existingPlayer.role,
            status: this.state.status,
            gameState: maskedSnapshot,
            state: maskedSnapshot,
            authToken: rotatedAuthToken,
            clientId,
            ...turnTimerFields,
          })
        );
      }
    } catch (_err) {}

    this.sendRecovery(conn, existingPlayer);
    this.requestIdentity(conn);
    defer(() => {
      const connected = Object.values(this.state.players).every(p => !p.isDisconnected);
      this.broadcastRaw(JSON.stringify({ type: "PRESENCE_CHANGED", connected }));
      this.broadcastRaw(JSON.stringify({ type: "PLAYER_RECONNECTED", clientId, ...(!connected && { connected }) }));
      this.broadcastStatus();
      this.broadcastState();
    });
  }

  startDualDisconnect(): void {
    startDualDisconnect(this);
  }

  private handleDualDisconnectTimeout(): void {
    handleDualDisconnectTimeoutImpl(this);
  }

  private handleIndividualGraceTimeout(clientId: string): void {
    handleIndividualGraceTimeoutImpl(this, clientId);
  }

  closeTvLobby(): void {
    closeTvLobbyImpl(this);
  }

  onClose(conn: any): void {
    if (this.disposed) return;
    if (conn?.id) {
      clearTimeout(this.heartbeats.get(conn.id));
      this.heartbeats.delete(conn.id);
      this.singleStateConnections.delete(conn.id);
      this.wsRateLimiter.delete(conn.id);
      this.resolveRateLimiter.delete(conn.id);
    }
    for (const [tvId, tv] of Object.entries(this.state.tvDisplays)) {
      if (tv.connectionId === conn.id) {
        delete this.state.tvDisplays[tvId];
        const remainingTvCount = Object.keys(this.state.tvDisplays).length;
        const remainingPlayersCount = Object.keys(this.state.players).length;
        if (this.isTvParty && (this.state.status === "WAITING" || this.state.status === "READY_TO_START")) {
          clearTimeout(this.tvLobbyDisconnectTimer);
          this.tvLobbyDisconnectTimer = setTimeout(() => this.closeTvLobby(), DISCONNECT_GRACE_PERIOD_MS);
          this.broadcastStatus();
        } else if (remainingTvCount === 0 && remainingPlayersCount === 0) {
          this.state.status = "EMPTY";
          this.state.gameState = null;
          unregisterRoom(this.getRoomCode());
          this.state.readyClients.clear();
        } else {
          this.broadcastStatus();
          this.broadcastRaw(JSON.stringify({ type: "TV_DISCONNECTED" }));
        }
        return;
      }
    }

    const clientId = this.getClientIdByConnId(conn.id);
    if (!clientId || !Object.prototype.hasOwnProperty.call(this.state.players, clientId) || this.state.players[clientId]?.isDisconnected) return;
    if (this.state.players[clientId]?.connectionId !== conn.id) return;

    const existingTimer = this.disconnectTimers.get(clientId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.disconnectTimers.delete(clientId);
    }

    this.broadcastRaw(JSON.stringify({ type: "PRESENCE_CHANGED", connected: false }));

    const playerWhoLeft = this.state.players[clientId];
    if (playerWhoLeft) {
      this.identities.get(playerWhoLeft)?.controller.abort();
      this.identities.delete(playerWhoLeft);
      playerWhoLeft.isDisconnected = true;
    }
    // Сохраняем подтверждение до удаления места или новой раздачи.
    if (this.isTvParty) this.state.readyClients.delete(clientId);
    if (this.state.status === "READY_TO_START" && this.state.readyClients.size < 2) {
      this.state.status = "WAITING";
      this.broadcastStatus();
    } else if (this.isTvParty) {
      this.broadcastStatus();
    }
    if (!this.isTvParty && playerWhoLeft?.isHost && this.state.status === "WAITING" &&
      Object.keys(this.state.tvDisplays).length === 0) {
      if (playerWhoLeft.nickname) {
        guestRegistry.releaseByCallsign(playerWhoLeft.nickname);
      }
      unregisterRoom(this.getRoomCode());
    }

    if (this.state.status === "PLAYING" && this.ownsTurn(clientId)) {
      this.pauseTurnTimer();
    }

    if (this.state.status === "PLAYING") {
      this.broadcastRaw(
        JSON.stringify({
          type: "PLAYER_DISCONNECTED",
          clientId,
          nickname: playerWhoLeft?.nickname,
          graceTimeoutSec: Math.round(DISCONNECT_GRACE_PERIOD_MS / 1000),
        })
      );
    }

    scheduleDisconnectGrace(this, clientId);
  }

  validateActionLogic(
    action: any,
    player: PlayerInfo | null,
    _isTvSender: boolean = false
  ): { valid: boolean; reason?: string } {
    const playerIndex = player ? this.playerIndex(player.clientId) : -1;
    const { warning, ...result } = validateAction(this.state, action, player, playerIndex);
    if (warning) console.warn(warning);
    return result;
  }

  onMessage(message: string, sender: any): void {
    if (this.disposed) return;
    if (sender?.id && !this.wsRateLimiter.allow(sender.id)) return;
    let actionType: string | undefined;
    try {
      if (typeof message !== "string" || message.length > 512 * 1024) return;
      let action = safeJsonParse(message);
      if (!action || typeof action !== "object" || Array.isArray(action)) return;
      const envelopeId = action.actionId ?? action.requestId ?? action.idempotencyKey;
      if (action.type === "DISPATCH_ACTION") {
        if (action.action && typeof action.action === "object") {
          action = {
            ...action.action,
            expectedTurn: action.expectedTurn ?? action.action.expectedTurn,
            senderClientId: action.senderClientId || action.action.senderClientId,
          };
        } else if (action.payload && action.actionType) {
          action = {
            type: action.actionType,
            expectedTurn: action.expectedTurn,
            payload: action.payload,
            senderClientId: action.senderClientId,
          };
        }
      }
      if (typeof action.type !== "string" || !/^[A-Z0-9_]{3,50}$/.test(action.type)) return;
      actionType = action.type;
      if (sender?.id && this.heartbeats.has(sender.id)) {
        touchHeartbeat(this, sender);
      }
      if (sender?.id) refreshHostListing(this, sender.id);
      if (action.type === "PING") {
        try {
          sender?.send(JSON.stringify({ type: "PONG" }));
        } catch (_) {}
        return;
      }

      if (this.finalizing) return;
      if (action.type === "MATCH_IDENTITY") {
        if (sender?.id) void prepareIdentityImpl(this, sender, action.round, action.token);
        return;
      }

      if (action.type === "CLIENT_BACKGROUNDED") {
        const senderClientId = this.getClientIdByConnId(sender?.id);
        if (senderClientId && Object.prototype.hasOwnProperty.call(this.state.players, senderClientId)) {
          this.state.players[senderClientId].isBackground = Boolean(action.payload?.isBackground);
        }
        return;
      }

      if (action.type === "RESOLVE_ROOM") {
        this.handleResolveRoomMessage(action, sender);
        return;
      }

      if (PROHIBITED_ACTIONS.has(action.type)) {
        console.warn(`[GameRoomServer] Blocked prohibited client action: ${action.type}`);
        return;
      }

      delete action.senderId;
      delete action.nextTurn;
      delete action.nextSpyIndex;
      delete action.senderClientId;

      const isTvSender = Object.values(this.state.tvDisplays).some(
        (tv) => tv.connectionId === sender?.id
      );
      if (isTvSender && !TV_ALLOWED_ACTIONS.includes(action.type)) {
        console.warn(`[GameRoomServer] Action ${action.type} rejected: TV_DISPLAY cannot issue game actions.`);
        return;
      }

      const senderClientId = this.getClientIdByConnId(sender?.id);
      if (!senderClientId || !Object.prototype.hasOwnProperty.call(this.state.players, senderClientId)) {
        const isTestPreview =
          typeof process !== "undefined" &&
          (process.env?.VITEST || process.env?.NODE_ENV === "test") &&
          (action.type === "LINE_PREVIEW" || action.type === "PREVIEW_SHIFT");
        if (!isTestPreview && !isTvSender) return;
      }

      const player = senderClientId && Object.prototype.hasOwnProperty.call(this.state.players, senderClientId)
        ? this.state.players[senderClientId]
        : null;
      if (player?.isDisconnected) return;

      if (this.isTvParty && !isTvSender && (
        TV_ALLOWED_ACTIONS.includes(action.type) ||
        ["REQUEST_RESTART", "REJECT_RESTART", "CONFIRM_RESTART", "CHANGE_SETTINGS",
          "INIT", "INIT_ROOM", "CREATE_ROOM", "START_GAME"].includes(action.type)
      )) {
        sender.send(JSON.stringify({
          type: "ACTION_REJECTED",
          reason: action.type === "START_MATCH" ? "TV_START_REQUIRED" : "NOT_HOST",
        }));
        return;
      }

      if (!this.isTvParty && TV_CONTROL_ACTIONS.has(action.type)) {
        try {
          sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_ACTION_FOR_MODE" }));
        } catch (_) {}
        return;
      }

      if (!SYSTEM_ACTIONS.includes(action.type)) {
        if (!player && !((typeof process !== "undefined" && (process.env?.VITEST || process.env?.NODE_ENV === "test")) && action.type === "LINE_PREVIEW")) {
          return;
        }
      }

      if (!SYSTEM_ACTIONS.includes(action.type) && this.state.status === "PLAYING") {
        if (this.turnTimerState.isPaused || this.pausedByTv) {
          try {
            sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "GAME_PAUSED" }));
          } catch (_) {}
          return;
        }
        if (action.expectedTurn !== undefined && action.expectedTurn !== (this.state.gameState?.turnCount ?? 0)) {
          sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "STALE_TURN" }));
          return;
        }
      }

      const rawId = action.actionId ?? action.requestId ?? action.idempotencyKey ?? envelopeId;
      if (rawId !== undefined) {
        if (!(typeof rawId === "string" && rawId.trim() && rawId.length <= 128) && !Number.isSafeInteger(rawId)) return;
        if (player && !this.actorIds.has(player)) this.actorIds.set(player, ++this.nextActorId);
        const actor = player ? this.actorIds.get(player) : "tv";
        const key = actor + ":" + rawId;
        if (this.processedActionIds.includes(key)) return;
        this.processedActionIds.push(key);
        if (this.processedActionIds.length > 50) this.processedActionIds.shift();
      }

      if (["INIT", "CREATE_ROOM", "INIT_ROOM", "CHANGE_SETTINGS", "START_MATCH"].includes(action.type) &&
          action.payload?.mode !== undefined && !Object.values(GAME_MODES).includes(action.payload.mode)) {
        sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_MODE" }));
        return;
      }

      if (action.type === "INIT" || action.type === "CREATE_ROOM" || action.type === "INIT_ROOM") {
        handleInitRoom(this, action, sender, senderClientId, player, isTvSender);
        return;
      }
      if (action.type === "PLAYER_LEFT_EXPLICIT") {
        handlePlayerLeftExplicit(this, senderClientId);
        return;
      }
      if (handleRestartFlow(this, action, sender, senderClientId, player)) return;
      if (action.type === "CHANGE_SETTINGS") {
        handleChangeSettings(this, action, sender, player, isTvSender);
        return;
      }
      if (handleTvControlAction(this, action, sender, player, isTvSender)) return;
      if (action.type === "START_MATCH") {
        handleStartMatch(this, action, sender, player, isTvSender);
        return;
      }
      if (handlePlayerReady(this, action, senderClientId, player)) return;

      if (!this.state.gameState || this.state.status !== "PLAYING") return;

      if (action.type === "CLEAR_DISGUISE_NOTIFICATION") {
        const notification = this.state.gameState.disguisedNotification;
        const role = this.state.isPassAndPlay ? this.state.gameState.currentTurn : player?.role;
        if (!notification || role !== (notification.targetRole ?? "KILLER")) {
          sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_YOUR_TURN" }));
          return;
        }
        this.state.gameState = gameReducer(this.state.gameState, action);
        this.broadcastState();
        return;
      }

      const target = action.payload?.targetId || action.payload?.targetCardId;
      const missingTarget = ["CAPTURE_SPY", "INTERROGATE", "DUEL_ACCUSE"].includes(action.type) &&
        (typeof target !== "string" || !target);
      const validation = missingTarget ? { valid: false, reason: "TARGET_NOT_FOUND" }
        : this.validateActionLogic(action, player, isTvSender);
      if (!validation.valid) {
        console.warn(`[GameRoomServer] Action ${action.type} rejected: ${validation.reason}`);
        try {
          sender.send(JSON.stringify({ type: "SYNC_ERROR", reason: validation.reason, actionType: action.type }));
          sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: validation.reason }));
        } catch (_err) {}
        if (!isTvSender) notifyTvDisplaysOfRejectionImpl(this);
        return;
      }

      if (handleLinePreview(this, action, sender)) return;

      const nextState = applyTurnAction(this.state.gameState,
        duelRemainingMs(this) === 0 ? { type: "RESOLVE_DUEL_TIE_BREAK" } : action);
      if (nextState !== this.state.gameState) {
        if (nextState.winner) {
          this.finishMatch(nextState, nextState.gameEndReason ?? nextState.winReason ?? "GAME_COMPLETED", () => {
            this.broadcastStatus();
            this.broadcastState();
          });
        } else {
          const advanced = didAdvanceTurn(this.state.gameState, nextState);
          this.state.gameState = nextState;
          if (advanced && this.state.status === "PLAYING") {
            this.startTurnTimer(
              nextState.currentTurn || "KILLER",
              this.turnTimerState.totalDurationMs || TURN_TIME_LIMIT_MS
            );
          }
          this.broadcastState();
        }
      } else {
        try {
          sender.send(JSON.stringify({ type: "SYNC_ERROR", reason: "ACTION_NOT_APPLIED", actionType: action.type }));
          sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "ACTION_NOT_APPLIED" }));
        } catch (_err) {}
        if (!isTvSender) notifyTvDisplaysOfRejectionImpl(this);
      }
    } catch (error) {
      logFailure("MESSAGE_FAILED", { error, roomId: this.getRoomCode(), matchId: this.matchId, actionType });
    }
  }

  private handleResolveRoomMessage(action: any, sender: any): void {
    const resolveKey = sender?.id || "anonymous";
    if (!this.resolveRateLimiter.allow(resolveKey)) {
      try {
        sender?.send(JSON.stringify({ type: "RESOLVE_FAILED", payload: { ok: false, error: "RATE_LIMITED" } }));
      } catch (_) {}
      return;
    }
    const { morse, pin } = action.payload || {};

    if (morse) {
      const candidates = resolveRoomsByMorse(morse);
      if (candidates.length === 1) {
        const single = candidates[0];
        const base = {
          ok: true,
          disambiguation: false,
          hostName: single.hostName,
          status: single.status,
          mode: single.mode,
          playersCount: single.playersCount,
          maxPlayers: single.maxPlayers,
        };
        const resolvedPayload = single.isPrivate
          ? { ...base, isPrivate: true }
          : { ...base, roomCode: single.roomCode, morseCode: normalizeMorse(morse) };
        try {
          sender?.send(JSON.stringify({ type: "ROOM_RESOLVED", payload: resolvedPayload }));
        } catch (_) {}
        return;
      }

      if (candidates.length > 1) {
        const disambiguationPayload = {
          ok: true,
          disambiguation: true,
          morseCode: candidates.some((c) => c.isPrivate)
            ? undefined
            : normalizeMorse(morse),
          candidates: candidates.map(maskPrivateMorseCandidate),
        };
        try {
          sender?.send(JSON.stringify({ type: "ROOM_RESOLVED", payload: disambiguationPayload }));
        } catch (_) {}
        return;
      }
    }

    if (pin) {
      const foundRoomCode = resolveRoomByPin(pin);
      if (foundRoomCode) {
        const roomMeta = publicRoomsRegistry.get(foundRoomCode)!;
        const morseCode = roomToMorseRegistry.get(foundRoomCode);
        const base = {
          ok: true,
          disambiguation: false,
          hostName: roomMeta?.hostName || "Хост",
          status: roomMeta?.status || "WAITING",
          mode: roomMeta?.mode || "MANIAC_VS_OPERATIVE",
          playersCount: roomMeta?.playersCount || 0,
          maxPlayers: roomMeta.maxPlayers,
        };
        const resolvedPayload = roomMeta?.isPrivate
          ? { ...base, isPrivate: true }
          : { ...base, roomCode: foundRoomCode, morseCode: morseCode || null };
        try {
          sender?.send(JSON.stringify({ type: "ROOM_RESOLVED", payload: resolvedPayload }));
        } catch (_) {}
        return;
      }
    }

    try {
      sender?.send(JSON.stringify({ type: "RESOLVE_FAILED", payload: { ok: false, error: "ROOM_NOT_FOUND" } }));
    } catch (_) {}
  }

  broadcastStatus(): void {
    broadcastStatusImpl(this);
  }

  broadcastState(): void {
    broadcastStateImpl(this);
  }

  maskStateForTv(state: GameState): GameState {
    return maskRoomStateForTv(this, state);
  }

  maskStateForPlayer(
    state: GameState,
    role?: Role,
    isHost?: boolean,
    isPassAndPlay?: boolean,
    playerIndex?: number
  ): GameState {
    return maskRoomStateForPlayer(this, state, role, isHost, isPassAndPlay, playerIndex);
  }

  private isValidAuthToken(player: PlayerInfo, token: string | null | undefined): boolean {
    if (!token) return false;
    if (player.authToken && token === player.authToken) return true;
    if (player.previousAuthToken && token === player.previousAuthToken) {
      if (player.previousAuthTokenExpiresAt && player.previousAuthTokenExpiresAt > Date.now()) {
        return true;
      }
      delete player.previousAuthToken;
      delete player.previousAuthTokenExpiresAt;
    }
    return false;
  }

  private rotateAuthToken(player: PlayerInfo): string {
    const nextToken = generateAuthToken();
    if (player.authToken) {
      player.previousAuthToken = player.authToken;
      player.previousAuthTokenExpiresAt = Date.now() + AUTH_TOKEN_ROTATION_GRACE_MS;
    } else {
      delete player.previousAuthToken;
      delete player.previousAuthTokenExpiresAt;
    }
    player.authToken = nextToken;
    return nextToken;
  }

  private isValidHostToken(token: string | null | undefined): boolean {
    if (!token) return false;
    if (this.state.hostToken && token === this.state.hostToken) return true;
    if (this.state.previousHostToken && token === this.state.previousHostToken) {
      if (
        this.state.previousHostTokenExpiresAt &&
        this.state.previousHostTokenExpiresAt > Date.now()
      ) {
        return true;
      }
      delete this.state.previousHostToken;
      delete this.state.previousHostTokenExpiresAt;
    }
    return false;
  }

  private rotateHostToken(): string {
    const nextToken = generateAuthToken();
    if (this.state.hostToken) {
      this.state.previousHostToken = this.state.hostToken;
      this.state.previousHostTokenExpiresAt = Date.now() + HOST_TOKEN_ROTATION_GRACE_MS;
    } else {
      delete this.state.previousHostToken;
      delete this.state.previousHostTokenExpiresAt;
    }
    this.state.hostToken = nextToken;
    return nextToken;
  }

  getClientIdByConnId(connId: string): string | undefined {
    for (const p of Object.values(this.state.players)) {
      if (p.connectionId === connId) return p.clientId;
    }
    return undefined;
  }

  broadcastRaw(msg: string): void {
    broadcastRawImpl(this, msg);
  }

  dispose(): void {
    this.close();
  }

  close(): void {
    closeRoomResources(this);
    this.processedActionIds.length = 0;
    this.singleStateConnections.clear();
    this.seats.clear();
    this.state.readyClients.clear();
    this.state.players = {};
    this.state.tvDisplays = {};
    this.state.gameState = null;
  }
}
