// @vitest-environment node
import { closeResources } from "../../../server/standalone/lifecycle.mjs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openMatchResultStore } from "../../../server-match-results.mjs";
import { openProfileStore } from "../../../server-profile-store.mjs";
import { createRooms, handleMatchResult } from "../../../server/standalone/matchRoutes.mjs";
import { createProfileHandler, resolveDataDir } from "../../../server/standalone/profileRoutes.mjs";
import { Main } from "../worker";
import { EMPTY_ROOM_MS } from "../index";
vi.mock("partyserver", () => ({ Server: class {} }));
import GameRoomServer, { DISCONNECT_GRACE_PERIOD_MS } from "../index";
import { TURN_TIME_LIMIT_MS } from "../../constants/gameRules";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const directory = resolve(".match-data");
mkdirSync(directory, { recursive: true });

describe("Standalone match results", () => {
  const firstProfile = "c41200c4-f542-47b6-a366-8f31b3092d7a";
  const secondProfile = "2488be7f-cd11-4850-a77e-fa50dd03e775";
  let store, server, path, players, results, finalize, verify;
  const connect = (index, token = "", clientId = `player-${index}`, clientType = "PLAYER") => {
    const packets = [];
    const conn = { id: `socket-${clientId}`, send: (packet) => packets.push(JSON.parse(packet)), close() {}, packets };
    players.push(conn);
    const url = new URL("http://localhost/party/results-test");
    url.search = new URLSearchParams({ clientId, isHost: String(index === 0), nickname: `Agent ${index}`, authToken: token, clientType });
    server.onConnect(conn, { request: new Request(url) });
    return conn;
  };
  const start = (host) => {
    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), host);
    return players.slice(0, 2).map((p) => p.packets.findLast((m) => m.type === "MATCH_RECOVERY"));
  };
  const recover = (seat, key = seat.key) => {
    const url = `http://localhost/parties/main/match-result?matchId=${seat.matchId}&seatNo=${seat.seatNo}`;
    return server.onRequest(new Request(url, { headers: { Authorization: `Bearer ${key}` } }));
  };
  const claim = (seat, token, key = seat.key) => server.onRequest(new Request(
    `http://localhost/parties/main/match-result/claim?matchId=${seat.matchId}&seatNo=${seat.seatNo}`,
    { method: "POST", headers: { Authorization: `Bearer ${token}`, "X-Match-Recovery-Key": key } },
  ));
  const prepareIdentity = async (socket, token, round = socket.packets.findLast((m) => m.type === "MATCH_IDENTITY_REQUEST")?.round) => {
    server.onMessage(JSON.stringify({ type: "MATCH_IDENTITY", round, token, profileId: "forged" }), socket);
    await Promise.resolve();
  };
  const finish = () => server.finishMatch({ ...server.state.gameState, winner: "KILLER" }, "GAME_COMPLETED", () => {});
  const rows = (matchId) => {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      return {
        matches: db.prepare("SELECT match_id FROM match_results WHERE match_id = ?").all(matchId),
        jobs: db.prepare("SELECT status FROM match_sync_jobs WHERE match_id = ?").all(matchId),
      };
    } finally {
      db.close();
    }
  };
  const decisiveResult = () => ({
    matchId: store.createMatchId(),
    mode: "MANIAC_VS_OPERATIVE",
    format: "standalone_online",
    startedAt: "2026-12-04T10:00:00.000Z",
    finishedAt: "2026-12-04T10:01:00.000Z",
    durationSeconds: 60,
    reason: "OPPONENT_ABANDONED",
    winnerRole: "KILLER",
    seats: [
      { seatNo: 0, role: "KILLER", keyHash: store.createCredentials().keyHash, outcome: "win" },
      { seatNo: 1, role: "DETECTIVE", keyHash: store.createCredentials().keyHash, outcome: "loss" },
    ],
  });

  beforeEach(() => {
    vi.useFakeTimers();
    path = resolve(mkdtempSync(resolve(directory, "test-")), "results.sqlite");
    store = openMatchResultStore(path);
    finalize = store.finalize;
    results = vi.spyOn(store, "finalize");
    players = [];
    verify = vi.fn(async (token) => {
      if (token === "offline") return { status: "unavailable" };
      if (token !== "first" && token !== "second") return { status: "guest" };
      return { status: "verified", profileId: token === "first" ? firstProfile : secondProfile, expiresAt: Date.now() + 120_000 };
    });
    server = new GameRoomServer({ id: "results-test", getConnections: () => players }, store, verify);
  });

  afterEach(() => {
    server.close();
    vi.clearAllTimers();
    vi.useRealTimers();
    store.close();
    vi.restoreAllMocks();
  });

  it("удаляет привязку и задание доставки только после проверки сессии", () => {
    const profiles = openProfileStore(path + ".profiles", store);
    try {
      const account = profiles.initOrLoadProfile({ playerId: firstProfile, agentName: "Первый" });
      const result = decisiveResult();
      result.seats[0].profileId = firstProfile;
      result.seats[1].profileId = secondProfile;
      store.finalize(result, true);
      expect(profiles.deleteAccount({ playerId: firstProfile }).ok).toBe(false);
      expect(rows(result.matchId).jobs).toHaveLength(1);
      expect(profiles.deleteAccount({ sessionToken: account.sessionToken }).ok).toBe(true);
      expect(rows(result.matchId).jobs).toHaveLength(0);
      expect(store.pendingProfileResult(result.matchId).seats.map(s => s.profileId))
        .toEqual([undefined, secondProfile]);
    } finally {
      profiles.close();
    }
  });

  it("Worker сохраняет пустую комнату до завершения отложенной записи", () => {
    const game = { onClose: vi.fn(), dispose: vi.fn(), hasPendingResult: true };
    const table = { game, sockets: new Map([["socket", {}]]) };
    const main = { seats: new Map([["socket", "room"]]), tables: new Map([["room", table]]) };
    Main.prototype.onClose.call(main, { id: "socket" });
    vi.advanceTimersByTime(EMPTY_ROOM_MS * 2);
    expect(game.dispose).not.toHaveBeenCalled();
    expect(main.tables.get("room")).toBe(table);
    game.hasPendingResult = false;
    vi.advanceTimersByTime(EMPTY_ROOM_MS);
    expect(game.dispose).toHaveBeenCalledOnce();
    expect(main.tables.size).toBe(0);
  });

  it.each([0, 1, 2])("выплачивает только полностью собранный банк, резервов %i", async (paid) => {
    const profiles = openProfileStore(path + ".profiles");
    const ledger = new DatabaseSync(path + ".profiles", { readOnly: true });
    try {
      const accounts = [firstProfile, secondProfile].map((playerId, i) =>
        profiles.initOrLoadProfile({ playerId, agentName: i ? "Второй" : "Первый" }));
      const rooms = createRooms({ GameRoomServer, matchResults: store, profileStore: profiles, verifyIdentity: verify });
      server.close();
      const entry = rooms.getOrCreateRoom("results-test");
      server = entry.server;
      const host = connect(0);
      const guest = connect(1);
      for (const conn of players) entry.roomCtx._connectionsMap.set(conn.id, conn);
      await prepareIdentity(host, "first");
      await prepareIdentity(guest, "second");
      const seats = start(host);
      const reserve = async (i, amount = 250, key = seats[i].key, account = accounts[i]) => {
        const { matchId, seatNo } = seats[i];
        const handler = createProfileHandler({
          profileStore: profiles, matchResults: store, SlidingWindowRateLimiter: class {},
          resolveStakeSeat: rooms.resolveStakeSeat,
          readJsonBody: async () => ({ matchId, seatNo, action: "RESERVE_BET", amount, txId: "client-id" }),
        });
        const res = { writeHead(status) { this.status = status; }, end() {} };
        await handler({ method: "POST", headers: { "x-match-recovery-key": key } }, res,
          { apiPath: "/api/profile/economy", sessionToken: account.sessionToken });
        return res.status;
      };
      expect(await reserve(0, 9999)).toBe(403);
      expect(await reserve(0, 250, seats[1].key)).toBe(403);
      expect(await reserve(0, 250, seats[0].key, accounts[1])).toBe(403);
      for (let i = 0; i < paid; i++) {
        expect(await reserve(i)).toBe(200);
        expect(await reserve(i)).toBe(200);
        expect(profiles.getProfile({ sessionToken: accounts[i].sessionToken }).profile.cash).toBe(1250);
      }
      server.state.gameState.matchPot = 9999;
      finish();
      expect(await reserve(0)).toBe(403);
      expect((await (await recover(seats[0])).json()).matchPot).toBe(paid === 2 ? 500 : 0);
      const credits = ledger.prepare("SELECT kind, amount FROM local_reward_ledger WHERE amount > 0").all();
      expect(credits).toEqual(paid === 2 ? [{ kind: "AWARD_POT", amount: 500 }]
        : paid === 1 ? [{ kind: "REFUND_BET", amount: 250 }] : []);
    } finally { ledger.close(); profiles.close(); }
  });

  it("после сбоя SQLite восстанавливает запись с диска и не начисляет награду дважды", async () => {
    const profiles = openProfileStore(path + ".profiles");
    const account = profiles.initOrLoadProfile({ playerId: firstProfile, agentName: "Первый" });
    try {
      const create = () => createRooms({ GameRoomServer, matchResults: store, profileStore: profiles });
      const room = create().getOrCreateRoom("results-test").server;
      const adapter = room.resultStore;
      const result = decisiveResult();
      const { key, keyHash } = store.createCredentials();
      Object.assign(result.seats[0], { profileId: firstProfile, keyHash });
      const write = vi.spyOn(profiles, "recordFinalizedServerMatch");
      write.mockImplementationOnce(() => { throw new Error("SQLITE_BUSY"); });
      expect(() => adapter.finalize(result)).toThrow(expect.objectContaining({ code: "PROFILE_SYNC_PENDING" }));
      expect(store.recover(result.matchId, 0, key).profileSync).toBe("pending");
      const pending = await room.onRequest(new Request(
        `http://localhost/parties/main/match-result?matchId=${result.matchId}&seatNo=0`,
        { headers: { Authorization: `Bearer ${key}` } },
      ));
      expect(pending.status).toBe(503);
      expect(await pending.json()).toMatchObject({ code: "PROFILE_SYNC_PENDING", retryable: true });
      const res = { writeHead(status) { this.status = status; }, end(body) { this.body = JSON.parse(body); } };
      await handleMatchResult({ headers: { "x-match-recovery-key": key } }, res, {
        matchResults: store, profileStore: profiles, readJsonBody: async () => ({ matchId: result.matchId, seatNo: 0 }),
      });
      expect(res).toMatchObject({ status: 503, body: { code: "PROFILE_SYNC_PENDING", retryable: true } });
      store.close();
      store = openMatchResultStore(path);
      expect(store.pendingProfileIds()).toEqual([result.matchId]);
      const restored = create();
      const ack = vi.spyOn(store, "completeProfiles").mockImplementationOnce(() => { throw new Error("SQLITE_BUSY"); });
      restored.retryProfileWrites();
      const snapshot = () => profiles.getProfile({ sessionToken: account.sessionToken }).profile;
      const once = snapshot();
      expect(once.matchesPlayed).toBe(1);
      restored.retryProfileWrites();
      expect(ack).toHaveBeenCalledTimes(2);
      expect(store.pendingProfileIds()).toEqual([]);
      expect(snapshot()).toEqual(once);
    } finally { profiles.close(); }
  });

  it("preserves the TV result before allowing the TV session to start a new match", async () => {
    const tv = connect(0, "", "tv", "TV_DISPLAY");
    const phones = [connect(1, "", "phone-1", "CONTROLLER"), connect(2, "", "phone-2", "CONTROLLER")];
    const send = (conn, type) => server.onMessage(JSON.stringify({ type }), conn);
    const recoverySeat = (conn) => conn.packets.findLast((packet) => packet.type === "MATCH_RECOVERY");
    for (const phone of phones) send(phone, "PLAYER_READY");
    send(tv, "START_MATCH");
    const previousSeat = recoverySeat(phones[0]);

    let commitResult;
    results.mockImplementationOnce((result) => new Promise((resolve) => {
      commitResult = () => {
        finalize(result);
        resolve();
      };
    }));
    finish();
    send(tv, "TV_CONFIRM_RESTART");
    expect(recoverySeat(phones[0])).toBe(previousSeat);
    expect(rows(previousSeat.matchId).matches).toHaveLength(0);

    commitResult();
    await Promise.resolve();
    expect(server.state.status).toBe("FINISHED");
    for (const phone of phones) {
      send(phone, "TV_CONFIRM_RESTART");
      expect(phone.packets.at(-1)).toMatchObject({ type: "ACTION_REJECTED", reason: "NOT_HOST" });
    }
    send(tv, "TV_CONFIRM_RESTART");
    expect(server.state.status).toBe("PLAYING");
    expect(recoverySeat(phones[0]).matchId).not.toBe(previousSeat.matchId);
    expect(rows(previousSeat.matchId)).toMatchObject({ matches: [{ match_id: previousSeat.matchId }], jobs: [] });
    expect((await recover(previousSeat)).status).toBe(200);
  });

  it("uses the verified profile, retains it on reconnect and rechecks identity for a rematch", async () => {
    const host = connect(0);
    const guest = connect(1);
    await prepareIdentity(host, "first");
    const seats = start(host);
    const token = host.packets.findLast((m) => m.type === "AUTH_TOKEN").authToken;
    const reconnected = connect(0, token, "replacement");
    await prepareIdentity(reconnected, "second", 0);
    expect(reconnected.packets.findLast((m) => m.type === "MATCH_RECOVERY")).toEqual(seats[0]);
    finish();
    expect(store.recover(seats[0].matchId, 0, seats[0].key).seatCount).toBe(2);
    expect((await (await recover(seats[0])).json()).seat.profileId).toBe(firstProfile);
    expect(results.mock.calls[0][0]).toMatchObject({ format: "standalone_online", startedAt: expect.any(String) });

    await prepareIdentity(reconnected, "second");
    server.onMessage(JSON.stringify({ type: "REQUEST_RESTART" }), guest);
    server.onMessage(JSON.stringify({ type: "CONFIRM_RESTART" }), reconnected);
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), reconnected);
    server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), guest);
    const next = reconnected.packets.findLast((m) => m.type === "MATCH_RECOVERY");
    expect(next.matchId).not.toBe(seats[0].matchId);
    finish();
    expect(results.mock.calls[1][0]).toMatchObject({ format: "standalone_rematch", matchId: next.matchId });
    expect((await (await recover(next)).json()).seat.profileId).toBe(secondProfile);
    expect((await (await recover(seats[0])).json()).seat.profileId).toBe(firstProfile);
  });

  it("ignores a verification from a superseded socket and a response that arrives after start", async () => {
    const host = connect(0);
    connect(1);
    let resolveOld, resolveLate;
    verify.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    verify.mockImplementationOnce(() => new Promise((resolve) => { resolveLate = resolve; }));
    await prepareIdentity(host, "first");
    const token = host.packets.findLast((m) => m.type === "AUTH_TOKEN").authToken;
    const reconnected = connect(0, token, "replacement");
    await prepareIdentity(reconnected, "second");
    resolveOld({ status: "verified", profileId: firstProfile, expiresAt: Date.now() + 30_000 });
    await Promise.resolve();
    server.state.readyClients = new Set(Object.keys(server.state.players));
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), reconnected);
    const seat = reconnected.packets.findLast((m) => m.type === "MATCH_RECOVERY");
    resolveLate({ status: "verified", profileId: secondProfile, expiresAt: Date.now() + 30_000 });
    await Promise.resolve();
    finish();
    expect((await (await recover(seat)).json()).seat.profileId).toBeUndefined();
  });

  it.each(["PLAYER", "CONTROLLER"])("classifies the initial ready flow using device type %s", (device) => {
    const host = connect(0, "", "host", device);
    const guest = connect(1, "", "guest", device);
    for (const socket of [host, guest]) server.onMessage(JSON.stringify({ type: "PLAYER_READY" }), socket);
    finish();
    const [result] = results.mock.calls[0];
    expect(result.format).toBe(device === "PLAYER" ? "standalone_online" : undefined);
    expect(rows(result.matchId).jobs).toEqual(device === "PLAYER" ? [{ status: "awaiting_profiles" }] : []);
  });

  it("saves guests during Auth outage and binds only the first verified claim for each seat", async () => {
    const host = connect(0);
    connect(1);
    await prepareIdentity(host, "offline");
    const [guest, otherSeat] = start(host);
    finish();
    expect((await (await recover(guest)).json()).seat.profileId).toBeUndefined();
    expect((await claim(guest, "offline")).status).toBe(503);
    expect((await claim(guest, "guest")).status).toBe(401);
    expect((await claim(guest, "first", otherSeat.key)).status).toBe(404);
    const claims = await Promise.all([claim(guest, "first"), claim(guest, "second")]);
    expect(claims.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = claims[0].status === 200 ? "first" : "second";
    const owner = winner === "first" ? firstProfile : secondProfile;
    expect(await (await claim(guest, winner)).json()).toEqual({ status: "already_bound" });
    expect((await (await recover(guest)).json()).seat.profileId).toBe(owner);
    expect((await (await recover(otherSeat)).json()).seat.profileId).toBeUndefined();

    finalize({ ...results.mock.calls[0][0], seats: results.mock.calls[0][0].seats.map((seat) => ({
      ...seat, profileId: owner === firstProfile ? secondProfile : firstProfile,
    })) });
    const reopened = openMatchResultStore(path);
    try {
      expect(reopened.recover(guest.matchId, guest.seatNo, guest.key).seat.profileId).toBe(owner);
      expect(reopened.recover(otherSeat.matchId, otherSeat.seatNo, otherSeat.key).seat.profileId).toBeUndefined();
    } finally {
      reopened.close();
    }
  });

  it("opens a pre-binding SQLite database and can claim a legacy guest seat", () => {
    const path = resolve(mkdtempSync(resolve(directory, "legacy-")), "results.sqlite");
    const db = new DatabaseSync(path);
    const key = store.createCredentials();
    const { format, startedAt, ...result } = decisiveResult();
    result.seats[0].keyHash = key.keyHash;
    try {
      db.exec("CREATE TABLE match_results (match_id TEXT PRIMARY KEY, result TEXT NOT NULL)");
      db.prepare("INSERT INTO match_results VALUES (?, ?)").run(result.matchId, JSON.stringify(result));
    } finally {
      db.close();
    }
    const migrated = openMatchResultStore(path);
    try {
      const { seat } = migrated.recover(result.matchId, 0, key.key);
      expect(seat).toMatchObject({ outcome: "win" });
      expect(seat.profileId).toBeUndefined();
      expect(migrated.claim(result.matchId, 0, key.key, firstProfile)).toBe("bound");
      expect(migrated.recover(result.matchId, 0, key.key).seat.profileId).toBe(firstProfile);
    } finally {
      migrated.close();
    }
  });

  it("commits both seats and the queue before sending the technical result", async () => {
    const host = connect(0);
    connect(1);
    const seats = start(host);
    expect(seats[0].matchId).toBe(seats[1].matchId);
    expect(seats.map((seat) => seat.seatNo)).toEqual([0, 1]);

    results.mockImplementationOnce((result) => {
      finalize(result);
      expect(host.packets.some((m) => m.type === "MATCH_OVER")).toBe(false);
      // Read from an independent process before any final packet can be sent.
      const output = execFileSync(process.execPath, ["--input-type=module", "-e", `
        import { openMatchResultStore } from './server-match-results.mjs';
        const store = openMatchResultStore(process.argv[1]);
        console.log(JSON.stringify(JSON.parse(process.argv[2]).map(
          seat => store.recover(seat.matchId, seat.seatNo, seat.key).seat.outcome
        )));
        store.close();
      `, path, JSON.stringify(seats)], { encoding: "utf8" });
      expect(JSON.parse(output)).toEqual(["win", "loss"]);
    });
    server.state.players["player-1"].isDisconnected = true;
    server.handleIndividualGraceTimeout("player-1");
    expect(host.packets.some((m) => m.type === "MATCH_OVER")).toBe(true);
    const first = await (await recover(seats[0])).json();
    expect(first).toMatchObject({ reason: "OPPONENT_ABANDONED", seat: { outcome: "win" } });
    expect(first.seat).not.toHaveProperty("keyHash");
    expect((await recover(seats[1], seats[0].key)).status).toBe(404);
    expect((await recover({ ...seats[0], seatNo: 17 })).status).toBe(404);
  });

  it("preserves the first winner and seat outcomes when the same match is finalized again", () => {
    const first = decisiveResult();
    const { matchId } = first;
    store.finalize(first);
    store.finalize({
      ...first,
      winnerRole: "DETECTIVE",
      seats: [
        { ...first.seats[0], outcome: "loss" },
        { ...first.seats[1], outcome: "win" },
      ],
    });

    expect(rows(matchId)).toEqual({
      matches: [{ match_id: matchId }],
      jobs: [{ status: "awaiting_profiles" }],
    });
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      const { result } = db.prepare("SELECT result FROM match_results WHERE match_id = ?").get(matchId);
      expect(JSON.parse(result)).toEqual(first);
    } finally {
      db.close();
    }
  });

  it("rolls back the result and bound seat when inserting the delivery job fails", () => {
    const result = decisiveResult();
    result.seats[0].profileId = firstProfile;
    const { matchId } = result;
    const db = new DatabaseSync(path);
    try {
      db.exec(`
        CREATE TRIGGER fail_job
        BEFORE INSERT ON match_sync_jobs
        WHEN EXISTS (
          SELECT 1 FROM match_seat_owners WHERE match_id = NEW.match_id AND seat_no = 0
        )
        BEGIN
          SELECT RAISE(ABORT, 'job insert failed');
        END;
      `);

      expect(() => store.finalize(result)).toThrow("job insert failed");
      expect(rows(matchId)).toEqual({ matches: [], jobs: [] });
      expect(db.prepare("SELECT count(*) AS total FROM match_seat_owners WHERE match_id = ?").get(matchId).total).toBe(0);

      db.exec("DROP TRIGGER fail_job");
      store.finalize(result);
      expect(rows(matchId)).toEqual({
        matches: [{ match_id: matchId }],
        jobs: [{ status: "awaiting_profiles" }],
      });
    } finally {
      db.close();
    }
  });

  it("prefers existing legacy storage until a database appears in the root", () => {
    const root = mkdtempSync(resolve(directory, "legacy-"));
    const legacy = resolve(root, ".match-data");
    mkdirSync(legacy);
    new DatabaseSync(resolve(legacy, "dossier.sqlite")).close();
    expect(resolveDataDir(root, "dossier.sqlite")).toBe(legacy);
    new DatabaseSync(resolve(root, "results.sqlite")).close();
    expect(resolveDataDir(root)).toBe(root);
    expect(resolveDataDir(root, "dossier.sqlite")).toBe(legacy);
  });

  it.each([2, 3, 4, 5, 6, 7, 8, 9])("восстанавливает %i мест после общего разрыва без старых таймеров", count => {
    const host = connect(0);
    if (count > 2) server.state.mode = "SECRET_SERVICE";
    for (let i = 1; i < count; i++) connect(i);
    start(host);
    const original = players.slice();
    const tokens = original.map(conn => conn.packets.findLast(m => m.type === "AUTH_TOKEN").authToken);
    for (const conn of original) {
      server.onClose(conn);
      server.onClose(conn);
    }
    expect(server.dualDisconnectTimer).not.toBeNull();
    expect(server.disconnectTimers.size).toBe(0);
    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS - 500);
    for (let i = count - 1; i >= 0; i--) {
      connect(i, tokens[i], "back-" + i);
      server.onClose(original[i]);
      expect(server.disconnectTimers.size).toBe(i);
    }
    vi.advanceTimersByTime(1100);
    expect(server.dualDisconnectTimer).toBeNull();
    expect(server.state.status).toBe("PLAYING");
    expect(results).not.toHaveBeenCalled();
    server.dispose();
    server.dispose();
    expect(server.seats.size).toBe(0);
    expect(server.state.gameState).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("закрывает обе базы при ошибках очистки и исключает секреты из журнала", () => {
    const fail = () => { throw new Error("secret-token"); };
    const rooms = new Map([["private-room", { cleanupTimer: setTimeout(fail, 50), server: { dispose: fail } }]]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const close = vi.fn();
    expect(closeResources(rooms, { close: fail }, { close })).toBe(false);
    expect(close).toHaveBeenCalledOnce();
    expect(rooms.size).toBe(0);
    vi.advanceTimersByTime(100);
    expect(log.mock.calls.map(([line]) => JSON.parse(line).event)).toEqual(["ROOM_DISPOSE_FAILED", "RESULTS_CLOSE_FAILED"]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret-token|private-room/);
    store.close();
    expect(() => store.checkStorage()).toThrow();
    expect(() => store.close()).not.toThrow();
  });

  it("keeps agent indices without a store and reports remaining disconnects", async () => {
    server.resultStore = undefined;
    const host = connect(0);
    server.state.mode = "SECRET_SERVICE";
    connect(1);
    const third = connect(2);
    const fourth = connect(3);
    start(host);
    const token = third.packets.findLast(m => m.type === "AUTH_TOKEN").authToken;
    server.onClose(third);
    server.onClose(fourth);
    connect(2, token, "new-third");
    await vi.advanceTimersByTimeAsync(1);
    expect(server.playerIndex("new-third")).toBe(2);
    expect(server.playerIndex("player-3")).toBe(3);
    expect(host.packets.findLast(m => m.type === "PLAYER_RECONNECTED")).toMatchObject({ connected: false });
  });

  it("skips departed agents and settles the original seats for the survivor", () => {
    const host = connect(0);
    server.state.mode = "SECRET_SERVICE";
    const second = connect(1);
    connect(2);
    start(host);
    const leave = conn => server.onMessage(JSON.stringify({ type: "PLAYER_LEFT_EXPLICIT" }), conn);
    leave(host);
    expect(server.state.status).toBe("PLAYING");
    expect(server.state.players["player-1"].isHost).toBe(true);
    expect(server.state.gameState.activeSpyIndex).toBe(1);
    expect(server.state.gameState.spies[0].secretId).toBe("");
    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS * 2);
    expect(server.state.gameState.activeSpyIndex).toBe(1);
    leave(second);
    expect(results.mock.calls[0][0].seats.map(s => s.outcome)).toEqual(["loss", "loss", "win"]);
  });

  it("does not award flawless after a false accusation, and counts only shifts", () => {
    const host = connect(0);
    connect(1);
    start(host);
    server.finishMatch({ ...server.state.gameState, falseAccusations: 1, shiftsCount: 2,
      turnCount: 8, winner: "DETECTIVE" }, "GAME_COMPLETED", () => {});
    expect(results.mock.calls[0][0].seats.find(s => s.outcome === "win"))
      .toMatchObject({ isFlawless: false, shiftsCount: 2 });
  });

  it("only connected agents win when two of three time out", () => {
    const host = connect(0);
    server.state.mode = "SECRET_SERVICE";
    const second = connect(1);
    connect(2);
    start(host);
    server.onClose(host);
    server.onClose(second);
    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS);
    expect(results.mock.calls[0][0].seats.map(s => s.outcome)).toEqual(["loss", "loss", "win"]);
  });

  it("stops background retries on persistent SQLITE_FULL", async () => {
    const host = connect(0);
    connect(1);
    start(host);
    results.mockRejectedValue(new Error("SQLITE_FULL"));
    finish();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(results).toHaveBeenCalledTimes(8);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(results).toHaveBeenCalledTimes(8);
  });

  it("releases the room after three retries and delivers the original result after disposal", async () => {
    const host = connect(0);
    connect(1);
    const [seat] = start(host);
    results.mockRejectedValue(new Error("storage offline"));
    const publish = vi.fn();
    server.finishMatch({ ...server.state.gameState, winner: "KILLER" }, "GAME_COMPLETED", publish);
    await vi.advanceTimersByTimeAsync(6999);
    expect(server.hasPendingResult).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(server.hasPendingResult).toBe(false);
    expect(server.state.status).toBe("FINISHED");
    expect(results).toHaveBeenCalledTimes(4);
    server.dispose();
    results.mockImplementation(finalize);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(results).toHaveBeenCalledTimes(5);
    expect(results.mock.calls[4][0]).toBe(results.mock.calls[0][0]);
    expect(rows(seat.matchId).matches).toHaveLength(1);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("withholds annulment while the durable write fails, then retries the original result", async () => {
    const host = connect(0);
    connect(1);
    const seats = start(host);
    results.mockImplementationOnce(() => { throw new Error("temporary write failure"); });
    for (const player of Object.values(server.state.players)) player.isDisconnected = true;
    server.handleDualDisconnectTimeout();
    expect(host.packets.some((m) => m.type === "MATCH_ANNULLED")).toBe(false);
    expect((await recover(seats[0])).status).toBe(404);
    vi.advanceTimersByTime(1000);
    expect(host.packets.some((m) => m.type === "MATCH_ANNULLED")).toBe(true);
    expect((await (await recover(seats[1])).json()).seat.outcome).toBe("annulled");
    expect(results.mock.calls[0][0]).toBe(results.mock.calls[1][0]);
  });

  it("passes the turn without writing a result or jobs when the turn timer expires", async () => {
    const host = connect(0);
    connect(1);
    const seats = start(host);
    expect(server.state.gameState.currentTurn).toBe("KILLER");
    vi.advanceTimersByTime(TURN_TIME_LIMIT_MS);
    expect(server.state.status).toBe("PLAYING");
    expect(server.state.gameState.currentTurn).toBe("DETECTIVE");
    expect(server.state.gameState.winner).toBeFalsy();
    expect(results).not.toHaveBeenCalled();
    expect(rows(seats[0].matchId)).toEqual({ matches: [], jobs: [] });
    expect((await recover(seats[0])).status).toBe(404);
  });

  it("commits one result and one delivery job when the reconnect deadline expires", async () => {
    const host = connect(0);
    const guest = connect(1);
    const seats = start(host);
    const [{ matchId }] = seats;
    players.splice(players.indexOf(guest), 1);
    server.onClose(guest);
    vi.advanceTimersByTime(DISCONNECT_GRACE_PERIOD_MS - 1);
    expect(server.state.status).toBe("PLAYING");
    expect(rows(matchId)).toEqual({ matches: [], jobs: [] });

    vi.advanceTimersByTime(1);
    expect(server.state.status).toBe("FINISHED");
    expect(results).toHaveBeenCalledOnce();
    expect(rows(matchId)).toEqual({
      matches: [{ match_id: matchId }],
      jobs: [{ status: "awaiting_profiles" }],
    });
    expect(host.packets.findLast((packet) => packet.type === "MATCH_OVER")?.reason).toBe("OPPONENT_ABANDONED");
    const recovered = await Promise.all(seats.map(async (seat) => (await recover(seat)).json()));
    expect(recovered.map(({ seat }) => seat.outcome)).toEqual(["win", "loss"]);
  });

  it("retains credentials on rebind and generates another UUID in a new room", () => {
    const host = connect(0);
    const guest = connect(1);
    const seats = start(host);
    const token = guest.packets.findLast((packet) => packet.type === "AUTH_TOKEN").authToken;
    const rebound = connect(1, token, "guest-reconnected");
    expect(rebound.packets.findLast((packet) => packet.type === "MATCH_RECOVERY")).toEqual(seats[1]);

    server.close();
    players = [];
    server = new GameRoomServer({ id: "results-new-room", getConnections: () => players }, store);
    const newHost = connect(0);
    connect(1);
    expect(start(newHost)[0].matchId).not.toBe(seats[0].matchId);
  });
});
