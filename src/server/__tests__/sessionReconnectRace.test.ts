// @vitest-environment node
// SEC-NET-06: регрессионные тесты защиты от гонки сессий при реконнекте по authToken.
// Инвариант: один authToken = ровно один активный сокет; stale-close замещённого
// сокета не меняет состояние новой сессии; границы grace/dual-disconnect защищены.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { listNetworkRooms } from "../lobby";
import GameRoomServer, {
  DISCONNECT_GRACE_PERIOD_MS,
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

describe("SEC-NET-06: Session reconnect race protection", () => {
  let server: GameRoomServer;
  let connections: any[];
  let roomId: string;

  const connect = (
    conn: any,
    params: Record<string, string>
  ) => {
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
    roomId = `reconnect-race-${Math.random().toString(36).slice(2, 9)}`;
    server = new GameRoomServer(createMockRoom(`parties/main/${roomId}`, connections));
  });

  afterEach(() => {
    server.close();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  const createTwoPlayers = () => {
    const hostConn = createMockConn("conn_host");
    connections.push(hostConn);
    connect(hostConn, { clientId: "c_host", isHost: "true" });

    const guestConn = createMockConn("conn_guest");
    connections.push(guestConn);
    connect(guestConn, { clientId: "c_guest", isHost: "false" });

    return {
      hostConn,
      guestConn,
      hostToken: server.state.players["c_host"].authToken as string,
      guestToken: server.state.players["c_guest"].authToken as string,
    };
  };

  it("сохраняет готовность при обрыве и запускает матч при возврате второго участника", () => {
    const { hostConn, guestConn, guestToken } = createTwoPlayers();
    const ready = JSON.stringify({ type: "PLAYER_READY" });
    server.onMessage(ready, guestConn);
    server.onClose(guestConn);
    server.onMessage(ready, hostConn);
    expect(server.state.status).toBe("WAITING");
    const restored = createMockConn("restored");
    connections.push(restored);
    connect(restored, { clientId: "new_guest", authToken: guestToken });
    expect(server.state.status).toBe("PLAYING");
    expect(findMsg(restored, "SESSION_RESTORED").status).toBe("PLAYING");
    for (const conn of [hostConn, restored]) {
      expect(findAllMsgs(conn, "STATE_UPDATE").at(-1).status).toBe("PLAYING");
      expect(findAllMsgs(conn, "ALL_PLAYERS_READY")).toHaveLength(1);
    }
  });

  it("сразу отправляет обоим участникам раздачу PLAYING после двух подтверждений", () => {
    const { hostConn, guestConn } = createTwoPlayers();
    const ready = JSON.stringify({ type: "PLAYER_READY" });
    server.onMessage(ready, hostConn);
    server.onMessage(ready, hostConn);
    expect(server.state.status).toBe("READY_TO_START");
    server.onMessage(ready, guestConn);
    for (const conn of [hostConn, guestConn]) {
      expect(findAllMsgs(conn, "STATE_UPDATE").at(-1).status).toBe("PLAYING");
    }
  });

  it.each(["выход", "обрыв"])("сохраняет приватность и ставку после ухода гостя (%s)", (reason) => {
    const host = createMockConn("host");
    const guest = createMockConn("guest");
    connections.push(host, guest);
    connect(host, { clientId: "h", isHost: "true", isPrivate: "true", bet: "725" });
    const morse = server.getMorseCode();
    const privateJoinId = publicRoomsRegistry.get(roomId)?.privateJoinId;
    connect(guest, { clientId: "g", morse });
    expect(server.state.status).toBe("READY_TO_START");
    if (reason === "выход") {
      server.onMessage(JSON.stringify({ type: "PLAYER_LEFT_EXPLICIT" }), guest);
    } else {
      server.onClose(guest);
      vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS);
    }
    expect(publicRoomsRegistry.get(roomId)).toMatchObject({
      isPrivate: true, privateJoinId, bet: 725, morseCode: morse, status: "WAITING", playersCount: 1,
    });
    const [listed] = listNetworkRooms(true);
    expect(listed).toMatchObject({ isPrivate: true, bet: 725 });
    expect(listed).not.toHaveProperty("roomCode");
    expect(listed).not.toHaveProperty("morseCode");
    connect(createMockConn("next"), { clientId: "next", morse });
    expect(server.state.gameState).toMatchObject({ matchBet: 725, matchPot: 1450 });
  });

  it.each([5, 6, 7, 8, 9])("из %i агентов один возвращается за 1 мс, другой выбывает ровно в срок", count => {
    const players = Array.from({ length: count }, (_, i) => createMockConn("seat" + i));
    for (const [i, conn] of players.entries()) {
      connections.push(conn);
      connect(conn, { clientId: conn.id, mode: "SECRET_SERVICE", isHost: String(i === 0) });
    }
    players.forEach(conn => server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), conn));
    expect(server.state.status).toBe("PLAYING");
    const last = players[count - 1];
    const token = server.state.players[last.id].authToken!;
    const secret = server.state.gameState!.spies![count - 1].secretId;
    server.onClose(players[0]);
    server.onClose(last);
    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS - 1);
    expect(server.state.players.seat0.isDisconnected).toBe(true);
    const back = createMockConn("returned");
    connections.push(back);
    connect(back, { clientId: back.id, authToken: token });
    expect(findMsg(back, "SESSION_RESTORED").state.mySpyIndex).toBe(count - 1);
    vi.advanceTimersByTime(1);
    expect(server.state.players.seat0).toBeUndefined();
    expect(server.state.gameState!.spies![0]).toMatchObject({ departed: true, secretId: "" });
    expect(server.ownsTurn(players[1].id)).toBe(true);
    server.onClose(last);
    vi.advanceTimersByTime(1);
    expect(server.state.status).toBe("PLAYING");
    expect(server.playerIndex(back.id)).toBe(count - 1);
    expect(server.state.gameState!.spies![count - 1].secretId).toBe(secret);
    expect(server.state.players[back.id].isDisconnected).toBe(false);
  });

  it("после таймаута активного агента сохраняет места и ждёт возвращения остальных", () => {
    const players = Array.from({ length: 3 }, (_, i) => createMockConn(`spy${i}`));
    for (const [i, conn] of players.entries()) {
      connections.push(conn);
      connect(conn, { clientId: conn.id, mode: "SECRET_SERVICE", isHost: String(i === 0) });
    }
    players.forEach(conn => server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), conn));
    server.onClose(players[0]);
    vi.advanceTimersByTime(1000);
    server.onClose(players[2]);
    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS - 1000);
    expect(server.state.status).toBe("PLAYING");
    expect(server.state.gameState?.spies?.[0]).toMatchObject({ departed: true, secretId: "" });
    expect(server.ownsTurn(players[1].id)).toBe(true);
    expect(server.playerIndex(players[2].id)).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(server.state.gameState?.winningSpyIndex).toBe(1);
  });

  it.each([2, 3, 4, 6, 9])("раздаёт каждому из %i агентов своё место и один секрет в реванше", (count) => {
    const players = Array.from({ length: count }, (_, i) => createMockConn(`spy${i}`));
    const send = (conn: typeof players[number], type: string, payload?: object) =>
      server.onMessage(JSON.stringify({ type, payload }), conn);
    for (const [i, conn] of players.entries()) {
      connections.push(conn);
      connect(conn, { clientId: conn.id, mode: "SECRET_SERVICE", isHost: String(i === 0), bet: "400" });
    }
    players.forEach(conn => send(conn, "PLAYER_READY"));
    expect(server.state.status).toBe("PLAYING");
    const previous = server.state.gameState!;
    previous.winner = "KILLER";
    previous.spies![0].trophies = previous.spyTargetTrophies!;
    server.state.status = "FINISHED";
    send(players[0], "REQUEST_RESTART", { rematchMode: "SWAP" });
    send(players[1], "CONFIRM_RESTART");
    const next = server.state.gameState!;
    expect(server.state.status).toBe("READY_TO_START");
    expect(server.state.readyClients.size).toBe(0);
    expect(players.map(conn => server.state.players[conn.id].role)).toEqual(
      count === 2 ? ["DETECTIVE", "KILLER"] : ["KILLER", ...Array(count - 1).fill("DETECTIVE")],
    );
    expect(next).toMatchObject({
      activeSpyIndex: 0, winner: null, spyTargetTrophies: count === 3 ? 4 : 3, matchPot: count * 400,
    });
    expect(next.spies?.map(spy => spy.trophies)).toEqual(Array(count).fill(0));
    expect(new Set(next.spies?.map(spy => spy.secretId)).size).toBe(count);
    players.forEach((conn, index) => {
      const state = findAllMsgs(conn, "STATE_UPDATE").at(-1).state;
      expect(state.mySpyIndex).toBe(index);
      expect(state.spies.map((spy: { secretId: string | null }) => spy.secretId))
        .toEqual(next.spies!.map((spy, i) => i === index ? spy.secretId : null));
      send(conn, "PLAYER_READY");
    });
    expect(server.state.status).toBe("PLAYING");
    for (const [index, conn] of players.entries()) {
      expect(server.ownsTurn(conn.id)).toBe(true);
      send(conn, "INTERROGATE", { targetId: next.spies![index].secretId });
    }
    expect(server.state.gameState?.turnCount).toBe(count);
  });

  it("после смены ролей заново раздаёт секреты и ждёт повторной готовности", () => {
    const { hostConn, guestConn } = createTwoPlayers();
    const previous = server.state.gameState;
    const ready = JSON.stringify({ type: "PLAYER_READY" });
    server.onMessage(ready, guestConn);
    const settings = JSON.stringify({ type: "CHANGE_SETTINGS", payload: { roleDistribution: "HOST_DETECTIVE" } });
    server.onMessage(settings, hostConn);
    expect(server.state.readyClients.size).toBe(0);
    expect(server.state.gameState).not.toBe(previous);
    const host = findAllMsgs(hostConn, "STATE_UPDATE").at(-1);
    const guest = findAllMsgs(guestConn, "STATE_UPDATE").at(-1);
    expect(host).toMatchObject({ role: "DETECTIVE", state: { killerSecretId: null, detectiveSecretId: expect.any(String) } });
    expect(guest).toMatchObject({ role: "KILLER", state: { detectiveSecretId: null, killerSecretId: expect.any(String) } });
    server.onMessage(ready, hostConn);
    server.onMessage(settings, hostConn);
    expect(server.state.status).toBe("READY_TO_START");
    server.onMessage(ready, guestConn);
    expect(server.state.status).toBe("PLAYING");
  });

  it("F5 в лобби, при раздаче, после обвинения, на итогах и перед реваншем", () => {
    let host = createMockConn("host");
    connections.push(host);
    connect(host, { clientId: "h", isHost: "true", mode: "LINE_UP" });
    const reload = (status: string) => {
      const old = host;
      const authToken = findMsg(old, "AUTH_TOKEN").authToken;
      host = createMockConn("host-" + connections.length);
      connections.push(host);
      connect(host, { clientId: "h", authToken, restoreOnly: "true", isHost: "true" });
      server.onClose(old);
      const restored = findMsg(host, "SESSION_RESTORED");
      expect(restored?.status).toBe(status);
      expect(restored.authToken).not.toBe(authToken);
      return restored.state;
    };
    reload("WAITING");
    const guest = createMockConn("guest");
    connections.push(guest);
    connect(guest, { clientId: "g", isHost: "false" });
    expect(reload("READY_TO_START").mode).toBe("LINE_UP");
    const send = (conn: typeof host, type: string, payload?: object) =>
      server.onMessage(JSON.stringify({ type, payload }), conn);
    server.state.readyClients = new Set(Object.keys(server.state.players));
    send(host, "START_MATCH");
    expect(reload("PLAYING").turnCount).toBe(0);
    const game = server.state.gameState!;
    const miss = game.board.flat().find(c => c.id !== game.killerSecretId && c.id !== game.detectiveSecretId)!;
    const actor = () => server.state.gameState!.currentTurn === server.state.players.h.role ? host : guest;
    send(actor(), "DUEL_ACCUSE", { targetId: miss.id });
    const resumed = reload("PLAYING");
    expect(resumed.turnCount).toBe(1);
    expect(resumed.duelAccusations).toMatchObject([{ isHit: false }]);
    send(actor(), "DUEL_ACCUSE", { targetId: server.state.gameState!.currentTurn === "KILLER"
      ? game.detectiveSecretId : game.killerSecretId });
    expect(server.state.status).toBe("FINISHED");
    const late = createMockConn("finished");
    connect(late, { clientId: "h", restoreOnly: "true", authToken: findMsg(host, "AUTH_TOKEN").authToken });
    expect(findMsg(late, "ERROR")?.message).toBe("ROOM_NOT_FOUND");
    send(host, "REQUEST_RESTART");
    send(guest, "CONFIRM_RESTART");
    const rematch = reload("READY_TO_START");
    expect(rematch.winner).toBeFalsy();
    expect(rematch.duelAccusations ?? []).toEqual([]);
  });

  it("реванш остаётся за инициатором после смены clientId и не подтверждается им самим", () => {
    const { hostConn, hostToken, guestConn } = createTwoPlayers();
    server.state.status = "FINISHED";
    server.onMessage(JSON.stringify({ type: "REQUEST_RESTART", payload: { rematchMode: "SAME" } }), hostConn);
    server.onMessage(JSON.stringify({ type: "REQUEST_RESTART" }), guestConn);
    expect(server.state.pendingRematchMode).toBe("SAME");
    const next = createMockConn("host2");
    connections.push(next);
    connect(next, { clientId: "new_host", isHost: "true", authToken: hostToken });
    server.onClose(hostConn);
    expect(server.state.restartRequestedBy).toBe("new_host");
    server.onMessage(JSON.stringify({ type: "CONFIRM_RESTART" }), next);
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), next);
    expect(server.state.status).toBe("FINISHED");
    server.onMessage(JSON.stringify({ type: "CONFIRM_RESTART" }), guestConn);
    expect(server.state.status).toBe("READY_TO_START");
    expect(server.state.pendingRematchMode).toBeUndefined();
  });

  it("(а) повторный onConnect с тем же clientId замещает живой сокет: одна запись, close старого, SESSION_RESTORED новому", () => {
    const { hostConn, hostToken } = createTwoPlayers();

    const hostConn2 = createMockConn("conn_host_2");
    connections.push(hostConn2);
    connect(hostConn2, { clientId: "c_host", isHost: "true", authToken: hostToken });

    // Ровно одна запись игрока по этому clientId.
    expect(Object.keys(server.state.players).filter((id) => id === "c_host")).toHaveLength(1);
    expect(server.state.players["c_host"]).toBeDefined();
    expect(server.state.players["c_host"].connectionId).toBe("conn_host_2");

    // Старый сокет замещён и закрыт, ему отправлено SESSION_SUPERSEDED.
    expect(hostConn.close).toHaveBeenCalled();
    expect(findMsg(hostConn, "SESSION_SUPERSEDED")?.reason).toBe("NEW_SESSION");

    // Новый сокет получил восстановление сессии.
    expect(findMsg(hostConn2, "SESSION_RESTORED")).toBeDefined();
    expect(findMsg(hostConn2, "SESSION_RESTORED")?.clientId).toBe("c_host");
  });

  it("(б) onClose старого сокета после реконнекта с новым clientId не меняет состояние и не шлёт PRESENCE_CHANGED{connected:false}", () => {
    const { hostConn, guestConn, guestToken } = createTwoPlayers();
    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), hostConn);
    expect(server.state.status).toBe("PLAYING");

    const guestReconnect = createMockConn("conn_guest_new");
    connections.push(guestReconnect);
    connect(guestReconnect, { clientId: "c_guest_new", authToken: guestToken });

    expect(server.state.players["c_guest_new"]).toBeDefined();
    expect(server.state.players["c_guest_new"].isDisconnected).toBe(false);
    expect(server.state.players["c_guest"]).toBeUndefined();

    // Очищаем накопленные сообщения, чтобы отличать эффект stale-close.
    hostConn.sent.length = 0;

    // Закрытие устаревшего сокета.
    server.onClose(guestConn);

    // Игрок под новым clientId жив и не помечен отключённым.
    expect(server.state.players["c_guest_new"]).toBeDefined();
    expect(server.state.players["c_guest_new"].isDisconnected).toBe(false);

    // Никаких уведомлений об отключении.
    const disconnectPresence = findAllMsgs(hostConn, "PRESENCE_CHANGED").filter(
      (m: any) => m.connected === false
    );
    expect(disconnectPresence).toHaveLength(0);
    expect(findAllMsgs(hostConn, "PLAYER_DISCONNECTED")).toHaveLength(0);

    // Таймер грейса не создан.
    expect((server as any).disconnectTimers.size).toBe(0);
  });

  it("(в) валидный токен игрока A с clientId игрока B отклоняется как SESSION_CONFLICT без изменения состояния", () => {
    const { hostToken, guestToken } = createTwoPlayers();
    const hostRole = server.state.players["c_host"].role;
    const guestRole = server.state.players["c_guest"].role;

    const attackerConn = createMockConn("conn_conflict");
    connections.push(attackerConn);
    connect(attackerConn, { clientId: "c_guest", authToken: hostToken });

    expect(attackerConn.close).toHaveBeenCalled();
    expect(findMsg(attackerConn, "ERROR")?.message).toBe("SESSION_CONFLICT");
    expect(findMsg(attackerConn, "SESSION_RESTORED")).toBeUndefined();

    // Состояние игроков не изменилось.
    expect(Object.keys(server.state.players).sort()).toEqual(["c_guest", "c_host"]);
    expect(server.state.players["c_host"].role).toBe(hostRole);
    expect(server.state.players["c_guest"].role).toBe(guestRole);
    expect(server.state.players["c_host"].authToken).toBe(hostToken);
    expect(server.state.players["c_guest"].authToken).toBe(guestToken);
  });

  it("(г) попытка занять хост-слот при живом хосте не создаёт второго хоста и не ломает слот", () => {
    // В комнате только живой хост.
    const hostConn = createMockConn("conn_host");
    connections.push(hostConn);
    connect(hostConn, { clientId: "c_host", isHost: "true" });

    const hostTokenBefore = server.state.hostToken;
    const hostAuthToken = server.state.players["c_host"].authToken;

    // Атакующий передаёт isHost=true, но без валидного hostToken.
    const attackerConn = createMockConn("conn_evil_host");
    connections.push(attackerConn);
    connect(attackerConn, { clientId: "c_evil", isHost: "true" });

    const hosts = Object.values(server.state.players).filter((p) => p.isHost);
    expect(hosts).toHaveLength(1);
    expect(hosts[0].clientId).toBe("c_host");

    // isHost из query не даёт прав: атакующий стал обычным гостем.
    expect(server.state.players["c_evil"]).toBeDefined();
    expect(server.state.players["c_evil"].isHost).toBe(false);

    // Хост-токен не перевыпущен и не перехвачен.
    expect(server.state.hostToken).toBe(hostTokenBefore);
    expect(server.state.players["c_host"].authToken).toBe(hostAuthToken);
  });

  it("(д) граница dual-disconnect: реконнект одного игрока на 59.9с не аннулирует матч", () => {
    const { hostConn, guestConn, guestToken } = createTwoPlayers();
    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), hostConn);
    expect(server.state.status).toBe("PLAYING");

    // Оба игрока отключились -> запускается dual-disconnect таймер.
    server.onClose(hostConn);
    server.onClose(guestConn);
    expect((server as any).dualDisconnectTimer).not.toBeNull();

    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS - 100); // 59.9с

    // Один игрок возвращается с валидным токеном.
    const guestReconnect = createMockConn("conn_guest_back");
    connections.push(guestReconnect);
    connect(guestReconnect, { clientId: "c_guest", authToken: guestToken });

    vi.advanceTimersByTime(200); // перешагиваем прежнюю границу 60с

    expect(server.state.status).toBe("PLAYING");
    expect(server.state.players["c_guest"].isDisconnected).toBe(false);

    const annulled = findAllMsgs(hostConn, "MATCH_ANNULLED");
    expect(annulled).toHaveLength(0);
  });

  it("(е) граница индивидуального грейса: реконнект на 59.9с сохраняет игрока", () => {
    const { hostConn, guestConn, guestToken } = createTwoPlayers();
    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), hostConn);
    expect(server.state.status).toBe("PLAYING");

    // Отключается только гость -> индивидуальный таймер грейса.
    server.onClose(guestConn);
    expect(server.state.players["c_guest"].isDisconnected).toBe(true);
    expect((server as any).disconnectTimers.size).toBe(1);

    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS - 100); // 59.9с

    const guestReconnect = createMockConn("conn_guest_new");
    connections.push(guestReconnect);
    connect(guestReconnect, { clientId: "c_guest_new", authToken: guestToken });

    vi.advanceTimersByTime(200); // перешагиваем прежнюю границу 60с

    expect(server.state.players["c_guest_new"]).toBeDefined();
    expect(server.state.players["c_guest_new"].isDisconnected).toBe(false);
    expect(server.state.status).toBe("PLAYING");
    expect(findMsg(hostConn, "MATCH_OVER")).toBeUndefined();
  });

  it("(ж) осиротевший старый сокет не может подделать CLIENT_BACKGROUNDED для соперника", () => {
    const { guestConn, guestToken } = createTwoPlayers();

    // Легитимный реконнект гостя на новый сокет (тот же clientId).
    const guestReconnect = createMockConn("conn_guest_new");
    connections.push(guestReconnect);
    connect(guestReconnect, { clientId: "c_guest", authToken: guestToken });
    expect(server.state.players["c_guest"].connectionId).toBe("conn_guest_new");

    // Осиротевший сокет пытается выставить фон сопернику через чужой senderClientId.
    server.onMessage(
      JSON.stringify({
        type: "CLIENT_BACKGROUNDED",
        senderClientId: "c_host",
        payload: { isBackground: true },
      }),
      guestConn
    );

    // Флаг соперника не изменился.
    expect(server.state.players["c_host"].isBackground).not.toBe(true);

    // Контроль: легитимный сокет гостя может менять свой собственный флаг.
    server.onMessage(
      JSON.stringify({
        type: "CLIENT_BACKGROUNDED",
        senderClientId: "c_host", // значение игнорируется сервером
        payload: { isBackground: true },
      }),
      guestReconnect
    );
    expect(server.state.players["c_guest"].isBackground).toBe(true);
  });
});
