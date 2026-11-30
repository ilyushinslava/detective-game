// @vitest-environment node
// E-4: ротация hostToken с окном совместимости.
// Инвариант: при восстановлении хоста по hostToken выдаётся новый hostToken,
// предыдущий принимается ещё HOST_TOKEN_ROTATION_GRACE_MS, после чего отклоняется.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import GameRoomServer, {
  HOST_TOKEN_ROTATION_GRACE_MS,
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

function createMockRoom(id: string, connections: any[]) {
  return {
    id,
    getConnections: () => connections,
    connections,
  };
}

function findMsg(conn: any, type: string) {
  return conn.sent.find((m: any) => m && m.type === type);
}

function findAllMsgs(conn: any, type: string) {
  return conn.sent.filter((m: any) => m && m.type === type);
}

describe("E-4: ротация hostToken с окном совместимости", () => {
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

  const addConn = (id: string) => {
    const conn = createMockConn(id);
    connections.push(conn);
    return conn;
  };

  beforeEach(() => {
    publicRoomsRegistry.clear();
    roomToMorseRegistry.clear();
    morseToRoomRegistry.clear();
    morseToRoomsRegistry.clear();
    vi.useFakeTimers();
    connections = [];
    roomId = `host-rotation-${Math.random().toString(36).slice(2, 9)}`;
    server = new GameRoomServer(createMockRoom(`parties/main/${roomId}`, connections));
  });

  afterEach(() => {
    server.close();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  const createRoomWithHost = () => {
    const hostConn = addConn("conn_host");
    connect(hostConn, { clientId: "c_host", isHost: "true" });
    return {
      hostConn,
      hostToken: server.state.hostToken as string,
    };
  };

  it("(а) восстановление по текущему hostToken выдаёт новый, прежний принимается в окне", () => {
    const { hostToken: t1 } = createRoomWithHost();
    expect(t1).toBeTruthy();

    // Хост восстанавливает сессию с новым clientId, предъявляя текущий hostToken.
    const conn2 = addConn("conn_host_2");
    connect(conn2, { clientId: "c_host_2", hostToken: t1 });

    const authMsg = findMsg(conn2, "AUTH_TOKEN");
    const t2 = authMsg?.hostToken as string;
    expect(t2).toBeTruthy();
    expect(t2).not.toBe(t1);
    expect(server.state.hostToken).toBe(t2);
    expect(server.state.previousHostToken).toBe(t1);
    expect(server.state.previousHostTokenExpiresAt).toBeGreaterThan(Date.now());

    // Сессия хоста перенесена на новый clientId.
    expect(server.state.players["c_host"]).toBeUndefined();
    expect(server.state.players["c_host_2"].isHost).toBe(true);
    expect(findMsg(conn2, "SESSION_RESTORED")).toBeDefined();

    // Повторное восстановление со СТАРЫМ токеном в пределах 60с проходит.
    const conn3 = addConn("conn_host_3");
    connect(conn3, { clientId: "c_host_3", hostToken: t1 });

    expect(findMsg(conn3, "ERROR")).toBeUndefined();
    expect(conn3.close).not.toHaveBeenCalled();
    const t3 = findMsg(conn3, "AUTH_TOKEN")?.hostToken as string;
    expect(t3).toBeTruthy();
    expect(t3).not.toBe(t1);
    expect(server.state.players["c_host_3"].isHost).toBe(true);
  });

  it("(б) после истечения окна прежний hostToken отклоняется с UNAUTHORIZED_SESSION и close()", () => {
    const { hostToken: t1 } = createRoomWithHost();

    const conn2 = addConn("conn_host_2");
    connect(conn2, { clientId: "c_host_2", hostToken: t1 });
    const t2 = findMsg(conn2, "AUTH_TOKEN")?.hostToken as string;
    expect(t2).not.toBe(t1);

    vi.advanceTimersByTime(HOST_TOKEN_ROTATION_GRACE_MS + 1_000);

    // Старый hostToken истёк — восстановление отклоняется.
    const staleConn = addConn("conn_host_stale");
    connect(staleConn, { clientId: "c_host_stale", hostToken: t1 });

    expect(findMsg(staleConn, "ERROR")?.message).toBe("UNAUTHORIZED_SESSION");
    expect(staleConn.close).toHaveBeenCalled();
    expect(findMsg(staleConn, "SESSION_RESTORED")).toBeUndefined();

    // Текущий hostToken по-прежнему работает.
    const freshConn = addConn("conn_host_fresh");
    connect(freshConn, { clientId: "c_host_fresh", hostToken: t2 });
    expect(findMsg(freshConn, "ERROR")).toBeUndefined();
    expect(findMsg(freshConn, "AUTH_TOKEN")?.hostToken).toBeTruthy();
    expect(freshConn.close).not.toHaveBeenCalled();
  });

  it("(в) двойная ротация: t1 отклоняется, t2 принимается, t3 — текущий", () => {
    const { hostToken: t1 } = createRoomWithHost();

    const conn2 = addConn("conn_rot_2");
    connect(conn2, { clientId: "c_host_2", hostToken: t1 });
    const t2 = findMsg(conn2, "AUTH_TOKEN")?.hostToken as string;
    expect(t2).not.toBe(t1);

    const conn3 = addConn("conn_rot_3");
    connect(conn3, { clientId: "c_host_3", hostToken: t2 });
    const t3 = findMsg(conn3, "AUTH_TOKEN")?.hostToken as string;
    expect(t3).not.toBe(t2);

    // t3 — текущий, t2 — предыдущий.
    expect(server.state.hostToken).toBe(t3);
    expect(server.state.previousHostToken).toBe(t2);

    // t1 больше не валиден.
    const staleConn = addConn("conn_rot_stale");
    connect(staleConn, { clientId: "c_host_stale", hostToken: t1 });
    expect(findMsg(staleConn, "ERROR")?.message).toBe("UNAUTHORIZED_SESSION");
    expect(staleConn.close).toHaveBeenCalled();

    // t2 принимается в пределах окна.
    const prevConn = addConn("conn_rot_prev");
    connect(prevConn, { clientId: "c_host_prev", hostToken: t2 });
    expect(findMsg(prevConn, "ERROR")).toBeUndefined();
    expect(prevConn.close).not.toHaveBeenCalled();
    expect(findMsg(prevConn, "AUTH_TOKEN")?.hostToken).toBeTruthy();
  });

  it("(г) публичные сообщения не содержат hostToken/previousHostToken/previousHostTokenExpiresAt", () => {
    const { hostToken: t1 } = createRoomWithHost();

    const guestConn = addConn("conn_guest");
    connect(guestConn, { clientId: "c_guest", isHost: "false" });

    // Ротация hostToken: появляется новый токен и метаданные предыдущего.
    const hostConn2 = addConn("conn_host_rot");
    connect(hostConn2, { clientId: "c_host_rot", hostToken: t1 });
    const t2 = findMsg(hostConn2, "AUTH_TOKEN")?.hostToken as string;
    expect(t2).toBeDefined();
    expect(t2).not.toBe(t1);

    // Ни один публичный пакет не должен содержать серверные поля hostToken.
    const ownSessionTypes = new Set(["AUTH_TOKEN", "SESSION_RESTORED", "STATE_SNAPSHOT"]);
    for (const conn of connections) {
      for (const packet of conn.sent) {
        if (!packet || typeof packet !== "object") continue;
        if (ownSessionTypes.has(packet.type)) continue;
        const raw = JSON.stringify(packet);
        expect(raw).not.toContain("previousHostToken");
        expect(raw).not.toContain("previousHostTokenExpiresAt");
        expect(raw).not.toContain(t1);
        expect(raw).not.toContain(t2);
      }
    }

    // ROOM_STATUS: у игроков нет серверных полей hostToken.
    for (const conn of connections) {
      for (const statusMsg of findAllMsgs(conn, "ROOM_STATUS")) {
        const raw = JSON.stringify(statusMsg);
        expect(raw).not.toContain("previousHostToken");
        expect(raw).not.toContain("previousHostTokenExpiresAt");
        expect(raw).not.toContain(t1);
        expect(raw).not.toContain(t2);
        for (const player of Object.values(statusMsg.players || {})) {
          expect(player).not.toHaveProperty("hostToken");
          expect(player).not.toHaveProperty("previousHostToken");
          expect(player).not.toHaveProperty("previousHostTokenExpiresAt");
        }
      }
    }

    // Кросс-утечек нет: гостю не уходят hostToken-ы хоста.
    const guestPackets = JSON.stringify(guestConn.sent);
    expect(guestPackets).not.toContain(t1);
    expect(guestPackets).not.toContain(t2);
  });

  it("(д) регрессия: обычный вход хоста без токена (новая комната) выдаёт hostToken", () => {
    const hostConn = addConn("conn_new_host");
    connect(hostConn, { clientId: "c_new_host", isHost: "true" });

    const hostAuth = findMsg(hostConn, "AUTH_TOKEN");
    expect(hostAuth?.authToken).toBeTruthy();
    expect(hostAuth?.hostToken).toBeTruthy();
    expect(server.state.hostToken).toBe(hostAuth?.hostToken);
    expect(server.state.previousHostToken).toBeUndefined();
    expect(server.state.previousHostTokenExpiresAt).toBeUndefined();
    expect(server.state.players["c_new_host"].isHost).toBe(true);
    expect(server.state.players["c_new_host"].sessionEpoch).toBe(1);
    expect(hostConn.close).not.toHaveBeenCalled();
  });
});
