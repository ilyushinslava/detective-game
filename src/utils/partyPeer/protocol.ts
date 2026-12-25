import type { GameState } from "../../types/game";
import type { GameAction, MorseCandidate } from "../../types/multiplayer";
import { recoverPendingMatches } from "../matchRecovery";
import type { PartyEvents } from "./events";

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

function safeJsonParse(raw: unknown) {
  try {
    if (!raw || typeof raw !== "string") return null;
    if (raw.length > 512 * 1024) return null;

    // Защита от Prototype Pollution и атак через ключи сериализации
    if (raw.includes('"__proto__"') || raw.includes('"constructor"') || raw.includes('"prototype"')) {
      return null;
    }

    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Функция безопасного парсинга и валидации сетевого пакета (WebRTC / PartyKit).
 * Возвращает распарсенный объект или null, если пакет вредоносный/невалидный.
 */
export function parseAndValidatePacket(raw: unknown): any | null {
  try {
    const data = safeJsonParse(raw);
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

type RoomState = PartyEvents & {
  lastSyncedState: any;
  lastSyncedStatus: string | null;
  morseCode: string | null;
  myClientId: string;
  isHost: boolean;
};

export function dispatchRoomPacket(peer: RoomState, data: any, onRoomStatus: () => void): void {
  if (data.type === "PLAYER_DISCONNECTED") {
    peer.onPlayerDisconnected?.(data);
    peer.onAction?.(data);
    return;
  }

  if (data.type === "PLAYER_RECONNECTED") {
    peer.onPlayerReconnected?.(data);
    peer.onAction?.(data);
    return;
  }

  if (data.type === "SESSION_RESTORED") {
    peer.lastSyncedState = data.gameState;
    peer.lastSyncedStatus = data.status;
    if (data.role && data.role !== "SPECTATOR") {
      peer.myRole = data.role;
    }
    peer.onSessionRestored?.(data);
    if (data.gameState && isValidGameState(data.gameState)) {
      peer.onSyncState?.(data.gameState, data.role, data.status);
    }
    peer.onAction?.(data);
    return;
  }

  if (data.type === "STATE_UPDATE" || data.type === "STATE_SNAPSHOT" || data.type === "SYNC_STATE") {
    if (data.role && data.role !== "SPECTATOR") {
      peer.myRole = data.role;
    }
    const nextState = data.state || data.gameState;
    if (nextState !== undefined && !isValidGameState(nextState)) {
      console.warn("[PartyService] Ignored malformed GameState payload");
      return;
    }
    peer.lastSyncedState = nextState;
    peer.lastSyncedStatus = data.status;
    if (data.status === "FINISHED" || nextState?.winner) {
      void recoverPendingMatches().catch(() => {});
    }
    if (data.morseCode) {
      peer.morseCode = data.morseCode;
    }
    peer.onSyncState?.(nextState, data.role, data.status);
    peer.onStateUpdate?.(nextState, data.role, data.status);
    peer.onAction?.(data);
    return;
  }

  if (data.type === "ROOM_STATUS") {
    if (typeof data.status === "string") peer.lastSyncedStatus = data.status;
    onRoomStatus();
    if (data.morseCode) {
      peer.morseCode = data.morseCode;
    }
    if (data.players && peer.myClientId && data.players[peer.myClientId]) {
      peer.isHost = Boolean(data.players[peer.myClientId].isHost);
      const assignedRole = data.players[peer.myClientId].role;
      if (assignedRole && assignedRole !== "SPECTATOR") {
        peer.myRole = assignedRole;
      }
    }
    peer.onRoomStatus?.(data);
    return;
  }

  if (data.type === "ALL_PLAYERS_READY") {
    peer.onAllPlayersReady?.();
    peer.onAction?.(data);
    return;
  }

  if (data.type === "MATCH_OVER" || data.type === "MATCH_ANNULLED" || data.type === "OPPONENT_LEFT") {
    void recoverPendingMatches().catch(() => {});
  }

  if (data.type === "OPPONENT_LEFT") {
    peer.onPresenceChanged?.(false);
    peer.onAction?.(data);
    return;
  }

  peer.onAction?.(data);
}

export class CommandQueue {
  private previewAlias?: string;
  private queuedActions: GameAction[] = [];
  private lastCommand?: { body: string; at: number; id: string };

  drain(): GameAction[] {
    const pending = [...this.queuedActions];
    this.queuedActions = [];
    return pending;
  }

  clearPending(): void {
    this.queuedActions = [];
  }

  resetStamp(): void {
    this.lastCommand = undefined;
  }

  send(peer: RoomState & { socket: WebSocket | null; roomCode: string }, action: GameAction): void {
    // Пульт синхронно вызывает оба варианта превью. Первый отправляем сразу.
    const alias = this.previewAlias;
    this.previewAlias = undefined;
    if (action.type === "LINE_PREVIEW") {
      this.previewAlias = JSON.stringify(action.payload.line);
      queueMicrotask(() => { this.previewAlias = undefined; });
    } else if (action.type === "PREVIEW_SHIFT" && alias && alias === JSON.stringify(action.payload)) {
      return;
    }

    // Stamp before buffering so a reconnect cannot silently move an action to another turn.
    if (!("actionId" in action || "requestId" in action || "idempotencyKey" in action)) {
      const expectedTurn = action.expectedTurn ?? (peer.lastSyncedState ? peer.lastSyncedState.turnCount ?? 0 : undefined);
      const body = JSON.stringify([action, expectedTurn]);
      const now = Date.now();
      if (!this.lastCommand || this.lastCommand.body !== body || now - this.lastCommand.at > 250) {
        this.lastCommand = { body, at: now, id: crypto.randomUUID?.() ?? now + "-" + Math.random() };
      }
      action = { ...action, actionId: this.lastCommand.id, expectedTurn };
    }
    if (peer.socket && peer.socket.readyState === WebSocket.OPEN) {
      try {
        const payload = {
          action,
          ...action,
          senderClientId: peer.myClientId,
        };
        peer.socket.send(JSON.stringify(payload));
      } catch (err) {
        console.error("[PartyService] Failed to send action:", err);
      }
      return;
    }

    if (peer.roomCode || (peer.socket && (peer.socket.readyState === WebSocket.CONNECTING || peer.socket.readyState === WebSocket.CLOSING))) {
      if (this.queuedActions.length >= 20) {
        this.queuedActions.shift();
      }
      this.queuedActions.push(action);
      return;
    }

    if (peer.socket && peer.socket.readyState === WebSocket.CONNECTING) {
      console.warn("[PartyService] Socket is still connecting, action dropped:", action?.type);
    }
  }
}
