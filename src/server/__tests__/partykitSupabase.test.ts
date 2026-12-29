import { describe, expect, it, vi } from "vitest";
import GameRoomServer from "../index";
import {
  createPartykitSupabaseIdentityVerifier,
  createPartykitSupabaseMatchStore,
  resolvePartykitSupabaseEnv,
  sha256Hex,
} from "../partykitSupabase";
import type { MatchResult } from "../matchResults";

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.signature`;
}

describe("PartyKit Edge Supabase adapters", () => {
  const anonKey = makeJwt({ role: "anon" });
  const serviceKey = makeJwt({ role: "service_role" });
  const supabaseUrl = "https://example-project.supabase.co";
  const profile0 = "11111111-1111-4111-8111-111111111111";
  const profile1 = "22222222-2222-4222-8222-222222222222";

  it("разрешает VITE_* только для публичной проверки личности", () => {
    const resolved = resolvePartykitSupabaseEnv({
      VITE_SUPABASE_URL: `${supabaseUrl}/`,
      VITE_SUPABASE_ANON_KEY: anonKey,
      SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    });
    expect(resolved).toEqual({
      url: supabaseUrl,
      publicKey: anonKey,
      serviceRoleKey: undefined,
    });
  });

  it("сериализует 64 финализации и спор за место, повторяет доставку после перезапуска", async () => {
    vi.useFakeTimers();
    try {
      const rows = new Map<string, unknown>();
      let alarm: number | null = null;
      const storage = {
        get: async <T,>(key: string) => structuredClone(rows.get(key)) as T | undefined,
        put: async (key: string, value: unknown) => { rows.set(key, structuredClone(value)); },
        delete: async (key: string) => rows.delete(key),
        list: async <T,>({ prefix }: { prefix: string }) =>
          new Map([...rows].filter(([key]) => key.startsWith(prefix))) as Map<string, T>,
        getAlarm: async () => alarm,
        setAlarm: async (time: number) => { alarm = time; },
        transaction: async <T,>(run: (tx: typeof storage) => Promise<T>): Promise<T> => run(storage),
      };
      const fetchImpl = vi.fn().mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(Response.json("already_recorded"));
      const open = () => createPartykitSupabaseMatchStore({ url: supabaseUrl, serviceRoleKey: serviceKey, storage, fetchImpl })!;
      const store = open();
      const cred = store.createCredentials();
      const result: MatchResult = {
        matchId: store.createMatchId(), format: "standalone_online", mode: "THIEF_HUNT",
        startedAt: "2026-12-09T12:00:00.000Z", finishedAt: "2026-12-09T12:01:30.000Z",
        durationSeconds: 90, reason: "GAME_COMPLETED", winnerRole: "KILLER",
        seats: [
          { seatNo: 0, role: "DETECTIVE", outcome: "loss", profileId: profile0, keyHash: store.createCredentials().keyHash },
          { seatNo: 1, role: "KILLER", outcome: "win", keyHash: cred.keyHash },
        ],
      };
      await Promise.all(Array.from({ length: 64 }, () => store.finalize(result)));
      const claims = await Promise.all([profile1, profile0].map(id => store.claim(result.matchId, 1, cred.key, id)));
      expect(claims).toEqual(["bound", "conflict"]);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(rows.size).toBe(2);
      for (const delay of [1, 1000, 2000]) {
        expect(alarm).toBe(Date.now() + delay);
        vi.advanceTimersByTime(delay);
        alarm = null;
        await open().drain();
        expect((await open().recover(result.matchId, 1, cred.key))?.seat.profileId).toBe(profile1);
      }
      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(new Set(fetchImpl.mock.calls.map(([, init]) => init.body)).size).toBe(1);
      expect(rows.size).toBe(1);
      expect(alarm).toBeNull();
      await store.finalize({ ...result, matchId: store.createMatchId(), durationSeconds: -1,
        seats: result.seats.map(s => ({ ...s, profileId: profile0 })) });
      expect(alarm).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("вычисляет стандартный SHA-256 hex без node:crypto", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
  });

  it("верифицирует JWT через /auth/v1/user (verified / guest / invalid / unavailable)", async () => {
    const validExp = Math.floor(Date.now() / 1000) + 3600;
    const expiredExp = Math.floor(Date.now() / 1000) - 60;
    const validToken = makeJwt({ sub: profile0, exp: validExp });
    const expiredToken = makeJwt({ sub: profile0, exp: expiredExp });

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === `Bearer ${validToken}`) {
        return new Response(JSON.stringify({ id: profile0.toUpperCase(), is_anonymous: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 401 });
    });

    const verify = createPartykitSupabaseIdentityVerifier({
      url: supabaseUrl,
      publicKey: anonKey,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(verify).toBeDefined();

    await expect(verify!(validToken)).resolves.toEqual({
      status: "verified",
      profileId: profile0,
      expiresAt: validExp * 1000,
    });
    await expect(verify!(expiredToken)).resolves.toEqual({ status: "invalid" });
    await expect(verify!(makeJwt({ sub: profile1, exp: validExp }))).resolves.toEqual({ status: "invalid" });

    const guestVerify = createPartykitSupabaseIdentityVerifier({
      url: supabaseUrl,
      publicKey: anonKey,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ id: profile0, is_anonymous: true }), { status: 200 })) as unknown as typeof fetch,
    });
    await expect(guestVerify!(validToken)).resolves.toEqual({ status: "guest" });

    const unavailableVerify = createPartykitSupabaseIdentityVerifier({
      url: supabaseUrl,
      publicKey: anonKey,
      fetchImpl: (async () => new Response(null, { status: 503 })) as unknown as typeof fetch,
    });
    await expect(unavailableVerify!(validToken)).resolves.toEqual({ status: "unavailable" });
  });

  it.each(["recorded", "already_recorded"])("доставляет результат через recover/claim с ответом %s", async (status) => {
    const backing = new Map<string, unknown>();
    const storage = {
      get: async <T,>(k: string) => backing.get(k) as T | undefined,
      put: async (k: string, v: unknown) => {
        backing.set(k, v);
      },
    };
    const rpcCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      rpcCalls.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? "{}")),
      });
      if (status === "already_recorded" && rpcCalls.length === 1) {
        throw new Error("Connection lost after commit");
      }
      return new Response(JSON.stringify(status), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const store = createPartykitSupabaseMatchStore({
      url: supabaseUrl,
      serviceRoleKey: serviceKey,
      storage,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(store).toBeDefined();

    const matchId = store!.createMatchId();
    const cred0 = store!.createCredentials();
    const cred1 = store!.createCredentials();
    expect(cred0.key).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const startedAt = "2026-12-09T12:00:00.000Z";
    const finishedAt = "2026-12-09T12:01:30.000Z";
    const result: MatchResult = {
      matchId,
      mode: "MANIAC_VS_OPERATIVE",
      format: "standalone_online",
      startedAt,
      finishedAt,
      durationSeconds: 90,
      reason: "GAME_COMPLETED",
      winnerRole: "DETECTIVE",
      seats: [
        { seatNo: 0, role: "DETECTIVE", keyHash: cred0.keyHash, profileId: profile0, outcome: "win" },
        { seatNo: 1, role: "KILLER", keyHash: cred1.keyHash, outcome: "loss" },
      ],
    };

    // Пока привязан только seat 0 — RPC не вызывается
    await store!.finalize(result);
    expect(rpcCalls).toHaveLength(0);

    // recover возвращает результат по ключу
    const recovered = await store!.recover(matchId, 1, cred1.key);
    expect(recovered?.matchId).toBe(matchId);
    expect(recovered?.seat.profileId).toBeUndefined();

    // claim привязывает второго игрока и автоматически доставляет RPC в Supabase
    await expect(store!.claim(matchId, 1, cred1.key, profile1)).resolves.toBe("bound");
    const attempts = status === "recorded" ? 1 : 2;
    expect(rpcCalls).toHaveLength(attempts);
    if (attempts === 2) expect(rpcCalls[1]).toEqual(rpcCalls[0]);
    expect([...backing.values()]).toContainEqual(expect.objectContaining({ delivered: true }));
    expect(rpcCalls[0].url).toBe(`${supabaseUrl}/rest/v1/rpc/record_trusted_match_result`);
    expect(rpcCalls[0].body).toMatchObject({
      p_match_id: matchId,
      p_profile_0: profile0,
      p_profile_1: profile1,
      p_winning_seat: 0,
      p_duration_seconds: 90,
    });

    // Повторный claim тем же профилем идемпотентен, другим — conflict
    await expect(store!.claim(matchId, 1, cred1.key, profile1)).resolves.toBe("already_bound");
    await expect(store!.claim(matchId, 1, cred1.key, profile0)).resolves.toBe("conflict");
    expect(rpcCalls).toHaveLength(attempts);
    for (const count of [3, 9]) {
      const profiles = Array.from({ length: count }, () => store!.createMatchId());
      await store!.finalize({ ...result, matchId: store!.createMatchId(), mode: "SECRET_SERVICE",
        seats: profiles.map((profileId, seatNo) => ({
          seatNo, profileId, keyHash: store!.createCredentials().keyHash,
          role: seatNo ? "DETECTIVE" : "KILLER", outcome: seatNo === count - 1 ? "win" : "loss",
        })) });
      expect(rpcCalls.at(-1)?.url).toBe(supabaseUrl + "/rest/v1/rpc/record_trusted_agent_result");
      expect(rpcCalls.at(-1)?.body).toMatchObject({
        p_profiles: profiles, p_outcomes: [...Array(count - 1).fill("loss"), "win"],
      });
    }
  });

  it("GameRoomServer автоматически подключает Supabase из room.env в среде PartyKit", () => {
    const room = {
      id: "partykit-cloud-room",
      env: {
        SUPABASE_URL: supabaseUrl,
        SUPABASE_ANON_KEY: anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceKey,
      },
      getConnections: () => [],
    };
    const server = new GameRoomServer(room) as unknown as {
      resultStore?: unknown;
      verifyIdentity?: unknown;
    };
    expect(server.resultStore).toBeDefined();
    expect(server.verifyIdentity).toBeDefined();
  });
});
