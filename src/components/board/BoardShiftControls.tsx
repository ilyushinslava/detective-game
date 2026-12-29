import { useTranslation } from "../../i18n/context";
import React from "react";
import type { LastShift } from "../../types/game";
import { isOppositeShift } from "../../utils/gameLogic";

interface ColShiftControlsProps {
  direction: "up" | "down";
  numCols: number;
  blockedShift?: { type: "ROW" | "COL"; index: number } | null;
  lastShift: LastShift | null;
  inBoardGrid?: boolean;
  disabled?: boolean;
  activeButtonId: string | null;
  highlightedArrowId?: string | null;
  onArrowClick: (buttonId: string, shiftAction: () => void) => void;
  onShiftCol: (colIdx: number, direction: "up" | "down") => void;
}

interface RowShiftControlsProps {
  direction: "left" | "right";
  numRows: number;
  blockedShift?: { type: "ROW" | "COL"; index: number } | null;
  lastShift: LastShift | null;
  inBoardGrid?: boolean;
  disabled?: boolean;
  activeButtonId: string | null;
  highlightedArrowId?: string | null;
  onArrowClick: (buttonId: string, shiftAction: () => void) => void;
  onShiftRow: (rowIdx: number, direction: "left" | "right") => void;
}

type ArrowDirection = "up" | "down" | "left" | "right";

const ARROW_ROTATION_CLASS: Record<ArrowDirection, string> = {
  up: "rotate-0",
  right: "rotate-90",
  down: "rotate-180",
  left: "-rotate-90",
};

const SHIFT_ICON_SIZE_CLASS = "w-3 h-3 sm:w-3.5 sm:h-3.5 md:w-4 md:h-4 shrink-0";

function ShiftArrowGlyph({
  isBlocked,
  isOpposite,
  direction,
}: {
  isBlocked: boolean;
  isOpposite: boolean;
  direction: ArrowDirection;
}) {
  if (isBlocked) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        data-testid="shift-icon-blocked"
        className={SHIFT_ICON_SIZE_CLASS}
      >
        <rect x="4" y="11" width="16" height="10" rx="2" ry="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
    );
  }
  if (isOpposite) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        data-testid="shift-icon-anti-undo"
        className={`${SHIFT_ICON_SIZE_CLASS} opacity-60`}
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="5.64" y1="5.64" x2="18.36" y2="18.36" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-testid="shift-arrow-svg"
      data-arrow-direction={direction}
      className={`${SHIFT_ICON_SIZE_CLASS} transition-transform duration-150 ${ARROW_ROTATION_CLASS[direction]}`}
    >
      <path d="M12 19V5" />
      <path d="M6.5 10.5L12 5l5.5 5.5" />
    </svg>
  );
}

function getArrowClassName(
  isBlocked: boolean,
  isOpposite: boolean,
  isActive: boolean,
  isHighlighted: boolean,
  hasAnyHighlight: boolean,
  baseSize: string,
  isDisabled = false
) {
  const sharedBase = `${baseSize} min-w-0 min-h-0 shrink-0 rounded-md flex items-center justify-center p-0 select-none touch-manipulation outline-none focus:outline-none transition-[background-color,border-color,color,transform,opacity] duration-150 motion-reduce:transition-none motion-reduce:active:scale-100`;
  if (isBlocked || isOpposite || isDisabled) {
    return `${sharedBase} border bg-zinc-950/40 text-zinc-500 border-zinc-800/50 cursor-not-allowed opacity-30`;
  }
  if (isHighlighted) {
    return `${sharedBase} border-2 bg-blue-600/30 border-blue-400 text-blue-200 shadow-[0_0_15px_rgba(37,99,235,0.6)] ring-2 ring-blue-400/80 cursor-pointer active:scale-[0.96] [@media(hover:hover)_and_(pointer:fine)]:hover:scale-105 focus-visible:ring-2 focus-visible:ring-blue-400`;
  }
  if (isActive) {
    return `${sharedBase} border bg-zinc-800 border-white/80 text-white shadow-[0_0_12px_rgba(255,255,255,0.5)] ring-1 ring-white/40 cursor-pointer active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-white/60`;
  }
  const dimmedClass = hasAnyHighlight ? "opacity-35" : "";
  return `${sharedBase} border bg-zinc-950/75 hover:bg-zinc-900/90 active:bg-zinc-800 border-white/15 hover:border-white/35 text-zinc-300 group-hover:text-white hover:text-white active:text-white cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] active:scale-[0.96] [@media(hover:hover)_and_(pointer:fine)]:hover:scale-105 focus-visible:ring-2 focus-visible:ring-blue-400/80 group ${dimmedClass}`;
}

