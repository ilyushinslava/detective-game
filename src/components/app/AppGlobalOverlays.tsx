import { useTranslation } from "../../i18n/context";
import React, { lazy, Suspense } from "react";
import { GAME_CONFIG } from "../../config/gameConfig";
import { characterImages } from "../../constants/characterImages";
import { DEFAULT_BET } from "../../constants/gameRules";
import type { TvPartyState } from "../../hooks/useTvPartySession";
import type { Character, GameModeType, GameState, Role } from "../../types/game";
import type { GameAction } from "../../types/multiplayer";
import { soundManager } from "../../utils/audio";
import { musicManager } from "../../utils/musicManager";
import { triggerHaptic } from "../../utils/haptics";
import { partyService } from "../../utils/partyPeer";
import { safeLocalStorage, safeSessionStorage } from "../../utils/storage";
import type { useRulesModal } from "../../hooks/useRulesModal";
import type { TvDisconnectedPlayer } from "../../utils/tvDisconnectState";
import { MatchStatusBanner } from "../MatchStatusBanner";
import { PwaUpdateToast } from "../pwa/PwaUpdateToast";
import { ServerMessageModal } from "../ServerMessageModal";
import { AchievementToast } from "../ui/AchievementToast";

const GameModalsContainer = lazy(() => import("../GameModalsContainer").then((m) => ({ default: m.GameModalsContainer })));
const TvScreensaver = lazy(() => import("../tv/TvScreensaver").then((m) => ({ default: m.TvScreensaver })));
const TvNetworkDisconnectModal = lazy(() => import("../tv/TvNetworkDisconnectModal").then((m) => ({ default: m.TvNetworkDisconnectModal })));

interface AppGlobalOverlaysProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  allChars: Character[];
  selectedId: string | null;
  setSelectedId: React.Dispatch<React.SetStateAction<string | null>>;
  isQuestionCatalogOpen: boolean;
  setIsQuestionCatalogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleSelectDuelQuestion: (questionId: string) => void;
  isCandidatesSheetOpen: boolean;
  setIsCandidatesSheetOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isAccuseModalOpen: boolean;
  setIsAccuseModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleConfirmDuelAccusation: () => void;
  isNotebookOpen: boolean;
  setIsNotebookOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toastMessage: string | null;
  setToastMessage: React.Dispatch<React.SetStateAction<string | null>>;
  rematchTimer: number;
  acceptRestart: () => void;
  rejectRestart: () => void;
  dispatchAction: (action: GameAction) => void;
  isOpponentPermanentlyLeft: boolean;
  handleExitToMenu: () => void;
  isPauseOpen: boolean;
  setIsPauseOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openRules: (mode?: GameModeType) => void;
  isRulesOpen: boolean;
  activeRulesTab: ReturnType<typeof useRulesModal>["activeRulesTab"];
  closeRules: () => void;
  isSfxEnabled: boolean;
  setIsSfxEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  isMusicEnabled?: boolean;
  setIsMusicEnabled?: React.Dispatch<React.SetStateAction<boolean>>;
  isAmbientEnabled: boolean;
  setIsAmbientEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  isHapticsEnabled: boolean;
  setIsHapticsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  fullscreenImage: { url: string; name: string; id: string } | null;
  setFullscreenImage: React.Dispatch<React.SetStateAction<{ url: string; name: string; id: string } | null>>;
  isDevPanelOpen: boolean;
  setIsDevPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  profileCash: number;
  awardPrize: (amount: number) => void;
  updateProfile: (patch: { cash?: number }) => void;
  setIsIntroPhase: React.Dispatch<React.SetStateAction<boolean>>;
  setIsChoiceSheetMinimized: React.Dispatch<React.SetStateAction<boolean>>;
  setOpponentDisconnectedNotice: React.Dispatch<React.SetStateAction<string | boolean>>;
  isTurnTimerPaused: boolean;
  turnTimerRemainingMs: number | null;
  isDualDisconnectPaused: boolean;
  dualDisconnectGraceMs: number | null;
  isControllerMode: boolean;
  actionRejectedMessage: string | null;
  clearActionRejected: () => void;
  isMatchAnnulled: boolean;
  matchAnnulledMessage: string | null;
  syncErrorMessage: string | null;
  reconnectToRoom: () => void;
  clearSyncError: () => void;
  sessionSupersededMessage: string | null;
  isOledIdle: boolean;
  resetOledTimer: () => void;
  tvRetrying: boolean;
  tvDiagnostic: string | null;
  isTvDisconnected: boolean;
  isTvOffline?: boolean;
  isControllerReconnecting: boolean;
  tvReconnectAttempt: number;
  tvConnectionFailure: string | null;
  handleTvReconnect?: () => void;
  handleLeaveControllerLobby: (notice?: string) => void;
  handleEmergencyDisconnectCancel: () => void;
  latestUnlockedAchievement: any;
  clearLatestUnlockedAchievement: () => void;
  isLiveTvMatch: boolean;
  isTvPartyActive: boolean;
  isTvLocked?: boolean;
  tvDisconnectedPlayer: TvDisconnectedPlayer | null;
  isLobbyOpen: boolean;
  tvPartyState: TvPartyState;
  hasStartedEver: boolean;
  isMenuBusy?: boolean;
}

