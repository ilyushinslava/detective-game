import { useTranslation } from "../../i18n/context";
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import { summarizeCase } from '../CaseChronicle';
import { TvVictoryScreen, type TvRematchRoleAction } from './TvVictoryScreen';
import type { GameState, LastShift } from '../../types/game';
import {
  isActiveCharacter,
  isSecretServiceMode,
  GAME_MODES,
  getRoleName,
  getKillerRoleName,
  getDetectiveRoleName,
} from '../../constants/gameMeta';
import { partyService } from '../../utils/partyPeer';
import { getSpyFinalists, getWinningSpy } from '../../utils/gameLogic';
import {
  TV_SUSPENSE_CLIMAX_MS,
  collectArrestedIds,
  collectUnmaskedSpyIds,
  isReducedMotionPreferred,
  resolveAccusationSuspenseClimax,
  type RecentAccusationAction,
  type SuspenseClimaxState,
} from '../../utils/tvDramaturgy';
import { useSpatialNavigation } from '../../hooks/useSpatialNavigation';
import { playShiftSound, playEliminateSound, playRadarPing, playArrestSound, playStealSound } from '../../utils/tvAudio';
import { soundManager } from '../../utils/audio';
import { isActionRejectReason } from '../../utils/serverEvents';
import { useWakeLock } from '../../hooks/useWakeLock';
import { TvPauseModal } from './TvPauseModal';
import { TvCell } from './TvCell';
import { ExcludedCharacters, getExcludedCharacterIds, isCharacterTargetVictim } from '../character';
import { useTvBoardDerivedState } from './useTvBoardDerivedState';
import { useTvBoardControls } from './useTvBoardControls';
import { TvBoardHeader } from './TvBoardHeader';
import {
  TvBoardStageBanners,
  TvBoardGridOverlays,
  type TvBannerState,
} from './TvBoardStageOverlays';
import { TvBoardSidebar } from './TvBoardSidebar';

// Длительность показа причины отказа действия на ТВ (10-foot UI).
// Чуть больше, чем на мобильном (5000 мс), чтобы текст успели прочитать с дивана.
const RESULT_TRANSITION = { duration: 0.25, ease: 'easeOut' } as const;
const ERROR_TRANSITION = { duration: 0.35 };
const CELL_TRANSITION = { duration: 0.22, ease: 'easeOut' } as const;
const TV_REJECT_NOTICE_MS = 5500;

