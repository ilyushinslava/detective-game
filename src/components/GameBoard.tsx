import React, { useRef, useState, useEffect, useMemo } from "react";
import { motion, LayoutGroup } from "framer-motion";
import { SPY_COLORS, type Character, type LastShift, type GameModeType } from "../types/game";
import { ShiftTrailCell } from "./board/ShiftTrailCell";
import { CharacterCard } from "./CharacterCard";
import { getNeighborHighlightRingClass, resolveCardVisualState } from "./character";
import { isOppositeShift, getAdjacentCharacters, getPoliceReachableNeighborIds } from "../utils/gameLogic";
import { isActiveCharacter, isSecretServiceMode } from "../constants/gameMeta";
import { BOARD_GRID_SIZE } from "../constants/gameRules";
import { useTranslation } from "../i18n/context";
import {
  ColShiftBar,
  RowShiftBar,
  BoardCellOverlay,
  getShiftIndicator,
  type ShiftDirection,
  type ShiftIndicatorState,
} from "./board";

export type { ShiftDirection, ShiftIndicatorState };
export { getShiftIndicator };

const EMPTY_IDS: string[] = [];
const NOOP = () => {};

interface GameBoardProps {
  mode?: GameModeType;
  board: Character[][];
  selectedCharacterId?: string | null;
  selectedId?: string | null;
  killerAdjacentIds?: string[];
  detectiveAdjacentIds?: string[];
  activeAgentAdjacentIds?: string[];
  adjacentIds?: string[];
  showKillerHints?: boolean;
  showDetectiveHints?: boolean;
  killerSecretId?: string | null;
  detectiveSecretId?: string | null;
  lastShift: LastShift | null;
  sharedShiftGrid?: boolean;
  showLastShiftTrail?: boolean;
  lastRobbedId?: string | null;
  blockedShift?: { type: "ROW" | "COL"; index: number } | null;
  uniformedOfficerIds?: string[];
  targetVictimId?: string | null;
  radarTargetId?: string | null;
  radarCellIds?: string[];
  radarColorClass?: string | null;
  errorCardId?: string | null;
  myCharacterId?: string | null;
  isPVP?: boolean;
  isHumanTurn?: boolean;
  evidenceDeck?: string[] | Character[];
  highlightedSpyId?: string;
  myRoleColor?: "red" | "blue";
  isModalOpen?: boolean;
  currentRole?: any;
  alibiIds?: string[];
  radarPingIds?: string[];
  activeAgentId?: string | null;
  highlightedArrowId?: string | null;
  dimUnreachableCells?: boolean;
  handPreviewId?: string | null;
  onShift: (
    type: "ROW" | "COL",
    index: number,
    direction: "FORWARD" | "BACKWARD",
  ) => void;
  onSelectCharacter?: (id: string) => void;
  onCardClick?: (id: string) => void;
}

