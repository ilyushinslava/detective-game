import { useTranslation } from "../i18n/context";
import React, { memo, useCallback, useEffect, useRef } from "react";
import type { Character, GameState } from "../types/game";
import { GameBoard } from "./GameBoard";
import { RoleCards } from "./RoleCards";
import { GameSheets } from "./GameSheets";
import { BlindfoldCurtain } from "./ui/BlindfoldCurtain";
import { NetworkStatusBanner } from "./ui/NetworkStatusBanner";
import { OnboardingTooltip } from "./ui/OnboardingTooltip";
import { SuspenseOverlay } from "./ui/SuspenseOverlay";
import { useSuspenseClimax } from "../hooks/useSuspenseClimax";
import { isReducedMotionPreferred } from "../utils/tvDramaturgy";
import { getOnboardingTipCopy, useOnboardingTip } from "../utils/onboardingTips";
import { soundManager } from "../utils/audio";
import { triggerHaptic } from "../utils/haptics";
import {
  GameTopHeader,
  GameStatusBar,
  GameActionDock,
  GameActionButtons,
  GameProtocolCard,
  type TargetAction,
} from "./game";

export interface GameScreenProps {
  gameState: GameState;
  isHumanTurn: boolean;
  currentRoleName: string;
  actionPanelRoleName: string;
  pillClasses: string;
  dotClasses: string;
  secondsElapsed?: number;
  formatTimer: (totalSeconds: number) => string;
  selectedId: string | null;
  setSelectedId: React.Dispatch<React.SetStateAction<string | null>>;
  killerAdjacentIds: string[];
  detectiveAdjacentIds: string[];
  activeAgentAdjacentIds: string[];
  showKillerRole: boolean;
  setShowKillerRole: (val: boolean) => void;
  showDetectiveRole: boolean;
  setShowDetectiveRole: (val: boolean) => void;
  showSpyP1Role: boolean;
  setShowSpyP1Role: (val: boolean) => void;
  showSpyP2Role: boolean;
  setShowSpyP2Role: (val: boolean) => void;
  role1Name: string;
  role2Name: string;
  killerNameText: string;
  detectiveNameText: string;
  canPeekKiller: boolean;
  canPeekDetective: boolean;
  isPVP: boolean;
  myRoleColor: "red" | "blue";
  myCharacterId: string | null;
  effectiveRadarTargetId: string | null;
  effectiveRadarCellIds: string[];
  effectiveRadarColorClass: string | null;
  errorCardId: string | null;
  setErrorCardId?: (id: string | null) => void;
  targetActions: TargetAction[];
  cleanupAction?: {
    disabled?: boolean;
    onClick: () => void;
  } | null;
  isCleanupAvailable: boolean;
  isDetectiveView: boolean;
  isDetectiveTurn: boolean;
  isKillerTurn: boolean;
  isHandSheetOpen: boolean;
  setIsHandSheetOpen: (val: boolean) => void;
  isEvidenceSheetOpen?: boolean;
  setIsEvidenceSheetOpen?: (val: boolean) => void;
  isDeckSheetOpen?: boolean;
  setIsDeckSheetOpen?: (val: boolean) => void;
  isVictimsSheetOpen?: boolean;
  setIsVictimsSheetOpen?: (val: boolean) => void;
  isHelpOpen?: boolean;
  setIsHelpOpen?: (val: boolean) => void;
  isLogOpen: boolean;
  setIsLogOpen: (val: boolean) => void;
  unreadLogCount: number;
  setUnreadLogCount: (val: number) => void;
  isNotebookOpen?: boolean;
  setIsNotebookOpen?: (val: boolean) => void;
  logContainerRef: React.RefObject<HTMLDivElement>;
  allChars?: Character[];
  characterImages?: Record<string, { default: string }>;
  handleReset: () => void;
  handleShift: (
    type: "ROW" | "COL",
    index: number,
    direction: "FORWARD" | "BACKWARD"
  ) => void;
  handleExonerateFromHand?: (id: string) => void;
  handleFastDisguise?: (id: string) => void;
  killerChar?: Character;
  detectiveChar?: Character;
  spyP1Char?: Character;
  spyP2Char?: Character;
  isCurtainActive?: boolean;
  nextPlayerName?: string;
  onConfirmTurnReady?: () => void;
  isOpponentConnected?: boolean;
  opponentDisconnectedNotice?: boolean | string | null;
  isLocalOffline?: boolean;
  isLocalReconnecting?: boolean;
  localReconnectExhausted?: boolean;
  onReconnect?: () => void;
  isInspectorPending?: boolean;
  isMenuOpen?: boolean;
  setIsMenuOpen: (val: boolean) => void;
  onOpenRules?: () => void;
}

