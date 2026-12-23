import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "../i18n/context";
import { GameBoard } from "./GameBoard";
import {
  accuseCharacter,
  areAdjacent,
  cleanupDeadCharacters,
  escapeManiac,
  exonerateFromHand,
  fastDisguise,
  getAdjacentCharacters,
  isOppositeShift,
  killCharacter,
  robNeighbor,
  shiftBoard,
  spyCatch,
  spyInterrogate,
  swearInOfficer,
} from "../utils/gameLogic";
import { soundManager } from "../utils/audio";
import { triggerHaptic } from "../utils/haptics";
import type { Character, GameState } from "../types/game";
import { Badge, Button, Icons } from "./ui";
import {
  type TutorialModule,
  type CanonicalTutorialModule,
  type TutorialStepConfig,
  getOutOfRange3x3Hint,
  createTutorialGameState,
  createSpecialSecretServiceState,
  getTutorialStepsConfig,
  getTutorialModulesList,
  loadAndMigrateTutorialProgress,
  saveTutorialProgress,
  TutorialRewardContext,
  isTutorialRewardClaimed,
  markTutorialRewardClaimed,
  TutorialMenuView,
  TutorialGuidePanel,
  TutorialActionBar,
} from "./tutorial";

interface TutorialScreenProps {
  onExit: () => void;
  onFinish: () => void;
}

