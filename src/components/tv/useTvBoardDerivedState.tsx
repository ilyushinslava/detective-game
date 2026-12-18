import React, { useEffect, useMemo, useState } from 'react';
import { TROPHIES_REQUIRED, spyGoal } from '../../constants/gameRules';
import {
  getKillerRoleName,
  getDetectiveRoleName,
} from '../../constants/gameMeta';
import { isOppositeShift } from '../../utils/gameLogic';
import { soundManager } from '../../utils/audio';
import type { SuspenseClimaxState } from '../../utils/tvDramaturgy';
import type { GameState, LastShift } from '../../types/game';
import { ActionIcons } from '../ui/ActionIcons';

export type TvCityTensionLevel = 'ROUTINE' | 'ALERT' | 'PARANOIA' | 'PANIC';

export const TV_TENSION_STAGES: Array<{
  id: TvCityTensionLevel;
  label: string;
  percent: number;
  labelClass: string;
  barClass: string;
  dotClass: string;
  boardAccentClass: string;
  atmosphereGlow: string;
}> = [
  {
    id: 'ROUTINE',
    label: 'ШТАТНЫЙ РЕЖИМ',
    percent: 24,
    labelClass: 'text-blue-300',
    barClass: 'bg-gradient-to-r from-blue-600 to-blue-400',
    dotClass: 'bg-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.85)]',
    boardAccentClass:
      'border-t-blue-500/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_60px_rgba(0,0,0,0.9),0_0_40px_rgba(37,99,235,0.2)]',
    atmosphereGlow: 'radial-gradient(ellipse 95% 55% at 50% -8%, rgba(37, 99, 235, 0.24), transparent 65%)',
  },
  {
    id: 'ALERT',
    label: 'ТРЕВОГА',
    percent: 52,
    labelClass: 'text-amber-300',
    barClass: 'bg-gradient-to-r from-amber-600 to-amber-400',
    dotClass: 'bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.85)]',
    boardAccentClass:
      'border-t-amber-500/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_60px_rgba(0,0,0,0.9),0_0_44px_rgba(245,158,11,0.22)]',
    atmosphereGlow: 'radial-gradient(ellipse 98% 58% at 50% -8%, rgba(217, 119, 6, 0.24), transparent 66%)',
  },
  {
    id: 'PARANOIA',
    label: 'ПАРАНОЙЯ',
    percent: 78,
    labelClass: 'text-rose-300',
    barClass: 'bg-gradient-to-r from-amber-500 to-rose-500',
    dotClass: 'bg-rose-400 shadow-[0_0_9px_rgba(244,63,94,0.85)]',
    boardAccentClass:
      'border-t-rose-500/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_20px_60px_rgba(0,0,0,0.92),0_0_52px_rgba(225,29,72,0.28)]',
    atmosphereGlow: 'radial-gradient(ellipse 100% 62% at 50% -8%, rgba(225, 29, 72, 0.28), transparent 68%)',
  },
  {
    id: 'PANIC',
    label: 'ПАНИКА',
    percent: 96,
    labelClass: 'text-rose-400',
    barClass: 'bg-gradient-to-r from-rose-600 to-rose-400',
    dotClass: 'bg-rose-500 shadow-[0_0_12px_rgba(225,29,72,0.95)]',
    boardAccentClass:
      'border-t-rose-400/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_22px_65px_rgba(0,0,0,0.94),0_0_65px_rgba(225,29,72,0.42)]',
    atmosphereGlow: 'radial-gradient(ellipse 105% 68% at 50% -8%, rgba(225, 29, 72, 0.4), transparent 70%)',
  },
];

