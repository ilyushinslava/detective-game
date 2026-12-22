import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import type { GameState, Role } from '../../types/game';
import { canCleanup, getWinningSpy } from '../../utils/gameLogic';
import { BlindfoldCurtain } from '../ui/BlindfoldCurtain';
import { InspectorChoiceModal } from '../InspectorChoiceModal';
import { useOnboardingTip } from '../../utils/onboardingTips';
import { GameSheets } from '../GameSheets';
import { soundManager } from '../../utils/audio';
import {
  hapticSelection,
  hapticImpactLight,
  hapticConfirm,
  hapticSuccess,
  hapticTurnStart,
} from '../../utils/haptics';
import { useWakeLock } from '../../hooks/useWakeLock';
import { type ActionDescriptor } from '../../hooks/useGameActions';
import { useDetectiveNotebook } from '../../hooks/useDetectiveNotebook';
import { DetectiveNotebookModal } from './DetectiveNotebookModal';
import { RulesModal } from '../RulesModal';
import { ControllerWaitingView } from './ControllerWaitingView';
import { ControllerMatchResult } from './ControllerMatchResult';
import { ControllerShiftPanel, type ShiftWizardStep } from './ControllerShiftPanel';
import { HostTvRemoteModal } from './HostTvRemoteModal';
import { DuelQuestionCatalogModal } from '../duel/DuelQuestionCatalogModal';
import { safeLocalStorage } from '../../utils/storage';
import { partyService } from '../../utils/partyPeer';
import { characterImages } from '../../constants/characterImages';
import {
  useControllerTargetsAndActions,
  useControllerNetworkAndSuspense,
} from './useControllerTargetsAndActions';
import {
  ConnectionLossOverlay,
  OpponentReconnectingBanner,
  ControllerTvLobbyView,
  ControllerSuspenseClimaxView,
} from './ControllerOverlays';
import { ControllerHeader } from './ControllerHeader';
import { ControllerLocatorGrid } from './ControllerLocatorGrid';
import {
  ControllerActionsPanel,
} from './ControllerActionsAndConfirm';

export interface MobileControllerViewProps {
  gameState: GameState;
  playerRole: Role;
  onDispatchAction: (action: any) => void;
  onSelectLinePreview?: (line: any) => void;
  onExit?: () => void;
  isPassAndPlay?: boolean;
  isLocalDisconnected?: boolean;
  reconnectAttempt?: number;
  disconnectedOpponent?: { graceTimeoutSec: number } | null;
  onForceReconnect?: () => void;
  roomStatus?: string;
  onLeaveLobby?: () => void;
  isAIThinking?: boolean;
  isHost?: boolean;
  isTvParty?: boolean;
}

export type { ShiftWizardStep } from './ControllerShiftPanel';

const AWAITING_TURN_END_SAFETY_MS = 7000;

type ActionDef = ActionDescriptor;