export const GameBoard: React.FC<GameBoardProps> = React.memo((props) => {
  const {
    mode = "MANIAC_VS_OPERATIVE",
    board,
    blockedShift,
    lastShift,
    sharedShiftGrid = false,
    showLastShiftTrail,
    lastRobbedId = null,
    uniformedOfficerIds,
    targetVictimId,
    radarTargetId,
    radarColorClass = null,
    errorCardId = null,
    myCharacterId = null,
    isPVP = false,
    isHumanTurn = true,
    myRoleColor,
    highlightedArrowId = null,
    dimUnreachableCells = false,
    handPreviewId = null,
    isModalOpen = false,
    onShift,
  } = props;

  const { t: { gameplay: g } } = useTranslation();
  const selectedCharacterId = props.selectedCharacterId ?? props.selectedId ?? null;
  const onSelectCharacter = props.onSelectCharacter ?? props.onCardClick ?? NOOP;
  const killerAdjacentIds = props.killerAdjacentIds ?? props.adjacentIds ?? EMPTY_IDS;
  const detectiveAdjacentIds = props.detectiveAdjacentIds ?? EMPTY_IDS;
  const alibiIds = props.alibiIds ?? EMPTY_IDS;
  const showKillerHints = props.showKillerHints ?? Boolean(props.adjacentIds);
  const showDetectiveHints = props.showDetectiveHints ?? false;
  const radarCellIds = props.radarCellIds ?? props.radarPingIds ?? EMPTY_IDS;
  const killerSecretId = props.killerSecretId ?? null;
  const detectiveSecretId = props.detectiveSecretId ?? null;
  const isLineUp = mode === "LINE_UP";
  const numRows = board.length;
  const numCols = board[0]?.length || BOARD_GRID_SIZE;
  const boardSize = Math.max(numRows, numCols);
  const isCompactMobileGrid = isSecretServiceMode(mode) && boardSize >= 6;

  // Определение активной подсвечиваемой роли и её секретного персонажа
  const activeRole = showKillerHints ? "red" : showDetectiveHints ? "blue" : null;
  const activeSecretId =
    activeRole === "red"
      ? killerSecretId
      : activeRole === "blue"
      ? detectiveSecretId
      : null;

  const effectiveRoleColor = activeRole ?? myRoleColor;

  // Динамический пересчёт соседей строго по ТЕКУЩЕМУ положению персонажа на доске board
  const dynamicKillerAdjacentIds = useMemo(() => {
    if (killerSecretId) {
      return getAdjacentCharacters(board, killerSecretId).map((c) => c.id);
    }
    return killerAdjacentIds;
  }, [board, killerSecretId, killerAdjacentIds]);

  const dynamicDetectiveAdjacentIds = useMemo(() => {
    if (detectiveSecretId || (mode === "THIEF_HUNT" && uniformedOfficerIds && uniformedOfficerIds.length > 0)) {
      return getPoliceReachableNeighborIds(
        board,
        mode ?? "MANIAC_VS_OPERATIVE",
        detectiveSecretId ?? "",
        uniformedOfficerIds
      );
    }
    return detectiveAdjacentIds;
  }, [board, detectiveSecretId, detectiveAdjacentIds, mode, uniformedOfficerIds]);

  // Быстрые Set-коллекции для O(1) проверки в 25 ячейках (P0 Performance)
  const radarSet = useMemo(() => new Set(radarCellIds), [radarCellIds]);
  const killerAdjacentSet = useMemo(() => new Set(dynamicKillerAdjacentIds), [dynamicKillerAdjacentIds]);
  const detectiveAdjacentSet = useMemo(() => new Set(dynamicDetectiveAdjacentIds), [dynamicDetectiveAdjacentIds]);
  const uniformedOfficerSet = useMemo(() => new Set(uniformedOfficerIds ?? EMPTY_IDS), [uniformedOfficerIds]);

  // Анимация перемещения/вызова патруля в режиме «Оцепление» (THIEF_HUNT)
  const prevOfficersRef = useRef<Set<string> | null>(null);
  const patrolTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [patrolTransition, setPatrolTransition] = useState<{
    entered: Set<string>;
    departed: Set<string>;
  } | null>(null);

  useEffect(() => {
    const prev = prevOfficersRef.current;
    prevOfficersRef.current = new Set(uniformedOfficerIds || []);
    if (!prev) return;

    const entered = new Set<string>();
    const departed = new Set<string>();
    for (const id of uniformedOfficerSet) {
      if (!prev.has(id)) entered.add(id);
    }
    for (const id of prev) {
      if (!uniformedOfficerSet.has(id)) departed.add(id);
    }

    if (entered.size === 0 && departed.size === 0) return;

    if (patrolTimerRef.current) clearTimeout(patrolTimerRef.current);
    setPatrolTransition({ entered, departed });
    patrolTimerRef.current = setTimeout(() => {
      setPatrolTransition(null);
      patrolTimerRef.current = null;
    }, 850);
  }, [uniformedOfficerIds, uniformedOfficerSet]);

  useEffect(() => {
    return () => {
      if (patrolTimerRef.current) {
        clearTimeout(patrolTimerRef.current);
      }
    };
  }, []);

  const [activeButtonId, setActiveButtonId] = useState<string | null>(null);
  const shiftTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (shiftTimeoutRef.current) {
        clearTimeout(shiftTimeoutRef.current);
      }
    };
  }, []);

  const handleArrowClick = (buttonId: string, shiftAction: () => void) => {
    if (shiftTimeoutRef.current) {
      clearTimeout(shiftTimeoutRef.current);
    }
    setActiveButtonId(buttonId);
    shiftTimeoutRef.current = setTimeout(() => {
      setActiveButtonId(null);
      shiftTimeoutRef.current = null;
    }, 250);
    shiftAction();
  };

  const handleShiftCol = (colIdx: number, direction: "up" | "down") => {
    const canonicalDir = direction === "up" ? "BACKWARD" : "FORWARD";
    onShift("COL", colIdx, canonicalDir);
  };

  const handleShiftRow = (rIdx: number, direction: "left" | "right") => {
    const canonicalDir = direction === "left" ? "BACKWARD" : "FORWARD";
    onShift("ROW", rIdx, canonicalDir);
  };

  const touchStartRef = useRef<{
    x: number;
    y: number;
    row: number;
    col: number;
  } | null>(null);
  const hasSwipedRef = useRef(false);

  const handleTouchStart = (rIdx: number, cIdx: number, e: React.TouchEvent) => {
    if (isModalOpen || handPreviewId) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      row: rIdx,
      col: cIdx,
    };
    hasSwipedRef.current = false;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (isModalOpen || handPreviewId || !touchStartRef.current) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.changedTouches[0];
    if (!touch) {
      touchStartRef.current = null;
      return;
    }

    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);
    const threshold = 35;

    if (!isLineUp && (absX >= threshold || absY >= threshold)) {
      hasSwipedRef.current = true;
      const startR = touchStartRef.current.row;
      const startC = touchStartRef.current.col;

      if (absX > absY) {
        // Горизонтальный свайп по строке
        const direction = deltaX > 0 ? "right" : "left";
        const canonicalDir = direction === "right" ? "FORWARD" : "BACKWARD";
        const isRowBlocked =
          blockedShift?.type === "ROW" && blockedShift.index === startR;
        const isOpposite = isOppositeShift(lastShift, "ROW", startR, canonicalDir);
        if (!isRowBlocked && !isOpposite) {
          const buttonId = `row-${direction}-${startR}`;
          handleArrowClick(buttonId, () => handleShiftRow(startR, direction));
        }
      } else {
        // Вертикальный свайп по колонке
        const direction = deltaY > 0 ? "down" : "up";
        const canonicalDir = direction === "down" ? "FORWARD" : "BACKWARD";
        const isColBlocked =
          blockedShift?.type === "COL" && blockedShift.index === startC;
        const isOpposite = isOppositeShift(lastShift, "COL", startC, canonicalDir);
        if (!isColBlocked && !isOpposite) {
          const buttonId = `col-${direction}-${startC}`;
          handleArrowClick(buttonId, () => handleShiftCol(startC, direction));
        }
      }
    }
    touchStartRef.current = null;
  };

  // Memoized cards keep their click handler across AI turns. Read the current lock with the callback.
  const onSelectCharacterRef = useRef<typeof onSelectCharacter | null>(null);
  onSelectCharacterRef.current = isModalOpen ? null : onSelectCharacter;

  const handleCardClick = (id: string) => {
    if (hasSwipedRef.current) {
      hasSwipedRef.current = false;
      return;
    }
    onSelectCharacterRef.current?.(id);
  };

  const useSharedGrid = sharedShiftGrid && !isLineUp;
  const tracks = {
    "--board-cols": `repeat(${numCols}, minmax(0, 1fr))`,
    "--board-rows": `repeat(${numRows}, minmax(0, 1fr))`,
  } as React.CSSProperties;

  const inspectedCharacterId = isCompactMobileGrid
    ? (selectedCharacterId ?? handPreviewId ?? myCharacterId ?? activeSecretId ?? props.activeAgentId ?? null)
    : null;

  const inspectedCharacter = useMemo(() => {
    if (!inspectedCharacterId) return null;
    for (const row of board) {
      const found = row.find((c) => c.id === inspectedCharacterId);
      if (found) {
        return alibiIds.includes(found.id) ? { ...found, isExonerated: true } : found;
      }
    }
    return null;
  }, [board, inspectedCharacterId, alibiIds]);

  const inspectedVisual = useMemo(
    () =>
      inspectedCharacter
        ? resolveCardVisualState(inspectedCharacter, mode, {
            isTargetVictim: inspectedCharacter.id === targetVictimId,
          })
        : null,
    [inspectedCharacter, mode, targetVictimId]
  );

  const isInspectedMyChar = Boolean(
    inspectedCharacter &&
      ((activeSecretId && inspectedCharacter.id === activeSecretId) ||
        (!activeRole && myCharacterId && inspectedCharacter.id === myCharacterId))
  );

  const inspectedStatus = useMemo(() => {
    if (!inspectedCharacter || !inspectedVisual) return null;
    if (inspectedVisual.isExposed) {
      const spyMeta =
        inspectedCharacter.unmaskedSpyIndex !== undefined
          ? SPY_COLORS[inspectedCharacter.unmaskedSpyIndex % SPY_COLORS.length]
          : null;
      return {
        label: g.exposed,
        colorClass: "text-[#e6b8ae]",
        dotClass: spyMeta?.bg ?? null,
      };
    }
    if (inspectedVisual.isArrestedVisual) {
      return { label: g.arrested, colorClass: "text-zinc-200", dotClass: null };
    }
    if (inspectedVisual.isKilledVisual) {
      return { label: g.killed, colorClass: "text-rose-400", dotClass: null };
    }
    if (inspectedVisual.isExoneratedVisual) {
      return { label: g.alibi, colorClass: "text-blue-400", dotClass: null };
    }
    if (isInspectedMyChar) {
      return {
        label: g.you,
        colorClass: effectiveRoleColor === "red" ? "text-rose-400" : "text-blue-400",
        dotClass: null,
      };
    }
    return { label: g.events.suspect, colorClass: "text-zinc-400", dotClass: null };
  }, [inspectedCharacter, inspectedVisual, isInspectedMyChar, effectiveRoleColor, g]);

  const boardFrame = (
    <div
      data-dense-mobile={isCompactMobileGrid ? "true" : undefined}
      className={useSharedGrid
        ? "match-board relative isolate mx-auto w-full max-w-full max-h-full aspect-square shrink-0 touch-none select-none"
        : "relative flex flex-col items-center justify-between p-0 select-none mx-auto w-full h-auto max-w-full max-h-full aspect-square landscape:w-auto landscape:h-full shrink-0 touch-none"}
      style={useSharedGrid ? tracks : undefined}
    >
      <style>{`
        @keyframes radarMarch {
          from { stroke-dashoffset: 0; } 
          to { stroke-dashoffset: -20; }
        }
        .radar-marching-stroke {
          stroke-dasharray: 6 4;
          animation: radarMarch 1.4s linear infinite;
        }
      `}</style>

      {/* ВЕРХНИЙ РЯД СТРЕЛОК (ВВЕРХ) */}
      {!isLineUp && (
        <ColShiftBar
          direction="up"
          numCols={numCols}
          inBoardGrid={useSharedGrid}
          disabled={!isHumanTurn || Boolean(handPreviewId)}
          blockedShift={blockedShift}
          lastShift={lastShift}
          activeButtonId={activeButtonId}
          highlightedArrowId={highlightedArrowId}
          onArrowClick={handleArrowClick}
          onShiftCol={handleShiftCol}
        />
      )}

      {/* ЦЕНТРАЛЬНАЯ ЧАСТЬ: Левые стрелки + Доска + Правые стрелки */}
      <div className={useSharedGrid ? "contents" : "w-full flex-1 min-h-0 flex items-stretch justify-center gap-0.5 sm:gap-1"}>
        {!isLineUp && (
          <RowShiftBar
            direction="left"
            numRows={numRows}
            inBoardGrid={useSharedGrid}
            disabled={!isHumanTurn || Boolean(handPreviewId)}
            blockedShift={blockedShift}
            lastShift={lastShift}
            activeButtonId={activeButtonId}
            highlightedArrowId={highlightedArrowId}
            onArrowClick={handleArrowClick}
            onShiftRow={handleShiftRow}
          />
        )}

        {/* ЕДИНЫЙ GRID ИГРОВОГО ПОЛЯ */}
        <LayoutGroup id="game-board-grid">
          <div
            className={useSharedGrid ? "match-board-cells grid w-full h-full aspect-square min-w-0 min-h-0 touch-none select-none relative isolate" : "h-full min-w-0 flex-1 aspect-square grid gap-0.5 sm:gap-1 touch-none select-none relative isolate"}
            style={{
              gridTemplateColumns: useSharedGrid ? undefined : `repeat(${numCols}, minmax(0, 1fr))`,
              gridTemplateRows: useSharedGrid ? undefined : `repeat(${numRows}, minmax(0, 1fr))`,
              touchAction: "none",
            }}
          >
            {board.flatMap((row, rIdx) =>
              row.map((character, cIdx) => {
                const isSelected = selectedCharacterId === character.id;
                const active = isActiveCharacter(character);
                const isRadarCell = active && radarSet.has(character.id);
                const isRadarTarget = active && character.id === radarTargetId;

                const isWrappingCell = Boolean(
                  lastShift &&
                    ((lastShift.type === "ROW" &&
                      lastShift.index === rIdx &&
                      (lastShift.direction === "FORWARD" ? cIdx === 0 : cIdx === numCols - 1)) ||
                     (lastShift.type === "COL" &&
                      lastShift.index === cIdx &&
                      (lastShift.direction === "FORWARD" ? rIdx === 0 : rIdx === numRows - 1)))
                );

                const isHandPreview = Boolean(handPreviewId && character.id === handPreviewId);
                const cellZIndex = isHandPreview || isSelected
                  ? "z-40"
                  : isRadarCell || isRadarTarget
                    ? "z-30"
                    : isWrappingCell
                      ? "z-0"
                      : "z-10";

                const isMyChar = Boolean(
                  (activeSecretId && character.id === activeSecretId) ||
                  (!activeRole && myCharacterId && character.id === myCharacterId)
                );

                let neighborRole: "red" | "blue" | null = null;
                if (!isMyChar) {
                  const isKillerNeighbor = showKillerHints && killerAdjacentSet.has(character.id);
                  const isDetectiveNeighbor = showDetectiveHints && detectiveAdjacentSet.has(character.id);

                  if (isKillerNeighbor && isDetectiveNeighbor) {
                    neighborRole = effectiveRoleColor === "red" ? "red" : "blue";
                  } else if (isKillerNeighbor) {
                    neighborRole = "red";
                  } else if (isDetectiveNeighbor) {
                    neighborRole = "blue";
                  }
                }

                const isRedRadar = Boolean(
                  radarColorClass?.includes("red") || radarColorClass?.includes("rose")
                );

                const isInReachZone =
                  isMyChar ||
                  uniformedOfficerSet.has(character.id) ||
                  neighborRole !== null ||
                  isRadarCell ||
                  isRadarTarget ||
                  isSelected ||
                  character.id === errorCardId;
                const isDimmedUnreachable = handPreviewId
                  ? !isHandPreview
                  : dimUnreachableCells && !isInReachZone;
                const cellPatrolTransition = patrolTransition?.entered.has(character.id)
                  ? "entered"
                  : patrolTransition?.departed.has(character.id)
                    ? "departed"
                    : null;

                return (
                  <motion.div
                    key={character.id}
                    data-board-cell={`${rIdx},${cIdx}`}
                    data-unreachable-cell={isDimmedUnreachable ? "true" : undefined}
                    layout
                    animate={{
                      scale: character.isAlive ? 1 : 0.95,
                      opacity: isDimmedUnreachable
                        ? character.isAlive
                          ? 0.42
                          : 0.32
                        : character.isAlive
                          ? 1
                          : 0.65,
                    }}
                    transition={{
                      type: "spring",
                      bounce: 0.2,
                      duration: 0.5,
                    }}
                    className={`w-full h-full min-h-0 min-w-0 aspect-square relative touch-none select-none overflow-visible ${
                      character.isAlive ? "z-10" : "z-0"
                    } ${cellZIndex}`}
                    onTouchStart={(e) => handleTouchStart(rIdx, cIdx, e)}
                    onTouchEnd={handleTouchEnd}
                  >
                    <CharacterCard
                      mode={mode}
                      character={alibiIds && alibiIds.includes(character.id) ? { ...character, isExonerated: true } : character}
                      isSelected={isSelected}
                      neighborRole={neighborRole}
                      neighborHighlightColor={getNeighborHighlightRingClass(neighborRole)}
                      isUniformedOfficer={uniformedOfficerSet.has(character.id)}
                      patrolTransition={cellPatrolTransition}
                      isHandPreview={isHandPreview}
                      isTargetVictim={character.id === targetVictimId}
                      isLastRobbed={character.id === lastRobbedId}
                      isRadarCenter={isRadarTarget}
                      radarRingColor={isRadarCell ? (radarColorClass || "border-blue-500 ring-2 ring-blue-500/70") : null}
                      isError={character.id === errorCardId}
                      isMyCharacter={isMyChar}
                      isOverlapZone={false}
                      isPVP={isPVP}
                      myRoleColor={effectiveRoleColor}
                      hideNameOnMobile={isCompactMobileGrid}
                      onClick={() => handleCardClick(character.id)}
                    />

                    {showLastShiftTrail && !isSelected && (
                      <ShiftTrailCell shift={lastShift} row={rIdx} col={cIdx} rows={numRows} cols={numCols} />
                    )}
                    {(isRadarCell || isRadarTarget) && (
                      <BoardCellOverlay
                        isRadarTarget={isRadarTarget}
                        isRedRadar={isRedRadar}
                      />
                    )}
                  </motion.div>
                );
              })
            )}
          </div>
        </LayoutGroup>

        {!isLineUp && (
          <RowShiftBar
            direction="right"
            numRows={numRows}
            inBoardGrid={useSharedGrid}
            disabled={!isHumanTurn || Boolean(handPreviewId)}
            blockedShift={blockedShift}
            lastShift={lastShift}
            activeButtonId={activeButtonId}
            highlightedArrowId={highlightedArrowId}
            onArrowClick={handleArrowClick}
            onShiftRow={handleShiftRow}
          />
        )}
      </div>

      {/* НИЖНИЙ РЯД СТРЕЛОК (ВНИЗ) */}
      {!isLineUp && (
        <ColShiftBar
          direction="down"
          numCols={numCols}
          inBoardGrid={useSharedGrid}
          disabled={!isHumanTurn || Boolean(handPreviewId)}
          blockedShift={blockedShift}
          lastShift={lastShift}
          activeButtonId={activeButtonId}
          highlightedArrowId={highlightedArrowId}
          onArrowClick={handleArrowClick}
          onShiftCol={handleShiftCol}
        />
      )}
    </div>
  );

  if (!isCompactMobileGrid) {
    return boardFrame;
  }

  return (
    <div className="flex flex-col items-center justify-center w-full h-full min-w-0 min-h-0">
      <div
        aria-live="polite"
        className="sm:hidden w-full shrink-0 min-h-[28px] px-2 py-1 flex items-center justify-between gap-2 border-b border-white/[0.08] text-left select-none"
      >
        {inspectedCharacter ? (
          <>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="font-mono text-[11px] font-bold text-zinc-400 shrink-0">
                {`#${inspectedCharacter.id.replace("c", "").padStart(2, "0")}`}
              </span>
              <span className="text-xs font-semibold text-zinc-100 leading-tight whitespace-normal break-words">
                {inspectedCharacter.name}
              </span>
            </div>
            {inspectedStatus && (
              <span className={`inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wider shrink-0 ${inspectedStatus.colorClass}`}>
                {inspectedStatus.dotClass && (
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${inspectedStatus.dotClass}`} />
                )}
                {inspectedStatus.label}
              </span>
            )}
          </>
        ) : (
          <span className="text-xs text-zinc-400 leading-tight">
            {g.selectTarget}
          </span>
        )}
      </div>

      <div
        className={
          useSharedGrid
            ? "match-board-slot flex-1 min-h-0 min-w-0 w-full flex items-center justify-center"
            : "flex-1 min-h-0 min-w-0 w-full flex items-center justify-center"
        }
      >
        {boardFrame}
      </div>
    </div>
  );
});

GameBoard.displayName = "GameBoard";
