// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import GameRoomServer, {
  publicRoomsRegistry,
  roomToMorseRegistry,
  morseToRoomRegistry,
  morseToRoomsRegistry,
} from "../index";

function createMockConn(id: string) {
  const sent: any[] = [];
  return {
    id,
    sent,
    send: vi.fn((msg: string) => {
      try {
        sent.push(JSON.parse(msg));
      } catch (_) {
        sent.push(msg);
      }
    }),
    close: vi.fn(),
  };
}

describe("Пауза ТВ, маскировка ТВ и дубли действий", () => {
  let server: GameRoomServer;
  let connections: any[];
  let roomId: string;

  const connect = (conn: any, params: Record<string, string>) => {
    const query = Object.entries(params)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    server.onConnect(conn, {
      request: new Request(`http://localhost:1999/party/${roomId}?${query}`),
    });
  };

  beforeEach(() => {
    publicRoomsRegistry.clear();
    roomToMorseRegistry.clear();
    morseToRoomRegistry.clear();
    morseToRoomsRegistry.clear();
    vi.useFakeTimers();
    connections = [];
    roomId = `tv-pause-${Math.random().toString(36).slice(2, 9)}`;
    server = new GameRoomServer({
      id: `parties/main/${roomId}`,
      getConnections: () => connections,
      connections,
    } as any);
  });

  afterEach(() => {
    server.close();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  const startMatch = () => {
    const tvConn = createMockConn("conn_tv");
    connections.push(tvConn);
    connect(tvConn, { clientId: "c_tv", clientType: "TV_DISPLAY" });
    const hostConn = createMockConn("conn_host");
    connections.push(hostConn);
    connect(hostConn, { clientId: "c_host", isHost: "true" });
    const guestConn = createMockConn("conn_guest");
    connections.push(guestConn);
    connect(guestConn, { clientId: "c_guest", isHost: "false" });
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), hostConn);
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), guestConn);
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), tvConn);
    return { tvConn, hostConn, guestConn };
  };

  it("maskStateForTv скрывает inspectorTargetId до конца партии и открывает после", () => {
    const { hostConn } = startMatch();
    expect(hostConn).toBeDefined();
    const s: any = server;
    const live = { ...s.state.gameState, inspectorTargetId: "target-1", winner: null };
    expect(s.maskStateForTv(live).inspectorTargetId).toBeNull();

    const finished = { ...live, winner: "DETECTIVE" };
    expect(s.maskStateForTv(finished).inspectorTargetId).toBe("target-1");
  });

  it("реконнект игрока не снимает ручную паузу ТВ, действия на паузе отклоняются", () => {
    const { tvConn, guestConn } = startMatch();
    const s: any = server;
    expect(s.state.status).toBe("PLAYING");

    server.onMessage(JSON.stringify({ type: "TV_TOGGLE_PAUSE" }), tvConn);
    expect(s.pausedByTv).toBe(true);
    expect(s.turnTimerState.isPaused).toBe(true);

    const currentRole = s.state.gameState.currentTurn;
    const reconnectId = Object.keys(s.state.players).find(
      (id) => s.state.players[id].role === currentRole
    )!;
    const token = s.state.players[reconnectId].authToken as string;
    const newConn = createMockConn("conn_new");
    connections.push(newConn);
    connect(newConn, { clientId: reconnectId, authToken: token });
    expect(s.turnTimerState.isPaused).toBe(true);
    expect(s.pausedByTv).toBe(true);

    const before = s.state.gameState;
    server.onMessage(
      JSON.stringify({ type: "SHIFT_BOARD", payload: { axis: "row", index: 0, direction: 1 } }),
      newConn
    );
    expect(newConn.sent.some((m) => m?.type === "ACTION_REJECTED" && m.reason === "GAME_PAUSED")).toBe(true);
    expect(s.state.gameState).toBe(before);

    server.onMessage(JSON.stringify({ type: "TV_TOGGLE_PAUSE" }), tvConn);
    expect(s.pausedByTv).toBe(false);
    expect(guestConn).toBeDefined();
  });

  it("не повторяет переключение после потери подтверждения и смены сокета", () => {
    const { tvConn, hostConn, guestConn } = startMatch();
    const packet = JSON.stringify({ type: "DISPATCH_ACTION", requestId: "retry", action: { type: "TV_TOGGLE_PAUSE" } });
    server.onMessage(packet, guestConn);
    server.onMessage(packet, tvConn);
    expect(server.pausedByTv).toBe(true);
    server.onClose(tvConn);
    const tvFresh = createMockConn("tv_new");
    connections.push(tvFresh);
    connect(tvFresh, { clientId: "c_tv", clientType: "TV_DISPLAY", authToken: (server as any).tvSessionToken });
    for (let i = 0; i < 10; i++) server.onMessage(packet, tvFresh);
    expect(server.pausedByTv).toBe(true);
    server.onMessage(JSON.stringify({ type: "TV_TOGGLE_PAUSE", actionId: "resume" }), tvFresh);
    expect(server.pausedByTv).toBe(false);
    server.onMessage(JSON.stringify({ type: "SHIFT_BOARD", expectedTurn: 42 }), hostConn);
    expect(hostConn.sent.at(-1)).toMatchObject({ reason: "STALE_TURN" });
  });

  it("управляющие команды ТВ отклоняются в обычной онлайн-комнате без TV Party", () => {
    const hostConn = createMockConn("conn_host_regular");
    connections.push(hostConn);
    connect(hostConn, { clientId: "c_host_reg", isHost: "true" });
    const guestConn = createMockConn("conn_guest_regular");
    connections.push(guestConn);
    connect(guestConn, { clientId: "c_guest_reg", isHost: "false" });
    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), hostConn);
    expect((server as any).isTvParty).toBe(false);

    hostConn.sent.length = 0;
    server.onMessage(JSON.stringify({ type: "TV_TOGGLE_PAUSE" }), hostConn);
    expect((server as any).pausedByTv).toBe(false);
    expect(hostConn.sent.some((m) => m?.type === "ACTION_REJECTED" && m.reason === "INVALID_ACTION_FOR_MODE")).toBe(true);

    hostConn.sent.length = 0;
    server.onMessage(JSON.stringify({ type: "TV_CONFIRM_RESTART" }), hostConn);
    expect(hostConn.sent.some((m) => m?.type === "ACTION_REJECTED" && m.reason === "INVALID_ACTION_FOR_MODE")).toBe(true);
  });

  it("повторный actionId игнорируется, хранится не более 50 ID", () => {
    const { hostConn } = startMatch();
    const s: any = server;
    s.wsRateLimiter = { allow: () => true };
    const msg = JSON.stringify({ type: "CLEAR_DISGUISE_NOTIFICATION", actionId: "a1" });
    const spy = vi.spyOn(s, "broadcastState");
    server.onMessage(msg, hostConn);
    server.onMessage(msg, hostConn);
    expect(s.processedActionIds.filter((k: string) => k.endsWith(":a1"))).toHaveLength(1);
    spy.mockClear();
    server.onMessage(msg, hostConn);
    expect(spy).not.toHaveBeenCalled();

    for (let i = 0; i < 60; i++) {
      server.onMessage(JSON.stringify({ type: "CLEAR_DISGUISE_NOTIFICATION", actionId: `x${i}` }), hostConn);
    }
    expect(s.processedActionIds.length).toBe(50);
  });
});

