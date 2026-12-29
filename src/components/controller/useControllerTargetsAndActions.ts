import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { BOARD_GRID_SIZE, spyGoal, TROPHIES_REQUIRED } from '../../constants/gameRules';
import {
  isActiveCharacter,
  getRoleName,
  isThiefHuntMode,
  isManiacMode,
} from '../../constants/gameMeta';
import { canCleanup, getAdjacentCharacters, isOppositeShift } from '../../utils/gameLogic';
import { getAvailableActionDescriptors, type ActionDescriptor } from '../../hooks/useGameActions';
import { SPY_COLORS, type Character, type GameState, type Role } from '../../types/game';
import { useTranslation } from '../../i18n/context';
import { ru } from '../../i18n/ru';
import { triggerHaptic } from '../../utils/haptics';
import { partyService } from '../../utils/partyPeer';
import { getServerRejectReasonText, isActionRejectReason } from '../../utils/serverEvents';
import {
  TV_SUSPENSE_CLIMAX_MS,
  collectArrestedIds,
  collectUnmaskedSpyIds,
  isReducedMotionPreferred,
  resolveAccusationSuspenseClimax,
  triggerClimaxVibration,
  type RecentAccusationAction,
  type SuspenseClimaxState,
} from '../../utils/tvDramaturgy';
import { getRoleTargetBorderClass } from '../character';
import type { ShiftWizardStep } from './ControllerShiftPanel';

// Время авто-скрытия инлайн-плашки причины отказа действия (мс).
const CONTROLLER_REJECT_NOTICE_MS = 4500;

export type LocatorCell =
  | {
      char: Character;
      nr: number;
      nc: number;
      isCenter: boolean;
      isOutOfBounds: false;
      dr?: number;
      dc?: number;
    }
  | {
      dr: number;
      dc: number;
      nr: number;
      nc: number;
      isOutOfBounds: boolean;
      isCenter: boolean;
      char: Character | null;
    };

interface UseControllerTargetsAndActionsParams {
  gameState: GameState;
  playerRole: Role;
  propMySpyIndex?: number;
  selectedTargetId: string | null;
  activeLocatorAnchorId: string | null;
  setActiveLocatorAnchorId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedAxis: 'ROW' | 'COL';
  selectedIndex: number;
  selectedDir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';
  propIsAIThinking?: boolean;
}

