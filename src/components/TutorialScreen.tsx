import React, { useEffect, useMemo, useRef, useState } from "react";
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
  OUT_OF_RANGE_3X3_HINT,
  createTutorialGameState,
  createSpecialSecretServiceState,
  TUTORIAL_STEPS_CONFIG,
  TUTORIAL_MODULES_LIST,
  loadAndMigrateTutorialProgress,
  saveTutorialProgress,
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

  const [completedModules, setCompletedModules] = useState<
    CanonicalTutorialModule[]
  >(() => loadAndMigrateTutorialProgress());

  const [rewardClaimed, setRewardClaimed] = useState<boolean>(() =>
    isTutorialRewardClaimed()
  );

  const currentStepConfig: TutorialStepConfig | null = useMemo(() => {
    if (currentModule === "MENU") return null;
    const steps = TUTORIAL_STEPS_CONFIG[currentModule];
    if (!steps) return null;
    return steps[step - 1] || steps[steps.length - 1];
  }, [currentModule, step]);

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

  const handleClaimCourseReward = () => {
    soundManager.stopJingles?.();
    markTutorialRewardClaimed();
    setRewardClaimed(true);
    onFinish();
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

    const totalSteps = currentStepConfig.totalSteps;
    if (step >= totalSteps) {
      setGameState(nextState);
      setIsModuleFinished(true);
      markModuleCompleted(currentModule);
      return;
    }

    const nextStepNumber = step + 1;
    const nextConfig = TUTORIAL_STEPS_CONFIG[currentModule][nextStepNumber - 1];

    if (
      nextConfig?.sceneKey === "SPECIAL_SECRET_SERVICE" &&
      currentStepConfig.sceneKey !== "SPECIAL_SECRET_SERVICE"
    ) {
      setGameState(createSpecialSecretServiceState());
    } else if (nextConfig) {
      setGameState({
        ...nextState,
        winner: null,
        currentTurn: nextConfig.activeTurn,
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
        "Обратный сдвиг той же линии заблокирован правилом ⊘ Anti-Undo"
      );
      return;
    }

    if (
      currentStepConfig.actionType !== "SHIFT" ||
      !currentStepConfig.targetShift
    ) {
      triggerCardError(
        null,
        currentStepConfig.hintMessage || "На этом шаге сдвиг улиц не требуется"
      );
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
      triggerCardError(
        null,
        currentStepConfig.hintMessage || "Нажмите на подсвеченную стрелку сдвига"
      );
    }
  };

  const handleCardClick = (id: string) => {
    if (isModuleFinished || !currentStepConfig) return;

    if (
      currentStepConfig.actionType !== "CARD_ACTION" &&
      currentStepConfig.actionType !== "SELECT_CARD"
    ) {
      triggerCardError(
        id,
        currentStepConfig.hintMessage || "Выполните действие текущего шага"
      );
      return;
    }

    // Честная боевая проверка соседства 3×3 через areAdjacent (|dr| <= 1 && |dc| <= 1)
    const isWithin3x3 = reachAnchorIds.some((anchorId) =>
      areAdjacent(gameState.board, anchorId, id)
    );

    if (!isWithin3x3) {
      setSelectedId(null);
      triggerCardError(id, OUT_OF_RANGE_3X3_HINT);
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
      triggerCardError(
        id,
        currentStepConfig.hintMessage ||
          "Выберите целевого персонажа согласно инструкции шага"
      );
    }
  };

  const handleSelectHandCard = (id: string) => {
    if (isModuleFinished || !currentStepConfig) return;

    const isWithin3x3 = reachAnchorIds.some((anchorId) =>
      areAdjacent(gameState.board, anchorId, id)
    );
    if (!isWithin3x3) {
      setSelectedId(null);
      triggerCardError(id, OUT_OF_RANGE_3X3_HINT);
      return;
    }

    const allowed = currentStepConfig.allowedCardIds || [];
    if (allowed.includes(id)) {
      clearErrorState();
      setSelectedId(id);
      soundManager.play("confirm");
      triggerHaptic("success");
    } else {
      setSelectedId(null);
      triggerCardError(
        id,
        currentStepConfig.hintMessage || "Выберите целевую карту из руки"
      );
    }
  };

  const handleActionButtonClick = () => {
    if (isModuleFinished || !currentStepConfig) return;
    const actionKey = currentStepConfig.buttonActionKey;

    switch (actionKey) {
      case "CHECK_NEIGHBOR": {
        if (
          !selectedId ||
          !reachAnchorIds.some((anchorId) =>
            areAdjacent(gameState.board, anchorId, selectedId)
          )
        ) {
          triggerCardError(selectedId, OUT_OF_RANGE_3X3_HINT);
          return;
        }
        const next = accuseCharacter(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(selectedId, OUT_OF_RANGE_3X3_HINT);
          return;
        }
        soundManager.play("confirm");
        triggerHaptic("success");
        advanceStep(next);
        break;
      }

      case "EXONERATE": {
        if (!selectedId) return;
        const next = exonerateFromHand(gameState, selectedId);
        if (next === gameState) {
          triggerCardError(
            selectedId,
            "Эта карта отсутствует в руке улик Оперативника"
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
          triggerCardError(selectedId, OUT_OF_RANGE_3X3_HINT);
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
          triggerCardError(selectedId, OUT_OF_RANGE_3X3_HINT);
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
          triggerCardError(null, "На поле нет выбывших жителей для уплотнения");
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
          triggerCardError(null, "В резерве нет доступных масок для побега");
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
          triggerCardError(selectedId, OUT_OF_RANGE_3X3_HINT);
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
          triggerCardError(selectedId, "Выбранная маска недоступна в руке");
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
          triggerCardError(selectedId, "Выберите действующего патрульного офицера");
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
          triggerCardError(selectedId, OUT_OF_RANGE_3X3_HINT);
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
          triggerCardError(selectedId, OUT_OF_RANGE_3X3_HINT);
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
          text: `Контакт 3×3: ${names.join(", ")}`,
          tone: "threat",
        };
      }
      return { text: "Радар 3×3: сектор чист", tone: "law" };
    }
    if (gameState.lastInterrogation) {
      return gameState.lastInterrogation.isNear
        ? { text: "Радар 3×3: угроза рядом", tone: "threat" }
        : { text: "Радар 3×3: сектор чист", tone: "law" };
    }
    return { text: null, tone: null };
  }, [gameState.lastInterrogation, gameState.lastSpyInterrogation]);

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
        onStartModule={startModule}
        onExit={onExit}
        onFinish={handleClaimCourseReward}
      />
    );
  }

  const activeModuleMeta = TUTORIAL_MODULES_LIST.find(
    (m) => m.id === currentModule
  );
  const totalSteps = currentStepConfig?.totalSteps || 1;
  const neighborRole = currentStepConfig?.neighborRole || "blue";
  const isThreatStep = neighborRole === "red";
  const shouldDimUnreachable =
    !isModuleFinished &&
    (currentStepConfig?.actionType === "CARD_ACTION" ||
      currentStepConfig?.actionType === "SELECT_CARD");

  return (
    <div
      className={`fixed inset-0 z-curtain h-[100dvh] w-full bg-background-main ${
        isThreatStep
          ? "neo-controller-atmosphere-threat"
          : "neo-controller-atmosphere-law"
      } flex flex-col justify-between overflow-hidden select-none font-sans text-zinc-100`}
    >
      {/* Слот 1: Компактная шапка урока с номером дела, шкалой шагов и выходом */}
      <header className="shrink-0 flex items-center justify-between gap-2.5 px-3 sm:px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2 border-b border-border-subtle bg-background-panel/90 shadow-neo-status z-header">
        <Button
          ref={lessonBackRef}
          variant="secondary"
          onClick={() => {
            soundManager.stopJingles?.();
            clearErrorState();
            setCurrentModule("MENU");
          }}
          aria-label="В главное меню"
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

          <div
            className="w-full max-w-[200px] sm:max-w-[260px] flex items-center gap-1"
            aria-hidden="true"
          >
            {Array.from({ length: totalSteps }, (_, idx) => {
              const stepIdx = idx + 1;
              const isPassed = isModuleFinished || stepIdx <= step;
              return (
                <span
                  key={stepIdx}
                  className={`h-1.5 flex-1 rounded-neo-pill transition-colors duration-200 ${
                    isPassed
                      ? isThreatStep && stepIdx === step && !isModuleFinished
                        ? "bg-rose-600"
                        : "bg-blue-600"
                      : "bg-white/10"
                  }`}
                />
              );
            })}
          </div>
        </div>

        <div className="shrink-0 flex items-center justify-end">
          <Badge
            variant={isThreatStep ? "threat" : "law"}
            pill
            className="!text-[11px] px-2.5 py-1 whitespace-nowrap"
          >
            Шаг {step} из {totalSteps}
          </Badge>
        </div>
      </header>

      {/* Слот 2: Карточка-планшет инструктора */}
      {currentStepConfig && (
        <TutorialGuidePanel
          stepConfig={currentStepConfig}
          radarSignalText={radarSignal.text}
          radarSignalTone={radarSignal.tone}
        />
      )}

      {/* Слот 3: Игровое поле по центру (единая сетка 5×5 с основным матчем) */}
      <div className="tutorial-board match-board-slot flex-1 min-h-0 flex items-center justify-center p-1 sm:p-2.5 relative overflow-hidden">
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
          selectedCardId={selectedId}
          errorHint={errorHint}
          onSelectHandCard={handleSelectHandCard}
          onActionButtonClick={handleActionButtonClick}
          onFinishModuleClick={handleFinishCurrentModule}
        />
      )}
    </div>
  );
};
