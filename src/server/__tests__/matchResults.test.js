// @vitest-environment node
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openMatchResultStore } from "../../../server-match-results.mjs";
import GameRoomServer, { DISCONNECT_GRACE_PERIOD_MS } from "../index";
import { TURN_TIME_LIMIT_MS } from "../../constants/gameRules";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const directory = resolve(".match-data");
mkdirSync(directory, { recursive: true });

describe("Standalone match results", () => {
  let store, server, path, players, results, finalize;
  const connect = (index, token = "", clientId = `player-${index}`) => {
    const packets = [];
    const conn = { id: `socket-${clientId}`, send: (packet) => packets.push(JSON.parse(packet)), close() {}, packets };
    players.push(conn);
    const url = new URL("http://localhost/party/results-test");
    url.search = new URLSearchParams({ clientId, isHost: String(index === 0), nickname: `Agent ${index}`, authToken: token });
    server.onConnect(conn, { request: new Request(url) });
    return conn;
  };
  const start = (host) => {
    server.onMessage(JSON.stringify({ type: "START_MATCH" }), host);
    return players.slice(0, 2).map((p) => p.packets.findLast((m) => m.type === "MATCH_RECOVERY"));
  };
  const recover = (seat, key = seat.key) => {
    const url = `http://localhost/parties/main/match-result?matchId=${seat.matchId}&seatNo=${seat.seatNo}`;
    return server.onRequest(new Request(url, { headers: { Authorization: `Bearer ${key}` } }));
  };
  const rows = (matchId) => {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      return {
        matches: db.prepare("SELECT match_id FROM match_results WHERE match_id = ?").all(matchId),
        jobs: db.prepare("SELECT seat_no FROM match_sync_jobs WHERE match_id = ? ORDER BY seat_no").all(matchId),
      };
    } finally {
      db.close();
    }
  };
  const decisiveResult = () => ({
    matchId: store.createMatchId(),
    mode: "MANIAC_VS_OPERATIVE",
    finishedAt: new Date().toISOString(),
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
    server = new GameRoomServer({ id: "results-test", getConnections: () => players }, store);
  });

  afterEach(() => {
    server.close();
    vi.clearAllTimers();
    vi.useRealTimers();
    store.close();
    vi.restoreAllMocks();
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
      jobs: [{ seat_no: 0 }, { seat_no: 1 }],
    });
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      const { result } = db.prepare("SELECT result FROM match_results WHERE match_id = ?").get(matchId);
      expect(JSON.parse(result)).toEqual(first);
    } finally {
      db.close();
    }
  });

  it("rolls back the result and first job when inserting the second job fails", () => {
    const result = decisiveResult();
    const { matchId } = result;
    const db = new DatabaseSync(path);
    try {
      db.exec(`
        CREATE TRIGGER fail_second_job
        BEFORE INSERT ON match_sync_jobs
        WHEN NEW.seat_no = 1 AND EXISTS (
          SELECT 1 FROM match_sync_jobs WHERE match_id = NEW.match_id AND seat_no = 0
        )
        BEGIN
          SELECT RAISE(ABORT, 'second job insert failed');
        END;
      `);

      expect(() => store.finalize(result)).toThrow("second job insert failed");
      expect(rows(matchId)).toEqual({ matches: [], jobs: [] });

      db.exec("DROP TRIGGER fail_second_job");
      store.finalize(result);
      expect(rows(matchId)).toEqual({
        matches: [{ match_id: matchId }],
        jobs: [{ seat_no: 0 }, { seat_no: 1 }],
      });
    } finally {
      db.close();
    }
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

  it("commits one result and two seat jobs when the reconnect deadline expires", async () => {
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
      jobs: [{ seat_no: 0 }, { seat_no: 1 }],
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
