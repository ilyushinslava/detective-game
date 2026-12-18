import React from "react";
import type { Character, GameState } from "../../types/game";
import { ArchiveState } from "../ui/ArchiveState";

export interface TargetAction {
  id: string;
  label: string;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
  onClick: () => void;
}

export interface GameActionButtonsProps {
  gameState: GameState;
  targetActions: TargetAction[];
  cleanupAction?: {
    disabled?: boolean;
    disabledReason?: string;
    onClick: () => void;
  } | null;
  isCleanupAvailable: boolean;
  isDetectiveView: boolean;
  isHumanTurn?: boolean;
  selectedCharacter: Character | null;
  setIsHandSheetOpen: (open: boolean) => void;
  layout?: "horizontal" | "grid";
}

const ACTION_BTN_TYPOGRAPHY =
  "font-sans font-black text-[11px] sm:text-xs uppercase tracking-tight sm:tracking-wider";

export const GameActionButtons: React.FC<GameActionButtonsProps> = ({
  gameState,
  targetActions,
  cleanupAction,
  isCleanupAvailable,
  isDetectiveView,
  isHumanTurn = true,
  selectedCharacter,
  setIsHandSheetOpen,
  layout = "horizontal",
}) => {
  const showDossier =
    gameState.mode === "MANIAC_VS_OPERATIVE" &&
    isDetectiveView;
  const showCleanup = Boolean(cleanupAction && isCleanupAvailable);
  const totalButtons = targetActions.length + (showDossier ? 1 : 0) + (showCleanup ? 1 : 0);

  const containerClass =
    layout === "grid"
      ? totalButtons <= 1
        ? "grid grid-cols-1 gap-2 w-full auto-rows-fr items-stretch"
        : "grid grid-cols-2 gap-2 w-full auto-rows-fr items-stretch"
      : totalButtons <= 1
        ? "grid grid-cols-1 gap-2 w-full auto-rows-fr items-stretch"
        : totalButtons === 2
          ? "grid grid-cols-2 gap-2 w-full auto-rows-fr items-stretch"
          : "grid grid-cols-2 sm:grid-cols-3 gap-2 w-full auto-rows-fr items-stretch";

  const getColSpan = (index: number) => {
    if (totalButtons <= 2) return "";
    if (layout === "grid") {
      return totalButtons % 2 === 1 && index === totalButtons - 1 ? "col-span-2" : "";
    }
    if (totalButtons % 2 === 1 && index === totalButtons - 1) {
      return "col-span-2 sm:col-span-1";
    }
    return "";
  };

  let itemIndex = 0;

  return (
    <div className={containerClass}>
      {targetActions.map((action) => {
        const idx = itemIndex++;
        const isRed = action.id === "kill_basic" || action.id === "capture_spy";
        const isAmber = action.id === "rob_basic";
        const isBlue =
          action.id === "accuse_basic" ||
          action.id === "patrol_call" ||
          action.id === "interrogate_spy";
        const isDisguise =
          action.id === "disguise_skhvatka" ||
          action.id === "escape_maniac" ||
          action.id === "disguise_thief" ||
          action.id === "DISGUISE" ||
          action.id === "FAST_DISGUISE" ||
          action.id.includes("disguise") ||
          action.id.includes("escape");

        const colorClasses = isRed
          ? "neo-button-danger"
          : isBlue
          ? "neo-button-primary"
          : isAmber
          ? "neo-button-reward text-amber-100"
          : isDisguise
          ? "neo-button-secondary"
          : "neo-button-primary";

        const resolvedDisabledReason = action.disabled
          ? action.disabledReason ??
            (gameState.winner
              ? "Матч завершён"
              : !isHumanTurn
                ? "Ход соперника"
                : !selectedCharacter
                  ? "Выберите цель"
                  : undefined)
          : undefined;

        return (
          <button
            key={action.id}
            type="button"
            onClick={action.onClick}
            disabled={action.disabled}
            title={resolvedDisabledReason}
            className={`neo-control w-full h-full min-w-0 min-h-[52px] px-2.5 py-1.5 ${ACTION_BTN_TYPOGRAPHY} flex items-center justify-center gap-2 cursor-pointer select-none touch-manipulation enabled:active:scale-[0.98] disabled:cursor-not-allowed rounded-neo-control ${colorClasses} ${getColSpan(idx)}`}
          >
            {(action.id === "kill_basic" || action.id === "capture_spy") && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 md:w-5 md:h-5 shrink-0">
                <circle cx="12" cy="12" r="10" />
                <line x1="22" y1="12" x2="18" y2="12" />
                <line x1="6" y1="12" x2="2" y2="12" />
                <line x1="12" y1="6" x2="12" y2="2" />
                <line x1="12" y1="22" x2="12" y2="18" />
              </svg>
            )}
            {action.id === "accuse_basic" && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 md:w-5 md:h-5 shrink-0">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
            )}
            {action.id === "patrol_call" && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 md:w-5 md:h-5 shrink-0">
                <path d="M12 2l3 5 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1 3-5z" />
              </svg>
            )}
            {action.id === "interrogate_spy" && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 md:w-5 md:h-5 shrink-0">
                <circle cx="12" cy="12" r="10" />
                <circle cx="12" cy="12" r="6" />
                <circle cx="12" cy="12" r="2" />
                <line x1="12" y1="2" x2="12" y2="12" />
              </svg>
            )}
            {(action.id === "disguise_skhvatka" || action.id === "escape_maniac" || action.id === "disguise_thief") && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 md:w-5 md:h-5 shrink-0">
                <path d="M2 18h20M4 18c0-2 2-3 4-4l2-6h4l2 6c2 1 4 2 4 4M9 13h6" />
              </svg>
            )}
            {action.id === "rob_basic" && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 md:w-5 md:h-5 shrink-0">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
            )}
            <span className="min-w-0 flex flex-col items-center justify-center leading-tight">
              <span className="min-w-0 break-words text-center leading-tight">
                {action.label}
              </span>
              {resolvedDisabledReason && (
                <span className="text-[11px] font-mono font-medium normal-case tracking-normal text-zinc-400 text-center leading-tight whitespace-normal break-words">
                  {resolvedDisabledReason}
                </span>
              )}
            </span>
          </button>
        );
      })}

      {showDossier && (() => {
        const idx = itemIndex++;
        const isDossierDisabled = Boolean(gameState.inspectorChoices && gameState.inspectorChoices.length > 0);
        const dossierDisabledReason = isDossierDisabled ? "Выберите роль" : undefined;
        return (
          <button
            type="button"
            onClick={() => setIsHandSheetOpen(true)}
            disabled={isDossierDisabled}
            title={dossierDisabledReason}
            className={`neo-control w-full h-full min-w-0 min-h-[52px] px-2.5 py-1.5 neo-button-primary enabled:active:scale-[0.98] rounded-neo-control ${ACTION_BTN_TYPOGRAPHY} flex items-center justify-center gap-2 cursor-pointer select-none touch-manipulation disabled:cursor-not-allowed ${getColSpan(idx)}`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 md:w-5 md:h-5 text-blue-200 shrink-0">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a2.5 2.5 0 0 1-2.5-2.5z" />
              <path d="M6 6h10M6 10h10M6 14h6" />
            </svg>
            <span className="min-w-0 flex flex-col items-center justify-center leading-tight">
              <span className="min-w-0 break-words text-center leading-tight">
                Досье ({gameState.detectiveHand.length})
              </span>
              {dossierDisabledReason && (
                <span className="text-[11px] font-mono font-medium normal-case tracking-normal text-zinc-400 text-center leading-tight">
                  {dossierDisabledReason}
                </span>
              )}
            </span>
          </button>
        );
      })()}

      {showCleanup && cleanupAction && (() => {
        const idx = itemIndex++;
        const cleanupDisabledReason = cleanupAction.disabled
          ? cleanupAction.disabledReason ?? (!isHumanTurn ? "Ход соперника" : "Нет выбывших")
          : undefined;
        return (
          <button
            type="button"
            onClick={cleanupAction.onClick}
            disabled={cleanupAction.disabled}
            title={cleanupDisabledReason}
            className={`neo-control w-full h-full min-w-0 min-h-[52px] px-2.5 py-1.5 neo-button-danger enabled:active:scale-[0.98] rounded-neo-control ${ACTION_BTN_TYPOGRAPHY} cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 select-none touch-manipulation ${getColSpan(idx)}`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 md:w-5 md:h-5 text-rose-200 shrink-0">
              <circle cx="12" cy="12" r="9" />
              <path d="M9 10h.01M15 10h.01M10 15h4" />
            </svg>
            <span className="min-w-0 flex flex-col items-center justify-center leading-tight">
              <span className="min-w-0 break-words text-center leading-tight">Зачистка</span>
              {cleanupDisabledReason && (
                <span className="text-[11px] font-mono font-medium normal-case tracking-normal text-zinc-400 text-center leading-tight">
                  {cleanupDisabledReason}
                </span>
              )}
            </span>
          </button>
        );
      })()}
    </div>
  );
};

