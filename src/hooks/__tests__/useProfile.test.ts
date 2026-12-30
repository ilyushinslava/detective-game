// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { localProfileApi } from "../../lib/localProfileApi";
import { partyService } from "../../utils/partyPeer";
import { renderHook, act } from "@testing-library/react";
import { flushProfile, pendingProfile, queueProfile } from "../../lib/profileQueue";
import { useProfile } from "../useProfile";
import { safeLocalStorage, safeSessionStorage } from "../../utils/storage";

const mockUseAuth = vi.fn<() => { user: { id: string; is_anonymous?: boolean } | null; session: null; isCloudConnected: boolean } | null>(() => null);
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

describe("useProfile Hook (Supabase & Offline-First)", () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue(null);
    safeLocalStorage.clear();
    safeSessionStorage.clear();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("migrates partial saves and restores missing defaults", () => {
    safeLocalStorage.setJSON("crime_city_owned_profile:guest", { winsManiac: 3, recentMatches: null });
    const { result } = renderHook(() => useProfile());
    expect(result.current.profile.mmr).toBe(1000);
    expect(result.current.profile.recentMatches).toEqual([]);
    expect(result.current.profile.detailedStats?.roles.KILLER.wins).toBe(3);
  });

  it("сохраняет правки после сбоя, отсекает статистику и объединяет параллельные записи", async () => {
    expect(queueProfile("a", { agent_name: "Иван", cash: 500 } as never)).toBe(false);
    expect(queueProfile("a", { agent_name: "Иван" })).toBe(true);
    await expect(flushProfile("a", async () => { throw new Error("offline"); })).rejects.toThrow("offline");
    expect(pendingProfile("b")).toBeUndefined();
    const send = vi.fn(async () => {
      if (send.mock.calls.length === 1) queueProfile("a", { avatar_id: "c2" });
    });
    await Promise.all(Array.from({ length: 32 }, () => flushProfile("a", send)));
    expect(send.mock.calls).toEqual([[{ agent_name: "Иван" }], [{ agent_name: "Иван", avatar_id: "c2" }]]);
    expect(pendingProfile("a")).toBeUndefined();
  });

  it("повторяет офлайн-матч после перезапуска только для исходного профиля", async () => {
    const init = vi.spyOn(localProfileApi, "initProfile").mockResolvedValue({ reachable: false, data: null });
    const send = vi.spyOn(localProfileApi, "recordMatch").mockResolvedValue({ reachable: false, data: null });
    const first = renderHook(() => useProfile());
    await act(async () => {
      await first.result.current.recordMatchResult(true, { mode: "THIEF_HUNT", role: "DETECTIVE", matchId: "offline-61" });
    });
    const profile = first.result.current.profile;
    const key = "crime_city_pending_matches:" + profile.id;
    expect(safeLocalStorage.getJSON(key, [])).toHaveLength(1);
    first.unmount();
    init.mockResolvedValue({ reachable: true, data: { ok: true, profile } });
    send.mockResolvedValue({ reachable: true, data: { ok: true, profile } });
    const second = renderHook(() => useProfile());
    await act(async () => { await second.result.current.refetch(); });
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({ playerId: profile.id, matchId: "offline-61" });
    expect(safeLocalStorage.getItem(key)).toBeNull();
    const calls = send.mock.calls.length;
    await act(async () => { await second.result.current.refetch(); });
    expect(send).toHaveBeenCalledTimes(calls);
    second.unmount();
  });

  it("возвращает дефолтный профиль агента при первичном запуске", () => {
    const { result } = renderHook(() => useProfile());

    expect(result.current.profile).toBeDefined();
    expect(result.current.profile.mmr).toBe(1000);
    expect(result.current.profile.rank).toBe("Стажёр");
    expect(result.current.profile.cash).toBe(1500);
    expect(result.current.profile.matchesPlayed).toBe(0);
    expect(result.current.profile.nickname).toContain("Агент #");
  });

  it("позволяет обновлять позывной агента локально и сохранять в storage", async () => {
    const { result } = renderHook(() => useProfile());

    await act(async () => {
      await result.current.updateProfile({ nickname: "Блэквуд", agentName: "Блэквуд" });
    });

    expect(result.current.profile.nickname).toBe("Блэквуд");
    expect(result.current.profile.agentName).toBe("Блэквуд");
    expect(localStorage.getItem("crime_city_callsign")).toBe("Блэквуд");
  });

  it("записывает ничью дуэли без поражения и штрафа", async () => {
    const { result } = renderHook(() => useProfile());
    await act(async () => {
      await result.current.recordMatchResult("draw", { mode: "LINE_UP", role: "DETECTIVE" });
    });
    expect(result.current.profile).toMatchObject({
      mmr: 1000, cash: 1500, matchesPlayed: 1, stats: { wins: 0, losses: 0 },
    });
    expect(result.current.profile.recentMatches?.[0].outcome).toBe("draw");
  });

  it("корректно фиксирует победу в матче, начисляет MMR (+25) и опыт", async () => {
    const { result } = renderHook(() => useProfile());

    await act(async () => {
      await result.current.recordMatchResult(true, {
        mode: "MANIAC_VS_OPERATIVE",
        role: "DETECTIVE",
        winnerRole: "DETECTIVE",
        durationSeconds: 90,
      });
    });

    expect(result.current.profile.matchesPlayed).toBe(1);
    expect(result.current.profile.stats.wins).toBe(1);
    expect(result.current.profile.winsDetective).toBe(1);
    expect(result.current.profile.mmr).toBe(1025);
    expect(result.current.profile.xp).toBe(50);
    expect(result.current.profile.unlockedAchievements).toContain("operative_case_closed");
    // 1500 стартовых + 100 серверная награда за победу + 150 за достижение
    expect(result.current.profile.cash).toBe(1750);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    partyService.activeMatchSeat = null;
  });

  it("ждёт подтверждения резерва для конкретного места и не начисляет банк с клиента", async () => {
    const { result } = renderHook(() => useProfile());
    const profile = result.current.profile;
    partyService.activeMatchSeat = { matchId: "match-1", seatNo: 1, recoveryKey: "a".repeat(43), endpoint: "http://localhost" };
    let confirm!: () => void;
    const api = vi.spyOn(localProfileApi, "applyEconomy").mockImplementation(() => new Promise(resolve => {
      confirm = () => resolve({ reachable: true, data: { ok: true, profile: { ...profile, cash: 1000 } } });
    }));
    const pending = result.current.reserveBet(500);
    expect(api).toHaveBeenCalledWith(expect.objectContaining({ action: "RESERVE_BET", matchId: "match-1", seatNo: 1, amount: 500 }));
    expect(result.current.profile.cash).toBe(1500);
    await act(async () => {
      confirm();
      expect(await pending).toBe(true);
    });
    expect(result.current.profile.cash).toBe(1000);
    await act(async () => {
      result.current.awardPrize(9999);
    });
    expect(result.current.profile.cash).toBe(1000);
  });

  it("без квитанции, при отказе и сетевом сбое не считает ставку оплаченной", async () => {
    const { result } = renderHook(() => useProfile());
    const api = vi.spyOn(localProfileApi, "applyEconomy")
      .mockResolvedValueOnce({ reachable: true, data: { ok: false, status: 409 } })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ reachable: false, data: null });
    expect(await result.current.reserveBet(500)).toBe(false);
    expect(api).not.toHaveBeenCalled();
    partyService.activeMatchSeat = { matchId: "match-1", seatNo: 1, recoveryKey: "b".repeat(43), endpoint: "http://localhost" };
    expect(await result.current.reserveBet(500)).toBe(false);
    expect(await result.current.reserveBet(500)).toBe(false);
    expect(await result.current.refundBet(500)).toBe(false);
    expect(api.mock.calls[0][0].txId).toBe(api.mock.calls[1][0].txId);
    expect(result.current.profile.cash).toBe(1500);
  });

  it("игнорирует запоздалое подтверждение предыдущего матча", async () => {
    const { result } = renderHook(() => useProfile());
    const seat = { matchId: "old", seatNo: 0, recoveryKey: "a".repeat(43), endpoint: "http://localhost" };
    partyService.activeMatchSeat = seat;
    vi.spyOn(localProfileApi, "applyEconomy").mockResolvedValue({
      reachable: true, data: { ok: true, profile: { ...result.current.profile, cash: 1000 } },
    });
    const pending = result.current.reserveBet(500);
    partyService.activeMatchSeat = { ...seat, matchId: "new" };
    expect(await pending).toBe(false);
    expect(result.current.profile.cash).toBe(1500);
  });

  it("изолирует два разных профиля на одном устройстве по ключу владельца", async () => {
    let currentOwner: string | null = "user_alpha";
    mockUseAuth.mockImplementation(() =>
      currentOwner
        ? { user: { id: currentOwner, is_anonymous: false }, session: null, isCloudConnected: false }
        : null
    );

    const { result, rerender } = renderHook(() => useProfile());

    await act(async () => {
      await result.current.updateProfile({ nickname: "Агент Альфа", agentName: "Агент Альфа" });
      await result.current.recordMatchResult(true, {
        mode: "MANIAC_VS_OPERATIVE",
        role: "DETECTIVE",
        winnerRole: "DETECTIVE",
        durationSeconds: 90,
      });
    });

    expect(result.current.profile.nickname).toBe("Агент Альфа");
    expect(result.current.profile.mmr).toBe(1025);
    expect(result.current.profile.cash).toBe(1750);

    // Переключаемся на второго пользователя на том же устройстве
    currentOwner = "user_beta";
    rerender();

    expect(result.current.profile.mmr).toBe(1000);
    expect(result.current.profile.cash).toBe(1500);
    expect(result.current.profile.nickname).not.toBe("Агент Альфа");

    await act(async () => {
      await result.current.updateProfile({ nickname: "Агент Бета", agentName: "Агент Бета" });
    });
    expect(result.current.profile.nickname).toBe("Агент Бета");

    // Возвращаемся к первому профилю — его данные не затёрты
    currentOwner = "user_alpha";
    rerender();
    expect(result.current.profile.nickname).toBe("Агент Альфа");
    expect(result.current.profile.mmr).toBe(1025);
    expect(result.current.profile.cash).toBe(1750);
  });

  it("recordMatchResult: начисляет XP (+50/+15), ограничивает MMR снизу Math.max(100, ...), учитывает isDraw и идемпотентен по processedMatchesRef", async () => {
    const recordSpy = vi
      .spyOn(localProfileApi, "recordMatch")
      .mockResolvedValue({ reachable: false, data: null });
    vi.spyOn(localProfileApi, "initProfile").mockResolvedValue({ reachable: false, data: null });

    const { result } = renderHook(() => useProfile());

    // 1. Победа: +50 XP, +25 MMR
    let winRes: any;
    await act(async () => {
      winRes = await result.current.recordMatchResult(true, {
        mode: "THIEF_HUNT",
        role: "DETECTIVE",
        winnerRole: "DETECTIVE",
        matchId: "match-idempotent-1",
      });
    });
    expect(result.current.profile.xp).toBe(50);
    expect(result.current.profile.matchesPlayed).toBe(1);
    const cashAfterWin = result.current.profile.cash;
    const mmrAfterWin = result.current.profile.mmr;
    expect(recordSpy).toHaveBeenCalledTimes(1);

    // 2. Повторный вызов с тем же matchId возвращает кэш из processedMatchesRef без повторного начисления
    let duplicateRes: any;
    await act(async () => {
      duplicateRes = await result.current.recordMatchResult(true, {
        mode: "THIEF_HUNT",
        role: "DETECTIVE",
        winnerRole: "DETECTIVE",
        matchId: "match-idempotent-1",
      });
    });
    expect(duplicateRes).toEqual(winRes);
    expect(result.current.profile.xp).toBe(50);
    expect(result.current.profile.matchesPlayed).toBe(1);
    expect(result.current.profile.cash).toBe(cashAfterWin);
    expect(result.current.profile.mmr).toBe(mmrAfterWin);
    expect(recordSpy).toHaveBeenCalledTimes(1);

    // 3. Поражение: +15 XP, -20 MMR
    await act(async () => {
      await result.current.recordMatchResult(false, {
        mode: "THIEF_HUNT",
        role: "DETECTIVE",
        winnerRole: "KILLER",
        matchId: "match-loss-1",
      });
    });
    expect(result.current.profile.xp).toBe(65);
    expect(result.current.profile.stats.losses).toBe(1);
    expect(result.current.profile.mmr).toBe(mmrAfterWin - 20);

    // 4. Ничья через winnerRole: "DRAW" (isDraw): +15 XP, 0 MMR, 0 cash, без поражения
    const mmrBeforeDraw = result.current.profile.mmr;
    const cashBeforeDraw = result.current.profile.cash;
    await act(async () => {
      await result.current.recordMatchResult(false, {
        mode: "THIEF_HUNT",
        role: "DETECTIVE",
        winnerRole: "DRAW",
        matchId: "match-draw-1",
      });
    });
    expect(result.current.profile.xp).toBe(80);
    expect(result.current.profile.mmr).toBe(mmrBeforeDraw);
    expect(result.current.profile.cash).toBe(cashBeforeDraw);
    expect(result.current.profile.stats.losses).toBe(1);
    expect(result.current.profile.recentMatches?.[0].outcome).toBe("draw");

    // 5. Нижняя граница MMR Math.max(100, ...): при стартовом MMR=105 поражение фиксирует 100
    await act(async () => {
      await result.current.updateProfile({ mmr: 105 });
    });
    expect(result.current.profile.mmr).toBe(105);

    let floorRes: any;
    await act(async () => {
      floorRes = await result.current.recordMatchResult(false, {
        mode: "THIEF_HUNT",
        role: "DETECTIVE",
        winnerRole: "KILLER",
        matchId: "match-mmr-floor",
      });
    });
    expect(result.current.profile.mmr).toBe(100);
    expect(floorRes.newMmr).toBe(100);
  });
});
