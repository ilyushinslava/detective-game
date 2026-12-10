import { areAdjacent, createInitialState, isOppositeShift, isPoliceAccuseTargetInRange } from "../utils/gameLogic";
import { gameReducer, SECRET_SERVICE_FORBIDDEN_ACTIONS } from "../utils/gameReducer";
import { guestRegistry } from "../utils/guestManager";
import { sanitizePlayerName, validatePlayerName } from "../utils/nameFilter";
import type { GameState, Role, GameModeType } from "../types/game";
import type { ClientDeviceType, RoomStatusPayload, RoomStatusPlayer } from "../types/multiplayer";
import { TURN_TIME_LIMIT_MS, TURN_GRACE_PERIOD_SECONDS } from "../constants/gameRules";
import { buildCorsHeaders, buildPreflightResponse, resolveAllowedOrigins } from "./cors";
import { SlidingWindowRateLimiter, getClientIpFromRequest } from "./rateLimit";
import type { MatchIdentity, MatchResult, MatchResultStore, VerifyMatchIdentity } from "./matchResults";
import { createPartykitSupabaseAdapters } from "./partykitSupabase";

/**
 * Пространственные действия, которые обязаны изменить состояние игры.
 * Если gameReducer вернул тот же объект состояния — действие фактически не применилось
 * (например, цель уже помилована или проверка внутри редьюсера не прошла).
 */
const SPATIAL_ACTIONS = new Set<string>([
  "KILL_CHARACTER",
  "TARGET_KILL",
  "ROB_NEIGHBOR",
  "ROB",
  "STEAL",
  "ACCUSE",
  "ARREST",
  "CAPTURE_SPY",
  "INTERROGATE",
]);

/**
 * Системные и читерские экшены, которые клиент никогда не имеет права
 * отправлять напрямую через WebSocket (таймеры, рестарт, генерация доски, банк).
 */
export const PROHIBITED_ACTIONS = new Set<string>([
  "MATCH_STARTED",
  "RESTART_GAME",
  "SET_MATCH_POT",
  "RESTART_DUEL",
  "RESOLVE_DUEL_TIE_BREAK",
  "START_GAME",
  "TURN_TIMEOUT",
  "TIMEOUT_PASS",
  "DUEL_TIMEOUT_PASS",
  "END_TURN",
]);

export type { ClientDeviceType };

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
import {
  publicRoomsRegistry,
  roomToMorseRegistry,
  morseToRoomsRegistry,
  morseToRoomRegistry,
  generateUniqueMorseCode,
  resolveRoomsByMorse,
  resolveRoomByMorse,
  resolveRoomByPin,
  unregisterRoom,
  listNetworkRooms,
  maskPrivateMorseCandidate,
} from "./lobby";

import { normalizeMorse } from "../utils/morse";
export { normalizeMorse };

// Мгновенная диспетчеризация без искусственных задержек (устранение defer(50ms))
const defer = (fn: () => void) => {
  try {
    fn();
  } catch (_) {}
};

export const DISCONNECT_GRACE_PERIOD_MS = TURN_GRACE_PERIOD_SECONDS * 1000;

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

/**
 * P0-3: Карта режимных ограничений для игровых действий.
 * Действие, отсутствующее в карте, считается универсальным и разрешено в любом режиме.
 * CLEANUP дополнительно разрешён в SECRET_SERVICE, так как «Зачистка» является
 * штатным действием этого режима (см. getAvailableActionDescriptors).
 */
const MODE_RESTRICTED_ACTIONS: Record<string, GameModeType[]> = {
  DUEL_ASK_QUESTION: ["LINE_UP"],
  DUEL_ACCUSE: ["LINE_UP"],
  ASK_QUESTION: ["LINE_UP"],
  KILL_CHARACTER: ["MANIAC_VS_OPERATIVE"],
  CLEANUP: ["MANIAC_VS_OPERATIVE", "SECRET_SERVICE"],
  SWEAR_IN_OFFICER: ["THIEF_HUNT"],
  SET_INSPECTOR_ROLE: ["MANIAC_VS_OPERATIVE"],
};

/**
 * Проверяет, допустимо ли действие в текущем режиме комнаты.
 * Используется серверным guard-ом, чтобы клиент не мог применить
 * действие чужого режима и смутировать состояние комнаты.
 */
export function isActionAllowedForMode(mode: GameModeType, actionType: string): boolean {
  if (mode === "SECRET_SERVICE" && SECRET_SERVICE_FORBIDDEN_ACTIONS.has(actionType)) return false;
  const allowedModes = MODE_RESTRICTED_ACTIONS[actionType];
  if (!allowedModes) return true;
  return allowedModes.includes(mode);
}

/** Случайный выбор новой личности шпиона из списка валидных id. */
export function pickRandomSpyIdentity(ids: string[], rng: () => number = Math.random): string | null {
  if (ids.length === 0) return null;
  return ids[Math.min(ids.length - 1, Math.floor(rng() * ids.length))];
}

const ROLE_RESTRICTED_ACTIONS = new Map<string, Role>([
  ["KILL_CHARACTER", "KILLER"],
  ["TARGET_KILL", "KILLER"],
  ["ROB_NEIGHBOR", "KILLER"],
  ["ROB", "KILLER"],
  ["STEAL", "KILLER"],
  ["DISGUISE", "KILLER"],
  ["FAST_DISGUISE", "KILLER"],
  ["ESCAPE_MANIAC", "KILLER"],
  ["CLEANUP", "KILLER"],
  ["EXONERATE", "DETECTIVE"],
  ["ACCUSE", "DETECTIVE"],
  ["ARREST", "DETECTIVE"],
  ["SWEAR_IN_OFFICER", "DETECTIVE"],
  ["SET_INSPECTOR_ROLE", "DETECTIVE"],
]);

