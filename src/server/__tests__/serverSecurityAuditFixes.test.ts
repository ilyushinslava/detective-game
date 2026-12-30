import { describe, expect, it, vi, afterEach } from "vitest";
import GameRoomServer from "../index";
import MatchmakerServer from "../matchmaker";
import { getClientIpFromRequest } from "../rateLimit";
import { maskStateForPlayer } from "../stateMasking";
import { createInitialState } from "../../utils/gameLogic";

function createMockConn(id: string) {
  const sent: any[] = [];
  return {
    id,
    sent,
    send: vi.fn((msg: string) => {
      try { sent.push(JSON.parse(msg)); } catch { sent.push(msg); }
    }),
    close: vi.fn(),
  };
}

function createMockRoom(id: string) {
  const connections: ReturnType<typeof createMockConn>[] = [];
  const room = {
    id,
    getConnections: () => connections,
    broadcast: vi.fn(),
  };
  return { room, connections };
}

describe("Server security & reconnect audit fixes", () => {
  afterEach(() => {
    delete process.env.TRUST_PROXY;
  });

  it("rejects prototype-polluting and invalid clientId values on onConnect", () => {
    const { room } = createMockRoom("sec-proto-room");
    const server = new GameRoomServer(room);

    for (const badId of ["__proto__", "constructor", "prototype", "bad/id", "a".repeat(129)]) {
      const conn = createMockConn(`c_${badId.slice(0, 6)}`);
      server.onConnect(conn, {
        request: new Request(`http://localhost/party/sec-proto-room?clientId=${encodeURIComponent(badId)}&isHost=true`),
      });
      expect(conn.sent.some((m) => m.type === "ERROR" && m.message === "INVALID_CLIENT_ID")).toBe(true);
      expect(conn.close).toHaveBeenCalledWith(1008, "INVALID_CLIENT_ID");
    }

    expect((Object.prototype as any).authToken).toBeUndefined();
    expect((Object.prototype as any).isDisconnected).toBeUndefined();
    server.close();
  });

  it("does not allow toString clientId to bypass authToken check on existing room", () => {
    const { room, connections } = createMockRoom("sec-tostring-room");
    const server = new GameRoomServer(room);
    const host = createMockConn("c_host");
    connections.push(host);
    server.onConnect(host, {
      request: new Request("http://localhost/party/sec-tostring-room?clientId=host1&isHost=true"),
    });

    const attacker = createMockConn("c_attacker");
    connections.push(attacker);
    server.onConnect(attacker, {
      request: new Request("http://localhost/party/sec-tostring-room?clientId=toString&isHost=false"),
    });

    // toString is allowed as alphanumeric clientId, but must be treated as a new guest, NOT existing Object.prototype property
    expect(attacker.sent.some((m) => m.type === "AUTH_TOKEN" && m.clientId === "toString")).toBe(true);
    expect(Object.hasOwn(server.state.players, "toString")).toBe(true);
    server.close();
  });

  it("trusts forwarded and Cloudflare headers only with their respective flags", () => {
    const reqWithCf = new Request("http://localhost/parties/main/main", {
      headers: {
        "x-forwarded-for": "1.2.3.4",
        "cf-connecting-ip": "9.8.7.6",
      },
    });
    vi.stubEnv("TRUST_CLOUDFLARE", "0");
    try {
      expect(getClientIpFromRequest(reqWithCf)).toBe("anonymous");
      vi.stubEnv("TRUST_CLOUDFLARE", "1");
      expect(getClientIpFromRequest(reqWithCf)).toBe("9.8.7.6");
    } finally {
      vi.unstubAllEnvs();
    }

    const reqSpoofed = new Request("http://localhost/parties/main/main", {
      headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
    });
    expect(getClientIpFromRequest(reqSpoofed)).toBe("anonymous");

    process.env.TRUST_PROXY = "1";
    expect(getClientIpFromRequest(reqSpoofed)).toBe("5.6.7.8");
  });

  it("rate-limits /parties/main/match-result requests", async () => {
    const { room } = createMockRoom("sec-recovery-rl");
    const server = new GameRoomServer(room);

    let lastStatus = 0;
    for (let i = 0; i < 31; i++) {
      const res = await server.onRequest(
        new Request("http://localhost/parties/main/match-result?matchId=invalid&seatNo=0", {
          headers: { "cf-connecting-ip": "198.51.100.10" },
        })
      );
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
    server.close();
  });

  it("rejects new connections during PLAYING even with valid hostToken", () => {
    const { room, connections } = createMockRoom("sec-playing-host");
    const server = new GameRoomServer(room);
    const host = createMockConn("c_host");
    const guest = createMockConn("c_guest");
    connections.push(host, guest);

    server.onConnect(host, {
      request: new Request("http://localhost/party/sec-playing-host?clientId=host1&isHost=true&mode=SECRET_SERVICE"),
    });
    const hostToken = host.sent.find((m) => m.type === "AUTH_TOKEN")!.hostToken;
    server.onConnect(guest, {
      request: new Request("http://localhost/party/sec-playing-host?clientId=guest1&isHost=false"),
    });
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), host);
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), guest);
    expect(server.state.status).toBe("PLAYING");

    // Simulate host slot no longer matching (e.g. host left or different host), another client has old hostToken
    server.state.players.host1.isHost = false;
    const intruder = createMockConn("c_intruder");
    connections.push(intruder);
    server.onConnect(intruder, {
      request: new Request(`http://localhost/party/sec-playing-host?clientId=intruder1&hostToken=${hostToken}`),
    });

    expect(intruder.sent.some((m) => m.type === "ERROR" && m.message === "ROOM_IN_PROGRESS")).toBe(true);
    expect(server.state.status).toBe("PLAYING");
    server.close();
  });

  it("awards win to remaining player on PLAYER_LEFT_EXPLICIT in 2p match and broadcasts state", () => {
    const { room, connections } = createMockRoom("sec-explicit-leave");
    const server = new GameRoomServer(room);
    const host = createMockConn("c_host");
    const guest = createMockConn("c_guest");
    connections.push(host, guest);

    server.onConnect(host, {
      request: new Request("http://localhost/party/sec-explicit-leave?clientId=host1&isHost=true"),
    });
    server.onConnect(guest, {
      request: new Request("http://localhost/party/sec-explicit-leave?clientId=guest1&isHost=false"),
    });
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), host);
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), guest);
    expect(server.state.status).toBe("PLAYING");

    const hostRole = server.state.players.host1.role;
    host.sent.length = 0;
    server.onMessage(JSON.stringify({ type: "PLAYER_LEFT_EXPLICIT" }), guest);

    expect(server.state.status).toBe("FINISHED");
    expect(server.state.gameState?.winner).toBe(hostRole);
    expect(server.state.gameState?.gameEndReason).toBe("PLAYER_LEFT_EXPLICIT");
    const newcomer = createMockConn("new");
    server.onConnect(newcomer, {
      request: new Request("http://localhost/party/sec-explicit-leave?clientId=new"),
    });
    expect(newcomer.sent).toContainEqual({ type: "ERROR", message: "ROOM_IN_PROGRESS" });
    expect(host.sent.some((m) => m.type === "STATE_UPDATE" && m.state?.winner === hostRole)).toBe(true);
    server.close();
  });

  it("closes superseded player socket with 4001 SESSION_SUPERSEDED", () => {
    const { room, connections } = createMockRoom("sec-supersede");
    const server = new GameRoomServer(room);
    const conn1 = createMockConn("c1");
    connections.push(conn1);
    server.onConnect(conn1, {
      request: new Request("http://localhost/party/sec-supersede?clientId=p1&isHost=true"),
    });
    const authToken = conn1.sent.find((m) => m.type === "AUTH_TOKEN")!.authToken;

    const conn2 = createMockConn("c2");
    connections.push(conn2);
    server.onConnect(conn2, {
      request: new Request(`http://localhost/party/sec-supersede?clientId=p1&authToken=${authToken}`),
    });

    expect(conn1.close).toHaveBeenCalledWith(4001, "SESSION_SUPERSEDED");
    server.close();
  });

  it("rejects TV_TOGGLE_PAUSE outside PLAYING phase", () => {
    const { room, connections } = createMockRoom("sec-tv-pause");
    const server = new GameRoomServer(room);
    const tv = createMockConn("c_tv");
    connections.push(tv);
    server.onConnect(tv, {
      request: new Request("http://localhost/party/sec-tv-pause?clientId=tv1&clientType=TV_DISPLAY"),
    });
    tv.sent.length = 0;

    server.onMessage(JSON.stringify({ type: "TV_TOGGLE_PAUSE" }), tv);
    expect(tv.sent.some((m) => m.type === "ACTION_REJECTED" && m.reason === "INVALID_PHASE")).toBe(true);
    expect(server.pausedByTv).toBe(false);
    server.close();
  });

  it("masks secrets for SPECTATOR even when isPassAndPlay is true", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER", 2);
    const masked = maskStateForPlayer(state, "SPECTATOR", false, true, -1);
    expect(masked.killerSecretId).toBeNull();
    expect(masked.detectiveSecretId).toBeNull();
    expect(masked.killerHand).toEqual([]);
    expect(masked.detectiveHand).toEqual([]);
  });

  it("matchmaker isolates tickets by connectionId, matches equal bets, and caps payload size", () => {
    const mm = new MatchmakerServer({ id: "mm" });
    const c1 = { id: "c1", send: vi.fn() };
    const c2 = { id: "c2", send: vi.fn() };
    const c3 = { id: "c3", send: vi.fn() };
    mm.onConnect(c1);
    mm.onConnect(c2);
    mm.onConnect(c3);

    // Oversized message is ignored
    mm.onMessage("x".repeat(20_000), c1);
    expect(mm.getQueue()).toHaveLength(0);

    // c1 joins with bet 50
    mm.onMessage(JSON.stringify({
      type: "JOIN_QUEUE",
      payload: { clientId: "victim", nickname: "Victim", mode: "MANIAC_VS_OPERATIVE", bet: 50 },
    }), c1);
    expect(mm.getQueue()).toHaveLength(1);

    // c2 cannot evict c1 by spoofing clientId="victim", and different bet (1000) must not match
    mm.onMessage(JSON.stringify({
      type: "JOIN_QUEUE",
      payload: { clientId: "victim", nickname: "Attacker", mode: "MANIAC_VS_OPERATIVE", bet: 1000 },
    }), c2);
    expect(mm.getQueue()).toHaveLength(2);

    // c3 with matching bet 50 matches c1
    mm.onMessage(JSON.stringify({
      type: "JOIN_QUEUE",
      payload: { clientId: "fair", nickname: "Fair", mode: "MANIAC_VS_OPERATIVE", bet: 50 },
    }), c3);
    const matchedMsg = c1.send.mock.calls.map(([s]) => JSON.parse(s)).find((m) => m.type === "MATCH_FOUND");
    expect(matchedMsg).toBeDefined();
    expect(matchedMsg.payload.bet).toBe(50);
    expect(matchedMsg.payload.roomCode).toMatch(/^mm_[0-9a-f]{16}$/);

    mm.onClose(c1);
    mm.onClose(c2);
    mm.onClose(c3);
  });
});
