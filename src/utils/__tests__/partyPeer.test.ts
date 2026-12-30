import { getRecentBugReportErrors, getRecentWsCloseEvents } from "../bugReport";
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GAME_CONFIG } from "../../config/gameConfig";
import { CommandQueue } from "../partyPeer/protocol";
import { partyService, readRoomSession } from "../partyPeer";
import type { GameAction } from "../../types/multiplayer";
import { cloudGateways, firstLiveGateway, pingGateway } from "../../config/gateway";
import { activeGateway, bindRoomGateway, gatewayQuery, initializeGateway } from "../../config/gatewaySession";
import { safeSessionStorage } from "../storage";
import { rememberMatchSeat } from "../matchRecovery";

vi.mock("../matchRecovery", () => ({
  rememberMatchSeat: vi.fn(async () => {}),
  recoverPendingMatches: vi.fn(async () => {}),
}));

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  static instances: MockWebSocket[] = [];
  url: string;
  readyState: number = MockWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: ((err: any) => void) | null = null;
  sentMessages: string[] = [];

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sentMessages.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }

  simulateOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  simulateMessage(data: any) {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

describe("PartyService Network Client", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockWebSocket.instances = [];
    vi.stubGlobal("WebSocket", MockWebSocket);
    partyService.disconnect();
    partyService.setMatchIdentityToken(null);
    partyService.clearAllListeners();
    // lastServerEvent — снимок последнего события; сбрасываем для изоляции кейсов.
    partyService.lastServerEvent = null;
  });

  afterEach(() => {
    partyService.disconnect();
    partyService.setMatchIdentityToken(null);
    partyService.clearAllListeners();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    { type: "ERROR", message: "ROOM_NOT_FOUND" },
    { type: "ERROR", message: "UNAUTHORIZED_SESSION" },
    { type: "ROOM_STATUS", status: "EMPTY" },
    { type: "ROOM_CLOSED" },
    { type: "SESSION_SUPERSEDED", reason: "NEW_SESSION" },
  ])("забывает сессию и прекращает попытки после %o", packet => {
    partyService.connect("room_test", "Хост", true, "THIEF_HUNT", "client_1");
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage({ type: "AUTH_TOKEN", authToken: "old", hostToken: "host" });
    expect(readRoomSession()?.authToken).toBe("old");
    ws.simulateMessage(packet);
    ws.close();
    partyService.ensureConnection();
    vi.advanceTimersByTime(60000);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(sessionStorage.getItem("mp_session")).toBeNull();
    expect(sessionStorage.getItem("crime_city_auth_room_test")).toBeNull();
    expect(partyService.authToken).toBeNull();
  });

  it("обновляет оба токена, очищает снимок на итогах и сохраняет при реванше", () => {
    partyService.connect("room_test", "Хост", true, "LINE_UP", "client_1");
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();
    ws.simulateMessage({ type: "AUTH_TOKEN", authToken: "old", hostToken: "host" });
    ws.simulateMessage({ type: "AUTH_TOKEN", authToken: "new", hostToken: "rotated" });
    expect(readRoomSession()).toEqual({ roomCode: "room_test", clientId: "client_1",
      mode: "LINE_UP", isPrivate: false, authToken: "new", hostToken: "rotated" });
    expect(localStorage.getItem("mp_session")).toBeNull();
    for (const status of ["WAITING", "READY_TO_START", "PLAYING"]) {
      ws.simulateMessage({ type: "ROOM_STATUS", status, mode: "SECRET_SERVICE" });
      expect(readRoomSession()?.mode).toBe("SECRET_SERVICE");
    }
    ws.simulateMessage({ type: "STATE_UPDATE", status: "FINISHED" });
    expect(readRoomSession()).toBeNull();
    ws.simulateMessage({ type: "ROOM_STATUS", status: "READY_TO_START" });
    expect(readRoomSession()?.authToken).toBe("new");
  });

  it("sends a match access token only after a private identity request and handles sign-out", () => {
    partyService.setMatchIdentityToken("synthetic-access-token");
    partyService.connect("IDENTITY_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
    const ws = MockWebSocket.instances[0];
    ws.url = "wss://game.invalid/party/IDENTITY_ROOM";
    ws.simulateOpen();
    expect(ws.url).not.toContain("synthetic-access-token");
    expect(ws.sentMessages).toEqual([]);
    ws.simulateMessage({ type: "MATCH_IDENTITY_REQUEST", round: 7 });
    expect(JSON.parse(ws.sentMessages.at(-1)!)).toEqual({
      type: "MATCH_IDENTITY", round: 7, token: "synthetic-access-token",
    });
    partyService.setMatchIdentityToken(null);
    expect(JSON.parse(ws.sentMessages.at(-1)!)).toEqual({ type: "MATCH_IDENTITY", round: 7, token: null });
  });

  it("passes the recovery key only to the recovery store", () => {
    partyService.connect("RECOVERY_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
    const ws = MockWebSocket.instances[0];
    const matchId = "c41200c4-f542-47b6-a366-8f31b3092d7a";
    const key = "a".repeat(43);
    const listener = vi.spyOn(partyService, "onAction");
    try {
      ws.simulateMessage({ type: "MATCH_RECOVERY", matchId, seatNo: 0, key });
      expect(rememberMatchSeat).toHaveBeenCalledWith(expect.objectContaining({ matchId, seatNo: 0, key }));
      expect(sessionStorage.getItem(`crime_city_match_${matchId}_0`)).toBeNull();
      expect(listener).not.toHaveBeenCalled();
    } finally {
      listener.mockRestore();
      sessionStorage.removeItem(`crime_city_match_${matchId}_0`);
    }
  });

  describe("Выбор облачного сервера", () => {
    const primary = "https://primary.example";
    const backup = "https://backup.example";
    const healthy = () => Response.json({ ok: true });
    const page = (search = "") => vi.stubGlobal("location", new URL("https://play.example/" + search));

    beforeEach(() => {
      vi.stubEnv("VITE_WS_GATEWAY", primary);
      vi.stubEnv("VITE_WS_GATEWAYS", primary + ", " + backup);
      page();
    });

    afterEach(async () => {
      sessionStorage.removeItem("ws_gateway");
      sessionStorage.removeItem("ws_room_gateway");
      vi.stubGlobal("location", new URL("http://localhost:1999"));
      await initializeGateway();
      vi.unstubAllEnvs();
    });

    it("не заменяет новый шлюз запоздалым ответом стартовой проверки", async () => {
      let resolve!: (response: Response) => void;
      vi.stubGlobal("fetch", vi.fn()
        .mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }))
        .mockResolvedValueOnce(healthy())
        .mockRejectedValueOnce(new TypeError("blocked"))
        .mockResolvedValueOnce(healthy()));
      const startup = initializeGateway();
      await initializeGateway();
      resolve(healthy());
      await startup;
      expect(activeGateway()).toBe(backup);
    });

    it("отличает ошибку fetch от HTTP и не выводит адрес или текст исключения", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("private URL"))
        .mockResolvedValueOnce(new Response(null, { status: 503 })));
      const report = vi.fn();
      await pingGateway(primary, report);
      await pingGateway(primary, report);
      expect(report.mock.calls).toEqual([["DNS/fetch error"], ["HTTP 503"]]);
    });

    it("убирает дубли и сохраняет приоритет основного", async () => {
      expect(cloudGateways(primary, primary + "/, " + backup)).toEqual([primary, backup]);
      vi.stubGlobal("fetch", vi.fn(async () => healthy()));
      await initializeGateway();
      expect(activeGateway()).toBe(primary);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("при блокировке выбирает резерв для HTTP и WS, сохраняя его для QR и F5", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("blocked")).mockResolvedValueOnce(healthy()));
      await initializeGateway();
      expect(partyService.resolveEndpoints()).toEqual({ host: "backup.example", httpProtocol: "https:", wsProtocol: "wss:" });
      expect(gatewayQuery()).toBe("&gateway=" + encodeURIComponent(backup));
      bindRoomGateway("12345");
      page("?room=12345");
      vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(healthy())));
      await initializeGateway();
      expect(activeGateway()).toBe(backup);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("проверяет сохранённый шлюз комнаты и выбирает доступный резерв", async () => {
      page("?room=12345");
      sessionStorage.setItem("ws_room_gateway", JSON.stringify({ room: "12345", origin: backup }));
      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(healthy()));
      await initializeGateway();
      expect(fetch).toHaveBeenNthCalledWith(1, backup + "/health", expect.anything());
      expect(activeGateway()).toBe(primary);
    });

    it("ограничивает ожидание зависшего основного 2500 мс", async () => {
      vi.stubGlobal("fetch", vi.fn().mockImplementationOnce((_, { signal }) =>
        new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)))
      ).mockResolvedValueOnce(healthy()));
      const result = firstLiveGateway([primary, backup], vi.fn());
      await vi.advanceTimersByTimeAsync(2500);
      expect(await result).toBe(backup);
    });

    it("отвергает HTML-заглушку и HTTP 503", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("<html/>"))
        .mockResolvedValueOnce(new Response(null, { status: 503 })));
      expect(await firstLiveGateway([primary, backup], vi.fn())).toBeNull();
    });

    it("сохраняет ?gateway после F5 без параметра и отклоняет посторонний домен", async () => {
      vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(healthy())));
      page("?gateway=" + backup);
      await initializeGateway();
      expect(sessionStorage.getItem("ws_gateway")).toBe(backup);
      page();
      await initializeGateway();
      expect(activeGateway()).toBe(backup);
      page("?gateway=https://backup.example.evil.org");
      await initializeGateway();
      expect(activeGateway()).toBe(backup);
    });

    it.each(["localhost", "192.168.1.11"])("на %s не проверяет облако даже с ?gateway", async host => {
      vi.stubGlobal("location", new URL("http://" + host + ":1999/?gateway=" + backup));
      vi.stubGlobal("fetch", vi.fn());
      await initializeGateway();
      expect(fetch).not.toHaveBeenCalled();
      expect(partyService.resolveEndpoints().host).toBe(host + ":1999");
    });

    it("PWA-06: пропускает пинг шлюзов при navigator.onLine === false и выбирает первый шлюз сразу", async () => {
      safeSessionStorage.removeItem("ws_gateway");
      safeSessionStorage.removeItem("ws_room_gateway");
      const originalOnLine = Object.getOwnPropertyDescriptor(navigator, "onLine");
      Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
      vi.stubGlobal("fetch", vi.fn());
      try {
        await initializeGateway();
        expect(fetch).not.toHaveBeenCalled();
        expect(activeGateway()).toBe(primary);
      } finally {
        if (originalOnLine) {
          Object.defineProperty(navigator, "onLine", originalOnLine);
        } else {
          Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
        }
      }
    });
  });

  describe("Резолв адресов (resolveEndpoints)", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("на внешнем домене возвращает wss и fallback-хост", () => {
      delete (window as any).location;
      (window as any).location = { hostname: "ilyushinslava.github.io" };

      const endpoints = partyService.resolveEndpoints();
      expect(endpoints.wsProtocol).toBe("wss:");
      expect(endpoints.httpProtocol).toBe("https:");
      expect(endpoints.host).toBeDefined();
    });

    it("на localhost:5173 (Vite dev) подключается к локальному порту 1999", () => {
      delete (window as any).location;
      (window as any).location = { hostname: "localhost", port: "5173", host: "localhost:5173", protocol: "http:" };

      const endpoints = partyService.resolveEndpoints();
      expect(endpoints).toEqual({
        wsProtocol: "ws:",
        httpProtocol: "http:",
        host: "localhost:1999",
      });
    });

    it("когда фронт раздаётся standalone-сервером (localhost:1999 или LAN), использует window.location.host", () => {
      delete (window as any).location;
      (window as any).location = { hostname: "192.168.1.50", port: "1999", host: "192.168.1.50:1999", protocol: "http:" };

      const endpoints = partyService.resolveEndpoints();
      expect(endpoints).toEqual({
        wsProtocol: "ws:",
        httpProtocol: "http:",
        host: "192.168.1.50:1999",
      });
    });

    it("при заданном VITE_WS_GATEWAY=same-origin использует текущий домен и протокол окна", () => {
      vi.stubEnv("VITE_WS_GATEWAY", "same-origin");
      delete (window as any).location;
      (window as any).location = { hostname: "game.example.ru", port: "", host: "game.example.ru", protocol: "https:" };

      const endpoints = partyService.resolveEndpoints();
      expect(endpoints).toEqual({
        wsProtocol: "wss:",
        httpProtocol: "https:",
        host: "game.example.ru",
      });
    });

    it("на GitHub Pages (*.github.io) игнорирует same-origin и использует резервный шлюз", () => {
      vi.stubEnv("VITE_WS_GATEWAY", "same-origin");
      delete (window as any).location;
      (window as any).location = {
        hostname: "ilyushinslava.github.io",
        port: "",
        host: "ilyushinslava.github.io",
        protocol: "https:",
      };

      const endpoints = partyService.resolveEndpoints();
      expect(endpoints).toEqual({
        wsProtocol: "wss:",
        httpProtocol: "https:",
        host: "detective-game-server.ilyushinslava.workers.dev",
      });
    });

    it("сохраняет отдельный локальный порт при раздаче через Vite", () => {
      vi.stubEnv("VITE_WS_GATEWAY", "http://127.0.0.1:17399");
      vi.stubGlobal("window", { location: new URL("http://127.0.0.1:17317/") });
      expect(partyService.resolveEndpoints().host).toBe("127.0.0.1:17399");
    });

    it("не обращается к Worker при раздаче production по LAN", () => {
      vi.stubEnv("VITE_WS_GATEWAY", "detective-game-server.ilyushinslava.workers.dev");
      vi.stubGlobal("window", { location: new URL("http://192.168.1.50:1999/") });
      expect(partyService.resolveEndpoints()).toEqual({
        host: "192.168.1.50:1999", httpProtocol: "http:", wsProtocol: "ws:",
      });
    });

    it.each(["detective-game-server.ilyushinslava.workers.dev", "play.example.ru", "172.40.1.2"])(
      "выбирает TLS для публичного шлюза %s", (host) => {
        vi.stubEnv("VITE_WS_GATEWAY", host);
        vi.stubGlobal("window", { location: new URL("https://ilyushinslava.github.io/detective-game/") });
        expect(partyService.resolveEndpoints()).toEqual({ host, httpProtocol: "https:", wsProtocol: "wss:" });
      }
    );

    it("при заданном VITE_WS_GATEWAY с URL использует указанный хост", () => {
      vi.stubEnv("VITE_WS_GATEWAY", "https://ws.example.ru/");
      const endpoints = partyService.resolveEndpoints();
      expect(endpoints).toEqual({
        wsProtocol: "wss:",
        httpProtocol: "https:",
        host: "ws.example.ru",
      });
    });
  });

  describe("Подключение и обмен сообщениями", () => {
    describe("Render", () => {
      beforeEach(() => {
        vi.spyOn(partyService, "resolveEndpoints").mockReturnValue({
          host: "game.onrender.com", httpProtocol: "https:", wsProtocol: "wss:",
        });
      });
      afterEach(() => vi.mocked(partyService.resolveEndpoints).mockRestore());

      it("прогревает один раз для списка и комнаты и принимает поздний ответ", async () => {
        let respond!: (response: Response) => void;
        const request = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => {
          respond = resolve;
        })).mockResolvedValue(new Response());
        vi.stubGlobal("fetch", request);
        const rooms = partyService.fetchPublicRooms();
        partyService.connect("TEST_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
        vi.advanceTimersByTime(4999);
        expect(request).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        expect(request).toHaveBeenCalledTimes(2);
        expect(request).toHaveBeenLastCalledWith("https://game.onrender.com/health", expect.any(Object));
        vi.advanceTimersByTime(45000);
        respond(new Response("[]"));
        await expect(rooms).resolves.toEqual([]);
        expect(partyService.isGatewayWaking).toBe(true);
        MockWebSocket.instances[0].simulateOpen();
        expect(partyService.isGatewayWaking).toBe(false);
        vi.advanceTimersByTime(5001);
        expect(MockWebSocket.instances[0].readyState).toBe(WebSocket.OPEN);
      });

      it("завершает ожидание билета через 55 секунд даже при отказе /health", () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
        const event = vi.fn();
        partyService.startMatchmaking({ mode: "THIEF_HUNT", nickname: "Агент" }, event);
        vi.advanceTimersByTime(54999);
        expect(event).not.toHaveBeenCalled();
        expect(partyService.isGatewayWaking).toBe(true);
        vi.advanceTimersByTime(1);
        expect(event).toHaveBeenCalledWith(expect.objectContaining({ type: "ERROR" }));
        expect(partyService.isGatewayWaking).toBe(false);
      });

      it("не отсекает *.onrender.com 2,5-секундным pre-ping после холодного старта", async () => {
        const renderOrigin = "https://game.onrender.com";
        vi.stubEnv("VITE_WS_GATEWAY", renderOrigin);
        vi.stubEnv("VITE_WS_GATEWAYS", renderOrigin);
        vi.stubGlobal("location", new URL("https://play.example/"));
        const fetchMock = vi.fn().mockRejectedValue(new TypeError("cold start"));
        vi.stubGlobal("fetch", fetchMock);
        try {
          await initializeGateway();
          expect(activeGateway()).toBe(renderOrigin);
          fetchMock.mockClear();

          partyService.connect("RENDER_COLD", "Агент", true, "MANIAC_VS_OPERATIVE");
          expect(fetchMock).not.toHaveBeenCalled();
          expect(MockWebSocket.instances).toHaveLength(1);

          vi.advanceTimersByTime(30_000);
          expect(partyService.isGatewayWaking).toBe(true);
          MockWebSocket.instances[0].simulateOpen();
          expect(partyService.isGatewayWaking).toBe(false);
        } finally {
          sessionStorage.removeItem("ws_gateway");
          sessionStorage.removeItem("ws_room_gateway");
          vi.stubGlobal("location", new URL("http://localhost:1999"));
          await initializeGateway();
          vi.unstubAllEnvs();
        }
      });
    });

    it("завершает попытку создания комнаты при исчерпании кодов Морзе", () => {
      const error = vi.fn();
      partyService.subscribe("error", error);
      sessionStorage.setItem("mp_session", JSON.stringify({ roomCode: "OVERFLOW_ROOM" }));
      partyService.connect("OVERFLOW_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      const packet = { type: "ERROR", message: "MORSE_POOL_EXHAUSTED" };
      ws.simulateMessage(packet);
      vi.advanceTimersByTime(60_000);
      partyService.ensureConnection();

      expect(error).toHaveBeenCalledWith(packet);
      expect(ws.readyState).toBe(MockWebSocket.CLOSED);
      expect(sessionStorage.getItem("mp_session")).toBeNull();
      expect(MockWebSocket.instances).toHaveLength(1);
    });

    it("ТВ заменяет зависший CONNECTING и получает код close после error", () => {
      vi.stubGlobal("window", { location: new URL("http://127.0.0.1:1999/") });
      const reason = vi.fn();
      partyService.subscribe("tvNetworkFailure", reason);
      partyService.connect("12345", "TV_HOST", true, "MANIAC_VS_OPERATIVE", "tv_12345", "TV_DISPLAY");
      partyService.pauseForTvRetry();
      partyService.retryConnection();
      expect(MockWebSocket.instances[0].readyState).toBe(MockWebSocket.CLOSED);
      const ws = MockWebSocket.instances[1];
      ws.onerror?.(new Event("error"));
      (ws.onclose as Function)({ code: 1006 });
      expect(reason).toHaveBeenCalledWith("WS close 1006");
    });

    it.each(["timeout", "reset", "close"])("завершает первое подключение без повторов (%s)", (cause) => {
      vi.stubGlobal("window", { location: new URL("http://127.0.0.1:1999/") });
      const error = vi.fn();
      partyService.subscribe("error", error);
      partyService.connect("TEST_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      if (cause === "reset") ws.onerror?.(new Event("error"));
      if (cause === "close") ws.close();
      vi.advanceTimersByTime(cause === "timeout" ? 5000 : 0);
      expect(error).toHaveBeenCalledWith({ type: "ERROR", message: "GATEWAY_UNAVAILABLE" });
      expect(ws.readyState).toBe(WebSocket.CLOSED);
      partyService.ensureConnection();
      vi.advanceTimersByTime(20000);
      expect(error).toHaveBeenCalledTimes(1);
      expect(MockWebSocket.instances).toHaveLength(1);
    });

    it("запоминает код закрытия матчмейкера", () => {
      vi.stubGlobal("window", { location: new URL("http://127.0.0.1:1999/") });
      partyService.startMatchmaking({ mode: "THIEF_HUNT", nickname: "Агент" }, vi.fn());
      (MockWebSocket.instances[0].onclose as Function)({ code: 1011, reason: "reset" });
      expect(getRecentWsCloseEvents().slice(-1)[0]).toMatchObject({ code: 1011, reason: "matchmaker: reset" });
    });

    it("ограничивает ожидание билета и отменяет таймер после ответа", () => {
      vi.stubGlobal("window", { location: new URL("http://127.0.0.1:1999/") });
      const listener = vi.fn();
      const options = { mode: "THIEF_HUNT", nickname: "Агент" };
      partyService.startMatchmaking(options, listener);
      MockWebSocket.instances[0].simulateOpen();
      vi.advanceTimersByTime(5000);
      expect(listener).toHaveBeenCalledWith(expect.objectContaining({ type: "ERROR" }));
      listener.mockClear();
      const cancel = partyService.startMatchmaking(options, listener);
      const ws = MockWebSocket.instances[1];
      ws.simulateOpen();
      ws.simulateMessage({ type: "QUEUE_TICKET", payload: { ticketId: "1" } });
      vi.advanceTimersByTime(10000);
      cancel();
      expect([ws.onopen, ws.onmessage, ws.onerror, ws.onclose]).toEqual([null, null, null, null]);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith(expect.objectContaining({ type: "QUEUE_TICKET" }));
    });

    it("формирует корректный URL комнаты и переходит в статус online после подтверждения комнаты", () => {
      const presenceSpy = vi.fn();
      partyService.onPresenceChanged = presenceSpy;

      partyService.connect("TEST_ROOM", "Детектив", true, "MANIAC_VS_OPERATIVE", "client_1");

      const ws = MockWebSocket.instances[0];
      expect(ws).toBeDefined();
      expect(ws.url).toContain("/parties/main/TEST_ROOM");
      expect(ws.url).toContain("clientId=client_1");

      ws.simulateOpen();
      expect(presenceSpy).not.toHaveBeenCalledWith(true);
      ws.simulateMessage({ type: "ROOM_STATUS", status: "WAITING" });
      expect(presenceSpy).toHaveBeenCalledWith(true);
    });

    it("обрабатывает входящие сообщения SYNC_STATE и передает их в колбэк", () => {
      const syncSpy = vi.fn();
      partyService.onSyncState = syncSpy;

      partyService.connect("ROOM_SYNC", "Агент", false, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      const mockPayload = {
        type: "SYNC_STATE",
        state: { round: 1, currentTurn: "KILLER" },
        role: "KILLER",
        status: "PLAYING",
      };
      ws.simulateMessage(mockPayload);

      expect(syncSpy).toHaveBeenCalledWith(
        mockPayload.state,
        mockPayload.role,
        mockPayload.status
      );
    });

    it("игнорирует PONG-сообщения без вызова экшен-хэндлеров", () => {
      const actionSpy = vi.fn();
      partyService.onAction = actionSpy;

      partyService.connect("ROOM_PONG", "Агент", false, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "PONG" });
      expect(actionSpy).not.toHaveBeenCalled();
    });
  });

  describe("Буферизация и отправка действий (sendAction)", () => {
    it("сохраняет номер исходного хода даже после нового снимка", () => {
      partyService.connect("ROOM_TURN", "Агент", true, "LINE_UP", "client_host");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();
      partyService.lastSyncedState = { turnCount: 2 };
      partyService.sendAction({ type: "DUEL_ACCUSE", expectedTurn: 0, payload: { targetId: "old" } });
      expect(JSON.parse(ws.sentMessages[0]).expectedTurn).toBe(0);
    });

    it("немедленно отправляет экшен, если сокет открыт", () => {
      partyService.connect("ROOM_SEND", "Агент", true, "MANIAC_VS_OPERATIVE", "client_host");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      const action: GameAction = {
        type: "SHIFT_BOARD",
        payload: { shiftType: "ROW", index: 0, direction: "LEFT" },
      };
      partyService.sendAction(action);

      expect(ws.sentMessages.length).toBe(1);
      const sent = JSON.parse(ws.sentMessages[0]);
      expect(sent.type).toBe("SHIFT_BOARD");
      expect(sent.actionId).toBeTruthy();
      partyService.sendAction(action);
      expect(JSON.parse(ws.sentMessages[1]).actionId).toBe(sent.actionId);
      vi.advanceTimersByTime(300);
      partyService.sendAction(action);
      expect(JSON.parse(ws.sentMessages[2]).actionId).not.toBe(sent.actionId);
      expect(sent.senderClientId).toBe("client_host");
    });

    it("буферизует экшены во время переподключения и сбрасывает их после onopen", () => {
      partyService.connect("ROOM_QUEUE", "Агент", true, "MANIAC_VS_OPERATIVE", "client_host");
      const ws1 = MockWebSocket.instances[0];
      ws1.simulateOpen();
      ws1.close();

      const action: GameAction = {
        type: "KILL_CHARACTER",
        payload: { targetId: "c5" },
      };
      partyService.sendAction(action);

      partyService.connect("ROOM_QUEUE", "Агент", true, "MANIAC_VS_OPERATIVE", "client_host");
      const ws2 = MockWebSocket.instances[1];
      expect(ws2.sentMessages.length).toBe(0);

      ws2.simulateOpen();
      expect(ws2.sentMessages.length).toBe(1);
      const sent = JSON.parse(ws2.sentMessages[0]);
      expect(sent.type).toBe("KILL_CHARACTER");
    });
  });

  it.each([undefined, "CONTROLLER", "TV_DISPLAY"])("ограничивает попытки %s, если сокет открывается без статуса комнаты", (device) => {
    const states = vi.fn();
    partyService.subscribe("connectionStateChange", states);
    partyService.connect("TV_RECONNECT", "Агент", false, "MANIAC_VS_OPERATIVE", "client", device);
    for (let attempt = 0; attempt < 4; attempt++) {
      const socket = MockWebSocket.instances[attempt];
      socket.simulateOpen();
      socket.close();
      vi.advanceTimersByTime(4_000);
    }
    expect(MockWebSocket.instances).toHaveLength(4);
    expect(states).toHaveBeenLastCalledWith({
      isConnected: false, isReconnecting: false, attempt: 3, maxAttempts: 3,
    });
  });

  describe("Восстановление сессии (ensureConnection) и Heartbeat", () => {
    it("поздние события старого сокета не меняют новое подключение", () => {
      const presence = vi.fn();
      partyService.onPresenceChanged = presence;
      partyService.connect("IOS", "Агент", false, "LINE_UP");
      const old = MockWebSocket.instances[0];
      old.simulateOpen();
      // События могли попасть в очередь до снятия обработчиков.
      const { onopen, onmessage, onclose } = old;
      old.readyState = MockWebSocket.CLOSED;
      partyService.ensureConnection();
      const current = MockWebSocket.instances[1];
      current.simulateOpen();
      current.simulateMessage({ type: "ROOM_STATUS", status: "WAITING" });
      expect(presence).toHaveBeenLastCalledWith(true);
      presence.mockClear();

      onopen!();
      onmessage!(new MessageEvent("message", { data: JSON.stringify({ type: "SESSION_SUPERSEDED" }) }));
      onclose!();
      expect(partyService.lastServerEvent).toBeNull();
      expect(presence).not.toHaveBeenCalled();
      vi.advanceTimersByTime(GAME_CONFIG.NETWORK.RECONNECT.HEARTBEAT_INTERVAL_MS);
      expect(MockWebSocket.instances).toHaveLength(2);
      expect(current.sentMessages).toContain(JSON.stringify({ type: "PING" }));
      current.simulateMessage({ type: "MATCH_ANNULLED" });
      expect(partyService.lastServerEvent).toMatchObject({ type: "MATCH_ANNULLED" });
    });

    it("после заморозки JS заменяет OPEN без свежего PONG один раз и восстанавливает mp_session", () => {
      partyService.connect("IOS", "Агент", true, "LINE_UP", "ios_player", undefined, true);
      const old = MockWebSocket.instances[0];
      old.simulateOpen();
      sessionStorage.setItem("mp_session", JSON.stringify({
        roomCode: "IOS", clientId: "ios_player", mode: "LINE_UP", isPrivate: true,
        authToken: "saved_auth", hostToken: "saved_host",
      }));
      const start = Date.now();
      vi.setSystemTime(start + 20000);
      old.simulateMessage({ type: "PONG" });
      vi.setSystemTime(start + 40000);
      partyService.ensureConnection();
      expect(MockWebSocket.instances).toHaveLength(1);

      vi.setSystemTime(start + 50000);
      document.dispatchEvent(new Event("visibilitychange"));
      partyService.ensureConnection();
      expect(old.readyState).toBe(MockWebSocket.CLOSED);
      expect(MockWebSocket.instances).toHaveLength(2);
      const next = MockWebSocket.instances[1];
      expect(Object.fromEntries(new URL(next.url).searchParams)).toMatchObject({
        clientId: "ios_player", authToken: "saved_auth", hostToken: "saved_host",
        restoreOnly: "true", mode: "LINE_UP", isPrivate: "true",
      });
      next.close();
      expect(MockWebSocket.instances).toHaveLength(2);
      vi.advanceTimersByTime(5000);
      expect(MockWebSocket.instances).toHaveLength(3);
    });

    it.each([MockWebSocket.CLOSING, MockWebSocket.CLOSED])("заменяет сокет в состоянии %i без события close", (state) => {
      partyService.connect("IOS", "Агент", false, "LINE_UP");
      const old = MockWebSocket.instances[0];
      old.simulateOpen();
      old.readyState = state;
      partyService.ensureConnection();
      document.dispatchEvent(new Event("visibilitychange"));
      expect(MockWebSocket.instances).toHaveLength(2);
    });

    it("отправляет PING с интервалом сердечного ритма", () => {
      partyService.connect("ROOM_PING", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      vi.advanceTimersByTime(25000);
      const hasPing = ws.sentMessages.some((msg) => JSON.parse(msg).type === "PING");
      expect(hasPing).toBe(true);
    });

    it("ensureConnection переподключается, если сокет был закрыт", () => {
      partyService.connect("ROOM_RECONNECT", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();
      ws.close();

      partyService.ensureConnection();
      expect(MockWebSocket.instances).toHaveLength(2);
      MockWebSocket.instances[1].simulateOpen();
      vi.advanceTimersByTime(10000);
      expect(MockWebSocket.instances).toHaveLength(2);
    });

    it("закрывает зомби-сокет и запускает реконнект, если PONG не пришёл за 2 интервала пинга", () => {
      partyService.connect("ROOM_PONG_TIMEOUT", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      // Через 1 интервал (15s) отправляется PING, сокет ещё открыт.
      vi.advanceTimersByTime(15000);
      expect(ws.readyState).toBe(MockWebSocket.OPEN);

      // Через 2-й интервал (ещё 15s) PONG так и не пришёл — сокет закрывается и планируется реконнект.
      vi.advanceTimersByTime(15000);
      expect(ws.readyState).toBe(MockWebSocket.CLOSED);

      vi.advanceTimersByTime(2000);
      expect(MockWebSocket.instances.length).toBeGreaterThan(1);
    });
  });

  describe("Античит и валидация сетевых пакетов (Стальной Щит)", () => {
    it("молча дропает вредоносные входящие пакеты с XSS/скриптами вместо экшенов", () => {
      const actionSpy = vi.fn();
      partyService.onAction = actionSpy;

      partyService.connect("SECURITY_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      // Отправляем пакет с вредоносным type
      ws.simulateMessage({ type: "<script>alert('xss')</script>", payload: {} });
      ws.simulateMessage({ type: "javascript:void(0)", payload: {} });
      ws.simulateMessage({ type: "bad payload with spaces", payload: {} });

      expect(actionSpy).not.toHaveBeenCalled();
    });

    it("безопасно обрабатывает битый JSON без краша приложения", () => {
      const actionSpy = vi.fn();
      partyService.onAction = actionSpy;

      partyService.connect("SECURITY_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      // Симулируем приход битого JSON
      expect(() => {
        ws.onmessage?.({ data: "INVALID_CORRUPTED_JSON{{{" } as MessageEvent);
      }).not.toThrow();

      expect(actionSpy).not.toHaveBeenCalled();
    });

    it("дропает пакеты с попыткой прототипного загрязнения (__proto__)", () => {
      const actionSpy = vi.fn();
      partyService.onAction = actionSpy;

      partyService.connect("SECURITY_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      const maliciousPayload = JSON.parse('{"type":"SHIFT_BOARD","payload":{"__proto__":{"polluted":true}}}');
      ws.simulateMessage(maliciousPayload);

      expect(actionSpy).not.toHaveBeenCalled();
    });

    it("корректно доставляет валидный каноничный GameAction", () => {
      const actionSpy = vi.fn();
      partyService.onAction = actionSpy;

      partyService.connect("SECURITY_ROOM", "Агент", true, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "SHIFT_BOARD", payload: { type: "ROW", index: 1 } });
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({ type: "SHIFT_BOARD", payload: { type: "ROW", index: 1 } })
      );
    });
  });

  describe("Event Bus & Memory Leak Prevention (CRIT-05)", () => {
    it("subscribe возвращает cleanup-функцию, которая надёжно отписывает слушатель", () => {
      const listener = vi.fn();
      const unsub = partyService.subscribe("action", listener);

      expect(partyService.getListenerCount("action")).toBe(1);

      partyService.emit("action", { type: "TEST_ACTION" });
      expect(listener).toHaveBeenCalledTimes(1);

      // Отписываемся
      unsub();
      expect(partyService.getListenerCount("action")).toBe(0);

      partyService.emit("action", { type: "TEST_ACTION_2" });
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("поддерживает независимую подписку и корректный подсчет нескольких слушателей", () => {
      const listenerA = vi.fn();
      const listenerB = vi.fn();

      const unsubA = partyService.subscribe("syncState", listenerA);
      const unsubB = partyService.subscribe("syncState", listenerB);

      expect(partyService.getListenerCount("syncState")).toBe(2);

      partyService.emit("syncState", { mode: "MANIAC_VS_OPERATIVE" });
      expect(listenerA).toHaveBeenCalledTimes(1);
      expect(listenerB).toHaveBeenCalledTimes(1);

      unsubA();
      expect(partyService.getListenerCount("syncState")).toBe(1);

      partyService.emit("syncState", { mode: "THIEF_HUNT" });
      expect(listenerA).toHaveBeenCalledTimes(1);
      expect(listenerB).toHaveBeenCalledTimes(2);

      unsubB();
      expect(partyService.getListenerCount("syncState")).toBe(0);
    });

    it("ошибка в одном обработчике не ломает выполнение остальных слушателей (fault tolerance)", () => {
      const errorListener = vi.fn(() => {
        throw new Error("Crashing listener");
      });
      const safeListener = vi.fn();

      const unsubError = partyService.subscribe("roomStatus", errorListener);
      const unsubSafe = partyService.subscribe("roomStatus", safeListener);

      expect(() => {
        partyService.emit("roomStatus", { status: "PLAYING" });
      }).not.toThrow();

      expect(errorListener).toHaveBeenCalledTimes(1);
      expect(safeListener).toHaveBeenCalledTimes(1);

      unsubError();
      unsubSafe();
    });
  });

  describe("Серверные события (serverEvent) и сохранение onAction", () => {
    it("TURN_TIMER_PAUSED заполняет lastServerEvent, эмитит serverEvent и доходит до onAction", () => {
      const serverEventSpy = vi.fn();
      const actionSpy = vi.fn();
      partyService.onServerEvent = serverEventSpy;
      partyService.onAction = actionSpy;

      partyService.connect("ROOM_EVENTS", "Агент", false, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "TURN_TIMER_PAUSED", remainingMs: 5000 });

      expect(partyService.lastServerEvent).toEqual({ type: "TURN_TIMER_PAUSED", remainingMs: 5000 });
      expect(serverEventSpy).toHaveBeenCalledWith({ type: "TURN_TIMER_PAUSED", remainingMs: 5000 });
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({ type: "TURN_TIMER_PAUSED", remainingMs: 5000 })
      );
    });

    it("MATCH_ANNULLED эмитит serverEvent и сохраняется в lastServerEvent", () => {
      const serverEventSpy = vi.fn();
      const actionSpy = vi.fn();
      partyService.onServerEvent = serverEventSpy;
      partyService.onAction = actionSpy;

      partyService.connect("ROOM_ANNULLED", "Агент", false, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "MATCH_ANNULLED", reason: "DRAW_DISCONNECT" });

      expect(partyService.lastServerEvent).toEqual({
        type: "MATCH_ANNULLED",
        reason: "DRAW_DISCONNECT",
        message: undefined,
      });
      expect(serverEventSpy).toHaveBeenCalledTimes(1);
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({ type: "MATCH_ANNULLED", reason: "DRAW_DISCONNECT" })
      );
    });

    it("DUAL_DISCONNECT_PAUSE и ACTION_REJECTED пробрасываются в оба канала", () => {
      const serverEventSpy = vi.fn();
      const actionSpy = vi.fn();
      partyService.onServerEvent = serverEventSpy;
      partyService.onAction = actionSpy;

      partyService.connect("ROOM_EVENTS_2", "Агент", false, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "DUAL_DISCONNECT_PAUSE", gracePeriodMs: 20000 });
      ws.simulateMessage({ type: "ACTION_REJECTED", reason: "NOT_YOUR_TURN" });
      expect(getRecentBugReportErrors().slice(-1)[0].message).toContain("ACTION_REJECTED: NOT_YOUR_TURN");

      expect(serverEventSpy).toHaveBeenCalledTimes(2);
      expect(actionSpy).toHaveBeenCalledTimes(2);
      expect(partyService.lastServerEvent).toEqual({
        type: "ACTION_REJECTED",
        reason: "NOT_YOUR_TURN",
      });

      ws.simulateMessage({ type: "SYNC_ERROR", reason: "STALE_STATE", payload: { token: "secret" } });
      expect(getRecentBugReportErrors().slice(-1)[0].message).toBe("SYNC_ERROR: STALE_STATE");
    });

    it("передаёт ТВ уведомление об отказе без дополнительных полей", () => {
      const actionSpy = vi.fn();
      partyService.onAction = actionSpy;

      partyService.connect("ROOM_TV_REJECT", "ТВ", false, "TV_DISPLAY");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "ACTION_REJECTED" });

      expect(actionSpy.mock.calls).toStrictEqual([[{ type: "ACTION_REJECTED" }]]);
    });

    it("STATE_UPDATE не эмитит serverEvent, но доходит до onAction", () => {
      const serverEventSpy = vi.fn();
      const actionSpy = vi.fn();
      partyService.onServerEvent = serverEventSpy;
      partyService.onAction = actionSpy;

      partyService.connect("ROOM_STATE", "Агент", false, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "STATE_UPDATE", state: { round: 2 }, role: "KILLER", status: "PLAYING" });

      expect(serverEventSpy).not.toHaveBeenCalled();
      expect(actionSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "STATE_UPDATE" }));
      expect(partyService.lastServerEvent).toBeNull();
    });

    it("PONG не эмитит serverEvent и не вызывает onAction", () => {
      const serverEventSpy = vi.fn();
      const actionSpy = vi.fn();
      partyService.onServerEvent = serverEventSpy;
      partyService.onAction = actionSpy;

      partyService.connect("ROOM_PONG_EVENT", "Агент", false, "MANIAC_VS_OPERATIVE");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "PONG" });

      expect(serverEventSpy).not.toHaveBeenCalled();
      expect(actionSpy).not.toHaveBeenCalled();
      expect(partyService.lastServerEvent).toBeNull();
    });
  });

  describe("SESSION_SUPERSEDED: остановка автопереподключения", () => {
    it("эмитит канал sessionSuperseded, помечает сессию и не переподключается после закрытия сокета", () => {
      const supersededSpy = vi.fn();
      partyService.onSessionSuperseded = supersededSpy;

      partyService.connect("ROOM_SUPERSEDED", "Агент", false, "MANIAC_VS_OPERATIVE", "client_1");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();

      ws.simulateMessage({ type: "SESSION_SUPERSEDED", reason: "NEW_SESSION" });

      expect(supersededSpy).toHaveBeenCalledTimes(1);
      expect(supersededSpy).toHaveBeenCalledWith({ reason: "NEW_SESSION" });
      expect(partyService.sessionSuperseded).toBe(true);
      expect(partyService.lastServerEvent).toEqual({
        type: "SESSION_SUPERSEDED",
        reason: "NEW_SESSION",
      });

      // Сервер закрывает замещённый сокет — новый WebSocket создаваться не должен.
      ws.close();
      vi.advanceTimersByTime(60000);
      expect(MockWebSocket.instances.length).toBe(1);

      // Возврат вкладки в фокус (ensureConnection) тоже не восстанавливает сессию.
      partyService.ensureConnection();
      vi.advanceTimersByTime(60000);
      expect(MockWebSocket.instances.length).toBe(1);
    });

    it("явный connect() сбрасывает флаг замещения — новая сессия возможна", () => {
      partyService.connect("ROOM_SUPERSEDED_RESET", "Агент", false, "MANIAC_VS_OPERATIVE", "client_1");
      const ws = MockWebSocket.instances[0];
      ws.simulateOpen();
      ws.simulateMessage({ type: "SESSION_SUPERSEDED", reason: "NEW_SESSION" });
      expect(partyService.sessionSuperseded).toBe(true);

      partyService.connect("ROOM_SUPERSEDED_RESET", "Агент", false, "MANIAC_VS_OPERATIVE", "client_2");

      expect(partyService.sessionSuperseded).toBe(false);
      expect(MockWebSocket.instances.length).toBe(2);
    });
  });

  describe("fetchPublicRooms", () => {
    it("принимает корректный пустой список и не обращается к запасным маршрутам", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json([]));
      try {
        await expect(partyService.fetchPublicRooms()).resolves.toEqual([]);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it.each(["http", "network", "invalid payload"])("сообщает об ошибке списка (%s)", async (failure) => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
        if (failure === "http") return new Response(null, { status: 503 });
        if (failure === "network") throw new TypeError("Failed to fetch");
        return Response.json({ error: "Unexpected response" });
      });
      try {
        await expect(partyService.fetchPublicRooms()).rejects.toThrow("Room list unavailable");
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it("запрашивает комнаты по валидному пути PartyKit /parties/lobby/main?action=list", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url: any) => {
        if (typeof url === "string" && url.includes("/parties/lobby/main?action=list")) {
          return new Response(JSON.stringify([{ roomCode: "12345", mode: "MANIAC_VS_OPERATIVE" }]), {
            status: 200,
            headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
          });
        }
        return new Response("Not found", { status: 404 });
      });

      const rooms = await partyService.fetchPublicRooms();
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/parties/lobby/main?action=list"),
        expect.any(Object)
      );
      expect(rooms).toHaveLength(1);
      expect(rooms[0].roomCode).toBe("12345");

      fetchSpy.mockRestore();
    });
  });

  describe("PWA-02 & PWA-03: offline/online/pageshow и ручной retryConnection", () => {
    it("обрабатывает offline без сброса комнаты, сбрасывает reconnectAttempts на online и реагирует на pageshow", () => {
      const listeners: Record<string, Set<Function>> = {};
      const win = globalThis.window as any;
      const prevAdd = win.addEventListener;
      const prevRemove = win.removeEventListener;
      win.addEventListener = (type: string, fn: Function) => {
        if (!listeners[type]) listeners[type] = new Set();
        listeners[type].add(fn);
      };
      win.removeEventListener = (type: string, fn: Function) => {
        listeners[type]?.delete(fn);
      };

      const states: Array<{ isConnected: boolean; isReconnecting: boolean; isOffline?: boolean; attempt: number }> = [];
      const unsub = partyService.subscribe("connectionStateChange", (st: any) => states.push(st));

      try {
        partyService.connect("OFF01", "Игрок", true, "MANIAC_VS_OPERATIVE", "cli_off");
        const ws1 = MockWebSocket.instances[MockWebSocket.instances.length - 1];
        ws1.simulateOpen();
        ws1.simulateMessage({ type: "ROOM_STATUS", status: "WAITING", roomCode: "OFF01" });

        (partyService as any).reconnectAttempts = 5;
        listeners.offline?.forEach((fn) => fn());

        expect(partyService.roomCode).toBe("OFF01");
        expect(states[states.length - 1]).toMatchObject({ isConnected: false, isReconnecting: false, isOffline: true });

        const ensureSpy = vi.spyOn(partyService, "ensureConnection");
        listeners.online?.forEach((fn) => fn());
        const ws2 = MockWebSocket.instances[MockWebSocket.instances.length - 1];
        expect(ws2).not.toBe(ws1);
        expect((partyService as any).reconnectAttempts).toBe(1);
        ws2.simulateOpen();
        ws2.simulateMessage({ type: "ROOM_STATUS", status: "WAITING", roomCode: "OFF01" });
        expect((partyService as any).reconnectAttempts).toBe(0);
        expect(ensureSpy).toHaveBeenCalledTimes(1);

        listeners.pageshow?.forEach((fn) => fn({ persisted: true }));
        expect(ensureSpy).toHaveBeenCalledTimes(2);

        (partyService as any).reconnectAttempts = 9;
        partyService.retryConnection();
        expect(states[states.length - 1]).toMatchObject({ isConnected: false, isReconnecting: true, isOffline: false, attempt: 1 });
        ensureSpy.mockRestore();
      } finally {
        unsub();
        partyService.disconnect();
        win.addEventListener = prevAdd;
        win.removeEventListener = prevRemove;
      }
    });
  });
});