interface UseTvBoardDerivedStateParams {
  gameState: GameState;
  selectedLine: LastShift | { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null;
  turnDeadline?: number | null;
  isFinished: boolean;
  isPauseOpen: boolean;
  isDisconnected: boolean;
  activeSuspenseClimax: SuspenseClimaxState | null;
}

export function useTvBoardDerivedState({
  gameState,
  selectedLine,
  turnDeadline,
  isFinished,
  isPauseOpen,
  isDisconnected,
  activeSuspenseClimax,
}: UseTvBoardDerivedStateParams) {
  const isSecretService = gameState?.mode === 'SECRET_SERVICE';
  const spies = gameState?.spies || [];
  const activeSpyIndex = gameState?.activeSpyIndex ?? 0;
  const activeSpy = spies[activeSpyIndex];
  const currentTurn = gameState?.currentTurn || 'KILLER';
  const isKillerTurn = currentTurn === 'KILLER';

  let killerScore = 0;
  let killerTarget = 4;
  let detectiveScore = 0;
  let detectiveTarget = 1;

  if (isSecretService) {
    killerTarget = gameState?.spyTargetTrophies ?? spyGoal(spies.length);
    detectiveTarget = killerTarget;
  } else if (gameState?.mode === 'LINE_UP') {
    killerScore = gameState?.duelPenalties?.KILLER ?? 0;
    detectiveScore = gameState?.duelPenalties?.DETECTIVE ?? 0;
    killerTarget = 3;
    detectiveTarget = 3;
  } else if (gameState?.mode === 'THIEF_HUNT') {
    killerScore = gameState?.trophiesKiller ?? 0;
    killerTarget = TROPHIES_REQUIRED;
  } else if (gameState?.mode === 'MANIAC_VS_OPERATIVE') {
    killerScore = gameState?.killCount ?? 0;
    killerTarget = 4;
  }

  const activeTurnName = useMemo(() => {
    if (isSecretService) return activeSpy?.name || 'Агент';
    return isKillerTurn ? getKillerRoleName(gameState?.mode) : getDetectiveRoleName(gameState?.mode);
  }, [isSecretService, activeSpy, gameState?.mode, isKillerTurn]);

  const killerRoleName = getKillerRoleName(gameState?.mode);
  const detectiveRoleName = getDetectiveRoleName(gameState?.mode);

  const boardSize = gameState?.board?.length || 5;
  const flatCards = (gameState?.board || []).flat();

  const deadCardsCount = useMemo(() => flatCards.filter((c) => !c.isAlive).length, [flatCards]);
  const log = gameState?.log ?? [];
  const initialLogCount = log[1] === "Раунд 1: Первый ход." ? 2 : 0;
  const logEntriesCount = log.length - initialLogCount;
  const roundNumber = Math.max(1, Math.floor(logEntriesCount / 2) + 1);

  // Механика №3: Шкала паранойи / Накал в городе (авторасчёт из раунда и доли выбывших + ручное переключение)
  const autoTensionIdx = useMemo(() => {
    const totalCards = Math.max(1, flatCards.length);
    const eliminatedShare = deadCardsCount / totalCards;
    const goalRatio = killerTarget > 0 ? killerScore / killerTarget : 0;
    const roundProgress = Math.min(1, (roundNumber - 1) / 7);
    const metric = Math.max(goalRatio * 0.9, eliminatedShare * 2.2, roundProgress);
    if (metric >= 0.75) return 3;
    if (metric >= 0.5) return 2;
    if (metric >= 0.25) return 1;
    return 0;
  }, [flatCards.length, deadCardsCount, killerScore, killerTarget, roundNumber]);

  const tickEnabled = autoTensionIdx >= 2 && !isFinished && !isPauseOpen && !isDisconnected;
  useEffect(() => {
    if (!tickEnabled || !turnDeadline) return;
    let timer: ReturnType<typeof setTimeout>;
    const pulse = () => {
      const ms = turnDeadline - Date.now();
      if (ms <= 0) return;
      if (ms <= 10000) soundManager.playTensionTick(Math.ceil(ms / 1000));
      timer = setTimeout(pulse, ms > 10000 ? ms - 10000 : ms % 1000 || 1000);
    };
    pulse();
    return () => clearTimeout(timer);
  }, [tickEnabled, turnDeadline]);

  const [manualTensionIdx, setManualTensionIdx] = useState<number | null>(null);

  useEffect(() => {
    if (logEntriesCount === 0 && deadCardsCount === 0) {
      setManualTensionIdx(null);
    }
  }, [logEntriesCount, deadCardsCount]);

  const activeTensionIdx = manualTensionIdx ?? autoTensionIdx;
  const activeTension = TV_TENSION_STAGES[activeTensionIdx] ?? TV_TENSION_STAGES[0];

  const handleCycleTension = () => {
    soundManager.play('click');
    setManualTensionIdx((activeTensionIdx + 1) % TV_TENSION_STAGES.length);
  };

  const radarTargetId = gameState?.interrogationRadar?.targetId;
  const radarCoords = useMemo(() => {
    if (!radarTargetId || !gameState?.board) return null;
    for (let r = 0; r < boardSize; r++) {
      for (let c = 0; c < boardSize; c++) {
        if (gameState.board[r]?.[c]?.id === radarTargetId) {
          return { row: r, col: c };
        }
      }
    }
    return null;
  }, [radarTargetId, gameState?.board, boardSize]);

  const isRadarCell = (row: number, col: number) => {
    if (!radarCoords) return false;
    return Math.abs(radarCoords.row - row) <= 1 && Math.abs(radarCoords.col - col) <= 1;
  };

  const isRadarCenter = (row: number, col: number) => {
    if (!radarCoords) return false;
    return radarCoords.row === row && radarCoords.col === col;
  };

  const isLineSelected = (row: number, col: number) => {
    if (!selectedLine) return false;
    if (selectedLine.type === 'ROW' && selectedLine.index === row) return true;
    if (selectedLine.type === 'COL' && selectedLine.index === col) return true;
    return false;
  };

  const selectedLineType = selectedLine?.type || null;
  const selectedLineIdx = selectedLine ? selectedLine.index + 1 : 0;
  const selectedLineDir = (selectedLine as any)?.direction || null;
  const canPreviewShiftBackward = selectedLine
    ? !isOppositeShift(gameState?.lastShift ?? null, selectedLine.type, selectedLine.index, 'BACKWARD')
    : false;
  const canPreviewShiftForward = selectedLine
    ? !isOppositeShift(gameState?.lastShift ?? null, selectedLine.type, selectedLine.index, 'FORWARD')
    : false;
  const showShiftPreviewBackward = Boolean(
    selectedLine &&
      !activeSuspenseClimax &&
      canPreviewShiftBackward &&
      (!selectedLineDir || selectedLineDir === 'BACKWARD')
  );
  const showShiftPreviewForward = Boolean(
    selectedLine &&
      !activeSuspenseClimax &&
      canPreviewShiftForward &&
      (!selectedLineDir || selectedLineDir === 'FORWARD')
  );

  const roleSpecificActions = useMemo(() => {
    if (gameState?.mode === 'THIEF_HUNT') {
      if (isKillerTurn) {
        return [
          { name: 'КРАЖА', desc: 'Кража трофея у соседа в радиусе 3×3', badge: 'ДОСТУПНО', icon: <ActionIcons.Rob className="w-3.5 h-3.5 text-amber-400" />, tone: 'amber' as const },
          { name: 'КОНСПИРАЦИЯ', desc: 'Смена маскировки на новую', badge: 'ДОСТУПНО', icon: <ActionIcons.Disguise className="w-3.5 h-3.5 text-zinc-300" />, tone: 'neutral' as const },
        ];
      }
      return [
        { name: 'ВЫЗОВ ПАТРУЛЯ', desc: 'Заменить патрульного. Грабитель получит 1 сокровище', badge: 'ДОСТУПНО', icon: <ActionIcons.Patrol className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
        { name: 'ЗАДЕРЖАНИЕ', desc: 'Поимка грабителя с поличным', badge: '', icon: <ActionIcons.Arrest className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
      ];
    }
    if (gameState?.mode === 'SECRET_SERVICE') {
      return [
        { name: 'РАЗОБЛАЧЕНИЕ', desc: 'Проверка принадлежности к спецслужбам', badge: 'ДОСТУПНО', icon: <ActionIcons.Kill className="w-3.5 h-3.5 text-rose-400" />, tone: 'red' as const },
        { name: 'ОПРОС СВИДЕТЕЛЕЙ', desc: 'Сбор агентурных данных в секторе', badge: 'ДОСТУПНО', icon: <ActionIcons.Interrogate className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
        { name: 'ЗАЧИСТКА', desc: 'Устранение раскрытого агента', badge: 'ДОСТУПНО', icon: <ActionIcons.Cleanup className="w-3.5 h-3.5 text-zinc-300" />, tone: 'neutral' as const },
      ];
    }
    if (gameState?.mode === 'LINE_UP') {
      return [
        { name: 'ВОПРОС', desc: 'Выяснение примет подозреваемого', badge: 'ДОСТУПНО', icon: <ActionIcons.Interrogate className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
        { name: 'ОБВИНЕНИЕ', desc: 'Назвать тайную личность соперника', badge: '', icon: <ActionIcons.Arrest className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
      ];
    }
    if (isKillerTurn) {
      return [
        { name: 'ЛИКВИДАЦИЯ', desc: 'Устранение цели в радиусе 3×3', badge: 'ДОСТУПНО', icon: <ActionIcons.Kill className="w-3.5 h-3.5 text-rose-400" />, tone: 'red' as const },
        { name: 'ЗАЧИСТКА', desc: 'Сбор выбывших в конце поля', badge: 'ДОСТУПНО', icon: <ActionIcons.Cleanup className="w-3.5 h-3.5 text-zinc-300" />, tone: 'neutral' as const },
        { name: 'КОНСПИРАЦИЯ', desc: 'Смена тайной личности', badge: 'ДОСТУПНО', icon: <ActionIcons.Disguise className="w-3.5 h-3.5 text-zinc-300" />, tone: 'neutral' as const },
      ];
    }
    return [
      { name: 'ПРОВЕРКА АЛИБИ', desc: 'Опрос свидетеля в радиусе 3×3', badge: 'ДОСТУПНО', icon: <ActionIcons.Exonerate className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
      { name: 'ЗАДЕРЖАНИЕ', desc: 'Задержание подозреваемого маньяка', badge: '', icon: <ActionIcons.Arrest className="w-3.5 h-3.5 text-blue-400" />, tone: 'blue' as const },
    ];
  }, [gameState?.mode, isKillerTurn]);

  return {
    isSecretService,
    spies,
    isKillerTurn,
    killerScore,
    killerTarget,
    detectiveScore,
    detectiveTarget,
    activeTurnName,
    killerRoleName,
    detectiveRoleName,
    boardSize,
    flatCards,
    roundNumber,
    activeTension,
    handleCycleTension,
    isRadarCell,
    isRadarCenter,
    isLineSelected,
    selectedLineType,
    selectedLineIdx,
    selectedLineDir,
    showShiftPreviewBackward,
    showShiftPreviewForward,
    roleSpecificActions,
  };
}
