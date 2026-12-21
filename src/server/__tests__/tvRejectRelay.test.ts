// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getAdjacentCharacters } from "../../utils/gameLogic";
import GameRoomServer, {
  publicRoomsRegistry,
  roomToMorseRegistry,
  morseToRoomRegistry,
  morseToRoomsRegistry,
} from "../index";

function createMockConn(id: string) {
  const sent: string[] = [];
  return {
    id,
    sent,
    send: vi.fn((msg: string) => {
      sent.push(msg);
    }),
    close: vi.fn(),
  };
}

function createMockRoom(id: string, connections: any[]) {
  return {
    id,
    getConnections: () => connections,
  };
}

function parseSent(conn: { sent: string[] }): any[] {
  return conn.sent.map((s) => {
    try {
      return JSON.parse(s);
    } catch (_) {
      return s;
    }
  });
}

function messagesOfType(conn: { sent: string[] }, type: string): any[] {
  return parseSent(conn).filter((m) => m && m.type === type);
}

interface ConnectOptions {
  id: string;
  clientId: string;
  nickname?: string;
  isHost?: boolean;
  clientType?: string;
}

function connect(
  server: GameRoomServer,
  connections: any[],
  opts: ConnectOptions
) {
  const conn = createMockConn(opts.id);
  connections.push(conn);
  const params = new URLSearchParams({
    clientId: opts.clientId,
    nickname: opts.nickname || opts.clientId,
    isHost: String(Boolean(opts.isHost)),
    mode: "MANIAC_VS_OPERATIVE",
  });
  if (opts.clientType) params.set("clientType", opts.clientType);
  server.onConnect(conn, {
    request: new Request(`http://localhost:1999/party/tv-reject?${params.toString()}`),
  });
  return conn;
}

let activeServers: GameRoomServer[] = [];

function createRoomWithTv() {
  const connections: any[] = [];
  const server = new GameRoomServer(
    createMockRoom("parties/main/tv-reject", connections)
  );
  activeServers.push(server);

  const tvConn = connect(server, connections, {
    id: "conn_tv",
    clientId: "tv_1",
    nickname: "TV",
    clientType: "TV_DISPLAY",
  });

  const hostConn = connect(server, connections, {
    id: "conn_host",
    clientId: "c_host",
    nickname: "Host",
    isHost: true,
    clientType: "CONTROLLER",
  });
  const guestConn = connect(server, connections, {
    id: "conn_guest",
    clientId: "c_guest",
    nickname: "Guest",
    isHost: false,
    clientType: "CONTROLLER",
  });

  return { server, hostConn, guestConn, tvConn };
}

function startPlayingRoomWithTv() {
  const { server, hostConn, guestConn, tvConn } = createRoomWithTv();
  server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), hostConn);
  server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), guestConn);

  // Готовность телефонов разрешает запуск с ТВ.
  expect(server.state.status).toBe("READY_TO_START");
  server.onMessage(JSON.stringify({ type: "START_MATCH" }), tvConn);

  expect(server.state.status).toBe("PLAYING");
  expect(Object.keys(server.state.tvDisplays)).toHaveLength(1);

  return { server, hostConn, guestConn, tvConn };
}

beforeEach(() => {
  publicRoomsRegistry.clear();
  roomToMorseRegistry.clear();
  morseToRoomRegistry.clear();
  morseToRoomsRegistry.clear();
});

afterEach(() => {
  for (const server of activeServers) {
    try {
      server.close();
    } catch (_) {}
  }
  activeServers = [];
});

describe("Запуск с общего экрана TV Party", () => {
  it("ждёт разрешения сервера и повторно проверяет игроков при старте", () => {
    const { server, hostConn, guestConn, tvConn } = createRoomWithTv();
    const requestStart = () => server.onMessage(JSON.stringify({ type: "START_MATCH" }), tvConn);

    const initialStatus = server.state.status;
    requestStart();
    expect(server.state.status).toBe(initialStatus);
    expect(messagesOfType(tvConn, "ACTION_REJECTED")).toHaveLength(1);
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), hostConn);
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), guestConn);
    expect(server.state.status).toBe("READY_TO_START");

    server.state.status = "WAITING";
    requestStart();
    expect(server.state.status).toBe("WAITING");
    server.state.status = "READY_TO_START";

    server.onClose(guestConn);
    requestStart();
    expect(server.state.status).toBe("WAITING");
    expect(messagesOfType(tvConn, "ACTION_REJECTED")).toHaveLength(3);
  });

  it("обновляет состав на ТВ и оставшемся телефоне и защищает место отключённого пульта", () => {
    const { server, hostConn, guestConn, tvConn } = createRoomWithTv();
    const lastStatus = () => messagesOfType(tvConn, "ROOM_STATUS").at(-1);
    server.broadcastStatus();
    const initialStatus = lastStatus();
    const hostStatusCount = messagesOfType(hostConn, "ROOM_STATUS").length;
    server.state.status = "WAITING";

    server.onClose(guestConn);
    expect(lastStatus().players.c_guest.isDisconnected).toBe(true);
    expect(lastStatus().status).toBe("WAITING");
    const hostStatuses = messagesOfType(hostConn, "ROOM_STATUS");
    expect(hostStatuses).toHaveLength(hostStatusCount + 1);
    expect(hostStatuses.at(-1).players.c_guest.isDisconnected).toBe(true);
    for (const status of [initialStatus, lastStatus()]) {
      for (const player of Object.values(status.players)) {
        for (const field of ["role", "connectionId", "sessionEpoch", "authToken"]) {
          expect(player).not.toHaveProperty(field);
        }
      }
    }
    server.onMessage(JSON.stringify({ type: "START_MATCH", payload: { isPassAndPlay: true } }), tvConn);
    expect(messagesOfType(tvConn, "ACTION_REJECTED").at(-1)?.reason).toBe("INVALID_PHASE");
    expect(server.state.status).toBe("WAITING");
    expect(server.state.isPassAndPlay).toBe(false);
  });
});

