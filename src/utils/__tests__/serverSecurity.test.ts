import { describe, it, expect, vi, beforeEach } from "vitest";
import GameRoomServer, { maskStateForPlayer, safeJsonParse } from "../../server/index";
import { maskStateForTv } from "../../server/stateMasking";
import { createInitialState } from "../gameLogic";
import { SlidingWindowRateLimiter } from "../../server/rateLimit";
import {
  morseToRoomRegistry,
  morseToRoomsRegistry,
  pruneStaleRooms,
  publicRoomsRegistry,
  roomToMorseRegistry,
  unregisterRoom,
} from "../../server/lobby";

function createMockConn(id: string) {
  const sent: string[] = [];
  return {
    id,
    send: vi.fn((data: string) => sent.push(data)),
    close: vi.fn(),
    sent,
  };
}

describe("GameRoomServer Security (SEC-01 & SEC-02)", () => {
  let server: GameRoomServer;
  let mockRoom: any;
  let connections: any[];

  beforeEach(() => {
    connections = [];
    mockRoom = {
      id: "parties/main/security-test-room",
      getConnections: () => connections,
    };
    server = new GameRoomServer(mockRoom);
  });

  describe("SEC-01: Session Hijacking Prevention via AuthToken", () => {
    it("issues a unique authToken to newly connected host and guest", () => {
      const hostConn = createMockConn("conn_host_1");
      connections.push(hostConn);

      const hostReq = new Request("http://localhost:1999/party/security-test-room?clientId=c_host&isHost=true&nickname=Host");
      server.onConnect(hostConn, { request: hostReq });

      const authMsg = hostConn.sent
        .map((s) => JSON.parse(s))
        .find((m) => m.type === "AUTH_TOKEN");

      expect(authMsg).toBeDefined();
      expect(typeof authMsg.authToken).toBe("string");
      expect(authMsg.authToken.length).toBeGreaterThan(10);
      expect(authMsg.clientId).toBe("c_host");

      // Check host stored token
      const hostToken = server.state.players["c_host"].authToken;
      expect(hostToken).toBe(authMsg.authToken);

      // Now connect guest
      const guestConn = createMockConn("conn_guest_1");
      connections.push(guestConn);
      const guestReq = new Request("http://localhost:1999/party/security-test-room?clientId=c_guest&isHost=false&nickname=Guest");
      server.onConnect(guestConn, { request: guestReq });

      const guestAuthMsg = guestConn.sent
        .map((s) => JSON.parse(s))
        .find((m) => m.type === "AUTH_TOKEN");

      expect(guestAuthMsg).toBeDefined();
      expect(guestAuthMsg.authToken).not.toBe(authMsg?.authToken);
    });

    it("sends each socket only its own role and public player fields", () => {
      const hostConn = createMockConn("conn_h");
      const guestConn = createMockConn("conn_g");
      const observer = createMockConn("observer");
      connections.push(hostConn, guestConn, observer);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=c_host&isHost=true"),
      });
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=c_guest"),
      });
      server.broadcastStatus();

      for (const [conn, owner] of [[hostConn, "c_host"], [guestConn, "c_guest"], [observer, undefined]] as const) {
        const status = conn.sent.map((s) => JSON.parse(s)).filter((packet) => packet.type === "ROOM_STATUS").at(-1);
        expect(Object.keys(status.players)).toEqual(["c_host", "c_guest"]);
        for (const id of Object.keys(status.players)) {
          expect(status.players[id].role).toBe(id === owner ? server.state.players[id].role : undefined);
          for (const field of ["connectionId", "sessionEpoch", "authToken", "previousAuthToken", "previousAuthTokenExpiresAt"]) {
            expect(status.players[id]).not.toHaveProperty(field);
          }
        }
      }
    });

    it("rejects unauthorized reconnection attempt with mismatched or missing authToken", () => {
      const hostConn = createMockConn("conn_h_legit");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=victim_id&isHost=true"),
      });

      // Attacker tries to hijack victim_id without token
      const attackerConn = createMockConn("conn_attacker");
      connections.push(attackerConn);
      server.onConnect(attackerConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=victim_id&isHost=false"),
      });

      expect(attackerConn.close).toHaveBeenCalled();
      const errorMsg = attackerConn.sent
        .map((s) => JSON.parse(s))
        .find((m) => m.type === "ERROR");
      expect(errorMsg?.message).toBe("UNAUTHORIZED_SESSION");

      // Verify server connectionId for victim was NOT overridden
      expect(server.state.players["victim_id"].connectionId).toBe("conn_h_legit");
    });

    it("allows valid reconnection when authToken matches", () => {
      const hostConn = createMockConn("conn_h_orig");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=player_1&isHost=true"),
      });

      const token = server.state.players["player_1"].authToken;
      expect(token).toBeDefined();

      // Legitimate client reconnects with valid authToken
      const resumeConn = createMockConn("conn_h_resumed");
      connections.push(resumeConn);
      server.onConnect(resumeConn, {
        request: new Request(`http://localhost:1999/party/security-test-room?clientId=player_1&authToken=${token}`),
      });

      expect(resumeConn.close).not.toHaveBeenCalled();
      expect(server.state.players["player_1"].connectionId).toBe("conn_h_resumed");
    });
  });

  describe("SEC-02: START_MATCH Privilege Enforcement", () => {
    it("rejects START_MATCH when issued by a non-host guest player", () => {
      const hostConn = createMockConn("conn_host");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=host_id&isHost=true"),
      });

      const guestConn = createMockConn("conn_guest");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=guest_id&isHost=false"),
      });

      expect(server.state.status).toBe("READY_TO_START");

      // Guest sends START_MATCH
      server.onMessage(
        JSON.stringify({
          type: "START_MATCH",
          payload: { mode: "MANIAC_VS_OPERATIVE" },
        }),
        guestConn
      );

      // Must remain in READY_TO_START because guest is not authorized
      expect(server.state.status).toBe("READY_TO_START");
      expect(server.state.gameState).toBeDefined();
      // Status didn't change to PLAYING
      expect(server.state.status).not.toBe("PLAYING");
    });

    it("accepts START_MATCH when issued by host or TV display", () => {
      const hostConn = createMockConn("conn_host");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=host_id&isHost=true"),
      });

      const guestConn = createMockConn("conn_guest");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=guest_id&isHost=false"),
      });

      server.state.readyClients = new Set(Object.keys(server.state.players));
      server.onMessage(
        JSON.stringify({
          type: "START_MATCH",
          payload: { mode: "MANIAC_VS_OPERATIVE" },
        }),
        hostConn
      );

      expect(server.state.status).toBe("PLAYING");
    });
  });

  describe("SEC-03: victimList Masking & Queue Length Preservation", () => {
    it("masks future victim IDs as 'UNKNOWN' while preserving total queue length and first target", () => {
      const hostConn = createMockConn("conn_host");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=host_id&isHost=true&mode=MANIAC_VS_OPERATIVE"),
      });

      const guestConn = createMockConn("conn_guest");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=guest_id&isHost=false&mode=MANIAC_VS_OPERATIVE"),
      });

      // The server created initial gameState with 4 victims in victimList
      const serverVictims = server.state.gameState!.victimList;
      expect(serverVictims.length).toBe(4);

      // Inspect masked state sent to guest
      const guestSyncCalls = guestConn.sent
        .map((s) => JSON.parse(s))
        .filter((m) => m.type === "SYNC_STATE");
      const lastGuestState = guestSyncCalls[guestSyncCalls.length - 1].state;

      // Queue length must match the real 4 victims count
      expect(lastGuestState.victimList.length).toBe(4);
      // The current target is exposed
      expect(lastGuestState.victimList[0]).toBe(serverVictims[0]);
      // Future targets are masked as UNKNOWN
      expect(lastGuestState.victimList[1]).toBe("UNKNOWN");
      expect(lastGuestState.victimList[2]).toBe("UNKNOWN");
      expect(lastGuestState.victimList[3]).toBe("UNKNOWN");
    });
  });

  describe("SEC-04: CONFIRM_RESTART Privilege Enforcement (DEBT-03)", () => {
    it("rejects CONFIRM_RESTART when issued by a non-host guest player without host authorization", () => {
      const hostConn = createMockConn("conn_host");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=host_id&isHost=true"),
      });

      const guestConn = createMockConn("conn_guest");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=guest_id&isHost=false"),
      });

      server.state.status = "FINISHED";

      // Guest sends CONFIRM_RESTART without host's consent
      server.onMessage(
        JSON.stringify({ type: "CONFIRM_RESTART" }),
        guestConn
      );

      // Must remain FINISHED and reject the action with NOT_HOST
      expect(server.state.status).toBe("FINISHED");
      const rejected = guestConn.sent
        .map((s) => JSON.parse(s))
        .find((m) => m.type === "ACTION_REJECTED");
      expect(rejected).toBeDefined();
      expect(rejected.reason).toBe("NOT_HOST");
    });

    it("rejects CONFIRM_RESTART from host without a pending request", () => {
      const hostConn = createMockConn("conn_host");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=host_id&isHost=true"),
      });

      const guestConn = createMockConn("conn_guest");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=guest_id&isHost=false"),
      });

      server.state.status = "FINISHED";

      server.onMessage(JSON.stringify({ type: "CONFIRM_RESTART" }), hostConn);
      expect(server.state.status).toBe("FINISHED");
    });
  });

  describe("SEC-05: TV Party Session Constraints & Controller Limits (TASK-NET-001)", () => {
    it("allows only 1 TV_DISPLAY per room and rejects subsequent TV connections with MAX_TV_REACHED", () => {
      const tv1Conn = createMockConn("conn_tv_1");
      connections.push(tv1Conn);
      server.onConnect(tv1Conn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=tv_1&clientType=TV_DISPLAY"),
      });

      expect(server.state.tvDisplays["tv_1"]).toBeDefined();
      expect(Object.keys(server.state.tvDisplays).length).toBe(1);
      // TV must not occupy player slots
      expect(Object.keys(server.state.players).length).toBe(0);

      // Attempt to connect a second TV
      const tv2Conn = createMockConn("conn_tv_2");
      connections.push(tv2Conn);
      server.onConnect(tv2Conn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=tv_2&clientType=TV_DISPLAY"),
      });

      expect(tv2Conn.close).toHaveBeenCalled();
      const err = tv2Conn.sent.map((s) => JSON.parse(s)).find((m) => m.type === "ERROR");
      expect(err?.message).toBe("MAX_TV_REACHED");
      expect(Object.keys(server.state.tvDisplays).length).toBe(1);
    });

    it("SECRET_SERVICE принимает девятого, отклоняет десятого с ROOM_FULL и освобождает место после выхода", () => {
      const join = (i: number) => {
        const conn = createMockConn("socket-" + i);
        connections.push(conn);
        const query = new URLSearchParams({
          clientId: "agent" + i, clientType: "CONTROLLER", isHost: String(i === 1), mode: "SECRET_SERVICE",
        });
        server.onConnect(conn, { request: new Request("http://localhost/party/security-test-room?" + query) });
        return conn;
      };
      try {
        const agents = Array.from({ length: 9 }, (_, i) => join(i + 1));
        expect(server.state.players.agent9.connectionId).toBe(agents[8].id);
        const full = Object.keys(server.state.players);
        expect(full).toHaveLength(9);
        const rejected = join(10);
        expect(rejected.sent.map(raw => JSON.parse(raw))).toContainEqual(
          expect.objectContaining({ type: "ERROR", message: "ROOM_FULL" }),
        );
        expect(rejected.close).toHaveBeenCalled();
        expect(Object.keys(server.state.players)).toEqual(full);
        server.onMessage(JSON.stringify({ type: "PLAYER_LEFT_EXPLICIT" }), agents[4]);
        expect(server.state.players.agent5).toBeUndefined();
        const replacement = join(11);
        expect(server.state.players.agent11.connectionId).toBe(replacement.id);
        expect(Object.keys(server.state.players)).toHaveLength(9);
      } finally {
        server.close();
      }
    });

    it("enforces controller limit based on game mode and rejects excess players with ROOM_FULL", () => {
      // Connect 2 controllers in MANIAC_VS_OPERATIVE (max 2 players)
      const p1Conn = createMockConn("conn_p1");
      connections.push(p1Conn);
      server.onConnect(p1Conn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=c_p1&clientType=CONTROLLER&isHost=true&mode=MANIAC_VS_OPERATIVE"),
      });

      const p2Conn = createMockConn("conn_p2");
      connections.push(p2Conn);
      server.onConnect(p2Conn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=c_p2&clientType=CONTROLLER&isHost=false"),
      });

      expect(Object.keys(server.state.players).length).toBe(2);

      // Attempt to connect a 3rd controller
      const p3Conn = createMockConn("conn_p3");
      connections.push(p3Conn);
      server.onConnect(p3Conn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=c_p3&clientType=CONTROLLER&isHost=false"),
      });

      expect(p3Conn.close).toHaveBeenCalled();
      const err = p3Conn.sent.map((s) => JSON.parse(s)).find((m) => m.type === "ERROR");
      expect(err?.message).toBe("ROOM_FULL");
      expect(Object.keys(server.state.players).length).toBe(2);
    });

    it("successfully rebinds session when client reconnects with new clientId but valid authToken", () => {
      const p1Conn = createMockConn("conn_p1");
      connections.push(p1Conn);
      server.onConnect(p1Conn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=initial_client_id&clientType=CONTROLLER&isHost=true"),
      });

      const tokenMsg = p1Conn.sent.map((s) => JSON.parse(s)).find((m) => m.type === "AUTH_TOKEN");
      const validToken = tokenMsg.authToken;
      expect(validToken).toBeDefined();

      // Mobile browser reloaded, new socket ID and new clientId, but with saved authToken
      const p1NewConn = createMockConn("conn_p1_reloaded");
      connections.push(p1NewConn);
      server.onConnect(p1NewConn, {
        request: new Request(`http://localhost:1999/party/security-test-room?clientId=brand_new_client_id&clientType=CONTROLLER&isHost=false&authToken=${validToken}`),
      });

      // Session must be rebound to the new clientId
      expect(server.state.players["brand_new_client_id"]).toBeDefined();
      expect(server.state.players["initial_client_id"]).toBeUndefined();
      // Кластер 3: при успешном (re)bind сервер ротирует authToken и выдаёт новый.
      const rotatedToken = p1NewConn.sent
        .map((s) => JSON.parse(s))
        .find((m) => m.type === "AUTH_TOKEN")?.authToken;
      expect(rotatedToken).toBeDefined();
      expect(rotatedToken).not.toBe(validToken);
      expect(server.state.players["brand_new_client_id"].authToken).toBe(rotatedToken);
      // Прежний токен сохраняется как предыдущий для окна совместимости.
      expect(server.state.players["brand_new_client_id"].previousAuthToken).toBe(validToken);
      expect(server.state.players["brand_new_client_id"].connectionId).toBe("conn_p1_reloaded");
      server.broadcastStatus();
      const latestStatus = (conn: typeof p1Conn) => conn.sent.map((s) => JSON.parse(s))
        .filter((packet) => packet.type === "ROOM_STATUS").at(-1);
      expect(latestStatus(p1NewConn).players.brand_new_client_id.role)
        .toBe(server.state.players.brand_new_client_id.role);
      expect(latestStatus(p1NewConn).players).not.toHaveProperty("initial_client_id");
      expect(latestStatus(p1Conn).players.brand_new_client_id).not.toHaveProperty("role");
    });
  });

  describe("SEC-06: RECONNECT_SLOT Invariant & Room Isolation", () => {
    it("does NOT hand over a disconnected player slot in TV rooms during PLAYING without a valid authToken", () => {
      // 1. Подключаем TV_DISPLAY
      const tvConn = createMockConn("conn_tv");
      connections.push(tvConn);
      server.onConnect(tvConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=tv_display&clientType=TV_DISPLAY"),
      });
      expect(Object.keys(server.state.tvDisplays).length).toBe(1);

      // 2. Подключаем Хост-контроллер (player_1, KILLER)
      const hostConn = createMockConn("conn_host");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=p_host&isHost=true&clientType=CONTROLLER"),
      });

      // 3. Подключаем Гость-контроллер (player_2, DETECTIVE)
      const guestConn = createMockConn("conn_guest");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=p_guest&isHost=false&clientType=CONTROLLER"),
      });

      const guestToken = guestConn.sent
        .map((s: string) => JSON.parse(s))
        .find((m: any) => m.type === "AUTH_TOKEN")?.authToken;
      expect(guestToken).toBeTruthy();

      // 4. Переводим комнату в статус PLAYING
      server.state.status = "PLAYING";
      const originalDetectiveRole = server.state.players["p_guest"].role;

      // 5. Гость отключается
      server.onClose(guestConn);
      expect(server.state.players["p_guest"].isDisconnected).toBe(true);

      // 6. P0-2: новый клиент без authToken пытается перехватить слот по QR-коду ТВ
      const attackerConn = createMockConn("conn_new_device");
      connections.push(attackerConn);
      server.onConnect(attackerConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=p_new_device&clientType=CONTROLLER"),
      });

      // Слот не перехвачен, токен не выдан, комната жива.
      expect(attackerConn.close).toHaveBeenCalled();
      const attackerError = attackerConn.sent
        .map((s: string) => JSON.parse(s))
        .find((m: any) => m.type === "ERROR");
      expect(attackerError?.message).toBe("ROOM_IN_PROGRESS");
      expect(server.state.players["p_new_device"]).toBeUndefined();
      expect(server.state.players["p_guest"]).toBeDefined();
      expect(server.state.players["p_guest"].role).toBe(originalDetectiveRole);
      expect(server.state.players["p_guest"].authToken).toBe(guestToken);

      const sessionRestoredToAttacker = attackerConn.sent
        .map((s: string) => JSON.parse(s))
        .find((m: any) => m.type === "SESSION_RESTORED");
      expect(sessionRestoredToAttacker).toBeUndefined();

      // 7. Легитимное восстановление возможно только с валидным authToken.
      const legitimateConn = createMockConn("conn_legit");
      connections.push(legitimateConn);
      server.onConnect(legitimateConn, {
        request: new Request(
          `http://localhost:1999/party/security-test-room?clientId=p_guest_restored&clientType=CONTROLLER&authToken=${guestToken}`
        ),
      });

      expect(legitimateConn.close).not.toHaveBeenCalled();
      expect(server.state.players["p_guest_restored"]).toBeDefined();
      expect(server.state.players["p_guest_restored"].role).toBe(originalDetectiveRole);
      const restored = legitimateConn.sent
        .map((s: string) => JSON.parse(s))
        .find((m: any) => m.type === "SESSION_RESTORED");
      expect(restored).toBeDefined();
      expect(restored.role).toBe(originalDetectiveRole);
    });

    it("strictly rejects RECONNECT_SLOT hijacking in standard online rooms (without TV)", () => {
      // 1. Комната без ТВ (hasTvDisplay: false)
      const hostConn = createMockConn("conn_pvp_host");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=pvp_host&isHost=true"),
      });

      const guestConn = createMockConn("conn_pvp_guest");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=pvp_guest&isHost=false"),
      });

      server.state.status = "PLAYING";
      expect(Object.keys(server.state.tvDisplays).length).toBe(0);

      // 2. Гость отключается, удерживая слот на grace-период
      server.onClose(guestConn);
      expect(server.state.players["pvp_guest"].isDisconnected).toBe(true);

      // 3. Злоумышленник пытается перехватить слот чужого отключенного игрока без токена
      const attackerConn = createMockConn("conn_attacker");
      connections.push(attackerConn);
      server.onConnect(attackerConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=attacker_new_id&isHost=false"),
      });

      // Проверки защиты от перехвата:
      expect(attackerConn.close).toHaveBeenCalled();
      const errorMsg = attackerConn.sent
        .map((s: string) => JSON.parse(s))
        .find((m: any) => m.type === "ERROR");
      expect(errorMsg?.message).toBe("ROOM_IN_PROGRESS");

      // Слот законного игрока не тронут
      expect(server.state.players["pvp_guest"]).toBeDefined();
      expect(server.state.players["pvp_guest"].connectionId).toBe("conn_pvp_guest");
      expect(server.state.players["attacker_new_id"]).toBeUndefined();
    });

    it("masks all spies[i].secretId in SECRET_SERVICE for observer or unauthorized connection (playerIndex === -1 && isHost !== true)", () => {
      const state: any = {
        mode: "SECRET_SERVICE",
        winner: null,
        board: [],
        spies: [
          { id: "spy_0", name: "Agent 0", secretId: "char_secret_0" },
          { id: "spy_1", name: "Agent 1", secretId: "char_secret_1" },
          { id: "spy_2", name: "Agent 2", secretId: "char_secret_2" },
        ],
      };

      const maskedObserver = maskStateForPlayer(state, "SPECTATOR", false, false, -1);
      expect(maskedObserver.spies?.map((s: any) => s.secretId)).toEqual([null, null, null]);

      const maskedNoIndex = maskStateForPlayer(state, undefined, undefined, false, undefined);
      expect(maskedNoIndex.spies?.map((s: any) => s.secretId)).toEqual([null, null, null]);

      const maskedPlayer1 = maskStateForPlayer(state, "DETECTIVE", false, false, 1);
      expect(maskedPlayer1.spies?.map((s: any) => s.secretId)).toEqual([null, "char_secret_1", null]);
    });
  });

  describe("SEC-06: Round 18 Hardening (isPassAndPlay, previews, rateLimit, lobby TTL)", () => {
    it("запрещает isPassAndPlay: true в обычной онлайн-комнате (без ТВ)", () => {
      const hostConn = createMockConn("conn_host_pnp");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=host_pnp&isHost=true"),
      });

      const guestConn = createMockConn("conn_guest_pnp");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=guest_pnp&isHost=false"),
      });

      server.onMessage(
        JSON.stringify({ type: "START_MATCH", payload: { isPassAndPlay: true } }),
        hostConn
      );

      expect(server.state.isPassAndPlay).toBe(false);
      expect(server.state.status).not.toBe("PLAYING");
      const rejected = hostConn.sent
        .map((s) => JSON.parse(s))
        .find((m) => m.type === "ACTION_REJECTED");
      expect(rejected?.reason).toBe("PASS_AND_PLAY_FORBIDDEN");
    });

    it("проверяет адресата CLEAR_DISGUISE_NOTIFICATION и валидирует LINE_PREVIEW/PREVIEW_SHIFT", () => {
      const hostConn = createMockConn("conn_host_val");
      connections.push(hostConn);
      server.onConnect(hostConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=host_val&isHost=true"),
      });
      const guestConn = createMockConn("conn_guest_val");
      connections.push(guestConn);
      server.onConnect(guestConn, {
        request: new Request("http://localhost:1999/party/security-test-room?clientId=guest_val&isHost=false"),
      });

      server.state.status = "PLAYING";
      const currentTurn = server.state.gameState!.currentTurn;
      const wrongConn = server.state.players["host_val"].role === currentTurn ? guestConn : hostConn;
      const activeConn = wrongConn === guestConn ? hostConn : guestConn;

      // Уведомление адресовано только игроку, даже если его ход уже закончился.
      const recipient = wrongConn === hostConn ? "host_val" : "guest_val";
      server.state.gameState!.disguisedNotification = {
        roleName: "Агент", newSecretId: "secret", targetRole: server.state.players[recipient].role,
      };
      server.onMessage(JSON.stringify({ type: "CLEAR_DISGUISE_NOTIFICATION" }), activeConn);
      expect(server.state.gameState!.disguisedNotification).toBeTruthy();
      server.onMessage(JSON.stringify({ type: "CLEAR_DISGUISE_NOTIFICATION" }), wrongConn);
      expect(server.state.gameState!.disguisedNotification).toBeNull();

      // Повторный сброс без уведомления отклоняется.
      wrongConn.sent.length = 0;
      server.onMessage(JSON.stringify({ type: "CLEAR_DISGUISE_NOTIFICATION" }), wrongConn);
      const rejectDisguise = wrongConn.sent
        .map((s) => JSON.parse(s))
        .find((m) => m.type === "ACTION_REJECTED");
      expect(rejectDisguise?.reason).toBe("NOT_YOUR_TURN");

      // Некорректный PREVIEW_SHIFT отклоняется
      activeConn.sent.length = 0;
      server.onMessage(
        JSON.stringify({ type: "PREVIEW_SHIFT", payload: { type: "DIAG", index: 99 } }),
        activeConn
      );
      const rejectPreview = activeConn.sent
        .map((s) => JSON.parse(s))
        .find((m) => m.type === "ACTION_REJECTED");
      expect(rejectPreview?.reason).toBe("INVALID_PREVIEW_PAYLOAD");
    });

    it("SlidingWindowRateLimiter очищает просроченные записи и соблюдает жёсткий предел maxBuckets", () => {
      const limiter = new SlidingWindowRateLimiter(2, 1000, 3);
      expect(limiter.allow("ip1", 100)).toBe(true);
      expect(limiter.allow("ip2", 200)).toBe(true);
      expect(limiter.allow("ip3", 300)).toBe(true);
      expect(limiter.size).toBe(3);

      // Превышение maxBuckets вытесняет старейший ключ (ip1)
      expect(limiter.allow("ip4", 400)).toBe(true);
      expect(limiter.size).toBe(3);

      // После истечения окна старые ключи очищаются через prune
      expect(limiter.allow("ip5", 2000)).toBe(true);
      expect(limiter.size).toBe(1);
    });

    it("pruneStaleRooms удаляет устаревшие комнаты и их коды Морзе из глобального реестра", () => {
      const staleCode = "stale_room_test_r18";
      const freshCode = "fresh_room_test_r18";
      const now = Date.now();
      try {
        publicRoomsRegistry.set(staleCode, {
          roomCode: staleCode,
          morseCode: ".......",
          mode: "MANIAC_VS_OPERATIVE",
          hostName: "Stale",
          status: "WAITING",
          playersCount: 1,
          maxPlayers: 2,
          updatedAt: now - 10_000,
        });
        morseToRoomRegistry.set(".......", staleCode);
        morseToRoomsRegistry.set(".......", new Set([staleCode]));
        roomToMorseRegistry.set(staleCode, ".......");

        publicRoomsRegistry.set(freshCode, {
          roomCode: freshCode,
          morseCode: "-------",
          mode: "MANIAC_VS_OPERATIVE",
          hostName: "Fresh",
          status: "WAITING",
          playersCount: 1,
          maxPlayers: 2,
          updatedAt: now,
        });

        const removed = pruneStaleRooms(now, 5_000);
        expect(removed).toBeGreaterThanOrEqual(1);
        expect(publicRoomsRegistry.has(staleCode)).toBe(false);
        expect(morseToRoomRegistry.has(".......")).toBe(false);
        expect(publicRoomsRegistry.has(freshCode)).toBe(true);
      } finally {
        unregisterRoom(staleCode);
        unregisterRoom(freshCode);
      }
    });

    it("safeJsonParse отбрасывает __proto__, constructor и prototype, сохраняя обычные поля", () => {
      const parsed = safeJsonParse(
        '{"type":"PING","__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"prototype":{"y":2},"ok":42}}'
      );
      expect(parsed.type).toBe("PING");
      expect(parsed.nested.ok).toBe(42);
      expect(Object.prototype.hasOwnProperty.call(parsed, "__proto__")).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(parsed.nested, "constructor")).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(parsed.nested, "prototype")).toBe(false);
      expect(({} as any).polluted).toBeUndefined();
    });

    it("maskStateForPlayer и maskStateForTv передают canCallPatrol и canEscapeManiac при скрытой колоде", () => {
      const stateWith2 = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
      stateWith2.evidenceDeck = ["c1", "c2"];
      const maskedPlayer2 = maskStateForPlayer(stateWith2, "KILLER");
      const maskedTv2 = maskStateForTv(stateWith2, false);
      expect(maskedPlayer2.evidenceDeck).toEqual([]);
      expect(maskedPlayer2.canCallPatrol).toBe(true);
      expect(maskedPlayer2.canEscapeManiac).toBe(true);
      expect(maskedTv2.evidenceDeck).toEqual([]);
      expect(maskedTv2.canCallPatrol).toBe(true);
      expect(maskedTv2.canEscapeManiac).toBe(true);

      const stateWith1 = createInitialState("THIEF_HUNT", "ONLINE", "DETECTIVE");
      stateWith1.evidenceDeck = ["c1"];
      const maskedPlayer1 = maskStateForPlayer(stateWith1, "DETECTIVE");
      expect(maskedPlayer1.evidenceDeck).toEqual([]);
      expect(maskedPlayer1.canCallPatrol).toBe(true);
      expect(maskedPlayer1.canEscapeManiac).toBe(false);
    });
  });
});
