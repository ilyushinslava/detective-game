import type { GameAction, ServerEvent } from "../../types/multiplayer";
import { isRenderHost, pingGateway } from "../../config/gateway";
import { activeGateway, bindRoomGateway, gatewayPings } from "../../config/gatewaySession";
import { GAME_CONFIG } from "../../config/gameConfig";
import { recoverPendingMatches } from "../matchRecovery";
import { recordProtocolError, recordWsCloseEvent } from "../bugReport";
import { parseServerEvent } from "../serverEvents";
import { CONNECT_TIMEOUT_MS } from "./gateway";
import { dispatchRoomPacket, isValidRoomCode, parseAndValidatePacket, CommandQueue } from "./protocol";
import { PartySession } from "./sessionStorage";

export class PartyService extends PartySession {
  lastSyncedStatus: string | null = null;
  lastSyncedState: any = null;
  /** Последнее разобранное серверное событие (пауза таймера, аннулирование, отказ и т.д.). */
  lastServerEvent: ServerEvent | null = null;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private lastPongAt = 0;
  private isExplicitDisconnect: boolean = false;
  /**
   * Сервер заместил эту сессию новым подключением с тем же authToken
   * (вторая вкладка). После этого автопереподключение запрещено до явного connect().
   */
  private isSessionSuperseded: boolean = false;
  private stopConnectTimer?: () => void;
  private reconnectAttempts: number = 0;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private commands = new CommandQueue();
  private connectionGeneration = 0;

  /** true, если сервер заместил сессию и автопереподключение остановлено. */
  get sessionSuperseded(): boolean {
    return this.isSessionSuperseded;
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
    const credentials = this.readCredentials(roomCode, clientId, clientType);
    const { sameSlot } = credentials;
    if (!sameSlot || this.isSessionSuperseded) this.reconnectAttempts = 0;

    if (this.socket) {
      this.closeConnection(!sameSlot);
    }
    this.setupVisibilityListener();

    this.startSession(credentials, roomCode, nickname, isHost, mode, clientId, isPrivate, morseCode, bet);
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

    const generation = ++this.connectionGeneration;
    const origin = activeGateway();
    // Хосты *.onrender.com могут просыпаться 30–50 с: не отсекаем их 2,5-секундным pre-ping,
    // чтобы сработало заложенное ожидание RENDER_CONNECT_TIMEOUT_MS в openRoomSocket().
    if (origin && !isRenderHost(origin) && (this.reconnectAttempts > 0 || gatewayPings()[origin] === null)) {
      let reason = "DNS/fetch error";
      void pingGateway(origin, detail => { reason = detail; }).then(ms => {
        if (generation !== this.connectionGeneration) return;
        if (ms === null) this.reportTvFailure(reason);
        if (ms === null || origin !== activeGateway()) return this.scheduleReconnect();
        this.openRoomSocket(roomCode);
      });
      return;
    }
    this.openRoomSocket(roomCode);
  }

  private reportTvFailure(reason: string) {
    if (this.clientType === "TV_DISPLAY") this.emit("tvNetworkFailure", reason);
  }