export default class GameRoomServer {
  room: any;
  state: ServerRoomState;
  private isTvParty = false;
  private tvSessionToken?: string;
  private tvLobbyDisconnectTimer?: ReturnType<typeof setTimeout>;
  private tvLobbyClosed = false;
  private disconnectTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private dualDisconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private dualDisconnectStartedAt: number | null = null;
  private matchStartedAt: number | null = null;
  private matchFormat?: MatchResult["format"];
  private rematchReady = false;
  private matchId?: string;
  private seats = new Map<PlayerInfo, { seatNo: number; key: string; keyHash: string; role: Role; profileId?: string; guest?: boolean }>();
  private identityRound = 0;
  private readonly identities = new WeakMap<PlayerInfo, {
    round: number;
    epoch: number | undefined;
    controller: AbortController;
    identity?: MatchIdentity;
  }>();
  private finalizing = false;
  private wsRateLimiter = new SlidingWindowRateLimiter(30, 1000);
  private resolveRateLimiter = new SlidingWindowRateLimiter(10, 10_000);
  private turnTimerState: {
    role: Role | null;
    remainingMs: number;
    timer: ReturnType<typeof setTimeout> | null;
    startedAt: number;
    totalDurationMs: number;
    isPaused: boolean;
  } = {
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

  getMaxPlayersForMode(mode: GameModeType): number {
    if (mode === "SECRET_SERVICE") return 4;
    return 2;
  }

  startTurnTimer(role: Role, durationMs: number = TURN_TIME_LIMIT_MS): void {
    if (this.turnTimerState.timer) {
      clearTimeout(this.turnTimerState.timer);
      this.turnTimerState.timer = null;
    }
    this.turnTimerState.role = role;
    this.turnTimerState.totalDurationMs = durationMs;
    this.turnTimerState.remainingMs = durationMs;
    this.turnTimerState.startedAt = Date.now();
    this.turnTimerState.isPaused = false;
    this.turnTimerState.timer = setTimeout(() => {
      this.handleTurnTimeout();
    }, durationMs);
  }

  pauseTurnTimer(): void {
    if (this.turnTimerState.timer && !this.turnTimerState.isPaused) {
      const elapsed = Date.now() - this.turnTimerState.startedAt;
      this.turnTimerState.remainingMs = Math.max(1000, this.turnTimerState.remainingMs - elapsed);
      clearTimeout(this.turnTimerState.timer);
      this.turnTimerState.timer = null;
      this.turnTimerState.isPaused = true;
      this.broadcastRaw(
        JSON.stringify({
          type: "TURN_TIMER_PAUSED",
          remainingMs: this.turnTimerState.remainingMs,
        })
      );
    }
  }

  resumeTurnTimer(): void {
    if (this.turnTimerState.isPaused && this.turnTimerState.remainingMs > 0) {
      this.turnTimerState.startedAt = Date.now();
      this.turnTimerState.isPaused = false;
      this.turnTimerState.timer = setTimeout(() => {
        this.handleTurnTimeout();
      }, this.turnTimerState.remainingMs);
      this.broadcastRaw(
        JSON.stringify({
          type: "TURN_TIMER_RESUMED",
          remainingMs: this.turnTimerState.remainingMs,
        })
      );
    }
  }

  clearTurnTimer(): void {
    if (this.turnTimerState.timer) {
      clearTimeout(this.turnTimerState.timer);
      this.turnTimerState.timer = null;
    }
    this.turnTimerState.isPaused = false;
    this.turnTimerState.remainingMs = 0;
  }

  private handleTurnTimeout(): void {
    this.turnTimerState.timer = null;
    this.turnTimerState.isPaused = false;

    if (!this.state.gameState || this.state.status !== "PLAYING" || this.state.gameState.winner) {
      this.broadcastRaw(JSON.stringify({ type: "TURN_TIMEOUT" }));
      return;
    }

    const nextState = gameReducer(this.state.gameState, { type: "TURN_TIMEOUT" });
    if (nextState.winner) {
      this.finishMatch(nextState, nextState.winReason ?? "TURN_TIMEOUT", () => {
        this.broadcastStatus();
        this.broadcastRaw(JSON.stringify({ type: "TURN_TIMEOUT" }));
        this.broadcastState();
      });
      return;
    }
    if (nextState !== this.state.gameState) {
      this.state.gameState = nextState;
      const nextRole = nextState.currentTurn || "DETECTIVE";
      this.startTurnTimer(nextRole, this.turnTimerState.totalDurationMs || TURN_TIME_LIMIT_MS);
      this.broadcastRaw(JSON.stringify({ type: "TURN_TIMEOUT" }));
      this.broadcastState();
    } else {
      this.broadcastRaw(JSON.stringify({ type: "TURN_TIMEOUT" }));
    }
  }

  private handleDualDisconnectTimeout(): void {
    this.dualDisconnectTimer = null;
    this.dualDisconnectStartedAt = null;

    // SEC-NET-06: устаревший таймер не должен аннулировать матч,
    // если хотя бы один игрок успел вернуться в игру.
    const players = Object.values(this.state.players);
    if (players.some((p) => p.isDisconnected !== true)) {
      return;
    }

    if (this.state.status === "PLAYING") {
      const nextState: GameState | null = this.state.gameState && {
        ...this.state.gameState,
        winner: null,
        gameResult: { winner: null, reason: "DRAW_DISCONNECT" },
      };
      this.finishMatch(nextState, "DRAW_DISCONNECT", () => {
        this.broadcastRaw(JSON.stringify({
          type: "MATCH_ANNULLED",
          reason: "DRAW_DISCONNECT",
          message: "Матч аннулирован: оба игрока не вернулись в игру.",
        }));
        this.broadcastStatus();
        this.broadcastState();
      });
    }
  }

  private handleIndividualGraceTimeout(clientId: string): void {
    if (this.finalizing) return;
    // SEC-NET-06: устаревший таймер не должен удалять вернувшегося игрока
    // или сессию, перенесённую на новый clientId.
    if (this.state.players[clientId]?.isDisconnected !== true) {
      this.disconnectTimers.delete(clientId);
      return;
    }
    this.disconnectTimers.delete(clientId);
    const playerWhoLeft = this.state.players[clientId];
    if (playerWhoLeft?.nickname) {
      guestRegistry.releaseByCallsign(playerWhoLeft.nickname);
    }
    delete this.state.players[clientId];
    this.state.readyClients.delete(clientId);
    if (this.state.status === "READY_TO_START" && this.state.readyClients.size < 2) {
      this.state.status = "WAITING";
    }
    this.state.restartRequestedBy = null;

    const roomCode = this.getRoomCode();
    const remainingPlayers = Object.values(this.state.players);
    const remainingPlayersCount = remainingPlayers.length;

    if (remainingPlayersCount === 0) {
      const hasTv = Object.keys(this.state.tvDisplays).length > 0;
      if (hasTv || this.tvLobbyDisconnectTimer) {
        // ТВ-экран в сети или возвращается в лобби. Не уничтожаем комнату, переводим в статус ожидания подключения
        this.state.status = "WAITING";
        this.broadcastStatus();
        return;
      }
      this.state.status = "EMPTY";
      this.state.gameState = null;
      unregisterRoom(roomCode);
      this.state.readyClients.clear();
    } else {
      if (
        !this.isTvParty &&
        playerWhoLeft?.isHost &&
        (this.state.status === "WAITING" ||
          this.state.status === "READY_TO_START" ||
          this.state.status === "FINISHED")
      ) {
        if (!remainingPlayers.some((p) => p.isHost)) {
          const nextHost = remainingPlayers.find((p) => !p.isDisconnected) || remainingPlayers[0];
          if (nextHost) nextHost.isHost = true;
        }
      }
      if (this.state.status === "PLAYING") {
        const winnerRole = playerWhoLeft?.role === "KILLER" ? "DETECTIVE" : "KILLER";
        const nextState: GameState | null = this.state.gameState && {
          ...this.state.gameState,
          winner: winnerRole,
          gameEndReason: "OPPONENT_ABANDONED",
        };
        this.finishMatch(nextState, "OPPONENT_ABANDONED", () => {
          this.broadcastRaw(JSON.stringify({ type: "OPPONENT_LEFT" }));
          this.broadcastRaw(JSON.stringify({
            type: "MATCH_OVER",
            winner: winnerRole,
            reason: "OPPONENT_ABANDONED",
            message: "Соперник не вернулся в игру по истечении 60 секунд. Зафиксировано техническое поражение.",
          }));
          this.broadcastStatus();
        }, playerWhoLeft);
        return;
      } else {
        this.broadcastRaw(JSON.stringify({ type: "OPPONENT_LEFT" }));
        this.state.status = "WAITING";
        const hostPlayer =
          remainingPlayers.find((p) => p.isHost) ||
          remainingPlayers[0];
        if (!this.isTvParty) publicRoomsRegistry.set(roomCode, {
          roomCode,
          morseCode: this.getMorseCode(),
          mode: this.state.mode,
          hostName: hostPlayer?.nickname || "Хост",
          status: "WAITING",
          playersCount: 1,
          maxPlayers: 2,
          bet: 250,
        });
      }
      this.broadcastStatus();
    }
  }

  private getRoomCode(): string {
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

  private reserveMorseCode(conn: any): string {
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

  private readonly resultStore?: MatchResultStore;
  private readonly verifyIdentity?: VerifyMatchIdentity;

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
      bet: 250,
    };
  }

  private beginMatch(online = false): void {
    this.matchStartedAt = Date.now();
    const players = Object.values(this.state.players);
    const ordinaryOnline = online && !this.state.isPassAndPlay && players.length === 2 &&
      players.every(({ clientType }) => clientType === "PLAYER") && Object.keys(this.state.tvDisplays).length === 0;
    this.matchFormat = ordinaryOnline
      ? (this.rematchReady ? "standalone_rematch" : "standalone_online")
      : undefined;
    this.rematchReady = false;
    const store = this.resultStore;
    if (!store) return;
    this.matchId = store.createMatchId();
    this.seats = new Map(players.map((player, seatNo) => {
      const prepared = this.identities.get(player);
      const identity = prepared?.identity;
      const profileId = !player.isDisconnected && !this.state.isPassAndPlay &&
        prepared?.round === this.identityRound && prepared.epoch === player.sessionEpoch &&
        identity?.status === "verified" && identity.expiresAt > Date.now() ? identity.profileId : undefined;
      const guest = prepared?.round === this.identityRound && prepared.epoch === player.sessionEpoch
        ? identity?.status === "guest"
        : undefined;
      prepared?.controller.abort();
      this.identities.delete(player);
      return [player, { seatNo, role: player.role, guest, ...store.createCredentials(), ...(profileId ? { profileId } : {}) }];
    }));
    this.identityRound += 1;
    for (const conn of this.room.getConnections?.() ?? this.room._connectionsMap?.values() ?? []) {
      const id = this.getClientIdByConnId(conn.id);
      if (id) this.sendRecovery(conn, this.state.players[id]);
    }
  }

  private requestIdentity(conn: { send(message: string): void }): void {
    if (!this.verifyIdentity || this.state.status === "PLAYING" || this.state.isPassAndPlay) return;
    try {
      conn.send(JSON.stringify({ type: "MATCH_IDENTITY_REQUEST", round: this.identityRound }));
    } catch {
      // Reconnection will request a fresh identity for the same preparation.
    }
  }

  private async prepareIdentity(conn: { id: string; send(message: string): void }, round: unknown, token: unknown): Promise<void> {
    const clientId = this.getClientIdByConnId(conn.id);
    const player = clientId ? this.state.players[clientId] : undefined;
    if (!this.verifyIdentity || !player || this.state.status === "PLAYING" ||
        player.isDisconnected || round !== this.identityRound) return;
    this.identities.get(player)?.controller.abort();
    this.identities.delete(player);
    if (token !== null && (typeof token !== "string" || token.length > 8192)) return;
    const pending = { round: this.identityRound, epoch: player.sessionEpoch, controller: new AbortController(), identity: undefined as MatchIdentity | undefined };
    this.identities.set(player, pending);
    if (token === null) {
      pending.identity = { status: "guest" };
      return;
    }
    try {
      const identity = await this.verifyIdentity(token, pending.controller.signal);
      if (this.identities.get(player) === pending && this.identityRound === pending.round &&
          player.sessionEpoch === pending.epoch && player.connectionId === conn.id && !player.isDisconnected &&
          this.state.players[player.clientId] === player) {
        pending.identity = identity;
        conn.send(JSON.stringify({ type: "MATCH_IDENTITY_STATUS", round, status: identity.status }));
      }
    } catch {
      // An unavailable verifier leaves the seat eligible for guest recovery.
    }
  }

  private sendRecovery(conn: { send(message: string): void }, player: PlayerInfo): void {
    const seat = this.seats.get(player);
    if (!seat) return;
    try {
      conn.send(JSON.stringify({
        type: "MATCH_RECOVERY", matchId: this.matchId, seatNo: seat.seatNo, key: seat.key, guest: seat.guest,
      }));
    } catch {
      // Delivery can be repeated on reconnect.
    }
  }

  private playerIndex(clientId: string): number {
    return this.seats.get(this.state.players[clientId])?.seatNo ?? Object.keys(this.state.players).indexOf(clientId);
  }

  private finishMatch(nextState: GameState | null, reason: string, publish: () => void, abandoned?: PlayerInfo): void {
    if (this.finalizing) return;
    this.clearTurnTimer();
    const winnerRole = nextState?.winner ?? null;
    const finishedAt = new Date();
    const result: MatchResult | undefined = this.matchId && this.resultStore ? {
      matchId: this.matchId,
      mode: nextState?.mode ?? this.state.mode,
      finishedAt: finishedAt.toISOString(),
      durationSeconds: Math.max(0, Math.floor((finishedAt.getTime() - (this.matchStartedAt ?? finishedAt.getTime())) / 1000)),
      reason,
      winnerRole,
      matchPot: nextState?.matchPot ?? this.state.gameState?.matchPot ?? 0,
      ...(this.matchFormat && this.matchStartedAt !== null
        ? { startedAt: new Date(this.matchStartedAt).toISOString(), format: this.matchFormat }
        : {}),
      seats: Array.from(this.seats, ([player, { seatNo, role, keyHash, profileId }]) => {
        const hasTrophyWinner = nextState?.mode === "SECRET_SERVICE" &&
          Array.isArray(nextState.spies) &&
          nextState.spies.some((s) => (s.trophies ?? 0) >= (nextState.spyTargetTrophies ?? 3));
        const won = abandoned ? player !== abandoned : nextState?.mode === "SECRET_SERVICE"
          ? (hasTrophyWinner
              ? (nextState.spies?.[seatNo]?.trophies ?? 0) >= (nextState.spyTargetTrophies ?? 3)
              : seatNo === (winnerRole === "KILLER" ? 0 : 1))
          : role === winnerRole;
        return {
          seatNo, role, keyHash, ...(profileId ? { profileId } : {}),
          outcome: !winnerRole ? "annulled" : winnerRole === "DRAW" ? "draw" : won ? "win" : "loss",
          isFlawless: won && (role !== "DETECTIVE" || (nextState?.killCount ?? 0) === 0),
        };
      }),
    } : undefined;
    this.finalizing = true;
    const complete = () => {
      this.state.gameState = nextState;
      this.state.status = "FINISHED";
      this.finalizing = false;
      for (const conn of this.room.getConnections?.() ?? this.room._connectionsMap?.values() ?? []) {
        if (this.getClientIdByConnId(conn.id)) this.requestIdentity(conn);
      }
      publish();
    };
    const retry = (error: unknown) => {
      console.error("[GameRoomServer] Match result write failed:", error);
      setTimeout(commit, 1000);
    };
    const commit = () => {
      let pending: void | Promise<void>;
      try {
        pending = result ? this.resultStore?.finalize(result) : undefined;
      } catch (error) {
        retry(error);
        return;
      }
      if (pending) void pending.then(complete, retry);
      else complete();
    };
    commit();
  }

  private async claimMatch(req: Request, url: URL, cors: Record<string, string>): Promise<Response> {
    const respond = (status: number, body: string) => Response.json({ status: body }, {
      status, headers: { ...cors, "Cache-Control": "no-store" },
    });
    if (req.method !== "POST") return respond(405, "method_not_allowed");
    const matchId = url.searchParams.get("matchId") ?? "";
    const seatNo = url.searchParams.get("seatNo") ?? "";
    const key = req.headers.get("x-match-recovery-key") ?? "";
    const token = req.headers.get("authorization")?.match(/^Bearer (\S{1,8192})$/i)?.[1];
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(matchId) ||
        !/^\d{1,2}$/.test(seatNo) || !/^[A-Za-z0-9_-]{43}$/.test(key)) return respond(404, "not_found");
    if (!token) return respond(401, "invalid");
    if (!this.verifyIdentity || !this.resultStore) return respond(503, "unavailable");
    try {
      if (!await this.resultStore.recover(matchId, Number(seatNo), key)) return respond(404, "not_found");
      const identity = await this.verifyIdentity(token, req.signal);
      if (identity.status === "unavailable") return respond(503, "unavailable");
      if (identity.status !== "verified") return respond(401, identity.status);
      const status = await this.resultStore.claim(matchId, Number(seatNo), key, identity.profileId);
      return respond(status === "not_found" ? 404 : status === "conflict" ? 409 : 200, status);
    } catch {
      return respond(503, "unavailable");
    }
  }