describe("Приватность игрового отказа в TV Party", () => {
  it("отклоняет действие чужой роли в свой ход и скрывает причину от ТВ", () => {
    const { server, guestConn, tvConn } = startPlayingRoomWithTv();
    const state = server.state.gameState!;
    state.currentTurn = "DETECTIVE";
    server.onMessage(JSON.stringify({ type: "KILL_CHARACTER" }), guestConn);

    expect(server.state.gameState).toBe(state);
    expect(messagesOfType(guestConn, "ACTION_REJECTED")).toEqual([
      { type: "ACTION_REJECTED", reason: "INVALID_ACTION_FOR_ROLE" },
    ]);
    expect(messagesOfType(tvConn, "ACTION_REJECTED")).toEqual([{ type: "ACTION_REJECTED" }]);
  });

  it("при отказе проверки игрок получает причину, ТВ получает только факт отказа", () => {
    const { server, hostConn, guestConn, tvConn } = startPlayingRoomWithTv();
    const gs = server.state.gameState!;
    gs.currentTurn = "KILLER";
    gs.killerSecretId = gs.board[0][0].id;

    const targetId = gs.board[4][4].id;

    server.onMessage(
      JSON.stringify({ type: "KILL_CHARACTER", payload: { targetId } }),
      hostConn
    );

    expect(messagesOfType(hostConn, "ACTION_REJECTED")).toStrictEqual([
      { type: "ACTION_REJECTED", reason: "TARGET_NOT_IN_RADIUS" },
    ]);
    expect(messagesOfType(hostConn, "SYNC_ERROR")).toStrictEqual([
      { type: "SYNC_ERROR", reason: "TARGET_NOT_IN_RADIUS", actionType: "KILL_CHARACTER" },
    ]);
    expect(messagesOfType(tvConn, "ACTION_REJECTED")).toStrictEqual([
      { type: "ACTION_REJECTED" },
    ]);
    expect(messagesOfType(tvConn, "SYNC_ERROR")).toHaveLength(0);
    expect(messagesOfType(guestConn, "ACTION_REJECTED")).toHaveLength(0);
    expect(messagesOfType(guestConn, "SYNC_ERROR")).toHaveLength(0);
  });

  it("ТВ получает тот же пакет, если действие прошло проверку, но не изменило состояние", () => {
    const { server, hostConn, guestConn, tvConn } = startPlayingRoomWithTv();
    const gs = server.state.gameState!;
    gs.currentTurn = "DETECTIVE";
    gs.killerSecretId = gs.board[0][0].id;
    const target = gs.board[4][4];
    gs.detectiveSecretId = getAdjacentCharacters(gs.board, target.id)[0].id;
    gs.board[4][4] = { ...target, isExonerated: true };

    server.onMessage(
      JSON.stringify({ type: "ACCUSE", payload: { targetId: target.id } }),
      guestConn
    );

    expect(messagesOfType(guestConn, "ACTION_REJECTED")).toStrictEqual([
      { type: "ACTION_REJECTED", reason: "ACTION_NOT_APPLIED" },
    ]);
    expect(messagesOfType(guestConn, "SYNC_ERROR")).toStrictEqual([
      { type: "SYNC_ERROR", reason: "ACTION_NOT_APPLIED", actionType: "ACCUSE" },
    ]);
    expect(messagesOfType(tvConn, "ACTION_REJECTED")).toStrictEqual([
      { type: "ACTION_REJECTED" },
    ]);
    expect(messagesOfType(tvConn, "SYNC_ERROR")).toHaveLength(0);
    expect(messagesOfType(hostConn, "ACTION_REJECTED")).toHaveLength(0);
    expect(messagesOfType(hostConn, "SYNC_ERROR")).toHaveLength(0);
  });

  it("ТВ не получает подробный ответ на попытку выполнить игровое действие", () => {
    const { server, tvConn } = startPlayingRoomWithTv();
    const targetId = server.state.gameState!.board[0][0].id;
    server.onMessage(JSON.stringify({ type: "KILL_CHARACTER", payload: { targetId } }), tvConn);

    expect(messagesOfType(tvConn, "ACTION_REJECTED")).toHaveLength(0);
    expect(messagesOfType(tvConn, "SYNC_ERROR")).toHaveLength(0);
  });

  it("отказ на команду реванша от не-хоста остаётся на его устройстве", () => {
    const { server, guestConn, tvConn } = startPlayingRoomWithTv();

    server.onMessage(JSON.stringify({ type: "TV_CONFIRM_RESTART" }), guestConn);

    expect(messagesOfType(guestConn, "ACTION_REJECTED")).toStrictEqual([
      { type: "ACTION_REJECTED", reason: "NOT_HOST" },
    ]);
    expect(messagesOfType(tvConn, "ACTION_REJECTED")).toHaveLength(0);
  });
});
