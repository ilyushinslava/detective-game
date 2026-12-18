import { isLocalOrLanHostname, parseGateway, RENDER_CONNECT_TIMEOUT_MS, RENDER_WAKE_DELAY_MS } from "../../config/gateway";
import { activeGateway } from "../../config/gatewaySession";
import { GAME_CONFIG } from "../../config/gameConfig";
import { DEFAULT_BET } from "../../constants/gameRules";
import { PartyEvents } from "./events";
import { isValidPacketType, type ResolveRoomResponse } from "./protocol";

export const CONNECT_TIMEOUT_MS = 5000;

export class PartyGateway extends PartyEvents {
  myClientId: string = "local-stub";
  private stopTicketTimer?: () => void;
  private wakingRequests = 0;
  private healthRequest?: AbortController;

  get isGatewayWaking() {
    return this.wakingRequests > 0;
  }

  protected watchGateway(host: string, timeout: number, onTimeout: () => void) {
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
        } = await import("../../server/index");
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

  async verifyRoomMorse(roomCode: string, morse: string, targetParam: "roomCode" | "privateJoinId" = "roomCode"): Promise<{ ok: boolean; roomCode?: string; error?: string }> {
    const cleanMorse = morse.replace(/[•\.]/g, ".").replace(/[—–\-]/g, "-").replace(/[^.\-]/g, "");
    const isTestEnv =
      (typeof process !== "undefined" && (Boolean(process.env?.VITEST) || process.env?.NODE_ENV === "test")) ||
      import.meta.env?.MODE === "test" ||
      Boolean(import.meta.env?.VITEST);
    if (!import.meta.env.PROD && isTestEnv && targetParam === "roomCode") {
      try {
        const { publicRoomsRegistry, roomToMorseRegistry } = await import("../../server/index");
        const meta = publicRoomsRegistry.get(roomCode);
        const expected = roomToMorseRegistry.get(roomCode) || meta?.morseCode;
        if (expected && expected === cleanMorse) {
          return { ok: true, roomCode };
        }
        const { MOCK_PRIVATE_ROOM_PASSWORDS } = await import("../mockRooms");
        if (MOCK_PRIVATE_ROOM_PASSWORDS[roomCode] && MOCK_PRIVATE_ROOM_PASSWORDS[roomCode] === cleanMorse) {
          return { ok: true, roomCode };
        }
        return { ok: false, error: "INVALID_MORSE_CODE" };
      } catch (_) {}
    }

    if (import.meta.env.DEV && targetParam === "roomCode") {
      try {
        const { MOCK_PRIVATE_ROOM_PASSWORDS } = await import("../mockRooms");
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
