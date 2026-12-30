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
import {
  KILL_SUSPENSE_CLIMAX_MS,
  TV_SUSPENSE_CLIMAX_MS,
  isReducedMotionPreferred,
} from "../utils/tvDramaturgy";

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

  const disguiseTargetRole = gameState.disguisedNotification?.targetRole ?? "KILLER";
  const shouldShowSpyIdentityModal = Boolean(
    gameState.justCaughtSpyId &&
      !gameState.winner &&
      !isLobbyOpen &&
      gameState.spies?.find((s) => s.id === gameState.justCaughtSpyId)?.isAI === false &&
      (gameState.opponent !== "ONLINE" || gameState.justCaughtSpyId === firstSpy?.id)
  );
  const shouldShowDisguiseModal = Boolean(
    gameState.disguisedNotification &&
      !gameState.winner &&
      !isLobbyOpen &&
      (gameState.opponent === "PVP" || gameState.playerRole === disguiseTargetRole)
  );

  // Сначала даём доиграть короткую кинематографику события (разоблачение / убийство),
  // и только после неё показываем окно новой личности, чтобы оверлеи не конфликтовали.
  const [isSpyRevealReady, setIsSpyRevealReady] = React.useState(false);
  React.useEffect(() => {
    if (!shouldShowSpyIdentityModal) {
      setIsSpyRevealReady(false);
      return;
    }
    if (isReducedMotionPreferred()) {
      setIsSpyRevealReady(true);
      return;
    }
    setIsSpyRevealReady(false);
    const timer = setTimeout(() => {
      setIsSpyRevealReady(true);
    }, TV_SUSPENSE_CLIMAX_MS);
    return () => clearTimeout(timer);
  }, [shouldShowSpyIdentityModal, gameState.justCaughtSpyId]);

  const [isDisguiseRevealReady, setIsDisguiseRevealReady] = React.useState(false);
  const needsKillSuspenseBeforeDisguise = disguiseTargetRole === "DETECTIVE";
  React.useEffect(() => {
    if (!shouldShowDisguiseModal) {
      setIsDisguiseRevealReady(false);
      return;
    }
    if (!needsKillSuspenseBeforeDisguise || isReducedMotionPreferred()) {
      setIsDisguiseRevealReady(true);
      return;
    }
    setIsDisguiseRevealReady(false);
    const timer = setTimeout(() => {
      setIsDisguiseRevealReady(true);
    }, KILL_SUSPENSE_CLIMAX_MS);
    return () => clearTimeout(timer);
  }, [
    shouldShowDisguiseModal,
    needsKillSuspenseBeforeDisguise,
    gameState.disguisedNotification?.newSecretId,
  ]);

  const boardRef = React.useRef(gameState.board);
  boardRef.current = gameState.board;

  React.useEffect(() => {
    if (gameState.winner) {
      if (isReducedMotionPreferred()) {
        setShowGameOverModal(true);
        return;
      }
      const board = boardRef.current;
      const hasAccusationFinish =
        gameState.winReason === "ACCUSATION" ||
        board.some((row) =>
          row.some((c) => c.isArrested || c.unmaskedSpyIndex !== undefined)
        );
      const hasKillFinish =
        !hasAccusationFinish &&
        gameState.winner === "KILLER" &&
        board.some((row) =>
          row.some((c) => !c.isAlive && c.unmaskedSpyIndex === undefined)
        );
      const delayMs = hasAccusationFinish
        ? TV_SUSPENSE_CLIMAX_MS
        : hasKillFinish
          ? KILL_SUSPENSE_CLIMAX_MS
          : TIMINGS.GAME_OVER_DELAY_MS;
      const timer = setTimeout(() => {
        setShowGameOverModal(true);
      }, delayMs);
      return () => clearTimeout(timer);
    } else {
      setShowGameOverModal(false);
    }
  }, [gameState.winner, gameState.winReason]);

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

      {shouldShowSpyIdentityModal && isSpyRevealReady && (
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
            onAcceptIdentity={() => {
              setIsRevealConfirmed(false);
              setGameState((prev) => {
                const isNextTurnForCaughtSpy =
                  prev.opponent === "PVP" &&
                  prev.spies?.[prev.activeSpyIndex ?? 0]?.id === prev.justCaughtSpyId;
                return {
                  ...prev,
                  justCaughtSpyId: undefined,
                  ...(isNextTurnForCaughtSpy
                    ? { isPrivacyScreenActive: false, isHotseatCoverOpen: false }
                    : {}),
                };
              });
            }}
            onPreviewCard={(character) => { const image = characterImages[`./assets/characters/${character.id}.webp`]?.default; if (image) setFullscreenImage({ url: image, name: character.name, id: character.id }); }}
          />
        )}

      {shouldShowDisguiseModal && isDisguiseRevealReady && gameState.disguisedNotification && (
          <IdentityRevealModal
            isOpen={true}
            badge={g.identityChanged}
            badgeColor={
              disguiseTargetRole === "DETECTIVE" || gameState.mode === "THIEF_HUNT"
                ? "blue"
                : "red"
            }
            title={g.yourNewIdentity}
            character={allChars.find(c => c.id === gameState.disguisedNotification?.newSecretId) ?? null}
            characterImage={(() => { const character = allChars.find(c => c.id === gameState.disguisedNotification?.newSecretId); return character ? characterImages[`./assets/characters/${character.id}.webp`]?.default ?? null : null; })()}
            isPvpPassPhase={
              !isRevealConfirmed &&
              gameState.opponent === "PVP" &&
              disguiseTargetRole === "DETECTIVE"
            }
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
              setGameState((prev) => {
                const targetRole = prev.disguisedNotification?.targetRole ?? "KILLER";
                const clearCurtain =
                  prev.opponent === "PVP" && prev.currentTurn === targetRole;
                return {
                  ...prev,
                  disguisedNotification: null,
                  ...(clearCurtain
                    ? { isPrivacyScreenActive: false, isHotseatCoverOpen: false }
                    : {}),
                };
              });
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
