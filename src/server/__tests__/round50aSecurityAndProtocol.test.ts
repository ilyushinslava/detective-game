// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import GameRoomServer, {
  publicRoomsRegistry,
  roomToMorseRegistry,
  morseToRoomRegistry,
  morseToRoomsRegistry,
} from "../index";
import {
  attachUpgradeHandler,
  extractValidRoomId,
  parseRequestUrl,
} from "../../../server/standalone/httpHelpers.mjs";
import { resolveRoomByPin, resolveRoomsByMorse, pruneStaleRooms } from "../lobby";
import { joinRoom } from "../../../server/standalone/matchRoutes.mjs";
import { openProfileStore } from "../../../server-profile-store.mjs";

function createMockConn(id: string) {
  const sent: any[] = [];
  return {
    id,
    sent,
    send: vi.fn((msg: string) => {
      try {
        sent.push(JSON.parse(msg));
      } catch {
        sent.push(msg);
      }
    }),
    close: vi.fn(),
  };
}

describe("Round 50a: Server Security, SQLite Refund & Protocol Fixes", () => {
  describe("C1 & C2: Safe URL/roomId parsing & WS maxPayload", () => {
    it("parseRequestUrl safely returns null on malformed Host header", () => {
      expect(parseRequestUrl({ url: "/party/12345", headers: { host: "bad host:abc" } }, 1999)).toBeNull();
      expect(parseRequestUrl({ url: "/party/12345", headers: { host: "localhost:1999" } }, 1999)?.pathname).toBe("/party/12345");
    });

    it("extractValidRoomId validates roomId format and handles malformed URI encoding", () => {
      expect(extractValidRoomId("/party/12345")).toBe("12345");
      expect(extractValidRoomId("/parties/main/room_A-1")).toBe("room_A-1");
      expect(extractValidRoomId("/party/")).toBe("default");
      expect(extractValidRoomId("/party/%E0%A4%A")).toBeNull();
      expect(extractValidRoomId("/party/room$bad")).toBeNull();
      expect(extractValidRoomId(`/party/${"a".repeat(65)}`)).toBeNull();
    });

    it("attachUpgradeHandler responds 400 and destroys socket on malformed URL or invalid roomId", () => {
      let upgradeListener: ((req: any, socket: any, head: any) => void) | null = null;
      const fakeServer = {
        on: (event: string, fn: any) => {
          if (event === "upgrade") upgradeListener = fn;
        },
      };
      const fakeWss = { handleUpgrade: vi.fn(), emit: vi.fn() };

      attachUpgradeHandler(fakeServer, fakeWss, {
        PORT: 1999,
        isOriginAllowed: () => true,
        resolveAllowedOrigins: () => [],
      });

      expect(upgradeListener).toBeTypeOf("function");

      for (const req of [
        { url: "/party/%E0%A4%A", headers: { host: "localhost:1999" } },
        { url: "/parties/main/bad$room", headers: { host: "localhost:1999" } },
        { url: "/party/12345", headers: { host: "bad host:abc" } },
      ]) {
        const socket = { write: vi.fn(), destroy: vi.fn() };
        upgradeListener!(req, socket, Buffer.alloc(0));
        expect(socket.write).toHaveBeenCalledWith("HTTP/1.1 400 Bad Request\r\n\r\n");
        expect(socket.destroy).toHaveBeenCalledTimes(1);
      }
      expect(fakeWss.handleUpgrade).not.toHaveBeenCalled();
    });

    it("joinRoom returns null on invalid roomId without creating a room", () => {
      const getOrCreateRoom = vi.fn();
      const url = new URL("http://localhost:1999/party/%E0%A4%A");
      expect(joinRoom(url, "c1", {}, getOrCreateRoom)).toBeNull();
      expect(getOrCreateRoom).not.toHaveBeenCalled();
    });

    it("standalone server enforces WS maxPayload (512 KiB) and matchmaker limit (128 KiB)", () => {
      const src = readFileSync(resolve(process.cwd(), "server-standalone.mjs"), "utf-8");
      expect(src).toMatch(/WS_MAX_PAYLOAD_BYTES\s*=\s*512\s*\*\s*1024/);
      expect(src).toMatch(/maxPayload:\s*WS_MAX_PAYLOAD_BYTES/);
      expect(src).toMatch(/MATCHMAKER_MAX_PAYLOAD_BYTES\s*=\s*128\s*\*\s*1024/);
    });
  });

  describe("C3: SQLite refund resilience when a player profile was deleted", () => {
    it("refunds surviving player stake without throwing when opponent profile is missing", () => {
      const store = openProfileStore(":memory:");
      try {
        const p1 = store.initOrLoadProfile({ agentName: "AgentOne" });
        const p2 = store.initOrLoadProfile({ agentName: "AgentTwo" });
        expect(p1.ok && p2.ok).toBe(true);

        const matchId = "11111111-1111-4111-8111-111111111111";
        const stakeAmount = 100;
        const p2CashBefore = p2.profile.cash;

        const r1 = store.applyEconomyAction({
          sessionToken: p1.sessionToken,
          playerId: p1.profile.id,
          action: "RESERVE_BET",
          amount: stakeAmount,
          txId: `stake:${matchId}:0`,
          stakeSeat: { matchId, seatNo: 0, profileId: p1.profile.id, amount: stakeAmount },
        });
        const r2 = store.applyEconomyAction({
          sessionToken: p2.sessionToken,
          playerId: p2.profile.id,
          action: "RESERVE_BET",
          amount: stakeAmount,
          txId: `stake:${matchId}:1`,
          stakeSeat: { matchId, seatNo: 1, profileId: p2.profile.id, amount: stakeAmount },
        });
        expect(r1.ok && r2.ok).toBe(true);

        // Первый игрок удаляет свой профиль до завершения матча
        const del = store.deleteAccount({
          sessionToken: p1.sessionToken,
          playerId: p1.profile.id,
        });
        expect(del.ok).toBe(true);

        // Аннулирование матча должно вернуть ставку второму игроку без TypeError
        expect(() =>
          store.recordFinalizedServerMatch({
            matchId,
            mode: "MANIAC_VS_OPERATIVE",
            finishedAt: new Date().toISOString(),
            durationSeconds: 30,
            reason: "DRAW_DISCONNECT",
            winnerRole: null,
            seats: [
              { seatNo: 0, role: "KILLER", profileId: p1.profile.id, outcome: "annulled" },
              { seatNo: 1, role: "DETECTIVE", profileId: p2.profile.id, outcome: "annulled" },
            ],
          })
        ).not.toThrow();

        const p2After = store.getProfile({
          sessionToken: p2.sessionToken,
          playerId: p2.profile.id,
        });
        expect(p2After.ok).toBe(true);
        expect(p2After.profile.cash).toBe(p2CashBefore);
      } finally {
        store.close();
      }
    });
  });

  describe("H1, H2, H3, H4: GameRoomServer protocol & validation fixes", () => {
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
      roomId = `r50a-${Math.random().toString(36).slice(2, 9)}`;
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

    it("NET-01: private match disappears from PIN and both Morse indexes", () => {
      const host = createMockConn("host"), guest = createMockConn("guest");
      connections.push(host, guest);
      connect(host, { clientId: "host", isHost: "true", isPrivate: "true" });
      const morse = roomToMorseRegistry.get(roomId)!;
      expect(resolveRoomsByMorse(morse)[0]?.isPrivate).toBe(true);
      connect(guest, { clientId: "guest", morse });
      for (const conn of connections) server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), conn);
      server.broadcastStatus();
      expect(server.state.status).toBe("PLAYING");
      expect(roomToMorseRegistry.has(roomId)).toBe(false);
      expect(morseToRoomRegistry.has(morse)).toBe(false);
      expect(morseToRoomsRegistry.has(morse)).toBe(false);
      roomToMorseRegistry.set(roomId, morse);
      morseToRoomRegistry.set(morse, roomId);
      expect(resolveRoomByPin(roomId)).toBeNull();
      expect(resolveRoomsByMorse(morse)).toEqual([]);
    });

    it("NET-03/04: host heartbeat keeps the three-agent listing and mode capacity", () => {
      const mode = "SECRET_SERVICE";
      for (const clientId of ["host", "second", "third"]) {
        const conn = createMockConn(clientId);
        connections.push(conn);
        connect(conn, { clientId, mode, isHost: String(clientId === "host") });
        expect(publicRoomsRegistry.get(roomId)).toMatchObject({
          playersCount: connections.length, maxPlayers: server.getMaxPlayersForMode(mode),
        });
      }
      publicRoomsRegistry.get(roomId)!.updatedAt = Date.now() - 10_000;
      server.onMessage(JSON.stringify({ type: "PING" }), connections[0]);
      expect(pruneStaleRooms(Date.now(), 5000)).toBe(0);
    });

    it("H1: sends ACTION_REJECTED (ACTION_NOT_APPLIED) for non-spatial actions ignored by gameReducer", () => {
      const hostConn = createMockConn("c_host");
      const guestConn = createMockConn("c_guest");
      connections.push(hostConn, guestConn);
      connect(hostConn, { clientId: "host", isHost: "true", mode: "MANIAC_VS_OPERATIVE" });
      connect(guestConn, { clientId: "guest", isHost: "false" });
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), hostConn);
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), guestConn);

      // Делаем активным KILLER и обнуляем evidenceDeck, чтобы ESCAPE_MANIAC вернул тот же state
      const killerConn = server.state.players["host"].role === "KILLER" ? hostConn : guestConn;
      server.state.gameState!.currentTurn = "KILLER";
      server.state.gameState!.evidenceDeck = [];
      killerConn.sent.length = 0;

      server.onMessage(JSON.stringify({ type: "ESCAPE_MANIAC" }), killerConn);

      expect(killerConn.sent).toContainEqual(
        expect.objectContaining({ type: "ACTION_REJECTED", reason: "ACTION_NOT_APPLIED" })
      );
      expect(killerConn.sent).toContainEqual(
        expect.objectContaining({ type: "SYNC_ERROR", reason: "ACTION_NOT_APPLIED", actionType: "ESCAPE_MANIAC" })
      );
    });

    it("H2: resets pausedByTv on TV_EXIT_TO_LOBBY and START_MATCH, and clears turnTimer when last player leaves", () => {
      const tvConn = createMockConn("conn_tv");
      const p1Conn = createMockConn("conn_p1");
      const p2Conn = createMockConn("conn_p2");
      connections.push(tvConn, p1Conn, p2Conn);

      connect(tvConn, { clientId: "tv", clientType: "TV_DISPLAY", mode: "MANIAC_VS_OPERATIVE" });
      connect(p1Conn, { clientId: "p1", clientType: "CONTROLLER" });
      connect(p2Conn, { clientId: "p2", clientType: "CONTROLLER" });
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), p1Conn);
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), p2Conn);
      server.onMessage(JSON.stringify({ type: "START_MATCH" }), tvConn);

      // ТВ ставит на паузу
      server.onMessage(JSON.stringify({ type: "TV_TOGGLE_PAUSE" }), tvConn);
      expect(server.pausedByTv).toBe(true);

      // ТВ выходит в лобби -> pausedByTv должен сброситься
      server.onMessage(JSON.stringify({ type: "TV_EXIT_TO_LOBBY" }), tvConn);
      expect(server.pausedByTv).toBe(false);

      // Искусственно имитируем залипший pausedByTv перед START_MATCH
      server.pausedByTv = true;
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), p1Conn);
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), p2Conn);
      server.onMessage(JSON.stringify({ type: "START_MATCH" }), tvConn);
      expect(server.pausedByTv).toBe(false);

      // Ход активного игрока не отклоняется с GAME_PAUSED
      const activeConn = server.ownsTurn("p1") ? p1Conn : p2Conn;
      activeConn.sent.length = 0;
      server.onMessage(
        JSON.stringify({ type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: 0, direction: "FORWARD" } }),
        activeConn
      );
      expect(activeConn.sent.some((m) => m.type === "ACTION_REJECTED" && m.reason === "GAME_PAUSED")).toBe(false);

      // Если последний игрок выходит явно -> turnTimer очищается
      server.onMessage(JSON.stringify({ type: "PLAYER_LEFT_EXPLICIT" }), p1Conn);
      server.onMessage(JSON.stringify({ type: "PLAYER_LEFT_EXPLICIT" }), p2Conn);
      expect(server.turnTimerState.timer).toBeNull();
    });

    it("H3: allows ACCUSE / ARREST in LINE_UP without spatial radius rejection", () => {
      const hostConn = createMockConn("c_host");
      const guestConn = createMockConn("c_guest");
      connections.push(hostConn, guestConn);
      connect(hostConn, { clientId: "host", isHost: "true", mode: "LINE_UP" });
      connect(guestConn, { clientId: "guest", isHost: "false" });
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), hostConn);
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), guestConn);

      const game = server.state.gameState!;
      const activeClientId = server.ownsTurn("host") ? "host" : "guest";
      const activeConn = activeClientId === "host" ? hostConn : guestConn;
      const targetChar = game.board.flat().find((c) => c.isAlive && c.id !== game.detectiveSecretId && c.id !== game.killerSecretId)!;

      activeConn.sent.length = 0;
      server.onMessage(
        JSON.stringify({ type: "ACCUSE", payload: { targetId: targetChar.id } }),
        activeConn
      );

      expect(activeConn.sent.some((m) => m.type === "ACTION_REJECTED" && m.reason === "TARGET_NOT_IN_RADIUS")).toBe(false);
      expect(server.state.gameState!.duelAccusations?.length).toBe(1);
    });

    it("H4: enforces turn ownership when TV has 1 player and isPassAndPlay is false", () => {
      const tvConn = createMockConn("conn_tv");
      const p1Conn = createMockConn("conn_p1");
      const p2Conn = createMockConn("conn_p2");
      connections.push(tvConn, p1Conn, p2Conn);

      connect(tvConn, { clientId: "tv", clientType: "TV_DISPLAY", mode: "MANIAC_VS_OPERATIVE" });
      connect(p1Conn, { clientId: "p1", clientType: "CONTROLLER" });
      connect(p2Conn, { clientId: "p2", clientType: "CONTROLLER" });
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), p1Conn);
      server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), p2Conn);
      server.onMessage(JSON.stringify({ type: "START_MATCH" }), tvConn);

      // Удаляем одного игрока напрямую, оставляя isPassAndPlay = false
      const inactiveId = server.ownsTurn("p1") ? "p2" : "p1";
      const activeId = inactiveId === "p1" ? "p2" : "p1";
      delete server.state.players[activeId];
      expect(server.state.isPassAndPlay).toBe(false);

      const inactiveConn = inactiveId === "p1" ? p1Conn : p2Conn;
      inactiveConn.sent.length = 0;
      server.onMessage(
        JSON.stringify({ type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: 0, direction: "FORWARD" } }),
        inactiveConn
      );

      expect(inactiveConn.sent).toContainEqual(
        expect.objectContaining({ type: "ACTION_REJECTED", reason: "NOT_YOUR_TURN" })
      );
    });
  });
});
