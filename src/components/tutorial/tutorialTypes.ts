import type { GameModeType, Role } from "../../types/game";
import type { Language } from "../../i18n/types";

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

export const OUT_OF_RANGE_3X3_HINT_BY_LANG: Record<Language, string> = {
  ru: "Выберите соседнюю клетку в зоне 3×3, в том числе по диагонали.",
  en: "Select an adjacent cell within the 3×3 zone, including diagonals.",
};

export const OUT_OF_RANGE_3X3_HINT = OUT_OF_RANGE_3X3_HINT_BY_LANG.ru;

export function getOutOfRange3x3Hint(lang: Language = "ru"): string {
  return OUT_OF_RANGE_3X3_HINT_BY_LANG[lang] ?? OUT_OF_RANGE_3X3_HINT_BY_LANG.ru;
}

export interface TutorialStepConfig {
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

  // Отображение компактной плашки карт руки
  handSource?: TutorialHandSource;

  // Смена сцены внутри комбинированного модуля (например, переход к Директиве «Ноль» в ДЕЛЕ №04)
  sceneKey?: "DEFAULT" | "SPECIAL_SECRET_SERVICE";

  // Подсветка стрелки сдвига
  highlightedArrowId?: string | null;
}