export function shouldAutoUpdatePwa(params: {
  isLobbyOpen: boolean;
  tvPartyState: TvPartyState;
  hasStartedEver: boolean;
  hasOpenModal: boolean;
  activeRoomCode: string;
}): boolean {
  const isIdleHomeScreen =
    params.tvPartyState === "TV_HOME" ||
    (params.isLobbyOpen && params.tvPartyState === "NONE");
  return (
    isIdleHomeScreen &&
    !params.hasStartedEver &&
    !params.hasOpenModal &&
    !params.activeRoomCode
  );
}

export const AppGlobalOverlays: React.FC<AppGlobalOverlaysProps> = ({
  gameState,
  setGameState,
  allChars,
  selectedId,
  setSelectedId,
  isQuestionCatalogOpen,
  setIsQuestionCatalogOpen,
  handleSelectDuelQuestion,
  isCandidatesSheetOpen,
  setIsCandidatesSheetOpen,
  isAccuseModalOpen,
  setIsAccuseModalOpen,
  handleConfirmDuelAccusation,
  isNotebookOpen,
  setIsNotebookOpen,
  toastMessage,
  setToastMessage,
  rematchTimer,
  acceptRestart,
  rejectRestart,
  dispatchAction,
  isOpponentPermanentlyLeft,
  handleExitToMenu,
  isPauseOpen,
  setIsPauseOpen,
  openRules,
  isRulesOpen,
  activeRulesTab,
  closeRules,
  isSfxEnabled,
  setIsSfxEnabled,
  isMusicEnabled,
  setIsMusicEnabled,
  isAmbientEnabled,
  setIsAmbientEnabled,
  isHapticsEnabled,
  setIsHapticsEnabled,
  fullscreenImage,
  setFullscreenImage,
  isDevPanelOpen,
  setIsDevPanelOpen,
  profileCash,
  awardPrize,
  updateProfile,
  setIsIntroPhase,
  setIsChoiceSheetMinimized,
  setOpponentDisconnectedNotice,
  isTurnTimerPaused,
  turnTimerRemainingMs,
  isDualDisconnectPaused,
  dualDisconnectGraceMs,
  isControllerMode,
  actionRejectedMessage,
  clearActionRejected,
  isMatchAnnulled,
  matchAnnulledMessage,
  syncErrorMessage,
  reconnectToRoom,
  clearSyncError,
  sessionSupersededMessage,
  isOledIdle,
  resetOledTimer,
  tvRetrying,
  tvDiagnostic,
  isTvDisconnected,
  isTvOffline = false,
  isControllerReconnecting,
  tvReconnectAttempt,
  tvConnectionFailure,
  handleTvReconnect,
  handleLeaveControllerLobby,
  handleEmergencyDisconnectCancel,
  latestUnlockedAchievement,
  clearLatestUnlockedAchievement,
  isLiveTvMatch,
  isTvPartyActive,
  isTvLocked = false,
  tvDisconnectedPlayer,
  isLobbyOpen,
  tvPartyState,
  hasStartedEver,
  isMenuBusy = false,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const hasOpenModal = Boolean(
    isMenuBusy ||
    isRulesOpen ||
    isPauseOpen ||
    isDevPanelOpen ||
    isNotebookOpen ||
    isQuestionCatalogOpen ||
    isCandidatesSheetOpen ||
    isAccuseModalOpen ||
    fullscreenImage ||
    isMatchAnnulled ||
    syncErrorMessage ||
    sessionSupersededMessage ||
    isTvDisconnected ||
    isControllerReconnecting
  );

  const canAutoUpdatePwa = shouldAutoUpdatePwa({
    isLobbyOpen,
    tvPartyState,
    hasStartedEver,
    hasOpenModal,
    activeRoomCode: partyService.roomCode,
  });

  return (
  <>
    <Suspense fallback={null}>
      <GameModalsContainer
        isQuestionCatalogOpen={isQuestionCatalogOpen}
        onCloseQuestionCatalog={() => setIsQuestionCatalogOpen(false)}
        onSelectDuelQuestion={handleSelectDuelQuestion}
        isCandidatesSheetOpen={isCandidatesSheetOpen}
        onCloseCandidatesSheet={() => setIsCandidatesSheetOpen(false)}
        board={gameState.board}
        duelHistory={gameState.duelHistory || []}
        playerRole={gameState.playerRole}
        onSelectCandidate={(id) => {
          setSelectedId(id);
          setIsAccuseModalOpen(true);
        }}
        isAccuseModalOpen={isAccuseModalOpen}
        selectedId={selectedId}
        accusedTargets={gameState.accusedTargets}
        currentTurn={gameState.currentTurn}
        onCloseAccuseModal={() => setIsAccuseModalOpen(false)}
        onConfirmDuelAccusation={handleConfirmDuelAccusation}
        isNotebookOpen={isNotebookOpen}
        onCloseNotebook={() => setIsNotebookOpen(false)}
        allCharacters={allChars}
        characterImages={characterImages}
        notebookSessionKey={
          gameState.opponent === "PVP"
            ? (gameState.sessionId || `pvp_${gameState.mode}_${gameState.board?.[0]?.[0]?.id || "match"}`)
            : (gameState.sessionId || gameState.roomId || "single_match")
        }
        notebookRole={
          gameState.opponent === "PVP"
            ? (gameState.mode === "SECRET_SERVICE" ? `spy_${gameState.activeSpyIndex ?? 0}` : gameState.currentTurn)
            : (gameState.playerRole || gameState.currentTurn)
        }
        toastMessage={toastMessage}
        onCloseToast={() => setToastMessage(null)}
        restartRequestedBy={gameState.restartRequestedBy || undefined}
        pendingRematchMode={gameState.pendingRematchMode}
        matchBet={gameState.matchBet || DEFAULT_BET}
        rematchTimer={rematchTimer}
        onAcceptRestart={acceptRestart}
        onRejectRestart={rejectRestart}
        onCancelWaitingRestart={() => {
          dispatchAction({ type: "REJECT_RESTART", senderId: "local" });
          setGameState((prev) => ({ ...prev, restartRequestedBy: undefined }));
        }}
        isOpponentDisconnectedNotice={Boolean(
          isOpponentPermanentlyLeft &&
          gameState.opponent === "ONLINE" &&
          (!gameState.winner || gameState.gameEndReason === "OPPONENT_ABANDONED")
        )}
        onExitToMenu={handleExitToMenu}
        isPauseOpen={isPauseOpen}
        onClosePause={() => setIsPauseOpen(false)}
        onResumeGame={() => setIsPauseOpen(false)}
        onOpenRules={() => openRules(gameState.mode)}
        onOpenDevPanel={import.meta.env.DEV ? () => setIsDevPanelOpen(true) : undefined}
        isRulesOpen={isRulesOpen}
        activeRulesTab={activeRulesTab}
        onCloseRules={closeRules}
        isSfxEnabled={isSfxEnabled}
        isMusicEnabled={isMusicEnabled ?? musicManager.getEnabled()}
        isAmbientEnabled={isAmbientEnabled}
        isHapticsEnabled={isHapticsEnabled}
        onToggleSfx={() => setIsSfxEnabled(soundManager.toggleSfx())}
        onToggleMusic={() => {
          const next = musicManager.toggle();
          setIsMusicEnabled?.(next);
        }}
        onToggleAmbient={() => setIsAmbientEnabled(soundManager.toggleAmbient())}
        onToggleHaptics={() => {
          const newVal = !isHapticsEnabled;
          setIsHapticsEnabled(newVal);
          safeLocalStorage.setItem("crime_city_haptics", newVal ? "true" : "false");
          if (newVal) triggerHaptic("medium");
        }}
        fullscreenCard={fullscreenImage}
        onCloseFullscreenCard={() => setFullscreenImage(null)}
        isDevPanelOpen={isDevPanelOpen}
        onCloseDevPanel={() => setIsDevPanelOpen(false)}
        onTogglePlayerRole={() => {
          setGameState((prev) => ({
            ...prev,
            playerRole: prev.playerRole === "KILLER" ? "DETECTIVE" : "KILLER",
            log: [...prev.log, `[DEV] Смена роли игрока на: ${prev.playerRole === "KILLER" ? "DETECTIVE" : "KILLER"}`],
          }));
        }}
        cash={profileCash}
        onTriggerCluesWin={() => {
          setIsIntroPhase(false);
          setIsPauseOpen(false);
          setIsChoiceSheetMinimized(false);
          setGameState((prev) => ({
            ...prev,
            trophiesDetective: 4,
            winner: "DETECTIVE",
            log: [
              ...prev.log,
              "Найдена 4-я ключевая улика!",
              "Оперативник собрал все ключевые улики (4/4) и раскрыл дело! Победа Закона!",
            ],
          }));
        }}
        onForceWin={(winner: Role, forcedMode?: GameModeType) => {
          setIsIntroPhase(false);
          setIsPauseOpen(false);
          setIsChoiceSheetMinimized(false);
          setGameState((prev) => {
            const allCards = prev.board?.flat() || [];
            const killerId = prev.killerSecretId || allCards.find((c) => c.isAlive)?.id || allCards[0]?.id || "c1";
            return {
              ...prev,
              mode: forcedMode || prev.mode,
              winner,
              killerSecretId: killerId,
              killerId,
              criminalId: killerId,
              log: [...prev.log, `[DEV] Принудительная победа: ${winner} (${forcedMode || prev.mode})`],
            };
          });
        }}
        onTriggerInspectorChoice={() => {
          setGameState((prev) => {
            const all = prev.board.flat();
            const choices = all.slice(0, 4).map((c) => c.id);
            return {
              ...prev,
              mode: "MANIAC_VS_OPERATIVE",
              currentTurn: "DETECTIVE",
              playerRole: "DETECTIVE",
              killCount: Math.max(prev.killCount, 1),
              inspectorChoices: choices,
              log: [...prev.log, "[DEV] Принудительный выбор персоны Оперативника"],
            };
          });
          setIsChoiceSheetMinimized(false);
          setIsIntroPhase(false);
        }}
        onResetToMenu={handleExitToMenu}
        onAddCash={(amount) => {
          awardPrize(amount);
        }}
        onResetCash={() => {
          updateProfile({ cash: 0 });
        }}
        onToggleTurn={() => {
          setGameState((prev) => ({
            ...prev,
            currentTurn: prev.currentTurn === "KILLER" ? "DETECTIVE" : "KILLER",
            log: [...prev.log, "[DEV] Переключение очередности хода"],
          }));
        }}
        onAddKill={() => {
          setGameState((prev) => ({
            ...prev,
            killCount: prev.killCount + 1,
            log: [...prev.log, `[DEV] +1 Убийство (всего: ${prev.killCount + 1})`],
          }));
        }}
        onTriggerIntro={() => {
          setIsIntroPhase(true);
        }}
        onTriggerRestartRequest={() => {
          setGameState((prev) => ({
            ...prev,
            restartRequestedBy: prev.playerRole === "KILLER" ? "GUEST" : "HOST",
          }));
        }}
        onTriggerOpponentLeft={() => {
          setOpponentDisconnectedNotice(true);
        }}
        onTriggerDisguiseModal={() => {
          setGameState((prev) => ({ ...prev, disguisedNotification: { roleName: g.maniac, newSecretId: prev.board[0][0].id } }));
        }}
        onTriggerCaughtSpyModal={() => {
          setGameState((prev) => ({ ...prev, justCaughtSpyId: prev.spies?.[0]?.id || "p1" }));
        }}
        onTriggerGameOver={() => {
          setGameState((prev) => ({ ...prev, winner: prev.winner || "KILLER" }));
        }}
        onClearSession={() => {
          safeSessionStorage.clear();
          safeLocalStorage.clear();
          window.location.reload();
        }}
      />
    </Suspense>

    {/* Неблокирующий баннер: пауза таймера/двойной дисконнект или краткий отказ действия */}
    <MatchStatusBanner
      isTurnTimerPaused={isTurnTimerPaused}
      turnTimerRemainingMs={turnTimerRemainingMs}
      isDualDisconnectPaused={isDualDisconnectPaused}
      dualDisconnectGraceMs={dualDisconnectGraceMs}
      rejectMessage={isControllerMode ? null : actionRejectedMessage}
      onDismissReject={clearActionRejected}
    />

    {/* Финальный экран аннулированного матча: нейтральный, без победы/поражения */}
    <ServerMessageModal
      isOpen={isMatchAnnulled}
      variant="final"
      title={g.matchAnnulled}
      message={matchAnnulledMessage || g.matchAnnulledResultDiscarded}
      hint={g.noRatingPointsOrRewardsWereAwarded}
      primaryLabel={isTvLocked ? g.newRoomCaps : g.mainMenu}
      onPrimary={isTvLocked ? handleEmergencyDisconnectCancel : handleExitToMenu}
    />

    {/* Рассинхронизация состояния с сервером */}
    <ServerMessageModal
      isOpen={Boolean(syncErrorMessage)}
      variant="warning"
      title={g.outOfSync}
      message={syncErrorMessage || ""}
      hint={g.reconnectToRestoreTheCurrentBoardAnd}
      primaryLabel={g.reconnect}
      onPrimary={() => {
        reconnectToRoom();
        clearSyncError();
      }}
      secondaryLabel={g.resume}
      onSecondary={clearSyncError}
    />

    {/* Сессия замещена новой вкладкой: автопереподключение остановлено, доска недоступна */}
    <ServerMessageModal
      isOpen={Boolean(sessionSupersededMessage)}
      variant="warning"
      title={g.sessionOpenedInAnotherTab}
      message={sessionSupersededMessage || ""}
      hint={g.anotherWindowNowControlsTheGameReturn}
      primaryLabel={isTvLocked ? g.newRoomCaps : g.mainMenu}
      onPrimary={isTvLocked ? handleEmergencyDisconnectCancel : handleExitToMenu}
    />

    {/* Защита OLED-экранов от выгорания */}
    <Suspense fallback={null}>
      <TvScreensaver isIdle={isOledIdle} onDismiss={resetOledTimer} />
    </Suspense>

    {/* Оверлей разрыва сетевого соединения (PartyKit) */}
    <Suspense fallback={null}>
      <TvNetworkDisconnectModal
        isOpen={isTvDisconnected || isControllerReconnecting}
        attempt={tvReconnectAttempt}
        maxAttempts={GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS}
        retrying={tvRetrying}
        diagnostic={tvDiagnostic}
        failureMessage={tvConnectionFailure}
        isController={isControllerReconnecting}
        isOffline={isTvOffline}
        hideExitToMenu={isTvLocked && !isControllerReconnecting}
        onReturnToTvHome={isTvLocked && !isControllerReconnecting ? handleEmergencyDisconnectCancel : undefined}
        onReconnect={isControllerReconnecting ? () => partyService.retryConnection() : handleTvReconnect}
        onCancel={isControllerReconnecting ? () => handleLeaveControllerLobby() : handleEmergencyDisconnectCancel}
      />
    </Suspense>

    {/* Всплывающее уведомление о получении достижения */}
    <AchievementToast
      achievement={latestUnlockedAchievement}
      onClose={clearLatestUnlockedAchievement}
      obscured={isLiveTvMatch || isTvDisconnected || (isTvPartyActive && Boolean(tvDisconnectedPlayer))}
    />

    {/* Уведомление об обновлении Service Worker (PWA) */}
    <PwaUpdateToast
      autoUpdateWhenIdle={canAutoUpdatePwa}
    />
  </>
  );
};
