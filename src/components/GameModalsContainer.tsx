import React from "react";
import type { GameModeType, Role, Character } from "../types/game";
import { DuelQuestionCatalogModal } from "./duel/DuelQuestionCatalogModal";
import { DuelCandidatesSheet } from "./duel/DuelCandidatesSheet";
import { DuelAccuseModal } from "./duel/DuelAccuseModal";
import { DUEL_CHARACTERS } from "../constants/duelCharacters";
import { Toast } from "./Toast";
import { PauseModal } from "./PauseModal";
import { FullscreenCardModal } from "./FullscreenCardModal";
import { DeviceOrientationOverlay } from "./DeviceOrientationOverlay";
import { RematchModal } from "./RematchModal";
import { DisconnectModal } from "./DisconnectModal";
import { partyService } from "../utils/partyPeer";

// Ленивая загрузка вторичных модальных окон (TASK-ARCH-001)
const DetectiveNotebookModal = React.lazy(() =>
  import("./controller/DetectiveNotebookModal").then((m) => ({ default: m.DetectiveNotebookModal }))
);
const RulesModal = React.lazy(() =>
  import("./RulesModal").then((m) => ({ default: m.RulesModal }))
);
// DevPanel полностью исключается из production сборки (0 байт в бандле)
const DevPanel = import.meta.env.DEV
  ? React.lazy(() => import("./DevPanel").then((m) => ({ default: m.DevPanel })))
  : null;

export interface GameModalsContainerProps {
  // Duel Modals
  isQuestionCatalogOpen: boolean;
  onCloseQuestionCatalog: () => void;
  onSelectDuelQuestion: (questionId: string) => void;
  isCandidatesSheetOpen: boolean;
  onCloseCandidatesSheet: () => void;
  board: Character[][];
  duelHistory: any[];
  playerRole: Role;
  onSelectCandidate: (id: string) => void;
  isAccuseModalOpen: boolean;
  selectedId: string | null;
  accusedTargets?: Record<string, string[]>;
  currentTurn: Role;
  onCloseAccuseModal: () => void;
  onConfirmDuelAccusation: () => void;

  // Toast
  // Detective Notebook
  isNotebookOpen?: boolean;
  onCloseNotebook?: () => void;
  allCharacters?: Character[];
  characterImages?: Record<string, { default: string }>;
  notebookSessionKey?: string;
  notebookRole?: string;

  // Toast
  toastMessage: string | null;
  onCloseToast: () => void;

  // Rematch & Disconnect
  restartRequestedBy?: "HOST" | "GUEST";
      matchBet: number;
    pendingRematchMode?: "SWAP" | "SAME" | "RANDOM";
    rematchTimer: number;
  onAcceptRestart: () => void;
  onRejectRestart: () => void;
  onCancelWaitingRestart: () => void;
  isOpponentDisconnectedNotice: boolean;
  onExitToMenu: () => void;

  // Pause & Rules
  isPauseOpen: boolean;
  onClosePause: () => void;
  onResumeGame: () => void;
  onOpenRules: () => void;
  onOpenDevPanel?: () => void;
  isRulesOpen: boolean;
  activeRulesTab?: import("./rules").ModeTab;
  onCloseRules: () => void;
  isSfxEnabled: boolean;
  isMusicEnabled?: boolean;
  isAmbientEnabled: boolean;
  isHapticsEnabled: boolean;
  onToggleSfx: () => void;
  onToggleMusic?: () => void;
  onToggleAmbient: () => void;
  onToggleHaptics: () => void;

  // Fullscreen Card
  fullscreenCard: { url: string; name: string; id: string } | null;
  onCloseFullscreenCard: () => void;

  // DevPanel
  isDevPanelOpen: boolean;
  onCloseDevPanel: () => void;
  cash: number;
  onTriggerCluesWin?: () => void;
  onForceWin: (winner: Role, forcedMode?: GameModeType) => void;
  onTriggerInspectorChoice: () => void;
  onResetToMenu: () => void;
  onAddCash: (amount: number) => void;
  onResetCash: () => void;
  onToggleTurn: () => void;
  onTogglePlayerRole?: () => void;
  onAddKill: () => void;
  onTriggerIntro: () => void;
  onTriggerRestartRequest: () => void;
  onTriggerOpponentLeft: () => void;
  onTriggerDisguiseModal: () => void;
  onTriggerCaughtSpyModal: () => void;
  onTriggerGameOver: () => void;
  onClearSession: () => void;
}