  private openRoomSocket(roomCode: string): void {
    bindRoomGateway(roomCode);
    const { wsProtocol, host } = this.resolveEndpoints();
    const url = this.roomUrl(wsProtocol, host, roomCode);

    try {
      const ws = new WebSocket(url);
      this.socket = ws;
      let opened = false;
      let timedOut = false;
      this.stopConnectTimer = this.watchGateway(this.reconnectAttempts === 0 ? host : "", CONNECT_TIMEOUT_MS, () => {
        if (this.socket !== ws || opened) return;
        timedOut = true;
        this.reportTvFailure("WS timeout");
        if (this.reconnectAttempts === 0) this.failGateway();
        else ws.close();
      });
      this.resetMatchIdentity();
      let receivedRoomStatus = false;
      const reportConnected = () => {
        this.reconnectAttempts = 0;
        this.onPresenceChanged?.(true);
        this.onConnectionStateChange?.({
          isConnected: true,
          isReconnecting: false,
          isOffline: false,
          attempt: 0,
          maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
        });
      };

      ws.onopen = () => {
        if (this.socket === ws) {
          opened = true;
          this.stopConnectTimer?.();
          void recoverPendingMatches().catch(() => {});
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

          const actionsToProcess = this.commands.drain();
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
            this.updateRoomSession(data);
          }

          // Типизированные серверные события (пауза таймера, дисконнект, отказы и т.д.)
          // пробрасываются отдельным каналом, не ломая общий поток синхронизации состояния.
          const serverEvent = parseServerEvent(data);
          if (serverEvent) {
            if (serverEvent.type === "ACTION_REJECTED" || serverEvent.type === "SYNC_ERROR") {
              recordProtocolError(serverEvent.type, serverEvent.reason);
            }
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

          if (this.handleCredentials(ws, data)) return;

          dispatchRoomPacket(this, data, () => {
            if (!receivedRoomStatus && (!data.roomCode || data.roomCode === roomCode)) {
              receivedRoomStatus = true;
              reportConnected();
            }
          });
        } catch (err) {
          console.warn("[PartyService] Failed to parse message:", err);
        }
      };

      ws.onclose = (event) => {
        if (this.socket === ws) {
          recordWsCloseEvent(event?.code, event?.reason);
          this.stopConnectTimer?.();
          if (!timedOut) this.reportTvFailure(event?.code ? "WS close " + event.code : "WS closed");
          if (!opened && this.reconnectAttempts === 0) return this.failGateway();
          const isBrowserOffline = typeof navigator !== "undefined" && navigator.onLine === false;
          if (isBrowserOffline && !this.isExplicitDisconnect && !this.isSessionSuperseded && this.roomCode) {
            this.stopHeartbeat();
            this.socket = null;
            if (this.reconnectTimeout) {
              clearTimeout(this.reconnectTimeout);
              this.reconnectTimeout = null;
            }
            this.onConnectionStateChange?.({
              isConnected: false,
              isReconnecting: false,
              isOffline: true,
              attempt: this.reconnectAttempts,
              maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
            });
            return;
          }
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
          if (
            this.clientType === "TV_DISPLAY" &&
            ((event?.code === 4001 && event.reason === "SESSION_SUPERSEDED") ||
              event?.reason === "TV_SESSION_REPLACED")
          ) {
            this.isSessionSuperseded = true;
            this.onAction?.({ type: "ERROR", message: "SESSION_SUPERSEDED" });
          }

          this.scheduleReconnect();
        }
      };

      ws.onerror = (err) => {
        if (this.socket !== ws) return;
        // WebView сообщает код только в close после error. Пока ждём, действует таймер подключения.
        if (this.clientType === "TV_DISPLAY" && !opened) return;
        if (!opened && this.reconnectAttempts === 0) return this.failGateway();
        const isBrowserOffline = typeof navigator !== "undefined" && navigator.onLine === false;
        if (isBrowserOffline && this.roomCode && !this.isExplicitDisconnect) {
          this.onConnectionStateChange?.({
            isConnected: false,
            isReconnecting: false,
            isOffline: true,
            attempt: this.reconnectAttempts,
            maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
          });
          return;
        }
        console.warn("[PartyService] WebSocket error:", err);
        if (this.roomCode && !this.isExplicitDisconnect) {
          this.onConnectionStateChange?.({
            isConnected: false,
            isReconnecting: true,
            isOffline: false,
            attempt: Math.min(this.reconnectAttempts + 1, GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS),
            maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
          });
        }
      };
    } catch (err) {
      this.reportTvFailure("WS error");
      console.error("[PartyService] Connection failed:", err);
      this.failGateway();
    }
  }

  private scheduleReconnect(): void {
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
      const jitteredDelay = Math.round(delay * (0.8 + Math.random() * 0.2));
      this.reconnectTimeout = setTimeout(() => this.reconnectRoom(), jitteredDelay);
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

  private endRoomSession(): void {
    this.clearRoomSession();
    this.closeConnection(false);
    this.onRoomStatus?.({ status: "EMPTY" });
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

  protected handleNetworkOffline(): void {
    if (!this.roomCode || this.isExplicitDisconnect || this.isSessionSuperseded) return;
    this.stopConnectTimer?.();
    this.stopHeartbeat();
    this.connectionGeneration++;
    this.closeSocket();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.onConnectionStateChange?.({
      isConnected: false,
      isReconnecting: false,
      isOffline: true,
      attempt: this.reconnectAttempts,
      maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
    });
  }

  protected handleNetworkOnline(): void {
    if (!this.roomCode || this.isExplicitDisconnect || this.isSessionSuperseded) return;
    this.reconnectAttempts = 0;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.ensureConnection();
  }

  // При ручной проверке шлюза старый сокет и отложенные попытки не должны ожить.
  pauseForTvRetry(): void {
    this.isExplicitDisconnect = true;
    this.connectionGeneration++;
    this.stopConnectTimer?.();
    this.stopHeartbeat();
    this.closeSocket();
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectTimeout = null;
    this.reconnectAttempts = 0;
  }

  retryConnection(): void {
    if (!this.roomCode || this.isSessionSuperseded) return;
    this.isExplicitDisconnect = false;
    this.reconnectAttempts = 0;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.onConnectionStateChange?.({
      isConnected: false,
      isReconnecting: true,
      isOffline: false,
      attempt: 1,
      maxAttempts: GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS,
    });
    this.reconnectRoom();
  }

  ensureConnection(): void {
    if (!this.roomCode || this.isExplicitDisconnect || this.isSessionSuperseded) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.handleNetworkOffline();
      return;
    }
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
    this.connectionGeneration++;
    this.myRole = null;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.commands.clearPending();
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
    this.commands.resetStamp();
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

  sendAction(action: GameAction): void {
    this.commands.send(this, action);
  }
}
