import { useTranslation } from "../../i18n/context";
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { LastShift } from '../../types/game';
import { Button } from '../ui/Button';
import { ControllerIcons as Icons } from './controllerIcons';
import { hapticSelection, hapticImpactLight, hapticSuccess, hapticError } from '../../utils/haptics';
import {
  type ShiftAxis,
  type ShiftDirection,
  type ShiftFlowDirection,
  SHIFT_PREVIEW_THRESHOLD_PX,
  SHIFT_COMMIT_THRESHOLD_PX,
  SHIFT_MAX_OFFSET_PX,
  SHIFT_BLOCKED_STOP_PX,
  toFlowDirection,
  isShiftLineDirUndo,
  getDirectionLabel,
} from './shiftPanelUtils';

export type ShiftWizardStep =
  | 'IDLE'          // 0: Основной экран хода
  | 'SELECT_LINE'   // Активная панель манёвра
  | 'SELECT_DIR'    // Совместимость
  | 'SELECT_AXIS'   // Совместимость
  | 'SELECT_INDEX'  // Совместимость
  | 'CONFIRM';      // Совместимость

export interface LinePreviewUpdate {
  type: ShiftAxis;
  index: number;
  direction?: ShiftFlowDirection;
}

export interface LinePreviewOptions {
  silent?: boolean;
  kind?: 'LINE' | 'SHIFT' | 'CLEAR';
}

interface ControllerShiftPanelProps {
  shiftStep: ShiftWizardStep;
  selectedAxis: ShiftAxis;
  selectedIndex: number;
  selectedDir?: ShiftDirection;
  boardSize: number;
  lastShift?: LastShift | null;
  isUndoMove?: boolean;
  isSubmitting?: boolean;
  setShiftStep?: (step: ShiftWizardStep) => void;
  setSelectedAxis: (axis: ShiftAxis) => void;
  setSelectedIndex: (index: number) => void;
  updateLinePreview: (
    line: LinePreviewUpdate | null,
    options?: LinePreviewOptions
  ) => void;
  handleResetShift: () => void;
  handleConfirmShift?: () => void;
  handleExecuteShift: (
    direction: ShiftDirection,
    explicitLine?: { type: ShiftAxis; index: number }
  ) => void;
  isDirUndo?: (
    direction: ShiftDirection,
    explicitLine?: { type: ShiftAxis; index: number }
  ) => boolean;
}

interface TrackDragState {
  index: number;
  pointerId: number;
  startCoord: number;
  offsetPx: number;
  activeDir: ShiftDirection | null;
  armed: boolean;
  blocked: boolean;
}

