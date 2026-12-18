// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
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

  it("корректно списывает и возвращает ставку", () => {
    const { result } = renderHook(() => useProfile());

    let reserved = false;
    act(() => {
      reserved = result.current.reserveBet(500);
    });

    expect(reserved).toBe(true);
    expect(result.current.profile.cash).toBe(1000);

    act(() => {
      result.current.refundBet(500);
    });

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
});
