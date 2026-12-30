// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useProfile } from "../useProfile";
import { safeLocalStorage } from "../../utils/storage";
import * as gateways from "../../config/gatewaySession";
import { claimGuestMatch, recoverPendingMatches } from "../../utils/matchRecovery";

it("повторяет открытие IndexedDB после блокировки и ошибок", async () => {
  const close = vi.fn();
  const request = { onblocked: null as (() => void) | null, onsuccess: null as (() => void) | null, result: { close } };
  const open = vi.fn().mockImplementationOnce(() => {
    queueMicrotask(() => request.onblocked?.());
    return request;
  }).mockImplementation(() => { throw new Error("offline"); });
  vi.stubGlobal("indexedDB", { open });
  try {
    await expect(recoverPendingMatches()).rejects.toThrow("blocked");
    request.onsuccess?.();
    expect(close).toHaveBeenCalledOnce();
    await expect(recoverPendingMatches()).rejects.toThrow("offline");
    await expect(recoverPendingMatches()).rejects.toThrow("offline");
    expect(open).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("очищает очередь Amvera, сохраняет историю и опрашивает только выбранный шлюз", async () => {
  const fly = "https://detective-game.fly.dev";
  const backup = "https://detective-game-server.ilyushinslava.workers.dev";
  const old = "https://detective-ilyushinslava.mia0.amvera.tech";
  const seat = { seatNo: 0, guest: true, key: "secret" };
  const rows = new Map([old, "broken", fly, backup, window.location.origin, fly + ":444"].map(endpoint =>
    [endpoint + ":0", { ...seat, endpoint, matchId: endpoint }] as const));
  const history = { ...seat, endpoint: old, matchId: "done", result: { seat: {} }, claimPending: true };
  rows.set("done:0", history);
  const expired = { ...seat, endpoint: fly, matchId: "expired", savedAt: Date.now() - 7 * 86400000 };
  rows.set("expired:0", expired);
  const db = {
    transaction() {
      const request = { result: [...rows.values()], onsuccess: null as (() => void) | null };
      const tx = {
        objectStore: () => ({
          getAll: () => request,
          delete: (key: string) => rows.delete(key),
          put: (row: typeof history, key: string) => rows.set(key, row),
        }),
        oncomplete: null as (() => void) | null,
      };
      queueMicrotask(() => { request.onsuccess?.(); tx.oncomplete?.(); });
      return tx;
    },
  };
  const open = { result: db, onsuccess: null as (() => void) | null };
  vi.stubGlobal("indexedDB", { open: () => {
    queueMicrotask(() => open.onsuccess?.());
    return open;
  } });
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
  vi.stubGlobal("fetch", fetchMock);
  const endpoints = vi.spyOn(gateways, "resolveGatewayEndpoints");
  try {
    for (const origin of [fly, backup, window.location.origin]) {
      const { protocol, host } = new URL(origin);
      endpoints.mockReturnValue({ httpProtocol: protocol, wsProtocol: "wss:", host });
      await recoverPendingMatches();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const url = fetchMock.mock.calls[0][0] as URL;
      expect(url.origin).toBe(origin);
      expect(url.searchParams.get("matchId")).toBe(origin);
      expect(url.searchParams.get("poll")).toBe("1");
      fetchMock.mockClear();
    }
    expect(rows.has("expired:0")).toBe(false);
    expect(rows.has(old + ":0")).toBe(false);
    expect(rows.has("broken:0")).toBe(false);
    expect(rows.get("done:0")).toEqual({ ...history, claimPending: false });
    expect(await claimGuestMatch("done", 0, "token")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    endpoints.mockRestore();
    vi.unstubAllGlobals();
  }
});

const mocks = vi.hoisted(() => ({
  owner: "account-a",
  history: vi.fn(),
  rpc: vi.fn(),
  insert: vi.fn(),
  profile: vi.fn(),
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({
    session: mocks.owner ? { user: { id: mocks.owner } } : null,
    isCloudConnected: true,
  }),
}));

vi.mock("../../lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: mocks.rpc,
    from(table: string) {
      let owner: string;
      const query = {
        select: () => query,
        eq: (_: string, value: string) => { owner = value; return query; },
        order: () => query,
        maybeSingle: async () => ({ data: mocks.profile(owner), error: null }),
        insert: mocks.insert,
        range: (start: number, end: number) => mocks.history(owner, start, end),
      };
      return table === "profiles" || table === "match_participants" ? query : undefined;
    },
  },
}));

const participant = (id: string, seat_no: number | null, mmr_delta = 25) => ({
  id,
  match_id: "match-1",
  seat_no,
  role: "DETECTIVE",
  is_winner: true,
  mmr_delta,
  created_at: "2026-12-01T10:00:00Z",
  matches: { mode: "MANIAC_VS_OPERATIVE", winner_role: "DETECTIVE", duration_seconds: 90 },
});

beforeEach(() => {
  safeLocalStorage.clear();
  mocks.owner = "account-a";
  mocks.rpc.mockClear();
  mocks.insert.mockResolvedValue({ error: null });
  mocks.profile.mockReturnValue(null);
  mocks.history.mockResolvedValue({ data: [], error: null });
});

describe("Изоляция и объединение истории в профиле", () => {
  it("архивирует исходный профиль и сохраняет офлайн-результат без облачной записи", async () => {
    const legacy = { id: "ambiguous", cash: 9000, xp: 900, recentMatches: [{ id: "legacy" }] };
    localStorage.setItem("crime_city_profile", JSON.stringify(legacy));
    const { result } = renderHook(useProfile);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(JSON.parse(localStorage.getItem("crime_city_profile:archive")!)).toEqual(legacy);
    expect(result.current.profile.cash).toBe(1500);
    expect(result.current.profile.xp).toBe(0);
    expect(result.current.profile.recentMatches).toEqual([]);

    await act(async () => {
      await result.current.recordMatchResult(true, {
        matchId: "offline",
        winnerRole: "DETECTIVE",
        role: "DETECTIVE",
      });
      await result.current.recordMatchResult(true, { matchId: "online", isOnline: true });
    });
    expect(result.current.profile.recentMatches?.map(match => match.id)).toEqual(["offline"]);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.insert).toHaveBeenCalledWith({
      id: "account-a", agent_name: expect.any(String), avatar_id: "c1",
    });
  });

  it("объединяет два места и старые UUID, переживает пустую выборку и восстанавливает сеть", async () => {
    mocks.history.mockResolvedValue({ data: [
      participant("old-1", null), participant("old-2", null),
      participant("seat-0", 0), participant("seat-1", 1),
    ], error: null });
    const { result } = renderHook(useProfile);
    await waitFor(() => expect(result.current.profile.recentMatches).toHaveLength(4));

    mocks.history.mockResolvedValue({ data: [], error: null });
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(result.current.profile.recentMatches).toHaveLength(4);

    mocks.history.mockResolvedValue({ error: new Error("offline") });
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(result.current.profile.recentMatches).toHaveLength(4);
    expect(result.current.error).toBe("offline");

    mocks.history.mockResolvedValue({ data: [participant("confirmed", 0, 0)], error: null });
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(result.current.profile.recentMatches).toHaveLength(4);
    expect(result.current.profile.recentMatches?.find(match => match.seatNo === 0)).toMatchObject({
      id: "confirmed", mmrDelta: 0,
    });
  });

  it("не превращает ничью и два места одного профиля в поражения", async () => {
    mocks.profile.mockReturnValue({
      id: "account-a", agent_name: "Агент 1", avatar_id: "c1", cash: 1500, xp: 0,
      mmr: 1000, level: 1, rank: "Стажёр", matches_played: 2, wins_detective: 0, wins_maniac: 0,
    });
    mocks.history.mockResolvedValue({ data: [
      { ...participant("self-win", 0), outcome: "win" },
      { ...participant("self-loss", 1), outcome: "loss" },
      { ...participant("draw", 0), match_id: "match-2", outcome: "draw" },
    ], error: null });
    const { result } = renderHook(useProfile);
    await waitFor(() => expect(result.current.profile.recentMatches).toHaveLength(3));
    expect(result.current.profile).toMatchObject({
      matchesPlayed: 2, cash: 1500, xp: 0, mmr: 1000, stats: { wins: 0, losses: 0 },
    });
  });

  it("не показывает чужие результаты при смене аккаунта и выходе в гостя", async () => {
    mocks.history.mockImplementation(async owner => ({
      data: owner === "account-a" ? [participant("account-a-match", 0)] : [],
      error: null,
    }));
    const { result, rerender } = renderHook(useProfile);
    await waitFor(() => expect(result.current.profile.recentMatches).toHaveLength(1));

    mocks.owner = "account-b";
    rerender();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.profile.recentMatches).toEqual([]);

    mocks.owner = "";
    rerender();
    expect(result.current.profile.recentMatches).toEqual([]);

    mocks.owner = "account-a";
    rerender();
    expect(result.current.profile.recentMatches?.[0]?.id).toBe("account-a-match");
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });
});

