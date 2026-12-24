import { createInitialState } from "./gameLogic/setup";
import type { GameState } from "../types/game";

export const DAILY_TARGET = 8;
export const DAILY_BONUS = 50;
export const DAILY_CHANGE = "crime-city-daily-change";
const prefix = "crime_city_daily_case:";

export function utcDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function dailySeed(date: string): number {
  return Number(date.replaceAll("-", ""));
}

export function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDailyCase(date = utcDate()): GameState {
  const state = createInitialState(
    "MANIAC_VS_OPERATIVE", "AI", "DETECTIVE", 3, undefined, undefined, undefined,
    mulberry32(dailySeed(date)),
  );
  return { ...state, dailyCaseDate: date };
}

interface DailyResult {
  winner: NonNullable<GameState["winner"]>;
  turns: number;
  completed: boolean;
  rewardedTo?: string;
}

export function readDailyResult(date = utcDate()): DailyResult | null {
  try {
    const result = JSON.parse(localStorage.getItem(prefix + date) ?? "null");
    if (!result || !Number.isInteger(result.turns) || result.turns < 0 ||
        !["DETECTIVE", "KILLER", "DRAW"].includes(result.winner)) return null;
    return result;
  } catch {
    return null;
  }
}

// A single record is both the best result and the local credit. No second
// balance write to replay on remount, profile refresh or in another tab.
export function finishDailyCase(state: GameState, profileId: string): number {
  const date = state.dailyCaseDate;
  if (!date || !state.winner || state.opponent !== "AI" || state.mode !== "MANIAC_VS_OPERATIVE" ||
      state.playerRole !== "DETECTIVE" || !profileId) return 0;
  const previous = readDailyResult(date);
  // Killer moves first. A completed pair includes one operative action.
  const turns = Math.floor((state.turnCount ?? 0) / 2);
  const won = state.winner === "DETECTIVE";
  if (previous?.winner === "DETECTIVE" && (!won || previous.turns <= turns)) return 0;
  const completed = won && turns > 0 && turns <= DAILY_TARGET;
  const reward = completed && !previous?.rewardedTo;
  const result: DailyResult = {
    winner: state.winner, turns, completed,
    rewardedTo: reward ? profileId : previous?.rewardedTo,
  };
  try {
    localStorage.setItem(prefix + date, JSON.stringify(result));
  } catch {
    return 0;
  }
  window.dispatchEvent(new Event(DAILY_CHANGE));
  return reward ? DAILY_BONUS : 0;
}

// Local rewards stay separate from the server-authoritative stake balance.
export function dailyCredits(profileId: string): number {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const result = readDailyResult(key.slice(prefix.length));
      if (result?.completed && result.rewardedTo === profileId) total += DAILY_BONUS;
    }
  } catch {
    return 0;
  }
  return total;
}
