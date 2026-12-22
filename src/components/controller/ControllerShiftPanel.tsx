import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { LastShift } from '../../types/game';
import { Button } from '../ui/Button';
import { ControllerIcons as Icons } from './controllerIcons';
import { hapticImpactLight, hapticError } from '../../utils/haptics';
import {
  type ShiftAxis,
  type ShiftControlMode,
  type ShiftDirection,
  type ShiftFlowDirection,
  RAIL_PREVIEW_THRESHOLD_PX,
  RAIL_COMMIT_THRESHOLD_PX,
  RAIL_MAX_OFFSET_PX,
  RAIL_BLOCKED_STOP_PX,
  CROSSHAIR_AXIS_LOCK_PX,
  CROSSHAIR_COMMIT_THRESHOLD_PX,
  CROSSHAIR_BLOCKED_STOP_PX,
  readSavedShiftMode,
  saveShiftMode,
  toFlowDirection,
  isShiftLineDirUndo,
  getBlockedDirectionForLine,
  getDirectionLabelRu,
} from './shiftPanelUtils';

export type ShiftWizardStep =
  | 'IDLE'          // 0: Основной экран хода
  | 'SELECT_LINE'   // Активная панель манёвра (Рельсы / Перекрёсток)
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

interface RailDragState {
  index: number;
  pointerId: number;
  startCoord: number;
  offsetPx: number;
  activeDir: ShiftDirection | null;
  armed: boolean;
  blocked: boolean;
}

interface CrosshairDragState {
  pointerId: number;
  startRow: number;
  startCol: number;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  lockedAxis: ShiftAxis | null;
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
  const shouldReduceMotion = useReducedMotion();
  const [controlMode, setControlMode] = useState<ShiftControlMode>(() => readSavedShiftMode());
  const [statusText, setStatusText] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'neutral' | 'law' | 'threat'>('neutral');

  // Состояние активного свайпа в «Рельсах»
  const [railDrag, setRailDrag] = useState<RailDragState | null>(null);
  const [shakeRailIndex, setShakeRailIndex] = useState<number | null>(null);

  // Состояние активного свайпа в «Перекрёстке»
  const [crossDrag, setCrossDrag] = useState<CrosshairDragState | null>(null);
  const [shakeCrosshair, setShakeCrosshair] = useState(false);