describe("CommandQueue", () => {
  const peer = { roomCode: "TEST", socket: null } as Parameters<CommandQueue["send"]>[0];

  it("отправляет превью сразу, пропускает только парный дубль и сохраняет сброс", () => {
    const queue = new CommandQueue();
    const send = vi.fn();
    const connected = { ...peer, socket: { readyState: WebSocket.OPEN, send } as unknown as WebSocket };
    const line = { type: "COL", index: 1 } as const;
    queue.send(connected, { type: "LINE_PREVIEW", payload: { line } });
    expect(send).toHaveBeenCalledTimes(1);
    queue.send(connected, { type: "PREVIEW_SHIFT", payload: { ...line } });
    queue.send(connected, { type: "PREVIEW_SHIFT", payload: null });
    expect(send.mock.calls.map(([packet]) => JSON.parse(packet).type)).toEqual(["LINE_PREVIEW", "PREVIEW_SHIFT"]);
  });

  it.each([249, 250, 251])("повтор через %i мс", delay => {
    const queue = new CommandQueue();
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      queue.send(peer, { type: "PLAYER_READY" });
      clock.mockReturnValue(1000 + delay);
      queue.send(peer, { type: "PLAYER_READY" });
      const [first, second] = queue.drain();
      expect(first.actionId).toBeTruthy();
      expect(second.actionId === first.actionId).toBe(delay <= 250);
    } finally {
      clock.mockRestore();
    }
  });

  it("оставляет последние 20 команд в исходном порядке", () => {
    const queue = new CommandQueue();
    for (let i = 0; i < 21; i++) queue.send(peer, { type: "PLAYER_READY", actionId: String(i) });
    expect(queue.drain().map(a => a.actionId)).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1)));
    expect(queue.drain()).toEqual([]);
  });
});
