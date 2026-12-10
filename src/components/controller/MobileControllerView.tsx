import { ShiftTrailCell } from "../board/ShiftTrailCell";
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { GameState, Role, Character } from '../../types/game';
import { SPY_COLORS } from '../../types/game';
import { getAdjacentCharacters, isOppositeShift } from '../../utils/gameLogic';
import { CharacterCard } from '../CharacterCard';
import { BlindfoldCurtain } from '../ui/BlindfoldCurtain';
import { InspectorChoiceModal } from '../InspectorChoiceModal';
import { ActionButtonsBar } from '../ui/ActionButtonsBar';
import { ThinkingBanner } from '../ui/ThinkingBanner';
import { GameSheets } from '../GameSheets';
import { soundManager } from '../../utils/audio';
import { triggerHaptic } from '../../utils/haptics';
import { useWakeLock } from '../../hooks/useWakeLock';
import { getAvailableActionDescriptors, type ActionDescriptor } from '../../hooks/useGameActions';
import { useDetectiveNotebook } from '../../hooks/useDetectiveNotebook';
import { DetectiveNotebookModal } from './DetectiveNotebookModal';
import { RulesModal } from '../RulesModal';
import { ControllerWaitingView } from './ControllerWaitingView';
import { HostTvRemoteModal } from './HostTvRemoteModal';
import { safeLocalStorage } from '../../utils/storage';
import { Icons as UiIcons } from '../ui/Icons';
import { partyService } from '../../utils/partyPeer';
import { getServerRejectReasonText, isActionRejectReason } from '../../utils/serverEvents';
import { characterImages, getCharacterPortraitPath } from '../../constants/characterImages';
import { Button } from '../ui/Button';
import { BOARD_GRID_SIZE, TURN_GRACE_PERIOD_SECONDS } from '../../constants/gameRules';
import {
  getKillerRoleName,
  getDetectiveRoleName,
  getRoleName,
  isThiefHuntMode,
  isSecretServiceMode,
  isManiacMode,
  characterHasCoin,
  GAME_MODES,
} from '../../constants/gameMeta';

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

export type ShiftWizardStep =
  | 'IDLE'          // 0: Основной экран хода
  | 'SELECT_LINE'   // Этап 1: Выбор типа линии (Ряды/Столбцы) и её номера (1–5) с подсветкой на ТВ
  | 'SELECT_DIR'    // Этап 2: Выбор направления (стрелка) и немедленное выполнение маневра
  | 'SELECT_AXIS'   // Совместимость: выбор оси
  | 'SELECT_INDEX'  // Совместимость: выбор индекса
  | 'CONFIRM';      // Совместимость: подтверждение

type ActionDef = ActionDescriptor;

// Время авто-скрытия инлайн-плашки причины отказа действия (мс).
const CONTROLLER_REJECT_NOTICE_MS = 4500;