export interface TvBoardViewProps {
  gameState: GameState;
  selectedLine?: LastShift | { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null;
  secondsLeft?: number;
  turnDeadline?: number | null;
  onExit?: () => void;
  onRestart?: (roleAction?: TvRematchRoleAction) => void;
  onExitToLobby?: () => void;
  disconnectedPlayer?: { nickname?: string; clientId?: string; graceTimeoutSec: number } | null;
  hideExit?: boolean;
  isAIThinking?: boolean;
  roomCode?: string;
  morseCode?: string;
  players?: Record<string, { nickname: string; role?: string; isHost?: boolean }>;
}

export const TvBoardView: React.FC<TvBoardViewProps> = React.memo(({
  gameState,
  selectedLine = null,
  onExit,
  onRestart,
  onExitToLobby,
  disconnectedPlayer,
  hideExit = false,
  isAIThinking,
  roomCode,
  morseCode,
  players,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  useWakeLock({ enabled: true });

  const [suspenseClimax, setSuspenseClimax] = useState<SuspenseClimaxState | null>(null);
  const suspenseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevArrestedIdsRef = useRef<Set<string>>(collectArrestedIds(gameState));
  const prevUnmaskedSpyIdsRef = useRef<Set<string>>(collectUnmaskedSpyIds(gameState));
  const prevDuelAccusationsCountRef = useRef<number>(gameState?.duelAccusations?.length ?? 0);
  const lastAccusationActionRef = useRef<RecentAccusationAction | null>(null);
  const prevWinnerRef = useRef<GameState['winner']>(gameState?.winner ?? null);

  const clearSuspenseClimax = useCallback(() => {
    if (suspenseTimerRef.current !== null) {
      clearTimeout(suspenseTimerRef.current);
      suspenseTimerRef.current = null;
    }
    setSuspenseClimax(null);
  }, []);

  const incomingClimax =
    !prevWinnerRef.current && gameState?.winner && !suspenseClimax && !isReducedMotionPreferred()
      ? resolveAccusationSuspenseClimax({
          gameState,
          prevArrestedIds: prevArrestedIdsRef.current,
          prevUnmaskedSpyIds: prevUnmaskedSpyIdsRef.current,
          prevDuelAccusationsCount: prevDuelAccusationsCountRef.current,
          recentAction: lastAccusationActionRef.current,
        }, g)
      : null;
  const activeSuspenseClimax = suspenseClimax ?? incomingClimax;
  const isFinished = Boolean(gameState?.winner);
  const isVictoryScreenVisible = isFinished && !activeSuspenseClimax;
  const boardRef = useRef<HTMLDivElement>(null);
  const [errorCardId, setErrorCardId] = useState<string | null>(null);
  const excludedIds = useMemo(() => getExcludedCharacterIds(gameState), [gameState?.mode, gameState?.duelAccusations, gameState?.accusedTargets]);
  const uniformedOfficerSet = useMemo(
    () => new Set(gameState?.uniformedOfficers ?? []),
    [gameState?.uniformedOfficers],
  );

  const {
    focusedControl,
    setFocusedControl,
    isPauseOpen,
    activeDisconnected,
    isDisconnected,
  } = useTvBoardControls({
    boardRef,
    disconnectedPlayer,
    isFinished,
    hideExit,
    onRestart,
    onExit,
    clearSuspenseClimax,
  });

  useEffect(() => {
    if (isPauseOpen && suspenseClimax) {
      clearSuspenseClimax();
    }
  }, [isPauseOpen, suspenseClimax]);

  useSpatialNavigation({
    containerRef: boardRef,
    initialFocusSelector: '[data-tv-pause-btn="true"]',
    preventInitialScroll: true,
    enabled: !isFinished && !isPauseOpen && !isDisconnected,
  });

  const [showRejectNotice, setShowRejectNotice] = useState(false);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorCardTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 10-foot Режиссёрская система событийных баннеров над полем
  const [currentBanner, setCurrentBanner] = useState<TvBannerState | null>(null);
  const bannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentBannerPriorityRef = useRef<number>(99);

  const showBanner = (banner: TvBannerState, durationMs: number = 1800) => {
    if (currentBanner && currentBannerPriorityRef.current < banner.priority) {
      return;
    }
    if (bannerTimeoutRef.current) {
      clearTimeout(bannerTimeoutRef.current);
    }
    currentBannerPriorityRef.current = banner.priority;
    setCurrentBanner(banner);
    bannerTimeoutRef.current = setTimeout(() => {
      setCurrentBanner((prev) => {
        if (prev?.id === banner.id) {
          currentBannerPriorityRef.current = 99;
          return null;
        }
        return prev;
      });
    }, durationMs);
  };

  const isAITurn =
    gameState.opponent === 'AI' &&
    !gameState.winner &&
    (isSecretServiceMode(gameState.mode)
      ? gameState.spies?.[gameState.activeSpyIndex ?? 0]?.isAI === true
      : gameState.currentTurn !== gameState.playerRole);
  const activeAIThinking = Boolean(isAIThinking ?? isAITurn);

  // Гарантированно глушим эмбиент лобби при входе на доску ТВ и длинные джинглы при выходе/реванше
  useEffect(() => {
    soundManager.stopTvAmbient?.();
    soundManager.stopJingles?.();
    return () => {
      soundManager.stopJingles?.();
    };
  }, []);

  // Синхронизация геймплейного звука без дублей между socket action и STATE_SYNC
  const serializeShift = (shift: any): string | null =>
    shift ? `${shift.type}:${shift.index}:${shift.direction}` : null;

  const prevLogsCountRef = useRef<number>(gameState?.log?.length || (gameState as any)?.logs?.length || 0);
  const prevLastShiftKeyRef = useRef<string | null>(serializeShift(gameState?.lastShift));
  const prevShiftLogCountRef = useRef<number>(prevLogsCountRef.current);
  const lastSocketActionSoundAtRef = useRef<number>(0);
  const prevTurnRef = useRef<string | number | undefined>(undefined);

  useEffect(() => {
    if (!prevWinnerRef.current && gameState?.winner) {
      if (isReducedMotionPreferred()) {
        clearSuspenseClimax();
      } else {
        const climax = resolveAccusationSuspenseClimax({
          gameState,
          prevArrestedIds: prevArrestedIdsRef.current,
          prevUnmaskedSpyIds: prevUnmaskedSpyIdsRef.current,
          prevDuelAccusationsCount: prevDuelAccusationsCountRef.current,
          recentAction: lastAccusationActionRef.current,
        }, g);
        if (climax) {
          if (suspenseTimerRef.current !== null) {
            clearTimeout(suspenseTimerRef.current);
          }
          setSuspenseClimax(climax);
          setFocusedControl('NONE');
          soundManager.play('radar', 0.55);
          if (Date.now() - lastSocketActionSoundAtRef.current >= 800) {
            playArrestSound();
          }
          suspenseTimerRef.current = setTimeout(() => {
            suspenseTimerRef.current = null;
            setSuspenseClimax(null);
          }, TV_SUSPENSE_CLIMAX_MS);
        }
      }
    } else if (prevWinnerRef.current && !gameState?.winner) {
      // Старт реванша (SWAP / RANDOM / SAME): гасим победный трек и сбрасываем курсоры лога/сдвига
      clearSuspenseClimax();
      lastAccusationActionRef.current = null;
      soundManager.stopJingles?.();
      const resetLogsLen = gameState?.log?.length || (gameState as any)?.logs?.length || 0;
      prevLogsCountRef.current = resetLogsLen;
      prevShiftLogCountRef.current = resetLogsLen;
      prevLastShiftKeyRef.current = serializeShift(gameState?.lastShift);
      prevTurnRef.current = undefined;
      lastSocketActionSoundAtRef.current = 0;
      currentBannerPriorityRef.current = 99;
      for (const timer of [bannerTimeoutRef, rejectTimerRef, errorCardTimeoutRef]) {
        if (timer.current !== null) clearTimeout(timer.current);
        timer.current = null;
      }
      setCurrentBanner(null);
      setShowRejectNotice(false);
      setErrorCardId(null);
      setFocusedControl('NONE');
    }
    prevWinnerRef.current = gameState?.winner ?? null;
    prevArrestedIdsRef.current = collectArrestedIds(gameState);
    prevUnmaskedSpyIdsRef.current = collectUnmaskedSpyIds(gameState);
    prevDuelAccusationsCountRef.current = gameState?.duelAccusations?.length ?? 0;
  }, [gameState, setFocusedControl]);

  useEffect(() => {
    const logs = gameState?.log || (gameState as any)?.logs || [];
    if (logs.length < prevLogsCountRef.current) {
      prevLogsCountRef.current = logs.length;
      return;
    }
    if (logs.length > prevLogsCountRef.current) {
      const newEntries = logs.slice(prevLogsCountRef.current);
      prevLogsCountRef.current = logs.length;

      // Если звук действия уже проигран напрямую из события сокета "action", не дублируем его по STATE_SYNC
      if (Date.now() - lastSocketActionSoundAtRef.current < 800) {
        return;
      }

      for (const entry of newEntries) {
        const text = (typeof entry === 'string' ? entry : '').toLowerCase();
        if (text.includes('арест') || text.includes('раскрыт')) {
          playArrestSound();
        } else if (
          text.includes('ликвид') ||
          text.includes('убит') ||
          text.includes('устран') ||
          text.includes('погиб')
        ) {
          playEliminateSound();
        } else if (
          text.includes('допрос') ||
          text.includes('радар') ||
          text.includes('опрос') ||
          text.includes('вопрос') ||
          text.includes('импульс') ||
          text.includes('сканир') ||
          text.includes('радиоперехват')
        ) {
          playRadarPing();
        }
      }
    }
  }, [gameState?.log, (gameState as any)?.logs]);

  // Отслеживание смены хода и отображение 10-foot баннера перехода инициативы (Приоритет 3)
  useEffect(() => {
    if (!gameState || gameState.winner) return;
    const currentTurnKey = isSecretServiceMode(gameState.mode)
      ? gameState.activeSpyIndex
      : gameState.currentTurn;

    if (prevTurnRef.current !== undefined && prevTurnRef.current !== currentTurnKey) {
      soundManager.play('tapMenu', 0.45);
      if (isSecretServiceMode(gameState.mode)) {
        const spy = gameState.spies?.[gameState.activeSpyIndex ?? 0];
        const spyName = spy?.name || g.agent;
        showBanner({
          id: `turn_${Date.now()}`,
          priority: 3,
          title: g.spyTurn(spyName.toUpperCase()),
          tone: 'primary',
        }, 1500);
      } else {
        const isKillerTurn = gameState.currentTurn === 'KILLER';
        const turnRoleName = getRoleName(gameState.mode, gameState.currentTurn, lang).toUpperCase();
        showBanner({
          id: `turn_${Date.now()}`,
          priority: 3,
          title: g.turnName(turnRoleName),
          tone: isKillerTurn ? 'danger' : 'primary',
        }, 1500);
      }
    }
    prevTurnRef.current = currentTurnKey;
  }, [gameState?.currentTurn, gameState?.activeSpyIndex, gameState?.winner, gameState?.mode, gameState?.spies]);

  // Звуковой отклик и баннер на сдвиг поля (Приоритет 2, единый источник истины без ложных срабатываний на STATE_SYNC)
  useEffect(() => {
    const logs = gameState?.log || (gameState as any)?.logs || [];
    if (!gameState?.lastShift) {
      prevLastShiftKeyRef.current = null;
      prevShiftLogCountRef.current = logs.length;
      return;
    }

    const nextShiftKey = serializeShift(gameState.lastShift);
    const hasNewShiftLog =
      logs.length > prevShiftLogCountRef.current &&
      logs.slice(prevShiftLogCountRef.current).some((entry: unknown) => {
        const text = (typeof entry === 'string' ? entry : '').toLowerCase();
        return (
          text.includes('маневр') ||
          text.includes('сдвиг') ||
          text.includes('ряд') ||
          text.includes('столбец')
        );
      });

    prevShiftLogCountRef.current = logs.length;

    if (nextShiftKey !== prevLastShiftKeyRef.current || hasNewShiftLog) {
      prevLastShiftKeyRef.current = nextShiftKey;
      playShiftSound();
      const { type, index, direction } = gameState.lastShift;
      const isRow = type === 'ROW';
      const isForward = direction === 'FORWARD';
      const shiftDir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN' = isRow
        ? (isForward ? 'RIGHT' : 'LEFT')
        : (isForward ? 'DOWN' : 'UP');

      const dirText = isRow
        ? (isForward ? g.right : g.left)
        : (isForward ? g.down : g.up);

      showBanner({
        id: `shift_${Date.now()}`,
        priority: 2,
        title: isRow ? g.shiftRowNumber(index + 1) : g.shiftColumnNumber(index + 1),
        subtitle: g.directionName(dirText),
        tone: 'primary',
        shiftDir,
      }, 1600);
    }
  }, [gameState?.lastShift, gameState?.log, (gameState as any)?.logs]);

  // Реакция на входящие действия с мобильного пульта и сетевые события
  useEffect(() => {
    const unsub = partyService.subscribe("action", (action: any) => {
      if (
        action?.type === 'ACCUSE' ||
        action?.type === 'ARREST' ||
        action?.type === 'DUEL_ACCUSE' ||
        action?.type === 'ACCUSE_CHARACTER' ||
        action?.type === 'CAPTURE_SPY'
      ) {
        lastAccusationActionRef.current = {
          type: action.type,
          targetId: action.payload?.targetId || action.payload?.targetCardId,
          isMiss: Boolean(action.payload?.isMiss),
          at: Date.now(),
        };
      }
      if (
        action?.type === 'KILL_CHARACTER' ||
        action?.type === 'DUEL_ACCUSE' ||
        action?.type === 'ACCUSE_CHARACTER' ||
        action?.type === 'SPY_CATCH'
      ) {
        lastSocketActionSoundAtRef.current = Date.now();
        playEliminateSound();
        showBanner({
          id: `kill_${Date.now()}`,
          priority: 1,
          title: g.attack,
          subtitle: g.targetEliminated,
          tone: 'danger',
        }, 2000);
      } else if (action?.type === 'ACCUSE' || action?.type === 'CAPTURE_SPY') {
        lastSocketActionSoundAtRef.current = Date.now();
        if (action.payload?.isMiss) {
          soundManager.play('deny');
          showBanner({
            id: `deny_${Date.now()}`,
            priority: 1,
            title: g.wrongAccusation,
            subtitle: g.innocentCivilianArrested,
            tone: 'danger',
          }, 2000);
        } else {
          playArrestSound();
          showBanner({
            id: `arrest_${Date.now()}`,
            priority: 1,
            title: g.criminalArrested,
            subtitle: g.suspectCaughtRedHanded,
            tone: 'primary',
          }, 2000);
        }
      } else if (action?.type === 'ROB_NEIGHBOR') {
        lastSocketActionSoundAtRef.current = Date.now();
        playStealSound();
        showBanner({
          id: `steal_${Date.now()}`,
          priority: 1,
          title: g.trophyStolen,
          subtitle: g.goldCoinStolen,
          tone: 'warning',
        }, 2000);
      } else if (action?.type === 'EXONERATE') {
        lastSocketActionSoundAtRef.current = Date.now();
        soundManager.play('confirm');
        showBanner({
          id: `alibi_${Date.now()}`,
          priority: 1,
          title: g.alibiConfirmed,
          subtitle: g.civilianCleared,
          tone: 'primary',
        }, 2000);
      } else if (
        action?.type === 'DUEL_ASK_QUESTION' ||
        action?.type === 'INTERROGATE_SPY' ||
        action?.type === 'RADAR_SCAN'
      ) {
        lastSocketActionSoundAtRef.current = Date.now();
        playRadarPing();
      } else if (action?.type === 'SYNC_ERROR') {
        // Сервер шлёт SYNC_ERROR вместе с ACTION_REJECTED на один обычный отказ.
        // Для известных причин отказа плашку и звук обрабатывает ACTION_REJECTED,
        // иначе отказ прозвучал бы и отобразился дважды (дедупликация).
        if (isActionRejectReason(action?.reason)) {
          return;
        }
        soundManager.play('deny');
        const errId = action.payload?.errorCardId || action.payload?.targetId || action.errorCardId;
        if (errId) {
          setErrorCardId(errId);
          if (errorCardTimeoutRef.current) clearTimeout(errorCardTimeoutRef.current);
          errorCardTimeoutRef.current = setTimeout(() => setErrorCardId(null), 500);
        }
      } else if (action?.type === 'ACTION_REJECTED') {
        if (rejectTimerRef.current) {
          clearTimeout(rejectTimerRef.current);
        }
        setShowRejectNotice(true);
        rejectTimerRef.current = setTimeout(() => {
          setShowRejectNotice(false);
          rejectTimerRef.current = null;
        }, TV_REJECT_NOTICE_MS);
        soundManager.play('deny');
      } else if (action?.type === 'ERROR') {
        soundManager.play('deny');
        const errId = action.payload?.errorCardId || action.payload?.targetId || action.errorCardId;
        if (errId) {
          setErrorCardId(errId);
          if (errorCardTimeoutRef.current) clearTimeout(errorCardTimeoutRef.current);
          errorCardTimeoutRef.current = setTimeout(() => setErrorCardId(null), 500);
        }
      } else if (action?.type === 'TV_PAUSE_CHANGED') {
        setFocusedControl(action.isPaused ? 'CONTINUE' : 'NONE');
      } else if (action?.type === 'TV_TOGGLE_MUTE') {
        soundManager.toggleMute();
      }
    });

    return () => {
      unsub();
      if (bannerTimeoutRef.current) {
        clearTimeout(bannerTimeoutRef.current);
      }
    };
  }, [setFocusedControl]);

  // Снятие таймеров плашки отказа и подсветки ошибки при размонтировании.
  // Отдельный эффект с пустыми зависимостями, чтобы не зависеть от [onExit].
  useEffect(() => {
    return () => {
      if (rejectTimerRef.current) {
        clearTimeout(rejectTimerRef.current);
        rejectTimerRef.current = null;
      }
      if (errorCardTimeoutRef.current) {
        clearTimeout(errorCardTimeoutRef.current);
        errorCardTimeoutRef.current = null;
      }
      if (suspenseTimerRef.current !== null) {
        clearTimeout(suspenseTimerRef.current);
        suspenseTimerRef.current = null;
      }
    };
  }, []);

  const {
    isSecretService,
    spies,
    activeSpyIndex,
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
  } = useTvBoardDerivedState({
    gameState,
    selectedLine,
    activeSuspenseClimax,
  });

  const handleOpenPause = useCallback(() => {
    setFocusedControl('CONTINUE');
  }, [setFocusedControl]);

  if (isVictoryScreenVisible) {
    const showStandings = isSecretService && spies.length >= 6;
    const { winningSpy, opponentSpy } = showStandings
      ? { winningSpy: getWinningSpy(gameState), opponentSpy: undefined }
      : getSpyFinalists(gameState);
    const isKillerWinner = winningSpy ? spies[0] === winningSpy : gameState.winner === 'KILLER';
    const leftSpy = isKillerWinner ? winningSpy : opponentSpy;
    const rightSpy = isKillerWinner ? opponentSpy : winningSpy;
    const finalKillerChar = flatCards.find(c => c.id === (leftSpy?.secretId ?? gameState.killerSecretId));
    const finalDetectiveChar = flatCards.find(c => c.id === (rightSpy?.secretId ?? gameState.detectiveSecretId));

    const playerList = Object.values(players || {});
    const killerNickname = gameState.tvFinalNames?.KILLER || playerList.find(p => p.role === 'KILLER')?.nickname || getKillerRoleName(gameState.mode, lang);
    const detectiveNickname = gameState.tvFinalNames?.DETECTIVE || playerList.find(p => p.role === 'DETECTIVE')?.nickname || getDetectiveRoleName(gameState.mode, lang);

    const chronicle = summarizeCase(gameState);
    const elapsedTime = (gameState as any).elapsedTime || (gameState as any).matchDuration || '--:--';

    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={RESULT_TRANSITION}
        className="w-full h-full"
      >
        <TvVictoryScreen
          otherAgents={showStandings && winningSpy ? spies.filter(spy => spy !== winningSpy) : undefined}
          winner={isKillerWinner ? 'KILLER' : 'DETECTIVE'}
          mode={gameState.mode}
          killer={finalKillerChar}
          detective={finalDetectiveChar}
          killerNickname={leftSpy?.name ?? killerNickname}
          detectiveNickname={rightSpy?.name ?? detectiveNickname}
          elapsedTime={elapsedTime}
          chronicle={chronicle}
          turnCount={chronicle.turns}
          eliminatedCount={flatCards.filter((c) => !c.isAlive).length}
          onRestart={(roleAction) => {
            clearSuspenseClimax();
            onRestart?.(roleAction);
          }}
          onExitToLobby={() => {
            clearSuspenseClimax();
            (onExitToLobby || onExit)?.();
          }}
        />
      </motion.div>
    );
  }

  const isTvLiteMode =
    typeof document !== 'undefined' &&
    Boolean(
      document.documentElement.classList.contains('tv-lite') ||
      document.querySelector('.tv-lite')
    );

  return (
    <div
      ref={boardRef}
      className="tv-root flex h-screen h-[100dvh] w-screen flex-col bg-background-main text-zinc-100 select-none overflow-hidden px-[3vw] py-[3vh] font-sans relative box-border"
    >
      {/* Кинематографичный радиальный градиент Neo-Noir */}
      <div aria-hidden="true" className="absolute top-0 right-0 bottom-0 left-0 bg-[image:var(--neo-tv-atmosphere)] pointer-events-none" />

      {/* Верхний компактный хедер телевизора */}
      <TvBoardHeader
        mode={gameState?.mode}
        isSecretService={isSecretService}
        spies={spies}
        roundNumber={roundNumber}
        killerRoleName={killerRoleName}
        detectiveRoleName={detectiveRoleName}
        killerScore={killerScore}
        killerTarget={killerTarget}
        detectiveScore={detectiveScore}
        detectiveTarget={detectiveTarget}
        onOpenPause={handleOpenPause}
      />

      {/* Основная рабочая зона экрана ТВ: строго 2 зоны (~68% Игровое поле | ~32% Инфо-панель) */}
      <div className="flex-1 flex flex-col sm:flex-row mt-2 sm:mt-2.5 space-y-2 sm:space-y-0 sm:space-x-4 lg:space-x-5 min-h-0 overflow-hidden z-10">
        {/* ЛЕВАЯ ЗОНА (~68%): Primary Stage (Масштабируемое поле 5×5 / 6×6 / 7×7) */}
        <div className="w-full flex-1 min-h-0 sm:w-[66%] lg:w-[68%] sm:h-full flex items-center justify-center min-w-0">
          <div
            className={`neo-panel tv-board-frame relative h-full max-h-full max-w-full aspect-square ${
              boardSize >= 6 ? 'p-1.5 sm:p-2 2xl:p-2.5' : 'p-2 sm:p-2.5 2xl:p-3'
            } rounded-neo-panel-large border border-white/15 border-t-2 border-t-white/20 flex items-center justify-center`}
          >
            <TvBoardStageBanners
              currentBanner={currentBanner}
              showRejectNotice={showRejectNotice}
            />

            <div
              className={`grid ${
                boardSize >= 6
                  ? 'grid-cols-[18px_minmax(0,1fr)] sm:grid-cols-[20px_minmax(0,1fr)] grid-rows-[18px_minmax(0,1fr)] sm:grid-rows-[20px_minmax(0,1fr)] gap-1'
                  : 'grid-cols-[20px_minmax(0,1fr)] sm:grid-cols-[24px_minmax(0,1fr)] grid-rows-[20px_minmax(0,1fr)] sm:grid-rows-[24px_minmax(0,1fr)] gap-1 sm:gap-1.5'
              } w-full h-full`}
            >
              {/* Номера столбцов 1..N по верхнему краю поля */}
              <div
                data-testid="tv-board-col-indices"
                aria-hidden="true"
                className={`col-start-2 row-start-1 grid ${
                  boardSize >= 6 ? 'gap-1 sm:gap-1.5' : 'gap-1.5 sm:gap-2 2xl:gap-2.5'
                } w-full h-full pointer-events-none select-none`}
                style={{ gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: boardSize }, (_, idx) => {
                  const isActiveCol = Boolean(
                    !activeSuspenseClimax &&
                    selectedLine?.type === 'COL' &&
                    selectedLine.index === idx
                  );
                  return (
                    <div
                      key={`tv-col-idx-${idx}`}
                      data-active={isActiveCol ? 'true' : 'false'}
                      className={`flex items-center justify-center rounded-md font-mono text-[11px] sm:text-xs font-bold border ${
                        isActiveCol
                          ? 'bg-[#2563EB] text-white border-blue-300/90'
                          : selectedLine
                            ? 'bg-[#0E1117]/90 text-zinc-200 border-white/15'
                            : 'bg-[#07080B]/80 text-zinc-400 border-white/10'
                      }`}
                    >
                      {idx + 1}
                    </div>
                  );
                })}
              </div>

              {/* Номера строк 1..N по левому краю поля */}
              <div
                data-testid="tv-board-row-indices"
                aria-hidden="true"
                className={`col-start-1 row-start-2 grid ${
                  boardSize >= 6 ? 'gap-1 sm:gap-1.5' : 'gap-1.5 sm:gap-2 2xl:gap-2.5'
                } w-full h-full pointer-events-none select-none`}
                style={{ gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: boardSize }, (_, idx) => {
                  const isActiveRow = Boolean(
                    !activeSuspenseClimax &&
                    selectedLine?.type === 'ROW' &&
                    selectedLine.index === idx
                  );
                  return (
                    <div
                      key={`tv-row-idx-${idx}`}
                      data-active={isActiveRow ? 'true' : 'false'}
                      className={`flex items-center justify-center rounded-md font-mono text-[11px] sm:text-xs font-bold border ${
                        isActiveRow
                          ? 'bg-[#2563EB] text-white border-blue-300/90'
                          : selectedLine
                            ? 'bg-[#0E1117]/90 text-zinc-200 border-white/15'
                            : 'bg-[#07080B]/80 text-zinc-400 border-white/10'
                      }`}
                    >
                      {idx + 1}
                    </div>
                  );
                })}
              </div>

              <div className="col-start-2 row-start-2 relative w-full h-full">
                <TvBoardGridOverlays
                  activeSuspenseClimax={activeSuspenseClimax}
                  selectedLine={selectedLine}
                  showShiftPreviewBackward={showShiftPreviewBackward}
                  showShiftPreviewForward={showShiftPreviewForward}
                  selectedLineDir={selectedLineDir}
                  boardSize={boardSize}
                />

                <ExcludedCharacters.Provider value={excludedIds}>
                <div
                  className={`grid ${
                    boardSize >= 6 ? 'gap-1 sm:gap-1.5' : 'gap-1.5 sm:gap-2 2xl:gap-2.5'
                  } w-full h-full`}
                  style={{
                    gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))`,
                  }}
                >
                  {flatCards.map((char, index) => {
                    const row = Math.floor(index / boardSize);
                    const col = index % boardSize;
                    const isSuspenseSpotlight = Boolean(activeSuspenseClimax && activeSuspenseClimax.targetId === char.id);
                    const isSuspenseDimmed = Boolean(activeSuspenseClimax && activeSuspenseClimax.targetId !== char.id);
                    const isLineActive = !activeSuspenseClimax && isLineSelected(row, col);
                    const active = isActiveCharacter(char);
                    const inRadarArea = active && isRadarCell(row, col);
                    const inRadarCenter = active && isRadarCenter(row, col);
                    const isWrappingCell = Boolean(
                      gameState?.lastShift &&
                        ((gameState.lastShift.type === "ROW" &&
                          gameState.lastShift.index === row &&
                          (gameState.lastShift.direction === "FORWARD" ? col === 0 : col === boardSize - 1)) ||
                         (gameState.lastShift.type === "COL" &&
                          gameState.lastShift.index === col &&
                          (gameState.lastShift.direction === "FORWARD" ? row === 0 : row === boardSize - 1)))
                    );
                    const cellZIndex = isSuspenseSpotlight
                      ? "z-40"
                      : isSuspenseDimmed
                        ? "z-0"
                        : isWrappingCell
                          ? "z-0"
                          : isLineActive
                            ? "z-30"
                            : inRadarCenter
                              ? "z-board-overlay"
                              : inRadarArea
                                ? "z-20"
                                : "z-10";

                    const cellContent = (
                      <TvCell
                        char={char}
                        index={index}
                        isLineActive={isLineActive}
                        inRadarCenter={inRadarCenter}
                        inRadarArea={inRadarArea}
                        isTargetVictim={isCharacterTargetVictim(char.id, gameState?.mode || GAME_MODES.MANIAC_VS_OPERATIVE, gameState?.victimList)}
                        isUniformedOfficer={uniformedOfficerSet.has(char.id)}
                        mode={gameState?.mode || GAME_MODES.MANIAC_VS_OPERATIVE}
                        boardSize={boardSize}
                        row={row}
                        col={col}
                        isError={char.id === errorCardId}
                        shiftTrail={gameState?.showLastShiftTrail ? gameState.lastShift : null}
                        isSuspenseSpotlight={isSuspenseSpotlight}
                        isSuspenseDimmed={isSuspenseDimmed}
                        suspenseStampText={isSuspenseSpotlight ? activeSuspenseClimax?.stampText ?? null : null}
                        suspenseTone={activeSuspenseClimax?.tone ?? 'law'}
                        suspenseOutcome={isSuspenseSpotlight ? activeSuspenseClimax?.outcome : undefined}
                      />
                    );

                    if (isTvLiteMode) {
                      return (
                        <div
                          key={char.id || `cell_${index}`}
                          className={`w-full h-full min-w-0 min-h-0 relative ${cellZIndex}`}
                        >
                          {cellContent}
                        </div>
                      );
                    }

                    return (
                      <motion.div
                        key={char.id || `cell_${index}`}
                        layout="position"
                        animate={char.id === errorCardId ? { x: [-8, 8, -5, 5, 0] } : undefined}
                        transition={char.id === errorCardId ? ERROR_TRANSITION : CELL_TRANSITION}
                        className={`w-full h-full min-w-0 min-h-0 relative ${cellZIndex}`}
                      >
                        {cellContent}
                      </motion.div>
                    );
                  })}
                </div>
                </ExcludedCharacters.Provider>
              </div>
            </div>
          </div>
        </div>

        {/* ПРАВАЯ ЗОНА (~32%): Терминал хода, трофеев и хроники расследования */}
        <TvBoardSidebar
          activeAIThinking={activeAIThinking}
          activeTurnName={activeTurnName}
          isKillerTurn={isKillerTurn}
          isSecretService={isSecretService}
          spies={spies}
          activeSpyIndex={activeSpyIndex}
          spyTargetTrophies={killerTarget}
          selectedLine={selectedLine}
          selectedLineType={selectedLineType}
          selectedLineIdx={selectedLineIdx}
          selectedLineDir={selectedLineDir}
          roleSpecificActions={roleSpecificActions}
          mode={gameState?.mode}
          roundNumber={roundNumber}
          log={gameState?.log}
        />
      </div>

      {/* МОДАЛЬНОЕ МЕНЮ ПАУЗЫ И ОВЕРЛЕЙ ДИСКОННЕКТА */}
      <TvPauseModal
        isOpen={isPauseOpen}
        focusedControl={focusedControl}
        onClose={() => setFocusedControl('NONE')}
        onRestart={onRestart ? () => {
          clearSuspenseClimax();
          setFocusedControl('NONE');
          onRestart();
        } : undefined}
        onExit={onExit ? () => {
          clearSuspenseClimax();
          setFocusedControl('NONE');
          onExit();
        } : undefined}
        hideExit={hideExit}
        activeDisconnected={activeDisconnected}
        gracePeriodSeconds={activeDisconnected?.graceTimeoutSec}
        roomCode={roomCode || ''}
        morseCode={morseCode}
      />
    </div>
  );
});
