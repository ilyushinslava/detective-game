// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gameReducer } from "../gameReducer";
import { calculateNextAIMove } from "../aiLogic";
import {
  createDailyCase, dailyCredits, DAILY_BONUS, DAILY_TARGET,
  finishDailyCase, readDailyResult, utcDate,
} from "../dailyCase";

const date = "2026-12-24";
const key = "crime_city_daily_case:" + date;
const win = { ...createDailyCase(date), winner: "DETECTIVE" as const, turnCount: 2 * DAILY_TARGET };

describe("Daily Case", () => {
  beforeEach(() => localStorage.clear());

  it("uses UTC even when the local calendar is already a day ahead", () => {
    expect(utcDate(new Date("2026-12-25T02:59:59+03:00"))).toBe(date);
    expect(utcDate(new Date("2026-12-25T03:00:00+03:00"))).toBe("2026-12-25");
  });

  it("reproduces the complete setup and AI opening without ambient randomness", () => {
    const random = vi.spyOn(Math, "random").mockImplementation(() => { throw Error("unseeded"); });
    try {
      const first = createDailyCase(date);
      const second = createDailyCase(date);
      expect(first).toEqual(second);
      expect(first).toMatchObject({ opponent: "AI", mode: "MANIAC_VS_OPERATIVE", playerRole: "DETECTIVE" });
      expect(first.board.map(row => row.length)).toEqual([5, 5, 5, 5, 5]);
      const ids = first.board.flat().map(card => card.id);
      expect(new Set(ids).size).toBe(25);
      expect([first.killerSecretId, first.detectiveSecretId, ...first.detectiveHand,
        ...first.victimList, ...first.evidenceDeck].sort()).toEqual(ids.sort());
      expect(calculateNextAIMove(first)).toEqual(calculateNextAIMove(second));
    } finally {
      random.mockRestore();
    }
  });

  it("counts a real arrest after the AI opening as one operative turn", () => {
    const start = createDailyCase("2026-12-28");
    const afterAI = calculateNextAIMove(start);
    const end = gameReducer(afterAI, {
      type: "ARREST", senderId: "local", timestamp: 1, payload: { targetId: afterAI.killerSecretId },
    });
    expect(end.winner).toBe("DETECTIVE");
    expect(finishDailyCase(end, "agent")).toBe(DAILY_BONUS);
    expect(readDailyResult("2026-12-28")?.turns).toBe(1);
  });

  it("changes the board on another date", () => {
    expect(createDailyCase(date).board).not.toEqual(createDailyCase("2026-12-25").board);
  });

  it("allows retries, records best turns, and credits the date only once", () => {
    expect(finishDailyCase({ ...win, winner: "KILLER" }, "one")).toBe(0);
    expect(readDailyResult(date)?.completed).toBe(false);
    expect(finishDailyCase({ ...win, turnCount: win.turnCount + 2 }, "one")).toBe(0);
    expect(finishDailyCase(win, "one")).toBe(DAILY_BONUS);
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ completed: true, turns: DAILY_TARGET });
    expect(finishDailyCase(win, "one")).toBe(0);
    expect(finishDailyCase({ ...win, turnCount: 6 }, "two")).toBe(0);
    expect(finishDailyCase({ ...win, winner: "DRAW" }, "one")).toBe(0);
    expect(readDailyResult(date)?.turns).toBe(3);
    expect(dailyCredits("one")).toBe(DAILY_BONUS);
    expect(dailyCredits("two")).toBe(0);
    expect(finishDailyCase({ ...win, dailyCaseDate: "2026-12-25" }, "one")).toBe(DAILY_BONUS);
    expect(dailyCredits("one")).toBe(2 * DAILY_BONUS);
  });

  it("ignores normal games and unavailable persistence", () => {
    expect(finishDailyCase({ ...win, dailyCaseDate: undefined }, "one")).toBe(0);
    expect(finishDailyCase({ ...win, opponent: "ONLINE" }, "one")).toBe(0);
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("quota"); });
    try {
      expect(finishDailyCase(win, "one")).toBe(0);
      expect(dailyCredits("one")).toBe(0);
    } finally {
      write.mockRestore();
    }
  });
});
