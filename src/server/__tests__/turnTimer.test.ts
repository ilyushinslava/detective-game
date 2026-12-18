import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import GameRoomServer from "../index";
import { createInitialState } from "../../utils/gameLogic";
import {
  TURN_TIME_LIMIT_SECONDS,
  TURN_TIME_LIMIT_MS,
  TURN_GRACE_PERIOD_SECONDS,
  MATCH_MIN_DURATION_SECONDS,
  MATCH_DEFAULT_DURATION_SECONDS,
  MATCH_MAX_DURATION_SECONDS,
  MATCH_SECRET_SERVICE_MAX_DURATION_SECONDS,
  MATCH_LINE_UP_MAX_DURATION_SECONDS,
} from "../../constants/gameRules";
import {
  MATCH_MIN_DURATION_SECONDS as REWARD_MIN_DURATION_SECONDS,
  MATCH_DEFAULT_DURATION_SECONDS as REWARD_DEFAULT_DURATION_SECONDS,
  MATCH_MAX_DURATION_SECONDS as REWARD_MAX_DURATION_SECONDS,
  MATCH_SECRET_SERVICE_MAX_DURATION_SECONDS as REWARD_SECRET_SERVICE_MAX_DURATION_SECONDS,
  MATCH_LINE_UP_MAX_DURATION_SECONDS as REWARD_LINE_UP_MAX_DURATION_SECONDS,
  clampMatchDuration,
} from "../../utils/matchRewards";
import { GAME_CONFIG } from "../../config/gameConfig";
import { DISCONNECT_GRACE_PERIOD_MS } from "../index";

function createMockConn(id: string) {
  const sent: string[] = [];
  return {
    id,
    send: vi.fn((data: string) => sent.push(data)),
    close: vi.fn(),
    sent,
  };
}

const ROOM_PATH = "parties/main/turn-timer-room";