export function useControllerTargetsAndActions({
  gameState,
  playerRole,
  propMySpyIndex,
  selectedTargetId,
  activeLocatorAnchorId,
  setActiveLocatorAnchorId,
  selectedAxis,
  selectedIndex,
  selectedDir,
  propIsAIThinking,
}: UseControllerTargetsAndActionsParams) {
  const { t, lang } = useTranslation();
  const c = { ...ru.controller, ...t?.controller };
  const ce = { ...ru.controller.errors, ...t?.controller?.errors };
  const boardSize = gameState?.board?.length || BOARD_GRID_SIZE;
  const isSecretService = gameState.mode === 'SECRET_SERVICE';
  const isKiller = playerRole === 'KILLER';
  const unmaskedSpyIndices = isSecretService && Array.isArray(gameState.spies)
    ? gameState.spies
        .map((spy, idx) => (spy?.secretId ? idx : -1))
        .filter((idx) => idx !== -1)
    : [];
  const mySpyIndex =
    propMySpyIndex ??
    gameState.mySpyIndex ??
    (unmaskedSpyIndices.length === 1
      ? unmaskedSpyIndices[0]
      : (gameState.activeSpyIndex ?? 0));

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
    ? (mySpy?.name || c.defaultAgent)
    : getRoleName(gameState.mode, playerRole, lang);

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

  // Проверка Anti-Undo для маневра
  const isUndoMove = useMemo(() => {
    const dir = (selectedDir === 'LEFT' || selectedDir === 'UP') ? 'BACKWARD' : 'FORWARD';
    return isOppositeShift(gameState.lastShift, selectedAxis, selectedIndex, dir);
  }, [gameState.lastShift, selectedAxis, selectedIndex, selectedDir]);

  // Карточка персонажа текущего игрока
  const myCharacter = useMemo(() => {
    if (!mySecretId || !gameState.board || gameState.board.length === 0) return null;
    return gameState.board.flat().find((c) => c.id === mySecretId) || null;
  }, [gameState.board, mySecretId]);

  const winConditionLabel = useMemo(() => {
    if (isSecretService) {
      const trophies = mySpy?.trophies ?? 0;
      const target = gameState.spyTargetTrophies ?? spyGoal(gameState.spies?.length);
      return c.intelProgress
        .replace('{current}', String(trophies))
        .replace('{target}', String(target));
    }
    if (isThiefHuntMode(gameState.mode)) {
      return isKiller
        ? c.stolenProgress
            .replace('{current}', String(gameState.trophiesKiller ?? 0))
            .replace('{target}', String(TROPHIES_REQUIRED))
        : c.arrestThief;
    }
    if (gameState.mode === 'LINE_UP') {
      return c.identifyTarget;
    }
    return isKiller
      ? c.victimsProgress
          .replace('{current}', String(gameState.killCount ?? 0))
          .replace('{target}', '4')
      : c.arrestManiac;
  }, [
    isSecretService,
    mySpy?.trophies,
    gameState.spyTargetTrophies,
    gameState.spies?.length,
    gameState.mode,
    isKiller,
    gameState.trophiesKiller,
    gameState.killCount,
    c,
  ]);

  const targetBorderClass = getRoleTargetBorderClass(isKiller);

  const allowSelfTarget = (isThiefHuntMode(gameState.mode) && isKiller) || isSecretService;

  // Соседи персонажа (вырезка 3x3)
  const neighbors = useMemo(() => {
    if (!gameState.board || gameState.board.length === 0) return [];
    const all = gameState.board.flat();
    const map = new Map<string, Character>();

    if (mySecretId) {
      const adj = getAdjacentCharacters(gameState.board, mySecretId);
      adj.forEach((c) => map.set(c.id, c));
      if (allowSelfTarget) {
        const selfChar = all.find((c) => c.id === mySecretId);
        if (selfChar) map.set(selfChar.id, selfChar);
      }
    }

    if (gameState.mode === 'THIEF_HUNT' && !isKiller && gameState.uniformedOfficers) {
      gameState.uniformedOfficers.forEach((offId) => {
        const offChar = all.find((c) => c.id === offId);
        if (offChar) map.set(offChar.id, offChar);
        const offAdj = getAdjacentCharacters(gameState.board, offId);
        offAdj.forEach((c) => map.set(c.id, c));
      });
    }

    return Array.from(map.values()).filter(
      (c) => (allowSelfTarget || c.id !== mySecretId) && isActiveCharacter(c)
    );
  }, [gameState.board, gameState.mode, mySecretId, isKiller, gameState.uniformedOfficers, allowSelfTarget]);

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
  }, [activeLocatorAnchorId, patrolAnchorIds, setActiveLocatorAnchorId]);

  // Сетка 3x3 локатора вокруг активной опорной точки (игрока или выбранного патрульного)
  const isDuel = gameState.mode === 'LINE_UP';
  const locatorGrid = useMemo<LocatorCell[]>(() => {
    if (isDuel) {
      return gameState.board.flatMap((row, nr) => row.map((char, nc) => ({
        char, nr, nc, isCenter: char.id === mySecretId, isOutOfBounds: false,
      })));
    }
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
  }, [effectiveLocatorCenterId, gameState.board, isDuel, mySecretId]);

  const isMaskHand = isThiefHuntMode(gameState.mode) && isKiller;
  const handIds = isMaskHand
    ? gameState.killerHand ?? []
    : isManiacMode(gameState.mode) && !isKiller
      ? gameState.detectiveHand ?? []
      : [];

  const pendingTargetCharacter = useMemo(() => {
    const targetId = selectedTargetId;
    if (!targetId || !gameState.board) return null;
    return gameState.board.flat().find((c) => c.id === targetId) || null;
  }, [selectedTargetId, gameState.board]);

  const selectedNeighbor = neighbors.find(c => c.id === selectedTargetId);
  const isCleanupAvailable = canCleanup(gameState);
  const targetError = (id: string) => {
    if (id === "CLEANUP" && !isCleanupAvailable) return ce.noEliminated;
    if (id === "FAST_DISGUISE" && (!handIds.length || !(gameState.canCallPatrol ?? gameState.evidenceDeck.length))) return ce.noMasks;
    if (id === "KILL_CHARACTER" || id === "ROB_NEIGHBOR" || id === "CAPTURE_SPY" || id === "ACCUSE") {
      if (!selectedNeighbor) return ce.selectTarget;
      if (id === "CAPTURE_SPY" && selectedTargetId === mySecretId) return ce.selectNeighbor;
      if (id === "ROB_NEIGHBOR" && selectedNeighbor.isRobbed) return ce.alreadyRobbed;
    }
  };

  const canAccuseInDuel = Boolean(pendingTargetCharacter && selectedTargetId &&
    !gameState.accusedTargets?.[playerRole]?.includes(selectedTargetId) &&
    (gameState.accusedTargets?.[playerRole]?.length ?? 0) < (gameState.maxAccusations ?? 3));

  const nextPlayerInfo = useMemo(() => {
    if (isSecretService && gameState.spies && gameState.spies.length > 0) {
      const nextIndex = ((gameState.activeSpyIndex ?? 0) + 1) % gameState.spies.length;
      const nextSpy = gameState.spies[nextIndex];
      return {
        nextPlayerName: nextSpy?.name || c.defaultAgent,
        nextPlayerColor: SPY_COLORS[nextIndex % SPY_COLORS.length]?.text || 'text-rose-400',
        nextRole: undefined,
      };
    }

    const nextRole: Role = gameState.currentTurn === 'KILLER' ? 'DETECTIVE' : 'KILLER';
    const name = getRoleName(gameState.mode, nextRole, lang);
    const color = nextRole === 'KILLER' ? 'text-rose-500' : 'text-blue-400';

    return {
      nextPlayerName: name,
      nextPlayerColor: color,
      nextRole,
    };
  }, [gameState.mode, gameState.spies, gameState.activeSpyIndex, gameState.currentTurn, isSecretService, c.defaultAgent, lang]);

  const buildControllerActions = (onExecuteAction: (act: ActionDescriptor) => void) => [
    ...(gameState.mode === 'LINE_UP' ? [] : [{ id: 'SHIFT', label: c.maneuver, isRed: false, requiresTarget: false }]),
    ...getAvailableActionDescriptors(gameState, playerRole, t.gameplay),
  ].map((act) => {
    const isOfficerSelected = Boolean(selectedTargetId && gameState.uniformedOfficers?.includes(selectedTargetId));
    const duelAccusedList = gameState.accusedTargets?.[playerRole] ?? [];
    const duelMaxAccusations = gameState.maxAccusations ?? 3;
    const isAlreadyAccusedInDuel = Boolean(selectedTargetId && duelAccusedList.includes(selectedTargetId));
    const isDuelAttemptsExhausted = duelAccusedList.length >= duelMaxAccusations;

    const canCallPatrol = gameState.canCallPatrol ?? ((gameState.evidenceDeck?.length ?? 0) > 0);
    const canEscapeManiac = gameState.canEscapeManiac ?? ((gameState.evidenceDeck?.length ?? 0) >= 2);
    const error = targetError(act.id);
    const isDisabled =
      activeAIThinking || Boolean(error) ||
      (act.id === 'DUEL_ACCUSE' ? !canAccuseInDuel :
        act.id === "EXONERATE" ? handIds.length === 0 :
        act.id === "ESCAPE_MANIAC" ? !canEscapeManiac :
        act.requiresTarget && neighbors.length === 0) ||
      (act.id === 'ACCUSE' &&
        gameState.mode === 'THIEF_HUNT' &&
        isOfficerSelected) ||
      (act.id === 'SWEAR_IN_OFFICER' &&
        (!selectedTargetId ||
          !isOfficerSelected ||
          !canCallPatrol));

    const disabledReason = !isDisabled
      ? undefined
      : activeAIThinking
        ? ce.opponentTurn
        : error ?? (act.id === 'DUEL_ACCUSE'
          ? (!selectedTargetId || !pendingTargetCharacter
              ? ce.selectTarget
              : isAlreadyAccusedInDuel
                ? ce.alreadyChecked
                : isDuelAttemptsExhausted
                  ? ce.noAttemptsLeft
                  : ce.unavailable)
          : act.id === 'EXONERATE' && handIds.length === 0
            ? ce.noAlibiCards
            : act.id === 'ESCAPE_MANIAC' && !canEscapeManiac
              ? ce.notEnoughCards
              : act.id === 'ACCUSE' && gameState.mode === 'THIEF_HUNT' && isOfficerSelected
                ? ce.isOfficer
                : act.id === 'SWEAR_IN_OFFICER'
                  ? (!selectedTargetId
                      ? ce.selectOfficer
                      : !isOfficerSelected
                        ? ce.needOfficer
                        : ce.deckEmpty)
                  : act.requiresTarget && neighbors.length === 0
                    ? ce.noNearbyTargets
                    : undefined);

    return {
      id: act.id,
      label: act.label,
      compactPair:
        (gameState.mode === "MANIAC_VS_OPERATIVE" && (act.id === "CLEANUP" || act.id === "ESCAPE_MANIAC")) ||
        (gameState.mode === "SECRET_SERVICE" && (act.id === "INTERROGATE" || act.id === "CLEANUP")),
      disabled: isDisabled,
      disabledReason,
      onClick: () => onExecuteAction(act),
    };
  });

  return {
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
    pendingTargetCharacter,
    targetError,
    canAccuseInDuel,
    nextPlayerInfo,
    buildControllerActions,
  };
}