export const GameScreen: React.FC<GameScreenProps> = memo(({
  gameState,
  isHumanTurn,
  currentRoleName,
  actionPanelRoleName: _actionPanelRoleName,
  pillClasses,
  dotClasses,
  secondsElapsed,
  formatTimer,
  selectedId,
  setSelectedId,
  killerAdjacentIds,
  detectiveAdjacentIds,
  activeAgentAdjacentIds,
  showKillerRole,
  setShowKillerRole,
  showDetectiveRole,
  setShowDetectiveRole,
  showSpyP1Role,
  setShowSpyP1Role,
  showSpyP2Role,
  setShowSpyP2Role,
  role1Name,
  role2Name,
  killerNameText,
  detectiveNameText,
  canPeekKiller,
  canPeekDetective,
  isPVP,
  myRoleColor,
  myCharacterId,
  effectiveRadarTargetId,
  effectiveRadarCellIds,
  effectiveRadarColorClass,
  errorCardId,
  setErrorCardId,
  targetActions,
  cleanupAction,
  isCleanupAvailable,
  isDetectiveView,
  isDetectiveTurn,
  isKillerTurn,
  isHandSheetOpen,
  setIsHandSheetOpen,
  isEvidenceSheetOpen,
  setIsEvidenceSheetOpen,
  isDeckSheetOpen,
  setIsDeckSheetOpen,
  isVictimsSheetOpen,
  setIsVictimsSheetOpen,
  isHelpOpen,
  setIsHelpOpen,
  isLogOpen,
  setIsLogOpen,
  unreadLogCount,
  setUnreadLogCount,
  isNotebookOpen,
  setIsNotebookOpen,
  logContainerRef,
  allChars: externalAllChars,
  characterImages,
  handleReset,
  handleShift,
  handleExonerateFromHand,
  handleFastDisguise,
  killerChar,
  detectiveChar,
  spyP1Char,
  spyP2Char,
  isCurtainActive,
  nextPlayerName,
  isOpponentConnected,
  opponentDisconnectedNotice,
  isLocalOffline,
  isLocalReconnecting,
  localReconnectExhausted,
  onReconnect,
  isInspectorPending: _isInspectorPending,
  onConfirmTurnReady,
  isMenuOpen,
  setIsMenuOpen,
  onOpenRules,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  const { suspenseClimax } = useSuspenseClimax({
    gameState,
    isPaused: Boolean(isMenuOpen),
  });
  const prevTurnRef = useRef(isHumanTurn);
  const prevPhaseRef = useRef(gameState.phase);
  useEffect(() => {
    const turnGained = !prevTurnRef.current && isHumanTurn;
    const phaseChangedToMyTurn = prevPhaseRef.current !== gameState.phase && isHumanTurn;
    if ((turnGained || phaseChangedToMyTurn) && gameState.winner === null) {
      triggerHaptic("turn");
      soundManager.play("confirm", 0.7);
    }
    prevTurnRef.current = isHumanTurn;
    prevPhaseRef.current = gameState.phase;
  }, [isHumanTurn, gameState.phase, gameState.winner]);
  const allChars = React.useMemo(
    () => externalAllChars || gameState.board.flat(),
    [externalAllChars, gameState.board]
  );
  const selectedCharacter = React.useMemo(
    () => allChars.find((c) => c.id === selectedId) || null,
    [allChars, selectedId]
  );

  // MEM-RES-03: id таймера подсветки ошибки для очистки при размонтировании
  // и при повторном неверном выборе.
  const errorCardTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (errorCardTimeoutRef.current) {
        clearTimeout(errorCardTimeoutRef.current);
        errorCardTimeoutRef.current = null;
      }
    };
  }, []);

  const isInspectorChoosing =
    Boolean(gameState.inspectorChoices && gameState.inspectorChoices.length > 0) &&
    isDetectiveTurn &&
    gameState.opponent === "AI";

  const [handPreviewId, setHandPreviewId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isHandSheetOpen || gameState.winner) {
      setHandPreviewId(null);
    }
  }, [isHandSheetOpen, gameState.winner, gameState.currentTurn]);

  const handleCardClick = useCallback((id: string) => {
    if (handPreviewId) {
      const isMaskMode = gameState.mode === "THIEF_HUNT";
      const activeHandIds = isMaskMode ? (gameState.killerHand ?? []) : (gameState.detectiveHand ?? []);
      if (id === handPreviewId) {
        soundManager.play("confirm");
        (isMaskMode ? handleFastDisguise : handleExonerateFromHand)?.(id);
        setHandPreviewId(null);
        setIsHandSheetOpen(false);
        return;
      }
      if (activeHandIds.includes(id)) {
        soundManager.play("click");
        setHandPreviewId(id);
        return;
      }
      return;
    }
    if (isInspectorChoosing) {
      soundManager.play("error");
      if (setErrorCardId) {
        if (errorCardTimeoutRef.current) {
          clearTimeout(errorCardTimeoutRef.current);
          errorCardTimeoutRef.current = null;
        }
        setErrorCardId(id);
        errorCardTimeoutRef.current = setTimeout(() => {
          setErrorCardId(null);
          errorCardTimeoutRef.current = null;
        }, 500);
      }
      return;
    }
    soundManager.play("click");
    setSelectedId((prev) => (prev === id ? null : id));
  }, [
    handPreviewId,
    gameState.mode,
    gameState.killerHand,
    gameState.detectiveHand,
    handleFastDisguise,
    handleExonerateFromHand,
    setIsHandSheetOpen,
    isInspectorChoosing,
    setErrorCardId,
    setSelectedId,
  ]);

  const hasPendingDisguiseReveal = Boolean(
    !gameState.winner &&
      gameState.disguisedNotification &&
      (gameState.opponent === "PVP" ||
        gameState.playerRole === (gameState.disguisedNotification.targetRole ?? "KILLER"))
  );
  const mySpyIdForReveal =
    gameState.opponent === "ONLINE"
      ? gameState.spies?.[gameState.mySpyIndex ?? gameState.spies.findIndex((s) => s.secretId)]?.id
      : undefined;
  const hasPendingSpyReveal = Boolean(
    !gameState.winner &&
      gameState.justCaughtSpyId &&
      gameState.spies?.find((s) => s.id === gameState.justCaughtSpyId)?.isAI === false &&
      (gameState.opponent !== "ONLINE" || gameState.justCaughtSpyId === mySpyIdForReveal)
  );
  const isCurtainVisible =
    Boolean(isCurtainActive ?? gameState.isPrivacyScreenActive) &&
    !suspenseClimax &&
    !hasPendingDisguiseReveal &&
    !hasPendingSpyReveal;

  const isRoleHiddenBehindHold =
    !isCurtainVisible &&
    gameState.winner === null &&
    ((canPeekKiller && !showKillerRole && !showSpyP1Role && killerNameText === "••••••••") ||
      (canPeekDetective && !showDetectiveRole && !showSpyP2Role && detectiveNameText === "••••••••"));

  const roleHoldTip = useOnboardingTip("role_hold_peek", isRoleHiddenBehindHold);

  const handleRolePeekStart = useCallback(() => {
    if (roleHoldTip.isVisible) {
      roleHoldTip.dismiss();
    }
  }, [roleHoldTip]);

  // Горячая клавиша Escape открывает меню паузы во время активного матча
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (
        isHandSheetOpen ||
        isLogOpen ||
        isNotebookOpen ||
        isHelpOpen ||
        isMenuOpen ||
        isEvidenceSheetOpen ||
        isDeckSheetOpen ||
        isVictimsSheetOpen ||
        isCurtainVisible ||
        gameState.winner !== null ||
        document.querySelector('[role="dialog"][aria-modal="true"]')
      ) {
        return;
      }
      e.preventDefault();
      soundManager.play("tapMenu");
      setIsMenuOpen(true);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isHandSheetOpen,
    isLogOpen,
    isNotebookOpen,
    isHelpOpen,
    isMenuOpen,
    isEvidenceSheetOpen,
    isDeckSheetOpen,
    isVictimsSheetOpen,
    isCurtainVisible,
    gameState.winner,
    setIsMenuOpen,
  ]);

  return (
    <div className="mobile-match relative w-full h-full min-h-[100dvh] flex flex-col justify-between overflow-hidden bg-background-main text-zinc-100 select-none">
      {/* Шапка экрана */}
      <GameTopHeader
        gameState={gameState}
        isHumanTurn={isHumanTurn}
        currentRoleName={currentRoleName}
        pillClasses={pillClasses}
        dotClasses={dotClasses}
        secondsElapsed={secondsElapsed}
        formatTimer={formatTimer}
        unreadLogCount={unreadLogCount}
        setIsLogOpen={setIsLogOpen}
        setUnreadLogCount={setUnreadLogCount}
        setIsNotebookOpen={setIsNotebookOpen}
        onOpenRules={onOpenRules}
        setIsMenuOpen={setIsMenuOpen}
        onReset={handleReset}
        isOpponentConnected={isOpponentConnected}
      />

      {/* Ожидание переподключения: разделяем обрыв вашей сети и отключение соперника */}
      <NetworkStatusBanner
        isLocalOffline={isLocalOffline}
        isLocalReconnecting={isLocalReconnecting}
        localReconnectExhausted={localReconnectExhausted}
        isOpponentConnected={isOpponentConnected}
        opponentDisconnectedNotice={opponentDisconnectedNotice}
        onReconnect={onReconnect}
      />

      {/* Статус-бар режима и оперативные показания */}
      <GameStatusBar
        gameState={gameState}
        allChars={allChars}
      />

      {/* Игровое поле и панели */}
      <div className="match-body flex-1 min-h-0 min-w-0 w-full flex flex-col landscape:flex-row items-center justify-between gap-0.5 sm:gap-2 lg:gap-4 px-0 sm:px-1.5 landscape:px-3 md:landscape:px-5 py-0 sm:py-0.5 landscape:py-1 overflow-hidden">
        {/* Левая / центральная зона: Игровое поле на всю доступную высоту */}
        <main className="flex-1 min-h-0 min-w-0 w-full h-full flex flex-col items-center justify-center relative antialiased p-0 overflow-hidden">
          <div className={gameState.mode === "LINE_UP" ? "w-full h-auto max-w-full max-h-full aspect-square landscape:w-auto landscape:h-full flex items-center justify-center relative antialiased" : "match-board-slot flex h-full w-full items-center justify-center"}>
            <GameBoard
              mode={gameState.mode}
              sharedShiftGrid
              board={gameState.board}
              selectedCharacterId={selectedId}
              onCardClick={handleCardClick}
              onShift={handleShift}
              lastShift={gameState.lastShift}
              showLastShiftTrail={gameState.showLastShiftTrail}
              killerAdjacentIds={killerAdjacentIds}
              detectiveAdjacentIds={detectiveAdjacentIds}
              activeAgentAdjacentIds={activeAgentAdjacentIds}
              showKillerHints={
                !isCurtainVisible && (
                  gameState.mode === "SECRET_SERVICE"
                    ? (showSpyP1Role || showKillerRole)
                    : showKillerRole
                )
              }
              showDetectiveHints={
                !isCurtainVisible && (
                  gameState.mode === "SECRET_SERVICE"
                    ? (showSpyP2Role || showDetectiveRole)
                    : showDetectiveRole
                )
              }
              killerSecretId={
                gameState.mode === "SECRET_SERVICE"
                  ? (gameState.spies?.[0]?.secretId ?? gameState.killerSecretId)
                  : gameState.killerSecretId
              }
              detectiveSecretId={
                gameState.mode === "SECRET_SERVICE"
                  ? (gameState.spies?.[1]?.secretId ?? gameState.detectiveSecretId)
                  : gameState.detectiveSecretId
              }
              lastRobbedId={gameState.lastRobbedId}
              uniformedOfficerIds={gameState.uniformedOfficers}
              targetVictimId={
                gameState.mode === "MANIAC_VS_OPERATIVE"
                  ? gameState.victimList?.[0]
                  : null
              }
              currentRole={gameState.currentTurn}
              isHumanTurn={isHumanTurn}
              evidenceDeck={gameState.evidenceDeck}
              highlightedSpyId={
                !isCurtainVisible && gameState.mode === "SECRET_SERVICE" && myCharacterId
                  ? myCharacterId
                  : undefined
              }
              radarTargetId={effectiveRadarTargetId}
              radarCellIds={effectiveRadarCellIds}
              radarPingIds={effectiveRadarCellIds}
              radarColorClass={effectiveRadarColorClass}
              isPVP={isPVP}
              myRoleColor={myRoleColor}
              myCharacterId={myCharacterId}
              errorCardId={errorCardId}
              handPreviewId={handPreviewId}
              isModalOpen={(isHandSheetOpen && !handPreviewId) || isLogOpen || isNotebookOpen || !isHumanTurn}
            />
          </div>
        </main>

        {/* Правая колонка на ПК (десктоп / landscape): единый сайдбар на всю высоту */}
        <aside className="match-sidebar hidden landscape:flex w-64 lg:w-72 h-full shrink-0 flex-col gap-2 py-0.5 overflow-hidden z-20">
          {/* 1. Объединённый модуль роли и действий */}
          <div
            className={`shrink-0 w-full neo-card rounded-neo-panel p-1.5 flex flex-col gap-1.5 border ${
              !isHumanTurn && !gameState.winner
                ? "border-border-subtle"
                : isDetectiveView
                  ? "border-blue-500/45"
                  : "border-rose-500/45"
            }`}
          >
            <RoleCards
              embedded
              gameState={gameState}
              killerChar={killerChar}
              detectiveChar={detectiveChar}
              spyP1Char={spyP1Char}
              spyP2Char={spyP2Char}
              role1Name={role1Name}
              role2Name={role2Name}
              killerNameText={killerNameText}
              detectiveNameText={detectiveNameText}
              showKillerRole={!isCurtainVisible && showKillerRole}
              setShowKillerRole={setShowKillerRole}
              showDetectiveRole={!isCurtainVisible && showDetectiveRole}
              setShowDetectiveRole={setShowDetectiveRole}
              showSpyP1Role={!isCurtainVisible && showSpyP1Role}
              setShowSpyP1Role={setShowSpyP1Role}
              showSpyP2Role={!isCurtainVisible && showSpyP2Role}
              setShowSpyP2Role={setShowSpyP2Role}
              canPeekKiller={!isCurtainVisible && canPeekKiller}
              canPeekDetective={!isCurtainVisible && canPeekDetective}
              isPVP={isPVP}
              isHumanTurn={isHumanTurn}
              isKillerTurn={isKillerTurn}
              isDetectiveTurn={isDetectiveTurn}
            />
            <div className="w-full pt-1.5 border-t border-white/[0.08]">
              <GameActionButtons
                gameState={gameState}
                targetActions={targetActions}
                cleanupAction={cleanupAction}
                isCleanupAvailable={isCleanupAvailable}
                isDetectiveView={isDetectiveView}
                isHumanTurn={isHumanTurn}
                selectedCharacter={selectedCharacter}
                setIsHandSheetOpen={setIsHandSheetOpen}
                layout="grid"
              />
            </div>
          </div>

          {/* 2. Снизу: Протокол событий на всю оставшуюся высоту */}
          <div className="match-sidebar-protocol flex-1 min-h-0 w-full flex flex-col">
            <GameProtocolCard
              log={gameState.log}
              logContainerRef={logContainerRef}
            />
          </div>
        </aside>
      </div>

      {/* Единая нижняя консоль (подсмотр роли + действия) в портретной ориентации */}
      <GameActionDock
        gameState={gameState}
        targetActions={targetActions}
        cleanupAction={cleanupAction}
        isCleanupAvailable={isCleanupAvailable}
        isDetectiveView={isDetectiveView}
        isHumanTurn={isHumanTurn}
        selectedCharacter={selectedCharacter}
        setIsHandSheetOpen={setIsHandSheetOpen}
        logContainerRef={logContainerRef}
        roleSection={
          <>
            {roleHoldTip.isVisible && (
              <OnboardingTooltip
                message={getOnboardingTipCopy("role_hold_peek", lang)}
                onDismiss={roleHoldTip.dismiss}
                placement="top"
                tone={myRoleColor === "red" ? "threat" : "law"}
                testId="onboarding-tip-role-hold"
              />
            )}
            <RoleCards
              embedded
              gameState={gameState}
              killerChar={killerChar}
              detectiveChar={detectiveChar}
              spyP1Char={spyP1Char}
              spyP2Char={spyP2Char}
              role1Name={role1Name}
              role2Name={role2Name}
              killerNameText={killerNameText}
              detectiveNameText={detectiveNameText}
              showKillerRole={!isCurtainVisible && showKillerRole}
              setShowKillerRole={setShowKillerRole}
              showDetectiveRole={!isCurtainVisible && showDetectiveRole}
              setShowDetectiveRole={setShowDetectiveRole}
              showSpyP1Role={!isCurtainVisible && showSpyP1Role}
              setShowSpyP1Role={setShowSpyP1Role}
              showSpyP2Role={!isCurtainVisible && showSpyP2Role}
              setShowSpyP2Role={setShowSpyP2Role}
              canPeekKiller={!isCurtainVisible && canPeekKiller}
              canPeekDetective={!isCurtainVisible && canPeekDetective}
              onPeekKillerStart={handleRolePeekStart}
              onPeekDetectiveStart={handleRolePeekStart}
              isPVP={isPVP}
              isHumanTurn={isHumanTurn}
              isKillerTurn={isKillerTurn}
              isDetectiveTurn={isDetectiveTurn}
            />
          </>
        }
      />

      {/* Модальные шторки и досье */}
      <GameSheets
        gameState={gameState}
        allChars={allChars}
        characterImages={characterImages}
        isHumanTurn={isHumanTurn}
        isDetectiveTurn={isDetectiveTurn}
        isKillerTurn={isKillerTurn}
        isHandSheetOpen={isHandSheetOpen}
        setIsHandSheetOpen={setIsHandSheetOpen}
        previewId={handPreviewId}
        onPreviewChange={setHandPreviewId}
        isLogOpen={isLogOpen}
        setIsLogOpen={setIsLogOpen}
        logContainerRef={logContainerRef}
        handleExonerateFromHand={handleExonerateFromHand}
        handleFastDisguise={handleFastDisguise}
      />

      {/* Кинематографичный оверлей-нагнетание при аресте / разоблачении / алиби */}
      <SuspenseOverlay
        climax={suspenseClimax}
        reducedMotion={isReducedMotionPreferred()}
      />

      {/* Шторка приватности для Pass & Play */}
      <BlindfoldCurtain
        isOpen={isCurtainVisible}
        isActive={isCurtainVisible}
        nextPlayerName={nextPlayerName || currentRoleName}
        gameState={gameState}
        onDismiss={onConfirmTurnReady}
        onConfirmTakeDevice={onConfirmTurnReady}
      />
    </div>
  );
});

GameScreen.displayName = "GameScreen";