  private async recoverMatch(req: Request, url: URL, cors: Record<string, string>): Promise<Response> {
    const headers = { ...cors, "Cache-Control": "no-store", "Content-Type": "application/json" };
    if (req.method !== "GET") return new Response(null, { status: 405, headers });
    const matchId = url.searchParams.get("matchId") ?? "";
    const seatNo = url.searchParams.get("seatNo") ?? "";
    const key = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)?.[1];
    try {
      const result = key && /^[0-9a-f-]{36}$/i.test(matchId) && /^\d{1,2}$/.test(seatNo)
        ? await this.resultStore?.recover(matchId, Number(seatNo), key)
        : null;
      return result ? new Response(JSON.stringify(result), { headers }) : new Response(null, { status: 404, headers });
    } catch {
      return new Response(null, { status: 503, headers });
    }
  }

  async onRequest(req: Request): Promise<Response> {
    // SEC-ENV-02: cross-origin разрешён только доверенным origins (ALLOWED_ORIGINS).
    const allowedOrigins = resolveAllowedOrigins(
      ((this as any).env ?? this.room?.env ?? null) as Record<string, unknown> | null
    );
    const preflightResponse = buildPreflightResponse(req, allowedOrigins);
    if (preflightResponse) return preflightResponse;

    const corsHeaders = buildCorsHeaders(req.headers.get("origin"), allowedOrigins);
    const url = new URL(req.url);
    if (url.pathname === "/parties/main/match-result") return this.recoverMatch(req, url, corsHeaders);
    if (url.pathname === "/parties/main/match-result/claim") return this.claimMatch(req, url, corsHeaders);

    if (url.searchParams.get("action") === "verify_morse") {
      const clientIp = getClientIpFromRequest(req);
      if (!this.resolveRateLimiter.allow(clientIp)) {
        return new Response(JSON.stringify({ ok: false, error: "RATE_LIMITED" }), {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            ...corsHeaders,
          },
        });
      }
      const privateJoinId = url.searchParams.get("privateJoinId");
      const roomCode = url.searchParams.get("roomCode");
      const targetMeta = privateJoinId
        ? Array.from(publicRoomsRegistry.values()).find(
            (room) => room.isPrivate && room.status === "WAITING" && room.privateJoinId === privateJoinId
          )
        : roomCode ? publicRoomsRegistry.get(roomCode) : undefined;
      const targetRoomCode = targetMeta?.roomCode;
      const submittedMorse = normalizeMorse(url.searchParams.get("morse") || "");
      const expectedMorse = targetRoomCode
        ? roomToMorseRegistry.get(targetRoomCode) || targetMeta?.morseCode
        : null;

      if (targetMeta && expectedMorse && normalizeMorse(expectedMorse) === submittedMorse) {
        return new Response(JSON.stringify({ ok: true, roomCode: targetRoomCode }), {
          headers: {
            "Content-Type": "application/json",
            ...corsHeaders,
          },
        });
      }
      return new Response(JSON.stringify({ ok: false, error: "INVALID_MORSE_CODE" }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
        },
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
          headers: {
            "Content-Type": "application/json",
            ...corsHeaders,
          },
        });
      }
      const rawMorse = url.searchParams.get("morse") || url.searchParams.get("code") || "";
      const rawPin = url.searchParams.get("pin") || url.searchParams.get("room") || "";

      // 1. Поиск по короткому тактическому позывному Морзе (TASK-NET-002 / Коллизии онлайна)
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
          // P0-1: приватная комната не раскрывает roomCode/morseCode.
          const isTvController = url.searchParams.get("clientType") === "CONTROLLER" &&
            publicRoomsRegistry.get(single.roomCode)?.isTvParty;
          const payload = single.isPrivate && !isTvController
            ? { ...base, isPrivate: true }
            : { ...base, roomCode: single.roomCode, morseCode: normalizeMorse(rawMorse) };
          return new Response(JSON.stringify(payload), {
            headers: {
              "Content-Type": "application/json",
              ...corsHeaders,
            },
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
            {
              headers: {
                "Content-Type": "application/json",
                ...corsHeaders,
              },
            }
          );
        }
      }

      // 2. Поиск по прямому коду комнаты (для совместимости)
      if (rawPin) {
        const foundRoomCode = resolveRoomByPin(rawPin);
        if (foundRoomCode) {
          const roomMeta = publicRoomsRegistry.get(foundRoomCode);
          const morseCode = roomToMorseRegistry.get(foundRoomCode);
          const base = {
            ok: true,
            disambiguation: false,
            hostName: roomMeta?.hostName || "Хост",
            mode: roomMeta?.mode || "MANIAC_VS_OPERATIVE",
            status: roomMeta?.status || "WAITING",
            playersCount: roomMeta?.playersCount || 0,
            maxPlayers: roomMeta?.maxPlayers || 2,
          };
          // P0-1: приватная комната не отражает обратно roomCode/morseCode.
          const payload = roomMeta?.isPrivate
            ? { ...base, isPrivate: true }
            : { ...base, roomCode: foundRoomCode, morseCode: morseCode || null };
          return new Response(JSON.stringify(payload), {
            headers: {
              "Content-Type": "application/json",
              ...corsHeaders,
            },
          });
        }
      }

      return new Response(
        JSON.stringify({
          ok: false,
          error: "ROOM_NOT_FOUND",
          message: "Комната с данным позывным или кодом не найдена.",
        }),
        {
          status: 404,
          headers: {
            "Content-Type": "application/json",
            ...corsHeaders,
          },
        }
      );
    }

    const isRoomsListRequest =
      url.pathname.endsWith("/rooms") ||
      url.pathname.endsWith("/rooms/") ||
      url.pathname.includes("/lobby") ||
      url.searchParams.get("action") === "list";

    if (isRoomsListRequest) {
      const waitingRooms = listNetworkRooms(true);
      return new Response(JSON.stringify(waitingRooms), {
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
        },
      });
    }
    const allRooms = listNetworkRooms();
    return new Response(JSON.stringify(allRooms), {
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders,
      },
    });
  }

  onConnect(conn: any, ctx: { request: Request }): void {
    try {
      const url = new URL(ctx.request?.url || "", "http://localhost");
    const clientId = url.searchParams.get("clientId") || conn.id;
    const incomingNickname = url.searchParams.get("nickname") || "Игрок";
    const isHost = url.searchParams.get("isHost") === "true";
    const isPrivate = url.searchParams.get("isPrivate") === "true";
    const mode = (url.searchParams.get("mode") as GameModeType) || "MANIAC_VS_OPERATIVE";
    const randomRoles = url.searchParams.get("randomRoles") === "true";
    const clientType = (url.searchParams.get("clientType") as ClientDeviceType) || "PLAYER";
    const rawBet = parseInt(url.searchParams.get("bet") || "", 10);
    const incomingBet = !isNaN(rawBet) && rawBet > 0 ? rawBet : 250;
    const roomCode = this.getRoomCode();

    // У обычного приватного стола вход по Морзе или токену. TV Party
    // сохраняет отдельные пути входа по приглашению QR и по Морзе.
    let incomingAuthToken = url.searchParams.get("authToken");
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

    // Санитизация имени через фильтр цензуры и разрешение коллизий одинаковых имен в комнате.
    // E-1: позывной генерируется ЛЕНИВО — номер гостя расходуется только если ник пустой
    // или невалидный. При валидном нике (включая ТВ-подключения) номер не занимается.
    const busyNames = Object.values(this.state.players).map((p) => p.nickname);
    let nickname = validatePlayerName(incomingNickname).isValid
      ? sanitizePlayerName(incomingNickname)
      : guestRegistry.generateCallsign(busyNames);
    if (busyNames.includes(nickname)) {
      nickname = guestRegistry.generateCallsign(busyNames);
    }

    const returningTvWithoutRoom = clientType === "TV_DISPLAY" && incomingAuthToken &&
      !this.tvSessionToken && Object.keys(this.state.players).length === 0;
    if (this.tvLobbyClosed || returningTvWithoutRoom) {
      conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_NOT_FOUND" }));
      conn.close();
      return;
    }

    // Режим ТВ-экрана: экран не занимает слот игрока, а подписывается на события
    if (clientType === "TV_DISPLAY") {
      const existingTvIds = Object.keys(this.state.tvDisplays);
      const isExistingTv = Boolean(this.state.tvDisplays[clientId]);
      const isTokenMatchedTvReplacement = Boolean(
        this.tvSessionToken &&
          incomingAuthToken &&
          incomingAuthToken === this.tvSessionToken &&
          existingTvIds.length >= 1 &&
          !isExistingTv
      );

      // К комнате может подключиться только 1 ТВ-дисплей (SEC-05)
      if (existingTvIds.length >= 1 && !isExistingTv && !isTokenMatchedTvReplacement) {
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "MAX_TV_REACHED" }));
          conn.close();
        } catch (_err) {}
        console.warn(`[GameRoomServer] TV connection rejected for room ${this.getRoomCode()}: only 1 TV allowed.`);
        return;
      }

      if (this.tvSessionToken && incomingAuthToken !== this.tvSessionToken) {
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "UNAUTHORIZED_SESSION" }));
          conn.close();
        } catch (_err) {}
        return;
      }

      if (isTokenMatchedTvReplacement) {
        const connections = this.room?.getConnections?.() ?? this.room?._connectionsMap?.values() ?? [];
        for (const oldTvId of existingTvIds) {
          const oldConnId = this.state.tvDisplays[oldTvId]?.connectionId;
          if (oldConnId && oldConnId !== conn.id) {
            for (const previous of connections) {
              if (previous.id === oldConnId) {
                try { previous.close(1000, "TV_SESSION_REPLACED"); } catch (_) {}
                break;
              }
            }
          }
          delete this.state.tvDisplays[oldTvId];
        }
      }

      const morseCode = this.reserveMorseCode(conn);
      if (!morseCode) return;
      const existingRoom = publicRoomsRegistry.get(roomCode);
      if (!this.tvSessionToken) {
        this.tvSessionToken = generateAuthToken();
        this.isTvParty = Object.keys(this.state.players).length === 0;
        if (this.isTvParty) this.state.isPrivate = true;
      }
      clearTimeout(this.tvLobbyDisconnectTimer);
      this.tvLobbyDisconnectTimer = undefined;
      const previousTvConnectionId = this.state.tvDisplays[clientId]?.connectionId;
      this.state.tvDisplays[clientId] = { clientId, connectionId: conn.id };
      if (this.isTvParty && previousTvConnectionId && previousTvConnectionId !== conn.id) {
        const connections = this.room?.getConnections?.() ?? this.room?._connectionsMap?.values() ?? [];
        for (const previous of connections) {
          if (previous.id === previousTvConnectionId) {
            try { previous.close(4001, "SESSION_SUPERSEDED"); } catch (_) {}
            break;
          }
        }
      }
      try {
        conn.send(JSON.stringify({ type: "AUTH_TOKEN", authToken: this.tvSessionToken, clientId }));
      } catch (_err) {}
      if (!this.state.status || this.state.status === "EMPTY") {
        this.state.status = "WAITING";
        this.state.mode = mode;
      }
      const roomBet = existingRoom?.bet || incomingBet || 250;
      this.state.bet = roomBet;

      if (!this.state.gameState) {
        this.state.gameState = createInitialState(
          this.state.mode,
          "ONLINE",
          "KILLER",
          2,
          this.state.mode === "SECRET_SERVICE" ? 2 : 3,
          16
        );
        this.state.gameState.matchBet = roomBet;
        this.state.gameState.matchPot = roomBet * 2;
      }

      if (this.isTvParty) publicRoomsRegistry.set(roomCode, {
        roomCode,
        morseCode,
        mode: this.state.mode,
        hostName: nickname || "TV_HOST",
        status: this.state.status,
        playersCount: Object.keys(this.state.players).length,
        maxPlayers: this.getMaxPlayersForMode(this.state.mode),
        bet: roomBet,
        isPrivate: true,
        isTvParty: true,
      });

      defer(() => {
        this.broadcastStatus();
        if (this.state.gameState) {
          try {
            const tvMasked = this.maskStateForTv(this.state.gameState);
            conn.send(
              JSON.stringify({
                type: "STATE_SNAPSHOT",
                role: "SPECTATOR",
                status: this.state.status,
                gameState: tvMasked,
                state: tvMasked,
              })
            );
          } catch (_) {}
          this.broadcastState();
        }
      });
      return;
    }

    const generateToken = generateAuthToken;

    // Повторное подключение игрока: поиск по clientId или по authToken
    let existingPlayerId: string | null = null;
    if (this.state.players[clientId]) {
      existingPlayerId = clientId;
    } else if (incomingAuthToken) {
      const matchByToken = Object.values(this.state.players).find((p) =>
        this.isValidAuthToken(p, incomingAuthToken)
      );
      if (matchByToken) {
        existingPlayerId = matchByToken.clientId;
      }
    }

    // P0-2: Хост может восстановить свою сессию только при предъявлении валидного hostToken.
    // E-4: принимается текущий hostToken либо предыдущий в пределах окна совместимости.
    const incomingHostTokenParam = url.searchParams.get("hostToken") || "";
    let restoredViaHostToken = false;
    if (!existingPlayerId && incomingHostTokenParam) {
      if (this.isValidHostToken(incomingHostTokenParam)) {
        const hostEntry = Object.values(this.state.players).find((p) => p.isHost);
        if (hostEntry) {
          existingPlayerId = hostEntry.clientId;
          incomingAuthToken = incomingAuthToken || hostEntry.authToken || null;
          restoredViaHostToken = true;
        }
      } else if (Object.values(this.state.players).some((p) => p.isHost)) {
        // E-4: истёкший/недействительный hostToken при живом хосте — отказ в восстановлении.
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "UNAUTHORIZED_SESSION" }));
          conn.close();
        } catch (_err) {}
        return;
      }
    }

    // SEC-NET-06: явный конфликт сессий — валидный authToken принадлежит игроку A,
    // но переданный clientId занят другим существующим игроком B.
    if (incomingAuthToken && this.state.players[clientId]) {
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
      const existingPlayer = this.state.players[existingPlayerId];
      const expectedToken = existingPlayer.authToken;

      // Если у игрока зарегистрирован секретный токен, он обязан совпадать
      // (либо быть действующим предыдущим токеном в пределах окна совместимости).
      if (expectedToken && !this.isValidAuthToken(existingPlayer, incomingAuthToken)) {
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "UNAUTHORIZED_SESSION" }));
          conn.close();
        } catch (_err) {}
        return;
      }

      // SEC-NET-06: запоминаем прежний сокет ДО перепривязки, чтобы затем
      // атомарно заместить его новым соединением.
      const previousConnectionId = existingPlayer.connectionId;

      const pendingTimer = this.disconnectTimers.get(existingPlayerId);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        this.disconnectTimers.delete(existingPlayerId);
      }

      if (this.dualDisconnectTimer) {
        clearTimeout(this.dualDisconnectTimer);
        this.dualDisconnectTimer = null;
        const elapsed = this.dualDisconnectStartedAt ? Date.now() - this.dualDisconnectStartedAt : 0;
        const remainingGrace = Math.max(1000, DISCONNECT_GRACE_PERIOD_MS - elapsed);
        this.dualDisconnectStartedAt = null;

        for (const [otherId] of Object.entries(this.state.players)) {
          if (otherId !== existingPlayerId) {
            const timer = setTimeout(() => {
              this.handleIndividualGraceTimeout(otherId);
            }, remainingGrace);
            this.disconnectTimers.set(otherId, timer);
          }
        }
      }

      // Если clientId изменился при том же токене, переносим сессию
      if (existingPlayerId !== clientId) {
        delete this.state.players[existingPlayerId];
        existingPlayer.clientId = clientId;
        this.state.players[clientId] = existingPlayer;
        if (this.state.readyClients.has(existingPlayerId)) {
          this.state.readyClients.delete(existingPlayerId);
          this.state.readyClients.add(clientId);
        }
      }

      // SEC-NET-06: инкремент epoch и обновление connectionId делаются ДО закрытия
      // старого сокета, чтобы его последующий onClose уже видел несовпадение.
      this.identities.get(existingPlayer)?.controller.abort();
      this.identities.delete(existingPlayer);
      this.state.players[clientId].connectionId = conn.id;
      this.state.players[clientId].clientType = clientType;
      this.state.players[clientId].isDisconnected = false;
      this.state.players[clientId].sessionEpoch =
        (this.state.players[clientId].sessionEpoch ?? 0) + 1;

      // Кластер 3: при каждом успешном (re)bind сессии выдаём новый authToken.
      // Прежний токен остаётся валидным в течение окна совместимости.
      const rotatedAuthToken = this.rotateAuthToken(this.state.players[clientId]);

      // E-4: при восстановлении хоста по hostToken ротируем и его.
      // Прежний hostToken остаётся валидным в течение окна совместимости.
      const rotatedHostToken =
        restoredViaHostToken && this.state.players[clientId].isHost
          ? this.rotateHostToken()
          : null;

      // SEC-NET-06: замещаем живой старый сокет новым (один authToken = один сокет).
      if (previousConnectionId && previousConnectionId !== conn.id) {
        const activeConnections: any[] = this.room?._connectionsMap
          ? Array.from(this.room._connectionsMap.values())
          : typeof this.room?.getConnections === "function"
            ? Array.from(this.room.getConnections())
            : [];
        const previousConn = activeConnections.find(
          (c) => c && c.id === previousConnectionId
        );
        if (previousConn) {
          try {
            previousConn.send?.(
              JSON.stringify({ type: "SESSION_SUPERSEDED", reason: "NEW_SESSION" })
            );
          } catch (_err) {}
          try {
            previousConn.close?.();
          } catch (_err) {}
        }
      }

      if (this.state.status === "PLAYING" && this.state.gameState?.currentTurn === this.state.players[clientId]?.role && !this.pausedByTv) {
        this.resumeTurnTimer();
      }

      try {
        // SEC-NET-06: индекс игрока считаем по НОВОМУ clientId (после переноса сессии),
        // а не по удалённому existingPlayerId (иначе получаем -1).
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
                turnRemainingMs: this.turnTimerState.isPaused
                  ? this.turnTimerState.remainingMs
                  : this.turnTimerState.timer
                    ? Math.max(
                        0,
                        this.turnTimerState.remainingMs -
                          (Date.now() - this.turnTimerState.startedAt)
                      )
                    : this.turnTimerState.remainingMs,
                turnTimerPaused: this.turnTimerState.isPaused,
              }
            : {};
        conn.send(
          JSON.stringify({
            type: "SESSION_RESTORED",
            role: existingPlayer.role,
            status: this.state.status,
            gameState: maskedSnapshot,
            state: maskedSnapshot,
            authToken: rotatedAuthToken,
            clientId,
            ...turnTimerFields,
          })
        );
        conn.send(
          JSON.stringify({
            type: "STATE_SNAPSHOT",
            role: existingPlayer.role,
            status: this.state.status,
            gameState: maskedSnapshot,
            state: maskedSnapshot,
            authToken: rotatedAuthToken,
            clientId,
            ...turnTimerFields,
          })
        );
      } catch (_err) {}

      this.sendRecovery(conn, existingPlayer);
      this.requestIdentity(conn);
      defer(() => {
        this.broadcastRaw(JSON.stringify({ type: "PRESENCE_CHANGED", connected: true }));
        this.broadcastRaw(
          JSON.stringify({
            type: "PLAYER_RECONNECTED",
            clientId,
          })
        );
        this.broadcastStatus();
        this.broadcastState();
      });
      return;
    }

    if (this.tvLobbyDisconnectTimer) {
      conn.send(JSON.stringify({ type: "ERROR", message: "TV_LOBBY_UNAVAILABLE" }));
      conn.close();
      return;
    }

    // P0-2: В фазе PLAYING новый клиент без валидного authToken/hostToken
    // не имеет права занимать чужой активный слот игрока.
    if (this.state.status === "PLAYING") {
      const incomingHostToken = url.searchParams.get("hostToken") || "";
      const hasValidHostToken = this.isValidHostToken(incomingHostToken);
      if (!hasValidHostToken) {
        try {
          conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_IN_PROGRESS" }));
          conn.close();
        } catch (_err) {}
        console.warn(
          `[GameRoomServer] Connection rejected during PLAYING: no valid auth/host token for room ${roomCode}.`
        );
        return;
      }
    }

    const activePlayersCount = Object.keys(this.state.players).length;

    // Подключение к несуществующей комнате
    if (!isHost && activePlayersCount === 0 && Object.keys(this.state.tvDisplays).length === 0) {
      try {
        conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_NOT_FOUND" }));
        conn.close();
      } catch (_err) {}
      return;
    }

    // Проверка лимита игроков в соответствии с выбранным режимом
    const maxPlayersForMode = this.getMaxPlayersForMode(this.state.mode);
    if (activePlayersCount >= maxPlayersForMode) {
      try {
        conn.send(JSON.stringify({ type: "ERROR", message: "ROOM_FULL" }));
        conn.close();
      } catch (_err) {}
      console.warn(`[GameRoomServer] Connection rejected: room ${roomCode} is full (${activePlayersCount}/${maxPlayersForMode}).`);
      return;
    }

    // P0-1: isHost из query НЕ является источником правды.
    // Хостом признаётся только первый создатель комнаты либо владелец валидного hostToken.
    // E-4: валиден текущий hostToken либо предыдущий в пределах окна совместимости.
    const hostTokenFromQuery = url.searchParams.get("hostToken") || incomingAuthToken || "";
    const hasValidHostToken = this.isValidHostToken(hostTokenFromQuery);
    const isRoomCreator = activePlayersCount === 0;
    const isAuthorizedHost = !this.isTvParty && (isRoomCreator || hasValidHostToken);

    if (isAuthorizedHost) {
      const morseCode = this.reserveMorseCode(conn);
      if (!morseCode) return;
      const authToken = generateToken();
      // P0-1: hostToken выдаётся только создателю/владельцу комнаты.
      // E-4: при восстановлении по действующему hostToken ротируем его
      // (прежний остаётся валидным в окне совместимости), иначе выдаём новый.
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
        conn.send(
          JSON.stringify({
            type: "AUTH_TOKEN",
            authToken,
            hostToken,
            clientId,
          })
        );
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
        playersCount: 1,
        maxPlayers: 2,
        bet: incomingBet,
        isPrivate,
        privateJoinId: isPrivate ? (publicRoomsRegistry.get(roomCode)?.privateJoinId ?? generateToken()) : undefined,
      });
      defer(() => {
        this.broadcastStatus();
      });
    } else {
      const hostId = Object.keys(this.state.players)[0];
      const hostPlayer = hostId ? this.state.players[hostId] : null;

      const hostIsKiller = randomRoles ? Math.random() < 0.5 : true;
      if (hostPlayer) {
        hostPlayer.role = hostIsKiller ? "KILLER" : "DETECTIVE";
      }

      const authToken = generateToken();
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
        conn.send(
          JSON.stringify({
            type: "AUTH_TOKEN",
            authToken,
            clientId,
          })
        );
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
        2,
        this.state.mode === "SECRET_SERVICE" ? 2 : 3,
        16,
        nickname
      );
      const existingRoom = publicRoomsRegistry.get(roomCode);
      const roomBet = existingRoom?.bet || this.state.bet || incomingBet || 250;
      this.state.bet = roomBet;
      this.state.gameState.matchBet = roomBet;
      this.state.gameState.matchPot = roomBet * 2;
      this.state.status = this.isTvParty ? "WAITING" : "READY_TO_START";
      if (existingRoom) {
        existingRoom.status = this.state.status;
        existingRoom.playersCount = 2;
      } else {
        publicRoomsRegistry.set(roomCode, {
          roomCode,
          morseCode: this.getMorseCode(),
          mode: this.state.mode,
          hostName: hostPlayer?.nickname || "Хост",
          status: "READY_TO_START",
          playersCount: 2,
          maxPlayers: 2,
          bet: roomBet,
          isPrivate: this.state.isPrivate || false,
        });
      }

      defer(() => {
        this.broadcastStatus();
        this.broadcastState();
      });
    }
    } catch (err) {
      console.error("[GameRoomServer] onConnect failed safely:", err);
    }
  }

  private closeTvLobby(): void {
    this.tvLobbyClosed = true;
    const playerConnectionIds = new Set(Object.values(this.state.players).map(({ connectionId }) => connectionId));
    const tvConnectionIds = new Set(Object.values(this.state.tvDisplays).map(({ connectionId }) => connectionId));
    for (const player of Object.values(this.state.players)) {
      this.identities.get(player)?.controller.abort();
      this.identities.delete(player);
    }
    this.close();
    this.tvSessionToken = undefined;
    this.state.players = {};
    this.state.tvDisplays = {};
    this.state.readyClients.clear();
    this.state.status = "EMPTY";
    this.state.gameState = null;
    const connections = this.room?.getConnections?.() ?? this.room?._connectionsMap?.values() ?? [];
    for (const conn of connections) {
      try {
        if (playerConnectionIds.has(conn.id)) {
          conn.send(JSON.stringify({ type: "ERROR", message: "TV_LOBBY_CLOSED" }));
          conn.close();
        } else if (tvConnectionIds.has(conn.id)) {
          conn.close();
        }
      } catch (_) {}
    }
  }

  onClose(conn: any): void {
    if (conn?.id) {
      this.wsRateLimiter.delete(conn.id);
      this.resolveRateLimiter.delete(conn.id);
    }
    // Проверяем, не ТВ ли это отключился
    for (const [tvId, tv] of Object.entries(this.state.tvDisplays)) {
      if (tv.connectionId === conn.id) {
        delete this.state.tvDisplays[tvId];
        const remainingTvCount = Object.keys(this.state.tvDisplays).length;
        const remainingPlayersCount = Object.keys(this.state.players).length;
        if (this.isTvParty && (this.state.status === "WAITING" || this.state.status === "READY_TO_START")) {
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
    if (!clientId) return;

    // SEC-NET-06: строгая защита от stale-close. Если слот уже перепривязан
    // к новому сокету, закрытие старого считается устаревшим и не должно
    // менять состояние, слать PRESENCE_CHANGED или запускать таймеры.
    if (this.state.players[clientId]?.connectionId !== conn.id) {
      return;
    }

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
    this.state.readyClients.delete(clientId);
    if (this.state.status === "READY_TO_START" && this.state.readyClients.size < 2) {
      this.state.status = "WAITING";
      this.broadcastStatus();
    } else if (this.isTvParty) {
      this.broadcastStatus();
    }
    if (!this.isTvParty && playerWhoLeft?.isHost && this.state.status === "WAITING" &&
      Object.keys(this.state.tvDisplays).length === 0) {
      // SEC-NET-07: комната уничтожается сразу, не дожидаясь grace-таймера,
      // поэтому номер гостя нужно освободить здесь же, иначе он «зависнет» занятым.
      if (playerWhoLeft.nickname) {
        guestRegistry.releaseByCallsign(playerWhoLeft.nickname);
      }
      unregisterRoom(this.getRoomCode());
    }

    // Если отключился игрок, чей сейчас ход — замораживаем блиц-таймер
    if (this.state.status === "PLAYING" && this.state.gameState?.currentTurn === playerWhoLeft?.role) {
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

    const timer = setTimeout(() => {
      this.handleIndividualGraceTimeout(clientId);
    }, DISCONNECT_GRACE_PERIOD_MS);

    this.disconnectTimers.set(clientId, timer);

    // Проверка Dual Disconnect (все зарегистрированные участники отключены во время PLAYING)
    const playerKeys = Object.keys(this.state.players);
    if (this.state.status === "PLAYING" && playerKeys.length >= 2 && this.disconnectTimers.size >= playerKeys.length) {
      for (const t of this.disconnectTimers.values()) {
        clearTimeout(t);
      }
      this.disconnectTimers.clear();

      this.dualDisconnectStartedAt = Date.now();
      this.dualDisconnectTimer = setTimeout(() => {
        this.handleDualDisconnectTimeout();
      }, DISCONNECT_GRACE_PERIOD_MS);

      this.broadcastRaw(
        JSON.stringify({
          type: "DUAL_DISCONNECT_PAUSE",
          gracePeriodMs: DISCONNECT_GRACE_PERIOD_MS,
        })
      );
      this.broadcastStatus();
    }
  }

  /**
   * Возвращает secretId активного агента SECRET_SERVICE для проверки радиуса 3x3.
   * Точно повторяет fallback из spyCatch/spyInterrogate: если тайная личность
   * отсутствует на доске или мертва — берётся первый живой персонаж.
   */
  private resolveSpyActorSecretId(): string {
    const gameState = this.state.gameState;
    if (!gameState) return "";
    const spies = gameState.spies || [];
    const activeSpyIndex = gameState.activeSpyIndex ?? 0;
    const activeSpy = spies[activeSpyIndex];
    let secretId: string | undefined = activeSpy?.secretId;
    const isOnBoard = secretId
      ? gameState.board.flat().some((c) => c.id === secretId && c.isAlive)
      : false;
    if (!isOnBoard) {
      const firstAlive = gameState.board.flat().find((c) => c.isAlive);
      if (firstAlive) secretId = firstAlive.id;
    }
    return secretId ?? "";
  }

  validateActionLogic(
    action: any,
    player: PlayerInfo | null,
    isTvSender: boolean = false
  ): { valid: boolean; reason?: string } {
    if (!this.state.gameState) {
      return { valid: false, reason: "GAME_NOT_FOUND" };
    }
    if (this.state.gameState.winner) {
      return { valid: false, reason: "GAME_ALREADY_FINISHED" };
    }
    if (PROHIBITED_ACTIONS.has(action?.type)) {
      return { valid: false, reason: "PROHIBITED_ACTION" };
    }

    const isSoloTvPassAndPlay =
      this.state.isPassAndPlay === true ||
      (Object.keys(this.state.players).length === 1 && Object.keys(this.state.tvDisplays).length > 0);

    // 1. Проверка очередности хода
    if (!isSoloTvPassAndPlay && player) {
      if (this.state.mode === "SECRET_SERVICE") {
        const activeSpyIndex = this.state.gameState.activeSpyIndex ?? 0;
        const playerIndex = this.playerIndex(player.clientId);
        const isTurnValid = playerIndex !== -1
          ? activeSpyIndex === playerIndex
          : (player.isHost ? activeSpyIndex === 0 : activeSpyIndex === 1);
        if (!isTurnValid) {
          console.warn(
            `Move rejected: wrong turn in SECRET_SERVICE. Player isHost: ${player.isHost}, activeSpyIndex: ${activeSpyIndex}`
          );
          return { valid: false, reason: "NOT_YOUR_TURN" };
        }
      } else {
        const currentTurn = this.state.gameState.currentTurn;
        if (player.role !== currentTurn) {
          console.warn(
            `Move rejected: wrong turn. Player role: ${player.role}, currentTurn: ${currentTurn}`
          );
          return { valid: false, reason: "NOT_YOUR_TURN" };
        }
      }
    }

    // 2. Валидация маневра SHIFT_BOARD
    if (action.type === "SHIFT_BOARD") {
      const payload = action.payload || {};
      const { shiftType, index, direction } = payload;
      if (shiftType !== "ROW" && shiftType !== "COL") {
        return { valid: false, reason: "INVALID_SHIFT_TYPE" };
      }
      const boardSize = this.state.gameState.board?.length || 5;
      if (typeof index !== "number" || index < 0 || index >= boardSize) {
        return { valid: false, reason: "INDEX_OUT_OF_BOUNDS" };
      }
      if (direction !== "FORWARD" && direction !== "BACKWARD") {
        return { valid: false, reason: "INVALID_DIRECTION" };
      }
      if (this.state.gameState.lastShift && isOppositeShift(this.state.gameState.lastShift, shiftType, index, direction)) {
        return { valid: false, reason: "OPPOSITE_SHIFT_BLOCKED" };
      }
      return { valid: true };
    }

    // 2.1 Валидация действий по режимам игры и защита от читов (P0 Security)
    // P0-3: Режимная валидация действий — действие обязано принадлежать активному режиму.
    if (!isActionAllowedForMode(this.state.mode, action.type)) {
      return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
    }

    // В SECRET_SERVICE очередь уже проверена по номеру места активного агента.
    // Зачистка доступна обоим агентам, когда им принадлежит ход.
    if (!isSoloTvPassAndPlay && player && this.state.mode !== "LINE_UP" &&
        !(this.state.mode === "SECRET_SERVICE" && action.type === "CLEANUP")) {
      const requiredRole = ROLE_RESTRICTED_ACTIONS.get(action.type);
      if (requiredRole && player.role !== requiredRole) {
        return { valid: false, reason: "INVALID_ACTION_FOR_ROLE" };
      }
    }

    if (action.type === "CAPTURE_SPY" || action.type === "INTERROGATE") {
      if (this.state.mode !== "SECRET_SERVICE") {
        return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
      }
    }
    if (action.type === "TARGET_KILL") {
      if (this.state.mode !== "MANIAC_VS_OPERATIVE") {
        return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
      }
    }
    if (action.type === "STEAL" || action.type === "ROB_NEIGHBOR" || action.type === "ROB") {
      if (this.state.mode !== "THIEF_HUNT") {
        return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
      }
    }

    // 3. Валидация целевых действий
    const targetId = action.payload?.targetId || action.payload?.targetCardId;
    if (targetId && typeof targetId === "string") {
      const allChars = this.state.gameState.board?.flat() || [];
      const targetChar = allChars.find((c) => c.id === targetId);
      if (!targetChar) {
        return { valid: false, reason: "TARGET_NOT_FOUND" };
      }

      if (
        action.type === "KILL_CHARACTER" ||
        action.type === "TARGET_KILL" ||
        action.type === "EXONERATE" ||
        action.type === "ACCUSE" ||
        action.type === "ARREST" ||
        action.type === "STEAL" ||
        action.type === "ROB_NEIGHBOR" ||
        action.type === "ROB"
      ) {
        if (!targetChar.isAlive) {
          return { valid: false, reason: "TARGET_ALREADY_DEAD" };
        }
      }

      if (
        action.type === "STEAL" ||
        action.type === "ROB_NEIGHBOR" ||
        action.type === "ROB"
      ) {
        if (targetChar.isRobbed) {
          return { valid: false, reason: "TARGET_ALREADY_ROBBED" };
        }
      }
    }

    // 4. Серверная проверка радиуса 3x3 для пространственных действий.
    // Зеркалирует правила gameLogic: соседство по Чебышёву, без замыкания тором.
    const spatialTargetId = action.payload?.targetId || action.payload?.targetCardId;
    if (spatialTargetId && typeof spatialTargetId === "string") {
      const board = this.state.gameState.board;
      let allowed = true;

      if (action.type === "KILL_CHARACTER" || action.type === "TARGET_KILL") {
        allowed = areAdjacent(board, this.state.gameState.killerSecretId, spatialTargetId);
      } else if (
        action.type === "ROB_NEIGHBOR" ||
        action.type === "ROB" ||
        action.type === "STEAL"
      ) {
        allowed =
          areAdjacent(board, this.state.gameState.killerSecretId, spatialTargetId) ||
          spatialTargetId === this.state.gameState.killerSecretId;
      } else if (action.type === "ACCUSE" || action.type === "ARREST") {
        const activeMode = this.state.gameState.mode || this.state.mode;
        allowed = isPoliceAccuseTargetInRange(
          board,
          activeMode,
          this.state.gameState.detectiveSecretId,
          this.state.gameState.uniformedOfficers,
          spatialTargetId,
        );
      } else if (action.type === "CAPTURE_SPY" || action.type === "INTERROGATE") {
        const actorSecretId = this.resolveSpyActorSecretId();
        allowed =
          areAdjacent(board, actorSecretId, spatialTargetId) ||
          spatialTargetId === actorSecretId;
      }
      // EXONERATE (цель из detectiveHand), LINE_UP (DUEL_*) и прочие
      // не пространственные действия радиус не проверяют.

      if (!allowed) {
        return { valid: false, reason: "TARGET_NOT_IN_RADIUS" };
      }
    }

    return { valid: true };
  }

  onMessage(message: string, sender: any): void {
    if (this.finalizing) return;
    if (sender?.id && !this.wsRateLimiter.allow(sender.id)) {
      return;
    }
    try {
      if (typeof message !== "string" || message.length > 512 * 1024) {
        return;
      }
      let action = JSON.parse(message);
      if (!action || typeof action !== "object" || Array.isArray(action)) return;
      if (action.type === "DISPATCH_ACTION") {
        if (action.action && typeof action.action === "object") {
          action = {
            ...action.action,
            senderClientId: action.senderClientId || action.action.senderClientId,
          };
        } else if (action.payload && action.actionType) {
          action = {
            type: action.actionType,
            payload: action.payload,
            senderClientId: action.senderClientId,
          };
        }
      }
      if (typeof action.type !== "string" || !/^[A-Z0-9_]{3,50}$/.test(action.type)) {
        return;
      }
      if (action.type === "PING") {
        try {
          sender?.send(JSON.stringify({ type: "PONG" }));
        } catch (_) {}
        return;
      }

      if (action.type === "MATCH_IDENTITY") {
        if (sender?.id) void this.prepareIdentity(sender, action.round, action.token);
        return;
      }

      if (action.type === "CLIENT_BACKGROUNDED") {
        // SEC-NET-06: игрока определяем строго по серверному connectionId,
        // а не по клиентскому senderClientId — осиротевший сокет не должен
        // подделывать присутствие другого игрока.
        const senderClientId = this.getClientIdByConnId(sender?.id);
        if (senderClientId && this.state.players[senderClientId]) {
          this.state.players[senderClientId].isBackground = Boolean(action.payload?.isBackground);
        }
        return;
      }

      if (action.type === "RESOLVE_ROOM") {
        const resolveKey = sender?.id || "anonymous";
        if (!this.resolveRateLimiter.allow(resolveKey)) {
          try {
            sender?.send(
              JSON.stringify({
                type: "RESOLVE_FAILED",
                payload: { ok: false, error: "RATE_LIMITED" },
              })
            );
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
            // P0-1: приватная комната не раскрывает roomCode/morseCode.
            const resolvedPayload = single.isPrivate
              ? { ...base, isPrivate: true }
              : { ...base, roomCode: single.roomCode, morseCode: normalizeMorse(morse) };
            try {
              sender?.send(
                JSON.stringify({ type: "ROOM_RESOLVED", payload: resolvedPayload })
              );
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
              sender?.send(
                JSON.stringify({ type: "ROOM_RESOLVED", payload: disambiguationPayload })
              );
            } catch (_) {}
            return;
          }
        }

        if (pin) {
          const foundRoomCode = resolveRoomByPin(pin);
          if (foundRoomCode) {
            const roomMeta = publicRoomsRegistry.get(foundRoomCode);
            const morseCode = roomToMorseRegistry.get(foundRoomCode);
            const base = {
              ok: true,
              disambiguation: false,
              hostName: roomMeta?.hostName || "Хост",
              status: roomMeta?.status || "WAITING",
              mode: roomMeta?.mode || "MANIAC_VS_OPERATIVE",
              playersCount: roomMeta?.playersCount || 0,
              maxPlayers: roomMeta?.maxPlayers || 2,
            };
            // P0-1: приватная комната не отражает обратно roomCode/morseCode.
            const resolvedPayload = roomMeta?.isPrivate
              ? { ...base, isPrivate: true }
              : { ...base, roomCode: foundRoomCode, morseCode: morseCode || null };
            try {
              sender?.send(
                JSON.stringify({ type: "ROOM_RESOLVED", payload: resolvedPayload })
              );
            } catch (_) {}
            return;
          }
        }

        try {
          sender?.send(
            JSON.stringify({
              type: "RESOLVE_FAILED",
              payload: {
                ok: false,
                error: "ROOM_NOT_FOUND",
              },
            })
          );
        } catch (_) {}
        return;
      }

      // Проверка на TV_DISPLAY и системные экшены: телевизор и клиенты не могут отдавать команды рестарта/накрутки банка/управления таймером
      if (PROHIBITED_ACTIONS.has(action.type)) {
        console.warn(`[GameRoomServer] Blocked prohibited client action: ${action.type}`);
        return;
      }

      delete (action as any).senderId;
      delete (action as any).nextTurn;
      delete (action as any).nextSpyIndex;
      delete (action as any).senderClientId;

      const isTvSender = Object.values(this.state.tvDisplays).some(
        (tv) => tv.connectionId === sender?.id
      );
      const TV_ALLOWED_ACTIONS = [
        "START_MATCH",
        "CHANGE_SETTINGS",
        "TV_CONFIRM_RESTART",
        "TV_EXIT_TO_LOBBY",
        "TV_CLOSE_LOBBY",
        "TV_TOGGLE_PAUSE",
        "TV_TOGGLE_MUTE",
      ];
      if (isTvSender && !TV_ALLOWED_ACTIONS.includes(action.type)) {
        console.warn(`[GameRoomServer] Action ${action.type} rejected: TV_DISPLAY cannot issue game actions.`);
        return;
      }

      const senderClientId = this.getClientIdByConnId(sender?.id);
      if (!senderClientId || !this.state.players[senderClientId]) {
        const isTestPreview =
          typeof process !== "undefined" &&
          (process.env?.VITEST || process.env?.NODE_ENV === "test") &&
          (action.type === "LINE_PREVIEW" || action.type === "PREVIEW_SHIFT");
        if (!isTestPreview && !isTvSender) {
          return;
        }
      }

      const player = senderClientId ? this.state.players[senderClientId] : null;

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
        const rawId = action.actionId ?? action.requestId ?? action.idempotencyKey;
        if ((typeof rawId === "string" || typeof rawId === "number") && String(rawId).length <= 128) {
          const dedupKey = `:${rawId}`;
          if (this.processedActionIds.includes(dedupKey)) return;
          this.processedActionIds.push(dedupKey);
          if (this.processedActionIds.length > 50) this.processedActionIds.shift();
        }
      }

      if (action.type === "INIT" || action.type === "CREATE_ROOM" || action.type === "INIT_ROOM") {
        const mode = action.payload?.mode || this.state.mode || "MANIAC_VS_OPERATIVE";
        this.state.mode = mode;
        if (!this.state.gameState) {
          this.state.gameState = createInitialState(
            mode,
            "ONLINE",
            "KILLER",
            2,
            mode === "SECRET_SERVICE" ? 2 : 3,
            16
          );
          const currentBet = this.state.bet || 250;
          this.state.gameState.matchBet = currentBet;
          this.state.gameState.matchPot = currentBet * 2;
        }
        this.broadcastStatus();
        this.broadcastState();
        try {
          const playerIndex = senderClientId ? this.playerIndex(senderClientId) : -1;
          const masked = isTvSender
            ? this.maskStateForTv(this.state.gameState)
            : this.maskStateForPlayer(
                this.state.gameState,
                player?.role,
                player?.isHost,
                this.state.isPassAndPlay,
                playerIndex
              );
          sender?.send(
            JSON.stringify({
              type: "STATE_SNAPSHOT",
              state: masked,
              gameState: masked,
              role: isTvSender ? "SPECTATOR" : player?.role,
              status: this.state.status,
            })
          );
        } catch (_) {}
        return;
      }

      if (action.type === "PLAYER_LEFT_EXPLICIT") {
        if (senderClientId) {
          const pendingTimer = this.disconnectTimers.get(senderClientId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            this.disconnectTimers.delete(senderClientId);
          }
          if (player?.nickname) {
            guestRegistry.releaseByCallsign(player.nickname);
          }
          delete this.state.players[senderClientId];
          this.state.readyClients.delete(senderClientId);
          if (this.state.status === "READY_TO_START" && this.state.readyClients.size < 2) {
            this.state.status = "WAITING";
          }
          this.state.restartRequestedBy = null;

          const roomCode = this.getRoomCode();
          const remainingPlayers = Object.values(this.state.players);
          const remainingPlayersCount = remainingPlayers.length;

          if (remainingPlayersCount === 0) {
            const hasTv = Object.keys(this.state.tvDisplays).length > 0 || Boolean(this.tvLobbyDisconnectTimer);
            this.state.status = hasTv ? "WAITING" : "EMPTY";
            this.state.gameState = null;
            if (!hasTv) unregisterRoom(roomCode);
            this.state.readyClients.clear();
            if (hasTv) this.broadcastStatus();
          } else {
            if (!this.isTvParty && player?.isHost && (this.state.status === "WAITING" || this.state.status === "READY_TO_START")) {
              if (!remainingPlayers.some((p) => p.isHost)) {
                remainingPlayers[0].isHost = true;
              }
            }
            if (this.state.status === "PLAYING") {
              this.finishMatch(this.state.gameState, "PLAYER_LEFT_EXPLICIT", () => {
                this.broadcastRaw(JSON.stringify({ type: "OPPONENT_LEFT" }));
                this.broadcastStatus();
              });
              return;
            } else {
              this.broadcastRaw(JSON.stringify({ type: "OPPONENT_LEFT" }));
              this.state.status = "WAITING";
              const hostPlayer =
                remainingPlayers.find((p) => p.isHost) ||
                remainingPlayers[0];
              if (!this.isTvParty) publicRoomsRegistry.set(roomCode, {
                roomCode,
                morseCode: this.getMorseCode(),
                mode: this.state.mode,
                hostName: hostPlayer?.nickname || "Хост",
                status: "WAITING",
                playersCount: 1,
                maxPlayers: 2,
                bet: 250,
              });
            }
            this.broadcastStatus();
          }
        }
        return;
      }

      if (action.type === "REQUEST_RESTART") {
        this.state.pendingRematchMode = action.payload?.rematchMode || "SWAP";
        this.state.restartRequestedBy = senderClientId;
        this.broadcastRaw(
          JSON.stringify({
            type: "REQUEST_RESTART",
            payload: action.payload || { requestedBy: player?.isHost ? "HOST" : "GUEST" },
          })
        );
        return;
      }

      if (action.type === "REJECT_RESTART") {
        this.state.restartRequestedBy = null;
        this.broadcastRaw(JSON.stringify({ type: "REJECT_RESTART" }));
        return;
      }

      if (action.type === "CHANGE_SETTINGS") {
        if (!player?.isHost && !(this.isTvParty && isTvSender)) {
          try {
            sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
          } catch (_err) {}
          console.warn("[GameRoomServer] Action rejected: CHANGE_SETTINGS can only be initiated by host or TV display.");
          return;
        }
        if (this.state.status !== "WAITING" && this.state.status !== "READY_TO_START") {
          try {
            sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PHASE" }));
          } catch (_err) {}
          return;
        }
        if (action.payload?.mode) {
          this.state.mode = action.payload.mode;
        }
        if (action.payload?.roleDistribution) {
          this.state.roleDistribution = action.payload.roleDistribution;
          const playerIds = Object.keys(this.state.players);
          const hostId = playerIds.find((id) => this.state.players[id].isHost);
          const guestId = playerIds.find((id) => !this.state.players[id].isHost);
          if (hostId && guestId) {
            if (this.state.roleDistribution === "HOST_KILLER") {
              this.state.players[hostId].role = "KILLER";
              this.state.players[guestId].role = "DETECTIVE";
            } else if (this.state.roleDistribution === "HOST_DETECTIVE") {
              this.state.players[hostId].role = "DETECTIVE";
              this.state.players[guestId].role = "KILLER";
            } else if (this.state.roleDistribution === "RANDOM") {
              const hostIsKiller = Math.random() < 0.5;
              this.state.players[hostId].role = hostIsKiller ? "KILLER" : "DETECTIVE";
              this.state.players[guestId].role = hostIsKiller ? "DETECTIVE" : "KILLER";
            }
          }
        }
        this.broadcastStatus();
        return;
      }

      if (action.type === "CONFIRM_RESTART") {
        if (this.state.status !== "FINISHED") {
          try {
            sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "MATCH_NOT_FINISHED" }));
          } catch (_err) {}
          console.warn("[GameRoomServer] Action rejected: CONFIRM_RESTART only allowed when match is FINISHED.");
          return;
        }

        const restartRequestedBy = this.state.restartRequestedBy;
        const hostPlayer = Object.values(this.state.players).find((p) => p.isHost);
        const isHostConsentGiven = Boolean(restartRequestedBy && hostPlayer && restartRequestedBy === hostPlayer.clientId);

        if (!player?.isHost && !isHostConsentGiven) {
          try {
            sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
          } catch (_err) {}
          console.warn("[GameRoomServer] Action rejected: CONFIRM_RESTART can only be initiated by host or with host consent.");
          return;
        }

        const isParticipant = Boolean(
          player &&
          (player.clientType as string) !== "TV_DISPLAY" &&
          (player.role as string) !== "SPECTATOR"
        );

        let isAuthorizedToConfirm = false;
        if (restartRequestedBy) {
          isAuthorizedToConfirm = Boolean(isParticipant && senderClientId !== restartRequestedBy);
        } else {
          isAuthorizedToConfirm = Boolean(player?.isHost && isParticipant);
        }

        if (!isAuthorizedToConfirm) {
          try {
            sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_AUTHORIZED_RESTART" }));
          } catch (_err) {}
          console.warn("[GameRoomServer] Action rejected: CONFIRM_RESTART not authorized.");
          return;
        }
        this.state.restartRequestedBy = null;
        const playerIds = Object.keys(this.state.players || {});
        if (playerIds.length >= 2) {
          const mode = this.state.pendingRematchMode;
          if (mode === "RANDOM") {
            const firstIsKiller = Math.random() < 0.5;
            this.state.players[playerIds[0]].role = firstIsKiller ? "KILLER" : "DETECTIVE";
            this.state.players[playerIds[1]].role = firstIsKiller ? "DETECTIVE" : "KILLER";
          } else if (mode === "SWAP" || !mode) {
            const prevRole0 = this.state.players[playerIds[0]].role;
            this.state.players[playerIds[0]].role = prevRole0 === "KILLER" ? "DETECTIVE" : "KILLER";
            this.state.players[playerIds[1]].role = prevRole0 === "KILLER" ? "KILLER" : "DETECTIVE";
          }
        }
        this.state.status = "READY_TO_START";
        this.rematchReady = Boolean(this.matchFormat);
        this.state.readyClients.clear();
        this.state.gameState = createInitialState(
          this.state.mode,
          "ONLINE",
          "KILLER",
          2,
          this.state.mode === "SECRET_SERVICE" ? 2 : 3,
          16
        );
        const currentBet = this.state.bet || 250;
        const playersCount = Math.max(2, Object.keys(this.state.players).length);
        this.state.gameState.matchBet = currentBet;
        this.state.gameState.matchPot = currentBet * playersCount;
        this.broadcastStatus();
        this.broadcastState();
        return;
      }

      if (action.type === "TV_TOGGLE_PAUSE") {
        if (!player?.isHost && !isTvSender) {
          try {
            sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
          } catch (_) {}
          return;
        }
        if (this.pausedByTv) {
          this.pausedByTv = false;
          this.resumeTurnTimer();
        } else {
          this.pausedByTv = true;
          this.pauseTurnTimer();
        }
        this.broadcastRaw(
          JSON.stringify({
            type: "TV_PAUSE_CHANGED",
            isPaused: this.pausedByTv,
          })
        );
        return;
      }

      if (action.type === "TV_TOGGLE_MUTE") {
        if (!player?.isHost && !isTvSender) {
          try {
            sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
          } catch (_) {}
          return;
        }
        this.broadcastRaw(
          JSON.stringify({
            type: "TV_TOGGLE_MUTE",
          })
        );
        return;
      }

      if (action.type === "TV_CONFIRM_RESTART") {
        if (this.isTvParty && (
          (this.state.status !== "PLAYING" && this.state.status !== "FINISHED") ||
          Object.values(this.state.players).filter((participant) => !participant.isDisconnected).length <
            (this.state.isPassAndPlay ? 1 : 2)
        )) {
          sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PHASE" }));
          return;
        }
        if (!player?.isHost && !isTvSender) {
          try {
            sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
          } catch (_) {}
          return;
        }
        const roleAction = action.payload?.roleAction || "SAME";
        const playerIds = Object.keys(this.state.players || {});
        if (playerIds.length >= 2 && roleAction === "SWAP") {
          const prevRole0 = this.state.players[playerIds[0]].role;
          this.state.players[playerIds[0]].role = prevRole0 === "KILLER" ? "DETECTIVE" : "KILLER";
          this.state.players[playerIds[1]].role = prevRole0 === "KILLER" ? "KILLER" : "DETECTIVE";
        }
        const mode = this.state.mode || "MANIAC_VS_OPERATIVE";
        this.state.gameState = createInitialState(
          mode,
          "ONLINE",
          "KILLER",
          2,
          mode === "SECRET_SERVICE" ? 2 : 3,
          16
        );
        const currentBet = this.state.bet || 250;
        const playersCount = Math.max(2, playerIds.length);
        this.state.gameState.matchBet = currentBet;
        this.state.gameState.matchPot = currentBet * playersCount;
        this.state.status = "PLAYING";
        this.beginMatch();
        this.startTurnTimer(this.state.gameState.currentTurn || "KILLER", TURN_TIME_LIMIT_MS);
        this.broadcastStatus();
        this.broadcastState();
        return;
      }

      if (action.type === "TV_CLOSE_LOBBY") {
        if (this.isTvParty && isTvSender &&
            (this.state.status === "WAITING" || this.state.status === "READY_TO_START")) this.closeTvLobby();
        return;
      }

      if (action.type === "TV_EXIT_TO_LOBBY") {
        if (!player?.isHost && !isTvSender) {
          try {
            sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
          } catch (_) {}
          return;
        }
        this.clearTurnTimer();
        this.matchStartedAt = null;
        this.rematchReady = false;
        this.matchId = undefined;
        this.seats.clear();
        this.state.status = "WAITING";
        this.state.readyClients.clear();
        this.state.gameState = null;
        this.broadcastStatus();
        this.broadcastRaw(JSON.stringify({ type: "TV_EXIT_TO_LOBBY" }));
        return;
      }

      if (action.type === "START_MATCH") {
        if (this.isTvParty ? !isTvSender : !player?.isHost) {
          try {
            sender.send(JSON.stringify({
              type: "ACTION_REJECTED",
              reason: this.isTvParty ? "TV_START_REQUIRED" : "NOT_HOST",
            }));
          } catch (_err) {}
          return;
        }
        if (this.state.status === "PLAYING") return;
        const isPassAndPlay = Boolean(action.payload?.isPassAndPlay);
        if (isTvSender) {
          const connectedPlayers = Object.entries(this.state.players)
            .filter(([, participant]) => !participant.isDisconnected);
          const isLobby = this.state.status === "WAITING" || this.state.status === "READY_TO_START";
          const canStart = isLobby && (isPassAndPlay
            ? connectedPlayers.length >= 1
            : this.state.status === "READY_TO_START" && connectedPlayers.length >= 2 &&
              connectedPlayers.every(([id]) => this.state.readyClients.has(id)));
          if (!canStart) {
            try {
              sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PHASE" }));
            } catch (_err) {}
            return;
          }
        }
        this.state.status = "PLAYING";
        this.state.isPassAndPlay = isPassAndPlay;
        const playerKeys = Object.keys(this.state.players);
        const p2Name = playerKeys[1] ? this.state.players[playerKeys[1]].nickname : "Player 2";
        const mode = action.payload?.mode || this.state.mode;
        this.state.mode = mode;
        this.state.gameState = createInitialState(
          mode,
          "ONLINE",
          "KILLER",
          Math.max(2, playerKeys.length),
          mode === "SECRET_SERVICE" ? 2 : 3,
          16,
          p2Name
        );
        const currentBet = this.state.bet || 250;
        const playersCount = Math.max(2, playerKeys.length);
        this.state.gameState.matchBet = currentBet;
        this.state.gameState.matchPot = currentBet * playersCount;
        this.beginMatch(!isTvSender);
        if (!this.isTvParty) publicRoomsRegistry.delete(this.getRoomCode());
        // Запускаем серверный таймер хода при старте матча (START_MATCH),
        // а не только при рестарте ТВ.
        this.startTurnTimer(this.state.gameState.currentTurn || "KILLER", TURN_TIME_LIMIT_MS);
        this.broadcastStatus();
        this.broadcastState();
        return;
      }

      if (action.type === "PLAYER_READY") {
        if (this.state.status !== "WAITING" && this.state.status !== "READY_TO_START") return;
        if (this.isTvParty && player?.isDisconnected) return;
        if (senderClientId) {
          this.state.readyClients.add(senderClientId);
        }
        if (this.state.readyClients.size >= 2) {
          if (this.isTvParty || Object.keys(this.state.tvDisplays).length > 0) {
            this.state.status = "READY_TO_START";
          } else {
            this.state.status = "PLAYING";
            this.beginMatch(this.state.gameState?.opponent === "ONLINE");
            publicRoomsRegistry.delete(this.getRoomCode());
            // Запускаем серверный таймер хода при переходе в PLAYING по готовности
            // обоих игроков (PLAYER_READY), без ТВ-экрана.
            if (this.state.gameState) {
              this.startTurnTimer(this.state.gameState.currentTurn || "KILLER", TURN_TIME_LIMIT_MS);
            }
            this.broadcastRaw(JSON.stringify({ type: "ALL_PLAYERS_READY" }));
          }
          this.broadcastStatus();
        } else {
          this.broadcastStatus();
        }
        return;
      }

      if (action.type === "PLAYER_UNREADY") {
        if (senderClientId) {
          this.state.readyClients.delete(senderClientId);
        }
        if (this.state.status === "READY_TO_START") {
          this.state.status = "WAITING";
        }
        this.broadcastStatus();
        return;
      }

      if (!this.state.gameState || this.state.status !== "PLAYING") {
        return;
      }

      if (action.type === "CLEAR_DISGUISE_NOTIFICATION") {
        const nextState = gameReducer(this.state.gameState, action);
        if (nextState !== this.state.gameState) {
          this.state.gameState = nextState;
          this.broadcastState();
        }
        return;
      }

      const isSoloTvPassAndPlay =
        this.state.isPassAndPlay === true ||
        (Object.keys(this.state.players).length === 1 && Object.keys(this.state.tvDisplays).length > 0);

      const validation = this.validateActionLogic(action, player, isTvSender);
      if (!validation.valid) {
        console.warn(`[GameRoomServer] Action ${action.type} rejected: ${validation.reason}`);
        try {
          sender.send(
            JSON.stringify({
              type: "SYNC_ERROR",
              reason: validation.reason,
              actionType: action.type,
            })
          );
          sender.send(
            JSON.stringify({
              type: "ACTION_REJECTED",
              reason: validation.reason,
            })
          );
        } catch (_err) {}
        if (!isTvSender) {
          this.notifyTvDisplaysOfRejection();
        }
        return;
      }

      if (action.type === "LINE_PREVIEW" || action.type === "PREVIEW_SHIFT") {
        this.broadcastRaw(JSON.stringify({ type: action.type, payload: action.payload }));
        return;
      }


      if (action.type === "CAPTURE_SPY" && this.state.mode === "SECRET_SERVICE") {
        const payload = action.payload || {};
        const targetId = payload.targetId || payload.targetCardId;
        const playerIndex = this.playerIndex(senderClientId || "");
        const attackerSpyIndex = this.state.gameState.activeSpyIndex ?? (playerIndex !== -1 ? playerIndex : (player?.isHost ? 0 : 1));
        const spies = this.state.gameState.spies || [];
        const attackerSpy = spies[attackerSpyIndex];

        const caughtSpy = spies.find(
          (s) => s.id !== attackerSpy?.id && s.secretId === targetId
        );
        const isHit = Boolean(caughtSpy);
        const isMiss = !isHit;
        const allChars = this.state.gameState.board.flat();
        const targetChar = allChars.find((c) => c.id === targetId);
        const revealedRole = targetChar?.name || caughtSpy?.name || null;
        const nextSpyIndex = (attackerSpyIndex + 1) % (spies.length || 2);

        let nextSecretId: string | null = null;
        if (isHit && caughtSpy) {
          const candidates = allChars.filter(
            (c) =>
              c.isAlive &&
              c.id !== targetId &&
              c.id !== caughtSpy.secretId &&
              !spies.some((s) => s.id !== caughtSpy.id && s.secretId === c.id)
          );
          nextSecretId = pickRandomSpyIdentity(candidates.map((c) => c.id));
        }

        action.payload = {
          ...payload,
          targetId,
          targetCardId: targetId,
          isHit,
          isMiss,
          revealedRole,
          caughtSpyId: caughtSpy?.id || null,
          nextSecretId,
          attackerSpyIndex,
          nextSpyIndex,
          errorCardId: targetId,
        };
      }

      const nextState = gameReducer(this.state.gameState, action);
      if (nextState !== this.state.gameState) {
        if (nextState.winner) {
          this.finishMatch(nextState, nextState.gameEndReason ?? nextState.winReason ?? "GAME_COMPLETED", () => {
            this.broadcastStatus();
            this.broadcastState();
          });
        } else {
          this.state.gameState = nextState;
          if (this.state.status === "PLAYING") {
            this.startTurnTimer(
              nextState.currentTurn || "KILLER",
              this.turnTimerState.totalDurationMs || TURN_TIME_LIMIT_MS
            );
          }
          this.broadcastState();
        }
      } else if (SPATIAL_ACTIONS.has(action.type)) {
        // Страховка от «тихого» no-op: пространственное действие не изменило состояние.
        // Сообщаем только отправителю, не рассылая отказ всем игрокам.
        try {
          sender.send(
            JSON.stringify({
              type: "SYNC_ERROR",
              reason: "ACTION_NOT_APPLIED",
              actionType: action.type,
            })
          );
          sender.send(
            JSON.stringify({
              type: "ACTION_REJECTED",
              reason: "ACTION_NOT_APPLIED",
            })
          );
        } catch (_err) {}
        if (!isTvSender) {
          this.notifyTvDisplaysOfRejection();
        }
      }
    } catch (e) {
      console.error("Failed to handle message in GameRoomServer:", e);
    }
  }

  /** Отправляет на общие ТВ-экраны только факт отказа. */
  private notifyTvDisplaysOfRejection(): void {
    this.sendToTvDisplays(JSON.stringify({ type: "ACTION_REJECTED" }));
  }

  private sendToTvDisplays(payload: string): void {
    const tvDisplays = Object.values(this.state.tvDisplays || {});
    if (tvDisplays.length === 0) return;

    const tvConnectionIds = new Set(
      tvDisplays
        .map((tv) => tv?.connectionId)
        .filter((id): id is string => typeof id === "string")
    );
    if (tvConnectionIds.size === 0) return;

    const connections: any[] = this.room?._connectionsMap
      ? Array.from(this.room._connectionsMap.values())
      : this.room?.getConnections
        ? Array.from(this.room.getConnections() as any)
        : [];
    if (connections.length === 0) return;

    for (const conn of connections) {
      if (!conn || typeof conn.id !== "string") continue;
      if (!tvConnectionIds.has(conn.id)) continue;
      try {
        conn.send(payload);
      } catch (_err) {
        // Один сломанный ТВ-коннект не должен мешать остальным.
      }
    }
  }

  broadcastStatus(): void {
    const roomCode = this.getRoomCode();
    const roomMeta = publicRoomsRegistry.get(roomCode);
    if (this.isTvParty && roomMeta) {
      roomMeta.status = this.state.status;
      roomMeta.mode = this.state.mode;
      roomMeta.playersCount = Object.values(this.state.players).filter((player) => !player.isDisconnected).length;
    }

    const players = Object.fromEntries(
      Object.entries(this.state.players).map(([id, player]) => {
        const { clientId, nickname, isHost, clientType, isDisconnected, isBackground } = player;
        const card: RoomStatusPlayer = { clientId, nickname, isHost, clientType, isDisconnected, isBackground };
        return [id, card];
      })
    );
    const payload: RoomStatusPayload = {
      type: "ROOM_STATUS",
      status: this.state.status,
      roomCode,
      morseCode: this.isTvParty ? (roomToMorseRegistry.get(roomCode) ?? "") : this.getMorseCode(),
      mode: this.state.mode,
      roleDistribution: this.state.roleDistribution || "RANDOM",
      players,
      isReady: this.state.status === "READY_TO_START" || this.state.status === "PLAYING",
      ready: this.state.status === "READY_TO_START" || this.state.status === "PLAYING",
      readyClients: Array.from(this.state.readyClients),
      hasTvDisplay: Object.keys(this.state.tvDisplays).length > 0,
      ...(this.tvLobbyDisconnectTimer ? { tvReconnecting: true } : {}),
      isPassAndPlay: Boolean(this.state.isPassAndPlay),
    };
    const publicStatus = JSON.stringify(payload);
    const tvConnectionIds = new Set(Object.values(this.state.tvDisplays).map((tv) => tv.connectionId));
    const connections = this.room?._connectionsMap?.values() ?? this.room?.getConnections?.() ?? [];
    for (const conn of connections) {
      if (!conn || (typeof conn.readyState === "number" && conn.readyState !== 1)) continue;
      const clientId = tvConnectionIds.has(conn.id) ? undefined : this.getClientIdByConnId(conn.id);
      const player = clientId ? this.state.players[clientId] : undefined;
      try {
        conn.send(clientId && player && !player.isDisconnected
          ? JSON.stringify({
              ...payload,
              players: { ...players, [clientId]: { ...players[clientId], role: player.role } },
            })
          : publicStatus);
      } catch {
        // Остальные соединения продолжают получать статус.
      }
    }
  }

  broadcastState(): void {
    if (!this.state.gameState) return;

    const connections = this.room._connectionsMap
      ? Array.from(this.room._connectionsMap.values())
      : (this.room.getConnections ? Array.from(this.room.getConnections()) : []);

    for (const conn of connections as any[]) {
      // Проверяем, ТВ ли это
      const isTv = Object.values(this.state.tvDisplays).some(
        (tv) => tv.connectionId === conn.id
      );

      if (isTv) {
        const tvMaskedState = this.maskStateForTv(this.state.gameState);
        try {
          conn.send(
            JSON.stringify({
              type: "STATE_UPDATE",
              state: tvMaskedState,
              gameState: tvMaskedState,
              role: "SPECTATOR",
              status: this.state.status,
              isPassAndPlay: Boolean(this.state.isPassAndPlay),
            })
          );
          conn.send(
            JSON.stringify({
              type: "SYNC_STATE",
              state: tvMaskedState,
              gameState: tvMaskedState,
              role: "SPECTATOR",
              status: this.state.status,
              isPassAndPlay: Boolean(this.state.isPassAndPlay),
            })
          );
        } catch (_err) {}
        continue;
      }

      const clientId = this.getClientIdByConnId(conn.id);
      const player = clientId ? this.state.players[clientId] : null;
      const playerIndex = clientId ? this.playerIndex(clientId) : -1;
      const maskedState = this.maskStateForPlayer(
        this.state.gameState,
        player?.role,
        player?.isHost,
        this.state.isPassAndPlay,
        playerIndex
      );

      try {
        conn.send(
          JSON.stringify({
            type: "STATE_UPDATE",
            state: maskedState,
            gameState: maskedState,
            role: player?.role,
            status: this.state.status,
            isPassAndPlay: Boolean(this.state.isPassAndPlay),
          })
        );
        conn.send(
          JSON.stringify({
            type: "SYNC_STATE",
            state: maskedState,
            gameState: maskedState,
            role: player?.role,
            status: this.state.status,
            isPassAndPlay: Boolean(this.state.isPassAndPlay),
          })
        );
      } catch (_err) {}
    }
  }

  private maskStateForTv(state: GameState): GameState {
    if (state.winner || this.state.status === "FINISHED") {
      const unmasked: any = { ...state };
      if (unmasked.killerSecretId) {
        unmasked.killerId = unmasked.killerSecretId;
        unmasked.criminalId = unmasked.killerSecretId;
      }
      if (unmasked.detectiveSecretId) {
        unmasked.detectiveId = unmasked.detectiveSecretId;
      }
      if (this.matchStartedAt) {
        const elapsedSec = Math.max(0, Math.floor((Date.now() - this.matchStartedAt) / 1000));
        const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
        const secs = String(elapsedSec % 60).padStart(2, '0');
        unmasked.elapsedTime = `${mins}:${secs}`;
        unmasked.matchDuration = unmasked.elapsedTime;
      }
      if (!unmasked.turnCount) {
        unmasked.turnCount =
          unmasked.turnNumber ||
          unmasked.history?.length ||
          (unmasked.log ? Math.max(1, Math.floor(unmasked.log.length / 2)) : 1);
      }
      return unmasked;
    }

    const copy: any = { ...state };
    copy.killerSecretId = null;
    copy.detectiveSecretId = null;
    copy.duelSecretKillerId = null;
    copy.duelSecretDetectiveId = null;
    copy.killerRoleCard = null;
    copy.detectiveRoleCard = null;
    copy.killerHand = [];
    copy.detectiveHand = [];
    copy.robberHand = [];
    copy.inspectorChoices = [];
    copy.inspectorTargetId = null;
    copy.disguisedNotification = null;
    copy.evidenceDeck = [];
    if (copy.victimList && copy.victimList.length > 0) {
      copy.victimList = [copy.victimList[0], ...copy.victimList.slice(1).map(() => "UNKNOWN")];
    }

    if (copy.spies && Array.isArray(copy.spies)) {
      copy.spies = copy.spies.map((spy: any) => ({
        ...spy,
        secretId: null,
      }));
    }

    return copy;
  }

  private maskStateForPlayer(
    state: GameState,
    role?: Role,
    isHost?: boolean,
    isPassAndPlay?: boolean,
    playerIndex?: number
  ): GameState {
    return maskStateForPlayer(state, role, isHost, isPassAndPlay, playerIndex);
  }

  /**
   * Кластер 3: токен валиден, если он текущий либо действующий предыдущий
   * в пределах окна совместимости после ротации. Истёкший предыдущий токен
   * очищается лениво, чтобы состояние не разрасталось.
   */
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

  /**
   * Кластер 3: ротация authToken при успешном (re)bind сессии.
   * Прежний токен сохраняется как previousAuthToken с окном совместимости.
   */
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

  /**
   * E-4: hostToken валиден, если он текущий либо действующий предыдущий
   * в пределах окна совместимости. Истёкший предыдущий очищается лениво.
   */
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

  /**
   * E-4: ротация hostToken при восстановлении хоста.
   * Прежний токен сохраняется как previousHostToken с окном совместимости.
   */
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

  private getClientIdByConnId(connId: string): string | undefined {
    for (const p of Object.values(this.state.players)) {
      if (p.connectionId === connId) return p.clientId;
    }
    return undefined;
  }

  private broadcastRaw(msg: string): void {
    try {
      const connections = this.room?._connectionsMap
        ? Array.from(this.room._connectionsMap.values())
        : (typeof this.room?.getConnections === "function"
            ? Array.from(this.room.getConnections())
            : []);
      for (const conn of connections as any[]) {
        if (!conn) continue;
        if (typeof conn.readyState === "number" && conn.readyState !== 1) continue;
        try {
          conn.send(msg);
        } catch (_err) {}
      }
    } catch (_err) {}
  }

  dispose(): void {
    this.close();
  }

  close(): void {
    clearTimeout(this.tvLobbyDisconnectTimer);
    this.tvLobbyDisconnectTimer = undefined;
    if (this.dualDisconnectTimer) {
      clearTimeout(this.dualDisconnectTimer);
      this.dualDisconnectTimer = null;
    }
    if (this.turnTimerState.timer) {
      clearTimeout(this.turnTimerState.timer);
      this.turnTimerState.timer = null;
    }
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();
    // SEC-NET-07: при остановке сервера номера всех оставшихся гостей
    // должны быть возвращены в реестр, иначе они утекают навсегда.
    for (const player of Object.values(this.state.players)) {
      if (player?.nickname) {
        guestRegistry.releaseByCallsign(player.nickname);
      }
    }
    this.state.restartRequestedBy = null;
    unregisterRoom(this.getRoomCode());
  }
}