export function ControllerShiftPanel({
  shiftStep,
  selectedAxis,
  selectedIndex,
  boardSize,
  lastShift = null,
  isSubmitting = false,
  setSelectedAxis,
  setSelectedIndex,
  updateLinePreview,
  handleResetShift,
  handleExecuteShift,
  isDirUndo,
}: ControllerShiftPanelProps) {
  const { t: { gameplay: g } } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const [statusText, setStatusText] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'neutral' | 'law' | 'threat'>('neutral');

  // Состояние активного свайпа по дорожке манёвра
  const [trackDrag, setTrackDrag] = useState<TrackDragState | null>(null);
  const trackDragRef = useRef<TrackDragState | null>(null);
  const [shakeTrackIndex, setShakeTrackIndex] = useState<number | null>(null);

  const setTrackDragSynced = useCallback(
    (next: TrackDragState | null | ((prev: TrackDragState | null) => TrackDragState | null)) => {
      const resolved = typeof next === 'function' ? next(trackDragRef.current) : next;
      trackDragRef.current = resolved;
      setTrackDrag(resolved);
    },
    []
  );

  const submittedRef = useRef(false);
  const lastSentLineKeyRef = useRef<string | null>(null);
  const lastSentShiftKeyRef = useRef<string | null>(null);
  const blockedFiredRef = useRef(false);
  const armedRef = useRef(false);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const checkLineDirUndo = useCallback(
    (axis: ShiftAxis, index: number, dir: ShiftDirection): boolean => {
      if (lastShift) {
        return isShiftLineDirUndo(lastShift, axis, index, dir);
      }
      if (isDirUndo) {
        return isDirUndo(dir, { type: axis, index });
      }
      return false;
    },
    [lastShift, isDirUndo]
  );

  // Сброс локального состояния при открытии/закрытии панели
  useEffect(() => {
    if (shiftStep === 'IDLE') {
      submittedRef.current = false;
      lastSentLineKeyRef.current = null;
      lastSentShiftKeyRef.current = null;
      setTrackDragSynced(null);
      setStatusText(null);
      setStatusTone('neutral');
      return;
    }
    submittedRef.current = false;
  }, [shiftStep, setTrackDragSynced]);

  useEffect(() => {
    if (!isSubmitting) {
      submittedRef.current = false;
    }
  }, [isSubmitting]);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    };
  }, []);

  // Закрытие по Escape
  useEffect(() => {
    if (shiftStep === 'IDLE') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleResetShift();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shiftStep, handleResetShift]);

  const emitLinePreview = useCallback(
    (axis: ShiftAxis, index: number) => {
      const key = `${axis}:${index}`;
      if (lastSentLineKeyRef.current === key && lastSentShiftKeyRef.current === null) {
        return;
      }
      lastSentLineKeyRef.current = key;
      lastSentShiftKeyRef.current = null;
      updateLinePreview({ type: axis, index }, { silent: true, kind: 'LINE' });
    },
    [updateLinePreview]
  );

  const emitShiftPreview = useCallback(
    (axis: ShiftAxis, index: number, dir: ShiftDirection) => {
      const flowDir = toFlowDirection(dir);
      const key = `${axis}:${index}:${flowDir}`;
      if (lastSentShiftKeyRef.current === key) {
        return;
      }
      lastSentLineKeyRef.current = `${axis}:${index}`;
      lastSentShiftKeyRef.current = key;
      updateLinePreview({ type: axis, index, direction: flowDir }, { silent: true, kind: 'SHIFT' });
    },
    [updateLinePreview]
  );

  const emitPreviewCancel = useCallback(() => {
    if (lastSentLineKeyRef.current === null && lastSentShiftKeyRef.current === null) {
      return;
    }
    lastSentLineKeyRef.current = null;
    lastSentShiftKeyRef.current = null;
    updateLinePreview(null, { silent: true, kind: 'CLEAR' });
  }, [updateLinePreview]);

  const cancelActiveDrag = useCallback(() => {
    if (!trackDragRef.current) return;
    setTrackDragSynced(null);
    blockedFiredRef.current = false;
    armedRef.current = false;
    emitPreviewCancel();
    setStatusText(null);
    setStatusTone('neutral');
  }, [setTrackDragSynced, emitPreviewCancel]);

  useEffect(() => {
    if (shiftStep === 'IDLE') return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        cancelActiveDrag();
      }
    };
    window.addEventListener('blur', cancelActiveDrag);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('blur', cancelActiveDrag);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [shiftStep, cancelActiveDrag]);

  const triggerBlockedShake = useCallback((trackIndex: number) => {
    hapticError();
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    setShakeTrackIndex(trackIndex);
    shakeTimerRef.current = setTimeout(() => setShakeTrackIndex(null), 260);
  }, []);

  const commitShift = useCallback(
    (axis: ShiftAxis, index: number, dir: ShiftDirection) => {
      if (submittedRef.current || isSubmitting) return;
      if (checkLineDirUndo(axis, index, dir)) {
        triggerBlockedShake(index);
        setStatusText(g.blockedNoUndo);
        setStatusTone('threat');
        return;
      }
      submittedRef.current = true;
      lastSentLineKeyRef.current = null;
      lastSentShiftKeyRef.current = null;
      hapticSuccess();
      setSelectedAxis(axis);
      setSelectedIndex(index);
      handleExecuteShift(dir, { type: axis, index });
    },
    [g, isSubmitting, checkLineDirUndo, triggerBlockedShake, setSelectedAxis, setSelectedIndex, handleExecuteShift]
  );

  const handleAxisChange = (nextAxis: ShiftAxis) => {
    if (nextAxis === selectedAxis) return;
    hapticSelection();
    setSelectedAxis(nextAxis);
    setTrackDragSynced(null);
    setStatusText(null);
    setStatusTone('neutral');
    emitPreviewCancel();
  };

  // === ОБРАБОТЧИКИ ДОРОЖЕК МАНЁВРА ===
  const handleTrackPointerDown = (index: number, e: React.PointerEvent<HTMLDivElement>) => {
    if (submittedRef.current || isSubmitting) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom / браузеры без поддержки setPointerCapture
    }

    const startCoord = selectedAxis === 'ROW' ? e.clientX : e.clientY;
    blockedFiredRef.current = false;
    armedRef.current = false;

    setSelectedIndex(index);
    setTrackDragSynced({
      index,
      pointerId: e.pointerId,
      startCoord,
      offsetPx: 0,
      activeDir: null,
      armed: false,
      blocked: false,
    });
    setStatusText(g.dragLine(selectedAxis === 'ROW' ? g.row : g.column, index + 1));
    setStatusTone('law');

    hapticImpactLight();
    emitLinePreview(selectedAxis, index);
  };

  const handleTrackPointerMove = (index: number, e: React.PointerEvent<HTMLDivElement>) => {
    const currentDrag = trackDragRef.current;
    if (!currentDrag || currentDrag.index !== index || currentDrag.pointerId !== e.pointerId) return;
    if (submittedRef.current || isSubmitting) return;

    const coord = selectedAxis === 'ROW' ? e.clientX : e.clientY;
    const rawDelta = coord - currentDrag.startCoord;
    const absDelta = Math.abs(rawDelta);
    const negDir: ShiftDirection = selectedAxis === 'ROW' ? 'LEFT' : 'UP';
    const posDir: ShiftDirection = selectedAxis === 'ROW' ? 'RIGHT' : 'DOWN';
    const dir: ShiftDirection = rawDelta < 0 ? negDir : posDir;

    // Проверка Anti-Undo
    if (absDelta >= SHIFT_PREVIEW_THRESHOLD_PX && checkLineDirUndo(selectedAxis, index, dir)) {
      const stopOffset = Math.sign(rawDelta) * Math.min(absDelta, SHIFT_BLOCKED_STOP_PX);
      if (!blockedFiredRef.current) {
        blockedFiredRef.current = true;
        armedRef.current = false;
        triggerBlockedShake(index);
        if (currentDrag.activeDir) {
          emitLinePreview(selectedAxis, index);
        }
        setStatusText(g.blockedNoUndo);
        setStatusTone('threat');
      }
      setTrackDragSynced((prev) =>
        prev
          ? {
              ...prev,
              offsetPx: stopOffset,
              activeDir: null,
              armed: false,
              blocked: true,
            }
          : null
      );
      return;
    }

    if (absDelta < SHIFT_PREVIEW_THRESHOLD_PX) {
      blockedFiredRef.current = false;
      armedRef.current = false;
      if (currentDrag.activeDir) {
        emitPreviewCancel();
        setStatusText(g.cancelPreview);
        setStatusTone('neutral');
      }
      setTrackDragSynced((prev) =>
        prev
          ? {
              ...prev,
              offsetPx: rawDelta,
              activeDir: null,
              armed: false,
              blocked: false,
            }
          : null
      );
      return;
    }

    blockedFiredRef.current = false;
    const clampedOffset = Math.max(-SHIFT_MAX_OFFSET_PX, Math.min(SHIFT_MAX_OFFSET_PX, rawDelta));
    const nextArmed = absDelta >= SHIFT_COMMIT_THRESHOLD_PX;

    if (currentDrag.activeDir !== dir) {
      hapticImpactLight();
      emitShiftPreview(selectedAxis, index, dir);
    }
    if (nextArmed && !armedRef.current) {
      hapticImpactLight();
    }
    armedRef.current = nextArmed;

    setStatusText(
      nextArmed
        ? g.releaseDirection(getDirectionLabel(dir, g))
        : `${selectedAxis === 'ROW' ? g.row : g.column} ${index + 1} · ${getDirectionLabel(dir, g)}`
    );
    setStatusTone('law');

    setTrackDragSynced((prev) =>
      prev
        ? {
            ...prev,
            offsetPx: clampedOffset,
            activeDir: dir,
            armed: nextArmed,
            blocked: false,
          }
        : null
    );
  };

  const finishTrackDrag = (index: number, e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const currentDrag = trackDragRef.current;
    if (!currentDrag || currentDrag.index !== index || currentDrag.pointerId !== e.pointerId) return;

    const shouldCommit =
      !cancelled &&
      currentDrag.armed &&
      currentDrag.activeDir !== null &&
      !currentDrag.blocked &&
      !checkLineDirUndo(selectedAxis, index, currentDrag.activeDir);
    const commitDir = currentDrag.activeDir;

    setTrackDragSynced(null);
    blockedFiredRef.current = false;
    armedRef.current = false;

    if (shouldCommit && commitDir) {
      commitShift(selectedAxis, index, commitDir);
    } else {
      emitPreviewCancel();
      setStatusText(null);
      setStatusTone('neutral');
    }
  };

  const handleTrackKeyDown = (index: number, e: React.KeyboardEvent<HTMLDivElement>) => {
    if (submittedRef.current || isSubmitting) return;
    let dir: ShiftDirection | null = null;
    if (selectedAxis === 'ROW') {
      if (e.key === 'ArrowLeft') dir = 'LEFT';
      else if (e.key === 'ArrowRight') dir = 'RIGHT';
    } else {
      if (e.key === 'ArrowUp') dir = 'UP';
      else if (e.key === 'ArrowDown') dir = 'DOWN';
    }
    if (!dir) return;
    e.preventDefault();
    commitShift(selectedAxis, index, dir);
  };

  if (shiftStep === 'IDLE') return null;

  const isRowAxis = selectedAxis === 'ROW';
  const indices = Array.from({ length: boardSize }, (_, i) => i);

  return (
    <div
      data-testid="controller-shift-panel"
      className="fixed inset-0 z-50 flex flex-col justify-end bg-neo-scrim/85 select-none"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={g.maneuver}
        initial={shouldReduceMotion ? false : { y: '100%' }}
        animate={{ y: 0 }}
        exit={shouldReduceMotion ? undefined : { y: '100%' }}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { type: 'spring', damping: 28, stiffness: 300 }
        }
        className={`neo-modal-dossier w-full max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top)))] ${
          !isRowAxis && boardSize >= 7 ? 'px-1.5 [@media(min-width:380px)]:px-2 py-3 sm:p-4' : 'p-3 sm:p-4'
        } pb-[max(0.75rem,env(safe-area-inset-bottom))] rounded-t-neo-panel flex flex-col overflow-hidden bg-background-surface`}
      >
        <div className="neo-modal-spine" aria-hidden="true" />

        {/* Шапка панели манёвра */}
        <div className="relative z-10 min-h-11 flex items-center justify-between gap-2 border-b border-white/10 pb-2 shrink-0">
          <div className="flex flex-col min-w-0">
            <span className="font-display text-sm font-bold uppercase tracking-wider text-white">
              {g.maneuverCaps}
            </span>
            <span
              data-testid="shift-status-caption"
              className={`font-mono text-[11px] font-semibold leading-tight ${
                statusTone === 'threat'
                  ? 'text-rose-400'
                  : statusTone === 'law'
                    ? 'text-blue-400'
                    : 'text-zinc-400'
              }`}
            >
              {statusText ??
                (isRowAxis
                  ? g.dragARowLeftOrRight
                  : g.dragAColumnUpOrDown)}
            </span>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              hapticImpactLight();
              handleResetShift();
            }}
            className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation gap-1.5 uppercase shrink-0"
          >
            <Icons.Close className="w-3.5 h-3.5 text-zinc-400" />
            <span>{g.cancel}</span>
          </Button>
        </div>

        {/* Рабочая зона манёвра */}
        <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center pt-2.5 pb-1">
          <div data-testid="shift-tracks-view" className="w-full max-w-sm mx-auto flex flex-col gap-2.5">
            {/* Переключатель оси: РЯД | СТОЛБЕЦ */}
            <div
              role="group"
              aria-label={g.maneuverAxis}
              className="grid grid-cols-2 gap-2 w-full"
            >
              <button
                type="button"
                aria-pressed={isRowAxis}
                data-testid="shift-axis-row"
                onClick={() => handleAxisChange('ROW')}
                className={`min-h-[44px] rounded-neo-control px-3 py-2 flex items-center justify-center gap-2 font-display text-xs font-bold uppercase tracking-wider touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 transition-colors duration-150 ${
                  isRowAxis
                    ? 'bg-blue-600/20 text-white border border-blue-500/70 shadow-[shadow:var(--neo-shift-tab-shadow)]'
                    : 'bg-background-main text-zinc-400 border border-white/10 hover:text-zinc-200'
                }`}
              >
                <Icons.AxisHorizontal className="w-4 h-4 shrink-0" />
                <span>{g.rowCaps}</span>
              </button>
              <button
                type="button"
                aria-pressed={!isRowAxis}
                data-testid="shift-axis-col"
                onClick={() => handleAxisChange('COL')}
                className={`min-h-[44px] rounded-neo-control px-3 py-2 flex items-center justify-center gap-2 font-display text-xs font-bold uppercase tracking-wider touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 transition-colors duration-150 ${
                  !isRowAxis
                    ? 'bg-blue-600/20 text-white border border-blue-500/70 shadow-[shadow:var(--neo-shift-tab-shadow)]'
                    : 'bg-background-main text-zinc-400 border border-white/10 hover:text-zinc-200'
                }`}
              >
                <Icons.AxisVertical className="w-4 h-4 shrink-0" />
                <span>{g.columnCaps}</span>
              </button>
            </div>

            {/* Тактические дорожки 1..N */}
            <div
              data-testid="shift-tracks-container"
              className={
                isRowAxis
                  ? 'flex flex-col gap-1.5 w-full'
                  : `grid ${boardSize >= 7 ? 'gap-0.5 [@media(min-width:380px)]:gap-1' : 'gap-1.5'} w-full h-[236px] sm:h-[268px]`
              }
              style={
                isRowAxis
                  ? undefined
                  : { gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))` }
              }
            >
              {indices.map((i) => {
                const negDir: ShiftDirection = isRowAxis ? 'LEFT' : 'UP';
                const posDir: ShiftDirection = isRowAxis ? 'RIGHT' : 'DOWN';
                const negBlocked = checkLineDirUndo(selectedAxis, i, negDir);
                const posBlocked = checkLineDirUndo(selectedAxis, i, posDir);
                const isDraggingThis = trackDrag?.index === i;
                const isArmed = isDraggingThis && trackDrag.armed;
                const isBlockedNow = isDraggingThis && trackDrag.blocked;
                const isSelected = isDraggingThis || selectedIndex === i;
                const offsetPx = isDraggingThis ? trackDrag.offsetPx : 0;
                const isShaking = shakeTrackIndex === i;

                const handleTransform = isRowAxis
                  ? `translate3d(calc(-50% + ${offsetPx}px), -50%, 0)`
                  : `translate3d(-50%, calc(-50% + ${offsetPx}px), 0)`;

                return (
                  <motion.div
                    key={`${selectedAxis}-${i}`}
                    role="slider"
                    tabIndex={0}
                    aria-label={`${isRowAxis ? g.row : g.column} ${i + 1}`}
                    aria-valuemin={-1}
                    aria-valuemax={1}
                    aria-valuenow={
                      isDraggingThis && trackDrag.activeDir
                        ? trackDrag.activeDir === negDir
                          ? -1
                          : 1
                        : 0
                    }
                    data-testid={`shift-track-${i}`}
                    data-axis={selectedAxis}
                    data-armed={isArmed ? 'true' : 'false'}
                    data-blocked={isBlockedNow ? 'true' : 'false'}
                    onPointerDown={(e) => handleTrackPointerDown(i, e)}
                    onPointerMove={(e) => handleTrackPointerMove(i, e)}
                    onPointerUp={(e) => finishTrackDrag(i, e, false)}
                    onPointerCancel={(e) => finishTrackDrag(i, e, true)}
                    onLostPointerCapture={(e) => finishTrackDrag(i, e, true)}
                    onKeyDown={(e) => handleTrackKeyDown(i, e)}
                    animate={
                      isShaking && !shouldReduceMotion
                        ? isRowAxis
                          ? { x: [0, -5, 5, -3, 3, 0] }
                          : { y: [0, -5, 5, -3, 3, 0] }
                        : { x: 0, y: 0 }
                    }
                    transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.24 }}
                    className={`relative overflow-hidden touch-none select-none rounded-neo-control border flex items-center justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                      isRowAxis
                        ? `${boardSize >= 7 ? 'h-11' : 'h-12'} w-full px-2.5 flex-row`
                        : 'h-full w-full py-2.5 flex-col'
                    } ${
                      isBlockedNow
                        ? 'bg-rose-950/25 border-rose-600 shadow-[shadow:var(--neo-shift-track-danger-shadow)]'
                        : isArmed
                          ? 'bg-blue-950/35 border-blue-400 shadow-[shadow:var(--neo-shift-track-active-shadow)]'
                          : isDraggingThis
                            ? 'bg-[var(--neo-shift-track-selected)] border-blue-600 shadow-[shadow:var(--neo-shift-track-selected-shadow)]'
                            : isSelected
                              ? 'bg-[var(--neo-shift-track-enabled)] border-white/20 shadow-[shadow:var(--neo-shift-track-enabled-shadow)]'
                              : 'bg-background-main border-white/10 shadow-[shadow:var(--neo-shift-track-idle-shadow)]'
                    }`}
                  >
                    {/* Металлические/угольные насечки дорожки */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none opacity-35"
                      style={{
                        backgroundImage: isRowAxis
                          ? 'repeating-linear-gradient(90deg, rgb(var(--neo-glass) / 12%) 0px, rgb(var(--neo-glass) / 12%) 1px, transparent 1px, transparent 14px)'
                          : 'repeating-linear-gradient(180deg, rgb(var(--neo-glass) / 12%) 0px, rgb(var(--neo-glass) / 12%) 1px, transparent 1px, transparent 14px)',
                      }}
                    />

                    {/* Левый / верхний ограничитель */}
                    <span
                      data-testid={negBlocked ? `shift-anti-undo-${i}-${negDir}` : undefined}
                      aria-hidden="true"
                      className={`relative z-10 ${
                        !isRowAxis && boardSize >= 7 ? 'w-6 h-6 [@media(min-width:380px)]:w-7 [@media(min-width:380px)]:h-7' : 'w-7 h-7'
                      } rounded-md flex items-center justify-center font-mono text-xs font-bold pointer-events-none ${
                        negBlocked
                          ? 'bg-rose-950/80 border border-rose-600 text-rose-200 shadow-[shadow:var(--neo-shift-stop-danger-shadow)]'
                          : isDraggingThis && trackDrag.activeDir === negDir
                            ? 'bg-blue-600 text-white border border-blue-300/70 shadow-[shadow:var(--neo-shift-stop-active-shadow)]'
                            : 'bg-background-panel/80 border border-white/10 text-zinc-400'
                      }`}
                    >
                      {negBlocked ? (
                        <Icons.Lock className="w-3.5 h-3.5 text-rose-300" />
                      ) : isRowAxis ? (
                        '◀'
                      ) : (
                        '▲'
                      )}
                    </span>

                    {/* Тактическая каретка с номером линии */}
                    <div
                      aria-hidden="true"
                      style={{
                        transform: handleTransform,
                        transition:
                          isDraggingThis || shouldReduceMotion
                            ? 'none'
                            : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                      className={`absolute left-1/2 top-1/2 z-20 pointer-events-none rounded-lg border flex items-center justify-center font-mono font-bold ${
                        isRowAxis
                          ? `${boardSize >= 7 ? 'h-8' : 'h-9'} w-24 flex-row gap-2 text-sm`
                          : boardSize >= 7
                            ? 'w-7 [@media(min-width:380px)]:w-8 sm:w-9 h-20 flex-col gap-1 text-xs sm:text-sm'
                            : 'w-9 h-20 flex-col gap-1.5 text-sm'
                      } ${
                        isBlockedNow
                          ? 'bg-rose-950 border-rose-600 text-rose-100 shadow-[shadow:var(--neo-shift-handle-danger-shadow)]'
                          : isArmed
                            ? 'bg-blue-600 border-blue-300 text-white shadow-[shadow:var(--neo-shift-handle-active-shadow)]'
                            : isDraggingThis
                              ? 'bg-[var(--neo-shift-handle-selected)] border-blue-400/80 text-white shadow-[shadow:var(--neo-shift-handle-selected-shadow)]'
                              : 'bg-gradient-to-b from-[var(--neo-shift-handle-top)] to-[var(--neo-shift-handle-bottom)] border-white/15 text-zinc-100 shadow-[shadow:var(--neo-shift-handle-idle-shadow)]'
                      }`}
                    >
                      <span className="text-[11px] opacity-45">{isRowAxis ? '⋮' : '⋯'}</span>
                      <span>{i + 1}</span>
                      <span className="text-[11px] opacity-45">{isRowAxis ? '⋮' : '⋯'}</span>
                    </div>

                    {/* Правый / нижний ограничитель */}
                    <span
                      data-testid={posBlocked ? `shift-anti-undo-${i}-${posDir}` : undefined}
                      aria-hidden="true"
                      className={`relative z-10 ${
                        !isRowAxis && boardSize >= 7 ? 'w-6 h-6 [@media(min-width:380px)]:w-7 [@media(min-width:380px)]:h-7' : 'w-7 h-7'
                      } rounded-md flex items-center justify-center font-mono text-xs font-bold pointer-events-none ${
                        posBlocked
                          ? 'bg-rose-950/80 border border-rose-600 text-rose-200 shadow-[shadow:var(--neo-shift-stop-danger-shadow)]'
                          : isDraggingThis && trackDrag.activeDir === posDir
                            ? 'bg-blue-600 text-white border border-blue-300/70 shadow-[shadow:var(--neo-shift-stop-active-shadow)]'
                            : 'bg-background-panel/80 border border-white/10 text-zinc-400'
                      }`}
                    >
                      {posBlocked ? (
                        <Icons.Lock className="w-3.5 h-3.5 text-rose-300" />
                      ) : isRowAxis ? (
                        '▶'
                      ) : (
                        '▼'
                      )}
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
