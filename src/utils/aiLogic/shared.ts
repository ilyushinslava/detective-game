import type { Character, LastShift } from "../../types/game";
import { isOppositeShift } from "../gameLogic";

export interface ValidShift {
  type: "ROW" | "COL";
  index: number;
  direction: "FORWARD" | "BACKWARD";
}

/**
 * Возвращает все легальные сдвиги с учётом Anti-Undo и блокировок.
 */
export function getAllValidShifts(
  board: Character[][],
  lastShift: LastShift | null,
  blockedShift?: { type: "ROW" | "COL"; index: number } | null,
): ValidShift[] {
  const shifts: ValidShift[] = [];
  const numRows = board.length;
  if (numRows === 0) return shifts;
  const numCols = board[0].length;

  for (let r = 0; r < numRows; r++) {
    if (blockedShift?.type === "ROW" && blockedShift.index === r) continue;
    for (const dir of ["FORWARD", "BACKWARD"] as const) {
      if (!isOppositeShift(lastShift, "ROW", r, dir)) {
        shifts.push({ type: "ROW", index: r, direction: dir });
      }
    }
  }

  for (let c = 0; c < numCols; c++) {
    if (blockedShift?.type === "COL" && blockedShift.index === c) continue;
    for (const dir of ["FORWARD", "BACKWARD"] as const) {
      if (!isOppositeShift(lastShift, "COL", c, dir)) {
        shifts.push({ type: "COL", index: c, direction: dir });
      }
    }
  }

  return shifts;
}

/**
 * Расстояние Чебышёва (число ходов короля) между двумя клетками доски 5x5.
 */
export function getChebyshevDist(
  p1: { r: number; c: number } | null,
  p2: { r: number; c: number } | null,
): number {
  if (!p1 || !p2) return 99;
  return Math.max(Math.abs(p1.r - p2.r), Math.abs(p1.c - p2.c));
}

/**
 * Форматирует описание линии и направления сдвига для записи в лог.
 */
export function formatShiftTarget(shift: ValidShift): string {
  if (shift.type === "ROW") {
    const dir = shift.direction === "FORWARD" ? "вправо" : "влево";
    return `ряд ${shift.index + 1} ${dir}`;
  }
  const dir = shift.direction === "FORWARD" ? "вниз" : "вверх";
  return `колонку ${shift.index + 1} ${dir}`;
}

/**
 * Анти-осцилляция: подавление повторного сдвига той же линии своим предыдущим ходом.
 */
export function getAntiOscillationPenalty(
  log: string[],
  shift: ValidShift,
  lookback = 2,
): number {
  const prevOwnLog = log[log.length - lookback];
  if (!prevOwnLog) return 0;
  const lineLabel = shift.type === "ROW" ? `ряд ${shift.index + 1}` : `колонку ${shift.index + 1}`;
  return prevOwnLog.includes(lineLabel) ? -35 : 0;
}