describe("Server turn timer lifecycle & duration limits", () => {
  let server: GameRoomServer;
  let mockRoom: any;
  let connections: any[];

  beforeEach(() => {
    vi.useFakeTimers();
    connections = [];
    mockRoom = {
      id: ROOM_PATH,
      getConnections: () => connections,
    };
    server = new GameRoomServer(mockRoom);
  });

  afterEach(() => {
    if (server) server.close();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  function connectBoth() {
    const hostConn = createMockConn("conn_host");
    connections.push(hostConn);
    server.onConnect(hostConn, {
      request: new Request(
        `http://localhost:1999/party/turn-timer-room?clientId=c_host&isHost=true&nickname=Host`
      ),
    });

    const guestConn = createMockConn("conn_guest");
    connections.push(guestConn);
    server.onConnect(guestConn, {
      request: new Request(
        `http://localhost:1999/party/turn-timer-room?clientId=c_guest&isHost=false&nickname=Guest`
      ),
    });

    return { hostConn, guestConn };
  }

  it("не применяет старый таймер и запоздалый пакет после передачи телефона", () => {
    const tvConn = createMockConn("conn_tv_pnp");
    connections.push(tvConn);
    server.onConnect(tvConn, {
      request: new Request("http://localhost:1999/party/turn-timer-room?clientId=tv_1&clientType=TV_DISPLAY"),
    });
    const hostConn = createMockConn("conn_host");
    connections.push(hostConn);
    server.onConnect(hostConn, {
      request: new Request(
        `http://localhost:1999/party/turn-timer-room?clientId=c_host&clientType=CONTROLLER&isHost=true&nickname=Host`
      ),
    });
    server.onMessage(JSON.stringify({ type: "START_MATCH", payload: { isPassAndPlay: true } }), tvConn);
    const timeout = vi.spyOn(globalThis, "setTimeout");
    server.startTurnTimer("KILLER");
    const stale = timeout.mock.calls[0][0] as () => void;
    timeout.mockRestore();
    const shift = { type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: 0, direction: "FORWARD" } };
    server.onMessage(JSON.stringify({ ...shift, expectedTurn: 0 }), hostConn);
    const next = server.state.gameState;
    expect(next?.turnCount).toBe(1);
    stale();
    for (const packet of [
      { type: "DISPATCH_ACTION", action: shift, expectedTurn: 0 },
      { type: "DISPATCH_ACTION", actionType: shift.type, payload: shift.payload, expectedTurn: 0 },
      { type: "INIT", payload: { mode: "LINE_UP" } },
      { type: "REQUEST_RESTART" },
    ]) server.onMessage(JSON.stringify(packet), hostConn);
    expect(server.state.gameState).toBe(next);
    expect(server.state.mode).toBe(next?.mode);
    expect(server.state.restartRequestedBy).toBeFalsy();
    expect(hostConn.sent.filter(s => s.includes("STALE_TURN"))).toHaveLength(2);
    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS);
    expect(server.state.gameState?.turnCount).toBe(2);
  });

  it("LINE_UP не принимает сдвиги даже с пульта передачи телефона", () => {
    const tvConn = createMockConn("conn_tv_pnp_duel");
    connections.push(tvConn);
    server.onConnect(tvConn, {
      request: new Request("http://localhost:1999/party/turn-timer-room?clientId=tv_2&clientType=TV_DISPLAY"),
    });
    const hostConn = createMockConn("conn_host");
    connections.push(hostConn);
    server.onConnect(hostConn, {
      request: new Request(
        `http://localhost:1999/party/turn-timer-room?clientId=c_host&clientType=CONTROLLER&isHost=true&nickname=Host`
      ),
    });
    server.onMessage(JSON.stringify({ type: "CHANGE_SETTINGS", payload: { mode: "LINE_UP" } }), tvConn);
    server.onMessage(JSON.stringify({ type: "START_MATCH", payload: { mode: "LINE_UP", isPassAndPlay: true } }), tvConn);
    const state = server.state.gameState;
    server.onMessage(JSON.stringify({ type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: 0, direction: "FORWARD" } }), hostConn);
    expect(server.state.gameState).toBe(state);
    expect(hostConn.sent.some(s => s.includes("INVALID_ACTION_FOR_MODE"))).toBe(true);
  });

  it("теряет три heartbeat посреди хода и восстанавливает остаток без второго таймера", () => {
    mockRoom.watchHeartbeat = true;
    const { hostConn, guestConn } = connectBoth();
    const guest = server.state.players.c_guest;
    server.state.gameState = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", guest.role, 2, 2);
    server.state.gameState.currentTurn = guest.role;
    server.state.status = "PLAYING";
    server.startTurnTimer(guest.role, 60_000);
    guestConn.close.mockImplementation(() => server.onClose(guestConn));
    vi.advanceTimersByTime(30_000);
    server.onMessage('{"type":"PING"}', hostConn);
    vi.advanceTimersByTime(15_000);
    expect(guestConn.close).toHaveBeenCalledOnce();
    expect(hostConn.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3000);
    const fresh = createMockConn("restored");
    connections.push(fresh);
    server.onConnect(fresh, { request: new Request("http://localhost/party/turn-timer-room?clientId=c_guest&authToken=" + guest.authToken) });
    server.onClose(guestConn);
    expect(fresh.sent.map(s => JSON.parse(s)).find(p => p.type === "SESSION_RESTORED"))
      .toMatchObject({ turnTimerPaused: false, turnRemainingMs: 15_000 });
    vi.advanceTimersByTime(15_000);
    expect(fresh.sent.map(s => JSON.parse(s)).filter(p => p.type === "TURN_TIMEOUT")).toHaveLength(1);
  });

  it("SECRET_SERVICE замораживает ход активного агента по месту и возвращает остаток после F5", () => {
    const { guestConn } = connectBoth();
    const guest = server.state.players.c_guest;
    const state = createInitialState("SECRET_SERVICE", "ONLINE", "KILLER", 2, 2);
    state.activeSpyIndex = 1;
    state.currentTurn = guest.role === "KILLER" ? "DETECTIVE" : "KILLER";
    server.state.mode = state.mode;
    server.state.gameState = state;
    server.state.status = "PLAYING";
    server.startTurnTimer(state.currentTurn);
    vi.advanceTimersByTime(4000);
    server.onClose(guestConn);
    vi.advanceTimersByTime(3000);
    const restored = createMockConn("new_guest");
    connections.push(restored);
    server.onConnect(restored, {
      request: new Request(`http://localhost:1999/party/turn-timer-room?clientId=c_guest&authToken=${guest.authToken}`),
    });
    const snapshot = restored.sent.map(packet => JSON.parse(packet)).find(p => p.type === "SESSION_RESTORED");
    expect(snapshot).toMatchObject({ turnTimerPaused: false, turnRemainingMs: TURN_TIME_LIMIT_MS - 4000 });
    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS - 4000);
    expect(server.state.gameState?.activeSpyIndex).toBe(0);
  });

  it("LINE_UP передаёт остаток хода, паузу и новый лимит в снимках", () => {
    const { hostConn } = connectBoth();
    server.state.gameState = createInitialState("LINE_UP", "ONLINE", "DETECTIVE");
    server.state.status = "PLAYING";
    server.startTurnTimer("DETECTIVE");
    const snapshot = () => {
      server.broadcastState();
      return JSON.parse(hostConn.sent[hostConn.sent.length - 1]).state;
    };
    vi.advanceTimersByTime(4300);
    expect(snapshot().duelClock).toEqual({ remainingMs: 25700, paused: false });
    server.pauseTurnTimer();
    vi.advanceTimersByTime(5000);
    expect(snapshot().duelClock).toEqual({ remainingMs: 25700, paused: true });
    server.resumeTurnTimer();
    vi.advanceTimersByTime(25700);
    expect(snapshot()).toMatchObject({
      currentTurn: "KILLER", duelClock: { remainingMs: TURN_TIME_LIMIT_MS, paused: false },
    });
  });

  it("запускает таймер хода на START_MATCH и переключает ход по истечении", () => {
    const { hostConn } = connectBoth();

    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(
      JSON.stringify({ type: "START_MATCH", senderClientId: "c_host" }),
      hostConn
    );

    expect(server.state.status).toBe("PLAYING");
    expect(server.state.gameState?.currentTurn).toBe("KILLER");

    // До истечения лимита ход не меняется
    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS - 1);
    expect((server as any).maskStateForTv(server.state.gameState).tvClock)
      .toEqual({ remainingMs: 1, paused: false });
    expect(server.state.gameState?.currentTurn).toBe("KILLER");

    // По истечении лимита ход переходит сопернику
    vi.advanceTimersByTime(1);
    expect(server.state.gameState?.turnCount).toBe(1);
    expect(server.state.gameState?.currentTurn).toBe("DETECTIVE");
  });

  it("запускает таймер хода при готовности обоих игроков (PLAYER_READY)", () => {
    const { hostConn, guestConn } = connectBoth();

    server.onMessage(
      JSON.stringify({ type: "PLAYER_READY", senderClientId: "c_host" }),
      hostConn
    );
    server.onMessage(
      JSON.stringify({ type: "PLAYER_READY", senderClientId: "c_guest" }),
      guestConn
    );

    expect(server.state.status).toBe("PLAYING");
    expect(server.state.gameState?.currentTurn).toBe("KILLER");

    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS);
    expect(server.state.gameState?.currentTurn).toBe("DETECTIVE");
  });

  it("по таймауту перезапускает таймер и рассылает одно уведомление за ход", () => {
    const { hostConn, guestConn } = connectBoth();

    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(
      JSON.stringify({ type: "START_MATCH", senderClientId: "c_host" }),
      hostConn
    );

    const boardBeforeTimeout = JSON.stringify(server.state.gameState?.board);
    const countTimeouts = (connection: ReturnType<typeof createMockConn>) =>
      connection.sent.filter((packet) => JSON.parse(packet).type === "TURN_TIMEOUT").length;

    // KILLER -> DETECTIVE
    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS);
    expect(server.state.gameState?.currentTurn).toBe("DETECTIVE");
    expect([countTimeouts(hostConn), countTimeouts(guestConn)]).toEqual([1, 1]);

    // DETECTIVE -> KILLER (таймер перезапущен автоматически)
    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS);
    expect(server.state.gameState?.currentTurn).toBe("KILLER");
    expect([countTimeouts(hostConn), countTimeouts(guestConn)]).toEqual([2, 2]);
    expect(server.state.status).toBe("PLAYING");
    expect(JSON.stringify(server.state.gameState?.board)).toBe(boardBeforeTimeout);
  });

  it("транслирует TURN_TIMEOUT игрокам при истечении хода", () => {
    const { hostConn, guestConn } = connectBoth();

    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(
      JSON.stringify({ type: "START_MATCH", senderClientId: "c_host" }),
      hostConn
    );

    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS);

    const guestTimeout = guestConn.sent
      .map((s) => JSON.parse(s))
      .find((m) => m.type === "TURN_TIMEOUT");
    expect(guestTimeout).toBeDefined();
  });

  describe("Согласование лимитов длительности", () => {
    it("сервер, конфиг клиента и matchRewards используют единые константы", () => {
      // Лимит хода
      expect(TURN_TIME_LIMIT_MS).toBe(TURN_TIME_LIMIT_SECONDS * 1000);
      expect(GAME_CONFIG.TIMERS.TURN_TIME_LIMIT_SEC).toBe(TURN_TIME_LIMIT_SECONDS);

      // Грейс-период отключения совпадает у сервера и клиента
      expect(DISCONNECT_GRACE_PERIOD_MS).toBe(TURN_GRACE_PERIOD_SECONDS * 1000);

      // Лимиты длительности матча реэкспортируются из gameRules без дублирования
      expect(REWARD_MIN_DURATION_SECONDS).toBe(MATCH_MIN_DURATION_SECONDS);
      expect(REWARD_DEFAULT_DURATION_SECONDS).toBe(MATCH_DEFAULT_DURATION_SECONDS);
      expect(REWARD_MAX_DURATION_SECONDS).toBe(MATCH_MAX_DURATION_SECONDS);
      expect(REWARD_SECRET_SERVICE_MAX_DURATION_SECONDS).toBe(
        MATCH_SECRET_SERVICE_MAX_DURATION_SECONDS
      );
      expect(REWARD_LINE_UP_MAX_DURATION_SECONDS).toBe(MATCH_LINE_UP_MAX_DURATION_SECONDS);

      // Кламп использует те же значения
      expect(clampMatchDuration("MANIAC_VS_OPERATIVE", MATCH_DEFAULT_DURATION_SECONDS)).toBe(
        MATCH_DEFAULT_DURATION_SECONDS
      );
      expect(clampMatchDuration("SECRET_SERVICE", Number.MAX_SAFE_INTEGER)).toBe(
        MATCH_SECRET_SERVICE_MAX_DURATION_SECONDS
      );
      expect(clampMatchDuration("LINE_UP", Number.MAX_SAFE_INTEGER)).toBe(
        MATCH_LINE_UP_MAX_DURATION_SECONDS
      );
    });
  });
});