describe("Начисления восстановленного матча", () => {
  const match = {
    matchId: "match-1",
    mode: "MANIAC_VS_OPERATIVE",
    finishedAt: "2026-12-04T10:00:00Z",
    durationSeconds: 100,
    reason: "GAME_COMPLETED",
    winnerRole: "KILLER",
    matchPot: 500,
    seat: { seatNo: 0, role: "KILLER", outcome: "win" as const },
  };

  it("вычисляет банк из сохранённого итога при каждом чтении", async () => {
    const { applyRecoveredRewards } = await import("../../utils/matchRecovery");
    mocks.owner = "";
    const { result } = renderHook(useProfile);
    const base = result.current.profile;
    const first = applyRecoveredRewards(base, [match], false);
    const second = applyRecoveredRewards(base, [match], false);
    expect(first).toEqual(second);
    expect(first.matchesPlayed).toBe(1);
    expect(first.cash).toBeGreaterThanOrEqual(2100);
    expect(base.cash).toBe(1500);
    expect(applyRecoveredRewards(base, [match], true)).toMatchObject({
      matchesPlayed: 0, cash: 2000, xp: 0, mmr: 1000,
    });
  });

  it("при двух местах сохраняет банк и учитывает одну сыгранную партию", async () => {
    const { applyRecoveredRewards } = await import("../../utils/matchRecovery");
    mocks.owner = "";
    const { result } = renderHook(useProfile);
    const opposite = { ...match, seat: { seatNo: 1, role: "DETECTIVE", outcome: "loss" as const } };
    expect(applyRecoveredRewards(result.current.profile, [match, opposite], false)).toMatchObject({
      matchesPlayed: 1, cash: 2000, xp: 0, mmr: 1000, stats: { wins: 0, losses: 0 },
    });
  });
});
