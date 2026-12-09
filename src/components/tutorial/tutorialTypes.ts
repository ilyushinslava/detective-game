import type { GameModeType, Role } from "../../types/game";

export type CanonicalTutorialModule =
  | "BASICS"
  | "DEDUCTION"
  | "MANIAC"
  | "SPECIAL_MODES";

export type TutorialModule = "MENU" | CanonicalTutorialModule;

export type TutorialActionType =
  | "SHIFT"
  | "CARD_ACTION"
  | "ACTION_BUTTON"
  | "SELECT_CARD";

export interface TutorialShiftTarget {
  type: "ROW" | "COL";
  index: number;
  direction: "FORWARD" | "BACKWARD";
  arrowId: string; // "col-down-4", "row-right-0", "col-down-2", etc.
}

export type TutorialButtonActionKey =
  | "CHECK_NEIGHBOR"
  | "EXONERATE"
  | "ARREST"
  | "KILL"
  | "CLEANUP"
  | "ESCAPE"
  | "ROB"
  | "FAST_DISGUISE"
  | "SWEAR_IN_OFFICER"
  | "INTERROGATE"
  | "EXPOSE_SPY";

export type TutorialHandSource =
  | "DETECTIVE_HAND"
  | "KILLER_HAND"
  | "UNIFORMED_OFFICERS";

export const OUT_OF_RANGE_3X3_HINT =
  "Действие доступно только в радиусе 3×3 (соседние клетки по вертикали, горизонтали и диагонали)";

export interface TutorialStepConfig {
  step: number;
  totalSteps: number;
  title: string;
  instruction: string;

  // Боевой режим и активная сторона на текущем шаге
  gameMode: GameModeType;
  activeTurn: Role;
  neighborRole: "red" | "blue";

  // Валидация и целевое действие
  actionType: TutorialActionType;
  targetShift?: TutorialShiftTarget;
  allowedCardIds?: string[];
  targetCardId?: string | null;
  buttonActionKey?: TutorialButtonActionKey;
  buttonLabel?: string;
  buttonVariant?: "primary" | "danger" | "secondary";
  hintMessage?: string;

  // Отображение компактной плашки карт руки
  handSource?: TutorialHandSource;
  handTitle?: string;

  // Смена сцены внутри комбинированного модуля (например, переход к Директиве «Ноль» в ДЕЛЕ №04)
  sceneKey?: "DEFAULT" | "SPECIAL_SECRET_SERVICE";

  // Подсветка стрелки сдвига
  highlightedArrowId?: string | null;
}
