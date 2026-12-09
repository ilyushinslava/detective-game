import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { GameBoard } from "./GameBoard";
import { shiftBoard } from "../utils/gameLogic";
import { soundManager } from "../utils/audio";
import { triggerHaptic } from "../utils/haptics";
import type { Character, LastShift } from "../types/game";
import { getCharacterPortraitPath } from "../constants/characterImages";
import { Badge, Button, Card, Icons } from "./ui";
import {
  type TutorialModule,
  type CanonicalTutorialModule,
  type TutorialStepConfig,
  getInitialBoard,
  TUTORIAL_STEPS_CONFIG,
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
  useEffect(() => {
    lessonBackRef.current?.focus();
  }, [currentModule]);

  // При входе и выходе из обучения гарантированно останавливаем фоновые треки и длинные джинглы
  useEffect(() => {
    soundManager.stopAmbient?.();
    soundManager.stopJingles?.();
    return () => {
      soundManager.stopJingles?.();
    };
  }, []);
  const [step, setStep] = useState<number>(1);
  const [board, setBoard] = useState<Character[][]>(() => getInitialBoard("MENU"));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastShift, setLastShift] = useState<LastShift | null>(null);
  const [isModuleFinished, setIsModuleFinished] = useState<boolean>(false);
  const [isDisguiseModalOpen, setIsDisguiseModalOpen] = useState<boolean>(false);
  const [patrolId, setPatrolId] = useState<string | null>(null);

  const [completedModules, setCompletedModules] = useState<CanonicalTutorialModule[]>(
    () => loadAndMigrateTutorialProgress()
  );

  const [rewardClaimed, setRewardClaimed] = useState<boolean>(() =>
    isTutorialRewardClaimed()
  );

  const currentStepConfig: TutorialStepConfig | null = useMemo(() => {
    if (currentModule === "MENU") return null;
    const steps = TUTORIAL_STEPS_CONFIG[currentModule];
    if (!steps) return null;
    return steps[step - 1] || steps[steps.length - 1];
  }, [currentModule, step]);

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
    setCurrentModule(mod);
    setStep(1);
    setSelectedId(null);
    setLastShift(null);
    setIsModuleFinished(false);
    setIsDisguiseModalOpen(false);
    setPatrolId(null);
    setBoard(getInitialBoard(mod));
  };

  const advanceStep = () => {
    if (currentModule === "MENU" || !currentStepConfig) return;
    const totalSteps = currentStepConfig.totalSteps;
    if (step >= totalSteps) {
      setIsModuleFinished(true);
      markModuleCompleted(currentModule);
    } else {
      setStep((prev) => prev + 1);
      setSelectedId(null);
    }
  };

  const handleShift = (
    type: "ROW" | "COL",
    index: number,
    direction: "FORWARD" | "BACKWARD"
  ) => {
    if (!currentStepConfig) return;
    if (currentStepConfig.actionType !== "SHIFT" || !currentStepConfig.targetShift) {
      soundManager.play("error");
      triggerHaptic("error");
      return;
    }

    const target = currentStepConfig.targetShift;
    if (
      target.type === type &&
      target.index === index &&
      target.direction === direction
    ) {
      const nextBoard = shiftBoard(board, type, index, direction);
      setBoard(nextBoard);
      setLastShift({ type, index, direction });
      soundManager.play("slide");
      triggerHaptic("medium");
      advanceStep();
    } else {
      soundManager.play("error");
      triggerHaptic("error");
    }
  };

  const handleCardClick = (id: string) => {
    if (!currentStepConfig) return;
    if (
      currentStepConfig.actionType === "CARD_ACTION" ||
      currentStepConfig.actionType === "SELECT_CARD"
    ) {
      const allowed = currentStepConfig.allowedCardIds || [];
      if (allowed.includes(id)) {
        setSelectedId(id);
        soundManager.play("confirm");
        triggerHaptic("success");
        if (currentStepConfig.actionType === "SELECT_CARD") {
          advanceStep();
        }
      } else {
        soundManager.play("error");
        triggerHaptic("error");
      }
    }
  };

  const handleActionButtonClick = () => {
    if (!currentStepConfig) return;
    const actionKey = currentStepConfig.buttonActionKey;

    switch (actionKey) {
      case "KILL": {
        // Убиваем Елену Соколову c3
        setBoard((prev) =>
          prev.map((row) =>
            row.map((c) => (c.id === "c3" ? { ...c, isAlive: false } : c))
          )
        );
        soundManager.play("kill");
        triggerHaptic("heavy");
        advanceStep();
        break;
      }
      case "CLEANUP": {
        // Зачистка: уплотняем живых наверх, выбывших вниз
        const allChars = board.flat();
        const alive = allChars.filter((c) => c.isAlive);
        const dead = allChars.filter((c) => !c.isAlive);
        const rearranged = [...alive, ...dead];
        const newBoard: Character[][] = [];
        for (let r = 0; r < 5; r++) {
          newBoard.push(rearranged.slice(r * 5, r * 5 + 5));
        }
        setBoard(newBoard);
        soundManager.play("slide");
        triggerHaptic("medium");
        advanceStep();
        break;
      }
      case "EXONERATE": {
        // Проверка алиби Марии Климовой c13
        setBoard((prev) =>
          prev.map((row) =>
            row.map((c) => (c.id === "c13" ? { ...c, isExonerated: true } : c))
          )
        );
        soundManager.play("radar");
        triggerHaptic("medium");
        advanceStep();
        break;
      }
      case "ARREST": {
        soundManager.play("arrest");
        triggerHaptic("success");
        advanceStep();
        break;
      }
      case "ROB": {
        // Кража у Анны Мороз c5
        setBoard((prev) =>
          prev.map((row) =>
            row.map((c) => (c.id === "c5" ? { ...c, isRobbed: true } : c))
          )
        );
        soundManager.play("steal");
        triggerHaptic("success");
        advanceStep();
        break;
      }
      case "DISGUISE": {
        setIsDisguiseModalOpen(true);
        break;
      }
      case "PATROL_CALL": {
        // Патрульный выставляется на клетку рядом с Софией Романовой
        setPatrolId("c16");
        // Переставляем c16 на [1][3] (индекс 8)
        setBoard((prev) => {
          const flat = prev.flat();
          const pIdx = flat.findIndex((c) => c.id === "c16");
          if (pIdx !== -1 && pIdx !== 8) {
            const temp = flat[8];
            flat[8] = { ...flat[pIdx], isExonerated: true };
            flat[pIdx] = temp;
          }
          const res: Character[][] = [];
          for (let r = 0; r < 5; r++) res.push(flat.slice(r * 5, r * 5 + 5));
          return res;
        });
        soundManager.play("patrol");
        triggerHaptic("medium");
        advanceStep();
        break;
      }
      case "INTERROGATE": {
        soundManager.play("radar");
        triggerHaptic("medium");
        advanceStep();
        break;
      }
      case "EXPOSE_SPY": {
        soundManager.play("arrest");
        triggerHaptic("success");
        advanceStep();
        break;
      }
      default:
        advanceStep();
        break;
    }
  };

  const handleConfirmDisguise = (_chosenChar: Character) => {
    soundManager.play("disguise");
    triggerHaptic("success");
    setIsDisguiseModalOpen(false);
    advanceStep();
  };

  const handleFinishCurrentModule = () => {
    soundManager.stopJingles?.();
    soundManager.play("confirm");
    setCurrentModule("MENU");
    setIsModuleFinished(false);
    setStep(1);
    setSelectedId(null);
  };

  // Кнопка действия активна, если ACTION_BUTTON или если для CARD_ACTION выбрана целевая карта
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

  const moduleTitles: Record<CanonicalTutorialModule, string> = {
    MANIAC: "1. Почерк убийцы",
    THIEF: "2. Оцепление",
    SECRET_SERVICE: "3. Директива «Ноль»",
  };

  const moduleCaseNumbers: Record<CanonicalTutorialModule, string> = {
    MANIAC: "ДЕЛО №01",
    THIEF: "ДЕЛО №02",
    SECRET_SERVICE: "ДЕЛО №03",
  };

  const totalSteps = currentStepConfig?.totalSteps || 1;
  const neighborCenterId = currentStepConfig?.highlightNeighborCenterId || null;
  const neighborRole = currentStepConfig?.neighborRole || "blue";
  const isThreatStep = neighborRole === "red";

  return (
    <div
      className={`fixed inset-0 z-curtain h-[100dvh] w-full bg-background-main ${
        isThreatStep ? "neo-controller-atmosphere-threat" : "neo-controller-atmosphere-law"
      } flex flex-col justify-between overflow-hidden select-none font-sans text-zinc-100`}
    >
      {/* Слот 1: Компактная шапка урока с номером дела, шкалой шагов и выходом */}
      <header className="shrink-0 flex items-center justify-between gap-2.5 px-3 sm:px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 border-b border-border-subtle bg-background-panel/90 shadow-neo-status z-header">
        <Button
          ref={lessonBackRef}
          variant="secondary"
          onClick={() => {
            soundManager.stopJingles?.();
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
              {moduleCaseNumbers[currentModule]}
            </span>
            <h2 className="font-display text-xs sm:text-sm font-bold tracking-wider text-zinc-100 uppercase whitespace-normal break-words">
              {moduleTitles[currentModule]}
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
        <TutorialGuidePanel stepConfig={currentStepConfig} />
      )}

      {/* Слот 3: Игровое поле по центру (единая сетка с основным матчем) */}
      <div className="tutorial-board match-board-slot flex-1 min-h-0 flex items-center justify-center p-1.5 sm:p-3 relative overflow-hidden">
        <GameBoard
          mode={
            currentModule === "MANIAC"
              ? "MANIAC_VS_OPERATIVE"
              : currentModule === "THIEF"
                ? "THIEF_HUNT"
                : "SECRET_SERVICE"
          }
          board={board}
          sharedShiftGrid={true}
          showLastShiftTrail={true}
          lastShift={lastShift}
          blockedShift={
            currentStepConfig?.step === 2 && lastShift
              ? { type: lastShift.type, index: lastShift.index }
              : null
          }
          highlightedArrowId={currentStepConfig?.highlightedArrowId || null}
          myCharacterId={currentStepConfig?.myCharacterId || null}
          showKillerHints={Boolean(neighborCenterId && neighborRole === "red")}
          killerSecretId={neighborRole === "red" ? neighborCenterId : null}
          showDetectiveHints={Boolean(neighborCenterId && neighborRole === "blue")}
          detectiveSecretId={neighborRole === "blue" ? neighborCenterId : null}
          uniformedOfficerIds={patrolId ? [patrolId] : []}
          selectedCharacterId={selectedId || currentStepConfig?.targetCardId || null}
          targetVictimId={currentStepConfig?.targetCardId || undefined}
          radarTargetId={currentStepConfig?.radarTargetId || undefined}
          radarColorClass={
            isThreatStep
              ? "border-rose-600 ring-2 ring-rose-500/70"
              : "border-blue-600 ring-2 ring-blue-500/70"
          }
          myRoleColor={neighborRole}
          alibiIds={currentStepConfig?.alibiCardIds || []}
          onShift={handleShift}
          onSelectCharacter={handleCardClick}
          onCardClick={handleCardClick}
        />
      </div>

      {/* Слот 4: Нижняя панель действий в Thumb Zone */}
      {currentStepConfig && (
        <TutorialActionBar
          stepConfig={currentStepConfig}
          isActionEnabled={isActionEnabled}
          isModuleFinished={isModuleFinished}
          onActionButtonClick={handleActionButtonClick}
          onFinishModuleClick={handleFinishCurrentModule}
        />
      )}

      {/* Модальное окно смены маски */}
      <AnimatePresence>
        {isDisguiseModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-modal flex items-center justify-center p-4 bg-neo-scrim/85 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm"
            >
              <Card
                variant="accent"
                className="neo-panel w-full p-5 flex flex-col gap-4"
              >
                <div className="flex flex-col items-center gap-1.5 text-center">
                  <Badge variant="law" pill className="!text-[11px]">
                    Конспирация
                  </Badge>
                  <h3 className="font-display text-lg font-bold text-white uppercase tracking-wider leading-tight">
                    Новая маска: София Романова
                  </h3>
                  <p className="text-xs text-zinc-300 font-sans leading-relaxed m-0">
                    Примите новую тайную личность, чтобы полиция потеряла ваш след в городе.
                  </p>
                </div>

                <div className="flex items-center justify-center py-1">
                  <div className="w-20 h-20 rounded-neo-control overflow-hidden border-2 border-blue-500/80 shadow-neo-card">
                    <img
                      src={getCharacterPortraitPath("c7")}
                      alt="София Романова"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <Button
                  variant="law"
                  fullWidth
                  onClick={() =>
                    handleConfirmDisguise(
                      board.flat().find((c) => c.id === "c7") || board[0][0]
                    )
                  }
                  className="min-h-[44px] text-xs font-bold tracking-wider uppercase touch-manipulation"
                >
                  Подтвердить маску
                </Button>
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