interface UseControllerNetworkAndSuspenseParams {
  gameState: GameState;
  propIsLocalDisconnected?: boolean;
  propReconnectAttempt?: number;
  propDisconnectedOpponent?: { graceTimeoutSec: number } | null;
  selectedTargetIdRef: React.MutableRefObject<string | null>;
  playLocalSound: (sound: any, volume?: number) => void;
  actionsScrollRef: React.RefObject<HTMLDivElement>;
  setErrorTargetId: React.Dispatch<React.SetStateAction<string | null>>;
  setIsAwaitingTurnEnd: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedTargetId: React.Dispatch<React.SetStateAction<string | null>>;
  setPendingAction: React.Dispatch<React.SetStateAction<ActionDescriptor | null>>;
  setShiftStep: React.Dispatch<React.SetStateAction<ShiftWizardStep>>;
  setIsTvPaused: React.Dispatch<React.SetStateAction<boolean>>;
  setIsTvMuted: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useControllerNetworkAndSuspense({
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
}: UseControllerNetworkAndSuspenseParams) {
  const { t } = useTranslation();
  // Пауза саспенса и лёгкий виброотклик при разоблачении/обвинении (синхронно с ТВ)
  const [suspenseClimax, setSuspenseClimax] = useState<SuspenseClimaxState | null>(null);
  const suspenseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevWinnerRef = useRef<GameState['winner']>(gameState?.winner ?? null);
  const prevArrestedIdsRef = useRef<Set<string>>(collectArrestedIds(gameState));
  const prevUnmaskedSpyIdsRef = useRef<Set<string>>(collectUnmaskedSpyIds(gameState));
  const prevDuelAccusationsCountRef = useRef<number>(gameState?.duelAccusations?.length ?? 0);
  const lastAccusationActionRef = useRef<RecentAccusationAction | null>(null);

  const incomingClimax =
    !prevWinnerRef.current && gameState?.winner && !suspenseClimax && !isReducedMotionPreferred()
      ? resolveAccusationSuspenseClimax({
          gameState,
          prevArrestedIds: prevArrestedIdsRef.current,
          prevUnmaskedSpyIds: prevUnmaskedSpyIdsRef.current,
          prevDuelAccusationsCount: prevDuelAccusationsCountRef.current,
          recentAction: lastAccusationActionRef.current,
        }, t.gameplay)
      : null;
  const activeSuspenseClimax = suspenseClimax ?? incomingClimax;

  useEffect(() => {
    if (!prevWinnerRef.current && gameState?.winner) {
      if (isReducedMotionPreferred()) {
        if (suspenseTimerRef.current !== null) {
          clearTimeout(suspenseTimerRef.current);
          suspenseTimerRef.current = null;
        }
        setSuspenseClimax(null);
      } else {
        const climax = resolveAccusationSuspenseClimax({
          gameState,
          prevArrestedIds: prevArrestedIdsRef.current,
          prevUnmaskedSpyIds: prevUnmaskedSpyIdsRef.current,
          prevDuelAccusationsCount: prevDuelAccusationsCountRef.current,
          recentAction: lastAccusationActionRef.current,
        }, t.gameplay);
        if (climax) {
          if (suspenseTimerRef.current !== null) {
            clearTimeout(suspenseTimerRef.current);
          }
          setSuspenseClimax(climax);
          triggerClimaxVibration();
          playLocalSound('radar');
          suspenseTimerRef.current = setTimeout(() => {
            suspenseTimerRef.current = null;
            setSuspenseClimax(null);
          }, TV_SUSPENSE_CLIMAX_MS);
        }
      }
    } else if (prevWinnerRef.current && !gameState?.winner) {
      if (suspenseTimerRef.current !== null) {
        clearTimeout(suspenseTimerRef.current);
        suspenseTimerRef.current = null;
      }
      setSuspenseClimax(null);
      lastAccusationActionRef.current = null;
    }
    prevWinnerRef.current = gameState?.winner ?? null;
    prevArrestedIdsRef.current = collectArrestedIds(gameState);
    prevUnmaskedSpyIdsRef.current = collectUnmaskedSpyIds(gameState);
    prevDuelAccusationsCountRef.current = gameState?.duelAccusations?.length ?? 0;
  }, [gameState, t.gameplay]);

  // Понятная причина отказа сервера (инлайн-плашка, без блокирующих модалок)
  const [rejectMessage, setRejectMessage] = useState<string | null>(null);

  useEffect(() => {
    if (rejectMessage && actionsScrollRef.current) actionsScrollRef.current.scrollTop = 0;
  }, [rejectMessage, actionsScrollRef]);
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
      setInternalLocalDisconnected(!st.isConnected);
      setInternalReconnectAttempt(st.attempt);
    };
    const handleDisc = (info: { graceTimeoutSec: number }) => {
      setInternalDisconnectedOpponent(info);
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
      if (
        actionType === 'ACCUSE' ||
        actionType === 'ARREST' ||
        actionType === 'DUEL_ACCUSE' ||
        actionType === 'ACCUSE_CHARACTER' ||
        actionType === 'CAPTURE_SPY'
      ) {
        lastAccusationActionRef.current = {
          type: actionType,
          targetId: action.payload?.targetId || action.payload?.targetCardId,
          isMiss: Boolean(action.payload?.isMiss),
          at: Date.now(),
        };
      }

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
          setRejectMessage(getServerRejectReasonText(reason, t.gameplay));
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
  }, [t.gameplay]);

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
      if (suspenseTimerRef.current !== null) {
        clearTimeout(suspenseTimerRef.current);
        suspenseTimerRef.current = null;
      }
    };
  }, []);

  return {
    activeSuspenseClimax,
    rejectMessage,
    flashErrorTarget,
    activeLocalDisconnected,
    activeReconnectAttempt,
    activeDisconnectedOpponent,
  };
}