export const ColShiftBar: React.FC<ColShiftControlsProps> = ({
  direction,
  numCols,
  blockedShift,
  lastShift,
  inBoardGrid = false,
  disabled = false,
  activeButtonId,
  highlightedArrowId,
  onArrowClick,
  onShiftCol,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const isUp = direction === "up";
  const canonicalDir = isUp ? "BACKWARD" : "FORWARD";
  const prefix = isUp ? "col-up" : "col-down";
  const titleText = isUp ? g.shiftUp : g.shiftDown;

  const colsArray = Array.from({ length: numCols }, (_, i) => i);
  const hasAnyHighlight = Boolean(highlightedArrowId);

  return (
    <div className={inBoardGrid ? `contents ${isUp ? "match-board-above" : "match-board-below"}` : `w-full h-6 sm:h-6 md:h-7 lg:h-8 xl:h-9 min-h-[24px] lg:min-h-[32px] xl:min-h-[36px] flex items-center gap-0.5 sm:gap-1 ${isUp ? "mb-0.5" : "mt-0.5"} shrink-0`}>
      {!inBoardGrid && <div className="w-6 sm:w-6 md:w-7 lg:w-8 xl:w-9 shrink-0" />}
      <div
        className={inBoardGrid ? "match-board-column-controls" : "grid gap-0.5 sm:gap-1 flex-1"}
        style={inBoardGrid ? undefined : { gridTemplateColumns: `repeat(${numCols}, minmax(0, 1fr))` }}
      >
        {colsArray.map((colIdx) => {
          const buttonId = `${prefix}-${colIdx}`;
          const isBlocked = blockedShift?.type === "COL" && blockedShift.index === colIdx;
          const isOpposite = isOppositeShift(lastShift, "COL", colIdx, canonicalDir);
          const isActive = activeButtonId === buttonId;
          const isHighlighted = highlightedArrowId === buttonId;
          const label = isBlocked
            ? g.policePatrolBlocksThisMove
            : isOpposite
              ? g.reverseShiftBlocked
              : g.shiftColumnTitle(titleText, colIdx + 1);

          return (
            <button
              key={buttonId}
              type="button"
              data-testid={buttonId}
              data-active-shift={isActive ? "true" : undefined}
              data-tutorial-highlight={isHighlighted ? "true" : undefined}
              disabled={disabled || isBlocked || isOpposite}
              aria-label={label}
              onClick={(e) => {
                if (disabled) return;
                e.currentTarget.blur();
                onArrowClick(buttonId, () => onShiftCol(colIdx, direction));
              }}
              className={getArrowClassName(
                isBlocked,
                isOpposite,
                isActive,
                isHighlighted,
                hasAnyHighlight,
                inBoardGrid ? "match-board-arrow w-full h-full" : "w-full h-6 sm:h-6 md:h-7 lg:h-8 xl:h-9 min-h-[24px] lg:min-h-[32px] xl:min-h-[36px]",
                disabled
              )}
              title={label}
            >
              <ShiftArrowGlyph
                isBlocked={isBlocked}
                isOpposite={isOpposite}
                direction={direction}
              />
            </button>
          );
        })}
      </div>
      {!inBoardGrid && <div className="w-6 sm:w-6 md:w-7 lg:w-8 xl:w-9 shrink-0" />}
    </div>
  );
};

export const RowShiftBar: React.FC<RowShiftControlsProps> = ({
  direction,
  numRows,
  blockedShift,
  lastShift,
  inBoardGrid = false,
  disabled = false,
  activeButtonId,
  highlightedArrowId,
  onArrowClick,
  onShiftRow,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const isLeft = direction === "left";
  const canonicalDir = isLeft ? "BACKWARD" : "FORWARD";
  const prefix = isLeft ? "row-left" : "row-right";
  const titleText = isLeft ? g.shiftLeft : g.shiftRight;

  const rowsArray = Array.from({ length: numRows }, (_, i) => i);
  const hasAnyHighlight = Boolean(highlightedArrowId);

  return (
    <div
      className={inBoardGrid ? `match-board-row-controls ${isLeft ? "match-board-left" : "match-board-right"}` : "w-6 sm:w-6 md:w-7 lg:w-8 xl:w-9 shrink-0 grid gap-0.5 sm:gap-1"}
      style={inBoardGrid ? undefined : { gridTemplateRows: `repeat(${numRows}, minmax(0, 1fr))` }}
    >
      {rowsArray.map((rIdx) => {
        const buttonId = `${prefix}-${rIdx}`;
        const isRowBlocked = blockedShift?.type === "ROW" && blockedShift.index === rIdx;
        const isOpposite = isOppositeShift(lastShift, "ROW", rIdx, canonicalDir);
        const isActive = activeButtonId === buttonId;
        const isHighlighted = highlightedArrowId === buttonId;
        const label = isRowBlocked
          ? g.policePatrolBlocksThisMove
          : isOpposite
            ? g.reverseShiftBlocked
            : g.shiftRowTitle(titleText, rIdx + 1);

        return (
          <button
            key={buttonId}
            type="button"
            data-testid={buttonId}
            data-active-shift={isActive ? "true" : undefined}
            data-tutorial-highlight={isHighlighted ? "true" : undefined}
            disabled={disabled || isRowBlocked || isOpposite}
            aria-label={label}
            onClick={(e) => {
              if (disabled) return;
              e.currentTarget.blur();
              onArrowClick(buttonId, () => onShiftRow(rIdx, direction));
            }}
            className={getArrowClassName(
              isRowBlocked,
              isOpposite,
              isActive,
              isHighlighted,
              hasAnyHighlight,
              inBoardGrid ? "match-board-arrow w-full h-full" : "w-full h-full",
              disabled
            )}
            title={label}
          >
            <ShiftArrowGlyph
              isBlocked={isRowBlocked}
              isOpposite={isOpposite}
              direction={direction}
            />
          </button>
        );
      })}
    </div>
  );
};