export const TutorialScreen: React.FC<TutorialScreenProps> = ({
  onExit,
  onFinish,
}) => {
  const { lang } = useTranslation();
  const isEn = lang === "en";
  const stepsByModule = useMemo(() => getTutorialStepsConfig(lang), [lang]);
  const modulesList = useMemo(() => getTutorialModulesList(lang), [lang]);
  const outOfRangeHint = getOutOfRange3x3Hint(lang);
  const [currentModule, setCurrentModule] = useState<TutorialModule>("MENU");
  const lessonBackRef = useRef<HTMLButtonElement>(null);
  const errorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    lessonBackRef.current?.focus();
  }, [currentModule]);

  // При входе и выходе из обучения гарантированно останавливаем фоновые треки и длинные джинглы
  useEffect(() => {
    soundManager.stopAmbient?.();
    soundManager.stopJingles?.();
    return () => {
      if (errorTimeoutRef.current) {
        clearTimeout(errorTimeoutRef.current);
      }
      soundManager.stopJingles?.();
    };
  }, []);

  const [step, setStep] = useState<number>(1);
  const [gameState, setGameState] = useState<GameState>(() =>
    createTutorialGameState("MENU")
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [errorCardId, setErrorCardId] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [isModuleFinished, setIsModuleFinished] = useState<boolean>(false);

  const reward = React.useContext(TutorialRewardContext);
  const [claimState, setClaimState] = useState<"idle" | "pending" | "failed">("idle");
  const [completedModules, setCompletedModules] = useState<
    CanonicalTutorialModule[]
  >(() => loadAndMigrateTutorialProgress(reward?.profileId));

  const rewardClaimed = isTutorialRewardClaimed(reward?.profileId);

  const currentStepConfig: TutorialStepConfig | null = useMemo(() => {
    if (currentModule === "MENU") return null;
    const steps = stepsByModule[currentModule];
    if (!steps) return null;
    return steps[step - 1] || steps[steps.length - 1];
  }, [currentModule, step, stepsByModule]);

  const clearErrorState = () => {
    if (errorTimeoutRef.current) {
      clearTimeout(errorTimeoutRef.current);
      errorTimeoutRef.current = null;
    }
    setErrorCardId(null);
    setErrorHint(null);
  };

  const triggerCardError = (cardId: string | null, message: string) => {
    if (errorTimeoutRef.current) {
      clearTimeout(errorTimeoutRef.current);
    }
    setErrorCardId(cardId);
    setErrorHint(message);
    soundManager.play("error");
    triggerHaptic("error");

    if (cardId) {
      errorTimeoutRef.current = setTimeout(() => {
        setErrorCardId(null);
        errorTimeoutRef.current = null;
      }, 550);
    }
  };

  const activeAgentId: string | null = useMemo(() => {
    if (!currentStepConfig) return null;
    if (gameState.mode === "SECRET_SERVICE") {
      const spyIdx = gameState.activeSpyIndex ?? 0;
      return (
        gameState.spies?.[spyIdx]?.secretId ?? gameState.detectiveSecretId ?? null
      );
    }
    return currentStepConfig.neighborRole === "red"
      ? gameState.killerSecretId
      : gameState.detectiveSecretId;
  }, [currentStepConfig, gameState]);

  // Все опорные точки радиуса 3×3 (включая открытых патрульных Полиции в режиме «Оцепление»)
  const reachAnchorIds: string[] = useMemo(() => {
    const anchors: string[] = [];
    if (activeAgentId) anchors.push(activeAgentId);
    if (
      gameState.mode === "THIEF_HUNT" &&
      currentStepConfig?.neighborRole === "blue" &&
      gameState.uniformedOfficers?.length
    ) {
      for (const officerId of gameState.uniformedOfficers) {
        if (!anchors.includes(officerId)) {
          anchors.push(officerId);
        }
      }
    }
    return anchors;
  }, [activeAgentId, currentStepConfig?.neighborRole, gameState.mode, gameState.uniformedOfficers]);

  // Карты в руке для шагов розыгрыша улики, смены маски и вызова патруля
  const handCards: Character[] = useMemo(() => {
    if (!currentStepConfig?.handSource) return [];
    const byId = new Map(gameState.board.flat().map((c) => [c.id, c]));
    const ids =
      currentStepConfig.handSource === "DETECTIVE_HAND"
        ? gameState.detectiveHand
        : currentStepConfig.handSource === "KILLER_HAND"
          ? gameState.killerHand ?? []
          : gameState.uniformedOfficers ?? [];

    return ids
      .map((id) => byId.get(id))
      .filter((c): c is Character => Boolean(c));
  }, [
    currentStepConfig?.handSource,
    gameState.board,
    gameState.detectiveHand,
    gameState.killerHand,
    gameState.uniformedOfficers,
  ]);

  const markModuleCompleted = (mod: CanonicalTutorialModule) => {
    soundManager.play("win");
    triggerHaptic("success");
    setCompletedModules((prev) => {
      if (prev.includes(mod)) return prev;
      const updated = [...prev, mod];
      saveTutorialProgress(updated);
      return updated;
    });
  };

  const handleClaimCourseReward = async () => {
    if (claimState === "pending" || rewardClaimed) return;
    soundManager.stopJingles?.();
    if (!reward) return onFinish();
    setClaimState("pending");
    try {
      if (await reward.claim()) {
        markTutorialRewardClaimed(reward.profileId);
        onExit();
        return;
      }
    } catch {
      // Повторный запрос с тем же ID транзакции безопасен.
    }
    setClaimState("failed");
  };

  const startModule = (mod: CanonicalTutorialModule) => {
    soundManager.stopJingles?.();
    soundManager.play("click");
    triggerHaptic("light");
    clearErrorState();
    setCurrentModule(mod);
    setStep(1);
    setSelectedId(null);
    setIsModuleFinished(false);
    setGameState(createTutorialGameState(mod));
  };

  const advanceStep = (nextState: GameState) => {
    if (currentModule === "MENU" || !currentStepConfig) return;
    clearErrorState();
    setSelectedId(null);

    const totalSteps = stepsByModule[currentModule].length;
    if (step >= totalSteps) {
      setGameState(nextState);
      setIsModuleFinished(true);
      markModuleCompleted(currentModule);
      return;
    }

    const nextStepNumber = step + 1;
    const nextConfig = stepsByModule[currentModule][nextStepNumber - 1];

    if (
      nextConfig?.sceneKey === "SPECIAL_SECRET_SERVICE" &&
      currentStepConfig.sceneKey !== "SPECIAL_SECRET_SERVICE"
    ) {
      setGameState(createSpecialSecretServiceState(lang));
    } else if (nextConfig) {
      setGameState({
        ...nextState,
        winner: null,
        currentTurn: nextConfig.activeTurn,
        playerRole: nextConfig.activeTurn,
        activeSpyIndex:
          nextState.mode === "SECRET_SERVICE" ? 0 : nextState.activeSpyIndex,
      });
    } else {
      setGameState(nextState);
    }

    setStep(nextStepNumber);
  };

  const handleShift = (
    type: "ROW" | "COL",
    index: number,
    direction: "FORWARD" | "BACKWARD"
  ) => {
    if (isModuleFinished || !currentStepConfig) return;

    if (isOppositeShift(gameState.lastShift, type, index, direction)) {
      triggerCardError(
        null,
        isEn
          ? "You cannot immediately shift the same line back."
          : "Нельзя сразу сдвинуть ту же линию обратно."
      );
      return;
    }

    if (
      currentStepConfig.actionType !== "SHIFT" ||
      !currentStepConfig.targetShift
    ) {
      triggerCardError(null, currentStepConfig.instruction);
      return;
    }

    const target = currentStepConfig.targetShift;
    if (
      target.type === type &&
      target.index === index &&
      target.direction === direction
    ) {
      const nextBoard = shiftBoard(gameState.board, type, index, direction);
      const nextState: GameState = {
        ...gameState,
        board: nextBoard,
        lastShift: { type, index, direction },
      };
      soundManager.play("slide");
      triggerHaptic("medium");
      advanceStep(nextState);
    } else {
      triggerCardError(null, currentStepConfig.instruction);
    }
  };

  const handleCardClick = (id: string) => {
    if (isModuleFinished || !currentStepConfig) return;

    if (
      currentStepConfig.actionType !== "CARD_ACTION" &&
      currentStepConfig.actionType !== "SELECT_CARD"
    ) {
      triggerCardError(id, currentStepConfig.instruction);
      return;
    }

    // Честная боевая проверка соседства 3×3 через areAdjacent (|dr| <= 1 && |dc| <= 1)
    const isWithin3x3 = reachAnchorIds.some((anchorId) =>
      areAdjacent(gameState.board, anchorId, id)
    );

    if (!isWithin3x3) {
      setSelectedId(null);
      triggerCardError(id, outOfRangeHint);
      return;
    }

    const allowed = currentStepConfig.allowedCardIds || [];
    if (allowed.includes(id)) {
      clearErrorState();
      setSelectedId(id);
      soundManager.play("confirm");
      triggerHaptic("success");
      if (currentStepConfig.actionType === "SELECT_CARD") {
        advanceStep(gameState);
      }
    } else {
      setSelectedId(null);
      triggerCardError(id, currentStepConfig.instruction);
    }
  };

  const handleActionButtonClick = () => {
    if (isModuleFinished || !currentStepConfig) return;
    const actionKey = currentStepConfig.buttonActionKey;

    switch (actionKey) {
      case "EXONERATE": {
        if (!selectedId) return;
        const next = exonerateFromHand(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(
            selectedId,
            isEn
              ? "This card is not in the Operative's clue hand"
              : "Эта карта отсутствует в руке улик Оперативника"
          );
          return;
        }
        soundManager.play("radar");
        triggerHaptic("medium");
        advanceStep(next);
        break;
      }

      case "ARREST": {
        if (!selectedId) return;
        const next = accuseCharacter(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(selectedId, outOfRangeHint);
          return;
        }
        soundManager.play("arrest");
        triggerHaptic("success");
        advanceStep(next);
        break;
      }

      case "KILL": {
        if (!selectedId) return;
        const next = killCharacter(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(selectedId, outOfRangeHint);
          return;
        }
        soundManager.play("kill");
        triggerHaptic("heavy");
        advanceStep(next);
        break;
      }

      case "CLEANUP": {
        const next = cleanupDeadCharacters(gameState);
        if (next === gameState) {
          triggerCardError(
            null,
            isEn
              ? "There are no eliminated characters on the board to clean up"
              : "На поле нет выбывших жителей для уплотнения"
          );
          return;
        }
        soundManager.play("slide");
        triggerHaptic("medium");
        advanceStep(next);
        break;
      }

      case "ESCAPE": {
        const next = escapeManiac(gameState);
        if (
          next === gameState ||
          next.killerSecretId === gameState.killerSecretId
        ) {
          triggerCardError(
            null,
            isEn
              ? "No reserve masks available to escape"
              : "В резерве нет доступных масок для побега"
          );
          return;
        }
        soundManager.play("disguise");
        triggerHaptic("success");
        advanceStep(next);
        break;
      }

      case "ROB": {
        if (!selectedId) return;
        const next = robNeighbor(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(selectedId, outOfRangeHint);
          return;
        }
        soundManager.play("steal");
        triggerHaptic("success");
        advanceStep(next);
        break;
      }

      case "FAST_DISGUISE": {
        if (!selectedId) return;
        const next = fastDisguise(gameState, selectedId);
        if (next === gameState || next.killerSecretId !== selectedId) {
          triggerCardError(
            selectedId,
            isEn
              ? "Selected mask is not available in hand"
              : "Выбранная маска недоступна в руке"
          );
          return;
        }
        soundManager.play("disguise");
        triggerHaptic("success");
        advanceStep(next);
        break;
      }

      case "SWEAR_IN_OFFICER": {
        if (!selectedId) return;
        const next = swearInOfficer(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(
            selectedId,
            isEn
              ? "Select an active patrol officer"
              : "Выберите действующего патрульного офицера"
          );
          return;
        }
        soundManager.play("patrol");
        triggerHaptic("medium");
        advanceStep(next);
        break;
      }

      case "INTERROGATE": {
        if (!selectedId) return;
        const next = spyInterrogate(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(selectedId, outOfRangeHint);
          return;
        }
        soundManager.play("radar");
        triggerHaptic("medium");
        advanceStep(next);
        break;
      }

      case "EXPOSE_SPY": {
        if (!selectedId) return;
        const next = spyCatch(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(selectedId, outOfRangeHint);
          return;
        }
        soundManager.play("arrest");
        triggerHaptic("success");
        advanceStep(next);
        break;
      }

      default:
        break;
    }
  };

  const handleFinishCurrentModule = () => {
    soundManager.stopJingles?.();
    soundManager.play("confirm");
    clearErrorState();
    setCurrentModule("MENU");
    setIsModuleFinished(false);
    setStep(1);
    setSelectedId(null);
  };

  const isActionEnabled = useMemo(() => {
    if (!currentStepConfig) return false;
    if (currentStepConfig.actionType === "ACTION_BUTTON") return true;
    if (currentStepConfig.actionType === "CARD_ACTION") {
      return Boolean(
        selectedId &&
          currentStepConfig.allowedCardIds &&
          currentStepConfig.allowedCardIds.includes(selectedId)
      );
    }
    return false;
  }, [currentStepConfig, selectedId]);

  // Наглядный сигнал радара 3×3 из реального GameState
  const radarSignal = useMemo((): {
    text: string | null;
    tone: "law" | "threat" | null;
  } => {
    if (gameState.lastSpyInterrogation) {
      const names = gameState.lastSpyInterrogation.raisedHandsPlayerNames;
      if (names.length > 0) {
        return {
          text: isEn ? `3×3 Contact: ${names.join(", ")}` : `Контакт 3×3: ${names.join(", ")}`,
          tone: "threat",
        };
      }
      return { text: isEn ? "3×3 Radar: sector clear" : "Радар 3×3: сектор чист", tone: "law" };
    }
    if (gameState.lastInterrogation) {
      return gameState.lastInterrogation.isNear
        ? { text: isEn ? "3×3 Radar: threat nearby" : "Радар 3×3: угроза рядом", tone: "threat" }
        : { text: isEn ? "3×3 Radar: sector clear" : "Радар 3×3: сектор чист", tone: "law" };
    }
    return { text: null, tone: null };
  }, [gameState.lastInterrogation, gameState.lastSpyInterrogation, isEn]);

  const radarTargetId = gameState.interrogationRadar?.targetId ?? null;
  const radarCellIds = useMemo(() => {
    if (!radarTargetId) return [];
    return [
      radarTargetId,
      ...getAdjacentCharacters(gameState.board, radarTargetId).map((c) => c.id),
    ];
  }, [gameState.board, radarTargetId]);

  if (currentModule === "MENU") {
    return (
      <TutorialMenuView
        completedModules={completedModules}
        isRewardClaimed={rewardClaimed}
        claimState={claimState}
        onStartModule={startModule}
        onExit={onExit}
        onFinish={handleClaimCourseReward}
      />
    );
  }

  const activeModuleMeta = modulesList.find(
    (m) => m.id === currentModule
  );
  const totalSteps = stepsByModule[currentModule].length;
  const neighborRole = currentStepConfig?.neighborRole || "blue";
  const isThreatStep = neighborRole === "red";
  // Жёсткая фиксация геометрии: дорожки под стрелки сдвига всегда зарезервированы одинаково,
  // чтобы поле никогда не сжималось и не прыгало между шагами SHIFT и CARD_ACTION.
  const isShiftStep = !isModuleFinished && currentStepConfig?.actionType === "SHIFT";
  const boardLayout = [
    "[&_.match-board]:!aspect-square",
    "[&_.match-board]:!grid-cols-[44px_minmax(0,1fr)_44px] [&_.match-board]:!grid-rows-[44px_minmax(0,1fr)_44px]",
    isShiftStep
      ? ""
      : "[&_button[data-testid^=col-]]:opacity-20 [&_button[data-testid^=col-]]:pointer-events-none [&_button[data-testid^=row-]]:opacity-20 [&_button[data-testid^=row-]]:pointer-events-none",
  ]
    .filter(Boolean)
    .join(" ");
  const shouldDimUnreachable =
    !isModuleFinished &&
    (currentStepConfig?.actionType === "CARD_ACTION" ||
      currentStepConfig?.actionType === "SELECT_CARD");

  return (
    <div
      className={`fixed inset-0 z-50 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] h-[100dvh] w-full bg-background-main ${
        isThreatStep
          ? "neo-controller-atmosphere-threat"
          : "neo-controller-atmosphere-law"
      } flex flex-col overflow-hidden [@media(max-height:500px)_and_(orientation:landscape)]:grid [@media(max-height:500px)_and_(orientation:landscape)]:grid-cols-[minmax(0,1fr)_min(100dvh,60vw)] [@media(max-height:500px)_and_(orientation:landscape)]:grid-rows-[auto_auto_1fr_auto] select-none font-sans text-zinc-100`}
    >
      {/* Слот 1: Компактная шапка урока фиксированной высоты */}
      <header className="shrink-0 min-h-[56px] flex items-center justify-between gap-2.5 px-3 sm:px-4 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1 border-b border-border-subtle bg-background-panel/90 shadow-neo-status z-header">
        <Button
          ref={lessonBackRef}
          variant="secondary"
          onClick={() => {
            soundManager.stopJingles?.();
            clearErrorState();
            setCurrentModule("MENU");
          }}
          aria-label={isEn ? "Back to Main Menu" : "В главное меню"}
          className="!w-11 !h-11 !min-h-[44px] !p-0 shrink-0 touch-manipulation"
        >
          <Icons.ChevronLeft className="w-5 h-5" />
        </Button>

        <div className="flex-1 min-w-0 flex flex-col items-center gap-1 text-center">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 leading-tight">
            <span className="text-[11px] font-mono text-blue-400 uppercase tracking-widest font-bold">
              {activeModuleMeta?.caseNumber}
            </span>
            <h2 className="font-display text-xs sm:text-sm font-bold tracking-wider text-zinc-100 uppercase whitespace-normal break-words">
              {activeModuleMeta?.title}
            </h2>
          </div>
        </div>

        <div className="shrink-0 flex items-center justify-end">
          <Badge
            variant={isThreatStep ? "threat" : "law"}
            pill
            className="!text-[11px] px-2.5 py-1 whitespace-nowrap"
          >
            {isEn ? `Step ${step}/${totalSteps}` : `Шаг ${step}/${totalSteps}`}
          </Badge>
        </div>
      </header>

      {/* Слот 2: Карточка-планшет инструктора */}
      {currentStepConfig && (
        <TutorialGuidePanel
          stepConfig={currentStepConfig}
          errorHint={errorHint}
          isModuleFinished={isModuleFinished}
          radarSignalText={radarSignal.text}
          radarSignalTone={radarSignal.tone}
        />
      )}

      {/* Слот 3: Игровое поле по центру (единая сетка 5×5 с основным матчем) */}
      <div className={`tutorial-board ${boardLayout} match-board-slot col-start-2 row-start-1 row-span-4 min-w-0 flex-1 min-h-0 flex items-center justify-center relative overflow-hidden p-0 sm:p-2`}>
        <GameBoard
          mode={gameState.mode}
          board={gameState.board}
          sharedShiftGrid={true}
          showLastShiftTrail={true}
          lastShift={gameState.lastShift}
          blockedShift={gameState.blockedShift}
          highlightedArrowId={
            !isModuleFinished ? currentStepConfig?.highlightedArrowId || null : null
          }
          myCharacterId={activeAgentId}
          showKillerHints={Boolean(activeAgentId && neighborRole === "red")}
          killerSecretId={neighborRole === "red" ? activeAgentId : null}
          showDetectiveHints={Boolean(activeAgentId && neighborRole === "blue")}
          detectiveSecretId={neighborRole === "blue" ? activeAgentId : null}
          uniformedOfficerIds={
            gameState.mode === "THIEF_HUNT" ? gameState.uniformedOfficers : []
          }
          lastRobbedId={gameState.lastRobbedId}
          selectedCharacterId={selectedId}
          targetVictimId={
            gameState.mode === "MANIAC_VS_OPERATIVE" && isThreatStep
              ? gameState.victimList?.[0] ?? null
              : null
          }
          radarTargetId={radarTargetId}
          radarCellIds={radarCellIds}
          radarColorClass={
            isThreatStep
              ? "border-rose-600 ring-2 ring-rose-500/70"
              : "border-blue-600 ring-2 ring-blue-500/70"
          }
          errorCardId={errorCardId}
          dimUnreachableCells={shouldDimUnreachable}
          myRoleColor={neighborRole}
          onShift={handleShift}
          onSelectCharacter={handleCardClick}
          onCardClick={handleCardClick}
        />
      </div>

      {/* Слот 4: Нижняя панель действий и компактная рука карт в Thumb Zone */}
      {currentStepConfig && (
        <TutorialActionBar
          stepConfig={currentStepConfig}
          isActionEnabled={isActionEnabled}
          isModuleFinished={isModuleFinished}
          handCards={handCards}
          onSelectHandCard={handleCardClick}
          onActionButtonClick={handleActionButtonClick}
          onFinishModuleClick={handleFinishCurrentModule}
        />
      )}
    </div>
  );
};
