import type { LastShift } from '../../types/game';

export type ShiftControlMode = 'rails' | 'crosshair';
export type ShiftAxis = 'ROW' | 'COL';
export type ShiftDirection = 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';
export type ShiftFlowDirection = 'FORWARD' | 'BACKWARD';

export const SHIFT_MODE_STORAGE_KEY = 'controller_shift_mode';

export const RAIL_PREVIEW_THRESHOLD_PX = 14;
export const RAIL_COMMIT_THRESHOLD_PX = 44;
export const RAIL_MAX_OFFSET_PX = 64;
export const RAIL_BLOCKED_STOP_PX = 12;

export const CROSSHAIR_AXIS_LOCK_PX = 14;
export const CROSSHAIR_COMMIT_THRESHOLD_PX = 40;
export const CROSSHAIR_BLOCKED_STOP_PX = 14;

export function readSavedShiftMode(): ShiftControlMode {
  if (typeof window === 'undefined') return 'rails';
  try {
    const raw = window.localStorage?.getItem(SHIFT_MODE_STORAGE_KEY);
    if (raw === 'crosshair' || raw === 'rails') {
      return raw;
    }
  } catch {
    // Приватный режим Safari или ограниченный WebView
  }
  return 'rails';
}

export function saveShiftMode(mode: ShiftControlMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(SHIFT_MODE_STORAGE_KEY, mode);
  } catch {
    // Приватный режим Safari или ограниченный WebView
  }
}

export function toFlowDirection(dir: ShiftDirection): ShiftFlowDirection {
  return dir === 'LEFT' || dir === 'UP' ? 'BACKWARD' : 'FORWARD';
}

export function isShiftLineDirUndo(
  lastShift: LastShift | null | undefined,
  axis: ShiftAxis,
  index: number,
  dir: ShiftDirection
): boolean {
  if (!lastShift) return false;
  return (
    lastShift.type === axis &&
    lastShift.index === index &&
    lastShift.direction !== toFlowDirection(dir)
  );
}

export function getBlockedDirectionForLine(
  lastShift: LastShift | null | undefined,
  axis: ShiftAxis,
  index: number
): ShiftDirection | null {
  if (!lastShift || lastShift.type !== axis || lastShift.index !== index) {
    return null;
  }
  if (axis === 'ROW') {
    return lastShift.direction === 'FORWARD' ? 'LEFT' : 'RIGHT';
  }
  return lastShift.direction === 'FORWARD' ? 'UP' : 'DOWN';
}

export function getDirectionLabelRu(dir: ShiftDirection): string {
  switch (dir) {
    case 'LEFT':
      return 'ВЛЕВО';
    case 'RIGHT':
      return 'ВПРАВО';
    case 'UP':
      return 'ВВЕРХ';
    case 'DOWN':
      return 'ВНИЗ';
  }
}