export const GameModalsContainer: React.FC<GameModalsContainerProps> = ({
  isQuestionCatalogOpen,
  onCloseQuestionCatalog,
  onSelectDuelQuestion,
  isCandidatesSheetOpen,
  onCloseCandidatesSheet,
  board,
  duelHistory,
  playerRole,
  onSelectCandidate,
  isAccuseModalOpen,
  selectedId,
  accusedTargets,
  currentTurn,
  onCloseAccuseModal,
  onConfirmDuelAccusation,
  isNotebookOpen,
  onCloseNotebook,
  allCharacters,
  characterImages,
  notebookSessionKey,
  notebookRole,
  toastMessage,
  onCloseToast,
  restartRequestedBy,
      matchBet,
    pendingRematchMode,
    rematchTimer,
  onAcceptRestart,
  onRejectRestart,
  onCancelWaitingRestart,
  isOpponentDisconnectedNotice,
  onExitToMenu,
  isPauseOpen,
  onClosePause,
  onResumeGame,
  onOpenRules,
  onOpenDevPanel,
  isRulesOpen,
  activeRulesTab,
  onCloseRules,
  isSfxEnabled,
  isMusicEnabled,
  isAmbientEnabled,
  isHapticsEnabled,
  onToggleSfx,
  onToggleMusic,
  onToggleAmbient,
  onToggleHaptics,
  fullscreenCard,
  onCloseFullscreenCard,
  isDevPanelOpen,
  onCloseDevPanel,
  cash,
  onTriggerCluesWin,
  onForceWin,
  onTriggerInspectorChoice,
  onResetToMenu,
  onAddCash,
  onResetCash,
  onToggleTurn,
  onTogglePlayerRole,
  onAddKill,
  onTriggerIntro,
  onTriggerRestartRequest,
  onTriggerOpponentLeft,
  onTriggerDisguiseModal,
  onTriggerCaughtSpyModal,
  onTriggerGameOver,
  onClearSession,
}) => {
  return (
    <>
      <DuelQuestionCatalogModal
        isOpen={isQuestionCatalogOpen}
        onClose={onCloseQuestionCatalog}
        onSelectQuestion={onSelectDuelQuestion}
      />

      <DuelCandidatesSheet
        selectedId={selectedId}
        isOpen={isCandidatesSheetOpen}
        onClose={onCloseCandidatesSheet}
        allCharacters={DUEL_CHARACTERS}
        board={board}
        history={duelHistory}
        playerRole={playerRole}
        onSelectCandidate={onSelectCandidate}
      />

      <DuelAccuseModal
        isOpen={isAccuseModalOpen}
        targetCharacter={DUEL_CHARACTERS.find((c) => c.id === selectedId) ?? null}
        alreadyAccused={Boolean(
          selectedId &&
            (accusedTargets?.[currentTurn] || []).includes(selectedId)
        )}
        onClose={onCloseAccuseModal}
        onConfirmAccusation={onConfirmDuelAccusation}
      />

      {isNotebookOpen && (
        <React.Suspense fallback={null}>
          <DetectiveNotebookModal
            isOpen={Boolean(isNotebookOpen)}
            onClose={onCloseNotebook || (() => {})}
            characters={allCharacters || []}
            characterImages={characterImages}
            sessionKey={notebookSessionKey}
            role={notebookRole}
          />
        </React.Suspense>
      )}

      <Toast message={toastMessage} type="info" onClose={onCloseToast} />

            <RematchModal
          rematchMode={pendingRematchMode}
          status={
          restartRequestedBy
            ? restartRequestedBy !== (partyService.isHost ? "HOST" : "GUEST")
              ? "offer"
              : "waiting"
            : null
        }
        matchBet={matchBet}
        timer={rematchTimer}
        onAccept={onAcceptRestart}
        onReject={onRejectRestart}
        onCancelWaiting={onCancelWaitingRestart}
      />

      <DisconnectModal
        isOpen={isOpponentDisconnectedNotice}
        onExitToMenu={onExitToMenu}
      />

      <PauseModal
        isOpen={isPauseOpen}
        onClose={onClosePause}
        onResume={onResumeGame}
        onOpenRules={onOpenRules}
        onLeaveGame={onExitToMenu}
        onOpenDevPanel={onOpenDevPanel}
        isSfxEnabled={isSfxEnabled}
        isMusicEnabled={isMusicEnabled}
        isAmbientEnabled={isAmbientEnabled}
        isHapticsEnabled={isHapticsEnabled}
        onToggleSfx={onToggleSfx}
        onToggleMusic={onToggleMusic}
        onToggleAmbient={onToggleAmbient}
        onToggleHaptics={onToggleHaptics}
      />

      {isRulesOpen && (
        <React.Suspense fallback={null}>
          <RulesModal isOpen={isRulesOpen} onClose={onCloseRules} initialTab={activeRulesTab} />
        </React.Suspense>
      )}

      <FullscreenCardModal
        card={fullscreenCard}
        onClose={onCloseFullscreenCard}
      />

      <DeviceOrientationOverlay />

      {import.meta.env.DEV && DevPanel && isDevPanelOpen && (
        <React.Suspense fallback={null}>
          <DevPanel
            isOpen={isDevPanelOpen}
            onClose={onCloseDevPanel}
            onTriggerCluesWin={onTriggerCluesWin}
            onForceWin={onForceWin}
            onTriggerInspectorChoice={onTriggerInspectorChoice}
            onResetToMenu={onResetToMenu}
            onAddCash={onAddCash}
            onResetCash={onResetCash}
            onToggleTurn={onToggleTurn}
            onTogglePlayerRole={onTogglePlayerRole}
            onAddKill={onAddKill}
            onTriggerIntro={onTriggerIntro}
            onTriggerRestartRequest={onTriggerRestartRequest}
            onTriggerOpponentLeft={onTriggerOpponentLeft}
            onTriggerDisguiseModal={onTriggerDisguiseModal}
            onTriggerCaughtSpyModal={onTriggerCaughtSpyModal}
            onTriggerGameOver={onTriggerGameOver}
            onClearSession={onClearSession}
          />
        </React.Suspense>
      )}
    </>
  );
};
