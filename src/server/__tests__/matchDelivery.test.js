// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openMatchResultStore } from "../../../server-match-results.mjs";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const execute = promisify(execFile);
const profiles = ["10000000-0000-0000-0000-000000000001", "10000000-0000-0000-0000-000000000002"];

describe("SQLite match delivery", () => {
  let path, store, db, keys, result;
  const job = () => db.prepare("SELECT * FROM match_sync_jobs WHERE match_id = ?").get(result.matchId);
  const claim = (seat, profile = profiles[seat]) => store.claim(result.matchId, seat, keys[seat].key, profile);
  const known = () => result.seats.forEach((seat, index) => { seat.profileId = profiles[index]; });

  beforeEach(() => {
    path = join(mkdtempSync(join(tmpdir(), "match-delivery-")), "results.sqlite");
    store = openMatchResultStore(path);
    db = new DatabaseSync(path);
    keys = [store.createCredentials(), store.createCredentials()];
    result = {
      matchId: store.createMatchId(),
      format: "standalone_online",
      mode: "MANIAC_VS_OPERATIVE",
      startedAt: "2026-12-04T10:00:00.001Z",
      finishedAt: "2026-12-04T10:01:00.002Z",
      durationSeconds: 60,
      reason: "GAME_COMPLETED",
      winnerRole: "KILLER",
      seats: [
        { seatNo: 0, role: "KILLER", outcome: "win", keyHash: keys[0].keyHash },
        { seatNo: 1, role: "DETECTIVE", outcome: "loss", keyHash: keys[1].keyHash },
      ],
    };
  });

  afterEach(() => {
    db.close();
    store.close();
  });

  it("queues all nine agents with the final seat as the sole winner", () => {
    const seats = Array.from({ length: 9 }, (_, seatNo) => ({
      seatNo, profileId: store.createMatchId(), keyHash: store.createCredentials().keyHash,
      role: seatNo ? "DETECTIVE" : "KILLER", outcome: seatNo === 8 ? "win" : "loss",
    }));
    store.finalize({ ...result, mode: "SECRET_SERVICE", winnerRole: "DETECTIVE", seats });
    expect(JSON.parse(job().payload)).toMatchObject({
      p_profiles: seats.map(s => s.profileId), p_outcomes: [...Array(8).fill("loss"), "win"],
    });
  });

  it("freezes one RPC payload for both known profiles and rejects changes", () => {
    known();
    store.finalize({ ...result, matchPot: 500 });
    const saved = job();
    expect(saved).toMatchObject({ status: "pending", attempts: 0 });
    expect(JSON.parse(saved.payload)).toEqual({
      p_match_id: result.matchId, p_format: "standalone_online", p_mode: result.mode,
      p_finish_reason: result.reason, p_started_at: result.startedAt, p_finished_at: result.finishedAt,
      p_duration_seconds: 60, p_winning_seat: 0,
      p_profile_0: profiles[0], p_role_0: "KILLER", p_outcome_0: "win",
      p_profile_1: profiles[1], p_role_1: "DETECTIVE", p_outcome_1: "loss",
    });
    expect(() => db.prepare("UPDATE match_sync_jobs SET payload = '{}' WHERE match_id = ?")
      .run(result.matchId)).toThrow("payload is immutable");
    expect(() => db.prepare("INSERT OR REPLACE INTO match_sync_jobs (match_id, status, payload) VALUES (?, 'pending', '{}')")
      .run(result.matchId)).toThrow("payload is immutable");
    store.finalize({ ...result, format: "standalone_rematch" });
    expect(claim(1)).toBe("already_bound");
    expect(claim(1, profiles[0])).toBe("conflict");
    expect(job()).toEqual(saved);
  });

  it.each([0, 1])("waits for all guest seats with %s initially known profile", (knownCount) => {
    if (knownCount) result.seats[0].profileId = profiles[0];
    store.finalize(result);
    expect(job()).toMatchObject({ status: "awaiting_profiles", payload: null });
    expect(claim(0)).toBe(knownCount ? "already_bound" : "bound");
    expect(store.acquireDelivery()).toBeNull();
    expect(claim(1, profiles[0])).toBe("bound");
    expect(job().status).toBe("pending");
    expect(JSON.parse(job().payload)).toMatchObject({ p_profile_0: profiles[0], p_profile_1: profiles[0] });
  });

  it("queues a draw and its rematch separately", () => {
    known();
    result.reason = "TIE_BREAK_DRAW";
    result.winnerRole = "DRAW";
    result.seats.forEach((seat) => { seat.outcome = "draw"; });
    store.finalize(result);
    const rematchId = store.createMatchId();
    store.finalize({ ...result, matchId: rematchId, format: "standalone_rematch" });
    expect(JSON.parse(job().payload)).toMatchObject({ p_winning_seat: null, p_outcome_0: "draw", p_outcome_1: "draw" });
    const rematch = db.prepare("SELECT payload FROM match_sync_jobs WHERE match_id = ?").get(rematchId);
    expect(JSON.parse(rematch.payload)).toMatchObject({ p_match_id: rematchId, p_format: "standalone_rematch" });
  });

  it.each([
    { winnerRole: null, reason: "DRAW_DISCONNECT" },
    { format: "pass_and_play" },
    { startedAt: undefined },
    { startedAt: "2026-12-04" },
    { format: undefined },
  ])("keeps local-only results recoverable after both seats are bound (%j)", (overrides) => {
    store.finalize({ ...result, ...overrides });
    expect(claim(0)).toBe("bound");
    expect(claim(1)).toBe("bound");
    expect(job()).toBeUndefined();
    expect(store.recover(result.matchId, 0, keys[0].key).seat.profileId).toBe(profiles[0]);
  });

  it("archives old per-seat jobs without changing the historical result or promoting it", () => {
    const legacyPath = join(mkdtempSync(join(tmpdir(), "match-delivery-legacy-")), "results.sqlite");
    const legacy = new DatabaseSync(legacyPath);
    const { startedAt, format, ...oldResult } = result;
    const raw = JSON.stringify(oldResult);
    try {
      legacy.exec(`
        CREATE TABLE match_results (match_id TEXT PRIMARY KEY, result TEXT NOT NULL);
        CREATE TABLE match_sync_jobs (match_id TEXT NOT NULL REFERENCES match_results(match_id),
          seat_no INTEGER NOT NULL, status TEXT NOT NULL, PRIMARY KEY (match_id, seat_no));
      `);
      legacy.prepare("INSERT INTO match_results VALUES (?, ?)").run(result.matchId, raw);
      legacy.prepare("INSERT INTO match_sync_jobs VALUES (?, 0, 'pending'), (?, 1, 'awaiting_profile')")
        .run(result.matchId, result.matchId);
      for (let i = 0; i < 2; i++) {
        const reopened = openMatchResultStore(legacyPath);
        try {
          expect(reopened.claim(result.matchId, i, keys[i].key, profiles[i])).toBe("bound");
          expect(reopened.acquireDelivery()).toBeNull();
        } finally {
          reopened.close();
        }
      }
      expect(legacy.prepare("SELECT result FROM match_results").get().result).toBe(raw);
      expect(legacy.prepare("SELECT count(*) AS total FROM match_sync_jobs_legacy").get().total).toBe(2);
    } finally {
      legacy.close();
    }
  });

  it("rolls back the second claim if payload preparation fails", () => {
    result.seats[0].profileId = profiles[0];
    store.finalize(result);
    db.exec(`
      CREATE TRIGGER fail_freeze BEFORE UPDATE OF payload ON match_sync_jobs
      BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END;
    `);
    expect(() => claim(1)).toThrow("fixture write failure");
    expect(job()).toMatchObject({ status: "awaiting_profiles", payload: null });
    expect(store.recover(result.matchId, 1, keys[1].key).seat.profileId).toBeUndefined();
    db.exec("DROP TRIGGER fail_freeze");
    expect(claim(1)).toBe("bound");
    expect(job().status).toBe("pending");
  });

  it("gives a lease to one of two processes, recovers after exit and rejects its stale acknowledgement", async () => {
    known();
    store.finalize(result);
    const now = job().next_attempt_at;
    const acquireInProcess = async () => {
      const { stdout } = await execute(process.execPath, ["--input-type=module", "-e", `
        import { openMatchResultStore } from './server-match-results.mjs';
        const store = openMatchResultStore(process.argv[1]);
        process.stdout.write(JSON.stringify(store.acquireDelivery(Number(process.argv[2]))), () => process.exit(0));
      `, path, String(now)]);
      return JSON.parse(stdout);
    };
    const leases = await Promise.all([acquireInProcess(), acquireInProcess()]);
    expect(leases.filter(Boolean)).toHaveLength(1);
    const [lease] = leases.filter(Boolean);
    const restart = openMatchResultStore(path);
    try {
      expect(restart.acquireDelivery(lease.leaseExpiresAt - 1)).toBeNull();
      const reclaimed = restart.acquireDelivery(lease.leaseExpiresAt);
      expect(reclaimed).toMatchObject({ attempts: 2, payload: lease.payload });
      expect(reclaimed.leaseToken).not.toBe(lease.leaseToken);
      expect(restart.completeDelivery(result.matchId, lease.leaseToken, { status: "delivered" },
        lease.leaseExpiresAt)).toBe(false);
      expect(restart.completeDelivery(result.matchId, reclaimed.leaseToken, { status: "delivered" },
        lease.leaseExpiresAt)).toBe(true);
      expect(job()).toMatchObject({ status: "delivered", last_attempt_at: lease.leaseExpiresAt,
        delivered_at: lease.leaseExpiresAt, attempts: 2 });
      expect(restart.acquireDelivery(reclaimed.leaseExpiresAt)).toBeNull();
    } finally {
      restart.close();
    }
  });

  it("schedules retries, keeps safe error details and preserves the local result after permanent failure", () => {
    known();
    store.finalize(result);
    const now = job().next_attempt_at;
    const lease = store.acquireDelivery(now);
    expect(store.completeDelivery(result.matchId, lease.leaseToken, {
      status: "retryable_error", errorCode: "NETWORK_TIMEOUT", nextAttemptAt: now + 100,
    }, now)).toBe(true);
    expect(job()).toMatchObject({ status: "retryable_error", last_error_code: "NETWORK_TIMEOUT",
      last_error_message: "Temporary delivery failure", next_attempt_at: now + 100 });
    expect(store.acquireDelivery(now + 99)).toBeNull();
    const retry = store.acquireDelivery(now + 100);
    expect(retry).toMatchObject({ attempts: 2, payload: lease.payload });
    expect(store.completeDelivery(result.matchId, retry.leaseToken, {
      status: "permanent_error", errorCode: "23505", message: "private token",
    }, now + 100)).toBe(true);
    expect(job()).toMatchObject({ status: "permanent_error", last_error_code: "23505",
      last_error_message: "Permanent delivery failure", delivered_at: null });
    expect(store.acquireDelivery(retry.leaseExpiresAt)).toBeNull();
    expect(store.recover(result.matchId, 1, keys[1].key).seat.outcome).toBe("loss");
  });
});
