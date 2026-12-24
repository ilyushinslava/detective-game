import { useTranslation } from "../i18n/context";
import React, { memo } from "react";
import type { GameState, Character } from "../types/game";
import { RoleRevealModal } from "./RoleRevealModal";
import { GameOverModal } from "./GameOverModal";
import { IdentityRevealModal } from "./IdentityRevealModal";
import { InspectorChoiceModal } from "./InspectorChoiceModal";
import { partyService } from "../utils/partyPeer";
import { TIMINGS } from "../constants/gameRules";
import { getKillerRoleName, getDetectiveRoleName } from "../constants/gameMeta";
import { TV_SUSPENSE_CLIMAX_MS, isReducedMotionPreferred } from "../utils/tvDramaturgy";

export interface GameLifecycleModalsProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  isIntroPhase: boolean;
  setIsIntroPhase: (val: boolean) => void;
  isLobbyOpen: boolean;
  hasStartedEver: boolean;
  isOpponentConnected: boolean;
  isDetectiveView: boolean;
  isDetectiveTurn: boolean;
  profileNickname?: string;
  killerChar?: Character;
  detectiveChar?: Character;
  allChars: Character[];
  inspectorChoices: Character[];
  selectedInspectorChoiceId: string | null;
  setSelectedInspectorChoiceId: (id: string | null) => void;
  isRevealConfirmed: boolean;
  setIsRevealConfirmed: (val: boolean) => void;
  characterImages: Record<string, { default: string }>;
  secondsElapsed: number;
  formatTimer: (seconds: number) => string;
  handleExitToMenu: () => void;
  handleReset: () => void;
  handleSelectInspectorRole: (id: string) => void;
  requestRematch: (type: "SWAP" | "RANDOM" | "SAME") => void;
  setFullscreenImage: (img: { url: string; name: string; id: string } | null) => void;
  rating?: number;
  ratingDelta?: number;
}

