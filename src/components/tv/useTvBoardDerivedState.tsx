import React, { useMemo } from 'react';
import {
  BOARD_GRID_SIZE,
  TROPHIES_REQUIRED,
  WIN_CONDITIONS,
  spyGoal,
} from '../../constants/gameRules';
import {
  GAME_MODES,
  getKillerRoleName,
  getDetectiveRoleName,
} from '../../constants/gameMeta';
import { isOppositeShift } from '../../utils/gameLogic';
import type { SuspenseClimaxState } from '../../utils/tvDramaturgy';
import type { GameState, LastShift } from '../../types/game';
import { ActionIcons } from '../ui/ActionIcons';

interface UseTvBoardDerivedStateParams {
  gameState: GameState;
  selectedLine: LastShift | { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null;
  activeSuspenseClimax: SuspenseClimaxState | null;
}

export function useTvBoardDerivedState({
  gameState,
  selectedLine,
  activeSuspenseClimax,
}: UseTvBoardDerivedStateParams) {
  const isSecretService = gameState?.mode === GAME_MODES.SECRET_SERVICE;
  const spies = gameState?.spies || [];
  const activeSpyIndex = gameState?.activeSpyIndex ?? 0;
  const activeSpy = spies[activeSpyIndex];
  const currentTurn = gameState?.currentTurn || 'KILLER';
  const isKillerTurn = currentTurn === 'KILLER';

  let killerScore = 0;
  let killerTarget: number = WIN_CONDITIONS.MANIAC_VS_OPERATIVE.VICTIMS_REQUIRED;
  let detectiveScore = 0;
  let detectiveTarget: number = WIN_CONDITIONS.LINE_UP.ACCUSATIONS_TO_WIN;

  if (isSecretService) {
    killerTarget = gameState?.spyTargetTrophies ?? spyGoal(spies.length);
    detectiveTarget = killerTarget;
  } else if (gameState?.mode === GAME_MODES.LINE_UP) {
    killerScore = gameState?.duelPenalties?.KILLER ?? 0;
    detectiveScore = gameState?.duelPenalties?.DETECTIVE ?? 0;
    killerTarget = WIN_CONDITIONS.LINE_UP.MAX_ACCUSATIONS;
    detectiveTarget = WIN_CONDITIONS.LINE_UP.MAX_ACCUSATIONS;
  } else if (gameState?.mode === GAME_MODES.THIEF_HUNT) {
    killerScore = gameState?.trophiesKiller ?? 0;
    killerTarget = TROPHIES_REQUIRED;
  } else if (gameState?.mode === GAME_MODES.MANIAC_VS_OPERATIVE) {
    killerScore = gameState?.killCount ?? 0;
    killerTarget = WIN_CONDITIONS.MANIAC_VS_OPERATIVE.VICTIMS_REQUIRED;
  }

  const activeTurnName = useMemo(() => {
    if (isSecretService) return activeSpy?.name || 'Агент';
    return isKillerTurn ? getKillerRoleName(gameState?.mode) : getDetectiveRoleName(gameState?.mode);
  }, [isSecretService, activeSpy, gameState?.mode, isKillerTurn]);

  const killerRoleName = getKillerRoleName(gameState?.mode);
  const detectiveRoleName = getDetectiveRoleName(gameState?.mode);

  const boardSize = gameState?.board?.length || BOARD_GRID_SIZE;
  const flatCards = useMemo(() => gameState?.board?.flat() ?? [], [gameState?.board]);

  const log = gameState?.log ?? [];
  const initialLogCount = log[1] === "Раунд 1: Первый ход." ? 2 : 0;
  const logEntriesCount = log.length - initialLogCount;
  const roundNumber = Math.max(1, Math.floor(logEntriesCount / 2) + 1);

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