export const MobileControllerView: React.FC<MobileControllerViewProps> = ({
  gameState,
  playerRole,
  onDispatchAction,
  onSelectLinePreview,
  onExit,
  isPassAndPlay = false,
  isLocalDisconnected: propIsLocalDisconnected,
  reconnectAttempt: propReconnectAttempt,
  disconnectedOpponent: propDisconnectedOpponent,
  onForceReconnect,
  roomStatus,
  onLeaveLobby,
  isAIThinking: propIsAIThinking,
  isHost = false,
  isTvParty = false,
}) => {
  void isTvParty;

  // Удержание экрана активным на мобильном устройстве (Wake Lock API)
  useWakeLock({ enabled: true });

  // Состояния звука и удаленного управления ТВ
  const [isTvRemoteOpen, setIsTvRemoteOpen] = useState(false);
  const [isTvPaused, setIsTvPaused] = useState(false);
  const [isTvMuted, setIsTvMuted] = useState(false);
  const [isLocalSfxEnabled, setIsLocalSfxEnabled] = useState(() => {
    const saved = safeLocalStorage.getItem('controller_sfx_enabled');
    return saved !== null ? saved === 'true' : Boolean(isPassAndPlay);
  });

  const toggleLocalSfx = () => {
    hapticSelection();
    setIsLocalSfxEnabled((prev) => {
      const next = !prev;
      safeLocalStorage.setItem('controller_sfx_enabled', String(next));
      return next;
    });
  };

  const playLocalSound = (sound: any, volume?: number) => {
    if (isPassAndPlay || isLocalSfxEnabled) {
      soundManager.play(sound, volume);
    }
  };

  useEffect(() => {
    return () => {
      soundManager.stopJingles?.();
    };
  }, []);

  // Локальные состояния визарда маневра и блокировки ожидания
  const [shiftStep, setShiftStep] = useState<ShiftWizardStep>('IDLE');
  const [selectedAxis, setSelectedAxis] = useState<'ROW' | 'COL'>('ROW');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [selectedDir] = useState<'LEFT' | 'RIGHT' | 'UP' | 'DOWN'>('LEFT');
  const shouldReduceMotion = useReducedMotion();
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const selectedTargetIdRef = useRef<string | null>(selectedTargetId);
  useEffect(() => {
    selectedTargetIdRef.current = selectedTargetId;
  }, [selectedTargetId]);
  const [errorTargetId, setErrorTargetId] = useState<string | null>(null);
  const [isAwaitingTurnEnd, setIsAwaitingTurnEnd] = useState<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const [isPeekingCharacter, setIsPeekingCharacter] = useState<boolean>(false);

  const [isCoverOpen, setIsCoverOpen] = useState(false);
  const [isHandSheetOpen, setIsHandSheetOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isNotebookOpen, setIsNotebookOpen] = useState(false);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [isQuestionCatalogOpen, setIsQuestionCatalogOpen] = useState(false);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const [, setPendingAction] = useState<ActionDef | null>(null);
  const [isPeeking, setIsPeeking] = useState(false);
  const [activeLocatorAnchorId, setActiveLocatorAnchorId] = useState<string | null>(null);

  const {
    boardSize,
    isSecretService,
    isKiller,
    isTurnActuallyMine,
    activeAIThinking,
    mySpy,
    mySecretId,
    roleName,
    currentMatchCharacters,
    isUndoMove,
    myCharacter,
    winConditionLabel,
    targetBorderClass,
    allowSelfTarget,
    neighbors,
    patrolAnchorIds,
    isDuel,
    locatorGrid,
    isMaskHand,
    handIds,
    isInspectorPending,
    inspectorChoiceCharacters,
    targetError,
    canAccuseInDuel,
    nextPlayerInfo,
    buildControllerActions,
  } = useControllerTargetsAndActions({
    gameState,
    playerRole,
    selectedTargetId,
    activeLocatorAnchorId,
    setActiveLocatorAnchorId,
    selectedAxis,
    selectedIndex,
    selectedDir,
    propIsAIThinking,
  });

  // Тактильный отклик, звуковое уведомление и сапфировый импульс «ТВОЙ ХОД» при переходе очереди
  const [turnPulseKey, setTurnPulseKey] = useState(0);
  const [showTurnPulse, setShowTurnPulse] = useState(false);
  const turnPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevTurnRef = useRef(isTurnActuallyMine);
  const prevPhaseRef = useRef(gameState?.phase);
  useEffect(() => {
    const turnGained = !prevTurnRef.current && isTurnActuallyMine;
    const phaseChangedToMyTurn = prevPhaseRef.current !== gameState?.phase && isTurnActuallyMine;
    if ((turnGained || phaseChangedToMyTurn) && !gameState?.winner) {
      hapticTurnStart();
      if (isLocalSfxEnabled || safeLocalStorage.getItem('controller_sfx_enabled') !== 'false') {
        soundManager.play('confirm', 0.65);
      }
      if (turnGained) {
        setTurnPulseKey((k) => k + 1);
        setShowTurnPulse(true);
        if (turnPulseTimerRef.current) clearTimeout(turnPulseTimerRef.current);
        turnPulseTimerRef.current = setTimeout(() => {
          setShowTurnPulse(false);
          turnPulseTimerRef.current = null;
        }, 1400);
      }
    }
    prevTurnRef.current = isTurnActuallyMine;
    prevPhaseRef.current = gameState?.phase;
  }, [isTurnActuallyMine, gameState?.phase, gameState?.winner, isLocalSfxEnabled]);

  useEffect(() => {
    return () => {
      if (turnPulseTimerRef.current) {
        clearTimeout(turnPulseTimerRef.current);
        turnPulseTimerRef.current = null;
      }
    };
  }, []);

  const actionsScrollRef = useRef<HTMLDivElement>(null);
  const {
    activeSuspenseClimax,
    rejectMessage,
    flashErrorTarget,
    activeLocalDisconnected,
    activeReconnectAttempt,
    activeDisconnectedOpponent,
  } = useControllerNetworkAndSuspense({
    gameState,
    propIsLocalDisconnected,
    propReconnectAttempt,
    propDisconnectedOpponent,
    selectedTargetIdRef,
    playLocalSound,
    actionsScrollRef,
    setErrorTargetId,
    setIsAwaitingTurnEnd,
    setSelectedTargetId,
    setPendingAction,
    setShiftStep,
    setIsTvPaused,
    setIsTvMuted,
  });

  // Личный блокнот расследования (IndexedDB / 0 WebSocket / 0 GameState)
  const { notes, marks, cycleMark, setMark, setNotesText, clearNotebook } = useDetectiveNotebook(gameState, playerRole);

  // Личная отметка досье на карточках пульта: чистое переключение Без метки <-> АЛИБИ (#2563EB)
  const handleCycleDossierStamp = (characterId: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    hapticSelection();
    playLocalSound('click', 0.45);
    const current = marks[characterId] || 'NEUTRAL';
    const next = current === 'CLEARED' ? 'NEUTRAL' : 'CLEARED';
    setMark(characterId, next);
  };

  // Сброс при смене активного хода на сервере или обновлении лога/маневра
  useEffect(() => {
    setSelectedTargetId(null);
    setPendingAction(null);
    setIsQuestionCatalogOpen(false);
    setShiftStep('IDLE');
    setIsPeeking(false);
    setIsAwaitingTurnEnd(false);
    submittingRef.current = false;
  }, [gameState.currentTurn, gameState.activeSpyIndex, gameState.lastShift, gameState.log?.length]);

  // Safety-таймаут на случай потерянного пакета или молчаливого отказа сервера
  useEffect(() => {
    if (!isAwaitingTurnEnd) {
      submittingRef.current = false;
      return;
    }
    const safetyTimer = setTimeout(() => {
      submittingRef.current = false;
      setIsAwaitingTurnEnd(false);
      if (!activeLocalDisconnected) {
        partyService.ensureConnection?.();
      }
    }, AWAITING_TURN_END_SAFETY_MS);
    return () => clearTimeout(safetyTimer);
  }, [isAwaitingTurnEnd, activeLocalDisconnected]);

  const roleHoldTip = useOnboardingTip(
    'role_hold_peek',
    Boolean(myCharacter && !isPeekingCharacter && !gameState.winner)
  );

  // Обновление и трансляция подсветки линии на ТВ с сетевой экономией
  const updateLinePreview = (
    line: { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null,
    options?: { silent?: boolean; kind?: 'LINE' | 'SHIFT' | 'CLEAR' }
  ) => {
    if (!options?.silent) {
      hapticImpactLight();
    }
    onSelectLinePreview?.(line);
    if (!line || options?.kind === 'CLEAR') {
      onDispatchAction({
        type: 'LINE_PREVIEW',
        payload: { line: null },
      });
      return;
    }
    const kind = options?.kind ?? (line.direction ? 'SHIFT' : 'LINE');
    if (kind === 'SHIFT') {
      onDispatchAction({
        type: 'PREVIEW_SHIFT',
        payload: { type: line.type, index: line.index, direction: line.direction },
      });
      return;
    }
    onDispatchAction({
      type: 'LINE_PREVIEW',
      payload: { line },
    });
  };

  const handleResetShift = () => {
    setShiftStep('IDLE');
    updateLinePreview(null, { silent: true, kind: 'CLEAR' });
  };

  // Проверка правила Anti-Undo для конкретного направления
  const isDirUndo = (
    dir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN',
    explicitLine?: { type: 'ROW' | 'COL'; index: number }
  ) => {
    if (!gameState.lastShift) return false;
    const axis = explicitLine?.type ?? selectedAxis;
    const index = explicitLine?.index ?? selectedIndex;
    const direction = (dir === 'LEFT' || dir === 'UP') ? 'BACKWARD' : 'FORWARD';
    return (
      gameState.lastShift.type === axis &&
      gameState.lastShift.index === index &&
      gameState.lastShift.direction !== direction
    );
  };

  // Немедленное выполнение маневра по завершении свайпа
  const handleExecuteShift = (
    dir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN',
    explicitLine?: { type: 'ROW' | 'COL'; index: number }
  ) => {
    if (isAwaitingTurnEnd || submittingRef.current) return;
    submittingRef.current = true;
    const axis = explicitLine?.type ?? selectedAxis;
    const index = explicitLine?.index ?? selectedIndex;
    playLocalSound('slide');
    const direction = (dir === 'LEFT' || dir === 'UP') ? 'BACKWARD' : 'FORWARD';

    // После SHIFT_BOARD очередь уже принадлежит следующему игроку.
    updateLinePreview(null, { silent: true, kind: 'CLEAR' });
    onDispatchAction({
      type: 'SHIFT_BOARD',
      payload: {
        shiftType: axis,
        index,
        direction,
      },
    });

    setShiftStep('IDLE');
    setIsAwaitingTurnEnd(true);

    if (isPassAndPlay) {
      setIsCoverOpen(true);
    }
  };

  // Подтверждение для совместимости с окном подтверждения
  const handleConfirmShift = () => {
    hapticSuccess();
    handleExecuteShift(selectedDir);
  };

  const handleFastDisguise = (id: string) => {
    if (isAwaitingTurnEnd || submittingRef.current) return;
    submittingRef.current = true;
    playLocalSound('click');
    hapticConfirm();
    onDispatchAction({ type: 'FAST_DISGUISE', payload: { targetId: id } });
    setIsHandSheetOpen(false);
    setIsAwaitingTurnEnd(true);
    if (isPassAndPlay) setIsCoverOpen(true);
  };

  const handleExonerateFromHand = (id: string) => {
    if (isAwaitingTurnEnd || submittingRef.current) return;
    submittingRef.current = true;
    playLocalSound('click');
    hapticConfirm();
    onDispatchAction({ type: 'EXONERATE', payload: { targetId: id } });
    setIsHandSheetOpen(false);
    setIsAwaitingTurnEnd(true);
    if (isPassAndPlay) setIsCoverOpen(true);
  };

  const dispatchImmediateAction = (act: ActionDef, explicitTargetId?: string) => {
    if (activeAIThinking || isAwaitingTurnEnd || submittingRef.current) return;
    if (!isTurnActuallyMine || gameState.winner || targetError(act.id)) return;
    if (act.id === 'CLEANUP' && !canCleanup(gameState)) return;
    if (act.id === 'DUEL_ACCUSE' && !canAccuseInDuel) return;

    submittingRef.current = true;
    const targetId = explicitTargetId ?? selectedTargetId ?? '';

    if (act.id === 'KILL_CHARACTER') {
      playLocalSound('kill');
    } else if (act.id === 'ROB_NEIGHBOR') {
      playLocalSound('steal');
    } else {
      playLocalSound('click');
    }
    hapticConfirm();

    if (act.id === 'CLEANUP') {
      onDispatchAction({ type: 'CLEANUP' });
    } else if (act.id === 'DUEL_ACCUSE') {
      onDispatchAction({
        type: 'DUEL_ACCUSE',
        payload: { targetId },
      });
    } else if (act.id === 'SWEAR_IN_OFFICER') {
      if (!targetId || !gameState.uniformedOfficers?.includes(targetId)) {
        submittingRef.current = false;
        return;
      }
      onDispatchAction({
        type: 'SWEAR_IN_OFFICER',
        payload: { targetId },
      });
    } else {
      onDispatchAction({
        type: act.id,
        payload: { targetId },
      });
    }
    setPendingAction(null);
    setIsAwaitingTurnEnd(true);
    const isRoleChange = ['KILL_CHARACTER', 'TARGET_KILL', 'ARREST', 'ESCAPE_MANIAC', 'DISGUISE', 'CHANGE_IDENTITY'].includes(act.id);
    if (isPassAndPlay && isRoleChange) {
      setIsCoverOpen(true);
    }
  };

  const handleExecuteAction = (act: ActionDef) => {
    if (activeAIThinking || isAwaitingTurnEnd || submittingRef.current) return;
    if (act.id === 'SHIFT') {
      hapticSelection();
      setSelectedAxis('ROW');
      setShiftStep('SELECT_LINE');
      return;
    }
    if (act.id === 'END_TURN') {
      return;
    }
    if (act.id === 'DUEL_ASK_QUESTION') {
      hapticImpactLight();
      setIsQuestionCatalogOpen(true);
      return;
    }
    if (act.id === 'EXONERATE') {
      hapticImpactLight();
      if (handIds.length > 0) setIsHandSheetOpen(true);
      return;
    }
    if (act.id === 'FAST_DISGUISE') {
      const firstMask = handIds.find(id => currentMatchCharacters.some(card => card.id === id));
      if (firstMask) handleFastDisguise(firstMask);
      return;
    }
    if (act.id === 'DUEL_ACCUSE' && !canAccuseInDuel) return;
    if (targetError(act.id)) return;
    const autoTargetId = act.id === "INTERROGATE" && !selectedTargetId && neighbors.length
      ? neighbors[0].id
      : undefined;
    if (autoTargetId) {
      setSelectedTargetId(autoTargetId);
    }
    dispatchImmediateAction(act, autoTargetId);
  };

  if (isCoverOpen) {
    return (
      <BlindfoldCurtain
        isOpen={true}
        nextRole={nextPlayerInfo.nextRole}
        nextPlayerName={nextPlayerInfo.nextPlayerName}
        nextPlayerColor={nextPlayerInfo.nextPlayerColor}
        onConfirmTakeDevice={() => setIsCoverOpen(false)}
      />
    );
  }

  if (isInspectorPending) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background-main p-4 select-none font-sans">
        <InspectorChoiceModal
          isOpen={true}
          isPVP={false}
          inspectorChoices={inspectorChoiceCharacters}
          characterImages={characterImages as any}
          onSelectInspectorRole={(chosenId) => {
            hapticConfirm();
            onDispatchAction({ type: 'SET_INSPECTOR_ROLE', payload: { chosenId } });
          }}
        />
      </div>
    );
  }

  const renderConnectionLossOverlay = () => (
    <ConnectionLossOverlay
      activeLocalDisconnected={activeLocalDisconnected}
      activeReconnectAttempt={activeReconnectAttempt}
      onForceReconnect={onForceReconnect}
      onExit={onExit}
      onLeaveLobby={onLeaveLobby}
    />
  );

  const renderOpponentReconnectingBanner = () => (
    <OpponentReconnectingBanner
      activeDisconnectedOpponent={activeDisconnectedOpponent}
      onExit={onExit}
      onLeaveLobby={onLeaveLobby}
    />
  );

  if (
    (gameState as any)?.status === 'LOBBY' ||
    (gameState as any)?.status === 'WAITING' ||
    (gameState as any)?.status === 'EMPTY' ||
    roomStatus === 'LOBBY' ||
    roomStatus === 'WAITING'
  ) {
    return <ControllerTvLobbyView onLeaveLobby={onLeaveLobby} onExit={onExit} />;
  }

  if (gameState.winner && activeSuspenseClimax) {
    return <ControllerSuspenseClimaxView activeSuspenseClimax={activeSuspenseClimax} />;
  }

  if (gameState.winner) {
    const isWinner = isSecretService
      ? Boolean(mySpy && mySpy === getWinningSpy(gameState))
      : gameState.winner === playerRole;
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="w-full h-full"
      >
        <ControllerMatchResult
          gameState={gameState}
          isWinner={isWinner}
          isKiller={isKiller}
          myCharacter={myCharacter}
          roleName={roleName}
          onDispatchAction={onDispatchAction}
          onExit={onExit}
          isHost={isHost}
        />
      </motion.div>
    );
  }

  if (!isTurnActuallyMine || isAwaitingTurnEnd) {
    return (
      <>
        <ControllerWaitingView
          isKiller={isKiller}
          roleName={roleName}
          myCharacter={myCharacter}
          neighbors={neighbors}
          activeAIThinking={activeAIThinking}
          isPeeking={isPeeking}
          setIsPeeking={setIsPeeking}
          isNotebookOpen={isNotebookOpen}
          setIsNotebookOpen={setIsNotebookOpen}
          onExit={onExit}
          gameState={gameState}
          currentMatchCharacters={currentMatchCharacters}
          marks={marks}
          notes={notes}
          cycleMark={cycleMark}
          setMark={setMark}
          setNotesText={setNotesText}
          clearNotebook={clearNotebook}
          renderConnectionLossOverlay={renderConnectionLossOverlay}
          renderOpponentReconnectingBanner={renderOpponentReconnectingBanner}
          isReconnecting={activeLocalDisconnected}
          isHost={isHost}
          onOpenTvRemote={() => setIsTvRemoteOpen(true)}
          isLocalSfxEnabled={isLocalSfxEnabled}
          onToggleLocalSfx={toggleLocalSfx}
          isAwaitingTvSync={isAwaitingTurnEnd && isTurnActuallyMine}
        />
        {isHost && (
          <HostTvRemoteModal
            isOpen={isTvRemoteOpen}
            onClose={() => setIsTvRemoteOpen(false)}
            onDispatchAction={onDispatchAction}
            isTvPaused={isTvPaused}
            isTvMuted={isTvMuted}
          />
        )}
      </>
    );
  }

  const controllerActions = buildControllerActions(handleExecuteAction);

  return (
    <div
      className="controller-match flex h-[100dvh] min-h-[100dvh] w-full max-w-full flex-col gap-1.5 sm:gap-2 bg-background-controller px-3 sm:px-5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] text-zinc-100 select-none overflow-hidden font-sans relative overscroll-none touch-manipulation"
      style={{ overscrollBehavior: 'none', touchAction: 'manipulation' }}
    >
      {/* Деликатный фирменный Neo-Noir фон со свечением */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 neo-controller-atmosphere ${
          isKiller ? 'neo-controller-atmosphere-threat' : 'neo-controller-atmosphere-law'
        } pointer-events-none`}
      />

      {/* Сапфировый импульс начала хода (визуальный дублёр для iOS TV Party, только transform/opacity) */}
      <AnimatePresence>
        {showTurnPulse && (
          <motion.div
            key={`turn-pulse-${turnPulseKey}`}
            data-testid="controller-turn-start-pulse"
            aria-live="polite"
            initial={shouldReduceMotion ? { opacity: 0.9 } : { opacity: 0, scale: 0.985 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: [0, 1, 1, 0], scale: [0.985, 1, 1, 1.005] }}
            exit={{ opacity: 0 }}
            transition={
              shouldReduceMotion
                ? { duration: 0.15 }
                : { duration: 1.35, times: [0, 0.14, 0.72, 1], ease: [0.22, 1, 0.36, 1] }
            }
            className="pointer-events-none absolute inset-0 z-30 border-2 border-[#2563EB]/85 shadow-[inset_0_0_28px_rgba(37,99,235,0.45)] flex items-start justify-center pt-[max(0.65rem,env(safe-area-inset-top))]"
          >
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: -8, scale: 0.95 }}
              animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="px-3.5 py-1 rounded-full bg-[#0E1117]/95 border border-[#2563EB] shadow-[0_6px_20px_rgba(37,99,235,0.45)] flex items-center gap-2"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-[#2563EB]" />
              <span className="font-display text-xs font-black uppercase tracking-[0.2em] text-blue-100">
                ТВОЙ ХОД
              </span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Верхний статус роли («Тактильное досье») */}
      <ControllerHeader
        isKiller={isKiller}
        roleName={roleName}
        myCharacter={myCharacter}
        winConditionLabel={winConditionLabel}
        isPeekingCharacter={isPeekingCharacter}
        setIsPeekingCharacter={setIsPeekingCharacter}
        roleHoldTip={roleHoldTip}
        isLocalSfxEnabled={isLocalSfxEnabled}
        onToggleLocalSfx={toggleLocalSfx}
        onOpenRules={() => setIsRulesOpen(true)}
        onOpenNotebook={() => setIsNotebookOpen(true)}
        isHost={isHost}
        onOpenTvRemote={() => setIsTvRemoteOpen(true)}
        onExit={onExit}
      />

      {/* Основная рабочая область: на portrait — вертикально, на низком landscape — в 2 колонки */}
      <motion.div
        key={`controller-turn-${gameState.currentTurn}-${gameState.activeSpyIndex ?? 0}`}
        initial={shouldReduceMotion ? false : { opacity: 0.78, scale: 0.985, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="controller-workspace relative z-10 flex flex-1 min-h-0 flex-col gap-1.5 sm:gap-2 overflow-hidden"
      >
        {/* Пространственная вырезка 3x3 игрового поля (Соседи + Личный штамп досье) */}
        <ControllerLocatorGrid
          gameState={gameState}
          isDuel={isDuel}
          isKiller={isKiller}
          mySecretId={mySecretId}
          allowSelfTarget={allowSelfTarget}
          selectedTargetId={selectedTargetId}
          setSelectedTargetId={setSelectedTargetId}
          errorTargetId={errorTargetId}
          activeAIThinking={activeAIThinking}
          targetBorderClass={targetBorderClass}
          neighbors={neighbors}
          patrolAnchorIds={patrolAnchorIds}
          activeLocatorAnchorId={activeLocatorAnchorId}
          setActiveLocatorAnchorId={setActiveLocatorAnchorId}
          locatorGrid={locatorGrid}
          marks={marks}
          onCycleDossierStamp={handleCycleDossierStamp}
          onPlayDenySound={() => playLocalSound('deny')}
          onFlashErrorTarget={flashErrorTarget}
        />

        {/* Тактическая панель манёвра */}
        <ControllerShiftPanel
          shiftStep={shiftStep}
          selectedAxis={selectedAxis}
          selectedIndex={selectedIndex}
          selectedDir={selectedDir}
          boardSize={boardSize}
          lastShift={gameState.lastShift}
          isUndoMove={isUndoMove}
          isSubmitting={isAwaitingTurnEnd}
          setShiftStep={setShiftStep}
          setSelectedAxis={setSelectedAxis}
          setSelectedIndex={setSelectedIndex}
          updateLinePreview={updateLinePreview}
          handleResetShift={handleResetShift}
          handleConfirmShift={handleConfirmShift}
          handleExecuteShift={handleExecuteShift}
          isDirUndo={isDirUndo}
        />

        {/* Доступные действия (SSOT ActionButtonsBar) */}
        <ControllerActionsPanel
          isDuel={isDuel}
          isKiller={isKiller}
          handIdsCount={handIds.length}
          isMaskHand={isMaskHand}
          onOpenHandSheet={() => setIsHandSheetOpen(true)}
          activeAIThinking={activeAIThinking}
          actionsScrollRef={actionsScrollRef}
          rejectMessage={rejectMessage}
          controllerActions={controllerActions}
          activePhase={shiftStep !== 'IDLE' ? 'SHIFT' : 'ACTION'}
          isSubmittingAction={isAwaitingTurnEnd}
        />
      </motion.div>

      {/* Шторка Pass-and-Play */}
      <BlindfoldCurtain
        isOpen={isCoverOpen}
        nextRole={nextPlayerInfo.nextRole}
        nextPlayerName={nextPlayerInfo.nextPlayerName}
        nextPlayerColor={nextPlayerInfo.nextPlayerColor}
        onConfirmTakeDevice={() => setIsCoverOpen(false)}
      />

      <GameSheets
        gameState={gameState}
        allChars={gameState.board ? gameState.board.flat() : []}
        characterImages={characterImages as any}
        isHumanTurn={isTurnActuallyMine}
        isDetectiveTurn={!isKiller}
        isKillerTurn={isKiller}
        isHandSheetOpen={isHandSheetOpen}
        setIsHandSheetOpen={setIsHandSheetOpen}
        isLogOpen={isLogOpen}
        setIsLogOpen={setIsLogOpen}
        logContainerRef={logContainerRef}
        handleExonerateFromHand={handleExonerateFromHand}
        handleFastDisguise={handleFastDisguise}
      />

      <DuelQuestionCatalogModal
        isOpen={isQuestionCatalogOpen}
        onClose={() => {
          hapticImpactLight();
          setIsQuestionCatalogOpen(false);
        }}
        onSelectQuestion={(questionId) => {
          if (isAwaitingTurnEnd || submittingRef.current) return;
          submittingRef.current = true;
          hapticConfirm();
          onDispatchAction({ type: 'DUEL_ASK_QUESTION', payload: { questionId } });
          setIsQuestionCatalogOpen(false);
          setIsAwaitingTurnEnd(true);
        }}
      />

      {/* Личный блокнот расследования */}
      <DetectiveNotebookModal
        isOpen={isNotebookOpen}
        onClose={() => {
          hapticImpactLight();
          setIsNotebookOpen(false);
        }}
        characters={currentMatchCharacters}
        marks={marks}
        notes={notes}
        onCycleMark={cycleMark}
        onSetMark={setMark}
        onSetNotesText={setNotesText}
        onUpdateNote={setNotesText}
        onClearNotebook={clearNotebook}
        onClear={clearNotebook}
      />

      {/* Памятка правил и ролей */}
      {isRulesOpen && (
        <RulesModal
          isOpen={isRulesOpen}
          onClose={() => {
            hapticImpactLight();
            setIsRulesOpen(false);
          }}
          initialTab={
            gameState?.mode === 'THIEF_HUNT'
              ? 'THIEF'
              : gameState?.mode === 'SECRET_SERVICE'
              ? 'SECRET_SERVICE'
              : gameState?.mode === 'MANIAC_VS_OPERATIVE'
              ? 'MANIAC'
              : 'BASE'
          }
        />
      )}

      {/* Дистанционный ТВ Пульт Хоста */}
      {isHost && (
        <HostTvRemoteModal
          isOpen={isTvRemoteOpen}
          onClose={() => setIsTvRemoteOpen(false)}
          onDispatchAction={onDispatchAction}
          isTvPaused={isTvPaused}
          isTvMuted={isTvMuted}
        />
      )}

      {/* Оверлеи потери связи и ожидания соперника (Z-Index 65/70) */}
      {renderConnectionLossOverlay()}
      {renderOpponentReconnectingBanner()}
    </div>
  );
};