export const GameLifecycleModals: React.FC<GameLifecycleModalsProps> = memo(({
  gameState,
  setGameState,
  isIntroPhase,
  setIsIntroPhase,
  isLobbyOpen,
  hasStartedEver,
  isOpponentConnected,
  isDetectiveView,
  isDetectiveTurn,
  profileNickname,
  killerChar,
  detectiveChar,
  allChars,
  inspectorChoices,
  selectedInspectorChoiceId,
  setSelectedInspectorChoiceId,
  isRevealConfirmed,
  setIsRevealConfirmed,
  characterImages,
  secondsElapsed,
  formatTimer,
  handleExitToMenu,
  handleReset,
  handleSelectInspectorRole,
  requestRematch,
  setFullscreenImage,
  rating,
  ratingDelta,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  const firstSpy = gameState.opponent === "ONLINE"
    ? gameState.spies?.[gameState.mySpyIndex ?? gameState.spies.findIndex(spy => spy.secretId)]
    : gameState.spies?.[0];
  const secondSpy = gameState.opponent === "PVP" ? gameState.spies?.[1] : undefined;
  const [showGameOverModal, setShowGameOverModal] = React.useState(false);

  React.useEffect(() => {
    if (gameState.winner) {
      if (isReducedMotionPreferred()) {
        setShowGameOverModal(true);
        return;
      }
      const hasAccusationFinish =
        gameState.winReason === "ACCUSATION" ||
        gameState.board.some((row) =>
          row.some((c) => c.isArrested || c.unmaskedSpyIndex !== undefined)
        );
      const delayMs = hasAccusationFinish
        ? TV_SUSPENSE_CLIMAX_MS
        : TIMINGS.GAME_OVER_DELAY_MS;
      const timer = setTimeout(() => {
        setShowGameOverModal(true);
      }, delayMs);
      return () => clearTimeout(timer);
    } else {
      setShowGameOverModal(false);
    }
  }, [gameState.winner, gameState.winReason, gameState.board]);

  return (
    <>
      {isIntroPhase && !isLobbyOpen && (
        <RoleRevealModal
          daily={Boolean(gameState.dailyCaseDate)}
          mode={gameState.mode}
          opponent={gameState.opponent}
          playerRole={gameState.playerRole}
          isOpponentConnected={isOpponentConnected}
          onCancelMatch={handleExitToMenu}
          spyTargetTrophies={gameState.spyTargetTrophies}
          role1Name={gameState.mode === "SECRET_SERVICE" ? firstSpy?.name : getKillerRoleName(gameState.mode, lang)}
          role2Name={gameState.mode === "SECRET_SERVICE" ? secondSpy?.name : getDetectiveRoleName(gameState.mode, lang)}
          killer={
            gameState.mode === "SECRET_SERVICE"
              ? allChars.find(c => c.id === firstSpy?.secretId)
              : (gameState.opponent === "AI" || gameState.opponent === "ONLINE") &&
                  gameState.playerRole === "DETECTIVE"
                ? undefined
                : killerChar
          }
          detective={
            gameState.mode === "SECRET_SERVICE"
              ? allChars.find(c => c.id === secondSpy?.secretId)
              : (gameState.opponent === "AI" || gameState.opponent === "ONLINE") &&
                  gameState.playerRole === "KILLER"
                ? undefined
                : detectiveChar
          }
          inspectorChoices={inspectorChoices}
          onSelectDetectiveRole={handleSelectInspectorRole}
          onComplete={() => setIsIntroPhase(false)}
          onReady={() => {
            if (gameState.opponent === "ONLINE") {
              partyService.sendAction({ type: "PLAYER_READY", senderId: "local" });
            }
          }}
        />
      )}

      <InspectorChoiceModal
        isOpen={false}
        isPVP={gameState.opponent === "PVP"}
        inspectorChoices={inspectorChoices}
        characterImages={characterImages}
        onSelectInspectorRole={handleSelectInspectorRole}
        selectedId={selectedInspectorChoiceId}
        onSelectId={setSelectedInspectorChoiceId}
      />

      {gameState.justCaughtSpyId &&
        !gameState.winner &&
        !isLobbyOpen &&
        gameState.spies?.find((s) => s.id === gameState.justCaughtSpyId)?.isAI === false &&
        (gameState.opponent !== "ONLINE" || gameState.justCaughtSpyId === firstSpy?.id) && (
          <IdentityRevealModal
            isOpen={true}
            badge={g.agentExposed}
            badgeColor="red"
            title={g.yourCoverWasBlownYourNewIdentity}
            character={allChars.find(c => c.id === gameState.spies?.find(s => s.id === gameState.justCaughtSpyId)?.secretId) ?? null}
            characterImage={(() => { const character = allChars.find(c => c.id === gameState.spies?.find(s => s.id === gameState.justCaughtSpyId)?.secretId); return character ? characterImages[`./assets/characters/${character.id}.webp`]?.default ?? null : null; })()}
            isPvpPassPhase={!isRevealConfirmed && gameState.opponent === "PVP"}
            targetPlayerName={gameState.spies?.find(s => s.id === gameState.justCaughtSpyId)?.name}
            onConfirmPvpPass={() => setIsRevealConfirmed(true)}
            onAcceptIdentity={() => { setIsRevealConfirmed(false); setGameState((prev) => ({ ...prev, justCaughtSpyId: undefined })); }}
            onPreviewCard={(character) => { const image = characterImages[`./assets/characters/${character.id}.webp`]?.default; if (image) setFullscreenImage({ url: image, name: character.name, id: character.id }); }}
          />
        )}

      {gameState.disguisedNotification &&
        !gameState.winner &&
        !isLobbyOpen &&
        (gameState.opponent !== "ONLINE" || gameState.playerRole === "KILLER") && (
          <IdentityRevealModal
            isOpen={true}
            badge={g.identityChanged}
            badgeColor={gameState.mode === "THIEF_HUNT" ? "blue" : "red"}
            title={g.yourNewIdentity}
            character={allChars.find(c => c.id === gameState.disguisedNotification?.newSecretId) ?? null}
            characterImage={(() => { const character = allChars.find(c => c.id === gameState.disguisedNotification?.newSecretId); return character ? characterImages[`./assets/characters/${character.id}.webp`]?.default ?? null : null; })()}
            isPvpPassPhase={!isRevealConfirmed && gameState.opponent === "PVP"}
            targetPlayerName={gameState.disguisedNotification.roleName}
            onConfirmPvpPass={() => setIsRevealConfirmed(true)}
            onAcceptIdentity={() => {
              setIsRevealConfirmed(false);
              if (gameState.opponent === "ONLINE") {
                partyService.sendAction({
                  type: "CLEAR_DISGUISE_NOTIFICATION",
                  senderId: "local",
                } as any);
              }
              setGameState((prev) => ({ ...prev, disguisedNotification: null }));
            }}
            onPreviewCard={(character) => { const image = characterImages[`./assets/characters/${character.id}.webp`]?.default; if (image) setFullscreenImage({ url: image, name: character.name, id: character.id }); }}
          />
        )}

      {gameState.mode !== "LINE_UP" && showGameOverModal && gameState.winner && !gameState.restartRequestedBy && (
        <GameOverModal
          winner={gameState.winner}
          mode={gameState.mode}
          killer={killerChar}
          detective={detectiveChar}
          characterImages={characterImages}
          elapsedTime={formatTimer(secondsElapsed)}
          turnCount={gameState.turnCount}
          falseAccusations={gameState.falseAccusations}
          onRestart={handleReset}
          onExitToMenu={handleExitToMenu}
          playerRole={gameState.opponent === "PVP" ? undefined : gameState.playerRole}
          isMultiplayer={gameState.opponent === "ONLINE"}
          rating={rating}
          ratingDelta={ratingDelta}
          onRematchSwap={() => requestRematch("SWAP")}
          onRematchRandom={() => requestRematch("RANDOM")}
          onRematchSame={() => requestRematch("SAME")}
        />
      )}
    </>
  );
});
