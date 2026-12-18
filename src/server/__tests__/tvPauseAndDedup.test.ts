// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleLinePreview, handleTvControlAction } from "../tvHandlers";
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

  it("close дважды отменяет heartbeat, grace, ход и повтор записи результата", () => {
    server.room.watchHeartbeat = true;
    const { hostConn, guestConn } = startMatch();
    const idle = server.ownsTurn("c_host") ? guestConn : hostConn;
    server.onClose(idle);
    // В обычном финале таймер хода уже снят. Имитируем наложение повтора записи.
    const retry = vi.fn();
    server.commitTimer = setTimeout(retry, 1000);
    expect(server.heartbeats.size).toBeGreaterThan(0);
    expect(server.disconnectTimers.size).toBe(1);
    expect(server.turnTimerState.timer).toBeTruthy();
    expect(vi.getTimerCount()).toBe(server.heartbeats.size + 3);

    server.close();
    expect(vi.getTimerCount()).toBe(0);
    expect(server.heartbeats.size).toBe(0);
    expect(server.disconnectTimers.size).toBe(0);
    expect(server.turnTimerState.timer).toBeNull();
    const sent = connections.map(c => c.sent.length);
    server.close();
    vi.advanceTimersByTime(600_000);
    expect(vi.getTimerCount()).toBe(0);
    expect(retry).not.toHaveBeenCalled();
    expect(connections.map(c => c.sent.length)).toEqual(sent);
    for (const conn of connections) expect(conn.close).not.toHaveBeenCalled();
  });

  it("снятие паузы ТВ оставляет ход на паузе до возврата активного игрока", () => {
    const { tvConn, hostConn, guestConn } = startMatch();
    const hostActive = server.ownsTurn("c_host");
    const clientId = hostActive ? "c_host" : "c_guest";
    const toggle = () => server.onMessage(JSON.stringify({ type: "TV_TOGGLE_PAUSE" }), tvConn);
    toggle();
    expect(server.pausedByTv).toBe(true);
    server.onClose(hostActive ? hostConn : guestConn);
    toggle();
    expect(server.pausedByTv).toBe(false);
    expect(server.turnTimerState).toMatchObject({ isPaused: true, timer: null });
    expect(tvConn.sent).toContainEqual({ type: "TV_PAUSE_CHANGED", isPaused: false });
    const back = createMockConn("back");
    connections.push(back);
    connect(back, { clientId, authToken: server.state.players[clientId].authToken! });
    expect(server.turnTimerState.isPaused).toBe(false);
    expect(server.turnTimerState.timer).toBeTruthy();
  });

  it("звук переключает ТВ, а телефоны даже с isHost в URL получают отказ", () => {
    const { tvConn, hostConn, guestConn } = startMatch();
    const mute = { type: "TV_TOGGLE_MUTE" };
    for (const phone of [hostConn, guestConn]) {
      server.onMessage(JSON.stringify(mute), phone);
      expect(phone.sent).toContainEqual({ type: "ACTION_REJECTED", reason: "NOT_HOST" });
    }
    for (const conn of connections) expect(conn.sent).not.toContainEqual(mute);
    server.onMessage(JSON.stringify(mute), tvConn);
    for (const conn of connections) expect(conn.sent.filter((m: any) => m.type === mute.type)).toEqual([mute]);
  });

  it("обработчик звука различает ведущего и обычного игрока", () => {
    const { hostConn, tvConn } = startMatch();
    const mute = { type: "TV_TOGGLE_MUTE" };
    const player = server.state.players.c_host;
    handleTvControlAction(server, mute, hostConn, player, false);
    expect(hostConn.sent.at(-1)).toEqual({ type: "ACTION_REJECTED", reason: "NOT_HOST" });
    expect(tvConn.sent).not.toContainEqual(mute);
    handleTvControlAction(server, mute, hostConn, { ...player, isHost: true }, false);
    expect(tvConn.sent.at(-1)).toEqual(mute);
  });

  it.each(["LINE_PREVIEW", "PREVIEW_SHIFT"])("%s проверяет границы, очищает и сбрасывает линию", type => {
    const { hostConn, tvConn } = startMatch();
    const size = server.state.gameState!.board.length;
    const wrapped = type === "LINE_PREVIEW";
    const pack = (line: unknown) => wrapped ? { line } : line;
    const axis = wrapped ? { type: "ROW" } : { shiftType: "COL" };
    const line = { ...axis, index: size - 1, direction: "FORWARD" };
    const preview = (payload: unknown) => handleLinePreview(server, { type, payload }, hostConn);
    preview(pack({ ...line, secret: "hidden" }));
    expect(tvConn.sent.at(-1)).toEqual({ type, payload: pack({ ...line, type: wrapped ? "ROW" : "COL" }) });
    preview(pack(null));
    expect(tvConn.sent.at(-1)).toEqual({ type, payload: pack(null) });
    const count = tvConn.sent.length;
    for (const invalid of [[], { ...line, type: "BAD" }, { ...line, direction: "LEFT" },
      ...[-1, 0.5, size].map(index => ({ ...line, index }))]) {
      const before = hostConn.sent.length;
      preview(pack(invalid));
      expect(hostConn.sent.slice(before)).toEqual([{ type: "ACTION_REJECTED", reason: "INVALID_PREVIEW_PAYLOAD" }]);
      expect(tvConn.sent).toHaveLength(count);
    }
  });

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