const Icons = {
  Clock: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-10 h-10">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  ),
  Eye: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  ArrowRight: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-5 h-5">
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  ),
  ArrowLeft: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-5 h-5">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  ),
  ArrowDown: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-5 h-5">
      <path d="M12 5v14M19 12l-7 7-7-7" />
    </svg>
  ),
  ArrowUp: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-5 h-5">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  ),
  Target: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <circle cx="12" cy="12" r="10" />
      <line x1="22" y1="12" x2="18" y2="12" />
      <line x1="6" y1="12" x2="2" y2="12" />
      <line x1="12" y1="6" x2="12" y2="2" />
      <line x1="12" y1="22" x2="12" y2="18" />
    </svg>
  ),
  Notebook: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      <line x1="8" y1="7" x2="16" y2="7" />
      <line x1="8" y1="11" x2="14" y2="11" />
    </svg>
  ),
  Radar: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
      <circle cx="12" cy="12" r="3" />
      <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
    </svg>
  ),
  Close: ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  ),
  AxisHorizontal: ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M3 12h18" />
    </svg>
  ),
  AxisVertical: ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M7 8l5-5 5 5M7 16l5 5 5-5M12 3v18" />
    </svg>
  ),
  Stamp: ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M5 21h14" />
      <path d="M19 17H5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1H5v-1Z" />
      <path d="M10 15V9.5a2.5 2.5 0 1 1 4 0V15" />
    </svg>
  ),
};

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
  const boardSize = gameState?.board?.length || BOARD_GRID_SIZE;
  const isSecretService = gameState.mode === 'SECRET_SERVICE';
  const isKiller = playerRole === 'KILLER';
  const unmaskedSpyIndices = isSecretService && Array.isArray(gameState.spies)
    ? gameState.spies
        .map((spy, idx) => (spy?.secretId ? idx : -1))
        .filter((idx) => idx !== -1)
    : [];
  const mySpyIndex = unmaskedSpyIndices.length === 1
    ? unmaskedSpyIndices[0]
    : (playerRole === 'KILLER' ? 0 : 1);

  // Очередь хода по каноническим правилам
  const isTurnActuallyMine = isSecretService
    ? gameState.activeSpyIndex === mySpyIndex
    : gameState.currentTurn === playerRole;

  const isAITurn =
    gameState.opponent === 'AI' &&
    !gameState.winner &&
    (isSecretService
      ? gameState.spies?.[gameState.activeSpyIndex ?? 0]?.isAI === true
      : gameState.currentTurn !== playerRole);
  const activeAIThinking = Boolean(propIsAIThinking ?? isAITurn);

  const mySpy = gameState.spies?.[mySpyIndex];
  const mySecretId = isSecretService
    ? mySpy?.secretId
    : isKiller
      ? gameState.killerSecretId
      : gameState.detectiveSecretId;

  const roleName = isSecretService
    ? (mySpy?.name || 'Агент')
    : getRoleName(gameState.mode, playerRole);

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
    triggerHaptic('light');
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

  // Тактильный отклик и звуковое уведомление при передаче хода или смене фазы данному игроку
  const prevTurnRef = useRef(isTurnActuallyMine);
  const prevPhaseRef = useRef(gameState?.phase);
  useEffect(() => {
    const turnGained = !prevTurnRef.current && isTurnActuallyMine;
    const phaseChangedToMyTurn = prevPhaseRef.current !== gameState?.phase && isTurnActuallyMine;
    if ((turnGained || phaseChangedToMyTurn) && !gameState?.winner) {
      triggerHaptic('turn');
      if (isLocalSfxEnabled || safeLocalStorage.getItem('controller_sfx_enabled') !== 'false') {
        soundManager.play('confirm', 0.65);
      }
    }
    prevTurnRef.current = isTurnActuallyMine;
    prevPhaseRef.current = gameState?.phase;
  }, [isTurnActuallyMine, gameState?.phase, gameState?.winner, isLocalSfxEnabled]);

  // Локальные состояния визарда маневра и блокировки ожидания
  const [shiftStep, setShiftStep] = useState<ShiftWizardStep>('IDLE');
  const [selectedAxis, setSelectedAxis] = useState<'ROW' | 'COL'>('ROW');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [selectedDir, setSelectedDir] = useState<'LEFT' | 'RIGHT' | 'UP' | 'DOWN'>('LEFT');
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const selectedTargetIdRef = useRef<string | null>(selectedTargetId);
  useEffect(() => {
    selectedTargetIdRef.current = selectedTargetId;
  }, [selectedTargetId]);
  const [errorTargetId, setErrorTargetId] = useState<string | null>(null);
  const [isAwaitingTurnEnd, setIsAwaitingTurnEnd] = useState<boolean>(false);
  const [isSubmittingAction, setIsSubmittingAction] = useState<boolean>(false);
  const [isPeekingCharacter, setIsPeekingCharacter] = useState<boolean>(false);

  // Понятная причина отказа сервера (инлайн-плашка, без блокирующих модалок)
  const [rejectMessage, setRejectMessage] = useState<string | null>(null);
  const actionsScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (rejectMessage && actionsScrollRef.current) actionsScrollRef.current.scrollTop = 0;
  }, [rejectMessage]);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // MEM-RES-03: таймер сброса подсветки ошибочной цели.
  const errorTargetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashErrorTarget = (id: string) => {
    if (errorTargetTimerRef.current) {
      clearTimeout(errorTargetTimerRef.current);
      errorTargetTimerRef.current = null;
    }
    setErrorTargetId(id);
    errorTargetTimerRef.current = setTimeout(() => {
      setErrorTargetId(null);
      errorTargetTimerRef.current = null;
    }, 500);
  };

  // Сетевые состояния потери связи и грейс-периода
  const [internalLocalDisconnected, setInternalLocalDisconnected] = useState(false);
  const [internalReconnectAttempt, setInternalReconnectAttempt] = useState(0);
  const [internalDisconnectedOpponent, setInternalDisconnectedOpponent] = useState<{ graceTimeoutSec: number } | null>(null);
  const [graceSecondsLeft, setGraceSecondsLeft] = useState(TURN_GRACE_PERIOD_SECONDS);

  const activeLocalDisconnected = propIsLocalDisconnected ?? internalLocalDisconnected;

  // Тактильный отклик при потере связи (ошибка)
  const prevDisconnectRef = useRef(activeLocalDisconnected);
  useEffect(() => {
    if (!prevDisconnectRef.current && activeLocalDisconnected) {
      triggerHaptic('error');
    }
    prevDisconnectRef.current = activeLocalDisconnected;
  }, [activeLocalDisconnected]);
  const activeReconnectAttempt = propReconnectAttempt ?? internalReconnectAttempt;
  const activeDisconnectedOpponent = propDisconnectedOpponent ?? internalDisconnectedOpponent;

  useEffect(() => {
    const handleConn = (st: { isConnected: boolean; isReconnecting: boolean; attempt: number }) => {
      setInternalLocalDisconnected(!st.isConnected && st.isReconnecting);
      setInternalReconnectAttempt(st.attempt);
    };
    const handleDisc = (info: { graceTimeoutSec: number }) => {
      setInternalDisconnectedOpponent(info);
      setGraceSecondsLeft(info.graceTimeoutSec || TURN_GRACE_PERIOD_SECONDS);
    };
    const handleRec = () => {
      setInternalDisconnectedOpponent(null);
    };
    const handleRestored = () => {
      setInternalLocalDisconnected(false);
    };

    const unsubConn = partyService.subscribe("connectionStateChange", handleConn);
    const unsubDisc = partyService.subscribe("playerDisconnected", handleDisc);
    const unsubRec = partyService.subscribe("playerReconnected", handleRec);
    const unsubRestored = partyService.subscribe("sessionRestored", handleRestored);
    const unsubAction = partyService.subscribe("action", (action: any) => {
      const actionType = action?.type;

      // Сервер присылает SYNC_ERROR парой с ACTION_REJECTED на один обычный отказ.
      // Для известных причин отказа плашку и звук обрабатывает ACTION_REJECTED,
      // иначе отказ прозвучал бы и отобразился дважды (дедупликация).
      if (actionType === 'SYNC_ERROR' && isActionRejectReason(action?.reason)) {
        return;
      }

      if (actionType === 'ACTION_REJECTED' || actionType === 'ERROR' || actionType === 'SYNC_ERROR') {
        setIsAwaitingTurnEnd(false);
        playLocalSound('deny');
        triggerHaptic('error');
        const errId = action.payload?.errorCardId || action.payload?.targetId || selectedTargetIdRef.current;
        if (errId) {
          flashErrorTarget(errId);
        }
        setSelectedTargetId(null);
        setPendingAction(null);
        setShiftStep('IDLE');

        if (actionType === 'ACTION_REJECTED') {
          const reason = typeof action?.reason === 'string' ? action.reason : undefined;
          if (rejectTimerRef.current) {
            clearTimeout(rejectTimerRef.current);
            rejectTimerRef.current = null;
          }
          setRejectMessage(getServerRejectReasonText(reason));
          rejectTimerRef.current = setTimeout(() => {
            setRejectMessage(null);
            rejectTimerRef.current = null;
          }, CONTROLLER_REJECT_NOTICE_MS);
        }
      } else if (action?.type === 'TV_PAUSE_CHANGED') {
        setIsTvPaused(Boolean(action.isPaused));
      } else if (action?.type === 'TV_TOGGLE_MUTE') {
        setIsTvMuted((prev) => !prev);
      }
    });

    return () => {
      unsubConn();
      unsubDisc();
      unsubRec();
      unsubRestored();
      unsubAction();
    };
  }, []);

  // Снятие таймеров авто-скрытия плашки отказа и подсветки ошибки при размонтировании.
  useEffect(() => {
    return () => {
      if (rejectTimerRef.current) {
        clearTimeout(rejectTimerRef.current);
        rejectTimerRef.current = null;
      }
      if (errorTargetTimerRef.current) {
        clearTimeout(errorTargetTimerRef.current);
        errorTargetTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!activeDisconnectedOpponent) return;
    const interval = setInterval(() => {
      setGraceSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeDisconnectedOpponent]);

  const [isCoverOpen, setIsCoverOpen] = useState(false);
  const [isHandSheetOpen, setIsHandSheetOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isNotebookOpen, setIsNotebookOpen] = useState(false);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const [pendingAction, setPendingAction] = useState<ActionDef | null>(null);
  const [isPeeking, setIsPeeking] = useState(false);
  const [activeLocatorAnchorId, setActiveLocatorAnchorId] = useState<string | null>(null);

  // Личный блокнот расследования (IndexedDB / 0 WebSocket / 0 GameState)
  const { notes, marks, cycleMark, setMark, setNotesText, clearNotebook } = useDetectiveNotebook(gameState, playerRole);

  // Личная отметка досье на карточках пульта: чистое переключение Без метки <-> АЛИБИ (#2563EB)
  const handleCycleDossierStamp = (characterId: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    triggerHaptic('light');
    playLocalSound('click', 0.45);
    const current = marks[characterId] || 'NEUTRAL';
    const next = current === 'CLEARED' ? 'NEUTRAL' : 'CLEARED';
    setMark(characterId, next);
  };

  const renderDossierStampOverlay = (char: Character) => {
    const status = marks[char.id];
    if (status === 'CLEARED' && char.isAlive && !char.isExonerated) {
      return (
        <div
          key="stamp-alibi"
          data-testid={`dossier-stamp-${char.id}`}
          data-stamp="alibi"
          title="Личное АЛИБИ"
          className="neo-personal-alibi absolute top-0.5 right-7 sm:right-8 z-[15] pointer-events-none"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-2.5 h-2.5 text-blue-300 shrink-0"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span>АЛИБИ</span>
        </div>
      );
    }
    return null;
  };
  const currentMatchCharacters = useMemo<Character[]>(() => {
    if (gameState?.board && Array.isArray(gameState.board) && gameState.board.length > 0) {
      const flat = gameState.board.flat().filter(Boolean);
      if (flat.length > 0) return flat;
    }
    if (Array.isArray((gameState as any)?.players) && (gameState as any).players.length > 0) {
      const fromPlayers = (gameState as any).players
        .map((p: any) => p.character || (p.id && p.name ? p : null))
        .filter(Boolean);
      if (fromPlayers.length > 0) return fromPlayers;
    }
    if (Array.isArray((gameState as any)?.allCharacters) && (gameState as any).allCharacters.length > 0) {
      return (gameState as any).allCharacters;
    }
    return [];
  }, [gameState?.board, (gameState as any)?.players, (gameState as any)?.allCharacters]);
  const flatBoardCards = currentMatchCharacters;

  // Проверка Anti-Undo для маневра
  const isUndoMove = useMemo(() => {
    const dir = (selectedDir === 'LEFT' || selectedDir === 'UP') ? 'BACKWARD' : 'FORWARD';
    return isOppositeShift(gameState.lastShift, selectedAxis, selectedIndex, dir);
  }, [gameState.lastShift, selectedAxis, selectedIndex, selectedDir]);

  // Сброс при смене активного хода на сервере или обновлении лога/маневра
  useEffect(() => {
    setSelectedTargetId(null);
    setPendingAction(null);
    setShiftStep('IDLE');
    setIsPeeking(false);
    setIsAwaitingTurnEnd(false);
  }, [gameState.currentTurn, gameState.activeSpyIndex, gameState.lastShift, gameState.log?.length]);

  // Карточка персонажа текущего игрока
  const myCharacter = useMemo(() => {
    if (!mySecretId || !gameState.board || gameState.board.length === 0) return null;
    return gameState.board.flat().find((c) => c.id === mySecretId) || null;
  }, [gameState.board, mySecretId]);

  const winConditionLabel = useMemo(() => {
    if (isSecretService) {
      const trophies = mySpy?.trophies ?? 0;
      const target = gameState.spyTargetTrophies ?? 3;
      return `Компромат: ${trophies}/${target}`;
    }
    if (isThiefHuntMode(gameState.mode)) {
      return isKiller
        ? `Украдено: ${gameState.trophiesKiller ?? 0}/10`
        : 'Задержать вора';
    }
    if (gameState.mode === 'LINE_UP') {
      return 'Вычислить цель';
    }
    return isKiller
      ? `Жертвы: ${gameState.killCount ?? 0}/4`
      : 'Задержать маньяка';
  }, [
    isSecretService,
    mySpy?.trophies,
    gameState.spyTargetTrophies,
    gameState.mode,
    isKiller,
    gameState.trophiesKiller,
    gameState.killCount,
  ]);

  const targetBorderClass = isKiller
    ? 'border-rose-500 bg-rose-950/40 shadow-[0_0_15px_rgba(225,29,72,0.35)]'
    : 'border-blue-500 bg-blue-950/40 shadow-[0_0_15px_rgba(37,99,235,0.35)]';

  // Соседи персонажа (вырезка 3x3)
  const neighbors = useMemo(() => {
    if (!gameState.board || gameState.board.length === 0) return [];
    const all = gameState.board.flat();
    const map = new Map<string, Character>();

    if (mySecretId) {
      const selfChar = all.find((c) => c.id === mySecretId);
      if (selfChar) map.set(selfChar.id, selfChar);
      const adj = getAdjacentCharacters(gameState.board, mySecretId);
      adj.forEach((c) => map.set(c.id, c));
    }

    if (gameState.mode === 'THIEF_HUNT' && !isKiller && gameState.uniformedOfficers) {
      gameState.uniformedOfficers.forEach((offId) => {
        const offChar = all.find((c) => c.id === offId);
        if (offChar) map.set(offChar.id, offChar);
        const offAdj = getAdjacentCharacters(gameState.board, offId);
        offAdj.forEach((c) => map.set(c.id, c));
      });
    }

    return Array.from(map.values());
  }, [gameState.board, gameState.mode, mySecretId, isKiller, gameState.uniformedOfficers]);

  // Секторы локатора 3×3: в «Оцеплении» у Полиции доступны тайный Шеф и все открытые патрульные
  const patrolAnchorIds = useMemo(() => {
    if (gameState.mode !== 'THIEF_HUNT' || isKiller || !gameState.uniformedOfficers?.length) {
      return [];
    }
    return gameState.uniformedOfficers;
  }, [gameState.mode, isKiller, gameState.uniformedOfficers]);

  const effectiveLocatorCenterId = useMemo(() => {
    if (activeLocatorAnchorId && patrolAnchorIds.includes(activeLocatorAnchorId)) {
      return activeLocatorAnchorId;
    }
    return mySecretId;
  }, [activeLocatorAnchorId, patrolAnchorIds, mySecretId]);

  useEffect(() => {
    if (activeLocatorAnchorId && !patrolAnchorIds.includes(activeLocatorAnchorId)) {
      setActiveLocatorAnchorId(null);
    }
  }, [activeLocatorAnchorId, patrolAnchorIds]);

  // Сетка 3x3 локатора вокруг активной опорной точки (игрока или выбранного патрульного)
  const locatorGrid = useMemo(() => {
    if (!effectiveLocatorCenterId || !gameState.board || gameState.board.length === 0) return [];
    const board = gameState.board;
    const boardRows = board.length;
    const boardCols = board[0].length;

    let centerR = -1;
    let centerC = -1;
    for (let r = 0; r < boardRows; r++) {
      for (let c = 0; c < boardCols; c++) {
        if (board[r][c]?.id === effectiveLocatorCenterId) {
          centerR = r;
          centerC = c;
          break;
        }
      }
      if (centerR !== -1) break;
    }

    if (centerR === -1 || centerC === -1) return [];

    const OFFSETS = [
      [-1, -1], [-1,  0], [-1,  1],
      [ 0, -1], [ 0,  0], [ 0,  1],
      [ 1, -1], [ 1,  0], [ 1,  1],
    ];

    return OFFSETS.map(([dr, dc]) => {
      const nr = centerR + dr;
      const nc = centerC + dc;
      const isOutOfBounds = nr < 0 || nr >= boardRows || nc < 0 || nc >= boardCols;
      const isCenter = dr === 0 && dc === 0;
      const char = isOutOfBounds ? null : board[nr][nc];
      return { dr, dc, nr, nc, isOutOfBounds, isCenter, char };
    });
  }, [effectiveLocatorCenterId, gameState.board]);

  const isMaskHand = isThiefHuntMode(gameState.mode) && isKiller;
  const handIds = isMaskHand
    ? gameState.killerHand ?? []
    : isManiacMode(gameState.mode) && !isKiller
      ? gameState.detectiveHand ?? []
      : [];

  const isInspectorPending =
    gameState.mode === ('SKHVATKA' as any) &&
    Boolean(gameState.inspectorChoices && gameState.inspectorChoices.length > 0) &&
    !isKiller &&
    isTurnActuallyMine;

  const inspectorChoiceCharacters = useMemo(() => {
    if (!isInspectorPending || !gameState.inspectorChoices || !gameState.board) return [];
    const all = gameState.board.flat();
    return gameState.inspectorChoices.map((id) => all.find((c) => c.id === id)).filter(Boolean) as Character[];
  }, [isInspectorPending, gameState.inspectorChoices, gameState.board]);

  const pendingTargetCharacter = useMemo(() => {
    const targetId = selectedTargetId || neighbors[0]?.id || null;
    if (!targetId || !gameState.board) return null;
    return gameState.board.flat().find((c) => c.id === targetId) || null;
  }, [selectedTargetId, neighbors, gameState.board]);

  const nextPlayerInfo = useMemo(() => {
    if (isSecretService && gameState.spies && gameState.spies.length > 0) {
      const nextIndex = ((gameState.activeSpyIndex ?? 0) + 1) % gameState.spies.length;
      const nextSpy = gameState.spies[nextIndex];
      return {
        nextPlayerName: nextSpy?.name || 'Агент',
        nextPlayerColor: SPY_COLORS[nextIndex % SPY_COLORS.length]?.text || 'text-rose-400',
        nextRole: undefined,
      };
    }

    const nextRole: Role = gameState.currentTurn === 'KILLER' ? 'DETECTIVE' : 'KILLER';
    const name = getRoleName(gameState.mode, nextRole);
    const color = nextRole === 'KILLER' ? 'text-rose-500' : 'text-blue-400';

    return {
      nextPlayerName: name,
      nextPlayerColor: color,
      nextRole,
    };
  }, [gameState.mode, gameState.spies, gameState.activeSpyIndex, gameState.currentTurn, isSecretService]);

  // Обновление и трансляция подсветки линии на ТВ
  const updateLinePreview = (line: { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null) => {
    triggerHaptic('light');
    onSelectLinePreview?.(line);
    onDispatchAction({
      type: 'LINE_PREVIEW',
      payload: { line },
    });
    onDispatchAction({
      type: 'PREVIEW_SHIFT',
      payload: line ? { type: line.type, index: line.index, direction: line.direction } : null,
    });
  };

  const handleResetShift = () => {
    setShiftStep('IDLE');
    updateLinePreview(null);
  };

  // Проверка правила Anti-Undo для конкретного направления
  const isDirUndo = (dir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN') => {
    if (!gameState.lastShift) return false;
    const direction = (dir === 'LEFT' || dir === 'UP') ? 'BACKWARD' : 'FORWARD';
    return (
      gameState.lastShift.type === selectedAxis &&
      gameState.lastShift.index === selectedIndex &&
      gameState.lastShift.direction !== direction
    );
  };

  // Немедленное выполнение маневра по нажатию стрелки направления (Этап 2)
  const handleExecuteShift = (dir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN') => {
    playLocalSound('slide');
    triggerHaptic('success');
    const direction = (dir === 'LEFT' || dir === 'UP') ? 'BACKWARD' : 'FORWARD';

    onDispatchAction({
      type: 'SHIFT_BOARD',
      payload: {
        shiftType: selectedAxis,
        index: selectedIndex,
        direction,
      },
    });

    // Очистка предпросмотра линии и мгновенный переход в ожидание
    updateLinePreview(null);
    setShiftStep('IDLE');
    setIsAwaitingTurnEnd(true);

    if (isPassAndPlay) {
      setIsCoverOpen(true);
    }
  };

  // Подтверждение для совместимости с окном подтверждения
  const handleConfirmShift = () => {
    handleExecuteShift(selectedDir);
  };

  const handleFastDisguise = (id: string) => {
    playLocalSound('click');
    triggerHaptic('success');
    onDispatchAction({ type: 'FAST_DISGUISE', payload: { targetId: id } });
    setIsHandSheetOpen(false);
    if (isPassAndPlay) setIsCoverOpen(true);
  };

  const handleExonerateFromHand = (id: string) => {
    playLocalSound('click');
    triggerHaptic('success');
    onDispatchAction({ type: 'EXONERATE', payload: { targetId: id } });
    setIsHandSheetOpen(false);
    if (isPassAndPlay) setIsCoverOpen(true);
  };

  const handleExecuteAction = (act: ActionDef) => {
    if (activeAIThinking) return;
    if (act.id === 'SHIFT') {
      triggerHaptic('light');
      setSelectedAxis('ROW');
      setShiftStep('SELECT_LINE');
      return;
    }
    if (act.id === 'END_TURN') {
      triggerHaptic('success');
      onDispatchAction({ type: 'END_TURN' });
      setIsAwaitingTurnEnd(true);
      if (isPassAndPlay) {
        setIsCoverOpen(true);
      }
      return;
    }
    triggerHaptic('light');
    if (act.id === 'DUEL_ASK_QUESTION') {
      onDispatchAction({ type: 'DUEL_ASK_QUESTION', payload: { questionId: 'q_gender' } });
      return;
    }
    if (act.id === 'EXONERATE') {
      if (handIds.length > 0) setIsHandSheetOpen(true);
      return;
    }
    if (act.id === 'FAST_DISGUISE') {
      const firstMask = handIds.find(id => currentMatchCharacters.some(card => card.id === id));
      if (firstMask) handleFastDisguise(firstMask);
      return;
    }
    if (act.requiresTarget && !selectedTargetId && neighbors.length > 0) {
      const preferredTarget =
        act.id === 'ACCUSE' && gameState.mode === 'THIEF_HUNT'
          ? neighbors.find((c) => !gameState.uniformedOfficers?.includes(c.id))
          : neighbors[0];
      if (preferredTarget) {
        setSelectedTargetId(preferredTarget.id);
      }
    }
    setPendingAction(act);
  };

  const handleConfirmAction = () => {
    if (activeAIThinking || !pendingAction || isAwaitingTurnEnd || isSubmittingAction) return;
    setIsSubmittingAction(true);
    const targetId = selectedTargetId || neighbors[0]?.id || '';

    if (pendingAction.id === 'KILL_CHARACTER') {
      playLocalSound('kill');
    } else if (pendingAction.id === 'ROB_NEIGHBOR') {
      playLocalSound('steal');
    } else {
      playLocalSound('click');
    }
    triggerHaptic('success');

    if (pendingAction.id === 'CLEANUP') {
      onDispatchAction({ type: 'CLEANUP' });
    } else if (pendingAction.id === 'DUEL_ACCUSE') {
      onDispatchAction({
        type: 'DUEL_ACCUSE',
        payload: { targetId },
      });
    } else if (pendingAction.id === 'SWEAR_IN_OFFICER') {
      if (!selectedTargetId || !gameState.uniformedOfficers?.includes(selectedTargetId)) {
        setIsSubmittingAction(false);
        return;
      }
      onDispatchAction({
        type: 'SWEAR_IN_OFFICER',
        payload: { targetId: selectedTargetId },
      });
    } else {
      onDispatchAction({
        type: pendingAction.id,
        payload: { targetId },
      });
    }
    setPendingAction(null);
    setIsAwaitingTurnEnd(true);
    setIsSubmittingAction(false);
    const isRoleChange = ['KILL_CHARACTER', 'TARGET_KILL', 'ARREST', 'ESCAPE_MANIAC', 'DISGUISE', 'CHANGE_IDENTITY'].includes(pendingAction.id);
    if (isPassAndPlay && isRoleChange) {
      setIsCoverOpen(true);
    }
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
            onDispatchAction({ type: 'SET_INSPECTOR_ROLE', payload: { chosenId } });
          }}
        />
      </div>
    );
  }

  // =========================================================================
  // ОВЕРЛЕИ СЕТЕВОЙ СВЯЗИ И ГРЕЙС-ПЕРИОДА (QUIET NEO-NOIR, Z-INDEX 65/70)
  // =========================================================================
  const renderConnectionLossOverlay = () => (
    <AnimatePresence>
      {activeLocalDisconnected && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-critical flex flex-col items-center justify-between bg-background-controller/95 p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl select-none font-sans"
          data-testid="connection-loss-overlay"
        >
          <div className="w-full flex justify-between items-center border-b border-white/10 pb-3">
            <span className="text-xs font-mono font-bold tracking-widest text-zinc-400">ПОД ПОДОЗРЕНИЕМ</span>
            <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-rose-950/80 border border-rose-500/40 text-rose-300 font-bold">
              СОЕДИНЕНИЕ: ОФФЛАЙН
            </span>
          </div>

          <div className="my-auto flex flex-col items-center max-w-sm w-full text-center px-4">
            <div className="w-24 h-24 rounded-full border border-white/10 bg-zinc-950 flex items-center justify-center text-blue-400 mb-6 shadow-[0_0_30px_rgba(0,0,0,0.8)]">
              <Icons.Radar />
            </div>

            <h2 className="font-display text-2xl font-black uppercase tracking-wider text-white mb-2">
              ПОТЕРЯ СОЕДИНЕНИЯ
            </h2>

            <div className="neo-clearance-tag neo-clearance-tag--law mb-4">
              <div className="neo-clearance-spine" aria-hidden="true" />
              <div className="relative z-10 inline-flex items-center gap-2 px-3 py-1.5 text-xs font-mono text-zinc-200">
                <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
                <span>
                  {activeReconnectAttempt > 0
                    ? `ВОССТАНОВЛЕНИЕ СИГНАЛА (${activeReconnectAttempt}/3)...`
                    : 'ПОИСК СЕРВЕРА...'}
                </span>
              </div>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed mb-6">
              Резервный канал удерживается 60 секунд. Ваша позиция на поле и текущий статус маневра сохранены.
            </p>

            <button
              onClick={() => {
                triggerHaptic('light');
                if (onForceReconnect) {
                  onForceReconnect();
                } else {
                  partyService.ensureConnection();
                }
              }}
              className="w-full min-h-[44px] py-3.5 neo-btn neo-button-primary text-xs font-display font-bold uppercase tracking-wider text-zinc-100 hover:text-white"
            >
              Повторить подключение сейчас
            </button>

            {/* Аварийный выход при недоступности сервера PartyKit */}
            <button
              type="button"
              data-testid="connection-loss-cancel-btn"
              onClick={() => {
                triggerHaptic('medium');
                partyService.disconnect();
                if (typeof window !== 'undefined') {
                  const url = new URL(window.location.href);
                  url.search = '';
                  window.history.replaceState({}, '', url.pathname);
                }
                if (onExit) {
                  onExit();
                } else if (onLeaveLobby) {
                  onLeaveLobby();
                }
              }}
              className="w-full min-h-[44px] mt-2.5 py-3 neo-btn neo-button-danger text-rose-100 text-xs font-display font-bold uppercase tracking-wider flex items-center justify-center gap-2"
            >
              <Icons.Close className="w-3.5 h-3.5" />
              <span>В ГЛАВНОЕ МЕНЮ</span>
            </button>
          </div>

          <div className="text-xs font-mono text-zinc-500 uppercase tracking-wider">
            СЕССИЯ ЗАЩИЩЕНА • ПРИНУДИТЕЛЬНЫЙ РАЗРЫВ ДОСТУПЕН
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderOpponentReconnectingBanner = () => (
    <AnimatePresence>
      {activeDisconnectedOpponent && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-popover flex items-center justify-center p-4 bg-neo-scrim/80 backdrop-blur-md select-none font-sans"
          data-testid="opponent-reconnecting-banner"
        >
          <div className="w-full max-w-sm neo-card rounded-neo-panel-large p-6 text-center flex flex-col items-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-950/80 border border-blue-500/40 text-xs font-mono uppercase tracking-wider text-blue-300 font-bold mb-4">
              <span>ВРЕМЕННАЯ ПАУЗА СВЯЗИ • ТАЙМЕР ЗАМОРОЖЕН</span>
            </div>

            <div className="text-4xl font-mono font-black text-white tracking-widest mb-2">
              00:{graceSecondsLeft.toString().padStart(2, '0')}
            </div>

            <h3 className="font-display text-base font-black uppercase tracking-wider text-zinc-100 mb-2">
              ОЖИДАНИЕ ВОЗВРАЩЕНИЯ ИГРОКА
            </h3>

            <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden my-3">
              <div
                className="h-full bg-blue-500 transition-all duration-1000 ease-linear rounded-full"
                style={{ width: `${Math.min(100, Math.max(0, (graceSecondsLeft / 60) * 100))}%` }}
              />
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed mt-2 mb-1">
              Игрок временно вне сети. Ход матча приостановлен.
            </p>
            <p className="text-[11px] text-zinc-500 leading-relaxed font-mono">
              При невозврате в течение 60 секунд будет зафиксировано техническое поражение.
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  // =========================================================================
  // 0. ЭКРАН ОЖИДАНИЯ ЛОББИ (LOBBY / WAITING)
  // =========================================================================
  if (
    (gameState as any)?.status === 'LOBBY' ||
    (gameState as any)?.status === 'WAITING' ||
    (gameState as any)?.status === 'EMPTY' ||
    roomStatus === 'LOBBY' ||
    roomStatus === 'WAITING'
  ) {
    return (
      <div
        className="flex h-[100dvh] w-full max-w-full flex-col items-center justify-between bg-background-controller p-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-zinc-100 select-none font-sans overflow-y-auto overflow-x-hidden relative overscroll-none touch-manipulation touch-pan-y"
        style={{ overscrollBehavior: 'none', touchAction: 'manipulation' }}
      >
        {/* Деликатный фирменный Neo-Noir фон со свечением */}
        <div aria-hidden="true" className="absolute inset-0 neo-controller-atmosphere pointer-events-none" />

        <div className="w-full flex justify-between items-center border-b border-white/10 pb-3 relative z-10">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(37,99,235,0.8)]" />
            <span className="text-xs font-display uppercase tracking-widest text-zinc-300 font-bold">ПОДКЛЮЧЕНО К ТВ</span>
          </div>
        </div>

        <div className="my-auto flex flex-col items-center max-w-sm w-full space-y-5 relative z-10">
          <div className="relative w-24 h-24 rounded-3xl border border-white/10 bg-zinc-950/70 flex items-center justify-center shadow-2xl text-blue-400">
            <Icons.Radar />
          </div>
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wider text-white">
              ВЫ В ЛОББИ
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
              Ожидайте запуска игры на телевизоре.
            </p>
          </div>
        </div>

        <div className="w-full max-w-sm relative z-10 space-y-2">
          <button
            onClick={() => {
              triggerHaptic('medium');
              if (onLeaveLobby) {
                onLeaveLobby();
              } else if (onExit) {
                onExit();
              }
            }}
            className="w-full min-h-[48px] neo-btn neo-button-danger text-rose-100 font-display text-xs font-bold uppercase tracking-wider flex items-center justify-center"
          >
            ПОКИНУТЬ ЛОББИ
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 0. ФИНАЛ МАТЧА: ЭКРАН ИТОГОВ И РЕВАНША (gameState.winner)
  // =========================================================================
  if (gameState.winner) {
    const isWinner = isSecretService
      ? (gameState.spies?.[mySpyIndex]?.id === gameState.winner || (gameState.winner === 'KILLER' && mySpyIndex === 0) || (gameState.winner === 'DETECTIVE' && mySpyIndex === 1))
      : gameState.winner === playerRole;

    const flatCards = gameState.board.flat();
    const opponentSecretId = isKiller ? gameState.detectiveSecretId : gameState.killerSecretId;
    const opponentCharacter = flatCards.find((c) => c.id === opponentSecretId);
    const opponentPortraitUrl = opponentCharacter ? getCharacterPortraitPath(opponentCharacter.id) : '';
    const myPortraitUrl = myCharacter ? getCharacterPortraitPath(myCharacter.id) : '';

    return (
      <div
        className="flex h-[100dvh] w-full max-w-full flex-col justify-between bg-background-controller p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-zinc-100 select-none font-sans overflow-hidden relative overscroll-none touch-manipulation"
        style={{ overscrollBehavior: 'none', touchAction: 'manipulation' }}
      >
        {/* Деликатный фирменный Neo-Noir фон со свечением */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 neo-controller-atmosphere ${
            isWinner ? 'neo-controller-atmosphere-law' : 'neo-controller-atmosphere-threat'
          } pointer-events-none`}
        />

        {/* Шапка */}
        <div className="w-full flex justify-between items-center border-b border-white/10 pb-2.5 gap-2 relative z-10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                isWinner ? 'bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)]' : 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]'
              }`}
            />
            <span className="text-xs font-mono uppercase tracking-wider text-zinc-300 font-bold">
              {isWinner ? 'ДЕЛО ЗАКРЫТО В ВАШУ ПОЛЬЗУ' : 'ДЕЛО ЗАКРЫТО НЕ В ВАШУ ПОЛЬЗУ'}
            </span>
          </div>
          {onExit && (
            <Button
              variant="ghost"
              onClick={() => {
                triggerHaptic('light');
                onExit();
              }}
              className="text-xs !h-11 px-2 text-zinc-400 hover:text-white shrink-0"
            >
              В МЕНЮ
            </Button>
          )}
        </div>

        {/* Центральный блок */}
        <div className="flex-1 flex flex-col justify-center items-center gap-3 py-2 min-h-0 relative z-10 w-full max-w-md mx-auto">
          {/* Статус победы */}
          <div className="text-center shrink-0">
            <div
              className={`text-xs font-mono uppercase tracking-[0.22em] font-bold mb-1 ${
                isWinner ? 'text-blue-400' : 'text-rose-400'
              }`}
            >
              ИТОГИ РАССЛЕДОВАНИЯ
            </div>
            <h2
              className={`text-2xl sm:text-3xl font-black uppercase tracking-wider font-display ${
                isWinner ? 'text-blue-400' : 'text-rose-400'
              }`}
            >
              {isWinner ? 'ВАША ПОБЕДА' : 'ВАШЕ ПОРАЖЕНИЕ'}
            </h2>
          </div>

          {/* Разоблачение: Мой персонаж vs Оппонент */}
          <div className="grid grid-cols-2 gap-2.5 w-full">
            {/* Карточка игрока */}
            <div className="neo-card p-2.5 rounded-neo-panel flex flex-col items-center text-center">
              <span className="text-xs font-mono uppercase text-zinc-400 font-bold mb-1.5">ВЫ</span>
              <div className="w-16 h-20 rounded-xl overflow-hidden bg-black border border-white/15 shrink-0 mb-1.5 shadow-md">
                {myPortraitUrl ? (
                  <img src={myPortraitUrl} alt={myCharacter?.name || ''} className="w-full h-full object-cover object-top" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500 font-mono">ФОТО</div>
                )}
              </div>
              <div className="text-xs font-bold text-white whitespace-normal break-words leading-tight max-w-full">{myCharacter?.name || 'Персонаж'}</div>
              <div className="text-xs font-mono text-zinc-400 whitespace-normal break-words leading-tight mt-0.5">{roleName}</div>
            </div>

            {/* Карточка оппонента */}
            <div className="neo-card p-2.5 rounded-neo-panel flex flex-col items-center text-center">
              <span className="text-xs font-mono uppercase text-zinc-400 font-bold mb-1.5">ОППОНЕНТ</span>
              <div className="w-16 h-20 rounded-xl overflow-hidden bg-black border border-white/15 shrink-0 mb-1.5 shadow-md">
                {opponentPortraitUrl ? (
                  <img src={opponentPortraitUrl} alt={opponentCharacter?.name || ''} className="w-full h-full object-cover object-top" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-zinc-500 font-mono">ФОТО</div>
                )}
              </div>
              <div className="text-xs font-bold text-white whitespace-normal break-words leading-tight max-w-full">{opponentCharacter?.name || 'Секретная роль'}</div>
              <div className="text-xs font-mono text-zinc-400 whitespace-normal break-words leading-tight mt-0.5">
                {isKiller ? getDetectiveRoleName(gameState.mode) : getKillerRoleName(gameState.mode)}
              </div>
            </div>
          </div>
        </div>

        {/* Нижняя панель действий / Реванш */}
        <div className="w-full shrink-0 pt-2 relative z-10 max-w-md mx-auto">
          {isHost ? (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="primary-danger"
                  onClick={() => {
                    triggerHaptic('medium');
                    onDispatchAction?.({
                      type: 'TV_CONFIRM_RESTART',
                      payload: { roleAction: 'SWAP' },
                    });
                  }}
                  className="h-11 min-h-[44px] rounded-xl text-xs font-bold uppercase tracking-wider"
                >
                  СМЕНИТЬ РОЛИ
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    triggerHaptic('medium');
                    onDispatchAction?.({
                      type: 'TV_CONFIRM_RESTART',
                      payload: { roleAction: 'SAME' },
                    });
                  }}
                  className="h-11 min-h-[44px] rounded-xl text-xs font-bold uppercase tracking-wider"
                >
                  ТЕ ЖЕ РОЛИ
                </Button>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  triggerHaptic('light');
                  onDispatchAction?.({ type: 'TV_EXIT_TO_LOBBY' });
                }}
                className="w-full h-11 min-h-[44px] rounded-xl text-xs font-bold uppercase tracking-wider text-zinc-300 border-white/15 hover:text-white"
              >
                В ТВ-ЛОББИ
              </Button>
            </div>
          ) : (
            <div className="neo-clearance-tag neo-clearance-tag--law w-full">
              <div className="neo-clearance-spine" aria-hidden="true" />
              <div className="relative z-10 flex-1 p-3 text-center text-xs text-zinc-300 font-sans flex items-center justify-center">
                <span>Ожидание решения хоста по реваншу...</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 1. РЕЖИМ «ОЖИДАНИЕ» (Глухая блокировка при !isTurnActuallyMine или после хода)
  // =========================================================================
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
          isHost={isHost}
          onOpenTvRemote={() => setIsTvRemoteOpen(true)}
          isLocalSfxEnabled={isLocalSfxEnabled}
          onToggleLocalSfx={toggleLocalSfx}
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

  // =========================================================================
  // 3. КОМПАКТНАЯ ПАНЕЛЬ МАНЕВРА ПОЛЯ (ВАРИАНТ Б ЧЕРЕЗ FLOATING DOCK)
  // =========================================================================
  const renderCompactShiftPanel = () => {
    if (shiftStep === 'IDLE') return null;

    return (
      <div className="fixed inset-0 z-50 flex flex-col justify-end bg-neo-scrim/75 backdrop-blur-sm select-none">
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className="neo-modal-dossier w-full max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top)))] p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] rounded-t-neo-panel flex flex-col overflow-hidden"
        >
          <div className="neo-modal-spine" aria-hidden="true" />
          {/* Шапка панели маневра — фиксированная высота (Zero Layout Shift) */}
          <div className="relative z-10 min-h-12 flex flex-wrap items-center justify-between gap-1 border-b border-white/10 pb-2 shrink-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
                МАНЕВР ПОЛЯ
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-white/15 text-zinc-300 font-medium">
                {shiftStep === 'SELECT_DIR' ? 'ЭТАП 2/2' : shiftStep === 'CONFIRM' ? 'ПОДТВЕРЖДЕНИЕ' : 'ЭТАП 1/2'}
              </span>
            </div>
            <Button variant="secondary"
              onClick={handleResetShift}
              className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation gap-1.5 uppercase"
            >
              <Icons.Close className="w-3 h-3 text-zinc-400" />
              <span>Отмена</span>
            </Button>
          </div>

          {/* Центральная зона с плавной анимацией шагов без скачков высоты */}
          <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar py-2">
            {/* ЭТАП 1: ВЫБОР ТИПА ЛИНИИ И ЕЁ НОМЕРА (1–5) С ПОДСВЕТКОЙ НА ТВ */}
            {(shiftStep === 'SELECT_LINE' || shiftStep === 'SELECT_AXIS' || shiftStep === 'SELECT_INDEX') && (
              <div className="w-full space-y-2">
                <div className="text-center space-y-0.5">
                  <div className="font-display text-xs uppercase tracking-wider text-zinc-300 font-bold">
                    ЭТАП 1 • ВЫБЕРИТЕ ЛИНИЮ ДЛЯ МАНЕВРА
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400">
                    Линия сразу подсвечивается на телевизоре
                  </div>
                </div>

                {/* Переключатель оси: Горизонталь (Ряды) / Вертикаль (Столбцы) */}
                <div className="grid grid-cols-2 gap-2 w-full max-w-xs mx-auto">
                  <Button variant={selectedAxis === 'ROW' ? 'law' : 'secondary'} aria-pressed={selectedAxis === 'ROW'}
                    onClick={() => {
                      setSelectedAxis('ROW');
                      updateLinePreview({ type: 'ROW', index: selectedIndex });
                    }}
                    className="relative overflow-hidden min-h-11 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation gap-1.5 font-display uppercase tracking-wider"
                  >
                    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[#2563EB]" />
                    <Icons.AxisHorizontal className="w-3.5 h-3.5" />
                    <span>Горизонталь</span>
                  </Button>
                  <Button variant={selectedAxis === 'COL' ? 'law' : 'secondary'} aria-pressed={selectedAxis === 'COL'}
                    onClick={() => {
                      setSelectedAxis('COL');
                      updateLinePreview({ type: 'COL', index: selectedIndex });
                    }}
                    className="relative overflow-hidden min-h-11 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation gap-1.5 font-display uppercase tracking-wider"
                  >
                    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[#2563EB]" />
                    <Icons.AxisVertical className="w-3.5 h-3.5" />
                    <span>Вертикаль</span>
                  </Button>
                </div>

                {/* Выбор номера линии 1–5 */}
                <div className="flex flex-col gap-1.5 w-full max-w-xs mx-auto">
                  {Array.from({ length: boardSize }, (_, i) => i).map((i) => (
                    <Button variant="secondary"
                      key={i}
                      onClick={() => {
                        setSelectedIndex(i);
                        updateLinePreview({ type: selectedAxis, index: i });
                        setShiftStep('SELECT_DIR');
                      }}
                      className="relative overflow-hidden min-h-11 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation w-full !justify-between group"
                    >
                      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[#2563EB]" />
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-zinc-950 border border-white/15 flex items-center justify-center font-mono text-[11px] font-bold text-zinc-200 group-hover:border-blue-400 group-hover:text-blue-300">
                          {i + 1}
                        </span>
                        <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
                          {selectedAxis === 'ROW' ? `РЯД #${i + 1}` : `СТОЛБЕЦ #${i + 1}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-zinc-400 group-hover:text-blue-300">
                        <span className="text-[11px] font-mono font-bold">Выбрать →</span>
                      </div>
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {/* ЭТАП 2: ВЫБОР НАПРАВЛЕНИЯ С МГНОВЕННЫМ ВЫПОЛНЕНИЕМ ХОДА */}
            {shiftStep === 'SELECT_DIR' && (
              <div className="w-full space-y-3">
                <div className="text-center space-y-0.5">
                  <div className="font-display text-xs uppercase tracking-wider text-zinc-300 font-bold">
                    {`ЭТАП 2 • НАПРАВЛЕНИЕ ДЛЯ ${selectedAxis === 'ROW' ? `РЯДА #${selectedIndex + 1}` : `СТОЛБЦА #${selectedIndex + 1}`}`}
                  </div>
                  <div className="font-display text-xs text-blue-300 font-bold uppercase tracking-wider">
                    Нажатие стрелки сразу завершает ход
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 w-full pt-1 max-w-xs mx-auto">
                  {selectedAxis === 'ROW' ? (
                    <>
                      <Button variant="law"
                        onClick={() => handleExecuteShift('LEFT')}
                        disabled={isDirUndo('LEFT')}
                        className="relative overflow-hidden min-h-20 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation flex-col gap-1.5"
                      >
                        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[#2563EB]" />
                        <Icons.ArrowLeft />
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">ВЛЕВО</div>
                        <span className="text-[11px] font-mono text-blue-200">
                          {isDirUndo('LEFT') ? 'Anti-Undo' : 'Ход в 1 касание'}
                        </span>
                      </Button>
                      <Button variant="law"
                        onClick={() => handleExecuteShift('RIGHT')}
                        disabled={isDirUndo('RIGHT')}
                        className="relative overflow-hidden min-h-20 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation flex-col gap-1.5"
                      >
                        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[#2563EB]" />
                        <Icons.ArrowRight />
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">ВПРАВО</div>
                        <span className="text-[11px] font-mono text-blue-200">
                          {isDirUndo('RIGHT') ? 'Anti-Undo' : 'Ход в 1 касание'}
                        </span>
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button variant="law"
                        onClick={() => handleExecuteShift('UP')}
                        disabled={isDirUndo('UP')}
                        className="relative overflow-hidden min-h-20 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation flex-col gap-1.5"
                      >
                        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[#2563EB]" />
                        <Icons.ArrowUp />
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">ВВЕРХ</div>
                        <span className="text-[11px] font-mono text-blue-200">
                          {isDirUndo('UP') ? 'Anti-Undo' : 'Ход в 1 касание'}
                        </span>
                      </Button>
                      <Button variant="law"
                        onClick={() => handleExecuteShift('DOWN')}
                        disabled={isDirUndo('DOWN')}
                        className="relative overflow-hidden min-h-20 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation flex-col gap-1.5"
                      >
                        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[#2563EB]" />
                        <Icons.ArrowDown />
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">ВНИЗ</div>
                        <span className="text-[11px] font-mono text-blue-200">
                          {isDirUndo('DOWN') ? 'Anti-Undo' : 'Ход в 1 касание'}
                        </span>
                      </Button>
                    </>
                  )}
                </div>

                {(isDirUndo('LEFT') || isDirUndo('RIGHT') || isDirUndo('UP') || isDirUndo('DOWN')) && (
                  <div className="neo-clearance-tag neo-clearance-tag--threat max-w-xs mx-auto">
                    <div className="neo-clearance-spine" aria-hidden="true" />
                    <div className="relative z-10 flex-1 p-2 text-[11px] font-bold text-rose-200 font-mono text-center">
                      Anti-Undo: ход отменяет предыдущий маневр соперника
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ШАГ 4: ЭКРАН ПОДТВЕРЖДЕНИЯ ДЕЙСТВИЯ (СОВМЕСТИМОСТЬ) */}
            {shiftStep === 'CONFIRM' && (
              <div className="neo-dossier-folder neo-dossier-folder--law w-full">
                <div className="neo-dossier-folder-spine" aria-hidden="true" />
                <div className="relative z-10 flex-1 p-4 text-center space-y-3">
                  <div className="font-display text-[11px] uppercase tracking-wider text-zinc-400 font-bold">
                    ПОДТВЕРДИТЕ ДЕЙСТВИЕ
                  </div>

                  <div className="font-display text-sm font-black text-white uppercase tracking-wider">
                    {`Выполнить маневр: ${selectedAxis === 'ROW' ? `ряд #${selectedIndex + 1}` : `столбец #${selectedIndex + 1}`} ${
                      selectedDir === 'LEFT' ? 'влево' : selectedDir === 'RIGHT' ? 'вправо' : selectedDir === 'UP' ? 'вверх' : 'вниз'
                    }?`}
                  </div>

                  <div className="neo-dossier-perforation pt-3 flex justify-center">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-zinc-950 border border-white/15 font-mono text-xs text-zinc-200">
                      <span>{selectedAxis === 'ROW' ? `РЯД ${selectedIndex + 1}` : `СТОЛБЕЦ ${selectedIndex + 1}`}</span>
                      <span className="text-blue-400 font-bold font-display uppercase tracking-wider">
                        {selectedDir === 'LEFT' && '← ВЛЕВО'}
                        {selectedDir === 'RIGHT' && 'ВПРАВО →'}
                        {selectedDir === 'UP' && '↑ ВВЕРХ'}
                        {selectedDir === 'DOWN' && 'ВНИЗ ↓'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Фиксированная нижняя панель навигации */}
          <div className="relative z-10 neo-dossier-perforation h-14 flex items-center gap-2 pt-2 shrink-0">
            {(shiftStep === 'SELECT_LINE' || shiftStep === 'SELECT_AXIS' || shiftStep === 'SELECT_INDEX') && (
              <Button variant="secondary"
                onClick={handleResetShift}
                className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation w-full uppercase"
              >
                Назад к пульту
              </Button>
            )}

            {shiftStep === 'SELECT_DIR' && (
              <Button variant="secondary"
                onClick={() => {
                  setShiftStep('SELECT_LINE');
                  updateLinePreview({ type: selectedAxis, index: selectedIndex });
                }}
                className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation w-full uppercase"
              >
                ← К выбору линии
              </Button>
            )}

            {shiftStep === 'CONFIRM' && (
              <div className="grid grid-cols-2 gap-2.5 w-full">
                <Button variant="secondary"
                  onClick={() => setShiftStep('SELECT_DIR')}
                  className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation gap-1.5 uppercase"
                >
                  Отмена
                </Button>
                <Button variant="law"
                  onClick={handleConfirmShift}
                  disabled={isUndoMove}
                  className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation"
                >
                  Подтвердить
                </Button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    );
  };

  // =========================================================================
  // 3. ОСНОВНОЙ ЭКРАН ХОДА КОНТРОЛЛЕРА
  // =========================================================================
  const controllerActions = [
      ...(gameState.mode === 'LINE_UP' ? [] : [{ id: 'SHIFT', label: 'Маневр', isRed: false, requiresTarget: false }]),
      ...getAvailableActionDescriptors(gameState, playerRole),
    ].map((act) => ({
      id: act.id,
      label: act.label,
      compactPair: gameState.mode === "MANIAC_VS_OPERATIVE" && (act.id === "CLEANUP" || act.id === "ESCAPE_MANIAC"),
      disabled:
        activeAIThinking ||
        (act.id === "EXONERATE" ? handIds.length === 0 : act.requiresTarget && neighbors.length === 0) ||
        (act.id === 'ACCUSE' &&
          gameState.mode === 'THIEF_HUNT' &&
          Boolean(selectedTargetId && gameState.uniformedOfficers?.includes(selectedTargetId))) ||
        (act.id === 'SWEAR_IN_OFFICER' &&
          (!selectedTargetId ||
            !gameState.uniformedOfficers?.includes(selectedTargetId) ||
            gameState.evidenceDeck?.length === 0)),
      onClick: () => handleExecuteAction(act),
    }));

  return (
    <div
      className="controller-match flex h-[100dvh] w-full max-w-full flex-col gap-1.5 sm:gap-2 bg-background-controller px-3 sm:px-5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] text-zinc-100 select-none overflow-hidden font-sans relative overscroll-none touch-manipulation"
      style={{ overscrollBehavior: 'none', touchAction: 'manipulation' }}
    >
      {/* Деликатный фирменный Neo-Noir фон со свечением */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 neo-controller-atmosphere ${
          isKiller ? 'neo-controller-atmosphere-threat' : 'neo-controller-atmosphere-law'
        } pointer-events-none`}
      />

      {/* Верхний статус роли («Тактильное досье») */}
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5 sm:pb-2.5 gap-2 relative z-10 shrink-0">
        <div className="flex-1 min-w-0">
          <div
            data-testid="controller-secret-role-card"
            style={{ '--neo-vf-color': isKiller ? '#e11d48' : '#2563eb' } as React.CSSProperties}
            className={`neo-dossier-folder ${
              isKiller ? 'neo-dossier-folder--threat' : 'neo-dossier-folder--law'
            } min-w-0 select-none`}
          >
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div
              aria-hidden="true"
              className={`${isKiller ? 'classified-stripes' : 'classified-stripes-law'} absolute inset-0 pointer-events-none transition-opacity duration-200 ${
                isPeekingCharacter ? 'opacity-0' : 'opacity-25'
              }`}
            />
            <div className="relative z-10 flex-1 min-w-0 flex flex-col">
              <div className="flex items-center gap-2 p-1.5 sm:p-2 min-w-0">
                {/* Портрет тайного персонажа в видоискателе */}
                <div
                  onPointerDown={() => setIsPeekingCharacter(true)}
                  onPointerUp={() => setIsPeekingCharacter(false)}
                  onPointerLeave={() => setIsPeekingCharacter(false)}
                  onPointerCancel={() => setIsPeekingCharacter(false)}
                  onContextMenu={(e) => e.preventDefault()}
                  className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-md bg-background-main/90 border border-white/15 shrink-0 flex items-center justify-center overflow-visible cursor-pointer"
                >
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
                  <div className="w-full h-full rounded-[5px] overflow-hidden flex items-center justify-center bg-zinc-950">
                    {isPeekingCharacter && myCharacter ? (
                      <img
                        src={getCharacterPortraitPath(myCharacter.id)}
                        alt={myCharacter.name}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <span className="text-zinc-400">
                        <Icons.Eye />
                      </span>
                    )}
                  </div>
                </div>

                {/* Роль и имя */}
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`font-display text-[11px] sm:text-xs font-bold uppercase px-1.5 py-0.5 rounded tracking-wider shrink-0 ${
                        isKiller
                          ? 'bg-rose-950/90 border border-rose-500/60 text-rose-100'
                          : 'bg-blue-950/90 border border-blue-500/60 text-blue-100'
                      }`}
                    >
                      {roleName}
                    </span>
                  </div>
                  <span className="text-xs sm:text-sm font-bold text-zinc-100 leading-tight whitespace-normal break-words select-none">
                    {isPeekingCharacter ? (myCharacter?.name || '••••••••') : '••••••••'}
                  </span>
                </div>

                {/* Тактический тумблер скрытия/показа роли */}
                <button
                  type="button"
                  data-testid="secret-role-toggle-btn"
                  aria-pressed={isPeekingCharacter}
                  aria-label={isPeekingCharacter ? 'Скрыть роль' : 'Показать роль'}
                  title={isPeekingCharacter ? 'Скрыть роль' : 'Показать роль'}
                  onClick={() => {
                    triggerHaptic('light');
                    setIsPeekingCharacter((prev) => !prev);
                  }}
                  className={`w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-lg border flex items-center justify-center transition cursor-pointer active:scale-95 ${
                    isPeekingCharacter
                      ? isKiller
                        ? 'bg-rose-950/85 border-rose-500/70 text-rose-200'
                        : 'bg-blue-950/85 border-blue-500/70 text-blue-200'
                      : 'bg-background-main/80 border-white/15 text-zinc-300 hover:border-white/30'
                  }`}
                >
                  <Icons.Eye />
                </button>
              </div>

              {/* Перфорация к условию победы */}
              <div className="neo-dossier-perforation px-2 py-1 flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-300 leading-none">
                <span className="whitespace-normal break-words">{winConditionLabel}</span>
                <span className={isPeekingCharacter ? (isKiller ? 'text-rose-300' : 'text-blue-300') : 'text-zinc-400'}>
                  {isPeekingCharacter ? 'РАСКРЫТО' : 'СЕКРЕТНО'}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Тумблер звука контроллера: Touch target ≥ 44×44px */}
          <button
            type="button"
            onClick={toggleLocalSfx}
            aria-label={isLocalSfxEnabled ? "Звук контроллера: Вкл" : "Звук контроллера: Выкл (Mute)"}
            title={isLocalSfxEnabled ? "Звук контроллера: Вкл" : "Звук контроллера: Выкл (Mute)"}
            className={`w-11 h-11 min-w-[44px] min-h-[44px] neo-btn flex items-center justify-center ${
              isLocalSfxEnabled
                ? 'neo-button-law text-blue-100'
                : 'neo-button-secondary text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {isLocalSfxEnabled ? <UiIcons.VolumeOn className="w-4 h-4" /> : <UiIcons.VolumeOff className="w-4 h-4" />}
          </button>

          {/* Кнопка ПРАВИЛА И РОЛИ (?) */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsRulesOpen(true);
            }}
            aria-label="Правила и роли"
            title="Правила и роли"
            className="w-11 h-11 min-w-[44px] min-h-[44px] neo-btn neo-button-secondary text-zinc-100 flex items-center justify-center font-display font-bold text-base"
          >
            ?
          </button>

          {/* Кнопка БЛОКНОТ */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsNotebookOpen(true);
            }}
            aria-label="Блокнот"
            className="h-11 min-w-11 min-h-[44px] justify-center px-2.5 sm:px-3 neo-btn neo-button-secondary text-xs font-sans font-bold uppercase tracking-wider text-zinc-100 flex items-center gap-1.5"
          >
            <Icons.Notebook />
            <span className="hidden xs:inline sm:inline">БЛОКНОТ</span>
          </button>

          {/* Кнопка [ ТВ ] для Хоста */}
          {isHost && (
            <button
              type="button"
              data-testid="host-tv-remote-btn"
              onClick={() => {
                triggerHaptic('medium');
                setIsTvRemoteOpen(true);
              }}
              title="ТВ Пульт Хоста"
              className="w-11 h-11 min-w-[44px] min-h-[44px] neo-btn neo-button-law text-blue-100 flex items-center justify-center"
            >
              <UiIcons.Tv className="w-4 h-4" />
            </button>
          )}

          {/* Кнопка Выйти */}
          {onExit && !isHost && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onExit();
              }}
              className="h-11 min-h-[44px] px-2 text-xs font-sans font-bold uppercase tracking-wider text-zinc-400 hover:text-zinc-200 transition cursor-pointer flex items-center rounded-lg hover:bg-zinc-900/40"
            >
              Выход
            </button>
          )}
        </div>
      </div>

      {/* Пространственная вырезка 3x3 игрового поля (Соседи + Личный штамп досье) */}
      <div className="controller-locator-slot relative z-10 flex flex-1 items-center justify-center">
        <div className="controller-locator-content">
        <div className="flex items-center justify-between gap-2 font-display text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1 sm:mb-2">
          <span className="whitespace-nowrap">СОСЕДИ 3×3</span>
          {selectedTargetId && selectedTargetId !== mySecretId ? (
            <button
              type="button"
              data-testid="selected-target-stamp-btn"
              onClick={(e) => handleCycleDossierStamp(selectedTargetId, e)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer active:scale-95 ${
                marks[selectedTargetId] === 'CLEARED'
                  ? 'bg-[#2563EB]/20 border-[#2563EB] text-blue-200 shadow-[0_0_10px_rgba(37,99,235,0.3)]'
                  : 'bg-background-surface border-white/15 text-zinc-300 hover:text-white'
              }`}
            >
              <Icons.Stamp className="w-3 h-3 shrink-0" />
              <span>
                {marks[selectedTargetId] === 'CLEARED' ? 'АЛИБИ ✓' : 'АЛИБИ'}
              </span>
            </button>
          ) : (
            <span className="whitespace-nowrap text-xs text-zinc-400 font-mono font-normal">ЦЕЛЕЙ: {neighbors.length}</span>
          )}
        </div>
        {patrolAnchorIds.length > 0 && (
          <div
            data-testid="patrol-sector-switcher"
            className="flex items-center gap-1 mb-1.5"
          >
            <button
              type="button"
              data-testid="locator-anchor-chief"
              onClick={() => {
                triggerHaptic('light');
                setActiveLocatorAnchorId(null);
              }}
              className={`flex-1 min-h-[32px] px-2 py-1 rounded-lg border text-xs font-display font-bold uppercase tracking-wider transition cursor-pointer ${
                !activeLocatorAnchorId
                  ? 'bg-blue-950/90 border-blue-400 text-blue-100 shadow-[0_0_10px_rgba(37,99,235,0.35)]'
                  : 'bg-background-surface/80 border-white/15 text-zinc-300 hover:border-white/30'
              }`}
            >
              ШЕФ
            </button>
            {patrolAnchorIds.map((officerId, idx) => {
              const isActiveAnchor = activeLocatorAnchorId === officerId;
              return (
                <button
                  key={officerId}
                  type="button"
                  data-testid={`locator-anchor-officer-${idx}`}
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveLocatorAnchorId(officerId);
                  }}
                  className={`flex-1 min-h-[32px] px-2 py-1 rounded-lg border text-xs font-display font-bold uppercase tracking-wider transition cursor-pointer ${
                    isActiveAnchor
                      ? 'bg-blue-950/90 border-blue-400 text-blue-100 shadow-[0_0_10px_rgba(37,99,235,0.35)]'
                      : 'bg-background-surface/80 border-white/15 text-zinc-300 hover:border-white/30'
                  }`}
                >
                  {`ПАТРУЛЬ ${idx + 1}`}
                </button>
              );
            })}
          </div>
        )}
        {locatorGrid.length === 0 ? (
          <div className="p-3 sm:p-4 rounded-neo-panel border border-dashed border-white/15 bg-background-surface/60 text-center">
            <span className="text-xs text-zinc-400 font-mono">[НЕТ ДОСТУПНЫХ ЦЕЛЕЙ]</span>
          </div>
        ) : (
            <div data-testid="controller-locator" className="controller-locator-grid grid w-full aspect-square grid-cols-3 grid-rows-3 gap-1 sm:gap-2">
              {locatorGrid.map((cell, idx) => {
                if (cell.isOutOfBounds) {
                  return (
                    <div
                      key={`bound_${idx}`}
                      className="aspect-square rounded-neo-panel border border-dashed border-white/10 bg-background-surface/35 flex flex-col items-center justify-center pointer-events-none select-none text-[11px] sm:text-xs font-mono text-zinc-500 tracking-wider leading-tight"
                    >
                      <span>КРАЙ</span>
                      <span>ПОЛЯ</span>
                    </div>
                  );
                }
                const char = cell.char;
                if (!char) return <div key={`empty_${idx}`} className="aspect-square rounded-neo-panel bg-background-surface/25 border border-white/5" />;
                const isSelected = selectedTargetId === char.id;
                const isCenter = cell.isCenter;
                const currentStamp = marks[char.id] || 'NEUTRAL';
                const stampAriaLabel =
                  currentStamp === 'CLEARED'
                    ? `Снять личное АЛИБИ: ${char.name}`
                    : `Поставить личное АЛИБИ: ${char.name}`;

                const isSelfCenter = isCenter && char.id === mySecretId;
                const centerToneThreat = isSelfCenter && isKiller;
                const viewfinderStyle = isCenter
                  ? ({ '--neo-vf-color': centerToneThreat ? '#e11d48' : '#2563eb' } as React.CSSProperties)
                  : undefined;

                return (
                  <div
                    key={char.id}
                    data-selected={isSelected ? true : undefined}
                    style={viewfinderStyle}
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedTargetId(char.id);
                    }}
                    className={`aspect-square rounded-neo-panel border p-0.5 transition-all duration-75 touch-manipulation relative overflow-visible ${
                      isSelected
                        ? `${targetBorderClass} z-10 cursor-pointer`
                        : isCenter
                          ? centerToneThreat
                            ? 'border-rose-500/45 bg-rose-950/20 shadow-[0_0_12px_rgba(225,29,72,0.22)] hover:border-rose-400/70 cursor-pointer active:scale-95'
                            : 'border-blue-500/45 bg-blue-950/20 shadow-[0_0_12px_rgba(37,99,235,0.22)] hover:border-blue-400/70 cursor-pointer active:scale-95'
                          : 'border-white/12 border-t-white/25 bg-background-surface/85 shadow-neo-card hover:border-zinc-400 cursor-pointer active:scale-95'
                    }`}
                  >
                    {isCenter && (
                      <div data-testid="locator-viewfinder-brackets" aria-hidden="true">
                        <span className="neo-vf-corner neo-vf-tl" />
                        <span className="neo-vf-corner neo-vf-tr" />
                        <span className="neo-vf-corner neo-vf-bl" />
                        <span className="neo-vf-corner neo-vf-br" />
                      </div>
                    )}
                    {isCenter && (
                      <span
                        data-testid="locator-self-sticker"
                        className="neo-agent-sticker absolute -top-1.5 left-1.5 z-30"
                      >
                        {isSelfCenter ? 'ВЫ' : 'ПАТРУЛЬ'}
                      </span>
                    )}
                    <div className="w-full h-full rounded-xl overflow-hidden bg-background-card relative">
                      <CharacterCard
                        mode={gameState?.mode || 'MANIAC_VS_OPERATIVE'}
                        character={char}
                        isSelected={isSelected}
                        isUniformedOfficer={Boolean(gameState.uniformedOfficers?.includes(char.id))}
                        isError={char.id === errorTargetId}
                        isPVP={true}
                        stampSize="large"
                        onClick={() => {
                          if (activeAIThinking) return;
                          if (!char.isAlive) {
                            playLocalSound('deny');
                            triggerHaptic('error');
                            flashErrorTarget(char.id);
                            return;
                          }
                          triggerHaptic('light');
                          setSelectedTargetId(char.id);
                        }}
                      />
                      {!isCenter && renderDossierStampOverlay(char)}
                      {!isCenter && (
                        <button
                          type="button"
                          data-testid={`dossier-stamp-btn-${char.id}`}
                          aria-label={stampAriaLabel}
                          title={stampAriaLabel}
                          onClick={(e) => handleCycleDossierStamp(char.id, e)}
                          className={`absolute z-20 top-0.5 right-0.5 w-6 h-6 sm:w-7 sm:h-7 rounded-md border flex items-center justify-center transition active:scale-90 cursor-pointer touch-manipulation ${
                            currentStamp === 'CLEARED'
                              ? 'bg-[#2563EB]/90 border-[#93C5FD] border-dashed text-white shadow-[0_2px_8px_rgba(37,99,235,0.55)]'
                              : 'bg-black/75 border-white/20 text-zinc-300 hover:text-white hover:border-white/40'
                          }`}
                        >
                          <Icons.Stamp className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        </button>
                      )}
                      {gameState.showLastShiftTrail && !isSelected && (
                        <ShiftTrailCell
                          shift={gameState.lastShift}
                          row={cell.nr}
                          col={cell.nc}
                          rows={gameState.board.length}
                          cols={gameState.board[0].length}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
        </div>
      </div>

      {/* Компактная панель маневра (Вариант Б) */}
      {renderCompactShiftPanel()}

      {/* Доступные действия (SSOT ActionButtonsBar) */}
      <div className="controller-actions relative z-10 flex min-h-[6rem] flex-col">
        <div className="mb-1 flex min-h-11 shrink-0 items-center justify-between gap-2">
          <span className="font-display text-xs font-bold uppercase tracking-wider text-zinc-400">ДОСТУПНЫЕ ДЕЙСТВИЯ</span>
          {handIds.length > 0 && (
            <Button
              variant="secondary"
              className="!h-11 px-3 text-xs touch-manipulation"
              onClick={() => {
                triggerHaptic('light');
                setIsHandSheetOpen(true);
              }}
            >
              {isMaskHand ? 'Маски' : 'Досье'} ({handIds.length})
            </Button>
          )}
        </div>
        {activeAIThinking && (
          <ThinkingBanner label="ХОД ПРОТИВНИКА" className="mb-2" />
        )}
        <div ref={actionsScrollRef} data-testid="controller-actions-scroll" className="min-h-0 space-y-2 overflow-y-auto overscroll-contain custom-scrollbar touch-pan-y">
          <AnimatePresence>
            {rejectMessage && (
              <motion.div
                key="controller-reject-banner"
                data-testid="controller-reject-banner"
                role="status"
                aria-live="polite"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="min-w-0"
              >
                <div className="neo-clearance-tag neo-clearance-tag--threat w-full">
                  <div className="neo-clearance-spine" aria-hidden="true" />
                  <div className="relative z-10 flex items-start gap-2.5 text-rose-100 px-3 py-2 flex-1 min-w-0">
                    <span className="shrink-0 text-rose-300 mt-0.5" aria-hidden="true">
                      <UiIcons.AlertCircle className="w-4 h-4" />
                    </span>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-display text-xs uppercase tracking-wider text-rose-300">
                        ДЕЙСТВИЕ ОТКЛОНЕНО
                      </span>
                      <span
                        data-testid="controller-reject-reason"
                        className="font-sans text-sm leading-snug whitespace-normal break-words"
                      >
                        {rejectMessage}
                      </span>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <ActionButtonsBar
            controllerLayout
            actions={controllerActions}
          />

        </div>
      </div>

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

      {/* Модальное окно подтверждения действия */}
      {pendingAction && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-neo-scrim/85 backdrop-blur-md font-sans">
          <div
            style={{ '--neo-vf-color': pendingAction.isRed ? '#e11d48' : '#2563eb' } as React.CSSProperties}
            className={`neo-modal-dossier ${
              pendingAction.isRed ? 'neo-modal-dossier--danger' : ''
            } w-full max-w-sm rounded-t-2xl rounded-b-none sm:rounded-2xl p-6 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col items-center text-center relative`}
          >
            <div className="neo-modal-spine" aria-hidden="true" />
            <div className={`relative z-10 w-14 h-14 rounded-xl border flex items-center justify-center mb-3 shadow-lg ${
              pendingAction.isRed
                ? 'border-rose-500/40 bg-rose-950/50 text-rose-300 shadow-[0_0_15px_rgba(225,29,72,0.3)]'
                : 'border-blue-500/40 bg-blue-950/50 text-blue-300 shadow-[0_0_15px_rgba(37,99,235,0.3)]'
            }`}>
              <Icons.Target />
            </div>

            <div className="relative z-10 font-display text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              ПОДТВЕРЖДЕНИЕ ДЕЙСТВИЯ
            </div>

            <h3 className={`relative z-10 font-display text-lg font-black uppercase tracking-wider mb-3 ${pendingAction.isRed ? 'text-rose-400' : 'text-blue-400'}`}>
              {pendingAction.label}
            </h3>

            {pendingAction.requiresTarget && pendingTargetCharacter && (
              <div
                className={`relative z-10 neo-dossier-folder ${
                  pendingAction.isRed ? 'neo-dossier-folder--threat' : 'neo-dossier-folder--law'
                } w-full text-left mb-4`}
              >
                <div className="neo-dossier-folder-spine" aria-hidden="true" />
                <div className="relative z-10 flex items-center gap-3 p-3 flex-1 min-w-0">
                  <div className="relative w-12 h-12 rounded-lg border border-white/20 bg-zinc-950 shrink-0 overflow-visible">
                    <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
                    <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
                    <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
                    <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
                    <div className="w-full h-full rounded-[6px] overflow-hidden relative">
                      <CharacterCard
                        mode={gameState?.mode || 'MANIAC_VS_OPERATIVE'}
                        character={pendingTargetCharacter}
                        isSelected={false}
                        isError={pendingTargetCharacter.id === errorTargetId}
                        isPVP={true}
                        onClick={() => {}}
                      />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-zinc-400">
                        ЦЕЛЬ #{pendingTargetCharacter.id.replace('c', '').padStart(2, '0')}
                      </span>
                      {marks[pendingTargetCharacter.id] === 'CLEARED' && (
                        <span className="neo-personal-alibi">
                          АЛИБИ
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-zinc-100 whitespace-normal break-words leading-tight mt-0.5">
                      {pendingTargetCharacter.name}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <p className="relative z-10 text-xs text-zinc-400 mb-4 leading-relaxed">
              {pendingAction.requiresTarget && pendingTargetCharacter
                ? `Применить действие к цели ${pendingTargetCharacter.name}?`
                : `Подтвердите применение действия ${pendingAction.label}?`}
            </p>

            <div className="relative z-10 neo-dossier-perforation pt-4 grid grid-cols-2 gap-3 w-full">
              <button
                onClick={() => {
                  triggerHaptic('light');
                  setPendingAction(null);
                }}
                className="min-h-[44px] py-3.5 neo-btn neo-button-secondary text-xs font-display font-bold uppercase tracking-wider text-zinc-200 touch-manipulation"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={isAwaitingTurnEnd || isSubmittingAction}
                onClick={handleConfirmAction}
                className={`relative overflow-hidden min-h-[44px] py-3.5 pl-4 pr-3 neo-btn text-xs font-display font-bold uppercase tracking-wider text-white touch-manipulation flex items-center justify-center gap-2 ${
                  pendingAction.isRed ? 'neo-button-danger' : 'neo-button-law'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 w-1.5 ${pendingAction.isRed ? 'bg-[#E11D48]' : 'bg-[#2563EB]'}`}
                />
                {isAwaitingTurnEnd || isSubmittingAction ? (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" aria-hidden="true" />
                    Отправка...
                  </>
                ) : (
                  'Подтвердить'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Личный блокнот расследования */}
      <DetectiveNotebookModal
        isOpen={isNotebookOpen}
        onClose={() => setIsNotebookOpen(false)}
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
          onClose={() => setIsRulesOpen(false)}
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