export interface GameProtocolCardProps {
  log: string[];
  logContainerRef?: React.RefObject<HTMLDivElement>;
  className?: string;
}

export const GameProtocolCard: React.FC<GameProtocolCardProps> = ({
  log,
  logContainerRef,
  className = "",
}) => {
  return (
    <div className={`neo-dossier-folder neo-dossier-folder--law flex-col flex-1 h-full min-h-0 ${className}`}>
      <div className="relative z-10 flex items-center justify-between px-3 sm:px-3.5 pt-3 pb-2 border-b border-dashed border-white/15 shrink-0">
        <span className="text-[11px] font-display font-bold text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-blue-400 shrink-0">
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
          </svg>
          Протокол ({log.length})
        </span>
      </div>
      <div
        ref={logContainerRef}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-1.5 px-3 sm:px-3.5 py-2.5 text-[11px] font-medium tracking-normal text-zinc-300 custom-scrollbar"
      >
        {log.length === 0 ? (
          <ArchiveState
            compact
            variant="empty"
            title="Записей пока нет"
            description="События партии появятся после первого хода."
            className="my-auto"
          />
        ) : (
          log.map((entry, idx) => (
            <div key={idx} className="leading-snug break-words text-zinc-300/90 hover:text-zinc-100 transition-colors">
              • {entry}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export interface GameActionDockProps {
  gameState: GameState;
  targetActions: TargetAction[];
  cleanupAction?: {
    disabled?: boolean;
    onClick: () => void;
  } | null;
  isCleanupAvailable: boolean;
  isDetectiveView: boolean;
  isHumanTurn?: boolean;
  selectedCharacter: Character | null;
  setIsHandSheetOpen: (open: boolean) => void;
  logContainerRef: React.RefObject<HTMLDivElement | null>;
  /** Встроенный блок подсмотра роли (объединённый с консолью действий без разрыва). */
  roleSection?: React.ReactNode;
}

export const GameActionDock: React.FC<GameActionDockProps> = ({
  gameState,
  targetActions,
  cleanupAction,
  isCleanupAvailable,
  isDetectiveView,
  isHumanTurn = true,
  selectedCharacter,
  setIsHandSheetOpen,
  logContainerRef,
  roleSection,
}) => {
  void logContainerRef;

  const isWaiting = !isHumanTurn && !gameState.winner;
  const enabledTargetActions = targetActions.filter((action) => !action.disabled);
  const actionHint = (() => {
    if (gameState.winner) return "Матч завершён";
    if (isWaiting) return "Ход соперника";
    if (gameState.inspectorChoices && gameState.inspectorChoices.length > 0) {
      return "Выберите роль инспектора";
    }
    if (selectedCharacter) {
      if (enabledTargetActions.length > 0) {
        return `Цель: ${selectedCharacter.name}`;
      }
      if (!selectedCharacter.isAlive) {
        return "Персонаж уже выбыл";
      }
      if (selectedCharacter.isExonerated) {
        return "У персонажа уже есть алиби";
      }
      if (selectedCharacter.isRobbed) {
        return "Персонаж уже ограблен";
      }
      return gameState.mode === "LINE_UP"
        ? "Выберите подозреваемого"
        : "Выберите соседа или манёвр";
    }
    if (gameState.mode === "LINE_UP") {
      return "Выберите подозреваемого на поле";
    }
    if (enabledTargetActions.length > 0) {
      return "Выберите действие или сдвиг ряда";
    }
    return "Сдвиньте ряд или выберите цель";
  })();

  return (
    <footer
      data-testid="unified-action-console"
      className={`match-actions landscape:hidden w-full shrink-0 flex flex-col justify-center border-t rounded-t-neo-panel bg-background-surface/95 shadow-neo-panel px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] z-header transition-colors select-none ${
        isWaiting
          ? "border-border-subtle"
          : isDetectiveView
            ? "border-blue-500/45"
            : "border-rose-500/45"
      }`}
    >
      <div className="w-full max-w-md mx-auto flex flex-col">
        {roleSection && (
          <div className="relative w-full pb-1.5 mb-1.5 border-b border-white/[0.08]">
            {roleSection}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 px-0.5 mb-1 min-h-[18px] text-[11px] leading-tight">
          <span
            className={`inline-flex items-center gap-1.5 font-display font-bold uppercase tracking-wider shrink-0 ${
              isWaiting
                ? "text-zinc-400"
                : isDetectiveView
                  ? "text-blue-200"
                  : "text-rose-200"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                isWaiting
                  ? "bg-zinc-500"
                  : isDetectiveView
                    ? "bg-blue-400"
                    : "bg-rose-400"
              }`}
            />
            {isWaiting ? "Ожидание" : "Ваш ход"}
          </span>
          <span className="font-sans text-zinc-300 text-right whitespace-normal break-words min-w-0">
            {actionHint}
          </span>
        </div>
        <div className={`flex-1 flex flex-col justify-center min-w-0 transition-opacity ${isWaiting ? "opacity-65" : "opacity-100"}`}>
          <GameActionButtons
            gameState={gameState}
            targetActions={targetActions}
            cleanupAction={cleanupAction}
            isCleanupAvailable={isCleanupAvailable}
            isDetectiveView={isDetectiveView}
            isHumanTurn={isHumanTurn}
            selectedCharacter={selectedCharacter}
            setIsHandSheetOpen={setIsHandSheetOpen}
            layout="horizontal"
          />
        </div>
      </div>
    </footer>
  );
};
