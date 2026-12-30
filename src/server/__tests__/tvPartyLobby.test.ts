import { spyGoal } from "../../constants/gameRules";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guestRegistry } from "../../utils/guestManager";
import GameRoomServer, { DISCONNECT_GRACE_PERIOD_MS } from "../index";
import LobbyServer, { publicRoomsRegistry, roomToMorseRegistry } from "../lobby";

describe("TV Party: запуск и жизнь лобби", () => {
  const roomCode = "tv-party-lobby-test";
  const connections = new Map<string, { id: string; send: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }>();
  let server: GameRoomServer;

  beforeEach(() => {
    vi.useFakeTimers();
    server = new GameRoomServer({ id: roomCode, getConnections: () => connections.values() });
  });

  afterEach(() => {
    server.close();
    connections.clear();
    vi.useRealTimers();
  });

  function connect(id: string, clientType: "TV_DISPLAY" | "CONTROLLER" | "PLAYER", options: Record<string, string> = {}) {
    const conn = { id, send: vi.fn(), close: vi.fn() };
    connections.set(id, conn);
    const query = new URLSearchParams({ clientId: id, clientType, ...options });
    server.onConnect(conn, { request: new Request(`http://localhost/party/${roomCode}?${query}`) });
    if (conn.close.mock.calls.length) connections.delete(id);
    return conn;
  }

  function message(conn: ReturnType<typeof connect>, type: string) {
    return conn.send.mock.calls.map(([packet]) => JSON.parse(packet)).findLast((packet) => packet.type === type);
  }

  function action(conn: ReturnType<typeof connect>, type: string, payload?: object) {
    server.onMessage(JSON.stringify({ type, payload }), conn);
  }

  function disconnect(conn: ReturnType<typeof connect>) {
    connections.delete(conn.id);
    server.onClose(conn);
  }

  it("не выделяет гостевой номер при восстановлении с прежним именем", () => {
    const host = connect("host", "PLAYER", { isHost: "true", nickname: "Bond" });
    const before = guestRegistry.getOccupiedCount();
    const returned = connect("returned", "PLAYER", {
      clientId: host.id, nickname: "Bond", authToken: message(host, "AUTH_TOKEN").authToken,
    });
    expect(message(returned, "AUTH_TOKEN")).toBeTruthy();
    expect(guestRegistry.getOccupiedCount()).toBe(before);
  });

  it.each(["leave", "timeout"])("отзывает оба токена прежнего хоста (%s)", how => {
    const host = connect("host", "PLAYER", { isHost: "true" });
    const old = message(host, "AUTH_TOKEN").hostToken;
    connect("guest", "PLAYER");
    server.state.previousHostToken = "previous";
    server.state.previousHostTokenExpiresAt = Date.now() + 120_000;
    if (how === "leave") action(host, "PLAYER_LEFT_EXPLICIT");
    else {
      disconnect(host);
      vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS);
    }
    expect(server.state.players.guest.isHost).toBe(true);
    for (const hostToken of [old, "previous"]) {
      const stale = connect("stale", "PLAYER", { hostToken });
      expect(message(stale, "ERROR")?.message).toBe("UNAUTHORIZED_SESSION");
    }
    expect(server.state.players.guest.connectionId).toBe("guest");
  });

  it.each([true, false])("освобождает отключённые места ТВ (аннулирование %s)", annul => {
    const tv = connect("tv", "TV_DISPLAY");
    const phones = ["a", "b"].map(id => connect(id, "CONTROLLER"));
    phones.forEach(p => action(p, "PLAYER_READY"));
    action(tv, "START_MATCH");
    phones.forEach(disconnect);
    if (annul) vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS);
    expect(Object.keys(server.state.players)).toHaveLength(annul ? 0 : 2);
    action(tv, "TV_EXIT_TO_LOBBY");
    for (const id of ["c", "d"]) expect(message(connect(id, "CONTROLLER"), "AUTH_TOKEN")).toBeTruthy();
    expect(Object.keys(server.state.players)).toEqual(["c", "d"]);
  });

  it.each([3, 4])("обновляет раздачу после выхода из группы из %i агентов", count => {
    const agents = Array.from({ length: count }, (_, i) =>
      connect("agent" + i, "PLAYER", { isHost: String(i === 0), mode: "SECRET_SERVICE" }));
    action(agents.shift()!, "PLAYER_LEFT_EXPLICIT");
    agents.forEach(p => action(p, "PLAYER_READY"));
    const game = server.state.gameState;
    expect(server.state.status).toBe("PLAYING");
    expect(game.spies).toHaveLength(count - 1);
    expect(game.matchPot).toBe(game.matchBet! * (count - 1));
    expect(message(agents[0], "STATE_UPDATE").state.spies).toHaveLength(count - 1);
  });

  it("отправляет часы LINE_UP при готовности обоих игроков", () => {
    const first = connect("a", "PLAYER", { isHost: "true", mode: "LINE_UP" });
    const second = connect("b", "PLAYER");
    action(first, "PLAYER_READY");
    action(second, "PLAYER_READY");
    for (const p of [first, second]) {
      const update = message(p, "STATE_UPDATE");
      expect(update.status).toBe("PLAYING");
      expect(update.state.duelClock.remainingMs).toBeGreaterThan(0);
    }
  });

  it.each([1, 2, 8])("аннулирует матч после выхода последнего онлайн-агента, офлайн осталось %i", (offline) => {
    const tv = connect("tv", "TV_DISPLAY");
    action(tv, "CHANGE_SETTINGS", { mode: "SECRET_SERVICE" });
    const players = Array.from({ length: Math.max(3, offline + 1) }, (_, i) => connect("agent" + i, "CONTROLLER"));
    players.forEach(player => action(player, "PLAYER_READY"));
    action(tv, "START_MATCH", { mode: "SECRET_SERVICE" });
    if (offline === 1) action(players.pop()!, "PLAYER_LEFT_EXPLICIT");
    players.slice(1).forEach(disconnect);
    vi.advanceTimersByTime(1000);
    action(players[0], "PLAYER_LEFT_EXPLICIT");
    expect(server.disconnectTimers.size).toBe(0);
    if (offline > 1) {
      expect(message(tv, "DUAL_DISCONNECT_PAUSE")).toBeDefined();
      vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS - 1);
      expect(server.state.status).toBe("PLAYING");
      vi.advanceTimersByTime(1);
    }
    expect(message(tv, "MATCH_ANNULLED").reason).toBe("DRAW_DISCONNECT");
    expect(server.state.gameState.winner).toBeNull();
  });

  it.each([3, 4, 9])("сбрасывает состояние ТВ-матча с числом участников %i при реванше", (count) => {
    const tv = connect("tv", "TV_DISPLAY");
    action(tv, "CHANGE_SETTINGS", { mode: "SECRET_SERVICE" });
    const players = Array.from({ length: count }, (_, i) => connect(`player-${i}`, "CONTROLLER"));
    players.forEach((player) => action(player, "PLAYER_READY"));
    action(tv, "START_MATCH", { mode: "SECRET_SERVICE" });
    const initial = server.state.gameState;
    expect(initial.spies).toHaveLength(count);
    expect(initial.spyTargetTrophies).toBe(spyGoal(count));
    initial.spies![0].trophies = initial.spyTargetTrophies!;
    initial.winner = "KILLER";
    initial.activeSpyIndex = count - 1;
    initial.lastShift = { type: "ROW", index: 0, direction: "FORWARD" };
    server.state.status = "FINISHED";

    action(tv, "TV_CONFIRM_RESTART");

    const next = server.state.gameState;
    expect(server.state.status).toBe("PLAYING");
    expect(next).not.toBe(initial);
    action(tv, "TV_CONFIRM_RESTART");
    expect(message(tv, "ACTION_REJECTED").reason).toBe("INVALID_PHASE");
    expect(server.state.gameState).toBe(next);
    expect(next.spies?.map((spy) => spy.trophies)).toEqual(Array(count).fill(0));
    expect(next).toMatchObject({
      winner: null, activeSpyIndex: 0, spyTargetTrophies: spyGoal(count), lastShift: null, matchPot: initial.matchPot,
    });
    expect(next.log[0]).toContain(`${count} ${count < 5 ? "игрока" : "игроков"}`);
    players.forEach((player, index) => {
      expect(message(player, "STATE_UPDATE")?.state.spies[index].secretId).toBe(next.spies?.[index].secretId);
    });
  });

  it("сразу передаёт превью, затем один маскированный снимок, сохраняя старый протокол", () => {
    const tv = connect("tv", "TV_DISPLAY", { stateFormat: "single" });
    const host = connect("host", "CONTROLLER", { stateFormat: "single" });
    const guest = connect("guest", "CONTROLLER");
    action(host, "PLAYER_READY");
    action(guest, "PLAYER_READY");
    action(tv, "START_MATCH");
    const active = server.state.players.host.role === server.state.gameState.currentTurn ? host : guest;
    for (const conn of [tv, host, guest]) conn.send.mockClear();
    const packets = (conn: typeof tv) => conn.send.mock.calls.map(([raw]) => JSON.parse(raw));
    action(active, "LINE_PREVIEW", { line: { type: "ROW", index: 1 } });
    expect(packets(tv).map(p => p.type)).toEqual(["LINE_PREVIEW"]);
    action(active, "SHIFT_BOARD", { shiftType: "ROW", index: 1, direction: "FORWARD" });
    for (const conn of [tv, host]) {
      expect(packets(conn).map(p => p.type)).toEqual(["LINE_PREVIEW", "STATE_UPDATE"]);
      expect(packets(conn)[1]).not.toHaveProperty("gameState");
    }
    expect(packets(tv)[1]).toMatchObject({
      role: "SPECTATOR", state: { killerSecretId: null, detectiveSecretId: null, turnCount: 1 },
    });
    expect(packets(guest).map(p => p.type)).toEqual(["LINE_PREVIEW", "STATE_UPDATE", "SYNC_STATE"]);
    expect(packets(guest)[2].gameState).toEqual(packets(guest)[1].state);
    disconnect(host);
    expect(server.singleStateConnections.has(host.id)).toBe(false);
  });

  it("передаёт ТВ имена по ролям только в финале", () => {
    const tv = connect("tv", "TV_DISPLAY");
    const host = connect("host", "CONTROLLER");
    const guest = connect("guest", "CONTROLLER");
    action(host, "PLAYER_READY");
    action(guest, "PLAYER_READY");
    action(tv, "START_MATCH");
    expect(message(tv, "STATE_UPDATE").state.tvFinalNames).toBeUndefined();
    const [a, b] = Object.values(server.state.players);
    a.role = "DETECTIVE";
    b.role = "KILLER";
    server.state.gameState.winner = "KILLER";
    server.broadcastState();
    expect(message(tv, "STATE_UPDATE").state.tvFinalNames).toEqual({ DETECTIVE: a.nickname, KILLER: b.nickname });
  });

  it("разрешает запуск с текущего ТВ после готовности обоих телефонов и игнорирует повтор", () => {
    const tv = connect("tv", "TV_DISPLAY");
    const host = connect("host", "CONTROLLER");
    const guest = connect("guest", "CONTROLLER");
    action(host, "PLAYER_READY");
    action(guest, "PLAYER_READY");
    expect(server.state.status).toBe("READY_TO_START");

    action(tv, "START_MATCH");
    expect(server.state.status).toBe("PLAYING");
    const match = server.state.gameState;
    expect(match).toBeTruthy();
    action(tv, "START_MATCH", { mode: "THIEF_HUNT", isPassAndPlay: true });
    action(guest, "PLAYER_READY");

    expect(server.state.gameState).toBe(match);
    expect(server.state.status).toBe("PLAYING");
    expect(server.state.isPassAndPlay).toBe(false);
    expect(roomToMorseRegistry.get(roomCode)).toMatch(/^[.-]{7}$/);
  });

  it("отклоняет старт с любого телефона и отказ сохраняет состояние", () => {
    const tv = connect("tv", "TV_DISPLAY");
    const host = connect("host", "CONTROLLER");
    const guest = connect("guest", "CONTROLLER");
    action(host, "PLAYER_READY");
    action(guest, "PLAYER_READY");
    const before = structuredClone(server.state);

    for (const phone of [host, guest]) {
      action(phone, "START_MATCH", { mode: "THIEF_HUNT", isPassAndPlay: true });
      expect(message(phone, "ACTION_REJECTED")?.reason).toBe("TV_START_REQUIRED");
      expect(server.state).toEqual(before);
    }

    action(host, "TV_CONFIRM_RESTART");
    expect(message(host, "ACTION_REJECTED")?.reason).toBe("NOT_HOST");
    expect(server.state).toEqual(before);

    disconnect(tv);
    action(host, "PLAYER_READY");
    action(host, "START_MATCH");
    expect(server.state.status).toBe("READY_TO_START");
    expect(message(host, "ACTION_REJECTED")?.reason).toBe("TV_START_REQUIRED");
  });

  it("проверяет фазу, подключение и готовность; Pass & Play допускает один телефон", () => {
    const tv = connect("tv", "TV_DISPLAY");
    const rejected = (payload?: object) => {
      const before = structuredClone(server.state);
      action(tv, "START_MATCH", payload);
      expect(message(tv, "ACTION_REJECTED")?.reason).toBe("INVALID_PHASE");
      expect(server.state).toEqual(before);
    };

    rejected({ isPassAndPlay: true });
    const host = connect("host", "CONTROLLER");
    action(host, "PLAYER_READY");
    rejected();
    const guest = connect("guest", "CONTROLLER");
    rejected();
    rejected({ isPassAndPlay: true });
    action(guest, "PLAYER_READY");
    disconnect(guest);
    rejected();
    rejected({ isPassAndPlay: true });
    expect(server.disconnectTimers.has("guest")).toBe(true);
    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS);
    expect(server.disconnectTimers.size).toBe(0);
    expect(Object.keys(server.state.players)).toEqual(["host"]);
    action(tv, "START_MATCH", { isPassAndPlay: true });
    expect(server.state.status).toBe("PLAYING");
    expect(server.state.isPassAndPlay).toBe(true);
    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS + 1);
    expect(server.state.status).toBe("PLAYING");
    expect(server.state.gameState?.winner).toBeNull();
  });

  it("останавливает таймер на ходе второй роли и возвращает обе роли единственному пульту", () => {
    const tv = connect("tv", "TV_DISPLAY");
    const phone = connect("phone", "CONTROLLER");
    const authToken = message(phone, "AUTH_TOKEN").authToken;
    action(tv, "START_MATCH", { isPassAndPlay: true });
    action(phone, "SHIFT_BOARD", { shiftType: "ROW", index: 0, direction: "FORWARD" });
    expect(server.state.gameState?.currentTurn).toBe("DETECTIVE");
    expect(server.ownsTurn("phone")).toBe(true);
    disconnect(phone);
    expect(server.turnTimerState.isPaused).toBe(true);
    const remaining = server.turnTimerState.remainingMs;
    vi.advanceTimersByTime(5000);
    const restored = connect("restored", "CONTROLLER", { clientId: "phone", authToken });
    expect(message(restored, "SESSION_RESTORED")).toMatchObject({
      turnTimerPaused: false, turnRemainingMs: remaining,
      gameState: { currentTurn: "DETECTIVE", killerSecretId: null, detectiveSecretId: expect.any(String) },
    });
    expect(server.disconnectTimers.size).toBe(0);
    action(restored, "SHIFT_BOARD", { shiftType: "ROW", index: 1, direction: "FORWARD" });
    expect(server.state.gameState).toMatchObject({ currentTurn: "KILLER", turnCount: 2 });
    expect(server.ownsTurn("phone")).toBe(true);
  });

  it("после смены распределения ролей ТВ ждёт повторной готовности обоих пультов", () => {
    const tv = connect("tv", "TV_DISPLAY");
    const phones = [connect("a", "CONTROLLER"), connect("b", "CONTROLLER")];
    phones.forEach(phone => action(phone, "PLAYER_READY"));
    action(tv, "CHANGE_SETTINGS", { roleDistribution: "HOST_DETECTIVE" });
    expect(server.state.readyClients.size).toBe(0);
    expect(server.state.players.a.role).toBe("DETECTIVE");
    expect(server.state.players.b.role).toBe("KILLER");
    action(tv, "START_MATCH");
    expect(server.state.status).toBe("WAITING");
    phones.forEach(phone => action(phone, "PLAYER_READY"));
    action(tv, "START_MATCH");
    expect(server.state.status).toBe("PLAYING");
  });

  it("не даёт заменить ТВ по одному clientId и принимает исходный токен при возврате", () => {
    const tv = connect("tv", "TV_DISPLAY");
    const host = connect("host", "CONTROLLER");
    const rejected = connect("other-socket", "TV_DISPLAY", { clientId: "tv", authToken: message(host, "AUTH_TOKEN").authToken });
    expect(message(rejected, "ERROR")?.message).toBe("UNAUTHORIZED_SESSION");
    expect(rejected.close).toHaveBeenCalledOnce();
    action(rejected, "START_MATCH", { isPassAndPlay: true });
    expect(server.state.status).toBe("WAITING");

    const restored = connect("tv-restored", "TV_DISPLAY", { clientId: "tv", authToken: message(tv, "AUTH_TOKEN").authToken });
    action(tv, "START_MATCH", { isPassAndPlay: true });
    expect(server.state.status).toBe("WAITING");
    disconnect(tv);
    action(restored, "START_MATCH", { isPassAndPlay: true });
    expect(server.state.status).toBe("PLAYING");
  });

  it("сохраняет Морзе, приватность и рассылает состав при обрыве, возврате и выходе телефонов", async () => {
    const tv = connect("tv", "TV_DISPLAY");
    const morse = message(tv, "ROOM_STATUS").morseCode;
    const host = connect("host", "CONTROLLER");
    const guest = connect("guest", "CONTROLLER");
    const phoneToken = message(host, "AUTH_TOKEN").authToken;
    const resolveUrl = `http://localhost/party/main?action=resolve&morse=${morse}`;

    disconnect(host);
    expect(roomToMorseRegistry.get(roomCode)).toBe(morse);
    for (const conn of [tv, guest]) {
      const status = message(conn, "ROOM_STATUS");
      expect(status.players.host.isDisconnected).toBe(true);
      expect(status.players.host).not.toHaveProperty("role");
      expect(status.morseCode).toBe(morse);
    }

    const returned = connect("returned", "CONTROLLER", { clientId: "host", authToken: phoneToken });
    expect(message(returned, "SESSION_RESTORED")?.clientId).toBe("host");
    for (const conn of [tv, guest, returned]) {
      const players = message(conn, "ROOM_STATUS").players;
      expect(Object.keys(players)).toEqual(["host", "guest"]);
      expect(players.host).toMatchObject({ isDisconnected: false, isHost: false });
    }

    action(guest, "PLAYER_LEFT_EXPLICIT");
    action(returned, "PLAYER_LEFT_EXPLICIT");
    expect(message(tv, "ROOM_STATUS")).toMatchObject({ status: "WAITING", players: {}, morseCode: morse });
    expect(publicRoomsRegistry.get(roomCode)).toMatchObject({ isPrivate: true, isTvParty: true, playersCount: 0 });

    const masked = await server.onRequest(new Request(resolveUrl));
    expect(await masked.json()).not.toHaveProperty("roomCode");
    const invitation = await server.onRequest(new Request(`${resolveUrl}&clientType=CONTROLLER`));
    expect(await invitation.json()).toMatchObject({ ok: true, roomCode, morseCode: morse });
    for (const handler of [server, new LobbyServer({})]) {
      const list = await handler.onRequest(new Request("http://localhost/rooms"));
      expect(await list.json()).not.toEqual(expect.arrayContaining([expect.objectContaining({ isTvParty: true })]));
      expect(publicRoomsRegistry.get(roomCode)?.isPrivate).toBe(true);
    }

    const newcomer = connect("newcomer", "CONTROLLER", { morse });
    expect(message(newcomer, "AUTH_TOKEN")).toBeTruthy();
    expect(message(tv, "ROOM_STATUS").players.newcomer).toBeDefined();
    disconnect(newcomer);
    await vi.advanceTimersByTimeAsync(DISCONNECT_GRACE_PERIOD_MS);
    expect(message(tv, "ROOM_STATUS")).toMatchObject({ status: "WAITING", players: {}, morseCode: morse });
  });

  it("выдаёт обоим телефонам только права игрока и отклоняет поддельные команды HOST", () => {
    const tv = connect("tv", "TV_DISPLAY", { mode: "THIEF_HUNT" });
    const first = connect("first", "CONTROLLER", { isHost: "true", mode: "SECRET_SERVICE", bet: "900" });
    const second = connect("second", "CONTROLLER", { isHost: "true" });

    expect(server.state.mode).toBe("THIEF_HUNT");
    expect(server.state.bet).toBe(250);
    for (const phone of [first, second]) {
      expect(message(phone, "AUTH_TOKEN")).not.toHaveProperty("hostToken");
      expect(message(tv, "ROOM_STATUS").players[phone.id].isHost).toBe(false);
      action(phone, "PLAYER_READY");
    }
    action(tv, "START_MATCH");
    expect(server.state.status).toBe("PLAYING");

    for (const status of ["PLAYING", "FINISHED"] as const) {
      server.state.status = status;
      const before = structuredClone(server.state);
      for (const phone of [first, second]) {
        for (const type of ["REQUEST_RESTART", "REJECT_RESTART", "CONFIRM_RESTART", "TV_CONFIRM_RESTART",
          "TV_EXIT_TO_LOBBY", "TV_TOGGLE_PAUSE", "TV_TOGGLE_MUTE", "CHANGE_SETTINGS", "INIT", "INIT_ROOM", "CREATE_ROOM", "START_GAME"]) {
          server.onMessage(JSON.stringify({
            type: "DISPATCH_ACTION",
            senderClientId: "tv",
            action: { type, payload: { requestedBy: "HOST", mode: "SECRET_SERVICE", roleAction: "SWAP" } },
          }), phone);
          expect(message(phone, "ACTION_REJECTED")?.reason).toBe("NOT_HOST");
          expect(server.state).toEqual(before);
        }
      }
    }

    disconnect(tv);
    const before = structuredClone(server.state);
    action(tv, "TV_CONFIRM_RESTART");
    action(first, "TV_CONFIRM_RESTART");
    expect(server.state).toEqual(before);

    const returnedTv = connect("tv-returned", "TV_DISPLAY", { authToken: message(tv, "AUTH_TOKEN").authToken });
    disconnect(first);
    const disconnectedState = structuredClone(server.state);
    action(returnedTv, "TV_CONFIRM_RESTART");
    expect(message(returnedTv, "ACTION_REJECTED")?.reason).toBe("INVALID_PHASE");
    expect(server.state).toEqual(disconnectedState);

    const returnedPhone = connect("phone-returned", "CONTROLLER", {
      clientId: first.id, authToken: message(first, "AUTH_TOKEN").authToken, isHost: "true",
    });
    expect(server.state.players[first.id].isHost).toBe(false);
    action(returnedPhone, "TV_CONFIRM_RESTART");
    expect(message(returnedPhone, "ACTION_REJECTED")?.reason).toBe("NOT_HOST");
    expect(server.state.status).toBe("FINISHED");
    action(returnedTv, "TV_CONFIRM_RESTART");
    expect(server.state.status).toBe("PLAYING");
    expect(server.state.gameState).not.toEqual(before.gameState);
  });

  it("оставляет лобби и готовность на время обрыва ТВ и освобождает комнату по окончании ожидания", async () => {
    const tv = connect("tv", "TV_DISPLAY");
    const tvToken = message(tv, "AUTH_TOKEN").authToken;
    const first = connect("first", "CONTROLLER");
    const second = connect("second", "CONTROLLER");
    const morse = roomToMorseRegistry.get(roomCode);
    action(first, "PLAYER_READY");
    action(second, "PLAYER_READY");

    disconnect(tv);
    expect(message(second, "ROOM_STATUS")).toMatchObject({
      hasTvDisplay: false, tvReconnecting: true, status: "READY_TO_START",
    });
    action(first, "START_MATCH");
    expect(message(first, "ACTION_REJECTED")?.reason).toBe("TV_START_REQUIRED");
    action(first, "TV_CLOSE_LOBBY");
    expect(message(first, "ACTION_REJECTED")?.reason).toBe("NOT_HOST");
    expect(roomToMorseRegistry.get(roomCode)).toBe(morse);

    const returnedTv = connect("tv-returned", "TV_DISPLAY", { clientId: "tv", authToken: tvToken });
    expect(message(returnedTv, "AUTH_TOKEN").authToken).toBe(tvToken);
    expect(message(second, "ROOM_STATUS")).toMatchObject({
      hasTvDisplay: true, status: "READY_TO_START", readyClients: ["first", "second"],
    });
    await vi.advanceTimersByTimeAsync(DISCONNECT_GRACE_PERIOD_MS);
    expect(roomToMorseRegistry.get(roomCode)).toBe(morse);

    disconnect(returnedTv);
    await vi.advanceTimersByTimeAsync(DISCONNECT_GRACE_PERIOD_MS);
    expect(message(first, "ERROR")?.message).toBe("TV_LOBBY_CLOSED");
    expect(message(second, "ERROR")?.message).toBe("TV_LOBBY_CLOSED");
    expect(first.close).toHaveBeenCalledOnce();
    expect(second.close).toHaveBeenCalledOnce();
    expect(server.state.players).toEqual({});
    expect(server.state.readyClients.size).toBe(0);
    expect(publicRoomsRegistry.has(roomCode)).toBe(false);
    expect(roomToMorseRegistry.has(roomCode)).toBe(false);
    const lateTv = connect("tv-late", "TV_DISPLAY", { clientId: "tv", authToken: tvToken });
    expect(message(lateTv, "ERROR")?.message).toBe("ROOM_NOT_FOUND");
  });

  it("закрывает лобби сразу по явной команде ТВ", () => {
    const tv = connect("tv", "TV_DISPLAY");
    const phone = connect("phone", "CONTROLLER");
    action(tv, "TV_CLOSE_LOBBY");
    expect(roomToMorseRegistry.has(roomCode)).toBe(false);
    expect(phone.close).toHaveBeenCalledOnce();
    expect(tv.close).toHaveBeenCalledOnce();
    expect(message(phone, "ERROR")?.message).toBe("TV_LOBBY_CLOSED");
  });

  it("не запускает обычный матч в одиночку, без готовности или с подменой режима", () => {
    const host = connect("host", "PLAYER", { isHost: "true" });
    action(host, "PLAYER_READY");
    action(host, "START_MATCH");
    expect(server.state.status).not.toBe("PLAYING");
    connect("guest", "PLAYER");
    action(host, "PLAYER_READY");
    action(host, "START_MATCH");
    expect(message(host, "ACTION_REJECTED")?.reason).toBe("INVALID_PHASE");
    server.state.readyClients.add("guest");
    action(host, "START_MATCH", { mode: "LINE_UP" });
    expect(message(host, "ACTION_REJECTED")?.reason).toBe("INVALID_MODE");
    expect(server.state.status).not.toBe("PLAYING");
    server.state.players.extra = { ...server.state.players.guest, clientId: "extra" };
    server.state.readyClients.add("extra");
    action(host, "START_MATCH");
    expect(server.state.status).not.toBe("PLAYING");
  });

  it("продолжает рассылку после ошибки одного сокета", () => {
    const first = connect("host", "PLAYER", { isHost: "true" });
    const second = connect("guest", "PLAYER");
    first.send.mockImplementationOnce(() => { throw new Error("closed"); });
    server.broadcastRaw("ping");
    expect(second.send).toHaveBeenCalledWith("ping");
  });

  it("сохраняет запуск с ведущего на обычном сетевом столе", () => {
    const host = connect("host", "PLAYER", { isHost: "true" });
    connect("guest", "PLAYER");
    server.state.readyClients = new Set(["host", "guest"]);
    action(host, "START_MATCH");
    expect(server.state.status).toBe("PLAYING");
  });

  it("игнорирует PLAYER_READY во время PLAYING и не перезапускает матч", () => {
    const host = connect("host", "PLAYER", { isHost: "true" });
    const guest = connect("guest", "PLAYER");
    action(host, "PLAYER_READY");
    action(guest, "PLAYER_READY");
    expect(server.state.status).toBe("PLAYING");
    const gameIdBefore = server.state.gameState?.gameId;

    host.send.mockClear();
    guest.send.mockClear();
    action(host, "PLAYER_READY");
    expect(server.state.status).toBe("PLAYING");
    expect(server.state.gameState?.gameId).toBe(gameIdBefore);
    expect(message(host, "ALL_PLAYERS_READY")).toBeUndefined();
  });

  it("замещает зависшую ТВ-сессию при совпадении tvSessionToken и новом clientId", () => {
    const tv = connect("tv-old", "TV_DISPLAY");
    const tvToken = message(tv, "AUTH_TOKEN").authToken;

    const tvNew = connect("tv-new-socket", "TV_DISPLAY", {
      clientId: "tv-new",
      authToken: tvToken,
    });

    expect(tv.close).toHaveBeenCalledWith(4001, "SESSION_SUPERSEDED");
    expect(message(tvNew, "ERROR")).toBeUndefined();
    expect(message(tvNew, "AUTH_TOKEN")?.clientId).toBe("tv-new");
    expect(Object.keys(server.state.tvDisplays)).toEqual(["tv-new"]);
  });
});