export function maskStateForPlayer(
  state: GameState,
  role?: Role | "SPECTATOR",
  isHost?: boolean,
  isPassAndPlay?: boolean,
  playerIndex?: number
): GameState {
  if (state.winner) return state;

  const copy: any = { ...state };
  if (role && role !== "SPECTATOR") {
    copy.playerRole = role;
  }
  copy.evidenceDeck = [];
  if (copy.victimList && copy.victimList.length > 0) {
    copy.victimList = [copy.victimList[0], ...copy.victimList.slice(1).map(() => "UNKNOWN")];
  }

  if (isPassAndPlay) {
    if (state.mode === "SECRET_SERVICE" && copy.spies && Array.isArray(copy.spies)) {
      const activeIdx = state.activeSpyIndex ?? 0;
      copy.spies = copy.spies.map((spy: any, idx: number) => {
        if (idx === activeIdx) {
          return spy;
        }
        return { ...spy, secretId: null };
      });
      copy.detectiveSecretId = null;
      copy.killerSecretId = null;
      copy.duelSecretKillerId = null;
      copy.duelSecretDetectiveId = null;
      copy.killerRoleCard = null;
      copy.detectiveRoleCard = null;
      copy.robberHand = [];
      return copy;
    }

    if (state.currentTurn === "KILLER") {
      copy.detectiveSecretId = null;
      copy.duelSecretDetectiveId = null;
      copy.detectiveRoleCard = null;
      copy.detectiveHand = [];
      copy.inspectorChoices = [];
      copy.inspectorTargetId = null;
    } else {
      copy.killerSecretId = null;
      copy.duelSecretKillerId = null;
      copy.killerRoleCard = null;
      copy.killerHand = [];
      copy.robberHand = [];
      copy.disguisedNotification = null;
    }
    return copy;
  }

  if (state.mode === "SECRET_SERVICE" && copy.spies && Array.isArray(copy.spies)) {
    const targetMyIndex =
      playerIndex !== undefined && playerIndex !== -1
        ? playerIndex
        : isHost === true
        ? 0
        : -1;
    copy.spies = copy.spies.map((spy: any, idx: number) => {
      if (idx === targetMyIndex) {
        return spy;
      }
      return { ...spy, secretId: null };
    });
    copy.detectiveSecretId = null;
    copy.killerSecretId = null;
    copy.duelSecretKillerId = null;
    copy.duelSecretDetectiveId = null;
    copy.killerRoleCard = null;
    copy.detectiveRoleCard = null;
    copy.robberHand = [];
    return copy;
  }

  if (role === "KILLER") {
    copy.detectiveSecretId = null;
    copy.duelSecretDetectiveId = null;
    copy.detectiveRoleCard = null;
    copy.detectiveHand = [];
    copy.inspectorChoices = [];
    copy.inspectorTargetId = null;
  } else if (role === "DETECTIVE") {
    copy.killerSecretId = null;
    copy.duelSecretKillerId = null;
    copy.killerRoleCard = null;
    copy.killerHand = [];
    copy.robberHand = [];
    copy.disguisedNotification = null;
  } else {
    // Сторонний наблюдатель / зритель
    copy.detectiveSecretId = null;
    copy.killerSecretId = null;
    copy.duelSecretKillerId = null;
    copy.duelSecretDetectiveId = null;
    copy.killerRoleCard = null;
    copy.detectiveRoleCard = null;
    copy.killerHand = [];
    copy.detectiveHand = [];
    copy.robberHand = [];
    copy.inspectorChoices = [];
    copy.inspectorTargetId = null;
    copy.disguisedNotification = null;
  }
  return copy;
}
