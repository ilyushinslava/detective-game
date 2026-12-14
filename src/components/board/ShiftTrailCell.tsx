import type { LastShift } from "../../types/game";

const GRADIENTS = {
  ROW: { FORWARD: "bg-gradient-to-r", BACKWARD: "bg-gradient-to-l" },
  COL: { FORWARD: "bg-gradient-to-b", BACKWARD: "bg-gradient-to-t" },
};

interface ShiftTrailCellProps {
  shift: LastShift | null;
  row: number;
  col: number;
  rows: number;
  cols: number;
  tv?: boolean;
}

export function ShiftTrailCell({ shift, row, col, rows, cols, tv }: ShiftTrailCellProps) {
  if (!shift) return null;
  const horizontal = shift.type === "ROW";
  if ((horizontal ? row : col) !== shift.index) return null;

  const position = horizontal ? col : row;
  const length = horizontal ? cols : rows;
  const step = shift.direction === "FORWARD" ? position : length - 1 - position;

  return (
    <div
      aria-hidden="true"
      data-testid="shift-trail-cell"
      data-shift-axis={shift.type}
      data-shift-index={shift.index}
      data-shift-direction={shift.direction}
      className={`shift-trail-cell pointer-events-none absolute inset-0 overflow-hidden border border-white/35 ${
        tv
          ? "z-[2] rounded-xl sm:rounded-2xl shadow-[inset_0_0_14px_rgba(255,255,255,0.25)]"
          : "z-[15] rounded-md sm:rounded-xl shadow-[0_0_10px_rgba(255,255,255,0.15)]"
      } ${GRADIENTS[shift.type][shift.direction]} from-transparent via-white/20 to-white/40`}
      style={{ animationDelay: `${step * 100}ms` }}
    />
  );
}
