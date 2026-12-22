import type { LastShift } from '../../types/game';

export type ShiftAxis = 'ROW' | 'COL';
export type ShiftDirection = 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';
export type ShiftFlowDirection = 'FORWARD' | 'BACKWARD';

export const SHIFT_PREVIEW_THRESHOLD_PX = 14;
export const SHIFT_COMMIT_THRESHOLD_PX = 44;
export const SHIFT_MAX_OFFSET_PX = 64;
export const SHIFT_BLOCKED_STOP_PX = 12;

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