  const submittedRef = useRef(false);
  const lastSentLineKeyRef = useRef<string | null>(null);
  const lastSentShiftKeyRef = useRef<string | null>(null);
  const railBlockedFiredRef = useRef(false);
  const railArmedRef = useRef(false);
  const crossBlockedFiredRef = useRef(false);
  const crossArmedRef = useRef(false);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const crosshairPadRef = useRef<HTMLDivElement | null>(null);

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
      setRailDrag(null);
      setCrossDrag(null);
      setStatusText(null);
      setStatusTone('neutral');
      return;
    }
    submittedRef.current = false;
  }, [shiftStep]);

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

  const triggerBlockedShake = useCallback((target: 'crosshair' | number) => {
    hapticError();
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    if (target === 'crosshair') {
      setShakeCrosshair(true);
      shakeTimerRef.current = setTimeout(() => setShakeCrosshair(false), 260);
    } else {
      setShakeRailIndex(target);
      shakeTimerRef.current = setTimeout(() => setShakeRailIndex(null), 260);
    }
  }, []);

  const commitShift = useCallback(
    (axis: ShiftAxis, index: number, dir: ShiftDirection) => {
      if (submittedRef.current || isSubmitting) return;
      if (checkLineDirUndo(axis, index, dir)) {
        triggerBlockedShake(controlMode === 'crosshair' ? 'crosshair' : index);
        setStatusText('Блок · Anti-Undo');
        setStatusTone('threat');
        return;
      }
      submittedRef.current = true;
      lastSentLineKeyRef.current = null;
      lastSentShiftKeyRef.current = null;
      setSelectedAxis(axis);
      setSelectedIndex(index);
      handleExecuteShift(dir, { type: axis, index });
    },
    [isSubmitting, checkLineDirUndo, triggerBlockedShake, controlMode, setSelectedAxis, setSelectedIndex, handleExecuteShift]
  );

  const handleModeChange = (nextMode: ShiftControlMode) => {
    if (nextMode === controlMode) return;
    hapticImpactLight();
    setControlMode(nextMode);
    saveShiftMode(nextMode);
    setRailDrag(null);
    setCrossDrag(null);
    setStatusText(null);
    setStatusTone('neutral');
    emitPreviewCancel();
  };

  const handleAxisChange = (nextAxis: ShiftAxis) => {
    if (nextAxis === selectedAxis) return;
    hapticImpactLight();
    setSelectedAxis(nextAxis);
    setRailDrag(null);
    setStatusText(null);
    setStatusTone('neutral');
    emitPreviewCancel();
  };

  // === ОБРАБОТЧИКИ РЕЖИМА «РЕЛЬСЫ» ===
  const handleRailPointerDown = (index: number, e: React.PointerEvent<HTMLDivElement>) => {
    if (submittedRef.current || isSubmitting) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom / браузеры без поддержки setPointerCapture
    }

    const startCoord = selectedAxis === 'ROW' ? e.clientX : e.clientY;
    railBlockedFiredRef.current = false;
    railArmedRef.current = false;

    setSelectedIndex(index);
    setRailDrag({
      index,
      pointerId: e.pointerId,
      startCoord,
      offsetPx: 0,
      activeDir: null,
      armed: false,
      blocked: false,
    });
    setStatusText(`${selectedAxis === 'ROW' ? 'Ряд' : 'Столбец'} ${index + 1} · потяните`);
    setStatusTone('law');

    hapticImpactLight();
    emitLinePreview(selectedAxis, index);
  };

  const handleRailPointerMove = (index: number, e: React.PointerEvent<HTMLDivElement>) => {
    if (!railDrag || railDrag.index !== index || railDrag.pointerId !== e.pointerId) return;
    if (submittedRef.current || isSubmitting) return;

    const coord = selectedAxis === 'ROW' ? e.clientX : e.clientY;
    const rawDelta = coord - railDrag.startCoord;
    const absDelta = Math.abs(rawDelta);
    const negDir: ShiftDirection = selectedAxis === 'ROW' ? 'LEFT' : 'UP';
    const posDir: ShiftDirection = selectedAxis === 'ROW' ? 'RIGHT' : 'DOWN';
    const dir: ShiftDirection = rawDelta < 0 ? negDir : posDir;

    // Проверка Anti-Undo
    if (absDelta >= RAIL_PREVIEW_THRESHOLD_PX && checkLineDirUndo(selectedAxis, index, dir)) {
      const stopOffset = Math.sign(rawDelta) * Math.min(absDelta, RAIL_BLOCKED_STOP_PX);
      if (!railBlockedFiredRef.current) {
        railBlockedFiredRef.current = true;
        railArmedRef.current = false;
        triggerBlockedShake(index);
        if (railDrag.activeDir) {
          emitLinePreview(selectedAxis, index);
        }
        setStatusText('Блок · Anti-Undo');
        setStatusTone('threat');
      }
      setRailDrag((prev) =>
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

    if (absDelta < RAIL_PREVIEW_THRESHOLD_PX) {
      railBlockedFiredRef.current = false;
      railArmedRef.current = false;
      if (railDrag.activeDir) {
        emitPreviewCancel();
        setStatusText('Отмена превью');
        setStatusTone('neutral');
      }
      setRailDrag((prev) =>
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

    railBlockedFiredRef.current = false;
    const clampedOffset = Math.max(-RAIL_MAX_OFFSET_PX, Math.min(RAIL_MAX_OFFSET_PX, rawDelta));
    const nextArmed = absDelta >= RAIL_COMMIT_THRESHOLD_PX;

    if (railDrag.activeDir !== dir) {
      emitShiftPreview(selectedAxis, index, dir);
    }
    if (nextArmed && !railArmedRef.current) {
      hapticImpactLight();
    }
    railArmedRef.current = nextArmed;

    setStatusText(
      nextArmed
        ? `Отпустите → ${getDirectionLabelRu(dir)}`
        : `${selectedAxis === 'ROW' ? 'Ряд' : 'Столбец'} ${index + 1} · ${getDirectionLabelRu(dir)}`
    );
    setStatusTone('law');

    setRailDrag((prev) =>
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

  const finishRailDrag = (index: number, e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!railDrag || railDrag.index !== index || railDrag.pointerId !== e.pointerId) return;

    const shouldCommit =
      !cancelled &&
      railDrag.armed &&
      railDrag.activeDir !== null &&
      !railDrag.blocked &&
      !checkLineDirUndo(selectedAxis, index, railDrag.activeDir);
    const commitDir = railDrag.activeDir;

    setRailDrag(null);
    railBlockedFiredRef.current = false;
    railArmedRef.current = false;

    if (shouldCommit && commitDir) {
      commitShift(selectedAxis, index, commitDir);
    } else {
      emitPreviewCancel();
      setStatusText(null);
      setStatusTone('neutral');
    }
  };

  const handleRailKeyDown = (index: number, e: React.KeyboardEvent<HTMLDivElement>) => {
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

  // === ОБРАБОТЧИКИ РЕЖИМА «ПЕРЕКРЁСТОК» ===
  const handleCrosshairPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (submittedRef.current || isSubmitting) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pad = crosshairPadRef.current;
    if (!pad) return;

    const rect = pad.getBoundingClientRect();
    const width = rect.width || 240;
    const height = rect.height || 240;
    const localX = Math.max(0, Math.min(width, e.clientX - rect.left));
    const localY = Math.max(0, Math.min(height, e.clientY - rect.top));
    const startCol = Math.min(boardSize - 1, Math.max(0, Math.floor((localX / width) * boardSize)));
    const startRow = Math.min(boardSize - 1, Math.max(0, Math.floor((localY / height) * boardSize)));

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom / браузеры без поддержки setPointerCapture
    }

    crossBlockedFiredRef.current = false;
    crossArmedRef.current = false;

    setCrossDrag({
      pointerId: e.pointerId,
      startRow,
      startCol,
      startX: localX,
      startY: localY,
      curX: localX,
      curY: localY,
      lockedAxis: null,
      activeDir: null,
      armed: false,
      blocked: false,
    });
    setStatusText(`Ряд ${startRow + 1} × Столбец ${startCol + 1}`);
    setStatusTone('law');

    hapticImpactLight();
    emitLinePreview('ROW', startRow);
  };

  const handleCrosshairPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!crossDrag || crossDrag.pointerId !== e.pointerId) return;
    if (submittedRef.current || isSubmitting) return;
    const pad = crosshairPadRef.current;
    if (!pad) return;

    const rect = pad.getBoundingClientRect();
    const width = rect.width || 240;
    const height = rect.height || 240;
    const curX = Math.max(0, Math.min(width, e.clientX - rect.left));
    const curY = Math.max(0, Math.min(height, e.clientY - rect.top));
    const dx = curX - crossDrag.startX;
    const dy = curY - crossDrag.startY;
    const dist = Math.hypot(dx, dy);

    // Возврат к центру снимает фиксацию оси и отменяет превью
    if (dist < CROSSHAIR_AXIS_LOCK_PX) {
      crossBlockedFiredRef.current = false;
      crossArmedRef.current = false;
      if (crossDrag.activeDir || crossDrag.lockedAxis) {
        emitPreviewCancel();
        setStatusText('Отмена превью');
        setStatusTone('neutral');
      }
      setCrossDrag((prev) =>
        prev
          ? {
              ...prev,
              curX,
              curY,
              lockedAxis: null,
              activeDir: null,
              armed: false,
              blocked: false,
            }
          : null
      );
      return;
    }

    const lockedAxis: ShiftAxis =
      crossDrag.lockedAxis ?? (Math.abs(dx) >= Math.abs(dy) ? 'ROW' : 'COL');
    const lineIndex = lockedAxis === 'ROW' ? crossDrag.startRow : crossDrag.startCol;
    const delta = lockedAxis === 'ROW' ? dx : dy;
    const absDelta = Math.abs(delta);
    const dir: ShiftDirection =
      lockedAxis === 'ROW'
        ? delta < 0
          ? 'LEFT'
          : 'RIGHT'
        : delta < 0
          ? 'UP'
          : 'DOWN';

    // Anti-Undo
    if (checkLineDirUndo(lockedAxis, lineIndex, dir)) {
      const stopX =
        lockedAxis === 'ROW'
          ? crossDrag.startX + Math.sign(delta) * Math.min(absDelta, CROSSHAIR_BLOCKED_STOP_PX)
          : crossDrag.startX;
      const stopY =
        lockedAxis === 'COL'
          ? crossDrag.startY + Math.sign(delta) * Math.min(absDelta, CROSSHAIR_BLOCKED_STOP_PX)
          : crossDrag.startY;

      if (!crossBlockedFiredRef.current) {
        crossBlockedFiredRef.current = true;
        crossArmedRef.current = false;
        triggerBlockedShake('crosshair');
        if (crossDrag.activeDir) {
          emitPreviewCancel();
        }
        setStatusText('Блок · Anti-Undo');
        setStatusTone('threat');
      }
      setCrossDrag((prev) =>
        prev
          ? {
              ...prev,
              curX: stopX,
              curY: stopY,
              lockedAxis,
              activeDir: null,
              armed: false,
              blocked: true,
            }
          : null
      );
      return;
    }

    crossBlockedFiredRef.current = false;
    if (crossDrag.activeDir !== dir || crossDrag.lockedAxis !== lockedAxis) {
      emitShiftPreview(lockedAxis, lineIndex, dir);
    }

    const nextArmed = absDelta >= CROSSHAIR_COMMIT_THRESHOLD_PX;
    if (nextArmed && !crossArmedRef.current) {
      hapticImpactLight();
    }
    crossArmedRef.current = nextArmed;

    setStatusText(
      nextArmed
        ? `Отпустите → ${lockedAxis === 'ROW' ? 'Ряд' : 'Столбец'} ${lineIndex + 1} ${getDirectionLabelRu(dir)}`
        : `${lockedAxis === 'ROW' ? 'Ряд' : 'Столбец'} ${lineIndex + 1} · ${getDirectionLabelRu(dir)}`
    );
    setStatusTone('law');

    setCrossDrag((prev) =>
      prev
        ? {
            ...prev,
            curX: lockedAxis === 'ROW' ? curX : prev.startX,
            curY: lockedAxis === 'COL' ? curY : prev.startY,
            lockedAxis,
            activeDir: dir,
            armed: nextArmed,
            blocked: false,
          }
        : null
    );
  };

  const finishCrosshairDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!crossDrag || crossDrag.pointerId !== e.pointerId) return;

    const lockedAxis = crossDrag.lockedAxis;
    const activeDir = crossDrag.activeDir;
    const lineIndex = lockedAxis === 'ROW' ? crossDrag.startRow : crossDrag.startCol;
    const shouldCommit =
      !cancelled &&
      crossDrag.armed &&
      lockedAxis !== null &&
      activeDir !== null &&
      !crossDrag.blocked &&
      !checkLineDirUndo(lockedAxis, lineIndex, activeDir);

    setCrossDrag(null);
    crossBlockedFiredRef.current = false;
    crossArmedRef.current = false;

    if (shouldCommit && lockedAxis && activeDir) {
      commitShift(lockedAxis, lineIndex, activeDir);
    } else {
      emitPreviewCancel();
      setStatusText(null);
      setStatusTone('neutral');
    }
  };

  if (shiftStep === 'IDLE') return null;

  const isRowAxis = selectedAxis === 'ROW';
  const indices = Array.from({ length: boardSize }, (_, i) => i);

  // Вычисляем Anti-Undo барьер для «Перекрёстка»
  const crossAntiUndoBarrier = lastShift
    ? {
        axis: lastShift.type,
        index: lastShift.index,
        blockedDir: getBlockedDirectionForLine(lastShift, lastShift.type, lastShift.index),
      }
    : null;

  return (
    <div
      data-testid="controller-shift-panel"
      className="fixed inset-0 z-50 flex flex-col justify-end bg-neo-scrim/85 select-none"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Манёвр поля"
        initial={shouldReduceMotion ? false : { y: '100%' }}
        animate={{ y: 0 }}
        exit={shouldReduceMotion ? undefined : { y: '100%' }}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { type: 'spring', damping: 28, stiffness: 300 }
        }
        className="neo-modal-dossier w-full max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top)))] p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] rounded-t-neo-panel flex flex-col overflow-hidden bg-[#0E1117]"
      >
        <div className="neo-modal-spine" aria-hidden="true" />

        {/* Шапка панели манёвра */}
        <div className="relative z-10 min-h-11 flex items-center justify-between gap-2 border-b border-white/10 pb-2 shrink-0">
          <div className="flex flex-col min-w-0">
            <span className="font-display text-sm font-bold uppercase tracking-wider text-white">
              МАНЁВР ПОЛЯ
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
                (controlMode === 'rails'
                  ? isRowAxis
                    ? 'Потяните ряд влево или вправо'
                    : 'Потяните столбец вверх или вниз'
                  : 'Коснитесь точки и потяните по оси')}
            </span>
          </div>
          <Button
            variant="secondary"
            onClick={handleResetShift}
            className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation gap-1.5 uppercase shrink-0"
          >
            <Icons.Close className="w-3.5 h-3.5 text-zinc-400" />
            <span>Отмена</span>
          </Button>
        </div>

        {/* Сегментный переключатель РЕЛЬСЫ | ПЕРЕКРЁСТОК */}
        <div className="relative z-10 pt-2.5 pb-2 shrink-0">
          <div
            role="tablist"
            aria-label="Режим манёвра"
            className="grid grid-cols-2 gap-1 p-1 rounded-neo-control bg-[#07080B] border border-white/10 shadow-[inset_0_2px_6px_rgba(0,0,0,0.75)] max-w-sm mx-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={controlMode === 'rails'}
              data-testid="shift-mode-tab-rails"
              onClick={() => handleModeChange('rails')}
              className={`min-h-[44px] rounded-neo-control px-3 py-2 font-display text-xs font-bold uppercase tracking-wider touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 transition-colors duration-150 ${
                controlMode === 'rails'
                  ? 'bg-[#151922] text-white border border-blue-500/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_12px_rgba(37,99,235,0.28)]'
                  : 'bg-transparent text-zinc-400 border border-transparent hover:text-zinc-200'
              }`}
            >
              РЕЛЬСЫ
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlMode === 'crosshair'}
              data-testid="shift-mode-tab-crosshair"
              onClick={() => handleModeChange('crosshair')}
              className={`min-h-[44px] rounded-neo-control px-3 py-2 font-display text-xs font-bold uppercase tracking-wider touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 transition-colors duration-150 ${
                controlMode === 'crosshair'
                  ? 'bg-[#151922] text-white border border-blue-500/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_12px_rgba(37,99,235,0.28)]'
                  : 'bg-transparent text-zinc-400 border border-transparent hover:text-zinc-200'
              }`}
            >
              ПЕРЕКРЁСТОК
            </button>
          </div>
        </div>

        {/* Рабочая зона выбранного режима */}
        <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center py-1">
          {controlMode === 'rails' ? (
            <div data-testid="shift-rails-view" className="w-full max-w-sm mx-auto flex flex-col gap-2.5">
              {/* Переключатель оси: РЯД | СТОЛБЕЦ */}
              <div
                role="group"
                aria-label="Ось манёвра"
                className="grid grid-cols-2 gap-2 w-full"
              >
                <button
                  type="button"
                  aria-pressed={isRowAxis}
                  data-testid="shift-axis-row"
                  onClick={() => handleAxisChange('ROW')}
                  className={`min-h-[44px] rounded-neo-control px-3 py-2 flex items-center justify-center gap-2 font-display text-xs font-bold uppercase tracking-wider touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 transition-colors duration-150 ${
                    isRowAxis
                      ? 'bg-blue-600/20 text-white border border-blue-500/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                      : 'bg-[#07080B] text-zinc-400 border border-white/10 hover:text-zinc-200'
                  }`}
                >
                  <Icons.AxisHorizontal className="w-4 h-4 shrink-0" />
                  <span>РЯД</span>
                </button>
                <button
                  type="button"
                  aria-pressed={!isRowAxis}
                  data-testid="shift-axis-col"
                  onClick={() => handleAxisChange('COL')}
                  className={`min-h-[44px] rounded-neo-control px-3 py-2 flex items-center justify-center gap-2 font-display text-xs font-bold uppercase tracking-wider touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 transition-colors duration-150 ${
                    !isRowAxis
                      ? 'bg-blue-600/20 text-white border border-blue-500/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                      : 'bg-[#07080B] text-zinc-400 border border-white/10 hover:text-zinc-200'
                  }`}
                >
                  <Icons.AxisVertical className="w-4 h-4 shrink-0" />
                  <span>СТОЛБЕЦ</span>
                </button>
              </div>

              {/* Тактические дорожки 1..N */}
              <div
                data-testid="shift-rails-container"
                className={
                  isRowAxis
                    ? 'flex flex-col gap-1.5 w-full'
                    : 'grid gap-1.5 w-full h-[236px] sm:h-[268px]'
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
                  const isDraggingThis = railDrag?.index === i;
                  const isArmed = isDraggingThis && railDrag.armed;
                  const isBlockedNow = isDraggingThis && railDrag.blocked;
                  const isSelected = isDraggingThis || selectedIndex === i;
                  const offsetPx = isDraggingThis ? railDrag.offsetPx : 0;
                  const isShaking = shakeRailIndex === i;

                  const handleTransform = isRowAxis
                    ? `translate3d(calc(-50% + ${offsetPx}px), -50%, 0)`
                    : `translate3d(-50%, calc(-50% + ${offsetPx}px), 0)`;

                  return (
                    <motion.div
                      key={`${selectedAxis}-${i}`}
                      role="slider"
                      tabIndex={0}
                      aria-label={`${isRowAxis ? 'Ряд' : 'Столбец'} ${i + 1}`}
                      aria-valuemin={-1}
                      aria-valuemax={1}
                      aria-valuenow={
                        isDraggingThis && railDrag.activeDir
                          ? railDrag.activeDir === negDir
                            ? -1
                            : 1
                          : 0
                      }
                      data-testid={`shift-rail-track-${i}`}
                      data-axis={selectedAxis}
                      data-armed={isArmed ? 'true' : 'false'}
                      data-blocked={isBlockedNow ? 'true' : 'false'}
                      onPointerDown={(e) => handleRailPointerDown(i, e)}
                      onPointerMove={(e) => handleRailPointerMove(i, e)}
                      onPointerUp={(e) => finishRailDrag(i, e, false)}
                      onPointerCancel={(e) => finishRailDrag(i, e, true)}
                      onKeyDown={(e) => handleRailKeyDown(i, e)}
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
                          ? 'bg-rose-950/25 border-[#E11D48] shadow-[inset_0_2px_8px_rgba(0,0,0,0.7),0_0_14px_rgba(225,29,72,0.35)]'
                          : isArmed
                            ? 'bg-blue-950/35 border-blue-400 shadow-[inset_0_2px_8px_rgba(0,0,0,0.6),0_0_18px_rgba(37,99,235,0.4)]'
                            : isDraggingThis
                              ? 'bg-[#121722] border-[#2563EB] shadow-[inset_0_2px_8px_rgba(0,0,0,0.65),0_0_12px_rgba(37,99,235,0.28)]'
                              : isSelected
                                ? 'bg-[#10141D] border-white/20 shadow-[inset_0_2px_8px_rgba(0,0,0,0.65)]'
                                : 'bg-[#07080B] border-white/10 shadow-[inset_0_2px_8px_rgba(0,0,0,0.7)]'
                      }`}
                    >
                      {/* Металлические/угольные насечки дорожки */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none opacity-35"
                        style={{
                          backgroundImage: isRowAxis
                            ? 'repeating-linear-gradient(90deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1px, transparent 1px, transparent 14px)'
                            : 'repeating-linear-gradient(180deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1px, transparent 1px, transparent 14px)',
                        }}
                      />

                      {/* Левый / верхний ограничитель */}
                      <span
                        data-testid={negBlocked ? `shift-rail-anti-undo-${i}-${negDir}` : undefined}
                        aria-hidden="true"
                        className={`relative z-10 w-7 h-7 rounded-md flex items-center justify-center font-mono text-xs font-bold pointer-events-none ${
                          negBlocked
                            ? 'bg-rose-950/80 border border-[#E11D48] text-rose-200 shadow-[0_0_10px_rgba(225,29,72,0.45)]'
                            : isDraggingThis && railDrag.activeDir === negDir
                              ? 'bg-[#2563EB] text-white border border-blue-300/70 shadow-[0_0_12px_rgba(37,99,235,0.6)]'
                              : 'bg-[#151922]/80 border border-white/10 text-zinc-400'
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
                            : 'w-9 h-20 flex-col gap-1.5 text-sm'
                        } ${
                          isBlockedNow
                            ? 'bg-rose-950 border-[#E11D48] text-rose-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_16px_rgba(225,29,72,0.5)]'
                            : isArmed
                              ? 'bg-[#2563EB] border-blue-300 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_0_18px_rgba(37,99,235,0.65)]'
                              : isDraggingThis
                                ? 'bg-[#1A2742] border-blue-400/80 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_14px_rgba(37,99,235,0.45)]'
                                : 'bg-gradient-to-b from-[#1E2431] to-[#121620] border-white/15 text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_10px_rgba(0,0,0,0.65)]'
                        }`}
                      >
                        <span className="text-[11px] opacity-45">{isRowAxis ? '⋮' : '⋯'}</span>
                        <span>{i + 1}</span>
                        <span className="text-[11px] opacity-45">{isRowAxis ? '⋮' : '⋯'}</span>
                      </div>

                      {/* Правый / нижний ограничитель */}
                      <span
                        data-testid={posBlocked ? `shift-rail-anti-undo-${i}-${posDir}` : undefined}
                        aria-hidden="true"
                        className={`relative z-10 w-7 h-7 rounded-md flex items-center justify-center font-mono text-xs font-bold pointer-events-none ${
                          posBlocked
                            ? 'bg-rose-950/80 border border-[#E11D48] text-rose-200 shadow-[0_0_10px_rgba(225,29,72,0.45)]'
                            : isDraggingThis && railDrag.activeDir === posDir
                              ? 'bg-[#2563EB] text-white border border-blue-300/70 shadow-[0_0_12px_rgba(37,99,235,0.6)]'
                              : 'bg-[#151922]/80 border border-white/10 text-zinc-400'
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
          ) : (
            /* === РЕЖИМ «ПЕРЕКРЁСТОК» (БЕЗ ПЕРЕКЛЮЧАТЕЛЯ ОСИ, БЕЗ ПОРТРЕТОВ И ИМЁН) === */
            <div
              data-testid="shift-crosshair-view"
              className="w-full max-w-[312px] mx-auto grid grid-cols-[24px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_24px] gap-1.5 items-center justify-items-center"
            >
              {/* Номера рядов 1..N по левому краю */}
              <div
                data-testid="crosshair-row-labels"
                aria-hidden="true"
                className="col-start-1 row-start-1 grid h-full w-full gap-1"
                style={{ gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))` }}
              >
                {indices.map((r) => {
                  const isActiveRow =
                    crossDrag !== null &&
                    (crossDrag.lockedAxis === null || crossDrag.lockedAxis === 'ROW') &&
                    crossDrag.startRow === r;
                  const isAntiRow =
                    crossAntiUndoBarrier?.axis === 'ROW' && crossAntiUndoBarrier.index === r;

                  return (
                    <div
                      key={`cross-row-${r}`}
                      className={`relative flex items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                        isActiveRow
                          ? 'bg-[#2563EB] text-white shadow-[0_0_10px_rgba(37,99,235,0.55)]'
                          : 'bg-[#07080B] border border-white/10 text-zinc-400'
                      }`}
                    >
                      <span>{r + 1}</span>
                      {isAntiRow && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#E11D48] shadow-[0_0_6px_rgba(225,29,72,0.8)]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Тактическая координатная сетка N×N */}
              <motion.div
                ref={crosshairPadRef}
                role="application"
                aria-label={`Тактическая координатная сетка ${boardSize} на ${boardSize}`}
                data-testid="shift-crosshair-pad"
                data-locked-axis={crossDrag?.lockedAxis ?? ''}
                data-armed={crossDrag?.armed ? 'true' : 'false'}
                data-blocked={crossDrag?.blocked ? 'true' : 'false'}
                onPointerDown={handleCrosshairPointerDown}
                onPointerMove={handleCrosshairPointerMove}
                onPointerUp={(e) => finishCrosshairDrag(e, false)}
                onPointerCancel={(e) => finishCrosshairDrag(e, true)}
                animate={
                  shakeCrosshair && !shouldReduceMotion
                    ? { x: [0, -5, 5, -3, 3, 0] }
                    : { x: 0 }
                }
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.24 }}
                className={`col-start-2 row-start-1 relative w-full aspect-square max-h-[272px] rounded-neo-card border overflow-hidden touch-none select-none cursor-crosshair ${
                  crossDrag?.blocked
                    ? 'bg-rose-950/20 border-[#E11D48] shadow-[inset_0_4px_20px_rgba(0,0,0,0.75),0_0_16px_rgba(225,29,72,0.35)]'
                    : crossDrag?.armed
                      ? 'bg-[#0B1220] border-blue-400 shadow-[inset_0_4px_20px_rgba(0,0,0,0.7),0_0_20px_rgba(37,99,235,0.4)]'
                      : crossDrag
                        ? 'bg-[#0E1117] border-[#2563EB] shadow-[inset_0_4px_20px_rgba(0,0,0,0.75)]'
                        : 'bg-[#07080B] border-white/10 shadow-[inset_0_4px_20px_rgba(0,0,0,0.8)]'
                }`}
              >
                {/* Пустая сетка перекрестий N×N (без портретов и имён) */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 grid pointer-events-none"
                  style={{
                    gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: boardSize * boardSize }, (_, cellIdx) => (
                    <div
                      key={`cross-cell-${cellIdx}`}
                      data-testid="crosshair-grid-cell"
                      className="border-r border-b border-white/[0.06] flex items-center justify-center"
                    >
                      <span className="w-1 h-1 rounded-full bg-white/15" />
                    </div>
                  ))}
                </div>

                {/* Рубиновая метка-барьер Anti-Undo на запрещённом крае */}
                {crossAntiUndoBarrier?.blockedDir && (
                  <div
                    data-testid="crosshair-anti-undo-barrier"
                    data-blocked-dir={crossAntiUndoBarrier.blockedDir}
                    aria-hidden="true"
                    style={
                      crossAntiUndoBarrier.axis === 'ROW'
                        ? {
                            top: `${(crossAntiUndoBarrier.index / boardSize) * 100}%`,
                            height: `${100 / boardSize}%`,
                            left: crossAntiUndoBarrier.blockedDir === 'LEFT' ? 0 : undefined,
                            right: crossAntiUndoBarrier.blockedDir === 'RIGHT' ? 0 : undefined,
                          }
                        : {
                            left: `${(crossAntiUndoBarrier.index / boardSize) * 100}%`,
                            width: `${100 / boardSize}%`,
                            top: crossAntiUndoBarrier.blockedDir === 'UP' ? 0 : undefined,
                            bottom: crossAntiUndoBarrier.blockedDir === 'DOWN' ? 0 : undefined,
                          }
                    }
                    className={`absolute z-20 pointer-events-none flex items-center justify-center bg-rose-950/85 border-[#E11D48] shadow-[0_0_12px_rgba(225,29,72,0.65)] ${
                      crossAntiUndoBarrier.axis === 'ROW'
                        ? 'w-5 border-y border-x'
                        : 'h-5 border-x border-y'
                    }`}
                  >
                    <Icons.Lock className="w-3 h-3 text-rose-200" />
                  </div>
                )}

                {/* Горизонтальный луч пересечения */}
                {crossDrag && (crossDrag.lockedAxis === null || crossDrag.lockedAxis === 'ROW') && (
                  <div
                    aria-hidden="true"
                    style={{
                      top: `${(crossDrag.startRow / boardSize) * 100}%`,
                      height: `${100 / boardSize}%`,
                    }}
                    className={`absolute inset-x-0 z-10 pointer-events-none border-y ${
                      crossDrag.blocked
                        ? 'bg-rose-600/20 border-[#E11D48]'
                        : crossDrag.lockedAxis === 'ROW'
                          ? 'bg-blue-600/25 border-blue-400/80 shadow-[0_0_14px_rgba(37,99,235,0.45)]'
                          : 'bg-blue-600/15 border-blue-500/50'
                    }`}
                  />
                )}

                {/* Вертикальный луч пересечения */}
                {crossDrag && (crossDrag.lockedAxis === null || crossDrag.lockedAxis === 'COL') && (
                  <div
                    aria-hidden="true"
                    style={{
                      left: `${(crossDrag.startCol / boardSize) * 100}%`,
                      width: `${100 / boardSize}%`,
                    }}
                    className={`absolute inset-y-0 z-10 pointer-events-none border-x ${
                      crossDrag.blocked
                        ? 'bg-rose-600/20 border-[#E11D48]'
                        : crossDrag.lockedAxis === 'COL'
                          ? 'bg-blue-600/25 border-blue-400/80 shadow-[0_0_14px_rgba(37,99,235,0.45)]'
                          : 'bg-blue-600/15 border-blue-500/50'
                    }`}
                  />
                )}

                {/* Шайба-прицел (GPU transform) */}
                {crossDrag && (
                  <div
                    aria-hidden="true"
                    style={{
                      transform: `translate3d(${crossDrag.curX}px, ${crossDrag.curY}px, 0) translate(-50%, -50%)`,
                    }}
                    className={`absolute left-0 top-0 z-30 w-9 h-9 rounded-full border-2 flex items-center justify-center font-mono text-xs font-bold pointer-events-none ${
                      crossDrag.blocked
                        ? 'bg-rose-950/90 border-[#E11D48] text-rose-100 shadow-[0_0_16px_rgba(225,29,72,0.65)]'
                        : crossDrag.armed
                          ? 'bg-[#2563EB] border-blue-200 text-white shadow-[0_0_18px_rgba(37,99,235,0.8)]'
                          : 'bg-blue-950/85 border-[#2563EB] text-blue-100 shadow-[0_0_14px_rgba(37,99,235,0.55)]'
                    }`}
                  >
                    {crossDrag.blocked ? (
                      <Icons.Lock className="w-4 h-4 text-rose-200" />
                    ) : crossDrag.activeDir === 'LEFT' ? (
                      '◀'
                    ) : crossDrag.activeDir === 'RIGHT' ? (
                      '▶'
                    ) : crossDrag.activeDir === 'UP' ? (
                      '▲'
                    ) : crossDrag.activeDir === 'DOWN' ? (
                      '▼'
                    ) : (
                      '┼'
                    )}
                  </div>
                )}
              </motion.div>

              {/* Номера столбцов 1..N по нижнему краю */}
              <div
                data-testid="crosshair-col-labels"
                aria-hidden="true"
                className="col-start-2 row-start-2 grid w-full h-full gap-1"
                style={{ gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))` }}
              >
                {indices.map((c) => {
                  const isActiveCol =
                    crossDrag !== null &&
                    (crossDrag.lockedAxis === null || crossDrag.lockedAxis === 'COL') &&
                    crossDrag.startCol === c;
                  const isAntiCol =
                    crossAntiUndoBarrier?.axis === 'COL' && crossAntiUndoBarrier.index === c;

                  return (
                    <div
                      key={`cross-col-${c}`}
                      className={`relative flex items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                        isActiveCol
                          ? 'bg-[#2563EB] text-white shadow-[0_0_10px_rgba(37,99,235,0.55)]'
                          : 'bg-[#07080B] border border-white/10 text-zinc-400'
                      }`}
                    >
                      <span>{c + 1}</span>
                      {isAntiCol && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#E11D48] shadow-[0_0_6px_rgba(225,29,72,0.8)]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
